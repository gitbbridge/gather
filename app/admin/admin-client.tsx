"use client";
import {WorkspaceLoading} from "@/components/workspace-loading";
import { useEffect, useState } from "react";
import { AdminDashboard } from "@/components/tailwind-ui/admin-dashboard";
import { money } from "@/lib/auction";
import { toast } from "sonner";
import Link from "next/link";
import FinancialReportPanel from "@/components/financial-report-panel";
import { useRouter, useSearchParams } from "next/navigation";
import { OrganizerEventWorkflow } from "@/components/organizer-event-workflow";
import {
  eventPhase,
  organizerLinks,
  type EventWorkflowInput,
} from "@/lib/organizer-workflow";
import { OrganizerShell } from "@/components/organizer-shell";

type AuctionSummary = {
  id: string;
  name: string;
  organization: string;
  starts: number;
  ends: number;
  paused: boolean;
  items: number;
  bids: number;
  total: number;
  status: "open" | "scheduled" | "paused" | "closed";
};
type PaymentConnection = {
  status: "not_connected" | "pending" | "ready" | "restricted";
  cardPaymentsStatus: string;
  payoutsStatus: string;
  livemode: boolean;
};
type AdminData = {
  id: string;
  owner: boolean;
  demo: boolean;
  nonprofit: {
    id: string;
    name: string;
    slug: string;
    mission?: string;
  } | null;
  payment: PaymentConnection | null;
  list: AuctionSummary[];
  state: EventWorkflowInput & {
    name: string;
    organization: string;
    supporters: number;
    bidCount: number;
    total: number;
    goal: number;
    paused: boolean;
    ends: number;
  };
};

