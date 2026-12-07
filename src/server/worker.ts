/**
 * Punto d'ingresso della funzione lato server in produzione (fase 6).
 *
 * Forma del "module worker" di Cloudflare Workers (`export default { fetch(request, env) }`);
 * usa solo `Request` e `Response` standard, quindi si adatta a un altro hosting cambiando poche
 * righe. Fonte della forma: Cloudflare, "Workers — Fetch handler" e "Static Assets — Binding"
 * (https://developers.cloudflare.com/workers/runtime-apis/handlers/fetch/,
 * https://developers.cloudflare.com/workers/static-assets/binding/).
 *
 * Sito dimostrativo protetto da una password condivisa, costruito come se fosse pubblico, non
 * indicizzato, senza cookie e senza log (decisioni del PO del 07/12/2026, issue #77). Ordine:
 * 1. `/robots.txt` (GET/HEAD) → "Disallow: /", **senza password** (D15): i motori di ricerca
 *    devono poterlo leggere;
 * 2. segreto `SITE_PASSWORD` assente o più corto di `MIN_PASSWORD_LENGTH` → 503 su tutto (meglio
 *    un sito fermo che un sito aperto per errore di configurazione);
 * 3. password sbagliata o assente → 401 con `WWW-Authenticate` (RFC 7617); per i tentativi
 *    falliti con un'intestazione presente, limite ai tentativi facoltativo → 429;
 * 4. password giusta: `/api/pvgis/...` → intermediario verso PVGIS (`pvgisProxy.ts`), il resto →
 *    file statici dell'app (`env.ASSETS`, la cartella `dist/`).
 * Su **ogni** risposta: intestazioni di sicurezza e di non indicizzazione (`withSiteHeaders`).
 * Nessun log: la funzione non scrive nulla su console.
 */

import { isAuthorized, isUsableSitePassword } from './basicAuth.ts'
import {
  handlePvgisProxy,
  isPvgisProxyPath,
  PVGIS_PROXY_MAX_BYTES,
  PVGIS_PROXY_TIMEOUT_MS,
  PVGIS_PROXY_USER_AGENT_PRODUCTION,
} from './pvgisProxy.ts'
import { tileOrigin } from '../shared/tiles.ts'

/**
 * Collegamento al limite ai tentativi di Cloudflare ("Rate Limiting binding"). Forma verificata
 * sulla documentazione ufficiale il 07/12/2026
 * (https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/): `limit({ key })`
 * restituisce `{ success }`. Il limite è approssimato e vale per singola località di Cloudflare.
 */
export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

/**
 * Ambiente della funzione, scritto a mano (niente `@cloudflare/workers-types`: una dipendenza
 * in più per pochi campi).
 * - `ASSETS`: file statici dell'app;
 * - `SITE_PASSWORD`: password condivisa del sito (segreto di Cloudflare, mai nel repository);
 * - `AUTH_RATE_LIMITER`: limite ai tentativi falliti, facoltativo.
 */
export interface WorkerEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
  SITE_PASSWORD?: string
  AUTH_RATE_LIMITER?: RateLimiter
}

/** Nome dell'area protetta mostrato dal browser nella richiesta di password (RFC 7617 §2). */
export const AUTH_REALM = 'Irradia'

/**
 * Chiave fissa del limite ai tentativi falliti: **mai l'indirizzo IP** (D14, nessun dato
 * personale trattato). Conseguenza voluta: superato il limite, tutti i tentativi falliti ricevono
 * 429 per qualche secondo; chi ha la password giusta non è toccato (il limite si consulta solo
 * dopo un fallimento).
 */
export const AUTH_RATE_LIMIT_KEY = 'auth-fail'

/** Contenuto di `/robots.txt`: nessuna pagina da indicizzare (D15). */
export const ROBOTS_TXT = 'User-agent: *\nDisallow: /\n'

/**
 * Content-Security-Policy (W3C CSP Level 3, https://www.w3.org/TR/CSP3/). Tutto dalla stessa
 * origine, tranne le tessere della mappa (origine da `shared/tiles.ts`, la stessa usata da
 * Leaflet) e le immagini `data:` (icone di Leaflet incorporate da Vite).
 * `style-src 'unsafe-inline'`: Leaflet posiziona tessere e marcatore con l'attributo `style`.
 * `connect-src 'self'`: il browser parla solo con l'intermediario, mai con PVGIS direttamente.
 * `frame-ancestors 'none'`: la pagina non può essere incorniciata da altri siti.
 * `form-action 'none'`: l'app non invia moduli.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `img-src 'self' data: ${tileOrigin()}`,
  "connect-src 'self'",
  "font-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'none'",
].join('; ')

/**
 * Permissions-Policy (W3C, https://www.w3.org/TR/permissions-policy/): l'app non usa nessuna di
 * queste funzioni del dispositivo, quindi nessuna pagina (nemmeno incorniciata) può chiederle.
 */
