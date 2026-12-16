export const MODULE_STATUSES = [
  "Planned",
  "In progress",
  "Testing",
  "Needs review",
  "Approved",
  "Completed",
  "Blocked",
] as const;

export const MODULE_PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;
export const APPROVAL_STATES = ["Draft", "Pending", "Approved", "Rejected"] as const;
export const RISK_LEVELS = ["Low", "Medium", "High", "Critical"] as const;
export const TASK_WEIGHTS = [1, 2, 3, 5, 8] as const;

export const MODULE_READINESS_AREAS = [
  { key: "screen", label: "Screen", description: "The organizer, bidder, or administrator interface exists and matches the approved workflow." },
  { key: "database", label: "Database tables", description: "Required tables, constraints, indexes, and forward-only migrations exist." },
  { key: "api", label: "Server/API logic", description: "Server actions, API routes, validation, and business rules are connected." },
  { key: "auth", label: "Authentication & permissions", description: "Role, organization, and record-level access are enforced on the server." },
  { key: "providers", label: "External providers", description: "Required third-party services are integrated, isolated by environment, and replaceable." },
  { key: "errors", label: "Error handling", description: "Failures are safe, actionable, observable, and understandable to the user." },
  { key: "mobile", label: "Mobile behavior", description: "The complete workflow is usable at supported mobile sizes and input modes." },
  { key: "tests", label: "Automated testing", description: "Relevant unit, integration, or browser tests pass with recorded evidence." },
  { key: "sandbox", label: "Sandbox verification", description: "The real workflow has been exercised in the isolated Gather sandbox." },
  { key: "production", label: "Production verification", description: "The deployed workflow has been safely verified on the production environment." },
] as const;

export const MODULE_READINESS_STATUSES = [
  "Not started",
  "In progress",
  "Implemented",
  "Verified",
  "Blocked",
  "Not applicable",
] as const;

export type ModuleReadinessArea = typeof MODULE_READINESS_AREAS[number]["key"];
export type ModuleReadinessStatus = typeof MODULE_READINESS_STATUSES[number];

const READINESS_COMPLETION: Record<ModuleReadinessStatus, number> = {
  "Not started": 0,
  "In progress": 0.35,
  Implemented: 0.7,
  Verified: 1,
  Blocked: 0,
  "Not applicable": 1,
};

export function calculateModuleReadiness(rows: Array<{ area: string; status: string }>) {
  const byArea = new Map(rows.map((row) => [row.area, row.status]));
  const total = MODULE_READINESS_AREAS.reduce((sum, area) => {
    const status = byArea.get(area.key) as ModuleReadinessStatus | undefined;
    return sum + (status ? READINESS_COMPLETION[status] : 0);
  }, 0);
  return Math.round((total / MODULE_READINESS_AREAS.length) * 100);
}

// Administrator-created records use UUIDs, while forward-only migrations use
// readable stable IDs such as `module-auction-bidding`. Both are intentional
// database identifiers and must remain addressable through the planner API.
export const PLANNER_RECORD_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;

export function isPlannerRecordId(value: string) {
  return value.length <= 200 && PLANNER_RECORD_ID_PATTERN.test(value);
}

export const PROGRESS_STAGES = {
  "Not started": 0,
  "Requirements approved": 0.15,
  "Implementation complete": 0.55,
  "Tests passed": 0.75,
  "Sandbox verified": 0.9,
  "Production verified": 1,
} as const;

export type ProgressStage = keyof typeof PROGRESS_STAGES;

export type PlannerTaskScore = {
  id: string;
  weight: number;
  stage: ProgressStage;
  requirementsEvidence?: string | null;
  implementationEvidence?: string | null;
  testsEvidence?: string | null;
  sandboxEvidence?: string | null;
  productionEvidence?: string | null;
};

const evidenceForStage: Record<ProgressStage, keyof PlannerTaskScore | null> = {
  "Not started": null,
  "Requirements approved": "requirementsEvidence",
  "Implementation complete": "implementationEvidence",
  "Tests passed": "testsEvidence",
  "Sandbox verified": "sandboxEvidence",
  "Production verified": "productionEvidence",
};

