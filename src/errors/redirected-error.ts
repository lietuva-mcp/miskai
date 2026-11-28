import { ToolError } from '#errors/tool-error'

/** A redirect off the API's origin, or one with nowhere to go: following it would answer what nobody asked. */
export class RedirectedError extends ToolError {
  override name = 'RedirectedError'
  constructor() {
    super("data.gov.lt's API redirected the request away from itself, so it was not followed")
  }
}
