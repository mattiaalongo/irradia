import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Mappa e CSP del Worker leggono lo stesso indirizzo delle tessere (D7, issue #77): con una
 * variabile di build diversa dal predefinito, l'origine permessa da `img-src` coincide con quella
 * che Leaflet userà. In produzione la costante `__TILE_URL__` arriva a entrambe dalla stessa
 * variabile `VITE_TILE_URL` (`vite.config.ts` per l'interfaccia, `scripts/deploy.ts` per il Worker);
 * qui la si imposta a mano e si ricaricano i moduli.
 */
const CUSTOM = 'https://tiles.example.invalid:8443/{z}/{x}/{y}.png'

describe('indirizzo delle tessere: interfaccia e CSP', () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  async function load() {
    const { OSM_TILE_URL } = await import('../ui/config')
    const { CONTENT_SECURITY_POLICY } = await import('../server/worker')
    return { OSM_TILE_URL, CONTENT_SECURITY_POLICY }
  }

  it('senza variabile: tessere OSM nella mappa e nella CSP', async () => {
    vi.stubGlobal('__TILE_URL__', undefined)
    const { OSM_TILE_URL, CONTENT_SECURITY_POLICY } = await load()
    expect(OSM_TILE_URL).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png')
    expect(CONTENT_SECURITY_POLICY).toContain("img-src 'self' data: https://tile.openstreetmap.org;")
  })

  it('con la variabile: stessa origine nella mappa e nella CSP, e nessuna traccia di OSM', async () => {
    vi.stubGlobal('__TILE_URL__', CUSTOM)
    const { OSM_TILE_URL, CONTENT_SECURITY_POLICY } = await load()
    expect(OSM_TILE_URL).toBe(CUSTOM)
    const origin = new URL(OSM_TILE_URL).origin
    expect(CONTENT_SECURITY_POLICY).toContain(`img-src 'self' data: ${origin};`)
    expect(CONTENT_SECURITY_POLICY).not.toContain('openstreetmap')
  })

  it('un valore non valido fa fallire il caricamento (non produce una CSP più larga)', async () => {
    vi.stubGlobal('__TILE_URL__', 'http://tiles.example.invalid/{z}/{x}/{y}.png')
    await expect(load()).rejects.toThrow(RangeError)
  })
})
