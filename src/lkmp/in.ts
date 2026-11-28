import { ArgumentError } from '#errors/argument-error'
import { UnreadableError } from '#errors/unreadable-error'
import { limitFrom, textFrom, validFrom } from '#lkmp/args'
import { measured, PERMIT_COLUMNS, PERMIT_FIELDS, permitOf } from '#lkmp/fields'
import { FILTER_PROPERTIES, FILTERING, type Filters, filtered, filtersFrom } from '#lkmp/filters'
import type { Feature } from '#lkmp/layer'
import { ANSWERED, type LkmpMap, readOnly, sourceLine, VALIDITY, validity } from '#lkmp/map'
import { type Column, lines, markdown, table } from '#lkmp/markdown'
import { municipalityCode, municipalityName } from '#lkmp/municipalities'
import { Field } from '#lkmp/vocabulary'
import { allOf, literal, validWhere } from '#lkmp/where'
import type { Tool } from '#mcp/server'

const DEFAULT_PERMITS = 10
const MAX_PERMITS = 50

/** A group of permits by one value of a field, as the service counts and sums it; area and volume null for none. */
type Group = { name: string | null; count: number; area: number | null; volume: number | null }

/** The area asked and the filters on it: what the answer calls them, and their where clauses. */
type Selection = { title: string; filters: Filters; clauses: string[] }

/** The statistics asked of the area and of each group: count, and the area and volume summed. */
const STATISTICS = JSON.stringify([
  { statisticType: 'count', onStatisticField: 'ObjectId', outStatisticFieldName: 'n' },
  { statisticType: 'sum', onStatisticField: 'kertamas_plotas', outStatisticFieldName: 'ha' },
  { statisticType: 'sum', onStatisticField: 'turis', outStatisticFieldName: 'm3' },
])

function groupColumns(label: string): Column<Group>[] {
  return [
    { label, value: (g) => g.name },
    { label: 'Permits', value: (g) => g.count },
    { label: 'Area (ha)', value: (g) => g.area },
    { label: 'Volume (m³)', value: (g) => g.volume },
  ]
}

export function permitsInTool(map: LkmpMap): Tool {
  return {
    name: 'miskai_permits_in',
    description:
      "A summary of the felling permits in one area, from VMT's live map of permits (atvira.amvmt.lt, updated " +
      'daily), as the service itself counts and sums them: in a municipality, a State Forest Enterprise unit ' +
      `(padalinys) or a forest district (girininkija, with its unit where two share a name). ${FILTERING} How ` +
      'many there are, their total area (ha) and volume (m³), to two decimals, the same by cutting kind and by ' +
      `species, and the newest of them in full, ${DEFAULT_PERMITS} unless limit says (at most ${MAX_PERMITS}). ` +
      `Areas are matched in any case too. ${VALIDITY} ${ANSWERED}`,
    inputSchema: {
      type: 'object',
      properties: {
        municipality: {
          type: 'string',
          description:
            'A municipality in genitive, such as "Varėnos rajono", or its code, such as 38.',
        },
        unit: { type: 'string', description: 'A unit (padalinys), such as "Varėnos".' },
        forest_district: { type: 'string', description: 'A forest district, such as "Matuizų".' },
        ...FILTER_PROPERTIES,
        valid_on: { type: 'string', description: 'A day, YYYY-MM-DD: permits valid on it.' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_PERMITS },
      },
    },
    annotations: readOnly('Felling permits in an area, summed'),
    async handle(args, signal) {
      const valid = validFrom(args, map.today())
      const limit = limitFrom(args, { fallback: DEFAULT_PERMITS, max: MAX_PERMITS })
      const selection = await selectionFrom(args, map, signal)
      const where = allOf([...selection.clauses, validWhere(valid)])
      const summed = (by: string | null) => ({
        where,
        outStatistics: STATISTICS,
        ...(by === null ? {} : { groupByFieldsForStatistics: by }),
        returnGeometry: 'false',
      })
      const [all, kinds, species, newest] = await Promise.all([
        map.layer.features(summed(null), signal, true),
        map.layer.features(summed('kirtimo_rusis'), signal, true),
        map.layer.features(summed('vyraujantys_medziai'), signal, true),
        map.layer.features(
          {
            where,
            outFields: PERMIT_FIELDS,
            orderByFields: 'galioja_nuo DESC,id',
            resultRecordCount: String(limit),
            returnGeometry: 'false',
          },
          signal,
          false,
        ),
      ])
      const [total] = groups(all.features, null)
      const heading = `## Felling permits in ${selection.title}`
      if (total === undefined || total.count === 0) {
        const none = `No permits in ${selection.title}${filtered(selection.filters)} are valid ${validity(valid)}.`
        return markdown([heading, none, sourceLine(map.today())])
      }
      const permits = newest.features.map((feature) => permitOf(feature.attributes))
      return markdown([
        heading,
        lines([
          ['Valid', validity(valid)],
          ...selection.filters.lines,
          ['Permits', total.count],
          ['Area (ha)', total.area],
          ['Volume (m³)', total.volume],
        ]),
        '### By cutting kind',
        table(groupColumns('Cutting kind'), groups(kinds.features, 'kirtimo_rusis')),
        '### By species',
        table(groupColumns('Species'), groups(species.features, 'vyraujantys_medziai')),
        `### Newest ${permits.length}`,
        table(PERMIT_COLUMNS, permits),
        sourceLine(map.today()),
      ])
    },
  }
}

