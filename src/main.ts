import { configFrom } from '#config'
import { ConfigError } from '#errors/config-error'
import type { McpServer } from '#mcp/server'
import { serverFor } from '#serve'

let server: McpServer
try {
  server = serverFor(configFrom(process.env))
} catch (error) {
  if (!(error instanceof ConfigError)) throw error
  // stdout is the protocol's: everything else this process says goes to stderr, where a client logs it.
  process.stderr.write(`miskai-mcp: ${error.message}\n`)
  process.exit(1)
}
await server.serve(process.stdin, process.stdout)
