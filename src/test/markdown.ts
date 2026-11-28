/** Reading the Markdown answers back, so tests assert on what a model reads. */

/** The table after heading (the first table where heading is null): a row each, its cells by column label. */
export function tableOf(text: string, heading: string | null): Record<string, string>[] {
  const from = heading === null ? 0 : text.indexOf(`\n${heading}\n`)
  if (from < 0) throw new Error(`no ${heading} in:\n${text}`)
  const lines = text.slice(from).split('\n')
  const start = lines.findIndex((line) => line.startsWith('| '))
  if (start < 0) throw new Error(`no table after ${heading} in:\n${text}`)
  const rows: string[][] = []
  for (const line of lines.slice(start)) {
    if (!line.startsWith('|')) break
    rows.push(cells(line))
  }
  const [labels = [], , ...body] = rows
  return body.map((row) => Object.fromEntries(labels.map((label, i) => [label, row[i] ?? ''])))
}

/** A table row's cells, an escaped | kept in its cell. */
function cells(line: string): string[] {
  return line
    .slice(2, -2)
    .split(/ (?<!\\)\| /)
    .map((cell) => cell.replace(/\\\|/g, '|'))
}

/** The **Label:** lines of text, by label: the first of each where a label repeats. */
export function labelsOf(text: string): Record<string, string> {
  const labels: Record<string, string> = {}
  for (const [, label = '', value = ''] of text.matchAll(/^\*\*(.+?):\*\* (.*)$/gm)) {
    labels[label] ??= value
  }
  return labels
}

/** An answer's last line. */
export function lastLine(text: string): string {
  return text.split('\n').at(-1) ?? ''
}
