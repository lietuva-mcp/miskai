import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { closeWorlds, world } from '#test/world'

afterEach(closeWorlds)

type Measure = { kind: string; group: string; area_ha: number }
type Plot = { quarter: number; plot_numbers: string; plot_part: string | null; measures: Measure[] }
type Permit = {
  series: string
  number: string
  issued_or_extended: string[]
  forest_enterprise: string | null
  forest_district: string | null
  territory: string
  unit: string
  plots: Plot[]
}

const TOOL = 'miskai_permits_by_parcel'
const PERMIT_FIELDS = 'select(_id,numeris,serija,mu,ur_gir,strukp)'

/** The row id of "Plynas kirtimas", a clear-cut, among the dataset's measures. */
const CLEAR_CUT = '3641f24d-2cf9-4547-bd79-c9f8c834f870'

function permitsOf(json: Record<string, unknown>): Permit[] {
  return json.permits as Permit[]
}

function named(permits: Permit[]): string[] {
  return permits.map((permit) => `${permit.series}/${permit.number}`)
}

test('the permits on a parcel, the dated newest first, each with its places, measures, areas and names', async () => {
  const { client } = await world()
  const answer = await client.call(TOOL, { parcel: '5380/0003:2' })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(answer.json.parcel, '5380/0003:2')
  assert.equal(answer.json.data_updated, '2024-02-06')
  assert.equal(
    answer.json.source,
    'Valstybinė miškų tarnyba, Leidimų kirsti mišką statistika (open data, data.gov.lt, CC BY 4.0)',
  )
  const permits = permitsOf(answer.json)
  assert.deepEqual(named(permits), [
    '123/448',
    '123/452',
    '123/455',
    '123/457',
    '123/461',
    '123/456',
    '123/459',
    '123/460',
    'A/33747',
    'A/44187',
  ])
  assert.deepEqual(permits[0], {
    series: '123',
    number: '448',
    issued_or_extended: ['2023-01-12'],
    forest_enterprise: 'Radviliškio miškų urėdija',
    forest_district: 'Gudžiūnų girininkija',
    territory: 'Kėdainių rajono kontroliuojama teritorija',
    unit: 'Kauno TP',
    plots: [],
  })
  assert.deepEqual(permits[9], {
    series: 'A',
    number: '44187',
    issued_or_extended: [],
    forest_enterprise: 'Kėdainių miškų urėdija',
    forest_district: 'Dotnuvos girininkija',
    territory: 'Kėdainių rajono kontroliuojama teritorija',
    unit: 'Kauno TP',
    plots: [
      {
        quarter: 109,
        plot_numbers: '9,10a,15',
        plot_part: null,
        measures: [{ kind: 'Plynas kirtimas', group: 'Pagrindiniai kirtimai', area_ha: 1.9 }],
      },
      {
        quarter: 109,
        plot_numbers: '16',
        plot_part: 'b',
        measures: [{ kind: 'Plynas kirtimas', group: 'Pagrindiniai kirtimai', area_ha: 0.2 }],
      },
    ],
  })
})

test('a plot the data gives no measure has none, and a thinning is named in its own group', async () => {
  const { client } = await world()
  const permits = permitsOf((await client.call(TOOL, { parcel: '5380/0003:2' })).json)
  assert.deepEqual(permits[1]?.plots, [
    { quarter: 220, plot_numbers: '1', plot_part: 'c', measures: [] },
  ])
  assert.deepEqual(permits[8]?.plots, [
    {
      quarter: 109,
      plot_numbers: '1',
      plot_part: 'b',
      measures: [{ kind: 'Plynas kirtimas', group: 'Pagrindiniai kirtimai', area_ha: 0.2 }],
    },
    {
      quarter: 109,
      plot_numbers: '2',
      plot_part: 'b',
      measures: [
        { kind: 'Plynas sanitarinis kirtimas (TN)', group: 'Tarpiniai kirtimai', area_ha: 0.1 },
      ],
    },
  ])
})

