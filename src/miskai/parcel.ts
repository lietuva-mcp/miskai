import { ArgumentError } from '#errors/argument-error'

/** A parcel to show in the tool's words: in Kėdainiai district, a state forest with ten permits on it. */
export const EXAMPLE_PARCEL = '5380/0003:2'
const EXAMPLE_DIGITS = '538000030002'

/**
 * A land parcel as the cadastre writes it, and as the dataset's kad_sklypo_nr holds it: the 12 digits of its
 * cadastral area, block and number, each part padded with zeros (5380/0003:2 is 538000030002), kept as a number,
 * so an area code starting with 0 loses it.
 */
export type Parcel = { written: string; number: string }

/** Cadastral area, block and parcel number, as a person or the cadastre writes them. */
const WRITTEN = /^(\d{4})\/(\d{4}):(\d{1,4})$/
const DIGITS = /^(\d{4})(\d{4})(\d{4})$/

/**
 * A miskai_permits_by_parcel call's parcel, checked against what the tool lists: a client does not hold a call to the
 * schema. The 12 digits are taken as a string, or as the number an agent may send, its leading zero dropped.
 */
export function parcelFrom(args: Record<string, unknown>): Parcel {
  const { parcel } = args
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
  return {
    written: `${area}/${block}:${Number(number)}`,
    number: String(Number(`${area}${block}${number.padStart(4, '0')}`)),
  }
}
