import type { Valid } from '#lkmp/args'
import type { Layer } from '#lkmp/layer'
import type { Vocabulary } from '#lkmp/vocabulary'
import type { ToolAnnotations } from '#mcp/protocol'

/** What every tool reads through: the layer, its vocabulary, and the day it is in Lithuania. */
export type LkmpMap = { layer: Layer; vocabulary: Vocabulary; today: () => string }

/** The last line of every answer: the map VMT publishes, on what terms, and the day it was read. */
export function sourceLine(today: string): string {
  return (
    '_Source: Valstybinė miškų tarnyba, leidimų kirsti mišką žemėlapis (atvira.amvmt.lt), published by VMT as ' +
    `open data with no licence stated, read ${today}._`
  )
}

/** Which permits an answer counts, in words: "on 2026-11-28 or later" or "on 2026-05-01". */
export function validity(valid: Valid): string {
  return valid.or_later ? `on ${valid.on} or later` : `on ${valid.on}`
}

export function readOnly(title: string): ToolAnnotations {
  return {
    title,
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  }
}

/** What the tools say of validity, in each description that answers valid permits. */
export const VALIDITY =
  'Only valid permits: by default every one not cancelled whose validity ends today or later (including ones that ' +
  'start later); with valid_on (YYYY-MM-DD), those valid on that day.'

/** What the tools say of the answer and the fields that can be missing, in each description that lists permits. */
export const ANSWERED =
  'Answered as Markdown: a table, a permit a row, values as the map gives them in Lithuanian; Cadastral number is ' +
  '— for state forests, Regeneration for most permits, Unit and Forest district for a handful.'
