import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import ThemeSwitch from './ThemeSwitch'
import { createThemeStore, type ThemeWindow } from './theme'

const store = (dark: boolean) =>
  createThemeStore({ matchMedia: () => ({ matches: dark, addEventListener() {}, removeEventListener() {} }) } as ThemeWindow, { setAttribute() {} })

describe('ThemeSwitch', () => {
  const html = renderToStaticMarkup(<ThemeSwitch store={store(false)} />)

  it('fieldset con legenda «Tema» (solo per i lettori di schermo) e due radio nativi «Chiaro» e «Scuro»', () => {
    expect(html).toMatch(/^<fieldset class="theme-switch"><legend class="visually-hidden">Tema<\/legend>/)
    expect(html.match(/<input type="radio"/g)).toHaveLength(2)
    expect(html).toContain('<span class="visually-hidden">Chiaro</span>')
    expect(html).toContain('<span class="visually-hidden">Scuro</span>')
  })

  it('icone decorative: aria-hidden e non focalizzabili', () => {
    const svgs = html.match(/<svg [^>]*>/g)!
    expect(svgs).toHaveLength(2)
    for (const s of svgs) {
      expect(s).toContain('aria-hidden="true"')
      expect(s).toContain('focusable="false"')
    }
  })

  it('sul server è scelto il chiaro (il tema vero si legge nel browser)', () => {
    expect(html).toMatch(/name="irradia-theme" checked="" value="light"/)
    expect(html).not.toMatch(/checked="" value="dark"/)
  })
})
