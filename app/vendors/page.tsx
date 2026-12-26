import { requireAppUser } from "@/lib/auth";
import VendorPortal from "./vendor-portal";
export const dynamic = "force-dynamic";
export const metadata = { title: "Vendor Portal | Gather" };
export default async function VendorPage() {
  await requireAppUser("/vendors");
  return <VendorPortal />;
}
