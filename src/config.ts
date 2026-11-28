import { ConfigError } from '#errors/config-error'
import { PACE_MS } from '#site/pacer'
import { VERSION } from '#version'

export type Config = {
  /** VMT's felling-permit layer, or a test's in its place. */
  layer: string
  /** The least time between two requests to it, in milliseconds. */
  pace: number
  /** Who is asking, sent with every request rather than passing for a browser. */
  userAgent: string
  /** The day it is in Lithuania, YYYY-MM-DD: what "valid" counts from. */
  today: () => string
}

/**
 * The layer behind VMT's public map of felling permits (atvira.amvmt.lt), an ArcGIS Online feature service: item
 * d431c8f946054697909277c97e67e51e, lkmp_data_polygons.
 */
export const PRODUCTION =
  'https://services6.arcgis.com/9d0vtWtIrdsf4pvs/arcgis/rest/services/lkmp_data/FeatureServer/0'

const HOME = 'https://github.com/lietuva-mcp/miskai'

/** A name such as example.com: nothing that could close the comment and forge the rest of the header. */
const OPERATOR = /^[A-Za-z0-9][A-Za-z0-9.-]{0,99}$/

/** The day in Vilnius, as en-CA writes a date: YYYY-MM-DD. */
const VILNIUS = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vilnius' })

/**
 * The config this process's environment describes. LIETUVA_MCP_OPERATOR is for whoever hosts the server for others:
 * their name goes into the user agent, so a service seeing many people's requests from one address knows whose.
 */
export function configFrom(env: Record<string, string | undefined>): Config {
  return {
    layer: PRODUCTION,
    pace: PACE_MS,
    userAgent: userAgent(env.LIETUVA_MCP_OPERATOR),
    today: () => VILNIUS.format(new Date()),
  }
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
