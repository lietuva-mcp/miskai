import { repaired } from '#miskai/mojibake'
import { amount, digits, fieldsOf, idOf, required, text } from '#miskai/spinta'

/**
 * A permit (Leidimas) as the dataset holds it, its names still row ids. Its forest enterprise and district are ""
 * where it names none, as 27 and 48 of the permits do (2026-11-28); every other field every permit has.
 */
export type PermitRow = {
  id: string
  series: string
  number: string
  enterprise: string
  district: string
  territory: string
}

export const PERMIT_FIELDS = '_id,numeris,serija,mu,ur_gir,strukp'

export function permitRow(row: unknown): PermitRow {
  const fields = fieldsOf(row)
  return {
    id: required(text(fields._id)),
    series: required(text(fields.serija)),
    number: required(digits(fields.numeris)),
    enterprise: idOf(fields.mu),
    district: idOf(fields.ur_gir),
    territory: required(idOf(fields.strukp)),
  }
}

/** A forest quarter and the plots in it a permit covers (LeidSklypas); its part is "" where it names none. */
export type PlotRow = {
  id: string
  permit: string
  quarter: number
  numbers: string
  part: string
}

export const PLOT_FIELDS = '_id,leidimas,kvartalo_nr,sklypo_nr,sklypo_dal'

export function plotRow(row: unknown): PlotRow {
  const fields = fieldsOf(row)
  return {
    id: required(text(fields._id)),
    permit: required(idOf(fields.leidimas)),
    quarter: amount(fields.kvartalo_nr),
    numbers: required(text(fields.sklypo_nr)),
    part: text(fields.sklypo_dal),
  }
}

/** A measure on a permit's plot, with its area in hectares (PasikSklypas). */
export type MeasureRow = { plot: string; measure: string; area: number }

export const MEASURE_FIELDS = 'l_sklypas,skl_plotas,up'

export function measureRow(row: unknown): MeasureRow {
  const fields = fieldsOf(row)
  return {
    plot: required(idOf(fields.l_sklypas)),
    measure: required(idOf(fields.up)),
    area: amount(fields.skl_plotas),
  }
}

/** The day a permit was issued or extended (PasikLeidimas): a date-time at midnight, kept as its date. */
export type DateRow = { permit: string; date: string }

export const DATE_FIELDS = 'leidimas,prat_data'

export function dateRow(row: unknown): DateRow {
  const fields = fieldsOf(row)
  return {
    permit: required(idOf(fields.leidimas)),
    date: required(text(fields.prat_data)).slice(0, 10),
  }
}

/** A forest district (UrGir) by its row id and its name. */
export const DISTRICT_FIELDS = '_id,girininkijos_pav'

export function districtRow(row: unknown): readonly [string, string] {
  const fields = fieldsOf(row)
  return [required(text(fields._id)), repaired(text(fields.girininkijos_pav))]
}
