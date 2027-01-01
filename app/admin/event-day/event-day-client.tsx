"use client";
import {WorkspaceLoading} from "@/components/workspace-loading";
import Link from "next/link";
import FulfillmentProgress from "@/components/fulfillment-progress";
import { ContextHelp, HelpFieldLabel, RunSheetPageHelp } from "@/components/contextual-help";
import { useCallback, useEffect, useState } from "react";
import { OrganizerShell } from "@/components/organizer-shell";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  phaseLabels,
  taskIsOverdue,
  type EventTask,
  type EventTaskFields,
} from "@/lib/event-operations";

type Payload = {
  event: {
    id: string;
    name: string;
    organizationId: string;
    organizationName: string;
    slug: string;
  };
  tasks: EventTask[];
  activity: {
    id: string;
    taskId: string;
    action: string;
    detail: string;
    createdAt: number;
  }[];
};
const primary =
  "inline-flex min-h-12 items-center justify-center rounded-lg bg-[#175b47] px-4 py-2 font-semibold text-white disabled:opacity-50";
const secondary =
  "inline-flex min-h-12 items-center justify-center rounded-lg border bg-white px-4 py-2 font-medium disabled:opacity-50";
const input = "mt-2 min-h-12 w-full rounded-lg border bg-white px-3 py-2";
const date = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

