import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { FakeSite } from '#test/fake-site'
import { closeWorlds, type Start, TEST_PACE_MS, type World, worldWith } from '#test/world'

afterEach(closeWorlds)

const TOOL = 'miskai_permits_by_parcel'

/** A parcel with no permits: once the names are read, a call for it is one request. */
const EMPTY = { parcel: '1000/0001:1' }
const PERMITS_QUERY =
  'Leidimas?kad_sklypo_nr=100000010001&select(_id,numeris,serija,mu,ur_gir,strukp)&limit(101)'

/**
 * A server whose names are read, so its next call for EMPTY is the one request a test watches: a cold call asks
 * seven side by side, and which of them meets a fault first is the network's to say.
 */
async function warmed(start: Start): Promise<World & { since: number }> {
  const made = await worldWith(start)
  const answer = await made.client.call(TOOL, EMPTY)
  assert.equal(answer.isError, false, answer.text)
  return { ...made, since: made.api.seen.length }
}

const AT_TEST_PACE: Start = { pace: TEST_PACE_MS, env: {} }

test('the API refusing is an error, sent once and never retried', async () => {
  for (const status of [403, 404, 429, 503]) {
    const { client, api, since } = await warmed(AT_TEST_PACE)
    api.refusing = status
    const answer = await client.call(TOOL, EMPTY)
    assert.equal(answer.isError, true, answer.text)
    assert.equal(
      answer.text,
      `data.gov.lt's API answered HTTP ${status}, asked once; it is not asked again`,
    )
    assert.deepEqual(api.seen.slice(since), [PERMITS_QUERY], `${status}`)
  }
})

test('a refusal of a cold call is no request asked twice', async () => {
  const { client, api } = await worldWith(AT_TEST_PACE)
  api.refusing = 429
  const answer = await client.call(TOOL, EMPTY)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /HTTP 429, asked once/)
  assert.equal(new Set(api.seen).size, api.seen.length, api.seen.join('\n'))
})

test('a bot check is an error saying so, sent once and never retried', async () => {
  const { client, api, since } = await warmed(AT_TEST_PACE)
  api.challenging = true
  const answer = await client.call(TOOL, EMPTY)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /HTTP 403 with a bot check/)
  assert.deepEqual(api.seen.slice(since), [PERMITS_QUERY])
})

// The API answers 500 now and then, the same request a moment later answering (2026-11-28).
test('a server fault is asked once more and answered when it passes', async () => {
  for (const fault of [500, 502, 504]) {
    const { client, api, since } = await warmed(AT_TEST_PACE)
    api.failing = 1
    api.fault = fault
    const answer = await client.call(TOOL, EMPTY)
    assert.equal(answer.isError, false, `${fault}: ${answer.text}`)
    assert.deepEqual(answer.json.permits, [])
    assert.deepEqual(api.seen.slice(since), [PERMITS_QUERY, PERMITS_QUERY], `${fault}`)
  }
})

test('a fault in a cold call is asked once more, and the answer is whole', async () => {
  const { client, api } = await worldWith(AT_TEST_PACE)
  api.failing = 1
  const answer = await client.call(TOOL, { parcel: '5380/0003:2' })
  assert.equal(answer.isError, false, answer.text)
  assert.equal((answer.json.permits as unknown[]).length, 10)
  // Six names, the permits, and their plots, measures, dates and district: eleven, one of them twice.
  assert.equal(api.seen.length, 12, api.seen.join('\n'))
  assert.equal(new Set(api.seen).size, 11)
})

test('a server fault twice in a row is an error and not asked a third time', async () => {
  const { client, api, since } = await warmed(AT_TEST_PACE)
  api.failing = 5
  const answer = await client.call(TOOL, EMPTY)
  assert.equal(answer.isError, true, answer.text)
  assert.equal(
    answer.text,
    "data.gov.lt's API failed with HTTP 500 twice in a row; it does now and then, so try again in a minute",
  )
  assert.deepEqual(api.seen.slice(since), [PERMITS_QUERY, PERMITS_QUERY])
})

