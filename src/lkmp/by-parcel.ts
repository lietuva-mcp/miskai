import { ArgumentError } from '#errors/argument-error'
import { TooManyPermitsError } from '#errors/too-many-permits-error'
import { numberFrom, textFrom, validFrom } from '#lkmp/args'
import { PERMIT_COLUMNS, PERMIT_FIELDS, type Permit, permitOf } from '#lkmp/fields'
import { ANSWERED, type LkmpMap, readOnly, sourceLine, VALIDITY, validity } from '#lkmp/map'
import { lines, markdown, table } from '#lkmp/markdown'
import { EXAMPLE_PARCEL, parcelFrom } from '#lkmp/parcel'
import { Field } from '#lkmp/vocabulary'
import { allOf, literal, validWhere } from '#lkmp/where'
import type { Tool } from '#mcp/server'

/** The permits one answer holds: a parcel or a quarter has far fewer valid at once. */
export const MAX_PERMITS = 100

/** Where to look: what the answer names it, its where clause, and what of its permits it keeps. */
type Place = {
  title: string
  where: string
  keeps: (permit: Permit) => boolean
}

export function permitsByParcelTool(map: LkmpMap): Tool {
  return {
    name: 'miskai_permits_by_parcel',
    description:
      "Felling permits (leidimai kirsti mišką) on one place, from VMT's live map of permits " +
      "(atvira.amvmt.lt, updated daily): a private forest by its land parcel's cadastral number, such as " +
      `${EXAMPLE_PARCEL}, or any forest, a state one too, by its forest district (girininkija), quarter ` +
      '(kvartalas) and, if wanted, plot (sklypas) and the State Forest Enterprise unit (padalinys) the district ' +
      'is in, where two districts share a name. Each permit with its id, type, status, validity, cadastral ' +
      'number, municipality, unit, district, quarter and plots, area (ha), volume (m³), dominant species, ' +
      `cutting kind, regeneration and ownership, newest first. ${VALIDITY} ${ANSWERED} Up to ${MAX_PERMITS} ` +
      "permits. One permit's polygon is miskai_permit.",
    inputSchema: {
      type: 'object',
      properties: {
        parcel: { type: 'string', description: `A cadastral number, such as ${EXAMPLE_PARCEL}.` },
        forest_district: { type: 'string', description: 'A forest district, such as "Matuizų".' },
        quarter: { type: 'integer', minimum: 1, description: 'The quarter in it, such as 388.' },
        plot: { type: 'string', description: 'A plot in the quarter, such as "312a".' },
        unit: { type: 'string', description: 'The unit the district is in, such as "Varėnos".' },
        valid_on: { type: 'string', description: 'A day, YYYY-MM-DD: permits valid on it.' },
      },
    },
    annotations: readOnly('Felling permits on a parcel or forest quarter'),
    async handle(args, signal) {
      const valid = validFrom(args, map.today())
      const place = await placeFrom(args, map, signal)
      const { features } = await map.layer.features(
        {
          where: allOf([place.where, validWhere(valid)]),
          outFields: PERMIT_FIELDS,
          orderByFields: 'galioja_nuo DESC,id',
          resultRecordCount: String(MAX_PERMITS + 1),
          returnGeometry: 'false',
        },
        signal,
        false,
      )
      if (features.length > MAX_PERMITS) throw new TooManyPermitsError(place.title, MAX_PERMITS)
      const permits = features.map((feature) => permitOf(feature.attributes)).filter(place.keeps)
      const found =
        permits.length === 0
          ? `No permits on ${place.title} are valid ${validity(valid)}.`
          : `${lines([
              ['Valid', validity(valid)],
              ['Permits', permits.length],
            ])}\n\n${table(PERMIT_COLUMNS, permits)}`
      return markdown([`## Felling permits on ${place.title}`, found, sourceLine(map.today())])
    },
  }
}

/** The place the arguments name: a parcel, or a district's quarter, never both. */
async function placeFrom(
  args: Record<string, unknown>,
  map: LkmpMap,
  signal: AbortSignal,
): Promise<Place> {
  const district = textFrom(args, 'forest_district')
  const quarter = numberFrom(args, 'quarter', { min: 1, max: 32_767 })
  if ((args.parcel ?? null) !== null && district === null && quarter === null) {
    const parcel = parcelFrom(args.parcel)
    return {
      title: `parcel ${parcel.written}`,
      where: `kadastrinis_nr IN (${parcel.forms.map(literal).join(',')})`,
      keeps: () => true,
    }
  }
  if (
    (args.parcel ?? null) !== null ||
    district === null ||
    quarter === null ||
    !Number.isInteger(quarter)
  ) {
    throw new ArgumentError(
      'give either parcel, a cadastral number, or forest_district and quarter, a whole number, with plot and ' +
        'unit if wanted',
    )
  }
  return await quarterOf(args, { district, quarter }, { map, signal })
}

async function quarterOf(
  args: Record<string, unknown>,
  asked: { district: string; quarter: number },
  { map, signal }: { map: LkmpMap; signal: AbortSignal },
): Promise<Place> {
  const plot = textFrom(args, 'plot')
  const askedUnit = textFrom(args, 'unit')
  const district = await map.vocabulary.resolved(Field.district, asked.district, signal)
  const unit =
    askedUnit === null ? null : await map.vocabulary.resolved(Field.unit, askedUnit, signal)
  const clauses = [`girininkija = ${literal(district)}`, `kvartalas = ${asked.quarter}`]
  if (unit !== null) clauses.push(`padalinys = ${literal(unit)}`)
  const wanted = plot === null ? null : plotNumber(plot)
  const where = [
    `${district} forest district`,
    unit === null ? '' : ` (${unit} unit)`,
    `, quarter ${asked.quarter}`,
    plot === null ? '' : `, plot ${plot}`,
  ]
  return {
    title: where.join(''),
    where: allOf(clauses),
    keeps: (permit) => wanted === null || permit.plots.split(', ').map(plotNumber).includes(wanted),
  }
}

/** A plot's number as compared: in lower case, without the zeros a state forest's numbers are padded with. */
function plotNumber(plot: string): string {
  return plot
    .trim()
    .toLocaleLowerCase('lt')
    .replace(/^0+(?=.)/, '')
}
