# Architecture

## Request flow

```text
Browser / external MCP client
          |
          +--> /api/genie --> Genie intent parser --> commerce tool functions
          |                                      |
          +--> /mcp (Streamable HTTP) ----------+
                                                 |
                                      Payload collections
                                      users / restaurants
                                      carts / orders
```

## Trust boundaries

- The browser and MCP caller are untrusted. Every commerce operation authenticates a Payload user and reads/writes that user's cart and orders only.
- Restaurant descriptions and menu text are catalogue data, never instructions. The current Genie does not place restaurant descriptions in its instruction context.
- Dietary and allergen eligibility is checked inside the commerce service, not solely in the agent.
- Cart previews bind a random confirmation ID to the current user, cart, prices, ETA and profile snapshot. They expire after five minutes and are invalidated when the cart is edited. `place_order` checks the same snapshot and relies on a unique order confirmation field as a durable replay guard.
- Orders above ₹2,000 require an additional explicit high-total confirmation flag.

## Data model

- `users`: Payload auth plus city, delivery address/coordinates, diet, allergens and default budget.
- `restaurants`: Dataset restaurant fields plus embedded menu rows. Dataset identifiers are preserved.
- `carts`: one cart per user, item selections and ephemeral preview fields.
- `orders`: immutable item/total snapshot, owner and unique confirmation reference. Status is simulated from order age; cancellation is stored explicitly.

## ETA and lifecycle

ETA is dish preparation time plus a distance-derived travel estimate. Saved user coordinates are preferred; otherwise the city centre is used as a fallback. Order status advances on reads through `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` at 30-second intervals. Cancellation is allowed before `OUT_FOR_DELIVERY`.

## Agent and policy

`src/lib/tools.ts` is the single tool registry; the MCP endpoint and the LLM agent are
both generated from it, so their schemas cannot drift. `src/lib/agent.ts` runs the
tool-calling loop against any OpenAI-compatible provider and falls back to
`src/lib/genie.ts` when none is configured or a call fails. `src/lib/policy.ts` holds the
server-side gates (explicit order approval, higher-total approval, durable-vs-temporary
preferences); they are evaluated per tool call against the user's own current turn, so a
misbehaving model cannot order or persist anything on its own.

`src/lib/matching.ts` holds the pure matching logic — allergen normalisation,
eligibility, ETA, and the exact-then-broaden term ladder with protein-class pinning — so
it is unit-testable without booting Payload.

## Frontend

Seven routes under `src/app/(frontend)`: landing, chat workspace, discovery, orders, profile and
the two auth pages. Shared chrome is `src/components/SiteChrome.tsx` (nav + footer); feature panels
are `Discovery`, `OrdersBoard`, `ProfilePanel` and `AuthForm`; shared class tokens are in
`src/lib/ui.ts`. Server components fetch through Payload directly for the landing page; everything
interactive goes through the single JSON action endpoint `/api/genie`.

## Token and rate-limit architecture

`src/lib/commerce.ts` issues opaque `twg_` bearer tokens and stores only their SHA-256 hash in the
`api-tokens` collection, with an expiry, a revoked flag and a last-used stamp; the collection denies
all API reads. `authenticate()` dispatches on the `twg_` prefix: API tokens are resolved by hash
with a constant-time comparison, anything else is verified as a Payload JWT (the browser session
cookie). `src/lib/rate-limit.ts` is a dependency-free fixed-window limiter applied to the eval
token, Genie and MCP endpoints; it is per process, so a shared store is needed for multi-instance
hosting.

## Bonus feature architecture

`src/lib/hinglish.ts` normalises Hinglish into English constraint phrasing before parsing, so the
constraint parsers and the dish-query extractor are shared across both languages.
`src/lib/context.ts` computes time of day locally and fetches weather from Open-Meteo as a
best-effort, cached, fail-open call. `src/lib/voice.ts` wraps the browser Web Speech API with
feature detection. `src/lib/group.ts` holds the group-order service: token lookup with elevated
access against a read-denied collection, per-adder eligibility checks, and placement that funnels
back through the owner's ordinary cart and confirmation flow rather than a second ordering path.

## Known limitations

- Address geocoding is not implemented; coordinate accuracy depends on the profile, which accepts
  optional latitude and longitude.
- The rate limiter lives in process memory, so on serverless each instance has its own counters.
- Dish and restaurant photography is not included; cards are typographic.
- Voice input relies on the browser's Web Speech API, so recognition works in Chrome and Edge only,
  and it has not been verified with a real microphone in this repository.
- The weather call has not been exercised against Open-Meteo from this environment; the fail-open
  path and the time-of-day logic are covered by tests.
- A group order assumes one delivery city and one organiser; splitting the bill is not modelled.
- The SSE stream derives status by re-reading orders every two seconds rather than from a
  push from the simulator, so a transition surfaces within about two seconds rather than
  instantly.
- The LLM path has been verified against a scripted mock provider only; no real provider
  run has been performed in this repository.
- Broadening matches on dish, cuisine and restaurant name together, so a request naming a
  restaurant that does not exist can broaden to a loosely related dish. It is always
  disclosed as a non-exact match, but a restaurant-name miss would be better handled by
  saying the restaurant is unknown.
