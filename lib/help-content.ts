export type HelpTopic = { title: string; summary: string; instructions: readonly string[]; example?: string };

// Shared by contextual help and the Organizer Guide. Keep product guidance in one place.
export const runSheetHelp = {
  overview: {
    title: "Your event run sheet",
    summary: "A checklist for coordinating preparation, event day and closeout for this event.",
    instructions: ["Start with suggested tasks or add your own. Give each task a clear title, choose its phase, and optionally add a person, deadline and notes.", "Check a task when the work is done. Your changes are saved to the selected event. Refresh reloads the latest saved changes, including changes made in another browser tab.", "Task checkboxes are planning records. Use Guest check-in for arrivals and Winner pickup & fulfillment to verify payment and record item handoffs."],
    example: "Add ‘Set up the pickup desk’, choose Preparation, and note where staff should collect the items.",
  },
  suggestions: {
    title: "Suggested tasks",
    summary: "Add an editable starting checklist suited to your event format.",
    instructions: ["Select Add suggested tasks, then review the added titles and notes. Edit them to fit your actual event.", "Suggestions do not assume deadlines or responsible people. Adding suggestions again keeps existing tasks and avoids adding the same suggestion twice."],
  },
  phase: {
    title: "Task phases",
    summary: "Group work into Preparation, Event day or Closeout.",
    instructions: ["Preparation is work before the event, Event day is work during it, and Closeout is follow-up afterward.", "The Phase filter changes which tasks you see. It does not change any task’s phase. To move a task, select Edit and choose another phase."],
    example: "Review photos in Preparation; staff the welcome desk on Event day; follow up on unclaimed items in Closeout.",
  },
  status: {
    title: "Task status and completion",
    summary: "Check a task to mark it completed; uncheck it to reopen it.",
    instructions: ["All active tasks includes both open and completed tasks that have not been archived. Use Open or Completed to narrow the list.", "The summary cards count all non-archived tasks in this event, even when your filters hide some of them.", "Completing a task does not collect payment, check in a guest, deliver an item or reconcile supplier returns. Record those actions in their dedicated screens."],
  },
  responsible: {
    title: "Responsible person",
    summary: "An optional planning name showing who is expected to handle the task.",
    instructions: ["Enter the person or team you have agreed will do the work. You can leave it blank until responsibilities are decided.", "This field does not send an invitation, notification or reminder, and it does not give someone access to Gather. Share the assignment with them separately."],
    example: "‘Welcome desk team’ or ‘Jordan — pickup lead’.",
  },
  deadline: {
    title: "Deadlines and overdue tasks",
    summary: "An optional date and time, entered and displayed in your device’s local time zone.",
    instructions: ["Choose when the task should be finished. A saved deadline represents the same moment for everyone, but each device displays its own local time.", "An open, non-archived task becomes overdue after its deadline. Completed and archived tasks do not count as overdue.", "A deadline is a planning aid; it does not schedule a notification or change auction bidding times. Leave it blank if no deadline is agreed."],
  },
  notes: {
    title: "Task notes",
    summary: "Keep practical instructions and handoff details beside a task.",
    instructions: ["Describe what needs doing, where supplies are kept, or which detail needs confirming. Notes are saved with this event and can be found with Search tasks.", "Use operational notes rather than passwords, payment-card details or sensitive guest information."],
    example: "‘Place the numbered collection bags behind the welcome desk before doors open.’",
  },
  archive: {
    title: "Archive and restore",
    summary: "Hide a task from the active checklist without deleting its history.",
    instructions: ["Select Archive when a task is no longer needed in the active list. Archived tasks are excluded from the task summary cards.", "Choose Archived in the Status filter to find archived tasks. Select Restore to return one to the active checklist with its previous open or completed status."],
  },
  search: {
    title: "Search tasks",
    summary: "Find tasks by words in their title, responsible person or notes.",
    instructions: ["Search works together with the Phase and Status filters. If a task is missing, clear the search and choose All phases and All active tasks.", "To look for a hidden task, choose Archived in the Status filter."],
  },
  fulfillment: {
    title: "Fulfillment progress",
    summary: "Actual invoiced-item progress, separate from the run-sheet checkboxes.",
    instructions: ["The progress summary shows invoiced items, completed handoffs, items awaiting fulfillment and payments needing review. Items without invoices are not included.", "Open Winner pickup & fulfillment to inspect the records and perform payment-checked handoffs. A completed planning task cannot update these totals."],
  },
} satisfies Record<string, HelpTopic>;
export type RunSheetHelpId = keyof typeof runSheetHelp;
