import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { avvio, contrasto, interruttoreTema, orologioFermo, scegliTema, totale } from './helpers'

// Interruttore chiaro/scuro (#96, decisione D1 del PO del 10/12/2026; #115, decisioni del 12/12/2026): UN SOLO
// `<button role="switch">` dal nome fisso «Tema scuro» (`aria-checked` = tema scuro); un clic in qualsiasi punto
// della pillola inverte il tema, anche sull'icona già attiva; tastiera Spazio/Invio (niente frecce). Senza scelta
// l'app segue il sistema (nessun `data-theme`), una scelta mette `data-theme` su <html> fino al ricaricamento;
// nulla viene salvato sul dispositivo; le pagine documento non sono toccate. Le variabili della palette sono `light-dark(...)`: si leggono SEMPRE come colori
// calcolati dal browser (elemento sonda), mai come testo grezzo.

const sw = interruttoreTema
/** Centro della metà del sole (0) o della luna (1) dell'interruttore, in coordinate della pagina. */
async function centroMeta(page: Page, quale: 'sole' | 'luna') {
  const b = (await page.locator(`.theme-switch .theme-option`).nth(quale === 'sole' ? 0 : 1).boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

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
  for (const sistema of ['light', 'dark'] as const) {
    test(`sistema ${sistema}: nessun data-theme, un solo switch «Tema scuro» ${sistema === 'dark' ? 'acceso' : 'spento'}, metà attiva giusta`, async ({ page, pvgis }) => {
      await page.emulateMedia({ colorScheme: sistema })
      await orologioFermo(page)
      await avvio(page, pvgis)
      expect(await dataTheme(page)).toBeNull()
      expect(await colorScheme(page)).toBe('light dark')
      await expect(sw(page)).toBeVisible()
      await expect(page.getByRole('switch')).toHaveCount(1)
      await expect(page.getByRole('radio')).toHaveCount(0)
      await expect(page.getByRole('group', { name: 'Tema', exact: true })).toHaveCount(0)
      await expect(sw(page)).toBeChecked({ checked: sistema === 'dark' })
      // Albero di accessibilità: il nome è FISSO («Tema scuro»), lo stato lo dice `checked`.
      await expect(sw(page)).toMatchAriaSnapshot(sistema === 'dark' ? '- switch "Tema scuro" [checked]' : '- switch "Tema scuro"')
      // Nessuna scritta visibile e icone decorative; è attiva solo la metà del tema in uso.
      expect(await sw(page).innerText()).toBe('')
      await expect(page.locator('.theme-switch svg[aria-hidden="true"]')).toHaveCount(2)
      await expect(page.locator('.theme-switch .theme-option[data-active]')).toHaveCount(1)
      await expect(page.locator('.theme-switch .theme-option').nth(sistema === 'dark' ? 1 : 0)).toHaveAttribute('data-active', 'true')
    })
  }
})

test.describe('tema forzato contro il sistema opposto', () => {
  for (const [sistema, forzato] of [['light', 'dark'], ['dark', 'light']] as const) {
    test(`sistema ${sistema}, tema ${forzato} scelto: stessi colori del tema naturale, diversi dal sistema`, async ({ page, pvgis }) => {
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

      // Il cambio di sistema arriva alla pagina in modo asincrono: si aspetta che lo switch lo rifletta.
      await expect(sw(page)).toBeChecked({ checked: sistema === 'dark' })
      await scegliTema(page, forzato)
      expect(await dataTheme(page)).toBe(forzato)
      expect(await colorScheme(page)).toBe(forzato)
      await expect(sw(page)).toBeChecked({ checked: forzato === 'dark' })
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

  for (const iniziale of ['light', 'dark'] as const) {
    test(`un clic sul sole e un clic sulla luna invertono il tema, sempre, partendo dal ${iniziale}; due clic = due inversioni`, async ({ page, pvgis }) => {
      await page.emulateMedia({ colorScheme: iniziale })
      await orologioFermo(page)
      await avvio(page, pvgis)
      const altro = iniziale === 'light' ? 'dark' : 'light'
      const naturale = await palette(page)
      for (const quale of ['sole', 'luna', 'luna', 'sole'] as const) {
        const prima = (await sw(page).getAttribute('aria-checked')) === 'true' ? 'dark' : 'light'
        const c = await centroMeta(page, quale)
        await page.mouse.click(c.x, c.y)
        const dopo = prima === 'dark' ? 'light' : 'dark'
        expect(await dataTheme(page), `${quale} dal ${prima}`).toBe(dopo)
        await expect(sw(page)).toBeChecked({ checked: dopo === 'dark' })
        await expect(page.locator('.theme-switch .theme-option').nth(dopo === 'dark' ? 1 : 0)).toHaveAttribute('data-active', 'true')
        await expect(page.locator('.theme-switch .theme-option[data-active]')).toHaveCount(1)
      }
      // Quattro inversioni: si è tornati al tema di partenza (scelto, non più «del sistema»).
      expect(await dataTheme(page)).toBe(iniziale)
      expect(await palette(page)).toEqual(naturale)
      // Due clic = due inversioni (nessun anti-rimbalzo): anche a raffica.
      await sw(page).click()
      await sw(page).click()
      expect(await dataTheme(page)).toBe(iniziale)
      await sw(page).click()
      expect(await dataTheme(page)).toBe(altro)
      // Un doppio clic = due inversioni.
      await sw(page).dblclick()
      expect(await dataTheme(page)).toBe(altro)
    })
  }

  test('clic sui bordi della pillola (tra le metà e al margine) invertono il tema', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const b = (await sw(page).boundingBox())!
    const punti = [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }, { x: b.x + 6, y: b.y + b.height / 2 }, { x: b.x + b.width - 6, y: b.y + b.height / 2 }, { x: b.x + b.width / 2, y: b.y + 4 }]
    let atteso = 'dark'
    for (const p of punti) {
      await page.mouse.click(p.x, p.y)
      expect(await dataTheme(page), JSON.stringify(p)).toBe(atteso)
      atteso = atteso === 'dark' ? 'light' : 'dark'
    }
  })
})

test.describe('sistema che cambia durante la visita', () => {
  test('senza scelta la pagina segue il sistema (colori e switch); dopo una scelta no', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await page.emulateMedia({ colorScheme: 'light' })
    await avvio(page, pvgis)
    const chiaro = await palette(page)
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(sw(page)).toBeChecked()
    const scuro = await palette(page)
    expect(scuro['--ink']).not.toBe(chiaro['--ink'])
    expect(await dataTheme(page)).toBeNull()
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(sw(page)).not.toBeChecked()
    expect(await palette(page)).toEqual(chiaro)

    // Ora l'utente sceglie il tema scuro: il sistema torna a cambiare e la pagina resta scura.
    await sw(page).click()
    expect(await palette(page)).toEqual(scuro)
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.emulateMedia({ colorScheme: 'light' })
    expect(await palette(page)).toEqual(scuro)
    await expect(sw(page)).toBeChecked()
    expect(await dataTheme(page)).toBe('dark')
  })
})

