import { describe, expect, it } from 'vitest'
import {
  classifyReading,
  describeReading,
  formatAccuracy,
  mapBoundsSizeM,
  MAX_MEANINGFUL_ACCURACY_M,
  outcomeMessage,
  type DeviceOutcome,
  type DeviceReading,
} from './geolocation'

// Fonte dei testi: approvati parola per parola dal PO l'11/12/2026 (issue #99, D2).
// Fonte dei codici: W3C Geolocation, GeolocationPositionError (1 PERMISSION_DENIED,
// 2 POSITION_UNAVAILABLE, 3 TIMEOUT).

const pos = (latitude: number, longitude: number, accuracy = 30) =>
  ({ coords: { latitude, longitude, accuracy } })

describe('classifyReading', () => {
  it('codici d\'errore: 1 negato, 2 non disponibile, 3 tempo scaduto, altri non disponibile', () => {
    expect(classifyReading({ code: 1 })).toEqual({ kind: 'denied' })
    expect(classifyReading({ code: 2 })).toEqual({ kind: 'unavailable' })
    expect(classifyReading({ code: 3 })).toEqual({ kind: 'timeout' })
    for (const code of [0, 4, -1, 99, Number.NaN]) {
      expect(classifyReading({ code })).toEqual({ kind: 'unavailable' })
    }
  })

  it('browser senza geolocalizzazione o contesto non sicuro', () => {
    expect(classifyReading(null)).toEqual({ kind: 'unsupported' })
  })

  it('Milano (45,46423; 9,18998) → arrotondato a 4 decimali come la mappa (criterio 3)', () => {
    expect(classifyReading(pos(45.46423, 9.18998))).toEqual({ kind: 'found', lat: 45.4642, lon: 9.19, accuracyM: 30 })
  })

  it('Il Cairo (30,04; 31,24) → fuori area (criterio 4)', () => {
    expect(classifyReading(pos(30.04, 31.24))).toEqual({ kind: 'outside' })
  })

  it('bordi dell\'area inclusi, controllati sul valore arrotondato (come pointFromMap)', () => {
    expect(classifyReading(pos(34, -25))).toMatchObject({ kind: 'found', lat: 34, lon: -25 })
    expect(classifyReading(pos(72, 45))).toMatchObject({ kind: 'found', lat: 72, lon: 45 })
    // 33,99996 → 34,0000: dentro (a ~5 m dal confine, sotto la precisione dei campi).
    expect(classifyReading(pos(33.99996, 10))).toMatchObject({ kind: 'found', lat: 34 })
    expect(classifyReading(pos(33.99994, 10))).toEqual({ kind: 'outside' })
    expect(classifyReading(pos(50, 45.00006))).toEqual({ kind: 'outside' })
  })

  it('coordinate non finite → non disponibile', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(classifyReading(pos(bad, 10))).toEqual({ kind: 'unavailable' })
      expect(classifyReading(pos(45, bad))).toEqual({ kind: 'unavailable' })
    }
  })

  it('precisione non valida (non finita, negativa, oltre metà circonferenza) → non disponibile', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -1, MAX_MEANINGFUL_ACCURACY_M * 1.0001]) {
      expect(classifyReading(pos(45, 10, bad))).toEqual({ kind: 'unavailable' })
    }
    expect(classifyReading(pos(45, 10, 0))).toMatchObject({ kind: 'found' })
    expect(classifyReading(pos(45, 10, MAX_MEANINGFUL_ACCURACY_M))).toMatchObject({ kind: 'found' })
  })

  it('MAX_MEANINGFUL_ACCURACY_M = π × 6.378.137 m (WGS84) ≈ 20.037.508 m', () => {
    expect(MAX_MEANINGFUL_ACCURACY_M).toBeCloseTo(20_037_508.34, 1)
  })

  it('−0 non esce mai (es. longitudine −0,00001)', () => {
    const o = classifyReading(pos(45, -0.00001))
    expect(o).toMatchObject({ kind: 'found' })
    expect(Object.is((o as { lon: number }).lon, -0)).toBe(false)
  })
})

describe('formatAccuracy', () => {
  it('sotto i 1000 m: decine, minimo 10 m', () => {
    expect(formatAccuracy(0)).toBe('10 m')
    expect(formatAccuracy(4)).toBe('10 m')
    expect(formatAccuracy(14.9)).toBe('10 m')
    expect(formatAccuracy(25)).toBe('30 m')
    expect(formatAccuracy(30)).toBe('30 m')
    expect(formatAccuracy(994.9)).toBe('990 m')
  })

  it('da 1000 m (o se le decine arrotondano a 1000): km interi con separatore delle migliaia', () => {
    expect(formatAccuracy(995)).toBe('1 km')
    expect(formatAccuracy(1000)).toBe('1 km')
    expect(formatAccuracy(2600)).toBe('3 km')
    expect(formatAccuracy(1_234_567)).toBe('1.235 km')
    expect(formatAccuracy(MAX_MEANINGFUL_ACCURACY_M)).toBe('20.038 km')
  })
})

