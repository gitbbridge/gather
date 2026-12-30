import { imageAllowance, claimImageAttempt } from "@/lib/image-assistant-usage";
import { z } from "zod";
import { getAppUser, type AppUser } from "@/lib/auth";
import { database } from "@/lib/nonprofits";
import { jewelsCatalogue } from "@/lib/jewels-catalogue";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  rateLimitResponse,
  trustedMutationOrigin,
} from "@/lib/security/rate-limit";
import {
  photoAllocation,
  productPhotoPrompt,
  PhotoPlanError,
} from "@/lib/product-photo-assistant";
import {
  auditStatement,
  hashToken,
  MarketplaceError,
  productById,
  requireCondition,
  requireSupplier,
  supplierById,
  type ProductRow,
} from "@/lib/marketplace-store";
import type { CatalogueProduct } from "@/lib/marketplace";
import { publishSupplierImage } from "@/lib/supplier-image-publication";

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
const selector = z.object({
  supplierId: z.string().min(1).max(100),
  productId: z.string().max(100).optional(),
  sku: z.string().max(100).optional(),
});
type Source = {
  supplierId: string;
  sourceId: string;
  productId: string | null;
  sku: string;
  title: string;
  description: string;
  images: string[];
  referenceAssetIds: string[];
};
type Job = {
  id: string;
  supplier_id: string;
  source_id: string;
  request_key: string;
  position: number;
  plan_hash: string;
  view_id: string;
  view_title: string;
  source: string;
  prompt: string;
  model: string;
  status: string;
  asset_path: string;
  published_url: string | null;
  provider_request_id: string | null;
};
const model = () =>
  process.env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-2.6-sunburst";

