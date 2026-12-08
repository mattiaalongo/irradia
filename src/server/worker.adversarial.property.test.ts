import { afterEach, describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import worker, { type WorkerEnv } from './worker'
import { isAuthorized, parseBasicAuthPassword } from './basicAuth'
import { resolveTileUrl } from '../shared/tiles'

// L2-L3 del tester: casi limite e fuzz di Basic Auth, percorsi e intestazioni. Nessuna rete.

const PASSWORD = 'test-password-0123456789'
const ORIGIN = 'https://irradia.invalid'
const enc = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
const basic = (c: string) => `Basic ${enc(c)}`
const GOOD = basic(`u:${PASSWORD}`)

let assetCalls = 0
let fetchCalls = 0
function envWith(password: string | undefined = PASSWORD, asset?: () => Response): WorkerEnv {
  return {
    SITE_PASSWORD: password,
    ASSETS: {
      fetch: async () => {
        assetCalls++
        return asset?.() ?? new Response('<html></html>')
      },
    },
  }
}
function req(path: string, auth?: string, method = 'GET'): Request {
  const headers = new Headers()
  if (auth !== undefined) headers.set('Authorization', auth)
  return new Request(`${ORIGIN}${path}`, { method, headers })
}
function expectHeaders(r: Response, label: string) {
  expect(r.headers.get('X-Robots-Tag'), label).toBe('noindex, nofollow')
  expect(r.headers.get('X-Content-Type-Options'), label).toBe('nosniff')
  expect(r.headers.get('Content-Security-Policy'), label).toContain("default-src 'self'")
  expect(r.headers.get('Permissions-Policy'), label).toBeTruthy()
  expect(r.headers.has('Set-Cookie'), label).toBe(false)
  expect(r.headers.has('Referrer-Policy'), label).toBe(false)
}

afterEach(() => {
  vi.unstubAllGlobals()
  assetCalls = 0
  fetchCalls = 0
})

describe('L2 Basic Auth: casi limite', () => {
  const cases: [string, string | undefined, number][] = [
    ['schema in maiuscolo', `BASIC ${enc(`u:${PASSWORD}`)}`, 200],
    ['Basic senza spazio', `Basic${enc(`u:${PASSWORD}`)}`, 401],
    ['spazi extra', `Basic     ${enc(`u:${PASSWORD}`)}`, 200],
    ['tab invece dello spazio', `Basic\t${enc(`u:${PASSWORD}`)}`, 401],
    ['due credenziali concatenate', `${GOOD}, ${GOOD}`, 401],
    ['Bearer', `Bearer ${enc(`u:${PASSWORD}`)}`, 401],
    ['senza padding quando serve', GOOD.replace(/=+$/, ''), GOOD.endsWith('=') ? 401 : 200],
    ['password vuota', basic('u:'), 401],
    ['nome utente vuoto', basic(`:${PASSWORD}`), 200],
    ['senza due punti', basic(PASSWORD), 401],
    ['password + spazio finale', basic(`u:${PASSWORD} `), 401],
    ['password con maiuscole diverse', basic(`u:${PASSWORD.toUpperCase()}`), 401],
    ['assente', undefined, 401],
  ]
  for (const [label, auth, status] of cases) {
    it(label, async () => {
      const r = await worker.fetch(req('/', auth), envWith())
      expect(r.status).toBe(status)
      expectHeaders(r, label)
    })
  }

  it('password con ":" dentro', async () => {
    const pw = 'ab:cd:0123456789:abcdefgh'
    const r = await worker.fetch(req('/', basic(`u:${pw}`)), envWith(pw))
    expect(r.status).toBe(200)
  })

  it('segreto di 19 → 503, di 20 → 200; contati in punti di codice (20 emoji = 20)', async () => {
    expect((await worker.fetch(req('/', basic('u:' + 'a'.repeat(19))), envWith('a'.repeat(19)))).status).toBe(503)
    expect((await worker.fetch(req('/', basic('u:' + 'a'.repeat(20))), envWith('a'.repeat(20)))).status).toBe(200)
    const emoji = '😀'.repeat(20)
    expect((await worker.fetch(req('/', basic('u:' + emoji)), envWith(emoji))).status).toBe(200)
    const emoji19 = '😀'.repeat(19)
    expect((await worker.fetch(req('/', basic('u:' + emoji19)), envWith(emoji19))).status).toBe(503)
  })

  it('NFC/NFD: segreto composto, password scomposta (e viceversa)', async () => {
    const nfc = 'è'.repeat(20)
    const nfd = nfc.normalize('NFD')
    expect((await worker.fetch(req('/', basic('u:' + nfd)), envWith(nfc))).status).toBe(200)
    expect((await worker.fetch(req('/', basic('u:' + nfc)), envWith(nfd))).status).toBe(200)
  })

  it('segreto con spazi attorno: i bordi contano', async () => {
    const pw = ' ' + 'x'.repeat(20) + ' '
    expect((await worker.fetch(req('/', basic('u:' + pw)), envWith(pw))).status).toBe(200)
    expect((await worker.fetch(req('/', basic('u:' + pw.trim())), envWith(pw))).status).toBe(401)
  })

  it('intestazione di 1024 / 1025 caratteri', async () => {
    // "Basic " (6) + base64 lungo multiplo di 4: 1024 = 6 + 1018 non multiplo di 4: costruisco 1024 esatti con spazi
    const pw = 'p'.repeat(20)
    const b64 = enc(`u:${pw}`)
    const pad = (n: number) => `Basic ${' '.repeat(n)}${b64}`
    const base = pad(0).length
    expect(pad(1024 - base).length).toBe(1024)
    expect((await worker.fetch(req('/', pad(1024 - base)), envWith(pw))).status).toBe(200)
    expect((await worker.fetch(req('/', pad(1025 - base)), envWith(pw))).status).toBe(401)
    // password lunga 1000 caratteri come segreto: con 1033+ caratteri di header
    const long = 'L'.repeat(1000)
    expect((await worker.fetch(req('/', basic('u:' + long)), envWith(long))).status).toBe(401)
  })

  it('metodi diversi da GET/HEAD: sbagliata → 401, giusta → passa ad ASSETS/proxy senza eccezioni', async () => {
    for (const m of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
      const bad = await worker.fetch(req('/', 'Basic eA==', m), envWith())
      expect(bad.status, m).toBe(401)
      const none = await worker.fetch(req('/api/pvgis/v5_3/tmy', undefined, m), envWith())
      expect(none.status, m).toBe(401)
      const good = await worker.fetch(req('/api/pvgis/v5_3/tmy', GOOD, m), envWith())
      expect(good.status, m).toBe(405)
      expectHeaders(good, m)
    }
    expect(assetCalls).toBe(0)
  })

  it('HEAD: 401 e 503 e robots senza corpo', async () => {
    for (const [path, auth, pw, st] of [
      ['/', undefined, PASSWORD, 401],
      ['/', GOOD, 'short', 503],
      ['/robots.txt', undefined, PASSWORD, 200],
    ] as const) {
      const r = await worker.fetch(req(path, auth, 'HEAD'), envWith(pw))
      expect(r.status).toBe(st)
      expect(await r.text()).toBe('')
    }
  })
})

describe('L2 percorsi strani', () => {
  const paths = ['//', '//robots.txt', '/robots.txt/', '/ROBOTS.TXT', '/robots.txt?x=1', '/robots.txt%2f', '/%72obots.txt',
    '/api/pvgis', '/api/pvgis/', '/API/PVGIS/v5_3/tmy', '/api//pvgis/v5_3/tmy', '/api/pvgis/../x', '/a/../robots.txt', '/\\robots.txt']
  it('senza password: solo /robots.txt (normalizzato dall\'URL) è 200; fetch e ASSETS mai chiamati', async () => {
    vi.stubGlobal('fetch', async () => { fetchCalls++; return new Response('{}') })
    for (const p of paths) {
      const r = await worker.fetch(req(p), envWith())
      const pathname = new URL(ORIGIN + p).pathname
      expect(r.status, p).toBe(pathname === '/robots.txt' ? 200 : 401)
      expectHeaders(r, p)
    }
    expect(fetchCalls).toBe(0)
    expect(assetCalls).toBe(0)
  })
  it('/api/pvgis (senza barra) con password va ai file statici, non a PVGIS', async () => {
    vi.stubGlobal('fetch', async () => { fetchCalls++; return new Response('{}') })
    await worker.fetch(req('/api/pvgis', GOOD), envWith())
    expect(fetchCalls).toBe(0)
    expect(assetCalls).toBe(1)
  })
})

describe('L2 risposte di ASSETS', () => {
  it('Set-Cookie multipli tolti tutti; 304; stream; intestazioni di ASSETS tenute', async () => {
    const multi = () => {
      const h = new Headers({ 'Cache-Control': 'max-age=60' })
      h.append('Set-Cookie', 'a=1')
      h.append('Set-Cookie', 'b=2')
      h.append('set-cookie2', 'x')
      return new Response('x', { headers: h })
    }
    const r = await worker.fetch(req('/', GOOD), envWith(PASSWORD, multi))
    expect(r.headers.getSetCookie()).toEqual([])
    expect(r.headers.get('Cache-Control')).toBe('max-age=60')
    const r304 = await worker.fetch(req('/', GOOD), envWith(PASSWORD, () => new Response(null, { status: 304 })))
    expect(r304.status).toBe(304)
    expectHeaders(r304, '304')
    const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('chunk')); c.close() } })
    const rs = await worker.fetch(req('/', GOOD), envWith(PASSWORD, () => new Response(stream)))
    expect(await rs.text()).toBe('chunk')
  })
  // Difetto trovato dal tester (bassa gravità), corretto: se ASSETS lancia, prima l'eccezione usciva
  // dalla funzione e la pagina d'errore della piattaforma non aveva le intestazioni del sito.
  it('ASSETS che lancia un\'eccezione: risposta 500 con le intestazioni del sito', async () => {
    const env = envWith(PASSWORD, () => { throw new Error('boom') })
    const r = await worker.fetch(req('/', GOOD), env)
    expectHeaders(r, 'asset throws')
    // Ritocco: verificati anche stato, cache e corpo senza dettagli (richiesti dalla correzione).
    expect(r.status).toBe(500)
    expect(r.headers.get('Cache-Control')).toBe('no-store')
    expect(await r.text()).not.toMatch(/boom/)
  })

  it('ASSETS con promessa rifiutata o con un valore lanciato che non è un Error → 500, nessun log', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m))
    const rejecting: WorkerEnv = { SITE_PASSWORD: PASSWORD, ASSETS: { fetch: () => Promise.reject('stringa') } }
    const r = await worker.fetch(req('/', GOOD, 'HEAD'), rejecting)
    expect(r.status).toBe(500)
    expect(r.body).toBeNull()
    expectHeaders(r, 'rejected')
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })
})

