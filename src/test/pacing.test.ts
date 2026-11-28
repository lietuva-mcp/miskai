import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { configFrom } from '#config'
import { BusyError } from '#errors/busy-error'
import { MAX_QUEUE_MS, PACE_MS, Pacer } from '#site/pacer'
import { closeWorlds, world, worldWith } from '#test/world'

afterEach(closeWorlds)

test('the API is asked at most once per pace, a fault asked again in its turn, the first at once', async () => {
  const { client, api } = await worldWith({ pace: PACE_MS, env: {} })
  api.failing = 1
  const started = performance.now()
  const answer = await client.call('miskai_permits_by_parcel', { parcel: '1000/0001:1' })
  assert.equal(answer.isError, false, answer.text)
  const [first, ...rest] = api.arrived
  // A cold call: the fault and its retry, five more classifiers, the last change and the parcel's permits.
  assert.equal(rest.length, 7, api.seen.join(' '))
  assert.ok((first ?? Number.POSITIVE_INFINITY) - started < PACE_MS, 'the first request waited')
  // Turns are spaced, not arrivals: a request on a new connection arrives tens of milliseconds after its turn (a CI
  // runner, 2026-11-28), so each is held to the earliest its turn can be, counted from the call.
  rest.forEach((at, i) => {
    const earliest = (i + 1) * PACE_MS
    assert.ok(
      at - started >= earliest - 2,
      `request ${i + 2} came ${(at - started).toFixed(0)} ms into the call, before its turn at ${earliest}`,
    )
  })
})

test('the API is paced at 250 ms: at 100 it answered 429 within a minute', () => {
  assert.equal(PACE_MS, 250)
  assert.equal(configFrom({}).pace, PACE_MS)
  assert.equal(configFrom({}).api, 'https://get.data.gov.lt')
})

// One agent's burst would otherwise book minutes of turns and queue every other call behind it.
test('a turn further off than the queue is refused at once and books nothing', async () => {
  const pacer = new Pacer(MAX_QUEUE_MS / 2 + 100)
  const waiting = new AbortController()
  const booked = [pacer.wait(waiting.signal), pacer.wait(waiting.signal)]
  const started = performance.now()
  await assert.rejects(pacer.wait(waiting.signal), BusyError)
  assert.ok(performance.now() - started < 50, 'refusing was not at once')
  await sleep(300)
  // Had the refused call booked its turn, this one's would be past the queue too.
  const next = pacer.wait(waiting.signal)
  const refused = await Promise.race([
    next.then(
      () => false,
      (error: unknown) => error instanceof BusyError,
    ),
    sleep(50, false),
  ])
  assert.equal(refused, false, 'the refused call booked a turn')
  waiting.abort()
  await Promise.allSettled([...booked, next])
})

test('a call the client cancels is dropped mid-request and not answered', {
  timeout: 5_000,
}, async () => {
  const { client, api } = await world()
  let release = () => {}
  api.holding = new Promise((resolve) => {
    release = resolve
  })
  const pending = client.call('miskai_permits_by_parcel', { parcel: '5380/0003:2' })
  await api.firstRequest()
  client.notify('notifications/cancelled', { requestId: client.lastId })
  const answered = await Promise.race([pending.then(() => true), sleep(100).then(() => false)])
  assert.equal(answered, false, 'the cancelled call was answered')
  api.holding = null
  release()
  const ping = await client.request('ping', {})
  assert.deepEqual(ping.result, {})
})

test('a call the client cancels stops waiting for its turn', async () => {
  const { client } = await worldWith({ pace: PACE_MS, env: {} })
  const pending = client.call('miskai_permits_by_parcel', { parcel: '1000/0001:1' })
  await sleep(20)
  client.notify('notifications/cancelled', { requestId: client.lastId })
  const started = performance.now()
  const answered = await Promise.race([pending.then(() => true), sleep(PACE_MS).then(() => false)])
  assert.equal(answered, false, 'the cancelled call was answered')
  const ping = await client.request('ping', {})
  assert.deepEqual(ping.result, {})
  assert.ok(performance.now() - started < PACE_MS * 2, 'the server was held by the cancelled call')
})
