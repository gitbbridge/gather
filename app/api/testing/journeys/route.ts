import { randomUUID } from "node:crypto";
import { z } from "zod";
import { database } from "@/lib/nonprofits";
import { sandboxAccess, sandboxAccessError } from "@/lib/sandbox-access";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { ensureJourneyTables } from "@/lib/sandbox-journey-storage";
import {
  journeyForRole,
  journeyProgress,
  journeyRoles,
  journeyStatuses,
  stepForRole,
  userJourneys,
} from "@/lib/sandbox-user-journeys";

export const dynamic = "force-dynamic";

const startInput = z.object({ action: z.literal("start"), role: z.enum(journeyRoles), newRun: z.boolean().optional().default(false) });
const resultInput = z.object({
  action: z.literal("record"),
  runId: z.string().uuid(),
  role: z.enum(journeyRoles),
  stepId: z.string().trim().min(1).max(100),
  status: z.enum(journeyStatuses),
  comments: z.string().trim().max(3000).default(""),
});
const bodySchema = z.discriminatedUnion("action", [startInput, resultInput]);

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const sameOrigin = (request: Request) => request.headers.get("origin") === new URL(request.url).origin;

async function adminAccess() {
  const access = await sandboxAccess();
  return { ...access, administrator: Boolean(access.allowed && isPlatformAdmin(access.user)) };
}

export async function GET() {
  const access = await adminAccess();
  if (!access.allowed) return sandboxAccessError(access.reason);
  if (!access.administrator) return json({ error: "Platform administrator access is required." }, 403);
  try {
    await ensureJourneyTables();
    const [runs, results, issues] = await Promise.all([
      database().prepare("SELECT id,role,started_by AS startedBy,started_by_email AS startedByEmail,implementation_version AS implementationVersion,status,started_at AS startedAt,updated_at AS updatedAt,completed_at AS completedAt FROM sandbox_journey_runs ORDER BY updated_at DESC LIMIT 100").all(),
      database().prepare("SELECT id,run_id AS runId,step_id AS stepId,status,comments,recorded_by AS recordedBy,recorded_by_email AS recordedByEmail,tested_at AS testedAt,created_at AS createdAt FROM sandbox_journey_results ORDER BY tested_at DESC LIMIT 1000").all(),
      database().prepare("SELECT links.run_id AS runId,links.step_id AS stepId,issues.id,issues.title,issues.status,issues.priority,issues.page_url AS pageUrl FROM sandbox_journey_issue_links links JOIN sandbox_issues issues ON issues.id=links.issue_id ORDER BY links.created_at DESC").all(),
    ]);
    return json({ journeys: userJourneys, runs: runs.results, results: results.results, issues: issues.results });
  } catch (error) {
    console.error("Unable to load sandbox user journeys:", error);
    return json({ error: "Unable to load user journey validation." }, 500);
  }
}

export async function POST(request: Request) {
  const access = await adminAccess();
  if (!access.allowed || !access.user) return sandboxAccessError(access.reason);
  if (!access.administrator) return json({ error: "Platform administrator access is required." }, 403);
  if (!sameOrigin(request)) return json({ error: "Invalid origin." }, 403);
  try {
    const raw = await request.text();
    if (raw.length > 10_000) return json({ error: "Request too large." }, 413);
    const parsed = bodySchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return json({ error: "Invalid journey update." }, 400);
    await ensureJourneyTables();
    const now = Date.now();
    if (parsed.data.action === "start") {
      if (!parsed.data.newRun) {
        const existing = await database().prepare("SELECT id FROM sandbox_journey_runs WHERE role=? AND status!='Verified' ORDER BY updated_at DESC LIMIT 1").bind(parsed.data.role).first<{ id: string }>();
        if (existing) return json({ runId: existing.id, resumed: true });
      }
      const id = randomUUID();
      await database().prepare("INSERT INTO sandbox_journey_runs (id,role,started_by,started_by_email,implementation_version,status,started_at,updated_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(id, parsed.data.role, access.user.userId, access.user.email || "", process.env.GATHER_RELEASE_VERSION || process.env.CF_PAGES_COMMIT_SHA || "sandbox-current", "In Progress", now, now).run();
      return json({ runId: id, resumed: false }, 201);
    }

    const run = await database().prepare("SELECT id,role FROM sandbox_journey_runs WHERE id=?").bind(parsed.data.runId).first<{ id: string; role: string }>();
    if (!run || run.role !== parsed.data.role) return json({ error: "Journey run not found." }, 404);
    const step = stepForRole(parsed.data.role, parsed.data.stepId);
    if (!step) return json({ error: "Journey step not found." }, 404);
    await database().prepare("INSERT INTO sandbox_journey_results (id,run_id,step_id,status,comments,recorded_by,recorded_by_email,tested_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(randomUUID(), run.id, step.id, parsed.data.status, parsed.data.comments, access.user.userId, access.user.email || "", now, now).run();

    const history = await database().prepare("SELECT step_id AS stepId,status,tested_at AS testedAt,created_at AS createdAt FROM sandbox_journey_results WHERE run_id=?").bind(run.id).all<{ stepId: string; status: typeof journeyStatuses[number]; testedAt: number; createdAt: number }>();
    const definition = journeyForRole(parsed.data.role)!;
    const progress = journeyProgress(definition.steps.map((item) => item.id), history.results);
    await database().prepare("UPDATE sandbox_journey_runs SET status=?,updated_at=?,completed_at=? WHERE id=?")
      .bind(progress.verified ? "Verified" : "In Progress", now, progress.verified ? now : null, run.id).run();
    return json({ saved: true, progress });
  } catch (error) {
    console.error("Unable to save sandbox journey result:", error);
    return json({ error: "Unable to save this journey result." }, 500);
  }
}
