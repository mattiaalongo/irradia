/**
 * Controllo di `wrangler.jsonc` (fase 6): le regole di sicurezza della pubblicazione stanno nel
 * file di configurazione, e basta toglierne una per aprire il sito o accendere i log. Questo modulo
 * le legge e le verifica; `wrangler-config.test.ts` lo esegue su file vero (che deve essere in
 * regola) e su copie rovinate di proposito (che devono essere rifiutate).
 * Solo funzioni pure, nessuna dipendenza: il JSONC (commenti e virgole finali) si legge con
 * `parseJsonc`, senza pacchetti di terzi.
 */

/**
 * JSONC → valore. Toglie i commenti (di riga e di blocco) e le virgole prima di `}` o `]`, ma **non** tocca ciò
 * che sta dentro le stringhe (un `//` in un indirizzo resta). Lancia `SyntaxError` se il risultato
 * non è JSON valido.
 */
export function parseJsonc(text: string): unknown {
  let out = ''
  let i = 0
  while (i < text.length) {
    const c = text[i]
    const next = text[i + 1]
    if (c === '"') {
      // Stringa: copiata intera, con le sequenze di escape.
      let j = i + 1
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1
      out += text.slice(i, j + 1)
      i = j + 1
    } else if (c === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++
    } else if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2)
      if (end === -1) throw new SyntaxError('Commento non chiuso.')
      i = end + 2
    } else {
      out += c
      i++
    }
  }
  // Virgola finale: una virgola seguita (a parte gli spazi) da `}` o `]`. Si cerca fuori dalle
  // stringhe: le stringhe sono già state copiate intere, quindi le si salta anche qui.
  let clean = ''
  for (let k = 0; k < out.length; k++) {
    const c = out[k]
    if (c === '"') {
      let j = k + 1
      while (j < out.length && out[j] !== '"') j += out[j] === '\\' ? 2 : 1
      clean += out.slice(k, j + 1)
      k = j
    } else if (c === ',' && /^\s*[}\]]/.test(out.slice(k + 1))) {
      // omessa
    } else {
      clean += c
    }
  }
  return JSON.parse(clean)
}

type Obj = Record<string, unknown>
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Nomi di variabili che somigliano a un segreto: non possono stare in `vars` (leggibili da tutti). */
const SECRET_LIKE = /pass|pwd|token|secret|key|credential|auth|signature|private/i

/** Valori `enabled: true` o campionamento acceso in qualunque punto di `observability`. */
function observabilityOn(value: unknown): boolean {
  if (!isObj(value)) return false
  return Object.entries(value).some(
    ([key, v]) => (key === 'enabled' && v === true) || (key === 'head_sampling_rate' && typeof v === 'number' && v > 0) || observabilityOn(v),
  )
}

/**
 * Elenco dei problemi di una configurazione (vuoto = in regola). I messaggi non contengono i
 * valori della configurazione, solo i nomi delle regole.
 */
export function checkWranglerConfig(config: unknown): string[] {
  if (!isObj(config)) return ['La configurazione non è un oggetto.']
  const problems: string[] = []

  if (config.main !== 'src/server/worker.ts') problems.push('main deve essere src/server/worker.ts.')
  if (config.name !== 'irradia') problems.push('name deve essere "irradia" (nome neutro, senza dati personali).')
  if (typeof config.compatibility_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(config.compatibility_date)) {
    problems.push('compatibility_date deve essere una data fissa AAAA-MM-GG.')
  }

  const assets = isObj(config.assets) ? config.assets : {}
  if (assets.directory !== './dist') problems.push('assets.directory deve essere ./dist.')
  if (assets.binding !== 'ASSETS') problems.push('assets.binding deve essere ASSETS (lo usa il Worker).')
  if (assets.run_worker_first !== true) {
    problems.push('assets.run_worker_first deve essere true (anche i file statici passano dalla password).')
  }

  if (config.preview_urls !== false) problems.push('preview_urls deve essere false.')
  if (config.workers_dev !== true) problems.push('workers_dev deve essere true (decisione D1).')

  // Nessun log, traccia o invio di eventi a terzi (D4).
  if (config.observability === undefined) problems.push('observability deve essere dichiarata con enabled: false.')
  if (observabilityOn(config.observability)) problems.push('observability (log, tracce, campionamento) deve restare spenta.')
  for (const key of ['logpush', 'tail_consumers', 'traces']) {
    if (config[key] !== undefined && config[key] !== false) problems.push(`${key} non deve essere attivo.`)
  }

  // Segreti: nessun valore nella configurazione (`vars` è pubblico), solo l'elenco dei nomi richiesti.
  if (config.vars !== undefined) {
    if (!isObj(config.vars)) problems.push('vars deve essere un oggetto.')
    else for (const name of Object.keys(config.vars)) {
      if (SECRET_LIKE.test(name)) problems.push('vars contiene una chiave che somiglia a un segreto (password, token, chiave…).')
    }
  }
  const required = isObj(config.secrets) ? config.secrets.required : undefined
  if (!Array.isArray(required) || !required.includes('SITE_PASSWORD')) {
    problems.push('secrets.required deve elencare SITE_PASSWORD.')
  }

  // Sezioni `env` e collegamenti non previsti: ciascuno potrebbe aggirare le regole sopra.
  if (config.env !== undefined) problems.push('Nessuna sezione env: le regole valgono per la configurazione principale.')
  if (config.routes !== undefined || config.route !== undefined) problems.push('Nessuna route personalizzata prevista.')

  return problems
}
