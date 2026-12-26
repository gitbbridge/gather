import { requireAppUser } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/platform-admin";
import VendorPortal from "@/app/vendors/vendor-portal";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Supplier Marketplace Administration | Gather",
};
export default async function SupplierAdminPage() {
  const user = await requireAppUser("/admin/suppliers");
  if (!isPlatformAdmin(user))
    return (
      <main className="p-8">
        <h1 className="text-2xl font-semibold">
          Gather administrator access required
        </h1>
        <a href="/vendors" className="mt-4 inline-block underline">
          Open Vendor Portal
        </a>
      </main>
    );
  return <VendorPortal />;
}
