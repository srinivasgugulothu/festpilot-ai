-- FestPilot AI — PostgreSQL / Supabase Migration Schema
-- Supports isolated workspaces: 'historical' (immutable), 'sandbox' (editable), 'future' (simulated)

CREATE TABLE IF NOT EXISTS workspace_metadata (
  workspace_id TEXT PRIMARY KEY CHECK (workspace_id IN ('historical', 'sandbox', 'future')),
  label TEXT NOT NULL,
  description TEXT NOT NULL,
  is_readonly BOOLEAN NOT NULL DEFAULT FALSE,
  last_imported_at TEXT NOT NULL,
  data_anomalies_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS events (
  workspace_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  history_start TEXT NOT NULL,
  history_end TEXT NOT NULL,
  event_starts_at TEXT NOT NULL,
  event_ends_at TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  currency TEXT NOT NULL DEFAULT 'INR',
  fictional INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (workspace_id, event_name)
);

CREATE TABLE IF NOT EXISTS targets (
  workspace_id TEXT NOT NULL,
  effective_at TEXT NOT NULL,
  identified_external_people_goal INTEGER NOT NULL,
  registration_goal INTEGER NOT NULL,
  unique_external_visitors_goal INTEGER NOT NULL,
  marketing_budget_inr REAL NOT NULL,
  target_version TEXT NOT NULL,
  PRIMARY KEY (workspace_id, target_version)
);

CREATE TABLE IF NOT EXISTS campaigns (
  workspace_id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  campaign_name TEXT NOT NULL,
  channel TEXT NOT NULL,
  target_audience TEXT NOT NULL,
  objective TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  planned_start_at TEXT NOT NULL,
  planned_end_at TEXT NOT NULL,
  allocated_budget_inr REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  PRIMARY KEY (workspace_id, campaign_id)
);

CREATE TABLE IF NOT EXISTS daily_marketing (
  workspace_id TEXT NOT NULL,
  activity_id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  campaign_name TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  activity_date TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  reported_reach INTEGER NOT NULL DEFAULT 0,
  landing_page_sessions INTEGER NOT NULL DEFAULT 0,
  registration_starts INTEGER NOT NULL DEFAULT 0,
  marketing_spend_inr REAL NOT NULL DEFAULT 0,
  platform TEXT NOT NULL,
  PRIMARY KEY (workspace_id, activity_id)
);

CREATE TABLE IF NOT EXISTS people (
  workspace_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  person_name TEXT NOT NULL,
  person_type TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  first_touch_source TEXT NOT NULL,
  first_campaign_id TEXT,
  first_campaign_name TEXT,
  owner_id TEXT,
  owner_name TEXT,
  PRIMARY KEY (workspace_id, person_id)
);

CREATE TABLE IF NOT EXISTS interest_events (
  workspace_id TEXT NOT NULL,
  interaction_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  person_name TEXT NOT NULL,
  campaign_id TEXT,
  campaign_name TEXT,
  owner_id TEXT,
  owner_name TEXT,
  occurred_at TEXT NOT NULL,
  event_type TEXT NOT NULL,
  detail TEXT,
  PRIMARY KEY (workspace_id, interaction_id)
);

CREATE TABLE IF NOT EXISTS registrations (
  workspace_id TEXT NOT NULL,
  registration_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  person_name TEXT NOT NULL,
  campaign_id TEXT,
  campaign_name TEXT,
  owner_id TEXT,
  owner_name TEXT,
  registered_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, registration_id)
);

CREATE TABLE IF NOT EXISTS registration_history (
  workspace_id TEXT NOT NULL,
  history_id TEXT NOT NULL,
  registration_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  person_name TEXT NOT NULL,
  campaign_id TEXT,
  campaign_name TEXT,
  owner_id TEXT,
  owner_name TEXT,
  effective_at TEXT NOT NULL,
  status TEXT NOT NULL,
  PRIMARY KEY (workspace_id, history_id)
);

CREATE TABLE IF NOT EXISTS checkins (
  workspace_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  person_name TEXT NOT NULL,
  registration_id TEXT,
  campaign_id TEXT,
  campaign_name TEXT,
  owner_id TEXT,
  owner_name TEXT,
  occurred_at TEXT NOT NULL,
  result TEXT NOT NULL,
  verification TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (workspace_id, event_id)
);

CREATE TABLE IF NOT EXISTS experiments (
  workspace_id TEXT NOT NULL,
  experiment_id TEXT NOT NULL,
  title TEXT NOT NULL,
  campaign_id TEXT,
  hypothesis TEXT NOT NULL,
  control_group TEXT NOT NULL,
  treatment_group TEXT NOT NULL,
  sample_size_control INTEGER NOT NULL DEFAULT 0,
  sample_size_treatment INTEGER NOT NULL DEFAULT 0,
  control_conversion_pct REAL NOT NULL DEFAULT 0,
  treatment_conversion_pct REAL NOT NULL DEFAULT 0,
  leading_indicator TEXT NOT NULL,
  guardrail_metric TEXT NOT NULL,
  decision TEXT NOT NULL DEFAULT 'running',
  notes TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, experiment_id)
);

CREATE TABLE IF NOT EXISTS tasks (
  workspace_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  title TEXT NOT NULL,
  campaign_id TEXT,
  owner_name TEXT NOT NULL,
  deadline TEXT NOT NULL,
  budget_inr REAL NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'todo',
  kpi_target TEXT NOT NULL,
  rationale TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, task_id)
);

CREATE TABLE IF NOT EXISTS copilot_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  confirmation_token TEXT,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dm_ws_date ON daily_marketing(workspace_id, activity_date);
CREATE INDEX IF NOT EXISTS idx_people_ws_type ON people(workspace_id, person_type);
CREATE INDEX IF NOT EXISTS idx_reg_ws_person ON registrations(workspace_id, person_id);
CREATE INDEX IF NOT EXISTS idx_reghist_ws_reg ON registration_history(workspace_id, registration_id, effective_at);
CREATE INDEX IF NOT EXISTS idx_chk_ws_person ON checkins(workspace_id, person_id, occurred_at);
