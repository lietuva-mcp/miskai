import { ToolError } from '#errors/tool-error'

/**
 * The service failing with a server error twice in a row (HTTP 500, 502 or 504, or the same code in its answer).
 * Such a fault passes by itself, unlike a refusal (RefusedError), so the one request was sent a second time, in
 * its turn, and no more.
 */
export class FaultError extends ToolError {
  override name = 'FaultError'
  readonly status: number
  constructor(status: number) {
    super(
      `VMT's map service failed with ${status} twice in a row; it does now and then, so try again in a minute`,
    )
    this.status = status
  }
}
