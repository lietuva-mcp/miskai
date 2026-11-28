import { repaired } from '#miskai/mojibake'
import { fieldsOf, idOf, known, required, type Spinta, text } from '#miskai/spinta'

/** A measure (ūkinė priemonė) by its kind, such as "Plynas kirtimas", and its group, "Pagrindiniai kirtimai". */
export type Measure = { kind: string; group: string }

/** The territory a permit was issued for, such as "Kėdainių rajono ...", and its unit, such as "Kauno TP". */
export type Territory = { territory: string; unit: string }

/** The dataset's names, by row id, and the day it last changed its permits. */
export type Names = {
  measures: Map<string, Measure>
  territories: Map<string, Territory>
  enterprises: Map<string, string>
  /** The day the dataset last changed its permits, "" where it holds no change. */
  updated: string
}

/** Every model these names come from is a classifier of under a hundred rows (2026-11-28). */
const CLASSIFIER_LIMIT = 1000

/** A signal nobody aborts: the shared read's, so it outlives any one caller. */
const NEVER = new AbortController().signal

/**
 * The dataset's names for its measures, territories and forest enterprises, read once per server: they change with
 * a reorganisation, not daily, and every answer names them. A failed read is not kept, so the next call reads them
 * again. Forest districts are thousands, so each call asks for its own.
 */
export class Classifiers {
  private names: Names | null = null
  private reading: Promise<Names> | null = null

  /**
   * The names, read by one shared request on a cold server; each caller waits on it only until its own signal
   * aborts, so a hanging API holds nobody past their cancelling.
   */
  read(api: Spinta, signal: AbortSignal): Promise<Names> {
    if (this.names !== null) return Promise.resolve(this.names)
    this.reading ??= this.readOnce(api)
    return until(this.reading, signal)
  }

  private async readOnce(api: Spinta): Promise<Names> {
    try {
      // The read outlives a caller who gives up: the next one would only start it again. Its requests are asked
      // side by side, each in its own turn: the API keeps one waiting for seconds now and then, and in turn they
      // would wait for each other.
      const [groups, measures, units, territories, enterprises, [updated = '']] = await Promise.all(
        [
          named(api, 'UkPriemGrupe', 'kategorija'),
          linked(api, { model: 'UkinePriemone', name: 'rusis', ref: 'upgr' }),
          named(api, 'TMKPadalinys', 'pavadinimas'),
          linked(api, { model: 'STRUKPadalinys', name: 'pavadinimas', ref: 'tmkp' }),
          named(api, 'Uredija', 'uredijos_pav'),
          api.rows(
            { model: 'Leidimas/:changes/-1', filter: '', limit: 1 },
            (row) => text(fieldsOf(row)._created).slice(0, 10),
            NEVER,
          ),
        ],
      )
      this.names = {
        measures: mapped(measures, (m) => ({ kind: m.name, group: known(groups, m.ref) })),
        territories: mapped(territories, (t) => ({
          territory: t.name,
          unit: known(units, t.ref),
        })),
        enterprises,
        updated,
      }
      return this.names
    } finally {
      this.reading = null
    }
  }
}

/** A classifier's names by row id, as the State Forest Service wrote them. */
async function named(api: Spinta, model: string, name: string): Promise<Map<string, string>> {
  const rows = await api.rows(
    { model, filter: `select(_id,${name})`, limit: CLASSIFIER_LIMIT },
    (row) => {
      const fields = fieldsOf(row)
      return [required(text(fields._id)), repaired(text(fields[name]))] as const
    },
    NEVER,
  )
  return new Map(rows)
}

/** A classifier whose rows each name a row of another, such as a measure its group. */
type Linked = { model: string; name: string; ref: string }

type LinkedRow = { id: string; name: string; ref: string }

async function linked(api: Spinta, of: Linked): Promise<LinkedRow[]> {
  return await api.rows(
    { model: of.model, filter: `select(_id,${of.name},${of.ref})`, limit: CLASSIFIER_LIMIT },
    (row) => {
      const fields = fieldsOf(row)
      return {
        id: required(text(fields._id)),
        name: repaired(text(fields[of.name])),
        ref: required(idOf(fields[of.ref])),
      }
    },
    NEVER,
  )
}

function mapped<T>(rows: LinkedRow[], value: (row: LinkedRow) => T): Map<string, T> {
  return new Map(rows.map((row) => [row.id, value(row)]))
}

/** What promise settles to, or signal's reason once it aborts first. */
function until<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason)
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}
