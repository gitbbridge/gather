import {
  sqliteTable,
  text,
  integer,
  index,
  primaryKey,
  uniqueIndex,
  check,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const supplierPhotoJobs = sqliteTable(
  "supplier_photo_jobs",
  {
    id: text("id").primaryKey(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    sourceId: text("source_id").notNull(),
    requestKey: text("request_key").notNull(),
    position: integer("position").notNull(),
    planHash: text("plan_hash").notNull(),
    viewId: text("view_id").notNull(),
    viewTitle: text("view_title").notNull(),
    source: text("source").notNull(),
    prompt: text("prompt").notNull(),
    model: text("model").notNull(),
    status: text("status").notNull().default("queued"),
    assetPath: text("asset_path").notNull(),
    providerRequestId: text("provider_request_id"),
    generationStartedAt: integer("generation_started_at"),
    usage: text("usage"),
    createdBy: text("created_by").notNull(),
    reviewedBy: text("reviewed_by"),
    reviewedAt: integer("reviewed_at"),
    publishedUrl: text("published_url"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("supplier_photo_generation_started").on(table.generationStartedAt),
    uniqueIndex("supplier_photo_request_position").on(
      table.requestKey,
      table.position,
    ),
    index("supplier_photo_source").on(
      table.supplierId,
      table.sourceId,
      table.createdAt,
    ),
  ],
);

export const suppliers = sqliteTable("suppliers", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  kind: text("kind").notNull(),
  status: text("status").notNull().default("draft"),
  profile: text("profile").notNull(),
  applicationId: text("application_id").unique(),
  stripeAccountId: text("stripe_account_id").unique(),
  electronicApproved: integer("electronic_approved").notNull().default(0),
  electronicApprovalReference: text("electronic_approval_reference"),
  revision: integer("revision").notNull().default(1),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
export const supplierApplications = sqliteTable("supplier_applications", {
  id: text("id").primaryKey(),
  key: text("submission_key").notNull().unique(),
  tokenHash: text("token_hash").notNull(),
  body: text("body").notNull(),
  status: text("status").notNull().default("pending"),
  revision: integer("revision").notNull().default(1),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
export const supplierMembers = sqliteTable(
  "supplier_members",
  {
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    userId: text("user_id").notNull(),
    role: text("role").notNull(),
    revokedAt: integer("revoked_at"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.supplierId, table.userId] }),
    index("supplier_member_user").on(table.userId),
  ],
);
export const supplierInvitations = sqliteTable("supplier_invitations", {
  id: text("id").primaryKey(),
  supplierId: text("supplier_id")
    .notNull()
    .references(() => suppliers.id),
  email: text("email").notNull(),
  role: text("role").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: integer("expires_at").notNull(),
  acceptedAt: integer("accepted_at"),
  revokedAt: integer("revoked_at"),
  createdAt: integer("created_at").notNull(),
});
export const supplierTerms = sqliteTable("supplier_terms", {
  id: text("id").primaryKey(),
  supplierId: text("supplier_id")
    .notNull()
    .references(() => suppliers.id),
  body: text("body").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: integer("created_at").notNull(),
});
export const supplierCollections = sqliteTable("supplier_collections", {
  id: text("id").primaryKey(),
  supplierId: text("supplier_id")
    .notNull()
    .references(() => suppliers.id),
  body: text("body").notNull(),
  revision: integer("revision").notNull().default(1),
  updatedAt: integer("updated_at").notNull(),
});
export const catalogueProducts = sqliteTable(
  "catalogue_products",
  {
    id: text("id").primaryKey(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    sku: text("sku").notNull(),
    body: text("body").notNull(),
    revision: integer("revision").notNull().default(1),
    available: integer("available").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("catalogue_supplier_sku").on(table.supplierId, table.sku),
    check("catalogue_available_nonnegative", sql`${table.available} >= 0`),
  ],
);
export const catalogueRevisions = sqliteTable(
  "catalogue_revisions",
  {
    productId: text("product_id")
      .notNull()
      .references(() => catalogueProducts.id),
    revision: integer("revision").notNull(),
    body: text("body").notNull(),
    actorId: text("actor_id").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.productId, table.revision] })],
);
export const supplierPricingAccess = sqliteTable(
  "supplier_pricing_access",
  {
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    nonprofitId: text("nonprofit_id").notNull(),
    requestedAt: integer("requested_at").notNull(),
    status: text("status").notNull().default("requested"),
    reason: text("reason").notNull(),
    reviewedBy: text("reviewed_by"),
    reviewedAt: integer("reviewed_at"),
  },
  (table) => [primaryKey({ columns: [table.supplierId, table.nonprofitId] })],
);
export const supplierReservations = sqliteTable(
  "supplier_reservations",
  {
    id: text("id").primaryKey(),
    key: text("request_key").notNull().unique(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    productId: text("product_id")
      .notNull()
      .references(() => catalogueProducts.id),
    nonprofitId: text("nonprofit_id").notNull(),
    auctionId: text("auction_id").notNull(),
    quantity: integer("quantity").notNull(),
    status: text("status").notNull().default("requested"),
    details: text("details").notNull(),
    revision: integer("revision").notNull().default(1),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check("supplier_quantity_positive", sql`${table.quantity} > 0`),
    index("supplier_reservations_scope").on(
      table.supplierId,
      table.nonprofitId,
    ),
  ],
);
export const supplierAuctionLinks = sqliteTable(
  "supplier_auction_links",
  {
    reservationId: text("reservation_id")
      .notNull()
      .references(() => supplierReservations.id),
    itemId: text("item_id").notNull().unique(),
    auctionId: text("auction_id").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.reservationId, table.itemId] })],
);
export const supplierSettlements = sqliteTable("supplier_settlements", {
  id: text("id").primaryKey(),
  reservationId: text("reservation_id")
    .notNull()
    .unique()
    .references(() => supplierReservations.id),
  supplierId: text("supplier_id")
    .notNull()
    .references(() => suppliers.id),
  nonprofitId: text("nonprofit_id").notNull(),
  body: text("body").notNull(),
  totalCents: integer("total_cents").notNull(),
  status: text("status").notNull().default("due"),
  revision: integer("revision").notNull().default(1),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
export const supplierPayments = sqliteTable(
  "supplier_payments",
  {
    id: text("id").primaryKey(),
    settlementId: text("settlement_id")
      .notNull()
      .references(() => supplierSettlements.id),
    method: text("method").notNull(),
    status: text("status").notNull(),
    reference: text("reference").notNull(),
    stripeAccountId: text("stripe_account_id"),
    sessionId: text("session_id").unique(),
    paymentIntentId: text("payment_intent_id").unique(),
    refundCents: integer("refund_cents").notNull().default(0),
    feeCents: integer("fee_cents"),
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("supplier_one_active_payment")
      .on(table.settlementId)
      .where(
        sql`${table.status} IN ('creating','pending','mailed','received','paid')`,
      ),
  ],
);
export const supplierAssets = sqliteTable("supplier_assets", {
  id: text("id").primaryKey(),
  supplierId: text("supplier_id").references(() => suppliers.id),
  applicationKey: text("application_key"),
  tokenHash: text("token_hash"),
  path: text("path").notNull().unique(),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  purpose: text("purpose").notNull(),
  createdAt: integer("created_at").notNull(),
});
export const supplierAudit = sqliteTable(
  "supplier_audit",
  {
    id: text("id").primaryKey(),
    supplierId: text("supplier_id"),
    recordId: text("record_id").notNull(),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    detail: text("detail").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("supplier_audit_record").on(table.recordId, table.createdAt),
  ],
);
export const supplierNotifications = sqliteTable("supplier_notifications", {
  id: text("id").primaryKey(),
  recordId: text("record_id").notNull(),
  recipient: text("recipient").notNull(),
  subject: text("subject").notNull(),
  path: text("path").notNull(),
  status: text("status").notNull().default("pending"),
  createdAt: integer("created_at").notNull(),
  sentAt: integer("sent_at"),
});
