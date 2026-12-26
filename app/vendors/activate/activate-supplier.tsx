"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  marketplaceCommand,
  MarketplaceLayout,
  buttonClass,
} from "@/components/marketplace/forms";
export default function ActivateSupplier({
  invitation,
  token,
}: {
  invitation: string;
  token: string;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function activate() {
    setBusy(true);
    try {
      await marketplaceCommand("activate", {
        data: { invitationId: invitation, token },
      });
      router.push("/vendors");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Activation failed.");
      setBusy(false);
    }
  }
  return (
    <MarketplaceLayout
      title="Activate your Vendor Portal"
      description="Accept this invitation using your individual supplier account."
    >
      <button
        className={buttonClass}
        disabled={busy}
        onClick={() => void activate()}
      >
        Accept supplier invitation
      </button>
      {message && (
        <p role="alert" className="mt-4">
          {message}
        </p>
      )}
    </MarketplaceLayout>
  );
}
