import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { classifyReading, describeReading, type DeviceReading } from './geolocation'
import { isInArea } from './mapArea'
import { roundCoord } from './tmyLoader'

const TEXTS_ERROR = new Set([
  'Permesso negato: puoi concederlo nelle impostazioni del browser o del dispositivo.',
  'Il dispositivo non trova la posizione. Riprova o scegli il punto sulla mappa.',
  'La posizione non è arrivata in tempo. Riprova o scegli il punto sulla mappa.',
  'Il dispositivo è fuori dall\'area coperta (latitudine 34-72°, longitudine −25-45°).',
  'Questo browser non fornisce la posizione: scegli il punto sulla mappa.',
])
const FOUND = /^Posizione trovata \(precisione circa (\d{1,3}0 m|[\d.]+ km)\)\. Se serve, correggila sulla mappa\.$/

describe('geolocation (proprietà)', () => {
  // Qualsiasi double (anche NaN e ±Infinity) e coordinate vicine all'area, dove stanno i bordi.
  const anyDouble = fc.double()
  const lat = fc.oneof(anyDouble, fc.double({ min: 33.9, max: 72.1, noNaN: true }), fc.double({ min: -90, max: 90, noNaN: true }))
  const lon = fc.oneof(anyDouble, fc.double({ min: -25.1, max: 45.1, noNaN: true }), fc.double({ min: -540, max: 540, noNaN: true }))
  const accuracy = fc.oneof(anyDouble, fc.double({ min: 0, max: 50_000, noNaN: true }))
  const reading: fc.Arbitrary<DeviceReading> = fc.oneof(
    fc.constant(null),
    fc.record({ code: fc.oneof(fc.integer(), anyDouble) }),
    fc.record({ coords: fc.record({ latitude: lat, longitude: lon, accuracy }) }),
    // Risposte anomale (D1): qualsiasi valore, anche dentro `coords`.
    fc.anything() as fc.Arbitrary<DeviceReading>,
    fc.record({ coords: fc.anything() }) as fc.Arbitrary<DeviceReading>,
  )

  it('qualunque lettura → esito valido, mai eccezioni, testo approvato', () => {
    fc.assert(
      fc.property(reading, (r) => {
        const d = describeReading(r)
        if (d.fix) {
          expect(d.error).toBe(false)
          expect(d.text).toMatch(FOUND)
        } else {
          expect(d.error).toBe(true)
          expect(TEXTS_ERROR.has(d.text)).toBe(true)
        }
      }),
      { numRuns: 2000 },
    )
  })

  it('trovata ⇒ punto nell\'area, a 4 decimali, senza −0, vicino all\'input; riquadro ≥ 200 m e finito', () => {
    fc.assert(
      fc.property(lat, lon, accuracy, (la, lo, acc) => {
        const o = classifyReading({ coords: { latitude: la, longitude: lo, accuracy: acc } })
        const d = describeReading({ coords: { latitude: la, longitude: lo, accuracy: acc } })
        if (o.kind !== 'found') {
          expect(d.fix).toBeNull()
          return
        }
        expect(isInArea(o.lat, o.lon)).toBe(true)
        expect(roundCoord(o.lat)).toBe(o.lat)
        expect(roundCoord(o.lon)).toBe(o.lon)
        expect(Object.is(o.lat, -0) || Object.is(o.lon, -0)).toBe(false)
        expect(Math.abs(o.lat - la)).toBeLessThanOrEqual(0.00005 + 1e-12)
        expect(d.fix).not.toBeNull()
        expect(d.fix!.lat).toBe(o.lat)
        expect(d.fix!.lon).toBe(o.lon)
        expect(Number.isFinite(d.fix!.boundsSizeM)).toBe(true)
        expect(d.fix!.boundsSizeM).toBeGreaterThanOrEqual(200)
      }),
      { numRuns: 2000 },
    )
  })
})
