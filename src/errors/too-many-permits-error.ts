import { ToolError } from '#errors/tool-error'

/**
 * A parcel number with more permits than one answer holds. A parcel in the data has at most 27 (2026-11-28); only a
 * placeholder number has more, such as 4190/9999:999, which 103 permits share.
 */
export class TooManyPermitsError extends ToolError {
  override name = 'TooManyPermitsError'
  constructor(parcel: string, limit: number) {
    super(
      `${parcel} has more than the ${limit} permits one answer holds, so none were answered; a number with this ` +
        'many is likely a placeholder that permits share, not one parcel',
    )
  }
}
