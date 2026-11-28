import { ArgumentError } from '#errors/argument-error'
import { UnreadableError } from '#errors/unreadable-error'
import { limitFrom, numberFrom, type Valid, validFrom } from '#lkmp/args'
import { PERMIT_COLUMNS, PERMIT_FIELDS, type Permit, permitOf } from '#lkmp/fields'
import { distanceKm, LITHUANIA, type Point } from '#lkmp/geo'
import { MAX_RECORDS, type Params } from '#lkmp/layer'
import { ANSWERED, type LkmpMap, readOnly, sourceLine, VALIDITY, validity } from '#lkmp/map'
import { type Column, lines, markdown, table } from '#lkmp/markdown'
import { validWhere } from '#lkmp/where'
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

/** A permit near the point, and how far its polygon's centroid is. */
type Nearby = { permit: Permit; distanceKm: number; centroid: Point }

/** A nearby permit's columns: how far, where, then the permit's own. */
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
      `have a polygon within radius_km (${MIN_RADIUS_KM} to ${MAX_RADIUS_KM}) of it, and the nearest of them, ` +
      `${DEFAULT_PERMITS} unless limit says (at most ${MAX_PERMITS}), nearest first, each with distance_km from ` +
      "the point to its polygon's centroid (latitude, longitude), its id, validity, area (ha), volume (m³), " +
      `dominant species, cutting kind, ownership and the rest of its fields. ${VALIDITY} ${ANSWERED} The point ` +
      "is WGS 84 latitude and longitude in Lithuania; this tool finds no place by its name. One permit's polygon is " +
      'miskai_permit.',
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
        limit: { type: 'integer', minimum: 1, maximum: MAX_PERMITS },
        valid_on: { type: 'string', description: 'A day, YYYY-MM-DD: permits valid on it.' },
      },
      required: ['latitude', 'longitude', 'radius_km'],
    },
    annotations: readOnly('Felling permits near a point'),
    async handle(args, signal) {
      const near = nearFrom(args, map.today())
      const where = validWhere(near.valid)
      const count = await map.layer.count({ where, ...around(near.point, near.radiusKm) }, signal)
      const permits = count === 0 ? [] : await nearest(map, { near, where, count }, signal)
      const place = `${near.radiusKm} km of ${near.point.latitude}, ${near.point.longitude}`
      const found =
        count === 0
          ? `No permits within ${place} are valid ${validity(near.valid)}.`
          : `${lines([
              ['Valid', validity(near.valid)],
              [`Permits within ${near.radiusKm} km`, count],
              ['Nearest', permits.length],
            ])}\n\n${table(NEARBY_COLUMNS, permits)}`
      return markdown([`## Felling permits within ${place}`, found, sourceLine(map.today())])
    },
  }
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

/** The nearest permits: every centroid within the circle, or a smaller one past FITTING, then the nearest in full. */
async function nearest(
  map: LkmpMap,
  { near, where, count }: { near: Near; where: string; count: number },
  signal: AbortSignal,
): Promise<Nearby[]> {
  const km =
    count <= FITTING
      ? near.radiusKm
      : Math.floor(near.radiusKm * Math.sqrt(FITTING / count) * 1000) / 1000
  const { features } = await map.layer.features(
    {
      where,
      ...around(near.point, km),
      outFields: 'ObjectId',
      returnGeometry: 'false',
      returnCentroid: 'true',
      outSR: '4326',
      geometryPrecision: '5',
      resultRecordCount: String(MAX_RECORDS),
    },
    signal,
    true,
  )
  const closest = features
    .map((feature) => {
      const objectId = feature.attributes.ObjectId
      if (typeof objectId !== 'number' || feature.centroid === null) throw new UnreadableError()
      const centroid = { latitude: feature.centroid.y, longitude: feature.centroid.x }
      return { objectId, centroid, distance: distanceKm(near.point, centroid) }
    })
    .sort((a, b) => a.distance - b.distance || a.objectId - b.objectId)
    .slice(0, near.limit)
  const details = await map.layer.features(
    {
      objectIds: closest.map((c) => c.objectId).join(','),
      outFields: `ObjectId,${PERMIT_FIELDS}`,
      returnGeometry: 'false',
    },
    signal,
    true,
  )
  const permits = new Map(
    details.features.map((f) => [f.attributes.ObjectId, permitOf(f.attributes)]),
  )
  return closest.map((c) => {
    const permit = permits.get(c.objectId)
    if (permit === undefined) throw new UnreadableError()
    return { permit, distanceKm: c.distance, centroid: c.centroid }
  })
}
