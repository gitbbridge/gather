import { z } from "zod";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { getAppUser, type AppUser } from "@/lib/auth";
import { database } from "@/lib/nonprofits";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  trustedMutationOrigin,
  rateLimitResponse,
} from "@/lib/security/rate-limit";
import {
  applicationSchema,
  productSchema,
  profileSchema,
  termsSchema,
  collectionSchema,
  acceptedProduct,
  effectiveCost,
  activeProduct,
  activeCollection,
  reservationTransition,
  type CatalogueProduct,
  type SupplierProfile,
  type SupplierApplication,
  type ReservationDetails,
  type Collection,
} from "@/lib/marketplace";
import {
  MarketplaceError,
  requireCondition,
  supplierById,
  requireSupplier,
  requireNonprofit,
  requirePricing,
  auditStatement,
  hashToken,
  saveProduct,
  visibleCatalogue,
  notificationStatement,
  deliverNotifications,
  reservationById,
  reservationScope,
  saveReservation,
  productById,
  type SupplierRow,
  type ProductRow,
  type ReservationRow,
} from "@/lib/marketplace-store";
import {
  integrateReservation,
  reconcileReservation,
  updateSettlement,
  supplierCheckout,
  supplierConnect,
  supplierRefund,
  refreshSupplierPayment,
  releaseLinkedReservation,
  syncReservationAuction,
  cancelSupplierCheckout,
} from "@/lib/marketplace-settlement";
import { jewelsCatalogue, jewelsDraft } from "@/lib/jewels-catalogue";

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
const id = z.string().min(1).max(100);
const inputSchema = z.object({
  action: z.string().max(60),
  key: z.string().uuid(),
  supplierId: id.optional(),
  id: id.optional(),
  revision: z.number().int().min(0).default(0),
  data: z.unknown().optional(),
});
type Command = z.infer<typeof inputSchema>;
const adminOnly = (user: AppUser) =>
  requireCondition(
    isPlatformAdmin(user),
    "Gather administrator access required.",
    403,
  );
async function chosenSupplier(user: AppUser, command: Command) {
  requireCondition(command.supplierId, "Choose a supplier.");
  await requireSupplier(user, command.supplierId);
  const supplier = await supplierById(command.supplierId);
  requireCondition(supplier, "Supplier not found.", 404);
  return supplier;
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const user = await getAppUser();
    if (url.searchParams.get("scope") === "offer") {
      requireCondition(user, "Sign in to request inventory.", 401);
      const product = await productById(url.searchParams.get("product") || "");
      requireCondition(product, "Product not found.", 404);
      await requirePricing(
        user,
        url.searchParams.get("nonprofit") || "",
        product.supplier_id,
      );
      const body = JSON.parse(product.body) as CatalogueProduct;
      const supplier = await supplierById(product.supplier_id);
      requireCondition(
        body.termsId && activeProduct(body) && supplier?.status === "active",
        "Approved terms and availability are required.",
        409,
      );
      const term = await database()
        .prepare("SELECT body FROM supplier_terms WHERE id=? AND supplier_id=?")
        .bind(body.termsId, product.supplier_id)
        .first<{ body: string }>();
      requireCondition(term, "Terms unavailable.");
      return json({
        termsId: body.termsId,
        revision: product.revision,
        available: product.available,
        accepted: acceptedProduct(
          body,
          termsSchema.parse(JSON.parse(term.body)),
          product.revision,
          (JSON.parse(supplier.profile) as SupplierProfile).name,
        ),
      });
    }
    if (url.searchParams.get("scope") !== "portal")
      return json(
        await visibleCatalogue(
          user,
          url.searchParams.get("nonprofit"),
          url.searchParams.get("partner"),
        ),
      );
    requireCondition(user, "Sign in to continue.", 401);
    const admin = isPlatformAdmin(user);
    const memberships = (
      await database()
        .prepare(
          "SELECT supplier_id FROM supplier_members WHERE user_id=? AND revoked_at IS NULL",
        )
        .bind(user.userId)
        .all<{ supplier_id: string }>()
    ).results;
    const allSuppliers = (
      await database()
        .prepare("SELECT * FROM suppliers ORDER BY created_at")
        .all<SupplierRow>()
    ).results;
    const suppliers = allSuppliers.filter(
      (row) =>
        admin ||
        (memberships.some((member) => member.supplier_id === row.id) &&
          row.status === "active" &&
          row.kind !== "gather"),
    );
    const supplierId = url.searchParams.get("supplier") || suppliers[0]?.id;
    const nonprofitId = url.searchParams.get("nonprofit");
    const nonprofits = admin
      ? (
          await database()
            .prepare("SELECT id,name FROM nonprofits ORDER BY name LIMIT 500")
            .all()
        ).results
      : (
          await database()
            .prepare("SELECT id,name FROM nonprofits WHERE owner=?")
            .bind(user.userId)
            .all()
        ).results;
    const auctions = admin
      ? (
          await database()
            .prepare("SELECT id,nonprofit_id,state FROM auctions LIMIT 500")
            .all<{ id: string; nonprofit_id: string; state: string }>()
        ).results
      : (
          await database()
            .prepare("SELECT id,nonprofit_id,state FROM auctions WHERE owner=?")
            .bind(user.userId)
            .all<{ id: string; nonprofit_id: string; state: string }>()
        ).results;
    if (nonprofitId) {
      await requireNonprofit(user, nonprofitId);
      const reservations = (
        await database()
          .prepare(
            "SELECT * FROM supplier_reservations WHERE nonprofit_id=? ORDER BY created_at DESC LIMIT 500",
          )
          .bind(nonprofitId)
          .all<ReservationRow>()
      ).results;
      const settlements = (
        await database()
          .prepare(
            "SELECT * FROM supplier_settlements WHERE nonprofit_id=? ORDER BY created_at DESC LIMIT 500",
          )
          .bind(nonprofitId)
          .all()
      ).results;
      const payments = (
        await database()
          .prepare(
            "SELECT p.* FROM supplier_payments p JOIN supplier_settlements s ON s.id=p.settlement_id WHERE s.nonprofit_id=? ORDER BY p.created_at DESC LIMIT 500",
          )
          .bind(nonprofitId)
          .all()
      ).results;
      const access = (
        await database()
          .prepare("SELECT * FROM supplier_pricing_access WHERE nonprofit_id=?")
          .bind(nonprofitId)
          .all()
      ).results;
      return json({
        admin,
        suppliers: [],
        nonprofits,
        auctions: auctions.map((row) => ({
          id: row.id,
          nonprofitId: row.nonprofit_id,
          name: JSON.parse(row.state).name,
        })),
        reservations,
        settlements,
        payments,
        access,
      });
    }
    const base = {
      admin,
      suppliers,
      nonprofits,
      auctions: auctions.map((row) => ({
        id: row.id,
        nonprofitId: row.nonprofit_id,
        name: JSON.parse(row.state).name,
      })),
    };
    const applications = admin
      ? (
          await database()
            .prepare(
              "SELECT id,body,status,revision,created_at FROM supplier_applications ORDER BY created_at DESC LIMIT 500",
            )
            .all()
        ).results
      : [];
    if (!supplierId)
      return json({
        ...base,
        applications,
        products: [],
        collections: [],
        terms: [],
        reservations: [],
        settlements: [],
        payments: [],
        access: [],
        members: [],
        audit: [],
        notifications: [],
      });
    const role = await requireSupplier(user, supplierId);
    const [
      products,
      collections,
      terms,
      reservations,
      settlements,
      payments,
      access,
      members,
      audit,
      notifications,
    ] = await Promise.all([
      database()
        .prepare(
          "SELECT * FROM catalogue_products WHERE supplier_id=? ORDER BY created_at DESC LIMIT 1000",
        )
        .bind(supplierId)
        .all(),
      database()
        .prepare(
          "SELECT * FROM supplier_collections WHERE supplier_id=? ORDER BY updated_at DESC",
        )
        .bind(supplierId)
        .all(),
      database()
        .prepare(
          "SELECT * FROM supplier_terms WHERE supplier_id=? ORDER BY created_at DESC",
        )
        .bind(supplierId)
        .all(),
      database()
        .prepare(
          "SELECT * FROM supplier_reservations WHERE supplier_id=? ORDER BY created_at DESC LIMIT 500",
        )
        .bind(supplierId)
        .all(),
      database()
        .prepare(
          "SELECT * FROM supplier_settlements WHERE supplier_id=? ORDER BY created_at DESC LIMIT 500",
        )
        .bind(supplierId)
        .all(),
      database()
        .prepare(
          "SELECT p.* FROM supplier_payments p JOIN supplier_settlements s ON s.id=p.settlement_id WHERE s.supplier_id=? ORDER BY p.created_at DESC LIMIT 500",
        )
        .bind(supplierId)
        .all(),
      database()
        .prepare(
          "SELECT a.*,n.name FROM supplier_pricing_access a JOIN nonprofits n ON n.id=a.nonprofit_id WHERE supplier_id=?",
        )
        .bind(supplierId)
        .all(),
      database()
        .prepare(
          "SELECT user_id,role,revoked_at FROM supplier_members WHERE supplier_id=?",
        )
        .bind(supplierId)
        .all(),
      database()
        .prepare(
          "SELECT * FROM supplier_audit WHERE supplier_id=? ORDER BY created_at DESC LIMIT 200",
        )
        .bind(supplierId)
        .all(),
      database()
        .prepare(
          "SELECT n.id,n.record_id,n.subject,n.status,n.created_at FROM supplier_notifications n WHERE n.record_id IN (SELECT id FROM supplier_reservations WHERE supplier_id=?) ORDER BY created_at DESC LIMIT 200",
        )
        .bind(supplierId)
        .all(),
    ]);
    const assets = (
      await database()
        .prepare(
          "SELECT id,name,mime FROM supplier_assets WHERE supplier_id=? OR application_key IN (SELECT a.submission_key FROM supplier_applications a JOIN suppliers s ON s.application_id=a.id WHERE s.id=?) ORDER BY created_at DESC LIMIT 100",
        )
        .bind(supplierId, supplierId)
        .all()
    ).results;
    return json({
      ...base,
      supplierId,
      role,
      assets,
      applications,
      products: products.results,
      collections: collections.results,
      terms: terms.results,
      reservations: reservations.results,
      settlements: settlements.results,
      payments: payments.results,
      access: access.results,
      members: members.results,
      audit: audit.results,
      notifications: notifications.results,
    });
  } catch (error) {
    return failure(error);
  }
}

