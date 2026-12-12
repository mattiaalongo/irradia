import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import PageLayout, { type PageParts } from './PageLayout'

const parts: PageParts = {
  tiltDeg: 35,
  azimuthDeg: 180,
  dials: <span>DIALS</span>,
  location: <span>LOCATION</span>,
  sliders: <span>SLIDERS</span>,
  resultsRef: null,
  resultsBusy: false,
  status: null,
  messages: null,
  hasResults: true,
  stale: false,
  total: <span>TOTAL</span>,
  details: <p className="source">DETAILS</p>,
  method: <details className="method"><summary>METHOD</summary></details>,
}

describe('PageLayout: «Come è calcolata la stima» (#116)', () => {
  const html = renderToStaticMarkup(<PageLayout parts={parts} />)
  const METHOD = '<details class="method"><summary>METHOD</summary></details>'
  const GROUP_START = '<div class="sliders" role="group" aria-label="Impianto">'

  it('sta in fondo alla colonna Parametri, subito dopo il gruppo «Impianto» e fuori da esso', () => {
    // Il gruppo si chiude con il suo contenuto, poi viene la sezione come fratello e poi si chiude `section.params`.
    expect(html).toContain(`${GROUP_START}<span>SLIDERS</span></div>${METHOD}</section>`)
  })

  it('non compare nella colonna dei risultati, dove restano le fonti', () => {
    const more = html.slice(html.indexOf('<div class="results-more">'))
    expect(more).not.toContain('details class="method"')
    expect(more).toContain('DETAILS')
    expect(html.indexOf(METHOD)).toBeLessThan(html.indexOf('<div class="results-more">'))
  })

  it('senza il pezzo non lascia nulla nella colonna Parametri', () => {
    const senza = renderToStaticMarkup(<PageLayout parts={{ ...parts, method: false }} />)
    expect(senza).not.toContain('details class="method"')
    expect(senza).toContain(`${GROUP_START}<span>SLIDERS</span></div></section>`)
  })
})
