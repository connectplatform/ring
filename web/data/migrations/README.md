# Ring Platform — database migrations

**Fresh installs (clones):** apply **only** [`data/schema.sql`](../schema.sql) **v4.1.0** (flattened SSOT).

```bash
./install.sh setup-db --clone-name myclone --db-name ring_myclone --create-role
# or
./scripts/setup-clone-db.sh --db-name ring_myclone --db-user ring_user
```

Do **not** replay `data/migrations/*.sql` on an empty database — those files are historical increments already absorbed into `schema.sql`.

**Existing databases:** do not replay this directory and do not replay `schema.sql`. Use the release runner, which applies only expand-only upgrades and never `*.down.sql`:

```bash
python3 ring/scripts/ring-db-migrate.py apply --database-url "$DATABASE_URL" --kingdom /Users/insight/code/ringdom --slug ring-n9life-com --app-user n9life_user
python3 ring/scripts/ring-db-migrate.py verify --database-url "$DATABASE_URL" --kingdom /Users/insight/code/ringdom --slug ring-n9life-com --app-user n9life_user
python3 ring/scripts/ring-db-migrate.py inventory --kingdom /Users/insight/code/ringdom
```

Production rolls run that contract before changing the live image (`RING_SCHEMA_GATE=apply`). `RING_SCHEMA_GATE=verify` blocks a behind database without writing. `RING_SCHEMA_GATE=off` skips the gate.

Pack SQL stays in `ring-presets/<pack>/MIGRATIONS.json`. Clone-only SQL stays at clone root `ringdom-clones/<slug>/MIGRATIONS.json` (never under `web/data/migrations/MANIFEST.json`, which would shadow Layer 1). A pack or clone without `MIGRATIONS.json` has no extra tables.

Regenerate the fresh-install snapshot only from a disposable database. A migration error now stops the flatten:

```bash
./scripts/flatten-schema-from-migrations.sh
```

Legacy `001_email_crm_schema.sql` is skipped during flatten (depends on removed `global_users`; JSONB CRM lives in `009`/`010` and is in `schema.sql`).

## What each migration did (archive)

| File | Purpose |
|------|---------|
| `002_news_content_schema.sql` | `news`, `news_categories`, `news_likes` |
| `003_news_kingdom_upgrade.sql` | Kingdom news fields |
| `004_payment_transactions.sql` | PaymentConductor ledger |
| `005_refcodes_schema.sql` | Referral codes |
| `006` / `007` / `018` | Generative media ledgers |
| `008_*` | Inventory + process_runs |
| `009` / `010` | Email CRM JSONB |
| `011`–`043` | Moderation, FCM, analytics, wallets, NFT, project orders, wiki, file cabinet, peer games, … |
| `044`–`047` | Store carts, docs media, push subscriptions, phone login tokens |
| `048_news_jsonb_fts.sql` | JSONB FTS GIN (title+excerpt+content) + unique `data.wpPostId` |
| `058_email_crm_owner.sql` | Member AI CRM: `email_crm_channels` (encrypted mailbox creds), `mcp_access_keys` (hashed member keys), `email_crm_usage` (AI billing ledger), owner indexes on CRM tables |
| `059_store_categories.sql` | Admin-editable store categories: `store_categories` (slug, per-locale labels, sortOrder, active) plus `store_products` category index. Empty table falls back to ring-config `store.storeCategories` |
| `061_newsletter_subscriptions.sql` | Newsletter module: newsletter_lists (seeds weekly-news, monthly), newsletter_subscribers, newsletter_campaigns, newsletter_deliveries (idempotent campaign:channel:subscriber log). Gated by ring-config newsletter.enabled |
| `062_entity_page_analytics_index.sql` | Partial index on `analytics_events` for `entity_page_view` and `entity_contact_inquiry`, keyed by `data.payload.entityId` |
| `2026-06-13-notification_preferences.sql` | Notification preferences |

Operator runbooks: [EMAIL-CRM-OPS.md](./EMAIL-CRM-OPS.md), [RING-MAILER-OPS.md](./RING-MAILER-OPS.md).

## Docs

- Schema overview: [`../SCHEMA-README.md`](../SCHEMA-README.md)
- Public: `/docs/getting-started/migrations`
