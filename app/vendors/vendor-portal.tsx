"use client";
import {WorkspaceLoading} from "@/components/workspace-loading";
import ModuleAssistant from "@/components/module-assistant";
import Image from "next/image";
import ProductPhotoAssistant from "@/components/marketplace/product-photo-assistant";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  arrangements,
  categories,
  csvRows,
  type CatalogueProduct,
  type Collection,
  type SupplierProfile,
  type SupplierTerms,
  type SupplierApplication,
  type ReservationDetails,
} from "@/lib/marketplace";
import {
  Fields,
  MarketplaceLayout,
  marketplaceCommand,
  buttonClass,
  secondaryClass,
  inputClass,
  type Field,
  type FormValue,
  type CommandResult,
} from "@/components/marketplace/forms";

type Row = {
  id: string;
  supplier_id?: string;
  body: string;
  revision: number;
  available?: number;
  status?: string;
  details?: string;
  quantity?: number;
  nonprofit_id?: string;
  user_id?: string;
  revoked_at?: number;
  role?: string;
  record_id?: string;
  action?: string;
  detail?: string;
  created_at?: number;
  method?: string;
  reference?: string;
  settlement_id?: string;
  total_cents?: number;
  name?: string;
  profile?: string;
};
type Supplier = {
  id: string;
  slug: string;
  kind: string;
  status: string;
  profile: string;
  revision: number;
  stripe_account_id: string | null;
  electronic_approved: number;
};
export type PortalData = {
  admin: boolean;
  role?: string;
  suppliers: Supplier[];
  supplierId?: string;
  products: Row[];
  collections: Row[];
  terms: Row[];
  applications?: Row[];
  reservations: Row[];
  settlements: Row[];
  payments: Row[];
  access: Row[];
  members?: Row[];
  audit?: Row[];
  notifications?: Row[];
  assets?: { id: string; name: string; mime: string }[];
  nonprofits: { id: string; name: string }[];
  auctions: { id: string; name: string; nonprofitId: string }[];
};
const money = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "Awaiting price"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
      }).format(value / 100);
const parse = <T,>(row: Row): T => JSON.parse(row.body) as T;
const label = (value: string) => value.replaceAll("_", " ");
const sectionClass = "rounded-2xl border border-[#d5e1da] bg-white p-5 sm:p-7";

