import { z } from "zod";
import { getAppUser } from "@/lib/auth";
import { database } from "@/lib/nonprofits";
import {
  rateLimitResponse,
  trustedMutationOrigin,
} from "@/lib/security/rate-limit";
import {
  eventTaskFields,
  suggestedEventTasks,
  type EventTask,
} from "@/lib/event-operations";

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
class TaskError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
function requireValue(
  condition: unknown,
  message: string,
  status = 400,
): asserts condition {
  if (!condition) throw new TaskError(message, status);
}
const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    auctionId: z.string().min(1).max(100),
    id: z.string().uuid(),
    task: eventTaskFields,
  }),
  z.object({
    action: z.literal("seed"),
    auctionId: z.string().min(1).max(100),
  }),
  z.object({
    action: z.literal("edit"),
    auctionId: z.string().min(1).max(100),
    id: z.string().uuid(),
    revision: z.number().int().positive(),
    task: eventTaskFields,
  }),
  z.object({
    action: z.literal("status"),
    auctionId: z.string().min(1).max(100),
    id: z.string().uuid(),
    revision: z.number().int().positive(),
    status: z.enum(["open", "completed"]),
  }),
  z.object({
    action: z.literal("archive"),
    auctionId: z.string().min(1).max(100),
    id: z.string().uuid(),
    revision: z.number().int().positive(),
    archived: z.boolean(),
  }),
]);
async function ownedEvent(auctionId: string) {
  const user = await getAppUser();
  requireValue(user, "Sign in to manage event tasks.", 401);
  const row = await database()
    .prepare(
      "SELECT a.id,a.owner,a.state,a.nonprofit_id,n.name AS organization_name,n.slug FROM auctions a LEFT JOIN nonprofits n ON n.id=a.nonprofit_id WHERE a.id=?",
    )
    .bind(auctionId)
    .first<{
      id: string;
      owner: string;
      state: string;
      nonprofit_id: string | null;
      organization_name: string | null;
      slug: string | null;
    }>();
  requireValue(
    row && row.owner === user.userId,
    "Event workspace not found or access denied.",
    403,
  );
  return { user, row };
}
function audit(
  auctionId: string,
  taskId: string,
  userId: string,
  action: string,
  detail: unknown,
) {
  return database()
    .prepare(
      "INSERT INTO event_task_activity (id,auction_id,task_id,actor_id,action,detail,created_at) SELECT ?,?,?,?,?,?,? WHERE changes()=1",
    )
    .bind(
      crypto.randomUUID(),
      auctionId,
      taskId,
      userId,
      action,
      JSON.stringify(detail),
      Date.now(),
    );
}
const columns =
  "id,title,notes,phase,responsible_person AS responsiblePerson,due_at AS dueAt,status,revision,archived_at AS archivedAt,completed_at AS completedAt,updated_at AS updatedAt";
function failure(error: unknown) {
  if (error instanceof TaskError)
    return json({ error: error.message }, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError)
    return json(
      { error: "Review the task title, phase, deadline and other fields." },
      400,
    );
  return json(
    { error: "Unable to update event tasks. Refresh and try again." },
    500,
  );
}

