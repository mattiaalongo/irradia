import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { ALLOWED_TOP_LEVEL_KEYS, checkWranglerConfig, parseJsonc } from './wrangler-config.ts'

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
    // Casi trovati accettati dal tester (prima della lista bianca).
    ['observability.enabled stringa "false"', (c) => { c.observability = { enabled: 'false' } }],
    ['observability.enabled 0', (c) => { c.observability = { enabled: 0 } }],
    ['observability.enabled null', (c) => { c.observability = { enabled: null } }],
    ['observability.enabled mancante', (c) => { c.observability = {} }],
    ['observability non oggetto', (c) => { c.observability = false }],
    ['logs.invocation_logs acceso', (c) => { c.observability = { enabled: false, logs: { invocation_logs: true } } }],
    ['logs.enabled acceso', (c) => { c.observability = { enabled: false, logs: { enabled: true } } }],
    ['logs.persist acceso', (c) => { c.observability = { enabled: false, logs: { enabled: false, persist: true } } }],
    ['logs con destinazioni', (c) => { c.observability = { enabled: false, logs: { destinations: ['terzi'] } } }],
    ['traces.enabled acceso', (c) => { c.observability = { enabled: false, traces: { enabled: true } } }],
    ['traces.enabled stringa', (c) => { c.observability = { enabled: false, traces: { enabled: 'yes' } } }],
    ['head_sampling_rate non numerico', (c) => { c.observability = { enabled: false, head_sampling_rate: '0' } }],
    ['head_sampling_rate in logs non numerico', (c) => { c.observability = { enabled: false, logs: { head_sampling_rate: null } } }],
    ['head_sampling_rate maggiore di 0', (c) => { c.observability = { enabled: false, head_sampling_rate: 1 } }],
    ['not_found_handling single-page-application', (c) => { c.assets.not_found_handling = 'single-page-application' }],
    ['not_found_handling 404-page', (c) => { c.assets.not_found_handling = '404-page' }],
    ['not_found_handling mancante', (c) => { delete c.assets.not_found_handling }],
    ['chiave non prevista in assets', (c) => { c.assets.html_handling = 'none' }],
    ['segreto annidato in vars', (c) => { c.vars = { CONFIG: { db: { password: 'x' } } } }],
    ['segreto in un elenco dentro vars', (c) => { c.vars = { LIST: [{ apiToken: 'x' }] } }],
    ['define con __TILE_URL__', (c) => { c.define = { __TILE_URL__: '"https://tiles.invalid/{z}/{x}/{y}.png"' } }],
    ['define non oggetto', (c) => { c.define = '__TILE_URL__' }],
    ['triggers', (c) => { c.triggers = { crons: ['* * * * *'] } }],
    ['kv_namespaces', (c) => { c.kv_namespaces = [{ binding: 'KV', id: 'x' }] }],
    ['services', (c) => { c.services = [{ binding: 'S', service: 'altro' }] }],
    ['tail_consumers', (c) => { c.tail_consumers = [{ service: 'log' }] }],
    ['upload_source_maps', (c) => { c.upload_source_maps = true }],
    ['placement', (c) => { c.placement = { mode: 'smart' } }],
    ['compatibility_flags', (c) => { c.compatibility_flags = ['nodejs_compat'] }],
    ['chiave sconosciuta futura', (c) => { c.new_log_sink = {} }],
    ['chiave non prevista in secrets', (c) => { c.secrets.values = { SITE_PASSWORD: 'x' } }],
  ]
  it.each(cases)('rifiuta: %s', (_label, change) => {
    expect(checkWranglerConfig(mutated(change)).length).toBeGreaterThan(0)
  })

  it('ammette vars e define innocui', () => {
    expect(checkWranglerConfig(mutated((c) => { c.vars = { SITE_TITLE: 'Irradia', NESTED: { color: 'blu' } } }))).toEqual([])
    expect(checkWranglerConfig(mutated((c) => { c.define = { __BUILD_ID__: '"1"' } }))).toEqual([])
  })

  it('ammette observability spenta in dettaglio (logs/traces spenti, campionamento 0)', () => {
    const quiet = mutated((c) => {
      c.observability = { enabled: false, head_sampling_rate: 0, logs: { enabled: false, invocation_logs: false }, traces: { enabled: false } }
    })
    expect(checkWranglerConfig(quiet)).toEqual([])
  })

  it('lista bianca: tutte le chiavi del file vero sono ammesse e i messaggi non riportano valori', () => {
    for (const key of Object.keys(real)) expect(ALLOWED_TOP_LEVEL_KEYS).toContain(key)
    const problems = checkWranglerConfig(mutated((c) => { c.vars = { MY_TOKEN: 'valore-segreto-123' }; c.triggers = { crons: ['x'] } }))
    expect(problems.join('\n')).not.toMatch(/valore-segreto-123/)
    expect(problems.some((p) => p.includes('triggers'))).toBe(true)
  })

  it('rifiuta una configurazione che non è un oggetto', () => {
    expect(checkWranglerConfig(null)).not.toEqual([])
    expect(checkWranglerConfig([])).not.toEqual([])
  })
})
