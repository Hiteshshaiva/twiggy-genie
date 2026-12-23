import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { authenticate, CommerceError, tool } from '@/lib/commerce'
import { toolRegistry as tools } from '@/lib/tools'
import { rateLimited } from '@/lib/rate-limit'

export async function POST(request: Request) {
  const limited = rateLimited(request, 'mcp', Number(process.env.RATE_LIMIT_MCP ?? 600), 60)
  if (limited) return limited
  const origin = request.headers.get('origin')
  const host = process.env.NEXT_PUBLIC_SITE_URL
  if (
    origin &&
    origin !== (host ? new URL(host).origin : null) &&
    origin !== new URL(request.url).origin
  ) {
    return new Response('Invalid origin', { status: 403 })
  }
  const bearer = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  const user = await authenticate(bearer).catch(() => null)
  if (!user)
    return new Response('A valid Twiggy bearer token is required.', {
      status: 401,
      headers: { 'WWW-Authenticate': 'Bearer', 'Cache-Control': 'no-store' },
    })
  const server = new McpServer({ name: 'twiggy-genie', version: '1.0.0' })
  for (const [name, [description, inputSchema, outputSchema]] of Object.entries(tools)) {
    server.registerTool(
      name,
      { description, inputSchema, outputSchema },
      async (args: Record<string, unknown>): Promise<CallToolResult> => {
        try {
          const data = outputSchema.parse(await tool(name, args, user))
          return {
            structuredContent: data,
            content: [{ type: 'text', text: JSON.stringify(data) }],
          }
        } catch (error) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text:
                  error instanceof CommerceError
                    ? error.message
                    : 'Twiggy could not complete this operation.',
              },
            ],
          }
        }
      },
    )
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  await server.connect(transport)
  try {
    return await transport.handleRequest(request)
  } finally {
    await server.close()
  }
}

export function GET() {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } })
}
