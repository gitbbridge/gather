import type { AppUser } from "./auth";
import type { SupplierProfile } from "./marketplace";
import { database } from "./nonprofits";
import { createSupabaseAdminClient } from "./supabase/admin";
import {
  requireSupplier,
  supplierById,
  requireCondition,
  auditStatement,
} from "./marketplace-store";

export async function publishSupplierImage(
  user: AppUser,
  supplierId: string,
  assetId: string,
) {
  const role = await requireSupplier(user, supplierId);
  const supplier = await supplierById(supplierId);
  const profile = supplier
    ? (JSON.parse(supplier.profile) as SupplierProfile)
    : null;
  requireCondition(
    profile?.publicConsent &&
      profile.rightsReference &&
      (role === "admin" ||
        (profile.selfPublish && profile.publication === "approved")),
    "Record publication permission and image rights before publishing.",
    403,
  );
  const asset = await database()
    .prepare("SELECT * FROM supplier_assets WHERE id=?")
    .bind(assetId)
    .first<{
      supplier_id: string | null;
      application_key: string | null;
      mime: string;
      path: string;
      purpose: string;
    }>();
  requireCondition(
    asset && asset.mime.startsWith("image/"),
    "Choose an image.",
  );
  if (asset.supplier_id)
    requireCondition(
      asset.supplier_id === supplierId,
      "Image belongs to another supplier.",
      403,
    );
  else
    requireCondition(
      supplier?.application_id &&
        (await database()
          .prepare(
            "SELECT id FROM supplier_applications WHERE id=? AND submission_key=?",
          )
          .bind(supplier.application_id, asset.application_key)
          .first()),
      "Application image belongs to another supplier.",
      403,
    );
  requireCondition(
    asset.purpose !== "ai_product_review",
    "Review the generated image for product accuracy before publishing.",
    409,
  );
  if (asset.purpose === "ai_product_approved") {
    const job = await database()
      .prepare(
        "SELECT id FROM supplier_photo_jobs WHERE id=? AND supplier_id=? AND status='approved'",
      )
      .bind(assetId, supplierId)
      .first();
    requireCondition(job, "Generated image approval is required.", 409);
  }
  const extension = new Map([
    ["image/jpeg", "jpg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
  ]).get(asset.mime);
  requireCondition(extension, "Choose a JPEG, PNG or WebP image.");
  const client = createSupabaseAdminClient();
  const { data, error } = await client.storage
    .from("supplier-private")
    .download(asset.path);
  requireCondition(data && !error, "Image unavailable.");
  const path = `suppliers/${supplierId}/${assetId}.${extension}`;
  const uploaded = await client.storage
    .from("auction-images")
    .upload(path, data, { contentType: asset.mime, upsert: true });
  requireCondition(!uploaded.error, "Unable to publish image.");
  await auditStatement(user, supplierId, assetId, "image_published", {
    path,
    rightsReference: profile.rightsReference,
    aiAssisted: asset.purpose === "ai_product_approved",
  }).run();
  return client.storage.from("auction-images").getPublicUrl(path).data
    .publicUrl;
}
