import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { avvio, contrasto, orologioFermo, totale } from './helpers'

// Interruttore chiaro/scuro (#96, decisione D1 del PO del 10/12/2026): due radio nativi «Chiaro»/«Scuro»
// in un gruppo «Tema»; senza scelta l'app segue il sistema (nessun `data-theme`), una scelta mette
// `data-theme` su <html> fino al ricaricamento; nulla viene salvato sul dispositivo; le pagine documento
// non sono toccate. Le variabili della palette sono `light-dark(...)`: si leggono SEMPRE come colori
// calcolati dal browser (elemento sonda), mai come testo grezzo.

const gruppo = (page: Page) => page.getByRole('group', { name: 'Tema', exact: true })
const radio = (page: Page, nome: 'Chiaro' | 'Scuro') => page.getByRole('radio', { name: nome, exact: true })

/** Nomi di tutte le variabili definite su :root in palette.css (unica fonte: il file stesso). */
const VARIABILI = [...new Set([...readFileSync('src/palette.css', 'utf-8').matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((m) => m[1]))]

/** Colore calcolato di ogni variabile della palette (sonda inserita nella pagina, `var(--x)` come colore). */
async function palette(page: Page): Promise<Record<string, string>> {
  return page.evaluate((nomi) => {
    const out: Record<string, string> = {}
    for (const v of nomi) {
      const e = document.createElement('i')
      e.style.color = `var(${v})`
      document.body.appendChild(e)
      out[v] = getComputedStyle(e).color
      e.remove()
    }
    return out
  }, VARIABILI)
}

const colorScheme = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)
const dataTheme = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-theme'))

test('la lista delle variabili letta da palette.css è completa (anti verde falso)', () => {
  expect(VARIABILI.length).toBeGreaterThan(25)
  for (const v of ['--ink', '--paper', '--sky-top', '--sky-bot', '--focus-ring', '--bar']) expect(VARIABILI).toContain(v)
})

test('ogni colore ha i due argomenti di light-dark nell\'ordine giusto (chiaro più chiaro del scuro, o il contrario per testo e segni)', async ({ page, pvgis }) => {
  // Intercetta lo scambio degli argomenti anche per colori che nessuna prova di contrasto misura (es. --ground).
  await orologioFermo(page)
  await page.emulateMedia({ colorScheme: 'light' })
  await avvio(page, pvgis)
  const chiaro = await palette(page)
  await page.emulateMedia({ colorScheme: 'dark' })
  const scuro = await palette(page)
  const lum = (c: string) => {
    const n = c.match(/-?\d*\.?\d+/g)!.map(Number).slice(0, 3)
    const f = (x: number) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)
    return 0.2126 * f(n[0]) + 0.7152 * f(n[1]) + 0.0722 * f(n[2])
  }
  const piuChiaroInChiaro = ['--paper', '--sheet', '--face', '--sky-top', '--sky-bot', '--hair', '--ground']
  const piuScuroInChiaro = ['--ink', '--ink2', '--line', '--edge', '--focus-ring', '--link', '--bar', '--thumb-edge', '--plate', '--cell', '--error']
  // Eccezioni volute: nel tema scuro --cell, --bar, --link sono più chiari del fondo scuro (testo/segni su fondo scuro).
  for (const v of piuChiaroInChiaro) expect(lum(chiaro[v]), v).toBeGreaterThan(lum(scuro[v]))
  for (const v of piuScuroInChiaro.filter((x) => !['--thumb-edge', '--plate'].includes(x))) expect(lum(chiaro[v]), v).toBeLessThan(lum(scuro[v]))
})

