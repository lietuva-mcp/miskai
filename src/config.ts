import { ConfigError } from '#errors/config-error'
import { PACE_MS } from '#site/pacer'
import { VERSION } from '#version'

export type Config = {
  /** Where the open-data API answers: get.data.gov.lt, or a test's. */
  api: string
  /** The least time between two requests to the API, in milliseconds. */
  pace: number
  /** Who is asking, sent with every request rather than passing for a browser. */
  userAgent: string
}

/** The State Forest Service's open data, as data.gov.lt serves it. */
export const PRODUCTION = 'https://get.data.gov.lt'

const HOME = 'https://github.com/lietuva-mcp/miskai'

/** A name such as example.com: nothing that could close the comment and forge the rest of the header. */
const OPERATOR = /^[A-Za-z0-9][A-Za-z0-9.-]{0,99}$/

/**
 * The config this process's environment describes. LIETUVA_MCP_OPERATOR is for whoever hosts the server for others:
 * their name goes into the user agent, so an API seeing many people's requests from one address knows whose they are.
 */
export function configFrom(env: Record<string, string | undefined>): Config {
  return { api: PRODUCTION, pace: PACE_MS, userAgent: userAgent(env.LIETUVA_MCP_OPERATOR) }
}

function userAgent(operator: string | undefined): string {
  if (operator === undefined) return `lietuva-mcp-miskai/${VERSION} (+${HOME})`
  if (!OPERATOR.test(operator)) {
    throw new ConfigError(
      'LIETUVA_MCP_OPERATOR must be a name such as example.com: letters, digits, dots and hyphens, at most 100.',
    )
  }
  return `lietuva-mcp-miskai/${VERSION} (+${HOME}; operated by ${operator})`
}
