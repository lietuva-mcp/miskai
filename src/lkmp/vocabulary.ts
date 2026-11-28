import { ArgumentError } from '#errors/argument-error'
import { UnreadableError } from '#errors/unreadable-error'
import type { Layer } from '#lkmp/layer'

/** The fields whose values a person names, each by the argument that names it and the words it may end with. */
export const Field = {
  unit: { name: 'padalinys', argument: 'unit', suffixes: ['regioninis padalinys', 'padalinys'] },
  district: { name: 'girininkija', argument: 'forest_district', suffixes: ['girininkija'] },
  kind: { name: 'kirtimo_rusis', argument: 'cutting_kind', suffixes: [] },
  species: { name: 'vyraujantys_medziai', argument: 'species', suffixes: [] },
  ownership: { name: 'nuosavybes_forma', argument: 'ownership', suffixes: [] },
} as const

export type Field = (typeof Field)[keyof typeof Field]

/** A signal nobody aborts: the shared read's, so it outlives any one caller. */
const NEVER = new AbortController().signal

/**
 * The values the layer holds for the fields a person names, each field's read once per server by the service's
 * own distinct values (a few hundred at most), so a name is matched in any case and a typo is told, not answered
 * as no permits. A failed read is not kept.
 */
export class Vocabulary {
  private readonly values = new Map<string, string[]>()
  private readonly reading = new Map<string, Promise<string[]>>()
  private readonly layer: Layer

  constructor(layer: Layer) {
    this.layer = layer
  }

  /** The value of field that asked names, as the layer writes it. */
  async resolved(field: Field, asked: string, signal: AbortSignal): Promise<string> {
    const values = await this.of(field, signal)
    const written = normalized(field, asked)
    const value = values.find((v) => normalized(field, v) === written)
    if (value !== undefined) return value
    const near = values.filter((v) => {
      const each = normalized(field, v)
      return each.includes(written) || each.slice(0, 3) === written.slice(0, 3)
    })
    const some = (near.length > 0 ? near : values).slice(0, 12).join(', ')
    throw new ArgumentError(
      `${field.argument} "${asked}" is not one VMT's map names; it names ${some}`,
    )
  }

  private of(field: Field, signal: AbortSignal): Promise<string[]> {
    const known = this.values.get(field.name)
    if (known !== undefined) return Promise.resolve(known)
    let reading = this.reading.get(field.name)
    if (reading === undefined) {
      reading = this.readOnce(field)
      this.reading.set(field.name, reading)
    }
    return until(reading, signal)
  }

  private async readOnce(field: Field): Promise<string[]> {
    try {
      const { features } = await this.layer.features(
        {
          where: '1=1',
          returnDistinctValues: 'true',
          outFields: field.name,
          orderByFields: field.name,
          returnGeometry: 'false',
        },
        NEVER,
        true,
      )
      const values = features
        .map((feature) => feature.attributes[field.name])
        .filter((value) => value !== null)
      if (!values.every((value) => typeof value === 'string')) throw new UnreadableError()
      this.values.set(field.name, values)
      return values
    } finally {
      this.reading.delete(field.name)
    }
  }
}

/** A name as compared: in lower case, its runs of space one, the word for its field's kind dropped from its end. */
function normalized(field: Field, name: string): string {
  let written = name.toLocaleLowerCase('lt').replace(/\s+/g, ' ').trim()
  for (const suffix of field.suffixes) {
    if (written.endsWith(` ${suffix}`)) written = written.slice(0, -suffix.length - 1)
  }
  return written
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
