import { z } from "zod";

export const admissionQuery = z.object({
  auction: z.string().uuid(),
  search: z.string().trim().max(120).default(""),
  filter: z.enum(["all", "ready", "checked_in", "blocked"]).default("all"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
export const admissionCommand = z.object({
  auctionId: z.string().uuid(),
  ticketId: z.string().uuid(),
  action: z.enum(["check_in", "undo"]),
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  requestKey: z.string().uuid(),
  reason: z.string().trim().max(500).default(""),
}).strict().refine(value => value.action !== "undo" || value.reason.length >= 5, {
  message: "Explain the check-in correction (at least five characters).", path: ["reason"],
});

export type AdmissionRow = {
  id: string; ticket_number: string; attendee_name: string | null; attendee_email: string | null;
  purchaser_name: string; purchaser_email: string; status: string; order_status: string;
  checked_in_at: string | null; updated_at: string; eligibility: "ready" | "checked_in" | "blocked";
};
export type AdmissionRoster = {
  rows: AdmissionRow[]; total: number; page: number; pageSize: number;
  counts: { total: number; ready: number; checked_in: number; blocked: number };
  activity: { id: string; action: string; occurred_at: string; performed_by: string; ticket_number: string; reason: string | null }[];
  event: { id: string; name: string; organizationId: string; organizationName: string; slug: string };
};
export const admissionOutcome = {
  checked_in: { status: 200, message: "Guest checked in." },
  already_checked_in: { status: 200, message: "Already checked in — do not admit again." },
  undone: { status: 200, message: "Check-in undone. Correction saved in the audit trail." },
  blocked: { status: 409, message: "Admission blocked. Review payment and ticket status before admitting this guest." },
  stale: { status: 409, message: "This admission changed. Refresh and review it before trying again." },
  request_conflict: { status: 409, message: "This request was already used for a different action. Refresh and try again." },
  not_found: { status: 404, message: "Admission not found in this event." },
} as const;