describe('L2 eccezioni dell\'intermediario', () => {
  const PROXY = '/api/pvgis/v5_3/tmy?lat=41.9&lon=12.5&usehorizon=1&outputformat=json'

  it('fetch di PVGIS che fallisce (rete) → resta il 502 dell\'intermediario, non il 500', async () => {
    vi.stubGlobal('fetch', async () => { fetchCalls++; throw new TypeError('fetch failed') })
    const r = await worker.fetch(req(PROXY, GOOD), envWith())
    expect(fetchCalls).toBe(1)
    expect(r.status).toBe(502)
    expectHeaders(r, 'proxy 502')
  })

  it('fetch di PVGIS che lancia in modo sincrono → gestito dall\'intermediario (502), non 500', async () => {
    vi.stubGlobal('fetch', () => { fetchCalls++; throw new Error('sincrono') })
    const r = await worker.fetch(req(PROXY, GOOD), envWith())
    expect(r.status).toBe(502)
    expectHeaders(r, 'proxy sync')
  })

  it('handlePvgisProxy che lancia un\'eccezione imprevista → 500 con le intestazioni del sito', async () => {
    vi.resetModules()
    vi.doMock('./pvgisProxy.ts', async (importOriginal) => ({
      ...(await importOriginal<typeof import('./pvgisProxy.ts')>()),
      handlePvgisProxy: async () => { throw new Error('imprevisto') },
    }))
    try {
      const { default: mockedWorker } = await import('./worker')
      const r = await mockedWorker.fetch(req(PROXY, GOOD), envWith())
      expect(r.status).toBe(500)
      expect(r.headers.get('Cache-Control')).toBe('no-store')
      expect(await r.text()).not.toMatch(/imprevisto/)
      expectHeaders(r, 'proxy throws')
    } finally {
      vi.doUnmock('./pvgisProxy.ts')
      vi.resetModules()
    }
  })
})

