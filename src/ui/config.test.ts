import { describe, expect, it } from 'vitest'
import { OSM_ATTRIBUTION, OSM_FIXTHEMAP_LABEL, OSM_FIXTHEMAP_URL, OSM_TILE_URL } from './config'
import { TILE_URL_TEMPLATE } from '../shared/tiles'

describe('config', () => {
  it('la mappa usa l\'indirizzo delle tessere di shared/tiles.ts (lo stesso della CSP del Worker)', () => {
    expect(OSM_TILE_URL).toBe(TILE_URL_TEMPLATE)
  })

  it('attribuzione: © OpenStreetMap contributors e link per segnalare errori (D19)', () => {
    expect(OSM_ATTRIBUTION).toContain('&copy; <a href="https://www.openstreetmap.org/copyright"')
    expect(OSM_ATTRIBUTION).toContain('>OpenStreetMap</a> contributors')
    expect(OSM_FIXTHEMAP_URL).toBe('https://www.openstreetmap.org/fixthemap')
    expect(OSM_FIXTHEMAP_LABEL).toBe('Segnala un errore nella mappa')
    expect(OSM_ATTRIBUTION).toContain(` &middot; <a href="${OSM_FIXTHEMAP_URL}" target="_blank" rel="noopener">${OSM_FIXTHEMAP_LABEL}</a>`)
  })
})
