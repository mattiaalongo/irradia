/**
 * «Usa posizione corrente» (issue #99, piano del Technical Leader e testi approvati dal PO
 * l'11/12/2026): una sola richiesta della posizione del dispositivo, solo al tocco del pulsante.
 *
 * Questo file sta nel JS iniziale e contiene il minimo: i tre testi che servono prima che il modulo
 * differito sia arrivato (a riposo, ricerca, modulo non caricato), le opzioni della richiesta e la
 * logica di «vince l'ultima azione». Classificazione e messaggi stanno in `geolocation.ts`, caricato
 * con `import()` al tocco **in parallelo** alla richiesta di permesso (nessuna attesa in più nei fatti).
 *
 * Regole:
 * - mai `watchPosition` (tracciamento continuo: batteria e privacy) né `navigator.permissions.query`
 *   (niente tocca la geolocalizzazione prima del tocco);
 * - `getCurrentPosition` non si può annullare: un **contatore di generazione** fa sì che un esito
 *   valga solo se nel frattempo non c'è stata un'altra richiesta né un cambio di posizione da campi
 *   o mappa (`cancel`);
 * - durante la ricerca un altro tocco è ignorato (una sola chiamata);
 * - le coordinate grezze arrivano solo al modulo differito, che restituisce il punto arrotondato a
 *   4 decimali; questo file non le legge e non le conserva.
 * - Nulla viene salvato sul dispositivo (`src/test/noDeviceWrites.test.ts`).
 */

import { useEffect, useState } from 'react'
import type { DeviceFix, DeviceReading, DeviceResult } from './geolocation'

export type { DeviceFix } from './geolocation'

/** Testo del pulsante (invariato durante la ricerca). */
export const DEVICE_LOCATION_BUTTON = 'Usa posizione corrente'
/** Riga di stato a riposo: occupa lo spazio riservato e informa nel punto della raccolta. */
export const DEVICE_LOCATION_HINT = 'Il browser può chiederti il permesso. Irradia non salva la posizione.'
/** Riga di stato durante la ricerca. */
export const DEVICE_LOCATION_SEARCHING = 'Cerco la posizione del dispositivo…'
/** Il modulo differito non è arrivato (rete persa fra apertura e tocco): qui perché non può stare in quel modulo. */
export const DEVICE_LOCATION_NOT_LOADED =
  'Funzione non caricata: ricarica la pagina; i parametri tornano ai valori iniziali.'

/**
 * Opzioni di `getCurrentPosition` (W3C Geolocation, dizionario PositionOptions; motivi nel piano #99):
 * - `enableHighAccuracy: false`: la griglia dei dati di radiazione di PVGIS è di alcuni km e quella
 *   dell'orizzonte ~90 m, il GPS non migliora la stima; Wi-Fi e celle rispondono in 1-3 s anche al
 *   chiuso e consumano meno;
 * - `timeout: 15000` ms: il tempo della richiesta di permesso non è contato (specifica W3C), copre
 *   solo la localizzazione;
 * - `maximumAge: 60000` ms: un secondo tocco entro un minuto risponde subito; una casa non si sposta.
 */
export const GEOLOCATION_OPTIONS: PositionOptions = { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 }

/** Stato per l'interfaccia. */
export interface DeviceLocationState {
  /** Vero dalla richiesta alla risposta: il pulsante va reso `aria-disabled="true"`. */
  searching: boolean
  /** Testo della riga di stato (`role="status"`), mai vuoto. */
  text: string
  /** Vero se `text` è un errore (stile d'errore); falso per riposo, ricerca e posizione trovata. */
  error: boolean
  /**
   * Posizione del dispositivo applicata, finché è ancora la posizione corrente: punto arrotondato a
   * 4 decimali e lato del riquadro per la mappa (`L.latLng(lat, lon).toBounds(boundsSizeM)`, poi
   * `fitBounds(…, { maxZoom: 17 })`). Torna `null` con `cancel` o con una nuova richiesta.
   */
  fix: DeviceFix | null
}

const IDLE: DeviceLocationState = { searching: false, text: DEVICE_LOCATION_HINT, error: false, fix: null }

