import { z } from "zod";
import { managedOrganization } from "@/lib/organizer-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  buildCapacityProfile,
  leadershipMatchConfidence,
  mailingZip,
  normalizeCapacityName,
  safeBrewCampaignBrief,
  type CapacityActivity,
  type CapacityFactInput,
} from "@/lib/donor-capacity";

export const dynamic = "force-dynamic";

const uuid = z.string().uuid();
const postInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("refresh_free"), organizationId: uuid, supporterId: uuid }),
  z.object({ action: z.literal("suppress"), organizationId: uuid, supporterId: uuid, reason: z.string().trim().max(500).default("") }),
  z.object({ action: z.literal("unsuppress"), organizationId: uuid, supporterId: uuid }),
  z.object({
    action: z.literal("settings"),
    organizationId: uuid,
    paidEnrichmentEnabled: z.boolean(),
    monthlyBudgetCents: z.number().int().min(0).max(1_000_000),
    maxPaidProfilesPerJob: z.number().int().min(0).max(100_000),
  }),
]);

const setupError = (error: unknown) => /capacity_(profiles|facts|insight_settings|suppressions|zip_statistics|nonprofit_leaders)/i.test(error instanceof Error ? error.message : String(error));
const stateFromAddress = (address: Record<string, unknown>) => String(address.state || address.region || "").trim().toUpperCase() || null;

async function supporterRecord(organizationId: string, supporterId: string) {
  const { data, error } = await createSupabaseAdminClient()
    .from("supporters")
    .select("id,organization_id,full_name,email,mailing_address,supporter_activities(activity_type,amount_cents,occurred_at,metadata)")
    .eq("organization_id", organizationId)
    .eq("id", supporterId)
    .maybeSingle();
  if (error) throw error;
  return data as null | {
    id: string;
    organization_id: string;
    full_name: string;
    email: string;
    mailing_address: Record<string, unknown>;
    supporter_activities: CapacityActivity[];
  };
}

