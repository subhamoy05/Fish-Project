-- Non-destructive migration to add optional structured address & receiver fields
ALTER TABLE IF EXISTS public.customer_addresses
  ADD COLUMN IF NOT EXISTS floor text,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS state text,
  ADD COLUMN IF NOT EXISTS receiver_name text,
  ADD COLUMN IF NOT EXISTS receiver_phone text;
