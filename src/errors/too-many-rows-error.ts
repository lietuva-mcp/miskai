import { ToolError } from '#errors/tool-error'

/**
 * An answer the service cut at its limit where the whole was needed: the rest would be missing without a word, so
 * none of it is answered.
 */
export class TooManyRowsError extends ToolError {
  override name = 'TooManyRowsError'
  constructor(limit: number) {
    super(
      `VMT's map service holds more than the ${limit} rows one answer here reads, so none were answered`,
    )
  }
}
