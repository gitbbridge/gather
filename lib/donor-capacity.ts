export type CapacityActivity = {
  activity_type: string;
  amount_cents: number | null;
  occurred_at: string;
  metadata?: Record<string, unknown> | null;
};

export type CapacityFactInput = {
  factType: "zip_income_percentile" | "nonprofit_leadership" | "homeownership" | "property_value_band" | "professional_role" | "company_size";
  confidence: "low" | "medium" | "high";
  value: Record<string, unknown>;
  reviewStatus?: "candidate" | "verified" | "rejected";
};

export type CapacityProfile = {
  affinityTier: "unknown" | "emerging" | "engaged" | "strong";
  capacityTier: "limited_data" | "emerging" | "established" | "major_gift_prospect";
  recommendedSegment: "build_relationship" | "cultivate" | "steward" | "leadership_outreach";
  confidence: "low" | "medium" | "high";
  affinityScore: number;
  capacityScore: number;
  summary: string;
};

const givingTypes = new Set(["payment_completed", "historical_contribution"]);
const participationTypes = new Set(["auction_registration", "bid_placed", "item_won", "ticket_purchased", "event_attended"]);

const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));

export function normalizeCapacityName(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(jr|sr|ii|iii|iv|dr|mr|mrs|ms)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function mailingZip(address: Record<string, unknown> | null | undefined) {
  if (!address) return null;
  const candidate = [address.zip, address.zipCode, address.postalCode, address.postal_code]
    .find((value) => typeof value === "string" || typeof value === "number");
  const match = String(candidate || "").match(/\b(\d{5})(?:-\d{4})?\b/);
  return match?.[1] || null;
}

export function leadershipMatchConfidence(input: {
  contactName: string;
  contactState?: string | null;
  candidateName: string;
  candidateState?: string | null;
  distinctiveName?: boolean;
}) {
  if (!normalizeCapacityName(input.contactName) || normalizeCapacityName(input.contactName) !== normalizeCapacityName(input.candidateName)) {
    return { score: 0, reasons: [] as string[] };
  }
  let score = 0.58;
  const reasons = ["Exact normalized name"];
  if (input.contactState && input.candidateState && input.contactState.toUpperCase() === input.candidateState.toUpperCase()) {
    score += 0.24;
    reasons.push("State matches");
  }
  if (input.distinctiveName) {
    score += 0.12;
    reasons.push("Distinctive name");
  }
  return { score: Math.min(0.99, Number(score.toFixed(2))), reasons };
}

export function internalAffinity(activities: CapacityActivity[], now = new Date()) {
  const gifts = activities.filter((activity) => givingTypes.has(activity.activity_type));
  const totalCents = gifts.reduce((sum, activity) => sum + Number(activity.amount_cents || 0), 0);
  const largestGiftCents = gifts.reduce((largest, activity) => Math.max(largest, Number(activity.amount_cents || 0)), 0);
  const participationCount = activities.filter((activity) => participationTypes.has(activity.activity_type)).length;
  const latest = [...activities].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))[0];
  const ageDays = latest ? Math.max(0, (now.getTime() - Date.parse(latest.occurred_at)) / 86_400_000) : Number.POSITIVE_INFINITY;

  let score = 0;
  if (totalCents >= 500_000) score += 35;
  else if (totalCents >= 100_000) score += 25;
  else if (totalCents > 0) score += 15;
  if (largestGiftCents >= 250_000) score += 20;
  else if (largestGiftCents >= 50_000) score += 12;
  else if (largestGiftCents > 0) score += 6;
  score += Math.min(25, participationCount * 4);
  if (ageDays <= 90) score += 20;
  else if (ageDays <= 365) score += 12;
  else if (ageDays <= 730) score += 5;

  return { score: clamp(score), totalCents, largestGiftCents, participationCount, lastActivityAt: latest?.occurred_at || null };
}

