import path from 'path'
import { buildFigmaConfig } from '@payloadcms/figma'
import { mcpPlugin } from '@payloadcms/plugin-mcp'
import { en as adminLanguage } from '@payloadcms/translations/languages/en'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import { Admins } from './collections/Admins'
import { Media } from './collections/Media'
import { Folders } from './collections/Folders'
import { Tags } from './collections/Tags'
import { Carts, Orders, Preferences, Restaurants, Users } from './collections/Commerce'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const collections = [Admins, Media, Folders, Tags, Users, Restaurants, Orders, Carts, Preferences]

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
 * On Figma Make the database and storage come from the hosting environment.
 * Locally (no FIGMA_EID) fall back to a file-backed SQLite database so the
 * commerce API, MCP endpoint, seed and eval can all be run and verified.
 */
const isFigmaEnvironment = Boolean(process.env.FIGMA_EID || process.env.FIGMA_PROJECT_ID)

export default isFigmaEnvironment
  ? buildFigmaConfig({
      ...shared,
      figma: { imageTransforms: { collections: { [Media.slug]: { variants: [] } } } },
    })
  : buildConfig({
      ...shared,
      secret: process.env.PAYLOAD_SECRET || 'twiggy-local-development-secret',
      editor: lexicalEditor(),
      db: sqliteAdapter({
        client: {
          url: process.env.DATABASE_URI || `file:${path.resolve(dirname, '../twiggy-local.db')}`,
        },
        push: true,
      }),
    })
