import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { labelsOf, lastLine, tableOf } from '#test/markdown'
import { closeWorlds, SOURCE_LINE, TODAY, world } from '#test/world'

afterEach(closeWorlds)

const TOOL = 'miskai_permits_near'

/** A point in the pine forests south of Varėna, where permits are as dense as anywhere. */
const VARENA = { latitude: 54.2, longitude: 24.55 }

function distances(text: string): number[] {
  return tableOf(text, null).map((row) => Number(row['Distance (km)']))
}

test('the permits near a point as a table, nearest first, each with its distance and centroid', async () => {
  const { client, layer } = await world()
  const answer = await client.call(TOOL, { ...VARENA, radius_km: 2, limit: 5 })
  assert.equal(answer.isError, false, answer.text)
  assert.match(answer.text, /^## Felling permits within 2 km of 54\.2, 24\.55\n\n/)
  assert.deepEqual(labelsOf(answer.text), {
    Valid: `on ${TODAY} or later`,
    'Permits within 2 km': '36',
    Order: 'nearest first',
    Shown: '5',
  })
  assert.equal(lastLine(answer.text), SOURCE_LINE)
  const rows = tableOf(answer.text, null)
  assert.deepEqual(Object.keys(rows[0] ?? {}).slice(0, 4), [
    'Distance (km)',
    'Centroid',
    'ID',
    'Type',
  ])
  const near = distances(answer.text)
  assert.equal(near.length, 5)
  assert.deepEqual(
    near,
    near.toSorted((a, b) => a - b),
    'not nearest first',
  )
  for (const row of rows) {
    const [latitude = 0, longitude = 0] = (row.Centroid ?? '').split(', ').map(Number)
    assert.ok(
      Math.abs(latitude - VARENA.latitude) < 0.03 && Math.abs(longitude - VARENA.longitude) < 0.04,
    )
    assert.ok(Number(row['Distance (km)']) < 2.5, `${row.ID} is ${row['Distance (km)']} km away`)
  }
  const around = {
    geometry: '24.55,54.2',
    inSR: '4326',
    units: 'esriSRUnit_Kilometer',
    distance: '2',
  }
  assert.equal(layer.asked({ ...around, returnCountOnly: 'true' }), 1)
  assert.equal(layer.asked({ ...around, returnCentroid: 'true', outFields: 'ObjectId' }), 1)
  assert.equal(layer.seen.length, 3, 'a count, the centroids, and the nearest in full')
})

test('twenty unless limit says', async () => {
  const { client } = await world()
  const answer = await client.call(TOOL, { ...VARENA, radius_km: 2 })
  assert.equal(distances(answer.text).length, 20)
})

test('past what one answer holds, the nearest are found in a smaller circle, the count still the whole', async () => {
  const { client, layer } = await world()
  const wide = await client.call(TOOL, { ...VARENA, radius_km: 25, limit: 5 })
  assert.equal(wide.isError, false, wide.text)
  const count = Number(labelsOf(wide.text)['Permits within 25 km'])
  assert.ok(count > 2000, `${count} fit in one answer`)
  const smaller = String(Math.floor(25 * Math.sqrt(1500 / count) * 1000) / 1000)
  assert.equal(
    layer.asked({ distance: smaller, returnCentroid: 'true' }),
    1,
    JSON.stringify(layer.seen),
  )
  const close = await client.call(TOOL, { ...VARENA, radius_km: 2, limit: 5 })
  assert.deepEqual(
    tableOf(wide.text, null).map((row) => row.ID),
    tableOf(close.text, null).map((row) => row.ID),
    'the nearest within 25 km are not the nearest within 2',
  )
})

test('a point with no permit near it is one sentence, asked once', async () => {
  const { client, layer } = await world()
  const answer = await client.call(TOOL, { latitude: 55.9, longitude: 21.0, radius_km: 0.5 })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(
    answer.text,
    '## Felling permits within 0.5 km of 55.9, 21\n\n' +
      `No permits within 0.5 km of 55.9, 21 are valid on ${TODAY} or later.\n\n${SOURCE_LINE}`,
  )
  assert.equal(layer.seen.length, 1)
})

test('centroids the service cuts at its limit are an error, not the nearest of some', async () => {
  const { client, layer } = await world()
  layer.edit = (answer, query) =>
    query.returnCentroid === 'true' ? { ...answer, exceededTransferLimit: true } : answer
  const answer = await client.call(TOOL, { ...VARENA, radius_km: 2 })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /holds more than the \d+ rows one answer here reads/)
})

