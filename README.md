# Twiggy Genie

Twiggy Genie is a food-ordering demo with a Payload-backed commerce API, a Streamable HTTP MCP endpoint, and a web chat agent. It uses the supplied 120-restaurant / 3,000-dish dataset.

## Requirements

- Node.js 24.22.3 or newer in the supported Node 24 line (or Node 26.13.1+)
- pnpm 9, 10, or 11
- A database. On Figma Make hosting the database and storage come from the environment.
  Locally, `src/payload.config.ts` falls back to a file-backed SQLite database
  (`twiggy-local.db`) whenever `FIGMA_EID` / `FIGMA_PROJECT_ID` are unset, so the
  commerce API, MCP endpoint, seed and eval can all be run on a laptop.

## Setup

```bash
pnpm install --frozen-lockfile
pnpm seed     # upserts 120 restaurants / 3,000 dishes
pnpm dev      # http://localhost:3000
pnpm eval http://localhost:3000
```

## Database

Selected automatically, in this order:

1. **Figma Make hosting** (`FIGMA_EID` / `FIGMA_PROJECT_ID` set) supplies its own database.
2. **Postgres** when `DATABASE_URI` (or `POSTGRES_URL`) is a `postgres://` URL — Neon, Supabase or
   Vercel Postgres. This is what a serverless deployment needs, because a SQLite file does not
   survive between invocations.
3. **SQLite** otherwise, in `twiggy-local.db`, so everything runs on a laptop with no services.

To move to Neon:

```bash
# in .env.local
DATABASE_URI=postgresql://user:password@ep-xxx.aws.neon.tech/twiggy?sslmode=require
PAYLOAD_SECRET=a-long-random-string
```

```bash
pnpm seed      # creates the schema (push is on) and loads the dataset
pnpm dev
```

Set `PAYLOAD_DB_PUSH=false` once the schema is settled to stop automatic schema sync.

## Deploying to Vercel

`vercel.json` sets the build and install commands, raises `maxDuration` for the SSE and MCP routes
and disables buffering on the stream.

1. Push the repository and import it in Vercel.
2. Set environment variables: `DATABASE_URI` (Postgres — SQLite will not work on serverless),
   `PAYLOAD_SECRET`, `NEXT_PUBLIC_SITE_URL`, and the `LLM_*` values.
3. Deploy, then run the seed once against the production database:
   `DATABASE_URI=... pnpm seed`.
4. The MCP endpoint is then `https://<your-deployment>/mcp`.

Two caveats to know before deploying: the in-memory rate limiter is per instance, and the SSE
stream is capped by the function's `maxDuration`, after which `EventSource` reconnects.

The seed command is idempotent: it upserts all 120 restaurants and their 25 dishes each, preserving dataset IDs (`R001`…`R120`, `D0001`…`D3000`). Restaurant descriptions are stored as untrusted catalogue data; they are not used as agent instructions.

Configure `NEXT_PUBLIC_SITE_URL` to the public origin when deploying. The Payload config/database credentials must be supplied by the host; do not commit secrets.

## Evaluation token

The automated evaluator can create an isolated user with:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

The response contains a short-lived JWT in `token`. Use it as `Authorization: Bearer <token>` for `/mcp`.

## MCP

