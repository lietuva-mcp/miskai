import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

type Handler = (request: IncomingMessage, response: ServerResponse, url: URL) => void

/** A site on 127.0.0.1 answering with handler, recording the address and user agent of every request sent it. */
export class FakeSite {
  readonly seen: URL[] = []
  readonly agents: string[] = []
  private readonly server: Server
  origin = ''

  private constructor(handler: Handler) {
    this.server = createServer((request, response) => {
      const url = new URL(request.url ?? '/', this.origin)
      this.seen.push(url)
      this.agents.push(request.headers['user-agent'] ?? '')
      handler(request, response, url)
    })
  }

  static async start(handler: Handler): Promise<FakeSite> {
    const site = new FakeSite(handler)
    await new Promise<void>((resolve) => site.server.listen(0, '127.0.0.1', resolve))
    site.origin = `http://127.0.0.1:${(site.server.address() as AddressInfo).port}`
    return site
  }

  close(): Promise<void> {
    this.server.closeAllConnections()
    return new Promise((resolve) => this.server.close(() => resolve()))
  }
}

/** A body of any kind: an outage page, an error, or nothing at all. */
export function page(response: ServerResponse, status: number, body: string): void {
  response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' })
  response.end(body)
}

export function json(response: ServerResponse, value: unknown): void {
  response.writeHead(200, { 'content-type': 'application/json' })
  response.end(JSON.stringify(value))
}

export function redirect(response: ServerResponse, location: string): void {
  response.writeHead(307, { location })
  response.end()
}
