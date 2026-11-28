import { configFrom } from '#config'
import { serverFor } from '#serve'
import { Client } from '#test/client'
import { FakeApi } from '#test/fake-api'

export type World = { client: Client; api: FakeApi }

/** The pace a test's server keeps: short, so a suite of ten-request calls stays quick. */
export const TEST_PACE_MS = 1

/** How a test's server is started: its pace, and the whole environment it reads its config from. */
export type Start = { pace: number; env: Record<string, string> }

const worlds: World[] = []

/** The server under test at the test pace, with no environment of its own. */
export function world(): Promise<World> {
  return worldWith({ pace: TEST_PACE_MS, env: {} })
}

/** The server under test, initialized, over a fake of the API; closeWorlds ends it. */
export async function worldWith(start: Start): Promise<World> {
  const api = await FakeApi.start()
  const client = new Client(
    serverFor({ ...configFrom(start.env), api: api.origin, pace: start.pace }),
  )
  await client.request('initialize', { protocolVersion: '2025-06-18', capabilities: {} })
  const made = { client, api }
  worlds.push(made)
  return made
}

/** Closes every world a test made; each test file runs it after each test. */
export async function closeWorlds(): Promise<void> {
  for (const made of worlds.splice(0)) {
    await made.client.close()
    await made.api.close()
  }
}