export function buildCapacityProfile(activities: CapacityActivity[], facts: CapacityFactInput[], now = new Date()): CapacityProfile {
  const affinity = internalAffinity(activities, now);
  let capacityScore = 0;
  let evidenceCount = 0;
  let highConfidenceCount = 0;

  for (const fact of facts) {
    if (fact.reviewStatus === "rejected") continue;
    const confidenceWeight = fact.confidence === "high" ? 1 : fact.confidence === "medium" ? 0.7 : 0.35;
    if (fact.reviewStatus === "candidate") capacityScore += 3 * confidenceWeight;
    else if (fact.factType === "zip_income_percentile") {
      const percentile = Number(fact.value.percentile || 0);
      capacityScore += (percentile >= 95 ? 25 : percentile >= 80 ? 17 : percentile >= 60 ? 8 : 2) * confidenceWeight;
    } else if (fact.factType === "nonprofit_leadership") capacityScore += 25 * confidenceWeight;
    else if (fact.factType === "homeownership") capacityScore += 10 * confidenceWeight;
    else if (fact.factType === "property_value_band") {
      const upper = Number(fact.value.upperDollars || 0);
      capacityScore += (upper >= 2_000_000 ? 35 : upper >= 1_000_000 ? 28 : upper >= 500_000 ? 18 : 8) * confidenceWeight;
    } else if (fact.factType === "professional_role") capacityScore += 20 * confidenceWeight;
    else if (fact.factType === "company_size") capacityScore += 10 * confidenceWeight;
    evidenceCount++;
    if (fact.confidence === "high") highConfidenceCount++;
  }

  capacityScore = clamp(capacityScore);
  const affinityTier = affinity.score >= 70 ? "strong" : affinity.score >= 40 ? "engaged" : affinity.score > 0 ? "emerging" : "unknown";
  const capacityTier = capacityScore >= 70 ? "major_gift_prospect" : capacityScore >= 45 ? "established" : capacityScore >= 20 ? "emerging" : "limited_data";
  const recommendedSegment = capacityScore >= 45 && affinity.score >= 40
    ? "leadership_outreach"
    : capacityScore >= 45
      ? "cultivate"
      : affinity.score >= 40
        ? "steward"
        : "build_relationship";
  const confidence = evidenceCount >= 3 && highConfidenceCount >= 2 ? "high" : evidenceCount >= 2 || highConfidenceCount >= 1 ? "medium" : "low";
  const summary = evidenceCount
    ? `${capacityTier.replaceAll("_", " ")} capacity indicators with ${affinityTier} nonprofit affinity. Based on ${evidenceCount} explainable signal${evidenceCount === 1 ? "" : "s"}.`
    : `${affinityTier} nonprofit affinity. Additional capacity information is not yet available.`;

  return { affinityTier, capacityTier, recommendedSegment, confidence, affinityScore: affinity.score, capacityScore, summary };
}

export function safeBrewCampaignBrief(input: {
  segment: CapacityProfile["recommendedSegment"];
  organizationName: string;
  campaignName: string;
  interests?: string[];
}) {
  const strategy = {
    leadership_outreach: { goal: "Invite a deeper leadership role, sponsorship, table purchase, or premium-item participation.", tone: "Personal, appreciative, confident", ask: "Use an organizer-approved leadership ask range." },
    cultivate: { goal: "Build familiarity and invite a low-pressure first step toward the campaign.", tone: "Warm, mission-led, welcoming", ask: "Do not lead with a large financial request." },
    steward: { goal: "Thank the supporter and invite continued involvement based on their confirmed relationship.", tone: "Grateful, specific, relationship-centered", ask: "Reference confirmed past participation only." },
    build_relationship: { goal: "Introduce the campaign and offer an accessible way to learn more or participate.", tone: "Inclusive, informative, low pressure", ask: "Use a broad invitation rather than a capacity-based request." },
  }[input.segment];
  return {
    audienceSegment: input.segment,
    organization: input.organizationName,
    campaign: input.campaignName,
    interests: (input.interests || []).slice(0, 10),
    ...strategy,
    prohibitedContent: [
      "Do not mention wealth, income, home value, property ownership, external research, or capacity classification.",
      "Do not invent prior support, personal facts, relationships, or interests.",
      "Do not use protected or sensitive personal characteristics.",
    ],
  };
}