describe('L3 fuzz', () => {
  it('Authorization casuale: mai 200 senza la password giusta, intestazioni sempre presenti, nessuna differenza fra i rifiuti', async () => {
    const arbAuth = fc.oneof(
      fc.string({ maxLength: 80 }),
      fc.string({ maxLength: 60 }).map((s) => `Basic ${s}`),
      fc.string({ maxLength: 40 }).map((s) => `Basic ${enc(`u:${s}`)}`),
      fc.string({ maxLength: 40 }).map((s) => `basic  ${enc(s)}`),
    ).filter((a) => a !== GOOD)
    const paths = fc.oneof(fc.constantFrom('/', '/api/pvgis/v5_3/tmy', '/index.html'), fc.webPath())
    let ref: { body: string; headers: string } | undefined
    await fc.assert(
      fc.asyncProperty(arbAuth, paths, async (auth, path) => {
        let headerValue: string
        try { new Headers({ Authorization: auth }); headerValue = auth } catch { return }
        const r = await worker.fetch(req(path.startsWith('/') ? path : '/' + path, headerValue), envWith())
        if (r.status === 200) {
          // consentito solo se l'intestazione contiene davvero la password giusta (NFC, qualunque utente)
          expect(await isAuthorized(auth, PASSWORD)).toBe(true)
          return
        }
        expect(r.status).toBe(401)
        expectHeaders(r, auth)
        const cur = { body: await r.text(), headers: [...r.headers].map(([k, v]) => `${k}:${v}`).sort().join('|') }
        ref ??= cur
        expect(cur).toEqual(ref)
      }),
      { numRuns: 300 },
    )
    expect(assetCalls).toBe(0)
  })

  it('401 con intestazione assente, sbagliata e malformata: corpo e intestazioni identici', async () => {
    const out: string[] = []
    for (const a of [undefined, basic('u:wrong-wrong-wrong-wrong'), 'Basic !!!', 'Bearer x', 'Basic ' + 'A'.repeat(2000)]) {
      const r = await worker.fetch(req('/', a), envWith())
      out.push(`${r.status}|${await r.text()}|${[...r.headers].map(([k, v]) => `${k}:${v}`).sort().join('|')}`)
    }
    expect(new Set(out).size).toBe(1)
  })

  it('parseBasicAuthPassword su byte arbitrari: mai eccezioni', () => {
    fc.assert(fc.property(fc.uint8Array({ maxLength: 60 }), (bytes) => {
      parseBasicAuthPassword(`Basic ${btoa(String.fromCharCode(...bytes))}`)
    }), { numRuns: 500 })
  })

  it('resolveTileUrl: nessun valore accettato può iniettare direttive nella CSP', () => {
    fc.assert(fc.property(fc.string({ maxLength: 60 }), (s) => {
      try {
        const v = resolveTileUrl(`https://${s}/{z}/{x}/{y}.png`)
        expect(v).not.toMatch(/[\s;,'"]/)
        expect(new URL(v).origin).toMatch(/^https:\/\/[a-z0-9.-]+(:\d+)?$/i)
      } catch (e) {
        expect(e).toBeInstanceOf(RangeError)
      }
    }), { numRuns: 1000 })
    // Caso di controllo: ogni stringa della lista qui sotto differisce da questo
    // indirizzo valido solo per il suo difetto (dominio riservato `.invalid`, RFC 2606).
    expect(resolveTileUrl('https://a.invalid/{z}/{x}/{y}')).toBe('https://a.invalid/{z}/{x}/{y}')
    for (const bad of ['https://a.invalid; script-src *//{z}{x}{y}', 'https://a.invalid/{z}/{x}/{y}\n.png', 'https://*.a.invalid/{z}/{x}/{y}',
      'https://u:p@a.invalid/{z}/{x}/{y}', 'http://a.invalid/{z}/{x}/{y}', 'https://a.invalid/{z}/{x}', ' https://a.invalid/{z}/{x}/{y}',
      'https://a.invalid,b.invalid/{z}/{x}/{y}', 'https://a.invalid/{z}/{x}/{y}?x=\'']) {
      expect(() => resolveTileUrl(bad), bad).toThrow(RangeError)
    }
  })
})