export function verifiedTaskCompletion(task: PlannerTaskScore) {
  const stages = Object.keys(PROGRESS_STAGES) as ProgressStage[];
  const requestedIndex = stages.indexOf(task.stage);
  let verified: ProgressStage = "Not started";
  for (let index = 1; index <= requestedIndex; index++) {
    const stage = stages[index];
    const evidenceField = evidenceForStage[stage];
    if (!evidenceField || !String(task[evidenceField] || "").trim()) break;
    verified = stage;
  }
  return { stage: verified, completion: PROGRESS_STAGES[verified] };
}

export function calculateProjectProgress(tasks: PlannerTaskScore[]) {
  const totalPoints = tasks.reduce((sum, task) => sum + Math.max(0, task.weight), 0);
  const verifiedPoints = tasks.reduce((sum, task) => {
    const { completion } = verifiedTaskCompletion(task);
    return sum + Math.max(0, task.weight) * completion;
  }, 0);
  return {
    totalPoints,
    verifiedPoints,
    percentage: totalPoints ? Math.round((verifiedPoints / totalPoints) * 10_000) / 100 : 0,
  };
}

export function wouldCreateDependencyCycle(
  moduleId: string,
  dependencyIds: string[],
  existing: Array<{ moduleId: string; dependsOnModuleId: string }>,
) {
  if (dependencyIds.includes(moduleId)) return true;
  const graph = new Map<string, Set<string>>();
  for (const edge of existing.filter((edge) => edge.moduleId !== moduleId)) {
    if (!graph.has(edge.moduleId)) graph.set(edge.moduleId, new Set());
    graph.get(edge.moduleId)!.add(edge.dependsOnModuleId);
  }
  graph.set(moduleId, new Set(dependencyIds));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (node: string): boolean => {
    if (visiting.has(node)) return true;
    if (visited.has(node)) return false;
    visiting.add(node);
    for (const next of graph.get(node) || []) if (visit(next)) return true;
    visiting.delete(node);
    visited.add(node);
    return false;
  };
  return [...graph.keys()].some(visit);
}

type BriefModule = {
  id: string;
  moduleCode: string;
  name: string;
  purpose: string;
  functionalRequirements: string;
  acceptanceCriteria: string;
  status: string;
  approvalState: string;
  dependencies: Array<{ moduleCode: string; name: string }>;
  features: Array<{
    name: string;
    description: string;
    functionalSpecification: string;
    acceptanceCriteria: string;
    approvalState: string;
    archivedAt?: number | null;
  }>;
  blockers?: string[];
};

export function implementationBrief(module: BriefModule) {
  const approvedFeatures = module.features.filter(
    (feature) => feature.approvalState === "Approved" && !feature.archivedAt,
  );
  return [
    `GATHER IMPLEMENTATION BRIEF — ${module.name}`,
    `Module: ${module.moduleCode} (${module.id})`,
    `Status: ${module.status}`,
    `Approval: ${module.approvalState}`,
    "",
    "PURPOSE",
    module.purpose || "No approved purpose recorded.",
    "",
    "APPROVED REQUIREMENTS",
    module.approvalState === "Approved"
      ? module.functionalRequirements || "No approved requirements recorded."
      : "No approved module baseline. Draft and proposed content is excluded.",
    "",
    "APPROVED FEATURES",
    approvedFeatures.length
      ? approvedFeatures.map((feature) => `- ${feature.name}: ${feature.functionalSpecification || feature.description}`).join("\n")
      : "- No approved features recorded.",
    "",
    "ACCEPTANCE CRITERIA",
    module.approvalState === "Approved"
      ? module.acceptanceCriteria || "No approved acceptance criteria recorded."
      : "No approved acceptance criteria recorded.",
    "",
    "DEPENDENCIES",
    module.dependencies.length
      ? module.dependencies.map((dependency) => `- ${dependency.moduleCode}: ${dependency.name}`).join("\n")
      : "- None recorded.",
    "",
    "KNOWN BLOCKERS",
    module.blockers?.length ? module.blockers.map((blocker) => `- ${blocker}`).join("\n") : "- None recorded.",
    "",
    "Only approved records above are authoritative. Pending proposals are intentionally excluded.",
  ].join("\n");
}
