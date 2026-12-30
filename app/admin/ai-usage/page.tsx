import { requireAppUser } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/platform-admin";
import AiUsageClient from "./ai-usage-client";
export const dynamic = "force-dynamic";
export const metadata = { title: "AI Usage & Costs | Gather" };
export default async function AiUsagePage() {
  const user = await requireAppUser("/admin/ai-usage");
  if (!isPlatformAdmin(user))
    return (
      <main className="mx-auto max-w-xl p-8">
        <h1 className="text-2xl font-semibold">
          Platform administrator access required
        </h1>
        <p className="mt-3">
          AI usage and global spending controls are restricted to Gather
          administrators.
        </p>
      </main>
    );
  return <AiUsageClient />;
}
