/** The environment this server was started with is wrong; said once, at start, before any client is served. */
export class ConfigError extends Error {
  override name = 'ConfigError'
}
