import { ChallengedError } from '#errors/challenged-error'
import { FaultError } from '#errors/fault-error'
import { RedirectedError } from '#errors/redirected-error'
import { RefusedError } from '#errors/refused-error'
import { TooLargeError } from '#errors/too-large-error'
import { TooManyRedirectsError } from '#errors/too-many-redirects-error'
import { TooManyRowsError } from '#errors/too-many-rows-error'
import type { ToolError } from '#errors/tool-error'
import { UnreachableError } from '#errors/unreachable-error'
import { UnreadableError } from '#errors/unreadable-error'
import { isRecord, messageOf } from '#mcp/server'
import { Pacer } from '#site/pacer'

/** The State Forest Service's felling-permit dataset, where every model this server reads lives. */
export const DATASET = '/datasets/gov/miskai/leidimai/'

/** Well past any answer these queries ask for (the largest, a model's whole classifier, is some 20 KB). */
const ANSWER_LIMIT = 12 * 1024 * 1024
const TIMEOUT_MS = 20_000
const MAX_REDIRECTS = 3

/**
 * The statuses the API answers now and then by itself, the same request answering a moment later (2026-11-28: two
 * of some forty requests): asked once more. A 403, 429 or 503 is the API refusing, and is not.
 */
const FAULTS: readonly number[] = [500, 502, 504]

/** The statuses that send a client to their Location. */
const REDIRECTS: readonly number[] = [301, 302, 303, 307, 308]

/**
 * One model of the dataset, a filter over it in Spinta's syntax (its string literals made by quoted), and the most
 * rows the answer may hold. More than limit is an error: the API's order would decide which are left out.
 */
export type Query = { model: string; filter: string; limit: number }

/** One row of an answer as its reader takes it, or an UnreadableError for a row of another shape. */
export type RowReader<T> = (row: unknown) => T

/** The open-data API (Spinta), asked for a model's rows one paced request at a time. */
export class Spinta {
  private readonly api: URL
  private readonly pacer: Pacer
  private readonly userAgent: string

  constructor(api: URL, pace: number, userAgent: string) {
    this.api = api
    this.pacer = new Pacer(pace)
    this.userAgent = userAgent
  }

  /** The rows query answers, each read by row. */
  async rows<T>(query: Query, row: RowReader<T>, signal: AbortSignal): Promise<T[]> {
    const target = new URL(this.api)
    target.pathname = `${this.api.pathname.replace(/\/$/, '')}${DATASET}${query.model}`
    // One row past the limit tells a full answer from one the limit cut.
    const limit = `limit(${query.limit + 1})`
    target.search = query.filter === '' ? limit : `${query.filter}&${limit}`
    const rows = rowsOf(await this.answer(target, signal))
    if (rows.length > query.limit) throw new TooManyRowsError(query.limit)
    return rows.map(row)
  }

  /** The body the API answers at target. A fault is asked once more, in its turn; a refusal never is. */
  private async answer(target: URL, signal: AbortSignal): Promise<string> {
    try {
      return await this.read(target, signal)
    } catch (error) {
      if (!(error instanceof RefusedError) || !FAULTS.includes(error.status)) throw error
    }
    try {
      return await this.read(target, signal)
    } catch (error) {
      if (!(error instanceof RefusedError)) throw error
      if (FAULTS.includes(error.status)) throw new FaultError(error.status)
      throw new RefusedError(error.status, 2)
    }
  }

  /** One request and the redirects it is sent on within the API's own origin, each in its own turn. */
  private async read(target: URL, signal: AbortSignal): Promise<string> {
    let at = target
    for (let redirects = 0; ; redirects++) {
      await this.pacer.wait(signal)
      const response = await this.fetch(at, signal)
      if (REDIRECTS.includes(response.status)) {
        await response.body?.cancel()
        const next = redirected(response.headers.get('location'), at)
        if (next === null || next.origin !== target.origin) throw new RedirectedError()
        if (redirects === MAX_REDIRECTS) throw new TooManyRedirectsError(MAX_REDIRECTS)
        at = next
        continue
      }
      if (response.status !== 200) {
        await response.body?.cancel()
        throw refusal(response)
      }
      return await limited(response, signal)
    }
  }

