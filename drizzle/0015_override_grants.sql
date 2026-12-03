-- Ticket 6: the app adds and reads override requests; they are never edited.
-- Their decisions live on manager_alerts (UPDATE granted in ticket 7).
GRANT INSERT, SELECT ON overrides TO sprn_app;
