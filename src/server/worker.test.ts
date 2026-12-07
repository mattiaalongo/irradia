import { afterEach, describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import worker, {
  AUTH_RATE_LIMIT_KEY,
  CONTENT_SECURITY_POLICY,
  PERMISSIONS_POLICY,
  ROBOTS_TXT,
  type RateLimiter,
  type WorkerEnv,
} from './worker'
import { MAX_AUTHORIZATION_LENGTH, parseBasicAuthPassword } from './basicAuth'

// Nessuna rete: `fetch` globale, file statici (`ASSETS`) e limite ai tentativi sono finti.
// Password di prova scritta solo nei test.

const PASSWORD = 'test-password-0123456789'
const ORIGIN = 'https://irradia.invalid'
const PVGIS_URL = 'https://re.jrc.ec.europa.eu/api/v5_3/tmy?lat=41.9&lon=12.5&usehorizon=1&outputformat=json'
const PROXY_PATH = '/api/pvgis/v5_3/tmy?lat=41.9&lon=12.5&usehorizon=1&outputformat=json'

/** Intestazione Basic (RFC 7617) con `user:password` in UTF-8. */
function basic(credentials: string): string {
  return `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(credentials)))}`
}

const GOOD_AUTH = basic(`chiunque:${PASSWORD}`)

interface FakeEnvOptions {
  password?: string | null
  limiter?: RateLimiter
  assetResponse?: () => Response
}

function fakeEnv(options: FakeEnvOptions = {}): { env: WorkerEnv; assetRequests: Request[] } {
  const assetRequests: Request[] = []
  const env: WorkerEnv = {
    ASSETS: {
      fetch: async (request) => {
        assetRequests.push(request)
        return options.assetResponse?.() ?? new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } })
      },
    },
  }
  if (options.password !== null) env.SITE_PASSWORD = options.password ?? PASSWORD
  if (options.limiter !== undefined) env.AUTH_RATE_LIMITER = options.limiter
  return { env, assetRequests }
}

/** Limite ai tentativi finto: registra le chiavi e risponde `success`. */
function fakeLimiter(success: boolean | (() => Promise<{ success: boolean }>)): { limiter: RateLimiter; keys: string[] } {
  const keys: string[] = []
  return {
    keys,
    limiter: {
      limit: async ({ key }) => {
        keys.push(key)
        return typeof success === 'boolean' ? { success } : success()
      },
    },
  }
}

function request(path: string, init: RequestInit & { auth?: string } = {}): Request {
  const headers = new Headers(init.headers)
  if (init.auth !== undefined) headers.set('Authorization', init.auth)
  return new Request(`${ORIGIN}${path}`, { ...init, headers })
}

/** Intestazioni richieste su ogni risposta del sito. */
function expectSiteHeaders(response: Response, label: string): void {
  expect(response.headers.get('X-Robots-Tag'), label).toBe('noindex, nofollow')
  expect(response.headers.get('X-Content-Type-Options'), label).toBe('nosniff')
  expect(response.headers.get('Content-Security-Policy'), label).toBe(CONTENT_SECURITY_POLICY)
  expect(response.headers.get('Permissions-Policy'), label).toBe(PERMISSIONS_POLICY)
  expect(response.headers.has('Referrer-Policy'), label).toBe(false)
  expect(response.headers.has('Set-Cookie'), label).toBe(false)
  expect(response.headers.has('Access-Control-Allow-Origin'), label).toBe(false)
}

