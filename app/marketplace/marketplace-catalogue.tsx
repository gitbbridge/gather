"use client";
import ModuleAssistant from "@/components/module-assistant";
import { WorkspaceLoading } from "@/components/workspace-loading";
import { OrganizerLayoutContext, StandaloneModuleHeader } from "@/components/organizer-module";
import Image from "next/image";
import { useCallback, useContext, useEffect, useState } from "react";
import {
  MarketplaceLayout,
  Fields,
  marketplaceCommand,
  buttonClass,
  secondaryClass,
  inputClass,
  type FormValue,
} from "@/components/marketplace/forms";
import {
  ReservationCard,
  SettlementCard,
  type PortalData,
} from "@/app/vendors/vendor-portal";
import type { AcceptedProduct } from "@/lib/marketplace";

type Partner = {
  id: string;
  slug: string;
  name: string;
  biography: string;
  logo: string;
  website: string;
  images: string[];
  designation: string;
};
type Product = {
  id: string;
  title: string;
  category: string;
  description: string;
  images: string[];
  imageNotes?: Record<string, string>;
  collectionId: string | null;
  auctionType: string;
  packageComposition: string;
  packageUnits: number | null;
  supplier: { id: string; name: string };
  pricingAccess: boolean;
  nonprofitCostCents?: number;
};
export type PublicCatalogue = {
  partners: Partner[];
  products: Product[];
  collections: { id: string; name: string; supplierId: string }[];
};
type Offer = {
  termsId: string;
  revision: number;
  available: number;
  accepted: AcceptedProduct;
};
const money = (value: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    value / 100,
  );
