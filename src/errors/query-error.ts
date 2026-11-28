import { ToolError } from '#errors/tool-error'

/** The service would not take a query: it answered an error of its own in place of features (HTTP 200). */
export class QueryError extends ToolError {
  override name = 'QueryError'
  constructor(code: number, detail: string) {
    super(`VMT's map service did not take the query (${code}${detail === '' ? '' : `: ${detail}`})`)
  }
}
