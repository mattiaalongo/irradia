/**
 * Piè di pagina: privacy e avvertenza. Testi approvati dal PO l'08/12/2026 (fase 6, PR 3, decisione
 * D8, issue #77), che sostituiscono quelli del 14/11/2026; seconda frase della privacy cambiata con
 * l'approvazione del PO del 09/12/2026 (#94: un solo aspetto, nulla salvato sul dispositivo). Si
 * modificano qui, in un solo punto;
 * `SiteFooter.test.tsx` li controlla parola per parola.
 *
 * Collegamenti alle pagine statiche `informativa.html` e `licenze.html`: indirizzi senza estensione
 * (`/informativa`, `/licenze`), serviti così da Cloudflare (`html_handling` predefinito,
 * `auto-trailing-slash`) e da `vite preview`. Si aprono in una nuova scheda per non far perdere i
 * parametri inseriti (stanno solo in memoria). `rel="noopener"` e mai `noreferrer`: il Referer non va
 * tolto (regola per OpenStreetMap); `target="_blank"` implica già noopener nei browser moderni, ma
 * scriverlo costa poco ed è esplicito. Testo visibile solo «Informativa sulla privacy» e «Licenze»,
 * sottolineati (decisione del PO dell'08/12/2026, dopo l'unione della PR #86); l'avviso «(si apre in
 * una nuova scheda)» resta nel nome accessibile (`aria-label`, come il collegamento PVGIS), perché chi
 * usa un lettore di schermo non vede che si apre un'altra scheda (WCAG 3.2.5, tecnica G201). Il nome
 * accessibile inizia con il testo visibile (WCAG 2.5.3, «label in name»).
 */
import { CONTACT_EMAIL } from '../shared/contact'

export const PRIVACY_TITLE = 'Privacy.'

export const PRIVACY_BODY =
  'Irradia non ha account, non usa cookie e non conserva i tuoi dati. ' +
  'Sul tuo dispositivo non salva nulla: posizioni e parametri restano nella pagina aperta e spariscono quando la chiudi. ' +
  'Il sito è ospitato da Cloudflare, che riceve il tuo indirizzo IP. ' +
  'Se premi «Usa posizione corrente», il browser può chiederti il permesso e la posizione del dispositivo, calcolata dal browser anche con un servizio di localizzazione di terzi, diventa il punto scelto, senza essere salvata. ' +
  'Per calcolare la produzione, le coordinate scelte (arrotondate a circa 11 m) passano da Cloudflare a PVGIS, ' +
  'il servizio della Commissione europea che fornisce i dati sull\'irraggiamento, che non riceve il tuo indirizzo IP. ' +
  'La mappa scarica le immagini da OpenStreetMap, che riceve il tuo indirizzo IP e la zona che stai guardando.'

export const WARNING_TITLE = 'Avvertenza.'

export const WARNING_BODY =
  'Irradia è un progetto dimostrativo e indipendente, non collegato alla Commissione europea. ' +
  'I valori sono stime calcolate con modelli fisici e dati meteo storici: ' +
  'non sono una consulenza tecnica né una garanzia di produzione. ' +
  'Prima di acquistare o installare un impianto, rivolgiti a un tecnico qualificato.'

export const PRIVACY_PAGE_PATH = '/informativa'
export const LICENCES_PAGE_PATH = '/licenze'
export const PRIVACY_LINK_LABEL = 'Informativa sulla privacy'
export const LICENCES_LINK_LABEL = 'Licenze'
export const NEW_TAB_NOTE = '(si apre in una nuova scheda)'
export const CONTACT_LABEL = 'Contatti:'

function DocumentLink({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noopener" aria-label={`${label} ${NEW_TAB_NOTE}`}>
      {label}
    </a>
  )
}

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <p>
          <strong>{PRIVACY_TITLE}</strong> {PRIVACY_BODY}
        </p>
        <p>
          <strong>{WARNING_TITLE}</strong> {WARNING_BODY}
        </p>
        <p className="site-footer-links">
          <DocumentLink href={PRIVACY_PAGE_PATH} label={PRIVACY_LINK_LABEL} />
          <span aria-hidden="true"> · </span>
          <DocumentLink href={LICENCES_PAGE_PATH} label={LICENCES_LINK_LABEL} />
          <span aria-hidden="true"> · </span>
          {CONTACT_LABEL} <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
      </div>
    </footer>
  )
}
