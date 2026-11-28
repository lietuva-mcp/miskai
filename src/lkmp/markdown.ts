import type { Content } from '#mcp/protocol'

/** A value as an answer writes it: text as the source gave it, a number as the source gave it, — for none. */
export type Cell = string | number | null

/** A column of a table: its English label, and the value each row has in it. */
export type Column<T> = { label: string; value: (row: T) => Cell }

/** A field of one record, written as a **Label:** line. */
export type Line = [label: string, value: Cell]

/** value in a table cell or after a label: a | escaped so it stays in its cell, a line break a space. */
export function written(value: Cell): string {
  if (value === null) return '—'
  return String(value)
    .replace(/\|/g, '\\|')
    .replace(/\s*\n\s*/g, ' ')
}

/** rows as one Markdown table, a row each, under columns' labels. */
export function table<T>(columns: Column<T>[], rows: T[]): string {
  const head = `| ${columns.map((column) => column.label).join(' | ')} |`
  const rule = `|${columns.map(() => '---|').join('')}`
  const body = rows.map((row) => `| ${columns.map((c) => written(c.value(row))).join(' | ')} |`)
  return [head, rule, ...body].join('\n')
}

/** One record's fields as **Label:** value lines. */
export function lines(fields: Line[]): string {
  return fields.map(([label, value]) => `**${label}:** ${written(value)}`).join('\n')
}

/** An answer of parts, a blank line between each. */
export function markdown(parts: string[]): Content[] {
  return [{ type: 'text', text: parts.filter((part) => part !== '').join('\n\n') }]
}
