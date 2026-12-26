import SupplierApplicationForm from "./supplier-application-form";
export const metadata = { title: "Become a Gather Supplier Partner" };
export const dynamic = "force-dynamic";
export default function SupplierOnboarding() {
  return (
    <SupplierApplicationForm
      submissionKey={crypto.randomUUID()}
      submissionToken={crypto.randomUUID()}
    />
  );
}
