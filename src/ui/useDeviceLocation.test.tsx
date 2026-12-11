import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import * as geolocationModule from './geolocation'
import {
  createDeviceLocator,
  DEVICE_LOCATION_BUTTON,
  DEVICE_LOCATION_HINT,
  DEVICE_LOCATION_NOT_LOADED,
  DEVICE_LOCATION_SEARCHING,
  GEOLOCATION_OPTIONS,
  useDeviceLocation,
  type DeviceLocationEnv,
  type DeviceLocationState,
} from './useDeviceLocation'

/** `navigator.geolocation` finta: registra le chiamate e lascia rispondere il test. */
function fakeGeolocation() {
  const calls: { ok: PositionCallback; fail: PositionErrorCallback | null | undefined; options?: PositionOptions }[] = []
  const geo = {
    getCurrentPosition: vi.fn((ok: PositionCallback, fail?: PositionErrorCallback | null, options?: PositionOptions) => {
      calls.push({ ok, fail, options })
    }),
    watchPosition: vi.fn(),
    clearWatch: vi.fn(),
  }
  const position = (i: number, latitude: number, longitude: number, accuracy = 30) =>
    calls[i].ok({ coords: { latitude, longitude, accuracy } } as GeolocationPosition)
  const error = (i: number, code: number) => calls[i].fail!({ code } as GeolocationPositionError)
  return { geo, calls, position, error }
}

/** Ambiente finto: modulo differito vero (o che fallisce) e geolocalizzazione finta. */
function setup(opts: { supported?: boolean; loadFails?: boolean } = {}) {
  const g = fakeGeolocation()
  const load = vi.fn(() => (opts.loadFails ? Promise.reject(new Error('chunk')) : Promise.resolve(geolocationModule)))
  const env: DeviceLocationEnv = { geolocation: () => (opts.supported === false ? undefined : g.geo), load }
  let current: DeviceLocationState = { searching: false, text: DEVICE_LOCATION_HINT, error: false, fix: null }
  const changes = vi.fn((s: DeviceLocationState) => void (current = s))
  const locator = createDeviceLocator(env, changes)
  const found = vi.fn()
  locator.setOnFound(found)
  return { ...g, load, locator, found, changes, state: () => current }
}

// Lascia completare le promesse già risolte (import finto, Promise.all, then).
const flush = () => new Promise((r) => setTimeout(r, 0))

