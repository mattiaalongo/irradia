import { describe, expect, it } from 'vitest'
import { DEFAULT_TILE_URL_TEMPLATE, resolveTileUrl, tileOrigin } from './tiles'

describe('tessere della mappa', () => {
  it('indirizzo OSM standard senza sottodomini (Tile Usage Policy)', () => {
    expect(DEFAULT_TILE_URL_TEMPLATE).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png')
  })

  it('tileOrigin: origine per la CSP', () => {
    expect(tileOrigin(DEFAULT_TILE_URL_TEMPLATE)).toBe('https://tile.openstreetmap.org')
    expect(tileOrigin('https://tiles.example.invalid:8443/a/{z}/{x}/{y}.png')).toBe('https://tiles.example.invalid:8443')
  })

  it('tileOrigin rifiuta indirizzi non https, relativi o con credenziali', () => {
    for (const bad of ['http://tile.openstreetmap.org/{z}/{x}/{y}.png', '/tiles/{z}/{x}/{y}.png', '', 'https://u:p@tiles.invalid/{z}', 'data:image/png,']) {
      expect(() => tileOrigin(bad), bad).toThrow(RangeError)
    }
  })

  describe('resolveTileUrl (variabile di build VITE_TILE_URL)', () => {
    it('assente o vuota: predefinito OSM', () => {
      expect(resolveTileUrl(undefined)).toBe(DEFAULT_TILE_URL_TEMPLATE)
      expect(resolveTileUrl('')).toBe(DEFAULT_TILE_URL_TEMPLATE)
    })

    it('accetta un indirizzo https con i tre segnaposto', () => {
      const url = 'https://tiles.example.invalid:8443/a/{z}/{x}/{y}.png?k=1'
      expect(resolveTileUrl(url)).toBe(url)
    })

    it('rifiuta i valori non validi (la build deve fallire, non il sito)', () => {
      const bad = [
        'http://tiles.example.invalid/{z}/{x}/{y}.png', // non https
        'tiles.example.invalid/{z}/{x}/{y}.png', // non assoluto
        'https://tiles.example.invalid/{z}/{x}.png', // manca {y}
        'https://tiles.example.invalid/{x}/{y}.png', // manca {z}
        'https://u:p@tiles.example.invalid/{z}/{x}/{y}.png', // credenziali
        ' https://tiles.example.invalid/{z}/{x}/{y}.png', // spazio iniziale
        'https://tiles.example.invalid/{z}/{x}/{y}.png; script-src *', // inietterebbe nella CSP
        'https://tiles.example.invalid/{z}/{x}/{y}.png,x',
        'https://*.example.invalid/{z}/{x}/{y}.png', // jolly nel nome del server
        'https://tiles.example.invalid/{z}/{x}/{y}.png"',
        'data:image/png,{z}{x}{y}',
      ]
      for (const value of bad) expect(() => resolveTileUrl(value), value).toThrow(RangeError)
    })
  })
})
