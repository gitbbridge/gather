import { z } from "zod";

export const arrangements = [
  "physical_consignment",
  "electronic_consignment",
  "prepaid",
  "donated",
  "other",
] as const;
export const categories = [
  "Jewelry",
  "Travel and accommodation",
  "Experiences",
  "Artwork",
  "Sports memorabilia",
  "Merchandise",
  "Gift certificates",
  "Other",
] as const;
const text = z.string().trim().max(4000);
const required = text.min(1, "This field is required.");
const email = z
  .union([z.literal(""), z.string().trim().email().max(254)])
  .default("");
export const httpsUrl = z
  .string()
  .url()
  .max(2000)
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  }, "Use an HTTPS URL without credentials.");
const optionalUrl = z.union([z.literal(""), httpsUrl]).default("");
export const catalogueImage = z.union([
  httpsUrl,
  z.string().regex(/^\/suppliers\/[a-z0-9/_-]+\.(?:png|jpe?g|webp)$/),
]);
const cents = z.number().int().min(0).max(100_000_000);
const quantity = z.number().int().min(0).max(100000);
const date = z.string().datetime();

export const applicationSchema = z
  .object({
    legalName: required.max(200),
    brandName: text.default(""),
    website: httpsUrl,
    year: z
      .number()
      .int()
      .min(1600)
      .max(new Date().getFullYear())
      .nullable()
      .default(null),
    address1: required,
    address2: text.default(""),
    city: required,
    region: required,
    postalCode: required,
    country: required.max(100),
    biography: required,
    firstName: required.max(100),
    lastName: required.max(100),
    jobTitle: required.max(160),
    contactEmail: z.string().trim().email().max(254),
    phone: required.max(80),
    secondaryName: text.default(""),
    secondaryEmail: email,
    accountingName: text.default(""),
    accountingEmail: email,
    categories: z.array(z.enum(categories)).min(1),
    otherCategory: text.default(""),
    arrangements: z.array(z.enum(arrangements)).min(1),
    otherArrangement: text.default(""),
    overview: required,
    updateFrequency: z.enum([
      "Monthly",
      "Quarterly",
      "Seasonally",
      "Annually",
      "As needed",
    ]),
    serviceArea: text.default(""),
    shippingOrigin: text.default(""),
    leadDays: quantity.nullable().default(null),
    outboundPolicy: text.default(""),
    outboundPayer: z.enum(["supplier", "nonprofit", "other", ""]).default(""),
    returnPayer: z.enum(["supplier", "nonprofit", "other", ""]).default(""),
    returnDays: quantity.nullable().default(null),
    damagePolicy: text.default(""),
    fulfillment: text.default(""),
    billingName: text.default(""),
    billingEmail: email,
    billingAddress: text.default(""),
    billingUseCompany: z.boolean().default(true),
    paymentMethods: z
      .array(z.enum(["ach", "card", "check", "external"]))
      .min(1),
    paymentTerms: required,
    checkPayee: text.default(""),
    checkAddress: text.default(""),
    billingInstructions: text.default(""),
    catalogueUrl: optionalUrl,
    materialsUrl: optionalUrl,
    additionalInfo: text.default(""),
    assetIds: z.array(z.string().uuid()).max(20).default([]),
    authorized: z.literal(true, {
      errorMap: () => ({ message: "Authorization is required." }),
    }),
    accurate: z.literal(true),
    contactConsent: z.literal(true),
    publicConsent: z.boolean().default(false),
    websiteTrap: z.string().max(0).default(""),
  })
  .superRefine((value, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (value.categories.includes("Other") && !value.otherCategory)
      issue("otherCategory", "Describe your category.");
    if (value.arrangements.includes("other") && !value.otherArrangement)
      issue("otherArrangement", "Describe your inventory arrangement.");
    if (value.arrangements.includes("physical_consignment")) {
      for (const key of [
        "shippingOrigin",
        "outboundPolicy",
        "outboundPayer",
        "returnPayer",
        "damagePolicy",
        "fulfillment",
      ] as const)
        if (!value[key]) issue(key, "Required for physical consignment.");
      if (value.leadDays === null)
        issue("leadDays", "Enter the advance notice.");
      if (value.returnDays === null)
        issue("returnDays", "Enter the return deadline.");
    } else if (!value.fulfillment)
      issue("fulfillment", "Enter fulfillment or redemption instructions.");
    if (value.paymentMethods.includes("check")) {
      if (!value.checkPayee) issue("checkPayee", "Enter the agreed payee.");
      if (!value.checkAddress)
        issue("checkAddress", "Enter the check mailing address.");
    }
    if (!value.billingUseCompany && !value.billingAddress)
      issue("billingAddress", "Enter the billing address.");
  });
