import { describe, it, expect } from 'vitest'
import { replaceHtmlPlaceholders } from './html-placeholders.ts'

const values = { IRRADIA_CONTROLLER: 'Mario Rossi', IRRADIA_EMAIL: 'contatto@example.invalid' }

describe('replaceHtmlPlaceholders', () => {
  it('sostituisce i segnaposto noti, anche più volte', () => {
    expect(replaceHtmlPlaceholders('<p>%IRRADIA_CONTROLLER% – %IRRADIA_EMAIL% – %IRRADIA_EMAIL%</p>', values, 'x.html')).toBe(
      '<p>Mario Rossi – contatto@example.invalid – contatto@example.invalid</p>',
    )
  })

  it('protegge i valori per l\'HTML (anche dentro un attributo)', () => {
    const html = replaceHtmlPlaceholders('<a href="mailto:%IRRADIA_EMAIL%">%IRRADIA_CONTROLLER%</a>', {
      IRRADIA_CONTROLLER: '<script>x</script> & \'',
      IRRADIA_EMAIL: 'a"b@c',
    }, 'x.html')
    expect(html).toBe('<a href="mailto:a&quot;b@c">&lt;script&gt;x&lt;/script&gt; &amp; &#39;</a>')
  })

  it('non interpreta $& nei valori', () => {
    expect(replaceHtmlPlaceholders('%IRRADIA_EMAIL%', { IRRADIA_EMAIL: '$&$1' }, 'x.html')).toBe('$&amp;$1')
  })

  it('rifiuta un segnaposto sconosciuto e dice quale', () => {
    expect(() => replaceHtmlPlaceholders('%IRRADIA_PHONE%', values, 'informativa.html')).toThrow(
      /informativa\.html: segnaposto sconosciuti %IRRADIA_PHONE%/,
    )
  })

  it('rifiuta un segnaposto scritto male che resterebbe nella pagina', () => {
    expect(() => replaceHtmlPlaceholders('%IRRADIA_email%', values, 'x.html')).toThrow(/rimasto/)
    expect(() => replaceHtmlPlaceholders('%IRRADIA_EMAIL', values, 'x.html')).toThrow(/rimasto/)
  })

  it('rifiuta un valore che reintrodurrebbe un segnaposto', () => {
    expect(() => replaceHtmlPlaceholders('%IRRADIA_EMAIL%', { IRRADIA_EMAIL: '%IRRADIA_X' }, 'x.html')).toThrow(/rimasto/)
  })

  it('lascia invariate le pagine senza segnaposto (index.html, %VITE_…%)', () => {
    const html = '<title>Irradia</title><p>%VITE_X% 100%</p>'
    expect(replaceHtmlPlaceholders(html, values, 'index.html')).toBe(html)
  })
})
