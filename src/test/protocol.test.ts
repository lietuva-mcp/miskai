import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { afterEach, test } from 'node:test'
import { configFrom } from '#config'
import { serverFor } from '#serve'
import { Client } from '#test/client'
import { closeWorlds, world } from '#test/world'
import { VERSION } from '#version'

afterEach(closeWorlds)

test('tools/list lists every tool, read-only, with its input schema', async () => {
  const { client } = await world()
  const listed = await client.request('tools/list', {})
  const tools = (listed.result as { tools: Record<string, unknown>[] }).tools
  assert.deepEqual(
    tools.map((tool) => tool.name),
    ['miskai_permits_by_parcel', 'miskai_permits_near', 'miskai_permits_in', 'miskai_permit'],
  )
  for (const tool of tools) {
    assert.equal((tool.inputSchema as { type: string }).type, 'object')
    assert.equal((tool.annotations as { readOnlyHint: boolean }).readOnlyHint, true)
  }
})

test('malformed JSON-RPC is answered with an error, and the server keeps serving', async () => {
  const { client } = await world()
  client.send('{not json')
  client.send('[1, 2]')
  client.send('{"jsonrpc":"2.0","id":"no-method"}')
  const unknown = await client.request('resources/list', {})
  assert.equal((unknown.error as { code: number }).code, -32601)
  const noTool = await client.request('tools/call', { name: 'nope', arguments: {} })
  assert.equal((noTool.error as { code: number }).code, -32602)
  const ping = await client.request('ping', {})
  assert.deepEqual(ping.result, {})
  assert.deepEqual(
    client.unasked.map((message) => [message.id, (message.error as { code: number }).code]),
    [
      [null, -32700],
      [null, -32600],
      ['no-method', -32600],
    ],
  )
})

test('the version the server answers with is the one package.json publishes', async () => {
  const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
  assert.equal(VERSION, pkg.version)
  const client = new Client(serverFor({ ...configFrom({}), layer: 'http://127.0.0.1:9/layer/0' }))
  const initialized = await client.request('initialize', { protocolVersion: '2025-06-18' })
  await client.close()
  const result = initialized.result as { protocolVersion: string; serverInfo: { version: string } }
  assert.equal(result.serverInfo.version, pkg.version)
  assert.equal(result.protocolVersion, '2025-06-18')
})

test('a layer that is no web address stops the server being built', () => {
  for (const layer of ['', 'services6.arcgis.com', 'https://', 'mailto:someone']) {
    assert.throws(() => serverFor({ ...configFrom({}), layer }), /web address/, layer)
  }
})

test('valid counts from the day it is in Vilnius', () => {
  assert.match(configFrom({}).today(), /^\d{4}-\d{2}-\d{2}$/)
  const vilnius = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vilnius' }).format(
    new Date(),
  )
  assert.equal(configFrom({}).today(), vilnius)
})