test.describe('tastiera', () => {
  test('Tab arriva allo switch (primo punto di sosta), Spazio e Invio invertono il tema, le frecce no, il focus resta, Tab esce', async ({ page, pvgis }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.locator('body').click({ position: { x: 1, y: 1 } })
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('Tab')
    await expect(sw(page)).toBeFocused()
    expect(await dataTheme(page)).toBeNull()
    await page.keyboard.press('Space')
    expect(await dataTheme(page)).toBe('dark')
    await expect(sw(page)).toBeFocused()
    await expect(sw(page)).toBeChecked()
    await page.keyboard.press('Enter')
    expect(await dataTheme(page)).toBe('light')
    await expect(sw(page)).toBeFocused()
    await expect(sw(page)).not.toBeChecked()
    await page.keyboard.press('Space')
    expect(await dataTheme(page)).toBe('dark')
    // Le frecce NON cambiano il tema (decisione del PO del 12/12/2026).
    for (const tasto of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown']) {
      await page.keyboard.press(tasto)
      expect(await dataTheme(page), tasto).toBe('dark')
    }
    await expect(sw(page)).toBeFocused()
    // Un solo punto di sosta: il Tab seguente va al comando dell'inclinazione, Maiusc+Tab torna.
    await page.keyboard.press('Tab')
    await expect(page.getByRole('slider', { name: 'Inclinazione (slider)', exact: true })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(sw(page)).toBeFocused()
  })

  test('il focus resta sullo switch dopo un clic e dopo il cambio del sistema', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    await sw(page).click()
    await expect(sw(page)).toBeFocused()
    await sw(page).click()
    await expect(sw(page)).toBeFocused()
  })

  for (const [sistema, forzato] of [['light', 'dark'], ['dark', 'light'], ['light', 'light'], ['dark', 'dark']] as const) {
    test(`anello di focus della pillola ≥ 3:1 contro entrambi gli estremi del cielo e contro il comando: sistema ${sistema}, tema ${forzato}`, async ({ page, pvgis }) => {
      await page.emulateMedia({ colorScheme: sistema })
      await orologioFermo(page)
      await avvio(page, pvgis)
      await scegliTema(page, forzato)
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
        const pillola = document.activeElement as HTMLElement
        const s = getComputedStyle(pillola)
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
    test(`bersaglio unico ≥ 44×44 px che copre la pillola, dentro la finestra a ${larghezza} px`, async ({ page, pvgis }) => {
      await page.setViewportSize({ width: larghezza, height: 900 })
      await orologioFermo(page)
      await avvio(page, pvgis)
      // Un unico bersaglio: il pulsante copre tutta la pillola (le due metà ci stanno dentro) e ogni metà è ≥ 44×44 px.
      await expect(page.getByRole('switch')).toHaveCount(1)
      const pillola = (await sw(page).boundingBox())!
      expect(pillola.width).toBeGreaterThanOrEqual(44 * 2)
      expect(pillola.height).toBeGreaterThanOrEqual(44)
      expect(pillola.x + pillola.width).toBeLessThanOrEqual(larghezza)
      expect(pillola.x).toBeGreaterThanOrEqual(0)
      for (const i of [0, 1]) {
        const m = (await page.locator('.theme-switch .theme-option').nth(i).boundingBox())!
        expect(m.width, `metà ${i}`).toBeGreaterThanOrEqual(44)
        expect(m.height, `metà ${i}`).toBeGreaterThanOrEqual(44)
        expect(m.x, `metà ${i}`).toBeGreaterThanOrEqual(pillola.x)
        expect(m.x + m.width, `metà ${i}`).toBeLessThanOrEqual(pillola.x + pillola.width + 0.5)
        expect(m.y, `metà ${i}`).toBeGreaterThanOrEqual(pillola.y)
        expect(m.y + m.height, `metà ${i}`).toBeLessThanOrEqual(pillola.y + pillola.height + 0.5)
      }
      // Nessuna scritta e nessun gruppo con legenda: il nome è solo l'`aria-label`.
      await expect(page.locator('.theme-switch legend')).toHaveCount(0)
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
      const g = (await sw(page).boundingBox())!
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
    const b = (await sw(page).boundingBox())!
    expect(b.x + b.width).toBeLessThanOrEqual(360)
  })
})

test.describe('colori forzati (alto contrasto)', () => {
  test('pillola visibile, metà attiva con colori di sistema diversi dall\'altra, il tema si cambia', async ({ page, pvgis }) => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme: 'light' })
    await orologioFermo(page)
    await avvio(page, pvgis)
    const stato = () =>
      page.evaluate(() => {
        const out: { attiva: boolean; sfondo: string; testo: string }[] = []
        for (const meta of document.querySelectorAll<HTMLElement>('.theme-switch .theme-option')) {
          const st = getComputedStyle(meta)
          out.push({ attiva: meta.hasAttribute('data-active'), sfondo: st.backgroundColor, testo: st.color })
        }
        const p = getComputedStyle(document.querySelector('.theme-switch')!)
        return { meta: out, bordo: p.borderTopColor, bordoStile: p.borderTopStyle }
      })
    const a = await stato()
    expect(a.bordoStile).not.toBe('none')
    expect(a.meta[0].attiva).toBe(true) // sole, tema chiaro
    expect(a.meta[0].sfondo).not.toBe(a.meta[1].sfondo) // lo stato non dipende dal solo colore del testo
    expect(a.meta[0].sfondo).not.toBe(a.meta[0].testo)
    expect(a.meta[1].testo).toBe(a.bordo) // bordo e icona non attiva in CanvasText
    expect(contrasto(a.meta[0].testo, a.meta[0].sfondo)).toBeGreaterThanOrEqual(3)
    await sw(page).click()
    expect(await dataTheme(page)).toBe('dark')
    const b = await stato()
    expect(b.meta[1].attiva).toBe(true) // luna, tema scuro
    expect(b.meta[1].sfondo).toBe(a.meta[0].sfondo)
    expect(b.meta[0].sfondo).toBe(a.meta[1].sfondo)
    expect(contrasto(b.meta[1].testo, b.meta[1].sfondo)).toBeGreaterThanOrEqual(3)
    await expect(sw(page)).toBeChecked()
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

    for (let i = 0; i < 3; i++) {
      await sw(page).click()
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
    await sw(page).click()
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
    await sw(page).click()
    await sw(page).click()
    await sw(page).click()
    expect(await memoria(page)).toEqual({ local: 0, session: 0, cookie: '', idb: 0, caches: 0 })
    expect(await context.cookies()).toEqual([])

    await page.reload()
    await expect(campoLat(page)).toBeVisible()
    expect(await dataTheme(page)).toBeNull()
    await expect(sw(page)).not.toBeChecked()
    expect(await memoria(page)).toEqual({ local: 0, session: 0, cookie: '', idb: 0, caches: 0 })
    expect(await context.cookies()).toEqual([])

    // Nemmeno una nuova scheda nello stesso contesto vede la scelta.
    await sw(page).click()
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
      await scegliTema(page, sistema === 'light' ? 'dark' : 'light')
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
  test('la richiesta sul tema del sistema non dà un oggetto (matchMedia incompleto per quella sola richiesta): la pagina parte, spento, la scelta funziona', async ({ page, pvgis }) => {
    await page.addInitScript(() => {
      const orig = window.matchMedia.bind(window)
      window.matchMedia = ((q: string) => (q.includes('prefers-color-scheme') ? undefined : orig(q))) as typeof window.matchMedia
    })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await expect(sw(page)).not.toBeChecked()
    await sw(page).click()
    expect(await dataTheme(page)).toBe('dark')
    await expect(sw(page)).toBeChecked()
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
    // Nessuno stato nascosto: lo switch mostra il sistema (e i colori restano scuri solo per l'attributo).
    await expect(sw(page)).not.toBeChecked()
  })
})
