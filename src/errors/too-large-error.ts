import { ToolError } from '#errors/tool-error'

/** An answer past the size this server reads, so an answer cannot fill its memory. */
export class TooLargeError extends ToolError {
  override name = 'TooLargeError'
  constructor(limit: number) {
    super(
      `data.gov.lt's API answered more than the ${limit / (1024 * 1024)} MB this server reads, so nothing was read`,
    )
  }
}
