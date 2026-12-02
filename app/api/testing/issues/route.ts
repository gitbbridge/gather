import { createHash, randomUUID } from "node:crypto";
import { database } from "@/lib/nonprofits";
import { sandboxAccess, sandboxAccessError } from "@/lib/sandbox-access";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { sandboxAnnotationSchema } from "@/lib/sandbox-annotations";
import { ensureJourneyTables } from "@/lib/sandbox-journey-storage";
import { journeyRoles, stepForRole } from "@/lib/sandbox-user-journeys";
import { z } from "zod";

export const dynamic = "force-dynamic";

const roles = [
  "Nonprofit Organizer",
  "Donor / Bidder",
  "Gather Platform Administrator",
  "Give Holidays Fulfillment Manager",
] as const;
const types = ["Bug", "Requested Change", "Missing Functionality", "Observation"] as const;
const priorities = ["Low", "Medium", "High", "Critical"] as const;
const statuses = ["Open", "In Review", "Resolved", "Retest Required"] as const;

const issueInput = z.object({
  title: z.string().trim().min(3).max(120),
  userRole: z.enum(roles),
  workflowArea: z.string().trim().min(2).max(120),
  issueType: z.enum(types),
  priority: z.enum(priorities),
  description: z.string().trim().min(5).max(5000),
  expectedBehavior: z.string().trim().max(3000).default(""),
  actualBehavior: z.string().trim().max(3000).default(""),
  pageUrl: z.string().trim().url().max(1000),
  annotation: sandboxAnnotationSchema.optional(),
  journeyContext: z.object({
    runId: z.string().uuid(),
    stepId: z.string().trim().min(1).max(100),
    role: z.enum(journeyRoles),
  }).optional(),
});

const issueUpdate = z.object({
  id: z.string().uuid(),
  status: z.enum(statuses).optional(),
  priority: z.enum(priorities).optional(),
  title: z.string().trim().min(3).max(120).optional(),
}).refine((value) => value.status || value.priority || value.title, "No changes supplied.");

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "no-store" },
});

function sameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}

async function parsedBody(request: Request) {
  const body = await request.text();
  if (body.length > 25_000) throw new Error("Request too large.");
  return JSON.parse(body) as unknown;
}

