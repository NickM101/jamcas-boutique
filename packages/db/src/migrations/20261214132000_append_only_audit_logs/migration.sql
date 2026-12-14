-- audit_logs is an append-only administrative trail (A-009): corrections are
-- recorded as new rows, never by editing or deleting history.
CREATE FUNCTION "prevent_audit_log_mutation"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'audit_logs is append-only; record a new entry instead';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "audit_logs_append_only"
	BEFORE UPDATE OR DELETE ON "audit_logs"
	FOR EACH ROW EXECUTE FUNCTION "prevent_audit_log_mutation"();
