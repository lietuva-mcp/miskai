import { ToolError } from '#errors/tool-error'

/**
 * More rows than one request reads: answering the first of them would let the API's order decide which are left
 * out, so none are answered.
 */
export class TooManyRowsError extends ToolError {
  override name = 'TooManyRowsError'
  readonly limit: number
  constructor(limit: number) {
    super(
      `data.gov.lt's API holds more than the ${limit} rows one request reads here, so none were answered`,
    )
    this.limit = limit
  }
}