test('bad arguments are refused before the map is asked', async () => {
  const { client, layer } = await world()
  for (const [args, said] of [
    [{ longitude: 24.55, radius_km: 2 }, /^latitude, longitude and radius_km are each needed$/],
    [{ ...VARENA }, /^latitude, longitude and radius_km are each needed$/],
    [
      { latitude: 59.4, longitude: 24.7, radius_km: 2 },
      /^latitude must be a number from 53\.8 to 56\.5$/,
    ],
    [{ ...VARENA, radius_km: 30 }, /^radius_km must be a number from 0\.1 to 25$/],
    [{ ...VARENA, radius_km: 0 }, /^radius_km must be a number from 0\.1 to 25$/],
    [{ ...VARENA, radius_km: '2' }, /^radius_km must be a number/],
    [{ ...VARENA, radius_km: 2, limit: 51 }, /^limit must be a whole number from 1 to 50$/],
    [{ ...VARENA, radius_km: 2, valid_on: 'tomorrow' }, /^valid_on must be a day/],
  ] as const) {
    const answer = await client.call(TOOL, args)
    assert.equal(answer.isError, true, `${JSON.stringify(args)} answered ${answer.text}`)
    assert.match(answer.text, said)
  }
  assert.equal(layer.seen.length, 0)
})

test("near takes the summary's filters, each resolved the same way", async () => {
  const { client, layer } = await world()
  const answer = await client.call(TOOL, {
    ...VARENA,
    radius_km: 5,
    ownership: 'Privati',
    cutting_kind: 'plynas kirtimas',
    limit: 5,
  })
  assert.equal(answer.isError, false, answer.text)
  const labels = labelsOf(answer.text)
  assert.deepEqual(
    [labels['Cutting kind'], labels.Ownership, labels.Order],
    ['Plynas kirtimas', 'privati', 'nearest first'],
  )
  const rows = tableOf(answer.text, null)
  assert.ok(rows.length > 0)
  for (const row of rows) {
    assert.deepEqual([row.Ownership, row['Cutting kind']], ['privati', 'Plynas kirtimas'])
  }
  const counted = layer.seen.find((q) => q.returnCountOnly === 'true')
  assert.equal(
    counted?.where,
    "(kirtimo_rusis = 'Plynas kirtimas') AND (nuosavybes_forma = 'privati') AND " +
      `(galioja_iki >= DATE '${TODAY}' AND leid_busena <> 'CANCELLED')`,
  )
  const refused = await client.call(TOOL, { ...VARENA, radius_km: 5, cutting_kind: 'plynis' })
  assert.match(
    refused.text,
    /^cutting_kind "plynis" is not one VMT's map names; it names .*Plynas kirtimas/,
  )
})

test('issued_since answers the newest first, then the nearest, and says so', async () => {
  const { client, layer } = await world()
  const answer = await client.call(TOOL, {
    ...VARENA,
    radius_km: 10,
    issued_since: '2026-11-01',
    limit: 10,
  })
  assert.equal(answer.isError, false, answer.text)
  const labels = labelsOf(answer.text)
  assert.deepEqual(
    [labels['Issued since'], labels.Order],
    ['2026-11-01', 'newest first by Valid from, then nearest'],
  )
  const rows = tableOf(answer.text, null)
  assert.ok(rows.length > 1, answer.text)
  const keys = rows.map((row) => [row['Valid from'] ?? '', Number(row['Distance (km)'])] as const)
  for (const [i, [from, distance]] of keys.entries()) {
    assert.ok(from >= '2026-11-01', `${from} is before issued_since`)
    const [before, nearer] = keys[i - 1] ?? ['9999', 0]
    assert.ok(
      before > from || (before === from && nearer <= distance),
      'not newest first, then nearest',
    )
  }
  const centroids = layer.seen.find((q) => q.returnCentroid === 'true')
  assert.deepEqual(
    [centroids?.distance, centroids?.orderByFields, centroids?.outFields],
    ['10', 'galioja_nuo DESC', 'ObjectId,galioja_nuo'],
  )
  assert.ok(centroids?.where?.startsWith("(galioja_nuo >= DATE '2026-11-01') AND "))
})

test("the newest cut at the service's limit on one day are an error, not some of that day", async () => {
  const { client, layer } = await world()
  layer.edit = (answer, query) => {
    if (query.returnCentroid !== 'true') return answer
    const features = answer.features as { attributes: Record<string, unknown> }[]
    for (const feature of features) feature.attributes.galioja_nuo = 1795737600000
    return { ...answer, exceededTransferLimit: true }
  }
  const answer = await client.call(TOOL, { ...VARENA, radius_km: 10, issued_since: '2026-11-01' })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /holds more than the \d+ rows one answer here reads/)
})

test('an issued_since that is no day is refused before the map is asked', async () => {
  const { client, layer } = await world()
  const answer = await client.call(TOOL, { ...VARENA, radius_km: 2, issued_since: '2026-11-31' })
  assert.equal(answer.isError, true, answer.text)
  assert.equal(answer.text, 'issued_since must be a day written as YYYY-MM-DD, such as 2026-05-01')
  assert.equal(layer.seen.length, 0)
})
