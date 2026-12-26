"use client";
import { useRef, useState } from "react";
import {
  marketplaceCommand,
  buttonClass,
} from "@/components/marketplace/forms";
export default function ImportJewelsButton() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [rates, setRates] = useState<unknown[] | null>(null);
  const [digest, setDigest] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  return (
    <div>
      <button
        className={buttonClass}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const result = await marketplaceCommand("import_jewels_materials");
            setMessage(
              `${result.imported} new draft products imported. Existing products were preserved.`,
            );
          } catch (error) {
            setMessage(
              error instanceof Error ? error.message : "Import failed.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        Prepare 18 catalogue drafts
      </button>
      <div className="mt-6">
        <label htmlFor="private-rates" className="block font-medium">
          Administrator-only private rate import
        </label>
        <p className="mt-2 text-sm leading-6">
          After creating the draft products, select the confidential JSON file
          containing supplier SKUs and nonprofitCostCents. Rates are saved
          through the private API and remain subject to nonprofit verification
          and pricing-access approval.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={buttonClass}
            disabled={busy}
            onClick={() => fileInput.current?.click()}
            aria-controls="private-rates"
          >
            Choose File Location
          </button>
          <span className="break-all text-sm" aria-live="polite">
            {fileName || "No file selected"}
          </span>
        </div>
        <input
          ref={fileInput}
          id="private-rates"
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          disabled={busy}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            event.target.value = "";
            setFileName(file.name);
            setRates(null);
            setDigest("");
            setMessage("");
            setBusy(true);
            try {
              if (file.size > 100000)
                throw Error("Use a private pricing file under 100 KB.");
              const rows: unknown = JSON.parse(await file.text());
              if (!Array.isArray(rows))
                throw Error("Expected a JSON array of private rates.");
              const preview = await marketplaceCommand(
                "private_rates_preview",
                { supplierId: "jewels-with-a-purpose", data: { rows } },
              );
              setRates(rows);
              setDigest(String(preview.digest));
              setMessage(
                `${preview.count} private rates validated. Confirm to store them securely.`,
              );
            } catch (error) {
              setMessage(
                error instanceof Error
                  ? error.message
                  : "Unable to validate rates.",
              );
            } finally {
              setBusy(false);
            }
          }}
        />
        {rates && (
          <button
            className={`${buttonClass} mt-4`}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await marketplaceCommand("private_rates_confirm", {
                  supplierId: "jewels-with-a-purpose",
                  data: { rows: rates, digest },
                });
                setRates(null);
                setMessage(
                  "Confidential rates saved. Product publication and commitments still require approval and agreed terms.",
                );
              } catch (error) {
                setMessage(
                  error instanceof Error
                    ? error.message
                    : "Unable to save rates.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            Confirm private rate import
          </button>
        )}
      </div>
      {message && (
        <p className="mt-4" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
