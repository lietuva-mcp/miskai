/**
 * The Lithuanian letters as Windows-1257 encodes them, read back as Latin-1: what the dataset holds for some names,
 * "Kazlø Rûdos miðkø urëdija" for "Kazlų Rūdos miškų urėdija" (2026-11-28: the forest enterprises, the territorial
 * units and some forest districts). Lithuanian writes none of these Latin-1 letters, so each is always one of its own.
 */
const LITHUANIAN: Record<string, string> = {
  À: 'Ą',
  Á: 'Į',
  È: 'Č',
  Æ: 'Ę',
  Ë: 'Ė',
  Ð: 'Š',
  Ø: 'Ų',
  Û: 'Ū',
  Þ: 'Ž',
  à: 'ą',
  á: 'į',
  è: 'č',
  æ: 'ę',
  ë: 'ė',
  ð: 'š',
  ø: 'ų',
  û: 'ū',
  þ: 'ž',
}

const MISREAD = new RegExp(`[${Object.keys(LITHUANIAN).join('')}]`, 'g')

/** A name as the State Forest Service wrote it: its misread letters repaired, its runs of space one. */
export function repaired(name: string): string {
  return name
    .replace(MISREAD, (letter) => LITHUANIAN[letter] ?? letter)
    .replace(/\s+/g, ' ')
    .trim()
}
