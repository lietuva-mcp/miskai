import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { labelsOf, lastLine, tableOf } from '#test/markdown'
import { closeWorlds, SOURCE_LINE, TODAY, world } from '#test/world'

afterEach(closeWorlds)

const TOOL = 'miskai_permits_by_parcel'
const VALID_TODAY = `galioja_iki >= DATE '${TODAY}' AND leid_busena <> 'CANCELLED'`

const COLUMNS = [
  'ID',
  'Type',
  'Status',
  'Valid from',
  'Valid to',
  'Cadastral number',
  'Municipality',
  'Unit',
  'Forest district',
  'Quarter',
  'Plots',
  'Area (ha)',
  'Volume (m³)',
  'Species',
  'Cutting kind',
  'Regeneration',
  'Ownership',
]

test("a private parcel's valid permits as a table, newest first, under a heading and over the source", async () => {
  const { client, layer } = await world()
  const answer = await client.call(TOOL, { parcel: '3863/0009:0327' })
  assert.equal(answer.isError, false, answer.text)
  assert.match(answer.text, /^## Felling permits on parcel 3863\/0009:0327\n\n/)
  assert.deepEqual(labelsOf(answer.text), { Valid: `on ${TODAY} or later`, Permits: '6' })
  assert.equal(lastLine(answer.text), SOURCE_LINE)
  const rows = tableOf(answer.text, null)
  assert.deepEqual(Object.keys(rows[0] ?? {}), COLUMNS)
  assert.deepEqual(
    rows.map((row) => row.ID),
    ['12604582', '12604585', '12604586', '12604589', '12604590', '32604015'],
  )
  assert.deepEqual(rows[3], {
    ID: '12604589',
    Type: 'biržė',
    Status: 'ISSUED',
    'Valid from': '2026-04-14',
    'Valid to': '2027-04-13',
    'Cadastral number': '3863/0009:0327',
    Municipality: 'Varėnos rajono savivaldybė',
    Unit: 'Varėnos',
    'Forest district': 'Matuizų',
    Quarter: '388',
    Plots: '312a',
    'Area (ha)': '0.7',
    'Volume (m³)': '142',
    Species: 'Pušis',
    'Cutting kind': 'Plynas kirtimas',
    Regeneration: 'Miško žėlimas',
    Ownership: 'privati',
  })
  assert.equal(
    layer.asked({
      where: `(kadastrinis_nr IN ('3863/0009:0327','3863:0009/0327')) AND (${VALID_TODAY})`,
      orderByFields: 'galioja_nuo DESC,id',
      resultRecordCount: '101',
    }),
    1,
    JSON.stringify(layer.seen),
  )
})

test('a parcel is asked the same however it is written', async () => {
  for (const parcel of ['3863/0009:327', '386300090327', 386300090327]) {
    const { client } = await world()
    const answer = await client.call(TOOL, { parcel })
    assert.equal(answer.isError, false, answer.text)
    assert.equal(tableOf(answer.text, null).length, 6, String(parcel))
  }
})

test("a state forest's quarter by its district, in any case, its missing parcel number —", async () => {
  const { client, layer } = await world()
  const answer = await client.call(TOOL, { forest_district: 'matuizų girininkija', quarter: 348 })
  assert.equal(answer.isError, false, answer.text)
  assert.match(answer.text, /^## Felling permits on Matuizų forest district, quarter 348\n/)
  const thinning = tableOf(answer.text, null).find((row) => row.ID === '22631087')
  assert.deepEqual(
    [thinning?.['Cadastral number'], thinning?.Ownership, thinning?.Regeneration, thinning?.Plots],
    ['—', 'valstybinė', '—', '009, 004, 008, 007'],
  )
  assert.equal(layer.asked({ outFields: 'girininkija', returnDistinctValues: 'true' }), 1)
})

test('a plot keeps the permits that list it, its padding zeros or none', async () => {
  const { client } = await world()
  const listed = await client.call(TOOL, { forest_district: 'Matuizų', quarter: 348, plot: '9' })
  assert.equal(listed.isError, false, listed.text)
  assert.match(listed.text, /^## Felling permits on Matuizų forest district, quarter 348, plot 9\n/)
  const rows = tableOf(listed.text, null)
  assert.ok(rows.some((row) => row.ID === '22631087'))
  assert.ok(rows.every((row) => row.Plots?.split(', ').includes('009')))
  const unlisted = await client.call(TOOL, {
    forest_district: 'Matuizų',
    quarter: 348,
    plot: '999',
  })
  assert.match(
    unlisted.text,
    new RegExp(
      `\\n\\nNo permits on Matuizų forest district, quarter 348, plot 999 are valid on ${TODAY} or later\\.\\n\\n`,
    ),
  )
})

test("a unit narrows the district to that unit's", async () => {
  const { client, layer } = await world()
  const answer = await client.call(TOOL, {
    forest_district: 'Matuizų',
    quarter: 348,
    unit: 'varėnos',
  })
  assert.equal(answer.isError, false, answer.text)
  assert.match(
    answer.text,
    /^## Felling permits on Matuizų forest district \(Varėnos unit\), quarter 348\n/,
  )
  assert.ok(layer.seen.some((q) => q.where?.includes("padalinys = 'Varėnos'")))
})

test('valid_on answers the permits valid on that day, and a day none were is one sentence', async () => {
  const { client, layer } = await world()
  const may = await client.call(TOOL, { parcel: '3863/0009:0327', valid_on: '2026-05-01' })
  assert.equal(may.isError, false, may.text)
  assert.equal(labelsOf(may.text).Valid, 'on 2026-05-01')
  assert.equal(tableOf(may.text, null).length, 6)
  assert.ok(layer.seen.some((q) => q.where?.includes("galioja_nuo <= DATE '2026-05-01'")))
  const before = await client.call(TOOL, { parcel: '3863/0009:0327', valid_on: '2025-01-01' })
  assert.equal(before.isError, false, before.text)
  assert.equal(
    before.text,
    '## Felling permits on parcel 3863/0009:0327\n\n' +
      'No permits on parcel 3863/0009:0327 are valid on 2025-01-01.\n\n' +
      SOURCE_LINE,
  )
})

test('a parcel with no valid permit is one sentence saying what was asked', async () => {
  const { client } = await world()
  const answer = await client.call(TOOL, { parcel: '1000/0001:0001' })
  assert.equal(answer.isError, false, answer.text)
  assert.match(
    answer.text,
    new RegExp(`No permits on parcel 1000/0001:0001 are valid on ${TODAY} or later\\.`),
  )
})

test('a place with more permits than one answer holds is an error, naming none of them', async () => {
  const { client, layer } = await world()
  layer.edit = (answer) => {
    const [feature] = answer.features as unknown[]
    return { ...answer, features: Array.from({ length: 101 }, () => feature) }
  }
  const answer = await client.call(TOOL, { parcel: '3863/0009:0327' })
  assert.equal(answer.isError, true, answer.text)
  assert.equal(
    answer.text,
    'parcel 3863/0009:0327 has more than the 100 permits one answer holds, so none were answered; ' +
      'miskai_permits_in counts and sums any number of them',
  )
})

test('a district the map does not name is refused, with the names it holds like it', async () => {
  const { client } = await world()
  const answer = await client.call(TOOL, { forest_district: 'Matuizu', quarter: 348 })
  assert.equal(answer.isError, true, answer.text)
  assert.match(
    answer.text,
    /^forest_district "Matuizu" is not one VMT's map names; it names .*Matuizų/,
  )
})

test("the map's names are read once per server, and a failed read is not kept", async () => {
  const { client, layer } = await world()
  layer.refusing = 503
  assert.equal(
    (await client.call(TOOL, { forest_district: 'Matuizų', quarter: 348 })).isError,
    true,
  )
  layer.refusing = 0
  await client.call(TOOL, { forest_district: 'Matuizų', quarter: 348 })
  await client.call(TOOL, { forest_district: 'Matuizų', quarter: 348, plot: '9' })
  assert.equal(layer.asked({ outFields: 'girininkija', returnDistinctValues: 'true' }), 2)
})

test('bad arguments are refused before the map is asked', async () => {
  const { client, layer } = await world()
  const either =
    'give either parcel, a cadastral number, or forest_district and quarter, a whole number, with plot and unit if wanted'
  for (const [args, said] of [
    [{}, either],
    [{ parcel: '3863/0009:0327', forest_district: 'Matuizų', quarter: 348 }, either],
    [{ forest_district: 'Matuizų' }, either],
    [{ forest_district: 'Matuizų', quarter: 1.5 }, either],
    [{ quarter: 348 }, either],
    [{ parcel: '3863-0009-0327' }, /^parcel must be a cadastral number/],
    [{ parcel: '3863/0009:0327', valid_on: '2026-02-30' }, /^valid_on must be a day/],
    [{ forest_district: 'Matuizų', quarter: 0 }, /^quarter must be a number from 1/],
    [{ forest_district: '', quarter: 348 }, /^forest_district must be text/],
  ] as const) {
    const answer = await client.call(TOOL, args)
    assert.equal(answer.isError, true, `${JSON.stringify(args)} answered ${answer.text}`)
    if (typeof said === 'string') assert.equal(answer.text, said)
    else assert.match(answer.text, said)
  }
  assert.equal(layer.seen.length, 0)
})
