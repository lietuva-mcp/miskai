import { ToolError } from '#errors/tool-error'

/** A place with more valid permits than one answer holds; the summary tool counts any number of them. */
export class TooManyPermitsError extends ToolError {
  override name = 'TooManyPermitsError'
  constructor(place: string, limit: number) {
    super(
      `${place} has more than the ${limit} permits one answer holds, so none were answered; ` +
        'miskai_permits_in counts and sums any number of them',
    )
  }
}
