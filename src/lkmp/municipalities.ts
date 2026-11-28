import { ArgumentError } from '#errors/argument-error'

/**
 * Lithuania's 60 municipalities by the codes the layer's savivaldybe holds, which are Registrų centras' address
 * register's (get.data.gov.lt, datasets/gov/rc/ar/savivaldybe/Savivaldybe, CC BY 4.0, read 2026-11-28): the same
 * 60 codes, each named as the register names it, in the genitive the municipality's name takes.
 */
const MUNICIPALITIES: ReadonlyMap<number, string> = new Map([
  [11, 'Alytaus miesto'],
  [12, 'Birštono'],
  [13, 'Vilniaus miesto'],
  [15, 'Druskininkų'],
  [18, 'Marijampolės'],
  [19, 'Kauno miesto'],
  [21, 'Klaipėdos miesto'],
  [23, 'Neringos'],
  [25, 'Palangos miesto'],
  [27, 'Panevėžio miesto'],
  [29, 'Šiaulių miesto'],
  [30, 'Visagino'],
  [32, 'Akmenės rajono'],
  [33, 'Alytaus rajono'],
  [34, 'Anykščių rajono'],
  [36, 'Biržų rajono'],
  [38, 'Varėnos rajono'],
  [39, 'Vilkaviškio rajono'],
  [41, 'Vilniaus rajono'],
  [42, 'Elektrėnų'],
  [43, 'Zarasų rajono'],
  [45, 'Ignalinos rajono'],
  [46, 'Jonavos rajono'],
  [47, 'Joniškio rajono'],
  [48, 'Kalvarijos'],
  [49, 'Kaišiadorių rajono'],
  [52, 'Kauno rajono'],
  [53, 'Kėdainių rajono'],
  [54, 'Kelmės rajono'],
  [55, 'Klaipėdos rajono'],
  [56, 'Kretingos rajono'],
  [57, 'Kupiškio rajono'],
  [58, 'Kazlų Rūdos'],
  [59, 'Lazdijų rajono'],
  [61, 'Mažeikių rajono'],
  [62, 'Molėtų rajono'],
  [63, 'Pagėgių'],
  [65, 'Pakruojo rajono'],
  [66, 'Panevėžio rajono'],
  [67, 'Pasvalio rajono'],
  [68, 'Plungės rajono'],
  [69, 'Prienų rajono'],
  [71, 'Radviliškio rajono'],
  [72, 'Raseinių rajono'],
  [73, 'Rokiškio rajono'],
  [74, 'Rietavo'],
  [75, 'Skuodo rajono'],
  [77, 'Tauragės rajono'],
  [78, 'Telšių rajono'],
  [79, 'Trakų rajono'],
  [81, 'Ukmergės rajono'],
  [82, 'Utenos rajono'],
  [84, 'Šakių rajono'],
  [85, 'Šalčininkų rajono'],
  [86, 'Švenčionių rajono'],
  [87, 'Šilalės rajono'],
  [88, 'Šilutės rajono'],
  [89, 'Širvintų rajono'],
  [91, 'Šiaulių rajono'],
  [94, 'Jurbarko rajono'],
])

/** The municipality's name, such as "Varėnos rajono savivaldybė", or null for a code the register does not hold. */
export function municipalityName(code: number): string | null {
  const name = MUNICIPALITIES.get(code)
  return name === undefined ? null : `${name} savivaldybė`
}

/** The ways a municipality's kind is shortened, each as the register writes it in full. */
const SHORT: [RegExp, string][] = [
  [/\s+r\.(?=\s|$)/g, ' rajono'],
  [/\s+m\.(?=\s|$)/g, ' miesto'],
  [/\s+(?:savivaldybė|sav\.)$/, ''],
]

/**
 * The code of the municipality asked: its code, as a number or digits, or its name in the genitive, in full or
 * shortened ("Varėnos rajono savivaldybė", "Varėnos r. sav.", "Varėnos"), in any case. A name two share is refused.
 */
export function municipalityCode(asked: unknown): number {
  if (typeof asked === 'number' && MUNICIPALITIES.has(asked)) return asked
  if (typeof asked !== 'string') throw unknown()
  const written = normalized(asked)
  if (/^\d+$/.test(written) && MUNICIPALITIES.has(Number(written))) return Number(written)
  const matching = [...MUNICIPALITIES].filter(([, name]) => {
    const full = normalized(name)
    return full === written || full.split(' ')[0] === written
  })
  const [only] = matching
  if (only === undefined) throw unknown()
  if (matching.length > 1) {
    const named = matching.map(([code]) => `${municipalityName(code)} (${code})`).join(', ')
    throw new ArgumentError(`municipality "${asked.trim()}" is more than one: ${named}`)
  }
  return only[0]
}

function normalized(name: string): string {
  let written = name.toLocaleLowerCase('lt').replace(/\s+/g, ' ').trim()
  for (const [short, full] of SHORT) written = written.replace(short, full)
  return written.trim()
}

function unknown(): ArgumentError {
  return new ArgumentError(
    'municipality must be a Lithuanian municipality as written in genitive, such as "Varėnos rajono" or ' +
      '"Vilniaus miesto", or its code, such as 38',
  )
}
