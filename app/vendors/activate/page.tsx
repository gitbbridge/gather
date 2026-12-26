import { requireAppUser } from "@/lib/auth";
import ActivateSupplier from "./activate-supplier";
export const dynamic = "force-dynamic";
export default async function ActivatePage({
  searchParams,
}: {
  searchParams: Promise<{ invitation?: string; token?: string }>;
}) {
  const params = await searchParams;
  await requireAppUser(
    `/vendors/activate?invitation=${encodeURIComponent(params.invitation || "")}&token=${encodeURIComponent(params.token || "")}`,
  );
  return (
    <ActivateSupplier
      invitation={params.invitation || ""}
      token={params.token || ""}
    />
  );
}
