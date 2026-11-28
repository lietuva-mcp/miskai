import { QueryError } from '#errors/query-error'
import { RefusedError } from '#errors/refused-error'
import { TooManyRowsError } from '#errors/too-many-rows-error'
import type { ToolError } from '#errors/tool-error'
import { UnreadableError } from '#errors/unreadable-error'
import { isRecord } from '#mcp/server'
import type { Reader } from '#site/reader'

/** A query's parameters, as ArcGIS REST's query operation takes them; f is json unless asked otherwise. */
export type Params = Record<string, string>

/** A point in WGS 84, as the service answers a centroid asked in outSR 4326. */
export type Centroid = { x: number; y: number }

/** One feature of an answer: its attributes, and its centroid where it was asked for. */
export type Feature = { attributes: Record<string, unknown>; centroid: Centroid | null }

/** The most features the service answers to one query (its maxRecordCount, 2026-11-28). */
export const MAX_RECORDS = 2000

/** VMT's felling-permit layer (lkmp_data_polygons), asked through its query operation, one paced request at a time. */
export class Layer {
  private readonly at: URL
  private readonly reader: Reader

  constructor(layer: URL, reader: Reader) {
    this.at = new URL(`${layer.pathname.replace(/\/$/, '')}/query`, layer)
    this.reader = reader
  }

  /** The service's answer to params, an error it answers inside a 200 thrown as one. */
  async answer(params: Params, signal: AbortSignal): Promise<Record<string, unknown>> {
    const target = new URL(this.at)
    target.search = new URLSearchParams({ f: 'json', ...params }).toString()
    return await this.reader.read(target, signal, answerOf)
  }

  /** The features params asks for; whole is whether a cut answer is an error, as it is where all were needed. */
  async features(
    params: Params,
    signal: AbortSignal,
    whole: boolean,
  ): Promise<{ features: Feature[]; cut: boolean }> {
    const answer = await this.answer(params, signal)
    const features = answer.features
    if (!Array.isArray(features)) throw new UnreadableError()
    const cut = answer.exceededTransferLimit === true
    if (cut && whole) throw new TooManyRowsError(features.length)
    return { features: features.map(featureOf), cut }
  }

  /** How many features params's where and geometry select. */
  async count(params: Params, signal: AbortSignal): Promise<number> {
    const { count } = await this.answer({ ...params, returnCountOnly: 'true' }, signal)
    if (typeof count !== 'number' || !Number.isSafeInteger(count)) throw new UnreadableError()
    return count
  }
}

function answerOf(body: string): Record<string, unknown> {
  let answer: unknown
  try {
    answer = JSON.parse(body)
  } catch {
    throw new UnreadableError()
  }
  if (!isRecord(answer)) throw new UnreadableError()
  if (answer.error !== undefined) throw serviceError(answer.error)
  return answer
}

/**
 * An error the service answered inside a 200: a fault is asked once more as an HTTP fault is, a query it would not
 * take is said with its details, anything else (a 403, 498 or 499 for a layer no longer public) is a refusal.
 */
function serviceError(error: unknown): ToolError {
  const code = isRecord(error) && typeof error.code === 'number' ? error.code : 0
  // The reader asks a refusal whose code is a fault once more, as it does one in the status.
  if (code !== 400) return new RefusedError(code, 1)
  const details = isRecord(error) && Array.isArray(error.details) ? error.details : []
  return new QueryError(code, details.filter((detail) => typeof detail === 'string').join('; '))
}

function featureOf(feature: unknown): Feature {
  if (!isRecord(feature) || !isRecord(feature.attributes)) throw new UnreadableError()
  const { centroid } = feature
  if (centroid === undefined || centroid === null) {
    return { attributes: feature.attributes, centroid: null }
  }
  if (!isRecord(centroid) || !finite(centroid.x) || !finite(centroid.y)) throw new UnreadableError()
  return { attributes: feature.attributes, centroid: { x: centroid.x, y: centroid.y } }
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}