/** `fetch` finta di PVGIS che registra le chiamate. */
function stubPvgis(body = '{"ok":1}'): { url: string; init?: RequestInit }[] {
  const calls: { url: string; init?: RequestInit }[] = []
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return new Response(body, { headers: { 'Content-Type': 'application/json' } })
  })
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('worker: instradamento con la password giusta', () => {
  it('/api/pvgis/... → intermediario, con lo User-Agent di produzione e senza la password; nessun file statico', async () => {
    const calls = stubPvgis()
    const { env, assetRequests } = fakeEnv()
    const response = await worker.fetch(request(PROXY_PATH, { auth: GOOD_AUTH }), env)
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('{"ok":1}')
    expect(calls.map((c) => c.url)).toEqual([PVGIS_URL])
    const upstreamHeaders = new Headers(calls[0].init?.headers)
    expect(upstreamHeaders.get('User-Agent')).toBe('irradia-proxy (+https://github.com/mattiaalongo/irradia)')
    expect(upstreamHeaders.has('Authorization')).toBe(false)
    expect(assetRequests).toHaveLength(0)
    expectSiteHeaders(response, 'proxy')
  })

  it('percorso non previsto sotto /api/pvgis/ → 404 dell\'intermediario, non la pagina dell\'app', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const { env, assetRequests } = fakeEnv()
    const response = await worker.fetch(request('/api/pvgis/v5_3/PVcalc?lat=41.9', { auth: GOOD_AUTH }), env)
    expect(response.status).toBe(404)
    expect(fetch).not.toHaveBeenCalled()
    expect(assetRequests).toHaveLength(0)
    expectSiteHeaders(response, '404')
  })

  it('tutto il resto → file statici (ASSETS), stessa richiesta, nessuna chiamata a PVGIS', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    for (const path of ['/', '/index.html', '/assets/index-abc.js', '/api/pvgis', '/api/other']) {
      const { env, assetRequests } = fakeEnv()
      const req = request(path, { auth: GOOD_AUTH })
      const response = await worker.fetch(req, env)
      expect(response.status, path).toBe(200)
      expect(response.headers.get('Content-Type'), path).toBe('text/html')
      expect(await response.text(), path).toBe('<!doctype html>')
      expect(assetRequests, path).toEqual([req])
      expectSiteHeaders(response, path)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('le intestazioni di ASSETS restano (cache, tipo, stato), le nostre si aggiungono; Set-Cookie tolto', async () => {
    const headers = new Headers({
      'Content-Type': 'text/javascript',
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: '"abc"',
      'X-Robots-Tag': 'all',
    })
    headers.append('Set-Cookie', 'a=1; Path=/')
    headers.append('Set-Cookie', 'b=2; Path=/')
    const { env } = fakeEnv({ assetResponse: () => new Response('x', { status: 200, headers }) })
    const response = await worker.fetch(request('/assets/a.js', { auth: GOOD_AUTH }), env)
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable')
    expect(response.headers.get('ETag')).toBe('"abc"')
    expect(response.headers.get('Content-Type')).toBe('text/javascript')
    expect(response.headers.getSetCookie()).toEqual([])
    expectSiteHeaders(response, 'assets con cookie')
  })

  it('risposte di ASSETS senza corpo o non 200 (304, 307, 404) conservano stato e intestazioni', async () => {
    for (const [status, extra] of [
      [304, {}],
      [307, { Location: '/' }],
      [404, {}],
    ] as const) {
      const { env } = fakeEnv({
        assetResponse: () => new Response(status === 404 ? 'nf' : null, { status, headers: { ...extra, 'Set-Cookie': 's=1' } }),
      })
      const response = await worker.fetch(request('/x', { auth: GOOD_AUTH }), env)
      expect(response.status).toBe(status)
      if (status === 307) expect(response.headers.get('Location')).toBe('/')
      expectSiteHeaders(response, String(status))
    }
  })

  it('le risposte di ASSETS immutabili (come su Cloudflare) vengono ricreate, non modificate', async () => {
    const immutable = new Response('ok', { headers: { 'Content-Type': 'text/html' } })
    // Simula le intestazioni immutabili: ogni modifica lancia TypeError.
    for (const method of ['set', 'append', 'delete'] as const) {
      Object.defineProperty(immutable.headers, method, {
        value: () => {
          throw new TypeError('immutable')
        },
      })
    }
    const { env } = fakeEnv({ assetResponse: () => immutable })
    const response = await worker.fetch(request('/', { auth: GOOD_AUTH }), env)
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('ok')
    expectSiteHeaders(response, 'immutabile')
  })

  it('il limite ai tentativi non viene consultato con la password giusta', async () => {
    const { limiter, keys } = fakeLimiter(false)
    const { env } = fakeEnv({ limiter })
    const response = await worker.fetch(request('/', { auth: GOOD_AUTH }), env)
    expect(response.status).toBe(200)
    expect(keys).toEqual([])
  })
})

describe('worker: password', () => {
  async function expect401(response: Response, label: string): Promise<void> {
    expect(response.status, label).toBe(401)
    expect(response.headers.get('WWW-Authenticate'), label).toBe('Basic realm="Irradia", charset="UTF-8"')
    expect(response.headers.get('Cache-Control'), label).toBe('no-store')
    expectSiteHeaders(response, label)
  }

  it('assente, sbagliata o malformata → 401 con lo stesso corpo di una riga, senza dettagli', async () => {
    const bodies = new Set<string>()
    for (const auth of [
      undefined,
      basic('admin:sbagliata-0123456789-xx'),
      basic(PASSWORD), // senza ":"
      'Basic %%%', // base64 non valido
      `Basic ${btoa('u:\xff')}`, // UTF-8 non valido
      `Bearer ${PASSWORD}`,
      basic(`u:${'a'.repeat(MAX_AUTHORIZATION_LENGTH)}`), // troppo lunga
      `Basic ${btoa(`u:${PASSWORD}`)}x`,
    ]) {
      const { env, assetRequests } = fakeEnv()
      const response = await worker.fetch(request('/', { auth }), env)
      await expect401(response, String(auth).slice(0, 30))
      const body = await response.text()
      expect(body.trim().split('\n')).toHaveLength(1)
      bodies.add(body)
      expect(assetRequests).toHaveLength(0)
    }
    expect(bodies.size).toBe(1)
    expect([...bodies][0]).not.toMatch(/password|sbagliat|mancant/i)
  })

  it('nome utente qualunque con la password giusta → 200 (D12)', async () => {
    for (const user of ['', 'admin', 'ö ☀', 'a:b']) {
      const { env } = fakeEnv()
      // Con "a:b" la password diventa "b:<password>": rifiutata, il nome utente non può contenere ":".
      const response = await worker.fetch(request('/', { auth: basic(`${user}:${PASSWORD}`) }), env)
      expect(response.status, user).toBe(user === 'a:b' ? 401 : 200)
    }
  })

  it('password non ASCII configurata e inviata in UTF-8 → 200', async () => {
    const password = 'pässwörd-☀-0123456789'
    const { env } = fakeEnv({ password })
    expect((await worker.fetch(request('/', { auth: basic(`u:${password}`) }), env)).status).toBe(200)
  })

  it('/api/pvgis senza password → 401, PVGIS mai chiamato', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    for (const auth of [undefined, basic('u:sbagliata-0123456789-xxxx')]) {
      const { env } = fakeEnv()
      await expect401(await worker.fetch(request(PROXY_PATH, { auth }), env), String(auth))
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('HEAD senza password → 401 senza corpo', async () => {
    const { env } = fakeEnv()
    const response = await worker.fetch(request('/', { method: 'HEAD' }), env)
    await expect401(response, 'HEAD')
    expect(response.body).toBeNull()
  })

  it('proprietà: nessuna intestazione Authorization casuale ottiene un 200 senza la password giusta', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const randomHeader = fc.oneof(
      fc.string(),
      fc.string({ unit: 'grapheme' }).map((s) => basic(s)), // Basic ben formato con credenziali casuali
      fc.tuple(fc.string(), fc.string()).map(([u, p]) => basic(`${u}:${p}`)),
      fc.string({ unit: 'binary-ascii' }).map((s) => `Basic ${s}`),
      fc.uint8Array({ maxLength: 60 }).map((b) => `Basic ${btoa(String.fromCharCode(...b))}`),
    )
    await fc.assert(
      fc.asyncProperty(randomHeader, async (auth) => {
        // Esclusa solo l'unica forma valida (password giusta dopo il primo ":"); in pratica mai generata.
        fc.pre(parseBasicAuthPassword(auth) !== PASSWORD)
        let headers: Headers
        try {
          headers = new Headers({ Authorization: auth })
        } catch {
          return // valore non ammesso in un'intestazione HTTP: non può arrivare al Worker
        }
        const { env, assetRequests } = fakeEnv()
        const response = await worker.fetch(new Request(`${ORIGIN}/`, { headers }), env)
        expect(response.status).toBe(401)
        expect(assetRequests).toHaveLength(0)
      }),
      { numRuns: 1000 },
    )
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('worker: limite ai tentativi falliti', () => {
  it('chiamato solo sui tentativi falliti con un\'intestazione presente, con la chiave fissa "auth-fail" (mai l\'IP, D14)', async () => {
    const { limiter, keys } = fakeLimiter(true)
    const { env } = fakeEnv({ limiter })
    const headers = { 'CF-Connecting-IP': '192.0.2.1', 'X-Forwarded-For': '192.0.2.1' }
    expect((await worker.fetch(request('/', { headers }), env)).status).toBe(401) // nessuna intestazione: non conta
    expect(keys).toEqual([])
    expect((await worker.fetch(request('/', { headers, auth: basic('u:no') }), env)).status).toBe(401)
    expect((await worker.fetch(request('/', { headers, auth: 'garbage' }), env)).status).toBe(401)
    expect((await worker.fetch(request('/', { headers, auth: GOOD_AUTH }), env)).status).toBe(200)
    expect(keys).toEqual([AUTH_RATE_LIMIT_KEY, AUTH_RATE_LIMIT_KEY])
    expect(AUTH_RATE_LIMIT_KEY).toBe('auth-fail')
  })

  it('limite superato → 429 senza corpo, no-store, con le intestazioni del sito; la password giusta passa ancora', async () => {
    const { limiter } = fakeLimiter(false)
    const { env } = fakeEnv({ limiter })
    const response = await worker.fetch(request('/', { auth: basic('u:no') }), env)
    expect(response.status).toBe(429)
    expect(response.body).toBeNull()
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(response.headers.has('WWW-Authenticate')).toBe(false)
    expectSiteHeaders(response, '429')
    expect((await worker.fetch(request('/', { auth: GOOD_AUTH }), env)).status).toBe(200)
  })

  it('collegamento assente → nessuna chiamata, 401', async () => {
    const { env } = fakeEnv()
    expect(env.AUTH_RATE_LIMITER).toBeUndefined()
    expect((await worker.fetch(request('/', { auth: basic('u:no') }), env)).status).toBe(401)
  })

  it('limite che fallisce (eccezione) → 401, accesso comunque negato', async () => {
    const { limiter } = fakeLimiter(() => Promise.reject(new Error('guasto')))
    const { env } = fakeEnv({ limiter })
    expect((await worker.fetch(request('/', { auth: basic('u:no') }), env)).status).toBe(401)
  })
})

describe('worker: configurazione mancante', () => {
  it('segreto assente, vuoto o più corto di 20 caratteri → 503 su tutto, anche con un\'intestazione', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    for (const password of [null, '', 'a'.repeat(19), '😀'.repeat(10)]) {
      for (const path of ['/', PROXY_PATH, '/assets/a.js']) {
        const { env, assetRequests } = fakeEnv({ password })
        const auth = password ? basic(`u:${password}`) : GOOD_AUTH
        const response = await worker.fetch(request(path, { auth }), env)
        const label = `${String(password)} ${path}`
        expect(response.status, label).toBe(503)
        expect(response.headers.get('Cache-Control'), label).toBe('no-store')
        expect(response.headers.has('WWW-Authenticate'), label).toBe(false)
        expect((await response.text()).trim().split('\n'), label).toHaveLength(1)
        expectSiteHeaders(response, label)
        expect(assetRequests, label).toHaveLength(0)
      }
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('503: il limite ai tentativi non viene consultato', async () => {
    const { limiter, keys } = fakeLimiter(false)
    const { env } = fakeEnv({ password: 'corta', limiter })
    expect((await worker.fetch(request('/', { auth: basic('u:x') }), env)).status).toBe(503)
    expect(keys).toEqual([])
  })
})

describe('worker: robots.txt', () => {
  it('GET e HEAD senza password, anche con il segreto mancante → 200 "Disallow: /" (D15)', async () => {
    for (const password of [undefined, null]) {
      const { env, assetRequests } = fakeEnv({ password })
      const get = await worker.fetch(request('/robots.txt'), env)
      expect(get.status).toBe(200)
      expect(get.headers.get('Content-Type')).toBe('text/plain; charset=utf-8')
      expect(await get.text()).toBe('User-agent: *\nDisallow: /\n')
      expectSiteHeaders(get, 'robots GET')
      const head = await worker.fetch(request('/robots.txt', { method: 'HEAD' }), env)
      expect(head.status).toBe(200)
      expect(head.body).toBeNull()
      expectSiteHeaders(head, 'robots HEAD')
      expect(assetRequests).toHaveLength(0)
    }
    expect(ROBOTS_TXT).toBe('User-agent: *\nDisallow: /\n')
  })

  it('altri metodi o percorsi simili non sono esenti dalla password', async () => {
    const { env } = fakeEnv()
    expect((await worker.fetch(request('/robots.txt', { method: 'POST' }), env)).status).toBe(401)
    expect((await worker.fetch(request('/robots.txt/'), env)).status).toBe(401)
    expect((await worker.fetch(request('/ROBOTS.TXT'), env)).status).toBe(401)
    expect((await worker.fetch(request('/robots.txt.bak'), env)).status).toBe(401)
  })
})

describe('worker: intestazioni di sicurezza', () => {
  it('CSP: stessa origine, tessere di OpenStreetMap per le immagini, niente script esterni', () => {
    expect(CONTENT_SECURITY_POLICY).toBe(
      "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self'; " +
        "font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; " +
        "base-uri 'self'; object-src 'none'; form-action 'none'",
    )
    expect(PERMISSIONS_POLICY).toBe('camera=(), microphone=(), geolocation=(), payment=(), usb=()')
  })

  it('anche le risposte d\'errore dell\'intermediario (400, 405) hanno le intestazioni del sito', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const { env } = fakeEnv()
    const bad = await worker.fetch(request('/api/pvgis/v5_3/tmy?lat=0&lon=0&usehorizon=1&outputformat=json', { auth: GOOD_AUTH }), env)
    expect(bad.status).toBe(400)
    expectSiteHeaders(bad, '400')
    const post = await worker.fetch(request(PROXY_PATH, { method: 'POST', auth: GOOD_AUTH }), env)
    expect(post.status).toBe(405)
    expectSiteHeaders(post, '405')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('il Worker non scrive nulla su console (nessun log, decisione del PO)', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m))
    stubPvgis()
    const { limiter } = fakeLimiter(false)
    const { env } = fakeEnv({ limiter })
    await worker.fetch(request('/'), env)
    await worker.fetch(request('/', { auth: basic('u:no') }), env)
    await worker.fetch(request(PROXY_PATH, { auth: GOOD_AUTH }), env)
    await worker.fetch(request('/', { auth: GOOD_AUTH }), fakeEnv({ password: null }).env)
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })
})
