/** The slice of the Model Context Protocol this server speaks, over stdio: newline-delimited JSON-RPC 2.0. */

/** Newest first: a client asking for one of these gets it back, any other gets the newest. */
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const

export const ErrorCode = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
} as const

export type Id = string | number

export type Response =
  | { jsonrpc: '2.0'; id: Id; result: unknown }
  | { jsonrpc: '2.0'; id: Id | null; error: { code: number; message: string } }

export type Content = { type: 'text'; text: string }

export type ToolResult = { content: Content[]; isError: boolean }

export type ToolAnnotations = {
  title: string
  readOnlyHint: boolean
  destructiveHint: boolean
  idempotentHint: boolean
  openWorldHint: boolean
}

export type JsonSchema = Record<string, unknown>

/** A tool as tools/list describes it. */
export type ToolSpec = {
  name: string
  description: string
  inputSchema: JsonSchema
  annotations: ToolAnnotations
}
