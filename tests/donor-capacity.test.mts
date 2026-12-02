import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCapacityProfile,
  leadershipMatchConfidence,
  mailingZip,
  normalizeCapacityName,
  safeBrewCampaignBrief,
} from "../lib/donor-capacity.ts";

test("normalizes identity fields conservatively", () => {
  assert.equal(normalizeCapacityName("Dr. María O'Neil, Jr."), "maria o neil");
  assert.equal(mailingZip({ postalCode: "80202-1234" }), "80202");
  assert.equal(mailingZip({ city: "Denver" }), null);
});

test("leadership matches require an exact normalized name and supporting evidence", () => {
  assert.deepEqual(leadershipMatchConfidence({ contactName: "Alex Morgan", candidateName: "Taylor Morgan", contactState: "CO", candidateState: "CO" }), { score: 0, reasons: [] });
  const candidate = leadershipMatchConfidence({ contactName: "Alexandra M. Morgan", candidateName: "Alexandra M Morgan", contactState: "CO", candidateState: "CO", distinctiveName: true });
  assert.equal(candidate.score, 0.94);
  assert.deepEqual(candidate.reasons, ["Exact normalized name", "State matches", "Distinctive name"]);
});

test("builds separate affinity and capacity recommendations", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const profile = buildCapacityProfile([
    { activity_type: "payment_completed", amount_cents: 300_000, occurred_at: "2026-11-01T12:00:00Z" },
    { activity_type: "item_won", amount_cents: 200_000, occurred_at: "2026-11-01T12:00:00Z" },
    { activity_type: "event_attended", amount_cents: null, occurred_at: "2026-10-01T12:00:00Z" },
  ], [
    { factType: "zip_income_percentile", confidence: "high", value: { percentile: 96 }, reviewStatus: "verified" },
    { factType: "nonprofit_leadership", confidence: "high", value: { organizationName: "Example Foundation" }, reviewStatus: "verified" },
    { factType: "homeownership", confidence: "medium", value: { homeowner: true }, reviewStatus: "verified" },
  ], now);
  assert.equal(profile.affinityTier, "strong");
  assert.equal(profile.capacityTier, "established");
  assert.equal(profile.recommendedSegment, "leadership_outreach");
  assert.equal(profile.confidence, "high");
});

test("Brew brief never includes raw capacity evidence", () => {
  const brief = safeBrewCampaignBrief({ segment: "leadership_outreach", organizationName: "Room Connections", campaignName: "Annual Gala", interests: ["travel"] });
  assert.equal(brief.audienceSegment, "leadership_outreach");
  assert.match(brief.prohibitedContent.join(" "), /Do not mention wealth, income, home value/i);
  assert.doesNotMatch(JSON.stringify(brief), /80202|\$1,000,000/);
});
