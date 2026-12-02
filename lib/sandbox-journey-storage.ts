import { database } from "@/lib/nonprofits";

export async function ensureJourneyTables() {
  await database().batch([
    database().prepare(`CREATE TABLE IF NOT EXISTS sandbox_journey_runs (
      id TEXT PRIMARY KEY NOT NULL,
      role TEXT NOT NULL,
      started_by TEXT NOT NULL,
      started_by_email TEXT NOT NULL DEFAULT '',
      implementation_version TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'In Progress',
      started_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      completed_at INTEGER
    )`),
    database().prepare(`CREATE TABLE IF NOT EXISTS sandbox_journey_results (
      id TEXT PRIMARY KEY NOT NULL,
      run_id TEXT NOT NULL,
      step_id TEXT NOT NULL,
      status TEXT NOT NULL,
      comments TEXT NOT NULL DEFAULT '',
      recorded_by TEXT NOT NULL,
      recorded_by_email TEXT NOT NULL DEFAULT '',
      tested_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (run_id) REFERENCES sandbox_journey_runs(id) ON DELETE CASCADE
    )`),
    database().prepare(`CREATE TABLE IF NOT EXISTS sandbox_journey_issue_links (
      issue_id TEXT PRIMARY KEY NOT NULL,
      run_id TEXT NOT NULL,
      step_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (issue_id) REFERENCES sandbox_issues(id) ON DELETE CASCADE,
      FOREIGN KEY (run_id) REFERENCES sandbox_journey_runs(id) ON DELETE CASCADE
    )`),
    database().prepare("CREATE INDEX IF NOT EXISTS idx_sandbox_journey_runs_role_time ON sandbox_journey_runs(role, updated_at DESC)"),
    database().prepare("CREATE INDEX IF NOT EXISTS idx_sandbox_journey_results_run_step_time ON sandbox_journey_results(run_id, step_id, tested_at DESC)"),
    database().prepare("CREATE INDEX IF NOT EXISTS idx_sandbox_journey_issue_links_run_step ON sandbox_journey_issue_links(run_id, step_id)"),
  ]);
}
