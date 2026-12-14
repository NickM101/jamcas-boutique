-- return_status_history is an append-only audit trail: corrections are
-- recorded as new compensating rows, never by editing or deleting history.
CREATE FUNCTION "prevent_return_status_history_mutation"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'return_status_history is append-only; record a compensating row instead';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "return_status_history_append_only"
	BEFORE UPDATE OR DELETE ON "return_status_history"
	FOR EACH ROW EXECUTE FUNCTION "prevent_return_status_history_mutation"();
