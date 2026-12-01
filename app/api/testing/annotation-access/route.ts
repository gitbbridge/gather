import { sandboxAccess } from "@/lib/sandbox-access";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { database } from "@/lib/nonprofits";

export const dynamic = "force-dynamic";

export async function GET() {
  const access = await sandboxAccess();
  const allowed = Boolean(access.allowed && isPlatformAdmin(access.user));
  return Response.json(
    { allowed },
    { status: allowed ? 200 : 403, headers: { "cache-control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const access = await sandboxAccess();
  if (!access.allowed || !isPlatformAdmin(access.user))
    return Response.json(
      { error: "Platform administrator access is required." },
      { status: 403, headers: { "cache-control": "no-store" } },
    );
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  try {
    await database().batch([
      database().prepare(`CREATE TABLE IF NOT EXISTS sandbox_issue_annotations (
        issue_id TEXT PRIMARY KEY NOT NULL,
        selected_element_label TEXT NOT NULL,
        selected_element_tag TEXT NOT NULL,
        selected_element_selector TEXT NOT NULL,
        selected_element_text TEXT NOT NULL DEFAULT '',
        module TEXT NOT NULL,
        auction_id TEXT,
        viewport_width INTEGER NOT NULL,
        viewport_height INTEGER NOT NULL,
        element_bounds TEXT NOT NULL,
        user_agent TEXT NOT NULL DEFAULT '',
        browser_language TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        FOREIGN KEY (issue_id) REFERENCES sandbox_issues(id) ON DELETE CASCADE
      )`),
      database().prepare("CREATE INDEX IF NOT EXISTS idx_sandbox_issue_annotations_module ON sandbox_issue_annotations(module, created_at)"),
      database().prepare("CREATE INDEX IF NOT EXISTS idx_sandbox_issue_annotations_auction ON sandbox_issue_annotations(auction_id, created_at)"),
    ]);
    return Response.json(
      { ready: true },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    console.error("Unable to initialize sandbox annotations:", error);
    return Response.json(
      { error: "Unable to initialize sandbox annotation storage." },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
