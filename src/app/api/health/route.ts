import { getPayload } from 'payload'
import config from '@/payload.config'
import { llmConfig } from '@/lib/llm'

/**
 * Diagnostics for a local install.
 *
 * Reports whether the database is reachable AND writable, whether the dataset
 * is seeded, and whether an LLM provider is configured. Secrets are never
 * returned — only booleans and non-sensitive identifiers — so this is safe to
 * call from a terminal while setting the project up.
 */
export async function GET() {
  const llm = llmConfig()
  const report: Record<string, unknown> = {
    node: process.version,
    env_file_loaded: Boolean(process.env.PAYLOAD_SECRET || process.env.LLM_MODEL),
    llm: {
      configured: Boolean(llm),
      provider: llm?.provider ?? process.env.LLM_PROVIDER ?? null,
      model: llm?.model ?? process.env.LLM_MODEL ?? null,
      base_url: llm?.baseUrl ?? null,
      api_key_present: Boolean(process.env.LLM_API_KEY),
      // The most common mistake: the key pasted with quotes or whitespace.
      api_key_looks_malformed: /^["'\s]|["'\s]$/.test(process.env.LLM_API_KEY ?? ''),
      engine_that_will_be_used: llm ? 'llm' : 'rules',
    },
  }

  try {
    const payload = await getPayload({ config })
    const restaurants = await payload.count({ collection: 'restaurants', overrideAccess: true })
    let writable: boolean | string = 'not tested'
    const sample = (
      await payload.find({ collection: 'restaurants', overrideAccess: true, depth: 0, limit: 1 })
    ).docs[0]
    if (sample) {
      try {
        // Write a document's own rating back to itself: a real write that
        // changes no data, which is what distinguishes a readable database from
        // a writable one (a read-only file, a lock, or wrong permissions).
        await payload.update({
          collection: 'restaurants',
          overrideAccess: true,
          id: sample.id,
          data: { rating: sample.rating },
        })
        writable = true
      } catch (error) {
        writable = error instanceof Error ? error.message.slice(0, 300) : 'unknown write failure'
      }
    }
    report.database = {
      adapter: payload.db?.name ?? 'unknown',
      readable: true,
      writable,
      restaurants: restaurants.totalDocs,
      seeded: restaurants.totalDocs > 0,
      hint:
        restaurants.totalDocs === 0
          ? 'Run the seed: pnpm exec tsx scripts/seed.ts'
          : writable === true
            ? null
            : 'The database is readable but not writable, so carts and orders cannot be saved.',
    }
  } catch (error) {
    report.database = {
      readable: false,
      error: error instanceof Error ? error.message.slice(0, 300) : 'unknown',
      hint: 'The database could not be opened. Check DATABASE_URI, or delete twiggy-local.db and re-seed.',
    }
  }

  return Response.json(report, { headers: { 'Cache-Control': 'no-store' } })
}