/** Ciò che serve del browser: sostituibile nei test. */
export interface DeviceLocationEnv {
  /** La geolocalizzazione, oppure `undefined` se manca o se il contesto non è sicuro. */
  geolocation(): Pick<Geolocation, 'getCurrentPosition'> | undefined
  /** Carica il modulo differito. */
  load(): Promise<{ describeReading(reading: DeviceReading): DeviceResult }>
}

/** Browser vero. Letto solo al tocco (mai all'apertura né durante il rendering). */
export const browserDeviceLocationEnv: DeviceLocationEnv = {
  geolocation: () => (globalThis.isSecureContext ? globalThis.navigator?.geolocation : undefined),
  load: () => import('./geolocation'),
}

export interface DeviceLocator {
  /** Tocco del pulsante. Ignorato se una ricerca è già in corso. */
  request(): void
  /**
   * Da chiamare quando la posizione cambia da campi o mappa (non da `onFound`): termina la ricerca
   * (un esito tardivo sarà ignorato) e riporta la riga di stato al testo a riposo.
   */
  cancel(): void
  /** Funzione chiamata con il punto arrotondato quando la posizione è trovata ed è ancora valida. */
  setOnFound(onFound: (lat: number, lon: number) => void): void
}

/**
 * Logica senza React: `update` riceve ogni nuovo stato (a riposo è `IDLE`, già noto al chiamante).
 * `getCurrentPosition` riceve le funzioni di risposta così come sono: la posizione o l'errore del
 * browser arrivano intatti al modulo differito, unico posto che legge le coordinate.
 */
export function createDeviceLocator(env: DeviceLocationEnv, update: (state: DeviceLocationState) => void): DeviceLocator {
  let searching = false
  // Aumenta a ogni richiesta e a ogni annullamento: un esito vale solo se il numero è ancora il suo.
  let generation = 0
  let onFound: (lat: number, lon: number) => void = () => {}
  let shown = IDLE

  const set = (state: DeviceLocationState) => {
    searching = state.searching
    if (state !== shown) update((shown = state))
  }

  return {
    request() {
      if (searching) return
      const mine = ++generation
      set({ searching: true, text: DEVICE_LOCATION_SEARCHING, error: false, fix: null })
      const reading = new Promise<DeviceReading>((resolve) => {
        const geolocation = env.geolocation()
        if (!geolocation) return resolve(null)
        try {
          geolocation.getCurrentPosition(resolve, resolve, GEOLOCATION_OPTIONS)
        } catch {
          // Un'eccezione sincrona (mai vista nei browser) vale «non disponibile», come un codice ignoto.
          resolve({ code: 0 })
        }
      })
      // Modulo e posizione in parallelo; se il modulo non arriva, il messaggio dedicato.
      Promise.all([env.load(), reading])
        .then(
          ([module, r]) => module.describeReading(r),
          (): DeviceResult => ({ text: DEVICE_LOCATION_NOT_LOADED, error: true, fix: null }),
        )
        .then((result) => {
          if (mine !== generation) return
          set({ searching: false, ...result })
          if (result.fix) onFound(result.fix.lat, result.fix.lon)
        })
    },
    cancel() {
      generation++
      set(IDLE)
    },
    setOnFound(fn) {
      onFound = fn
    },
  }
}

/** Interfaccia del hook per i componenti. */
export interface DeviceLocation extends DeviceLocationState {
  request: () => void
  cancel: () => void
}

/**
 * Hook per l'interfaccia. `onFound(lat, lon)` riceve il punto già arrotondato e nell'area: va
 * applicato come un clic sulla mappa (stessa attesa di 0,8 s e stessa memoria dei download).
 * `request` e `cancel` sono stabili fra un rendering e l'altro.
 */
export function useDeviceLocation(
  onFound: (lat: number, lon: number) => void,
  env: DeviceLocationEnv = browserDeviceLocationEnv,
): DeviceLocation {
  const [state, setState] = useState(IDLE)
  const [locator] = useState(() => createDeviceLocator(env, setState))
  useEffect(() => locator.setOnFound(onFound), [locator, onFound])
  // Nessun annullamento allo smontaggio: `App` non si smonta mai, e un esito tardivo chiamerebbe solo
  // funzioni di stato di un componente smontato (ignorate da React). Risparmia byte nel JS iniziale.
  return { ...state, request: locator.request, cancel: locator.cancel }
}
