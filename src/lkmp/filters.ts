import { dayFrom, textFrom } from '#lkmp/args'
import type { LkmpMap } from '#lkmp/map'
import type { Line } from '#lkmp/markdown'
import { Field } from '#lkmp/vocabulary'
import { literal } from '#lkmp/where'

/**
 * The filters miskai_permits_near and miskai_permits_in both take: what the answer's lines say of them, their where
 * clauses, and the day issued_since asks from, null where it is left out.
 */
export type Filters = { lines: Line[]; clauses: string[]; issuedSince: string | null }

/** The filters' arguments, as both tools list them. */
export const FILTER_PROPERTIES = {
  cutting_kind: { type: 'string', description: 'Such as "Plynas kirtimas".' },
  species: { type: 'string', description: 'A dominant species, such as "Pušis".' },
  ownership: { type: 'string', description: '"valstybinė" or "privati".' },
  issued_since: {
    type: 'string',
    description: 'A day, YYYY-MM-DD: only permits valid from it or later.',
  },
}

/** What the tools say of the filters, in each description that takes them. */
export const FILTERING =
  "Filtered if asked by cutting kind, dominant species and ownership, each matched in any case as VMT's map " +
  'writes it (a name it does not hold is refused, with the ones it does), and by issued_since, the permits valid ' +
  'from that day or later.'

/** The filters the arguments name, each name resolved to the one the layer writes. */
export async function filtersFrom(
  args: Record<string, unknown>,
  map: LkmpMap,
  signal: AbortSignal,
): Promise<Filters> {
  const issuedSince = dayFrom(args, 'issued_since')
  const asked: [Field, string, string | null][] = [
    [Field.kind, 'Cutting kind', textFrom(args, 'cutting_kind')],
    [Field.species, 'Species', textFrom(args, 'species')],
    [Field.ownership, 'Ownership', textFrom(args, 'ownership')],
  ]
  const named = await Promise.all(
    asked.map(async ([field, label, name]) => {
      if (name === null) return null
      return { field, label, value: await map.vocabulary.resolved(field, name, signal) }
    }),
  )
  const lines: Line[] = []
  const clauses: string[] = []
  for (const filter of named) {
    if (filter === null) continue
    lines.push([filter.label, filter.value])
    clauses.push(`${filter.field.name} = ${literal(filter.value)}`)
  }
  if (issuedSince !== null) {
    lines.push(['Issued since', issuedSince])
    clauses.unshift(`galioja_nuo >= DATE '${issuedSince}'`)
  }
  return { lines, clauses, issuedSince }
}

/** The filters as a sentence names them: " (cutting kind Plynas kirtimas, issued since 2026-11-01)", or "". */
export function filtered(filters: Filters): string {
  const named = filters.lines.map(([label, value]) => `${label.toLowerCase()} ${value}`)
  return named.length === 0 ? '' : ` (${named.join(', ')})`
}