describe('mapBoundsSizeM (lato per L.LatLng.toBounds)', () => {
  it('2 × precisione, minimo 200 m', () => {
    expect(mapBoundsSizeM(0)).toBe(200)
    expect(mapBoundsSizeM(100)).toBe(200)
    expect(mapBoundsSizeM(150)).toBe(300)
    expect(mapBoundsSizeM(3000)).toBe(6000)
  })
})

describe('outcomeMessage: testi approvati', () => {
  const cases: [DeviceOutcome, string][] = [
    [
      { kind: 'found', lat: 45.4642, lon: 9.19, accuracyM: 30 },
      'Posizione trovata (precisione circa 30 m). Se serve, correggila sulla mappa.',
    ],
    [
      { kind: 'found', lat: 45.4642, lon: 9.19, accuracyM: 3000 },
      'Posizione trovata (precisione circa 3 km). Se serve, correggila sulla mappa.',
    ],
    [{ kind: 'denied' }, 'Permesso negato: puoi concederlo nelle impostazioni del browser o del dispositivo.'],
    [{ kind: 'unavailable' }, 'Il dispositivo non trova la posizione. Riprova o scegli il punto sulla mappa.'],
    [{ kind: 'timeout' }, 'La posizione non è arrivata in tempo. Riprova o scegli il punto sulla mappa.'],
    [{ kind: 'outside' }, 'Il dispositivo è fuori dall\'area coperta (latitudine 34-72°, longitudine −25-45°).'],
    [{ kind: 'unsupported' }, 'Questo browser non fornisce la posizione: scegli il punto sulla mappa.'],
  ]
  it.each(cases)('%o', (outcome, text) => expect(outcomeMessage(outcome)).toBe(text))
})

describe('describeReading', () => {
  it('trovata: testo normale e punto arrotondato con il riquadro della mappa', () => {
    expect(describeReading(pos(45.46423, 9.18998, 120))).toEqual({
      text: 'Posizione trovata (precisione circa 120 m). Se serve, correggila sulla mappa.',
      error: false,
      fix: { lat: 45.4642, lon: 9.19, boundsSizeM: 240 },
    })
  })

  it('errori: testo d\'errore e nessun punto', () => {
    for (const r of [
      null,
      { code: 1 } as const,
      { code: 2 } as const,
      { code: 3 } as const,
      pos(30.04, 31.24),
      pos(Number.NaN, 9),
    ]) {
      const d = describeReading(r)
      expect(d.error).toBe(true)
      expect(d.fix).toBeNull()
    }
  })

  it('le coordinate grezze non compaiono in nessuna forma nel risultato (requisito di compliance)', () => {
    const d = describeReading(pos(45.464231234, 9.189987654, 7))
    const json = JSON.stringify(d)
    expect(json).not.toContain('45.464231234')
    expect(json).not.toContain('9.189987654')
    expect(d.fix).toEqual({ lat: 45.4642, lon: 9.19, boundsSizeM: 200 })
  })
})

describe('risposte anomale (difetto D1 del tester): «non disponibile», mai eccezioni', () => {
  const UNAVAILABLE = 'Il dispositivo non trova la posizione. Riprova o scegli il punto sulla mappa.'
  const ostili: unknown[] = [
    undefined, 42, 'ciao', true, Symbol('x'), () => {},
    { coords: null }, { coords: undefined }, { coords: 42 }, { coords: 'x' },
    {}, { code: '1' }, { coords: {} }, { coords: { latitude: '45', longitude: '9', accuracy: '10' } },
  ]
  it.each(ostili.map((v) => [String(typeof v === 'symbol' ? 'symbol' : JSON.stringify(v) ?? v), v]))('%s', (_, v) => {
    const r = v as DeviceReading
    expect(classifyReading(r)).toEqual({ kind: 'unavailable' })
    expect(describeReading(r)).toEqual({ text: UNAVAILABLE, error: true, fix: null })
  })

  it('un getter che lancia (polyfill difettoso) → «non disponibile»', () => {
    const r = { get coords(): never { throw new Error('boom') } } as unknown as DeviceReading
    expect(describeReading(r)).toEqual({ text: UNAVAILABLE, error: true, fix: null })
  })
})

describe('testo fuori area: confronto esatto (Il Cairo, 30,04; 31,24)', () => {
  it('testo approvato carattere per carattere', () => {
    expect(describeReading(pos(30.04, 31.24))).toEqual({
      text: 'Il dispositivo è fuori dall\'area coperta (latitudine 34-72°, longitudine −25-45°).',
      error: true,
      fix: null,
    })
  })
})