async function sourceFor(
  user: AppUser,
  input: z.infer<typeof selector>,
): Promise<Source> {
  await requireSupplier(user, input.supplierId);
  if (input.productId) {
    const row = await productById(input.productId);
    requireCondition(
      row?.supplier_id === input.supplierId,
      "Product access denied.",
      403,
    );
    const product = JSON.parse(row.body) as CatalogueProduct;
    requireCondition(
      product.type === "physical",
      "The product photo assistant requires a physical catalogue product.",
    );
    return {
      supplierId: row.supplier_id,
      sourceId: row.id,
      productId: row.id,
      sku: row.sku,
      title: product.title,
      description: product.description,
      images: product.images,
      referenceAssetIds: [],
    };
  }
  requireCondition(
    input.supplierId === "jewels-with-a-purpose",
    "Choose a catalogue product.",
  );
  const row = jewelsCatalogue.find((row) => row.sku === input.sku);
  requireCondition(row, "Product not found.", 404);
  return {
    supplierId: input.supplierId,
    sourceId: `jwap:${row.sku}`,
    productId: null,
    sku: row.sku,
    title: row.title,
    description: row.description,
    images: row.images,
    referenceAssetIds: [],
  };
}
async function jobFor(user: AppUser, id: string) {
  const row = await database()
    .prepare("SELECT * FROM supplier_photo_jobs WHERE id=?")
    .bind(id)
    .first<Job>();
  requireCondition(row, "Photo request not found.", 404);
  await requireSupplier(user, row.supplier_id);
  return row;
}
function summary(row: Job) {
  return {
    id: row.id,
    status: row.status,
    viewId: row.view_id,
    title: row.view_title,
    model: row.model,
    publishedUrl: row.published_url,
    imageUrl: ["review", "approved", "rejected"].includes(row.status)
      ? `/api/marketplace/photo-assistant?id=${encodeURIComponent(row.id)}&image=1`
      : null,
  };
}
function imageOrigin(path: string) {
  if (path.startsWith("/suppliers/")) {
    const origin = process.env.APP_URL;
    requireCondition(
      origin && new URL(origin).protocol === "https:",
      "A secure APP_URL is required.",
    );
    return new URL(path, origin).href;
  }
  const origin = process.env.NEXT_PUBLIC_SUPABASE_URL;
  requireCondition(origin, "Supplier image storage is unavailable.");
  const url = new URL(path);
  requireCondition(
    url.origin === new URL(origin).origin &&
      url.pathname.startsWith("/storage/v1/object/public/auction-images/"),
    "Upload the product reference to Gather image storage before generating variants.",
  );
  return url.href;
}
function decodePng(value: string) {
  requireCondition(
    value.length <= 12_000_000,
    "Generated image exceeds the private storage limit.",
    502,
  );
  const decoded = atob(value);
  const bytes = Uint8Array.from(decoded, (char) => char.charCodeAt(0));
  requireCondition(
    bytes.length <= 8388608 &&
      [137, 80, 78, 71, 13, 10, 26, 10].every(
        (byte, index) => bytes[index] === byte,
      ),
    "The image provider returned an unsupported image.",
    502,
  );
  return bytes;
}
async function finishStoredImage(user: AppUser, job: Job) {
  const client = createSupabaseAdminClient();
  const downloaded = await client.storage
    .from("supplier-private")
    .download(job.asset_path);
  requireCondition(
    downloaded.data && !downloaded.error,
    "A stored image was not found. This request will not be regenerated automatically.",
    409,
  );
  const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
  requireCondition(
    bytes.length <= 8388608 &&
      [137, 80, 78, 71, 13, 10, 26, 10].every(
        (byte, index) => bytes[index] === byte,
      ),
    "Stored image validation failed.",
    409,
  );
  const now = Date.now();
  await database().batch([
    database()
      .prepare(
        "INSERT OR IGNORE INTO supplier_assets (id,supplier_id,path,name,mime,purpose,created_at) VALUES (?,?,?,?,'image/png','ai_product_review',?)",
      )
      .bind(
        job.id,
        job.supplier_id,
        job.asset_path,
        `${job.view_id}-${job.id.slice(0, 8)}.png`,
        now,
      ),
    database()
      .prepare(
        "UPDATE supplier_photo_jobs SET status='review',updated_at=? WHERE id=? AND status IN ('generating','storing','uncertain')",
      )
      .bind(now, job.id),
    auditStatement(
      user,
      job.supplier_id,
      job.id,
      "ai_photo_ready_for_review",
      { model: job.model },
      true,
    ),
  ]);
}
async function runJob(user: AppUser, job: Job) {
  if (["review", "approved", "rejected"].includes(job.status))
    return { job: summary(job), duplicate: true };
  requireCondition(
    job.status === "queued",
    "This request is already processing or needs stored-image recovery. It will not be billed again automatically.",
    409,
  );
  const key = process.env.OPENAI_API_KEY?.trim();
  requireCondition(
    key,
    "Image generation is not configured. Add OPENAI_API_KEY to the sandbox secrets.",
    503,
  );
  const limited = await rateLimitResponse(new Request("https://app.local/"), {
    bucket: "product-photo-generation",
    identity: user.userId,
    limit: 120,
    windowSeconds: 3600,
  });
  if (limited) return limited;
  const source = JSON.parse(job.source) as Source;
  const images: { image_url: string }[] = [];
  for (const path of source.images) {
    try {
      images.push({ image_url: imageOrigin(path) });
    } catch (error) {
      if (!source.referenceAssetIds.length) throw error;
    }
  }
  for (const assetId of source.referenceAssetIds) {
    const asset = await database()
      .prepare(
        "SELECT path,mime FROM supplier_assets WHERE id=? AND supplier_id=? AND purpose IN ('product','catalogue')",
      )
      .bind(assetId, job.supplier_id)
      .first<{ path: string; mime: string }>();
    requireCondition(
      asset && asset.mime.startsWith("image/"),
      "Reference photo is unavailable.",
    );
    const { data, error } = await createSupabaseAdminClient()
      .storage.from("supplier-private")
      .createSignedUrl(asset.path, 300);
    requireCondition(
      data?.signedUrl && !error,
      "Reference photo is unavailable.",
    );
    images.push({ image_url: data.signedUrl });
  }
  requireCondition(
    images.length > 0 && images.length <= 16,
    "Provide one to sixteen supplier reference photos.",
  );
  requireCondition(
    await claimImageAttempt(job.id, job.supplier_id),
    "The monthly image allowance has been reached, or this request is already processing.",
    429,
  );
  let providerRejected = false;
  try {
    const response = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: job.model,
        images,
        prompt: job.prompt,
        n: 1,
        size: "1024x1024",
        quality: "medium",
        output_format: "png",
        store: false,
        safety_identifier: await hashToken(user.userId),
      }),
      signal: AbortSignal.timeout(180000),
    });
    if (!response.ok) {
      providerRejected = true;
      throw new MarketplaceError(
        "The image provider could not complete this request. Check model access, billing or usage limits before starting a new attempt.",
        502,
      );
    }
    const body = (await response.json()) as {
      data?: { b64_json?: string }[];
      usage?: unknown;
    };
    requireCondition(
      body.data?.[0]?.b64_json,
      "The provider did not return an image.",
      502,
    );
    const bytes = decodePng(body.data[0].b64_json);
    await database()
      .prepare(
        "UPDATE supplier_photo_jobs SET status='storing',provider_request_id=?,usage=?,updated_at=? WHERE id=? AND status='generating'",
      )
      .bind(
        response.headers.get("x-request-id"),
        JSON.stringify(body.usage ?? null),
        Date.now(),
        job.id,
      )
      .run();
    const upload = await createSupabaseAdminClient()
      .storage.from("supplier-private")
      .upload(job.asset_path, bytes, {
        contentType: "image/png",
        upsert: false,
      });
    requireCondition(
      !upload.error,
      "Unable to store the generated image.",
      503,
    );
    await finishStoredImage(user, job);
    return { job: summary({ ...job, status: "review" }) };
  } catch (error) {
    await database()
      .prepare(
        "UPDATE supplier_photo_jobs SET status=?,updated_at=? WHERE id=? AND status IN ('generating','storing')",
      )
      .bind(providerRejected ? "failed" : "uncertain", Date.now(), job.id)
      .run();
    if (error instanceof MarketplaceError) throw error;
    throw new MarketplaceError(
      "Image generation was interrupted. Refresh or recover a stored image before explicitly starting a new attempt.",
      502,
    );
  }
}
async function attachImage(user: AppUser, job: Job) {
  requireCondition(
    job.status === "approved",
    "Approve product accuracy before adding this image.",
    409,
  );
  const source = JSON.parse(job.source) as Source;
  const product = source.productId
    ? await productById(source.productId)
    : await database()
        .prepare(
          "SELECT * FROM catalogue_products WHERE supplier_id=? AND sku=?",
        )
        .bind(job.supplier_id, source.sku)
        .first<ProductRow>();
  requireCondition(
    product?.supplier_id === job.supplier_id,
    "Prepare the catalogue product before adding approved photos.",
    409,
  );
  const body = JSON.parse(product.body) as CatalogueProduct;
  if (job.published_url && body.images.includes(job.published_url))
    return { url: job.published_url, duplicate: true };
  requireCondition(
    body.images.length < 12,
    "This gallery already has twelve images. Remove an obsolete image before adding another.",
    409,
  );
  const url =
    job.published_url ||
    (await publishSupplierImage(user, job.supplier_id, job.id));
  if (body.images.includes(url)) return { url, duplicate: true };
  requireCondition(
    body.images.length < 12,
    "This gallery already has twelve images. Remove an obsolete image before adding another.",
    409,
  );
  body.images.push(url);
  body.imageNotes = {
    ...(body.imageNotes || {}),
    [url]: "AI-assisted image, reviewed for product accuracy.",
  };
  await database().batch([
    database()
      .prepare(
        "UPDATE catalogue_products SET body=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?",
      )
      .bind(JSON.stringify(body), Date.now(), product.id, product.revision),
    auditStatement(
      user,
      job.supplier_id,
      product.id,
      "ai_photo_added_to_catalogue",
      { jobId: job.id, url },
      true,
    ),
    database()
      .prepare(
        "UPDATE supplier_photo_jobs SET published_url=?,updated_at=? WHERE id=?",
      )
      .bind(url, Date.now(), job.id),
  ]);
  return { url };
}
function failure(error: unknown) {
  if (error instanceof PhotoPlanError)
    return json({ error: error.message }, 400);
  if (error instanceof MarketplaceError)
    return json({ error: error.message }, error.status);
  if (error instanceof z.ZodError)
    return json({ error: "Review the selected photo options." }, 400);
  return json(
    { error: "Unable to update this photo request. Refresh and try again." },
    500,
  );
}
export async function GET(request: Request) {
  try {
    const user = await getAppUser();
    requireCondition(user, "Sign in to use the photo assistant.", 401);
    const params = new URL(request.url).searchParams;
    if (params.get("image") === "1") {
      const job = await jobFor(user, params.get("id") || "");
      requireCondition(
        ["review", "approved", "rejected"].includes(job.status),
        "Image is not ready for review.",
        409,
      );
      const { data, error } = await createSupabaseAdminClient()
        .storage.from("supplier-private")
        .download(job.asset_path);
      requireCondition(data && !error, "Image unavailable.", 404);
      return new Response(data, {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const source = await sourceFor(
      user,
      selector.parse(Object.fromEntries(params.entries())),
    );
    const jobs = (
      await database()
        .prepare(
          "SELECT * FROM supplier_photo_jobs WHERE supplier_id=? AND source_id=? ORDER BY created_at DESC,position LIMIT 100",
        )
        .bind(source.supplierId, source.sourceId)
        .all<Job>()
    ).results;
    const allowance = await imageAllowance(source.supplierId);
    return json({
      configured:
        Boolean(process.env.OPENAI_API_KEY?.trim()) && allowance.enabled,
      supplierReady: Boolean(await supplierById(source.supplierId)),
      model: model(),
      jobs: jobs.map(summary),
      allowance,
    });
  } catch (error) {
    return failure(error);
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
    requireCondition(user, "Sign in to use the photo assistant.", 401);
    const raw = await request.text();
    requireCondition(raw.length <= 24000, "Request too large.", 413);
    const input = z
      .object({
        action: z.enum([
          "create",
          "process",
          "recover",
          "approve",
          "reject",
          "attach",
        ]),
        id: z.string().uuid().optional(),
        key: z.string().uuid().optional(),
        source: selector.optional(),
        quantity: z.number().int().optional(),
        views: z.array(z.string().max(50)).max(10).optional(),
        referenceAssetIds: z.array(z.string().uuid()).max(4).default([]),
        referenceViews: z.array(z.string().max(50)).max(10).default([]),
      })
      .parse(JSON.parse(raw));
    if (input.action === "create") {
      requireCondition(
        input.source && input.key && input.quantity && input.views,
        "Choose the product, quantity and suggested views.",
      );
      const source = await sourceFor(user, input.source);
      requireCondition(
        await supplierById(source.supplierId),
        "Prepare the supplier workspace before generating images.",
        409,
      );
      requireCondition(
        process.env.OPENAI_API_KEY?.trim(),
        "Image generation is not configured. Add OPENAI_API_KEY to the sandbox secrets.",
        503,
      );
      for (const assetId of input.referenceAssetIds)
        requireCondition(
          await database()
            .prepare(
              "SELECT id FROM supplier_assets WHERE id=? AND supplier_id=? AND purpose IN ('product','catalogue') AND mime LIKE 'image/%'",
            )
            .bind(assetId, source.supplierId)
            .first(),
          "Reference photo belongs to another supplier.",
          403,
        );
      const allocation = photoAllocation(
        source.title,
        input.quantity,
        input.views,
        input.referenceViews,
        input.referenceAssetIds.length,
        source.images.length,
      );
      requireCondition(
        allocation.shots.length,
        "Choose an AI-ready view or upload a supplier reference first.",
      );
      requireCondition(
        source.images.length + input.referenceAssetIds.length > 0,
        "Upload a supplier product reference before generating images.",
      );
      source.referenceAssetIds = input.referenceAssetIds;
      const hash = await hashToken(
        JSON.stringify({
          sourceId: source.sourceId,
          quantity: input.quantity,
          views: input.views,
          referenceAssetIds: input.referenceAssetIds,
          referenceViews: input.referenceViews,
        }),
      );
      const existing = (
        await database()
          .prepare(
            "SELECT * FROM supplier_photo_jobs WHERE request_key=? ORDER BY position",
          )
          .bind(input.key)
          .all<Job>()
      ).results;
      if (existing.length) {
        requireCondition(
          existing.every(
            (row) =>
              row.supplier_id === source.supplierId &&
              row.source_id === source.sourceId &&
              row.plan_hash === hash,
          ),
          "Request key was already used.",
          409,
        );
        return json({ jobs: existing.map(summary), duplicate: true });
      }
      const allowance = await imageAllowance(source.supplierId);
      requireCondition(
        allowance.remaining >= input.quantity,
        `Only ${allowance.remaining} image attempts remain in the monthly allowance.`,
        429,
      );
      const now = Date.now();
      const jobs = allocation.shots.map(({ view, variation }, position) => ({
        id: crypto.randomUUID(),
        view,
        position,
        prompt: productPhotoPrompt(
          source.title,
          source.description,
          view,
          variation,
        ),
      }));
      const statements = jobs.map((job) =>
        database()
          .prepare(
            "INSERT INTO supplier_photo_jobs (id,supplier_id,source_id,request_key,position,plan_hash,view_id,view_title,source,prompt,model,status,asset_path,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,'queued',?,?,?,?)",
          )
          .bind(
            job.id,
            source.supplierId,
            source.sourceId,
            input.key,
            job.position,
            hash,
            job.view.id,
            job.view.title,
            JSON.stringify(source),
            job.prompt,
            model(),
            `${source.supplierId}/ai-review/${job.id}.png`,
            user.userId,
            now,
            now,
          ),
      );
      statements.push(
        auditStatement(
          user,
          source.supplierId,
          source.sourceId,
          "ai_photo_batch_requested",
          {
            quantity: input.quantity,
            views: allocation.ready.map((view) => view.id),
            referenceAssetIds: input.referenceAssetIds,
          },
        ),
      );
      await database().batch(statements);
      return json({
        jobs: jobs.map((job) => ({
          id: job.id,
          status: "queued",
          title: job.view.title,
          viewId: job.view.id,
          model: model(),
          imageUrl: null,
          publishedUrl: null,
        })),
      });
    }
    requireCondition(input.id, "Choose a photo request.");
    const job = await jobFor(user, input.id);
    if (input.action === "process") {
      const result = await runJob(user, job);
      return result instanceof Response ? result : json(result);
    }
    if (input.action === "recover") {
      requireCondition(
        ["generating", "storing", "uncertain"].includes(job.status),
        "Choose an interrupted image request.",
      );
      await finishStoredImage(user, job);
      return json({ ok: true });
    }
    if (input.action === "attach") return json(await attachImage(user, job));
    const next = input.action === "approve" ? "approved" : "rejected";
    if (job.status === next) return json({ ok: true, duplicate: true });
    requireCondition(
      job.status === "review",
      "Only an image awaiting review can be approved or rejected.",
      409,
    );
    await database().batch([
      database()
        .prepare(
          "UPDATE supplier_photo_jobs SET status=?,reviewed_by=?,reviewed_at=?,updated_at=? WHERE id=? AND status='review'",
        )
        .bind(next, user.userId, Date.now(), Date.now(), job.id),
      auditStatement(
        user,
        job.supplier_id,
        job.id,
        `ai_photo_${next}`,
        {},
        true,
      ),
      database()
        .prepare(
          "UPDATE supplier_assets SET purpose=? WHERE id=? AND supplier_id=?",
        )
        .bind(
          next === "approved" ? "ai_product_approved" : "ai_product_review",
          job.id,
          job.supplier_id,
        ),
    ]);
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
