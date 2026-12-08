// Controllo delle pagine documento in `dist/` dopo la build (fase 6, PR 3, issue #77, D9 e D18).
//
// Si esegue dopo la build: `npm run build && npm run check:pages` (nella CI, passo dopo quello
// della dimensione del JS). Gira con `node` puro, senza dipendenze, come `check-bundle-size.ts`.
//
// Perché un controllo separato dalla build: i plugin (`scripts/licence-page.ts`,
// `scripts/html-placeholders.ts`) fermano la build quando sanno di sbagliare; questo script guarda
// il RISULTATO finale, così se un giorno un plugin viene tolto o Vite cambia comportamento (es.
// aggiunge uno script alle pagine solo CSS) la CI se ne accorge lo stesso.
//
// Cosa controlla:
// - `informativa.html` e `licenze.html` esistono, senza `<script>` né `modulepreload` (D9: pagine
//   statiche senza JavaScript);
// - `licenze.html` elenca ogni pacchetto di produzione del lock con la sua versione, la licenza
//   OFL dei caratteri, Vite e Rolldown, e il segnaposto è stato sostituito;
// - nessun `%IRRADIA_` rimasto in nessuna pagina HTML;
// - `dist/.vite/` non esiste (il JSON delle licenze di Vite non va pubblicato).

import { existsSync, readFileSync, readdirSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Pagine documento statiche, relative a `dist/`. */
export const DOCUMENT_PAGES = ['informativa.html', 'licenze.html'] as const

export interface LockPackage {
  name: string
  version: string
}

/**
 * Pacchetti di produzione di `package-lock.json` (formato v2/v3): voci di `packages` senza
 * `dev: true`, esclusa la radice `""`. Il nome è la parte dopo l'ultimo `node_modules/`.
 */
export function productionPackages(lockJson: string): LockPackage[] {
  const lock = JSON.parse(lockJson) as { packages?: Record<string, { version?: string; dev?: boolean }> }
  if (!lock.packages) throw new Error('package-lock.json senza la sezione "packages" (serve lockfileVersion 2 o 3).')
  return Object.entries(lock.packages)
    .filter(([key, meta]) => key !== '' && meta.dev !== true)
    .map(([key, meta]) => ({ name: key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length), version: meta.version ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Problemi di una pagina documento qualsiasi (nessuno script). */
export function checkStaticPage(name: string, html: string): string[] {
  const problems: string[] = []
  if (/<script\b/i.test(html)) problems.push(`${name} contiene uno <script>: le pagine documento devono restare senza JavaScript.`)
  if (/modulepreload/i.test(html)) problems.push(`${name} contiene un modulepreload: le pagine documento devono restare senza JavaScript.`)
  return problems
}

/** Problemi di `licenze.html` rispetto ai pacchetti di produzione attesi. */
export function checkLicencePage(html: string, packages: readonly LockPackage[]): string[] {
  const problems: string[] = []
  for (const p of packages) {
    // Titolo della voce come lo scrive `renderLicences` ("nome versione").
    if (!html.includes(`<h2>${p.name} ${p.version}</h2>`)) {
      problems.push(`licenze.html non elenca ${p.name} ${p.version} (versione del lock).`)
    }
  }
  if (!html.includes('SIL OPEN FONT LICENSE')) problems.push('licenze.html non contiene la licenza dei caratteri (SIL OPEN FONT LICENSE).')
  if (!/<h2>Vite\b/.test(html)) problems.push('licenze.html non contiene la licenza di Vite.')
  if (!/<h2>Rolldown\b/.test(html)) problems.push('licenze.html non contiene la licenza di Rolldown.')
  if (html.includes('irradia:licenses')) problems.push('licenze.html contiene ancora il segnaposto irradia:licenses.')
  return problems
}

/** Problemi di qualsiasi pagina HTML pubblicata (segnaposto dei contatti rimasti). */
export function checkPlaceholders(name: string, html: string): string[] {
  return html.includes('%IRRADIA_') ? [`${name} contiene ancora un segnaposto %IRRADIA_….`] : []
}

/** Tutti i controlli su una cartella `dist/` (letture dal disco qui, logica nelle funzioni sopra). */
export function checkDist(distDir: string, lockJson: string): string[] {
  const problems: string[] = []
  for (const page of DOCUMENT_PAGES) {
    const path = join(distDir, page)
    if (!existsSync(path)) {
      problems.push(`Manca ${path}: esegui prima npm run build.`)
      continue
    }
    const html = readFileSync(path, 'utf8')
    problems.push(...checkStaticPage(page, html))
    if (page === 'licenze.html') problems.push(...checkLicencePage(html, productionPackages(lockJson)))
  }
  if (existsSync(distDir)) {
    for (const file of readdirSync(distDir).filter((f) => f.endsWith('.html'))) {
      problems.push(...checkPlaceholders(file, readFileSync(join(distDir, file), 'utf8')))
    }
  }
  if (existsSync(join(distDir, '.vite'))) {
    problems.push(`Esiste ${join(distDir, '.vite')}: il file delle licenze di Vite non deve essere pubblicato.`)
  }
  return problems
}

function main(): void {
  const problems = checkDist('dist', readFileSync('package-lock.json', 'utf8'))
  const message =
    problems.length === 0
      ? `Pagine documento: OK (${DOCUMENT_PAGES.join(', ')} senza JavaScript, licenze complete, nessun segnaposto).`
      : `Pagine documento: ${problems.length} problemi.\n- ${problems.join('\n- ')}`
  if (problems.length === 0) console.log(message)
  else console.error(message)

  const summaryPath = process.env.GITHUB_STEP_SUMMARY
  if (summaryPath) appendFileSync(summaryPath, `### Pagine documento\n\n${message.replaceAll('\n', '\n\n')}\n\n`)

  if (problems.length > 0) process.exit(1)
}

// Parte solo se lanciato da riga di comando, non quando lo importano i test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
