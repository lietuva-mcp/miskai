import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ArgumentError } from '#errors/argument-error'
import { municipalityCode, municipalityName } from '#lkmp/municipalities'

/** The savivaldybe codes the layer holds (2026-11-28: grouped by the service's own statistics). */
const LAYER_CODES = [
  11, 12, 13, 15, 18, 19, 21, 23, 25, 27, 29, 30, 32, 33, 34, 36, 38, 39, 41, 42, 43, 45, 46, 47,
  48, 49, 52, 53, 54, 55, 56, 57, 58, 59, 61, 62, 63, 65, 66, 67, 68, 69, 71, 72, 73, 74, 75, 77,
  78, 79, 81, 82, 84, 85, 86, 87, 88, 89, 91, 94,
]

test("every municipality code the layer holds is named, as Registrų centras' address register names it", () => {
  for (const code of LAYER_CODES)
    assert.match(municipalityName(code) ?? '', / savivaldybė$/, `${code}`)
  assert.equal(municipalityName(38), 'Varėnos rajono savivaldybė')
  assert.equal(municipalityName(13), 'Vilniaus miesto savivaldybė')
  assert.equal(municipalityName(41), 'Vilniaus rajono savivaldybė')
  assert.equal(municipalityName(12), 'Birštono savivaldybė')
  assert.equal(municipalityName(99), null)
})

test('a municipality is found by its name in any of the ways it is written, or by its code', () => {
  for (const asked of [
    'Varėnos rajono',
    'Varėnos rajono savivaldybė',
    'Varėnos r. sav.',
    '  varėnos  r. ',
    'VARĖNOS',
    38,
    '38',
  ]) {
    assert.equal(municipalityCode(asked), 38, String(asked))
  }
  assert.equal(municipalityCode('Vilniaus m.'), 13)
  assert.equal(municipalityCode('Kazlų Rūdos'), 58)
})

test('a name two municipalities share is refused, naming both; an unknown one, saying how to write it', () => {
  assert.throws(
    () => municipalityCode('Vilniaus'),
    (error: unknown) =>
      error instanceof ArgumentError &&
      error.message ===
        'municipality "Vilniaus" is more than one: Vilniaus miesto savivaldybė (13), Vilniaus rajono savivaldybė (41)',
  )
  for (const asked of ['Vilnius', '', 99, 3.5, true, null]) {
    assert.throws(
      () => municipalityCode(asked),
      (error: unknown) =>
        error instanceof ArgumentError &&
        error.message.startsWith(
          'municipality must be a Lithuanian municipality as written in genitive',
        ),
      String(asked),
    )
  }
})
