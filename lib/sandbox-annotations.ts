import { z } from "zod";

export const annotationIssueTypes = [
  "Bug",
  "Requested Change",
  "Missing Functionality",
  "Observation",
] as const;

export const annotationPriorities = [
  "Low",
  "Medium",
  "High",
  "Critical",
] as const;

export const sandboxAnnotationSchema = z.object({
  selectedElementLabel: z.string().trim().min(1).max(240),
  selectedElementTag: z.string().trim().min(1).max(40),
  selectedElementSelector: z.string().trim().min(1).max(1000),
  selectedElementText: z.string().trim().max(1000).default(""),
  module: z.string().trim().min(1).max(120),
  auctionId: z.string().trim().max(120).nullable().default(null),
  viewportWidth: z.number().int().min(1).max(20_000),
  viewportHeight: z.number().int().min(1).max(20_000),
  elementBounds: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().finite().min(0),
    height: z.number().finite().min(0),
  }),
  userAgent: z.string().trim().max(1000).default(""),
  language: z.string().trim().max(80).default(""),
});

export type SandboxAnnotation = z.infer<typeof sandboxAnnotationSchema>;

const moduleRoutes: Array<[RegExp, string]> = [
  [/^\/admin\/module-planner/, "Module Planner"],
  [/^\/admin\/email-marketing/, "Email Marketing"],
  [/^\/admin\/crm/, "Donor CRM"],
  [/^\/admin\/give-holidays/, "Give Holidays"],
  [/^\/admin\/live/, "Gather Live"],
  [/^\/admin\/tickets/, "Tickets"],
  [/^\/admin\/sponsors/, "Sponsors"],
  [/^\/admin\/direct-offers/, "Direct Offers"],
  [/^\/admin\/settlement/, "Payments and Closeout"],
  [/^\/admin/, "Organizer Dashboard"],
  [/^\/onboarding/, "Onboarding"],
  [/^\/messages/, "Messages"],
  [/^\/homepage/, "Auction Page Builder"],
  [/^\/testing/, "Sandbox Testing Center"],
  [/^\/auth/, "Authentication"],
  [/^\/my-wins/, "Winner Checkout"],
  [/^\/account/, "Bidder Account"],
  [/^\/n\//, "Public Nonprofit Page"],
  [/^\/offers/, "Give Holidays Offers"],
];

export function moduleForPath(pathname: string) {
  return moduleRoutes.find(([pattern]) => pattern.test(pathname))?.[1] || "Gather Application";
}

export function annotationTitle(module: string, label: string) {
  const cleaned = label.replace(/\s+/g, " ").trim();
  const suffix = cleaned.length > 72 ? `${cleaned.slice(0, 69)}…` : cleaned;
  return `${module}: ${suffix || "Selected element"}`.slice(0, 120);
}

export function sanitizeElementText(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 1000);
}
