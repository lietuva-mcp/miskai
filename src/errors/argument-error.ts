import { ToolError } from '#errors/tool-error'

/** The arguments a tool was sent are not what it lists; said before the map service is asked. */
export class ArgumentError extends ToolError {
  override name = 'ArgumentError'
}
