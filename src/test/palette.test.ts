import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Palette unica (#97): `src/palette.css` è l'UNICA fonte di colori e carattere; app (`index.css`) e
 * pagine documento (`pages/document.css`) la importano. Se un file definisse di nuovo una variabile
 * o un secondo blocco `prefers-color-scheme`, i due aspetti potrebbero divergere in silenzio.
 */
const SRC = join(__dirname, '..')
const leggi = (rel: string) => readFileSync(join(SRC, rel), 'utf8')
/** Commenti tolti: i commenti possono citare nomi e regole senza definirli. */
const senzaCommenti = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')

const palette = senzaCommenti(leggi('palette.css'))
const ALTRI = ['index.css', 'pages/document.css', ...readdirSync(join(SRC, 'ui')).filter((f) => f.endsWith('.css')).map((f) => `ui/${f}`)]

/** Variabili che la palette DEVE definire (quelle usate dalle pagine documento e dai comandi dell'app). */
const NECESSARIE = ['--font', '--sky-top', '--sky-bot', '--paper', '--sheet', '--ink', '--ink2', '--hair', '--link', '--bar', '--focus-ring']

describe('palette condivisa', () => {
  it('palette.css definisce le variabili necessarie e un solo blocco scuro', () => {
    for (const v of NECESSARIE) expect(palette, v).toMatch(new RegExp(`${v}\\s*:`))
    expect(palette.match(/prefers-color-scheme/g)).toHaveLength(1)
    expect(palette).toMatch(/@font-face/)
    expect(palette).toMatch(/figtree-latin-wght-normal\.woff2/)
  })

  it('nessun altro file CSS definisce variabili della palette né contiene prefers-color-scheme', () => {
    const nomi = [...palette.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1])
    expect(nomi.length).toBeGreaterThan(20)
    for (const f of ALTRI) {
      const css = senzaCommenti(leggi(f))
      expect(css, `${f}: prefers-color-scheme`).not.toMatch(/prefers-color-scheme/)
      for (const n of new Set(nomi)) {
        expect(css, `${f}: ridefinisce ${n}`).not.toMatch(new RegExp(`(^|[;{\\s])${n}\\s*:`))
      }
      expect(css, `${f}: @font-face`).not.toMatch(/@font-face/)
    }
  })

  it('index.css e document.css importano palette.css come primo contenuto', () => {
    expect(senzaCommenti(leggi('index.css')).trim()).toMatch(/^@import\s+["'](\.\/)?palette\.css["'];/)
    expect(senzaCommenti(leggi('pages/document.css')).trim()).toMatch(/^@import\s+["']\.\.\/palette\.css["'];/)
  })

  it('document.css non ha colori letterali fuori da @media print', () => {
    let css = senzaCommenti(leggi('pages/document.css'))
    // Toglie i blocchi @media print (con graffe annidate).
    for (;;) {
      const i = css.search(/@media\s+print\s*\{/)
      if (i < 0) break
      let depth = 0
      let j = css.indexOf('{', i)
      for (; j < css.length; j++) {
        if (css[j] === '{') depth++
        else if (css[j] === '}' && --depth === 0) break
      }
      css = css.slice(0, i) + css.slice(j + 1)
    }
    expect(css, 'hex').not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(css, 'funzioni colore').not.toMatch(/\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i)
    // Colori con nome (CanvasText, Canvas e currentColor sono ammessi: seguono il sistema).
    const nomi = 'red|green|blue|black|white|gray|grey|yellow|orange|purple|pink|brown|cyan|magenta|navy|teal|silver|gold|lime|maroon|olive|aqua|fuchsia|transparent'
    expect(css, 'nomi di colore').not.toMatch(new RegExp(`(?:color|background|border[a-z-]*|outline[a-z-]*)\\s*:[^;{}]*\\b(${nomi})\\b`, 'i'))
  })
})
