import { ChallengedError } from '#errors/challenged-error'
import { FaultError } from '#errors/fault-error'
import { RedirectedError } from '#errors/redirected-error'
import { RefusedError } from '#errors/refused-error'
import { TooLargeError } from '#errors/too-large-error'
import { TooManyRedirectsError } from '#errors/too-many-redirects-error'
import type { ToolError } from '#errors/tool-error'
import { UnreachableError } from '#errors/unreachable-error'
import { messageOf } from '#mcp/server'
import { Pacer } from '#site/pacer'

/** Well past any answer these queries ask for (the largest, a few thousand centroids, is some 300 KB). */
const ANSWER_LIMIT = 12 * 1024 * 1024
const TIMEOUT_MS = 20_000
const MAX_REDIRECTS = 3

/** The statuses a service answers now and then by itself, the same request answering a moment later. */
export const FAULTS: readonly number[] = [500, 502, 504]

/** The statuses that send a client to their Location. */
const REDIRECTS: readonly number[] = [301, 302, 303, 307, 308]

/**
 * An answer's body read for what it holds; it throws a RefusedError for an error the service answered inside a 200,
 * so a fault there is asked once more as a fault in the status is.
 */
export type Parse<T> = (body: string) => T

/**
 * Reads a service's answers paced, as an anonymous client: no cookie is kept, a redirect is followed only within
 * the origin asked, in its own turn, and a fault (500, 502, 504) is asked once more, a refusal never.
 */
export class Reader {
  private readonly pacer: Pacer
  private readonly userAgent: string

  constructor(pace: number, userAgent: string) {
    this.pacer = new Pacer(pace)
    this.userAgent = userAgent
  }

  /** What parse reads from the answer at target. A fault is asked once more, in its turn; a refusal never is. */
  async read<T>(target: URL, signal: AbortSignal, parse: Parse<T>): Promise<T> {
    try {
      return parse(await this.body(target, signal))
    } catch (error) {
      if (!(error instanceof RefusedError) || !FAULTS.includes(error.status)) throw error
    }
    try {
      return parse(await this.body(target, signal))
    } catch (error) {
      if (!(error instanceof RefusedError)) throw error
      if (FAULTS.includes(error.status)) throw new FaultError(error.status)
      throw new RefusedError(error.status, 2)
    }
  }

  /** One request's body, and the redirects it is sent on within the target's own origin, each in its own turn. */
  private async body(target: URL, signal: AbortSignal): Promise<string> {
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

/** Why the service did not answer: a bot check, or a plain refusal (a fault among them, told apart by read). */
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

/** The caller giving up is theirs to see as it is; anything else failing the request is the service out of reach. */
function unreachable(error: unknown, signal: AbortSignal): unknown {
  if (signal.aborted) return error
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error
  return new UnreachableError(messageOf(cause))
}
