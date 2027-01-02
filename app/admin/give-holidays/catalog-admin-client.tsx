"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  Leaf,
  LoaderCircle,
  MapPin,
  Plane,
  Plus,
  Save,
} from "lucide-react";
import { toast, Toaster } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Terms = {
  namedHotels?: string;
  bookingTerms?: string;
  demo?: boolean;
  nights?: string;
  guests?: string;
  validity?: string;
  blackoutDates?: string;
  inclusions?: string;
  restrictions?: string;
};
type TravelPackage = {
  id?: string;
  providerCode: string;
  destination: string;
  region: string;
  title: string;
  category: string;
  summary: string;
  imageUrl: string;
  galleryUrls: string[];
  fullDescription: string;
  included: string;
  notIncluded: string;
  wholesaleCostCents: number;
  platformMarkupCents: number;
  fairMarketValueCents: number;
  suggestedStartingBidCents: number;
  buyNowPriceCents: number;
  minimumSaleFloorCents: number;
  inventoryTotal: number;
  inventorySold: number;
  stayLength: string;
  occupancy: string;
  roomType: string;
  expirationDate: string;
  bookingLeadTimeDays: number;
  requiredTravelerDetails: string[];
  cancellationTerms: string;
  refundTerms: string;
  redemptionInstructions: string;
  supplierName: string;
  supplierReference: string;
  internalNotes: string;
  status: "draft" | "active" | "paused" | "sold_out" | "retired";
  isActive: boolean;
  directOfferEligible: boolean;
  directOfferAuthorizedQuantity: number;
  terms: Terms;
};

const emptyPackage: TravelPackage = {
  providerCode: "",
  destination: "",
  region: "",
  title: "",
  category: "Travel",
  summary: "",
  imageUrl: "",
  galleryUrls: [],
  fullDescription: "",
  included: "",
  notIncluded: "",
  wholesaleCostCents: 0,
  platformMarkupCents: 0,
  fairMarketValueCents: 0,
  suggestedStartingBidCents: 0,
  buyNowPriceCents: 0,
  minimumSaleFloorCents: 0,
  inventoryTotal: 1,
  inventorySold: 0,
  stayLength: "",
  occupancy: "",
  roomType: "",
  expirationDate: "",
  bookingLeadTimeDays: 0,
  requiredTravelerDetails: ["Traveler names", "Preferred dates"],
  cancellationTerms: "",
  refundTerms: "",
  redemptionInstructions: "",
  supplierName: "",
  supplierReference: "",
  internalNotes: "",
  status: "draft",
  isActive: false,
  directOfferEligible: false,
  directOfferAuthorizedQuantity: 0,
  terms: {},
};

const dollars = (cents: number) => (cents ? String(cents / 100) : "");
const cents = (value: string) => Math.round((Number(value) || 0) * 100);

