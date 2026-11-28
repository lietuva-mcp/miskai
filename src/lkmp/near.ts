import { ArgumentError } from '#errors/argument-error'
import { TooManyRowsError } from '#errors/too-many-rows-error'
import { UnreadableError } from '#errors/unreadable-error'
import { limitFrom, numberFrom, type Valid, validFrom } from '#lkmp/args'
import { PERMIT_COLUMNS, PERMIT_FIELDS, type Permit, permitOf } from '#lkmp/fields'
import { FILTER_PROPERTIES, FILTERING, type Filters, filtered, filtersFrom } from '#lkmp/filters'
import { distanceKm, LITHUANIA, type Point } from '#lkmp/geo'
import { type Feature, MAX_RECORDS, type Params } from '#lkmp/layer'
import { ANSWERED, type LkmpMap, readOnly, sourceLine, VALIDITY, validity } from '#lkmp/map'
import { type Column, lines, markdown, table } from '#lkmp/markdown'
import { allOf, validWhere } from '#lkmp/where'
import type { Tool } from '#mcp/server'

export const MAX_RADIUS_KM = 25
const MIN_RADIUS_KM = 0.1
const DEFAULT_PERMITS = 20
const MAX_PERMITS = 50

/**
 * The most centroids asked at once, well under the service's 2000: past it, they are asked within a smaller circle
 * holding about this many, which holds the nearest just as the whole circle does.
 */
const FITTING = 1500

type Near = { point: Point; radiusKm: number; limit: number; valid: Valid }

/** A permit in the circle as its centroid's query answers it: enough to order it and find it in full. */
type Candidate = { objectId: number; centroid: Point; distance: number; from: number }

/** A permit near the point, and how far its polygon's centroid is. */
type Nearby = { permit: Permit; distanceKm: number; centroid: Point }

/**
 * How an answer orders the permits near the point: what its lines say of it, what it asks of the service, how it
 * compares two, and how it checks that a cut answer still holds the first of them.
 */
type Order = {
  said: string
  asked: (near: Near, count: number) => Params
  compare: (a: Candidate, b: Candidate) => number
  holds: (ordered: Candidate[], limit: number, cut: boolean) => boolean
}

/** Nearest first: every centroid within the circle, or within a smaller one past FITTING, which holds the nearest. */
const NEAREST: Order = {
  said: 'nearest first',
  asked: (near, count) => {
    const fits = count <= FITTING
    const km = fits
      ? near.radiusKm
      : Math.floor(near.radiusKm * Math.sqrt(FITTING / count) * 1000) / 1000
    return { ...around(near.point, km), outFields: 'ObjectId' }
  },
  compare: (a, b) => a.distance - b.distance || a.objectId - b.objectId,
  holds: (_ordered, _limit, cut) => !cut,
}

/**
 * Newest first by the day validity starts, then nearest: the service orders the circle's centroids by that day, so
 * a cut answer still holds the newest, unless the day the first limit end on goes on past the cut.
 */
const NEWEST: Order = {
  said: 'newest first by Valid from, then nearest',
  asked: (near) => ({
    ...around(near.point, near.radiusKm),
    outFields: 'ObjectId,galioja_nuo',
    orderByFields: 'galioja_nuo DESC',
  }),
  compare: (a, b) => b.from - a.from || NEAREST.compare(a, b),
  holds: (ordered, limit, cut) => {
    const last = ordered.at(-1)
    const kept = ordered[Math.min(limit, ordered.length) - 1]
    return !cut || last === undefined || kept === undefined || kept.from > last.from
  },
}

const NEARBY_COLUMNS: Column<Nearby>[] = [
  { label: 'Distance (km)', value: (n) => n.distanceKm },
  { label: 'Centroid', value: (n) => `${n.centroid.latitude}, ${n.centroid.longitude}` },
  ...PERMIT_COLUMNS.map((column) => ({
    label: column.label,
    value: (n: Nearby) => column.value(n.permit),
  })),
]