export type SupplierApplication = z.infer<typeof applicationSchema>;

export const profileSchema = z.object({
  name: required.max(200),
  biography: text,
  website: optionalUrl,
  logo: optionalUrl,
  images: z.array(httpsUrl).max(12).default([]),
  designation: text.max(180).default(""),
  contactEmail: z.string().trim().email(),
  accountingEmail: email,
  publicConsent: z.boolean(),
  rightsReference: text,
  publication: z.enum(["draft", "approved", "revoked"]),
  selfPublish: z.boolean().default(false),
  jewelryApprovalReference: text.default(""),
});
export type SupplierProfile = z.infer<typeof profileSchema>;
export const termsSchema = z
  .object({
    version: required.max(100),
    agreementReference: required,
    approved: z.literal(true),
    arrangement: z.enum(arrangements),
    fulfillment: required,
    leadDays: quantity,
    returnDays: quantity.nullable(),
    outboundPayer: required,
    returnPayer: required,
    damagePolicy: required,
    cancellationPolicy: required,
    paymentTerms: required,
    paymentDays: quantity,
    shippingCents: cents,
    shippingChargeBasis: z.enum(["always", "on_sale"]),
    paymentMethods: z
      .array(z.enum(["ach", "card", "check", "external"]))
      .min(1),
    checkPayee: text.default(""),
    checkAddress: text.default(""),
    settlementBasis: z.enum(["paid_sales", "committed_inventory"]),
    paymentTiming: z
      .enum(["after_reconciliation", "on_confirmation"])
      .default("after_reconciliation"),
    donatedChargeAuthorized: z.boolean().default(false),
    currency: z.literal("usd"),
  })
  .superRefine((value, ctx) => {
    if (
      value.paymentMethods.includes("check") &&
      (!value.checkPayee || !value.checkAddress)
    )
      ctx.addIssue({
        code: "custom",
        path: ["checkPayee"],
        message: "Check payee and mailing address are required.",
      });
    if (
      value.arrangement.includes("consignment") &&
      value.settlementBasis !== "paid_sales"
    )
      ctx.addIssue({
        code: "custom",
        path: ["settlementBasis"],
        message: "Consignment settlement uses paid sales.",
      });
    if (
      value.arrangement === "physical_consignment" &&
      value.returnDays === null
    )
      ctx.addIssue({
        code: "custom",
        path: ["returnDays"],
        message: "A return deadline is required.",
      });
    if (
      value.arrangement.includes("consignment") &&
      value.paymentTiming === "on_confirmation"
    )
      ctx.addIssue({
        code: "custom",
        path: ["paymentTiming"],
        message: "Consignment payments follow sales reconciliation.",
      });
    if (
      value.paymentTiming === "on_confirmation" &&
      value.settlementBasis !== "committed_inventory"
    )
      ctx.addIssue({
        code: "custom",
        path: ["settlementBasis"],
        message:
          "Upfront payment requires an explicitly committed-inventory agreement.",
      });
  });
