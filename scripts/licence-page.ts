// Pagina delle licenze generata dalla build (fase 6, PR 3, issue #77, decisione D18 del PO).
//
// Come funziona:
// 1. Vite, con `build.license: { fileName: LICENSE_JSON_FILE }`, scrive nel bundle un JSON con
//    nome, versione, identificatore SPDX e testo della licenza dei soli pacchetti di
//    `node_modules` finiti davvero nel JS (codice di Vite 8.3.8, `licensePlugin` in
//    `node_modules/vite/dist/node/chunks/node.js`: legge `license` e il file LICENSE*/COPYING*
//    accanto al `package.json` di ogni modulo incluso).
// 2. Il plugin `licencePagePlugin` (qui sotto), nell'hook `generateBundle` con `order: 'post'`,
//    cioè DOPO il plugin di Vite (che non ha ordine) e dopo la scrittura degli HTML, sostituisce
//    in `licenze.html` il segnaposto con l'elenco, aggiunge i caratteri e il codice di supporto
//    di Vite e Rolldown, e toglie il JSON dal bundle: non viene mai scritto in `dist/`.
// 3. La build FALLISCE (mai una pagina incompleta) se manca il JSON o il segnaposto, se una
//    licenza non è nell'elenco ammesso, se un testo è vuoto o se un carattere `.woff2` emesso non
//    ha una licenza associata.
//
// Logica pura separata dalle letture dei file, così si prova con dati finti
// (`scripts/licence-page.test.ts`). Nessuna dipendenza nuova: solo moduli di Node e tipi di Vite.

import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import type { Plugin } from 'vite'

/** Nome del JSON chiesto a Vite (`build.license.fileName`); tolto dal bundle dal plugin. */
export const LICENSE_JSON_FILE = '.vite/licenses.json'

/** Segnaposto in `licenze.html` che il plugin sostituisce con l'elenco. */
export const LICENCE_PLACEHOLDER = '<!-- irradia:licenses -->'

/** Pagina che contiene l'elenco (nome del file emesso da Vite, relativo a `dist/`). */
export const LICENCE_PAGE_FILE = 'licenze.html'

/**
 * Licenze ammesse per il codice pubblicato (identificatori SPDX). Tutte permissive: chiedono solo
 * di riportare avviso e testo, che è proprio ciò che fa la pagina. Una licenza diversa (es. GPL,
 * LGPL, MPL, "etiche" o mancanti) ferma la build e va portata al PO con l'agente `compliance`
 * (regola di CLAUDE.md sulle licenze delle dipendenze).
 */
export const ALLOWED_LICENCES: ReadonlySet<string> = new Set(['MIT', 'BSD-2-Clause', 'ISC'])

/** Voce del JSON di Vite (`licenseEntries` in `licensePlugin`): `identifier` e `text` facoltativi. */
export interface LicenceEntry {
  name: string
  version: string
  identifier?: string
  text?: string
}

/** Carattere servito dall'app e testo della sua licenza. */
export interface FontLicence {
  family: string
  /** Nomi dei file sorgente in `src/assets/fonts/` di questa famiglia. */
  files: readonly string[]
  identifier: string
  text: string
}

/**
 * File dei caratteri → famiglia e file di licenza in `licenses/` (stessa tabella di
 * `THIRD_PARTY_NOTICES.md`). Barlow Semi Condensed usa il testo di Barlow: è identico bit per bit
 * a `ofl/barlowsemicondensed/OFL.txt` di `google/fonts` (verificato il 17/11/2026, vedi
 * `THIRD_PARTY_NOTICES.md`). Un carattere nuovo va aggiunto qui, altrimenti la build fallisce.
 */
export const FONT_SOURCES: readonly { family: string; files: readonly string[]; licenceFile: string }[] = [
  {
    family: 'Barlow',
    files: ['barlow-latin-400-normal.woff2', 'barlow-latin-500-normal.woff2', 'barlow-latin-600-normal.woff2'],
    licenceFile: 'licenses/OFL-Barlow.txt',
  },
  {
    family: 'Barlow Semi Condensed',
    files: ['barlow-semi-condensed-latin-600-normal.woff2'],
    licenceFile: 'licenses/OFL-Barlow.txt',
  },
  {
    family: 'Figtree',
    files: ['figtree-latin-wght-normal.woff2'],
    licenceFile: 'licenses/OFL-Figtree.txt',
  },
]

/** Errore della pagina delle licenze: il messaggio spiega cosa fare. */
export class LicencePageError extends Error {
  constructor(message: string) {
    super(`Pagina delle licenze: ${message}`)
    this.name = 'LicencePageError'
  }
}

