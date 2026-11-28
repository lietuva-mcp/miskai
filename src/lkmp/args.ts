import { ArgumentError } from '#errors/argument-error'

/**
 * Which permits count as valid: those valid on the day on, and with or_later those whose validity starts after it
 * too. Without a valid_on, the day is today and or_later is true: every permit not yet over.
 */
export type Valid = { on: string; or_later: boolean }

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/** The valid_on argument, a real day from 2000 to 2100, or today and later where it is left out. */
export function validFrom(args: Record<string, unknown>, today: string): Valid {
  const on = dayFrom(args, 'valid_on')
  return on === null ? { on: today, or_later: true } : { on, or_later: false }
}

/** A day argument, YYYY-MM-DD, a real day from 2000 to 2100, or null where it is left out. */
export function dayFrom(args: Record<string, unknown>, name: string): string | null {
  const asked = args[name] ?? null
  if (asked === null) return null
  const [, year = '', month = '', day = ''] =
    typeof asked === 'string' ? (DAY.exec(asked) ?? []) : []
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  const real = year !== '' && date.toISOString().slice(0, 10) === asked
  if (!real || year < '2000' || year > '2100') {
    throw new ArgumentError(`${name} must be a day written as YYYY-MM-DD, such as 2026-05-01`)
  }
  return asked as string
}

/** How many to answer, and how many at most. */
export type Bounds = { fallback: number; max: number }

/** The limit argument: a whole number from 1 to max, fallback where it is left out. */
export function limitFrom(args: Record<string, unknown>, bounds: Bounds): number {
  const limit = args.limit ?? bounds.fallback
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > bounds.max) {
    throw new ArgumentError(`limit must be a whole number from 1 to ${bounds.max}`)
  }
  return limit
}

/** A text argument, trimmed, or null where it is left out; one that is no text, or empty, is refused. */
export function textFrom(args: Record<string, unknown>, name: string): string | null {
  const value = args[name] ?? null
  if (value === null) return null
  if (typeof value !== 'string' || value.trim() === '' || value.length > 200) {
    throw new ArgumentError(`${name} must be text of 1 to 200 characters`)
  }
  return value.trim()
}

/** A number argument from min to max, or null where it is left out. */
export function numberFrom(
  args: Record<string, unknown>,
  name: string,
  range: { min: number; max: number },
): number | null {
  const value = args[name] ?? null
  if (value === null) return null
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < range.min ||
    value > range.max
  ) {
    throw new ArgumentError(`${name} must be a number from ${range.min} to ${range.max}`)
  }
  return value
}
