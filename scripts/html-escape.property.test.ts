import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { escapeHtml } from './licence-page.ts'
import { replaceHtmlPlaceholders } from './html-placeholders.ts'

// Proprietà (L2/L3, tester): qualunque nome o email messi nelle pagine statiche restano testo.

/** Decodifica le sole cinque entità prodotte da `escapeHtml` (ordine: `&amp;` per ultimo). */
const unescape = (s: string) =>
  s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&')

describe('escapeHtml (proprietà)', () => {
  it('niente < > " \' nell\'uscita, ogni & è l\'inizio di un\'entità, e si torna al testo di partenza', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (s) => {
        const out = escapeHtml(s)
        expect(out).not.toMatch(/[<>"']/)
        expect(out.replace(/&(amp|lt|gt|quot|#39);/g, '')).not.toContain('&')
        expect(unescape(out)).toBe(s)
      }),
      { numRuns: 300 },
    )
  })

  it('casi fissi: script, virgolette, attributi, entità già scritte', () => {
    const casi = ['<script>alert(1)</script>', '" onmouseover="alert(1)', "' onfocus='x", '&lt;b&gt;', '</title><script>', '<!--', '\u0000<', 'a%IRRADIA_EMAIL%b']
    for (const c of casi) {
      expect(escapeHtml(c)).not.toMatch(/[<>"']/)
      expect(unescape(escapeHtml(c))).toBe(c)
    }
  })
})

describe('replaceHtmlPlaceholders con valori ostili (proprietà)', () => {
  it('il valore finisce nella pagina come testo: nessun tag nuovo, nessun attributo spezzato', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: 'binary' }).filter((v) => !v.includes('%IRRADIA_')),
        (v) => {
          const html = replaceHtmlPlaceholders('<a href="mailto:%IRRADIA_EMAIL%">%IRRADIA_CONTROLLER%</a>', { IRRADIA_EMAIL: v, IRRADIA_CONTROLLER: v }, 'p.html')
          expect(html.match(/</g)).toHaveLength(2)
          expect(html.match(/"/g)).toHaveLength(2)
          expect(html).toContain('<a href="mailto:')
        },
      ),
      { numRuns: 300 },
    )
  })
})
