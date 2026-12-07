import { describe, expect, it } from 'vitest'
import { TILE_URL_TEMPLATE, tileOrigin } from './tiles'

describe('tessere della mappa', () => {
  it('indirizzo OSM standard senza sottodomini (Tile Usage Policy)', () => {
    expect(TILE_URL_TEMPLATE).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png')
  })

  it('tileOrigin: origine per la CSP', () => {
    expect(tileOrigin()).toBe('https://tile.openstreetmap.org')
    expect(tileOrigin('https://tiles.example.invalid:8443/a/{z}/{x}/{y}.png')).toBe('https://tiles.example.invalid:8443')
  })

  it('tileOrigin rifiuta indirizzi non https, relativi o con credenziali', () => {
    for (const bad of ['http://tile.openstreetmap.org/{z}/{x}/{y}.png', '/tiles/{z}/{x}/{y}.png', '', 'https://u:p@tiles.invalid/{z}', 'data:image/png,']) {
      expect(() => tileOrigin(bad), bad).toThrow(RangeError)
    }
  })
})