/** The area and filters the arguments name, each name resolved to the one the layer writes. */
async function selectionFrom(
  args: Record<string, unknown>,
  map: LkmpMap,
  signal: AbortSignal,
): Promise<Selection> {
  const asked = {
    municipality: args.municipality ?? null,
    unit: textFrom(args, 'unit'),
    district: textFrom(args, 'forest_district'),
  }
  const areas = [asked.municipality, asked.district ?? asked.unit].filter((a) => a !== null)
  if (areas.length !== 1) {
    throw new ArgumentError(
      'give one area: municipality, unit, or forest_district (with its unit if wanted)',
    )
  }
  const code = asked.municipality === null ? null : municipalityCode(asked.municipality)
  const filters = await filtersFrom(args, map, signal)
  const resolve = (field: Field, name: string | null) =>
    name === null ? Promise.resolve(null) : map.vocabulary.resolved(field, name, signal)
  const [unit, district] = await Promise.all([
    resolve(Field.unit, asked.unit),
    resolve(Field.district, asked.district),
  ])
  const area: string[] = []
  if (code !== null) area.push(`savivaldybe = ${code}`)
  if (unit !== null) area.push(`padalinys = ${literal(unit)}`)
  if (district !== null) area.push(`girininkija = ${literal(district)}`)
  return {
    title: titleOf({ code, unit, district }),
    filters,
    clauses: [...area, ...filters.clauses],
  }
}

/** The area as a heading names it: "Varėnos rajono savivaldybė", "Varėnos unit", "Merkinės forest district (Trakų unit)". */
function titleOf(area: {
  code: number | null
  unit: string | null
  district: string | null
}): string {
  if (area.code !== null) return municipalityName(area.code) ?? String(area.code)
  if (area.district === null) return `${area.unit} unit`
  return area.unit === null
    ? `${area.district} forest district`
    : `${area.district} forest district (${area.unit} unit)`
}

/** The service's groups, largest first, each named by its value of field, a group of none named null. */
function groups(features: Feature[], field: string | null): Group[] {
  return features
    .map((feature) => {
      const a = feature.attributes
      const name = field === null ? null : a[field]
      if (name !== null && typeof name !== 'string') throw new UnreadableError()
      if (typeof a.n !== 'number') throw new UnreadableError()
      const summed = (value: unknown) => (value === null ? null : measured(value))
      return { name: name ?? null, count: a.n, area: summed(a.ha), volume: summed(a.m3) }
    })
    .sort((x, y) => y.count - x.count || String(x.name).localeCompare(String(y.name), 'lt'))
}
