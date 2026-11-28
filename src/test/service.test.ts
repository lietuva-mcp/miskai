import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { HERE } from '#test/fake-layer'
import { FakeSite } from '#test/fake-site'
import { closeWorlds, world, worldWith } from '#test/world'

afterEach(closeWorlds)

/** One permit by its id: one request, so each case watches the one the service is sent. */
const TOOL = 'miskai_permit'
const ID = { id: 12604589 }

test('the service refusing is an error, sent once and never retried', async () => {
  for (const status of [403, 404, 429, 503]) {
    const { client, layer } = await world()
    layer.refusing = status
    const answer = await client.call(TOOL, ID)
    assert.equal(answer.isError, true, answer.text)
    assert.equal(
      answer.text,
      `VMT's map service answered ${status}, asked once; it is not asked again`,
    )
    assert.equal(layer.seen.length, 1, `${status} was asked ${layer.seen.length} times`)
  }
})

test('a bot check is an error saying so, sent once and never retried', async () => {
  const { client, layer } = await world()
  layer.challenging = true
  const answer = await client.call(TOOL, ID)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /HTTP 403 with a bot check/)
  assert.equal(layer.seen.length, 1)
})

test('a server fault is asked once more, in its turn, and answered when it passes', async () => {
  for (const fault of [500, 502, 504]) {
    const { client, layer } = await world()
    layer.failing = 1
    layer.fault = fault
    const answer = await client.call(TOOL, ID)
    assert.equal(answer.isError, false, `${fault}: ${answer.text}`)
    assert.equal(layer.seen.length, 2, `${fault} was not asked again once`)
  }
})

test('a server fault twice in a row is an error and not asked a third time', async () => {
  const { client, layer } = await world()
  layer.failing = 5
  const answer = await client.call(TOOL, ID)
  assert.equal(answer.isError, true, answer.text)
  assert.equal(
    answer.text,
    "VMT's map service failed with 500 twice in a row; it does now and then, so try again in a minute",
  )
  assert.equal(layer.seen.length, 2)
})

test('a refusal after a fault says the request was sent twice', async () => {
  const { client, layer } = await world()
  layer.failing = 1
  layer.thenRefusing = 429
  const answer = await client.call(TOOL, ID)
  assert.equal(answer.isError, true, answer.text)
  assert.equal(
    answer.text,
    "VMT's map service answered 429, asked twice, the first a server fault; it is not asked again",
  )
  assert.equal(layer.seen.length, 2)
})

// ArcGIS answers its own errors inside a 200, a fault among them as one in the status would be.
test('an error the service answers inside a 200 is a fault, a refusal or a query it would not take', async () => {
  const cases: [string, string, number][] = [
    [
      '{"error":{"code":500,"message":"Unable to complete operation."}}',
      'failed with 500 twice',
      2,
    ],
    ['{"error":{"code":499,"message":"Token Required"}}', 'answered 499, asked once', 1],
    [
      '{"error":{"code":400,"message":"","details":["\'Invalid field: x\' parameter is invalid"]}}',
      "did not take the query (400: 'Invalid field: x' parameter is invalid)",
      1,
    ],
  ]
  for (const [body, said, asked] of cases) {
    const { client, layer } = await world()
    layer.answering = body
    const answer = await client.call(TOOL, ID)
    assert.equal(answer.isError, true, answer.text)
    assert.ok(answer.text.includes(said), `${body} answered ${answer.text}`)
    assert.equal(layer.seen.length, asked, body)
  }
})

test("an answer that is not the service's features is an error, never no permit", async () => {
  for (const body of [
    '<html><body>Maintenance</body></html>',
    '',
    '[]',
    'null',
    '{"features":{}}',
    '{"features":[7]}',
    '{"features":[{"properties":null}]}',
  ]) {
    const { client, layer } = await world()
    layer.answering = body
    const answer = await client.call(TOOL, ID)
    assert.equal(answer.isError, true, `${body} answered ${answer.text}`)
    assert.match(answer.text, /not its permits/, body)
    assert.equal(layer.seen.length, 1, 'an unreadable answer was asked again')
  }
})

test('an answer past the size limit is an error saying so', async () => {
  const { client, layer } = await world()
  layer.answering = `{"features":[],"padding":"${'x'.repeat(12 * 1024 * 1024)}"}`
  const answer = await client.call(TOOL, ID)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /more than the 12 MB this server reads/)
})

test('a redirect on the service is followed, in its own turn', async () => {
  const pace = 50
  const { client, layer } = await worldWith({ pace, env: {} })
  layer.redirecting = HERE
  layer.redirects = 1
  const started = performance.now()
  const answer = await client.call(TOOL, ID)
  assert.equal(answer.isError, false, answer.text)
  assert.equal(layer.seen.length, 2, 'the redirect was not followed')
  const [, second = 0] = layer.arrived
  assert.ok(second - started >= pace - 2, `the redirect came ${second - started} ms into the call`)
})

test('a redirect off the service is refused, and the other origin never asked', async () => {
  const elsewhere = await FakeSite.start((_request, response) => response.end('{"features":[]}'))
  try {
    // The second has nowhere to go: a Location that is no address.
    for (const target of [`${elsewhere.origin}/layer/0/query`, 'http://[']) {
      const { client, layer } = await world()
      layer.redirecting = target
      const answer = await client.call(TOOL, ID)
      assert.equal(answer.isError, true, answer.text)
      assert.equal(
        answer.text,
        "VMT's map service redirected the request away from itself, so it was not followed",
      )
      assert.equal(layer.seen.length, 1)
    }
    assert.equal(elsewhere.seen.length, 0)
  } finally {
    await elsewhere.close()
  }
})

test('a redirect loop is given up after 3 redirects', async () => {
  const { client, layer } = await world()
  layer.redirecting = HERE
  const answer = await client.call(TOOL, ID)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /redirected more than 3 times/)
  assert.equal(layer.seen.length, 4)
})

test('a service that cannot be reached says so', async () => {
  const { client, layer } = await world()
  await layer.close()
  const answer = await client.call(TOOL, ID)
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /^VMT's map service could not be reached \(/)
})
