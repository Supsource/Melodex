const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
}

const SEMITONE_TO_NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11]
const MINOR_SCALE_INTERVALS = [0, 2, 3, 5, 7, 8, 10]
const DORIAN_SCALE_INTERVALS = [0, 2, 3, 5, 7, 9, 10]
const PHRYGIAN_SCALE_INTERVALS = [0, 1, 3, 5, 7, 8, 10]
const LYDIAN_SCALE_INTERVALS = [0, 2, 4, 6, 7, 9, 11]

interface ChordQuality {
  intervals: number[]
  isMinor: boolean
}

const CHORD_QUALITIES: Record<string, ChordQuality> = {
  '': { intervals: [0, 4, 7], isMinor: false },
  'maj': { intervals: [0, 4, 7], isMinor: false },
  'major': { intervals: [0, 4, 7], isMinor: false },
  'm': { intervals: [0, 3, 7], isMinor: true },
  'min': { intervals: [0, 3, 7], isMinor: true },
  'minor': { intervals: [0, 3, 7], isMinor: true },
  'dim': { intervals: [0, 3, 6], isMinor: true },
  'diminished': { intervals: [0, 3, 6], isMinor: true },
  'aug': { intervals: [0, 4, 8], isMinor: false },
  'augmented': { intervals: [0, 4, 8], isMinor: false },
  'sus2': { intervals: [0, 2, 7], isMinor: false },
  'sus4': { intervals: [0, 5, 7], isMinor: false },
  '7': { intervals: [0, 4, 7, 10], isMinor: false },
  'maj7': { intervals: [0, 4, 7, 11], isMinor: false },
  'm7': { intervals: [0, 3, 7, 10], isMinor: true },
  'm9': { intervals: [0, 3, 7, 10, 14], isMinor: true },
  '9': { intervals: [0, 4, 7, 10, 14], isMinor: false },
  '13': { intervals: [0, 4, 7, 10, 14, 21], isMinor: false },
  'add9': { intervals: [0, 4, 7, 14], isMinor: false },
  '6': { intervals: [0, 4, 7, 9], isMinor: false },
}

const ROMAN_TO_DEGREE: Record<string, number> = {
  'i': 0, 'ii': 1, 'iii': 2, 'iv': 3, 'v': 4, 'vi': 5, 'vii': 6,
  'I': 0, 'II': 1, 'III': 2, 'IV': 3, 'V': 4, 'VI': 5, 'VII': 6,
}

function getScaleIntervals(scaleType: string): number[] {
  switch (scaleType) {
    case 'minor':
    case 'phrygian':
      return MINOR_SCALE_INTERVALS
    case 'dorian':
      return DORIAN_SCALE_INTERVALS
    case 'lydian':
      return LYDIAN_SCALE_INTERVALS
    case 'major':
    default:
      return MAJOR_SCALE_INTERVALS
  }
}

function parseRomanNumeral(symbol: string): { degree: number; quality: string; bass?: string } {
  let cleanSymbol = symbol.trim().toLowerCase()
  const firstChar = cleanSymbol[0] ?? ''
  let isMajor = firstChar === firstChar.toUpperCase()

  const degreeMatch = cleanSymbol.match(/^[iv]+/i)
  const degree = degreeMatch ? ROMAN_TO_DEGREE[degreeMatch[0]] ?? 0 : 0

  let quality = ''
  const sliceLength = degreeMatch?.[0].length ?? 0
  let remaining = cleanSymbol.slice(sliceLength)

  for (const q of Object.keys(CHORD_QUALITIES).sort((a, b) => b.length - a.length)) {
    if (remaining.startsWith(q)) {
      quality = q
      remaining = remaining.slice(q.length)
      break
    }
  }

  let bassNote: string | undefined
  if (remaining.includes('/')) {
    const parts = remaining.split('/')
    bassNote = parts[1]?.trim()
  }

  const result: { degree: number; quality: string; bass?: string } = { degree, quality: quality || (isMajor ? '' : 'm') }
  if (bassNote) {
    result.bass = bassNote
  }
  return result
}

export function generateChordProgression(
  key: string,
  isMinor: boolean,
  progression: string[],
  octave: number = 4
): number[][] {
  const tonicSemitone = NOTE_TO_SEMITONE[key] ?? 0
  const scaleType = isMinor ? 'minor' : 'major'
  const scaleIntervals = getScaleIntervals(scaleType)

  const chords: number[][] = []

  for (const symbol of progression) {
    const { degree, quality, bass } = parseRomanNumeral(symbol)

    const rootSemitone = tonicSemitone + (scaleIntervals[degree] ?? 0)
    const rootMidi = 12 * (octave + 1) + rootSemitone

    const chordQuality = CHORD_QUALITIES[quality] ?? CHORD_QUALITIES['']
    if (!chordQuality) {
      continue
    }
    const intervals = chordQuality.intervals

    let chordNotes = intervals.map((interval) => rootMidi + interval)

    if (bass) {
      const bassSemitone = NOTE_TO_SEMITONE[bass] ?? 0
      const bassMidi = 12 * octave + bassSemitone
      chordNotes = [bassMidi, ...chordNotes]
    }

    chordNotes.sort((a, b) => a - b)
    chords.push(chordNotes)
  }

  return chords
}

export function getChordRootMidi(key: string, degree: number, isMinor: boolean, octave: number): number {
  const tonicSemitone = NOTE_TO_SEMITONE[key] ?? 0
  const scaleIntervals = isMinor ? MINOR_SCALE_INTERVALS : MAJOR_SCALE_INTERVALS
  const rootSemitone = tonicSemitone + (scaleIntervals[degree] ?? 0)
  return 12 * (octave + 1) + rootSemitone
}

export function getScaleDegrees(scaleType: 'major' | 'minor' | 'dorian' | 'phrygian' | 'lydian'): number[] {
  switch (scaleType) {
    case 'minor':
      return MINOR_SCALE_INTERVALS
    case 'dorian':
      return DORIAN_SCALE_INTERVALS
    case 'phrygian':
      return PHRYGIAN_SCALE_INTERVALS
    case 'lydian':
      return LYDIAN_SCALE_INTERVALS
    case 'major':
    default:
      return MAJOR_SCALE_INTERVALS
  }
}

export function getKeyFromTonic(tonic: string, scaleType: 'major' | 'minor'): string {
  return `${tonic} ${scaleType}`
}

export function transposeChord(chord: number[], semitones: number): number[] {
  return chord.map((note) => note + semitones)
}

export function invertChord(chord: number[], inversions: number): number[] {
  const result = [...chord].sort((a, b) => a - b)

  for (let i = 0; i < inversions; i++) {
    const lowest = result.shift()
    if (lowest !== undefined) {
      result.push(lowest + 12)
    }
  }

  return result.sort((a, b) => a - b)
}