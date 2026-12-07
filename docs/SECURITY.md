# Circuit security controls

AI requests use an authenticated server endpoint as of December 7, 2026. The previous browser-side
provider integration exposed a credential through an Expo public environment
variable. The retired key must never be reused. Clearing an environment variable
does not remove it from already-built deployments, browser caches, or native apps;
provider revocation is essential.

## Current AI access

`POST /api/ai` implements workout generation, manual/recorded-workout metadata,
and history summaries. It authenticates the approved device with the existing
HTTP-only, Secure, SameSite=Strict weight-device cookie and verifies its owner
against the singleton account. The profile ID and public device code alone grant
no access. Device approval and revocation follow `docs/weight-context.md`.

The server fixes the model, system prompts, output limits, provider pricing caps,
and allowed operations. The browser supplies a bounded workout prompt. No provider
authorization, URL, model, token limit, tool call or other upstream option is accepted
from the client. Cross-origin browser requests are rejected. Native clients use
the same approved-device cookie. Errors return fixed codes with no upstream details.

Before every paid call, the server reads OpenRouter's current-key endpoint and
requires a non-management key with a positive credit limit no greater than $5,
sufficient remaining allowance, and either a monthly reset or no reset. Seth
explicitly approved the existing $5-per-month key without expiry on December 7,
2026. A monthly key may therefore have no expiry; any configured expiry must be
in the future and within 90 days. A non-resetting key still requires that expiry.
Daily and weekly resets are rejected. Missing configuration, preview deployments, invalid limits, provider
failures and unavailable database controls all fail closed.

`db/ai.sql` provides a shared database lock, a two-minute concurrency lease, a
three-second minimum interval and ten attempts per UTC day across all approved
devices and server instances. The monthly allowance is $5 in conservative
maximum-cost reservations. Input bytes plus framing overhead, fixed output tokens,
and maximum provider prices determine each reservation. Reservations persist even
on failure or an uncertain network result. Failed calls do not replenish the allowance.
The allowance resets on the first day of each UTC calendar month under the same
database lock; the request ledger retains prior-month reservations. Reapplying
the migration never resets spend. The upstream timeout is 40 seconds. A replayed request ID returns its saved result
without another paid request. Failed/pending IDs cannot spend again. Only request
hashes and completed outputs are stored in the AI ledger, never keys or input prompts.

## Configure or replace the production key

1. Use a dedicated Circuit OpenRouter key with a $5 monthly credit limit. Seth
   approved this configuration without expiry. A $5 total cap with a 30-day
   expiry is also supported. Keep account Auto Top-Up disabled. Include BYOK usage in
   the provider limit if using provider-owned credentials. Never share this key
   with another project or environment.
2. Enter it directly in Vercel as `OPENROUTER_API_KEY`, Secret/Sensitive, Production
   only. Provider values must never have a public framework prefix. Redeploy to
   apply an environment change, then verify the deployed authorized workflow.
3. Apply `db/ai.sql` once through `node scripts/migrate-ai.cjs`, supplying the existing
   database URL through private stdin. The migration is transactional, additive and
   idempotent. It never resets the existing allowance or changes workout records.
4. When a key expires, review usage before replacing it. Monthly spending resets
   automatically; review usage before increasing either cap. Revoke an exposed key at OpenRouter
   immediately. Old deployments retain their environment values until revoked.

## Release gate

Run `npm run security:test`, `npx tsc --noEmit`, and `npm run build:web`.
Vercel invokes `build:web`, which rejects recognizable literal credentials and
secret-bearing public variable names before export, then inspects all output
files and source maps for credentials and configured private environment values.
The Expo subprocess receives an environment with private credentials removed and
dotenv loading disabled. The server runtime retains its separately supplied secrets.
Frontend imports of the server modules and direct provider calls are blocked.
Known private values are compared in plaintext, URL-encoded and base64 forms.
Secretlint also scans source and public artifacts. The Vercel build runs the
security regression tests and dependency audit, so the checks run for dashboard
redeployments as well as GitHub CI. The dependency gate blocks all critical findings
and high findings in the server database dependency tree. Remaining high findings
in the legacy Expo routing/image build dependencies are reported explicitly and
require a separate framework update. This release does not claim a clean audit of
every frontend/build dependency.
The scanner prints only locations and rule names, never matching secret values.
It fails if the output directory is absent, empty, or inaccessible.

This targeted scanner complements a maintained secret scanner such as Gitleaks;
it is not a comprehensive security audit. Review scanner changes carefully.
Git scanning alone misses values injected during builds. Obfuscation, minification,
an encrypted hosting setting, CORS, and a Referer header do not keep client-side
credentials private or authenticate a caller. Do not bypass a failed release gate.

## Required invariants for paid AI

- Provider key only in a server-side secret store, isolated by project and environment.
- Authenticate the owner on every AI request; the public app and a profile ID
  alone are not authentication. Use secure sessions, authorization, and CSRF
  protection as appropriate. Never replace the provider key with another shared
  secret embedded in the application.
- Persistent per-user and global rate/concurrency limits across server instances;
  request size limits, model allowlist, output-token cap, bounded timeout/retries.
- Verified OpenRouter key spending limit and the approved reset/expiry policy. Use organization guardrails
  where available to restrict models and aggregate spend. Alerts supplement a
  hard cap; they do not replace it. Review automatic credit top-ups separately.
- Default off without complete configuration. Failed auth, absent limits, or
  dependency failures must not allow unbounded paid requests.
- Test unauthenticated denial without spending, authorized behavior within the
  approved budget, built-artifact scans, and the live deployed workflow.

## Incident response

Revoke exposed credentials at the provider first. Inventory all environments,
branches, old deployment URLs and native builds, and every other project that
shared the key. Preserve sanitized timestamps, deployment IDs, key fingerprints,
request IDs and usage evidence. Never paste a full credential in a support ticket.
Request provider-side abuse investigation; hosting logs do not capture subsequent
direct calls made with a stolen key. Do not rewrite Git history as a substitute
for rotation or delete incident evidence before it has been preserved.

## Remaining scope

The AI integration does not establish comprehensive app authentication.
Existing history/context endpoints require a separate authorization review in
the laptop-wide audit. The coaching reader is independent of paid AI. These checks
verify the reviewed code and deployed artifacts and do not promise future immunity
from server compromise, dependency compromise, or later changes.

References: [Expo environment variables](https://docs.expo.dev/guides/environment-variables/),
[OpenRouter support](https://openrouter.ai/support),
[OpenRouter guardrails](https://openrouter.ai/docs/guides/features/guardrails/overview),
[Vercel support](https://vercel.com/help).
