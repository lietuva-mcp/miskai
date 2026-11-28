import { ToolError } from '#errors/tool-error'

/**
 * The API refusing a request (a 403, 429 or 503, or any status but a fault): never sent again, since a hosted
 * server's one address is every one of its users'. asked counts a fault's one more try before it.
 */
export class RefusedError extends ToolError {
  override name = 'RefusedError'
  readonly status: number
  readonly asked: number
  constructor(status: number, asked: number) {
    const times = asked > 1 ? 'twice, the first a server fault' : 'once'
    super(`data.gov.lt's API answered HTTP ${status}, asked ${times}; it is not asked again`)
    this.status = status
    this.asked = asked
  }
}
