/**
 * Disposizione della pagina (issue #56, parte 2; unica dal #94). I pezzi (anteprima, comandi,
 * mappa, slider, risultati, grafico…) sono costruiti UNA volta in App.tsx; `PageLayout` decide solo
 * DOVE metterli: in alto la «scena» (anteprima grande e Risultati con il totale | comandi circolari),
 * sotto due colonne (Parametri: posizione, slider e «Come è calcolata la stima» | grafico e fonti).
 *
 * L'ordine nel DOM è l'ordine visivo (tastiera e lettori di schermo seguono ciò che si vede).
 */

import type { ReactNode, Ref } from 'react'
import PanelPreview from './PanelPreview'
import StaleResults from './StaleResults'

/** Nome accessibile del gruppo degli slider (testo nel prototipo approvato dal PO). */
export const SLIDERS_GROUP_LABEL = 'Impianto'
/** id del titolo visibile «Parametri» (c'è una sola pagina, nessun conflitto). */
const PARAMS_TITLE_ID = 'params-title'

export interface PageParts {
  /** Valori IMMEDIATI dei due angoli, per l'anteprima. */
  readonly tiltDeg: number
  readonly azimuthDeg: number
  /** I due comandi circolari (`div.dials`). */
  readonly dials: ReactNode
  /** Contenuto della scheda Posizione dopo la legenda: mappa e campi lat/lon. */
  readonly location: ReactNode
  /** Il gruppo «Impianto»: potenza totale, perdite e, in fondo, le opzioni avanzate (numero e potenza dei pannelli). */
  readonly sliders: ReactNode
  /** Proprietà della sezione «Risultati» (riferimento per il focus dopo «Riprova», aria-busy). */
  readonly resultsRef: Ref<HTMLElement>
  readonly resultsBusy: boolean
  /** Riga «Scarico…» oppure errore di PVGIS (mai insieme): sta nello spazio di una riga sempre riservato (#101). */
  readonly status: ReactNode
  /** Pulsante «Riprova» ed errore del motore. */
  readonly messages: ReactNode
  /** true se ci sono risultati da mostrare (`total` e `details` hanno senso). */
  readonly hasResults: boolean
  /** Risultati della posizione precedente (#42). */
  readonly stale: boolean
  /** Totale annuo con la sua nota. */
  readonly total: ReactNode
  /** Grafico dei mesi con tabella e nota delle fonti. */
  readonly details: ReactNode
  /**
   * «Come è calcolata la stima» (#116): in fondo alla colonna Parametri, dopo il gruppo «Impianto» (e le sue
   * «Opzioni avanzate»), come fratello del gruppo e non dentro: un testo esplicativo non fa parte dei comandi.
   * Non ha cornice «non aggiornato» (#42): è una spiegazione, non un risultato.
   */
  readonly method: ReactNode
}

/**
 * Due cornici «non aggiornato» (#42): una attorno al totale, una attorno al grafico.
 */
function layout(p: PageParts): ReactNode {
  return (
    <>
      <div className="scene">
        <div className="scene-main">
          <PanelPreview tiltDeg={p.tiltDeg} azimuthDeg={p.azimuthDeg} />
          <section className="results" aria-label="Risultati" ref={p.resultsRef} tabIndex={-1} aria-busy={p.resultsBusy}>
            {/* Spazio di una riga sempre presente (#101): vuoto, senza ruolo né aria-live né focus. */}
            <div className="results-status">{p.status}</div>
            {p.messages}
            {p.hasResults && <StaleResults stale={p.stale}>{p.total}</StaleResults>}
          </section>
        </div>
        <fieldset className="scene-dials">
          <legend>Pannelli</legend>
          {p.dials}
        </fieldset>
      </div>

      <div className="layout">
        <section className="params" aria-labelledby={PARAMS_TITLE_ID}>
          <h2 className="params-title" id={PARAMS_TITLE_ID}>Parametri</h2>
          <fieldset>
            <legend>Posizione</legend>
            {p.location}
          </fieldset>
          <div className="sliders" role="group" aria-label={SLIDERS_GROUP_LABEL}>
            {p.sliders}
          </div>
          {p.method}
        </section>

        <div className="results-more">
          {p.hasResults && <StaleResults stale={p.stale}>{p.details}</StaleResults>}
        </div>
      </div>
    </>
  )
}

/** Disposizione dei pezzi della pagina. */
export default function PageLayout({ parts }: { parts: PageParts }) {
  return layout(parts)
}
