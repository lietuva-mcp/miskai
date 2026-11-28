import { ToolError } from '#errors/tool-error'

/** An answer that is not the API's rows: an outage page, or an API that changed its shape. */
export class UnreadableError extends ToolError {
  override name = 'UnreadableError'
  constructor() {
    super(
      "data.gov.lt's API answered something that is not its rows; it may be down or have changed",
    )
  }
}
