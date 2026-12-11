import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CONTACT_EMAIL } from '../shared/contact'
import SiteFooter, { PRIVACY_BODY, PRIVACY_TITLE, WARNING_BODY, WARNING_TITLE } from './SiteFooter'

const html = renderToStaticMarkup(<SiteFooter />)

describe('SiteFooter', () => {
  it('testo della privacy approvato dal PO l\'08/12/2026 (D8) e modificato il 09/12/2026 (#94) e l\'11/12/2026 (#99), parola per parola', () => {
    expect(PRIVACY_TITLE).toBe('Privacy.')
    expect(PRIVACY_BODY).toBe(
      'Irradia non ha account, non usa cookie e non conserva i tuoi dati. Sul tuo dispositivo non salva nulla: posizioni e parametri restano nella pagina aperta e spariscono quando la chiudi. Il sito è ospitato da Cloudflare, che riceve il tuo indirizzo IP. Se premi «Usa posizione corrente», il browser può chiederti il permesso e la posizione del dispositivo, calcolata dal browser anche con un servizio di localizzazione di terzi, diventa il punto scelto, senza essere salvata. Per calcolare la produzione, le coordinate scelte (arrotondate a circa 11 m) passano da Cloudflare a PVGIS, il servizio della Commissione europea che fornisce i dati sull\'irraggiamento, che non riceve il tuo indirizzo IP. La mappa scarica le immagini da OpenStreetMap, che riceve il tuo indirizzo IP e la zona che stai guardando.',
    )
  })

  it('avvertenza approvata dal PO l\'08/12/2026 (D8), parola per parola', () => {
    expect(WARNING_TITLE).toBe('Avvertenza.')
    expect(WARNING_BODY).toBe(
      'Irradia è un progetto dimostrativo e indipendente, non collegato alla Commissione europea. I valori sono stime calcolate con modelli fisici e dati meteo storici: non sono una consulenza tecnica né una garanzia di produzione. Prima di acquistare o installare un impianto, rivolgiti a un tecnico qualificato.',
    )
  })

  it('è un <footer> con due paragrafi a titolo in grassetto e la riga dei collegamenti', () => {
    expect(html).toMatch(/^<footer class="site-footer"><div class="site-footer-inner"><p><strong>Privacy\.<\/strong> Irradia non ha account/)
    expect(html).toContain('<p><strong>Avvertenza.</strong> Irradia è un progetto dimostrativo')
  })

  it('riga dei collegamenti: informativa, licenze (nuova scheda solo nel nome accessibile) e contatti', () => {
    // Decisione del PO dell'08/12/2026: il testo visibile è solo il nome della pagina.
    expect(html).toContain(
      '<a href="/informativa" target="_blank" rel="noopener" aria-label="Informativa sulla privacy (si apre in una nuova scheda)">Informativa sulla privacy</a>',
    )
    expect(html).toContain(
      '<a href="/licenze" target="_blank" rel="noopener" aria-label="Licenze (si apre in una nuova scheda)">Licenze</a>',
    )
    expect(html).toContain(`Contatti: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>`)
  })

  it('mai noreferrer (il Referer non va tolto: regola per OpenStreetMap)', () => {
    expect(html).not.toContain('noreferrer')
  })

  it('i separatori decorativi sono nascosti ai lettori di schermo', () => {
    expect(html.match(/<span aria-hidden="true"> · <\/span>/g)).toHaveLength(2)
  })
})
