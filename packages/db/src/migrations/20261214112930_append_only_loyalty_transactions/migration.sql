-- loyalty_transactions is an append-only ledger: corrections are recorded as
-- new compensating rows, never by editing or deleting history (L-003).
CREATE FUNCTION "prevent_loyalty_transaction_mutation"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'loyalty_transactions is append-only; record a compensating row instead';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "loyalty_transactions_append_only"
	BEFORE UPDATE OR DELETE ON "loyalty_transactions"
	FOR EACH ROW EXECUTE FUNCTION "prevent_loyalty_transaction_mutation"();