describe('createDeviceLocator', () => {
  it('a riposo: testo approvato, nessuna richiesta né caricamento finché non si tocca', () => {
    const t = setup()
    expect(t.state()).toEqual({
      searching: false,
      text: 'Il browser può chiederti il permesso. Irradia non salva la posizione.',
      error: false,
      fix: null,
    })
    expect(t.geo.getCurrentPosition).not.toHaveBeenCalled()
    expect(t.load).not.toHaveBeenCalled()
  })

  it('tocco: una richiesta con le opzioni esatte (criterio 2) e il modulo caricato in parallelo', () => {
    const t = setup()
    t.locator.request()
    expect(t.geo.getCurrentPosition).toHaveBeenCalledTimes(1)
    expect(t.calls[0].options).toEqual({ enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 })
    expect(Object.keys(t.calls[0].options!).sort()).toEqual(['enableHighAccuracy', 'maximumAge', 'timeout'])
    expect(t.load).toHaveBeenCalledTimes(1)
    expect(t.state()).toEqual({
      searching: true,
      text: 'Cerco la posizione del dispositivo…',
      error: false,
      fix: null,
    })
    expect(t.geo.watchPosition).not.toHaveBeenCalled()
  })

  it('doppio tocco durante la ricerca: una sola chiamata', () => {
    const t = setup()
    t.locator.request()
    t.locator.request()
    t.locator.request()
    expect(t.geo.getCurrentPosition).toHaveBeenCalledTimes(1)
    expect(t.load).toHaveBeenCalledTimes(1)
  })

  it('trovata (Milano): punto arrotondato a onFound e nello stato, testo approvato', async () => {
    const t = setup()
    t.locator.request()
    t.position(0, 45.46423, 9.18998, 25)
    await flush()
    expect(t.found).toHaveBeenCalledTimes(1)
    expect(t.found).toHaveBeenCalledWith(45.4642, 9.19)
    expect(t.state()).toEqual({
      searching: false,
      text: 'Posizione trovata (precisione circa 30 m). Se serve, correggila sulla mappa.',
      error: false,
      fix: { lat: 45.4642, lon: 9.19, boundsSizeM: 200 },
    })
  })

  it.each([
    [1, 'Permesso negato: puoi concederlo nelle impostazioni del browser o del dispositivo.'],
    [2, 'Il dispositivo non trova la posizione. Riprova o scegli il punto sulla mappa.'],
    [3, 'La posizione non è arrivata in tempo. Riprova o scegli il punto sulla mappa.'],
  ])('errore %i: messaggio d\'errore, posizione non cambiata', async (code, text) => {
    const t = setup()
    t.locator.request()
    t.error(0, code)
    await flush()
    expect(t.found).not.toHaveBeenCalled()
    expect(t.state()).toEqual({ searching: false, text, error: true, fix: null })
  })

  it('fuori area (Il Cairo): messaggio d\'errore, onFound non chiamata', async () => {
    const t = setup()
    t.locator.request()
    t.position(0, 30.04, 31.24)
    await flush()
    expect(t.found).not.toHaveBeenCalled()
    expect(t.state().text).toBe(
      'Il dispositivo è fuori dall\'area coperta (latitudine 34-72°, longitudine −25-45°).',
    )
    expect(t.state().error).toBe(true)
  })

  it('browser senza geolocalizzazione o contesto non sicuro: messaggio, nessuna chiamata', async () => {
    const t = setup({ supported: false })
    t.locator.request()
    await flush()
    expect(t.geo.getCurrentPosition).not.toHaveBeenCalled()
    expect(t.state()).toEqual({
      searching: false,
      text: 'Questo browser non fornisce la posizione: scegli il punto sulla mappa.',
      error: true,
      fix: null,
    })
  })

  it('modulo differito non caricato: messaggio dedicato, la risposta tardiva è ignorata', async () => {
    const t = setup({ loadFails: true })
    t.locator.request()
    await flush()
    expect(t.state()).toEqual({
      searching: false,
      text: 'Funzione non caricata: ricarica la pagina; i parametri tornano ai valori iniziali.',
      error: true,
      fix: null,
    })
    t.position(0, 45.46423, 9.18998)
    await flush()
    expect(t.found).not.toHaveBeenCalled()
  })

  it('getCurrentPosition che lancia: «non disponibile», mai eccezioni fuori', async () => {
    const t = setup()
    t.geo.getCurrentPosition.mockImplementationOnce(() => {
      throw new Error('boom')
    })
    expect(() => t.locator.request()).not.toThrow()
    await flush()
    expect(t.state().text).toBe(
      'Il dispositivo non trova la posizione. Riprova o scegli il punto sulla mappa.',
    )
  })

  it('cambio di posizione da campi o mappa durante la ricerca: fine ricerca, esito tardivo ignorato (criterio 5)', async () => {
    const t = setup()
    t.locator.request()
    t.locator.cancel()
    expect(t.state()).toEqual({ searching: false, text: DEVICE_LOCATION_HINT, error: false, fix: null })
    t.position(0, 45.46423, 9.18998)
    await flush()
    expect(t.found).not.toHaveBeenCalled()
    expect(t.state().text).toBe(DEVICE_LOCATION_HINT)
  })

  it('una richiesta più nuova vince su un esito più vecchio', async () => {
    const t = setup()
    t.locator.request()
    t.locator.cancel()
    t.locator.request()
    expect(t.geo.getCurrentPosition).toHaveBeenCalledTimes(2)
    t.position(1, 41.9028, 12.4964) // nuova: Roma
    t.position(0, 45.46423, 9.18998) // vecchia, arrivata dopo: Milano
    await flush()
    expect(t.found).toHaveBeenCalledTimes(1)
    expect(t.found).toHaveBeenCalledWith(41.9028, 12.4964)
    expect(t.state().fix).toMatchObject({ lat: 41.9028, lon: 12.4964 })
  })

  it('dopo un esito il messaggio resta finché la posizione non cambia; poi torna il testo a riposo', async () => {
    const t = setup()
    t.locator.request()
    t.position(0, 45.46423, 9.18998)
    await flush()
    expect(t.state().fix).not.toBeNull()
    t.locator.cancel()
    expect(t.state()).toEqual({ searching: false, text: DEVICE_LOCATION_HINT, error: false, fix: null })
  })

  it('un nuovo tocco dopo un esito è accettato (maximumAge lo rende immediato nel browser)', async () => {
    const t = setup()
    t.locator.request()
    t.error(0, 3)
    await flush()
    t.locator.request()
    expect(t.geo.getCurrentPosition).toHaveBeenCalledTimes(2)
    expect(t.state().searching).toBe(true)
  })

  it('notifica solo i cambiamenti di stato', () => {
    const t = setup()
    t.locator.cancel() // già a riposo: nessuna notifica
    expect(t.changes).not.toHaveBeenCalled()
    t.locator.request()
    t.locator.request() // ignorato
    expect(t.changes).toHaveBeenCalledTimes(1)
  })

  it('posizione vera del browser (campi come getter del prototipo) letta correttamente', async () => {
    const t = setup()
    class Coords {
      get latitude() { return 41.90284 }
      get longitude() { return 12.49636 }
      get accuracy() { return 1500 }
    }
    class Position {
      get coords() { return new Coords() }
    }
    t.locator.request()
    t.calls[0].ok(new Position() as unknown as GeolocationPosition)
    await flush()
    expect(t.found).toHaveBeenCalledWith(41.9028, 12.4964)
    expect(t.state().text).toBe('Posizione trovata (precisione circa 2 km). Se serve, correggila sulla mappa.')
    expect(t.state().fix).toEqual({ lat: 41.9028, lon: 12.4964, boundsSizeM: 3000 })
  })
})

