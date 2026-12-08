import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** Parti scritte a mano di `licenze.html` (l'elenco delle licenze lo genera la build, `scripts/licence-page.ts`). */
const PAGE = readFileSync(fileURLToPath(new URL('../../licenze.html', import.meta.url)), 'utf8')

describe('pagina delle licenze (parti scritte a mano)', () => {
  it('titolo, introduzione e collegamento all\'informativa', () => {
    expect(PAGE).toContain('<title>Licenze – Irradia</title>')
    expect(PAGE).toContain('<h1>Licenze</h1>')
    expect(PAGE).toContain('Irradia usa queste librerie e questi caratteri. Qui trovi i testi delle loro licenze, che devono accompagnarli.')
    expect(PAGE).toContain('<a href="/informativa" target="_blank" rel="noopener">Informativa sulla privacy</a>')
  })

  it('nessuno script e il segnaposto dell\'elenco c\'è una volta sola', () => {
    expect(PAGE).not.toMatch(/<script\b/i)
    expect(PAGE.match(/<!-- irradia:licenses -->/g)).toHaveLength(1)
  })
})
