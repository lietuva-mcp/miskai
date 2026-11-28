import { ToolError } from '#errors/tool-error'

/** The service answered with a bot check: a refusal, never solved, worked around or retried. */
export class ChallengedError extends ToolError {
  override name = 'ChallengedError'
  constructor(status: number) {
    super(
      `VMT's map service answered HTTP ${status} with a bot check; it refuses scripted clients from here, so ` +
        'nothing was read and the request is not retried',
    )
  }
}