export type SupplierTerms = z.infer<typeof termsSchema>;
export const productSchema = z
  .object({
    sku: required.max(100),
    title: required.max(180),
    category: z.enum(categories),
    description: required,
    collectionId: z.string().max(100).nullable().default(null),
    images: z.array(catalogueImage).max(12),
    imageNotes: z.record(catalogueImage, z.string().max(240)).optional(),
    imageRights: required,
    type: z.enum(["physical", "digital", "travel", "other"]),
    packageComposition: text.default(""),
    packageUnits: quantity.min(1).nullable().default(null),
    auctionType: z.enum(["silent", "live", "both"]),
    publicValueCents: cents.nullable().default(null),
    publicValueApproved: z.boolean().default(false),
    nonprofitCostCents: cents.nullable(),
    acquisitionCostCents: cents.nullable().default(null),
    procurementCostCents: cents.nullable().default(null),
    termsId: z.string().max(100).nullable(),
    fulfillmentOwnerId: required.max(100),
    status: z.enum(["draft", "scheduled", "active", "inactive", "archived"]),
    approved: z.boolean().default(false),
    availableFrom: date.nullable().default(null),
    availableUntil: date.nullable().default(null),
    blackoutDates: z
      .array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
      .max(366)
      .default([]),
    location: text.default(""),
    offer: z
      .object({ costCents: cents, startsAt: date, endsAt: date })
      .nullable()
      .default(null),
  })
  .superRefine((value, ctx) => {
    if (value.status === "scheduled" && !value.availableFrom)
      ctx.addIssue({
        code: "custom",
        path: ["availableFrom"],
        message: "Choose a publication date for a scheduled product.",
      });
    if (
      value.availableFrom &&
      value.availableUntil &&
      value.availableFrom >= value.availableUntil
    )
      ctx.addIssue({
        code: "custom",
        path: ["availableUntil"],
        message: "End availability after its start.",
      });
    if (value.offer && value.offer.endsAt <= value.offer.startsAt)
      ctx.addIssue({
        code: "custom",
        path: ["offer"],
        message: "End the offer after its start.",
      });
  });
export type CatalogueProduct = z.infer<typeof productSchema>;
export const collectionSchema = z.object({
  name: required.max(180),
  description: text,
  auctionType: z.enum(["silent", "live", "both"]),
  expectedPieces: quantity.nullable().default(null),
  startsAt: date.nullable(),
  endsAt: date.nullable(),
  status: z.enum(["draft", "active", "retired"]),
});
export type Collection = z.infer<typeof collectionSchema>;
export type ReservationStatus =
  | "requested"
  | "reserved"
  | "shipped"
  | "on_consignment"
  | "return_pending"
  | "inspection"
  | "closed"
  | "cancelled"
  | "declined";
export type AcceptedProduct = {
  product: Omit<
    CatalogueProduct,
    "acquisitionCostCents" | "procurementCostCents"
  >;
  terms: SupplierTerms;
  revision: number;
  supplierName: string;
};
export type ReservationDetails = {
  eventDate: string;
  shipTo: string;
  contactEmail: string;
  accepted: AcceptedProduct | null;
  outboundTracking?: string;
  outboundCarrier?: string;
  dispatchedAt?: string;
  receivedAt?: string;
  receivedQuantity?: number;
  discrepancy?: string;
  returnTracking?: string;
  returnCarrier?: string;
  returnDispatchedAt?: string;
  returnReceivedAt?: string;
  returnedQuantity?: number;
  expectedReturnAt?: string;
  inspectedAt?: string;
  reason?: string;
  outcomes?: { itemId: string; outcome: string }[];
  restockQuantity?: number;
  exception?: string;
};