async function loadInsights(organizationId: string, supporterId: string) {
  const client = createSupabaseAdminClient();
  const [profile, facts, suppression, settings] = await Promise.all([
    client.from("capacity_profiles").select("*").eq("organization_id", organizationId).eq("supporter_id", supporterId).maybeSingle(),
    client.from("capacity_facts").select("*").eq("organization_id", organizationId).eq("supporter_id", supporterId).neq("review_status", "rejected").order("observed_at", { ascending: false }),
    client.from("capacity_suppressions").select("*").eq("organization_id", organizationId).eq("supporter_id", supporterId).eq("suppression_type", "do_not_enrich").maybeSingle(),
    client.from("capacity_insight_settings").select("*").eq("organization_id", organizationId).maybeSingle(),
  ]);
  for (const result of [profile, facts, suppression, settings]) if (result.error) throw result.error;
  return { profile: profile.data, facts: facts.data || [], suppression: suppression.data, settings: settings.data };
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organization") || "";
    const supporterId = url.searchParams.get("supporter") || "";
    if (!uuid.safeParse(organizationId).success || !uuid.safeParse(supporterId).success) return Response.json({ error: "Choose a valid contact." }, { status: 400 });
    const access = await managedOrganization(organizationId);
    if (!access) return Response.json({ error: "Access denied." }, { status: 403 });
    const supporter = await supporterRecord(organizationId, supporterId);
    if (!supporter) return Response.json({ error: "Contact not found." }, { status: 404 });
    const insights = await loadInsights(organizationId, supporterId);
    const campaignName = url.searchParams.get("campaign")?.trim().slice(0, 180) || "Current fundraising campaign";
    const brewBrief = insights.profile ? safeBrewCampaignBrief({
      segment: insights.profile.recommended_segment,
      organizationName: access.nonprofit.name,
      campaignName,
    }) : null;
    return Response.json({ ...insights, brewBrief }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Unable to load capacity insights:", error);
    if (setupError(error)) return Response.json({ error: "Donor Capacity Insights database setup is required.", setupRequired: true }, { status: 503 });
    return Response.json({ error: "Unable to load Donor Capacity Insights." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin) return Response.json({ error: "Invalid request origin." }, { status: 403 });
    const parsed = postInput.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "Check the capacity-insight request and try again." }, { status: 400 });
    const input = parsed.data;
    const access = await managedOrganization(input.organizationId);
    if (!access) return Response.json({ error: "Access denied." }, { status: 403 });
    const client = createSupabaseAdminClient();

    if (input.action === "settings") {
      const { data, error } = await client.from("capacity_insight_settings").upsert({
        organization_id: input.organizationId,
        paid_enrichment_enabled: input.paidEnrichmentEnabled,
        monthly_budget_cents: input.monthlyBudgetCents,
        max_paid_profiles_per_job: input.maxPaidProfilesPerJob,
        updated_by: access.user.userId,
      }, { onConflict: "organization_id" }).select("*").single();
      if (error) throw error;
      return Response.json({ settings: data });
    }

    const supporter = await supporterRecord(input.organizationId, input.supporterId);
    if (!supporter) return Response.json({ error: "Contact not found." }, { status: 404 });

    if (input.action === "suppress") {
      const { error } = await client.from("capacity_suppressions").upsert({
        organization_id: input.organizationId,
        supporter_id: input.supporterId,
        suppression_type: "do_not_enrich",
        reason: input.reason,
        created_by: access.user.userId,
      }, { onConflict: "organization_id,supporter_id,suppression_type" });
      if (error) throw error;
      return Response.json({ suppressed: true });
    }
    if (input.action === "unsuppress") {
      const { error } = await client.from("capacity_suppressions").delete().eq("organization_id", input.organizationId).eq("supporter_id", input.supporterId).eq("suppression_type", "do_not_enrich");
      if (error) throw error;
      return Response.json({ suppressed: false });
    }

    const { data: blocked, error: blockedError } = await client.from("capacity_suppressions").select("supporter_id").eq("organization_id", input.organizationId).eq("supporter_id", input.supporterId).eq("suppression_type", "do_not_enrich").maybeSingle();
    if (blockedError) throw blockedError;
    if (blocked) return Response.json({ error: "This contact is marked do not enrich." }, { status: 409 });

    const { data: job, error: jobError } = await client.from("capacity_enrichment_jobs").insert({
      organization_id: input.organizationId,
      requested_by: access.user.userId,
      job_type: "free_refresh",
      status: "processing",
      requested_count: 1,
      started_at: new Date().toISOString(),
    }).select("id").single();
    if (jobError) throw jobError;

    try {
      await client.from("capacity_facts").delete().eq("organization_id", input.organizationId).eq("supporter_id", input.supporterId).in("source_type", ["gather", "irs_soi", "irs_990"]);
      await client.from("capacity_identity_matches").delete().eq("organization_id", input.organizationId).eq("supporter_id", input.supporterId).eq("source_type", "irs_990");

      const facts: Array<Record<string, unknown>> = [];
      const profileFacts: CapacityFactInput[] = [];
      const now = new Date();
      facts.push({
        organization_id: input.organizationId,
        supporter_id: input.supporterId,
        fact_type: "giving_history",
        value: { activityCount: supporter.supporter_activities.length },
        display_label: `${supporter.supporter_activities.length} confirmed Gather and imported activities`,
        source_type: "gather",
        source_name: "Gather CRM",
        confidence: "high",
        observed_at: now.toISOString(),
        review_status: "verified",
      });

      const zip = mailingZip(supporter.mailing_address);
      if (zip) {
        const { data: zipData, error: zipError } = await client.from("capacity_zip_statistics").select("*").eq("zip_code", zip).order("tax_year", { ascending: false }).limit(1).maybeSingle();
        if (zipError) throw zipError;
        if (zipData?.national_income_percentile !== null && zipData?.national_income_percentile !== undefined) {
          const value = { percentile: zipData.national_income_percentile, zipCode: zip, taxYear: zipData.tax_year, context: "aggregate_neighborhood" };
          facts.push({ organization_id: input.organizationId, supporter_id: input.supporterId, fact_type: "zip_income_percentile", value, display_label: `ZIP ${zip} is in the ${zipData.national_income_percentile}th national income percentile`, source_type: "irs_soi", source_name: "IRS SOI ZIP Code Data", source_version: zipData.source_version, source_url: zipData.source_url, confidence: "high", observed_at: now.toISOString(), expires_at: new Date(now.getTime() + 370 * 86_400_000).toISOString(), review_status: "verified" });
          profileFacts.push({ factType: "zip_income_percentile", value, confidence: "high", reviewStatus: "verified" });
        }
      }

      const normalizedName = normalizeCapacityName(supporter.full_name);
      const state = stateFromAddress(supporter.mailing_address);
      if (normalizedName) {
        const { data: leaders, error: leadersError } = await client.from("capacity_nonprofit_leaders").select("*").eq("normalized_person_name", normalizedName).order("tax_year", { ascending: false }).limit(20);
        if (leadersError) throw leadersError;
        const distinctiveName = normalizedName.split(" ").join("").length >= 14;
        for (const leader of leaders || []) {
          const match = leadershipMatchConfidence({ contactName: supporter.full_name, contactState: state, candidateName: leader.person_name, candidateState: leader.state, distinctiveName });
          if (match.score < 0.58) continue;
          const reviewStatus = match.score >= 0.9 ? "verified" : "candidate";
          const { error: matchError } = await client.from("capacity_identity_matches").upsert({
            organization_id: input.organizationId,
            supporter_id: input.supporterId,
            source_type: "irs_990",
            source_record_id: leader.id,
            candidate_summary: { organizationName: leader.organization_name, title: leader.title, taxYear: leader.tax_year, state: leader.state },
            confidence_score: match.score,
            match_reasons: match.reasons,
            review_status: reviewStatus,
          }, { onConflict: "organization_id,supporter_id,source_type,source_record_id" });
          if (matchError) throw matchError;
          const value = { organizationName: leader.organization_name, title: leader.title, taxYear: leader.tax_year };
          facts.push({ organization_id: input.organizationId, supporter_id: input.supporterId, fact_type: "nonprofit_leadership", value, display_label: `${reviewStatus === "verified" ? "Verified" : "Possible"} ${leader.title || "leadership"} connection with ${leader.organization_name}`, source_type: "irs_990", source_name: "IRS Form 990", source_version: String(leader.tax_year), source_url: leader.source_url, confidence: match.score >= 0.9 ? "high" : "medium", observed_at: now.toISOString(), review_status: reviewStatus });
          profileFacts.push({ factType: "nonprofit_leadership", value, confidence: match.score >= 0.9 ? "high" : "medium", reviewStatus });
        }
      }

      if (facts.length) {
        const { error: factError } = await client.from("capacity_facts").insert(facts);
        if (factError) throw factError;
      }
      const profile = buildCapacityProfile(supporter.supporter_activities, profileFacts, now);
      const { data: savedProfile, error: profileError } = await client.from("capacity_profiles").upsert({
        organization_id: input.organizationId,
        supporter_id: input.supporterId,
        affinity_tier: profile.affinityTier,
        capacity_tier: profile.capacityTier,
        recommended_segment: profile.recommendedSegment,
        confidence: profile.confidence,
        affinity_score: profile.affinityScore,
        capacity_score: profile.capacityScore,
        summary: profile.summary,
        last_free_refresh_at: now.toISOString(),
        next_refresh_at: new Date(now.getTime() + 365 * 86_400_000).toISOString(),
      }, { onConflict: "organization_id,supporter_id" }).select("*").single();
      if (profileError) throw profileError;
      await client.from("capacity_enrichment_jobs").update({ status: "completed", processed_count: 1, matched_count: profileFacts.length ? 1 : 0, completed_at: new Date().toISOString() }).eq("id", job.id);
      return Response.json({ profile: savedProfile, factsCreated: facts.length });
    } catch (error) {
      await client.from("capacity_enrichment_jobs").update({ status: "failed", error_summary: error instanceof Error ? error.message.slice(0, 1000) : "Free enrichment failed.", completed_at: new Date().toISOString() }).eq("id", job.id);
      throw error;
    }
  } catch (error) {
    console.error("Unable to update capacity insights:", error);
    if (setupError(error)) return Response.json({ error: "Donor Capacity Insights database setup is required.", setupRequired: true }, { status: 503 });
    return Response.json({ error: error instanceof Error ? error.message : "Unable to update Donor Capacity Insights." }, { status: 500 });
  }
}
