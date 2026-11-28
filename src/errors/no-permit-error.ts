import { ToolError } from '#errors/tool-error'

/** An id the map holds no permit for: a typo, or a permit removed from the map. */
export class NoPermitError extends ToolError {
  override name = 'NoPermitError'
  constructor(id: number) {
    super(`VMT's map holds no permit with id ${id}; ids are the ones the other miskai tools answer`)
  }
}
