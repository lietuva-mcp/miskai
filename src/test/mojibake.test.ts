import assert from 'node:assert/strict'
import { test } from 'node:test'
import { repaired } from '#miskai/mojibake'

test('a name misread from Windows-1257 as Latin-1 is repaired to its Lithuanian', () => {
  // As the API answers them (2026-11-28): Uredija, TMKPadalinys and UrGir rows.
  const misread: Record<string, string> = {
    'Kazlø Rûdos miðkø urëdija': 'Kazlų Rūdos miškų urėdija',
    'Ðiauliø TP': 'Šiaulių TP',
    'Panevëþio TP': 'Panevėžio TP',
    'Èepkeliø valstybinis rezervatas': 'Čepkelių valstybinis rezervatas',
    'Þemaitijos nacionalinis parkas': 'Žemaitijos nacionalinis parkas',
    'Ðalèininkø miðkø urëdija': 'Šalčininkų miškų urėdija',
    'Antazavës girininkija': 'Antazavės girininkija',
  }
  for (const [name, lithuanian] of Object.entries(misread)) assert.equal(repaired(name), lithuanian)
})

test('a name written right is left as it is, its runs of space made one', () => {
  assert.equal(repaired('Gudžiūnų girininkija'), 'Gudžiūnų girininkija')
  assert.equal(repaired('Kauno TP'), 'Kauno TP')
  assert.equal(repaired('0183'), '0183')
  assert.equal(
    repaired(' Tauragės rajono  kontroliuojama teritorija '),
    'Tauragės rajono kontroliuojama teritorija',
  )
})

test('every repaired letter is the one Windows-1257 encodes at the Latin-1 byte it was read as', () => {
  const windows1257 = new TextDecoder('windows-1257')
  const letters = 'ÀÁÈÆËÐØÛÞàáèæëðøûþ'
  for (const letter of letters) {
    const byte = Uint8Array.of(letter.charCodeAt(0))
    assert.equal(repaired(letter), windows1257.decode(byte), letter)
  }
  assert.equal(repaired(letters), 'ĄĮČĘĖŠŲŪŽąįčęėšųūž')
})
