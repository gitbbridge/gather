import { z } from "zod";
import { getAppUser } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { database } from "@/lib/nonprofits";
import {
  trustedMutationOrigin,
  rateLimitResponse,
} from "@/lib/security/rate-limit";
import {
  budgetSettings,
  AssistantError,
  assistantAssert,
} from "@/lib/module-assistant";
import {
  aiControl,
  aiProviderCreditWarning,
} from "@/lib/module-assistant-store";
import { imageMonthlyLimits } from "@/lib/image-assistant-usage";
export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
async function administrator() {
  const user = await getAppUser();
  assistantAssert(user, "Sign in to view AI usage.", 401);
  assistantAssert(
    isPlatformAdmin(user),
    "Platform administrator access required.",
    403,
  );
  return user;
}
function failure(error: unknown) {
  if (error instanceof AssistantError)
    return json({ error: error.message }, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError)
    return json({ error: "Review the AI control settings." }, 400);
  return json(
    { error: "AI usage is unavailable. No control change was confirmed." },
    503,
  );
}
export async function GET(request: Request) {
  try {
    await administrator();
    const requested =
      new URL(request.url).searchParams.get("month") ||
      new Date().toISOString().slice(0, 7);
    assistantAssert(
      /^\d{4}-(0[1-9]|1[0-2])$/.test(requested),
      "Choose a valid month.",
    );
    const start = Date.parse(`${requested}-01T00:00:00Z`);
    const finish = new Date(start);
    finish.setUTCMonth(finish.getUTCMonth() + 1);
    const db = database();
    const [
      text,
      image,
      global,
      modules,
      scopes,
      recent,
      totals,
      images,
      months,
    ] = await Promise.all([
      aiControl("text"),
      aiControl("image"),
      db
        .prepare(
          "SELECT limit_micros AS limitMicros,used_micros AS usedMicros,requests FROM ai_monthly_usage WHERE period=? AND scope_key='global'",
        )
        .bind(requested)
        .first(),
      db
        .prepare(
          "SELECT module,status,COUNT(*) AS requests,SUM(charged_micros) AS chargedMicros FROM ai_text_requests WHERE period=? GROUP BY module,status ORDER BY module,status",
        )
        .bind(requested)
        .all(),
      db
        .prepare(
          "SELECT u.scope_key AS scopeKey,COALESCE(n.name,u.scope_key) AS label,u.limit_micros AS limitMicros,u.used_micros AS usedMicros,u.requests FROM ai_monthly_usage u LEFT JOIN nonprofits n ON u.scope_key='organization:'||n.id WHERE u.period=? AND u.scope_key<>'global' ORDER BY u.used_micros DESC LIMIT 200",
        )
        .bind(requested)
        .all(),
      db
        .prepare(
          "SELECT id,module,scope_key AS scopeKey,status,charged_micros AS chargedMicros,created_at AS createdAt,provider_request_id AS providerRequestId FROM ai_text_requests WHERE period=? ORDER BY created_at DESC LIMIT 50",
        )
        .bind(requested)
        .all(),
      db
        .prepare(
          "SELECT COUNT(*) AS requests,SUM(CASE WHEN status='succeeded' THEN 1 ELSE 0 END) AS succeeded,SUM(CASE WHEN status='uncertain' THEN 1 ELSE 0 END) AS uncertain,SUM(CASE WHEN status IN ('reserved','generating','uncertain') OR (status='failed' AND json_extract(usage,'$.input_tokens') IS NULL) THEN charged_micros ELSE 0 END) AS heldMicros,SUM(CASE WHEN status IN ('succeeded','failed') AND json_extract(usage,'$.input_tokens') BETWEEN 0 AND 30000 THEN json_extract(usage,'$.input_tokens')+5*json_extract(usage,'$.output_tokens') ELSE 0 END) AS rawEstimateMicros FROM ai_text_requests WHERE period=?",
        )
        .bind(requested)
        .first(),
      db
        .prepare(
          "SELECT supplier_id AS supplierId,status,COUNT(*) AS attempts FROM supplier_photo_jobs WHERE generation_started_at>=? AND generation_started_at<? GROUP BY supplier_id,status ORDER BY supplier_id,status",
        )
        .bind(start, finish.getTime())
        .all(),
      db
        .prepare(
          "SELECT DISTINCT period FROM ai_monthly_usage ORDER BY period DESC LIMIT 24",
        )
        .all(),
    ]);
    const settings = budgetSettings();
    return json({
      month: requested,
      controls: { text, image },
      configuration: {
        textCeilingCents: settings.globalMicros / 10000,
        organizationCents: settings.organizationMicros / 10000,
        personalCents: settings.personalMicros / 10000,
        imageLimits: imageMonthlyLimits(),
        providerCreditWarning: await aiProviderCreditWarning(),
        providerConfigured: Boolean(process.env.OPENAI_API_KEY?.trim()),
        environmentTextEnabled: process.env.AI_TEXT_ENABLED !== "false",
      },
      global: global || {
        limitMicros: Math.min(
          settings.globalMicros,
          (text.monthlyLimitCents ?? settings.globalMicros / 10000) * 10000,
        ),
        usedMicros: 0,
        requests: 0,
      },
      totals: totals || {},
      modules: modules.results,
      scopes: scopes.results,
      recent: recent.results,
      images: images.results,
      months: months.results,
    });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: Request) {
  try {
    assistantAssert(
      trustedMutationOrigin(request),
      "Invalid request origin.",
      403,
    );
    const user = await administrator();
    const limited = await rateLimitResponse(request, {
      bucket: "ai-usage-controls",
      identity: user.userId,
      limit: 20,
      windowSeconds: 60,
    });
    if (limited) return limited;
    const raw = await request.text();
    assistantAssert(raw.length <= 2000, "Request too large.", 413);
    const input = z
      .object({
        key: z.enum(["text", "image"]),
        enabled: z.boolean(),
        revision: z.number().int().positive(),
        monthlyLimitCents: z.number().int().nonnegative().nullable().optional(),
      })
      .strict()
      .parse(JSON.parse(raw));
    const ceiling = budgetSettings().globalMicros / 10000;
    assistantAssert(
      input.monthlyLimitCents === undefined ||
        input.monthlyLimitCents === null ||
        input.monthlyLimitCents <= ceiling,
      "The dashboard cannot raise the deployment-configured spending ceiling.",
    );
    assistantAssert(
      input.key === "text" ||
        input.monthlyLimitCents === undefined ||
        input.monthlyLimitCents === null,
      "Images use attempt allowances, not the text budget.",
    );
    const previous = await aiControl(input.key);
    assistantAssert(
      previous.revision === input.revision,
      "AI controls changed in another session. Refresh before saving.",
      409,
    );
    const nextLimit =
      input.key === "text" ? (input.monthlyLimitCents ?? null) : null;
    const now = Date.now();
    const db = database();
    const statements = [
      db
        .prepare(
          "UPDATE ai_controls SET enabled=?,monthly_limit_cents=?,revision=revision+1,updated_by=?,updated_at=? WHERE key=? AND revision=?",
        )
        .bind(
          input.enabled ? 1 : 0,
          nextLimit,
          user.userId,
          now,
          input.key,
          input.revision,
        ),
      db
        .prepare(
          "INSERT INTO ai_control_audit(id,actor_id,control_key,previous_state,next_state,created_at) VALUES (CASE WHEN changes()=1 THEN ? ELSE NULL END,?,?,?,?,?)",
        )
        .bind(
          crypto.randomUUID(),
          user.userId,
          input.key,
          JSON.stringify(previous),
          JSON.stringify(input),
          now,
        ),
    ];
    if (input.key === "text")
      statements.push(
        db
          .prepare(
            "UPDATE ai_monthly_usage SET limit_micros=?,updated_at=? WHERE period=? AND scope_key='global'",
          )
          .bind(
            Math.min(ceiling, nextLimit ?? ceiling) * 10000,
            now,
            new Date().toISOString().slice(0, 7),
          ),
      );
    try {
      await db.batch(statements);
    } catch {
      throw new AssistantError(
        "Control update was not confirmed. Refresh before trying again.",
        409,
      );
    }
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
