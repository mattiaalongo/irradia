import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SYSTEM_POWER,
  PANEL_COUNT_MAX,
  PANEL_COUNT_MIN,
  PANEL_POWER_MAX_WP,
  PANEL_POWER_MIN_WP,
  TOTAL_MAX_WP,
  TOTAL_MIN_WP,
  panelsShown,
  peakPowerWp,
  setPanelCount,
  setPanelPower,
  setTotal,
  toPvSystem,
  type SystemPowerState,
} from './systemPower'

// Prova "basata su un modello" (fast-check, seme fisso in src/test/fastCheckSetup.ts): sequenze
// casuali di comandi (totale, numero, potenza) applicate allo stato vero e a un modello scritto qui
// nel modo più semplice possibile. Dopo ogni passo i due devono coincidere e valere le regole della #98.

interface Model {
  total: number
  n: number
  p: number
  lastTouched: 'total' | 'panels'
}
interface Real {
  state: SystemPowerState
}

/** Regole che valgono dopo ogni comando. */
function checkInvariants(state: SystemPowerState): void {
  expect(peakPowerWp(state)).toBe(state.totalWp)
  expect(toPvSystem(state, { tiltDeg: 35, azimuthDeg: 180 }).peakPowerWp).toBe(state.totalWp)
  expect(Number.isInteger(state.totalWp)).toBe(true)
  expect(state.totalWp).toBeGreaterThanOrEqual(TOTAL_MIN_WP)
  expect(state.totalWp).toBeLessThanOrEqual(TOTAL_MAX_WP)
  if (state.source === 'panels') expect(state.totalWp).toBe(state.panelCount * state.panelPowerWp)
  expect(panelsShown(state)).toBe(state.source === 'panels')
}

function same(m: Model, r: Real): void {
  expect(r.state).toEqual({ totalWp: m.total, panelCount: m.n, panelPowerWp: m.p, source: m.lastTouched })
  checkInvariants(r.state)
}

class SetTotalCmd implements fc.Command<Model, Real> {
  readonly w: number
  constructor(w: number) {
    this.w = w
  }
  check = () => true
  run(m: Model, r: Real): void {
    r.state = setTotal(r.state, this.w)
    m.total = this.w
    m.lastTouched = 'total'
    same(m, r)
  }
  toString = () => `setTotal(${this.w})`
}

class SetCountCmd implements fc.Command<Model, Real> {
  readonly n: number
  constructor(n: number) {
    this.n = n
  }
  check = () => true
  run(m: Model, r: Real): void {
    r.state = setPanelCount(r.state, this.n)
    m.n = this.n
    m.total = m.n * m.p
    m.lastTouched = 'panels'
    same(m, r)
  }
  toString = () => `setPanelCount(${this.n})`
}

class SetPowerCmd implements fc.Command<Model, Real> {
  readonly p: number
  constructor(p: number) {
    this.p = p
  }
  check = () => true
  run(m: Model, r: Real): void {
    r.state = setPanelPower(r.state, this.p)
    m.p = this.p
    m.total = m.n * m.p
    m.lastTouched = 'panels'
    same(m, r)
  }
  toString = () => `setPanelPower(${this.p})`
}

const commands = [
  fc.integer({ min: TOTAL_MIN_WP, max: TOTAL_MAX_WP }).map((w) => new SetTotalCmd(w)),
  fc.integer({ min: PANEL_COUNT_MIN, max: PANEL_COUNT_MAX }).map((n) => new SetCountCmd(n)),
  fc.integer({ min: PANEL_POWER_MIN_WP / 5, max: PANEL_POWER_MAX_WP / 5 }).map((k) => new SetPowerCmd(k * 5)),
]

describe('systemPower (proprietà, modello)', () => {
  it('dopo ogni comando: motore = totale; se l\'ultimo comando è sui pannelli, totale = n × p', () => {
    fc.assert(
      fc.property(fc.commands(commands, { maxCommands: 40 }), (cmds) => {
        const d = DEFAULT_SYSTEM_POWER
        const model: Model = { total: d.totalWp, n: d.panelCount, p: d.panelPowerWp, lastTouched: d.source }
        const real: Real = { state: d }
        same(model, real)
        fc.modelRun(() => ({ model, real }), cmds)
      }),
      { numRuns: 300 },
    )
  })

})
