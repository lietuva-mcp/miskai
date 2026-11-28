import { ToolError } from '#errors/tool-error'

export class UnreachableError extends ToolError {
  override name = 'UnreachableError'
  constructor(cause: string) {
    super(`data.gov.lt's API could not be reached (${cause})`)
  }
}
