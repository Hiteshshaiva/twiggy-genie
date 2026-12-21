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

## Known limitations

- Genie is currently rule-based rather than LLM-backed, so paraphrase and complex multi-turn coverage are limited.
- Address geocoding is not implemented; coordinate accuracy depends on the profile.
- The simulator is read-driven and does not push status updates independently; the browser polls for updates.
