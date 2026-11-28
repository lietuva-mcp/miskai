import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { configFrom, PRODUCTION } from '#config'
import { Reader } from '#site/reader'
import { FakeSite, page, redirect } from '#test/fake-site'

/**
 * The service's own answers, each saved with the query that asked it (2026-11-28). A query the tests ask that no
 * fixture holds is answered as the service answers a query it will not take, naming the query; with MISKAI_RECORD=1
 * (`pnpm record`) it is asked of the real service instead, paced, and its answer saved here.
 */
const FIXTURES = new URL('../../fixtures/', import.meta.url)

/** Where the fake layer answers, as the real one does under its FeatureServer/0. */
export const LAYER_PATH = '/layer/0'

/** The longest address the real service reads: past it, its IIS answers 404 (2026-11-28, 2,300 characters). */
const LONGEST_URL = 2048

/** A redirect to the very address the request was sent to. */
export const HERE = 'here'

export type Query = Record<string, string>

type Saved = { query: Query; answer: unknown }

/** A query as its fixture is found: its parameters, decoded and sorted. */
export function canonical(query: Query): string {
  return Object.entries(query)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, value]) => `${key}=${value}`)
    .join('&')
}

function saved(): Map<string, unknown> {
  const answers = new Map<string, unknown>()
  for (const file of readdirSync(FIXTURES).filter((name) => name.endsWith('.json'))) {
    const { query, answer } = JSON.parse(readFileSync(new URL(file, FIXTURES), 'utf8')) as Saved
    answers.set(canonical(query), answer)
  }
  return answers
}

/** The real service, asked only to record a fixture a test needs and does not have. */
const RECORDING =
  process.env.MISKAI_RECORD === '1' ? new Reader(400, configFrom({}).userAgent) : null

/** VMT's layer on 127.0.0.1, answering the saved answers, every query recorded. */
export class FakeLayer {
  /** Each query's parameters, decoded. */
  readonly seen: Query[] = []
  /** When each request arrived, by performance.now(). */
  readonly arrived: number[] = []
  /** The status every request is answered with instead of features, when not 0. */
  refusing = 0
  /** Every request answered 403 with a bot check, as a site behind Cloudflare challenges. */
  challenging = false
  /** How many requests in a row are answered fault before the saved answer is. */
  failing = 0
  fault = 500
  /** The status answered once failing runs out, instead of the saved answer, when not 0. */
  thenRefusing = 0
  /** A body answered to every request in place of the saved one. */
  answering: string | null = null
  /** Where requests are redirected to, while redirects lasts: HERE for the address each was sent to. */
  redirecting: string | null = null
  redirects = Number.POSITIVE_INFINITY
  /** While set, every request is held until it settles: a service that hangs. */
  holding: Promise<void> | null = null
  /** A test's change to a saved answer, given a copy of it and the query it answers. */
  edit: ((answer: Record<string, unknown>, query: Query) => unknown) | null = null
  private readonly answers = saved()
  private site: FakeSite | null = null

  static async start(): Promise<FakeLayer> {
    const layer = new FakeLayer()
    layer.site = await FakeSite.start((request, response) => layer.serve(request, response))
    return layer
  }

  get origin(): string {
    return this.site?.origin ?? ''
  }

  get agents(): string[] {
    return this.site?.agents ?? []
  }

  /** Once a request has arrived; past two seconds without one, the test fails rather than hangs. */
  async firstRequest(): Promise<void> {
    const until = performance.now() + 2_000
    while (this.seen.length === 0) {
      if (performance.now() > until) assert.fail('the layer was never asked')
      await sleep(5)
    }
  }

  /** How many queries had every parameter of wanted. */
  asked(wanted: Query): number {
    return this.seen.filter((q) => Object.entries(wanted).every(([k, v]) => q[k] === v)).length
  }

  close(): Promise<void> {
    return this.site?.close() ?? Promise.resolve()
  }

  private serve(request: IncomingMessage, response: ServerResponse): void {
    const url = new URL(request.url ?? '/', this.origin)
    const query = Object.fromEntries(url.searchParams)
    this.seen.push(query)
    this.arrived.push(performance.now())
    if ((request.url ?? '').length > LONGEST_URL) {
      page(response, 404, '<title>404 - File or directory not found.</title>')
      return
    }
    if (this.holding === null) {
      void this.answer(response, url)
      return
    }
    void this.holding.then(() => {
      if (!response.destroyed) void this.answer(response, url)
    })
  }

  private async answer(response: ServerResponse, url: URL): Promise<void> {
    if (this.redirecting !== null && this.redirects-- > 0) {
      redirect(
        response,
        this.redirecting === HERE ? `${url.pathname}${url.search}` : this.redirecting,
      )
    } else if (this.challenging) {
      response.writeHead(403, { 'content-type': 'text/html', 'cf-mitigated': 'challenge' })
      response.end('<!doctype html><title>Just a moment...</title>')
    } else if (this.refusing !== 0) page(response, this.refusing, '')
    // Counted down only once past a refusal, so a fault's count is the faults answered.
    else if (this.failing-- > 0) page(response, this.fault, '')
    else if (this.thenRefusing !== 0) page(response, this.thenRefusing, '')
    else if (this.answering !== null) page(response, 200, this.answering)
    else if (url.pathname !== `${LAYER_PATH}/query`) page(response, 404, '')
    else await this.saved(response, url)
  }

  private async saved(response: ServerResponse, url: URL): Promise<void> {
    const query = Object.fromEntries(url.searchParams)
    const key = canonical(query)
    let answer = this.answers.get(key)
    if (answer === undefined && RECORDING !== null) answer = await record(query, url)
    if (answer === undefined) {
      answer = { error: { code: 400, message: 'no fixture', details: [`no fixture for ${key}`] } }
    }
    const copy = structuredClone(answer) as Record<string, unknown>
    const body = this.edit === null ? copy : this.edit(copy, query)
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify(body))
  }
}

/** The real service's answer to query, saved as a fixture under its query's hash. */
async function record(query: Query, url: URL): Promise<unknown> {
  const real = new URL(`${PRODUCTION}/query${url.search}`)
  const answer = await (RECORDING as Reader).read(real, new AbortController().signal, (body) =>
    JSON.parse(body),
  )
  const name = createHash('sha256').update(canonical(query)).digest('hex').slice(0, 16)
  writeFileSync(
    new URL(`${name}.json`, FIXTURES),
    `${JSON.stringify({ query, answer }, null, 1)}\n`,
  )
  return answer
}
