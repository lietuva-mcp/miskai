import { ArgumentError } from '#errors/argument-error'
import { NoPermitError } from '#errors/no-permit-error'
import { UnreadableError } from '#errors/unreadable-error'
import { PERMIT_FIELDS, type Permit, permitOf } from '#lkmp/fields'
import { type LkmpMap, readOnly, sourceLine } from '#lkmp/map'
import { lines, markdown } from '#lkmp/markdown'
import { isRecord, type Tool } from '#mcp/server'

/** A permit to show in the tool's words: a clear-cut of 0.7 ha of pine in Varėna district. */
const EXAMPLE_ID = 12604589

/**
 * The polygon as the service simplifies it: its vertices within about 5 m of the outline (0.00005°), each to five
 * decimals, about a metre. The largest valid permit's polygon, 27 km round, is some 9 KB so (2026-11-28).
 */
const SIMPLIFIED = { outSR: '4326', geometryPrecision: '5', maxAllowableOffset: '0.00005' }

export function permitTool(map: LkmpMap): Tool {
  return {
    name: 'miskai_permit',
    description:
      "One felling permit's polygon on VMT's live map of permits (atvira.amvmt.lt, updated daily), by its id, " +
      `such as ${EXAMPLE_ID}, as the other miskai tools answer it: all its fields as Markdown **Label:** lines, ` +
      'values as the map gives them in Lithuanian (Cadastral number — for a state forest, Regeneration, Unit or ' +
      'Forest district — where the map names none), and its polygon as a GeoJSON geometry in WGS 84, simplified ' +
      'to about 5 m. Answered whether or not it is still valid or was cancelled: its status and validity say.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'integer', minimum: 1, description: `Such as ${EXAMPLE_ID}.` } },
      required: ['id'],
    },
    annotations: readOnly('One felling permit and its polygon'),
    async handle(args, signal) {
      const { id } = args
      if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) {
        throw new ArgumentError(`id must be a permit's id, a whole number such as ${EXAMPLE_ID}`)
      }
      const answer = await map.layer.answer(
        {
          where: `id = ${id}`,
          outFields: PERMIT_FIELDS,
          returnGeometry: 'true',
          ...SIMPLIFIED,
          f: 'geojson',
        },
        signal,
      )
      const features = answer.features
      if (!Array.isArray(features)) throw new UnreadableError()
      const [feature] = features
      if (feature === undefined) throw new NoPermitError(id)
      if (!isRecord(feature) || !isRecord(feature.properties)) throw new UnreadableError()
      const permit = permitOf(feature.properties)
      const geometry = JSON.stringify(geometryOf(feature.geometry))
      return markdown([
        `## Felling permit ${permit.id}`,
        ...described(permit),
        '### Polygon',
        `\`\`\`geojson\n${geometry}\n\`\`\``,
        sourceLine(map.today()),
      ])
    },
  }
}

/** A polygon's GeoJSON geometry, as the service wrote it: anything else is not the layer's. */
function geometryOf(geometry: unknown): Record<string, unknown> {
  if (!isRecord(geometry) || !Array.isArray(geometry.coordinates)) throw new UnreadableError()
  if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') throw new UnreadableError()
  return { type: geometry.type, coordinates: geometry.coordinates }
}

/** The permit's fields as **Label:** lines, a ### heading for each group of them. */
function described(p: Permit): string[] {
  return [
    '### Permit',
    lines([
      ['ID', p.id],
      ['Type', p.type],
      ['Status', p.status],
      ['Valid from', p.valid_from],
      ['Valid to', p.valid_to],
    ]),
    '### Place',
    lines([
      ['Cadastral number', p.cadastral_number],
      ['Municipality', p.municipality],
      ['Unit', p.unit],
      ['Forest district', p.forest_district],
      ['Quarter', p.quarter],
      ['Plots', p.plots],
    ]),
    '### Cutting',
    lines([
      ['Cutting kind', p.cutting_kind],
      ['Area (ha)', p.area_ha],
      ['Volume (m³)', p.volume_m3],
      ['Species', p.species],
      ['Regeneration', p.regeneration],
      ['Ownership', p.ownership],
    ]),
  ]
}
