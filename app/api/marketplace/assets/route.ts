import { z } from "zod";
import { getAppUser } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { database } from "@/lib/nonprofits";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  rateLimitResponse,
  trustedMutationOrigin,
} from "@/lib/security/rate-limit";
import {
  hashToken,
  supplierRole,
  supplierById,
  requireCondition,
  MarketplaceError,
  auditStatement,
} from "@/lib/marketplace-store";
import type { SupplierProfile } from "@/lib/marketplace";

export const dynamic = "force-dynamic";
const allowed = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["application/pdf", "pdf"],
]);
type Asset = {
  id: string;
  supplier_id: string | null;
  application_key: string | null;
  path: string;
  name: string;
  mime: string;
  purpose: string;
};
async function canRead(
  user: Awaited<ReturnType<typeof getAppUser>>,
  asset: Asset,
) {
  if (!user) return false;
  if (isPlatformAdmin(user)) return true;
  if (asset.supplier_id)
    return Boolean(await supplierRole(user, asset.supplier_id));
  const supplier = await database()
    .prepare(
      "SELECT s.id FROM suppliers s JOIN supplier_applications a ON a.id=s.application_id WHERE a.submission_key=?",
    )
    .bind(asset.application_key)
    .first<{ id: string }>();
  return Boolean(supplier && (await supplierRole(user, supplier.id)));
}
export async function GET(request: Request) {
  try {
    const user = await getAppUser();
    const asset = await database()
      .prepare("SELECT * FROM supplier_assets WHERE id=?")
      .bind(new URL(request.url).searchParams.get("id") || "")
      .first<Asset>();
    requireCondition(
      asset && (await canRead(user, asset)),
      "Document access denied.",
      403,
    );
    const { data, error } = await createSupabaseAdminClient()
      .storage.from("supplier-private")
      .download(asset.path);
    requireCondition(!error && data, "Document unavailable.", 404);
    return new Response(data, {
      headers: {
        "Content-Type": asset.mime,
        "Content-Disposition": `attachment; filename="${asset.name.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof MarketplaceError
            ? error.message
            : "Document unavailable.",
      },
      { status: error instanceof MarketplaceError ? error.status : 500 },
    );
  }
}
export async function POST(request: Request) {
  try {
    requireCondition(
      trustedMutationOrigin(request),
      "Invalid request origin.",
      403,
    );
    const user = await getAppUser();
    const limited = await rateLimitResponse(request, {
      bucket: "supplier-uploads",
      limit: user ? 50 : 20,
      windowSeconds: 3600,
      identity: user?.userId,
    });
    if (limited) return limited;
    requireCondition(
      Number(request.headers.get("content-length") || 0) <= 9 * 1024 * 1024,
      "File too large.",
      413,
    );
    const form = await request.formData();
    if (form.get("action") === "publish") {
      requireCondition(user, "Sign in to publish an image.", 401);
      const asset = await database()
        .prepare("SELECT * FROM supplier_assets WHERE id=?")
        .bind(String(form.get("assetId")))
        .first<Asset>();
      requireCondition(
        asset &&
          asset.mime.startsWith("image/") &&
          (await canRead(user, asset)),
        "Image access denied.",
        403,
      );
      const supplierId = String(
        form.get("supplierId") || asset.supplier_id || "",
      );
      const role = await supplierRole(user, supplierId);
      const supplier = await supplierById(supplierId);
      const profile = supplier
        ? (JSON.parse(supplier.profile) as SupplierProfile)
        : null;
      requireCondition(
        role &&
          profile?.publicConsent &&
          profile.rightsReference &&
          (role === "admin" ||
            (profile.selfPublish && profile.publication === "approved")),
        "Record publication permission and image rights before publishing.",
        403,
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
      const client = createSupabaseAdminClient();
      const { data, error } = await client.storage
        .from("supplier-private")
        .download(asset.path);
      requireCondition(data && !error, "Image unavailable.");
      const path = `suppliers/${supplierId}/${asset.id}.${allowed.get(asset.mime)}`;
      const uploaded = await client.storage
        .from("auction-images")
        .upload(path, data, { contentType: asset.mime, upsert: true });
      requireCondition(!uploaded.error, "Unable to publish image.");
      await auditStatement(user, supplierId, asset.id, "image_published", {
        path,
        rightsReference: profile.rightsReference,
      }).run();
      return Response.json(
        {
          url: client.storage.from("auction-images").getPublicUrl(path).data
            .publicUrl,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const file = form.get("file");
    requireCondition(
      file instanceof File &&
        file.size > 0 &&
        file.size <= 8 * 1024 * 1024 &&
        allowed.has(file.type),
      "Upload a JPEG, PNG, WebP, or PDF under 8 MB.",
    );
    const bytes = new Uint8Array(await file.arrayBuffer());
    const prefix = new TextDecoder().decode(bytes.slice(0, 12));
    const valid =
      file.type === "image/jpeg"
        ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : file.type === "image/png"
          ? [137, 80, 78, 71, 13, 10, 26, 10].every(
              (byte, index) => bytes[index] === byte,
            )
          : file.type === "image/webp"
            ? prefix.startsWith("RIFF") && prefix.slice(8, 12) === "WEBP"
            : prefix.startsWith("%PDF-");
    requireCondition(
      valid &&
        new RegExp(
          `\\.(?:${file.type === "image/jpeg" ? "jpg|jpeg" : allowed.get(file.type)})$`,
          "i",
        ).test(file.name),
      "File content, MIME type, and extension must match.",
    );
    const supplierId = String(form.get("supplierId") || "");
    const applicationKey = String(form.get("applicationKey") || "");
    const token = String(form.get("token") || "");
    if (supplierId)
      requireCondition(
        user && (await supplierRole(user, supplierId)),
        "Supplier access denied.",
        403,
      );
    else {
      z.string().uuid().parse(applicationKey);
      z.string().uuid().parse(token);
    }
    const purpose = z
      .enum(["logo", "product", "catalogue", "agreement"])
      .parse(form.get("purpose"));
    if (purpose === "logo" || purpose === "product")
      requireCondition(file.type.startsWith("image/"), "Choose an image.");
    const assetId = crypto.randomUUID();
    const path = `${supplierId || "applications"}/${assetId}.${allowed.get(file.type)}`;
    const client = createSupabaseAdminClient();
    const { error } = await client.storage
      .from("supplier-private")
      .upload(path, bytes, { contentType: file.type, upsert: false });
    requireCondition(!error, "Secure document storage is unavailable.", 503);
    try {
      await database()
        .prepare(
          "INSERT INTO supplier_assets (id,supplier_id,application_key,token_hash,path,name,mime,purpose,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        )
        .bind(
          assetId,
          supplierId || null,
          applicationKey || null,
          supplierId ? null : await hashToken(token),
          path,
          file.name.slice(0, 200),
          file.type,
          purpose,
          Date.now(),
        )
        .run();
    } catch (error) {
      await client.storage.from("supplier-private").remove([path]);
      throw error;
    }
    return Response.json(
      { id: assetId, name: file.name },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof MarketplaceError
            ? error.message
            : "Unable to process this upload.",
      },
      { status: error instanceof MarketplaceError ? error.status : 400 },
    );
  }
}