describe('costanti', () => {
  it('testi del JS iniziale approvati (D2)', () => {
    expect(DEVICE_LOCATION_BUTTON).toBe('Usa posizione corrente')
    expect(DEVICE_LOCATION_HINT).toBe('Il browser può chiederti il permesso. Irradia non salva la posizione.')
    expect(DEVICE_LOCATION_SEARCHING).toBe('Cerco la posizione del dispositivo…')
    expect(DEVICE_LOCATION_NOT_LOADED).toBe(
      'Funzione non caricata: ricarica la pagina; i parametri tornano ai valori iniziali.',
    )
  })

  it('opzioni esatte', () => {
    expect(GEOLOCATION_OPTIONS).toEqual({ enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 })
  })
})

describe('useDeviceLocation', () => {
  it('primo rendering: testo a riposo, nessuna chiamata al browser', () => {
    const g = fakeGeolocation()
    const load = vi.fn(() => Promise.resolve(geolocationModule))
    function Probe() {
      const d = useDeviceLocation(() => {}, { geolocation: () => g.geo, load })
      return <p data-searching={String(d.searching)} data-error={String(d.error)}>{d.text}</p>
    }
    expect(renderToStaticMarkup(<Probe />)).toBe(
      '<p data-searching="false" data-error="false">Il browser può chiederti il permesso. Irradia non salva la posizione.</p>',
    )
    expect(g.geo.getCurrentPosition).not.toHaveBeenCalled()
    expect(load).not.toHaveBeenCalled()
  })
})
