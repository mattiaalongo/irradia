/**
 * Posizione del dispositivo (issue #99): dalla risposta del browser all'esito per l'interfaccia.
 *
 * Modulo **differito**: `useDeviceLocation.ts` lo importa con `import()` solo al tocco di
 * «Usa posizione corrente», in parallelo alla richiesta di permesso, così i suoi testi non pesano
 * sul JS iniziale (piano del Technical Leader approvato dal PO l'11/12/2026). Qui niente React né
 * DOM: riceve la risposta del browser e restituisce testo, tipo di messaggio e punto.
 *
 * Privacy (requisito di `compliance`): le coordinate grezze non escono da questo modulo in nessuna
 * forma. Il punto restituito è quello **arrotondato** a 4 decimali con `pointFromMap` (lo stesso
 * della mappa: ≈ 11 m, stessa chiave della memoria dei download), e anche il riquadro della mappa
 * si calcola su quel punto.
 */

import { formatNumber } from './format'
import { AREA_RANGES_TEXT, pointFromMap } from './mapArea'

/**
 * Risposta del browser così come arriva a `getCurrentPosition` (tipi strutturali: un
 * `GeolocationPosition` o un `GeolocationPositionError` veri vanno bene):
 * - `null`: nessuna `navigator.geolocation` o contesto non sicuro (nella specifica W3C Geolocation
 *   l'interfaccia è `[SecureContext]`: esiste solo in HTTPS);
 * - `{ code }`: `GeolocationPositionError.code` (W3C Geolocation, interfaccia
 *   GeolocationPositionError: 1 PERMISSION_DENIED, 2 POSITION_UNAVAILABLE, 3 TIMEOUT); qualunque
 *   altro codice vale come «non disponibile»;
 * - `{ coords }`: `GeolocationCoordinates`, di cui servono gradi WGS84 e precisione in metri.
 */
export type DeviceReading =
  | null
  | { code: number }
  | { coords: { latitude: number; longitude: number; accuracy: number } }

/** Esito classificato. `found` contiene solo il punto arrotondato e la precisione dichiarata. */
export type DeviceOutcome =
  | { kind: 'found'; lat: number; lon: number; accuracyM: number }
  | { kind: 'denied' | 'unavailable' | 'timeout' | 'outside' | 'unsupported' }

/**
 * Massima distanza possibile fra due punti della superficie terrestre: metà della circonferenza
 * equatoriale, π × 6.378.137 m (semiasse maggiore dell'ellissoide WGS84, NIMA TR8350.2, tab. 3.1)
 * ≈ 20.037.508 m. Una precisione più grande non descrive nessuna posizione.
 */
export const MAX_MEANINGFUL_ACCURACY_M = Math.PI * 6_378_137

/** Lato minimo del riquadro della mappa, in metri (piano #99: zoom non oltre la scala di una casa). */
export const MIN_MAP_BOUNDS_SIZE_M = 200

/**
 * Classifica la lettura del browser.
 * - Codice 1 → `denied` (comprende anche il blocco della Permissions-Policy e, su Safari, la
 *   localizzazione spenta nel sistema: il browser non li distingue). Codice 3 → `timeout`.
 *   Codice 2 e ogni altro codice → `unavailable`.
 * - Coordinate non finite, o precisione non finita, negativa o maggiore di
 *   `MAX_MEANINGFUL_ACCURACY_M` → `unavailable` (lo standard le vuole finite e la precisione ≥ 0:
 *   una lettura che non lo rispetta non è una posizione).
 * - Altrimenti arrotonda con `pointFromMap` (4 decimali, longitudine riportata in [−180, 180),
 *   controllo dell'area **sul valore arrotondato**, bordi inclusi, come per la mappa) → `found` o
 *   `outside`.
 * Non lancia mai eccezioni.
 */
export function classifyReading(reading: DeviceReading): DeviceOutcome {
  if (reading === null) return { kind: 'unsupported' }
  // Difetto D1 del tester: un polyfill o un'estensione può rispondere con un valore che non è un
  // oggetto (undefined, numero, stringa) o con `coords` non oggetto: `in` e la destrutturazione
  // lancerebbero. Non è una posizione → «non disponibile».
  if (typeof reading !== 'object') return { kind: 'unavailable' }
  if (!('coords' in reading)) {
    return { kind: reading.code === 1 ? 'denied' : reading.code === 3 ? 'timeout' : 'unavailable' }
  }
  if (typeof reading.coords !== 'object' || reading.coords === null) return { kind: 'unavailable' }
  const { latitude, longitude, accuracy } = reading.coords
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return { kind: 'unavailable' }
  if (!(accuracy >= 0 && accuracy <= MAX_MEANINGFUL_ACCURACY_M)) return { kind: 'unavailable' }
  const p = pointFromMap(latitude, longitude)
  return p.ok ? { kind: 'found', lat: p.lat, lon: p.lon, accuracyM: accuracy } : { kind: 'outside' }
}