export default function MarketplaceCatalogue({
  signedIn,
  partnerSlug,
  directory = false,
  initialOrganizationId="",
}: {
  signedIn: boolean;
  partnerSlug?: string;
  directory?: boolean;
  initialOrganizationId?:string;
}) {
  const organizerLayout=useContext(OrganizerLayoutContext);
  const [catalogue, setCatalogue] = useState<PublicCatalogue>({
    partners: [],
    products: [],
    collections: [],
  });
  const [workspace, setWorkspace] = useState<PortalData | null>(null);
  const [nonprofitId, setNonprofitId] = useState(initialOrganizationId);
  const [tab, setTab] = useState("Catalogue");
  const [collectionId, setCollectionId] = useState("");
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState("");
  const [product, setProduct] = useState<Product | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [collectionOffers, setCollectionOffers] = useState<
    { product: Product; offer: Offer }[] | null
  >(null);
  const [requestKey, setRequestKey] = useState("");
  const [values, setValues] = useState<Record<string, FormValue>>({
    quantity: 1,
    auctionId: "",
    eventDate: "",
    shipTo: "",
    accept: false,
  });
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (nonprofitId) params.set("nonprofit", nonprofitId);
    if (partnerSlug) params.set("partner", partnerSlug);
    const response = await fetch(`/api/marketplace?${params}`, {
      cache: "no-store",
    });
    const body = (await response.json()) as PublicCatalogue & {
      error?: string;
    };
    if (!response.ok) throw Error(body.error);
    setCatalogue(body);
    setLoaded(true);
    if (signedIn && !directory) {
      const response = await fetch(
        `/api/marketplace?scope=portal${nonprofitId ? `&nonprofit=${encodeURIComponent(nonprofitId)}` : ""}`,
        { cache: "no-store" },
      );
      const body = (await response.json()) as PortalData & { error?: string };
      if (!response.ok) throw Error(body.error);
      setWorkspace(body);
    }
  }, [nonprofitId, partnerSlug, signedIn, directory]);
  useEffect(() => {
    // Remote data updates are asynchronous and follow the selected organization.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load().catch((reason) => setError(reason.message));
  }, [load]);
  async function run(action: string, input: Record<string, unknown>) {
    setError("");
    setMessage("");
    try {
      const result = await marketplaceCommand(action, input);
      await load();
      setMessage(
        typeof result.warning === "string" ? result.warning : "Saved.",
      );
      return result;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to complete this action.",
      );
      throw reason;
    }
  }
  async function viewOffer(item: Product) {
    setError("");
    setOffer(null);
    setProduct(item);
    setCollectionOffers(null);
    setRequestKey(crypto.randomUUID());
    try {
      const response = await fetch(
        `/api/marketplace?scope=offer&product=${encodeURIComponent(item.id)}&nonprofit=${encodeURIComponent(nonprofitId)}`,
        { cache: "no-store" },
      );
      const result = (await response.json()) as Offer & { error?: string };
      if (!response.ok) throw Error(result.error);
      setOffer(result);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to load approved terms.",
      );
    }
  }
  async function viewCollection() {
    const items = catalogue.products.filter(
      (item) => item.collectionId === collectionId,
    );
    if (
      !items.length ||
      !nonprofitId ||
      items.some((item) => !item.pricingAccess)
    ) {
      setError(
        "Choose your nonprofit and obtain pricing access for this collection first.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setProduct(null);
    setOffer(null);
    setRequestKey(crypto.randomUUID());
    try {
      const offers = await Promise.all(
        items.map(async (product) => {
          const response = await fetch(
            `/api/marketplace?scope=offer&product=${encodeURIComponent(product.id)}&nonprofit=${encodeURIComponent(nonprofitId)}`,
            { cache: "no-store" },
          );
          const offer = (await response.json()) as Offer & { error?: string };
          if (!response.ok)
            throw Error(offer.error || "Collection offer is unavailable.");
          return { product, offer };
        }),
      );
      setCollectionOffers(offers);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to prepare the collection.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (organizerLayout && !loaded && !error) return <WorkspaceLoading/>;
  return (
    <MarketplaceLayout
      title={
        directory
          ? partnerSlug
            ? catalogue.partners[0]?.name || "Our partners"
            : "Our partners"
          : "Discover more for your auction"
      }
      description={
        directory
          ? "Meet the partners bringing thoughtfully selected products and experiences to nonprofit fundraising."
          : "Explore partner collections and Gather-sourced inventory for your next fundraising event."
      }
    >
      {signedIn&&nonprofitId&&<StandaloneModuleHeader className="mb-5 flex justify-end"><ModuleAssistant selection={{module:"marketplace",organizationId:nonprofitId}}/></StandaloneModuleHeader>}
      {error && (
        <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-red-900">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="mb-5 rounded-xl bg-green-50 p-4">
          {message}
        </p>
      )}
      {directory && (
        <div className="grid gap-6 md:grid-cols-2">
          {catalogue.partners.map((partner) => (
            <article
              className="rounded-2xl border bg-white p-6"
              key={partner.id}
            >
              {(partner.images[0] || partner.logo) && (
                <Image
                  unoptimized
                  width={1200}
                  height={1200}
                  src={partner.images[0] || partner.logo}
                  alt={partner.name}
                  className="mb-5 aspect-[16/9] w-full rounded-xl object-contain"
                />
              )}
              <h2 className="text-2xl font-semibold">{partner.name}</h2>
              {partner.designation && (
                <p className="mt-2 font-medium text-[#175b47]">
                  {partner.designation}
                </p>
              )}
              <p className="mt-4 whitespace-pre-wrap leading-7">
                {partner.biography}
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-5">
                <a
                  className={buttonClass}
                  href={`/marketplace?partner=${partner.slug}`}
                >
                  Explore Collection
                </a>
                {partner.website && (
                  <a
                    className="underline"
                    href={partner.website}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    Supplier website
                  </a>
                )}
                {!partnerSlug && (
                  <a className="underline" href={`/partners/${partner.slug}`}>
                    Partner profile
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {directory && catalogue.partners.length === 0 && (
        <p className="rounded-2xl border bg-white p-7">
          Partner profiles will appear as their publication approvals are
          completed.
        </p>
      )}
      {!directory && (
        <>
          {signedIn && (
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <label className="min-w-64 font-medium">
                {workspace?.admin?"Administrator: choose nonprofit":"Your nonprofit"}
                <select
                  className={inputClass}
                  value={nonprofitId}
                  onChange={(event) => {
                    if(organizerLayout&&event.target.value&&event.target.value!==initialOrganizationId){window.location.assign(`/marketplace?organization=${encodeURIComponent(event.target.value)}${partnerSlug?`&partner=${encodeURIComponent(partnerSlug)}`:""}`);return;}
                    setNonprofitId(event.target.value);
                    setProduct(null);
                    setOffer(null);
                  }}
                >
                  <option value="">Public catalogue</option>
                  {workspace?.nonprofits.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </label>
              <nav
                className="flex flex-wrap gap-2"
                aria-label="Nonprofit marketplace"
              >
                {["Catalogue", "Reservations", "Settlements"].map((value) => (
                  <button
                    key={value}
                    className={tab === value ? buttonClass : secondaryClass}
                    onClick={() => setTab(value)}
                  >
                    {value}
                  </button>
                ))}
              </nav>
            </div>
          )}
          {tab === "Catalogue" && (
            <>
              <div className="mb-6 flex flex-wrap gap-3">
                <label className="min-w-64 font-medium">
                  Collection
                  <select
                    className={inputClass}
                    value={collectionId}
                    onChange={(event) => {
                      setCollectionId(event.target.value);
                      setCollectionOffers(null);
                    }}
                  >
                    <option value="">All collections</option>
                    {catalogue.collections.map((collection) => (
                      <option key={collection.id} value={collection.id}>
                        {collection.name}
                      </option>
                    ))}
                  </select>
                </label>
                {collectionId && (
                  <button
                    className={secondaryClass}
                    disabled={busy}
                    onClick={() => void viewCollection()}
                  >
                    Review complete collection request
                  </button>
                )}
              </div>
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {catalogue.products
                  .filter(
                    (item) =>
                      !collectionId || item.collectionId === collectionId,
                  )
                  .map((item) => (
                    <article
                      key={item.id}
                      className="flex flex-col rounded-2xl border bg-white p-5"
                    >
                      {item.images[0] && (
                        <Image
                          unoptimized
                          width={1200}
                          height={1200}
                          src={item.images[0]}
                          alt={item.title}
                          className="aspect-square w-full rounded-xl object-contain"
                        />
                      )}
                      {item.images[0] && item.imageNotes?.[item.images[0]] && (
                        <p className="mt-2 text-sm text-[#526b5e]">
                          {item.imageNotes[item.images[0]]}
                        </p>
                      )}
                      {item.images.length > 1 && (
                        <details className="mt-4">
                          <summary className="cursor-pointer font-semibold">
                            More product photographs ({item.images.length - 1})
                          </summary>
                          <div className="mt-3 space-y-4">
                            {item.images.slice(1).map((image, index) => (
                              <figure key={image}>
                                <Image
                                  unoptimized
                                  width={1200}
                                  height={1200}
                                  src={image}
                                  alt={`${item.title}, additional photograph ${index + 1}`}
                                  className="w-full rounded-xl object-contain"
                                />
                                {item.imageNotes?.[image] && (
                                  <figcaption className="mt-2 text-sm text-[#526b5e]">
                                    {item.imageNotes[image]}
                                  </figcaption>
                                )}
                              </figure>
                            ))}
                          </div>
                        </details>
                      )}
                      <p className="mt-5 text-sm font-medium text-[#526b5e]">
                        {item.supplier.name}
                      </p>
                      <h2 className="mt-2 text-xl font-semibold">
                        {item.title}
                      </h2>
                      <p className="mt-3 line-clamp-4 whitespace-pre-wrap leading-7 text-[#526b5e]">
                        {item.description}
                      </p>
                      <p className="mt-4">
                        {item.auctionType === "both"
                          ? "Silent or live auction"
                          : `${item.auctionType === "live" ? "Live" : "Silent"} auction`}
                      </p>
                      <div className="mt-auto pt-5">
                        {item.pricingAccess &&
                        item.nonprofitCostCents !== undefined ? (
                          <>
                            <p className="mb-4 font-semibold">
                              Confidential nonprofit price{" "}
                              {money(item.nonprofitCostCents)}
                            </p>
                            <button
                              className={buttonClass}
                              onClick={() => void viewOffer(item)}
                            >
                              Review terms and request inventory
                            </button>
                          </>
                        ) : (
                          <>
                            <p className="mb-4 text-sm leading-6">
                              Confidential pricing is available to verified
                              nonprofits after an approved request expressing
                              interest.
                            </p>
                            <button
                              className={secondaryClass}
                              onClick={() => {
                                if (!signedIn) {
                                  window.location.assign(
                                    "/auth?return_to=%2Fmarketplace",
                                  );
                                  return;
                                }
                                if (!nonprofitId) {
                                  setError(
                                    "Choose your nonprofit before requesting pricing access.",
                                  );
                                  return;
                                }
                                const reason = window.prompt(
                                  `Tell Gather about your nonprofit's interest in ${item.supplier.name}.`,
                                );
                                if (reason)
                                  void run("request_pricing", {
                                    supplierId: item.supplier.id,
                                    data: { nonprofitId, reason },
                                  }).catch(() => undefined);
                              }}
                            >
                              Request confidential pricing access
                            </button>
                          </>
                        )}
                      </div>
                    </article>
                  ))}
              </div>
              {!catalogue.products.length && (
                <p className="rounded-2xl border bg-white p-7">
                  Approved collections will appear here when their supplier
                  content and availability are ready.
                </p>
              )}
              {collectionOffers && (
                <section className="mt-8 rounded-2xl border-2 border-[#175b47] bg-white p-6">
                  <h2 className="text-2xl font-semibold">
                    Review your collection request
                  </h2>
                  <p className="mt-3 leading-7">
                    Each lot retains its own accepted price and agreement.
                    Review the shipping charge on every line. The supplier
                    confirms availability before inventory is committed.
                  </p>
                  <div className="my-6 space-y-4">
                    {collectionOffers.map(({ product, offer }) => (
                      <details
                        className="rounded-lg border p-4"
                        key={product.id}
                      >
                        <summary className="cursor-pointer font-semibold">
                          {product.title} ·{" "}
                          {money(
                            offer.accepted.product.nonprofitCostCents || 0,
                          )}{" "}
                          per package ·{" "}
                          {money(offer.accepted.terms.shippingCents)} agreed
                          shipping per reservation
                        </summary>
                        <p className="mt-3">
                          Agreement {offer.accepted.terms.version} ·{" "}
                          {offer.available} available
                        </p>
                        <p className="mt-3 whitespace-pre-wrap">
                          {offer.accepted.terms.fulfillment}
                        </p>
                        <p className="mt-3 whitespace-pre-wrap">
                          {offer.accepted.terms.paymentTerms}
                        </p>
                        <p className="mt-3 whitespace-pre-wrap">
                          {offer.accepted.terms.cancellationPolicy}
                        </p>
                        <p className="mt-3 whitespace-pre-wrap">
                          {offer.accepted.terms.damagePolicy}
                        </p>
                        <p className="mt-3">
                          Lead time {offer.accepted.terms.leadDays} days. Return
                          deadline{" "}
                          {offer.accepted.terms.returnDays ?? "as agreed"} days
                          after the event.
                        </p>
                      </details>
                    ))}
                  </div>
                  <form
                    onSubmit={async (event) => {
                      event.preventDefault();
                      if (!values.accept) return;
                      setBusy(true);
                      try {
                        await run("reserve_collection", {
                          key: requestKey,
                          supplierId: collectionOffers[0].product.supplier.id,
                          data: {
                            collectionId,
                            nonprofitId,
                            auctionId: values.auctionId,
                            eventDate: new Date(
                              String(values.eventDate),
                            ).toISOString(),
                            shipTo: values.shipTo,
                            items: collectionOffers.map(
                              ({ product, offer }) => ({
                                productId: product.id,
                                acceptTermsId: offer.termsId,
                                acceptRevision: offer.revision,
                                quantity: values.quantity,
                              }),
                            ),
                          },
                        });
                        setCollectionOffers(null);
                        setTab("Reservations");
                      } catch {
                        /* Keep the reviewed collection on screen for corrections. */
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Fields
                      fields={[
                        {
                          key: "auctionId",
                          label: "Your Gather auction",
                          type: "select",
                          options: (workspace?.auctions || [])
                            .filter((row) => row.nonprofitId === nonprofitId)
                            .map((row) => ({ value: row.id, label: row.name })),
                          required: true,
                        },
                        {
                          key: "quantity",
                          label: "Quantity of each listed lot",
                          type: "number",
                          required: true,
                        },
                        {
                          key: "eventDate",
                          label: "Event date and time",
                          type: "datetime-local",
                          required: true,
                        },
                        {
                          key: "shipTo",
                          label: "Ship-to contact and address",
                          type: "textarea",
                          required: true,
                        },
                        {
                          key: "accept",
                          label:
                            "I accept the displayed prices, shipping charges, and agreements for every listed lot.",
                          type: "checkbox",
                          required: true,
                        },
                      ]}
                      values={values}
                      onChange={(key, value) =>
                        setValues((previous) => ({ ...previous, [key]: value }))
                      }
                    />
                    <div className="mt-6 flex gap-3">
                      <button
                        className={buttonClass}
                        disabled={busy || !values.accept}
                      >
                        Request all {collectionOffers.length} lots
                      </button>
                      <button
                        type="button"
                        className={secondaryClass}
                        onClick={() => setCollectionOffers(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </section>
              )}
              {product && offer && (
                <section className="mt-8 rounded-2xl border-2 border-[#175b47] bg-white p-6">
                  <h2 className="text-2xl font-semibold">
                    Request {product.title}
                  </h2>
                  <p className="mt-3">
                    {offer.available} package(s) currently available. The
                    supplier confirms final allocation.
                  </p>
                  <div className="my-5 grid gap-4 sm:grid-cols-2">
                    <div>
                      <h3 className="font-semibold">
                        Accepted agreement {offer.accepted.terms.version}
                      </h3>
                      <p className="mt-2 whitespace-pre-wrap">
                        {offer.accepted.terms.fulfillment}
                      </p>
                      <p className="mt-2">
                        {offer.accepted.terms.paymentTerms}
                      </p>
                    </div>
                    <div>
                      <p>Lead time {offer.accepted.terms.leadDays} days</p>
                      <p className="mt-2">
                        Return deadline{" "}
                        {offer.accepted.terms.returnDays === null
                          ? "As agreed"
                          : `${offer.accepted.terms.returnDays} days after event`}
                      </p>
                      <p className="mt-2">
                        Outbound shipping {offer.accepted.terms.outboundPayer}
                      </p>
                      <p className="mt-2">
                        Return shipping {offer.accepted.terms.returnPayer}
                      </p>
                      <p className="mt-2">
                        Agreed shipping charge{" "}
                        {money(offer.accepted.terms.shippingCents)}
                      </p>
                    </div>
                  </div>
                  <details className="mb-5">
                    <summary className="cursor-pointer font-semibold">
                      Cancellation and damaged / missing merchandise terms
                    </summary>
                    <p className="mt-3 whitespace-pre-wrap">
                      {offer.accepted.terms.cancellationPolicy}
                    </p>
                    <p className="mt-3 whitespace-pre-wrap">
                      {offer.accepted.terms.damagePolicy}
                    </p>
                  </details>
                  <form
                    onSubmit={async (event) => {
                      event.preventDefault();
                      if (!values.accept) return;
                      setBusy(true);
                      try {
                        await run("reserve", {
                          key: requestKey,
                          supplierId: product.supplier.id,
                          data: {
                            productId: product.id,
                            nonprofitId,
                            auctionId: values.auctionId,
                            quantity: values.quantity,
                            eventDate: new Date(
                              String(values.eventDate),
                            ).toISOString(),
                            shipTo: values.shipTo,
                            acceptTermsId: offer.termsId,
                            acceptRevision: offer.revision,
                          },
                        });
                        setOffer(null);
                        setProduct(null);
                        setTab("Reservations");
                      } catch {
                        /* The action message preserves the form. */
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Fields
                      fields={[
                        {
                          key: "auctionId",
                          label: "Your Gather auction",
                          type: "select",
                          options: (workspace?.auctions || [])
                            .filter((row) => row.nonprofitId === nonprofitId)
                            .map((row) => ({ value: row.id, label: row.name })),
                          required: true,
                        },
                        {
                          key: "quantity",
                          label: "Number of packages",
                          type: "number",
                          required: true,
                        },
                        {
                          key: "eventDate",
                          label: "Intended event date and time",
                          type: "datetime-local",
                          required: true,
                        },
                        {
                          key: "shipTo",
                          label:
                            "Ship-to contact and address / fulfillment details",
                          type: "textarea",
                          required: true,
                        },
                        {
                          key: "accept",
                          label:
                            "I accept this product revision, confidential rate, and the displayed agreement for this request.",
                          type: "checkbox",
                          required: true,
                        },
                      ]}
                      values={values}
                      onChange={(key, value) =>
                        setValues((previous) => ({ ...previous, [key]: value }))
                      }
                    />
                    <div className="mt-6 flex flex-wrap gap-3">
                      <button
                        className={buttonClass}
                        disabled={busy || !values.accept}
                      >
                        Request reservation
                      </button>
                      <button
                        type="button"
                        className={secondaryClass}
                        onClick={() => {
                          setProduct(null);
                          setOffer(null);
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </section>
              )}
            </>
          )}
          {tab === "Reservations" &&
            (nonprofitId ? (
              <div className="space-y-5">
                {workspace?.reservations.map((row) => (
                  <ReservationCard
                    key={`${row.id}-${row.revision}`}
                    row={row}
                    supplierView={false}
                    onCommand={run}
                  />
                ))}
                {!workspace?.reservations.length && <p>No reservations yet.</p>}
              </div>
            ) : (
              <p>Choose your nonprofit to view its reservations.</p>
            ))}
          {tab === "Settlements" &&
            (nonprofitId ? (
              <div className="space-y-5">
                {workspace?.settlements.map((row) => (
                  <SettlementCard
                    key={`${row.id}-${row.revision}`}
                    row={row}
                    payments={workspace.payments}
                    supplierView={false}
                    onCommand={run}
                  />
                ))}
                {!workspace?.settlements.length && (
                  <p>No supplier settlements yet.</p>
                )}
              </div>
            ) : (
              <p>Choose your nonprofit to view its supplier settlements.</p>
            ))}
        </>
      )}
    </MarketplaceLayout>
  );
}
