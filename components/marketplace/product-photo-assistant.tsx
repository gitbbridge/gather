"use client";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { buttonClass, secondaryClass } from "./forms";
import {
  photoAllocation,
  photoQuantities,
  suggestedPhotoViews,
} from "@/lib/product-photo-assistant";

type Job = {
  id: string;
  status: string;
  title: string;
  viewId: string;
  model: string;
  imageUrl: string | null;
  publishedUrl: string | null;
};
type Status = {
  configured: boolean;
  supplierReady: boolean;
  jobs: Job[];
  allowance?: { remaining: number; supplierLimit: number };
};
export default function ProductPhotoAssistant({
  supplierId,
  productId,
  sku,
  title,
  images,
}: {
  supplierId: string;
  productId?: string;
  sku?: string;
  title: string;
  images: string[];
}) {
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState(2);
  const [selected, setSelected] = useState<string[]>(["detail", "worn"]);
  const [references, setReferences] = useState<{ id: string; name: string }[]>(
    [],
  );
  const [referenceViews, setReferenceViews] = useState<string[]>([]);
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const batchKey = useRef<string | null>(null);
  const query = new URLSearchParams({
    supplierId,
    ...(productId ? { productId } : { sku: sku || "" }),
  }).toString();
  const source = { supplierId, ...(productId ? { productId } : { sku }) };
  const views = suggestedPhotoViews(title, images.length);
  let allocation: ReturnType<typeof photoAllocation> | null = null;
  let planError = "";
  try {
    allocation = photoAllocation(
      title,
      quantity,
      selected,
      referenceViews,
      references.length,
      images.length,
    );
  } catch (reason) {
    planError =
      reason instanceof Error ? reason.message : "Review your shot plan.";
  }
  const load = useCallback(async () => {
    const response = await fetch(`/api/marketplace/photo-assistant?${query}`, {
      cache: "no-store",
    });
    const body = (await response.json()) as Status & { error?: string };
    if (!response.ok)
      throw Error(body.error || "Unable to load photo requests.");
    setStatus(body);
  }, [query]);
  useEffect(() => {
    if (!open) return;
    // The data refresh updates state only after an authenticated HTTP response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load().catch((reason) => setError(reason.message));
  }, [load, open]);
  async function command(action: string, input: Record<string, unknown> = {}) {
    const response = await fetch("/api/marketplace/photo-assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...input }),
    });
    const body = (await response.json()) as { error?: string; jobs?: Job[] };
    if (!response.ok)
      throw Error(body.error || "Unable to update this photo request.");
    return body;
  }
  async function generate() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      batchKey.current ??= crypto.randomUUID();
      const batch = await command("create", {
        key: batchKey.current,
        source,
        quantity,
        views: selected,
        referenceAssetIds: references.map((reference) => reference.id),
        referenceViews,
      });
      for (const [index, job] of (batch.jobs || []).entries()) {
        if (job.status !== "queued") continue;
        setMessage(
          `Generating review image ${index + 1} of ${batch.jobs?.length || 0}…`,
        );
        await command("process", { id: job.id });
        await load();
      }
      batchKey.current = null;
      setMessage(
        "Your images are saved privately. Compare each one with the supplier references before approving it.",
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Generation failed.");
      await load().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }
  async function updateJob(action: string, id: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await command(action, { id });
      await load();
      setMessage(
        action === "attach"
          ? "Approved photo added to the catalogue gallery."
          : "Photo request updated.",
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to update this photo.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function uploadReference(file: File) {
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("supplierId", supplierId);
      body.set("purpose", "product");
      const response = await fetch("/api/marketplace/assets", {
        method: "POST",
        body,
      });
      const result = (await response.json()) as {
        id: string;
        name: string;
        error?: string;
      };
      if (!response.ok)
        throw Error(result.error || "Unable to upload the reference.");
      setReferences((previous) => [...previous, result]);
      batchKey.current = null;
      setMessage(
        "Reference saved privately. Mark the detail views that this photograph actually shows.",
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Reference upload failed.",
      );
    } finally {
      setBusy(false);
    }
  }
  function toggle(id: string) {
    setSelected((previous) =>
      previous.includes(id)
        ? previous.filter((value) => value !== id)
        : [...previous, id],
    );
    batchKey.current = null;
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className={`${secondaryClass} mt-4 w-full whitespace-normal text-left`}
        >
          Ask your AI assistant to add more product photos
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle className="pr-8 text-2xl leading-8">
            More photos for {title}
          </DialogTitle>
          <DialogDescription>
            Plan the views you want, generate reference-based enhancements, and
            review them for product accuracy before adding them to the
            catalogue.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-7 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="space-y-4">
            <h2 className="font-semibold">Supplier references</h2>
            {images.map((image, index) => (
              <Image
                key={image}
                unoptimized
                src={image}
                alt={`${title}, supplier reference ${index + 1}`}
                width={600}
                height={600}
                className="max-h-64 w-full rounded-xl border object-contain"
              />
            ))}
            <label
              className="block text-sm font-semibold"
              htmlFor={`photo-reference-${productId || sku}`}
            >
              Add an actual supplier reference
            </label>
            <input
              id={`photo-reference-${productId || sku}`}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={
                busy || !status?.supplierReady || references.length >= 4
              }
              className="max-w-full text-sm"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void uploadReference(file);
              }}
            />
            <p className="text-sm leading-6 text-[#526b5e]">
              JPEG, PNG or WebP under 8 MB. A new reference can support a
              full-product, fastening or in-hand view.
            </p>
            {references.map((reference) => (
              <p key={reference.id} className="break-words text-sm">
                {reference.name}
              </p>
            ))}
          </aside>
          <div>
            <fieldset>
              <legend className="mb-3 text-lg font-semibold">
                How many additional photos would you like?
              </legend>
              <div className="flex flex-wrap gap-2">
                {photoQuantities.map((count) => (
                  <button
                    key={count}
                    type="button"
                    className={
                      quantity === count ? buttonClass : secondaryClass
                    }
                    disabled={busy}
                    aria-pressed={quantity === count}
                    onClick={() => {
                      setQuantity(count);
                      batchKey.current = null;
                    }}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Guided shot suggestions</h2>
              <div className="flex gap-3">
                <button
                  type="button"
                  className="min-h-11 font-semibold underline"
                  disabled={busy}
                  onClick={() => {
                    setSelected(views.map((view) => view.id));
                    batchKey.current = null;
                  }}
                >
                  Select all
                </button>
                <button
                  type="button"
                  className="min-h-11 underline"
                  disabled={busy}
                  onClick={() => {
                    setSelected([]);
                    batchKey.current = null;
                  }}
                >
                  Clear
                </button>
              </div>
            </div>
            {/AMALFI Bracelet/i.test(title) && (
              <p className="mt-3 leading-7 text-[#526b5e]">
                The supplied wrist photographs already show how this bracelet
                looks when worn. Prioritize a full view, stone close-up, clasp
                detail and a second supplied wrist angle.
              </p>
            )}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {views.map((view) => {
                const ready =
                  !view.supplierOnly &&
                  (!view.needsReference ||
                    (references.length > 0 &&
                      referenceViews.includes(view.id)));
                const outputs =
                  allocation?.shots.filter((shot) => shot.view.id === view.id)
                    .length || 0;
                return (
                  <div
                    key={view.id}
                    className={`rounded-xl border p-4 ${selected.includes(view.id) ? "border-[#175b47] bg-[#f0f6f2]" : "bg-white"}`}
                  >
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 size-5 shrink-0"
                        checked={selected.includes(view.id)}
                        disabled={busy}
                        onChange={() => toggle(view.id)}
                      />
                      <span>
                        <span className="block font-semibold">
                          {view.title}
                        </span>
                        <span className="mt-2 block text-sm leading-6 text-[#526b5e]">
                          {view.description}
                        </span>
                      </span>
                    </label>
                    <p className="mt-3 text-sm font-medium">
                      {ready
                        ? "AI-ready enhancement"
                        : "Supplier reference needed"}
                      {view.recommended ? " · Recommended" : ""}
                      {outputs
                        ? ` · ${outputs} image${outputs === 1 ? "" : "s"}`
                        : ""}
                    </p>
                    {view.needsReference &&
                      !view.supplierOnly &&
                      references.length > 0 && (
                        <label className="mt-3 flex items-start gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={referenceViews.includes(view.id)}
                            disabled={busy}
                            onChange={(event) => {
                              setReferenceViews((previous) =>
                                event.target.checked
                                  ? [...previous, view.id]
                                  : previous.filter((id) => id !== view.id),
                              );
                              batchKey.current = null;
                            }}
                          />
                          <span>
                            My added supplier reference shows this view.
                          </span>
                        </label>
                      )}
                  </div>
                );
              })}
            </div>
            {allocation?.supplierRequests.length ? (
              <section className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <h3 className="font-semibold">
                  Ask the supplier for these shots
                </h3>
                <p className="mt-2 text-sm leading-6">
                  These views need actual reference photographs. A measurement
                  photo should show the real product and ruler.
                </p>
                <button
                  type="button"
                  className={`${secondaryClass} mt-3`}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        `Please provide these additional photographs for ${title}:\n${allocation!.supplierRequests.map((view) => `- ${view.title}: ${view.description}`).join("\n")}`,
                      );
                      setMessage("Supplier photo request copied.");
                    } catch {
                      setError(
                        "Clipboard access was unavailable. You can select and copy the shot descriptions.",
                      );
                    }
                  }}
                >
                  Copy supplier photo request
                </button>
              </section>
            ) : null}
            {!status?.configured && status && (
              <p
                role="status"
                className="mt-5 rounded-xl border bg-[#f3f5f4] p-4 text-sm leading-6"
              >
                Gather’s image generator needs to be configured before it can
                generate images. You can plan the shots and prepare supplier
                requests now.
              </p>
            )}
            {status && !status.supplierReady && (
              <p className="mt-4 text-sm">
                Prepare this supplier’s catalogue workspace before uploading
                references or generating images.
              </p>
            )}
            {planError && (
              <p role="status" className="mt-4 text-amber-900">
                {planError}
              </p>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-4">
              <button
                type="button"
                className={buttonClass}
                disabled={
                  busy ||
                  !status?.configured ||
                  !status.supplierReady ||
                  !allocation?.shots.length ||
                  Boolean(planError) ||
                  (!images.length && !references.length)
                }
                onClick={() => void generate()}
              >
                {busy ? "Processing…" : `Generate ${quantity} review images`}
              </button>
              <p className="max-w-lg text-sm leading-6 text-[#526b5e]">
                Image generation has a separate monthly attempt allowance and
                variable API costs.{" "}
                {status?.allowance
                  ? `${status.allowance.remaining} image attempts remain. `
                  : ""}{" "}
                Generation uses the configured image API’s billing. Images stay
                private until you approve their accuracy and explicitly add them
                to the catalogue.
              </p>
            </div>
          </div>
        </div>
        <div aria-live="polite">
          {message && (
            <p role="status" className="rounded-lg bg-green-50 p-4">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-900">
              {error}
            </p>
          )}
        </div>
        {(status?.jobs.length || 0) > 0 && (
          <section className="border-t pt-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">
                Your private photo reviews
              </h2>
              <button
                type="button"
                className={secondaryClass}
                disabled={busy}
                onClick={() =>
                  void load().catch((reason) => setError(reason.message))
                }
              >
                Refresh status
              </button>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {status?.jobs.map((job) => (
                <article className="rounded-xl border p-4" key={job.id}>
                  {job.imageUrl && (
                    <Image
                      unoptimized
                      src={job.imageUrl}
                      alt={`${title}, AI-assisted ${job.title}`}
                      width={1024}
                      height={1024}
                      className="aspect-square w-full rounded-lg object-contain"
                    />
                  )}
                  <h3 className="mt-3 font-semibold">{job.title}</h3>
                  <p className="mt-2 text-sm">
                    AI-assisted · {job.status.replaceAll("_", " ")}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {job.status === "queued" && (
                      <button
                        type="button"
                        className={secondaryClass}
                        disabled={busy}
                        onClick={() => void updateJob("process", job.id)}
                      >
                        Generate queued image
                      </button>
                    )}
                    {["generating", "storing", "uncertain"].includes(
                      job.status,
                    ) && (
                      <button
                        type="button"
                        className={secondaryClass}
                        disabled={busy}
                        onClick={() => void updateJob("recover", job.id)}
                      >
                        Recover stored image
                      </button>
                    )}
                    {job.status === "review" && (
                      <>
                        <button
                          type="button"
                          className={buttonClass}
                          disabled={busy}
                          onClick={() => void updateJob("approve", job.id)}
                        >
                          Approve accuracy
                        </button>
                        <button
                          type="button"
                          className={secondaryClass}
                          disabled={busy}
                          onClick={() => void updateJob("reject", job.id)}
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {job.status === "approved" && !job.publishedUrl && (
                      <button
                        type="button"
                        className={buttonClass}
                        disabled={busy}
                        onClick={() => void updateJob("attach", job.id)}
                      >
                        Add approved photo to catalogue
                      </button>
                    )}
                    {job.publishedUrl && (
                      <p className="text-sm font-medium">
                        Added to the catalogue gallery
                      </p>
                    )}
                    {["failed", "uncertain"].includes(job.status) && (
                      <p className="text-sm leading-6 text-[#526b5e]">
                        This request will not be generated again automatically.
                        Review its status before explicitly requesting another
                        batch.
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