/** Protegge un testo da inserire nell'HTML (contenuto o attributo tra virgolette). */
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/**
 * Legge e controlla il JSON di Vite. Rifiuta ciò che non ha la forma attesa invece di indovinare:
 * se Vite cambia formato la build si ferma.
 */
export function parseLicenceJson(source: string): LicenceEntry[] {
  let data: unknown
  try {
    data = JSON.parse(source)
  } catch {
    throw new LicencePageError('il file delle licenze prodotto da Vite non è JSON valido.')
  }
  if (!Array.isArray(data)) throw new LicencePageError('il file delle licenze di Vite non è un elenco.')
  return data.map((item: unknown, i) => {
    if (typeof item !== 'object' || item === null) throw new LicencePageError(`voce ${i} non valida.`)
    const { name, version, identifier, text } = item as Record<string, unknown>
    if (typeof name !== 'string' || typeof version !== 'string') {
      throw new LicencePageError(`voce ${i} senza nome o versione.`)
    }
    if (identifier !== undefined && typeof identifier !== 'string') throw new LicencePageError(`${name}: identificatore non valido.`)
    if (text !== undefined && typeof text !== 'string') throw new LicencePageError(`${name}: testo non valido.`)
    return { name, version, identifier, text }
  })
}

/** Controlla una voce: licenza ammessa e testo non vuoto. */
export function checkEntry(entry: LicenceEntry): asserts entry is Required<LicenceEntry> {
  const id = entry.identifier?.trim()
  if (!id || !ALLOWED_LICENCES.has(id)) {
    throw new LicencePageError(
      `${entry.name}@${entry.version} ha la licenza «${id ?? 'mancante'}», non ammessa ` +
        `(ammesse: ${[...ALLOWED_LICENCES].join(', ')}). Fermati e fai valutare la licenza al PO prima di pubblicare.`,
    )
  }
  if (!entry.text || entry.text.trim() === '') {
    throw new LicencePageError(`${entry.name}@${entry.version}: manca il testo della licenza.`)
  }
}

/**
 * Associa ogni `.woff2` emesso alla sua famiglia. `emittedFonts` sono i nomi ORIGINALI dei file
 * (`names` degli asset di Rolldown, senza impronta). Un file senza famiglia nota fa fallire la
 * build: un carattere servito senza licenza violerebbe la OFL.
 * Restituisce solo le famiglie effettivamente emesse, nell'ordine di `sources`.
 */
export function fontsInBundle(
  emittedFonts: readonly string[],
  sources: readonly { family: string; files: readonly string[] }[],
): string[] {
  const families = new Set<string>()
  for (const file of emittedFonts) {
    const source = sources.find((s) => s.files.includes(file))
    if (!source) {
      throw new LicencePageError(
        `il carattere «${file}» è nel bundle ma non ha una licenza associata: aggiungilo a FONT_SOURCES ` +
          '(scripts/licence-page.ts) e a THIRD_PARTY_NOTICES.md.',
      )
    }
    families.add(source.family)
  }
  return sources.map((s) => s.family).filter((f) => families.has(f))
}

/**
 * Prima sezione di `node_modules/vite/LICENSE.md` (la licenza di Vite stesso). Il resto del file
 * elenca le dipendenze incluse nel pacchetto `vite` per Node, che non finiscono nel JS dell'app.
 */
export function viteCoreLicence(markdown: string): string {
  const start = markdown.indexOf('# Vite core license')
  const end = markdown.indexOf('# Licenses of bundled dependencies')
  if (start === -1 || end === -1 || end < start) {
    throw new LicencePageError('formato di node_modules/vite/LICENSE.md cambiato: controlla dove finisce la licenza di Vite.')
  }
  const text = markdown.slice(markdown.indexOf('\n', start) + 1, end).trim()
  if (text === '') throw new LicencePageError('licenza di Vite vuota.')
  return text
}

/** Sezione HTML di una voce. */
function entryHtml(title: string, version: string | undefined, identifier: string, text: string): string {
  const heading = version === undefined ? escapeHtml(title) : `${escapeHtml(title)} ${escapeHtml(version)}`
  return [
    '<section class="licence">',
    `  <h2>${heading}</h2>`,
    `  <p class="licence-id">Licenza: ${escapeHtml(identifier)}</p>`,
    `  <pre>${escapeHtml(text)}</pre>`,
    '</section>',
  ].join('\n')
}

export interface LicencePageInput {
  /** Voci del JSON di Vite (pacchetti nel JS). */
  packages: readonly LicenceEntry[]
  /** Codice di supporto di Vite e Rolldown (non è in `node_modules` dell'app, Vite non lo elenca). */
  toolRuntime: readonly LicenceEntry[]
  /** Caratteri effettivamente emessi. */
  fonts: readonly FontLicence[]
}

