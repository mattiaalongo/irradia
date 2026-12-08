/**
 * Pubblicazione su Cloudflare (fase 6): lancia `wrangler deploy` con il valore dell'indirizzo
 * delle tessere (variabile di build `VITE_TILE_URL`) passato anche alla funzione, così la CSP del
 * Worker ammette la stessa origine usata dalla mappa nella build (`dist/`). Vedi `src/shared/tiles.ts`.
 *
 * Uso (dopo `npm run build` con la stessa variabile): `node scripts/deploy.ts [opzioni di wrangler]`,
 * es. `npm run deploy -- --dry-run --outdir <cartella>`. Solo moduli di Node; nessuna shell
 * (gli argomenti non vengono mai interpretati da un interprete di comandi).
 * Credenziali: le legge wrangler da `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`; questo script
 * non le tocca né le stampa.
 */

import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { resolveTileUrl } from '../src/shared/tiles.ts'

/** Argomenti di `wrangler` (senza `wrangler`): deploy, define della costante, opzioni extra. */
export function wranglerArgs(env: Record<string, string | undefined>, extra: readonly string[]): string[] {
  const tileUrl = resolveTileUrl(env.VITE_TILE_URL)
  // `--define nome:valore`: il valore è un'espressione JavaScript, qui una stringa JSON.
  return ['deploy', '--define', `__TILE_URL__:${JSON.stringify(tileUrl)}`, ...extra]
}

function main(): void {
  let args: string[]
  try {
    args = wranglerArgs(process.env, process.argv.slice(2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Configurazione non valida.')
    process.exitCode = 1
    return
  }
  // Il wrangler del lock (node_modules/.bin), non uno scaricato al momento.
  const result = spawnSync('npx', ['--no-install', 'wrangler', ...args], { stdio: 'inherit' })
  process.exitCode = result.status ?? 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