export default function CatalogAdminClient() {
  const [packages, setPackages] = useState<TravelPackage[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [draft, setDraft] = useState<TravelPackage>(emptyPackage);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const selected = useMemo(
    () => packages.find((item) => item.id === selectedId),
    [packages, selectedId],
  );

  useEffect(() => {
    fetch("/api/admin/give-holidays")
      .then(async (response) => {
        const result = (await response.json()) as {
          packages?: TravelPackage[];
          error?: string;
        };
        if (!response.ok)
          throw new Error(result.error || "Unable to load catalog.");
        const list = result.packages || [];
        setPackages(list);
        if (list[0]?.id) setSelectedId(list[0].id);
      })
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (selected) setDraft(structuredClone(selected));
  }, [selected]);
  const update = (changes: Partial<TravelPackage>) =>
    setDraft((current) => ({ ...current, ...changes }));
  const updateTerms = (changes: Partial<Terms>) =>
    setDraft((current) => ({
      ...current,
      terms: { ...current.terms, ...changes },
    }));
  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch("/api/admin/give-holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const result = (await response.json()) as {
        package?: TravelPackage;
        error?: string;
      };
      if (!response.ok || !result.package)
        throw new Error(result.error || "Unable to save package.");
      setPackages((current) =>
        current.some((item) => item.id === result.package!.id)
          ? current.map((item) =>
              item.id === result.package!.id ? result.package! : item,
            )
          : [...current, result.package!].sort((a, b) =>
              a.destination.localeCompare(b.destination),
            ),
      );
      setSelectedId(result.package.id || "");
      toast.success("Travel package saved");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to save package.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#f8faf9] px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
      <Toaster richColors />
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <a
              href="/admin"
              className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground"
            >
              <ArrowLeft size={16} />
              Auction dashboard
            </a>
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-full bg-[#175b47] text-white">
                <Plane size={21} />
              </span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#648371]">
                  Gather platform admin
                </p>
                <h1 className="text-3xl font-semibold tracking-tight">
                  Give Holidays catalog
                </h1>
              </div>
            </div>
          </div>
          <Button
            variant="outline"
            onClick={() => {
              setSelectedId("");
              setDraft(emptyPackage);
            }}
          >
            <Plus size={16} />
            New package
          </Button>
        </header>
        <p className="mt-4 max-w-2xl leading-7 text-muted-foreground">
          Manage the source pricing and fulfillment terms nonprofits see when
          they add risk-free travel experiences. Draft packages never appear in
          the public catalog.
        </p>
        <div className="mt-8 grid gap-6 lg:grid-cols-[22rem_1fr]">
          <aside className="space-y-3">
            {loading ? (
              <div className="rounded-xl border bg-white p-6 text-sm text-muted-foreground">
                <LoaderCircle className="mb-3 animate-spin" />
                Loading catalog…
              </div>
            ) : (
              packages.map((item, index) => (
                <button
                  key={item.id}
                  onClick={() => setSelectedId(item.id || "")}
                  className={`w-full overflow-hidden rounded-xl border bg-white text-left transition ${selectedId === item.id ? "border-[#175b47] ring-1 ring-[#175b47]" : "hover:border-[#a8beae]"}`}
                >
                  <span
                    className={`block h-2 ${["bg-[#d68054]", "bg-[#2e7259]", "bg-[#8c653f]", "bg-[#5e607b]", "bg-[#197e85]", "bg-[#394957]"][index % 6]}`}
                  />
                  <span className="block p-4">
                    <span className="flex items-start justify-between gap-3">
                      <span className="font-semibold">{item.destination}</span>
                      <span
                        className={`rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wider ${item.isActive ? "bg-emerald-100 text-emerald-800" : "bg-muted text-muted-foreground"}`}
                      >
                        {item.isActive ? "Live" : item.status}
                      </span>
                    </span>
                    <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                      <MapPin size={12} />
                      {item.region} · {item.providerCode}
                    </span>
                  </span>
                </button>
              ))
            )}
          </aside>
          <section className="rounded-2xl border bg-white p-5 shadow-sm sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#648371]">
                  {draft.id ? "Package details" : "New package"}
                </p>
                <h2 className="mt-2 text-2xl font-semibold">
                  {draft.title || "Untitled travel package"}
                </h2>
              </div>
              {draft.isActive && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                  <Check size={13} />
                  Available
                </span>
              )}
            </div>
            <div className="mt-7 grid gap-5 sm:grid-cols-2">
              <Field label="Destination">
                <Input
                  value={draft.destination}
                  onChange={(e) => update({ destination: e.target.value })}
                />
              </Field>
              <Field label="Region">
                <Input
                  value={draft.region}
                  onChange={(e) => update({ region: e.target.value })}
                />
              </Field>
              <Field label="Package title" wide>
                <Input
                  value={draft.title}
                  onChange={(e) => update({ title: e.target.value })}
                />
              </Field>
              <Field label="Category / trip type">
                <Input
                  value={draft.category}
                  onChange={(e) => update({ category: e.target.value })}
                />
              </Field>
              <Field label="Give Holidays code">
                <Input
                  value={draft.providerCode}
                  onChange={(e) =>
                    update({ providerCode: e.target.value.toUpperCase() })
                  }
                />
              </Field>
              <Field label="Hero image URL" wide>
                <Input
                  value={draft.imageUrl}
                  onChange={(e) => update({ imageUrl: e.target.value })}
                  placeholder="https://…"
                />
              </Field>
              <Field label="Gallery URLs (one per line)" wide>
                <textarea
                  className="min-h-20 w-full rounded-md border p-3 text-sm"
                  value={draft.galleryUrls.join("\n")}
                  onChange={(e) =>
                    update({
                      galleryUrls: e.target.value
                        .split("\n")
                        .map((v) => v.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </Field>
              <Field label="Auction-card description" wide>
                <textarea
                  className="min-h-20 w-full rounded-md border p-3 text-sm"
                  value={draft.summary}
                  onChange={(e) => update({ summary: e.target.value })}
                />
              </Field>
              <Field label="Full package description" wide>
                <textarea
                  className="min-h-28 w-full rounded-md border p-3 text-sm"
                  value={draft.fullDescription}
                  onChange={(e) => update({ fullDescription: e.target.value })}
                />
              </Field>
            </div>
            <h3 className="mt-8 border-t pt-7 font-semibold">
              Pricing & availability
            </h3>
            <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <Money
                label="Wholesale cost (private)"
                value={draft.wholesaleCostCents}
                onChange={(value) => update({ wholesaleCostCents: value })}
              />
              <Money
                label="Gather markup (private)"
                value={draft.platformMarkupCents}
                onChange={(value) => update({ platformMarkupCents: value })}
              />
              <Money
                label="Fair-market value"
                value={draft.fairMarketValueCents}
                onChange={(value) => update({ fairMarketValueCents: value })}
              />
              <Money
                label="Suggested opening bid"
                value={draft.suggestedStartingBidCents}
                onChange={(value) =>
                  update({ suggestedStartingBidCents: value })
                }
              />
              <Money
                label="Minimum sale floor"
                value={draft.minimumSaleFloorCents}
                onChange={(value) => update({ minimumSaleFloorCents: value })}
              />
              <Money
                label="Optional Buy Now"
                value={draft.buyNowPriceCents}
                onChange={(value) => update({ buyNowPriceCents: value })}
              />
              <Field label="Packages available">
                <Input
                  type="number"
                  min="0"
                  value={draft.inventoryTotal}
                  onChange={(e) =>
                    update({ inventoryTotal: Number(e.target.value) })
                  }
                />
              </Field>
              <Field label="Packages sold">
                <Input
                  type="number"
                  min="0"
                  value={draft.inventorySold}
                  onChange={(e) =>
                    update({ inventorySold: Number(e.target.value) })
                  }
                />
              </Field>
            </div>
            <h3 className="mt-8 border-t pt-7 font-semibold">Package terms</h3>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <Field label="Stay length">
                <Input
                  value={draft.stayLength}
                  onChange={(e) => update({ stayLength: e.target.value })}
                  placeholder="5 nights"
                />
              </Field>
              <Field label="Occupancy">
                <Input
                  value={draft.occupancy}
                  onChange={(e) => update({ occupancy: e.target.value })}
                  placeholder="2 guests"
                />
              </Field>
              <Field label="Room type">
                <Input
                  value={draft.roomType}
                  onChange={(e) => update({ roomType: e.target.value })}
                />
              </Field>
              <Field label="Expiration date">
                <Input
                  type="date"
                  value={draft.expirationDate}
                  onChange={(e) => update({ expirationDate: e.target.value })}
                />
              </Field>
              <Field label="Booking lead time (days)">
                <Input
                  type="number"
                  min="0"
                  value={draft.bookingLeadTimeDays}
                  onChange={(e) =>
                    update({ bookingLeadTimeDays: Number(e.target.value) })
                  }
                />
              </Field>
              <Field label="Blackout dates">
                <Input
                  value={draft.terms.blackoutDates || ""}
                  onChange={(e) =>
                    updateTerms({ blackoutDates: e.target.value })
                  }
                />
              </Field>
              <Field label="What is included" wide>
                <textarea
                  className="min-h-24 w-full rounded-md border p-3 text-sm"
                  value={draft.included}
                  onChange={(e) => update({ included: e.target.value })}
                />
              </Field>
              <Field label="What is not included" wide>
                <textarea
                  className="min-h-24 w-full rounded-md border p-3 text-sm"
                  value={draft.notIncluded}
                  onChange={(e) => update({ notIncluded: e.target.value })}
                />
              </Field>
              <Field label="Restrictions" wide>
                <textarea
                  className="min-h-24 w-full rounded-md border p-3 text-sm"
                  value={draft.terms.restrictions || ""}
                  onChange={(e) =>
                    updateTerms({ restrictions: e.target.value })
                  }
                />
              </Field>
              <Field label="Required traveler details (one per line)" wide>
                <textarea
                  className="min-h-20 w-full rounded-md border p-3 text-sm"
                  value={draft.requiredTravelerDetails.join("\n")}
                  onChange={(e) =>
                    update({
                      requiredTravelerDetails: e.target.value
                        .split("\n")
                        .map((v) => v.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </Field>
              <Field label="Cancellation terms" wide>
                <textarea
                  className="min-h-20 w-full rounded-md border p-3 text-sm"
                  value={draft.cancellationTerms}
                  onChange={(e) =>
                    update({ cancellationTerms: e.target.value })
                  }
                />
              </Field>
              <Field label="Refund terms" wide>
                <textarea
                  className="min-h-20 w-full rounded-md border p-3 text-sm"
                  value={draft.refundTerms}
                  onChange={(e) => update({ refundTerms: e.target.value })}
                />
              </Field>
              <Field label="Redemption instructions" wide>
                <textarea
                  className="min-h-20 w-full rounded-md border p-3 text-sm"
                  value={draft.redemptionInstructions}
                  onChange={(e) =>
                    update({ redemptionInstructions: e.target.value })
                  }
                />
              </Field>
            </div>
            <h3 className="mt-8 border-t pt-7 font-semibold">
              Private supplier details
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Never shown to nonprofits or bidders.
            </p>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <Field label="Supplier name">
                <Input
                  value={draft.supplierName}
                  onChange={(e) => update({ supplierName: e.target.value })}
                />
              </Field>
              <Field label="Supplier reference">
                <Input
                  value={draft.supplierReference}
                  onChange={(e) =>
                    update({ supplierReference: e.target.value })
                  }
                />
              </Field>
              <Field label="Internal notes" wide>
                <textarea
                  className="min-h-20 w-full rounded-md border p-3 text-sm"
                  value={draft.internalNotes}
                  onChange={(e) => update({ internalNotes: e.target.value })}
                />
              </Field>
            </div>
            <div className="mt-8 grid gap-5 border-t pt-7 sm:grid-cols-2">
              <Field label="Catalog status">
                <select
                  className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                  value={draft.status}
                  onChange={(e) =>
                    update({
                      status: e.target.value as TravelPackage["status"],
                    })
                  }
                >
                  <option value="draft">Draft</option>
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                  <option value="sold_out">Sold out</option>
                  <option value="retired">Retired</option>
                </select>
              </Field>
              <label className="flex min-h-16 items-center justify-between gap-4 rounded-xl border p-4">
                <span>
                  <span className="block text-sm font-medium">
                    Show in nonprofit catalog
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Requires active status, cost, FMV, and availability.
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="size-5 accent-[#175b47]"
                  checked={draft.isActive}
                  onChange={(e) => update({ isActive: e.target.checked })}
                />
              </label>
              <label className="flex min-h-16 items-center justify-between gap-4 rounded-xl border p-4">
                <span>
                  <span className="block text-sm font-medium">
                    Eligible for Direct Fundraising Offers
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Allows nonprofits to create fixed-price offers.
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="size-5 accent-[#175b47]"
                  checked={draft.directOfferEligible}
                  onChange={(e) =>
                    update({ directOfferEligible: e.target.checked })
                  }
                />
              </label>
              <Field label="Authorized direct-offer quantity">
                <Input
                  type="number"
                  min="0"
                  max={Math.max(0, draft.inventoryTotal - draft.inventorySold)}
                  disabled={!draft.directOfferEligible}
                  value={draft.directOfferAuthorizedQuantity}
                  onChange={(e) =>
                    update({
                      directOfferAuthorizedQuantity: Number(e.target.value),
                    })
                  }
                />
              </Field>
            </div>
            <div className="mt-8 flex justify-end">
              <Button className="min-w-36" onClick={save} disabled={saving}>
                {saving ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <Save size={16} />
                )}{" "}
                {saving ? "Saving…" : "Save package"}
              </Button>
            </div>
          </section>
        </div>
        <footer className="mt-8 flex items-center gap-2 border-t pt-6 text-xs text-muted-foreground">
          <Leaf size={14} />
          Give Holidays pricing is internal. Bidders see the package
          description, terms, retail value, and auction price.
        </footer>
      </div>
    </main>
  );
}

function Field({
  label,
  wide = false,
  children,
}: {
  label: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label
      className={`block text-sm font-medium ${wide ? "sm:col-span-2" : ""}`}
    >
      {label}
      <span className="mt-2 block">{children}</span>
    </label>
  );
}
function Money({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <span className="mt-2 flex h-10 items-center overflow-hidden rounded-md border">
        <span className="border-r bg-muted px-3 text-sm text-muted-foreground">
          $
        </span>
        <input
          className="h-full min-w-0 flex-1 px-3 text-sm outline-none"
          inputMode="decimal"
          value={dollars(value)}
          onChange={(e) => onChange(cents(e.target.value))}
        />
      </span>
    </label>
  );
}