test.describe('apertura', () => {
  for (const [sistema, atteso] of [['light', 'Chiaro'], ['dark', 'Scuro']] as const) {
    test(`sistema ${sistema}: nessun data-theme, scelto «${atteso}», nome e legenda accessibili`, async ({ page, pvgis }) => {
      await page.emulateMedia({ colorScheme: sistema })
      await orologioFermo(page)
      await avvio(page, pvgis)
      expect(await dataTheme(page)).toBeNull()
      expect(await colorScheme(page)).toBe('light dark')
      await expect(gruppo(page)).toBeVisible()
      await expect(page.getByRole('radio')).toHaveCount(2)
      await expect(radio(page, 'Chiaro')).toBeChecked({ checked: sistema === 'light' })
      await expect(radio(page, 'Scuro')).toBeChecked({ checked: sistema === 'dark' })
      expect(atteso).toBe(sistema === 'light' ? 'Chiaro' : 'Scuro')
      // Albero di accessibilità: legenda come nome del gruppo, nomi dei radio senza testo delle icone.
      await expect(gruppo(page)).toMatchAriaSnapshot(`
        - group "Tema":
          - radio "Chiaro"
          - radio "Scuro"
      `)
      // Le icone non entrano nel nome accessibile.
      await expect(page.locator('.theme-option svg[aria-hidden="true"]')).toHaveCount(2)
    })
  }
})

test.describe('tema forzato contro il sistema opposto', () => {
  for (const [sistema, forzato, nome] of [['light', 'dark', 'Scuro'], ['dark', 'light', 'Chiaro']] as const) {
    test(`sistema ${sistema}, scelta «${nome}»: stessi colori del tema naturale, diversi dal sistema`, async ({ page, pvgis }) => {
      await orologioFermo(page)
      await page.emulateMedia({ colorScheme: sistema })
      await avvio(page, pvgis)
      const delSistema = await palette(page)
      // Tema naturale = sistema uguale al forzato, senza attributo.
      await page.emulateMedia({ colorScheme: forzato })
      expect(await dataTheme(page)).toBeNull()
      const naturale = await palette(page)
      const fondoNaturale = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
      await page.emulateMedia({ colorScheme: sistema })
      expect(await palette(page)).toEqual(delSistema)

      await radio(page, nome).check()
      expect(await dataTheme(page)).toBe(forzato)
      expect(await colorScheme(page)).toBe(forzato)
      await expect(radio(page, nome)).toBeChecked()
      const forzata = await palette(page)
      expect(forzata).toEqual(naturale)
      // Anti verde falso: le due palette devono davvero differire (tutte le voci a parte quelle uguali per costruzione).
      const diverse = VARIABILI.filter((v) => forzata[v] !== delSistema[v])
      expect(diverse.length).toBeGreaterThan(20)
      for (const v of ['--ink', '--paper', '--sky-top', '--sky-bot', '--focus-ring', '--bar', '--sheet']) expect(forzata[v], v).not.toBe(delSistema[v])
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(fondoNaturale)
    })
  }

  test('ogni valore calcolato è un colore leggibile (mai testo grezzo light-dark)', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    for (const [v, c] of Object.entries(await palette(page))) expect(c, v).toMatch(/^(rgba?\(|color\()/)
    // `luminanza` rifiuta il testo grezzo di una variabile non calcolata.
    for (const grezzo of ['light-dark(#fff, #000)', '#0e2a4a', 'var(--ink)', '']) {
      expect(() => contrasto(grezzo, 'rgb(0, 0, 0)'), grezzo).toThrow()
    }
    expect(contrasto('rgb(255, 255, 255)', 'rgb(0, 0, 0)')).toBeCloseTo(21, 5)
  })

  test('scelta ripetuta e alternata: sempre coerente, nessun errore in console', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const chiaro = await palette(page)
    for (let i = 0; i < 6; i++) {
      await radio(page, 'Scuro').click()
      await radio(page, 'Scuro').click()
      await radio(page, 'Chiaro').click()
    }
    expect(await dataTheme(page)).toBe('light')
    expect(await palette(page)).toEqual(chiaro)
    await radio(page, 'Scuro').dblclick()
    expect(await dataTheme(page)).toBe('dark')
    await expect(radio(page, 'Scuro')).toBeChecked()
    await expect(radio(page, 'Chiaro')).not.toBeChecked()
  })
})

