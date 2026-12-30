import { z } from "zod";

export const assistantModules = {
  onboarding: {
    label: "Organizer setup",
    draft: "Draft an event description",
    review: "Check the setup draft",
    next_steps: "Suggest next setup steps",
  },
  supplier_onboarding: {
    label: "Supplier application",
    draft: "Draft a supplier introduction",
    review: "Review application materials",
    next_steps: "Plan supplier onboarding",
  },
  event_setup: {
    label: "Event settings",
    draft: "Draft organizer instructions",
    review: "Explain setup gaps",
    next_steps: "Plan remaining setup",
  },
  items: {
    label: "Auction items",
    draft: "Improve item descriptions",
    review: "Check missing item information",
    next_steps: "Suggest catalogue improvements",
  },
  branding: {
    label: "Auction page",
    draft: "Draft page copy",
    review: "Review page content gaps",
    next_steps: "Suggest page improvements",
  },
  event_day: {
    label: "Event day",
    draft: "Draft a team briefing",
    review: "Review outstanding tasks",
    next_steps: "Draft a run sheet",
  },
  finance: {
    label: "Financial reports",
    draft: "Draft a financial closeout narrative",
    review: "Explain reconciliation warnings",
    next_steps: "Suggest reconciliation steps",
  },
  closeout: {
    label: "Closeout",
    draft: "Draft a winner follow-up",
    review: "Review closeout gaps",
    next_steps: "Plan closeout work",
  },
  crm: {
    label: "Donor CRM",
    draft: "Draft a stewardship message",
    review: "Review aggregate contact activity",
    next_steps: "Suggest stewardship tasks",
  },
  marketing: {
    label: "Email marketing",
    draft: "Draft campaign copy",
    review: "Review campaign content",
    next_steps: "Suggest a campaign plan",
  },
  messages: {
    label: "Messages",
    draft: "Draft an event reminder",
    review: "Check message clarity",
    next_steps: "Plan organizer communications",
  },
  tickets: {
    label: "Tickets",
    draft: "Draft ticket descriptions",
    review: "Explain ticket availability",
    next_steps: "Prepare a guest communication plan",
  },
  sponsors: {
    label: "Sponsors",
    draft: "Draft a sponsor invitation",
    review: "Review sponsorship setup",
    next_steps: "Suggest sponsor follow-up steps",
  },
  direct_offers: {
    label: "Direct offers",
    draft: "Draft offer copy",
    review: "Review offer content gaps",
    next_steps: "Suggest offer promotion steps",
  },
  live: {
    label: "Gather Live",
    draft: "Draft an auctioneer briefing",
    review: "Review live-event setup",
    next_steps: "Draft a live-event run sheet",
  },
  marketplace: {
    label: "Marketplace",
    draft: "Draft a supplier enquiry",
    review: "Review sourcing needs",
    next_steps: "Plan item sourcing",
  },
  supplier: {
    label: "Vendor catalogue",
    draft: "Improve supplied product descriptions",
    review: "Check catalogue completeness",
    next_steps: "Suggest product photo and listing tasks",
  },
  module_planner: {
    label: "Module Planner",
    draft: "Draft an implementation handoff",
    review: "Explain documented blockers",
    next_steps: "Suggest work from recorded evidence",
  },
  help: {
    label: "Gather help",
    draft: "Draft a support enquiry",
    review: "Explain the available workflow",
    next_steps: "Suggest help resources",
  },
} as const;
export type AssistantModule = keyof typeof assistantModules;
export const assistantSelection = z
  .object({
    module: z.enum(
      Object.keys(assistantModules) as [AssistantModule, ...AssistantModule[]],
    ),
    auctionId: z.string().min(1).max(100).optional(),
    organizationId: z.string().min(1).max(100).optional(),
    supplierId: z.string().min(1).max(100).optional(),
    recordId: z.string().min(1).max(100).optional(),
    sku: z.string().max(100).optional(),
    draft: z
      .record(
        z.string().max(60),
        z.union([z.string().max(1500), z.number().finite(), z.boolean()]),
      )
      .optional(),
  })
  .strict();
