/**
 * Lettura e controllo dei numeri digitati dall'utente.
 */

import { formatNumber } from './format'

/** Converte il testo di un campo in numero, accettando la virgola decimale. `null` se non è un numero. */
export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t)) return null
  return Number(t)
}

/**
 * Cifre decimali significative scritte nel testo (gli zeri finali non contano: «4,300» ne ha 1).
 * Da chiamare solo su un testo che `parseDecimal` accetta.
 */
function writtenDecimals(text: string): number {
  const t = text.trim().replace(',', '.')
  const dot = t.indexOf('.')
  return dot < 0 ? 0 : t.slice(dot + 1).replace(/0+$/, '').length
}

/** Numero più corto di cifre decimali (al massimo 6) con cui `x` si scrive esattamente. */
function shortestDecimals(x: number): number {
  for (let d = 0; d < 6; d++) if (Number(x.toFixed(d)) === x) return d
  return 6
}

/** Messaggio per un testo con troppe cifre decimali: per 3 è «Usa al massimo 3 cifre decimali». */
export function tooManyDecimalsMessage(maxDecimals: number): string {
  return maxDecimals === 1 ? 'Usa al massimo 1 cifra decimale' : `Usa al massimo ${maxDecimals} cifre decimali`
}

/**
 * Testo dell'errore per un valore digitato, oppure `null` se è accettabile.
 * `maxDecimals` (facoltativo, issue #98): numero massimo di cifre decimali significative.
 * Ordine dei controlli: numero, intervallo, intero, cifre decimali.
 * Gli estremi nel messaggio si scrivono con i decimali che servono (0,1 resta «0,1», 90 resta «90»).
 */
export function validationMessage(
  text: string,
  min: number,
  max: number,
  integer: boolean,
  maxDecimals?: number,
): string | null {
  const n = parseDecimal(text)
  if (n === null) return 'Inserisci un numero'
  if (n < min || n > max) {
    return `Il valore deve essere tra ${formatNumber(min, shortestDecimals(min))} e ${formatNumber(max, shortestDecimals(max))}`
  }
  if (integer && !Number.isInteger(n)) return 'Inserisci un numero intero'
  if (maxDecimals !== undefined && writtenDecimals(text) > maxDecimals) return tooManyDecimalsMessage(maxDecimals)
  return null
}

/** Cifre decimali ammesse nel campo della potenza totale in kWp: 1 W di risoluzione (issue #98). */
export const KWP_MAX_DECIMALS = 3

/**
 * Testo in kWp («4,3», «3,045») → watt interi (4300, 3045), oppure `null` se non è un numero o ha
 * più di `KWP_MAX_DECIMALS` cifre decimali significative. Con al massimo 3 decimali `x · 1000` dista
 * dall'intero giusto solo per l'arrotondamento dei double, che `Math.round` toglie (provato in modo
 * esaustivo su 100-35 000 W in `systemPower.test.ts`). L'intervallo lo controlla `validationMessage`.
 */
export function parseKwpAsWp(text: string): number | null {
  const n = parseDecimal(text)
  if (n === null || writtenDecimals(text) > KWP_MAX_DECIMALS) return null
  return Math.round(n * 1000)
}
