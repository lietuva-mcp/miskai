import { configFrom } from '#config'
import { serverFor } from '#serve'
import { Client } from '#test/client'
import { FakeLayer, LAYER_PATH } from '#test/fake-layer'

export type World = { client: Client; layer: FakeLayer }

/** The pace a test's server keeps: short, so a suite of several-request calls stays quick. */
export const TEST_PACE_MS = 1

/** The day the fixtures were saved on, and every test's today: what "valid" counts from. */
export const TODAY = '2026-11-28'

/** Every answer's last line, word for word: whose map it is, on what terms, read today. */
export const SOURCE_LINE =
  '_Source: Valstybinė miškų tarnyba, leidimų kirsti mišką žemėlapis (atvira.amvmt.lt), published by VMT as ' +
  `open data with no licence stated, read ${TODAY}._`

/** How a test's server is started: its pace, and the whole environment it reads its config from. */
export type Start = { pace: number; env: Record<string, string> }

const worlds: World[] = []

/** The server under test at the test pace, with no environment of its own. */
export function world(): Promise<World> {
  return worldWith({ pace: TEST_PACE_MS, env: {} })
}

/** The server under test, initialized, over a fake of the layer; closeWorlds ends it. */
export async function worldWith(start: Start): Promise<World> {
  const layer = await FakeLayer.start()
  const config = {
    ...configFrom(start.env),
    layer: `${layer.origin}${LAYER_PATH}`,
    pace: start.pace,
    today: () => TODAY,
  }
  const client = new Client(serverFor(config))
  await client.request('initialize', { protocolVersion: '2025-06-18', capabilities: {} })
  const made = { client, layer }
  worlds.push(made)
  return made
}

/** Closes every world a test made; each test file runs it after each test. */
export async function closeWorlds(): Promise<void> {
  for (const made of worlds.splice(0)) {
    await made.client.close()
    await made.layer.close()
  }
}
