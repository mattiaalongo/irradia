# Schermate del README

Immagini mostrate nel `README.md` principale (decisione D20 del PO dell'08/12/2026).
A differenza delle cartelle `pr-<n>/`, questa cartella segue il README: quando
l'interfaccia cambia, le immagini si rifanno con gli **stessi nomi** (la storia git
conserva le versioni precedenti).

| File | Tema | Viewport | Scala |
|---|---|---|---|
| `desktop-light.png` | chiaro (in cima al README) | 1440×1260 | 1 |
| `desktop-dark.png` | scuro | 1440×1260 | 1 |
| `phone-light-map.png` | chiaro, telefono con «Scegli sulla mappa» aperta | 390×844 (telefono, tocco) | 1 |

Dalla #94 (09/12/2026) l'app ha un solo aspetto (ex «Giornata di sole»): i nomi non
hanno più il prefisso `a-`/`b-` dell'aspetto. Le immagini precedenti (aspetti A e B,
08/12/2026) restano nella storia git.

## Come sono state fatte (09/12/2026, #94; prima versione 08/12/2026)

1. `npm run build` **senza** `VITE_TILE_URL` (vale l'indirizzo predefinito delle
   tessere OpenStreetMap), poi `npx vite preview --port <porta> --strictPort`.
2. Chromium con Playwright, script **fuori dal repository** (non versionato):
   lingua `it-IT`, fuso `Europe/Rome`, tema con `colorScheme` (un solo contesto per
   le due immagini da computer, `emulateMedia` per passare allo scuro).
3. **PVGIS simulato** con `page.route('**/api/pvgis/**')` che risponde con
   `src/engine/__fixtures__/pvgis-tmy-roma.json`: posizione e parametri predefiniti
   (Roma centro), totale annuo 6.498 kWh. Nessuna richiesta a PVGIS.
4. **Tessere OpenStreetMap vere**, nel rispetto delle condizioni d'uso
   (operations.osmfoundation.org/policies/tiles): User-Agent e Referer del browser
   **non modificati**, solo la vista e lo zoom iniziali, nessun prescaricamento,
   un solo scatto per immagine (in tutto alcune decine di tessere). **Mai spostare
   o zoomare la mappa in automatico** (la politica d'uso conta come scaricamento in
   blocco i browser automatici che lo fanno); meglio un solo contesto del browser
   per tutte le immagini, così la cache è condivisa; rifare le schermate solo
   quando l'interfaccia cambia. Nell'ambiente
   cloud servono `tile.openstreetmap.org` tra i siti consentiti e l'autorizzazione
   del PO.
5. Prima dello scatto: tutte le tessere caricate, `document.fonts.ready`, nessuna
   etichetta «Valori della posizione precedente», mouse fuori dagli elementi,
   nessun focus. Si scatta **solo il viewport**: il piè di pagina resta fuori. Sul
   telefono la pagina è scorsa fino a poco sopra il riquadro «Posizione».
6. Ottimizzazione senza perdita con Pillow (`optimize=True`), che scrive solo i
   blocchi `IHDR`, `IDAT` e `IEND`: nessun metadato (testo, data, programma).

## Controlli prima del commit

- **Scala 1, non 2**: a scala 2 (e 1,5) Leaflet lascia una fessura chiara di un
  pixel fra due righe di tessere; si controlla cercando righe della mappa molto più
  chiare di quelle vicine.
- Attribuzione «© OpenStreetMap contributors» leggibile in ogni immagine.
- Nessun indirizzo del sito, `localhost`, percorso o dato personale; solo coordinate
  di città.
- Peso ≤ 450 kB per immagine e ≤ 1,2 MB in tutto.
- Blocchi PNG solo `IHDR`, `IDAT`, `IEND`.
- Licenza e attribuzione: vedi la sezione OpenStreetMap di `THIRD_PARTY_NOTICES.md`.