export default function AdminClient({initialAuctionId=""}:{initialAuctionId?:string}={}) {
  const router = useRouter();
  const selectedAuctionId = useSearchParams().get("auction") || initialAuctionId;
  const [data, setData] = useState<AdminData | null>(null);
  const [payment, setPayment] = useState<PaymentConnection | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const id = selectedAuctionId;
    fetch("/api/auction" + (id ? `?id=${encodeURIComponent(id)}` : ""), {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load workspace.");
        const loaded = (await response.json()) as AdminData;
        if (!loaded.demo && !loaded.owner)
          throw new Error("Organizer access required.");
        setLoadError(false);
        setData(loaded);
        setPayment(loaded.payment);
        if (loaded.nonprofit) {
          const statusResponse = await fetch(
            `/api/stripe/connect?nonprofit=${encodeURIComponent(loaded.nonprofit.id)}`,
            { signal: controller.signal },
          );
          if (statusResponse.ok) {
            const statusData = (await statusResponse.json()) as {
              connection: PaymentConnection;
            };
            setPayment(statusData.connection);
          }
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setLoadError(true);
        toast.error("Unable to load your workspace.");
      });
    return () => controller.abort();
  }, [selectedAuctionId]);
  if (loadError)
    return (
      <div className="mx-auto max-w-xl p-8">
        <h1 className="text-2xl font-semibold">
          Unable to load this organizer workspace
        </h1>
        <p className="mt-3">
          Check that you are signed into the organizer account for this event.
        </p>
        <div className="mt-5 flex gap-4">
          <button
            type="button"
            className="min-h-12 rounded-lg border px-4"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
          <Link className="min-h-12 rounded-lg border px-4 py-3" href="/admin">
            My events
          </Link>
        </div>
      </div>
    );
  if (!data || selectedAuctionId && data.id !== selectedAuctionId)
    return <WorkspaceLoading/>;
  if (data.demo || !data.id)
    return (
      <div className="mx-auto max-w-2xl p-8">
        <h1 className="text-3xl font-semibold">Create your first event</h1>
        <p className="mt-4 leading-7">
          Set up your organization, event dates, auction items and payment
          details. Your organizer dashboard will track your event as you build
          it.
        </p>
        <Link
          href="/onboarding"
          className="mt-6 inline-flex min-h-12 items-center rounded-lg bg-[#175b47] px-5 font-semibold text-white"
        >
          Create an event
        </Link>
      </div>
    );
  const a = data.state;
  const links = organizerLinks(data.id, data.nonprofit?.id || "");
  const connectPayments = async () => {
    if (!data.nonprofit || connecting) return;
    setConnecting(true);
    try {
      const response = await fetch("/api/stripe/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nonprofitId: data.nonprofit.id,
          auctionId: data.id,
        }),
      });
      const result = (await response.json()) as {
        url?: string;
        error?: string;
      };
      if (!response.ok || !result.url)
        throw new Error(result.error || "Unable to start Stripe setup.");
      window.location.assign(result.url);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to start Stripe setup.",
      );
      setConnecting(false);
    }
  };
  const dashboard = (
    <div className="space-y-6">
      {data.list.length > 1 && (
        <div className="rounded-xl border bg-white p-4">
          <label className="block font-semibold" htmlFor="organizer-event">
            Selected event
          </label>
          <select
            id="organizer-event"
            className="mt-2 min-h-12 w-full rounded-lg border bg-white px-3"
            value={data.id}
            onChange={(event) => {
              setData(null);
              router.push(organizerLinks(event.target.value, "").overview);
            }}
          >
            {data.list.map((event) => (
              <option key={event.id} value={event.id}>
                {event.name} · {event.status}
              </option>
            ))}
          </select>
        </div>
      )}
      <AdminDashboard
        financialReport={
          <FinancialReportPanel key={data.id} auctionId={data.id} compact />
        }
        workflow={
          <OrganizerEventWorkflow
            event={a}
            organization={data.nonprofit}
            payment={payment}
            auctionId={data.id}
            organizationId={data.nonprofit?.id || ""}
            now={now}
          />
        }
        auction={{
          name: a.name,
          organization: a.organization,
          items: a.items.length,
          bidders: a.supporters,
          bids: a.bidCount,
          total: money(a.total),
          goal: money(a.goal),
          progress: Math.min(100, Math.round((a.total / a.goal) * 100)),
          paused: a.paused,
          status: eventPhase(a, now),
          ends:
            a.ends > now
              ? `${Math.ceil((a.ends - now) / 86400000)} days remaining`
              : "Auction closed",
        }}
        nonprofit={data.nonprofit}
        payment={payment}
        connectingPayments={connecting}
        onManageItems={() => router.push(links.items)}
        onManagePage={() => router.push(links.organization)}
        onCreateAuction={() => router.push("/onboarding")}
        onSettlement={() =>
          router.push(
            `/admin/settlement?auction=${encodeURIComponent(data.id)}`,
          )
        }
        onSupporters={() =>
          router.push(
            `/admin/supporters?organization=${encodeURIComponent(data.nonprofit?.id || "")}`,
          )
        }
        onMessages={() =>
          router.push(
            `/messages?organization=${encodeURIComponent(data.nonprofit?.id || "")}&auction=${encodeURIComponent(data.id)}`,
          )
        }
        onEmailSettings={() =>
          router.push(
            `/admin/settings/email-receipts?organization=${encodeURIComponent(data.nonprofit?.id || "")}`,
          )
        }
        onDirectOffers={() =>
          router.push(
            `/admin/direct-offers?organization=${encodeURIComponent(data.nonprofit?.id || "")}`,
          )
        }
        onTickets={() =>
          router.push(
            `/admin/tickets?organization=${encodeURIComponent(data.nonprofit?.id || "")}&auction=${encodeURIComponent(data.id)}`,
          )
        }
        onSponsors={() =>
          router.push(
            `/admin/sponsors?organization=${encodeURIComponent(data.nonprofit?.id || "")}&auction=${encodeURIComponent(data.id)}`,
          )
        }
        onLive={() =>
          router.push(`/admin/live?auction=${encodeURIComponent(data.id)}`)
        }
        onHomepage={() =>
          router.push(
            `/homepage?nonprofit=${encodeURIComponent(data.nonprofit?.id || "")}`,
          )
        }
        onConnectPayments={connectPayments}
      />
    </div>
  );
  if (!data.nonprofit || !data.id) return dashboard;
  return (
    <OrganizerShell
      auctionId={data.id}
      auctionName={a.name}
      organizationId={data.nonprofit.id}
      organizationName={data.nonprofit.name}
      nonprofitSlug={data.nonprofit.slug}
    >
      {dashboard}
    </OrganizerShell>
  );
}
