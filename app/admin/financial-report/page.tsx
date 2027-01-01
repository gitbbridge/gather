import { OrganizerPageFrame } from "@/components/organizer-page-frame";
import { requireAppUser } from "@/lib/auth";
import FinancialReportPanel from "@/components/financial-report-panel";
export const dynamic = "force-dynamic";
export const metadata = { title: "Financial Reports | Gather" };
export default async function FinancialReportPage({
  searchParams,
}: {
  searchParams: Promise<{ auction?: string; scope?: string }>;
}) {
  const { auction = "", scope } = await searchParams;
  await requireAppUser(
    `/admin/financial-report?auction=${encodeURIComponent(auction)}&scope=${scope === "organization" ? "organization" : "event"}`,
  );
  return (
    <OrganizerPageFrame params={{auction}} activeItem="Financial reports"><FinancialReportPanel
      auctionId={auction}
      initialScope={scope === "organization" ? "organization" : "event"}
    /></OrganizerPageFrame>
  );
}
