import { appendCatalogueDrafts, catalogueRow, reorderCatalogue } from "@/lib/catalogue";
import { env } from "cloudflare:workers";
import { getAppUser } from "@/lib/auth";
import { Auction, bid, createAuction, publicState } from "@/lib/auction";
import { z } from "zod";
import {
  nonprofitById,
  nonprofitInsert,
  isRegistered,
  publicNonprofit,
} from "@/lib/nonprofits";
import { paymentConnection } from "@/lib/payments";
import { syncCreatedAuctionToSupabase } from "@/lib/supabase/sync-auction";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  dateTime,
  money,
  safelySendTrackedTemplateEmail,
} from "@/lib/email/notifications";
import { recordSupporterActivity } from "@/lib/supabase/supporters";
import { canCreateOrganization } from "@/lib/auth-destination";
import { rateLimitResponse, trustedMutationOrigin } from "@/lib/security/rate-limit";
import { defaultHomepage } from "@/lib/homepage";
export const dynamic = "force-dynamic";
const imageUrl = z.union([
  z.literal(""),
  z.string().regex(/^\/[A-Za-z0-9/_-]+\.(?:gif|jpe?g|png|webp)$/i, "Use an HTTPS image URL or a valid local image path."),
  z.string().url().refine(value => value.startsWith("https://"), "Use an HTTPS image URL."),
]);
const starterItem = z.object({
  title: z.string().trim().min(1).max(100),
  value: z.number().int().min(0).max(100000000),
  source: z.enum(["custom", "give-holidays"]).optional(),
  packageCode: z
    .string()
    .trim()
    .min(2)
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  category: z.enum(["Getaways", "Food & drink", "Art & home", "Wellness", "Experiences"]).optional(),
  description: z.string().trim().max(2000).optional(),
  donor: z.string().trim().max(100).optional(),
  image: imageUrl.optional(),
  start: z.number().int().min(100).max(100000000).optional(),
  increment: z.number().int().min(100).max(1000000).optional(),
  buyNow: z.number().int().min(0).max(100000000).optional(),
  taxable: z.boolean().optional(),
  taxRateBps: z.number().int().min(0).max(2500).optional(),
});
const setupQuestion = z.object({
  id: z.string().uuid(),
  label: z.string().trim().min(2).max(160),
  scope: z.enum(["bidder", "item"]),
  required: z.boolean(),
});
const input = z.object({
  action: z.enum([
    "create",
    "bid",
    "watch",
    "donate",
    "buy",
    "settings",
    "item",
    "update_item",
    "duplicate_item",
    "import_items", "reorder_items",
    "travel_item",
    "publish_item",
    "publish_drafts",
    "remove_item",
  ]),
  id: z.string().max(100).optional(),
  item: z.string().max(100).optional(),
  importRows: z.array(catalogueRow).min(1).max(200).optional(),
  itemIds: z.array(z.string().max(100)).min(1).max(200).optional(),
  packageId: z.string().uuid().optional(),
  amount: z.number().int().positive().max(100000000).optional(),
  key: z.string().uuid(),
  name: z.string().trim().min(2).max(100).optional(),
  organization: z.string().trim().min(2).max(100).optional(),
  nonprofitSlug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .min(3)
    .max(48)
    .optional(),
  nonprofitId: z.string().max(100).optional(),
  organizationContactEmail: z.union([z.literal(""), z.string().email().max(200)]).optional(),
  brandLogoUrl: imageUrl.optional(),
  brandBannerUrl: imageUrl.optional(),
  brandBannerAlt: z.string().trim().max(240).optional(),
  brandBannerCredit: z.string().trim().max(160).optional(),
  brandBannerCreditUrl: imageUrl.optional(),
  brandColor: z.enum(["#175b47", "#264d7e", "#763e62", "#8b431e", "#5b4b8a"]).optional(),
  paused: z.boolean().optional(),
  bidExtensionMinutes: z.number().int().min(0).max(10).optional(),
  eventType: z.enum(["online_silent", "live", "hybrid"]).optional(),
  eventDescription: z.string().trim().max(1000).optional(),
  timezone: z.string().trim().min(3).max(80).optional(),
  eventDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  eventTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  venueName: z.string().trim().max(160).optional(),
  venueAddress: z.string().trim().max(300).optional(),
  planningNotes: z.string().trim().max(2000).optional(),
  plannedLiveAuction: z.boolean().optional(),
  plannedSilentAuction: z.boolean().optional(),
  plannedDonationAppeal: z.boolean().optional(),
  title: z.string().trim().min(3).max(100).optional(),
  category: z
    .enum(["Getaways", "Food & drink", "Art & home", "Wellness", "Experiences"])
    .optional(),
  description: z.string().trim().min(10).max(2000).optional(),
  donor: z.string().trim().min(2).max(100).optional(),
  image: imageUrl.optional(),
  donorCredit: z.string().trim().max(150).optional(),
  eventNote: z.string().trim().max(500).optional(),
  start: z.number().int().min(100).max(100000000).optional(),
  increment: z.number().int().min(100).max(1000000).optional(),
  buyNow: z.number().int().min(0).max(100000000).optional(),
  taxable: z.boolean().optional(),
  taxRateBps: z.number().int().min(0).max(2500).optional(),
  enableBuyNow: z.boolean().optional(),
  publish: z.boolean().optional(),
  value: z.number().int().min(100).max(100000000).optional(),
  openDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  closeDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  openAt: z.string().datetime().optional(),
  closeAt: z.string().datetime().optional(),
  pickupEnabled: z.boolean().optional(),
  pickupAddress: z.string().trim().max(300).optional(),
  pickupInstructions: z.string().trim().max(1000).optional(),
  shippingEnabled: z.boolean().optional(),
  shippingFeeCents: z.number().int().min(0).max(1000000).optional(),
  phoneRequired: z.boolean().optional(),
  addressRequired: z.boolean().optional(),
  countryStateRequired: z.boolean().optional(),
  customQuestions: z.array(setupQuestion).max(12).optional(),
  items: z.array(starterItem).max(25).optional(),
});
type ValidationIssue = { field: string; message: string; step: number };
function validationIssues(error: z.ZodError): ValidationIssue[] {
  const labels: Record<string, string> = {
    organization: "Organization name", nonprofitSlug: "Shareable event link", name: "Event name",
    organizationContactEmail: "Organization contact email", brandLogoUrl: "Logo image URL", brandBannerUrl: "Banner image URL", brandBannerAlt: "Banner image description", brandBannerCredit: "Banner photo credit", brandBannerCreditUrl: "Banner credit URL",
    eventDescription: "Event description", timezone: "Time zone", eventDate: "Event date", eventTime: "Event time",
    venueName: "Venue name", venueAddress: "Venue address", pickupAddress: "Pickup address",
    pickupInstructions: "Pickup instructions", shippingFeeCents: "Shipping fee", customQuestions: "Custom questions",
  };
  const stepFor = (field: string) => field === "organization" || field.startsWith("brand") || field === "organizationContactEmail" ? 0
    : field === "name" || field === "nonprofitSlug" || field.startsWith("event") || field === "timezone" || field.startsWith("venue") ? 1
      : field === "items" ? 2 : ["pickupAddress", "pickupInstructions", "shippingFeeCents", "customQuestions"].includes(field) ? 3 : 4;
  const result = error.issues.map((issue) => {
    const root = String(issue.path[0] || "information");
    const itemIndex = root === "items" && typeof issue.path[1] === "number" ? Number(issue.path[1]) + 1 : null;
    const itemField = itemIndex ? String(issue.path[2] || "item") : "";
    const label = itemIndex ? `Item ${itemIndex} ${({ title: "name", value: "fair market value", image: "image URL", start: "starting bid", increment: "bid increment", buyNow: "Buy Now price", taxRateBps: "tax rate" } as Record<string, string>)[itemField] || itemField}` : labels[root] || root.replace(/([A-Z])/g, " $1").replace(/^./, letter => letter.toUpperCase());
    let message = `${label}: ${issue.message}`;
    if ((itemField === "start" || itemField === "increment" || root === "value") && issue.code === "too_small") message = `${label} must be at least $1.00.`;
    else if (root === "brandLogoUrl" || root === "brandBannerUrl" || root === "brandBannerCreditUrl" || itemField === "image") message = `${label} must be a complete HTTPS address.`;
    else if (root === "organizationContactEmail") message = "Enter a valid organization contact email, or leave it blank.";
    else if (root === "nonprofitSlug") message = "The shareable event link must be 3–48 characters using lowercase letters, numbers, and single hyphens.";
    else if (itemField === "title") message = `${label} is required.`;
    else if (issue.code === "too_big") message = `${label} is longer or larger than allowed.`;
    return { field: issue.path.join("."), message, step: stepFor(root) };
  });
  return result.filter((issue, index) => result.findIndex(other => other.field === issue.field && other.message === issue.message) === index).slice(0, 12);
}
function db() {
  if (!env.DB) throw Error("Database unavailable");
  return env.DB;
}
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
async function sendBidEmails(input: {
  auctionId: string;
  nonprofitId: string | null;
  operationKey: string;
  bidderId: string;
  bidderEmail: string;
  outbidUserId: string;
  auction: Auction;
  item: Auction["items"][number];
  maximumBid: number;
}) {
  if (!input.nonprofitId) return;
  const nonprofit = await nonprofitById(input.nonprofitId);
  if (!nonprofit) return;
  const origin = (process.env.APP_URL || "https://gatherforgood.bid").replace(
    /\/$/,
    "",
  );
  const auctionUrl = `${origin}/n/${nonprofit.slug}/auction/${input.auctionId}`;
  const jobs: Promise<unknown>[] = [];
  if (input.outbidUserId !== input.bidderId)
    jobs.push(safelySendTrackedTemplateEmail({
      userId: input.bidderId,
      recipientEmail: input.bidderEmail,
      auctionId: input.auctionId,
      templateId: "bid-confirmation",
      dedupeKey: `bid-confirmation-${input.operationKey}`,
      values: {
        itemTitle: input.item.title,
        currentBid: money(input.item.price),
        maximumBid: money(input.maximumBid),
        closesAt: dateTime(input.item.ends),
        myBidsUrl: `${auctionUrl}?view=my-bids`,
      },
    }));
  if (input.outbidUserId) {
    const registration = await db()
      .prepare(
        "SELECT email FROM registrations WHERE nonprofit_id=? AND user_id=?",
      )
      .bind(input.nonprofitId, input.outbidUserId)
      .first<{ email: string }>();
    if (registration?.email)
      jobs.push(
        safelySendTrackedTemplateEmail({
          userId: input.outbidUserId,
          recipientEmail: registration.email,
          auctionId: input.auctionId,
          templateId: "outbid",
          dedupeKey: `outbid-${input.operationKey}-${input.outbidUserId}`,
          values: {
            itemTitle: input.item.title,
            currentBid: money(input.item.price),
            minimumBid: money(input.item.price + input.item.increment),
            timeRemaining:
              input.item.ends > Date.now()
                ? `${Math.max(1, Math.ceil((input.item.ends - Date.now()) / 60000))} minutes`
                : "Closing now",
            itemUrl: `${auctionUrl}?item=${encodeURIComponent(input.item.id)}`,
          },
        }),
      );
  }
  await Promise.allSettled(jobs);
}
export async function GET(req: Request) {
  try {
    const user = await getAppUser();
    const id = new URL(req.url).searchParams.get("id");
    const now = Date.now();
    const list = user
      ? (
          await db()
            .prepare(
              "SELECT id,state FROM auctions WHERE owner=? ORDER BY rowid DESC",
            )
            .bind(user.userId)
            .all<{ id: string; state: string }>()
        ).results.map((r) => {
          const state = JSON.parse(r.state) as Auction;
          const view = publicState(state, user.userId, true);
          return {
            id: r.id,
            name: state.name,
            organization: state.organization,
            starts: state.starts,
            ends: state.ends,
            paused: state.paused,
            items: state.items.length,
            bids: state.items.reduce((sum, item) => sum + item.bids.length, 0),
            total: view.total,
            status:
              state.ends <= now
                ? "closed"
                : state.starts > now
                  ? "scheduled"
                  : state.paused
                    ? "paused"
                    : "open",
          };
        })
      : [];
    const row = id
      ? await db().prepare("SELECT * FROM auctions WHERE id=?").bind(id).first<{
          id: string;
          owner: string;
          state: string;
          nonprofit_id: string | null;
        }>()
      : list.length
        ? await db()
            .prepare("SELECT * FROM auctions WHERE id=?")
            .bind(list[0].id)
            .first<{
              id: string;
              owner: string;
              state: string;
              nonprofit_id: string | null;
            }>()
        : null;
    if (id && id !== "preview" && !row)
      return json({ error: "Auction not found." }, 404);
    const nonprofit = row?.nonprofit_id
      ? await nonprofitById(row.nonprofit_id)
      : null;
    const payment =
      nonprofit && user && nonprofit.owner === user.userId
        ? await paymentConnection(nonprofit.id)
        : null;
    const registered =
      !!user &&
      !!nonprofit &&
      (nonprofit.owner === user.userId ||
        (await isRegistered(nonprofit.id, user.userId)));
    return json({
      nonprofit: nonprofit ? publicNonprofit(nonprofit) : null,
      payment,
      registered,
      user: user ? { name: user.displayName } : null,
      list,
      id: row?.id,
      owner: !!user && row?.owner === user.userId,
      state: publicState(
        row ? JSON.parse(row.state) : createAuction(),
        user?.userId || "",
        !!user && row?.owner === user.userId,
      ),
      demo: !row,
    });
  } catch (e) {
    console.error(e);
    return json(
      { error: "Unable to load the auction. Please try again." },
      503,
    );
  }
}
export async function POST(req: Request) {
  try {
    if (!trustedMutationOrigin(req))
      return json({ error: "Invalid request origin." }, 403);
    const user = await getAppUser();
    if (!user) return json({ error: "Sign in to continue." }, 401);
    const limited = await rateLimitResponse(req, { bucket: "auction-mutation", limit: 60, windowSeconds: 60, identity: user.userId });
    if (limited) return limited;
    if (Number(req.headers.get("content-length") || 0) > 64000)
      return json({ error: "Request too large." }, 413);
    const raw = await req.text();
    if (raw.length > 64000) return json({ error: "Request too large." }, 413);
    const parsed = input.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      const issues = validationIssues(parsed.error);
      return json({ error: issues.length === 1 ? "One detail needs your attention before launch." : `${issues.length} details need your attention before launch.`, issues }, 400);
    }
    const x = parsed.data;
    if (x.action === "create") {
      if (!(await canCreateOrganization(user)))
        return json(
          {
            error: "Create an organizer account to start a nonprofit auction.",
          },
          403,
        );
      const id = x.key;
      const count = await db()
        .prepare("SELECT count(*) AS n FROM auctions WHERE owner=?")
        .bind(user.userId)
        .first<{ n: number }>();
      if ((count?.n || 0) >= 20)
        return json(
          { error: "The test workspace supports up to 20 auctions." },
          400,
        );
      let nonprofitId = id;
      let organization = x.organization;
      let nonprofitSlug = x.nonprofitSlug || "";
      if (x.nonprofitId) {
        const n = await nonprofitById(x.nonprofitId);
        if (!n || n.owner !== user.userId)
          return json(
            { error: "Only the nonprofit organizer can add an auction." },
            403,
          );
        nonprofitId = n.id;
        organization = n.name;
        nonprofitSlug = n.slug;
      }
      if (
        !x.nonprofitId &&
        x.nonprofitSlug &&
        (await db()
          .prepare("SELECT id FROM nonprofits WHERE slug=?")
          .bind(x.nonprofitSlug)
          .first())
      )
        return json(
          { error: "That nonprofit page address is already in use." },
          409,
        );
      const writes = [];
      if (!x.nonprofitId) {
        const accent = x.brandColor || "#175b47";
        const headline = "Good things happen when we give together.";
        const mission = `Support ${organization || "My nonprofit"} by discovering something you love. Every bid helps make our work possible.`;
        const homepage = defaultHomepage({ id: nonprofitId, slug: nonprofitSlug, name: organization || "My nonprofit", headline, mission, accent }, []);
        homepage.theme.primary = accent;
        homepage.sections = homepage.sections.map(section => {
          if (section.type === "header") return { ...section, logoUrl: x.brandLogoUrl || "", logoAlt: x.brandLogoUrl ? `${organization || "Nonprofit"} logo` : "" };
          if (section.type === "hero") return { ...section, imageUrl: x.brandBannerUrl || "", imageAlt: x.brandBannerUrl ? x.brandBannerAlt || `${organization || "Nonprofit"} supporters and community` : "", imageCredit: x.brandBannerCredit || "", imageCreditUrl: x.brandBannerCreditUrl || "" };
          if (section.type === "contact" && x.organizationContactEmail) return { ...section, email: x.organizationContactEmail };
          return section;
        });
        writes.push(
          nonprofitInsert(
            id,
            user.userId,
            organization || "My nonprofit",
            x.nonprofitSlug,
          ),
          db().prepare("INSERT INTO nonprofit_homepages (nonprofit_id,draft,published,draft_version,updated_at,published_at) VALUES (?,?,NULL,1,?,NULL) ON CONFLICT(nonprofit_id) DO NOTHING").bind(nonprofitId, JSON.stringify(homepage), Date.now()),
        );
      }
      const starts = x.openAt
        ? new Date(x.openAt).getTime()
        : x.openDate
        ? new Date(`${x.openDate}T00:00:00`).getTime()
        : undefined;
      const ends = x.closeAt
        ? new Date(x.closeAt).getTime()
        : x.closeDate
        ? new Date(`${x.closeDate}T23:59:59`).getTime()
        : undefined;
      if (starts && ends && ends <= starts)
        return json(
          { error: "The closing date must be after the opening date." },
          400,
        );
      const eventType = x.eventType || "online_silent";
      if (eventType !== "online_silent" && (!x.venueName || !x.eventDate))
        return json({ error: "Add the venue and event date." }, 400);
      if (eventType !== "live" && (!starts || !ends))
        return json(
          { error: "Add the online bidding opening and closing dates." },
          400,
        );
      const eventStartsAt = x.eventDate
        ? new Date(`${x.eventDate}T${x.eventTime || "18:00"}:00`).getTime()
        : undefined;
      const auction = createAuction(x.name, organization, {
        starts,
        ends,
        items: x.items,
        eventType,
        description: x.eventDescription,
        timezone: x.timezone,
        eventStartsAt,
        venueName: x.venueName,
        venueAddress: x.venueAddress,
        planningNotes: x.planningNotes,
        plannedCapabilities: {
          liveAuction: !!x.plannedLiveAuction,
          silentAuction:
            eventType === "online_silent" || !!x.plannedSilentAuction,
          donationAppeal: !!x.plannedDonationAppeal,
        },
        fulfillmentPolicy: {
          pickupEnabled: x.pickupEnabled ?? true,
          pickupAddress: x.pickupAddress || "",
          pickupInstructions: x.pickupInstructions || "",
          shippingEnabled: x.shippingEnabled ?? false,
          shippingFeeCents: x.shippingFeeCents || 0,
        },
        bidderFields: {
          phoneRequired: !!x.phoneRequired,
          addressRequired: !!x.addressRequired,
          countryStateRequired: x.countryStateRequired ?? true,
        },
        customQuestions: x.customQuestions,
      });
      writes.push(
        db()
          .prepare(
            "INSERT INTO auctions (id,owner,state,version,nonprofit_id) VALUES (?,?,?,0,?) ON CONFLICT(id) DO NOTHING",
          )
          .bind(id, user.userId, JSON.stringify(auction), nonprofitId),
      );
      await db().batch(writes);
      try {
        await syncCreatedAuctionToSupabase({
          auctionId: id,
          nonprofitId,
          ownerId: user.userId,
          nonprofitSlug:
            nonprofitSlug || `nonprofit-${nonprofitId.slice(0, 8)}`,
          auction,
        });
      } catch (syncError) {
        console.error("Supabase auction sync failed:", syncError);
      }
      return json({ id });
    }
    if (!x.id) return json({ error: "Choose an auction first." }, 400);
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await db()
        .prepare("SELECT * FROM auctions WHERE id=?")
        .bind(x.id)
        .first<{
          owner: string;
          state: string;
          version: number;
          nonprofit_id: string | null;
        }>();
      if (!row) return json({ error: "Auction not found." }, 404);
      const a: Auction = JSON.parse(row.state);
      const uid = user.userId;
      const now = Date.now();
      if (a.requests.includes(uid + ":" + x.key)) return json({ ok: true });
      const item = a.items.find((i) => i.id === x.item);
      const owner = row.owner === uid;
      let outbidUserId = "";
      if (
        !owner &&
        item?.isPublished === false &&
        ["bid", "buy", "watch"].includes(x.action)
      )
        return json({ error: "Item not found." }, 404);
      if (x.action === "bid" && !owner) {
        if (!row.nonprofit_id)
          return json(
            { error: "The organizer has not enabled bidder registration yet." },
            409,
          );
        if (!(await isRegistered(row.nonprofit_id, uid))) {
          const n = await nonprofitById(row.nonprofit_id);
          return json(
            {
              error: "Register with this nonprofit to place a bid.",
              registerUrl: `/n/${n!.slug}/join?auction=${encodeURIComponent(x.id)}&item=${encodeURIComponent(x.item || "")}`,
            },
            403,
          );
        }
      }

      if (
        [
          "settings",
          "item",
          "update_item",
          "duplicate_item",
          "import_items", "reorder_items",
          "travel_item",
          "publish_item",
          "publish_drafts",
          "remove_item",
        ].includes(x.action) &&
        !owner
      )
        return json({ error: "Only the organizer can do this." }, 403);
      if (["bid", "buy", "donate"].includes(x.action) && a.paused)
        return json({ error: "The organizer has paused this auction." }, 409);
      if (["bid", "buy", "donate"].includes(x.action) && now < a.starts)
        return json({ error: "This auction is not open yet." }, 409);
      if (["bid", "buy", "watch"].includes(x.action) && !item)
        return json({ error: "Item not found." }, 404);
      if (x.action === "bid") {
        const previous = item!.leader;
        bid(item!, uid, x.amount || 0, now, a.bidExtensionMinutes ?? 2);
        if (item!.ends > a.ends) a.ends = item!.ends;
        if (previous && previous !== item!.leader) {
          outbidUserId = previous;
          a.notifications.push({
            user: previous,
            message: `You have been outbid on ${item!.title}.`,
            at: now,
          });
        }
        if (item!.leader !== uid)
          outbidUserId = uid;
        if (item!.leader !== uid)
          a.notifications.push({
            user: uid,
            message: `Another bidder has a higher maximum on ${item!.title}.`,
            at: now,
          });
      }
      if (x.action === "watch") {
        const w = a.watches[uid] || [];
        a.watches[uid] = w.includes(x.item!)
          ? w.filter((v) => v !== x.item)
          : [...w, x.item!];
      }
      if (x.action === "donate") {
        if (now >= a.ends)
          throw Error("Donations for this auction are closed.");
        if (!x.amount) throw Error("Enter a donation amount.");
        a.donations.push({ user: uid, amount: x.amount, at: now });
      }
      if (x.action === "buy") {
        if (!item!.buyNow || item!.sold || now >= item!.ends)
          throw Error("This item is no longer available to buy.");
        item!.sold = true;
        item!.leader = uid;
        item!.price = item!.buyNow;
        a.orders.push({
          id: x.key,
          user: uid,
          item: item!.title,
          amount: item!.buyNow,
          at: now,
        });
      }
      if (x.action === "settings") {
        if (x.name) a.name = x.name;
        if (x.organization) a.organization = x.organization;
        if (x.paused !== undefined) a.paused = x.paused;
        if (x.bidExtensionMinutes !== undefined) {
          const currentExtension = a.bidExtensionMinutes ?? 2;
          const hasBiddingActivity = a.items.some((candidate) => candidate.bids.length || candidate.sold);
          if (hasBiddingActivity && x.bidExtensionMinutes !== currentExtension)
            throw Error("Bid extension rules cannot change after bidding begins.");
          a.bidExtensionMinutes = x.bidExtensionMinutes;
        }
        if (x.openAt || x.closeAt) {
          const starts = x.openAt ? Date.parse(x.openAt) : a.starts;
          const ends = x.closeAt ? Date.parse(x.closeAt) : a.ends;
          if (ends <= starts)
            throw Error("The auction closing time must be after its opening time.");
          const hasBiddingActivity = a.items.some((candidate) => candidate.bids.length || candidate.sold);
          if (hasBiddingActivity && starts !== a.starts)
            throw Error("The opening time cannot change after bidding begins.");
          const latestItemEnd = Math.max(
            a.ends,
            ...a.items.filter((candidate) => !candidate.sold).map((candidate) => candidate.ends),
          );
          if (hasBiddingActivity && ends < latestItemEnd)
            throw Error("The closing time can only be extended after bidding begins.");
          a.starts = starts;
          a.ends = ends;
          for (const candidate of a.items) {
            if (!candidate.sold) candidate.ends = ends;
          }
        }
      }
      if (x.action === "item") {
        if (
          !x.title ||
          !x.description ||
          !x.donor ||
          !x.start ||
          !x.value ||
          !x.category
        )
          throw Error("Complete every item field.");
        if (a.items.length >= 200)
          throw Error("The test workspace supports 200 items.");
        a.items.push({
          id: crypto.randomUUID(),
          title: x.title,
          description: x.description,
          donor: x.donor,
          category: x.category,
          start: x.start,
          value: x.value,
          increment: x.increment || 500,
          buyNow: x.buyNow || 0,
          price: x.start,
          image: x.image || "",
          leader: "",
          bids: [],
          sold: false,
          ends: a.ends,
          isPublished: x.publish !== false,
          taxable: !!x.taxable,
          taxRateBps: x.taxable ? x.taxRateBps || 0 : 0,
        });
      }
      if (x.action === "update_item") {
        if (!item) throw Error("Item not found.");
        if (
          !x.title ||
          !x.description ||
          !x.donor ||
          !x.start ||
          !x.value ||
          !x.category
        )
          throw Error("Complete every item field.");
        if (
          (item.bids.length || item.sold) &&
          (x.start !== item.start ||
            (x.increment ?? item.increment) !== item.increment ||
            (x.buyNow ?? item.buyNow) !== item.buyNow ||
            !!x.taxable !== !!item.taxable ||
            (x.taxRateBps ?? 0) !== (item.taxRateBps ?? 0))
        )
          throw Error("Pricing and tax settings cannot change after bidding begins.");
        item.title = x.title;
        item.description = x.description;
        item.donor = x.donor;
        item.category = x.category;
        item.value = x.value;
        item.image = x.image || "";
        item.isPublished = x.publish !== false;
        item.taxable = !!x.taxable;
        item.taxRateBps = x.taxable ? x.taxRateBps || 0 : 0;
        if (!item.bids.length && !item.sold) {
          item.start = x.start;
          item.increment = x.increment || 500;
          item.buyNow = x.buyNow || 0;
          item.price = x.start;
        }
      }
      if (x.action === "reorder_items") a.items = reorderCatalogue(a.items, x.itemIds || []);
      if (x.action === "import_items") {
        a.items = appendCatalogueDrafts(a.items, x.importRows || [], a.ends);
      }
      if (x.action === "duplicate_item") {
        if (!item) throw Error("Item not found.");
        const supplierInventory = await db().prepare('SELECT reservation_id FROM supplier_auction_links WHERE auction_id=? AND item_id=?').bind(x.id, item.id).first();
        if (supplierInventory) throw Error('Request additional supplier inventory through the marketplace before adding another auction lot.');
        if (item.source === "give-holidays")
          throw Error("Give Holidays packages must be added from the package catalog.");
        if (a.items.length >= 200)
          throw Error("The test workspace supports 200 items.");
        const title = `${item.title} copy`.slice(0, 100);
        a.items.push({
          ...item,
          id: crypto.randomUUID(),
          title,
          price: item.start,
          leader: "",
          bids: [],
          sold: false,
          ends: a.ends,
          isPublished: false,
        });
      }
      if (x.action === "travel_item") {
        if (!x.packageId || !x.start || !x.increment)
          throw Error("Choose a package, starting bid, and bid increment.");
        if (a.items.length >= 200)
          throw Error("This auction already has 200 items.");
        const { data: travel, error: travelError } =
          await createSupabaseAdminClient()
            .from("travel_packages")
            .select("*")
            .eq("id", x.packageId)
            .single();
        if (
          travelError ||
          !travel ||
          !travel.is_active ||
          travel.status !== "active" ||
          travel.inventory_sold >= travel.inventory_total
        )
          throw Error("This package is not currently available.");
        if (x.start < Math.max(100, travel.minimum_sale_floor_cents || 0))
          throw Error(
            `The starting bid must be at least $${Math.max(100, travel.minimum_sale_floor_cents || 0) / 100}.`,
          );
        if (x.enableBuyNow && !travel.buy_now_price_cents)
          throw Error("Buy Now is not permitted for this package.");
        const terms = travel.terms || {};
        const description = [
          travel.full_description || travel.summary,
          travel.included ? `Included: ${travel.included}` : "",
          terms.restrictions ? `Restrictions: ${terms.restrictions}` : "",
          travel.expiration_date ? `Expiration: ${travel.expiration_date}` : "",
        ]
          .filter(Boolean)
          .join("\n\n");
        a.items.push({
          id: crypto.randomUUID(),
          title: travel.title,
          description,
          donor: x.donorCredit || "Give Holidays",
          category: "Getaways",
          start: x.start,
          value: travel.fair_market_value_cents,
          increment: x.increment,
          buyNow: x.enableBuyNow ? travel.buy_now_price_cents : 0,
          price: x.start,
          image: travel.hero_image_url || travel.image_url || "",
          galleryUrls: travel.gallery_urls || [],
          leader: "",
          bids: [],
          sold: false,
          ends: a.ends,
          source: "give-holidays",
          giveHolidaysPackageCode: travel.provider_code,
          travelPackageId: travel.id,
          donorCredit: x.donorCredit,
          eventNote: x.eventNote,
          isPublished: !!x.publish,
          travelTerms: {
            namedHotels: terms.namedHotels || "",
            bookingTerms: terms.bookingTerms || "",
            expirationTerms: terms.validity || "",
            included: travel.included || "",
            notIncluded: travel.not_included || "",
            stayLength: travel.stay_length || "",
            occupancy: travel.occupancy || "",
            roomType: travel.room_type || "",
            blackoutDates: terms.blackoutDates || "",
            expirationDate: travel.expiration_date || "",
            bookingLeadTimeDays: travel.booking_lead_time_days ?? null,
            restrictions: terms.restrictions || "",
            cancellationTerms: travel.cancellation_terms || "",
            refundTerms: travel.refund_terms || "",
            redemptionInstructions: travel.redemption_instructions || "",
            requiredTravelerDetails: travel.required_traveler_details || [],
          },
        });
      }
      if (x.action === "publish_item") {
        if (!item) throw Error("Item not found.");
        if (item.bids.length || item.sold)
          throw Error("Items with bids or purchases cannot be changed.");
        item.isPublished = !!x.publish;
      }
      if (x.action === "publish_drafts") {
        const ids = [...new Set(x.itemIds || [])];
        const drafts = a.items.filter((candidate) => ids.includes(candidate.id));
        if (!ids.length || drafts.length !== ids.length)
          throw Error("One or more draft items could not be found.");
        if (drafts.some((draft) => draft.isPublished !== false))
          throw Error("Only draft items can be published in bulk.");
        if (drafts.some((draft) => draft.bids.length || draft.sold))
          throw Error("Items with bids or purchases cannot be changed.");
        for (const draft of drafts) draft.isPublished = true;
      }
      if (x.action === "remove_item") {
        if (!item) throw Error("Item not found.");
        const supplierInventory = await db().prepare('SELECT reservation_id FROM supplier_auction_links WHERE auction_id=? AND item_id=?').bind(x.id, item.id).first();
        if (supplierInventory) throw Error('Reconcile or release this supplier reservation before removing its auction inventory.');
        if (item.bids.length || item.sold)
          throw Error("Items can only be removed before bidding starts.");
        a.items = a.items.filter((i) => i.id !== item.id);
      }
      a.requests.push(uid + ":" + x.key);
      if (a.requests.length > 10000)
        throw Error("This test auction has reached its activity limit.");
      const state = JSON.stringify(a);
      if (state.length > 900000)
        throw Error("This test auction has reached its storage limit.");
      const result = await db()
        .prepare(
          "UPDATE auctions SET state=?,version=version+1 WHERE id=? AND version=?",
        )
        .bind(state, x.id, row.version)
        .run();
      if (result.meta.changes) {
        if (
          owner &&
          ["item", "update_item", "import_items", "reorder_items", "duplicate_item", "travel_item", "publish_item", "publish_drafts", "remove_item"].includes(
            x.action,
          ) &&
          row.nonprofit_id
        ) {
          const nonprofit = await nonprofitById(row.nonprofit_id);
          if (nonprofit)
            await syncCreatedAuctionToSupabase({
              auctionId: x.id,
              nonprofitId: nonprofit.id,
              ownerId: user.userId,
              nonprofitSlug: nonprofit.slug,
              auction: a,
            });
        }
        if (x.action === "bid" && item && x.amount) {
          await sendBidEmails({
            auctionId: x.id,
            nonprofitId: row.nonprofit_id,
            operationKey: x.key,
            bidderId: uid,
            bidderEmail: user.email,
            outbidUserId,
            auction: a,
            item,
            maximumBid: x.amount,
          });
          if (row.nonprofit_id)
            try {
              await recordSupporterActivity({
                organizationId: row.nonprofit_id,
                userId: uid,
                email: user.email,
                fullName: user.displayName,
                source: "bidder_activity",
                type: "bid_placed",
                dedupeKey: `bid-${x.key}`,
                auctionId: x.id,
                itemId: item.id,
                amountCents: x.amount,
                metadata: {
                  itemTitle: item.title,
                  currentBidCents: item.price,
                },
              });
            } catch (error) {
              console.error("Unable to sync supporter bid:", error);
            }
        }
        return json({ ok: true });
      }
    }
    return json({ error: "Another bid arrived. Refresh and try again." }, 409);
  } catch (e) {
    if (e instanceof SyntaxError)
      return json({ error: "Invalid request." }, 400);
    console.error(e);
    return json(
      {
        error:
          e instanceof Error && !/SQL|D1|database|binding/i.test(e.message)
            ? e.message
            : "Unable to save. Please try again.",
      },
      400,
    );
  }
}
