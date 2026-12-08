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

/**
 * Chiavi ammesse al primo livello di `wrangler.jsonc`: **lista bianca**, non nera. Cloudflare
 * aggiunge spesso nuove sezioni (destinazioni dei log, consumatori di eventi, collegamenti a
 * servizi, pianificazioni): con una lista nera ogni novità passerebbe in silenzio, con la lista
 * bianca qualunque chiave nuova fa fallire il test finché qualcuno non la valuta e la aggiunge qui.
 * Esempi così rifiutati: `triggers` (esecuzioni pianificate), `kv_namespaces`, `d1_databases`,
 * `r2_buckets`, `services`, `tail_consumers`, `logpush`, `upload_source_maps` (il codice sorgente
 * caricato da Cloudflare), `placement`, `routes`, `env`, `compatibility_flags` (es. `nodejs_compat`).
 * `vars` e `define` sono ammesse ma controllate sotto.
 */
export const ALLOWED_TOP_LEVEL_KEYS: readonly string[] = [
  '$schema',
  'name',
  'main',
  'compatibility_date',
  'assets',
  'observability',
  'workers_dev',
  'preview_urls',
  'secrets',
  'vars',
  'define',
]

/** Chiavi ammesse in `assets` (lista bianca, stesso motivo). */
export const ALLOWED_ASSETS_KEYS: readonly string[] = ['directory', 'binding', 'run_worker_first', 'not_found_handling']

/** Chiavi ammesse in `secrets`. */
export const ALLOWED_SECRETS_KEYS: readonly string[] = ['required']

/** Nomi di variabili che somigliano a un segreto: non possono stare in `vars` (leggibili da tutti). */
const SECRET_LIKE = /pass|pwd|token|secret|key|credential|auth|signature|private/i

/**
 * Vero se dentro `observability` c'è qualcosa che possa accendere log o tracce. Lista bianca dei
 * valori: sono ammessi solo `false`, oggetti che contengono solo valori ammessi e
 * `head_sampling_rate` numerico pari a 0. Qualunque `true` (es. `logs.invocation_logs`,
 * `traces.enabled`), stringa, elenco (es. destinazioni di esportazione), `null` o campionamento
 * non numerico o maggiore di 0 conta come acceso.
 */
function observabilityOn(value: unknown): boolean {
  if (!isObj(value)) return true
  return Object.entries(value).some(([key, v]) => {
    if (key === 'head_sampling_rate') return typeof v !== 'number' || !(v === 0)
    if (isObj(v)) return observabilityOn(v)
    return v !== false
  })
}

/** Vero se una chiave (a qualunque profondità) di `value` somiglia al nome di un segreto. */
function hasSecretLikeKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasSecretLikeKey)
  if (!isObj(value)) return false
  return Object.entries(value).some(([key, v]) => SECRET_LIKE.test(key) || hasSecretLikeKey(v))
}

/**
 * Elenco dei problemi di una configurazione (vuoto = in regola). I messaggi non contengono i
 * valori della configurazione, solo i nomi delle regole e delle chiavi.
 */
export function checkWranglerConfig(config: unknown): string[] {
  if (!isObj(config)) return ['La configurazione non è un oggetto.']
  const problems: string[] = []

  for (const key of Object.keys(config)) {
    if (!ALLOWED_TOP_LEVEL_KEYS.includes(key)) {
      problems.push(`Chiave non ammessa al primo livello: ${key} (aggiungerla alla lista bianca solo dopo averla valutata).`)
    }
  }

  if (config.main !== 'src/server/worker.ts') problems.push('main deve essere src/server/worker.ts.')
  if (config.name !== 'irradia') problems.push('name deve essere "irradia" (nome neutro, senza dati personali).')
  if (typeof config.compatibility_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(config.compatibility_date)) {
    problems.push('compatibility_date deve essere una data fissa AAAA-MM-GG.')
  }

  if (!isObj(config.assets)) problems.push('assets deve essere un oggetto.')
  const assets = isObj(config.assets) ? config.assets : {}
  for (const key of Object.keys(assets)) {
    if (!ALLOWED_ASSETS_KEYS.includes(key)) problems.push(`Chiave non ammessa in assets: ${key}.`)
  }
  if (assets.directory !== './dist') problems.push('assets.directory deve essere ./dist.')
  if (assets.binding !== 'ASSETS') problems.push('assets.binding deve essere ASSETS (lo usa il Worker).')
  if (assets.run_worker_first !== true) {
    problems.push('assets.run_worker_first deve essere true (anche i file statici passano dalla password).')
  }
  if (assets.not_found_handling !== 'none') {
    problems.push('assets.not_found_handling deve essere "none" (un indirizzo inesistente dà 404, non la pagina).')
  }

  if (config.preview_urls !== false) problems.push('preview_urls deve essere false.')
  if (config.workers_dev !== true) problems.push('workers_dev deve essere true (decisione D1).')

  // Nessun log, traccia o invio di eventi a terzi (D4).
  if (!isObj(config.observability) || config.observability.enabled !== false) {
    problems.push('observability deve essere dichiarata con enabled: false (il booleano, non un altro valore).')
  } else if (observabilityOn(config.observability)) {
    problems.push('observability (log, tracce, campionamento, esportazioni) deve restare spenta.')
  }

  // Segreti: nessun valore nella configurazione (`vars` è pubblico), solo l'elenco dei nomi richiesti.
  if (config.vars !== undefined) {
    if (!isObj(config.vars)) problems.push('vars deve essere un oggetto.')
    else if (hasSecretLikeKey(config.vars)) {
      problems.push('vars contiene una chiave che somiglia a un segreto (password, token, chiave…), anche annidata.')
    }
  }
  if (config.secrets !== undefined && isObj(config.secrets)) {
    for (const key of Object.keys(config.secrets)) {
      if (!ALLOWED_SECRETS_KEYS.includes(key)) problems.push(`Chiave non ammessa in secrets: ${key}.`)
    }
  }
  const required = isObj(config.secrets) ? config.secrets.required : undefined
  if (!Array.isArray(required) || !required.includes('SITE_PASSWORD')) {
    problems.push('secrets.required deve elencare SITE_PASSWORD.')
  }

  // `__TILE_URL__` arriva al Worker solo da `scripts/deploy.ts` (stessa variabile della mappa): un
  // valore fisso qui farebbe divergere CSP e mappa.
  if (config.define !== undefined) {
    if (!isObj(config.define)) problems.push('define deve essere un oggetto.')
    else if (Object.keys(config.define).some((key) => key.includes('__TILE_URL__'))) {
      problems.push('define non deve impostare __TILE_URL__ (lo passa scripts/deploy.ts).')
    }
  }

  return problems
}
