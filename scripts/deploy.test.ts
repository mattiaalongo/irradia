import { describe, expect, it } from 'vitest'
import { wranglerArgs } from './deploy.ts'

describe('wranglerArgs', () => {
  it('senza variabile passa il predefinito OSM come costante del Worker', () => {
    expect(wranglerArgs({}, [])).toEqual(['deploy', '--define', '__TILE_URL__:"https://tile.openstreetmap.org/{z}/{x}/{y}.png"'])
  })

  it('con la variabile passa lo stesso valore usato dalla build (JSON, senza shell)', () => {
    const url = 'https://tiles.example.invalid/{z}/{x}/{y}.png'
    expect(wranglerArgs({ VITE_TILE_URL: url }, ['--dry-run'])).toEqual(['deploy', '--define', `__TILE_URL__:${JSON.stringify(url)}`, '--dry-run'])
  })

  it('un valore non valido ferma la pubblicazione prima di chiamare wrangler', () => {
    expect(() => wranglerArgs({ VITE_TILE_URL: 'http://tiles.example.invalid/{z}/{x}/{y}.png' }, [])).toThrow(RangeError)
  })

  it('non legge né inoltra altre variabili (credenziali comprese)', () => {
    const args = wranglerArgs({ CLOUDFLARE_API_TOKEN: 'valore-di-prova', SITE_PASSWORD: 'valore-di-prova' }, [])
    expect(args.join(' ')).not.toContain('valore-di-prova')
  })
})
