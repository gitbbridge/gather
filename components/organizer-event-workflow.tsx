import Link from "next/link";
import { CheckCircle2, CircleAlert } from "lucide-react";
import {
  organizerWorkflow,
  type EventWorkflowInput,
} from "@/lib/organizer-workflow";

export function OrganizerEventWorkflow({
  event,
  organization,
  payment,
  auctionId,
  organizationId,
  now,
}: {
  event: EventWorkflowInput;
  organization: { name: string; mission?: string } | null;
  payment: { status: string; livemode: boolean } | null;
  auctionId: string;
  organizationId: string;
  now: number;
}) {
  const workflow = organizerWorkflow(
    event,
    organization,
    payment,
    auctionId,
    organizationId,
    now,
  );
  return (
    <section className="panel" aria-labelledby="event-workflow-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="mb-2 text-sm text-muted-foreground">
            {workflow.phase} · {workflow.completed} of {workflow.checks.length}{" "}
            setup checks complete
          </p>
          <h2 id="event-workflow-title" className="text-xl font-semibold">
            Your next event steps
          </h2>
        </div>
      </div>
      <Link
        href={workflow.next.href}
        className="mt-5 flex min-h-12 items-center justify-center rounded-lg bg-[#175b47] px-4 py-3 font-semibold text-white hover:bg-[#124b3a]"
      >
        {workflow.next.title}
      </Link>
      <Link
        href={`/admin/event-day?auction=${encodeURIComponent(auctionId)}`}
        className="mt-3 flex min-h-12 items-center justify-center rounded-lg border px-4 font-semibold text-[#175b47]"
      >
        Plan event day
      </Link>
      <Link href={`/admin/event-features?auction=${encodeURIComponent(auctionId)}`} className="mt-3 flex min-h-12 items-center justify-center rounded-lg border px-4 font-semibold text-[#175b47]">Explore event features</Link>
      <ul className="mt-5 space-y-2">
        {workflow.checks.map((check) => (
          <li key={check.id}>
            <Link
              href={check.href}
              className="flex min-h-12 items-start gap-3 rounded-lg p-3 hover:bg-muted"
            >
              {check.complete ? (
                <CheckCircle2
                  size={19}
                  className="mt-0.5 shrink-0 text-[#2f7d5b]"
                  aria-hidden="true"
                />
              ) : (
                <CircleAlert
                  size={19}
                  className="mt-0.5 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
              )}
              <span>
                <span className="block font-medium">
                  {check.title}
                  <span className="sr-only">
                    : {check.complete ? "complete" : "needs attention"}
                  </span>
                </span>
                <span className="mt-1 block text-sm leading-6 text-muted-foreground">
                  {check.detail}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">
        These checks guide setup. They do not publish the event or replace
        payment, security and launch approval.
      </p>
    </section>
  );
}