test('a date the data holds twice for a permit is answered once, and names misread are repaired', async () => {
  const { client } = await world()
  const answer = await client.call(TOOL, { parcel: '4301/0001:120' })
  assert.equal(answer.isError, false, answer.text)
  const permits = permitsOf(answer.json)
  assert.deepEqual(named(permits), ['123/754', '122/10211', 'A/21011'])
  assert.deepEqual(
    permits.map((permit) => permit.issued_or_extended),
    [['2023-01-19'], ['2022-11-08'], []],
  )
  assert.deepEqual(
    permits.map((permit) => [permit.forest_enterprise, permit.forest_district, permit.unit]),
    [
      ['Ignalinos miškų urėdija', 'Antazavės girininkija', 'Utenos TP'],
      ['Zarasų miškų urėdija', 'Antazavės girininkija', 'Utenos TP'],
      ['Zarasų miškų urėdija', 'Dusetų girininkija', 'Utenos TP'],
    ],
  )
})

test('a parcel the data holds no permits for is an empty list, asked once', async () => {
  const { client, api } = await world()
  const answer = await client.call(TOOL, { parcel: '1000/0001:1' })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(answer.json.parcel, '1000/0001:1')
  assert.deepEqual(answer.json.permits, [])
  // Asked side by side, so in no order of their own.
  assert.deepEqual(api.seen.toSorted(), [
    `Leidimas/:changes/-1?limit(2)`,
    `Leidimas?kad_sklypo_nr=100000010001&${PERMIT_FIELDS}&limit(101)`,
    'STRUKPadalinys?select(_id,pavadinimas,tmkp)&limit(1001)',
    'TMKPadalinys?select(_id,pavadinimas)&limit(1001)',
    'UkPriemGrupe?select(_id,kategorija)&limit(1001)',
    'UkinePriemone?select(_id,rusis,upgr)&limit(1001)',
    'Uredija?select(_id,uredijos_pav)&limit(1001)',
  ])
})

test('a parcel is asked as the number the dataset holds, whichever way it is written', async () => {
  for (const parcel of ['5380/0003:2', '538000030002', 538000030002, ' 5380/0003:0002']) {
    const { client, api } = await world()
    const answer = await client.call(TOOL, { parcel })
    assert.equal(answer.isError, false, answer.text)
    assert.equal(answer.json.parcel, '5380/0003:2')
    assert.equal(api.asked(`Leidimas?kad_sklypo_nr=538000030002&${PERMIT_FIELDS}&limit(101)`), 1)
  }
})

