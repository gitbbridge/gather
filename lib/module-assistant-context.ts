import type { AppUser } from "./auth";
import { canCreateOrganization } from "./auth-destination";
import { managedAuction, managedOrganization } from "./organizer-access";
import { database } from "./nonprofits";
import { isPlatformAdmin } from "./platform-admin";
import { createSupabaseAdminClient } from "./supabase/admin";
import { requireSupplier, productById } from "./marketplace-store";
import { jewelsCatalogue } from "./jewels-catalogue";
import { loadFinancialReport } from "./supabase/financial-report";
import { eventPhase } from "./organizer-workflow";
import {
  assistantAssert,
  sanitizeAssistantData,
  type AssistantSelection,
  type AssistantContext,
  type AssistantSource,
} from "./module-assistant";

const excerpt = (value: unknown, length = 500) =>
  String(value || "").slice(0, length);
export async function buildAssistantContext(
  user: AppUser,
  input: AssistantSelection,
): Promise<AssistantContext> {
  const sources: AssistantSource[] = [];
  const warnings: string[] = [];
  const add = (id: string, label: string, href: string, data: unknown) =>
    sources.push({ id, label, href, data: sanitizeAssistantData(data) });
  const finish = (scopeKey: string) => {
    const result = { scopeKey, module: input.module, sources, warnings };
    assistantAssert(
      new TextEncoder().encode(JSON.stringify(result)).length <= 17500,
      "Select a smaller set of records for AI assistance.",
      413,
    );
    return result;
  };
  if (input.module === "help") {
    add("help", "Gather help", "/help", {
      guidance:
        "Use the organizer workspace for event configuration, event-day tasks and reports. Drafts need human review. Ask the event organizer to confirm item details and fulfillment. Payments, publication, refunds and messages require the normal authorized application workflows.",
    });
    return finish(`user:${user.userId}`);
  }
  if (input.module === "supplier_onboarding") {
    const draft = input.draft || {};
    const keys = [
      "legalName",
      "brandName",
      "website",
      "year",
      "biography",
      "description",
      "catalogueDescription",
    ];
    add(
      "application",
      "Your supplier application draft",
      "/suppliers/onboarding",
      Object.fromEntries(
        keys.filter((key) => key in draft).map((key) => [key, draft[key]]),
      ),
    );
    warnings.push(
      "No contact, address, bank, billing or confidential pricing fields are included. Agreements, rights and commercial terms must be confirmed, not invented.",
    );
    return finish(`user:${user.userId}`);
  }
  if (input.module === "onboarding") {
    assistantAssert(
      await canCreateOrganization(user),
      "Organizer setup access required.",
      403,
    );
    const draft = input.draft || {};
    const keys = [
      "organization",
      "auctionName",
      "description",
      "eventType",
      "timezone",
      "auctionDate",
      "closeDate",
      "eventDate",
      "eventTime",
      "venueName",
      "venueAddress",
      "pickupEnabled",
      "shippingEnabled",
    ];
    add(
      "setup_draft",
      "Your unsaved setup draft",
      "/onboarding",
      Object.fromEntries(
        keys.filter((key) => key in draft).map((key) => [key, draft[key]]),
      ),
    );
    warnings.push(
      "This draft is not a published event. Missing dates, item details, venue information and permissions must be confirmed by the organizer.",
    );
    return finish(`user:${user.userId}`);
  }
  if (input.module === "module_planner") {
    assistantAssert(
      isPlatformAdmin(user),
      "Platform administrator access required.",
      403,
    );
    const modules = await database()
      .prepare(
        "SELECT name,status FROM planner_modules ORDER BY updated_at DESC LIMIT 20",
      )
      .all();
    const tasks = await database()
      .prepare(
        "SELECT name,stage,blocker FROM planner_tasks WHERE stage<>'Production verified' ORDER BY updated_at DESC LIMIT 20",
      )
      .all();
    add("planner", "Recorded module evidence", "/admin/module-planner", {
      modules: modules.results,
      tasks: tasks.results,
    });
    warnings.push(
      "Limited to the 20 most recently updated modules and tasks. AI suggestions never change readiness scores or evidence.",
    );
    return finish(`user:${user.userId}`);
  }
  if (input.module === "supplier") {
    assistantAssert(input.supplierId, "Choose a supplier.");
    await requireSupplier(user, input.supplierId);
    let products: unknown[] = [];
    if (input.recordId) {
      const row = await productById(input.recordId);
      assistantAssert(
        row?.supplier_id === input.supplierId,
        "Product access denied.",
        403,
      );
      const product = JSON.parse(row.body);
      products = [
        {
          title: product.title,
          description: excerpt(product.description, 1300),
          category: product.category,
          type: product.type,
          photos: product.images?.length || 0,
          packageComposition: excerpt(product.packageComposition),
          imageRightsRecorded: Boolean(product.imageRights),
        },
      ];
    } else if (input.sku) {
      assistantAssert(
        input.supplierId === "jewels-with-a-purpose" && isPlatformAdmin(user),
        "Catalogue review access required.",
        403,
      );
      const row = jewelsCatalogue.find((item) => item.sku === input.sku);
      assistantAssert(row, "Product not found.", 404);
      products = [
        {
          title: row.title,
          description: excerpt(row.description, 1300),
          photos: row.images.length,
        },
      ];
    } else {
      const rows = await database()
        .prepare(
          "SELECT body FROM catalogue_products WHERE supplier_id=? ORDER BY updated_at DESC LIMIT 10",
        )
        .bind(input.supplierId)
        .all<{ body: string }>();
      products = rows.results.map((row) => {
        const item = JSON.parse(row.body);
        return {
          title: item.title,
          description: excerpt(item.description),
          type: item.type,
          photos: item.images?.length || 0,
          status: item.status,
        };
      });
      warnings.push("This is a sample of up to 10 recent products.");
    }
    add("catalogue", "Supplied catalogue descriptions", "/vendors", {
      products,
    });
    warnings.push(
      "Supplier costs, nonprofit prices, commercial terms, payment information and customer details are excluded. No image pixels are provided: do not claim to inspect photographs or invent unseen details, dimensions or materials.",
    );
    return finish(`supplier:${input.supplierId}`);
  }
  const event = input.auctionId ? await managedAuction(input.auctionId) : null;
  if (input.auctionId)
    assistantAssert(event?.nonprofit, "Event access denied.", 403);
  if (input.organizationId && event)
    assistantAssert(
      input.organizationId === event.nonprofit!.id,
      "Organization does not match this event.",
      403,
    );
  const organization =
    event?.nonprofit ||
    (input.organizationId
      ? (await managedOrganization(input.organizationId))?.nonprofit
      : null);
  assistantAssert(
    organization,
    "Choose an authorized organization or event.",
    403,
  );
  const orgId = organization.id;
  const auctionId = event?.row.id;
  const eventQuery = auctionId
    ? `?auction=${encodeURIComponent(auctionId)}`
    : "";
  add(
    "organization",
    "Organization details",
    `/homepage?nonprofit=${encodeURIComponent(orgId)}`,
    {
      name: organization.name,
      headline: organization.headline,
      mission: excerpt(organization.mission, 1000),
    },
  );
  if (event) {
    const a = event.auction;
    add("event", "Event configuration", `/admin${eventQuery}`, {
      name: a.name,
      description: excerpt(a.description, 1200),
      type: a.eventType,
      timezone: a.timezone,
      starts: a.starts,
      ends: a.ends,
      eventStartsAt: a.eventStartsAt,
      venueName: a.venueName,
      venueAddress: a.venueAddress,
      phase: eventPhase(a, Date.now()),
      capabilities: a.plannedCapabilities,
      fulfillment: a.fulfillmentPolicy,
    });
  } else
    warnings.push(
      "No event is selected. Event-specific facts are unavailable.",
    );
  const provider = async (
    id: string,
    label: string,
    table: string,
    fields: string,
    href: string,
    eventScoped = false,
  ) => {
    if (eventScoped && !auctionId) {
      warnings.push(`${label}: select an event first.`);
      return;
    }
    try {
      let query = createSupabaseAdminClient()
        .from(table)
        .select(fields, { count: "exact" })
        .eq("organization_id", orgId);
      if (eventScoped) query = query.eq("auction_id", auctionId!);
      if (input.recordId) query = query.eq("id", input.recordId);
      const { data, error, count } = await query
        .order(table === "live_event_sessions" ? "auction_id" : "id", {
          ascending: true,
        })
        .limit(5);
      if (error || !data || count === null) throw Error();
      add(id, label, href, { totalRecords: count, sample: data });
      if (count > data.length)
        warnings.push(`${label}: showing ${data.length} of ${count} records.`);
    } catch {
      warnings.push(
        `${label} are unavailable; do not assume zero, readiness or missing stock.`,
      );
    }
  };
  if (
    [
      "items",
      "marketplace",
      "branding",
      "marketing",
      "messages",
      "live",
      "event_setup",
    ].includes(input.module) &&
    event
  ) {
    let items = event.auction.items;
    if (input.recordId && input.module === "items") {
      items = items.filter((item) => item.id === input.recordId);
      assistantAssert(items.length, "Item not found.", 404);
    }
    add(
      "items",
      "Auction item facts",
      `/?view=Manage%20items&auction=${encodeURIComponent(auctionId!)}`,
      {
        totalItems: items.length,
        sample: items.slice(0, 10).map((item) => ({
          title: item.title,
          description: excerpt(item.description),
          category: item.category,
          photosRecorded: Boolean(item.image),
          published: item.isPublished !== false,
          source: item.source,
        })),
      },
    );
    if (items.length > 10)
      warnings.push("Item context is limited to 10 catalogue entries.");
  }
  if (input.module === "event_day" && auctionId) {
    const tasks = await database()
      .prepare(
        "SELECT title,phase,status,due_at AS dueAt FROM event_tasks WHERE auction_id=? AND archived_at IS NULL ORDER BY created_at LIMIT 20",
      )
      .bind(auctionId)
      .all();
    const counts = await database()
      .prepare(
        "SELECT COUNT(*) AS total FROM event_tasks WHERE auction_id=? AND archived_at IS NULL",
      )
      .bind(auctionId)
      .first<{ total: number }>();
    add("tasks", "Event run sheet", `/admin/event-day${eventQuery}`, {
      total: counts?.total,
      sample: tasks.results,
    });
    warnings.push(
      "Responsible-person names, private task notes and invitations are excluded. Do not assign deadlines or responsibilities without confirmation.",
    );
  }
  if (["finance", "closeout"].includes(input.module) && event) {
    const report = await loadFinancialReport({
      scope: "event",
      event: {
        id: auctionId!,
        name: event.auction.name,
        organizationId: orgId,
        organizationName: organization.name,
        slug: organization.slug,
      },
      eventState: event.auction,
    });
    add(
      "report",
      "Deterministic payment report",
      `/admin/financial-report${eventQuery}`,
      {
        complete: report.complete,
        sandbox: report.sandbox,
        summary: report.summary,
        sources: report.sources,
        commitments: report.commitments,
      },
    );
    warnings.push(
      "Use these exact deterministic figures. Commitments are not collected payments. Payment totals are not nonprofit net proceeds or bank payouts. Never recalculate missing amounts.",
    );
  }
  if (input.module === "closeout" && auctionId) {
    const records = await database()
      .prepare(
        "SELECT pickup_status,followup_status,COUNT(*) AS records FROM closeout_records WHERE auction_id=? GROUP BY pickup_status,followup_status",
      )
      .bind(auctionId)
      .all();
    add(
      "closeout",
      "Recorded closeout status",
      `/closeout${eventQuery}`,
      records.results,
    );
  }
  if (input.module === "tickets")
    await provider(
      "tickets",
      "Ticket types",
      "ticket_types",
      "id,name,description,benefits,price_cents,capacity,inventory_reserved,inventory_sold,sales_start_at,sales_end_at,status",
      `/admin/tickets?organization=${encodeURIComponent(orgId)}&auction=${encodeURIComponent(auctionId || "")}`,
      true,
    );
  if (input.module === "sponsors")
    await provider(
      "tiers",
      "Recorded sponsorship tiers",
      "sponsorship_tiers",
      "id,name,is_visible",
      `/admin/sponsors?organization=${encodeURIComponent(orgId)}&auction=${encodeURIComponent(auctionId || "")}`,
      true,
    );
  if (input.module === "direct_offers")
    await provider(
      "offers",
      "Direct offers",
      "direct_offers",
      "id,title,fundraising_message,additional_information,status",
      `/admin/direct-offers?organization=${encodeURIComponent(orgId)}`,
    );
  if (input.module === "marketing")
    await provider(
      "campaigns",
      "Campaign drafts",
      "email_campaigns",
      "id,internal_name,subject,preview_text,status",
      `/admin/email-marketing?organization=${encodeURIComponent(orgId)}`,
    );
  if (input.module === "crm") {
    try {
      const client = createSupabaseAdminClient();
      const contacts = await client
        .from("supporters")
        .select("id", { head: true, count: "exact" })
        .eq("organization_id", orgId);
      const tasks = await client
        .from("crm_tasks")
        .select("status", { count: "exact" })
        .eq("organization_id", orgId)
        .limit(100);
      if (
        contacts.error ||
        tasks.error ||
        contacts.count === null ||
        !tasks.data
      )
        throw Error();
      add(
        "crm",
        "Aggregate stewardship workload",
        `/admin/crm?organization=${encodeURIComponent(orgId)}`,
        {
          contactCount: contacts.count,
          taskCount: tasks.count,
          taskStatusSample: tasks.data.map((task) => task.status),
        },
      );
      if ((tasks.count || 0) > 100)
        warnings.push("Task status context is limited to 100 records.");
    } catch {
      warnings.push("CRM aggregate counts are unavailable.");
    }
    warnings.push(
      "Contact identities, individual giving history, contact lists, private notes and inferred wealth or sensitive traits are excluded. Suggest outreach only through approved consent-aware workflows.",
    );
  }
  if (input.module === "branding") {
    const homepage = await database()
      .prepare(
        "SELECT draft,published FROM nonprofit_homepages WHERE nonprofit_id=?",
      )
      .bind(orgId)
      .first<{ draft: string; published: string | null }>();
    add(
      "branding",
      "Auction-page publication state",
      `/homepage?nonprofit=${encodeURIComponent(orgId)}`,
      {
        draftExists: Boolean(homepage?.draft),
        published: Boolean(homepage?.published),
      },
    );
  }
  if (input.module === "live")
    await provider(
      "live",
      "Live session",
      "live_event_sessions",
      "auction_id,status,public_message",
      `/admin/live${eventQuery}`,
      true,
    );
  warnings.push(
    "Drafts and suggestions require human review. Do not invent item inclusions, stock, discounts, dates, sponsor benefits, nonprofit claims, tax deductibility or provider readiness.",
  );
  return finish(`organization:${orgId}`);
}