export function permitsNearTool(map: LkmpMap): Tool {
  return {
    name: 'miskai_permits_near',
    description:
      "Felling permits near a point, from VMT's live map of permits (atvira.amvmt.lt, updated daily): how many " +
      `have a polygon within radius_km (${MIN_RADIUS_KM} to ${MAX_RADIUS_KM}) of it, and ${DEFAULT_PERMITS} of ` +
      `them unless limit says (at most ${MAX_PERMITS}): the nearest, nearest first, or with issued_since the ` +
      'newest, newest first by the day their validity starts and then nearest. Each with its distance in km from ' +
      "the point to its polygon's centroid, the centroid (latitude, longitude), its id, validity, area (ha), volume " +
      `(m³), dominant species, cutting kind, ownership and the rest of its fields. ${FILTERING} ${VALIDITY} ` +
      `${ANSWERED} The point is WGS 84 latitude and longitude in Lithuania; this tool finds no place by its name. ` +
      "One permit's polygon is miskai_permit.",
    inputSchema: {
      type: 'object',
      properties: {
        latitude: {
          type: 'number',
          minimum: LITHUANIA.latitude.min,
          maximum: LITHUANIA.latitude.max,
        },
        longitude: {
          type: 'number',
          minimum: LITHUANIA.longitude.min,
          maximum: LITHUANIA.longitude.max,
        },
        radius_km: { type: 'number', minimum: MIN_RADIUS_KM, maximum: MAX_RADIUS_KM },
        ...FILTER_PROPERTIES,
        limit: { type: 'integer', minimum: 1, maximum: MAX_PERMITS },
        valid_on: { type: 'string', description: 'A day, YYYY-MM-DD: permits valid on it.' },
      },
      required: ['latitude', 'longitude', 'radius_km'],
    },
    annotations: readOnly('Felling permits near a point'),
    async handle(args, signal) {
      const near = nearFrom(args, map.today())
      const filters = await filtersFrom(args, map, signal)
      const order = filters.issuedSince === null ? NEAREST : NEWEST
      const where = allOf([...filters.clauses, validWhere(near.valid)])
      const count = await map.layer.count({ where, ...around(near.point, near.radiusKm) }, signal)
      const permits = count === 0 ? [] : await ordered(map, { near, where, count, order }, signal)
      return markdown([
        `## Felling permits within ${placeOf(near)}`,
        count === 0 ? none(near, filters) : found({ near, filters, count, order }, permits),
        sourceLine(map.today()),
      ])
    },
  }
}

function placeOf(near: Near): string {
  return `${near.radiusKm} km of ${near.point.latitude}, ${near.point.longitude}`
}

function none(near: Near, filters: Filters): string {
  return `No permits within ${placeOf(near)}${filtered(filters)} are valid ${validity(near.valid)}.`
}

function found(
  { near, filters, count, order }: { near: Near; filters: Filters; count: number; order: Order },
  permits: Nearby[],
): string {
  const said = lines([
    ['Valid', validity(near.valid)],
    ...filters.lines,
    [`Permits within ${near.radiusKm} km`, count],
    ['Order', order.said],
    ['Shown', permits.length],
  ])
  return `${said}\n\n${table(NEARBY_COLUMNS, permits)}`
}

function nearFrom(args: Record<string, unknown>, today: string): Near {
  const latitude = numberFrom(args, 'latitude', LITHUANIA.latitude)
  const longitude = numberFrom(args, 'longitude', LITHUANIA.longitude)
  const radiusKm = numberFrom(args, 'radius_km', { min: MIN_RADIUS_KM, max: MAX_RADIUS_KM })
  if (latitude === null || longitude === null || radiusKm === null) {
    throw new ArgumentError('latitude, longitude and radius_km are each needed')
  }
  return {
    point: { latitude, longitude },
    radiusKm,
    limit: limitFrom(args, { fallback: DEFAULT_PERMITS, max: MAX_PERMITS }),
    valid: validFrom(args, today),
  }
}

/** The polygons within km of point, as a query's geometry asks them. */
function around(point: Point, km: number): Params {
  return {
    geometry: `${point.longitude},${point.latitude}`,
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    distance: String(km),
    units: 'esriSRUnit_Kilometer',
  }
}

/** The first permits in order's order: the circle's centroids, ordered here, then the first of them in full. */
async function ordered(
  map: LkmpMap,
  { near, where, count, order }: { near: Near; where: string; count: number; order: Order },
  signal: AbortSignal,
): Promise<Nearby[]> {
  const { features, cut } = await map.layer.features(
    {
      where,
      ...order.asked(near, count),
      returnGeometry: 'false',
      returnCentroid: 'true',
      outSR: '4326',
      geometryPrecision: '5',
      resultRecordCount: String(MAX_RECORDS),
    },
    signal,
    false,
  )
  const candidates = features.map((feature) => candidateOf(feature, near.point)).sort(order.compare)
  if (!order.holds(candidates, near.limit, cut)) throw new TooManyRowsError(features.length)
  const first = candidates.slice(0, near.limit)
  const details = await map.layer.features(
    {
      objectIds: first.map((c) => c.objectId).join(','),
      outFields: `ObjectId,${PERMIT_FIELDS}`,
      returnGeometry: 'false',
    },
    signal,
    true,
  )
  const permits = new Map(
    details.features.map((f) => [f.attributes.ObjectId, permitOf(f.attributes)]),
  )
  return first.map((c) => {
    const permit = permits.get(c.objectId)
    if (permit === undefined) throw new UnreadableError()
    return { permit, distanceKm: c.distance, centroid: c.centroid }
  })
}

function candidateOf(feature: Feature, point: Point): Candidate {
  const { ObjectId: objectId, galioja_nuo: from = 0 } = feature.attributes
  if (typeof objectId !== 'number' || typeof from !== 'number' || feature.centroid === null) {
    throw new UnreadableError()
  }
  const centroid = { latitude: feature.centroid.y, longitude: feature.centroid.x }
  return { objectId, centroid, distance: distanceKm(point, centroid), from }
}
