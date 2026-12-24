import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

test('erasure migration handles renamed or absent profile Auth foreign keys', async () => {
  const sql = readFileSync('supabase/migrations/20261224160000_customer_account_erasure.sql', 'utf8')
  const start = sql.indexOf('do $$')
  const block = sql.slice(start, sql.indexOf('end $$;', start) + 'end $$;'.length)
  const db = new PGlite()
  try {
    await db.exec(`create schema auth; create table auth.users(id uuid primary key);
      create table public.profiles(id uuid primary key constraint legacy_auth_fk references auth.users(id),
        reviewer_id uuid references auth.users(id));`)
    await db.exec(block)
    const count = async () => (await db.query("select count(*)::int as n from pg_constraint where conrelid='public.profiles'::regclass and contype='f'")).rows[0].n
    assert.equal(await count(), 1)
    await db.exec(block)
    assert.equal(await count(), 1)
  } finally { await db.close() }
})
