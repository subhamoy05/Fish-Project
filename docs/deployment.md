# Deployment

1. Configure an isolated Supabase project and review its migration history and policies.
2. Set the public Supabase URL and publishable key in the hosting environment. Keep the service role key and any provider credentials server-side.
3. Configure Auth redirect URLs for the deployed domain and provision the initial administrator securely.
4. Run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` in CI.
5. Deploy over HTTPS. Verify catalogue, sign-in, role restrictions, delivery validation and checkout in staging.
6. Configure monitoring, backups, restore and rollback procedures before launch. Verify payment webhooks and retries if a payment provider is enabled.
