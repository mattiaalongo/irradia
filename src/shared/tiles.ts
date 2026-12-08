/**
 * Tessere della mappa: unico punto dell'indirizzo, usato dall'interfaccia (`ui/config.ts`, Leaflet)
 * e dalla funzione di produzione (`server/worker.ts`), che ne ricava l'origine da permettere nella
 * Content-Security-Policy (`img-src`). Così mappa e CSP non possono divergere: cambiando
 * l'indirizzo qui cambiano entrambe.
 * Nessuna dipendenza: può essere importato sia dal browser sia dal server.
 *
 * Fonte: OpenStreetMap Foundation, "Tile Usage Policy"
 * (https://operations.osmfoundation.org/policies/tiles/, consultata il 9/11/2026): indirizzo
 * `tile.openstreetmap.org` senza sottodomini a/b/c.
 *
 * Indirizzo configurabile (D7, decisione del PO del 07/12/2026, issue #77): variabile di **build**
 * `VITE_TILE_URL`, letta in un solo modo (`resolveTileUrl`) e passata con la costante
 * `__TILE_URL__` a **entrambe** le compilazioni, così mappa e CSP restano uguali:
 * - interfaccia: `define` in `vite.config.ts`;
 * - funzione di produzione: `--define` di `wrangler deploy`, aggiunto da `scripts/deploy.ts`
 *   con lo stesso valore (ricavato dalla stessa variabile).
 * Un valore non valido fa fallire la build o la pubblicazione, mai il sito già pubblicato.
 * Senza variabile (sviluppo, test, prove e2e) vale il predefinito OSM.
 */

declare const __TILE_URL__: string | undefined

/** Indirizzo delle tessere del server OSM standard (formato {z}/{x}/{y} di Leaflet). */
export const DEFAULT_TILE_URL_TEMPLATE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

/**
 * Origine (`https://host[:porta]`) di un indirizzo di tessere, da usare in una CSP.
 * Accetta solo indirizzi assoluti `https:` senza credenziali: una sorgente diversa (es. `http:`)
 * non deve finire nella CSP per sbaglio. Altrimenti lancia `RangeError`.
 */
export function tileOrigin(template: string = TILE_URL_TEMPLATE): string {
  let url: URL
  try {
    url = new URL(template)
  } catch {
    throw new RangeError('Indirizzo delle tessere non valido.')
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') {
    throw new RangeError('L\'indirizzo delle tessere deve essere https:// e senza credenziali.')
  }
  return url.origin
}

/**
 * Valore effettivo dell'indirizzo delle tessere, dalla variabile di build (testo grezzo,
 * `undefined` o stringa vuota = predefinito OSM). Rifiuta con `RangeError` ciò che non è un
 * indirizzo https assoluto senza credenziali, senza i tre segnaposto `{z}`, `{x}` e `{y}` o con
 * caratteri che uscirebbero dalla direttiva `img-src` della CSP (spazi, punto e virgola, virgole,
 * apici): il valore finisce in un'intestazione HTTP.
 */
export function resolveTileUrl(raw: string | undefined): string {
  if (raw === undefined || raw === '') return DEFAULT_TILE_URL_TEMPLATE
  if (raw !== raw.trim() || /[\s;,'"<>\\]/.test(raw.replace(/[{}]/g, ''))) {
    throw new RangeError('L\'indirizzo delle tessere contiene caratteri non ammessi.')
  }
  tileOrigin(raw)
  // Host solo lettere, cifre, punti e trattini: niente `*` (che nella CSP varrebbe come jolly).
  if (!/^[a-z0-9.-]+$/i.test(new URL(raw).hostname)) {
    throw new RangeError('Il nome del server delle tessere contiene caratteri non ammessi.')
  }
  for (const placeholder of ['{z}', '{x}', '{y}']) {
    if (!raw.includes(placeholder)) {
      throw new RangeError(`L'indirizzo delle tessere deve contenere ${placeholder}.`)
    }
  }
  return raw
}

/** Indirizzo in uso: quello della build (`__TILE_URL__`) o, se assente, il predefinito. */
export const TILE_URL_TEMPLATE: string = resolveTileUrl(typeof __TILE_URL__ === 'string' ? __TILE_URL__ : undefined)
