import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { afterEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { configFrom } from '#config'
import { ConfigError } from '#errors/config-error'
import { closeWorlds, TEST_PACE_MS, world, worldWith } from '#test/world'

afterEach(closeWorlds)

const MALFORMED = ['', 'a b', '-example.com', 'x) Mozilla/5.0 (', 'x'.repeat(101)]

test('the API is told who is asking, never as a browser', async () => {
  const { client, api } = await world()
  await client.call('miskai_permits_by_parcel', { parcel: '1000/0001:1' })
  assert.ok(api.agents.length > 0)
  for (const agent of api.agents) {
    assert.match(
      agent,
      /^lietuva-mcp-miskai\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/lietuva-mcp\/miskai\)$/,
    )
  }
})

test('the API is told who runs the server when someone hosts it', async () => {
  const { client, api } = await worldWith({
    pace: TEST_PACE_MS,
    env: { LIETUVA_MCP_OPERATOR: 'example.org' },
  })
  await client.call('miskai_permits_by_parcel', { parcel: '1000/0001:1' })
  assert.match(
    api.agents[0] ?? '',
    /^lietuva-mcp-miskai\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/lietuva-mcp\/miskai; operated by example\.org\)$/,
  )
})

test('an operator name that could forge the user agent is refused', () => {
  for (const operator of MALFORMED) {
    assert.throws(() => configFrom({ LIETUVA_MCP_OPERATOR: operator }), ConfigError, operator)
  }
})

test("the template's generic MCP_OPERATOR is not this server's", () => {
  assert.doesNotMatch(configFrom({ MCP_OPERATOR: 'example.org' }).userAgent, /operated by/)
})

test('a malformed operator stops the server at start, saying why', () => {
  const started = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('../main.ts', import.meta.url))],
    {
      env: { ...process.env, LIETUVA_MCP_OPERATOR: 'a b' },
      input: '{"jsonrpc":"2.0","id":1,"method":"ping"}\n',
      encoding: 'utf8',
      timeout: 10_000,
    },
  )
  assert.equal(started.status, 1)
  assert.equal(started.stdout, '')
  assert.match(
    started.stderr,
    /^miskai-mcp: LIETUVA_MCP_OPERATOR must be a name such as example\.com/,
  )
})
