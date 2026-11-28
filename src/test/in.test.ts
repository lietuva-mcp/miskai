import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { labelsOf, lastLine, tableOf } from '#test/markdown'
import { closeWorlds, SOURCE_LINE, TODAY, world } from '#test/world'

afterEach(closeWorlds)

const TOOL = 'miskai_permits_in'

function counts(rows: Record<string, string>[]): number[] {
  return rows.map((row) => Number(row.Permits))
}

const total = (numbers: number[]) => numbers.reduce((s, n) => s + n, 0)

test("an area's permits as the service sums them: totals, by cutting kind and species, and the newest", async () => {
  const { client, layer } = await world()
  const answer = await client.call(TOOL, {
    municipality: 'Varėnos r.',
    cutting_kind: 'plynas kirtimas',
  })
  assert.equal(answer.isError, false, answer.text)
  assert.match(answer.text, /^## Felling permits in Varėnos rajono savivaldybė\n\n/)
  const labels = labelsOf(answer.text)
  assert.equal(labels.Valid, `on ${TODAY} or later`)
  assert.equal(labels['Cutting kind'], 'Plynas kirtimas')
  assert.equal(lastLine(answer.text), SOURCE_LINE)
  const count = Number(labels.Permits)
  assert.ok(count > 100, `${count} clear-cuts`)
  assert.match(labels['Area (ha)'] ?? '', /^\d+(\.\d+)?$/)
  const byKind = tableOf(answer.text, '### By cutting kind')
  assert.deepEqual(
    byKind.map((row) => row['Cutting kind']),
    ['Plynas kirtimas'],
  )
  assert.equal(total(counts(byKind)), count)
  const bySpecies = counts(tableOf(answer.text, '### By species'))
  assert.equal(total(bySpecies), count)
  assert.deepEqual(
    bySpecies,
    bySpecies.toSorted((a, b) => b - a),
    'not largest first',
  )
  const newest = tableOf(answer.text, '### Newest 10')
  assert.equal(newest.length, 10)
  for (const [i, row] of newest.entries()) {
    assert.equal(row['Cutting kind'], 'Plynas kirtimas')
    assert.equal(row.Municipality, 'Varėnos rajono savivaldybė')
    assert.ok(
      i === 0 || (newest[i - 1]?.['Valid from'] ?? '') >= (row['Valid from'] ?? ''),
      'not newest first',
    )
  }
  const summed = layer.seen.filter((q) => q.outStatistics !== undefined)
  assert.deepEqual(summed.map((q) => q.groupByFieldsForStatistics ?? '').sort(), [
    '',
    'kirtimo_rusis',
    'vyraujantys_medziai',
  ])
  assert.ok(
    layer.seen.every((q) => q.resultOffset === undefined),
    'the table was paged through',
  )
  for (const q of summed) {
    assert.ok(
      q.where?.includes('savivaldybe = 38') &&
        q.where.includes("kirtimo_rusis = 'Plynas kirtimas'"),
    )
  }
})

test('a municipality by its code is the same area as by its name', async () => {
  const { client } = await world()
  const byName = await client.call(TOOL, {
    municipality: 'Varėnos rajono',
    cutting_kind: 'Plynas kirtimas',
  })
  const byCode = await client.call(TOOL, { municipality: 38, cutting_kind: 'Plynas kirtimas' })
  assert.equal(byCode.isError, false, byCode.text)
  assert.equal(labelsOf(byCode.text).Permits, labelsOf(byName.text).Permits)
})

test("a unit's permits, every cutting kind largest first, and a district within it", async () => {
  const { client } = await world()
  const unit = await client.call(TOOL, { unit: 'Varėnos', limit: 3 })
  assert.equal(unit.isError, false, unit.text)
  assert.match(unit.text, /^## Felling permits in Varėnos unit\n/)
  const byKind = counts(tableOf(unit.text, '### By cutting kind'))
  assert.ok(byKind.length > 5)
  assert.deepEqual(
    byKind,
    byKind.toSorted((a, b) => b - a),
  )
  assert.equal(tableOf(unit.text, '### Newest 3').length, 3)
  const district = await client.call(TOOL, {
    forest_district: 'Matuizų',
    species: 'pušis',
    ownership: 'Valstybinė',
  })
  assert.equal(district.isError, false, district.text)
  assert.match(district.text, /^## Felling permits in Matuizų forest district\n/)
  const labels = labelsOf(district.text)
  assert.deepEqual([labels.Species, labels.Ownership], ['Pušis', 'valstybinė'])
  assert.ok(Number(labels.Permits) < Number(labelsOf(unit.text).Permits))
})

test('a unit narrows a district two units share', async () => {
  const { client } = await world()
  const both = await client.call(TOOL, { forest_district: 'Merkinės' })
  const one = await client.call(TOOL, { forest_district: 'Merkinės', unit: 'Druskininkų' })
  assert.equal(one.isError, false, one.text)
  assert.match(one.text, /^## Felling permits in Merkinės forest district \(Druskininkų unit\)\n/)
  assert.ok(Number(labelsOf(one.text).Permits) <= Number(labelsOf(both.text).Permits))
})

test('an area with no valid permit of the kind asked is one sentence saying what was asked', async () => {
  const { client } = await world()
  const answer = await client.call(TOOL, { unit: 'Varėnos', species: 'Bukas' })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(
    answer.text,
    `## Felling permits in Varėnos unit\n\nNo permits in Varėnos unit (species Bukas) are valid on ${TODAY} or later.\n\n${SOURCE_LINE}`,
  )
})

test("the map's names are asked once per server, the area's statistics each call", async () => {
  const { client, layer } = await world()
  await client.call(TOOL, { unit: 'Varėnos', limit: 3 })
  await client.call(TOOL, { unit: 'Varėnos', limit: 3 })
  assert.equal(layer.asked({ outFields: 'padalinys', returnDistinctValues: 'true' }), 1)
  assert.equal(layer.asked({ groupByFieldsForStatistics: 'kirtimo_rusis' }), 2)
})

test('names the map does not hold, or more than one area, are refused, saying what it does hold', async () => {
  const { client } = await world()
  for (const [args, said] of [
    [{}, /^give one area: municipality, unit, or forest_district/],
    [{ municipality: 38, unit: 'Varėnos' }, /^give one area/],
    [{ municipality: 'Vilniaus' }, /^municipality "Vilniaus" is more than one: Vilniaus miesto/],
    [{ municipality: 'Atlantis' }, /^municipality must be a Lithuanian municipality/],
    [{ unit: 'Varena' }, /^unit "Varena" is not one VMT's map names; it names .*Varėnos/],
    [
      { unit: 'Varėnos', cutting_kind: 'plynis' },
      /^cutting_kind "plynis" is not one VMT's map names; it names .*Plynas kirtimas/,
    ],
    [{ unit: 'Varėnos', limit: 0 }, /^limit must be a whole number from 1 to 50$/],
  ] as const) {
    const answer = await client.call(TOOL, args)
    assert.equal(answer.isError, true, `${JSON.stringify(args)} answered ${answer.text}`)
    assert.match(answer.text, said)
  }
})

test('issued_since keeps the permits valid from that day on, in the totals and the newest', async () => {
  const { client, layer } = await world()
  const answer = await client.call(TOOL, { unit: 'Varėnos', issued_since: '2026-11-01', limit: 5 })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(labelsOf(answer.text)['Issued since'], '2026-11-01')
  for (const row of tableOf(answer.text, '### Newest 5')) {
    assert.ok((row['Valid from'] ?? '') >= '2026-11-01', row['Valid from'])
  }
  const summed = layer.seen.filter((q) => q.outStatistics !== undefined)
  assert.ok(
    summed.length === 3 &&
      summed.every((q) => q.where?.includes("galioja_nuo >= DATE '2026-11-01'")),
  )
  const all = await client.call(TOOL, { unit: 'Varėnos', limit: 5 })
  assert.ok(Number(labelsOf(answer.text).Permits) < Number(labelsOf(all.text).Permits))
})

// The layer holds areas as single-precision floats: its sums carry noise past the second decimal.
test('every area and volume is to two decimals, the precision the layer holds them at', async () => {
  const { client, layer } = await world()
  layer.edit = (answer, query) => {
    if (query.outStatistics === undefined) return answer
    for (const feature of answer.features as { attributes: Record<string, unknown> }[]) {
      feature.attributes.ha = 3238.7999946177006
      feature.attributes.m3 = 189852.32999999996
    }
    return answer
  }
  const answer = await client.call(TOOL, { unit: 'Varėnos', limit: 3 })
  assert.equal(answer.isError, false, answer.text)
  const labels = labelsOf(answer.text)
  assert.deepEqual([labels['Area (ha)'], labels['Volume (m³)']], ['3238.8', '189852.33'])
  for (const row of tableOf(answer.text, '### By species')) {
    assert.deepEqual([row['Area (ha)'], row['Volume (m³)']], ['3238.8', '189852.33'])
  }
  layer.edit = null
  const real = await client.call(TOOL, {
    municipality: 'Varėnos rajono',
    cutting_kind: 'Plynas kirtimas',
  })
  for (const value of [
    labelsOf(real.text)['Area (ha)'],
    ...tableOf(real.text, '### By species').map((r) => r['Area (ha)']),
  ]) {
    assert.match(value ?? '', /^\d+(\.\d{1,2})?$/, `${value} is not to two decimals`)
  }
})
