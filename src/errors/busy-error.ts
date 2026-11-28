import { ToolError } from '#errors/tool-error'

/** This server's own turn to ask the map service is too far off: refused, not queued for minutes. */
export class BusyError extends ToolError {
  override name = 'BusyError'
  constructor() {
    super(
      "VMT's map service is being asked too often from here just now; try again in a few seconds",
    )
  }
}
