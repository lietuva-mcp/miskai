import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { labelsOf, lastLine } from '#test/markdown'
import { closeWorlds, SOURCE_LINE, world } from '#test/world'

afterEach(closeWorlds)

const TOOL = 'miskai_permit'

/** A clear-cut of 0.7 ha of pine on a private parcel in Varėna district, valid until April 2027. */
const VARENA = {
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
  'Cutting kind': 'Plynas kirtimas',
  'Area (ha)': '0.7',
  'Volume (m³)': '142',
  Species: 'Pušis',
  Regeneration: 'Miško žėlimas',
  Ownership: 'privati',
}

type Geometry = { type: string; coordinates: unknown[] }

function geometryOf(text: string): Geometry {
  const [, block = ''] = /```geojson\n(.*)\n```/s.exec(text) ?? []
  return JSON.parse(block) as Geometry
}

test('one permit by its id: every field as a labelled line, its polygon as GeoJSON, and its source', async () => {
  const { client, layer } = await world()
  const answer = await client.call(TOOL, { id: 12604589 })
  assert.equal(answer.isError, false, answer.text)
  assert.match(answer.text, /^## Felling permit 12604589\n\n### Permit\n\n\*\*ID:\*\* 12604589\n/)
  assert.deepEqual(labelsOf(answer.text), VARENA)
  assert.ok(answer.text.includes('### Place') && answer.text.includes('### Cutting'))
  assert.equal(lastLine(answer.text), SOURCE_LINE)
  const geometry = geometryOf(answer.text)
  assert.equal(geometry.type, 'Polygon')
  const [ring = []] = geometry.coordinates as number[][][]
  assert.deepEqual(ring[0], [24.52134, 54.20606])
  assert.deepEqual(ring.at(-1), ring[0], 'the ring is closed')
  for (const [longitude = 0, latitude = 0] of ring) {
    assert.ok(longitude > 24.5 && longitude < 24.53 && latitude > 54.2 && latitude < 54.21)
    assert.ok(/^\d+\.\d{1,5}$/.test(String(longitude)), `${longitude} is not to five decimals`)
  }
  assert.equal(
    layer.asked({
      where: 'id = 12604589',
      f: 'geojson',
      outSR: '4326',
      geometryPrecision: '5',
      maxAllowableOffset: '0.00005',
    }),
    1,
  )
})

test('a cancelled, expired permit is answered by its id, its status and validity saying so', async () => {
  const { client } = await world()
  const answer = await client.call(TOOL, { id: 12406377 })
  assert.equal(answer.isError, false, answer.text)
  const labels = labelsOf(answer.text)
  assert.deepEqual(
    [labels.Status, labels['Valid to'], labels['Forest district']],
    ['CANCELLED', '2025-05-12', 'Kaniavos'],
  )
})

test('an id the map holds no permit for is an error saying so', async () => {
  const { client } = await world()
  const answer = await client.call(TOOL, { id: 1 })
  assert.equal(answer.isError, true, answer.text)
  assert.equal(
    answer.text,
    "VMT's map holds no permit with id 1; ids are the ones the other miskai tools answer",
  )
})

test('a polygon in parts is answered as the MultiPolygon it is, any other geometry an error', async () => {
  const { client, layer } = await world()
  const parts = [
    [
      [
        [24.5, 54.2],
        [24.51, 54.2],
        [24.5, 54.21],
        [24.5, 54.2],
      ],
    ],
  ]
  const geometry = (value: unknown) => {
    layer.edit = (answer) => {
      const [feature] = answer.features as { geometry: unknown }[]
      if (feature !== undefined) feature.geometry = value
      return answer
    }
  }
  geometry({ type: 'MultiPolygon', coordinates: parts })
  const answer = await client.call(TOOL, { id: 12604589 })
  assert.equal(answer.isError, false, answer.text)
  assert.deepEqual(geometryOf(answer.text), { type: 'MultiPolygon', coordinates: parts })
  geometry({ type: 'Point', coordinates: [24.5, 54.2] })
  const point = await client.call(TOOL, { id: 12604589 })
  assert.equal(point.isError, true, point.text)
  assert.match(point.text, /not its permits/)
})

test('a field the map leaves out is —; one every permit has, missing, is an error', async () => {
  const { client, layer } = await world()
  const set = (field: string, value: unknown) => {
    layer.edit = (answer) => {
      const [feature] = answer.features as { properties: Record<string, unknown> }[]
      if (feature !== undefined) feature.properties[field] = value
      return answer
    }
  }
  for (const [field, label] of [
    ['kadastrinis_nr', 'Cadastral number'],
    ['atkurimo_budas', 'Regeneration'],
    ['padalinys', 'Unit'],
    ['girininkija', 'Forest district'],
  ] as const) {
    set(field, null)
    const answer = await client.call(TOOL, { id: 12604589 })
    assert.equal(answer.isError, false, `${field}: ${answer.text}`)
    const labels = labelsOf(answer.text)
    assert.equal(labels[label], '—', field)
    assert.deepEqual(
      Object.keys(labels).filter((key) => labels[key] === '—'),
      [label],
    )
  }
  for (const [field, value] of [
    ['kirtimo_rusis', null],
    ['galioja_iki', null],
    ['kvartalas', '388'],
    ['savivaldybe', 99],
    ['kertamas_plotas', null],
    ['tipas', ''],
  ] as const) {
    set(field, value)
    const answer = await client.call(TOOL, { id: 12604589 })
    assert.equal(answer.isError, true, `${field} ${value} answered ${answer.text}`)
    assert.match(answer.text, /not its permits/)
  }
})

test('an id that is no whole number is refused before the map is asked', async () => {
  const { client, layer } = await world()
  for (const id of [0, -1, 1.5, '12604589', null, undefined]) {
    const answer = await client.call(TOOL, { id })
    assert.equal(answer.isError, true, `${id} answered ${answer.text}`)
    assert.equal(answer.text, "id must be a permit's id, a whole number such as 12604589")
  }
  assert.equal(layer.seen.length, 0)
})

test("a permit's volume the layer gives with float noise is to two decimals", async () => {
  const { client, layer } = await world()
  layer.edit = (answer) => {
    const [feature] = answer.features as { properties: Record<string, unknown> }[]
    if (feature !== undefined) feature.properties.turis = 498.99999999999994
    return answer
  }
  const answer = await client.call(TOOL, { id: 12604589 })
  assert.equal(labelsOf(answer.text)['Volume (m³)'], '499')
})
