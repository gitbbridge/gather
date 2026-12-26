import { database, nonprofitById } from "./nonprofits";
import { isPlatformAdmin } from "./platform-admin";
import type { AppUser } from "./auth";
import { createSupabaseAdminClient } from "./supabase/admin";
import { sendEmail } from "./email/resend";
import {
  activeCollection,
  activeProduct,
  publicProduct,
  type CatalogueProduct,
  type Collection,
  type SupplierProfile,
  type ReservationDetails,
  type ReservationStatus,
  type SupplierTerms,
} from "./marketplace";

export class MarketplaceError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function requireCondition(
  value: unknown,
  message: string,
  status = 400,
): asserts value {
  if (!value) throw new MarketplaceError(message, status);
}
export type SupplierRow = {
  id: string;
  slug: string;
  kind: string;
  status: string;
  profile: string;
  revision: number;
  stripe_account_id: string | null;
  electronic_approved: number;
  electronic_approval_reference: string | null;
  application_id: string | null;
};
export type ProductRow = {
  id: string;
  supplier_id: string;
  sku: string;
  body: string;
  available: number;
  revision: number;
};
export type ReservationRow = {
  id: string;
  supplier_id: string;
  product_id: string;
  nonprofit_id: string;
  auction_id: string;
  quantity: number;
  status: ReservationStatus;
  details: string;
  revision: number;
};
export type SettlementRow = {
  id: string;
  reservation_id: string;
  supplier_id: string;
  nonprofit_id: string;
  total_cents: number;
  status: string;
  body: string;
  revision: number;
};
export type SettlementBody = {
  title: string;
  quantity: number;
  unitCents: number;
  merchandiseCents: number;
  shippingCents: number;
  totalCents: number;
  currency: "usd";
  dueAt: string;
  terms: SupplierTerms;
  outcomes: { itemId: string; outcome: string }[];
  acceptedRevision: number;
  agreementReference: string;
};
export const supplierById = (id: string) =>
  database()
    .prepare("SELECT * FROM suppliers WHERE id=?")
    .bind(id)
    .first<SupplierRow>();
export const productById = (id: string) =>
  database()
    .prepare("SELECT * FROM catalogue_products WHERE id=?")
    .bind(id)
    .first<ProductRow>();
export const reservationById = (id: string) =>
  database()
    .prepare("SELECT * FROM supplier_reservations WHERE id=?")
    .bind(id)
    .first<ReservationRow>();
export const settlementById = (id: string) =>
  database()
    .prepare("SELECT * FROM supplier_settlements WHERE id=?")
    .bind(id)
    .first<SettlementRow>();