export async function GET(request: Request) {
  try {
    const auctionId = new URL(request.url).searchParams.get("auction") || "";
    requireValue(
      auctionId.length > 0 && auctionId.length <= 100,
      "Choose an event.",
    );
    const { row } = await ownedEvent(auctionId);
    const [tasks, activity] = await Promise.all([
      database()
        .prepare(
          `SELECT ${columns} FROM event_tasks WHERE auction_id=? ORDER BY created_at,id`,
        )
        .bind(auctionId)
        .all<EventTask>(),
      database()
        .prepare(
          "SELECT id,task_id AS taskId,action,detail,created_at AS createdAt FROM event_task_activity WHERE auction_id=? ORDER BY created_at DESC,id DESC LIMIT 30",
        )
        .bind(auctionId)
        .all(),
    ]);
    const state = JSON.parse(row.state) as { name: string; eventType?: string };
    return json({
      event: {
        id: row.id,
        name: state.name,
        eventType: state.eventType || "online_silent",
        organizationId: row.nonprofit_id || "",
        organizationName: row.organization_name || "",
        slug: row.slug || "",
      },
      tasks: tasks.results,
      activity: activity.results,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    requireValue(
      trustedMutationOrigin(request),
      "Invalid request origin.",
      403,
    );
    const text = await request.text();
    requireValue(text.length <= 12000, "Request too large.", 413);
    const input = command.parse(JSON.parse(text));
    const { user, row } = await ownedEvent(input.auctionId);
    const limited = await rateLimitResponse(request, {
      bucket: "event-operations",
      identity: user.userId,
      limit: 120,
      windowSeconds: 60,
    });
    if (limited) return limited;
    const db = database();
    const now = Date.now();
    if (input.action === "create" || input.action === "seed") {
      const state = JSON.parse(row.state) as { eventType?: string };
      const tasks =
        input.action === "create"
          ? [{ ...input.task, id: input.id, key: null }]
          : suggestedEventTasks(state.eventType || "online_silent").map(
              (task) => ({ ...task, id: crypto.randomUUID() }),
            );
      if (input.action === "create") {
        const existing = await db
          .prepare(
            "SELECT auction_id,title,notes,phase,responsible_person,due_at FROM event_tasks WHERE id=?",
          )
          .bind(input.id)
          .first<{
            auction_id: string;
            title: string;
            notes: string;
            phase: string;
            responsible_person: string;
            due_at: number | null;
          }>();
        if (existing) {
          requireValue(
            existing.auction_id === input.auctionId &&
              existing.title === input.task.title &&
              existing.notes === input.task.notes &&
              existing.phase === input.task.phase &&
              existing.responsible_person === input.task.responsiblePerson &&
              existing.due_at === input.task.dueAt,
            "Task request was already used. Refresh before retrying.",
            409,
          );
          return json({ ok: true, duplicate: true });
        }
      }
      const statements = tasks.flatMap((task) => [
        db
          .prepare(
            "INSERT INTO event_tasks (id,auction_id,title,notes,phase,responsible_person,due_at,template_key,status,revision,created_by,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,'open',1,?,?,? WHERE (SELECT COUNT(*) FROM event_tasks WHERE auction_id=?)<200 ON CONFLICT DO NOTHING",
          )
          .bind(
            task.id,
            input.auctionId,
            task.title,
            task.notes,
            task.phase,
            task.responsiblePerson,
            task.dueAt,
            task.key,
            user.userId,
            now,
            now,
            input.auctionId,
          ),
        audit(input.auctionId, task.id, user.userId, "created", {
          title: task.title,
          template: task.key,
        }),
      ]);
      const results = await db.batch(statements);
      const added = results
        .filter((_, index) => index % 2 === 0)
        .reduce((sum, result) => sum + result.meta.changes, 0);
      if (input.action === "create")
        requireValue(
          added === 1,
          "This event already has 200 tasks. Edit or reuse existing tasks.",
          409,
        );
      return json({ ok: true, added });
    }
    const task = await db
      .prepare(`SELECT ${columns} FROM event_tasks WHERE id=? AND auction_id=?`)
      .bind(input.id, input.auctionId)
      .first<EventTask>();
    requireValue(task, "Task not found.", 404);
    requireValue(
      task.revision === input.revision,
      "This task changed in another session. Refresh before saving.",
      409,
    );
    requireValue(
      input.action === "archive" || task.archivedAt === null,
      "Restore the task before changing it.",
      409,
    );
    let update;
    if (input.action === "edit")
      update = db
        .prepare(
          "UPDATE event_tasks SET title=?,notes=?,phase=?,responsible_person=?,due_at=?,revision=revision+1,updated_at=? WHERE id=? AND auction_id=? AND revision=?",
        )
        .bind(
          input.task.title,
          input.task.notes,
          input.task.phase,
          input.task.responsiblePerson,
          input.task.dueAt,
          now,
          input.id,
          input.auctionId,
          input.revision,
        );
    else if (input.action === "status")
      update = db
        .prepare(
          "UPDATE event_tasks SET status=?,completed_at=?,completed_by=?,revision=revision+1,updated_at=? WHERE id=? AND auction_id=? AND revision=?",
        )
        .bind(
          input.status,
          input.status === "completed" ? now : null,
          input.status === "completed" ? user.userId : null,
          now,
          input.id,
          input.auctionId,
          input.revision,
        );
    else
      update = db
        .prepare(
          "UPDATE event_tasks SET archived_at=?,revision=revision+1,updated_at=? WHERE id=? AND auction_id=? AND revision=?",
        )
        .bind(
          input.archived ? now : null,
          now,
          input.id,
          input.auctionId,
          input.revision,
        );
    const results = await db.batch([
      update,
      audit(
        input.auctionId,
        input.id,
        user.userId,
        input.action,
        input.action === "edit"
          ? input.task
          : input.action === "status"
            ? { status: input.status }
            : { archived: input.archived },
      ),
    ]);
    requireValue(
      results[0].meta.changes === 1,
      "This task changed in another session. Refresh before saving.",
      409,
    );
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
