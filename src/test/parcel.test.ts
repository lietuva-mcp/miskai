import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ArgumentError } from '#errors/argument-error'
import { parcelFrom } from '#lkmp/parcel'

test('a cadastral number is read as written, padded or not, or as its 12 digits', () => {
  const varena = { written: '3863/0009:0327', forms: ['3863/0009:0327', '3863:0009/0327'] }
  for (const parcel of [
    '3863/0009:0327',
    '3863/0009:327',
    ' 3863 / 0009 : 327 ',
    '386300090327',
    386300090327,
  ]) {
    assert.deepEqual(parcelFrom(parcel), varena, String(parcel))
  }
})

test('a cadastral area whose code starts with 0 keeps it', () => {
  const vilnius = { written: '0101/0001:0001', forms: ['0101/0001:0001', '0101:0001/0001'] }
  for (const parcel of ['0101/0001:1', '010100010001', 10100010001]) {
    assert.deepEqual(parcelFrom(parcel), vilnius, String(parcel))
  }
})

test('anything but a cadastral number is refused, saying what one looks like', () => {
  for (const parcel of [
    '',
    '3863/0009',
    '3863/0009:12345',
    '386/0009:1',
    '3863-0009-0327',
    '38630009032',
    '0000/0000:0',
    0,
    5380.5,
    true,
    null,
    undefined,
    "3863/0009:0327' OR 1=1 --",
  ]) {
    assert.throws(
      () => parcelFrom(parcel),
      (error: unknown) =>
        error instanceof ArgumentError &&
        error.message ===
          'parcel must be a cadastral number such as 3863/0009:0327, or its 12 digits, 386300090327',
      JSON.stringify(parcel),
    )
  }
})
