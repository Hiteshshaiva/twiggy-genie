/**
 * Provider-agnostic LLM client.
 *
 * Any provider that speaks the OpenAI Chat Completions shape works, which
 * covers OpenAI, Groq, OpenRouter, Together, Fireworks, Mistral, local Ollama
 * and Google Gemini through its OpenAI-compatible endpoint. Configuration is
 * environment-only: no key is ever read from the request or written to a file.
 */

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; content: string; tool_call_id: string }

export type ToolCall = {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export type ToolDefinition = {
  type: 'function'
  function: { name: string; description: string; parameters: unknown }
}

export type Completion = {
  content: string | null
  tool_calls: ToolCall[]
  usage?: { prompt_tokens?: number; completion_tokens?: number }
}

/** Base URLs for providers that are commonly used with this project. */
const PROVIDER_BASE_URLS: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  together: 'https://api.together.xyz/v1',
  mistral: 'https://api.mistral.ai/v1',
  fireworks: 'https://api.fireworks.ai/inference/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  ollama: 'http://localhost:11434/v1',
}

export type LlmConfig = { baseUrl: string; model: string; apiKey: string; provider: string }

/** Resolve the configured provider, or null when the agent should fall back. */
export function llmConfig(): LlmConfig | null {
  const provider = (process.env.LLM_PROVIDER ?? 'openai').toLowerCase().trim()
  const apiKey = process.env.LLM_API_KEY ?? ''
  const baseUrl = (
    process.env.LLM_BASE_URL ??
    PROVIDER_BASE_URLS[provider] ??
    PROVIDER_BASE_URLS.openai
  ).replace(/\/$/, '')
  const model = process.env.LLM_MODEL ?? ''
  // Ollama and other local runtimes need no key, everything else does.
  const keyless =
    provider === 'ollama' || /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(baseUrl)
  if (!model || (!apiKey && !keyless)) return null
  return { baseUrl, model, apiKey, provider }
}

export const llmEnabled = () => llmConfig() !== null

export class LlmError extends Error {}

/** One chat completion round-trip. Throws LlmError on any transport or API failure. */
export async function complete(
  messages: ChatMessage[],
  tools: ToolDefinition[],
  config: LlmConfig,
  signal?: AbortSignal,
): Promise<Completion> {
  let response: Response
  try {
    response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      signal: signal ?? AbortSignal.timeout(Number(process.env.LLM_TIMEOUT_MS ?? 30_000)),
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        ...(tools.length ? { tools, tool_choice: 'auto' } : {}),
        temperature: Number(process.env.LLM_TEMPERATURE ?? 0.2),
      }),
    })
  } catch (error) {
    throw new LlmError(
      `LLM request failed: ${error instanceof Error ? error.message : 'unknown transport error'}`,
    )
  }
  if (!response.ok) {
    // Never echo the response body: a provider can include request details in it.
    throw new LlmError(`LLM provider returned HTTP ${response.status}`)
  }
  let body: {
    choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[]
    usage?: { prompt_tokens?: number; completion_tokens?: number }
  }
  try {
    body = await response.json()
  } catch {
    throw new LlmError('LLM provider returned a malformed response')
  }
  const message = body.choices?.[0]?.message
  if (!message) throw new LlmError('LLM provider returned no choices')
  return {
    content: typeof message.content === 'string' ? message.content : null,
    tool_calls: Array.isArray(message.tool_calls)
      ? message.tool_calls.filter((c) => c?.function?.name)
      : [],
    usage: body.usage,
  }
}

/** Per-1M-token prices, used only to report an estimated cost in evals. */
export function estimateCostUsd(usage?: {
  prompt_tokens?: number
  completion_tokens?: number
}): number {
  const inputRate = Number(process.env.LLM_PRICE_INPUT_PER_MTOK ?? 0)
  const outputRate = Number(process.env.LLM_PRICE_OUTPUT_PER_MTOK ?? 0)
  if (!usage || (!inputRate && !outputRate)) return 0
  return (
    ((usage.prompt_tokens ?? 0) * inputRate + (usage.completion_tokens ?? 0) * outputRate) /
    1_000_000
  )
}
