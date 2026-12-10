/**
 * Memoria del browser sul dispositivo dell'utente (`localStorage`).
 *
 * Oggi Irradia non salva nulla sul dispositivo: questo modulo serve solo a CANCELLARE le voci lasciate
 * dalle versioni precedenti (decisione D1 del PO del 09/12/2026, issue #94: con un solo aspetto la voce
 * `irradia.look` non è più usata, e un dato non più usato non deve restare sul dispositivo; l'informativa
 * dice che Irradia la cancella alla prima visita).
 *
 * La #96 (tema chiaro/scuro) NON salva nulla: la scelta dura finché la pagina è aperta (decisione D1 del
 * PO del 10/12/2026) e `src/test/noDeviceWrites.test.ts` fa fallire la CI se il codice dell'app scrive sul
 * dispositivo. Se un giorno si ricorderà qualcosa, serve una decisione nuova del PO (informativa e piè di
 * pagina cambierebbero) e la voce NON deve chiamarsi come una di `LEGACY_STORAGE_KEYS` (mai `irradia.look`),
 * altrimenti verrebbe cancellata a ogni avvio.
 *
 * TypeScript puro: nessuna dipendenza da React; la memoria arriva come parametro (sostituibile nei test).
 */

/** Le sole parti di `Storage` che servono: si possono sostituire nei test. */
export type DeviceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/**
 * Voci scritte dalle versioni precedenti e da cancellare. Elenco ESATTO di nomi, mai un prefisso:
 * nessun'altra voce del sito va toccata.
 * - `irradia.look`: aspetto «Strumento»/«Giornata di sole» (#56, PR #60), tolto con la #94.
 */
export const LEGACY_STORAGE_KEYS = ['irradia.look'] as const

/**
 * `window.localStorage`, oppure null se il browser lo nega: in alcuni casi (dati del sito bloccati)
 * anche il solo accesso alla proprietà lancia `SecurityError`.
 */
export function browserStorage(): DeviceStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/**
 * Cancella le voci di `LEGACY_STORAGE_KEYS`, ciascuna nel suo try/catch: se una cancellazione lancia
 * (memoria bloccata) le altre si tentano comunque. Non lancia mai, non scrive in console, non legge i
 * valori e non tocca altre voci. `keys` esiste solo per i test (l'elenco vero oggi ha una voce sola).
 */
export function forgetLegacyKeys(
  storage: Pick<Storage, 'removeItem'> | null | undefined,
  keys: readonly string[] = LEGACY_STORAGE_KEYS,
): void {
  if (!storage) return
  for (const key of keys) {
    try {
      storage.removeItem(key)
    } catch {
      // Memoria non disponibile: nulla da fare, la pagina funziona lo stesso.
    }
  }
}