export const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'

/**
 * Intestazioni aggiunte a ogni risposta. **Nessuna `Referrer-Policy`**: le tessere di
 * OpenStreetMap richiedono il Referer (CLAUDE.md, condizioni d'uso lette il 10/11/2026).
 * `X-Robots-Tag`: Google, "Robots meta tag, data-nosnippet, and X-Robots-Tag specifications".
 */
export const SITE_HEADERS: Readonly<Record<string, string>> = {
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'Permissions-Policy': PERMISSIONS_POLICY,
}

/**
 * Copia di `response` con le intestazioni del sito e **senza `Set-Cookie`** (il sito non usa
 * cookie: il piè di pagina lo promette). Le risposte di `ASSETS` e di `fetch` sono immutabili:
 * si ricreano con `new Response(body, response)`, che conserva stato e intestazioni.
 */
function withSiteHeaders(response: Response): Response {
  const copy = new Response(response.body, response)
  for (const [name, value] of Object.entries(SITE_HEADERS)) copy.headers.set(name, value)
  copy.headers.delete('Set-Cookie')
  return copy
}

/** Risposta di una riga di testo (nessun corpo per HEAD), che nessuno deve conservare. */
function plainResponse(request: Request, status: number, text: string | null, headers: Record<string, string> = {}) {
  return new Response(request.method === 'HEAD' || text === null ? null : `${text}\n`, {
    status,
    headers: {
      ...(text === null ? {} : { 'Content-Type': 'text/plain; charset=utf-8' }),
      'Cache-Control': 'no-store',
      ...headers,
    },
  })
}

async function route(request: Request, env: WorkerEnv): Promise<Response> {
  const { pathname } = new URL(request.url)

  if (pathname === '/robots.txt' && (request.method === 'GET' || request.method === 'HEAD')) {
    return new Response(request.method === 'HEAD' ? null : ROBOTS_TXT, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }

  const expected = env.SITE_PASSWORD
  if (!isUsableSitePassword(expected)) {
    // Nessun dettaglio sul motivo (segreto mancante o corto): non serve a chi visita.
    return plainResponse(request, 503, 'Servizio non disponibile.')
  }

  const authorization = request.headers.get('Authorization')
  if (!(await isAuthorized(authorization, expected))) {
    // Solo i tentativi veri (intestazione presente) contano per il limite: la prima visita, senza
    // intestazione, serve solo a far comparire la richiesta di password del browser.
    if (authorization !== null && env.AUTH_RATE_LIMITER !== undefined) {
      let allowed = true
      try {
        allowed = (await env.AUTH_RATE_LIMITER.limit({ key: AUTH_RATE_LIMIT_KEY })).success
      } catch {
        // Limite non raggiungibile: si risponde comunque 401 (l'accesso resta negato).
      }
      // 429 senza corpo: il motore lo classifica `unavailable` (CLAUDE.md, #21 e #77).
      if (!allowed) return plainResponse(request, 429, null)
    }
    // Stesso testo per password mancante o sbagliata: non si dice quale dei due.
    return plainResponse(request, 401, 'Accesso riservato.', {
      'WWW-Authenticate': `Basic realm="${AUTH_REALM}", charset="UTF-8"`,
    })
  }

  if (isPvgisProxyPath(pathname)) {
    return handlePvgisProxy(request, {
      // `fetch` va chiamata con `globalThis` come contesto: passata "staccata" alcuni
      // ambienti la rifiutano ("Illegal invocation").
      fetch: (input, init) => globalThis.fetch(input, init),
      userAgent: PVGIS_PROXY_USER_AGENT_PRODUCTION,
      timeoutMs: PVGIS_PROXY_TIMEOUT_MS,
      maxBytes: PVGIS_PROXY_MAX_BYTES,
    })
  }
  return env.ASSETS.fetch(request)
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return withSiteHeaders(await route(request, env))
  },
}
