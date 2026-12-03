-- Ticket 3: each tenant's latest stored snapshot. Ticket 7 replaces this view
-- so an APPROVED override is shown in its place, with both kept (DATABASE.md).
-- Quarters are 'YYYY-Qn', so text order is time order.
CREATE VIEW current_flags AS
SELECT DISTINCT ON (s.tenant_id)
  s.tenant_id,
  s.quarter,
  s.id AS flag_snapshot_id,
  s.flag AS engine_flag,
  s.flag AS display_flag,
  s.pchi_sen,
  s.quarters_over_limit
FROM flag_snapshots s
ORDER BY s.tenant_id, s.quarter DESC;
--> statement-breakpoint
-- Agency data, sync runs and snapshots are never edited: the app may only add and read.
GRANT INSERT, SELECT ON quarter_inputs, sync_runs, flag_snapshots TO sprn_app;
--> statement-breakpoint
GRANT SELECT ON current_flags TO sprn_app;
