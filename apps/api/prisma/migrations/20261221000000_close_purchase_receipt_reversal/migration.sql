BEGIN;

-- Preserve old receipt pairs and their FK maintenance; only new reversals close.
CREATE FUNCTION "reject_new_purchase_receipt_reversal"() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'purchase receipt reversals are no longer allowed';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "purchase_receipt_reversal_closed"
  BEFORE INSERT ON "purchase_receipt"
  FOR EACH ROW WHEN (NEW."reversal_of_id" IS NOT NULL)
  EXECUTE FUNCTION "reject_new_purchase_receipt_reversal"();

COMMIT;
