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
 * Nota per la fase 6: un indirizzo configurabile (es. una variabile di build) andrà letto in un
 * solo posto e passato a entrambi; oggi il valore è fisso.
 */

/** Indirizzo delle tessere del server OSM standard (formato {z}/{x}/{y} di Leaflet). */
export const TILE_URL_TEMPLATE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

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