test.describe('sistema che cambia durante la visita', () => {
  test('senza scelta la pagina segue il sistema (colori e radio); dopo una scelta no', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await page.emulateMedia({ colorScheme: 'light' })
    await avvio(page, pvgis)
    const chiaro = await palette(page)
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(radio(page, 'Scuro')).toBeChecked()
    const scuro = await palette(page)
    expect(scuro['--ink']).not.toBe(chiaro['--ink'])
    expect(await dataTheme(page)).toBeNull()
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(radio(page, 'Chiaro')).toBeChecked()
    expect(await palette(page)).toEqual(chiaro)

    // Ora l'utente sceglie «Scuro»: il sistema torna a cambiare e la pagina resta scura.
    await radio(page, 'Scuro').click()
    expect(await palette(page)).toEqual(scuro)
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.emulateMedia({ colorScheme: 'light' })
    expect(await palette(page)).toEqual(scuro)
    await expect(radio(page, 'Scuro')).toBeChecked()
    await expect(radio(page, 'Chiaro')).not.toBeChecked()
    expect(await dataTheme(page)).toBe('dark')
  })
})

test.describe('tastiera', () => {
  test('Tab arriva al gruppo (primo punto di sosta), le frecce cambiano il tema, Tab esce', async ({ page, pvgis }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.locator('body').click({ position: { x: 1, y: 1 } })
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('Tab')
    await expect(radio(page, 'Chiaro')).toBeFocused() // un solo punto di sosta: il radio scelto
    await page.keyboard.press('ArrowRight')
    await expect(radio(page, 'Scuro')).toBeFocused()
    await expect(radio(page, 'Scuro')).toBeChecked()
    expect(await dataTheme(page)).toBe('dark')
    await page.keyboard.press('ArrowLeft')
    expect(await dataTheme(page)).toBe('light')
    await page.keyboard.press('ArrowDown')
    expect(await dataTheme(page)).toBe('dark')
    await page.keyboard.press('ArrowUp')
    expect(await dataTheme(page)).toBe('light')
    // Il gruppo è un solo punto di sosta: il Tab seguente va al comando dell'inclinazione, Maiusc+Tab torna.
    await page.keyboard.press('Tab')
    await expect(page.getByRole('slider', { name: 'Inclinazione (slider)', exact: true })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(radio(page, 'Chiaro')).toBeFocused()
  })

  for (const [sistema, forzato] of [['light', 'dark'], ['dark', 'light'], ['light', 'light'], ['dark', 'dark']] as const) {
    test(`anello di focus del segmento ≥ 3:1 contro entrambi gli estremi del cielo e contro il comando: sistema ${sistema}, tema ${forzato}`, async ({ page, pvgis }) => {
      await page.emulateMedia({ colorScheme: sistema })
      await orologioFermo(page)
      await avvio(page, pvgis)
      await radio(page, forzato === 'dark' ? 'Scuro' : 'Chiaro').click()
      await page.locator('body').click({ position: { x: 1, y: 1 } })
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await page.keyboard.press('Tab')
      const m = await page.evaluate(() => {
        const rgb = (v: string) => {
          const e = document.createElement('i')
          e.style.color = `var(${v})`
          document.body.appendChild(e)
          const c = getComputedStyle(e).color
          e.remove()
          return c
        }
        const seg = (document.activeElement as HTMLElement).closest('.theme-option') as HTMLElement
        const s = getComputedStyle(seg)
        return { colore: s.outlineColor, stile: s.outlineStyle, spessore: parseFloat(s.outlineWidth), top: rgb('--sky-top'), bot: rgb('--sky-bot'), sheet: rgb('--sheet') }
      })
      expect(m.stile).not.toBe('none')
      expect(m.spessore).toBeGreaterThanOrEqual(2)
      for (const fondo of [m.top, m.bot, m.sheet]) expect(contrasto(m.colore, fondo)).toBeGreaterThanOrEqual(3)
    })
  }
})

test.describe('dimensioni e impaginazione', () => {
  for (const larghezza of [360, 390, 412, 820, 1280]) {
    test(`segmenti ≥ 44×44 px e dentro la finestra a ${larghezza} px`, async ({ page, pvgis }) => {
      await page.setViewportSize({ width: larghezza, height: 900 })
      await orologioFermo(page)
      await avvio(page, pvgis)
      for (const nome of ['Chiaro', 'Scuro'] as const) {
        const seg = radio(page, nome).locator('xpath=..')
        const b = (await seg.boundingBox())!
        expect(b.width, nome).toBeGreaterThanOrEqual(44)
        expect(b.height, nome).toBeGreaterThanOrEqual(44)
        expect(b.x + b.width, nome).toBeLessThanOrEqual(larghezza)
        expect(b.x, nome).toBeGreaterThanOrEqual(0)
      }
      // L'area che reagisce al tocco è l'intero segmento: il radio nativo lo copre.
      const r = (await radio(page, 'Scuro').boundingBox())!
      expect(r.width).toBeGreaterThanOrEqual(44)
      expect(r.height).toBeGreaterThanOrEqual(44)
      // Legenda «Tema» nascosta alla vista (decisione del PO del 12/12/2026): resta il nome del gruppo per i
      // lettori di schermo (`gruppo` la trova per nome), ma occupa al massimo 1×1 px e non esce dalla finestra.
      const legenda = (await gruppo(page).locator('legend').boundingBox())!
      expect(legenda.width).toBeLessThanOrEqual(1)
      expect(legenda.height).toBeLessThanOrEqual(1)
      expect(legenda.x).toBeGreaterThanOrEqual(0)
      expect(legenda.x + legenda.width).toBeLessThanOrEqual(larghezza)
      const s = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
      expect(s[0]).toBeLessThanOrEqual(s[1])
    })
  }

  for (const larghezza of [320, 640]) {
    // 640 px di larghezza = pagina a 1280 px ingrandita al 200 %; 320 = 400 % (WCAG 1.4.10 reflow).
    test(`nessuno scorrimento orizzontale a ${larghezza} px, interruttore e titolo non si sovrappongono`, async ({ page, pvgis }) => {
      await page.setViewportSize({ width: larghezza, height: 800 })
      await orologioFermo(page)
      await avvio(page, pvgis)
      const s = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth, document.body.scrollWidth])
      expect(s[0]).toBeLessThanOrEqual(s[1])
      expect(s[2]).toBeLessThanOrEqual(s[1])
      const h1 = (await page.getByRole('heading', { name: 'Irradia', level: 1 }).boundingBox())!
      const g = (await gruppo(page).boundingBox())!
      const sovrapposti = h1.x < g.x + g.width && g.x < h1.x + h1.width && h1.y < g.y + g.height && g.y < h1.y + h1.height
      expect(sovrapposti, JSON.stringify({ h1, g })).toBe(false)
      expect(g.x + g.width).toBeLessThanOrEqual(larghezza)
    })
  }

  test('testo ingrandito (carattere 200 %): nessuno scorrimento orizzontale a 360 px', async ({ page, pvgis }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
    const s = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
    expect(s[0]).toBeLessThanOrEqual(s[1])
    const b = (await radio(page, 'Scuro').boundingBox())!
    expect(b.x + b.width).toBeLessThanOrEqual(360)
  })
})