/** HTML dell'elenco (senza `<html>`): pacchetti, codice di supporto, caratteri. */
export function renderLicences(input: LicencePageInput): string {
  if (input.packages.length === 0) {
    // Senza pacchetti qualcosa non va (React e Leaflet ci sono sempre): niente pagina vuota.
    throw new LicencePageError('il file di Vite non elenca nessun pacchetto.')
  }
  const parts: string[] = []
  for (const entry of [...input.packages, ...input.toolRuntime]) {
    checkEntry(entry)
    parts.push(entryHtml(entry.name, entry.version, entry.identifier, entry.text))
  }
  for (const font of input.fonts) {
    if (font.text.trim() === '') throw new LicencePageError(`${font.family}: manca il testo della licenza.`)
    parts.push(entryHtml(`Carattere ${font.family}`, undefined, font.identifier, font.text.trim()))
  }
  return parts.join('\n')
}

/** Sostituisce il segnaposto (deve comparire una sola volta). */
export function fillLicencePage(html: string, listHtml: string): string {
  const first = html.indexOf(LICENCE_PLACEHOLDER)
  if (first === -1) throw new LicencePageError(`manca il segnaposto ${LICENCE_PLACEHOLDER} in ${LICENCE_PAGE_FILE}.`)
  if (html.indexOf(LICENCE_PLACEHOLDER, first + 1) !== -1) {
    throw new LicencePageError(`il segnaposto ${LICENCE_PLACEHOLDER} compare più di una volta.`)
  }
  // Sostituzione per posizione, non con `replace`: un `$&` nel testo non deve avere effetti.
  return html.slice(0, first) + listHtml + html.slice(first + LICENCE_PLACEHOLDER.length)
}

/** Legge versione e testo di licenza di uno strumento installato (Vite, Rolldown). */
function readToolLicence(rootDir: string, pkg: 'vite' | 'rolldown'): LicenceEntry {
  const dir = `${rootDir}/node_modules/${pkg}`
  const meta = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8')) as { version?: string; license?: string }
  const text =
    pkg === 'vite' ? viteCoreLicence(readFileSync(`${dir}/LICENSE.md`, 'utf8')) : readFileSync(`${dir}/LICENSE`, 'utf8').trim()
  const label = pkg === 'vite' ? 'Vite (codice di supporto nel JS)' : 'Rolldown (codice di supporto nel JS)'
  return { name: label, version: meta.version ?? '', identifier: meta.license, text }
}

/**
 * Plugin di Vite che completa `licenze.html`. Va usato insieme a
 * `build: { license: { fileName: LICENSE_JSON_FILE } }`.
 */
export function licencePagePlugin(rootDir: string): Plugin {
  return {
    name: 'irradia-licence-page',
    apply: 'build',
    generateBundle: {
      // `post`: dopo `vite:license` (che emette il JSON) e `vite:build-html` (che emette gli HTML),
      // entrambi senza ordine. Verificato sulla build: senza `post` il JSON non c'è ancora.
      order: 'post',
      handler(_options, bundle) {
        const json = bundle[LICENSE_JSON_FILE]
        if (!json || json.type !== 'asset') {
          this.error(new LicencePageError(`Vite non ha prodotto ${LICENSE_JSON_FILE}: controlla build.license in vite.config.ts.`))
        }
        const page = bundle[LICENCE_PAGE_FILE]
        if (!page || page.type !== 'asset') {
          this.error(new LicencePageError(`manca ${LICENCE_PAGE_FILE} nel bundle: controlla build.rolldownOptions.input.`))
        }
        try {
          const packages = parseLicenceJson(String(json.source))
          const emittedFonts = Object.values(bundle)
            .filter((f) => f.type === 'asset' && f.fileName.endsWith('.woff2'))
            .flatMap((f) => (f.type === 'asset' && f.names.length > 0 ? f.names : [basename(f.fileName)]))
            .map((n) => basename(n))
          const families = fontsInBundle(emittedFonts, FONT_SOURCES)
          const fonts: FontLicence[] = families.map((family) => {
            const source = FONT_SOURCES.find((s) => s.family === family)!
            return {
              family,
              files: source.files,
              identifier: 'OFL-1.1',
              text: readFileSync(`${rootDir}/${source.licenceFile}`, 'utf8'),
            }
          })
          const list = renderLicences({
            packages,
            toolRuntime: [readToolLicence(rootDir, 'vite'), readToolLicence(rootDir, 'rolldown')],
            fonts,
          })
          page.source = fillLicencePage(String(page.source), list)
        } catch (error) {
          this.error(error instanceof Error ? error : new LicencePageError(String(error)))
        }
        // Il JSON serviva solo a generare la pagina: non va pubblicato.
        delete bundle[LICENSE_JSON_FILE]
      },
    },
  }
}
