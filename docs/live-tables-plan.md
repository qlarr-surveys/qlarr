# Live tables: implementation plan

See [live-tables.md](live-tables.md) for the design. A throwaway prototype of steps 1–4 exists (`backend/src/modules/live-tables/`, migration 8, the API keys page and the Webhooks card). `live-tables/test-receiver/` is a local tool for testing it end to end: it receives webhooks and calls the public API.

1. **API keys**
   - Table: hashed key, prefix, survey scope (null = all surveys), created by, last used.
   - Admin UI (super admin): create with a scope of all surveys or chosen ones (key shown once), list, revoke. Revoking removes the key's webhooks.
   - Auth guard that accepts an API key in place of a JWT on the public API.
   - Rate limit per key: 120 requests/minute.

2. **Read API** (read-only, API key auth, limited to the key's surveys; other surveys return 404)
   - `me` (key check), list surveys.
   - Fields: `[{code, label, type}]`, the question text per code (column labels).
   - Responses submitted since a date, in pages: metadata (id, index, dates, language), `values` (database values) and `text` (readable values), both keyed by code. See the design doc's Response format.
   - Response ids deleted since a date.

3. **Delete record**
   - On response delete, store the id, survey, and delete date.

4. **Webhooks**
   - Subscriptions table: survey, target URL, secret, events, and the API key that registered it (none for admin-added webhooks).
   - Registered from the public API (Zapier REST hooks) or added in the survey settings' Webhooks card. The card lists every webhook, shows who added it, and shows the signing secret once.
   - On submit and on delete, POST the HMAC-signed payload with retries. A `410` response removes the subscription.

5. **Zapier app** (private), in the cloud repo since only Qlarr publishes it
   - Login with server URL (default: the cloud) and API key, so self-hosted servers can use the same app. Survey dropdown.
   - "New Response" and "Deleted Response" triggers using REST hooks. Field labels in the mapping screen come from the fields endpoint.

6. **Staging test**
   - Zap: new response → Google Sheets row.

## From prototype to real version
- Deliver webhooks through the jobs queue, so retries survive restarts.
- SSRF protection on webhook URLs: HTTPS only, no private/loopback/link-local addresses (checked at send time), no redirects.
- Translate the API keys page and Webhooks card (i18n).
- Tests: key auth and scoping, rate limit, submit/delete events, signature.
- Cloud: put the tenant in the key (`qlarr_<tenantId>_<secret>`) and switch schema in the guard (see the design doc).

## Later
- Per-key permission for registering webhooks.
- Key expiry, and an audit log of API use.
- OAuth login for the Zapier app.
- Publish the Zapier app.