test.describe('colori forzati (alto contrasto)', () => {
  test('radio visibili, segmento scelto con colori di sistema diversi dal non scelto, il tema si cambia', async ({ page, pvgis }) => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme: 'light' })
    await orologioFermo(page)
    await avvio(page, pvgis)
    const stato = () =>
      page.evaluate(() => {
        const out: Record<string, { sfondo: string; testo: string; bordo: string }> = {}
        for (const input of document.querySelectorAll<HTMLInputElement>('.theme-option input')) {
          const lab = input.closest('.theme-option') as HTMLElement
          const s = getComputedStyle(lab)
          const g = getComputedStyle(document.querySelector('.theme-options')!)
          out[input.value] = { sfondo: s.backgroundColor, testo: s.color, bordo: g.borderTopColor }
        }
        return out
      })
    const a = await stato()
    expect(a.light.sfondo).not.toBe(a.dark.sfondo) // lo stato non dipende dal solo colore del testo
    expect(a.light.sfondo).not.toBe(a.light.testo)
    expect(a.dark.bordo).toBe(a.dark.testo) // bordo e icona non scelta in CanvasText
    await radio(page, 'Scuro').click()
    expect(await dataTheme(page)).toBe('dark')
    const b = await stato()
    expect(b.dark.sfondo).toBe(a.light.sfondo)
    expect(b.light.sfondo).toBe(a.dark.sfondo)
    // L'icona del segmento scelto si stacca dal suo fondo (HighlightText su Highlight).
    expect(contrasto(b.dark.testo, b.dark.sfondo)).toBeGreaterThanOrEqual(3)
    await expect(radio(page, 'Scuro')).toBeChecked()
  })
})