export async function supplierRole(user: AppUser, supplierId: string) {
  if (isPlatformAdmin(user)) return "admin";
  const supplier = await supplierById(supplierId);
  if (!supplier || supplier.kind === "gather" || supplier.status !== "active")
    return null;
  const member = await database()
    .prepare(
      "SELECT role FROM supplier_members WHERE supplier_id=? AND user_id=? AND revoked_at IS NULL",
    )
    .bind(supplierId, user.userId)
    .first<{ role: string }>();
  return member?.role || null;
}
export async function requireSupplier(user: AppUser, supplierId: string) {
  const role = await supplierRole(user, supplierId);
  requireCondition(role, "Supplier access denied.", 403);
  return role;
}
export async function requireNonprofit(user: AppUser, nonprofitId: string) {
  const nonprofit = await nonprofitById(nonprofitId);
  requireCondition(
    nonprofit && (nonprofit.owner === user.userId || isPlatformAdmin(user)),
    "Nonprofit access denied.",
    403,
  );
  return nonprofit;
}
export async function pricingAccess(
  user: AppUser,
  nonprofitId: string,
  supplierId: string,
) {
  await requireNonprofit(user, nonprofitId);
  const interest = await database()
    .prepare(
      "SELECT status FROM supplier_pricing_access WHERE supplier_id=? AND nonprofit_id=? AND requested_at IS NOT NULL",
    )
    .bind(supplierId, nonprofitId)
    .first<{ status: string }>();
  if (interest?.status !== "approved") return false;
  const { data, error } = await createSupabaseAdminClient()
    .from("organizations")
    .select("verification_status")
    .eq("id", nonprofitId)
    .maybeSingle();
  return !error && data?.verification_status === "verified";
}
export async function requirePricing(
  user: AppUser,
  nonprofitId: string,
  supplierId: string,
) {
  requireCondition(
    await pricingAccess(user, nonprofitId, supplierId),
    "Verified nonprofit status and approved pricing interest are required.",
    403,
  );
}
export function auditStatement(
  user: AppUser | null,
  supplierId: string | null,
  recordId: string,
  action: string,
  detail: unknown,
  requireChange = false,
) {
  // A missing CAS update must abort the entire D1 batch, including side effects.
  const insert = requireChange
    ? "INSERT INTO supplier_audit (id,supplier_id,record_id,actor_id,action,detail,created_at) SELECT CASE WHEN changes()=1 THEN ? ELSE NULL END,?,?,?,?,?,?"
    : "INSERT INTO supplier_audit (id,supplier_id,record_id,actor_id,action,detail,created_at) VALUES (?,?,?,?,?,?,?)";
  return database()
    .prepare(insert)
    .bind(
      crypto.randomUUID(),
      supplierId,
      recordId,
      user?.userId || "applicant",
      action,
      JSON.stringify(detail),
      Date.now(),
    );
}
export async function hashToken(token: string) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
export async function saveProduct(
  user: AppUser,
  supplier: SupplierRow,
  product: CatalogueProduct,
  id: string,
  revision: number,
) {
  const role = await requireSupplier(user, supplier.id);
  const profile = JSON.parse(supplier.profile) as SupplierProfile;
  if (role !== "admin") {
    requireCondition(
      product.procurementCostCents === null,
      "Internal procurement costs belong to Gather inventory.",
    );
    if (product.approved)
      requireCondition(
        profile.selfPublish && profile.publication === "approved",
        "This catalogue requires administrator publication approval.",
        403,
      );
  }
  if (product.category === "Jewelry" && supplier.id !== "jewels-with-a-purpose")
    requireCondition(
      profile.jewelryApprovalReference,
      "An explicit jewelry exclusivity approval reference is required.",
      409,
    );
  requireCondition(
    product.fulfillmentOwnerId === supplier.id ||
      (role === "admin" && (await supplierById(product.fulfillmentOwnerId))),
    "Choose an authorized fulfillment owner.",
  );
  if (product.collectionId) {
    const collection = await database()
      .prepare(
        "SELECT id FROM supplier_collections WHERE id=? AND supplier_id=?",
      )
      .bind(product.collectionId, supplier.id)
      .first();
    requireCondition(collection, "Collection is outside this supplier.", 403);
  }
  if (product.termsId)
    requireCondition(
      await database()
        .prepare("SELECT id FROM supplier_terms WHERE id=? AND supplier_id=?")
        .bind(product.termsId, supplier.id)
        .first(),
      "Terms are outside this supplier.",
      403,
    );
  if (product.approved && ["active", "scheduled"].includes(product.status))
    requireCondition(
      product.images.length &&
        profile.publicConsent &&
        profile.publication === "approved" &&
        profile.rightsReference,
      "Approved public content and image rights are required to publish.",
    );
  const current = await productById(id);
  const now = Date.now();
  if (current) {
    requireCondition(
      current.supplier_id === supplier.id,
      "Product access denied.",
      403,
    );
    const result = await database().batch([
      database()
        .prepare(
          "UPDATE catalogue_products SET sku=?,body=?,revision=revision+1,updated_at=? WHERE id=? AND supplier_id=? AND revision=?",
        )
        .bind(
          product.sku,
          JSON.stringify(product),
          now,
          id,
          supplier.id,
          revision,
        ),
      auditStatement(
        user,
        supplier.id,
        id,
        "product_updated",
        { revision: revision + 1 },
        true,
      ),
    ]);
    requireCondition(
      result[0].meta.changes === 1,
      "Product changed. Reload before saving.",
      409,
    );
  } else {
    requireCondition(revision === 0, "Product not found.", 404);
    await database().batch([
      database()
        .prepare(
          "INSERT INTO catalogue_products (id,supplier_id,sku,body,revision,available,created_at,updated_at) VALUES (?,?,?,?,1,0,?,?)",
        )
        .bind(id, supplier.id, product.sku, JSON.stringify(product), now, now),
      auditStatement(user, supplier.id, id, "product_created", { revision: 1 }),
    ]);
  }
  return id;
}
export async function visibleCatalogue(
  user: AppUser | null,
  nonprofitId: string | null,
  slug: string | null,
) {
  const supplierRows = (
    await database()
      .prepare("SELECT * FROM suppliers WHERE status='active' ORDER BY slug")
      .all<SupplierRow>()
  ).results;
  const partners: {
    id: string;
    slug: string;
    name: string;
    biography: string;
    logo: string;
    website: string;
    designation: string;
    images: string[];
  }[] = [];
  const products = [];
  const collections = [];
  for (const supplier of supplierRows) {
    if (slug && supplier.slug !== slug) continue;
    const profile = JSON.parse(supplier.profile) as SupplierProfile;
    if (
      profile.publication !== "approved" ||
      !profile.publicConsent ||
      !profile.rightsReference
    )
      continue;
    partners.push({
      id: supplier.id,
      slug: supplier.slug,
      name: profile.name,
      biography: profile.biography,
      logo: profile.logo,
      website: profile.website,
      designation: profile.designation,
      images: profile.images,
    });
    const approvedPricing =
      user && nonprofitId
        ? await pricingAccess(user, nonprofitId, supplier.id)
        : false;
    const rows = (
      await database()
        .prepare(
          "SELECT * FROM catalogue_products WHERE supplier_id=? ORDER BY created_at DESC",
        )
        .bind(supplier.id)
        .all<ProductRow>()
    ).results;
    const collectionRows = (
      await database()
        .prepare("SELECT id,body FROM supplier_collections WHERE supplier_id=?")
        .bind(supplier.id)
        .all<{ id: string; body: string }>()
    ).results;
    const eligibleCollections = new Set<string>();
    for (const row of collectionRows) {
      const collection = JSON.parse(row.body) as Collection;
      if (activeCollection(collection)) {
        eligibleCollections.add(row.id);
        collections.push({
          id: row.id,
          supplierId: supplier.id,
          ...collection,
        });
      }
    }
    for (const row of rows) {
      const product = JSON.parse(row.body) as CatalogueProduct;
      if (
        !activeProduct(product) ||
        (product.collectionId && !eligibleCollections.has(product.collectionId))
      )
        continue;
      const projection = publicProduct(row.id, product, {
        id: supplier.id,
        name: profile.name,
      });
      const price =
        product.offer &&
        Date.parse(product.offer.startsAt) <= Date.now() &&
        Date.parse(product.offer.endsAt) > Date.now()
          ? product.offer.costCents
          : product.nonprofitCostCents;
      products.push({
        ...projection,
        pricingAccess: Boolean(approvedPricing),
        ...(approvedPricing
          ? { nonprofitCostCents: price, currency: "usd" }
          : {}),
      });
    }
  }
  return { partners, products, collections };
}
export function notificationStatement(
  id: string,
  recordId: string,
  recipient: string,
  subject: string,
  path: string,
) {
  return database()
    .prepare(
      "INSERT OR IGNORE INTO supplier_notifications (id,record_id,recipient,subject,path,status,created_at) VALUES (?,?,?,?,?,'pending',?)",
    )
    .bind(id, recordId, recipient, subject, path, Date.now());
}
const htmlEscape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
export async function deliverNotifications(recordId: string) {
  const rows = (
    await database()
      .prepare(
        "SELECT * FROM supplier_notifications WHERE record_id=? AND status='pending'",
      )
      .bind(recordId)
      .all<{ id: string; recipient: string; subject: string; path: string }>()
  ).results;
  for (const row of rows) {
    try {
      const origin = process.env.APP_URL;
      requireCondition(
        origin && new URL(origin).protocol === "https:",
        "APP_URL must be configured.",
      );
      await sendEmail({
        to: row.recipient,
        subject: row.subject,
        html: `<p>${htmlEscape(row.subject)}</p><p>Sign in to Gather to review the details.</p><p><a href="${htmlEscape(new URL(row.path, origin).href)}">Open Gather</a></p>`,
        idempotencyKey: `supplier-${row.id}`,
      });
      await database()
        .prepare(
          "UPDATE supplier_notifications SET status='sent',sent_at=? WHERE id=?",
        )
        .bind(Date.now(), row.id)
        .run();
    } catch {
      /* A saved pending notification can be retried by the administrator. */
    }
  }
}
export async function reservationScope(user: AppUser, row: ReservationRow) {
  const supplier = await supplierRole(user, row.supplier_id);
  if (supplier) return "supplier";
  await requireNonprofit(user, row.nonprofit_id);
  return "nonprofit";
}
export async function saveReservation(
  user: AppUser,
  row: ReservationRow,
  status: ReservationStatus,
  details: ReservationDetails,
) {
  const supplier = await supplierById(row.supplier_id);
  const profile = supplier
    ? (JSON.parse(supplier.profile) as SupplierProfile)
    : null;
  const nextRevision = row.revision + 1;
  const now = Date.now();
  const result = await database().batch([
    database()
      .prepare(
        "UPDATE supplier_reservations SET status=?,details=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?",
      )
      .bind(status, JSON.stringify(details), now, row.id, row.revision),
    auditStatement(
      user,
      row.supplier_id,
      row.id,
      status,
      {
        from: row.status,
        revision: nextRevision,
        reason: details.reason || "",
      },
      true,
    ),
    notificationStatement(
      `${row.id}-${nextRevision}-nonprofit`,
      row.id,
      details.contactEmail,
      `Supplier reservation ${status.replaceAll("_", " ")}`,
      "/marketplace",
    ),
    ...(profile?.contactEmail
      ? [
          notificationStatement(
            `${row.id}-${nextRevision}-supplier`,
            row.id,
            profile.contactEmail,
            `Supplier reservation ${status.replaceAll("_", " ")}`,
            "/vendors",
          ),
        ]
      : []),
  ]);
  requireCondition(
    result[0].meta.changes === 1,
    "Reservation changed. Reload before continuing.",
    409,
  );
  await deliverNotifications(row.id);
}