test('a refusal after a fault says the request was sent twice', async () => {
  const { client, api, since } = await warmed(AT_TEST_PACE)
  api.failing = 1
  api.thenRefusing = 429
  const answer = await client.call(TOOL, EMPTY)
  assert.equal(answer.isError, true, answer.text)
  assert.equal(
    answer.text,
    "data.gov.lt's API answered HTTP 429, asked twice, the first a server fault; it is not asked again",
  )
  assert.equal(api.seen.length - since, 2)
})

test('an answer that is no rows is an error, never an empty list', async () => {
  for (const body of [
    '<html><body>Techniniai darbai</body></html>',
    '',
    '{"rows":[]}',
    '{"_data":{}}',
    '{"_data":null}',
    '[]',
    'null',
    '{"_data":[7]}',
    '{"_data":[{"_id":1,"numeris":"septyni"}]}',
  ]) {
    const { client, api, since } = await warmed(AT_TEST_PACE)
    api.answering = body
    const answer = await client.call(TOOL, EMPTY)
    assert.equal(answer.isError, true, `${body} answered ${answer.text}`)
    assert.match(answer.text, /not its rows/, body)
    assert.equal(api.seen.length - since, 1, 'an unreadable answer was asked again')
  }
})

test('an answer past the size limit is an error saying so', async () => {
  const { client, api } = await warmed(AT_TEST_PACE)
  api.answering = `{"_data":[],"padding":"${'x'.repeat(12 * 1024 * 1024)}"}`
  const answer = await client.call(TOOL, EMPTY)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /more than the 12 MB this server reads/)
})

test('a redirect on the API is followed, in its own turn', async () => {
  const pace = 50
  const { client, api, since } = await warmed({ pace, env: {} })
  api.redirecting = `/datasets/gov/miskai/leidimai/${PERMITS_QUERY}`
  api.redirects = 1
  const answer = await client.call(TOOL, EMPTY)
  assert.equal(answer.isError, false, answer.text)
  assert.deepEqual(api.seen.slice(since), [PERMITS_QUERY, PERMITS_QUERY])
  const [first = 0, second = 0] = api.arrived.slice(since)
  assert.ok(second - first >= pace - 15, `the redirect came ${second - first} ms after its request`)
})

test('a redirect off the API is refused, and the other origin never asked', async () => {
  const elsewhere = await FakeSite.start((_request, response) => response.end('{"_data":[]}'))
  try {
    // The second has nowhere to go: a Location that is no address.
    for (const target of [
      `${elsewhere.origin}/datasets/gov/miskai/leidimai/Leidimas`,
      'http://[',
    ]) {
      const { client, api, since } = await warmed(AT_TEST_PACE)
      api.redirecting = target
      const answer = await client.call(TOOL, EMPTY)
      assert.equal(answer.isError, true, answer.text)
      assert.equal(
        answer.text,
        "data.gov.lt's API redirected the request away from itself, so it was not followed",
      )
      assert.equal(api.seen.length - since, 1)
    }
    assert.equal(elsewhere.seen.length, 0)
  } finally {
    await elsewhere.close()
  }
})

test('a redirect loop is given up after 3 redirects', async () => {
  const { client, api, since } = await warmed(AT_TEST_PACE)
  api.redirecting = `/datasets/gov/miskai/leidimai/${PERMITS_QUERY}`
  const answer = await client.call(TOOL, EMPTY)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /redirected more than 3 times/)
  assert.equal(api.seen.length - since, 4)
})

test('an API that cannot be reached says so', async () => {
  const { client, api } = await worldWith(AT_TEST_PACE)
  await api.close()
  const answer = await client.call(TOOL, EMPTY)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /^data\.gov\.lt's API could not be reached \(/)
})