test.describe('cambiare tema non tocca il calcolo né la mappa', () => {
  test.use({ viewport: { width: 1280, height: 1500 } })

  test('nessuna richiesta a PVGIS né nuove tessere, totale invariato, stesso nodo e stesso zoom della mappa', async ({ page, pvgis, tiles }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const mappa = page.getByRole('group', { name: /^Mappa: clicca o tocca/ })
    await expect(mappa).toBeVisible()
    await expect.poll(() => tiles.count).toBeGreaterThan(0)
    await page.evaluate(() => {
      const c = document.querySelector('.leaflet-container') as HTMLElement & { __sonda?: number }
      c.__sonda = 42
      ;(window as unknown as { __zoom: string }).__zoom = document.querySelector('.leaflet-tile-container')?.getAttribute('style') ?? ''
    })
    const zoomPrima = await page.evaluate(() => [...document.querySelectorAll('.leaflet-tile-container')].map((e) => e.className).join('|'))
    const testoTotale = await totale(page).innerText()
    const richieste = pvgis.count
    const tessere = tiles.count
    const nodoTotale = await page.evaluate(() => (document.querySelector('.leaflet-container') as unknown as { __sonda?: number }).__sonda)
    expect(nodoTotale).toBe(42)

    for (const nome of ['Scuro', 'Chiaro', 'Scuro'] as const) {
      await radio(page, nome).click()
      await page.clock.runFor(2000) // oltre i 0,8 s di attesa: se partisse un download, partirebbe ora
    }
    await page.evaluate(() => 0)
    expect(pvgis.count).toBe(richieste)
    expect(tiles.count).toBe(tessere)
    expect(await totale(page).innerText()).toBe(testoTotale)
    await expect(page.getByText('Valori della posizione precedente')).toHaveCount(0)
    expect(await page.evaluate(() => (document.querySelector('.leaflet-container') as unknown as { __sonda?: number }).__sonda)).toBe(42)
    expect(await page.evaluate(() => [...document.querySelectorAll('.leaflet-tile-container')].map((e) => e.className).join('|'))).toBe(zoomPrima)
    // Anche il valore dei campi e dei comandi resta quello.
    await expect(page.getByLabel('Latitudine (Nord)', { exact: true })).toHaveValue('41,9028')
  })

  test('i parametri impostati prima della scelta restano', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const incl = page.getByRole('slider', { name: 'Inclinazione (slider)', exact: true })
    await incl.focus()
    const prima = await totale(page).innerText()
    await page.keyboard.press('ArrowRight')
    const v = await incl.inputValue()
    // Il calcolo è rinviato (useDeferredValue): si aspetta che il totale rifletta il nuovo valore prima di salvarlo.
    await expect.poll(() => totale(page).innerText()).not.toBe(prima)
    const t = await totale(page).innerText()
    await radio(page, 'Scuro').click()
    expect(await incl.inputValue()).toBe(v)
    expect(await totale(page).innerText()).toBe(t)
  })
})