export default function EventDayClient({ auctionId }: { auctionId: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState("all");
  const [status, setStatus] = useState("active");
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<EventTask | "new" | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const fetchTasks = useCallback(
    async (signal?: AbortSignal) => {
      const response = await fetch(
        `/api/event-operations?auction=${encodeURIComponent(auctionId)}`,
        { cache: "no-store", signal },
      );
      const body = (await response.json()) as Payload & { error?: string };
      if (!response.ok)
        throw Error(body.error || "Unable to load event tasks.");
      return body;
    },
    [auctionId],
  );
  async function load() {
    const body = await fetchTasks();
    setData(body);
    setError("");
  }
  useEffect(() => {
    if (!auctionId) return;
    const controller = new AbortController();
    void fetchTasks(controller.signal)
      .then((body) => {
        if (!controller.signal.aborted) {
          setData(body);
          setError("");
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason.message);
      });
    return () => controller.abort();
  }, [auctionId, fetchTasks]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  async function command(values: Record<string, unknown>) {
    const response = await fetch("/api/event-operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auctionId, ...values }),
    });
    const result = (await response.json()) as {
      error?: string;
      added?: number;
    };
    if (!response.ok) throw Error(result.error || "Unable to save event task.");
    return result;
  }
  async function update(values: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await command(values);
      await load();
      setMessage(
        values.action === "seed"
          ? `${result.added || 0} suggested tasks added. Existing tasks were kept.`
          : "Task saved.",
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to save task.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (!auctionId)
    return (
      <div className="mx-auto max-w-xl p-8">
        <h1 className="text-3xl font-semibold">Choose an event</h1>
        <p className="mt-3">
          Open your organizer dashboard and select the event you want to
          coordinate.
        </p>
        <Link href="/admin" className={`${primary} mt-5`}>
          Open my events
        </Link>
      </div>
    );
  if (!error && (!data || data.event.id !== auctionId)) return <WorkspaceLoading/>;
  if (!data || data.event.id !== auctionId)
    return (
      <div className="mx-auto max-w-xl p-8">
        <h1 className="text-2xl font-semibold">Event day</h1>
        <p className="mt-4" role={error ? "alert" : "status"}>
          {error || "Loading your event run sheet…"}
        </p>
        {error && (
          <div className="mt-5 flex gap-3">
            <button
              className={secondary}
              onClick={() =>
                void load().catch((reason) => setError(reason.message))
              }
            >
              Try again
            </button>
            <Link href="/admin" className={secondary}>
              My events
            </Link>
          </div>
        )}
      </div>
    );
  const active = data.tasks.filter((task) => task.archivedAt === null);
  const completed = active.filter((task) => task.status === "completed").length;
  const overdue = active.filter((task) => taskIsOverdue(task, now)).length;
  const visible = data.tasks.filter(
    (task) =>
      (phase === "all" || task.phase === phase) &&
      (status === "archived"
        ? task.archivedAt !== null
        : task.archivedAt === null &&
          (status === "active" || task.status === status)) &&
      `${task.title} ${task.responsiblePerson} ${task.notes}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <OrganizerShell
      auctionId={data.event.id}
      auctionName={data.event.name}
      organizationId={data.event.organizationId}
      organizationName={data.event.organizationName}
      nonprofitSlug={data.event.slug}
      activeItem="Event day"
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#526b5e]">
              {data.event.name}
            </p>
            <h1 className="mt-2 flex items-center gap-2 text-3xl font-semibold">
              Your event run sheet
              <ContextHelp topicId="overview" />
            </h1>
            <p className="mt-3 max-w-2xl leading-7 text-[#526b5e]">
              Coordinate preparation, auction day and closeout with tasks saved
              to this event.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <RunSheetPageHelp />
            <Link className={secondary} href={`/admin/check-in?auction=${encodeURIComponent(auctionId)}`}>Open guest check-in</Link>
            <Link className={secondary} href={`/admin/fulfillment?auction=${encodeURIComponent(auctionId)}`}>Winner pickup &amp; fulfillment</Link>
            <button
              className={secondary}
              disabled={busy}
              onClick={() =>
                void load().catch((reason) => setError(reason.message))
              }
            >
              Refresh
            </button>
            <button
              className={primary}
              disabled={busy}
              onClick={() => setEditor("new")}
            >
              Add task
            </button>
          </div>
        </header>
        <FulfillmentProgress key={auctionId} auctionId={auctionId} />
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            ["Active tasks", active.length],
            ["Completed", `${completed} of ${active.length}`],
            ["Overdue", overdue],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border bg-white p-5">
              <div className="flex items-center gap-1 text-sm text-[#526b5e]">{label}<ContextHelp topicId={label === "Overdue" ? "deadline" : "status"} /></div>
              <p className="mt-2 text-2xl font-semibold">{value}</p>
            </div>
          ))}
        </div>
        <section className="rounded-xl border bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="flex items-center gap-1 font-semibold">
                Start with a suggested checklist
                <ContextHelp topicId="suggestions" />
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-[#526b5e]">
                Add editable tasks for your event format. No deadlines or team
                assignments are assumed. Adding suggestions again keeps the
                existing tasks.
              </p>
            </div>
            <button
              className={secondary}
              disabled={busy}
              onClick={() => void update({ action: "seed" })}
            >
              Add suggested tasks
            </button>
          </div>
        </section>
        <div aria-live="polite">
          {message && (
            <p role="status" className="rounded-lg bg-green-50 p-4">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-900">
              {error}
            </p>
          )}
        </div>
        <section className="rounded-xl border bg-white p-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <HelpFieldLabel htmlFor="run-sheet-phase" topicId="phase">Phase</HelpFieldLabel>
              <select
                id="run-sheet-phase"
                className={input}
                value={phase}
                onChange={(event) => setPhase(event.target.value)}
              >
                <option value="all">All phases</option>
                {Object.entries(phaseLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <HelpFieldLabel htmlFor="run-sheet-status" topicId="status">Status</HelpFieldLabel>
              <select
                id="run-sheet-status"
                className={input}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="active">All active tasks</option>
                <option value="open">Open</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div>
              <HelpFieldLabel htmlFor="run-sheet-search" topicId="search">Search tasks</HelpFieldLabel>
              <input
                id="run-sheet-search"
                type="search"
                className={input}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Title, person or notes"
              />
            </div>
          </div>
          <div className="mt-6 space-y-6">
            {Object.entries(phaseLabels).map(([value, label]) => {
              const tasks = visible.filter((task) => task.phase === value);
              return tasks.length ? (
                <section key={value}>
                  <h2 className="text-lg font-semibold">{label}</h2>
                  <ul className="mt-3 space-y-3">
                    {tasks.map((task) => (
                      <li key={task.id} className="rounded-xl border p-4">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="min-w-0 flex-1">
                            <label className="flex min-h-12 items-start gap-3">
                              <input
                                type="checkbox"
                                className="mt-1 size-5 shrink-0"
                                checked={task.status === "completed"}
                                disabled={busy || task.archivedAt !== null}
                                onChange={(event) =>
                                  void update({
                                    action: "status",
                                    id: task.id,
                                    revision: task.revision,
                                    status: event.target.checked
                                      ? "completed"
                                      : "open",
                                  })
                                }
                              />
                              <span
                                className={`break-words font-semibold ${task.status === "completed" ? "text-[#526b5e] line-through" : ""}`}
                              >
                                {task.title}
                              </span>
                            </label>
                            {task.notes && (
                              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-[#526b5e]">
                                {task.notes}
                              </p>
                            )}
                            <p className="mt-3 text-sm">
                              Responsible person:{" "}
                              {task.responsiblePerson || "Unassigned"}
                            </p>
                            {task.dueAt !== null && (
                              <p
                                className={`mt-2 text-sm ${taskIsOverdue(task, now) ? "font-semibold text-amber-900" : "text-[#526b5e]"}`}
                              >
                                {taskIsOverdue(task, now)
                                  ? "Overdue · "
                                  : "Due "}
                                {date(task.dueAt)}
                              </p>
                            )}
                            {task.completedAt && (
                              <p className="mt-2 text-sm text-[#526b5e]">
                                Completed {date(task.completedAt)}
                              </p>
                            )}
                          </div>
                          <div className="flex gap-2">
                            {task.archivedAt === null ? (
                              <>
                                <button
                                  className={secondary}
                                  disabled={busy}
                                  onClick={() => setEditor(task)}
                                >
                                  Edit
                                </button>
                                <button
                                  className={secondary}
                                  disabled={busy}
                                  onClick={() =>
                                    void update({
                                      action: "archive",
                                      id: task.id,
                                      revision: task.revision,
                                      archived: true,
                                    })
                                  }
                                >
                                  Archive
                                </button>
                              </>
                            ) : (
                              <button
                                className={secondary}
                                disabled={busy}
                                onClick={() =>
                                  void update({
                                    action: "archive",
                                    id: task.id,
                                    revision: task.revision,
                                    archived: false,
                                  })
                                }
                              >
                                Restore
                              </button>
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null;
            })}
            {!visible.length && (
              <p className="rounded-lg bg-[#f3f7f4] p-5 text-[#526b5e]">
                {data.tasks.length
                  ? "No tasks match these filters."
                  : "No tasks yet. Add your own task or start with the suggested checklist."}
              </p>
            )}
          </div>
        </section>
        <p className="text-sm leading-6 text-[#526b5e]">
          Times use your device’s local time zone. Responsible-person names are
          planning notes and do not send invitations or grant account access.
          Completing a task does not mark payments collected, items delivered or
          supplier returns received.
        </p>
        {data.activity.length > 0 && (
          <details className="rounded-xl border bg-white p-5">
            <summary className="min-h-12 cursor-pointer font-semibold">
              Recent task activity
            </summary>
            <ul className="mt-3 space-y-3">
              {data.activity.map((entry) => {
                const task = data.tasks.find(
                  (task) => task.id === entry.taskId,
                );
                return (
                  <li className="border-t pt-3 text-sm" key={entry.id}>
                    <span className="font-medium">
                      {task?.title || "Event task"}
                    </span>{" "}
                    ·{" "}
                    {entry.action === "created"
                      ? "Added"
                      : entry.action === "edit"
                        ? "Edited"
                        : entry.action === "status"
                          ? "Completion status changed"
                          : "Archive status changed"}
                    <span className="mt-1 block text-[#526b5e]">
                      {date(entry.createdAt)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </div>
      {editor && (
        <TaskEditor
          key={editor === "new" ? "new" : `${editor.id}-${editor.revision}`}
          task={editor === "new" ? null : editor}
          close={() => setEditor(null)}
          save={async (values) => {
            await command(values);
            await load();
            setEditor(null);
            setMessage("Task saved.");
          }}
        />
      )}
    </OrganizerShell>
  );
}

function localDate(at: number | null) {
  if (at === null) return "";
  const value = new Date(at);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}T${String(value.getHours()).padStart(2, "0")}:${String(value.getMinutes()).padStart(2, "0")}`;
}
function TaskEditor({
  task,
  close,
  save,
}: {
  task: EventTask | null;
  close: () => void;
  save: (values: Record<string, unknown>) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [id] = useState(() => task?.id || crypto.randomUUID());
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{task ? "Edit task" : "Add event task"}</DialogTitle>
          <DialogDescription>
            Keep responsibilities and deadlines with this event. Fields marked
            required must be filled in.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const due = String(form.get("dueAt") || "");
            const values: EventTaskFields = {
              title: String(form.get("title") || ""),
              notes: String(form.get("notes") || ""),
              phase: String(form.get("phase")) as EventTaskFields["phase"],
              responsiblePerson: String(form.get("responsiblePerson") || ""),
              dueAt: due ? new Date(due).getTime() : null,
            };
            setBusy(true);
            setError("");
            try {
              await save({
                action: task ? "edit" : "create",
                id,
                ...(task ? { revision: task.revision } : {}),
                task: values,
              });
            } catch (reason) {
              setError(
                reason instanceof Error
                  ? reason.message
                  : "Unable to save task.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="block font-medium">
            Task title (required)
            <input
              name="title"
              className={input}
              defaultValue={task?.title || ""}
              minLength={2}
              maxLength={180}
              required
              disabled={busy}
            />
          </label>
          <div>
            <HelpFieldLabel htmlFor="task-editor-phase" topicId="phase">Phase (required)</HelpFieldLabel>
            <select
              id="task-editor-phase"
              name="phase"
              className={input}
              defaultValue={task?.phase || "preparation"}
              disabled={busy}
            >
              {Object.entries(phaseLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <HelpFieldLabel htmlFor="task-editor-person" topicId="responsible">Responsible person</HelpFieldLabel>
            <input
              id="task-editor-person"
              name="responsiblePerson"
              className={input}
              maxLength={100}
              defaultValue={task?.responsiblePerson || ""}
              disabled={busy}
              placeholder="Optional name"
            />
          </div>
          <div>
            <HelpFieldLabel htmlFor="task-editor-deadline" topicId="deadline">Deadline</HelpFieldLabel>
            <input
              id="task-editor-deadline"
              type="datetime-local"
              name="dueAt"
              className={input}
              defaultValue={localDate(task?.dueAt ?? null)}
              disabled={busy}
            />
            <span className="mt-1 block text-sm font-normal text-[#526b5e]">
              Optional; your device’s local time zone.
            </span>
          </div>
          <div>
            <HelpFieldLabel htmlFor="task-editor-notes" topicId="notes">Notes</HelpFieldLabel>
            <textarea
              id="task-editor-notes"
              name="notes"
              className={`${input} min-h-24`}
              maxLength={2000}
              defaultValue={task?.notes || ""}
              disabled={busy}
            />
          </div>
          {error && (
            <p role="alert" className="text-red-900">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <button className={primary} disabled={busy}>
              {busy ? "Saving…" : "Save task"}
            </button>
            <button
              type="button"
              className={secondary}
              disabled={busy}
              onClick={close}
            >
              Cancel
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
