import { ToolError } from '#errors/tool-error'

/**
 * The API failing with a server error twice in a row. It fails so now and then by itself, unlike a refusal
 * (RefusedError), so the one request was sent a second time, in its turn, and no more.
 */
export class FaultError extends ToolError {
  override name = 'FaultError'
  readonly status: number
  constructor(status: number) {
    super(
      `data.gov.lt's API failed with HTTP ${status} twice in a row; it does now and then, so try again in a minute`,
    )
    this.status = status
  }
}