export type AssistantSelection = z.infer<typeof assistantSelection>;
export type AssistantSource = {
  id: string;
  label: string;
  href: string;
  data: unknown;
};
export type AssistantContext = {
  scopeKey: string;
  module: AssistantModule;
  sources: AssistantSource[];
  warnings: string[];
};
export const assistantOutput = z
  .object({
    title: z.string().max(160),
    summary: z.string().max(1200),
    draft: z.string().max(3200),
    suggestions: z.array(z.string().max(700)).max(6),
    missingInformation: z.array(z.string().max(400)).max(6),
    sourceIds: z.array(z.string().max(80)).max(20),
  })
  .strict();
export type AssistantOutput = z.infer<typeof assistantOutput>;
export const outputJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: { type: "string" },
    summary: { type: "string" },
    draft: { type: "string" },
    suggestions: { type: "array", items: { type: "string" } },
    missingInformation: { type: "array", items: { type: "string" } },
    sourceIds: { type: "array", items: { type: "string" } },
  },
  required: [
    "title",
    "summary",
    "draft",
    "suggestions",
    "missingInformation",
    "sourceIds",
  ],
};
export const TEXT_MODEL = "gpt-6.1-terra";
export const REQUEST_RESERVE_MICROS = 60000;
export const MAX_OUTPUT_TOKENS = 1800;
export class AssistantError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function assistantAssert(
  condition: unknown,
  message: string,
  status = 400,
): asserts condition {
  if (!condition) throw new AssistantError(message, status);
}
export function scrubAssistantText(text: string) {
  return text
    .replace(
      /\b(?:sk-|sk_|sb_secret_)[a-zA-Z0-9_-]{12,}\b/g,
      "[secret removed]",
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email omitted]")
    .replace(/(?:\+?\d[\d ()-]{7,}\d)/g, (match) =>
      /\d{4}-\d{2}-\d{2}/.test(match)
        ? match
        : match.replace(/\D/g, "").length >= 10
          ? "[contact number omitted]"
          : match,
    );
}
export function sanitizeAssistantData(value: unknown): unknown {
  if (typeof value === "string")
    return scrubAssistantText(value).slice(0, 1600);
  if (Array.isArray(value))
    return value.slice(0, 30).map(sanitizeAssistantData);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .slice(0, 50)
        .map(([key, item]) => [key, sanitizeAssistantData(item)]),
    );
  return value;
}
export async function assistantHash(value: unknown) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
export function budgetSettings() {
  const integer = (key: string, fallback: number, max: number) => {
    const value = process.env[key];
    if (value === undefined || value === "") return fallback;
    const parsed = Number(value);
    assistantAssert(
      Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= max,
      "AI budget configuration needs administrator review.",
      503,
    );
    return parsed;
  };
  return {
    globalMicros: integer("AI_TEXT_MONTHLY_BUDGET_CENTS", 2500, 100000) * 10000,
    organizationMicros:
      integer("AI_TEXT_ORGANIZATION_BUDGET_CENTS", 200, 10000) * 10000,
    personalMicros: integer("AI_TEXT_PERSONAL_BUDGET_CENTS", 50, 1000) * 10000,
    globalRequests: integer("AI_TEXT_MONTHLY_REQUEST_LIMIT", 2000, 100000),
    scopeRequests: integer("AI_TEXT_SCOPE_REQUEST_LIMIT", 200, 10000),
  };
}
export function conservativeUsageMicros(usage: {
  input_tokens?: number;
  output_tokens?: number;
}) {
  const input = usage.input_tokens,
    output = usage.output_tokens;
  assistantAssert(
    Number.isSafeInteger(input) &&
      input! >= 0 &&
      input! <= 30000 &&
      Number.isSafeInteger(output) &&
      output! >= 0 &&
      output! <= MAX_OUTPUT_TOKENS,
    "AI usage could not be reconciled.",
    502,
  );
  return Math.ceil((input! + output! * 5) * 1.25);
}