async function submitApplication(command: Command) {
  const { application, token } = z
    .object({ application: applicationSchema, token: z.string().uuid() })
    .parse(command.data);
  const tokenHash = await hashToken(token);
  const existing = await database()
    .prepare(
      "SELECT id,token_hash FROM supplier_applications WHERE submission_key=?",
    )
    .bind(command.key)
    .first<{ id: string; token_hash: string }>();
  if (existing) {
    requireCondition(
      existing.token_hash === tokenHash,
      "Submission token mismatch.",
      403,
    );
    return { id: existing.id, duplicate: true };
  }
  if (application.assetIds.length) {
    const assets = (
      await database()
        .prepare(
          "SELECT id FROM supplier_assets WHERE application_key=? AND token_hash=? AND supplier_id IS NULL",
        )
        .bind(command.key, tokenHash)
        .all<{ id: string }>()
    ).results;
    requireCondition(
      application.assetIds.every((asset) =>
        assets.some((row) => row.id === asset),
      ),
      "One or more uploads do not belong to this application.",
      403,
    );
  }
  const applicationId = crypto.randomUUID();
  const now = Date.now();
  const recipients = (process.env.PLATFORM_ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  await database().batch([
    database()
      .prepare(
        "INSERT INTO supplier_applications (id,submission_key,token_hash,body,status,revision,created_at,updated_at) VALUES (?,?,?,?,'pending',1,?,?)",
      )
      .bind(
        applicationId,
        command.key,
        tokenHash,
        JSON.stringify(application),
        now,
        now,
      ),
    auditStatement(null, null, applicationId, "application_submitted", {
      publicConsent: application.publicConsent,
    }),
    notificationStatement(
      `${applicationId}-ack`,
      applicationId,
      application.contactEmail,
      "Your Gather supplier application is pending review",
      "/suppliers/onboarding",
    ),
    ...recipients.map((recipient, index) =>
      notificationStatement(
        `${applicationId}-admin-${index}`,
        applicationId,
        recipient,
        "Supplier application ready for review",
        "/admin/suppliers",
      ),
    ),
  ]);
  await deliverNotifications(applicationId);
  return { id: applicationId };
}
async function initialize(user: AppUser) {
  adminOnly(user);
  const now = Date.now();
  const makeProfile = (name: string, designation: string): SupplierProfile => ({
    name,
    biography: "",
    website: "",
    logo: "",
    images: [],
    designation,
    contactEmail: "",
    accountingEmail: "",
    publicConsent: false,
    rightsReference: "",
    publication: "draft",
    selfPublish: false,
    jewelryApprovalReference: "",
  });
  const statements = [
    database()
      .prepare(
        "INSERT OR IGNORE INTO suppliers (id,slug,kind,status,profile,revision,created_at,updated_at) VALUES ('gather-inventory','gather','gather','active',?,1,?,?)",
      )
      .bind(
        JSON.stringify(makeProfile("Gather", "Gather-operated inventory")),
        now,
        now,
      ),
    database()
      .prepare(
        "INSERT OR IGNORE INTO suppliers (id,slug,kind,status,profile,revision,created_at,updated_at) VALUES ('jewels-with-a-purpose','jewels-with-a-purpose','external','draft',?,1,?,?)",
      )
      .bind(
        JSON.stringify(
          makeProfile(
            "Jewels With a Purpose",
            "Gather's Exclusive Jewelry Partner",
          ),
        ),
        now,
        now,
      ),
    auditStatement(
      user,
      "gather-inventory",
      "gather-inventory",
      "marketplace_initialized",
      { supplierMaterialsPending: true },
    ),
  ];
  for (const [slug, name, expectedPieces, auctionType] of [
    ["everyday-elegance", "Everyday Elegance", 12, "silent"],
    ["mother-of-pearl", "Elegant Mother-of-Pearl", 2, "silent"],
    ["santorini-faith", "Santorini Faith", 3, "silent"],
    ["modern-elegance", "Modern Elegance", 1, "live"],
  ] as const) {
    const body: Collection = {
      name,
      description: "",
      expectedPieces,
      auctionType,
      startsAt: null,
      endsAt: null,
      status: "draft",
    };
    statements.push(
      database()
        .prepare(
          "INSERT OR IGNORE INTO supplier_collections (id,supplier_id,body,revision,updated_at) VALUES (?,'jewels-with-a-purpose',?,1,?)",
        )
        .bind(`jwap-${slug}`, JSON.stringify(body), now),
    );
  }
  await database().batch(statements);
  return { ok: true };
}
async function reviewApplication(user: AppUser, command: Command) {
  adminOnly(user);
  const data = z
    .object({
      status: z.enum(["pending", "approved", "declined"]),
      reason: z.string().trim().min(1).max(2000),
      jewelryApprovalReference: z.string().max(1000).default(""),
    })
    .parse(command.data);
  const row = await database()
    .prepare("SELECT * FROM supplier_applications WHERE id=?")
    .bind(command.id)
    .first<{ id: string; body: string; revision: number; status: string }>();
  requireCondition(row, "Application not found.", 404);
  requireCondition(
    row.revision === command.revision,
    "Application changed. Reload.",
    409,
  );
  const application = JSON.parse(row.body) as SupplierApplication;
  if (data.status === "approved") {
    const jewelry = application.categories.includes("Jewelry");
    const knownJewels = command.supplierId === "jewels-with-a-purpose";
    if (jewelry && !knownJewels)
      requireCondition(
        data.jewelryApprovalReference,
        "Record the confirmed jewelry exclusivity change.",
      );
    if (knownJewels)
      requireCondition(
        /jewels with a purpose/i.test(
          application.legalName + " " + application.brandName,
        ),
        "Match the actual Jewels With a Purpose application.",
      );
    const supplierId = knownJewels ? "jewels-with-a-purpose" : row.id;
    const existing = await supplierById(supplierId);
    requireCondition(
      !existing?.application_id || existing.application_id === row.id,
      "Supplier already linked to another application.",
      409,
    );
    const profile = {
      name: application.brandName || application.legalName,
      biography: application.biography,
      website: application.website,
      logo: "",
      images: [],
      designation: knownJewels ? "Gather's Exclusive Jewelry Partner" : "",
      contactEmail: application.contactEmail,
      accountingEmail: application.accountingEmail,
      publicConsent: application.publicConsent,
      rightsReference: "",
      publication: "draft",
      selfPublish: false,
      jewelryApprovalReference: data.jewelryApprovalReference,
    };
    await database().batch([
      database()
        .prepare(
          "UPDATE supplier_applications SET status=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?",
        )
        .bind(data.status, Date.now(), row.id, command.revision),
      auditStatement(
        user,
        supplierId,
        row.id,
        "application_approved",
        { reason: data.reason },
        true,
      ),
      database()
        .prepare(
          "INSERT INTO suppliers (id,slug,kind,status,profile,application_id,revision,created_at,updated_at) VALUES (?,?,'external','approved',?,?,1,?,?) ON CONFLICT(id) DO UPDATE SET application_id=excluded.application_id,profile=excluded.profile,status='approved',revision=suppliers.revision+1,updated_at=excluded.updated_at",
        )
        .bind(
          supplierId,
          knownJewels ? supplierId : `partner-${row.id.slice(0, 8)}`,
          JSON.stringify(profile),
          row.id,
          Date.now(),
          Date.now(),
        ),
    ]);
    return { supplierId };
  }
  await database().batch([
    database()
      .prepare(
        "UPDATE supplier_applications SET status=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?",
      )
      .bind(data.status, Date.now(), row.id, command.revision),
    auditStatement(
      user,
      null,
      row.id,
      `application_${data.status}`,
      { reason: data.reason },
      true,
    ),
  ]);
  return { ok: true };
}
async function invite(user: AppUser, command: Command) {
  const supplier = await chosenSupplier(user, command);
  const role = await requireSupplier(user, supplier.id);
  requireCondition(
    role === "admin" || role === "owner",
    "Supplier owner access is required.",
    403,
  );
  requireCondition(
    ["approved", "active"].includes(supplier.status) &&
      supplier.kind === "external",
    "Approve the application before inviting a supplier.",
  );
  const data = z
    .object({
      email: z.string().trim().email(),
      role: z.enum(["owner", "staff"]),
    })
    .parse(command.data);
  if (role !== "admin")
    requireCondition(
      data.role === "staff",
      "Gather approves supplier owners.",
      403,
    );
  const token = crypto.randomUUID() + crypto.randomUUID();
  const invitationId = command.key;
  const now = Date.now();
  const existing = await database()
    .prepare("SELECT id FROM supplier_invitations WHERE id=?")
    .bind(invitationId)
    .first();
  requireCondition(
    !existing,
    "Invitation already created. Use a new request to resend.",
    409,
  );
  await database().batch([
    database()
      .prepare(
        "INSERT INTO supplier_invitations (id,supplier_id,email,role,token_hash,expires_at,created_at) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        invitationId,
        supplier.id,
        data.email.toLowerCase(),
        data.role,
        await hashToken(token),
        now + 7 * 86400000,
        now,
      ),
    auditStatement(user, supplier.id, invitationId, "supplier_invited", {
      role: data.role,
    }),
  ]);
  const origin = process.env.APP_URL;
  requireCondition(origin, "APP_URL is required.");
  const returnTo = `/vendors/activate?invitation=${invitationId}&token=${encodeURIComponent(token)}`;
  const redirectTo = new URL(
    `/auth/callback?return_to=${encodeURIComponent(returnTo)}`,
    origin,
  ).href;
  const { error } =
    await createSupabaseAdminClient().auth.admin.inviteUserByEmail(data.email, {
      redirectTo,
    });
  if (error) {
    // Existing users receive the same organization invitation through Gather's mail service.
    const { sendEmail } = await import("@/lib/email/resend");
    const url = new URL(returnTo, origin).href;
    await sendEmail({
      to: data.email,
      subject: "Your Gather supplier invitation",
      html: `<p>Sign in with the invited email to activate your individual Vendor Portal account.</p><p><a href="${url.replaceAll("&", "&amp;")}">Accept invitation</a></p>`,
      idempotencyKey: `supplier-invite-${invitationId}`,
    });
  }
  return { ok: true };
}
async function activate(user: AppUser, command: Command) {
  const data = z
    .object({ invitationId: id, token: z.string().min(64).max(100) })
    .parse(command.data);
  const row = await database()
    .prepare("SELECT * FROM supplier_invitations WHERE id=?")
    .bind(data.invitationId)
    .first<{
      supplier_id: string;
      email: string;
      role: string;
      token_hash: string;
      expires_at: number;
      accepted_at: number | null;
      revoked_at: number | null;
    }>();
  requireCondition(
    row &&
      !row.revoked_at &&
      row.email === user.email.toLowerCase() &&
      row.token_hash === (await hashToken(data.token)),
    "Invitation is invalid or belongs to another email.",
    403,
  );
  if (row.accepted_at) return { ok: true };
  requireCondition(row.expires_at > Date.now(), "Invitation expired.", 409);
  const supplier = await supplierById(row.supplier_id);
  requireCondition(
    supplier && ["approved", "active"].includes(supplier.status),
    "Supplier activation is unavailable.",
    409,
  );
  await database().batch([
    database()
      .prepare(
        "INSERT INTO supplier_members (supplier_id,user_id,role,created_at) VALUES (?,?,?,?) ON CONFLICT(supplier_id,user_id) DO UPDATE SET role=excluded.role,revoked_at=NULL",
      )
      .bind(row.supplier_id, user.userId, row.role, Date.now()),
    database()
      .prepare(
        "UPDATE suppliers SET status='active',updated_at=?,revision=revision+1 WHERE id=?",
      )
      .bind(Date.now(), row.supplier_id),
    database()
      .prepare("UPDATE supplier_invitations SET accepted_at=? WHERE id=?")
      .bind(Date.now(), data.invitationId),
    auditStatement(
      user,
      row.supplier_id,
      data.invitationId,
      "supplier_activated",
      { role: row.role },
    ),
  ]);
  return { ok: true };
}

async function reserve(
  user: AppUser,
  command: Command,
  prepareOnly = false,
): Promise<{ id: string; statements?: D1PreparedStatement[] }> {
  const data = z
    .object({
      productId: id,
      nonprofitId: id,
      auctionId: id,
      quantity: z.number().int().min(1).max(100),
      eventDate: z.string().datetime(),
      shipTo: z.string().trim().max(4000),
      acceptTermsId: id,
      acceptRevision: z.number().int().min(1),
    })
    .parse(command.data);
  await requirePricing(user, data.nonprofitId, command.supplierId || "");
  const duplicate = await database()
    .prepare(
      "SELECT id,nonprofit_id,product_id FROM supplier_reservations WHERE request_key=?",
    )
    .bind(command.key)
    .first<{ id: string; nonprofit_id: string; product_id: string }>();
  if (duplicate) {
    requireCondition(
      duplicate.nonprofit_id === data.nonprofitId &&
        duplicate.product_id === data.productId,
      "Request key was already used.",
      409,
    );
    return { id: duplicate.id };
  }
  const auction = await database()
    .prepare("SELECT id FROM auctions WHERE id=? AND nonprofit_id=?")
    .bind(data.auctionId, data.nonprofitId)
    .first();
  requireCondition(auction, "Choose an auction owned by this nonprofit.", 403);
  const product = await productById(data.productId);
  requireCondition(
    product && product.supplier_id === command.supplierId,
    "Product not found.",
    404,
  );
  const body = JSON.parse(product.body) as CatalogueProduct;
  requireCondition(
    activeProduct(body) &&
      body.termsId &&
      body.termsId === data.acceptTermsId &&
      product.revision === data.acceptRevision &&
      effectiveCost(body) !== null,
    "Product, terms, or pricing changed. Review the current offer.",
    409,
  );
  const supplier = await supplierById(product.supplier_id);
  const profile = supplier
    ? (JSON.parse(supplier.profile) as SupplierProfile)
    : null;
  requireCondition(
    supplier?.status === "active" &&
      profile?.publication === "approved" &&
      profile.publicConsent,
    "Supplier is unavailable.",
    409,
  );
  if (body.collectionId) {
    const collection = await database()
      .prepare(
        "SELECT body FROM supplier_collections WHERE id=? AND supplier_id=?",
      )
      .bind(body.collectionId, supplier.id)
      .first<{ body: string }>();
    requireCondition(
      collection && activeCollection(JSON.parse(collection.body)),
      "Collection is unavailable.",
      409,
    );
  }
  const term = await database()
    .prepare("SELECT body FROM supplier_terms WHERE id=? AND supplier_id=?")
    .bind(body.termsId, supplier.id)
    .first<{ body: string }>();
  requireCondition(term, "Approved terms are required.");
  const terms = termsSchema.parse(JSON.parse(term.body));
  const eventTime = Date.parse(data.eventDate);
  requireCondition(
    eventTime >= Date.now() + terms.leadDays * 86400000 &&
      !body.blackoutDates.includes(data.eventDate.slice(0, 10)),
    "Event does not meet the lead time or blackout dates.",
  );
  requireCondition(
    (!body.availableFrom || eventTime >= Date.parse(body.availableFrom)) &&
      (!body.availableUntil || eventTime < Date.parse(body.availableUntil)),
    "Event falls outside product availability.",
  );
  if (body.type === "physical")
    requireCondition(data.shipTo, "A ship-to address is required.");
  const reservationId = crypto.randomUUID();
  const now = Date.now();
  // This accepted offer is immutable. Supplier confirmation rechecks stock without rewriting terms.
  const details: ReservationDetails = {
    eventDate: data.eventDate,
    shipTo: data.shipTo,
    contactEmail: user.email,
    accepted: acceptedProduct(body, terms, product.revision, profile.name),
    expectedReturnAt:
      terms.returnDays === null
        ? undefined
        : new Date(eventTime + terms.returnDays * 86400000).toISOString(),
  };
  const statements = [
    database()
      .prepare(
        "INSERT INTO supplier_reservations (id,request_key,supplier_id,product_id,nonprofit_id,auction_id,quantity,status,details,revision,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'requested',?,1,?,?)",
      )
      .bind(
        reservationId,
        command.key,
        supplier.id,
        product.id,
        data.nonprofitId,
        data.auctionId,
        data.quantity,
        JSON.stringify(details),
        now,
        now,
      ),
    auditStatement(user, supplier.id, reservationId, "reservation_requested", {
      productId: product.id,
      revision: product.revision,
      quantity: data.quantity,
      agreementReference: terms.agreementReference,
    }),
    notificationStatement(
      `${reservationId}-request`,
      reservationId,
      profile.contactEmail,
      "New supplier reservation request",
      "/vendors",
    ),
  ];
  if (prepareOnly) return { id: reservationId, statements };
  await database().batch(statements);
  await deliverNotifications(reservationId);
  return { id: reservationId };
}

async function reserveCollection(user: AppUser, command: Command) {
  const data = z
    .object({
      collectionId: id,
      nonprofitId: id,
      auctionId: id,
      eventDate: z.string().datetime(),
      shipTo: z.string().max(4000),
      items: z
        .array(
          z.object({
            productId: id,
            acceptTermsId: id,
            acceptRevision: z.number().int().min(1),
            quantity: z.number().int().min(1).max(100),
          }),
        )
        .min(1)
        .max(25),
    })
    .parse(command.data);
  await requirePricing(user, data.nonprofitId, command.supplierId || "");
  const digest = await hashToken(JSON.stringify(data));
  const previous = await database()
    .prepare("SELECT actor_id,detail FROM supplier_audit WHERE id=?")
    .bind(command.key)
    .first<{ actor_id: string; detail: string }>();
  if (previous) {
    const recorded = JSON.parse(previous.detail) as {
      digest: string;
      reservationIds: string[];
    };
    requireCondition(
      previous.actor_id === user.userId && recorded.digest === digest,
      "This request key was already used.",
      409,
    );
    return { ids: recorded.reservationIds, duplicate: true };
  }
  requireCondition(
    new Set(data.items.map((item) => item.productId)).size ===
      data.items.length,
    "Choose each collection product once.",
  );
  const statements: D1PreparedStatement[] = [];
  const reservationIds: string[] = [];
  for (const item of data.items) {
    const product = await productById(item.productId);
    requireCondition(
      product &&
        (JSON.parse(product.body) as CatalogueProduct).collectionId ===
          data.collectionId,
      "Every item must belong to the selected collection.",
    );
    const plan = await reserve(
      user,
      {
        ...command,
        key: `${command.key}:${item.productId}`,
        data: { ...data, ...item },
      },
      true,
    );
    requireCondition(
      plan.statements,
      "Collection request is already partially recorded. Reload before retrying.",
      409,
    );
    statements.push(...plan.statements);
    reservationIds.push(plan.id);
  }
  statements.push(
    database()
      .prepare(
        "INSERT INTO supplier_audit (id,supplier_id,record_id,actor_id,action,detail,created_at) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        command.key,
        command.supplierId,
        data.collectionId,
        user.userId,
        "collection_requested",
        JSON.stringify({ digest, reservationIds }),
        Date.now(),
      ),
  );
  await database().batch(statements);
  for (const reservationId of reservationIds)
    await deliverNotifications(reservationId);
  return { ids: reservationIds };
}

async function transition(user: AppUser, command: Command) {
  requireCondition(command.id, "Choose a reservation.");
  const row = await reservationById(command.id);
  requireCondition(row, "Reservation not found.", 404);
  const scope = await reservationScope(user, row);
  requireCondition(
    row.revision === command.revision,
    "Reservation changed. Reload.",
    409,
  );
  const data = z
    .object({
      operation: z.enum([
        "confirm",
        "decline",
        "cancel",
        "dispatch",
        "fulfill",
        "receive",
        "return_dispatch",
        "return_receive",
        "close",
      ]),
      reason: z.string().trim().max(2000).default(""),
      carrier: z.string().trim().max(160).default(""),
      tracking: z.string().trim().max(300).default(""),
      discrepancy: z.string().trim().max(2000).default(""),
      receiptQuantity: z
        .number()
        .int()
        .min(0)
        .max(100)
        .nullable()
        .default(null),
      restockQuantity: z.number().int().min(0).max(100).default(0),
      exception: z.string().trim().max(2000).default(""),
    })
    .parse(command.data);
  const supplierActions = [
    "confirm",
    "decline",
    "dispatch",
    "fulfill",
    "return_receive",
    "close",
  ];
  if (supplierActions.includes(data.operation))
    requireCondition(
      scope === "supplier",
      "The supplier must perform this action.",
      403,
    );
  if (["receive", "return_dispatch"].includes(data.operation))
    requireCondition(
      scope === "nonprofit" || isPlatformAdmin(user),
      "The nonprofit must perform this action.",
      403,
    );
  const details = JSON.parse(row.details) as ReservationDetails;
  requireCondition(details.accepted, "Accepted terms are unavailable.");
  const now = new Date().toISOString();
  if (data.operation === "cancel") {
    requireCondition(data.reason, "Record the cancellation reason.");
    const linked = await database()
      .prepare(
        "SELECT item_id FROM supplier_auction_links WHERE reservation_id=? LIMIT 1",
      )
      .bind(row.id)
      .first();
    // Confirmed obligations require supplier agreement to a release.
    if (row.status === "reserved")
      requireCondition(
        scope === "supplier" && data.reason,
        "The supplier must authorize cancellation under the accepted terms.",
        403,
      );
    if (linked) {
      details.reason = data.reason;
      return releaseLinkedReservation(user, row, details);
    }
  }
  if (data.operation === "confirm") {
    const supplier = await supplierById(row.supplier_id);
    requireCondition(supplier?.status === "active", "Supplier is inactive.");
    requireCondition(
      Date.parse(details.eventDate) > Date.now(),
      "The event date has passed. Request a new reservation.",
    );
  }
  if (data.operation === "fulfill") {
    requireCondition(
      details.accepted.product.type !== "physical" && data.reason,
      "Record the nonphysical fulfillment confirmation.",
    );
    details.receivedAt = now;
    details.receivedQuantity = row.quantity;
  }
  if (data.operation === "return_dispatch")
    requireCondition(
      details.accepted.product.type === "physical" &&
        details.accepted.terms.returnDays !== null,
      "Returns must be permitted by the accepted agreement.",
    );
  if (["dispatch", "return_dispatch"].includes(data.operation))
    requireCondition(
      data.carrier && data.tracking,
      "Carrier and tracking are required.",
    );
  if (data.operation === "dispatch") {
    details.outboundCarrier = data.carrier;
    details.outboundTracking = data.tracking;
    details.dispatchedAt = now;
  }
  if (data.operation === "receive") {
    requireCondition(
      data.receiptQuantity !== null && data.receiptQuantity <= row.quantity,
      "Record the quantity actually received.",
    );
    if (data.receiptQuantity !== row.quantity)
      requireCondition(
        data.discrepancy,
        "Explain the shipment quantity discrepancy.",
      );
    details.receivedAt = now;
    details.receivedQuantity = data.receiptQuantity;
    details.discrepancy = data.discrepancy;
  }
  if (data.operation === "return_dispatch") {
    details.returnCarrier = data.carrier;
    details.returnTracking = data.tracking;
    details.returnDispatchedAt = now;
  }
  if (data.operation === "return_receive") {
    requireCondition(
      data.receiptQuantity !== null && data.receiptQuantity <= row.quantity,
      "Record the quantity physically returned.",
    );
    details.returnReceivedAt = now;
    details.returnedQuantity = data.receiptQuantity;
    details.exception = data.exception;
  }
  if (data.operation === "close") {
    if (details.accepted.product.type === "physical")
      requireCondition(
        ["on_consignment", "inspection"].includes(row.status),
        "Confirm physical delivery before closing this reservation.",
      );
    const settlement = await database()
      .prepare(
        "SELECT status,body FROM supplier_settlements WHERE reservation_id=?",
      )
      .bind(row.id)
      .first<{ status: string; body: string }>();
    requireCondition(
      settlement &&
        ["paid", "no_payment_due", "refunded"].includes(settlement.status),
      "Reconcile settlement before closure.",
      409,
    );
    const paidQuantity =
      settlement.status === "refunded"
        ? 0
        : (JSON.parse(settlement.body).quantity as number);
    requireCondition(
      data.restockQuantity <= row.quantity - paidQuantity,
      "Returned quantity exceeds unsold inventory.",
    );
    const physical =
      details.accepted.terms.arrangement === "physical_consignment";
    if (physical && paidQuantity < row.quantity)
      requireCondition(
        row.status === "inspection" && details.returnReceivedAt,
        "Receive and inspect unsold consignment before closure.",
      );
    if (physical)
      requireCondition(
        data.restockQuantity <= (details.returnedQuantity || 0),
        "Only physically returned and inspected packages may be restocked.",
      );
    requireCondition(
      data.restockQuantity + paidQuantity === row.quantity || data.exception,
      "Explain missing, damaged, or unresalable inventory.",
    );
    details.restockQuantity = data.restockQuantity;
    details.exception = data.exception;
    details.inspectedAt = now;
  }
  details.reason = data.reason;
  const next = reservationTransition(row.status, data.operation);
  await saveReservation(user, row, next, details);
  return { ok: true };
}

async function execute(user: AppUser, command: Command): Promise<unknown> {
  if (command.action === "initialize") return initialize(user);
  if (command.action === "import_jewels_materials") {
    adminOnly(user);
    await initialize(user);
    const supplier = await supplierById("jewels-with-a-purpose");
    requireCondition(supplier, "Jewels draft supplier is unavailable.");
    let imported = 0;
    for (const row of jewelsCatalogue) {
      const productId = `jwap-${row.sku.toLowerCase()}`;
      if (await productById(productId)) continue;
      await saveProduct(
        user,
        supplier,
        productSchema.parse(jewelsDraft(row)),
        productId,
        0,
      );
      imported++;
    }
    return {
      imported,
      pending:
        "Supplier activation, confidential rates, verified stock, approved commercial terms, and publication review are required.",
    };
  }
  if (command.action === "review_application")
    return reviewApplication(user, command);
  if (command.action === "invite") return invite(user, command);
  if (command.action === "activate") return activate(user, command);
  if (command.action === "reserve") return reserve(user, command);
  if (command.action === "reserve_collection")
    return reserveCollection(user, command);
  if (command.action === "transition") return transition(user, command);
  if (command.action === "integrate")
    return integrateReservation(user, command.id || "", command.data);
  if (command.action === "reconcile")
    return reconcileReservation(user, command.id || "");
  if (command.action === "settlement")
    return updateSettlement(user, command.id || "", command.data);
  if (command.action === "checkout")
    return supplierCheckout(user, command.id || "", command.data);
  if (command.action === "connect")
    return supplierConnect(user, command.supplierId || "");
  if (command.action === "refund")
    return supplierRefund(user, command.id || "", command.data, command.key);
  if (command.action === "refresh_payment")
    return refreshSupplierPayment(user, command.id || "");
  if (command.action === "cancel_checkout")
    return cancelSupplierCheckout(user, command.id || "");
  if (command.action === "sync_auction")
    return syncReservationAuction(user, command.id || "");
  if (command.action === "retry_notifications") {
    adminOnly(user);
    await deliverNotifications(command.id || "");
    return { ok: true };
  }
  if (command.action === "request_pricing") {
    const data = z
      .object({ nonprofitId: id, reason: z.string().trim().min(3).max(2000) })
      .parse(command.data);
    await requireNonprofit(user, data.nonprofitId);
    requireCondition(
      command.supplierId && (await supplierById(command.supplierId)),
      "Choose a supplier.",
    );
    await database().batch([
      database()
        .prepare(
          "INSERT INTO supplier_pricing_access (supplier_id,nonprofit_id,requested_at,status,reason) VALUES (?,?,?,'requested',?) ON CONFLICT(supplier_id,nonprofit_id) DO UPDATE SET requested_at=excluded.requested_at,reason=excluded.reason,status=CASE WHEN supplier_pricing_access.status='approved' THEN 'approved' ELSE 'requested' END",
        )
        .bind(command.supplierId, data.nonprofitId, Date.now(), data.reason),
      auditStatement(
        user,
        command.supplierId,
        data.nonprofitId,
        "pricing_interest_recorded",
        { reason: data.reason },
      ),
    ]);
    return { ok: true };
  }
  if (command.action === "review_pricing") {
    adminOnly(user);
    const data = z
      .object({
        nonprofitId: id,
        status: z.enum(["approved", "revoked"]),
        reason: z.string().min(1).max(2000),
      })
      .parse(command.data);
    if (data.status === "approved") {
      const { data: organization, error } = await createSupabaseAdminClient()
        .from("organizations")
        .select("verification_status")
        .eq("id", data.nonprofitId)
        .maybeSingle();
      requireCondition(
        !error && organization?.verification_status === "verified",
        "Verify nonprofit status before approving confidential pricing.",
      );
    }
    await database().batch([
      database()
        .prepare(
          "UPDATE supplier_pricing_access SET status=?,reviewed_by=?,reviewed_at=? WHERE supplier_id=? AND nonprofit_id=?",
        )
        .bind(
          data.status,
          user.userId,
          Date.now(),
          command.supplierId,
          data.nonprofitId,
        ),
      auditStatement(
        user,
        command.supplierId || null,
        data.nonprofitId,
        `pricing_${data.status}`,
        { reason: data.reason },
      ),
    ]);
    return { ok: true };
  }
  if (command.action === "verify_nonprofit") {
    adminOnly(user);
    const data = z
      .object({
        nonprofitId: id,
        status: z.enum(["verified", "rejected", "pending"]),
        evidence: z.string().trim().min(10).max(2000),
      })
      .parse(command.data);
    await auditStatement(
      user,
      null,
      data.nonprofitId,
      "nonprofit_verification_requested",
      { status: data.status, evidence: data.evidence },
    ).run();
    const { data: organization, error } = await createSupabaseAdminClient()
      .from("organizations")
      .update({ verification_status: data.status })
      .eq("id", data.nonprofitId)
      .select("id")
      .maybeSingle();
    requireCondition(
      !error && organization,
      "Unable to update nonprofit verification.",
    );
    await auditStatement(
      user,
      null,
      data.nonprofitId,
      "nonprofit_verification",
      { status: data.status, evidence: data.evidence },
    ).run();
    return { ok: true };
  }
  const supplier = await chosenSupplier(user, command);
  if (command.action === "send_due_reminders") {
    const today = new Date().toISOString().slice(0, 10);
    const reservations = (
      await database()
        .prepare(
          "SELECT * FROM supplier_reservations WHERE supplier_id=? AND status IN ('shipped','on_consignment','return_pending')",
        )
        .bind(supplier.id)
        .all<ReservationRow>()
    ).results;
    let queued = 0;
    for (const row of reservations) {
      const details = JSON.parse(row.details) as ReservationDetails;
      if (
        !details.expectedReturnAt ||
        Date.parse(details.expectedReturnAt) > Date.now() + 3 * 86400000
      )
        continue;
      await notificationStatement(
        `return-due-${row.id}-${today}`,
        row.id,
        details.contactEmail,
        "Your supplier inventory return deadline is approaching",
        "/marketplace",
      ).run();
      await deliverNotifications(row.id);
      queued++;
    }
    const settlements = (
      await database()
        .prepare(
          "SELECT s.id,s.body,r.details FROM supplier_settlements s JOIN supplier_reservations r ON r.id=s.reservation_id WHERE s.supplier_id=? AND s.status IN ('due','overdue')",
        )
        .bind(supplier.id)
        .all<{ id: string; body: string; details: string }>()
    ).results;
    for (const row of settlements) {
      if (Date.parse(JSON.parse(row.body).dueAt) > Date.now()) continue;
      const details = JSON.parse(row.details) as ReservationDetails;
      await notificationStatement(
        `settlement-due-${row.id}-${today}`,
        row.id,
        details.contactEmail,
        "Your private supplier settlement is due",
        "/marketplace",
      ).run();
      await deliverNotifications(row.id);
      queued++;
    }
    return { queued };
  }
  if (
    command.action === "private_rates_preview" ||
    command.action === "private_rates_confirm"
  ) {
    adminOnly(user);
    const data = z
      .object({
        rows: z
          .array(
            z.object({
              sku: z.string().min(1).max(100),
              nonprofitCostCents: z.number().int().min(0).max(100000000),
            }),
          )
          .min(1)
          .max(100),
        digest: z.string().optional(),
      })
      .parse(command.data);
    requireCondition(
      new Set(data.rows.map((row) => row.sku)).size === data.rows.length,
      "Remove duplicate SKUs from the pricing import.",
    );
    const updates = [];
    for (const rate of data.rows) {
      const row = await database()
        .prepare(
          "SELECT * FROM catalogue_products WHERE supplier_id=? AND sku=?",
        )
        .bind(supplier.id, rate.sku)
        .first<ProductRow>();
      requireCondition(row, `No product matched SKU ${rate.sku}.`);
      const body = JSON.parse(row.body) as CatalogueProduct;
      updates.push({
        row,
        body: { ...body, nonprofitCostCents: rate.nonprofitCostCents },
      });
    }
    const digest = await hashToken(JSON.stringify(data.rows));
    if (command.action === "private_rates_preview")
      return {
        count: updates.length,
        skus: updates.map((update) => update.row.sku),
        digest,
      };
    requireCondition(
      data.digest === digest,
      "Preview this private pricing file before confirmation.",
    );
    const statements = [];
    for (const update of updates) {
      statements.push(
        database()
          .prepare(
            "UPDATE catalogue_products SET body=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?",
          )
          .bind(
            JSON.stringify(update.body),
            Date.now(),
            update.row.id,
            update.row.revision,
          ),
      );
      // A stale row aborts the full import, including earlier row updates.
      statements.push(
        auditStatement(
          user,
          supplier.id,
          update.row.id,
          "private_rate_updated",
          { revision: update.row.revision + 1 },
          true,
        ),
      );
    }
    statements.push(
      auditStatement(user, supplier.id, command.key, "private_rates_imported", {
        count: updates.length,
        digest,
      }),
    );
    await database().batch(statements);
    return { imported: updates.length };
  }
  if (command.action === "save_profile") {
    const data = z
      .object({
        profile: profileSchema,
        status: z.enum(["draft", "approved", "active", "suspended"]),
      })
      .parse(command.data);
    const current = JSON.parse(supplier.profile) as SupplierProfile;
    if (!isPlatformAdmin(user)) {
      requireCondition(
        data.status === supplier.status &&
          data.profile.selfPublish === current.selfPublish &&
          data.profile.jewelryApprovalReference ===
            current.jewelryApprovalReference &&
          data.profile.designation === current.designation,
        "Publication and supplier status require administrator approval.",
        403,
      );
      data.profile.publication = "draft";
    }
    if (data.profile.publication === "approved")
      requireCondition(
        data.profile.publicConsent &&
          data.profile.rightsReference &&
          data.profile.contactEmail,
        "Record public permission, content rights, and an operational contact.",
      );
    const result = await database().batch([
      database()
        .prepare(
          "UPDATE suppliers SET profile=?,status=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?",
        )
        .bind(
          JSON.stringify(data.profile),
          data.status,
          Date.now(),
          supplier.id,
          command.revision,
        ),
      database()
        .prepare(
          "INSERT INTO supplier_audit (id,supplier_id,record_id,actor_id,action,detail,created_at) SELECT ?,?,?,?,?,?,? WHERE changes()=1",
        )
        .bind(
          crypto.randomUUID(),
          supplier.id,
          supplier.id,
          user.userId,
          "profile_updated",
          JSON.stringify({ publication: data.profile.publication }),
          Date.now(),
        ),
    ]);
    requireCondition(
      result[0].meta.changes === 1,
      "Profile changed. Reload.",
      409,
    );
    return { ok: true };
  }
  if (command.action === "save_product") {
    const product = productSchema.parse(command.data);
    return {
      id: await saveProduct(
        user,
        supplier,
        product,
        command.id || crypto.randomUUID(),
        command.revision,
      ),
    };
  }
  if (command.action === "duplicate_product") {
    const source = await productById(command.id || "");
    requireCondition(
      source?.supplier_id === supplier.id,
      "Product access denied.",
      403,
    );
    const product = JSON.parse(source.body) as CatalogueProduct;
    return {
      id: await saveProduct(
        user,
        supplier,
        {
          ...product,
          sku: `${product.sku.slice(0, 60)}-${command.key.slice(0, 8)}`,
          title: `${product.title.slice(0, 170)} copy`,
          approved: false,
          status: "draft",
        },
        command.key,
        0,
      ),
    };
  }
  if (command.action === "stock") {
    const data = z
      .object({
        delta: z
          .number()
          .int()
          .min(-100000)
          .max(100000)
          .refine((value) => value !== 0),
        reason: z.string().trim().min(3).max(2000),
        procurementReference: z.string().max(2000).default(""),
      })
      .parse(command.data);
    const product = await productById(command.id || "");
    requireCondition(
      product?.supplier_id === supplier.id,
      "Product access denied.",
      403,
    );
    const result = await database().batch([
      database()
        .prepare(
          "UPDATE catalogue_products SET available=available+?,revision=revision+1,updated_at=? WHERE id=? AND supplier_id=? AND revision=? AND available+?>=0",
        )
        .bind(
          data.delta,
          Date.now(),
          product.id,
          supplier.id,
          command.revision,
          data.delta,
        ),
      database()
        .prepare(
          "INSERT INTO supplier_audit (id,supplier_id,record_id,actor_id,action,detail,created_at) SELECT ?,?,?,?,?,?,? WHERE changes()=1",
        )
        .bind(
          command.key,
          supplier.id,
          product.id,
          user.userId,
          "stock_adjusted",
          JSON.stringify(data),
          Date.now(),
        ),
    ]);
    requireCondition(
      result[0].meta.changes === 1,
      "Stock changed or adjustment exceeds available inventory.",
      409,
    );
    return { ok: true };
  }
  if (command.action === "save_collection") {
    const body = collectionSchema.parse(command.data);
    const collectionId = command.id || command.key;
    const current = await database()
      .prepare(
        "SELECT supplier_id,revision FROM supplier_collections WHERE id=?",
      )
      .bind(collectionId)
      .first<{ supplier_id: string; revision: number }>();
    requireCondition(
      !current || current.supplier_id === supplier.id,
      "Collection access denied.",
      403,
    );
    if (body.startsAt && body.endsAt)
      requireCondition(
        body.startsAt < body.endsAt,
        "Collection end must follow its start.",
      );
    const statement = current
      ? database()
          .prepare(
            "UPDATE supplier_collections SET body=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?",
          )
          .bind(
            JSON.stringify(body),
            Date.now(),
            collectionId,
            command.revision,
          )
      : database()
          .prepare(
            "INSERT INTO supplier_collections (id,supplier_id,body,revision,updated_at) VALUES (?,?,?,1,?)",
          )
          .bind(collectionId, supplier.id, JSON.stringify(body), Date.now());
    const result = await database().batch([
      statement,
      database()
        .prepare(
          "INSERT INTO supplier_audit (id,supplier_id,record_id,actor_id,action,detail,created_at) SELECT ?,?,?,?,?,?,? WHERE changes()=1",
        )
        .bind(
          crypto.randomUUID(),
          supplier.id,
          collectionId,
          user.userId,
          "collection_saved",
          "{}",
          Date.now(),
        ),
    ]);
    requireCondition(
      result[0].meta.changes === 1,
      "Collection changed. Reload.",
      409,
    );
    return { id: collectionId };
  }
  if (command.action === "save_terms") {
    adminOnly(user);
    const terms = termsSchema.parse(command.data);
    await database().batch([
      database()
        .prepare(
          "INSERT INTO supplier_terms (id,supplier_id,body,created_by,created_at) VALUES (?,?,?,?,?)",
        )
        .bind(
          command.key,
          supplier.id,
          JSON.stringify(terms),
          user.userId,
          Date.now(),
        ),
      auditStatement(user, supplier.id, command.key, "terms_approved", {
        version: terms.version,
        agreementReference: terms.agreementReference,
      }),
    ]);
    return { id: command.key };
  }
  if (command.action === "revoke_member") {
    const actorRole = await requireSupplier(user, supplier.id);
    requireCondition(
      actorRole === "admin" || actorRole === "owner",
      "Supplier owner access required.",
      403,
    );
    const data = z
      .object({ userId: id, reason: z.string().min(1).max(2000) })
      .parse(command.data);
    if (actorRole !== "admin") {
      const target = await database()
        .prepare(
          "SELECT role FROM supplier_members WHERE supplier_id=? AND user_id=?",
        )
        .bind(supplier.id, data.userId)
        .first<{ role: string }>();
      requireCondition(
        target?.role === "staff" && data.userId !== user.userId,
        "Gather administrators manage supplier owners.",
        403,
      );
    }
    await database().batch([
      database()
        .prepare(
          "UPDATE supplier_members SET revoked_at=? WHERE supplier_id=? AND user_id=?",
        )
        .bind(Date.now(), supplier.id, data.userId),
      database()
        .prepare(
          "UPDATE supplier_invitations SET revoked_at=? WHERE supplier_id=? AND email IN (SELECT email FROM supplier_invitations WHERE supplier_id=? AND accepted_at IS NOT NULL)",
        )
        .bind(Date.now(), supplier.id, supplier.id),
      auditStatement(user, supplier.id, data.userId, "member_revoked", {
        reason: data.reason,
      }),
    ]);
    return { ok: true };
  }
  if (command.action === "electronic_approval") {
    adminOnly(user);
    const data = z
      .object({
        approved: z.boolean(),
        reference: z.string().trim().min(10).max(2000),
      })
      .parse(command.data);
    await database().batch([
      database()
        .prepare(
          "UPDATE suppliers SET electronic_approved=?,electronic_approval_reference=?,revision=revision+1,updated_at=? WHERE id=?",
        )
        .bind(Number(data.approved), data.reference, Date.now(), supplier.id),
      auditStatement(
        user,
        supplier.id,
        supplier.id,
        "electronic_funds_flow_approval",
        data,
      ),
    ]);
    return { ok: true };
  }
  if (
    command.action === "import_preview" ||
    command.action === "import_confirm"
  ) {
    const data = z
      .object({
        rows: z.array(z.unknown()).min(1).max(100),
        digest: z.string().optional(),
      })
      .parse(command.data);
    let parsed = data.rows.map((value, index) => {
      const result = productSchema.safeParse(value);
      return result.success
        ? {
            row: index + 1,
            product: {
              ...result.data,
              status: "draft" as const,
              approved: false,
            },
          }
        : { row: index + 1, errors: result.error.flatten() };
    });
    const [existingProducts, collections, terms] = await Promise.all([
      database()
        .prepare("SELECT sku FROM catalogue_products WHERE supplier_id=?")
        .bind(supplier.id)
        .all<{ sku: string }>(),
      database()
        .prepare("SELECT id FROM supplier_collections WHERE supplier_id=?")
        .bind(supplier.id)
        .all<{ id: string }>(),
      database()
        .prepare("SELECT id FROM supplier_terms WHERE supplier_id=?")
        .bind(supplier.id)
        .all<{ id: string }>(),
    ]);
    const existingSkus = new Set(
      existingProducts.results.map((row) => row.sku),
    );
    const seenSkus = new Set<string>();
    parsed = parsed.map((row) => {
      if (!("product" in row) || !row.product) return row;
      const product = row.product;
      const errors: string[] = [];
      if (seenSkus.has(product.sku) || existingSkus.has(product.sku))
        errors.push("SKU already exists in this supplier catalogue or import.");
      seenSkus.add(product.sku);
      if (product.fulfillmentOwnerId !== supplier.id)
        errors.push("Fulfillment owner must match this supplier.");
      if (!isPlatformAdmin(user) && product.procurementCostCents !== null)
        errors.push(
          "Gather procurement costs require Gather administrator access.",
        );
      if (
        product.collectionId &&
        !collections.results.some(
          (collection) => collection.id === product.collectionId,
        )
      )
        errors.push("Collection must belong to this supplier.");
      if (
        product.termsId &&
        !terms.results.some((term) => term.id === product.termsId)
      )
        errors.push("Agreement must belong to this supplier.");
      if (
        product.category === "Jewelry" &&
        supplier.id !== "jewels-with-a-purpose" &&
        !(JSON.parse(supplier.profile) as SupplierProfile)
          .jewelryApprovalReference
      )
        errors.push("An explicit jewelry exclusivity approval is required.");
      return errors.length
        ? { row: row.row, errors: { formErrors: errors, fieldErrors: {} } }
        : row;
    });
    const digest = await hashToken(JSON.stringify(data.rows));
    if (command.action === "import_preview")
      return {
        rows: parsed,
        digest,
        valid: parsed.every((row) => "product" in row),
      };
    requireCondition(
      data.digest === digest && parsed.every((row) => "product" in row),
      "Preview and correct all rows before confirmation.",
    );
    const statements = [];
    const now = Date.now();
    for (const [index, row] of parsed.entries()) {
      if (!("product" in row) || !row.product) continue;
      const product = row.product;
      requireCondition(
        product.fulfillmentOwnerId === supplier.id,
        "Imports must use this supplier as fulfillment owner.",
      );
      if (!isPlatformAdmin(user))
        requireCondition(
          product.procurementCostCents === null,
          "Procurement costs are private to Gather.",
        );
      if (
        product.category === "Jewelry" &&
        supplier.id !== "jewels-with-a-purpose"
      )
        requireCondition(
          (JSON.parse(supplier.profile) as SupplierProfile)
            .jewelryApprovalReference,
          "Jewelry exclusivity approval is required.",
        );
      if (product.collectionId)
        requireCondition(
          await database()
            .prepare(
              "SELECT id FROM supplier_collections WHERE id=? AND supplier_id=?",
            )
            .bind(product.collectionId, supplier.id)
            .first(),
          "Imported collection belongs to another supplier.",
        );
      if (product.termsId)
        requireCondition(
          await database()
            .prepare(
              "SELECT id FROM supplier_terms WHERE id=? AND supplier_id=?",
            )
            .bind(product.termsId, supplier.id)
            .first(),
          "Imported terms belong to another supplier.",
        );
      const productId = `${command.key}-${index}`;
      statements.push(
        database()
          .prepare(
            "INSERT INTO catalogue_products (id,supplier_id,sku,body,revision,available,created_at,updated_at) VALUES (?,?,?,?,1,0,?,?)",
          )
          .bind(
            productId,
            supplier.id,
            product.sku,
            JSON.stringify(product),
            now,
            now,
          ),
      );
    }
    statements.push(
      auditStatement(user, supplier.id, command.key, "products_imported", {
        count: parsed.length,
        digest,
      }),
    );
    await database().batch(statements);
    return { imported: parsed.length };
  }
  if (command.action === "pricing_offer")
    throw new MarketplaceError("Edit the product to schedule an offer.");
  throw new MarketplaceError("Unknown marketplace action.");
}

function failure(error: unknown) {
  if (error instanceof z.ZodError)
    return json(
      {
        error: "Review the highlighted fields.",
        fields: Object.fromEntries(
          error.issues.map((issue) => [
            issue.path
              .filter((part) => !["data", "application"].includes(String(part)))
              .join("."),
            [issue.message],
          ]),
        ),
      },
      400,
    );
  if (error instanceof MarketplaceError)
    return json({ error: error.message }, error.status);
  if (
    error instanceof Error &&
    /supplier_audit.id|Insufficient available supplier inventory/i.test(
      error.message,
    )
  )
    return json(
      { error: "Inventory or record changed. Reload before trying again." },
      409,
    );
  // Never return database errors, confidential values, or credentials to callers.
  return json(
    {
      error:
        "The marketplace update could not be completed. Reload and try again.",
    },
    500,
  );
}
export async function POST(request: Request) {
  try {
    requireCondition(
      trustedMutationOrigin(request),
      "Invalid request origin.",
      403,
    );
    const size = Number(request.headers.get("content-length") || 0);
    requireCondition(size <= 1_000_000, "Request too large.", 413);
    const raw = await request.text();
    requireCondition(raw.length <= 1_000_000, "Request too large.", 413);
    const command = inputSchema.parse(JSON.parse(raw));
    const user = await getAppUser();
    const limited = await rateLimitResponse(request, {
      bucket:
        command.action === "apply"
          ? "supplier-applications"
          : "supplier-mutations",
      limit: command.action === "apply" ? 8 : 120,
      windowSeconds: 3600,
      identity: user?.userId,
    });
    if (limited) return limited;
    if (command.action === "apply")
      return json(await submitApplication(command));
    requireCondition(user, "Sign in to continue.", 401);
    return json(await execute(user, command));
  } catch (error) {
    return failure(error);
  }
}