  private async fetch(target: URL, signal: AbortSignal): Promise<Response> {
    try {
      return await fetch(target, {
        headers: { 'user-agent': this.userAgent, accept: 'application/json' },
        redirect: 'manual',
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      })
    } catch (error) {
      throw unreachable(error, signal)
    }
  }
}

function redirected(location: string | null, from: URL): URL | null {
  if (location === null) return null
  try {
    return new URL(location, from)
  } catch {
    return null
  }
}

/** Why the API did not answer with rows: a bot check, or a plain refusal (a fault among them, to be told apart). */
function refusal(response: Response): ToolError {
  if (response.headers.get('cf-mitigated') === 'challenge') {
    return new ChallengedError(response.status)
  }
  return new RefusedError(response.status, 1)
}

async function limited(response: Response, signal: AbortSignal): Promise<string> {
  const chunks: Uint8Array[] = []
  let size = 0
  if (response.body === null) return ''
  try {
    for await (const chunk of response.body) {
      size += chunk.byteLength
      // Leaving the loop cancels the stream: the iterator holds its lock, so cancel() itself would throw.
      if (size > ANSWER_LIMIT) throw new TooLargeError(ANSWER_LIMIT)
      chunks.push(chunk)
    }
  } catch (error) {
    throw error instanceof TooLargeError ? error : unreachable(error, signal)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** The caller giving up is theirs to see as it is; anything else failing the request is the API out of reach. */
function unreachable(error: unknown, signal: AbortSignal): unknown {
  if (signal.aborted) return error
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error
  return new UnreachableError(messageOf(cause))
}

/** The _data an answer holds, its rows: anything else is not Spinta's answer, and no rows in its place would be. */
function rowsOf(body: string): unknown[] {
  let page: unknown
  try {
    page = JSON.parse(body)
  } catch {
    throw new UnreadableError()
  }
  if (!isRecord(page) || !Array.isArray(page._data)) throw new UnreadableError()
  return page._data
}

/** A row's fields: a row that is no object is the API's shape changed. */
export function fieldsOf(row: unknown): Record<string, unknown> {
  if (!isRecord(row)) throw new UnreadableError()
  return row
}

/** A text field, "" where it is null or left out. */
export function text(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new UnreadableError()
  return value
}

/** A text field every row has, or a reference every row makes: "" for it is not the API's row. */
export function required(value: string): string {
  if (value === '') throw new UnreadableError()
  return value
}

/** The row id a reference to another model's row holds, "" where it refers to none. */
export function idOf(value: unknown): string {
  if (value === undefined || value === null) return ''
  return text(fieldsOf(value)._id)
}

/** A number field every row has, sent as a number. */
export function amount(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  throw new UnreadableError()
}

/** What a reference names, from the rows it refers to: one naming nothing they hold is not the API's row. */
export function known<T>(names: Map<string, T>, id: string): T {
  const name = names.get(id)
  if (name === undefined) throw new UnreadableError()
  return name
}

/** A whole-number field as the digits it is written with (the API sends 448.0 for 448); "" where it is left out. */
export function digits(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
  throw new UnreadableError()
}

/** What encodeURIComponent leaves as it is and a literal escapes too: all but letters, digits and -_.~ are. */
const SUB_DELIMS = /[!'()*]/g

/**
 * s as a Spinta string literal inside a query: quoted, then escaped whole, so an & | or ) in s is the literal's and
 * never ends the filter. s holds no quote nor backslash: the row ids it is made from are the API's own UUIDs.
 */
export function quoted(s: string): string {
  if (/["\\]/.test(s)) throw new UnreadableError()
  return encodeURIComponent(`"${s}"`).replace(
    SUB_DELIMS,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}
