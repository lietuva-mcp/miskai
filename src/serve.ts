import type { Config } from '#config'
import { ConfigError } from '#errors/config-error'
import { McpServer } from '#mcp/server'
import { FellingPermits } from '#miskai/permits'
import { Spinta } from '#miskai/spinta'
import { permitsByParcelTool } from '#miskai/tools'
import { VERSION } from '#version'

const INSTRUCTIONS =
  "Lithuania's felling permits (leidimai kirsti mišką), from the State Forest Service's open data on " +
  'get.data.gov.lt: the permits on one cadastral parcel with miskai_permits_by_parcel. The data is a snapshot ' +
  '(each answer says when it last changed), not the live register, and CC BY 4.0: name Valstybinė miškų tarnyba ' +
  'as its source, as every answer does.'

/** The server config describes: its one tool reads one API, through one client and one pace. */
export function serverFor(config: Config): McpServer {
  const api = new Spinta(originOf(config.api), config.pace, config.userAgent)
  return new McpServer({ name: 'miskai', version: VERSION, instructions: INSTRUCTIONS }, [
    permitsByParcelTool(new FellingPermits(api)),
  ])
}

/** The API as a URL, refused at start where it is no origin, where otherwise every call would be "unreachable". */
function originOf(api: string): URL {
  let url: URL | null = null
  try {
    url = new URL(api)
  } catch {
    // Said below, with the rest.
  }
  if (url === null || url.host === '') {
    throw new ConfigError(`the API must be an origin such as https://get.data.gov.lt, not "${api}"`)
  }
  return url
}
