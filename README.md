# TazaMachh

Fresh fish ordering and morning delivery storefront with customer, admin, and delivery operations. Built with Next.js, TypeScript, and Supabase.

## Local development

Install a supported Node.js release and run `npm ci`. Configure `.env.local` with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and the server-only `SUPABASE_SERVICE_ROLE_KEY`. Never commit credentials.

Run `npm run dev` and open the URL printed by Next.js. Customers can browse `/shop`, view orders at `/orders`, and manage their account at `/account`. Staff use `/admin` and delivery partners use `/delivery`.

## Verification

Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.

## Operations

- [Database setup and schema](docs/database.md)
- [Deployment](docs/deployment.md)
- [Security and outstanding blockers](docs/security.md)

Database migrations live in `supabase/migrations`. Review them against the target environment before applying them.
