import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { handlePvgisProxy, PVGIS_PROXY_MAX_BYTES, PVGIS_PROXY_TIMEOUT_MS } from '../server/pvgisProxy'
import { DEFAULT_TILE_URL_TEMPLATE } from '../shared/tiles'
import { pointFromMap } from '../ui/mapArea'

/**
 * Informativa sulla privacy (`informativa.html`, fase 6, PR 3, issue #77, decisione D9).
 *
 * Il testo è stato APPROVATO DAL PO parola per parola. Questo test lo blocca con l'impronta SHA-256
 * del testo normalizzato (tag tolti, spazi compressi, commenti ignorati): chi lo modifica, anche solo
 * per una virgola, fa fallire il test. Non è un ostacolo da aggirare aggiornando l'impronta: ogni
 * modifica all'informativa richiede una NUOVA APPROVAZIONE DEL PO, che si annota qui sotto con la data
 * (`APPROVED_ON`) insieme alla nuova impronta.
 *
 * Il test legge il file sorgente (con i segnaposto `%IRRADIA_…%`), non quello costruito: così non
 * dipende dal nome e dall'email veri, che il PO scrive in `src/shared/contact.ts`.
 */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const PAGE = readFileSync(`${ROOT}informativa.html`, 'utf8')

/**
 * Data dell'ultima approvazione del PO del testo (anche scritta nella pagina: «Ultimo aggiornamento»).
 * Approvazioni: 08/12/2026 (testo iniziale, #77); 09/12/2026 (un solo aspetto, voce `irradia.look`
 * cancellata e non più salvata, #94); 11/12/2026 (posizione del dispositivo, «Usa posizione corrente», #99).
 */
const APPROVED_ON = '11 dicembre 2026'
/** SHA-256 del testo approvato (vedi `normalizedText`). */
const APPROVED_SHA256 = '5c7bea2c09f753c921753ddcb29350468d4fb81c3dd9449f9a35a619d76ca5b1'

/** Testo visibile: commenti e `<head>` tolti, blocchi separati da uno spazio, tag in linea tolti, spazi compressi. */
function normalizedText(html: string): string {
  const body = html.replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<body[^>]*>/i, '')
  return body
    .replace(/<\/?(?:p|h1|h2|h3|li|ul|header|main|footer|section|div|body|html)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const text = normalizedText(PAGE)

/**
 * Voci lasciate dalle versioni precedenti, lette dal sorgente di `src/ui/deviceStorage.ts`
 * (`LEGACY_STORAGE_KEYS`): importare quel modulo porterebbe `window` e `Storage` nei tipi di questo
 * test (che non ha il DOM, `tsconfig.node.json`).
 */
const LEGACY_STORAGE_KEYS = [
  ...(/export const LEGACY_STORAGE_KEYS = \[([^\]]*)\] as const/.exec(
    readFileSync(`${ROOT}src/ui/deviceStorage.ts`, 'utf8'),
  )?.[1] ?? '').matchAll(/'([^']+)'/g),
].map((m) => m[1])

describe('informativa sulla privacy', () => {
  it('il testo è quello approvato dal PO (impronta SHA-256): ogni modifica richiede una nuova approvazione', () => {
    const sha = createHash('sha256').update(text, 'utf8').digest('hex')
    expect(
      sha,
      `Il testo di informativa.html è cambiato. È un documento legale approvato dal PO (${APPROVED_ON}): ` +
        `non si modifica senza una nuova approvazione. Se il PO ha approvato la modifica, aggiorna ` +
        `APPROVED_SHA256 e APPROVED_ON in questo file.`,
    ).toBe(APPROVED_SHA256)
  })

  it('data dell\'ultimo aggiornamento = data di approvazione, titolo della scheda e della pagina', () => {
    expect(text).toContain(`Ultimo aggiornamento: ${APPROVED_ON}`)
    expect(PAGE).toContain('<title>Informativa sulla privacy – Irradia</title>')
    expect(PAGE).toContain('<h1>Informativa sulla privacy di Irradia</h1>')
  })

  it('nessuno script e nessun collegamento esterno senza target e noopener', () => {
    expect(PAGE).not.toMatch(/<script\b/i)
    expect(PAGE).not.toContain('noreferrer')
    for (const tag of PAGE.match(/<a\s[^>]*>/g) ?? []) {
      if (/href="https?:/.test(tag) || tag.includes('href="/licenze"')) {
        expect(tag, tag).toContain('target="_blank"')
        expect(tag, tag).toContain('rel="noopener"')
      }
    }
  })

  it('il titolare e l\'email vengono dai segnaposto di src/shared/contact.ts', () => {
    expect(PAGE).toContain('%IRRADIA_CONTROLLER%')
    expect(PAGE).toContain('href="mailto:%IRRADIA_EMAIL%"')
    expect(PAGE).not.toMatch(/\[(NOME|EMAIL DEDICATA)\]/)
  })

  // Ancore: ciò che l'informativa afferma deve restare vero per il codice.
  it('la voce che l\'informativa dice di cancellare è quella che il codice cancella (irradia.look)', () => {
    expect(LEGACY_STORAGE_KEYS, 'LEGACY_STORAGE_KEYS non trovata in deviceStorage.ts').toEqual(['irradia.look'])
    for (const key of LEGACY_STORAGE_KEYS) expect(PAGE).toContain(`voce «<code>${key}</code>»`)
    expect(text).toContain('non salva nulla nella memoria del browser')
  })

  it('«4 decimali (circa 11 m)»: l\'intermediario accetta 4 decimali e rifiuta il quinto, la mappa arrotonda a 4', async () => {
    expect(text).toContain('arrotondate a 4 decimali (circa 11 m)')
    const calls: string[] = []
    const deps = {
      fetch: (async (input: unknown) => {
        calls.push(String(input))
        return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
      }) as unknown as typeof fetch,
      userAgent: 'test',
      timeoutMs: PVGIS_PROXY_TIMEOUT_MS,
      maxBytes: PVGIS_PROXY_MAX_BYTES,
    }
    const url = (lat: string) => `https://irradia.test/api/pvgis/v5_3/tmy?lat=${lat}&lon=12.4964&usehorizon=1&outputformat=json`
    expect((await handlePvgisProxy(new Request(url('41.9028')), deps)).status).toBe(200)
    expect((await handlePvgisProxy(new Request(url('41.90281')), deps)).status).toBe(400)
    expect(calls).toHaveLength(1)
    const p = pointFromMap(41.902812345, 12.496412345)
    expect(p).toEqual({ ok: true, lat: 41.9028, lon: 12.4964 })
  })

  it('il server delle tessere è quello di OpenStreetMap che l\'informativa nomina', () => {
    expect(new URL(DEFAULT_TILE_URL_TEMPLATE.replace('{z}/{x}/{y}', '0/0/0')).hostname.endsWith('openstreetmap.org')).toBe(true)
    expect(text).toContain('OpenStreetMap Foundation')
    expect(text).toContain('https://osmfoundation.org/wiki/Privacy_Policy')
  })
})
