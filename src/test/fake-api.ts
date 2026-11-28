import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { DATASET } from '#miskai/spinta'
import { FakeSite, json, page, redirect } from '#test/fake-site'
import { answered, queryOf, type Row } from '#test/spinta-query'

/**
 * The API's own rows, saved from get.data.gov.lt (2026-11-28) by asking it what this server asks, for five parcels:
 * 5380/0003:2, 4567/0003:116, 4301/0001:120, 3833/0009:152 and 1000/0001:1, which holds no permits. Each model's
 * classifiers are whole; Leidimas-changes is the dataset's last change to its permits.
 */
const FIXTURES = new URL('../../fixtures/', import.meta.url)

/** The last change the API answers in place of a model's rows. */
const CHANGES = 'Leidimas/:changes/-1'

function saved(): Map<string, Row[]> {
  const models = new Map<string, Row[]>()
  for (const file of readdirSync(FIXTURES).filter((name) => name.endsWith('.json'))) {
    const answer = JSON.parse(readFileSync(new URL(file, FIXTURES), 'utf8')) as { _data: Row[] }
    models.set(file.replace(/\.json$/, '').replace('-changes', `/:changes/-1`), answer._data)
  }
  return models
}

/** data.gov.lt's API on 127.0.0.1, answering the saved rows as Spinta would, every query recorded. */
export class FakeApi {
  /** Each query as Model?filter, its escapes decoded. */
  readonly seen: string[] = []
  /** Each query as sent, before its escapes are decoded. */
  readonly raw: string[] = []
  /** When each request arrived, by performance.now(). */
  readonly arrived: number[] = []
  /** Rows a test adds to a model's saved ones, after them. */
  readonly extra = new Map<string, Row[]>()
  /** The status every request is answered with instead of rows, when not 0. */
  refusing = 0
  /** Every request answered 403 with a bot check, as a site behind Cloudflare challenges. */
  challenging = false
  /** How many requests in a row are answered fault before rows are, as the real API does now and then. */
  failing = 0
  fault = 500
  /** The status answered once failing runs out, instead of rows, when not 0. */
  thenRefusing = 0
  /** A body answered to every request in place of rows: an outage page, or an API that changed its shape. */
  answering: string | null = null
  /** Where requests are redirected to, while redirects lasts. */
  redirecting: string | null = null
  redirects = Number.POSITIVE_INFINITY
  /** While set, every request is held until it settles: an API that hangs. */
  holding: Promise<void> | null = null
  private readonly models = saved()
  private site: FakeSite | null = null

  static async start(): Promise<FakeApi> {
    const api = new FakeApi()
    api.site = await FakeSite.start((request, response) => api.serve(request, response))
    return api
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
      if (performance.now() > until) assert.fail('the API was never asked')
      await sleep(5)
    }
  }

  /** How many queries held fragment, decoded. */
  asked(fragment: string): number {
    return this.seen.filter((q) => q.includes(fragment)).length
  }

  /** A model's saved rows, the ones a test builds its own from. */
  rowsOf(model: string): Row[] {
    return this.models.get(model) ?? []
  }

  close(): Promise<void> {
    return this.site?.close() ?? Promise.resolve()
  }

  private serve(request: IncomingMessage, response: ServerResponse): void {
    const target = request.url ?? '/'
    const at = target.indexOf('?')
    const raw = at < 0 ? '' : target.slice(at + 1)
    const path = at < 0 ? target : target.slice(0, at)
    let search: string
    try {
      search = decodeURIComponent(raw)
    } catch {
      page(response, 400, '')
      return
    }
    const model = path.startsWith(DATASET) ? path.slice(DATASET.length) : path
    this.seen.push(`${model}?${search}`)
    this.raw.push(raw)
    this.arrived.push(performance.now())
    if (this.holding === null) {
      this.answer(response, model, search)
      return
    }
    void this.holding.then(() => {
      if (!response.destroyed) this.answer(response, model, search)
    })
  }

  private answer(response: ServerResponse, model: string, search: string): void {
    if (this.redirecting !== null && this.redirects-- > 0) redirect(response, this.redirecting)
    else if (this.challenging) {
      response.writeHead(403, { 'content-type': 'text/html', 'cf-mitigated': 'challenge' })
      response.end('<!doctype html><title>Just a moment...</title>')
    } else if (this.refusing !== 0) page(response, this.refusing, '')
    // Counted down only once past a refusal, so a fault's count is the faults answered.
    else if (this.failing-- > 0) page(response, this.fault, '')
    else if (this.thenRefusing !== 0) page(response, this.thenRefusing, '')
    else if (this.answering !== null) page(response, 200, this.answering)
    else this.rows(response, model, search)
  }

  /** The rows the query asks, as Spinta answers them; a query it would not read, or a model it lacks, its error. */
  private rows(response: ServerResponse, model: string, search: string): void {
    const query = queryOf(search)
    const rows = this.models.get(model)
    if (query === null) page(response, 400, '{"errors":[{"code":"UnknownMethod"}]}')
    else if (rows === undefined) page(response, 404, '{"errors":[{"code":"ModelNotFound"}]}')
    else {
      const held = [...rows, ...(this.extra.get(model) ?? [])]
      json(response, { _data: model === CHANGES ? held : answered(held, query) })
    }
  }
}
