import { z } from "zod";
import { getAppUser } from "@/lib/auth";
import { managedAuction } from "@/lib/organizer-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { rateLimitResponse, trustedMutationOrigin } from "@/lib/security/rate-limit";
import { admissionCommand, admissionQuery, admissionOutcome } from "@/lib/admissions";

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
});
const unavailable = () => json({ error: "The arrival desk is unavailable. Confirm the sandbox admission migration is applied, then refresh." }, 503);
async function access(auctionId: string) {
  const managed = await managedAuction(auctionId);
  if (!managed?.nonprofit || !z.string().uuid().safeParse(managed.nonprofit.id).success) return null;
  return managed;
}
export async function GET(request: Request) {
  try {
    if (!await getAppUser()) return json({ error: "Sign in to open the arrival desk." }, 401);
    const input = admissionQuery.parse(Object.fromEntries(new URL(request.url).searchParams));
    const managed = await access(input.auction);
    if (!managed) return json({ error: "Event access denied." }, 403);
    const limited = await rateLimitResponse(request, { bucket: "admission-roster", identity: managed.user.userId, limit: 120, windowSeconds: 60 });
    if (limited) return limited;
    const { data, error } = await createSupabaseAdminClient().rpc("gather_admission_roster", {
      p_organization: managed.nonprofit!.id, p_auction: input.auction,
      p_search: input.search, p_filter: input.filter, p_page: input.page,
    });
    if (error || !data) return unavailable();
    return json({ ...data, event: { id: input.auction, name: managed.auction.name,
      organizationId: managed.nonprofit!.id, organizationName: managed.nonprofit!.name, slug: managed.nonprofit!.slug } });
  } catch (error) {
    if (error instanceof z.ZodError) return json({ error: "Choose an event and review the search filters." }, 400);
    return unavailable();
  }
}
export async function POST(request: Request) {
  try {
    if (!trustedMutationOrigin(request)) return json({ error: "Invalid request origin." }, 403);
    if (!await getAppUser()) return json({ error: "Sign in to manage admissions." }, 401);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 2500) return json({ error: "Request too large." }, 413);
    const input = admissionCommand.parse(JSON.parse(raw));
    const managed = await access(input.auctionId);
    if (!managed) return json({ error: "Event access denied." }, 403);
    if (!z.string().uuid().safeParse(managed.user.userId).success) return json({ error: "A linked Gather account is required to record admission activity." }, 403);
    const limited = await rateLimitResponse(request, { bucket: "admission-command", identity: managed.user.userId, limit: 120, windowSeconds: 60 });
    if (limited) return limited;
    const { data, error } = await createSupabaseAdminClient().rpc("gather_admission_command", {
      p_organization: managed.nonprofit!.id, p_auction: input.auctionId, p_ticket: input.ticketId,
      p_actor: managed.user.userId, p_action: input.action, p_expected: input.expectedUpdatedAt,
      p_request: input.requestKey, p_reason: input.reason,
    });
    if (error || !data || !(data.outcome in admissionOutcome)) return unavailable();
    const outcome = admissionOutcome[data.outcome as keyof typeof admissionOutcome];
    return json({ ...data, message: outcome.message }, outcome.status);
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) return json({ error: "Review the admission and provide a reason for any correction." }, 400);
    return unavailable();
  }
}
