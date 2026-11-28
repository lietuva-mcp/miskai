import { PassThrough } from 'node:stream'
import type { McpServer } from '#mcp/server'

export type Called = { isError: boolean; text: string; json: Record<string, unknown> }

type Message = Record<string, unknown>

/** An MCP client on the server's own streams, as a client's stdio would be. */
export class Client {
  /** What the server sent that answers no request of this client's, such as an error to a line it could not read. */
  readonly unasked: Message[] = []
  private readonly input = new PassThrough()
  private readonly output = new PassThrough()
  private readonly waiting = new Map<unknown, (message: Message) => void>()
  private buffer = ''
  private id = 0
  readonly done: Promise<void>

  constructor(server: McpServer) {
    this.done = server.serve(this.input, this.output)
    this.output.on('data', (chunk: Buffer) => {
      this.buffer += chunk.toString()
      for (let at = this.buffer.indexOf('\n'); at >= 0; at = this.buffer.indexOf('\n')) {
        const message = JSON.parse(this.buffer.slice(0, at)) as Message
        this.buffer = this.buffer.slice(at + 1)
        const answer = this.waiting.get(message.id)
        if (answer === undefined) this.unasked.push(message)
        else answer(message)
      }
    })
  }

  /** The id the last request was sent with. */
  get lastId(): number {
    return this.id
  }

  request(method: string, params: Message): Promise<Message> {
    const id = ++this.id
    return new Promise((resolve) => {
      this.waiting.set(id, resolve)
      this.input.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
    })
  }

  send(raw: string): void {
    this.input.write(`${raw}\n`)
  }

  notify(method: string, params: Message): void {
    this.input.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`)
  }

  /** A tool's answer: its JSON when it gave JSON, with isError beside it. */
  async call(name: string, args: Message): Promise<Called> {
    const response = await this.request('tools/call', { name, arguments: args })
    const result = response.result as { content: { text: string }[]; isError: boolean }
    const text = result.content[0]?.text ?? ''
    let json: Message = {}
    try {
      json = JSON.parse(text) as Message
    } catch {
      // An error's answer is a sentence, not JSON.
    }
    return { isError: result.isError, text, json }
  }

  close(): Promise<void> {
    this.input.end()
    return this.done
  }
}
