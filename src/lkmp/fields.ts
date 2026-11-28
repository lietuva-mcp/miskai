import { UnreadableError } from '#errors/unreadable-error'
import type { Column } from '#lkmp/markdown'
import { municipalityName } from '#lkmp/municipalities'

/**
 * One permit's polygon on VMT's map, its values in the service's Lithuanian as it gives them, its area and volume
 * to two decimals. Four are null where the layer leaves them out (2026-11-28): cadastral_number for every state
 * forest (88,337 of 160,076), regeneration for most, unit for one and forest_district for five. Every other field
 * every permit has.
 */
export type Permit = {
  id: number
  /** "biržė", a felling area, or "sklypas", a plot. */
  type: string
  /** ISSUED or EXTENDED; a CANCELLED one only where asked by its id. */
  status: string
  valid_from: string
  valid_to: string
  cadastral_number: string | null
  /** The State Forest Enterprise's regional unit (VĮ VMU padalinys), such as "Varėnos". */
  unit: string | null
  forest_district: string | null
  quarter: number
  /** The plots in the quarter, as the permit lists them: "16, 18, 19", or "009, 004" in a state forest. */
  plots: string
  area_ha: number
  volume_m3: number
  species: string
  cutting_kind: string
  regeneration: string | null
  ownership: string
  municipality: string
}

/** The fields a Permit is read from, as the layer names them. */
export const PERMIT_FIELDS =
  'id,tipas,leid_busena,galioja_nuo,galioja_iki,kadastrinis_nr,padalinys,girininkija,kvartalas,sklypas,' +
  'kertamas_plotas,turis,vyraujantys_medziai,kirtimo_rusis,atkurimo_budas,nuosavybes_forma,savivaldybe'

/** A feature's attributes as a Permit; an attribute every permit has, missing, is no permit of the layer's. */
export function permitOf(attributes: Record<string, unknown>): Permit {
  const a = attributes
  return {
    id: whole(a.id),
    type: text(a.tipas),
    status: text(a.leid_busena),
    valid_from: day(a.galioja_nuo),
    valid_to: day(a.galioja_iki),
    cadastral_number: optional(a.kadastrinis_nr),
    unit: optional(a.padalinys),
    forest_district: optional(a.girininkija),
    quarter: whole(a.kvartalas),
    plots: plots(a.sklypas),
    area_ha: measured(a.kertamas_plotas),
    volume_m3: measured(a.turis),
    species: text(a.vyraujantys_medziai),
    cutting_kind: text(a.kirtimo_rusis),
    regeneration: optional(a.atkurimo_budas),
    ownership: text(a.nuosavybes_forma),
    municipality: municipality(a.savivaldybe),
  }
}

function text(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') throw new UnreadableError()
  return value.trim()
}

/** The plots as the permit lists them, each as written ("009" stays "009"), one ", " between them. */
function plots(value: unknown): string {
  const each = text(value)
    .split(',')
    .map((plot) => plot.trim())
    .filter((plot) => plot !== '')
  return each.join(', ')
}

function optional(value: unknown): string | null {
  return value === null || value === undefined ? null : text(value)
}

function whole(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new UnreadableError()
  return value
}

/**
 * An area or a volume to two decimals. The layer holds areas as single-precision floats and some volumes with
 * binary noise (498.99999999999994 for 499, on 101 permits, 2026-11-28), so its sums of them carry noise past the
 * second decimal (3238.7999946177006 ha): two decimals are the precision the source really has.
 */
export function measured(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new UnreadableError()
  return Math.round(value * 100) / 100
}

/** A date field, milliseconds since 1970 at a midnight in UTC, as its day. */
function day(value: unknown): string {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new UnreadableError()
  return new Date(value).toISOString().slice(0, 10)
}

function municipality(value: unknown): string {
  const name = typeof value === 'number' ? municipalityName(value) : null
  if (name === null) throw new UnreadableError()
  return name
}

/** A permit's fields as an answer's table writes them, a column each, labelled in English. */
export const PERMIT_COLUMNS: Column<Permit>[] = [
  { label: 'ID', value: (p) => p.id },
  { label: 'Type', value: (p) => p.type },
  { label: 'Status', value: (p) => p.status },
  { label: 'Valid from', value: (p) => p.valid_from },
  { label: 'Valid to', value: (p) => p.valid_to },
  { label: 'Cadastral number', value: (p) => p.cadastral_number },
  { label: 'Municipality', value: (p) => p.municipality },
  { label: 'Unit', value: (p) => p.unit },
  { label: 'Forest district', value: (p) => p.forest_district },
  { label: 'Quarter', value: (p) => p.quarter },
  { label: 'Plots', value: (p) => p.plots },
  { label: 'Area (ha)', value: (p) => p.area_ha },
  { label: 'Volume (m³)', value: (p) => p.volume_m3 },
  { label: 'Species', value: (p) => p.species },
  { label: 'Cutting kind', value: (p) => p.cutting_kind },
  { label: 'Regeneration', value: (p) => p.regeneration },
  { label: 'Ownership', value: (p) => p.ownership },
]