test("a permit's plots, measures, dates and forest district are asked twenty ids at a time", async () => {
  const { client, api } = await world()
  const answer = await client.call(TOOL, { parcel: '3833/0009:152' })
  assert.equal(answer.isError, false, answer.text)
  const permits = permitsOf(answer.json)
  assert.equal(permits.length, 24)
  const plots = permits.flatMap((permit) => permit.plots)
  assert.equal(plots.length, 65)
  const measures = plots.flatMap((plot) => plot.measures)
  assert.equal(measures.length, 63)
  const area = measures.reduce((sum, measure) => sum + measure.area_ha, 0)
  assert.equal(Math.round(area * 10) / 10, 56.8)
  assert.ok(permits.every((permit) => permit.forest_district === 'Versekos girininkija'))
  const batches = (model: string) =>
    api.seen.filter((q) => q.startsWith(`${model}?(`)).map((q) => (q.match(/_id="/g) ?? []).length)
  assert.deepEqual(batches('LeidSklypas'), [20, 4])
  assert.deepEqual(batches('PasikSklypas'), [20, 20, 20, 5])
  assert.deepEqual(batches('PasikLeidimas'), [20, 4])
  assert.deepEqual(batches('UrGir'), [1])
})

test('each batch is the filter the API reads, its ids quoted and escaped whole', async () => {
  const { client, api } = await world()
  await client.call(TOOL, { parcel: '4567/0003:116' })
  assert.ok(
    api.raw.includes(
      '(leidimas._id=%2200007717-0ac1-4bd5-b1be-e52024c4e43a%22|' +
        'leidimas._id=%22b2f9e5eb-b566-4e66-8bcf-9f560ac8552a%22)' +
        '&select(_id,leidimas,kvartalo_nr,sklypo_nr,sklypo_dal)&limit(1001)',
    ),
    api.raw.join('\n'),
  )
})

test('the names of measures, territories and enterprises, and the last change, are read once per server', async () => {
  const { client, api } = await world()
  await client.call(TOOL, { parcel: '5380/0003:2' })
  await client.call(TOOL, { parcel: '4567/0003:116' })
  for (const model of ['UkinePriemone?', 'UkPriemGrupe?', 'STRUKPadalinys?', 'TMKPadalinys?']) {
    assert.equal(api.asked(model), 1, model)
  }
  assert.equal(api.asked('Uredija?'), 1)
  assert.equal(api.asked('Leidimas/:changes/-1'), 1)
  assert.equal(api.asked('UrGir?'), 2, 'forest districts are asked per call, for its permits')
})

test('calls on a cold server share one read of the names', async () => {
  const { client, api } = await world()
  const answers = await Promise.all([
    client.call(TOOL, { parcel: '5380/0003:2' }),
    client.call(TOOL, { parcel: '4301/0001:120' }),
  ])
  for (const answer of answers) assert.equal(answer.isError, false, answer.text)
  assert.equal(api.asked('UkinePriemone?'), 1)
})

test('a failed read of the names is not kept, so the next call reads them again', async () => {
  const { client, api } = await world()
  api.refusing = 503
  assert.equal((await client.call(TOOL, { parcel: '5380/0003:2' })).isError, true)
  api.refusing = 0
  const answer = await client.call(TOOL, { parcel: '5380/0003:2' })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(api.asked('UkPriemGrupe?'), 2)
})

test('a caller who gives up does not stop the shared read of the names for the next', async () => {
  const { client, api } = await world()
  let release = () => {}
  api.holding = new Promise((resolve) => {
    release = resolve
  })
  const first = client.call(TOOL, { parcel: '5380/0003:2' })
  await api.firstRequest()
  client.notify('notifications/cancelled', { requestId: client.lastId })
  api.holding = null
  release()
  const answer = await client.call(TOOL, { parcel: '5380/0003:2' })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(api.asked('UkPriemGrupe?'), 1)
  void first
})

test('a parcel with more permits than one answer holds is an error, naming none of them', async () => {
  const { client, api } = await world()
  const [permit] = api.rowsOf('Leidimas')
  api.extra.set(
    'Leidimas',
    Array.from({ length: 101 }, (_, i) => ({
      ...permit,
      _id: `extra-${i}`,
      kad_sklypo_nr: 419099990999,
    })),
  )
  const answer = await client.call(TOOL, { parcel: '4190/9999:999' })
  assert.equal(answer.isError, true, answer.text)
  assert.equal(
    answer.text,
    '4190/9999:999 has more than the 100 permits one answer holds, so none were answered; a number with ' +
      'this many is likely a placeholder that permits share, not one parcel',
  )
  assert.equal(api.asked('LeidSklypas'), 0)
})

test('a batch answering more rows than one request reads is an error, not the first of them', async () => {
  const { client, api } = await world()
  const [plot] = api
    .rowsOf('LeidSklypas')
    .filter(
      (row) => (row.leidimas as { _id: string })._id === '00007717-0ac1-4bd5-b1be-e52024c4e43a',
    )
  api.extra.set(
    'LeidSklypas',
    Array.from({ length: 1000 }, (_, i) => ({ ...plot, _id: `extra-${i}` })),
  )
  const answer = await client.call(TOOL, { parcel: '4567/0003:116' })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /more than the 1000 rows one request reads/)
})

// The dataset leaves them out on some rows (2026-11-28): mu on 27 permits, ur_gir on 48, sklypo_dal on most plots.
test('a forest enterprise, district or plot part the data leaves out is null, not an error', async () => {
  const { client, api } = await world()
  const [permit] = api.rowsOf('Leidimas')
  api.extra.set('Leidimas', [
    {
      ...permit,
      _id: 'left-out',
      numeris: 7.0,
      mu: null,
      ur_gir: null,
      kad_sklypo_nr: 100000010001,
    },
  ])
  api.extra.set('LeidSklypas', [
    {
      _id: 'plot-null',
      leidimas: { _id: 'left-out' },
      kvartalo_nr: 5,
      sklypo_nr: '1',
      sklypo_dal: null,
    },
    {
      _id: 'plot-empty',
      leidimas: { _id: 'left-out' },
      kvartalo_nr: 5,
      sklypo_nr: '2',
      sklypo_dal: '',
    },
  ])
  const answer = await client.call(TOOL, { parcel: '1000/0001:1' })
  assert.equal(answer.isError, false, answer.text)
  const [only] = permitsOf(answer.json)
  assert.equal(only?.number, '7')
  assert.equal(only?.forest_enterprise, null)
  assert.equal(only?.forest_district, null)
  assert.deepEqual(
    only?.plots.map((plot) => plot.plot_part),
    [null, null],
  )
  assert.equal(api.asked('UrGir'), 0)
})

test('a field every row has, missing or naming nothing the data holds, is an error, not a gap', async () => {
  const [saved] = (await world()).api.rowsOf('Leidimas')
  // A permit on the empty parcel, with one plot and on it one clear-cut of 1.5 ha, as the data holds them.
  const permit = { ...saved, _id: 'broken', kad_sklypo_nr: 100000010001 }
  const plot = { _id: 'plot', leidimas: { _id: 'broken' }, kvartalo_nr: 5, sklypo_nr: '1' }
  const measure = { l_sklypas: { _id: 'plot' }, skl_plotas: 1.5, up: { _id: CLEAR_CUT } }
  const broken: Record<string, unknown>[][] = [
    [{ ...permit, serija: null }, plot, measure],
    [{ ...permit, numeris: null }, plot, measure],
    [{ ...permit, strukp: null }, plot, measure],
    [{ ...permit, strukp: { _id: 'no-such-territory' } }, plot, measure],
    [{ ...permit, mu: { _id: 'no-such-enterprise' } }, plot, measure],
    [{ ...permit, ur_gir: { _id: 'no-such-district' } }, plot, measure],
    [permit, { ...plot, kvartalo_nr: null }, measure],
    [permit, { ...plot, sklypo_nr: null }, measure],
    [permit, plot, { ...measure, skl_plotas: null }],
    [permit, plot, { ...measure, up: null }],
    [permit, plot, { ...measure, up: { _id: 'no-such-measure' } }],
  ]
  const whole = await world()
  whole.api.extra.set('Leidimas', [permit])
  whole.api.extra.set('LeidSklypas', [plot])
  whole.api.extra.set('PasikSklypas', [measure])
  const answer = await whole.client.call(TOOL, { parcel: '1000/0001:1' })
  assert.equal(answer.isError, false, `the rows the cases break are whole: ${answer.text}`)
  for (const [permitRow = {}, plotRow = {}, measureRow = {}] of broken) {
    const { client, api } = await world()
    api.extra.set('Leidimas', [permitRow])
    api.extra.set('LeidSklypas', [plotRow])
    api.extra.set('PasikSklypas', [measureRow])
    const answer = await client.call(TOOL, { parcel: '1000/0001:1' })
    const rows = JSON.stringify([permitRow, plotRow, measureRow])
    assert.equal(answer.isError, true, `${rows} answered ${answer.text}`)
    assert.match(answer.text, /not its rows/)
  }
})

test('a row of another shape is an error, never a permit it does not hold', async () => {
  const { client, api } = await world()
  const [permit] = api.rowsOf('Leidimas')
  api.extra.set('Leidimas', [{ ...permit, numeris: 'septyni', kad_sklypo_nr: 100000010001 }])
  const answer = await client.call(TOOL, { parcel: '1000/0001:1' })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /not its rows/)
})

test('bad arguments are refused before the API is asked', async () => {
  const { client, api } = await world()
  for (const args of [{}, { parcel: '' }, { parcel: '5380-0003-0002' }, { parcel: 0 }]) {
    const answer = await client.call(TOOL, args)
    assert.equal(answer.isError, true, `${JSON.stringify(args)} answered ${answer.text}`)
    assert.equal(
      answer.text,
      'parcel must be a cadastral number such as 5380/0003:2, or its 12 digits, 538000030002',
    )
  }
  assert.equal(api.seen.length, 0)
})