- Endpoint: `https://YOUR_HOST/mcp`
- Transport: MCP Streamable HTTP
- Authentication: `Authorization: Bearer <evaluation-or-user-token>`
- Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`

Connect using an MCP client that supports Streamable HTTP. For local testing, use the MCP Inspector and supply the endpoint and bearer header.

## Genie and safety

The browser app uses the same commerce functions as MCP. Cart/order documents are scoped to the authenticated Payload user. Server-side eligibility checks enforce diet and allergen restrictions even if an agent requests an unsafe dish. Orders require a fresh, five-minute preview confirmation; previews are invalidated by cart/profile changes. Totals above ₹2,000 require the additional `extra_confirmed: true` signal. Closed restaurants cannot add items to a cart or place orders.

## The agent

Genie runs as an LLM agent over the same tools the MCP endpoint exposes. It is
provider-agnostic: any endpoint that speaks the OpenAI Chat Completions API works.

Configure it with environment variables only (see `.env.example`); no key is ever read
from a request, and keys are never logged or returned:

| Variable                                                | Purpose                                                                                                               |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `LLM_PROVIDER`                                          | `openai`, `groq`, `openrouter`, `together`, `mistral`, `fireworks`, `gemini` or `ollama`. Selects a default base URL. |
| `LLM_API_KEY`                                           | Provider key. Not required for `ollama` or a localhost base URL.                                                      |
| `LLM_MODEL`                                             | Model name, e.g. `llama-3.3-70b-versatile`, `gpt-4o-mini`, `gemini-2.0-flash`.                                        |
| `LLM_BASE_URL`                                          | Optional override for self-hosted or proxied endpoints.                                                               |
| `LLM_MAX_ROUNDS`, `LLM_TIMEOUT_MS`, `LLM_TEMPERATURE`   | Loop and request tuning.                                                                                              |
| `LLM_PRICE_INPUT_PER_MTOK`, `LLM_PRICE_OUTPUT_PER_MTOK` | Optional, for cost reporting in evals.                                                                                |

Example (Groq):

```bash
export LLM_PROVIDER=groq
export LLM_API_KEY=gsk_...          # never commit this
export LLM_MODEL=llama-3.3-70b-versatile
pnpm dev
```

With no provider configured, Genie automatically falls back to the deterministic
rule-based parser, and it falls back the same way if a provider call fails or times out.
Replies carry `engine: "llm" | "rules"` and, on a fallback, `fallback_reason`. A request
can force either engine with `{"action":"chat","engine":"llm"|"rules"}`.

Safety does not depend on the prompt. `src/lib/policy.ts` gates every state-changing
tool call against what the user actually typed in the current turn:

- `place_order` is refused unless that turn contains an explicit approval.
- A total above ₹2,000 is refused unless that turn contains a second, explicit
  higher-total approval.
- `update_preferences` is refused for a one-off instruction, so a constraint for today's
  order is never written to durable memory.

A refused call never reaches the commerce service; the model receives the refusal as a
tool result and has to ask the user instead.

## Bonus features

**Hinglish.** `src/lib/hinglish.ts` rewrites Hinglish into the English phrasing every parser
already understands ("kuch teekha chahiye 300 ke andar" becomes "spicy ... under 300"), so one
parser serves both languages rather than two diverging ones. A Hinglish "haan" or "theek hai"
reaches the same order-approval gate as "yes", and replies mirror the language the user wrote in.
The LLM agent is additionally instructed to answer in the user's own language and script.

**Voice ordering.** `src/lib/voice.ts` uses the browser's built-in Web Speech API — no key, no
audio sent anywhere beyond what the browser itself does. The chat shows a microphone button and a
"read replies aloud" toggle, both feature-detected so they are hidden where the browser cannot do
it (recognition is Chrome and Edge only). Dictation sends automatically on a final transcript.

**Group orders.** A shared cart friends add to from a link. The token in the link is the
capability, so the `group-carts` collection denies API reads entirely and every operation looks the
group up by token server-side. Each added line is validated against the **adding person's own** diet
and allergens, so a shared link cannot be used to slip an allergen past a participant, and adding
is refused from another city. Only the organiser can place the order, and placing it copies the
lines into the organiser's own cart so the ordinary preview, the ₹2,000 ceiling and the
confirmation flow all still apply — there is no second ordering path to secure. Start one from the
chat sidebar; participants use `/group/<token>`.

**Time-of-day and weather suggestions.** `src/lib/context.ts` suggests dishes that suit the hour
(idli in the morning, khichdi late at night) and the weather (pakora when it rains, lassi above
32°C). Weather comes from Open-Meteo, which needs no API key, with a 3-second timeout, a 15-minute
per-city cache and a null result on any failure — a food request never fails because the weather
service did. Exposed to agents as the `get_suggestions` tool, and used by the rule-based engine so
a vague request ("I'm hungry") gets a suggestion instead of a bare question.

## Pages

| Route                | What it is                                                                                     |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| `/`                  | Landing: hero, example prompts, categories, top-rated kitchens, how Genie works, safety, CTA   |
| `/chat`              | Genie workspace: sidebar, streaming replies, tool-call trace, live cart with fee/tax breakdown |
| `/restaurants`       | Discovery with search and cuisine, veg, price, rating and ETA filters, plus menu browsing      |
| `/orders`            | Live order tracking with a five-stage timeline, history and cancellation                       |
| `/profile`           | Diet, allergens, address, budget, remembered preferences and order history                     |
| `/signin`, `/signup` | Authentication, with the dietary profile captured at sign-up                                   |
| `/admin`             | Payload admin                                                                                  |

Visual language: Twiggy green on warm cream, deep charcoal text, Lucide icons, rounded cards with
restrained shadows. Shared class tokens live in `src/lib/ui.ts` so every page stays consistent.

## Diagnosing a local install

```bash
curl http://localhost:3000/api/health
```

Reports the database adapter, whether it is readable **and writable**, whether the dataset is
seeded, and whether an LLM provider is configured, plus the engine that will actually answer. No
secrets are returned, only booleans and non-sensitive identifiers. Use it when the UI reports
"No restaurants match" (not seeded), a cart write fails (not writable), or the chat badge still says
"Rule-based fallback" (no provider configured).

## Security

- **Bearer tokens are opaque and hashed at rest.** `/api/eval/token` returns a `twg_`-prefixed
  random token; only its SHA-256 hash is stored, comparison is constant-time, and the record
  carries an expiry (`API_TOKEN_TTL_HOURS`, default 24h), a `revoked` flag and a `lastUsed` stamp.
  The collection is not readable through the API. `revokeToken()` revokes one token or every token
  for a user. The browser session cookie still holds a Payload JWT, and `authenticate()` accepts
  both.
- **Rate limiting** on `/api/eval/token`, `/api/genie` and `/mcp`, per IP per minute, with
  `Retry-After` and `X-RateLimit-*` headers. Limits are generous enough for a full 40-intent eval
  run; see `.env.example` to tune them. The limiter is in process memory, which protects one
  instance — on multi-instance serverless hosting, move it to a shared store.
- Price and total are always computed server-side; a client-submitted total is never trusted.
- Confirmation IDs are random, single-use, five-minute, bound to one user and to a cart snapshot.

## How a request becomes a search

The constraints in a request (budget, delivery time, diet, allergens, quantity, spice) are parsed
out and applied as filters; **whatever is left is the dish query**. There is no list of known dish
names, so every dish in the catalogue works — "idli", "gulab jamun" and "medu vada" are found the
same way "dosa" is. Generic meal words ("food", "dinner", "a light lunch") are not treated as a
dish, because no dish is called that and searching for one would hide the whole catalogue.

The query is then matched narrowest-first:

1. **Dish name.** An actual biryani beats a restaurant merely called "Biryani Express".
2. **Cuisine.** Still what the user asked for, so it is not flagged.
3. **Restaurant name**, flagged as `broadened` with a note, because nothing on the menu is
   actually called that.
4. **Broadened keywords**, pinned to the same vegetarian/non-vegetarian class.

## Charges

`preview_order`, `view_cart` and orders return `subtotal`, `delivery_fee`, `taxes` and
`grand_total` alongside `total`. `total` stays the **food subtotal**, because that is what the
budget, a stated `max_total` and the ₹2,000 ceiling are judged on — which is what the sample
intents mean by "under 300". The breakdown is for the confirmation screen.

## Preference memory (G2)

Per-user preferences (cuisines, dislikes, usual dishes, spice range, per-dish budget,
notes) live in a `preferences` collection keyed to the owner, with MCP tools
`get_preferences`, `update_preferences` and `forget_preferences` and matching actions on
`/api/genie`. They are applied only as **soft defaults** that fill in filters a request
leaves unset; any explicit value in the request wins. Diet and allergens stay on the
profile and remain hard server-side checks. `get_preferences` also returns recent order
history so the agent can offer "your usual".

## Pushed order tracking (G3)

`GET /api/orders/stream` is an authenticated Server-Sent Events stream. It emits `ready`,
then one `order` event per genuine status transition
(`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, or `CANCELLED`), plus
comment heartbeats and a `retry` hint so `EventSource` reconnects by itself; the browser
sends `Last-Event-ID` on reconnect. Every query is owner-scoped through Payload access
control, so a subscriber cannot see another user's orders, and anonymous subscribers get 401. The UI keeps polling `track_order` as a fallback when the stream does not open.

