# Live tables (syncing responses to third parties)

## Decision
One-way sync of the responses table using **pull + webhooks**: we expose an authenticated API and push signed notifications. We hold no third-party credentials. The customer's tool, or Zapier, holds our API key.

## What we build
1. **API keys** per organization: create and revoke.
2. **Read API**: list surveys, the survey's fields (column labels), submitted responses (pages, plus "submitted since"), and "deleted since". See Response format.
3. **Webhook subscriptions**: subscribe/unsubscribe, and a signed POST on submit and on delete. Delivery is in-process with retries for about 30 seconds (1s, 5s, 25s), lost on restart. A receiver that misses one catches up from the API (`since`/`after`). Later: deliver through the jobs queue, so retries last longer and survive restarts.
4. **Zapier app**: our API key as the login, and a "New response" trigger using REST hooks (Zapier subscribes a URL; we POST to it on submit).

## What it covers
| Destination | How |
|---|---|
| Zapier, Make, n8n | Webhook trigger plus API |
| Sheets, Airtable, DBs, … | Through Zapier's existing apps |
| Databricks | A scheduled Databricks job pulls from the API and merges into a Delta table. Or a Zap runs a SQL statement per response (check the Zapier Databricks actions). |
| Fivetran / Airbyte | Custom connector over the API |

## Not covered
Instant writes into passive stores (Postgres, BigQuery, …) without Zapier. If needed later, add direct push, one adapter per destination: test connection, create/extend table, insert or update by response id.

## Registering with integrations
Not required. Every tool can use our API and webhooks through its generic webhook/HTTP features ("Webhooks by Zapier" needs a paid plan, Make webhooks, n8n Webhook/HTTP nodes). Databricks, Fivetran and scripts just call the API.
- **Zapier / Make**: a private app needs no review and can be shared by invite link. A public directory listing goes through their review.
- **n8n**: a dedicated node is optional (published as an npm package).

Rollout: API + webhooks → private Zapier app → publish if there's demand.

## API key security
- Store only a hash. Show the key once at creation.
- Read-only, scoped to one organization (optionally to chosen surveys).
- Revocable, with "last used" shown.
- HTTPS only, rate limited.
- Recognizable prefix (`qlarr_…`) so secret scanners catch leaked keys.
- Webhook POSTs signed with HMAC so receivers can verify them.
- Later: OAuth for Zapier ("Connect Qlarr" instead of pasting a key).

## Response format
Two endpoints, two kinds of label:
- **Responses** (`GET /surveys/:id/responses`, and the same payload in webhooks) carry the answers, with answer labels in `text`.
- **Fields** (`GET /surveys/:id/fields`) carry the column labels: the text-values export's header per code, as `[{code, label, type}]`. Used once at setup, for Zapier's mapping screen or Databricks column names and views. It replaces a full design endpoint and doesn't expose survey logic.

```json
// responses
{ "id": "…", "index": 12, "startDate": "…", "submitDate": "…", "receivedAt": "…",
  "lang": "en", "disqualified": false,
  "values": { "Q1.value": "A2", "Q2.value": ["A1", "A3"], "Q2.order": 3 },
  "text":   { "Q1.value": "Very satisfied", "Q2.value": "Red, Blue" } }
// fields
[ { "code": "Q1.value", "label": "Q1 How satisfied are you?", "type": "enum" },
  { "code": "Q2.value", "label": "Q2 Favourite colours", "type": "list" } ]
```

Each response is sent as metadata (id, index, start/submit/received dates, language, disqualified) plus two maps keyed by **code** (`Q1.value`). Both are the export's own rows (one shared builder), so the API and a downloaded export always agree:
- `values`: the "DB values" export: every schema column (`.value`, `.order`, …) as stored.
- `text`: the "text values" export: the `.value` answers as readable text ("Very satisfied") in the survey's default language.

Both maps are JSON objects with one level of keys, so Zapier, Make and n8n expose each key as its own mappable field.
- `values` is lossless: values stay as stored, including arrays (multi-choice) and objects (file uploads).
- `text` is fully flat: every value is a plain string, ready for a sheet cell. Multi-choice becomes "Red, Blue", a file upload its file name, and an empty answer "".

Keys are always codes, never labels. Labels change when a question is reworded (breaking Zaps and creating new columns), can collide, and get long. Readable column names come from the fields endpoint.

Labels are fixed at the time of sending, so if a question is reworded later, earlier rows keep the old text.

Calculated fields are left out: Compute fills them in later, and editing the calculations recomputes them, so they don't fit rows sent once at submit. Later, if needed: a `response.updated` event after Compute, and a "changed since" pull.

## Events
Completed responses can't be edited, so each row is written once.
- **Submitted**: webhook event, and the row appears in the API's "submitted since" list. "Since" is by `receivedAt`, when the server saw the submit, not `submitDate`: an offline response keeps the device's submit date, which can be days before its upload, and would slip behind a pull client's cursor. To resume, a client passes its last row's `receivedAt` as `since` and its `id` as `after`, so rows sharing one `receivedAt` are paged through, not repeated. `since` is ISO 8601; its offset is applied, and a time without one is read as UTC.
- **Deleted**: webhook event, and we keep a record of deleted response ids so pull clients can fetch "deleted since" and remove those rows on their side.

## Cloud (multi-tenant) notes
The cloud build picks the tenant from the JWT claim or from the survey id, which is registered in the master schema. There are no per-tenant hostnames.
- **Tables:** `api_keys`, `webhook_subscriptions` and `deleted_responses` all live in the tenant schema. Nothing new goes in master.
- **Finding the tenant from a key:** survey-id resolution can't cover `GET /me`, `GET /surveys` or `DELETE /webhooks/:id`, so the key carries the tenant: `qlarr_<tenantId>_<secret>`. The guard reads the tenant, switches to that schema, then checks the hash there. A forged tenant id only causes a failed lookup in another tenant's schema; the secret is what's verified.
- **Webhook delivery** already runs in the tenant's context, since it's triggered by that tenant's submits and deletes.
- **Open source:** the tenant part is empty or fixed, and the guard skips the schema switch.
