import { TooManyPermitsError } from '#errors/too-many-permits-error'
import { TooManyRowsError } from '#errors/too-many-rows-error'
import { Classifiers, type Names } from '#miskai/names'
import type { Parcel } from '#miskai/parcel'
import {
  DATE_FIELDS,
  type DateRow,
  DISTRICT_FIELDS,
  dateRow,
  districtRow,
  MEASURE_FIELDS,
  type MeasureRow,
  measureRow,
  PERMIT_FIELDS,
  type PermitRow,
  PLOT_FIELDS,
  type PlotRow,
  permitRow,
  plotRow,
} from '#miskai/rows'
import { known, quoted, type RowReader, type Spinta } from '#miskai/spinta'

/** The attribution CC BY 4.0 asks of every answer built from the dataset. */
export const SOURCE =
  'Valstybinė miškų tarnyba, Leidimų kirsti mišką statistika (open data, data.gov.lt, CC BY 4.0)'

/** The permits one answer holds: a parcel in the data has at most 27 (2026-11-28). */
export const MAX_PERMITS = 100

/** Row ids asked in one request: some 1.2 KB of address, and an answer a single id's speed. */
const BATCH = 20

/** The rows one batch may answer: twenty permits' plots are a few dozen. */
const BATCH_LIMIT = 1000

export type Measure = { kind: string; group: string; area_ha: number }

export type Plot = {
  quarter: number
  plot_numbers: string
  /** The part of the plot, such as "b", or null where the permit covers it whole. */
  plot_part: string | null
  measures: Measure[]
}

export type Permit = {
  series: string
  number: string
  /** The days the permit was issued or extended, earliest first: few permits have any in the open data. */
  issued_or_extended: string[]
  /** null where the permit names none, as a few do; so too its forest district. */
  forest_enterprise: string | null
  forest_district: string | null
  territory: string
  unit: string
  plots: Plot[]
}

export type Answer = { parcel: string; permits: Permit[]; data_updated: string; source: string }

/** One model asked for the rows that refer to any of ids, twenty at a time. */
type Batch<T> = { model: string; field: string; select: string; row: RowReader<T>; ids: string[] }

/** What the other models hold about a parcel's permits. */
type Parts = {
  plots: PlotRow[]
  measures: MeasureRow[]
  dates: DateRow[]
  districts: Map<string, string>
}

/** The felling permits on a parcel, from the dataset's models, its classifiers' names read once. */
export class FellingPermits {
  private readonly api: Spinta
  private readonly classifiers = new Classifiers()

  constructor(api: Spinta) {
    this.api = api
  }

  /**
   * The permits on parcel. What does not wait on another answer is asked side by side, each request in its own
   * turn: the API keeps one waiting for seconds now and then, and in turn the rest would wait behind it.
   */
  async onParcel(parcel: Parcel, signal: AbortSignal): Promise<Answer> {
    const [names, permits] = await Promise.all([
      this.classifiers.read(this.api, signal),
      this.permits(parcel, signal),
    ])
    const ids = permits.map((permit) => permit.id)
    const districtIds = [...new Set(permits.map((permit) => permit.district))].filter(
      (id) => id !== '',
    )
    const [plots, dates, districts] = await Promise.all([
      this.plots(ids, signal),
      this.batched(
        { model: 'PasikLeidimas', field: 'leidimas._id', select: DATE_FIELDS, row: dateRow, ids },
        signal,
      ),
      this.batched(
        {
          model: 'UrGir',
          field: '_id',
          select: DISTRICT_FIELDS,
          row: districtRow,
          ids: districtIds,
        },
        signal,
      ),
    ])
    const parts = { ...plots, dates, districts: new Map(districts) }
    return {
      parcel: parcel.written,
      permits: permits.map((permit) => answered(permit, { parts, names })).sort(newestFirst),
      data_updated: names.updated,
      source: SOURCE,
    }
  }

  private async permits(parcel: Parcel, signal: AbortSignal): Promise<PermitRow[]> {
    const filter = `kad_sklypo_nr=${parcel.number}&select(${PERMIT_FIELDS})`
    try {
      return await this.api.rows(
        { model: 'Leidimas', filter, limit: MAX_PERMITS },
        permitRow,
        signal,
      )
    } catch (error) {
      if (error instanceof TooManyRowsError)
        throw new TooManyPermitsError(parcel.written, MAX_PERMITS)
      throw error
    }
  }

  /** The quarters and plots the permits with ids cover, and the measures on those plots. */
  private async plots(
    ids: string[],
    signal: AbortSignal,
  ): Promise<{ plots: PlotRow[]; measures: MeasureRow[] }> {
    const plots = await this.batched(
      { model: 'LeidSklypas', field: 'leidimas._id', select: PLOT_FIELDS, row: plotRow, ids },
      signal,
    )
    const measures = await this.batched(
      {
        model: 'PasikSklypas',
        field: 'l_sklypas._id',
        select: MEASURE_FIELDS,
        row: measureRow,
        ids: plots.map((plot) => plot.id),
      },
      signal,
    )
    return { plots, measures }
  }

  /** The rows of batch's model referring to its ids, asked twenty ids at a time; none asked for no ids. */
  private async batched<T>(batch: Batch<T>, signal: AbortSignal): Promise<T[]> {
    const rows: T[] = []
    for (let at = 0; at < batch.ids.length; at += BATCH) {
      const either = batch.ids
        .slice(at, at + BATCH)
        .map((id) => `${batch.field}=${quoted(id)}`)
        .join('|')
      const filter = `(${either})&select(${batch.select})`
      rows.push(
        ...(await this.api.rows(
          { model: batch.model, filter, limit: BATCH_LIMIT },
          batch.row,
          signal,
        )),
      )
    }
    return rows
  }
}

/** One permit as the tool answers it, its names read and its plots, measures and dates joined. */
function answered(permit: PermitRow, { parts, names }: { parts: Parts; names: Names }): Permit {
  const territory = known(names.territories, permit.territory)
  const plots = parts.plots.filter((plot) => plot.permit === permit.id).sort(byPlace)
  const dates = parts.dates.filter((row) => row.permit === permit.id).map((row) => row.date)
  return {
    series: permit.series,
    number: permit.number,
    issued_or_extended: [...new Set(dates)].sort(),
    forest_enterprise:
      permit.enterprise === '' ? null : known(names.enterprises, permit.enterprise),
    forest_district: permit.district === '' ? null : known(parts.districts, permit.district),
    territory: territory.territory,
    unit: territory.unit,
    plots: plots.map((plot) => ({
      quarter: plot.quarter,
      plot_numbers: plot.numbers,
      plot_part: plot.part === '' ? null : plot.part,
      measures: parts.measures
        .filter((measure) => measure.plot === plot.id)
        .map((measure) => ({ ...known(names.measures, measure.measure), area_ha: measure.area })),
    })),
  }
}

const NUMERIC = new Intl.Collator('lt', { numeric: true })

/** By quarter, then by the plots' numbers as numbers: 9,10a,15 before 16. */
function byPlace(a: PlotRow, b: PlotRow): number {
  return a.quarter - b.quarter || NUMERIC.compare(a.numbers, b.numbers)
}

/** The latest issued or extended first, the undated after; then by series and number, as numbers. */
function newestFirst(a: Permit, b: Permit): number {
  const latest = (permit: Permit) => permit.issued_or_extended.at(-1) ?? ''
  return (
    NUMERIC.compare(latest(b), latest(a)) ||
    NUMERIC.compare(a.series, b.series) ||
    NUMERIC.compare(a.number, b.number)
  )
}