export function activeProduct(product: CatalogueProduct, now = Date.now()) {
  return (
    product.approved &&
    ["active", "scheduled"].includes(product.status) &&
    (!product.availableFrom || Date.parse(product.availableFrom) <= now) &&
    (!product.availableUntil || Date.parse(product.availableUntil) > now)
  );
}
export function activeCollection(collection: Collection, now = Date.now()) {
  return (
    collection.status === "active" &&
    (!collection.startsAt || Date.parse(collection.startsAt) <= now) &&
    (!collection.endsAt || Date.parse(collection.endsAt) > now)
  );
}
export function effectiveCost(product: CatalogueProduct, now = Date.now()) {
  if (
    product.offer &&
    Date.parse(product.offer.startsAt) <= now &&
    Date.parse(product.offer.endsAt) > now
  )
    return product.offer.costCents;
  return product.nonprofitCostCents;
}
export function publicProduct(
  id: string,
  product: CatalogueProduct,
  supplier: { id: string; name: string },
) {
  return {
    id,
    title: product.title,
    category: product.category,
    description: product.description,
    images: product.images,
    imageNotes: Object.fromEntries(
      Object.entries(product.imageNotes || {}).filter(([url]) =>
        product.images.includes(url),
      ),
    ),
    type: product.type,
    collectionId: product.collectionId,
    packageComposition: product.packageComposition,
    packageUnits: product.packageUnits,
    auctionType: product.auctionType,
    publicValueCents: product.publicValueApproved
      ? product.publicValueCents
      : null,
    supplier,
    availability: "Request availability",
  };
}
export function acceptedProduct(
  product: CatalogueProduct,
  terms: SupplierTerms,
  revision: number,
  supplierName: string,
  now = Date.now(),
): AcceptedProduct {
  const { acquisitionCostCents, procurementCostCents, ...accepted } = product;
  void acquisitionCostCents;
  void procurementCostCents;
  const cost = effectiveCost(product, now);
  if (cost === null || !product.approved || !terms.approved)
    throw Error("Approved pricing, terms, and product are required.");
  return {
    product: { ...accepted, nonprofitCostCents: cost, offer: null },
    terms,
    revision,
    supplierName,
  };
}
export function reservationTransition(
  status: ReservationStatus,
  action: string,
): ReservationStatus {
  const transitions: Record<
    string,
    Partial<Record<ReservationStatus, ReservationStatus>>
  > = {
    confirm: { requested: "reserved" },
    decline: { requested: "declined" },
    cancel: { requested: "cancelled", reserved: "cancelled" },
    dispatch: { reserved: "shipped" },
    receive: { shipped: "on_consignment" },
    fulfill: { reserved: "on_consignment" },
    return_dispatch: { on_consignment: "return_pending" },
    return_receive: { return_pending: "inspection" },
    close: {
      reserved: "closed",
      on_consignment: "closed",
      inspection: "closed",
    },
  };
  const next = transitions[action]?.[status];
  if (!next)
    throw Error(
      "This transition is unavailable in the current reservation state.",
    );
  return next;
}
export function settlementAmounts(
  snapshot: AcceptedProduct,
  quantity: number,
  paidQuantity: number,
) {
  if (
    !Number.isInteger(paidQuantity) ||
    paidQuantity < 0 ||
    paidQuantity > quantity
  )
    throw Error("Invalid paid quantity.");
  const owedQuantity =
    snapshot.terms.arrangement === "donated" &&
    !snapshot.terms.donatedChargeAuthorized
      ? 0
      : snapshot.terms.settlementBasis === "committed_inventory"
        ? quantity
        : paidQuantity;
  const unitCents = snapshot.product.nonprofitCostCents;
  if (unitCents === null) throw Error("Accepted pricing is unavailable.");
  const shippingCents =
    snapshot.terms.shippingChargeBasis === "always" || owedQuantity > 0
      ? snapshot.terms.shippingCents
      : 0;
  return {
    owedQuantity,
    unitCents,
    merchandiseCents: unitCents * owedQuantity,
    shippingCents,
    totalCents: unitCents * owedQuantity + shippingCents,
  };
}
export function csvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (char === '"') {
      if (quoted && input[index + 1] === '"') {
        field += '"';
        index++;
      } else if (quoted || !field) quoted = !quoted;
      else throw Error("Unexpected quote in CSV.");
    } else if (char === "," && !quoted) {
      row.push(field);
      field = "";
    } else if (char === "\n" && !quoted) {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (quoted) throw Error("Unclosed quoted CSV field.");
  if (field || row.length) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows.filter((value) => value.some((cell) => cell.trim()));
}