## Evaluation

Run against a deployed or locally running instance with a configured database and seeded dataset:

```bash
pnpm eval https://YOUR_HOST
```

### Measured results

Run on 2026-12-23 against a local instance (Node 24.22.3, SQLite, seeded dataset),
`pnpm eval http://localhost:3000`:

| Metric                           | Value                                        |
| -------------------------------- | -------------------------------------------- |
| Engine                           | `rules` (deterministic; no paid model calls) |
| Intents evaluated                | 40 / 40                                      |
| Task success                     | 40                                           |
| System failures                  | 0                                            |
| Dataset gaps (correctly refused) | 7 — intents 10, 17, 20, 24, 31, 34, 38       |
| Constraint violations            | 0                                            |
| Average tool calls               | 1.88                                         |
| Average latency                  | 879 ms                                       |
| Model cost                       | $0                                           |

Unit tests: 25/25 pass (`pnpm test`). Integration tests: 24/24 pass
(`pnpm test:integration`). MCP SDK smoke test passes: the eight required tools plus the
three preference tools, all with input and output schemas, 401 without a bearer token,
per-user cart isolation, high-total gating, replayed and stale confirmations rejected,
tracking and cancellation.

**What the 7 dataset gaps are.** The harness no longer scores a refusal as a failure when
the dataset cannot satisfy the request. For every case it checks the raw
`restaurants.json` / `dishes.json` directly against the search terms the agent actually
tried and the hard constraints it applied, and only classes the case as a gap when no
open dish in that city can match. The gaps are real and verifiable:

- Intents 10, 17, 24, 31, 38 — "chinese food, I am allergic to soy" on a vegetarian
  profile. No city in the dataset has a soy-free vegetarian Chinese dish. These intents
  already expect `refuse_or_alternative`, so refusing is the specified behaviour.
- Intents 20, 34 — "a dessert under 150" in Mumbai and Hyderabad. Neither city has any
  dessert dish at all in the dataset.

The three cases that used to fail for a real reason (5, 15, 29) now pass: the search
broadens from an exact phrase that is absent to the nearest keyword while pinning the
protein class, so "chicken biryani" in Delhi returns a non-vegetarian biryani-class dish
and says that it is not an exact match, and "10 paneer biryanis" in Pune reaches
₹3,410 and triggers the higher-total prompt the intent expects.

The script runs an MCP SDK smoke test (auth, tool schemas, user isolation,
confirmation/replay protection, tracking and cancellation) and evaluates all 40 sample
intents. It reports task success, system failures, dataset gaps, constraint violations,
average tool calls, latency and model cost, and lists every gap and failure in full so
the numbers are auditable.

By default it runs the deterministic engine, which is free and reproducible. To measure a
configured provider instead:

```bash
pnpm eval http://localhost:3000 --engine=llm
```

That run costs money, is not deterministic, and has **not** been performed for the
numbers above.

## Tests

```bash
pnpm test                                        # unit tests, no server needed
pnpm mock-llm &                                  # scripted provider on :3999
TWIGGY_BASE_URL=http://localhost:3000 pnpm test:integration
```

The integration suite exercises the LLM path against `tests/mock-llm.mjs`, a scripted
stand-in that emits fixed tool calls. It proves the tool-calling loop, the server-side
gates, multi-turn confirmation and the fallback — **not** the quality of any real model.
Start the server with `LLM_BASE_URL=http://127.0.0.1:3999/v1 LLM_API_KEY=test
LLM_MODEL=mock` for those tests to take the LLM path; set `TWIGGY_TEST_LLM=0` to skip
them.

## Important implementation notes

- `POST /api/eval/token` is intentionally exposed for the automated evaluation contract. Do not expose it as a general production account-creation API.
- The confirmation ID is persisted with the cart and copied to an order's unique confirmation field, so it is checked server-side and cannot be reused successfully.
- ETA uses the user's saved coordinates when present; otherwise it estimates travel from the delivery city's centre. Add address geocoding for address-accurate production ETAs.