function EditForm({
  title,
  fields,
  initial,
  onSave,
  children,
  resetOnSuccess = false,
}: {
  title: string;
  fields: Field[];
  initial: Record<string, FormValue>;
  onSave: (values: Record<string, FormValue>) => Promise<void>;
  children?: React.ReactNode;
  resetOnSuccess?: boolean;
}) {
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave(values);
      if (resetOnSuccess) setValues(initial);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className={sectionClass} onSubmit={submit}>
      <h2 className="mb-5 text-xl font-semibold">{title}</h2>
      <Fields
        fields={fields}
        values={values}
        onChange={(key, value) =>
          setValues((previous) => ({ ...previous, [key]: value }))
        }
      />
      {children}
      {error && (
        <p role="alert" className="mt-4 text-red-800">
          {error}
        </p>
      )}
      <button className={`${buttonClass} mt-6`} disabled={busy}>
        {busy ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
function asValues(input: object): Record<string, FormValue> {
  return Object.fromEntries(
    Object.entries(input).filter(
      ([, value]) =>
        value === null ||
        ["string", "number", "boolean"].includes(typeof value) ||
        Array.isArray(value),
    ),
  );
}
const iso = (value: FormValue | undefined) =>
  value ? new Date(String(value)).toISOString() : null;
const localDate = (value: string | null | undefined) =>
  value
    ? new Date(Date.parse(value) - new Date(value).getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";
const lines = (value: FormValue | undefined) =>
  String(value || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
const productFields: Field[] = [
  { key: "title", label: "Product title", required: true },
  { key: "sku", label: "SKU / item code", required: true },
  {
    key: "category",
    label: "Category",
    type: "select",
    options: categories,
    required: true,
  },
  {
    key: "type",
    label: "Item type",
    type: "select",
    options: ["physical", "digital", "travel", "other"],
    required: true,
  },
  {
    key: "description",
    label: "Public product description",
    type: "textarea",
    required: true,
  },
  {
    key: "imagesText",
    label: "Approved image URLs, one per line",
    type: "textarea",
  },
  {
    key: "imageRights",
    label: "Image rights / permission reference",
    required: true,
  },
  {
    key: "auctionType",
    label: "Auction suitability",
    type: "select",
    options: ["silent", "live", "both"],
    required: true,
  },
  { key: "packageComposition", label: "Package composition", type: "textarea" },
  {
    key: "packageUnits",
    label: "Confirmed components per package (optional)",
    type: "number",
  },
  {
    key: "nonprofitCostCents",
    label: "Confidential nonprofit price in cents",
    type: "number",
  },
  {
    key: "acquisitionCostCents",
    label: "Confidential supplier acquisition cost in cents",
    type: "number",
  },
  {
    key: "publicValueCents",
    label: "Supplier-approved public descriptive value in cents",
    type: "number",
  },
  {
    key: "publicValueApproved",
    label:
      "Supplier explicitly approved this descriptive value for publication",
    type: "checkbox",
  },
  { key: "location", label: "Stock location" },
  {
    key: "status",
    label: "Catalogue status",
    type: "select",
    options: ["draft", "scheduled", "active", "inactive", "archived"],
  },
  {
    key: "approved",
    label: "Approved for catalogue publication",
    type: "checkbox",
  },
  {
    key: "availableFrom",
    label: "Availability / publication begins",
    type: "datetime-local",
  },
  {
    key: "availableUntil",
    label: "Availability / publication expires",
    type: "datetime-local",
  },
  {
    key: "blackoutsText",
    label: "Blackout dates, one YYYY-MM-DD per line",
    type: "textarea",
  },
  {
    key: "offerCostCents",
    label: "Promotional nonprofit price in cents",
    type: "number",
  },
  { key: "offerStartsAt", label: "Promotion begins", type: "datetime-local" },
  { key: "offerEndsAt", label: "Promotion expires", type: "datetime-local" },
];
function emptyProduct(supplierId: string): CatalogueProduct {
  return {
    sku: "",
    title: "",
    category: "Merchandise",
    description: "",
    images: [],
    imageRights: "",
    type: "physical",
    collectionId: null,
    packageComposition: "",
    packageUnits: null,
    auctionType: "both",
    publicValueCents: null,
    publicValueApproved: false,
    nonprofitCostCents: null,
    acquisitionCostCents: null,
    procurementCostCents: null,
    termsId: null,
    fulfillmentOwnerId: supplierId,
    status: "draft",
    approved: false,
    availableFrom: null,
    availableUntil: null,
    blackoutDates: [],
    location: "",
    offer: null,
  };
}
function productValues(product: CatalogueProduct): Record<string, FormValue> {
  return {
    ...asValues(product),
    imagesText: product.images.join("\n"),
    blackoutsText: product.blackoutDates.join("\n"),
    availableFrom: localDate(product.availableFrom),
    availableUntil: localDate(product.availableUntil),
    offerCostCents: product.offer?.costCents ?? null,
    offerStartsAt: localDate(product.offer?.startsAt),
    offerEndsAt: localDate(product.offer?.endsAt),
  };
}
function productFromValues(
  values: Record<string, FormValue>,
  supplierId: string,
  existing?: CatalogueProduct,
): CatalogueProduct {
  return {
    ...(existing || emptyProduct(supplierId)),
    ...values,
    images: lines(values.imagesText),
    blackoutDates: lines(values.blackoutsText),
    collectionId: String(values.collectionId || "") || null,
    termsId: String(values.termsId || "") || null,
    availableFrom: iso(values.availableFrom),
    availableUntil: iso(values.availableUntil),
    offer:
      values.offerCostCents !== null && values.offerCostCents !== undefined
        ? {
            costCents: Number(values.offerCostCents),
            startsAt: iso(values.offerStartsAt) || "",
            endsAt: iso(values.offerEndsAt) || "",
          }
        : null,
  } as CatalogueProduct;
}
export function ReservationCard({
  row,
  supplierView,
  onCommand,
}: {
  row: Row;
  supplierView: boolean;
  onCommand: (
    action: string,
    input: Record<string, unknown>,
  ) => Promise<CommandResult>;
}) {
  const details = JSON.parse(row.details || "{}") as ReservationDetails;
  const [expanded, setExpanded] = useState(false);
  const operations = supplierView
    ? [
        "confirm",
        "decline",
        "cancel",
        "dispatch",
        "fulfill",
        "return_receive",
        "close",
      ]
    : ["cancel", "receive", "return_dispatch"];
  return (
    <article className={sectionClass}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold">
            {details.accepted?.product.title || row.id}
          </h3>
          <p className="mt-2">
            {row.quantity} package(s) · {label(row.status || "")}
          </p>
        </div>
        <button
          className={secondaryClass}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Hide details" : "Manage reservation"}
        </button>
      </div>
      <p className="mt-3 text-sm">
        Event {new Date(details.eventDate).toLocaleString()} · Return due{" "}
        {details.expectedReturnAt
          ? new Date(details.expectedReturnAt).toLocaleDateString()
          : "Per agreement"}
      </p>
      {expanded && (
        <div className="mt-6 space-y-5">
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="font-semibold">Accepted unit cost</dt>
              <dd>{money(details.accepted?.product.nonprofitCostCents)}</dd>
            </div>
            <div>
              <dt className="font-semibold">Agreement</dt>
              <dd>{details.accepted?.terms.version}</dd>
            </div>
            <div>
              <dt className="font-semibold">Ship to</dt>
              <dd className="whitespace-pre-wrap">{details.shipTo}</dd>
            </div>
            <div>
              <dt className="font-semibold">Fulfillment</dt>
              <dd className="whitespace-pre-wrap">
                {details.accepted?.terms.fulfillment}
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Outbound shipment</dt>
              <dd>
                {details.outboundCarrier} {details.outboundTracking}
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Return shipment</dt>
              <dd>
                {details.returnCarrier} {details.returnTracking}
              </dd>
            </div>
          </dl>
          {details.discrepancy && (
            <p className="rounded-lg bg-amber-50 p-4">
              Receipt discrepancy {details.discrepancy}
            </p>
          )}
          {details.exception && (
            <p className="rounded-lg bg-amber-50 p-4">
              Inspection exception {details.exception}
            </p>
          )}
          <EditForm
            title="Update logistics"
            initial={{
              operation: "",
              reason: "",
              carrier: "",
              tracking: "",
              discrepancy: "",
              receiptQuantity: null,
              restockQuantity: 0,
              exception: "",
            }}
            fields={[
              {
                key: "operation",
                label: "Action",
                type: "select",
                options: operations,
                required: true,
              },
              { key: "carrier", label: "Carrier" },
              { key: "tracking", label: "Tracking reference" },
              {
                key: "reason",
                label: "Reason / authorization",
                type: "textarea",
              },
              {
                key: "discrepancy",
                label: "Receipt discrepancies",
                type: "textarea",
              },
              {
                key: "receiptQuantity",
                label: "Packages physically received (outbound or return)",
                type: "number",
              },
              {
                key: "restockQuantity",
                label: "Inspected packages fit for resale",
                type: "number",
              },
              {
                key: "exception",
                label: "Missing / damaged inventory exception",
                type: "textarea",
              },
            ]}
            onSave={async (values) => {
              await onCommand("transition", {
                id: row.id,
                revision: row.revision,
                data: values,
              });
            }}
          />
          {!supplierView && (
            <EditForm
              title="Add confirmed inventory as auction drafts"
              initial={{
                startingBidCents: null,
                incrementCents: null,
                publicValueCents: null,
                auctionType: "",
              }}
              fields={[
                {
                  key: "startingBidCents",
                  label: "Your starting bid in cents",
                  type: "number",
                  required: true,
                },
                {
                  key: "incrementCents",
                  label: "Your bid increment in cents",
                  type: "number",
                  required: true,
                },
                {
                  key: "publicValueCents",
                  label: "Your approved public item value in cents",
                  type: "number",
                  required: true,
                },
                {
                  key: "auctionType",
                  label: "Auction type",
                  type: "select",
                  options: ["silent", "live"],
                  required: true,
                },
              ]}
              onSave={async (values) => {
                await onCommand("integrate", { id: row.id, data: values });
              }}
            />
          )}
          <button
            className={secondaryClass}
            onClick={() =>
              void onCommand("reconcile", { id: row.id }).catch(() => undefined)
            }
          >
            Generate or reconcile supplier settlement
          </button>
          {!supplierView && (
            <button
              className={`${secondaryClass} ml-3`}
              onClick={() =>
                void onCommand("sync_auction", { id: row.id }).catch(
                  () => undefined,
                )
              }
            >
              Sync auction record
            </button>
          )}
        </div>
      )}
    </article>
  );
}
export function SettlementCard({
  row,
  payments,
  supplierView,
  onCommand,
}: {
  row: Row;
  payments: Row[];
  supplierView: boolean;
  onCommand: (
    action: string,
    input: Record<string, unknown>,
  ) => Promise<CommandResult>;
}) {
  const body = parse<{
    title: string;
    quantity: number;
    unitCents: number;
    shippingCents: number;
    dueAt: string;
    terms: SupplierTerms;
  }>(row);
  const matching = payments.filter(
    (payment) => payment.settlement_id === row.id,
  );
  return (
    <article className={sectionClass}>
      <h3 className="text-xl font-semibold">{body.title}</h3>
      <p className="mt-2 text-lg">
        {money(row.total_cents)} · {label(row.status || "")}
      </p>
      <p className="mt-3">
        {body.quantity} owed × {money(body.unitCents)} +{" "}
        {money(body.shippingCents)} agreed shipping
      </p>
      <p className="mt-2">Due {new Date(body.dueAt).toLocaleDateString()}</p>
      {body.terms.paymentMethods.includes("check") && (
        <div className="mt-4 rounded-lg bg-[#f0f5f2] p-4">
          <p className="font-semibold">
            Mail checks directly to {body.terms.checkPayee}
          </p>
          <p className="mt-2 whitespace-pre-wrap">{body.terms.checkAddress}</p>
        </div>
      )}
      {matching.map((payment) => (
        <div key={payment.id} className="mt-4 border-t pt-3">
          <p>
            {label(payment.method || "")} · {label(payment.status || "")} ·{" "}
            {payment.reference}
          </p>
          {["card", "ach"].includes(payment.method || "") && (
            <button
              className={`${secondaryClass} mt-3 mr-3`}
              onClick={() =>
                void onCommand("refresh_payment", { id: payment.id }).catch(
                  () => undefined,
                )
              }
            >
              Refresh verified payment status
            </button>
          )}
          {!supplierView &&
            payment.status === "pending" &&
            ["card", "ach"].includes(payment.method || "") && (
              <button
                className={`${secondaryClass} mt-3`}
                onClick={() =>
                  void onCommand("cancel_checkout", { id: payment.id }).catch(
                    () => undefined,
                  )
                }
              >
                Cancel open checkout
              </button>
            )}
          {supplierView &&
            payment.status === "paid" &&
            ["card", "ach"].includes(payment.method || "") && (
              <button
                className={`${secondaryClass} mt-3`}
                onClick={() => {
                  const reason = window.prompt(
                    "Reason for full supplier-payment refund",
                  );
                  if (reason)
                    void onCommand("refund", {
                      id: row.id,
                      data: { paymentId: payment.id, reason },
                    }).catch(() => undefined);
                }}
              >
                Request full electronic refund
              </button>
            )}
        </div>
      ))}
      {!supplierView && (
        <div className="mt-5 flex flex-wrap gap-3">
          {(["card", "ach"] as const)
            .filter((method) => body.terms.paymentMethods.includes(method))
            .map((method) => (
              <button
                key={method}
                className={buttonClass}
                onClick={() =>
                  void onCommand("checkout", { id: row.id, data: { method } })
                    .then((result) => {
                      if (result.url) window.location.assign(result.url);
                    })
                    .catch(() => undefined)
                }
              >
                Pay by {method === "ach" ? "ACH" : "card"}
              </button>
            ))}
        </div>
      )}
      <details className="mt-5">
        <summary className="cursor-pointer font-semibold">
          Manage payment record or dispute
        </summary>
        <div className="mt-4">
          <EditForm
            title="Settlement reconciliation"
            initial={{
              operation: "",
              reference: "",
              reason: "",
              paymentId: "",
            }}
            fields={[
              {
                key: "operation",
                label: "Action",
                type: "select",
                options: supplierView
                  ? [
                      "record_check",
                      "record_external",
                      "record_manual_refund",
                      "received",
                      "cleared",
                      "failed",
                      "dispute",
                      "resolve_dispute",
                    ]
                  : ["record_check", "mailed", "dispute"],
                required: true,
              },
              {
                key: "reference",
                label: "Check number / payment / authorization reference",
                required: true,
              },
              {
                key: "paymentId",
                label: "Existing payment for status updates",
                type: "select",
                options: matching.map((payment) => ({
                  value: payment.id,
                  label: `${payment.method} ${payment.reference || payment.id.slice(0, 8)}`,
                })),
              },
              {
                key: "reason",
                label: "Verification / reason",
                type: "textarea",
                required: true,
              },
            ]}
            onSave={async (values) => {
              await onCommand("settlement", { id: row.id, data: values });
            }}
          />
        </div>
      </details>
    </article>
  );
}

export default function VendorPortal() {
  const [data, setData] = useState<PortalData | null>(null);
  const [supplierId, setSupplierId] = useState("");
  const [tab, setTab] = useState("Overview");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [showProduct, setShowProduct] = useState(false);
  const [importRows, setImportRows] = useState<CatalogueProduct[]>([]);
  const [preview, setPreview] = useState<CommandResult | null>(null);
  const [importKey, setImportKey] = useState("");
  const load = useCallback(async () => {
    const response = await fetch(
      `/api/marketplace?scope=portal${supplierId ? `&supplier=${encodeURIComponent(supplierId)}` : ""}`,
      { cache: "no-store" },
    );
    const body = (await response.json()) as PortalData & { error?: string };
    if (!response.ok) throw Error(body.error || "Unable to load marketplace.");
    setData(body);
  }, [supplierId]);
  useEffect(() => {
    // Remote data updates are asynchronous and follow the selected organization.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load().catch((reason) => setError(reason.message));
  }, [load]);
  async function run(action: string, input: Record<string, unknown> = {}) {
    setError("");
    setMessage("");
    try {
      const result = await marketplaceCommand(action, {
        supplierId: supplierId || data?.supplierId,
        ...input,
      });
      await load();
      setMessage(
        typeof result.warning === "string" ? result.warning : "Saved.",
      );
      return result;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Update failed.");
      throw reason;
    }
  }
  const selectedId = supplierId || data?.supplierId || "";
  const supplier = data?.suppliers.find((value) => value.id === selectedId);
  const profile = supplier
    ? (JSON.parse(supplier.profile) as SupplierProfile)
    : null;
  const tabs = [
    "Overview",
    "Products",
    "Collections",
    "Reservations",
    "Settlements",
    "Profile",
    ...(data?.role === "owner" && !data.admin ? ["Team"] : []),
    ...(data?.admin
      ? ["Applications", "Terms", "Pricing access", "Team", "Audit"]
      : []),
  ];
  if (!data)
    return (
      <MarketplaceLayout title="Vendor Portal">
        {error?<p role="alert">{error}</p>:<WorkspaceLoading inline label="Loading your supplier workspace…"/>}
      </MarketplaceLayout>
    );
  const product = editing
    ? parse<CatalogueProduct>(editing)
    : emptyProduct(selectedId);
  const allProductFields = [
    ...productFields,
    {
      key: "collectionId",
      label: "Collection",
      type: "select" as const,
      options: data.collections.map((row) => ({
        value: row.id,
        label: parse<Collection>(row).name,
      })),
    },
    {
      key: "termsId",
      label: "Approved agreement",
      type: "select" as const,
      options: data.terms.map((row) => ({
        value: row.id,
        label: parse<SupplierTerms>(row).version,
      })),
    },
    ...(supplier?.kind === "gather"
      ? [
          {
            key: "procurementCostCents",
            label: "Gather-only procurement cost in cents",
            type: "number" as const,
          },
        ]
      : []),
  ];
  return (
    <MarketplaceLayout
      title={
        data.admin ? "Supplier marketplace administration" : "Vendor Portal"
      }
      description="Manage your collections, inventory, reservations, fulfillment and supplier settlement."
    >
      {selectedId&&<div className="mb-5 flex justify-end"><ModuleAssistant selection={{module:"supplier",supplierId:selectedId}}/></div>}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <label className="min-w-64 font-medium">
          Inventory owner
          <select
            className={inputClass}
            value={selectedId}
            onChange={(event) => {
              setSupplierId(event.target.value);
              setEditing(null);
              setShowProduct(false);
              setPreview(null);
            }}
          >
            <option value="">Choose supplier</option>
            {data.suppliers.map((row) => (
              <option key={row.id} value={row.id}>
                {(JSON.parse(row.profile) as SupplierProfile).name}{" "}
                {row.kind === "gather" ? "(Gather inventory)" : ""}
              </option>
            ))}
          </select>
        </label>
        {data.admin && (
          <button
            className={secondaryClass}
            onClick={() => void run("initialize").catch(() => undefined)}
          >
            Prepare Gather and Jewels draft workspaces
          </button>
        )}
      </div>
      <div aria-live="polite">
        {message && (
          <p
            role="status"
            className="mb-5 rounded-lg border border-green-200 bg-green-50 p-4"
          >
            {message}
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-red-900"
          >
            {error}
          </p>
        )}
      </div>
      <nav className="mb-7 flex flex-wrap gap-2" aria-label="Vendor workspace">
        {tabs.map((value) => (
          <button
            key={value}
            className={tab === value ? buttonClass : secondaryClass}
            onClick={() => setTab(value)}
            aria-current={tab === value ? "page" : undefined}
          >
            {value}
          </button>
        ))}
      </nav>
      {tab === "Overview" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              [
                "Available packages",
                data.products.reduce(
                  (sum, row) => sum + (row.available || 0),
                  0,
                ),
              ],
              [
                "Open reservations",
                data.reservations.filter(
                  (row) =>
                    !["closed", "cancelled", "declined"].includes(
                      row.status || "",
                    ),
                ).length,
              ],
              [
                "Expected returns",
                data.reservations.filter((row) =>
                  [
                    "shipped",
                    "on_consignment",
                    "return_pending",
                    "inspection",
                  ].includes(row.status || ""),
                ).length,
              ],
              [
                "Unpaid settlements",
                data.settlements.filter((row) =>
                  ["due", "overdue", "payment_pending"].includes(
                    row.status || "",
                  ),
                ).length,
              ],
            ].map(([name, value]) => (
              <div key={name} className={sectionClass}>
                <p className="text-[#526b5e]">{name}</p>
                <p className="mt-3 text-3xl font-semibold">{value}</p>
              </div>
            ))}
          </div>
          <section className={sectionClass}>
            <h2 className="text-xl font-semibold">Operational readiness</h2>
            <p className="mt-3">
              {profile?.name || "Choose an inventory owner to begin."}
            </p>
            <ul className="mt-4 list-disc space-y-3 pl-5">
              <li>Supplier status {supplier?.status || "Awaiting setup"}</li>
              <li>Public profile {profile?.publication || "Draft"}</li>
              <li>{data.terms.length} approved agreement version(s)</li>
              <li>
                Stripe account{" "}
                {supplier?.stripe_account_id
                  ? "Created; Stripe verifies capability before payment"
                  : "Awaiting onboarding"}
              </li>
              <li>
                Electronic funds flow{" "}
                {supplier?.electronic_approved
                  ? "Approved"
                  : "Awaiting documented approval"}
              </li>
            </ul>
            <a
              href="/marketplace"
              className="mt-6 inline-block font-semibold underline"
            >
              Open nonprofit marketplace
            </a>
            <button
              className={`${secondaryClass} ml-4 mt-4`}
              disabled={!supplier}
              onClick={() =>
                void run("send_due_reminders").catch(() => undefined)
              }
            >
              Send due return and settlement reminders
            </button>
            {data.admin && (
              <a
                href="/admin/suppliers/catalogue-review"
                className="ml-5 mt-6 inline-block font-semibold underline"
              >
                Review Jewels source catalogue
              </a>
            )}
          </section>
        </div>
      )}
      {tab === "Products" && (
        <div className="space-y-6">
          <button
            className={buttonClass}
            disabled={!supplier}
            onClick={() => {
              setEditing(null);
              setShowProduct(true);
            }}
          >
            Create product
          </button>
          {showProduct && (
            <EditForm
              key={editing?.id || `new-${selectedId}`}
              title={editing ? "Edit product" : "Create product"}
              fields={allProductFields}
              initial={productValues(product)}
              onSave={async (values) => {
                await run("save_product", {
                  id: editing?.id,
                  revision: editing?.revision || 0,
                  data: productFromValues(values, selectedId, product),
                });
                setShowProduct(false);
                setEditing(null);
              }}
            >
              <p className="mt-4 text-sm leading-6 text-[#526b5e]">
                Stock is received separately with a reason. Accepted
                reservations retain their existing descriptions and terms.
              </p>
            </EditForm>
          )}
          <div className="grid gap-5 lg:grid-cols-2">
            {data.products.map((row) => {
              const body = parse<CatalogueProduct>(row);
              return (
                <article key={row.id} className={sectionClass}>
                  {body.images[0] && (
                    <Image
                      unoptimized
                      width={1200}
                      height={1200}
                      src={body.images[0]}
                      alt={body.title}
                      className="mb-4 aspect-[4/3] w-full rounded-xl object-contain"
                    />
                  )}
                  <h2 className="text-xl font-semibold">{body.title}</h2>
                  <ModuleAssistant selection={{module:"supplier",supplierId:selectedId,recordId:row.id}} label="Improve this listing with AI"/>
                  {body.type === "physical" && (
                    <ProductPhotoAssistant
                      supplierId={selectedId}
                      productId={row.id}
                      title={body.title}
                      images={body.images}
                    />
                  )}
                  <p className="mt-2">
                    {body.sku} · {label(body.status)} · {row.available}{" "}
                    available
                  </p>
                  <p className="mt-3">
                    Confidential nonprofit price{" "}
                    {money(body.nonprofitCostCents)}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button
                      className={secondaryClass}
                      onClick={() => {
                        setEditing(row);
                        setShowProduct(true);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Edit
                    </button>
                    <button
                      className={secondaryClass}
                      onClick={() =>
                        void run("duplicate_product", { id: row.id }).catch(
                          () => undefined,
                        )
                      }
                    >
                      Duplicate
                    </button>
                  </div>
                  <details className="mt-5">
                    <summary className="cursor-pointer font-semibold">
                      Receive or adjust stock
                    </summary>
                    <div className="mt-4">
                      <EditForm
                        title="Stock movement"
                        resetOnSuccess
                        initial={{
                          delta: null,
                          reason: "",
                          procurementReference: "",
                        }}
                        fields={[
                          {
                            key: "delta",
                            label: "Packages received (+) or adjusted (−)",
                            type: "number",
                            required: true,
                          },
                          {
                            key: "reason",
                            label: "Adjustment reason",
                            required: true,
                          },
                          ...(supplier?.kind === "gather"
                            ? [
                                {
                                  key: "procurementReference",
                                  label: "Procurement / receipt reference",
                                  required: true,
                                },
                              ]
                            : []),
                        ]}
                        onSave={async (values) => {
                          await run("stock", {
                            id: row.id,
                            revision: row.revision,
                            data: values,
                          });
                        }}
                      />
                    </div>
                  </details>
                </article>
              );
            })}
          </div>
          <section className={sectionClass}>
            <h2 className="text-xl font-semibold">Bulk product import</h2>
            <p className="mt-3 leading-7">
              Import a UTF-8 CSV with title, sku, category, description, images
              and optional nonprofitCostCents. Separate image URLs with a
              vertical bar. Every row is validated and imported as a draft.
            </p>
            <label className="mt-4 block font-medium" htmlFor="catalogue-csv">
              Choose catalogue CSV
            </label>
            <input
              id="catalogue-csv"
              type="file"
              accept=".csv,text/csv"
              className="mt-3 max-w-full"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                try {
                  if (file.size > 1_000_000)
                    throw Error("Use a CSV under 1 MB.");
                  const rows = csvRows(await file.text());
                  const headers = rows.shift() || [];
                  const objects = rows.map((row) =>
                    Object.fromEntries(
                      headers.map((header, index) => [
                        header.trim(),
                        row[index] || "",
                      ]),
                    ),
                  );
                  const parsed = objects.map(
                    (row) =>
                      ({
                        ...emptyProduct(selectedId),
                        ...row,
                        images: (row.images || "").split("|").filter(Boolean),
                        nonprofitCostCents: row.nonprofitCostCents
                          ? Number(row.nonprofitCostCents)
                          : null,
                        imageRights: row.imageRights || "",
                        packageUnits: row.packageUnits
                          ? Number(row.packageUnits)
                          : null,
                        publicValueCents: row.publicValueCents
                          ? Number(row.publicValueCents)
                          : null,
                        publicValueApproved: false,
                      }) as CatalogueProduct,
                  );
                  setImportRows(parsed);
                  setImportKey(crypto.randomUUID());
                  setPreview(
                    await run("import_preview", { data: { rows: parsed } }),
                  );
                } catch (reason) {
                  setError(
                    reason instanceof Error
                      ? reason.message
                      : "Invalid import.",
                  );
                }
              }}
            />
            {preview && (
              <div className="mt-5">
                <p>
                  {importRows.length} row(s).{" "}
                  {preview.valid
                    ? "All rows passed validation."
                    : "Correct the CSV errors before importing."}
                </p>
                <div className="mt-3 max-h-72 overflow-auto rounded-lg bg-[#f5f8f6] p-4 text-sm">
                  <pre className="whitespace-pre-wrap">
                    {JSON.stringify(preview.rows, null, 2)}
                  </pre>
                </div>
                <button
                  className={`${buttonClass} mt-4`}
                  disabled={!preview.valid}
                  onClick={() =>
                    void run("import_confirm", {
                      key: importKey,
                      data: { rows: importRows, digest: preview.digest },
                    })
                      .then(() => {
                        setPreview(null);
                        setImportRows([]);
                      })
                      .catch(() => undefined)
                  }
                >
                  Confirm draft import
                </button>
              </div>
            )}
          </section>
        </div>
      )}
      {tab === "Collections" && (
        <div className="space-y-6">
          <EditForm
            key={`collection-new-${selectedId}`}
            title="Create collection"
            initial={{
              name: "",
              description: "",
              auctionType: "silent",
              expectedPieces: null,
              startsAt: "",
              endsAt: "",
              status: "draft",
            }}
            fields={collectionFields}
            onSave={async (values) => {
              await run("save_collection", {
                data: {
                  ...values,
                  startsAt: iso(values.startsAt),
                  endsAt: iso(values.endsAt),
                },
              });
            }}
          />
          {data.collections.map((row) => {
            const body = parse<Collection>(row);
            return (
              <EditForm
                key={`${row.id}-${row.revision}`}
                title={body.name}
                initial={{
                  ...asValues(body),
                  startsAt: localDate(body.startsAt),
                  endsAt: localDate(body.endsAt),
                }}
                fields={collectionFields}
                onSave={async (values) => {
                  await run("save_collection", {
                    id: row.id,
                    revision: row.revision,
                    data: {
                      ...values,
                      startsAt: iso(values.startsAt),
                      endsAt: iso(values.endsAt),
                    },
                  });
                }}
              />
            );
          })}
        </div>
      )}
      {tab === "Reservations" && (
        <div className="space-y-5">
          {!data.reservations.length && (
            <p className={sectionClass}>
              Reservation requests will appear here.
            </p>
          )}
          {data.reservations.map((row) => (
            <ReservationCard
              key={`${row.id}-${row.revision}`}
              row={row}
              supplierView
              onCommand={run}
            />
          ))}
        </div>
      )}
      {tab === "Settlements" && (
        <div className="space-y-5">
          {!data.settlements.length && (
            <p className={sectionClass}>
              Reconcile closed auction reservations to generate supplier
              settlements.
            </p>
          )}
          {data.settlements.map((row) => (
            <SettlementCard
              key={`${row.id}-${row.revision}`}
              row={row}
              payments={data.payments}
              supplierView
              onCommand={run}
            />
          ))}
        </div>
      )}
      {tab === "Profile" && supplier && profile && (
        <div className="space-y-6">
          <EditForm
            key={`${supplier.id}-${supplier.revision}`}
            title="Partner profile and publication"
            initial={{
              ...asValues(profile),
              imagesText: profile.images.join("\n"),
              status: supplier.status,
            }}
            fields={[
              { key: "name", label: "Public company name", required: true },
              { key: "biography", label: "Public biography", type: "textarea" },
              { key: "website", label: "Company website", type: "url" },
              { key: "logo", label: "Authorized logo URL", type: "url" },
              {
                key: "imagesText",
                label: "Approved public image URLs, one per line",
                type: "textarea",
              },
              {
                key: "contactEmail",
                label: "Operational contact email",
                type: "email",
                required: true,
              },
              {
                key: "accountingEmail",
                label: "Accounting contact email",
                type: "email",
              },
              {
                key: "publicConsent",
                label: "Supplier authorizes approved public partner content",
                type: "checkbox",
              },
              {
                key: "rightsReference",
                label: "Supplier content authorization reference",
              },
              ...(data.admin
                ? [
                    {
                      key: "publication",
                      label: "Public profile approval",
                      type: "select" as const,
                      options: ["draft", "approved", "revoked"],
                    },
                    {
                      key: "status",
                      label: "Supplier status",
                      type: "select" as const,
                      options: ["draft", "approved", "active", "suspended"],
                    },
                    {
                      key: "designation",
                      label: "Approved partner designation",
                    },
                    {
                      key: "selfPublish",
                      label:
                        "Allow supplier catalogue publication after initial review",
                      type: "checkbox" as const,
                    },
                    {
                      key: "jewelryApprovalReference",
                      label:
                        "Explicit jewelry exclusivity change approval, if applicable",
                    },
                  ]
                : []),
            ]}
            onSave={async (values) => {
              await run("save_profile", {
                revision: supplier.revision,
                data: {
                  profile: {
                    ...profile,
                    ...values,
                    images: lines(values.imagesText),
                  },
                  status: values.status,
                },
              });
            }}
          />
          <section className={sectionClass}>
            <h2 className="text-xl font-semibold">Secure payment setup</h2>
            <p className="mt-3 leading-7">
              Stripe collects payment-provider identity and banking details
              during hosted onboarding. Accepted agreement methods and approved
              funds flow control electronic collection.
            </p>
            <button
              className={`${buttonClass} mt-5`}
              onClick={() =>
                void run("connect")
                  .then((result) => {
                    if (result.url) window.location.assign(result.url);
                  })
                  .catch(() => undefined)
              }
            >
              Open Stripe onboarding
            </button>
          </section>
          {data.admin && (
            <EditForm
              title="Electronic funds flow authorization"
              initial={{ approved: false, reference: "" }}
              fields={[
                {
                  key: "approved",
                  label:
                    "Approved distinct nonprofit-to-supplier direct charge",
                  type: "checkbox",
                },
                {
                  key: "reference",
                  label: "Approved commercial / funds-flow reference",
                  type: "textarea",
                  required: true,
                },
              ]}
              onSave={async (values) => {
                await run("electronic_approval", { data: values });
              }}
            />
          )}
          <AssetTools
            key={selectedId}
            supplierId={selectedId}
            existing={data.assets || []}
            onError={setError}
          />
        </div>
      )}
      {tab === "Applications" && (
        <div className="space-y-5">
          {!data.applications?.length && (
            <p className={sectionClass}>
              Submitted applications will appear here.
            </p>
          )}
          {data.applications?.map((row) => {
            const application = parse<SupplierApplication>(row);
            return (
              <article key={row.id} className={sectionClass}>
                <h2 className="text-2xl font-semibold">
                  {application.legalName}
                </h2>
                <p className="mt-2">
                  {label(row.status || "")} · {application.contactEmail}
                </p>
                <details className="mt-5">
                  <summary className="cursor-pointer font-semibold">
                    Review submitted answers and materials
                  </summary>
                  <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                    {Object.entries(application)
                      .filter(([key]) => key !== "assetIds")
                      .map(([key, value]) => (
                        <div key={key}>
                          <dt className="text-sm font-medium text-[#526b5e]">
                            {key}
                          </dt>
                          <dd className="mt-1 break-words whitespace-pre-wrap">
                            {Array.isArray(value)
                              ? value.join(", ")
                              : String(value ?? "")}
                          </dd>
                        </div>
                      ))}
                  </dl>
                  {application.assetIds.map((assetId, index) => (
                    <a
                      key={assetId}
                      className="mt-4 mr-5 inline-block underline"
                      href={`/api/marketplace/assets?id=${assetId}`}
                    >
                      Download private material {index + 1}
                    </a>
                  ))}
                </details>
                <div className="mt-5">
                  <EditForm
                    title="Administrator review"
                    initial={{
                      status: row.status || "pending",
                      reason: "",
                      jewelryApprovalReference: "",
                      matchJewels: false,
                    }}
                    fields={[
                      {
                        key: "status",
                        label: "Review decision",
                        type: "select",
                        options: ["pending", "approved", "declined"],
                        required: true,
                      },
                      {
                        key: "reason",
                        label: "Review reason / agreement status",
                        type: "textarea",
                        required: true,
                      },
                      {
                        key: "matchJewels",
                        label:
                          "This is the actual Jewels With a Purpose application",
                        type: "checkbox",
                      },
                      {
                        key: "jewelryApprovalReference",
                        label:
                          "Confirmed exclusivity change, for other jewelry suppliers",
                      },
                    ]}
                    onSave={async (values) => {
                      await run("review_application", {
                        id: row.id,
                        revision: row.revision,
                        supplierId: values.matchJewels
                          ? "jewels-with-a-purpose"
                          : undefined,
                        data: values,
                      });
                    }}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}
      {tab === "Terms" && (
        <div className="space-y-6">
          <p className={sectionClass}>
            Enter confirmed supplier terms and their agreement reference. Each
            saved agreement is immutable. Products may select a newer version
            without changing existing commitments.
          </p>
          <EditForm
            key={`terms-${selectedId}`}
            title="Record approved agreement"
            initial={{
              version: "",
              agreementReference: "",
              approved: false,
              arrangement: "physical_consignment",
              fulfillment: "",
              leadDays: null,
              returnDays: null,
              outboundPayer: "",
              returnPayer: "",
              damagePolicy: "",
              cancellationPolicy: "",
              paymentTerms: "",
              paymentDays: null,
              shippingCents: null,
              shippingChargeBasis: "",
              paymentMethods: [],
              checkPayee: "",
              checkAddress: "",
              settlementBasis: "",
              paymentTiming: "after_reconciliation",
              donatedChargeAuthorized: false,
              currency: "usd",
            }}
            fields={termsFields}
            onSave={async (values) => {
              await run("save_terms", { data: values });
            }}
          />
          {data.terms.map((row) => {
            const terms = parse<SupplierTerms>(row);
            return (
              <section key={row.id} className={sectionClass}>
                <h2 className="text-xl font-semibold">{terms.version}</h2>
                <p className="mt-3">{terms.agreementReference}</p>
                <p className="mt-3 whitespace-pre-wrap">{terms.fulfillment}</p>
                <p className="mt-3">{terms.paymentTerms}</p>
              </section>
            );
          })}
        </div>
      )}
      {tab === "Pricing access" && (
        <div className="space-y-6">
          <EditForm
            title="Nonprofit verification"
            initial={{ nonprofitId: "", status: "pending", evidence: "" }}
            fields={[
              {
                key: "nonprofitId",
                label: "Nonprofit",
                type: "select",
                options: data.nonprofits.map((row) => ({
                  value: row.id,
                  label: row.name,
                })),
                required: true,
              },
              {
                key: "status",
                label: "Verification status",
                type: "select",
                options: ["pending", "verified", "rejected"],
                required: true,
              },
              {
                key: "evidence",
                label: "Verification evidence / source reference",
                type: "textarea",
                required: true,
              },
            ]}
            onSave={async (values) => {
              await run("verify_nonprofit", { data: values });
            }}
          />
          {data.access.map((row) => (
            <EditForm
              key={`${row.nonprofit_id}-${row.status}`}
              title={`${row.name || row.nonprofit_id} · ${row.status}`}
              initial={{
                nonprofitId: row.nonprofit_id || "",
                status: "approved",
                reason: "",
              }}
              fields={[
                {
                  key: "status",
                  label: "Pricing access decision",
                  type: "select",
                  options: ["approved", "revoked"],
                  required: true,
                },
                {
                  key: "reason",
                  label: "Review reason",
                  type: "textarea",
                  required: true,
                },
              ]}
              onSave={async (values) => {
                await run("review_pricing", { data: values });
              }}
            />
          ))}
        </div>
      )}
      {tab === "Team" && (
        <div className="space-y-6">
          <EditForm
            title="Invite an individual supplier user"
            initial={{ email: "", role: "staff" }}
            fields={[
              {
                key: "email",
                label: "Individual business email",
                type: "email",
                required: true,
              },
              {
                key: "role",
                label: "Role",
                type: "select",
                options: data.admin ? ["owner", "staff"] : ["staff"],
                required: true,
              },
            ]}
            onSave={async (values) => {
              await run("invite", { data: values });
            }}
          />
          {data.members?.map((row) => (
            <section key={row.user_id} className={sectionClass}>
              <p>
                {row.user_id} · {row.role} ·{" "}
                {row.revoked_at ? "Revoked" : "Active"}
              </p>
              <button
                className={`${secondaryClass} mt-4`}
                disabled={Boolean(row.revoked_at)}
                onClick={() => {
                  const reason = window.prompt(
                    "Reason for supplier access revocation",
                  );
                  if (reason)
                    void run("revoke_member", {
                      data: { userId: row.user_id, reason },
                    }).catch(() => undefined);
                }}
              >
                Revoke access
              </button>
            </section>
          ))}
        </div>
      )}
      {tab === "Audit" && (
        <div className="space-y-5">
          <button
            className={secondaryClass}
            onClick={() => {
              const blob = new Blob(
                [
                  JSON.stringify(
                    {
                      audit: data.audit,
                      settlements: data.settlements,
                      payments: data.payments,
                    },
                    null,
                    2,
                  ),
                ],
                { type: "application/json" },
              );
              const url = URL.createObjectURL(blob);
              const anchor = document.createElement("a");
              anchor.href = url;
              anchor.download = "supplier-private-ledger.json";
              anchor.click();
              URL.revokeObjectURL(url);
            }}
          >
            Export private audit and settlement ledger
          </button>
          {data.audit?.map((row) => (
            <article key={row.id} className={sectionClass}>
              <p className="font-semibold">{label(row.action || "")}</p>
              <p className="mt-2 text-sm">
                {new Date(row.created_at || 0).toLocaleString()} ·{" "}
                {row.record_id}
              </p>
              <p className="mt-2 break-words text-sm">{row.detail}</p>
            </article>
          ))}
        </div>
      )}
    </MarketplaceLayout>
  );
}
const collectionFields: Field[] = [
  { key: "name", label: "Collection name", required: true },
  { key: "description", label: "Public description", type: "textarea" },
  {
    key: "auctionType",
    label: "Auction suitability",
    type: "select",
    options: ["silent", "live", "both"],
    required: true,
  },
  {
    key: "expectedPieces",
    label: "Expected auction lots / packages",
    type: "number",
  },
  { key: "startsAt", label: "Publication begins", type: "datetime-local" },
  { key: "endsAt", label: "Publication expires", type: "datetime-local" },
  {
    key: "status",
    label: "Status",
    type: "select",
    options: ["draft", "active", "retired"],
    required: true,
  },
];
const termsFields: Field[] = [
  {
    key: "paymentTiming",
    label: "Agreed payment timing",
    type: "select",
    options: ["after_reconciliation", "on_confirmation"],
    required: true,
  },
  {
    key: "donatedChargeAuthorized",
    label:
      "Agreement explicitly authorizes an acquisition charge on donated inventory",
    type: "checkbox",
  },
  { key: "version", label: "Agreement version", required: true },
  {
    key: "agreementReference",
    label: "Approved agreement / document reference",
    required: true,
  },
  {
    key: "approved",
    label: "Confirmed commercial terms approved for use",
    type: "checkbox",
    required: true,
  },
  {
    key: "arrangement",
    label: "Inventory arrangement",
    type: "select",
    options: arrangements,
    required: true,
  },
  {
    key: "fulfillment",
    label: "Fulfillment and return instructions",
    type: "textarea",
    required: true,
  },
  {
    key: "leadDays",
    label: "Reservation lead time in days",
    type: "number",
    required: true,
  },
  {
    key: "returnDays",
    label: "Return deadline in days after event",
    type: "number",
  },
  {
    key: "outboundPayer",
    label: "Outbound shipping responsibility",
    required: true,
  },
  {
    key: "returnPayer",
    label: "Return shipping responsibility",
    required: true,
  },
  {
    key: "damagePolicy",
    label: "Damaged / missing merchandise policy",
    type: "textarea",
    required: true,
  },
  {
    key: "cancellationPolicy",
    label: "Cancellation / release policy",
    type: "textarea",
    required: true,
  },
  {
    key: "paymentTerms",
    label: "Agreed payment terms",
    type: "textarea",
    required: true,
  },
  {
    key: "paymentDays",
    label: "Days until supplier payment is due",
    type: "number",
    required: true,
  },
  {
    key: "shippingCents",
    label: "Agreed shipping amount per reservation in cents",
    type: "number",
    required: true,
  },
  {
    key: "shippingChargeBasis",
    label: "Shipping charge basis",
    type: "select",
    options: ["always", "on_sale"],
    required: true,
  },
  {
    key: "settlementBasis",
    label: "Merchandise payment basis",
    type: "select",
    options: ["paid_sales", "committed_inventory"],
    required: true,
  },
  {
    key: "paymentMethods",
    label: "Agreed payment methods",
    type: "multiselect",
    options: ["ach", "card", "check", "external"],
  },
  { key: "checkPayee", label: "Check payable to" },
  { key: "checkAddress", label: "Check mailing address", type: "textarea" },
];
function AssetTools({
  supplierId,
  existing,
  onError,
}: {
  supplierId: string;
  existing: { id: string; name: string; mime: string }[];
  onError: (error: string) => void;
}) {
  const [assets, setAssets] =
    useState<{ id: string; name: string }[]>(existing);
  const [published, setPublished] = useState("");
  const [busy, setBusy] = useState(false);
  async function upload(file: File) {
    setBusy(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("supplierId", supplierId);
      body.set(
        "purpose",
        file.type.startsWith("image/") ? "product" : "agreement",
      );
      const response = await fetch("/api/marketplace/assets", {
        method: "POST",
        body,
      });
      const result = (await response.json()) as {
        id: string;
        name: string;
        error?: string;
        url: string;
      };
      if (!response.ok) throw Error(result.error || "Upload failed.");
      setAssets((previous) => [...previous, result]);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={sectionClass}>
      <h2 className="text-xl font-semibold">
        Private materials and approved images
      </h2>
      <label htmlFor="vendor-material" className="mt-4 block">
        Upload image or PDF under 8 MB
      </label>
      <input
        id="vendor-material"
        className="mt-3 max-w-full"
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      {assets.map((asset) => (
        <div className="mt-4 flex flex-wrap gap-4" key={asset.id}>
          <a
            href={`/api/marketplace/assets?id=${asset.id}`}
            className="underline"
          >
            {asset.name}
          </a>
          <button
            className="underline"
            onClick={async () => {
              try {
                const body = new FormData();
                body.set("action", "publish");
                body.set("supplierId", supplierId);
                body.set("assetId", asset.id);
                const response = await fetch("/api/marketplace/assets", {
                  method: "POST",
                  body,
                });
                const result = (await response.json()) as {
                  id: string;
                  name: string;
                  error?: string;
                  url: string;
                };
                if (!response.ok) throw Error(result.error || "Upload failed.");
                setPublished(result.url);
              } catch (error) {
                onError(
                  error instanceof Error ? error.message : "Unable to publish.",
                );
              }
            }}
          >
            Publish authorized image
          </button>
        </div>
      ))}
      {published && (
        <p className="mt-4 break-all">
          Approved image URL{" "}
          <input
            className={inputClass}
            readOnly
            value={published}
            aria-label="Approved public image URL"
          />
        </p>
      )}
    </section>
  );
}
