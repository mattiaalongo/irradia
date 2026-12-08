/**
 * Impostazioni dell'interfaccia.
 */

import { TILE_URL_TEMPLATE } from '../shared/tiles'

/**
 * Indirizzo di base dell'API PVGIS visto dal browser.
 * È l'intermediario `server/pvgisProxy.ts` (prefisso `PVGIS_PROXY_PREFIX`), che gira le
 * richieste a https://re.jrc.ec.europa.eu/api: PVGIS non invia header CORS, quindi il browser
 * non può chiamarlo direttamente. Lo stesso codice risponde in sviluppo e in anteprima
 * (plugin in `vite.config.ts`) e in produzione (`server/worker.ts`).
 */
export const PVGIS_BASE_URL = '/api/pvgis'

/**
 * Attesa, in millisecondi, dopo l'ultima modifica della posizione prima di scaricare
 * i dati: evita una richiesta per ogni cifra digitata o per ogni passo dello slider.
 */
export const TMY_DEBOUNCE_MS = 800

/*
 * Mappa (fase 5). Fonte: OpenStreetMap Foundation, "Tile Usage Policy"
 * (https://operations.osmfoundation.org/policies/tiles/, consultata il 9/11/2026).
 * La policy chiede: indirizzo `tile.openstreetmap.org` (senza sottodomini a/b/c),
 * attribuzione visibile, nessuno scaricamento massivo, rispetto delle intestazioni di cache.
 */

/**
 * Indirizzo delle tessere del server OSM standard (formato {z}/{x}/{y} di Leaflet). Il valore sta
 * in `shared/tiles.ts`, letto anche dalla funzione di produzione per la Content-Security-Policy.
 */
export const OSM_TILE_URL = TILE_URL_TEMPLATE

/**
 * Attribuzione (HTML) richiesta dalla licenza ODbL e dalla tile usage policy;
 * testo suggerito da https://www.openstreetmap.org/copyright. I link si aprono in una nuova scheda
 * (target=_blank) per non far perdere all'utente i valori già inseriti. Il secondo è la
 * raccomandazione delle condizioni d'uso delle tessere (decisione D19, issue #77): chi vede un
 * errore sulla mappa sa dove segnalarlo. Il Referer verso il sito di OSM non è un problema (solo
 * le richieste delle tessere lo richiedono), ma qui `rel` è solo `noopener`, come nel piè di pagina.
 */
export const OSM_FIXTHEMAP_URL = 'https://www.openstreetmap.org/fixthemap'
export const OSM_FIXTHEMAP_LABEL = 'Segnala un errore nella mappa'
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' +
  ` &middot; <a href="${OSM_FIXTHEMAP_URL}" target="_blank" rel="noopener">${OSM_FIXTHEMAP_LABEL}</a>`

/** Zoom massimo: il server OSM standard produce tessere fino al livello 19 (oltre: errore). */
export const MAP_MAX_ZOOM = 19

/**
 * Vista iniziale: centro dell'Italia (≈ 42,1 N, 12,5 E) con zoom 5, che a una larghezza
 * tipica mostra l'Italia e i paesi vicini. Area del progetto: Italia/Europa (CLAUDE.md).
 */
export const MAP_INITIAL_CENTER = { lat: 42.1, lon: 12.5 } as const
export const MAP_INITIAL_ZOOM = 5
