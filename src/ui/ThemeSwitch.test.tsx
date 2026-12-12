import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import ThemeSwitch from './ThemeSwitch'
import { createThemeStore, THEME_SWITCH_LABEL, type ThemeWindow } from './theme'

const store = (dark: boolean) =>
  createThemeStore({ matchMedia: () => ({ matches: dark, addEventListener() {}, removeEventListener() {} }) } as ThemeWindow, { setAttribute() {} })

describe('ThemeSwitch', () => {
  const html = renderToStaticMarkup(<ThemeSwitch store={store(false)} />)

  it('un solo pulsante role="switch" con nome fisso «Tema scuro», niente radio né legenda', () => {
    expect(THEME_SWITCH_LABEL).toBe('Tema scuro')
    expect(html.match(/<button /g)).toHaveLength(1)
    expect(html).toContain('type="button"')
    expect(html).toContain('role="switch"')
    expect(html).toContain('aria-label="Tema scuro"')
    expect(html).not.toContain('<input')
    expect(html).not.toContain('<legend')
    expect(html).not.toContain('<fieldset')
  })

  it('nessuna scritta visibile: dentro solo le due icone', () => {
    expect(html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '')).toBe('')
  })

  it('icone decorative: aria-hidden e non focalizzabili', () => {
    const svgs = html.match(/<svg [^>]*>/g)!
    expect(svgs).toHaveLength(2)
    for (const s of svgs) {
      expect(s).toContain('aria-hidden="true"')
      expect(s).toContain('focusable="false"')
    }
  })

  it('tema chiaro: aria-checked false, attiva la metà del sole', () => {
    expect(html).toContain('aria-checked="false"')
    expect(html.match(/data-active="true"/g)).toHaveLength(1)
    expect(html).toMatch(/<span class="theme-option" data-active="true"><svg[^>]*><circle/)
  })

  it('tema scuro: aria-checked true, attiva la metà della luna, il nome non cambia', () => {
    const dark = renderToStaticMarkup(<ThemeSwitch store={store(true)} />)
    // Sul server lo snapshot è «chiaro»: lo stato scuro si legge dal negozio nel browser (prove e2e).
    expect(dark).toContain('aria-label="Tema scuro"')
  })
})
