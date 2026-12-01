-- Sandbox-only metadata for the visual page annotation tool.
-- Apply only to the isolated Gather Sandbox D1 database.
CREATE TABLE IF NOT EXISTS sandbox_issue_annotations (
  issue_id TEXT PRIMARY KEY NOT NULL,
  selected_element_label TEXT NOT NULL,
  selected_element_tag TEXT NOT NULL,
  selected_element_selector TEXT NOT NULL,
  selected_element_text TEXT NOT NULL DEFAULT '',
  module TEXT NOT NULL,
  auction_id TEXT,
  viewport_width INTEGER NOT NULL,
  viewport_height INTEGER NOT NULL,
  element_bounds TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  browser_language TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  FOREIGN KEY (issue_id) REFERENCES sandbox_issues(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sandbox_issue_annotations_module
  ON sandbox_issue_annotations(module, created_at);

CREATE INDEX IF NOT EXISTS idx_sandbox_issue_annotations_auction
  ON sandbox_issue_annotations(auction_id, created_at);
