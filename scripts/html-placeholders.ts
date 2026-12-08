// Segnaposto dei dati di contatto nelle pagine HTML (fase 6, PR 3, issue #77, decisioni D6/D6b).
//
// Le pagine statiche (`informativa.html`, `licenze.html`) non hanno JavaScript e non possono
// leggere `src/shared/contact.ts` da sole: la build scrive i valori al posto dei segnaposto
// `%IRRADIA_CONTROLLER%` e `%IRRADIA_EMAIL%`, con l'HTML protetto. Così nome ed email restano
// in un solo punto del codice.
//
// Regola: un segnaposto `%IRRADIA_…%` sconosciuto, o rimasto dopo la sostituzione, ferma la build
// (e, in `npm run dev`, mostra l'errore nella pagina): meglio un errore che una pagina con un
// segnaposto al posto del contatto.
//
// Il prefisso `IRRADIA_` non è quello di Vite (`VITE_`): il sostituto dei `%VAR%` di Vite li
// ignora, quindi non c'è conflitto con le sue variabili d'ambiente.

import type { Plugin } from 'vite'
import { escapeHtml } from './licence-page.ts'

/** Valori dei segnaposto (nome senza `%`). */
export type PlaceholderValues = Readonly<Record<string, string>>

/** Qualsiasi segnaposto della forma `%IRRADIA_NOME%` (lettere maiuscole, cifre, trattino basso). */
const PLACEHOLDER = /%IRRADIA_([A-Z0-9_]*)%/g

/**
 * Sostituisce i segnaposto con i valori protetti per l'HTML. Lancia un errore per un segnaposto
 * sconosciuto o se resta del testo `%IRRADIA_` non riconosciuto (es. scritto male: `%IRRADIA_email%`).
 */
export function replaceHtmlPlaceholders(html: string, values: PlaceholderValues, page: string): string {
  const unknown = new Set<string>()
  const result = html.replace(PLACEHOLDER, (match, name: string) => {
    const key = `IRRADIA_${name}`
    if (!Object.hasOwn(values, key)) {
      unknown.add(match)
      return match
    }
    return escapeHtml(values[key])
  })
  if (unknown.size > 0) {
    throw new Error(`${page}: segnaposto sconosciuti ${[...unknown].join(', ')} (ammessi: ${Object.keys(values).map((k) => `%${k}%`).join(', ')}).`)
  }
  // Un valore che contenesse `%IRRADIA_` sarebbe protetto solo per l'HTML: lo si rifiuta comunque,
  // così il controllo su `dist/` (nessun `%IRRADIA_` rimasto) resta valido.
  if (result.includes('%IRRADIA_')) {
    throw new Error(`${page}: è rimasto un segnaposto %IRRADIA_… non valido (controlla maiuscole e simboli %).`)
  }
  return result
}

/** Plugin di Vite: vale per tutte le pagine HTML, in build, `npm run dev` e quindi `vite preview`. */
export function htmlPlaceholdersPlugin(values: PlaceholderValues): Plugin {
  return {
    name: 'irradia-html-placeholders',
    transformIndexHtml: {
      // `pre`: prima che Vite elabori l'HTML (link, script, variabili `%VITE_…%`).
      order: 'pre',
      handler(html, ctx) {
        return replaceHtmlPlaceholders(html, values, ctx.path)
      },
    },
  }
}