test.describe('niente sul dispositivo', () => {
  async function memoria(page: Page) {
    return page.evaluate(async () => ({
      local: localStorage.length,
      session: sessionStorage.length,
      cookie: document.cookie,
      idb: 'databases' in indexedDB ? (await indexedDB.databases()).length : 0,
      caches: 'caches' in window ? (await caches.keys()).length : 0,
    }))
  }

  test('dopo molte scelte: localStorage, sessionStorage, cookie, IndexedDB e Cache vuoti; ricaricando si torna al sistema', async ({ page, pvgis, context }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await radio(page, 'Scuro').click()
    await radio(page, 'Chiaro').click()
    await radio(page, 'Scuro').click()
    expect(await memoria(page)).toEqual({ local: 0, session: 0, cookie: '', idb: 0, caches: 0 })
    expect(await context.cookies()).toEqual([])

    await page.reload()
    await expect(campoLat(page)).toBeVisible()
    expect(await dataTheme(page)).toBeNull()
    await expect(radio(page, 'Chiaro')).toBeChecked()
    expect(await memoria(page)).toEqual({ local: 0, session: 0, cookie: '', idb: 0, caches: 0 })
    expect(await context.cookies()).toEqual([])

    // Nemmeno una nuova scheda nello stesso contesto vede la scelta.
    await radio(page, 'Scuro').click()
    const altra = await context.newPage()
    await altra.route('**/*', (r) => r.continue())
    await altra.emulateMedia({ colorScheme: 'light' })
    await altra.goto('/informativa')
    expect(await altra.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBeNull()
  })
})

const campoLat = (page: Page) => page.getByLabel('Latitudine (Nord)', { exact: true })

test.describe('pagine documento', () => {
  for (const [sistema, pagina] of [['light', '/informativa'], ['light', '/licenze'], ['dark', '/informativa'], ['dark', '/licenze']] as const) {
    test(`app forzata sul tema opposto al sistema (${sistema}): ${pagina} segue il sistema, senza script, stessa palette dell'app naturale`, async ({ page, pvgis }) => {
      await page.emulateMedia({ colorScheme: sistema })
      await orologioFermo(page)
      await avvio(page, pvgis)
      const appNaturale = await palette(page)
      await radio(page, sistema === 'light' ? 'Scuro' : 'Chiaro').click()
      expect(await palette(page)).not.toEqual(appNaturale)

      await page.goto(pagina)
      expect(await dataTheme(page)).toBeNull()
      expect(await colorScheme(page)).toBe('light dark')
      expect(await page.locator('script').count()).toBe(0)
      expect(await page.locator('.theme-switch, input[type=radio]').count()).toBe(0)
      const doc = await palette(page)
      for (const v of VARIABILI) expect(doc[v], v).toBe(appNaturale[v])
    })
  }

  test('con JavaScript spento le pagine documento seguono il sistema e non hanno interruttore', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'dark' })
    const p = await ctx.newPage()
    for (const path of ['/informativa', '/licenze']) {
      await p.goto(new URL(path, 'http://localhost:' + (process.env.PW_PORT || '4173')).toString())
      expect(await p.locator('.theme-switch').count()).toBe(0)
      expect(await p.locator('script').count()).toBe(0)
    }
    await ctx.close()
  })
})

test.describe('robustezza', () => {
  test('la richiesta sul tema del sistema non dà un oggetto (matchMedia incompleto per quella sola richiesta): la pagina parte, «Chiaro», la scelta funziona', async ({ page, pvgis }) => {
    await page.addInitScript(() => {
      const orig = window.matchMedia.bind(window)
      window.matchMedia = ((q: string) => (q.includes('prefers-color-scheme') ? undefined : orig(q))) as typeof window.matchMedia
    })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await expect(radio(page, 'Chiaro')).toBeChecked()
    await radio(page, 'Scuro').click()
    expect(await dataTheme(page)).toBe('dark')
    await expect(radio(page, 'Scuro')).toBeChecked()
  })

  test('un attributo data-theme con valore estraneo sull\'elemento radice non produce colori non validi', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const prima = await palette(page)
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', '"><script>x</script>'))
    expect(await palette(page)).toEqual(prima)
  })

  test('attributo data-theme dichiarato nel markup iniziale: la pagina non lo legge come scelta', async ({ page, pvgis }) => {
    await page.route('**/', async (route) => {
      const r = await route.fetch()
      await route.fulfill({ response: r, body: (await r.text()).replace('<html', '<html data-theme="dark"') })
    })
    await page.emulateMedia({ colorScheme: 'light' })
    await orologioFermo(page)
    await avvio(page, pvgis)
    // Nessuno stato nascosto: il radio mostra il sistema (e i colori restano scuri solo per l'attributo).
    await expect(radio(page, 'Chiaro')).toBeChecked()
  })
})
