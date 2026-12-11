/**
 * Formattazione dei valori per l'utente (italiano).
 */

export const MONTH_NAMES = [
  'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
  'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre',
] as const

export const MONTH_ABBR = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'] as const

/**
 * Numero in formato italiano (separatore delle migliaia "." e decimale ",").
 * `useGrouping: 'always'`: per default l'italiano non separa i numeri di 4 cifre
 * ("6498" ma "11.077"); qui si separano sempre, per coerenza tra valori vicini.
 */
export function formatNumber(x: number, decimals = 0): string {
  return x.toLocaleString('it-IT', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: 'always',
  })
}

/**
 * Potenza in kWp a partire dai watt interi, per l'utente (issue #98): «4,30», «3,045», «35,00»,
 * «0,10». Due decimali, oppure tre se il terzo non è zero (3,045 kWp = 7 × 435 Wp). Aritmetica
 * intera, senza passare da un double in kWp: nessun arrotondamento può cambiare una cifra.
 * Accetta solo interi ≥ 0 sicuri (`Number.isSafeInteger`), altrimenti `RangeError`.
 */
export function formatKwp(w: number): string {
  if (!(Number.isSafeInteger(w) && w >= 0)) throw new RangeError('La potenza deve essere un intero di watt ≥ 0')
  const thousandths = String(w % 1000).padStart(3, '0')
  const decimals = thousandths.endsWith('0') ? thousandths.slice(0, 2) : thousandths
  return `${formatNumber((w - (w % 1000)) / 1000)},${decimals}`
}

const CARDINALS = ['Nord', 'Nord-Est', 'Est', 'Sud-Est', 'Sud', 'Sud-Ovest', 'Ovest', 'Nord-Ovest'] as const

/**
 * Punto cardinale più vicino a un azimut (gradi da Nord in senso orario, convenzione del motore).
 * Settori di 45° centrati sulle direzioni: es. 158-202° → "Sud".
 */
export function cardinalDirection(azimuthDeg: number): string {
  const normalized = ((azimuthDeg % 360) + 360) % 360
  return CARDINALS[Math.round(normalized / 45) % 8]
}
