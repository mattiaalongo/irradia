import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { checkWranglerConfig, parseJsonc } from './wrangler-config.ts'

const text = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8')
const real = parseJsonc(text) as Record<string, unknown>

// Configurazione modificabile a mano nei casi: `any` voluto, sono prove che rovinano il file.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>

/** Copia profonda della configurazione vera, modificata da `change`. */
function mutated(change: (config: Loose) => void): unknown {
  const copy = structuredClone(real) as Loose
  change(copy)
  return copy
}

describe('parseJsonc', () => {
  it('toglie commenti e virgole finali', () => {
    expect(parseJsonc('{ // riga\n "a": 1, /* blocco */ "b": [1, 2,], }')).toEqual({ a: 1, b: [1, 2] })
  })

  it('non tocca // e virgole dentro le stringhe', () => {
    expect(parseJsonc('{ "u": "https://x.invalid/a,]", "v": "a\\"//b" }')).toEqual({ u: 'https://x.invalid/a,]', v: 'a"//b' })
  })

  it('rifiuta testo non valido o commento non chiuso', () => {
    expect(() => parseJsonc('{ "a": }')).toThrow(SyntaxError)
    expect(() => parseJsonc('{ /* aperto }')).toThrow(SyntaxError)
  })
})

describe('wrangler.jsonc', () => {
  it('è in regola', () => {
    expect(checkWranglerConfig(real)).toEqual([])
  })

  it('nessuna stringa che somigli a un segreto nel file (password, token, chiavi)', () => {
    // Rete di sicurezza oltre alle regole: valori lunghi e casuali non devono comparire.
    expect(text).not.toMatch(/[A-Za-z0-9]{32,}/)
  })

  const cases: Array<[string, (config: Loose) => void]> = [
    ['observability accesa', (c) => { c.observability = { enabled: true } }],
    ['observability.logs accesi', (c) => { c.observability = { enabled: false, logs: { enabled: true } } }],
    ['campionamento delle tracce', (c) => { c.observability = { enabled: false, traces: { head_sampling_rate: 0.5 } } }],
    ['observability mancante', (c) => { delete c.observability }],
    ['logpush acceso', (c) => { c.logpush = true }],
    ['SITE_PASSWORD in vars', (c) => { c.vars = { SITE_PASSWORD: 'x' } }],
    ['chiave simile a un token in vars', (c) => { c.vars = { MY_API_TOKEN: 'x' } }],
    ['chiave simile a una chiave in vars', (c) => { c.vars = { apiKey: 'x' } }],
    ['segreto non più richiesto', (c) => { c.secrets = { required: [] } }],
    ['sezione secrets mancante', (c) => { delete c.secrets }],
    ['run_worker_first non true', (c) => { c.assets.run_worker_first = false }],
    ['run_worker_first con elenco di percorsi', (c) => { c.assets.run_worker_first = ['/api/*'] }],
    ['run_worker_first mancante', (c) => { delete c.assets.run_worker_first }],
    ['preview_urls non false', (c) => { c.preview_urls = true }],
    ['preview_urls mancante', (c) => { delete c.preview_urls }],
    ['main diverso', (c) => { c.main = 'src/server/altro.ts' }],
    ['assets.directory diversa', (c) => { c.assets.directory = './public' }],
    ['assets.binding diverso', (c) => { c.assets.binding = 'FILES' }],
    ['nome con dati personali', (c) => { c.name = 'irradia-mario' }],
    ['sezione env', (c) => { c.env = { staging: { observability: { enabled: true } } } }],
    ['route personalizzata', (c) => { c.routes = ['example.invalid/*'] }],
  ]
  it.each(cases)('rifiuta: %s', (_label, change) => {
    expect(checkWranglerConfig(mutated(change)).length).toBeGreaterThan(0)
  })

  it('rifiuta una configurazione che non è un oggetto', () => {
    expect(checkWranglerConfig(null)).not.toEqual([])
    expect(checkWranglerConfig([])).not.toEqual([])
  })
})
