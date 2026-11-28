import type { Valid } from '#lkmp/args'

/** s as an SQL string literal in a where clause: quoted, a quote inside it doubled, so it cannot end the literal. */
export function literal(s: string): string {
  return `'${s.replaceAll("'", "''")}'`
}

/**
 * The permits valid as valid says. A cancelled permit is never valid: its validity's end is the one it was issued
 * with. The layer's dates are midnights in UTC, so a day compares as the day.
 */
export function validWhere(valid: Valid): string {
  const ends = `galioja_iki >= DATE '${valid.on}'`
  const live = "leid_busena <> 'CANCELLED'"
  if (valid.or_later) return `${ends} AND ${live}`
  return `galioja_nuo <= DATE '${valid.on}' AND ${ends} AND ${live}`
}

/** Every one of clauses, each in its brackets where there are several. */
export function allOf(clauses: string[]): string {
  const [only] = clauses
  if (clauses.length === 1 && only !== undefined) return only
  return clauses.map((clause) => `(${clause})`).join(' AND ')
}
