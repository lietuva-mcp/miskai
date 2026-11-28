import type { Config } from '#config'
import { ConfigError } from '#errors/config-error'
import { permitsByParcelTool } from '#lkmp/by-parcel'
import { permitsInTool } from '#lkmp/in'
import { Layer } from '#lkmp/layer'
import { permitsNearTool } from '#lkmp/near'
import { permitTool } from '#lkmp/permit'
import { Vocabulary } from '#lkmp/vocabulary'
import { McpServer } from '#mcp/server'
import { Reader } from '#site/reader'
import { VERSION } from '#version'

const INSTRUCTIONS =
  "Lithuania's valid felling permits (leidimai kirsti mišką), from the State Forest Service's (VMT) live map of " +
  'permits at atvira.amvmt.lt, updated daily: the permits on a parcel or forest quarter (miskai_permits_by_parcel), ' +
  'near a point (miskai_permits_near), summed for an area (miskai_permits_in), and one permit with its polygon ' +
  '(miskai_permit). VMT publishes the map as open data with no licence stated: name Valstybinė miškų tarnyba as ' +
  'the source, as every answer does.'

/** The server config describes: its tools read one layer, through one reader and one pace. */
export function serverFor(config: Config): McpServer {
  const layer = new Layer(originOf(config.layer), new Reader(config.pace, config.userAgent))
  const map = { layer, vocabulary: new Vocabulary(layer), today: config.today }
  return new McpServer({ name: 'miskai', version: VERSION, instructions: INSTRUCTIONS }, [
    permitsByParcelTool(map),
    permitsNearTool(map),
    permitsInTool(map),
    permitTool(map),
  ])
}

/** The layer as a URL, refused at start where it is no web address, where every call would be "unreachable". */
function originOf(layer: string): URL {
  let url: URL | null = null
  try {
    url = new URL(layer)
  } catch {
    // Said below, with the rest.
  }
  if (url === null || url.host === '' || !url.protocol.startsWith('http')) {
    throw new ConfigError(
      `the layer must be a web address such as ${'https://services6.arcgis.com/…'}, not "${layer}"`,
    )
  }
  return url
}
