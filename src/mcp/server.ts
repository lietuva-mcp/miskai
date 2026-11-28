import { createInterface } from 'node:readline'
import type { Readable, Writable } from 'node:stream'
import { ToolError } from '#errors/tool-error'
import {
  type Content,
  ErrorCode,
  type Id,
  PROTOCOL_VERSIONS,
  type Response,
  type ToolResult,
  type ToolSpec,
} from '#mcp/protocol'

export type Tool = ToolSpec & {
  /** Answers the call, or throws a ToolError saying why not; signal is the client cancelling it. */
  handle: (args: Record<string, unknown>, signal: AbortSignal) => Promise<Content[]>
}

export type ServerInfo = { name: string; version: string; instructions: string }

type Write = (message: Response) => void

/** An MCP server over one pair of streams: a client's stdio, or a test's. Nothing but JSON-RPC goes to output. */
export class McpServer {
  private readonly tools = new Map<string, Tool>()
  private readonly running = new Map<Id, AbortController>()
  private readonly info: ServerInfo

  constructor(info: ServerInfo, tools: Tool[]) {
    this.info = info
    for (const tool of tools) this.tools.set(tool.name, tool)
  }

  /** Serves until input ends, which is how a client says it is done. */
  serve(input: Readable, output: Writable): Promise<void> {
    const write: Write = (message) => output.write(`${JSON.stringify(message)}\n`)
    const lines = createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY })
    lines.on('line', (line) => {
      if (line.trim() !== '') void this.receive(line, write)
    })
    return new Promise((resolve) => lines.on('close', resolve))
  }

  private async receive(line: string, write: Write): Promise<void> {
    let message: unknown
    try {
      message = JSON.parse(line)
    } catch {
      write(failure(null, ErrorCode.parse, 'not JSON'))
      return
    }
    if (!isRecord(message)) {
      write(failure(null, ErrorCode.invalidRequest, 'not a JSON-RPC request: not an object'))
      return
    }
    const { id, method } = message
    if (typeof method !== 'string') {
      // A response answers something this server asked, and it asks nothing: let be. Anything else is no request.
      if (!('result' in message || 'error' in message)) {
        write(
          failure(
            isId(id) ? id : null,
            ErrorCode.invalidRequest,
            'not a JSON-RPC request: no method',
          ),
        )
      }
      return
    }
    const params = isRecord(message.params) ? message.params : {}
    if (!isId(id)) {
      this.notified(method, params)
      return
    }
    const response = await this.respond(id, method, params)
    if (response !== null) write(response)
  }

  /** The response to a request, or null for a call the client cancelled: it is not answered. */
  private async respond(
    id: Id,
    method: string,
    params: Record<string, unknown>,
  ): Promise<Response | null> {
    switch (method) {
      case 'initialize':
        return success(id, this.initialize(params))
      case 'ping':
        return success(id, {})
      case 'tools/list':
        return success(id, { tools: [...this.tools.values()].map(spec) })
      case 'tools/call':
        return this.call(id, params)
      default:
        return failure(id, ErrorCode.methodNotFound, `no method ${method}`)
    }
  }

  private initialize(params: Record<string, unknown>): Record<string, unknown> {
    const asked = params.protocolVersion
    const version = PROTOCOL_VERSIONS.find((v) => v === asked) ?? PROTOCOL_VERSIONS[0]
    return {
      protocolVersion: version,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: this.info.name, version: this.info.version },
      instructions: this.info.instructions,
    }
  }

  private async call(id: Id, params: Record<string, unknown>): Promise<Response | null> {
    const tool = typeof params.name === 'string' ? this.tools.get(params.name) : undefined
    if (!tool) return failure(id, ErrorCode.invalidParams, `no tool ${String(params.name)}`)
    const args = isRecord(params.arguments) ? params.arguments : {}
    const controller = new AbortController()
    this.running.set(id, controller)
    try {
      const content = await tool.handle(args, controller.signal)
      return success(id, { content, isError: false } satisfies ToolResult)
    } catch (error) {
      if (controller.signal.aborted) return null
      // A ToolError is the tool's answer; anything else is a bug, said plainly rather than as a stack.
      const text =
        error instanceof ToolError ? error.message : `${tool.name} failed: ${messageOf(error)}`
      return success(id, { content: [{ type: 'text', text }], isError: true } satisfies ToolResult)
    } finally {
      this.running.delete(id)
    }
  }

  private notified(method: string, params: Record<string, unknown>): void {
    if (method === 'notifications/cancelled' && isId(params.requestId)) {
      this.running.get(params.requestId)?.abort()
    }
  }
}

function spec(tool: Tool): ToolSpec {
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
  }
}

function success(id: Id, result: unknown): Response {
  return { jsonrpc: '2.0', id, result }
}

function failure(id: Id | null, code: number, message: string): Response {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

function isId(value: unknown): value is Id {
  return typeof value === 'string' || typeof value === 'number'
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
