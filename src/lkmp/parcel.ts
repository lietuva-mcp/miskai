import { ArgumentError } from '#errors/argument-error'

/** A private forest's parcel in Varėna district, to show in the tool's words. */
export const EXAMPLE_PARCEL = '3863/0009:0327'
const EXAMPLE_DIGITS = '386300090327'

/**
 * A land parcel as the layer's kadastrinis_nr writes it, its number padded to four digits ("3863/0009:0327"), and
 * the ways the layer holds it: so, and for a few dozen permits (2026-11-28) with the separators swapped
 * ("3863:0009/0327").
 */
export type Parcel = { written: string; forms: string[] }

/** Cadastral area, block and parcel number, as a person or the cadastre writes them. */
const WRITTEN = /^(\d{4})\/(\d{4}):(\d{1,4})$/
const DIGITS = /^(\d{4})(\d{4})(\d{4})$/

/**
 * A parcel argument, checked against what the tools list: a client does not hold a call to the schema. The 12
 * digits are taken as a string, or as the number an agent may send, its leading zero dropped.
 */
export function parcelFrom(parcel: unknown): Parcel {
  const asked =
    typeof parcel === 'number' && Number.isSafeInteger(parcel) && parcel > 0
      ? String(parcel).padStart(12, '0')
      : parcel
  const [, area = '', block = '', number = ''] =
    typeof asked === 'string'
      ? (WRITTEN.exec(asked.replace(/\s+/g, '')) ?? DIGITS.exec(asked) ?? [])
      : []
  if (area === '' || area === '0000') {
    throw new ArgumentError(
      `parcel must be a cadastral number such as ${EXAMPLE_PARCEL}, or its 12 digits, ${EXAMPLE_DIGITS}`,
    )
  }
  const padded = number.padStart(4, '0')
  return {
    written: `${area}/${block}:${padded}`,
    forms: [`${area}/${block}:${padded}`, `${area}:${block}/${padded}`],
  }
}
