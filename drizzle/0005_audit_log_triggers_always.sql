-- Review fix (ticket 2): plain triggers do not fire when a session sets
-- session_replication_role = replica, which would let a privileged session
-- delete audit rows. ENABLE ALWAYS makes them fire in every mode.
ALTER TABLE audit_log ENABLE ALWAYS TRIGGER audit_log_no_update_delete;
--> statement-breakpoint
ALTER TABLE audit_log ENABLE ALWAYS TRIGGER audit_log_no_truncate;