export async function GET(request: Request) {
  const access = await sandboxAccess();
  if (!access.allowed) return sandboxAccessError(access.reason);
  const url = new URL(request.url);
  const status = url.searchParams.get("status");
  const priority = url.searchParams.get("priority");
  const role = url.searchParams.get("role");
  const filters: string[] = [];
  const values: string[] = [];
  if (status && statuses.includes(status as typeof statuses[number])) {
    filters.push("status = ?"); values.push(status);
  }
  if (priority && priorities.includes(priority as typeof priorities[number])) {
    filters.push("priority = ?"); values.push(priority);
  }
  if (role && roles.includes(role as typeof roles[number])) {
    filters.push("user_role = ?"); values.push(role);
  }
  await ensureJourneyTables();
  const query = `SELECT sandbox_issues.id,title,user_role AS userRole,workflow_area AS workflowArea,issue_type AS issueType,priority,description,expected_behavior AS expectedBehavior,actual_behavior AS actualBehavior,page_url AS pageUrl,status,sandbox_issues.created_at AS createdAt,sandbox_issues.updated_at AS updatedAt,selected_element_label AS annotationElement,module AS annotationModule,auction_id AS annotationAuctionId,viewport_width AS annotationViewportWidth,viewport_height AS annotationViewportHeight,selected_element_selector AS annotationSelector,sandbox_journey_issue_links.run_id AS journeyRunId,sandbox_journey_issue_links.step_id AS journeyStepId FROM sandbox_issues LEFT JOIN sandbox_issue_annotations ON sandbox_issue_annotations.issue_id = sandbox_issues.id LEFT JOIN sandbox_journey_issue_links ON sandbox_journey_issue_links.issue_id=sandbox_issues.id${filters.length ? ` WHERE ${filters.map((filter) => `sandbox_issues.${filter}`).join(" AND ")}` : ""} ORDER BY sandbox_issues.created_at DESC LIMIT 250`;
  let result;
  try {
    result = await database().prepare(query).bind(...values).all();
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("sandbox_issue_annotations")) throw error;
    const fallback = `SELECT id,title,user_role AS userRole,workflow_area AS workflowArea,issue_type AS issueType,priority,description,expected_behavior AS expectedBehavior,actual_behavior AS actualBehavior,page_url AS pageUrl,status,created_at AS createdAt,updated_at AS updatedAt FROM sandbox_issues${filters.length ? ` WHERE ${filters.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT 250`;
    result = await database().prepare(fallback).bind(...values).all();
  }
  return json({ issues: result.results });
}

export async function POST(request: Request) {
  const access = await sandboxAccess();
  if (!access.allowed || !access.user) return sandboxAccessError(access.reason);
  if (!sameOrigin(request)) return json({ error: "Invalid origin." }, 403);
  try {
    const parsed = issueInput.safeParse(await parsedBody(request));
    if (!parsed.success) return json({ error: "Please complete the required issue fields." }, 400);
    const value = parsed.data;
    if (value.annotation && !isPlatformAdmin(access.user))
      return json({ error: "Platform administrator access is required to submit visual annotations." }, 403);
    const fingerprint = createHash("sha256").update(JSON.stringify({
      createdBy: access.user.userId,
      title: value.title.toLowerCase(),
      role: value.userRole,
      area: value.workflowArea.toLowerCase(),
      type: value.issueType,
      description: value.description.toLowerCase(),
      pageUrl: value.pageUrl,
      selectedElement: value.annotation?.selectedElementSelector || "",
    })).digest("hex");
    await ensureJourneyTables();
    if (value.journeyContext) {
      const journeyRun = await database().prepare("SELECT id,role FROM sandbox_journey_runs WHERE id=?").bind(value.journeyContext.runId).first<{ id: string; role: string }>();
      if (!journeyRun || journeyRun.role !== value.journeyContext.role || !stepForRole(value.journeyContext.role, value.journeyContext.stepId))
        return json({ error: "The linked user journey step is not valid." }, 400);
    }
    const existing = await database().prepare("SELECT id FROM sandbox_issues WHERE fingerprint = ?").bind(fingerprint).first<{ id: string }>();
    if (existing) {
      if (value.journeyContext) await database().prepare("INSERT OR IGNORE INTO sandbox_journey_issue_links (issue_id,run_id,step_id,created_at) VALUES (?,?,?,?)").bind(existing.id, value.journeyContext.runId, value.journeyContext.stepId, Date.now()).run();
      return json({ id: existing.id, duplicate: true });
    }
    const id = randomUUID();
    const now = Date.now();
    const issueStatement = database().prepare(`INSERT INTO sandbox_issues (id,fingerprint,created_by,title,user_role,workflow_area,issue_type,priority,description,expected_behavior,actual_behavior,page_url,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
      id, fingerprint, access.user.userId, value.title, value.userRole,
      value.workflowArea, value.issueType, value.priority, value.description,
      value.expectedBehavior, value.actualBehavior, value.pageUrl, "Open", now, now,
    );
    const journeyStatement = value.journeyContext
      ? database().prepare("INSERT INTO sandbox_journey_issue_links (issue_id,run_id,step_id,created_at) VALUES (?,?,?,?)").bind(id, value.journeyContext.runId, value.journeyContext.stepId, now)
      : null;
    if (value.annotation) {
      const annotation = value.annotation;
      const annotationStatement = database().prepare(`INSERT INTO sandbox_issue_annotations (issue_id,selected_element_label,selected_element_tag,selected_element_selector,selected_element_text,module,auction_id,viewport_width,viewport_height,element_bounds,user_agent,browser_language,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
        id,
        annotation.selectedElementLabel,
        annotation.selectedElementTag,
        annotation.selectedElementSelector,
        annotation.selectedElementText,
        annotation.module,
        annotation.auctionId,
        annotation.viewportWidth,
        annotation.viewportHeight,
        JSON.stringify(annotation.elementBounds),
        annotation.userAgent,
        annotation.language,
        now,
      );
      await database().batch([issueStatement, annotationStatement, ...(journeyStatement ? [journeyStatement] : [])]);
    } else if (journeyStatement) await database().batch([issueStatement, journeyStatement]);
    else await issueStatement.run();
    return json({ id, duplicate: false }, 201);
  } catch (error) {
    console.error("Unable to save sandbox issue:", error);
    return json({ error: "Unable to save this issue." }, 500);
  }
}

export async function PATCH(request: Request) {
  const access = await sandboxAccess();
  if (!access.allowed) return sandboxAccessError(access.reason);
  if (!sameOrigin(request)) return json({ error: "Invalid origin." }, 403);
  try {
    const parsed = issueUpdate.safeParse(await parsedBody(request));
    if (!parsed.success) return json({ error: "Invalid issue update." }, 400);
    const updates: string[] = [];
    const values: Array<string | number> = [];
    for (const [field, column] of [["title", "title"], ["priority", "priority"], ["status", "status"]] as const) {
      const value = parsed.data[field];
      if (value) { updates.push(`${column} = ?`); values.push(value); }
    }
    updates.push("updated_at = ?"); values.push(Date.now(), parsed.data.id);
    const result = await database().prepare(`UPDATE sandbox_issues SET ${updates.join(", ")} WHERE id = ?`).bind(...values).run();
    if (!result.meta.changes) return json({ error: "Issue not found." }, 404);
    return json({ updated: true });
  } catch (error) {
    console.error("Unable to update sandbox issue:", error);
    return json({ error: "Unable to update this issue." }, 500);
  }
}
