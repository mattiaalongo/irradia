/**
 * Potenza dell'impianto nell'interfaccia (issue #98, piano del Technical Leader approvato dal PO il
 * 10/12/2026). Pura: nessun React.
 *
 * L'utente sceglie la potenza totale in kWp oppure, nelle opzioni avanzate, numero e potenza dei
 * pannelli. Vince l'ultimo comando toccato:
 * - cambiando il totale, numero e potenza restano come sono (e non servono al calcolo);
 * - cambiando numero o potenza, il totale diventa numero × potenza.
 * Il totale è sempre in **watt interi** (4,30 kWp = 4300 W): ogni n × p è esatto e il motore riceve
 * proprio quel valore (`peakPowerWp`).
 */
import type { PvSystem } from '../engine/simulate'

/** Potenza totale: 0,1-35 kWp, slider a passi di 0,1 kWp. 35 kWp = 50 pannelli × 700 Wp. */
export const TOTAL_MIN_WP = 100
export const TOTAL_MAX_WP = 35_000
export const TOTAL_STEP_WP = 100

/** Numero di pannelli: gli stessi limiti degli slider di prima della #98. */
export const PANEL_COUNT_MIN = 1
export const PANEL_COUNT_MAX = 50
export const PANEL_COUNT_STEP = 1

/** Potenza di un pannello, Wp: gli stessi limiti degli slider di prima della #98. */
export const PANEL_POWER_MIN_WP = 100
export const PANEL_POWER_MAX_WP = 700
export const PANEL_POWER_STEP_WP = 5

export interface SystemPowerState {
  /** Potenza totale usata dal calcolo, watt interi. */
  totalWp: number
  /** Numero di pannelli (dettaglio facoltativo). */
  panelCount: number
  /** Potenza di un pannello, Wp (dettaglio facoltativo). */
  panelPowerWp: number
  /** Ultimo comando toccato: `'total'` il totale, `'panels'` numero o potenza dei pannelli. */
  source: 'total' | 'panels'
}

/** Stato iniziale: 4,30 kWp (dettaglio 10 × 430 Wp, lo stesso risultato di prima della #98). */
export const DEFAULT_SYSTEM_POWER: SystemPowerState = Object.freeze({
  totalWp: 4300,
  panelCount: 10,
  panelPowerWp: 430,
  source: 'total',
})

function checkInteger(value: number, min: number, max: number, what: string): void {
  if (!(Number.isInteger(value) && value >= min && value <= max)) {
    throw new RangeError(`${what} deve essere un intero in [${min}, ${max}]`)
  }
}

/**
 * Nuovo totale scelto dall'utente (watt interi in [`TOTAL_MIN_WP`, `TOTAL_MAX_WP`], altrimenti
 * `RangeError`): numero e potenza dei pannelli non cambiano.
 */
export function setTotal(state: SystemPowerState, totalWp: number): SystemPowerState {
  checkInteger(totalWp, TOTAL_MIN_WP, TOTAL_MAX_WP, 'La potenza totale in W')
  return { ...state, totalWp, source: 'total' }
}

/** Nuovo numero di pannelli: il totale diventa numero × potenza. */
export function setPanelCount(state: SystemPowerState, panelCount: number): SystemPowerState {
  checkInteger(panelCount, PANEL_COUNT_MIN, PANEL_COUNT_MAX, 'Il numero di pannelli')
  return { ...state, panelCount, totalWp: panelCount * state.panelPowerWp, source: 'panels' }
}

/** Nuova potenza di un pannello: il totale diventa numero × potenza. */
export function setPanelPower(state: SystemPowerState, panelPowerWp: number): SystemPowerState {
  checkInteger(panelPowerWp, PANEL_POWER_MIN_WP, PANEL_POWER_MAX_WP, 'La potenza di un pannello in Wp')
  return { ...state, panelPowerWp, totalWp: state.panelCount * panelPowerWp, source: 'panels' }
}

/** Potenza che riceve il motore: sempre il totale, qualunque sia l'ultimo comando toccato. */
export function peakPowerWp(state: SystemPowerState): number {
  return state.totalWp
}

/** Impianto per il motore: gli altri parametri più la potenza totale. */
export function toPvSystem(state: SystemPowerState, rest: Omit<PvSystem, 'peakPowerWp'>): PvSystem {
  return { ...rest, peakPowerWp: peakPowerWp(state) }
}

/** `true` se il totale viene da numero × potenza: solo allora si mostra «(n × p Wp)». */
export function panelsShown(state: SystemPowerState): boolean {
  return state.source === 'panels'
}
