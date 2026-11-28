import { ToolError } from '#errors/tool-error'

/** An answer that is not the service's features: an outage page, or a service that changed its fields. */
export class UnreadableError extends ToolError {
  override name = 'UnreadableError'
  constructor() {
    super(
      "VMT's map service answered something that is not its permits; it may be down or have changed",
    )
  }
}
