-- sale_status_history is an append-only audit trail: corrections are recorded
-- as new compensating rows, never by editing or deleting history.
CREATE FUNCTION "prevent_sale_status_history_mutation"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'sale_status_history is append-only; record a compensating row instead';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "sale_status_history_append_only"
	BEFORE UPDATE OR DELETE ON "sale_status_history"
	FOR EACH ROW EXECUTE FUNCTION "prevent_sale_status_history_mutation"();
