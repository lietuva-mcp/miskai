import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ArgumentError } from '#errors/argument-error'
import { parcelFrom } from '#miskai/parcel'

test('a cadastral number is read as written, as its 12 digits, or as the number the dataset holds', () => {
  const kedainiai = { written: '5380/0003:2', number: '538000030002' }
  for (const parcel of [
    '5380/0003:2',
    ' 5380 / 0003 : 0002 ',
    '5380/0003:0002',
    '538000030002',
    538000030002,
  ]) {
    assert.deepEqual(parcelFrom({ parcel }), kedainiai, String(parcel))
  }
})

test("a cadastral area whose code starts with 0 keeps it written, and loses it as the dataset's number", () => {
  const vilnius = { written: '0101/0001:1', number: '10100010001' }
  for (const parcel of ['0101/0001:1', '010100010001', 10100010001]) {
    assert.deepEqual(parcelFrom({ parcel }), vilnius, String(parcel))
  }
})

test('anything but a cadastral number is refused, saying what one looks like', () => {
  for (const parcel of [
    '',
    ' ',
    '5380/0003',
    '5380/0003:',
    '5380/0003:12345',
    '538/0003:2',
    '5380-0003-0002',
    '53800003000',
    '5380000300021',
    '0000/0000:0',
    '000000000000',
    0,
    -538000030002,
    5380000300021,
    5380.5,
    true,
    null,
    undefined,
    ['5380/0003:2'],
  ]) {
    assert.throws(
      () => parcelFrom({ parcel }),
      (error: unknown) =>
        error instanceof ArgumentError &&
        error.message ===
          'parcel must be a cadastral number such as 5380/0003:2, or its 12 digits, 538000030002',
      JSON.stringify(parcel),
    )
  }
})
