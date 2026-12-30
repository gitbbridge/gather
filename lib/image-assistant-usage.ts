import { aiControl } from "./module-assistant-store";
import { database } from "./nonprofits";
const limit = (name: string, fallback: number) => {
  const parsed =
    process.env[name] === undefined ? fallback : Number(process.env[name]);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 1000)
    throw Error("Image allowance configuration requires review.");
  return parsed;
};
export function imageMonthlyLimits() {
  return {
    global: limit("AI_IMAGE_MONTHLY_REQUEST_LIMIT", 20),
    supplier: limit("AI_IMAGE_SUPPLIER_REQUEST_LIMIT", 10),
  };
}
const monthStart = () =>
  Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1);
export async function imageAllowance(supplierId: string) {
  const limits = imageMonthlyLimits();
  const control = await aiControl("image");
  const start = monthStart();
  const global = await database()
    .prepare(
      "SELECT COUNT(*) AS total FROM supplier_photo_jobs WHERE generation_started_at>=?",
    )
    .bind(start)
    .first<{ total: number }>();
  const supplier = await database()
    .prepare(
      "SELECT COUNT(*) AS total FROM supplier_photo_jobs WHERE supplier_id=? AND generation_started_at>=?",
    )
    .bind(supplierId, start)
    .first<{ total: number }>();
  return {
    remaining: control.enabled
      ? Math.max(
          0,
          Math.min(
            limits.global - (global?.total || 0),
            limits.supplier - (supplier?.total || 0),
          ),
        )
      : 0,
    enabled: Boolean(control.enabled),
    supplierLimit: limits.supplier,
  };
}
export async function claimImageAttempt(id: string, supplierId: string) {
  const limits = imageMonthlyLimits();
  const start = monthStart();
  const now = Date.now();
  const result = await database()
    .prepare(
      "UPDATE supplier_photo_jobs SET status='generating',generation_started_at=?,updated_at=? WHERE id=? AND supplier_id=? AND status='queued' AND COALESCE((SELECT enabled FROM ai_controls WHERE key='image'),0)=1 AND (SELECT COUNT(*) FROM supplier_photo_jobs WHERE generation_started_at>=?)<? AND (SELECT COUNT(*) FROM supplier_photo_jobs WHERE supplier_id=? AND generation_started_at>=?)<?",
    )
    .bind(
      now,
      now,
      id,
      supplierId,
      start,
      limits.global,
      supplierId,
      start,
      limits.supplier,
    )
    .run();
  return result.meta.changes === 1;
}
