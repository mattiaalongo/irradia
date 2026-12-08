/**
 * Frase sulle ombre e sull'effetto spettrale nella nota delle fonti sotto i risultati.
 * Testi approvati dal PO l'11/11/2026 (issue #25). Pura: il testo dipende solo da `usesHorizon`,
 * letto da PVGIS (`Tmy.usesHorizon`).
 */
export function shadingNote(usesHorizon: boolean): string {
  return usesHorizon
    ? "Considera le ombre di montagne e colline (profilo del terreno di PVGIS), non quelle di edifici e alberi vicini. Non considera l'effetto spettrale (±1 %)."
    : "Non considera le ombre di montagne, colline, edifici e alberi né l'effetto spettrale (±1 %)."
}

/**
 * Attribuzione di PVGIS accanto ai risultati (decisione D17 del PO, 08/12/2026, issue #77). Le
 * condizioni d'uso di PVGIS (lette l'08/12/2026) chiedono «Data and calculations based on PVGIS –
 * © European Union, Joint Research Centre» ovunque compaiano i risultati, o il collegamento
 * principale. La frase della nota è: PREFISSO + «PVGIS» collegato a `PVGIS_URL` + SUFFISSO.
 */
export const PVGIS_URL = 'https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis_en'
export const SOURCE_BEFORE_LINK = 'Dati: anno meteorologico tipo di '
export const SOURCE_AFTER_LINK = ' – © Unione europea, Centro comune di ricerca (JRC)'
/**
 * Nome accessibile del collegamento (decisione del PO dell'08/12/2026): come i collegamenti del piè di
 * pagina avvisa che si apre una nuova scheda, ma solo per i lettori di schermo (`aria-label`), per non
 * cambiare la frase visibile approvata. Inizia con il testo visibile «PVGIS» (WCAG 2.5.3, «label in name»).
 */
export const PVGIS_LINK_LABEL = 'PVGIS (si apre in una nuova scheda)'
