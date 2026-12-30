import { database } from "./nonprofits";
import {
  AssistantError,
  assistantAssert,
  budgetSettings,
  REQUEST_RESERVE_MICROS,
} from "./module-assistant";
export type AiRequest = {
  id: string;
  period: string;
  scope_key: string;
  created_by: string;
  fingerprint: string;
  context_hash: string;
  status: string;
  output: string | null;
  reserved_micros: number;
  charged_micros: number;
};
type Usage = { limit_micros: number; used_micros: number; requests: number };
const period = () => new Date().toISOString().slice(0, 7);
export async function aiControl(key: "text" | "image") {
  const control = await database()
    .prepare(
      "SELECT key,enabled,monthly_limit_cents AS monthlyLimitCents,revision FROM ai_controls WHERE key=?",
    )
    .bind(key)
    .first<{
      key: string;
      enabled: number;
      monthlyLimitCents: number | null;
      revision: number;
    }>();
  assistantAssert(control, "AI controls are unavailable.", 503);
  return control;
}
export async function aiProviderCreditWarning() {
  const checkedAt = Number(process.env.AI_PROVIDER_CREDIT_CHECKED_AT || 0);
  const known = await database()
    .prepare(
      "SELECT status FROM ai_text_requests WHERE created_at>=? AND (status='succeeded' OR json_extract(usage,'$.errorCode') IN ('credit_balance_exhausted','insufficient_quota')) ORDER BY created_at DESC LIMIT 1",
    )
    .bind(Number.isFinite(checkedAt) ? checkedAt : 0)
    .first<{ status: string }>();
  return known
    ? known.status !== "succeeded"
    : process.env.AI_PROVIDER_CREDIT_WARNING === "true";
}
export async function requestById(id: string) {
  return database()
    .prepare("SELECT * FROM ai_text_requests WHERE id=?")
    .bind(id)
    .first<AiRequest>();
}
export async function prepareAiBudget(scopeKey: string) {
  const settings = budgetSettings();
  const control = await aiControl("text");
  const globalLimit = Math.min(
    settings.globalMicros,
    control.monthlyLimitCents === null
      ? settings.globalMicros
      : control.monthlyLimitCents * 10000,
  );
  const month = period();
  const scopeLimit = scopeKey.startsWith("user:")
    ? settings.personalMicros
    : settings.organizationMicros;
  await database().batch(
    [
      ["global", globalLimit],
      [scopeKey, scopeLimit],
    ].map(([scope, limit]) =>
      database()
        .prepare(
          "INSERT INTO ai_monthly_usage (period,scope_key,limit_micros,used_micros,requests,updated_at) VALUES (?,?,?,0,0,?) ON CONFLICT(period,scope_key) DO UPDATE SET limit_micros=excluded.limit_micros,updated_at=excluded.updated_at",
        )
        .bind(month, scope, limit, Date.now()),
    ),
  );
  const usage = await database()
    .prepare(
      "SELECT limit_micros,used_micros,requests FROM ai_monthly_usage WHERE period=? AND scope_key=?",
    )
    .bind(month, scopeKey)
    .first<Usage>();
  assistantAssert(usage, "AI allowance storage is unavailable.", 503);
  const global = await database()
    .prepare(
      "SELECT limit_micros,used_micros,requests FROM ai_monthly_usage WHERE period=? AND scope_key=?",
    )
    .bind(month, "global")
    .first<Usage>();
  assistantAssert(global, "AI allowance storage is unavailable.", 503);
  return {
    period: month,
    limitMicros: usage.limit_micros,
    usedMicros: usage.used_micros,
    remainingMicros: Math.max(0, usage.limit_micros - usage.used_micros),
    requests: usage.requests,
    requestLimit: settings.scopeRequests,
    enabled: Boolean(control.enabled),
    available:
      Boolean(control.enabled) &&
      usage.used_micros + REQUEST_RESERVE_MICROS <= usage.limit_micros &&
      global.used_micros + REQUEST_RESERVE_MICROS <= global.limit_micros &&
      usage.requests < settings.scopeRequests &&
      global.requests < settings.globalRequests,
  };
}
export async function cachedAiRequest(
  userId: string,
  scopeKey: string,
  fingerprint: string,
) {
  return database()
    .prepare(
      "SELECT * FROM ai_text_requests WHERE created_by=? AND scope_key=? AND fingerprint=? AND status='succeeded' AND created_at>=? ORDER BY created_at DESC LIMIT 1",
    )
    .bind(userId, scopeKey, fingerprint, Date.now() - 30 * 86400000)
    .first<AiRequest>();
}
export async function reserveAiRequest(input: {
  id: string;
  userId: string;
  scopeKey: string;
  module: string;
  fingerprint: string;
  contextHash: string;
}): Promise<{ row: AiRequest; fresh: boolean }> {
  const existing = await requestById(input.id);
  if (existing) {
    assistantAssert(
      existing.created_by === input.userId &&
        existing.scope_key === input.scopeKey &&
        existing.fingerprint === input.fingerprint,
      "This request key was already used.",
      409,
    );
    return { row: existing, fresh: false };
  }
  const budget = await prepareAiBudget(input.scopeKey);
  assistantAssert(
    budget.available,
    "The AI allowance is exhausted or temporarily held by active requests.",
    429,
  );
  const db = database();
  const settings = budgetSettings();
  const now = Date.now();
  try {
    await db.batch([
      db
        .prepare(
          "INSERT OR IGNORE INTO ai_text_requests (id,period,scope_key,module,created_by,fingerprint,context_hash,status,reserved_micros,charged_micros,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'claiming',?,?,?,?)",
        )
        .bind(
          input.id,
          budget.period,
          input.scopeKey,
          input.module,
          input.userId,
          input.fingerprint,
          input.contextHash,
          REQUEST_RESERVE_MICROS,
          REQUEST_RESERVE_MICROS,
          now,
          now,
        ),
      db
        .prepare(
          "UPDATE ai_monthly_usage SET used_micros=used_micros+?,requests=requests+1,updated_at=? WHERE period=? AND scope_key='global' AND used_micros+?<=limit_micros AND requests<? AND COALESCE((SELECT enabled FROM ai_controls WHERE key='text'),0)=1 AND changes()=1",
        )
        .bind(
          REQUEST_RESERVE_MICROS,
          now,
          budget.period,
          REQUEST_RESERVE_MICROS,
          settings.globalRequests,
        ),
      db
        .prepare(
          "UPDATE ai_monthly_usage SET used_micros=used_micros+?,requests=requests+1,updated_at=? WHERE period=? AND scope_key=? AND used_micros+?<=limit_micros AND requests<? AND changes()=1",
        )
        .bind(
          REQUEST_RESERVE_MICROS,
          now,
          budget.period,
          input.scopeKey,
          REQUEST_RESERVE_MICROS,
          settings.scopeRequests,
        ),
      db
        .prepare(
          "UPDATE ai_text_requests SET status='reserved' WHERE id=? AND status='claiming' AND changes()=1",
        )
        .bind(input.id),
      db
        .prepare(
          "INSERT INTO ai_usage_events(id,request_id,action,detail,created_at) VALUES(CASE WHEN changes()=1 THEN ? ELSE NULL END,?,'reserved','{}',?)",
        )
        .bind(crypto.randomUUID(), input.id, now),
    ]);
  } catch {
    const raced = await requestById(input.id);
    if (
      raced &&
      raced.created_by === input.userId &&
      raced.scope_key === input.scopeKey &&
      raced.fingerprint === input.fingerprint
    )
      return { row: raced, fresh: false };
    throw new AssistantError(
      "No AI request was sent. The allowance was reserved by another request or its storage is unavailable.",
      429,
    );
  }
  const row = await requestById(input.id);
  assistantAssert(row, "AI reservation is unavailable.", 503);
  return { row, fresh: true };
}
export async function claimAiRequest(id: string) {
  const result = await database()
    .prepare(
      "UPDATE ai_text_requests SET status='generating',updated_at=? WHERE id=? AND status='reserved' AND COALESCE((SELECT enabled FROM ai_controls WHERE key='text'),0)=1 AND (SELECT used_micros<=limit_micros FROM ai_monthly_usage WHERE scope_key='global' AND period=ai_text_requests.period)",
    )
    .bind(Date.now(), id)
    .run();
  assistantAssert(
    result.meta.changes === 1,
    "This request is already being processed. It will not be billed again automatically.",
    409,
  );
}
export async function finishAiRequest(
  row: AiRequest,
  status: "succeeded" | "failed",
  chargedMicros: number,
  output: unknown,
  usage: unknown,
  providerId: string | null,
) {
  assistantAssert(
    chargedMicros >= 0 && chargedMicros <= row.reserved_micros,
    "AI usage exceeded its reservation.",
    502,
  );
  const release = row.reserved_micros - chargedMicros;
  const db = database();
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        "UPDATE ai_text_requests SET status=?,charged_micros=?,output=?,usage=?,provider_request_id=?,updated_at=? WHERE id=? AND status='generating'",
      )
      .bind(
        status,
        chargedMicros,
        output ? JSON.stringify(output) : null,
        JSON.stringify(usage),
        providerId,
        now,
        row.id,
      ),
    db
      .prepare(
        "UPDATE ai_monthly_usage SET used_micros=used_micros-?,updated_at=? WHERE period=? AND scope_key='global' AND used_micros>=? AND changes()=1",
      )
      .bind(release, now, row.period, release),
    db
      .prepare(
        "UPDATE ai_monthly_usage SET used_micros=used_micros-?,updated_at=? WHERE period=? AND scope_key=? AND used_micros>=? AND changes()=1",
      )
      .bind(release, now, row.period, row.scope_key, release),
    db
      .prepare(
        "INSERT INTO ai_usage_events(id,request_id,action,detail,created_at) VALUES(CASE WHEN changes()=1 THEN ? ELSE NULL END,?,?,?,?)",
      )
      .bind(
        crypto.randomUUID(),
        row.id,
        status,
        JSON.stringify({ chargedMicros }),
        now,
      ),
  ]);
}
export async function uncertainAiRequest(row: AiRequest, freeze = false) {
  const now = Date.now();
  const db = database();
  await db
    .prepare(
      "UPDATE ai_text_requests SET status='uncertain',updated_at=? WHERE id=? AND status IN ('reserved','generating')",
    )
    .bind(now, row.id)
    .run();
  if (freeze)
    await db.batch(
      ["global", row.scope_key].map((scope) =>
        db
          .prepare(
            "UPDATE ai_monthly_usage SET used_micros=MAX(used_micros,limit_micros),updated_at=? WHERE period=? AND scope_key=?",
          )
          .bind(now, row.period, scope),
      ),
    );
}
