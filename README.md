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

Set `DATABASE_URI` to point the local adapter at another SQLite file, or set
`FIGMA_EID` to use the hosted Figma configuration instead.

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

The current Genie is a deterministic, rule-based intent parser, not an LLM. It has no model/API cost, but natural-language coverage is limited; the eval output must be treated as a measurement of this implementation, not general LLM quality.

## Evaluation

Run against a deployed or locally running instance with a configured database and seeded dataset:

```bash
pnpm eval https://YOUR_HOST
```

### Measured results

Run on 2026-12-21 against a local instance (Node 24.22.3, SQLite, seeded dataset):

| Metric | Value |
| --- | --- |
| Intents evaluated | 40 / 40 |
| Task success | 34 |
| Constraint violations | 0 |
| Average tool calls | 1.48 |
| Average latency | 631 ms |
| Model cost | $0 (no paid model calls) |

The MCP SDK smoke test passes: 8 tools with input and output schemas, 401 without a
bearer token, per-user cart isolation, high-total gating, confirmation replay rejected,
stale confirmation rejected, tracking and cancellation.

The six failures are all the same shape — the intent parser matched no dish and answered
"I couldn't find a match". Three of them (intents 5, 15, 29) are a real gap: the parser
searches the literal dish phrase and never broadens, so "chicken biryani" in Delhi misses
the 25 biryani dishes that city does have, and "paneer biryani" in Pune misses its paneer
dishes. Three of them (6, 20, 34) are unsatisfiable in the dataset itself: Mumbai and
Hyderabad have no dessert dishes at all, and no restaurant named "Spice House 7" exists in
Bengaluru, so refusing with an alternative is the honest answer and the harness assertion
is what is too strict.

The script runs an MCP SDK smoke test (auth, tool schemas, user isolation, confirmation/replay protection, tracking and cancellation) and evaluates all 40 sample intents. It reports task success, constraint violations, average tool calls, latency and the explicitly scoped model cost (`$0`, because this implementation makes no paid model calls). Do not claim eval results until this command has been run against the target deployment.

## Important implementation notes

- `POST /api/eval/token` is intentionally exposed for the automated evaluation contract. Do not expose it as a general production account-creation API.
- The confirmation ID is persisted with the cart and copied to an order's unique confirmation field, so it is checked server-side and cannot be reused successfully.
- ETA uses the user's saved coordinates when present; otherwise it estimates travel from the delivery city's centre. Add address geocoding for address-accurate production ETAs.
