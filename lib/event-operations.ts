import { z } from "zod";

export const eventTaskFields = z.object({
  title: z.string().trim().min(2).max(180),
  notes: z.string().trim().max(2000).default(""),
  phase: z.enum(["preparation", "event_day", "closeout"]),
  responsiblePerson: z.string().trim().max(100).default(""),
  dueAt: z.number().int().min(0).max(8640000000000000).nullable().default(null),
});
export type EventTaskFields = z.infer<typeof eventTaskFields>;
export type EventTask = EventTaskFields & {
  id: string;
  status: "open" | "completed";
  revision: number;
  archivedAt: number | null;
  completedAt: number | null;
  updatedAt: number;
};
export const phaseLabels = {
  preparation: "Preparation",
  event_day: "Event day",
  closeout: "Closeout",
} as const;

export function suggestedEventTasks(eventType: string) {
  const tasks = [
    {
      key: "review-catalogue",
      phase: "preparation",
      title: "Review bidder-visible items",
      notes:
        "Confirm descriptions, photographs, restrictions and bidding details against approved materials.",
    },
    {
      key: "bidder-walkthrough",
      phase: "preparation",
      title: "Walk through registration and bidding",
      notes:
        "Test the bidder journey on a phone using the intended event link.",
    },
    {
      key: "confirm-fulfillment",
      phase: "preparation",
      title: "Confirm pickup and shipping arrangements",
      notes:
        "Check the actual pickup location, staffing and any shipping policy.",
    },
    {
      key: "monitor-bidding",
      phase: "event_day",
      title: "Monitor bidding and bidder questions",
      notes:
        "Check event status and respond to questions through approved organizer channels.",
    },
    {
      key: "review-balances",
      phase: "closeout",
      title: "Review winner payments and outstanding balances",
      notes:
        "Use settlement records to verify actual payment status. Completing this task does not mark an invoice paid.",
    },
    {
      key: "review-fulfillment",
      phase: "closeout",
      title: "Reconcile pickup, shipping and supplier returns",
      notes:
        "Record item-level fulfillment in the relevant modules and resolve exceptions.",
    },
    {
      key: "review-reports",
      phase: "closeout",
      title: "Review reports and plan supporter follow-up",
      notes:
        "Reconcile the event before approving any supporter communications.",
    },
  ];
  if (eventType === "live" || eventType === "hybrid")
    tasks.splice(3, 0, {
      key: "venue-briefing",
      phase: "event_day",
      title: "Brief the event team and check the live display",
      notes:
        "Confirm the actual event schedule, staff responsibilities, venue connectivity and projector view.",
    });
  return tasks.map((task) => ({
    ...task,
    phase: task.phase as EventTaskFields["phase"],
    responsiblePerson: "",
    dueAt: null,
  }));
}

export function taskIsOverdue(
  task: Pick<EventTask, "status" | "archivedAt" | "dueAt">,
  now: number,
) {
  return (
    task.status === "open" &&
    task.archivedAt === null &&
    task.dueAt !== null &&
    task.dueAt < now
  );
}
