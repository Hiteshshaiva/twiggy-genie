import path from 'path'
import { buildFigmaConfig } from '@payloadcms/figma'
import { mcpPlugin } from '@payloadcms/plugin-mcp'
import { en as adminLanguage } from '@payloadcms/translations/languages/en'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import { Admins } from './collections/Admins'
import { Media } from './collections/Media'
import { Folders } from './collections/Folders'
import { Tags } from './collections/Tags'
import {
  ApiTokens,
  Carts,
  GroupCarts,
  Orders,
  Preferences,
  Restaurants,
  Users,
} from './collections/Commerce'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const collections = [
  Admins,
  Media,
  Folders,
  Tags,
  Users,
  Restaurants,
  Orders,
  Carts,
  Preferences,
  ApiTokens,
  GroupCarts,
]

const shared = {
  admin: {
    user: Admins.slug,
    constrainWidth: true,
    dashboard: {
      widgets: [],
      defaultLayout: [
        { widgetSlug: 'activity' as const, width: 'full' as const },
        { widgetSlug: 'collections' as const, width: 'full' as const },
      ],
    },
    importMap: { baseDir: path.resolve(dirname) },
  },
  i18n: { fallbackLanguage: 'en' as const, supportedLanguages: { en: adminLanguage } },
  collections,
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  localization: {
    locales: [{ code: 'en', label: 'English' }],
    fallback: true,
    defaultLocale: 'en',
  },
  plugins: [mcpPlugin({})],
}

/**
 * Database selection, in order:
 *
 * 1. Figma Make hosting supplies its own database and storage.
 * 2. A Postgres DATABASE_URI (Neon, Supabase, Vercel Postgres) uses Postgres.
 *    This is what a serverless deployment needs, because a SQLite file does not
 *    survive between serverless invocations.
 * 3. Otherwise a file-backed SQLite database, so the commerce API, MCP
 *    endpoint, seed and eval all run on a laptop with no services at all.
 */
const isFigmaEnvironment = Boolean(process.env.FIGMA_EID || process.env.FIGMA_PROJECT_ID)
/**
 * Normalise the connection string before deciding which adapter to use.
 *
 * A value pasted from a dashboard often arrives wrapped in quotes, with
 * trailing whitespace or a newline, or still inside the `psql '...'` command
 * the provider shows. Any of those would stop it being recognised as Postgres
 * and silently fall back to SQLite, which then fails on a parameter like
 * `sslmode` — a confusing way to learn the URL was simply not parsed.
 */
export function normalizeDatabaseUri(raw: string | undefined): string {
  if (!raw) return ''
  let value = raw.trim()
  const psql = /^psql\s+(.+)$/i.exec(value)
  if (psql) value = psql[1].trim()
  value = value.replace(/^["']|["']$/g, '').trim()
  return value
}

const databaseUri = normalizeDatabaseUri(process.env.DATABASE_URI ?? process.env.POSTGRES_URL)
const isPostgres = /^postgres(ql)?:\/\//i.test(databaseUri)

export default isFigmaEnvironment
  ? buildFigmaConfig({
      ...shared,
      figma: { imageTransforms: { collections: { [Media.slug]: { variants: [] } } } },
    })
  : buildConfig({
      ...shared,
      secret: process.env.PAYLOAD_SECRET || 'twiggy-local-development-secret',
      editor: lexicalEditor(),
      db: isPostgres
        ? postgresAdapter({
            pool: { connectionString: databaseUri },
            push: process.env.PAYLOAD_DB_PUSH !== 'false',
          })
        : sqliteAdapter({
            client: { url: databaseUri || `file:${path.resolve(dirname, '../twiggy-local.db')}` },
            push: true,
          }),
    })
