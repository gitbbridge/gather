import { z } from "zod";
import { getAppUser } from "@/lib/auth";
import { managedAuction, managedOrganization } from "@/lib/organizer-access";
import { rateLimitResponse } from "@/lib/security/rate-limit";
import { loadFinancialReport } from "@/lib/supabase/financial-report";
import { financialReportCsv } from "@/lib/financial-report";
export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
export async function GET(request: Request) {
  try {
    const user = await getAppUser();
    if (!user)
      return json({ error: "Sign in to view financial reports." }, 401);
    const query = z
      .object({
        auction: z.string().uuid(),
        scope: z.enum(["event", "organization"]).default("event"),
        format: z.enum(["json", "csv"]).default("json"),
        view: z.enum(["full", "summary"]).default("full"),
      })
      .safeParse(
        Object.fromEntries(new URL(request.url).searchParams.entries()),
      );
    if (!query.success)
      return json({ error: "Choose an event and a valid report scope." }, 400);
    const access = await managedAuction(query.data.auction);
    if (!access?.nonprofit)
      return json({ error: "Event not found or access denied." }, 403);
    if (
      query.data.scope === "organization" &&
      !(await managedOrganization(access.nonprofit.id))
    )
      return json({ error: "Organization report access denied." }, 403);
    const limited = await rateLimitResponse(request, {
      bucket: "financial-report",
      identity: user.userId,
      limit: 30,
      windowSeconds: 60,
    });
    if (limited) return limited;
    const report = await loadFinancialReport({
      scope: query.data.scope,
      event: {
        id: access.row.id,
        name: access.auction.name,
        organizationId: access.nonprofit.id,
        organizationName: access.nonprofit.name,
        slug: access.nonprofit.slug,
      },
      eventState: access.auction,
    });
    if (query.data.format === "csv")
      return new Response(financialReportCsv(report), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="gather-${query.data.scope}-payment-report.csv"`,
          "Cache-Control": "private, no-store",
          Vary: "Cookie",
        },
      });
    return json(
      query.data.view === "summary" ? { ...report, rows: [] } : report,
    );
  } catch {
    return json(
      { error: "Unable to build this payment report. Please try again." },
      503,
    );
  }
}
