import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// Regole sul job di pubblicazione di `.github/workflows/ci.yml`, lette come testo (nessun parser YAML:
// niente dipendenze in più). Motivo: al primo deploy (08/12/2026) l'indirizzo del sito, allora una
// *variabile* dell'ambiente, è comparso in chiaro nel log pubblico, perché GitHub scrive l'elenco
// `env:` di un passo prima di eseguirlo e `::add-mask::` arriva troppo tardi. Ora è un segreto.
const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')

/** Righe che non sono commenti (i commenti possono citare la vecchia variabile per spiegarla). */
const codeLines = workflow.split('\n').filter((line) => !line.trimStart().startsWith('#'))

/** Testo di un'espressione `${{ ... }}` senza spazi, per confronti che non dipendono dalla spaziatura. */
const compact = (text: string): string => text.replace(/\s+/g, '')

// Unica condizione ammessa che legge la vecchia variabile: il passo che ferma il deploy.
const GUARD = "if: vars.DEPLOY_URL != ''"

describe('ci.yml: indirizzo del sito (DEPLOY_URL)', () => {
  it('ogni DEPLOY_URL passato ai passi viene dai segreti', () => {
    const envLines = codeLines.filter((line) => /^\s+DEPLOY_URL\s*:/i.test(line))
    expect(envLines.length).toBeGreaterThanOrEqual(2)
    for (const line of envLines) {
      const value = line.slice(line.indexOf(':') + 1).replace(/\s#.*$/, '')
      expect(compact(value)).toBe('${{secrets.DEPLOY_URL}}')
    }
  })

  it('le variabili (vars) si leggono solo per TILE_URL e nella condizione che ferma il deploy', () => {
    // Qualsiasi forma: vars.X, vars['X'], vars [ "X" ], toJSON(vars), maiuscole diverse
    // (GitHub non distingue le maiuscole nei nomi).
    const uses = codeLines.filter((line) => /\bvars\b/i.test(line))
    const unexpected = uses.filter(
      (line) => line.trim() !== GUARD && !/^\$\{\{\s*vars\.TILE_URL\s*\}\}$/.test(line.slice(line.indexOf(':') + 1).trim()),
    )
    expect(unexpected).toEqual([])
    expect(uses.map((line) => line.trim())).toContain(GUARD)
  })

  it('il passo che ferma il deploy esce con errore e viene prima di ogni passo che pubblica', () => {
    const guard = workflow.indexOf(GUARD)
    const next = workflow.indexOf('- name:', guard)
    expect(workflow.slice(guard, next)).toMatch(/\n\s+exit 1\n/)
    for (const step of ['- name: Scarica il codice\n        if: steps.config', '- name: Pubblica', '- name: Prova del sito pubblicato']) {
      const at = workflow.indexOf(step)
      expect(at, step).toBeGreaterThan(guard)
    }
  })

  it('senza segreto DEPLOY_URL ci si ferma prima di pubblicare', () => {
    expect(workflow).toMatch(/if \[ -z "\$DEPLOY_URL" \]; then\n\s+echo "::error[^\n]*\n\s+exit 1\n\s+fi\n\s+echo "enabled=true"/)
  })
})
