-- Preserve existing records. If duplicates exist, this migration fails so an
-- administrator can review them before applying the index.
create unique index if not exists delivery_partners_invite_email_unique
  on public.delivery_partners (lower(btrim(invite_email)))
  where invite_email is not null and btrim(invite_email) <> '';
