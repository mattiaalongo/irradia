import { describe, expect, it } from 'vitest'
import tmyRaw from '../engine/__fixtures__/pvgis-tmy-roma.json'
import { parsePvgisTmy } from '../engine/pvgisTmy'
import { simulateYear } from '../engine/simulate'
import { formatKwp } from './format'
import { kwpToWp, parseDecimal, validationMessage } from './parseInput'
import {
  DEFAULT_SYSTEM_POWER,
  PANEL_COUNT_MAX,
  PANEL_COUNT_MIN,
  PANEL_POWER_MAX_WP,
  PANEL_POWER_MIN_WP,
  PANEL_POWER_STEP_WP,
  TOTAL_MAX_WP,
  TOTAL_MIN_WP,
  panelsShown,
  peakPowerWp,
  setPanelCount,
  setPanelPower,
  setTotal,
  toPvSystem,
} from './systemPower'

const REST = { tiltDeg: 35, azimuthDeg: 180, systemLossPct: 14 }

describe('systemPower: valori e limiti', () => {
  it('predefinito 4,30 kWp con dettaglio 10 × 430 Wp, dal totale', () => {
    expect(DEFAULT_SYSTEM_POWER).toEqual({ totalWp: 4300, panelCount: 10, panelPowerWp: 430, source: 'total' })
    expect(peakPowerWp(DEFAULT_SYSTEM_POWER)).toBe(4300)
    expect(panelsShown(DEFAULT_SYSTEM_POWER)).toBe(false)
  })

  it('limiti: 0,1-35 kWp, 1-50 pannelli, 100-700 Wp (35 kWp = 50 × 700)', () => {
    expect([TOTAL_MIN_WP, TOTAL_MAX_WP]).toEqual([100, 35_000])
    expect([PANEL_COUNT_MIN, PANEL_COUNT_MAX, PANEL_POWER_MIN_WP, PANEL_POWER_MAX_WP]).toEqual([1, 50, 100, 700])
    expect(PANEL_COUNT_MAX * PANEL_POWER_MAX_WP).toBe(TOTAL_MAX_WP)
    expect(PANEL_COUNT_MIN * PANEL_POWER_MIN_WP).toBe(TOTAL_MIN_WP)
  })

  it('il totale non tocca il dettaglio; numero e potenza ricalcolano il totale', () => {
    const a = setTotal(DEFAULT_SYSTEM_POWER, 6000)
    expect(a).toEqual({ totalWp: 6000, panelCount: 10, panelPowerWp: 430, source: 'total' })
    const b = setPanelCount(a, 7)
    expect(b).toEqual({ totalWp: 3010, panelCount: 7, panelPowerWp: 430, source: 'panels' })
    const c = setPanelPower(b, 435)
    expect(c).toEqual({ totalWp: 3045, panelCount: 7, panelPowerWp: 435, source: 'panels' })
    expect(panelsShown(c)).toBe(true)
    expect(toPvSystem(c, REST)).toEqual({ ...REST, peakPowerWp: 3045 })
    expect(panelsShown(setTotal(c, 3045))).toBe(false)
  })

  it('rifiuta valori non interi o fuori dai limiti', () => {
    for (const w of [99, 35_001, 4300.5, Number.NaN, Infinity]) expect(() => setTotal(DEFAULT_SYSTEM_POWER, w)).toThrow(RangeError)
    for (const n of [0, 51, 2.5, Number.NaN]) expect(() => setPanelCount(DEFAULT_SYSTEM_POWER, n)).toThrow(RangeError)
    for (const p of [99, 701, 430.5, Number.NaN]) expect(() => setPanelPower(DEFAULT_SYSTEM_POWER, p)).toThrow(RangeError)
  })
})

describe('kWp ↔ W: andata e ritorno esaustivi (100-35 000 W)', () => {
  it('kwpToWp(parseDecimal(formatKwp(w))) === w e il testo col punto è lo stesso double di w / 1000', () => {
    let checked = 0
    for (let w = TOTAL_MIN_WP; w <= TOTAL_MAX_WP; w++) {
      const text = formatKwp(w)
      if (kwpToWp(parseDecimal(text)!) !== w) throw new Error(`andata e ritorno fallita per ${w} W («${text}»)`)
      if (Number(text.replace(',', '.')) !== w / 1000) throw new Error(`double diverso per ${w} W («${text}»)`)
      if (validationMessage(text, TOTAL_MIN_WP / 1000, TOTAL_MAX_WP / 1000, false, 3) !== null) {
        throw new Error(`testo rifiutato dal campo per ${w} W («${text}»)`)
      }
      checked++
    }
    expect(checked).toBe(34_901)
  })

  it('i passi dello slider (0,1 kWp, anche con l\'errore dei double) tornano ai watt esatti', () => {
    for (let k = 1; k <= 350; k++) {
      for (const kwp of [k / 10, Number((k * 0.1).toPrecision(17)), k * 0.1]) {
        if (kwpToWp(kwp) !== k * 100) throw new Error(`passo ${k}: ${kwp}`)
      }
    }
  })
})

describe('strada dei pannelli e strada del totale', () => {
  /** n × p con il dettaglio: dal predefinito si cambia il numero, poi la potenza. */
  const viaPanels = (n: number, p: number) => setPanelPower(setPanelCount(DEFAULT_SYSTEM_POWER, n), p)
  const viaTotal = (n: number, p: number) => setTotal(DEFAULT_SYSTEM_POWER, n * p)

  it('per ogni n 1-50 e p 100-700 (passo 5) danno lo stesso impianto per il motore', () => {
    let checked = 0
    for (let n = PANEL_COUNT_MIN; n <= PANEL_COUNT_MAX; n++) {
      for (let p = PANEL_POWER_MIN_WP; p <= PANEL_POWER_MAX_WP; p += PANEL_POWER_STEP_WP) {
        const a = toPvSystem(viaPanels(n, p), REST)
        const b = toPvSystem(viaTotal(n, p), REST)
        if (a.peakPowerWp !== b.peakPowerWp || a.peakPowerWp !== n * p) throw new Error(`${n} × ${p} Wp`)
        expect(a).toEqual(b)
        checked++
      }
    }
    expect(checked).toBe(50 * 121)
  })

  it('su 20 casi simulateYear (Roma) dà risultati identici', () => {
    const tmy = parsePvgisTmy(tmyRaw)
    // 20 casi deterministici sparsi sulla griglia, compresi gli estremi e i due casi del piano.
    const cases: [number, number][] = [
      [1, 100], [50, 700], [10, 430], [20, 430], [7, 435], [1, 700], [50, 100], [3, 330],
      [12, 405], [17, 545], [23, 380], [29, 615], [31, 250], [37, 125], [41, 690], [44, 455],
      [5, 505], [8, 275], [26, 600], [48, 395],
    ]
    expect(cases).toHaveLength(20)
    for (const [n, p] of cases) {
      const a = simulateYear(tmy, toPvSystem(viaPanels(n, p), REST))
      const b = simulateYear(tmy, toPvSystem(viaTotal(n, p), REST))
      expect(a).toEqual(b)
      expect(a.peakPowerKwp).toBe((n * p) / 1000)
    }
  }, 30_000)
})