/**
 * Precisione per l'utente (testo approvato dal PO l'11/12/2026): sotto i 1000 m arrotondata alle
 * decine, con un minimo di 10 m («30 m»); altrimenti in chilometri interi («3 km»). Se
 * l'arrotondamento alle decine arriva a 1000 (da 995 m) si passa ai km: «1 km», mai «1.000 m».
 * Accetta valori in [0, MAX_MEANINGFUL_ACCURACY_M] (garantiti da `classifyReading`).
 */
export function formatAccuracy(accuracyM: number): string {
  const tens = Math.max(10, Math.round(accuracyM / 10) * 10)
  return tens < 1000 ? `${formatNumber(tens)} m` : `${formatNumber(Math.round(accuracyM / 1000))} km`
}

/**
 * Lato del riquadro da mostrare sulla mappa, in metri, da passare a `L.LatLng.toBounds(sizeInMeters)`
 * di Leaflet (che prende il lato, non il raggio): 2 × precisione, cioè il cerchio di incertezza
 * dentro il riquadro, con un minimo di `MIN_MAP_BOUNDS_SIZE_M`. Così una posizione da indirizzo IP
 * (km) non viene mostrata a livello di strada. Lo zoom massimo (17) lo applica la mappa.
 */
export function mapBoundsSizeM(accuracyM: number): number {
  return Math.max(2 * accuracyM, MIN_MAP_BOUNDS_SIZE_M)
}

/** Messaggi approvati parola per parola dal PO l'11/12/2026 (D2). `switch` esaustivo: un `kind` senza testo non compila. */
export function outcomeMessage(outcome: DeviceOutcome): string {
  switch (outcome.kind) {
    case 'found':
      return `Posizione trovata (precisione circa ${formatAccuracy(outcome.accuracyM)}). Se serve, correggila sulla mappa.`
    case 'denied':
      return 'Permesso negato: puoi concederlo nelle impostazioni del browser o del dispositivo.'
    case 'unavailable':
      return 'Il dispositivo non trova la posizione. Riprova o scegli il punto sulla mappa.'
    case 'timeout':
      return 'La posizione non è arrivata in tempo. Riprova o scegli il punto sulla mappa.'
    case 'outside':
      return `Il dispositivo è fuori dall'area coperta ${AREA_RANGES_TEXT}.`
    case 'unsupported':
      return 'Questo browser non fornisce la posizione: scegli il punto sulla mappa.'
  }
}

/** Punto da usare: coordinate arrotondate (4 decimali) e lato del riquadro per la mappa. */
export interface DeviceFix {
  lat: number
  lon: number
  /** Argomento di `L.LatLng.toBounds` (lato in metri), calcolato sul punto arrotondato. */
  boundsSizeM: number
}

/** Ciò che l'interfaccia mostra dopo la risposta del browser. */
export interface DeviceResult {
  text: string
  /** Vero per tutti gli esiti tranne `found` (stile d'errore). */
  error: boolean
  /** Solo per `found`. */
  fix: DeviceFix | null
}

/**
 * Lettura del browser → testo, tipo di messaggio e punto arrotondato. Non lancia mai eccezioni:
 * oltre ai controlli di `classifyReading`, qualunque eccezione imprevista (es. un getter di un
 * polyfill che lancia) vale «non disponibile». Rete di sicurezza qui e non in `useDeviceLocation.ts`:
 * costa zero byte nel JS iniziale, e lì l'unico ramo d'errore dice «Funzione non caricata», che
 * sarebbe un messaggio sbagliato.
 */
export function describeReading(reading: DeviceReading): DeviceResult {
  let outcome: DeviceOutcome
  try {
    outcome = classifyReading(reading)
  } catch {
    outcome = { kind: 'unavailable' }
  }
  const text = outcomeMessage(outcome)
  return outcome.kind === 'found'
    ? { text, error: false, fix: { lat: outcome.lat, lon: outcome.lon, boundsSizeM: mapBoundsSizeM(outcome.accuracyM) } }
    : { text, error: true, fix: null }
}
