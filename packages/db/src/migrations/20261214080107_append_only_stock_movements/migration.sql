-- stock_movements is an append-only audit trail: corrections are recorded as
-- new compensating movements, never by editing or deleting history.
CREATE FUNCTION "prevent_stock_movement_mutation"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'stock_movements is append-only; record a compensating movement instead';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "stock_movements_append_only"
	BEFORE UPDATE OR DELETE ON "stock_movements"
	FOR EACH ROW EXECUTE FUNCTION "prevent_stock_movement_mutation"();
