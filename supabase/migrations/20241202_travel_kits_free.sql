-- Travel kits are now free — no payment step.
-- The initial status is changed from 'pending_payment' to 'generating'
-- to reflect that kit generation begins immediately on survey submission.
-- Expand the check constraint to include 'generating'.

ALTER TABLE travel_kits DROP CONSTRAINT IF EXISTS travel_kits_status_check;
ALTER TABLE travel_kits
  ADD CONSTRAINT travel_kits_status_check
  CHECK (status IN ('pending_payment', 'generating', 'active', 'cancelled', 'failed'));

-- Note: 'pending_payment' is kept in the allowed list so existing rows
-- (before this migration) remain valid. New rows will use 'generating'.
