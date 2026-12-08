import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// Regole sul job di pubblicazione di `.github/workflows/ci.yml`, lette come testo (nessun parser YAML:
// niente dipendenze in più). Motivo: al primo deploy (08/12/2026) l'indirizzo del sito, allora una
// *variabile* dell'ambiente, è comparso in chiaro nel log pubblico, perché GitHub scrive l'elenco
// `env:` di un passo prima di eseguirlo e `::add-mask::` arriva troppo tardi. Ora è un segreto.
const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')

/** Righe che non sono commenti (i commenti possono citare la vecchia variabile per spiegarla). */
const codeLines = workflow.split('\n').filter((line) => !line.trimStart().startsWith('#'))

describe('ci.yml: indirizzo del sito (DEPLOY_URL)', () => {
  it('ogni DEPLOY_URL passato ai passi viene dai segreti', () => {
    const envLines = codeLines.filter((line) => /^\s+DEPLOY_URL:/.test(line))
    expect(envLines.length).toBeGreaterThanOrEqual(2)
    for (const line of envLines) expect(line.trim()).toBe('DEPLOY_URL: ${{ secrets.DEPLOY_URL }}')
  })

  it('la variabile vars.DEPLOY_URL compare solo nella condizione che ferma il deploy', () => {
    const uses = codeLines.filter((line) => line.includes('vars.DEPLOY_URL'))
    expect(uses.map((line) => line.trim())).toEqual(["if: vars.DEPLOY_URL != ''"])
  })

  it('il passo che ferma il deploy esce con errore', () => {
    const start = workflow.indexOf("if: vars.DEPLOY_URL != ''")
    const next = workflow.indexOf('- name:', start)
    expect(workflow.slice(start, next)).toMatch(/exit 1/)
  })

  it('senza segreto DEPLOY_URL ci si ferma prima di pubblicare', () => {
    expect(workflow).toMatch(/if \[ -z "\$DEPLOY_URL" \]; then\n\s+echo "::error[^\n]*\n\s+exit 1/)
  })
})
