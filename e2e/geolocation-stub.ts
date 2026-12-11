import type { Page } from '@playwright/test'

// Finta geolocalizzazione per le prove di «Usa posizione corrente» (#99).
//
// Si installa con `addInitScript` (prima di ogni caricamento) e sostituisce i metodi di
// `Geolocation.prototype`, così conta ogni chiamata anche se la pagina usasse un altro percorso.
// In modalità 'real' inoltra al browser vero (permessi e `setGeolocation` di Playwright).
// Tutto passa da `window.__geo`: le prove lo leggono e lo comandano con `page.evaluate`.
// I callback sono richiamati con una microtask (non con setTimeout): `page.clock` non li ferma.
// Solo coordinate di città.

export type GeoMode =
  | 'real' //        browser vero (permessi del contesto)
  | 'ok' //          risponde subito con `coords`
  | 'denied' //      errore codice 1
  | 'unavailable' // errore codice 2
  | 'timeout' //     errore codice 3
  | 'code9' //       errore con codice sconosciuto
  | 'hang' //        non risponde: i callback restano in `pending` finché la prova li chiama
  | 'twice' //       risponde due volte (callback chiamata due volte)
  | 'throw' //       `getCurrentPosition` lancia un'eccezione
  | 'raw' //         risponde con `raw` così com'è (valori ostili)

export interface GeoCoords {
  latitude: number
  longitude: number
  accuracy: number
}

export interface GeoState {
  calls: { options: unknown }[]
  watch: number
  clearWatch: number
  permissionsQuery: number
  mode: GeoMode
  coords: GeoCoords
  raw: unknown
  pending: number
}

// Il corpo gira nella pagina: niente riferimenti al file della prova.
function init(): void {
  const proto = Geolocation.prototype
  const real = {
    getCurrentPosition: proto.getCurrentPosition,
    watchPosition: proto.watchPosition,
    clearWatch: proto.clearWatch,
  }
  type Cb = (v: unknown) => void
  const g = {
    calls: [] as { options: unknown }[],
    watch: 0,
    clearWatch: 0,
    permissionsQuery: 0,
    mode: 'ok' as string,
    coords: { latitude: 45.46423, longitude: 9.18998, accuracy: 30 },
    raw: undefined as unknown,
    waiting: [] as { ok: Cb; err: Cb }[],
    get pending() {
      return this.waiting.length
    },
  }
  const w = window as unknown as { __geo: typeof g & Record<string, unknown> }
  w.__geo = g as never
  const err = (code: number) => ({
    code,
    message: 'prova',
    PERMISSION_DENIED: 1,
    POSITION_UNAVAILABLE: 2,
    TIMEOUT: 3,
  })
  const position = () => ({ coords: { ...g.coords, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: 0 })
  proto.getCurrentPosition = function (this: Geolocation, ok: PositionCallback, bad?: PositionErrorCallback | null, options?: PositionOptions) {
    g.calls.push({ options: options === undefined ? undefined : JSON.parse(JSON.stringify(options)) })
    const okc = ok as unknown as Cb
    const badc = (bad ?? (() => {})) as unknown as Cb
    switch (g.mode) {
      case 'real':
        return real.getCurrentPosition.call(this, ok, bad, options)
      case 'hang':
        g.waiting.push({ ok: okc, err: badc })
        return
      case 'throw':
        throw new Error('boom')
      case 'raw':
        Promise.resolve().then(() => okc(g.raw))
        return
      case 'twice':
        Promise.resolve().then(() => {
          okc(position())
          okc(position())
          badc(err(1))
        })
        return
      case 'denied':
        Promise.resolve().then(() => badc(err(1)))
        return
      case 'unavailable':
        Promise.resolve().then(() => badc(err(2)))
        return
      case 'timeout':
        Promise.resolve().then(() => badc(err(3)))
        return
      case 'code9':
        Promise.resolve().then(() => badc(err(9)))
        return
      default:
        Promise.resolve().then(() => okc(position()))
    }
  }
  proto.watchPosition = function (this: Geolocation, ...a: Parameters<Geolocation['watchPosition']>) {
    g.watch++
    return g.mode === 'real' ? real.watchPosition.apply(this, a) : 1
  }
  proto.clearWatch = function (this: Geolocation, id: number) {
    g.clearWatch++
    return g.mode === 'real' ? real.clearWatch.call(this, id) : undefined
  }
  const perms = navigator.permissions
  if (perms) {
    const q = perms.query.bind(perms)
    perms.query = (...a: Parameters<Permissions['query']>) => {
      g.permissionsQuery++
      return q(...a)
    }
  }
  // Risposte a mano per le chiamate in sospeso.
  Object.assign(w.__geo, {
    answerOk(i: number, c?: Partial<typeof g.coords>) {
      const p = g.waiting[i]
      p.ok({ coords: { ...g.coords, ...c, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: 0 })
    },
    answerErr(i: number, code: number) {
      g.waiting[i].err(err(code))
    },
  })
}

/** Installa la finta prima di ogni caricamento della pagina. */
export async function installaGeo(page: Page, mode: GeoMode = 'ok'): Promise<void> {
  await page.addInitScript(init)
  if (mode !== 'ok') await page.addInitScript((m) => ((window as never as { __geo: { mode: string } }).__geo.mode = m), mode)
}

export const geo = (page: Page): Promise<GeoState> =>
  page.evaluate(() => {
    const g = (window as never as { __geo: GeoState & { waiting: unknown[] } }).__geo
    return {
      calls: g.calls,
      watch: g.watch,
      clearWatch: g.clearWatch,
      permissionsQuery: g.permissionsQuery,
      mode: g.mode,
      coords: g.coords,
      raw: g.raw,
      pending: g.waiting.length,
    }
  })

export const impostaGeo = (page: Page, patch: { mode?: GeoMode; coords?: Partial<GeoCoords>; raw?: unknown }): Promise<void> =>
  page.evaluate((p) => {
    const g = (window as never as { __geo: { mode: string; coords: object; raw: unknown } }).__geo
    if (p.mode) g.mode = p.mode
    if (p.coords) Object.assign(g.coords, p.coords)
    if ('raw' in p) g.raw = p.raw
  }, patch)

/** Risponde con una posizione alla chiamata in sospeso numero `i`. */
export const rispondiOk = (page: Page, i: number, coords?: Partial<GeoCoords>): Promise<void> =>
  page.evaluate(([n, c]) => (window as never as { __geo: { answerOk(i: number, c?: object): void } }).__geo.answerOk(n as number, c as object), [i, coords] as const)

/** Risponde con un errore alla chiamata in sospeso numero `i`. */
export const rispondiErr = (page: Page, i: number, code: number): Promise<void> =>
  page.evaluate(([n, c]) => (window as never as { __geo: { answerErr(i: number, c: number): void } }).__geo.answerErr(n, c), [i, code] as const)
