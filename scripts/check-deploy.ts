/**
 * Prova di funzionamento del sito appena pubblicato (fase 6, job `deploy` della CI): senza la
 * password, con richieste vere all'indirizzo pubblico (segreto `DEPLOY_URL` dell'ambiente `production`). Controlla ciò che il
 * Worker deve garantire a chiunque arrivi:
 * - pagina, file statico e indirizzo di un'altra cartella senza password → 401 con `WWW-Authenticate`
 *   (anche i file statici sono protetti: `run_worker_first`), `X-Robots-Tag`, CSP, `nosniff`,
 *   nessun `Set-Cookie`, `Permissions-Policy` con solo `geolocation=(self)` concesso;
 * - `/robots.txt` → 200, "Disallow: /", stesse intestazioni, nessun cookie.
 * **Nessuna password** (non è mai in CI) e **nessuna chiamata a PVGIS** (senza password il Worker
 * non inoltra nulla). L'indirizzo non viene stampato: i log di una CI pubblica sono pubblici.
 * Solo moduli di Node (fetch incluso); le funzioni di verifica sono pure e provate in `check-deploy.test.ts`.
 */

import { pathToFileURL } from 'node:url'

/** Indirizzo di base normalizzato (https, senza percorso, senza credenziali) o `RangeError`. */
export function normalizeBaseUrl(raw: string | undefined): string {
  let url: URL
  try {
    url = new URL((raw ?? '').trim())
  } catch {
    throw new RangeError('DEPLOY_URL mancante o non valido (atteso https://nome.sottodominio.workers.dev).')
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '' || (url.pathname !== '/' && url.pathname !== '')) {
    throw new RangeError('DEPLOY_URL deve essere un indirizzo https:// senza percorso né credenziali.')
  }
  return url.origin
}

/**
 * Permissions-Policy attesa (#99): solo la geolocalizzazione è concessa alla pagina stessa, il resto
 * resta vietato. Confronto per direttiva e senza ordine (non sulla stringa intera): un cambio di ordine
 * nel Worker non fa fallire il deploy, mentre una direttiva diversa, mancante o in più sì.
 */
export const EXPECTED_PERMISSIONS_DIRECTIVES = ['camera=()', 'microphone=()', 'geolocation=(self)', 'payment=()', 'usb=()'] as const

function permissionsPolicyProblems(label: string, headers: Headers): string[] {
  const value = headers.get('permissions-policy')
  if (value === null) return [`${label}: manca Permissions-Policy.`]
  const found = value.split(',').map((part) => part.trim().replace(/\s+/g, '')).filter((part) => part !== '').sort()
  const expected = [...EXPECTED_PERMISSIONS_DIRECTIVES].sort()
  if (found.length === expected.length && found.every((part, i) => part === expected[i])) return []
  return [`${label}: Permissions-Policy diversa da quella attesa (${EXPECTED_PERMISSIONS_DIRECTIVES.join(', ')}).`]
}

/** Intestazioni che devono esserci su **ogni** risposta del sito (compresi 401 e robots.txt). */
function commonProblems(label: string, headers: Headers): string[] {
  const problems: string[] = []
  if (!/noindex/i.test(headers.get('x-robots-tag') ?? '')) problems.push(`${label}: manca X-Robots-Tag con noindex.`)
  if (!(headers.get('content-security-policy') ?? '').includes("default-src 'self'")) problems.push(`${label}: manca la Content-Security-Policy.`)
  if ((headers.get('x-content-type-options') ?? '').toLowerCase() !== 'nosniff') problems.push(`${label}: manca X-Content-Type-Options: nosniff.`)
  problems.push(...permissionsPolicyProblems(label, headers))
  if (headers.has('set-cookie')) problems.push(`${label}: la risposta imposta un cookie (il sito non ne usa).`)
  return problems
}

/** Risposta a una richiesta **senza** password: deve essere 401 con la richiesta di password. */
export function checkUnauthorized(label: string, status: number, headers: Headers): string[] {
  const problems = commonProblems(label, headers)
  if (status !== 401) problems.push(`${label}: atteso 401, ricevuto ${status}.`)
  if (!/^Basic\s/i.test(headers.get('www-authenticate') ?? '')) problems.push(`${label}: manca WWW-Authenticate: Basic.`)
  return problems
}

/** `/robots.txt`: pubblico e con `Disallow: /`. */
export function checkRobots(status: number, headers: Headers, body: string): string[] {
  const problems = commonProblems('/robots.txt', headers)
  if (status !== 200) problems.push(`/robots.txt: atteso 200, ricevuto ${status}.`)
  if (!/^Disallow:\s*\/\s*$/m.test(body)) problems.push('/robots.txt: manca "Disallow: /".')
  return problems
}

/** Percorsi provati senza password (nessuno raggiunge PVGIS). */
export const PROTECTED_PATHS = ['/', '/index.html', '/assets/non-esiste.js'] as const

async function get(base: string, path: string): Promise<Response> {
  // Nessun reindirizzamento seguito, nessun cookie, tempo massimo: si guarda la risposta vera.
  return fetch(base + path, { redirect: 'manual', signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'irradia-ci-smoke' } })
}

/** Tutte le verifiche; restituisce i problemi (vuoto = tutto in regola). */
export async function runChecks(base: string): Promise<string[]> {
  const problems: string[] = []
  for (const path of PROTECTED_PATHS) {
    const response = await get(base, path)
    problems.push(...checkUnauthorized(path, response.status, response.headers))
  }
  const robots = await get(base, '/robots.txt')
  problems.push(...checkRobots(robots.status, robots.headers, await robots.text()))
  return problems
}

async function main(): Promise<void> {
  let base: string
  try {
    base = normalizeBaseUrl(process.env.DEPLOY_URL)
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'DEPLOY_URL non valido.')
    process.exitCode = 1
    return
  }
  // Un deploy appena finito può impiegare qualche secondo a rispondere ovunque: fino a 6 tentativi.
  let problems: string[] = ['nessun tentativo eseguito']
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      problems = await runChecks(base)
    } catch {
      problems = ['Il sito non ha risposto (rete o tempo scaduto).']
    }
    if (problems.length === 0) break
    if (attempt < 6) await new Promise((resolve) => setTimeout(resolve, 5_000))
  }
  if (problems.length === 0) {
    console.log('Sito pubblicato: password richiesta, intestazioni e robots.txt in regola.')
  } else {
    for (const problem of problems) console.error(problem)
    process.exitCode = 1
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main()
