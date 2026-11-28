/** The slice of Spinta's query syntax this server sends, read as the real API would answer it. */

export type Row = Record<string, unknown>

/** One comparison of a filter: a row's field, or a field of a row it refers to, equal to a value. */
type Atom = { path: string[]; value: string | number }

/** A query: rows matching any of its atoms (all rows when there are none), their fields kept, at most limit. */
export type Query = { either: Atom[]; select: string[] | null; limit: number }

const SELECT = /^select\(([\w.,]+)\)$/
const LIMIT = /^limit\((\d+)\)$/
const ATOM = /^([\w.]+)=("[^"\\]*"|\d+)$/

/**
 * The query a decoded search string asks, or null for one this fake does not read: a filter of another shape, or two
 * filters, so a server sending what the real API might read otherwise fails its tests rather than passing them.
 */
export function queryOf(search: string): Query | null {
  const query: Query = { either: [], select: null, limit: Number.POSITIVE_INFINITY }
  let filters = 0
  for (const part of search === '' ? [] : search.split('&')) {
    const select = SELECT.exec(part)
    const limit = LIMIT.exec(part)
    if (select !== null) query.select = (select[1] ?? '').split(',')
    else if (limit !== null) query.limit = Number(limit[1])
    else {
      const atoms = atomsOf(part)
      if (atoms === null || ++filters > 1) return null
      query.either = atoms
    }
  }
  return query
}

/** A filter's comparisons: one, or several joined by | in brackets. */
function atomsOf(part: string): Atom[] | null {
  const bracketed = part.startsWith('(') && part.endsWith(')')
  const inner = bracketed ? part.slice(1, -1) : part
  const atoms: Atom[] = []
  for (const comparison of inner.split('|')) {
    const [, path = '', value = ''] = ATOM.exec(comparison) ?? []
    if (path === '') return null
    atoms.push({
      path: path.split('.'),
      value: value.startsWith('"') ? value.slice(1, -1) : Number(value),
    })
  }
  if (atoms.length > 1 && !bracketed) return null
  return atoms
}

/** The rows query answers, in the order they are held. */
export function answered(rows: Row[], query: Query): Row[] {
  const matching = rows.filter(
    (row) => query.either.length === 0 || query.either.some((atom) => matches(row, atom)),
  )
  return matching.slice(0, query.limit).map((row) => selected(row, query.select))
}

function matches(row: Row, atom: Atom): boolean {
  let value: unknown = row
  for (const key of atom.path) {
    value = typeof value === 'object' && value !== null ? (value as Row)[key] : undefined
  }
  // A number field compares with a number, a text field or a reference's _id with a string literal.
  return value === atom.value
}

function selected(row: Row, fields: string[] | null): Row {
  if (fields === null) return row
  return Object.fromEntries(
    fields.filter((field) => field in row).map((field) => [field, row[field]]),
  )
}
