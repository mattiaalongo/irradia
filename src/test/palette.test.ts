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
/** Variabili che NON sono colori a due valori: carattere e alias (#96). Elenco chiuso. */
const ECCEZIONI = ['--font', '--font-num', '--tooltip-bg', '--tooltip-ink']

/** Contenuto del blocco che segue `selettore {`, con le graffe annidate bilanciate. */
function blocco(css: string, selettore: string): string[] {
  const out: string[] = []
  let da = 0
  for (;;) {
    const i = css.indexOf(selettore, da)
    if (i < 0) return out
    const ap = css.indexOf('{', i)
    let depth = 0
    let j = ap
    for (; j < css.length; j++) {
      if (css[j] === '{') depth++
      else if (css[j] === '}' && --depth === 0) break
    }
    out.push(css.slice(ap + 1, j))
    da = j
  }
}

/** Argomenti di `light-dark(a, b)` (una sola coppia, niente funzioni annidate con virgole oltre a quelle ammesse). */
const COLORE = /^#[0-9a-f]{6}$/i

describe('palette condivisa (#96: light-dark + color-scheme)', () => {
  it('palette.css definisce le variabili necessarie e un solo @font-face di Figtree', () => {
    for (const v of NECESSARIE) expect(palette, v).toMatch(new RegExp(`${v}\\s*:`))
    expect(palette).toMatch(/@font-face/)
    expect(palette).toMatch(/figtree-latin-wght-normal\.woff2/)
  })

  it('nessun CSS di src/ contiene prefers-color-scheme', () => {
    for (const f of ['palette.css', ...ALTRI]) expect(senzaCommenti(leggi(f)), f).not.toMatch(/prefers-color-scheme/)
  })

  it('ogni variabile è definita una sola volta, su :root', () => {
    const radice = blocco(palette, ':root {')
    expect(radice).toHaveLength(1)
    const nomi = [...radice[0].matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1])
    expect(nomi.length).toBeGreaterThan(20)
    expect(new Set(nomi).size, 'nomi duplicati').toBe(nomi.length)
    // Nessuna definizione fuori dal blocco :root.
    const fuori = palette.replace(radice[0], '')
    expect(fuori).not.toMatch(/--[a-z0-9-]+\s*:/i)
  })

  it('ogni variabile di colore è light-dark(<colore>, <colore>), salvo l\'elenco chiuso di eccezioni', () => {
    const radice = blocco(palette, ':root {')[0]
    const defs = [...radice.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)].map((m) => [m[1], m[2].trim()] as const)
    let colori = 0
    for (const [nome, valore] of defs) {
      if (ECCEZIONI.includes(nome)) {
        expect(valore, nome).not.toMatch(/light-dark\(|#[0-9a-f]{3,8}\b/i)
        continue
      }
      const m = valore.match(/^light-dark\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)$/)
      expect(m, `${nome}: ${valore}`).not.toBeNull()
      expect(m![1], `${nome} chiaro`).toMatch(COLORE)
      expect(m![2], `${nome} scuro`).toMatch(COLORE)
      colori++
    }
    expect(colori).toBeGreaterThan(20)
  })

  it('color-scheme: «light dark» su :root e due sole regole [data-theme] che impostano SOLO color-scheme', () => {
    const radice = blocco(palette, ':root {')[0]
    expect(radice).toMatch(/color-scheme:\s*light dark\s*;/)
    const chiaro = blocco(palette, ":root[data-theme='light']")
    const scuro = blocco(palette, ":root[data-theme='dark']")
    expect(chiaro.map((b) => b.trim())).toEqual(['color-scheme: light;'])
    expect(scuro.map((b) => b.trim())).toEqual(['color-scheme: dark;'])
    // Nessun altro uso di data-theme in palette.css.
    expect(palette.match(/data-theme/g)).toHaveLength(2)
  })

  it('light-dark(, color-scheme e data-theme non compaiono in altri CSS', () => {
    for (const f of ALTRI) {
      const css = senzaCommenti(leggi(f))
      expect(css, `${f}: light-dark`).not.toMatch(/light-dark\(/)
      expect(css, `${f}: color-scheme`).not.toMatch(/color-scheme/)
      expect(css, `${f}: data-theme`).not.toMatch(/data-theme/)
    }
  })

  it('nessun altro file CSS definisce variabili della palette né @font-face', () => {
    const nomi = [...palette.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1])
    for (const f of ALTRI) {
      const css = senzaCommenti(leggi(f))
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
