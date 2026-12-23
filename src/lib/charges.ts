/**
 * Order charges.
 *
 * `total` stays the item subtotal: every guardrail (the user's budget, a stated
 * max_total, the ₹2,000 ceiling) is judged on what the food costs, which is
 * what the sample intents mean by "under 300". The fee and tax breakdown is
 * presented alongside it for the confirmation screen.
 */
export const DELIVERY_FEE = Number(process.env.DELIVERY_FEE ?? 35)
export const TAX_RATE = Number(process.env.TAX_RATE ?? 0.05)
export function charges(subtotal: number) {
  const delivery_fee = subtotal > 0 ? DELIVERY_FEE : 0
  const taxes = Math.round(subtotal * TAX_RATE)
  return { subtotal, delivery_fee, taxes, grand_total: subtotal + delivery_fee + taxes }
}
