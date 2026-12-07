import { describe, expect, it } from 'vitest'
import { OSM_TILE_URL } from './config'
import { TILE_URL_TEMPLATE } from '../shared/tiles'

describe('config', () => {
  it('la mappa usa l\'indirizzo delle tessere di shared/tiles.ts (lo stesso della CSP del Worker)', () => {
    expect(OSM_TILE_URL).toBe(TILE_URL_TEMPLATE)
  })
})
