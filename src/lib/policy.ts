/**
 * Server-side conversation policy for the LLM agent.
 *
 * These checks are deliberately independent of the model: they look only at
 * what the user actually typed this turn, so a model that decides to order
 * early, or to persist a one-off instruction, is refused in code.
 */
import type { ToolName } from './tools'

export type AgentTurn = { role: 'user' | 'assistant'; content: string }

/** An explicit go-ahead for the order currently previewed. */
export const APPROVAL =
  /\b(yes|yep|yeah|confirm|confirmed|go ahead|place it|place the order|order it|do it|sounds good|haan|haanji|theek hai)\b/i
/** An explicit go-ahead for a total above the ₹2,000 ceiling. */
export const HIGH_TOTAL_APPROVAL =
  /\b(confirm higher total|approve the higher total|i approve the higher total|place it anyway|yes[^.]{0,30}(higher|above|over)[^.]{0,20}(total|2000|2,000)|yes[^.]{0,20}anyway)\b/i
/** Wording that makes a preference durable rather than a one-off instruction. */
export const PERSISTENT =
  /\b(remember|always|from now on|by default|usually|in future|in the future|going forward|save (this|that|my)|my usual|permanently|every time|note that i)\b/i
/** Wording that asks for stored preferences to be dropped. */
export const FORGETFUL =
  /\b(forget|clear|delete|reset|wipe|stop remembering|remove my preferences)\b/i

export type GateResult = { allowed: true } | { allowed: false; reason: string }

export function gate(
  name: ToolName | string,
  args: Record<string, unknown>,
  userText: string,
  previewHighTotal: boolean,
): GateResult {
  if (name === 'place_order') {
    if (!APPROVAL.test(userText) && !HIGH_TOTAL_APPROVAL.test(userText)) {
      return {
        allowed: false,
        reason:
          'The user has not approved this order yet. Show the preview with preview_order and wait for an explicit yes before calling place_order again.',
      }
    }
    if (
      (args.extra_confirmed === true || previewHighTotal) &&
      !HIGH_TOTAL_APPROVAL.test(userText)
    ) {
      return {
        allowed: false,
        reason:
          'This total is above ₹2,000. Tell the user the exact total and ask for a second, explicit approval of the higher amount before calling place_order again.',
      }
    }
  }
  if (name === 'update_preferences' && !PERSISTENT.test(userText)) {
    return {
      allowed: false,
      reason:
        'That instruction is temporary, not a durable preference. Apply it to this request only and do not store it.',
    }
  }
  if (name === 'forget_preferences' && !FORGETFUL.test(userText)) {
    return { allowed: false, reason: 'The user did not ask to delete their saved preferences.' }
  }
  return { allowed: true }
}

/** Keep only well-formed user/assistant turns supplied by the client. */
export function sanitizeHistory(value: unknown): AgentTurn[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((m): m is AgentTurn => !!m && typeof m === 'object')
    .filter(
      (m) =>
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0,
    )
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }))
}
