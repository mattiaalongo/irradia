import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { DEBOUNCE_MS, MILANO, avvio, contrasto, impostaPosizione, orologioFermo, totale, apriAvanzate } from './helpers'

// Prove dell'unico aspetto «Giornata di sole» (#56 parte 2, #94): ordine della pagina e di Tab, anelli di
// focus, comandi circolari, caratteri, scorrimento orizzontale, barra fissa, grafico, preferenze di sistema.
// Dal #94 non esiste più l'interruttore né l'aspetto A: i confronti «stessa altezza in A e B» sono
// diventati attese assolute.

const risultati = (page: Page) => page.getByRole('region', { name: 'Risultati' })

/** Nome leggibile dell'elemento a fuoco. */
const aFuoco = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    if (!el || el === document.body) return 'BODY'
    const lab = el.getAttribute('aria-label') ?? (el as HTMLInputElement).labels?.[0]?.textContent ?? el.textContent ?? ''
    return `${el.tagName.toLowerCase()}:${lab.trim().replace(/\s+/g, ' ').slice(0, 40)}`
  })

async function percorsoTab(page: Page, passi: number): Promise<string[]> {
  await page.locator('body').click({ position: { x: 1, y: 1 } })
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const out: string[] = []
  for (let i = 0; i < passi; i++) {
    await page.keyboard.press('Tab')
    out.push(await aFuoco(page))
  }
  return out
}

test('ordine della pagina e due cornici «non aggiornato» con la stessa etichetta', async ({ page, pvgis }) => {
  await orologioFermo(page)
  await avvio(page, pvgis)
  // Ordine nel DOM: intestazione → Risultati (con il totale) → Pannelli → Parametri → grafico → piè di pagina.
  const ordine = await page.evaluate(() => {
    const pos = (sel: string) => {
      const all = [...document.querySelectorAll('body *')]
      return all.indexOf(document.querySelector(sel)!)
    }
    return [
      pos('header'),
      pos('section.results [role="group"]'),
      pos('fieldset.scene-dials'),
      pos('#params-title'),
      pos('.chartsheet'),
      pos('footer'),
    ]
  })
  expect(ordine.every((p) => p >= 0)).toBe(true)
  expect([...ordine].sort((a, b) => a - b)).toEqual(ordine)
  await expect(page.getByRole('heading', { name: 'Parametri', exact: true })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Impianto' })).toBeVisible()

  await impostaPosizione(page, MILANO.lat, MILANO.lon)
  await expect(page.getByText('Valori della posizione precedente')).toHaveCount(2)
  await page.clock.runFor(DEBOUNCE_MS)
  await expect(page.getByText('Valori della posizione precedente')).toHaveCount(0)
})

test('«Riprova» a successo porta il focus sui Risultati della scena', async ({ page, pvgis, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource/)
  await orologioFermo(page)
  await avvio(page, pvgis)
  pvgis.gatewayError(502)
  await impostaPosizione(page, MILANO.lat, MILANO.lon)
  await page.clock.runFor(DEBOUNCE_MS)
  await expect(page.getByRole('alert')).toBeVisible()
  pvgis.useDefault()
  const riprova = page.getByRole('button', { name: 'Riprova', exact: true })
  await riprova.focus()
  await page.keyboard.press('Enter')
  await expect(riprova).toHaveCount(0)
  await expect(risultati(page)).toBeFocused()
  expect(await risultati(page).evaluate((el) => el.closest('.scene') !== null)).toBe(true)
})

test('errore al primo caricamento (mare): messaggio sulla scena, nessuna cornice, nessun totale', async ({ page, pvgis, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource/)
  pvgis.fail(400, 'Location over the sea. Please chose another location')
  await orologioFermo(page)
  await page.goto('/')
  await page.clock.runFor(DEBOUNCE_MS)
  await expect(page.getByRole('alert')).toBeVisible()
  expect(await page.getByRole('alert').evaluate((el) => el.closest('.scene') !== null)).toBe(true)
  await expect(page.getByText('Valori della posizione precedente')).toHaveCount(0)
  await expect(totale(page)).toHaveCount(0)
})

for (const larghezza of [320, 360, 390, 1280]) {
  test(`a ${larghezza} px: nessuno scorrimento orizzontale`, async ({ page, pvgis }) => {
    await page.setViewportSize({ width: larghezza, height: 800 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    const m = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }))
    expect(m.s).toBeLessThanOrEqual(m.c)
  })
}

// ---------------------------------------------------------------------------------------------
// Ordine di Tab: interruttore del tema → comandi della scena → mappa → campi → slider → grafico → sommari.
// ---------------------------------------------------------------------------------------------
test.describe('ordine di Tab', () => {
  test('interruttore del tema → comandi della scena → mappa → campi → slider → grafico → sommari; nessuna trappola', async ({ page, pvgis }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    const giro = (p: string[]) => p.slice(0, p.indexOf('BODY'))
    await page.evaluate(() => window.scrollTo(0, 0))
    const b = giro(await percorsoTab(page, 40))
    expect(b.length).toBeGreaterThan(25)
    // Il primo punto di sosta è l'interruttore del tema (un solo punto per il gruppo di radio, #96); nessun
    // radio dell'aspetto (tolto con la #94).
    expect(b[0]).toMatch(/^input:(Chiaro|Scuro)$/)
    expect(b.filter((x) => /^input:(Strumento|Giornata)/.test(x))).toEqual([])
    await expect(page.getByRole('radio')).toHaveCount(2)
    await expect(page.getByRole('group', { name: 'Aspetto della pagina' })).toHaveCount(0)

    const indice = (percorso: string[], parte: RegExp) => percorso.findIndex((s) => parte.test(s))
    const ordine = [/Inclinazione \(slider\)/, /Orientamento \(azimut da Nord\) \(slider\)/, /Ingrandisci|Riduci|div:.*mappa/i, /Latitudine/, /Longitudine/, /Potenza totale dell'impianto/, /Perdite di sistema/, /summary:Opzioni avanzate/]
    const pos = ordine.map((re) => indice(b, re))
    expect(pos.every((p) => p >= 0), `Tab: ${JSON.stringify(pos)}`).toBe(true)
    // Subito dopo l'interruttore viene il comando dell'inclinazione; i comandi stanno prima della mappa, la
    // mappa prima dei campi, i campi prima dei cursori.
    expect(pos[0]).toBe(1)
    expect([...pos].sort((x, y) => x - y)).toEqual(pos)
    const iChart = indice(b, /g:Gennaio|Gennaio/)
    // #116: «Come è calcolata la stima» viene subito dopo «Opzioni avanzate» e prima delle barre del grafico.
    const iMetodo = indice(b, /summary:Come è calcolata la stima/)
    expect(iMetodo).toBe(pos[pos.length - 1] + 1)
    expect(iChart).toBeGreaterThan(iMetodo)
    expect(indice(b, /summary:(?!Opzioni|Come è calcolata)/)).toBeGreaterThan(iChart)
    // Nessuno stop duplicato nel giro (nessuna trappola).
    expect(new Set(b).size).toBe(b.length)
    // Area «Opzioni avanzate» chiusa: i campi dei pannelli non sono raggiungibili con Tab.
    expect(b.filter((x) => /Numero di pannelli|Potenza di un pannello/.test(x))).toEqual([])
  })

  test('con «Opzioni avanzate» aperte: sommario → numero (campo, slider) → potenza (campo, slider) → grafico', async ({ page, pvgis }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await apriAvanzate(page)
    await page.evaluate(() => window.scrollTo(0, 0))
    const b = (await percorsoTab(page, 50)).filter((x) => x !== 'BODY')
    const i = (re: RegExp) => b.findIndex((s) => re.test(s))
    const sommario = i(/summary:Opzioni avanzate/)
    const posizioni = [sommario, i(/Numero di pannelli$/), i(/Numero di pannelli \(slider\)/), i(/Potenza di un pannello$/), i(/Potenza di un pannello \(slider\)/), i(/Gennaio/)]
    expect(posizioni.every((p) => p >= 0), `Tab: ${JSON.stringify(b)}`).toBe(true)
    expect([...posizioni].sort((x, y) => x - y)).toEqual(posizioni)
    expect(posizioni[1]).toBe(sommario + 1) // nessuna sosta in più fra sommario e primo campo
    expect(i(/Perdite di sistema$/)).toBeLessThan(sommario)
  })
})

// ---------------------------------------------------------------------------------------------
// Anello di focus di OGNI punto di sosta, chiaro e scuro: visibile e ≥ 3:1 sul fondo giusto
// (sul cielo: contro entrambi gli estremi della sfumatura).
// ---------------------------------------------------------------------------------------------
for (const colorScheme of ['light', 'dark'] as const) {
  {
    test(`anello di focus di ogni punto di sosta: tema ${colorScheme}`, async ({ page, pvgis }) => {
      await page.emulateMedia({ colorScheme })
      await page.setViewportSize({ width: 1280, height: 900 })
      await orologioFermo(page)
      await avvio(page, pvgis)
      await page.getByText('Come è calcolata la stima').click()
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await page.locator('body').click({ position: { x: 1, y: 1 } })
      const difetti: string[] = []
      const visti: string[] = []
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press('Tab')
        const nome = await aFuoco(page)
        if (nome === 'BODY' || visti.includes(nome)) break
        visti.push(nome)
        const r = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement
          const rgb = (c: string) => c
          // Elemento che disegna l'anello: il contenitore del campo, la barra del grafico, il thumb dello slider.
          const num = el.closest('.num') as HTMLElement | null
          const cand: { tipo: string; color: string; width: number; style: string; shadow?: string }[] = []
          for (const [tipo, e] of [['elemento', el], ['campo', num], ['segmento del tema', el.closest('.theme-option') as HTMLElement | null]] as const) {
            if (!e) continue
            const s = getComputedStyle(e)
            cand.push({ tipo, color: rgb(s.outlineColor), width: parseFloat(s.outlineWidth), style: s.outlineStyle })
          }
          const isRange = el instanceof HTMLInputElement && el.type === 'range' && !el.closest('.dial-control')
          // Comandi circolari: anello `dial-ring` dentro il contenitore, visibile con :focus-visible dell'input.
          const ring = el.closest('.dial-control')?.querySelector('.dial-ring') as SVGElement | null
          if (ring) {
            const s = getComputedStyle(ring)
            cand.push({ tipo: 'dial-ring', color: s.stroke, width: parseFloat(s.strokeWidth), style: s.display === 'none' || s.visibility === 'hidden' ? 'none' : 'solid' })
          }
          // Grafico: anello del mese.
          const cf = el.querySelector('.chart-focus') as SVGElement | null
          if (cf) {
            const s = getComputedStyle(cf)
            cand.push({ tipo: 'chart-focus', color: s.stroke, width: parseFloat(s.strokeWidth), style: s.display === 'none' ? 'none' : 'solid' })
          }
          const sky = !!el.closest('.scene, main > header')
          const varc = (v: string) => {
            const e = document.createElement('i')
            e.style.color = `var(${v})`
            document.body.appendChild(e)
            const c = getComputedStyle(e).color
            e.remove()
            return c
          }
          return { cand, isRange, ring: varc('--focus-ring'), sky, body: getComputedStyle(document.body).backgroundColor, top: sky ? varc('--sky-top') : '', bot: sky ? varc('--sky-bot') : '' }
        })
        if (r.isRange) {
          // Il cursore è uno pseudo-elemento: non si legge dagli stili. Si fotografa e si cerca il colore dell'anello.
          const box = (await page.locator(':focus').boundingBox())!
          const pct = await page.locator(':focus').evaluate((el) => {
            const i = el as HTMLInputElement
            return (Number(i.value) - Number(i.min)) / (Number(i.max) - Number(i.min))
          })
          const cx = box.x + 15 + pct * (box.width - 30)
          const clip = { x: Math.max(0, cx - 24), y: box.y + box.height / 2 - 24, width: 48, height: 48 }
          const png = (await page.screenshot({ clip })).toString('base64')
          const trovati = await page.evaluate(async ([b64, ring]) => {
            const img = new Image()
            img.src = `data:image/png;base64,${b64}`
            await img.decode()
            const c = document.createElement('canvas')
            c.width = img.width; c.height = img.height
            const g = c.getContext('2d')!
            g.drawImage(img, 0, 0)
            const d = g.getImageData(0, 0, c.width, c.height).data
            const [rr, gg, bb] = ring.match(/\d+/g)!.map(Number)
            let n = 0
            for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - rr) < 6 && Math.abs(d[k + 1] - gg) < 6 && Math.abs(d[k + 2] - bb) < 6) n++
            return n
          }, [png, r.ring] as const)
          if (trovati < 40) difetti.push(`${nome}: anello del cursore non trovato (${trovati} pixel del colore ${r.ring})`)
          const fondiR = r.sky ? [r.top, r.bot] : [r.body]
          const pe = Math.min(...fondiR.map((f) => contrasto(r.ring, f)))
          if (pe < 3) difetti.push(`${nome} [thumb]: ${pe.toFixed(2)}`)
          continue
        }
        const visibile = r.cand.filter((c) => c.style !== 'none' && (c.width > 0 || c.shadow))
        if (visibile.length === 0) { difetti.push(`${nome}: nessun anello visibile`); continue }
        const fondi = r.sky ? [r.top, r.bot] : [r.body]
        for (const c of visibile) {
          if (c.shadow) {
            // box-shadow: l'ultimo colore è l'anello esterno.
            const colori = c.shadow.match(/rgba?\([^)]*\)/g) ?? []
            const esterno = colori[0]
            if (!esterno) { difetti.push(`${nome}: ombra senza colore (${c.shadow})`); continue }
            const peggiore = Math.min(...fondi.map((f) => contrasto(esterno, f)))
            if (peggiore < 3) difetti.push(`${nome} [thumb]: ${peggiore.toFixed(2)}`)
          } else if (c.color) {
            const peggiore = Math.min(...fondi.map((f) => contrasto(c.color, f)))
            if (peggiore < 3) difetti.push(`${nome} [${c.tipo}]: ${peggiore.toFixed(2)} (${c.color})`)
          }
        }
      }
      expect(visti.length).toBeGreaterThan(25)
      expect(difetti).toEqual([])
    })
  }
}

// ---------------------------------------------------------------------------------------------
// Comandi circolari: nomi, aria-valuetext e tasti; trascinamento del cursore.
// ---------------------------------------------------------------------------------------------
const TILT = { cx: 24, cy: 176, r: 128 }
const AZ = { cx: 100, cy: 100, r: 64 }
const RAD = Math.PI / 180
const dial = (page: Page, nome: string) => page.getByRole('slider', { name: `${nome} (slider)`, exact: true })

async function sequenzaTasti(page: Page, nome: string, tasti: string[]): Promise<string[]> {
  const s = dial(page, nome)
  await s.focus()
  const out: string[] = []
  for (const t of tasti) {
    await page.keyboard.press(t)
    out.push(`${t}: ${await s.inputValue()} | ${await s.getAttribute('aria-valuetext')} | min ${await s.getAttribute('aria-valuemin') ?? await s.getAttribute('min')} max ${await s.getAttribute('aria-valuemax') ?? await s.getAttribute('max')}`)
  }
  return out
}

test.describe('comandi circolari', () => {
  test('nomi accessibili, aria-valuetext e tasti: sequenza attesa assoluta (valori calcolati a mano)', async ({ page, pvgis }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    const tastiTilt = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageUp', 'PageDown', 'Home', 'ArrowLeft', 'End', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowDown']
    const tastiAz = ['Home', 'ArrowLeft', 'End', 'ArrowRight', 'PageUp', 'PageDown', 'PageDown', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowLeft']
    const nomi = await page.getByRole('slider').evaluateAll((l) => l.map((e) => `${e.getAttribute('aria-label')}`))
    // Nomi dei due comandi presenti, senza duplicati.
    expect(nomi).toContain('Inclinazione (slider)')
    expect(nomi).toContain('Orientamento (azimut da Nord) (slider)')
    expect(new Set(nomi).size).toBe(nomi.length)
    const valuetext = (n: string) => page.getByRole('slider', { name: n, exact: true }).getAttribute('aria-valuetext')
    expect(await valuetext('Inclinazione (slider)')).toBe('35°')
    expect(await valuetext('Orientamento (azimut da Nord) (slider)')).toBe('180°, Sud')
    // Inclinazione: parte da 35°. Su/giù ±1, Pagina su/giù ±10, Home 0, Fine 90; estremi senza giro.
    const t = (await sequenzaTasti(page, 'Inclinazione', tastiTilt)).map((r) => r.split(' | ')[0])
    expect(t).toEqual(['ArrowUp: 36', 'ArrowUp: 37', 'ArrowDown: 36', 'PageUp: 46', 'PageUp: 56', 'PageDown: 46', 'Home: 0', 'ArrowLeft: 0', 'End: 90', 'ArrowRight: 90', 'ArrowRight: 90', 'ArrowLeft: 89', 'ArrowDown: 88'])
    // Orientamento: parte da 180°. L'azimut GIRA: 0 → 359 e 359 → 0.
    const a = (await sequenzaTasti(page, 'Orientamento (azimut da Nord)', tastiAz)).map((r) => r.split(' | ')[0])
    expect(a).toEqual(['Home: 0', 'ArrowLeft: 359', 'End: 359', 'ArrowRight: 0', 'PageUp: 10', 'PageDown: 0', 'PageDown: 350', 'ArrowUp: 351', 'ArrowDown: 350', 'ArrowLeft: 349', 'ArrowLeft: 348'])
    // I campi numerici accanto ai comandi seguono i tasti.
    await expect(page.getByLabel('Inclinazione', { exact: true })).toHaveValue(await dial(page, 'Inclinazione').inputValue())
    await page.clock.runFor(DEBOUNCE_MS * 2)
  })

  test('il disegno dei comandi è nascosto alle tecnologie assistive, solo 0° e 90° e le lettere disegnati', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    expect(await page.locator('.dial-svg').evaluateAll((l) => l.map((e) => e.getAttribute('aria-hidden')))).toEqual(['true', 'true'])
    const d = await page.evaluate(() => ({
      tilt: [...document.querySelectorAll('.angle-dial-tilt .dial-num')].map((e) => ({ t: e.textContent, d: getComputedStyle(e).display })),
      azNum: document.querySelectorAll('.angle-dial-azimuth .dial-num').length,
      lettere: [...document.querySelectorAll('.angle-dial-azimuth .dial-letter')].map((e) => ({ t: e.textContent, d: getComputedStyle(e).display })),
    }))
    expect(d.tilt.map((x) => x.t)).toEqual(['0°', '90°'])
    expect(d.tilt.every((x) => x.d !== 'none')).toBe(true)
    expect(d.azNum).toBe(0)
    expect(d.lettere.map((x) => x.t)).toEqual(['N', 'E', 'S', 'O'])
    expect(d.lettere.every((x) => x.d !== 'none')).toBe(true)
  })


  test('trascinamento del cursore (grande) sul quarto di cerchio e sulla bussola', async ({ page, pvgis }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    for (const [nome, kind] of [['Inclinazione', 'tilt'], ['Orientamento (azimut da Nord)', 'az']] as const) {
      const s = dial(page, nome)
      const box = (await s.locator('xpath=ancestor::div[contains(@class,"dial-control")]').boundingBox())!
      const punto = (x: number, y: number) => ({ x: box.x + (x / 200) * box.width, y: box.y + (y / 200) * box.height })
      const handle = (await page.locator(`.angle-dial-${kind === 'tilt' ? 'tilt' : 'azimuth'} .dial-handle`).boundingBox())!
      // Il cursore è più grande di quello di A? Lato minimo realistico per un bersaglio di tocco: ≥ 20 px.
      expect(handle.width).toBeGreaterThanOrEqual(20)
      const da = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 }
      const a = kind === 'tilt' ? punto(TILT.cx + TILT.r * Math.cos(60 * RAD), TILT.cy - TILT.r * Math.sin(60 * RAD)) : punto(AZ.cx + AZ.r * Math.sin(90 * RAD), AZ.cy - AZ.r * Math.cos(90 * RAD))
      await page.mouse.move(da.x, da.y)
      await page.mouse.down()
      await page.mouse.move((da.x + a.x) / 2, (da.y + a.y) / 2, { steps: 5 })
      await page.mouse.move(a.x, a.y, { steps: 5 })
      await page.mouse.up()
      const v = Number(await s.inputValue())
      expect(Math.abs(v - (kind === 'tilt' ? 60 : 90)), `${nome}: ${v}`).toBeLessThanOrEqual(2)
      await expect(page.getByLabel(nome === 'Inclinazione' ? 'Inclinazione' : 'Orientamento (azimut da Nord)', { exact: true })).toHaveValue(String(v))
    }
    // Trascinamento oltre Nord sulla bussola: nessun salto.
    const s = dial(page, 'Orientamento (azimut da Nord)')
    const box = (await s.locator('xpath=ancestor::div[contains(@class,"dial-control")]').boundingBox())!
    const punto = (deg: number) => ({ x: box.x + ((AZ.cx + AZ.r * Math.sin(deg * RAD)) / 200) * box.width, y: box.y + ((AZ.cy - AZ.r * Math.cos(deg * RAD)) / 200) * box.height })
    const h = (await page.locator('.angle-dial-azimuth .dial-handle').boundingBox())!
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
    await page.mouse.down()
    const visti: number[] = []
    for (const deg of [80, 60, 30, 10, 0, 350, 330, 300]) {
      const p = punto(deg)
      await page.mouse.move(p.x, p.y, { steps: 3 })
      visti.push(Number(await s.inputValue()))
    }
    await page.mouse.up()
    for (let i = 1; i < visti.length; i++) {
      const d = Math.abs(((visti[i] - visti[i - 1] + 540) % 360) - 180)
      expect(d, `salto ${visti.join(',')}`).toBeLessThanOrEqual(80) // differenza circolare fra due passi: nessun salto
    }
    expect(Math.abs(visti[visti.length - 1] - 300)).toBeLessThanOrEqual(2)
  })
})

// ---------------------------------------------------------------------------------------------
// Caratteri: nessuna richiesta fuori dall'origine. L'app scarica SOLO Figtree; le pagine documento
// (/informativa, /licenze) dalla #97 lo stesso file di Figtree, e nient'altro.
// ---------------------------------------------------------------------------------------------
const FONT_ATTESI_APP = ['figtree-latin-wght-normal']
const FONT_ATTESI_DOCUMENTI = ['figtree-latin-wght-normal']
const nomeFont = (u: string) => new URL(u).pathname.split('/').pop()!.replace(/\.[A-Za-z0-9_-]{8,}\.woff2$|-[A-Za-z0-9_-]{8}\.woff2$/, '').replace(/\.woff2$/, '')

test.describe('caratteri', () => {
  test('app (partenza a freddo): solo Figtree, nessun Barlow, tutto dalla nostra origine', async ({ page, pvgis }) => {
    const richieste: string[] = []
    page.on('request', (r) => richieste.push(r.url()))
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.getByText('Come è calcolata la stima').click()
    await page.evaluate(() => document.fonts.ready)
    const origine = new URL(page.url()).origin
    expect(richieste.filter((u) => !u.startsWith(origine) && !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('https://tile.openstreetmap.org/'))).toEqual([])
    const font = richieste.filter((u) => u.split('?')[0].endsWith('.woff2')).map(nomeFont)
    expect(font.length).toBeGreaterThan(0)
    expect(font.filter((f) => /barlow/i.test(f)), 'nessun Barlow nell\'app').toEqual([])
    expect([...new Set(font)].sort()).toEqual(FONT_ATTESI_APP)
    // Il primo carattere di ogni testo visibile è Figtree.
    const usati = await page.evaluate(() => {
      const set = new Set<string>()
      for (const el of document.querySelectorAll('body *')) {
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue
        if (el.getClientRects().length === 0) continue
        set.add(getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/['"]/g, ''))
      }
      return [...set]
    })
    expect(usati.filter((f) => /barlow/i.test(f))).toEqual([])
    expect(usati).toContain('Figtree')
  })

  for (const percorso of ['/informativa', '/licenze']) {
    test(`${percorso}: solo Figtree (stesso file dell'app), nessun Barlow, nessuna richiesta esterna`, async ({ page }) => {
      const richieste: string[] = []
      page.on('request', (r) => richieste.push(r.url()))
      await page.goto(percorso)
      await page.evaluate(() => document.fonts.ready)
      const origine = new URL(page.url()).origin
      expect(richieste.filter((u) => !u.startsWith(origine) && !u.startsWith('data:'))).toEqual([])
      const font = [...new Set(richieste.filter((u) => u.split('?')[0].endsWith('.woff2')).map(nomeFont))].sort()
      expect(font.filter((f) => /barlow/i.test(f)), 'nessun Barlow nelle pagine documento').toEqual([])
      // Esattamente un file di carattere: quello di Figtree.
      expect(font).toEqual(FONT_ATTESI_DOCUMENTI)
      // Un FontFace Figtree è davvero caricato (non basta la richiesta).
      expect(
        await page.evaluate(() => [...document.fonts].filter((f) => f.family.replace(/['"]/g, '') === 'Figtree' && f.status === 'loaded').length),
      ).toBeGreaterThan(0)
      // Ogni testo visibile ha Figtree come primo carattere della pila.
      const usati = await page.evaluate(() => {
        const set = new Set<string>()
        for (const el of document.querySelectorAll('body *')) {
          if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue
          if (getComputedStyle(el).fontFamily.includes('monospace')) continue // code e pre restano a spaziatura fissa
          set.add(getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/['"]/g, ''))
        }
        return [...set]
      })
      expect(usati).toEqual(['Figtree'])
    })
  }
})

// ---------------------------------------------------------------------------------------------
// Nessuno scorrimento orizzontale, nessun elemento che esce a destra: 5 larghezze × 2 temi,
// anche con messaggio d'errore lunghissimo senza spazi e con risultati non aggiornati (due cornici).
// ---------------------------------------------------------------------------------------------
async function sporgenze(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const cw = document.documentElement.clientWidth
    const out: string[] = []
    if (document.documentElement.scrollWidth > cw) out.push(`html scrollWidth ${document.documentElement.scrollWidth} > ${cw}`)
    if (document.body.scrollWidth > cw) out.push(`body scrollWidth ${document.body.scrollWidth} > ${cw}`)
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('.leaflet-container, [aria-hidden="true"] svg, .chart-plot')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      if (getComputedStyle(el).position === 'fixed' || getComputedStyle(el).visibility === 'hidden') continue
      if (r.right > cw + 1 || r.left < -1) out.push(`${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''}: ${Math.round(r.left)}..${Math.round(r.right)} (finestra ${cw})`)
    }
    return out.slice(0, 8)
  })
}


for (const colorScheme of ['light', 'dark'] as const) {
  for (const larghezza of [320, 360, 390, 412, 1440]) {
    test(`senza scorrimento orizzontale: ${colorScheme}, ${larghezza} px (normale, errore lungo, non aggiornato)`, async ({ page, pvgis, consoleGuard }) => {
        consoleGuard.allow(/Failed to load resource/)
        await page.emulateMedia({ colorScheme })
        await page.setViewportSize({ width: larghezza, height: 800 })
        await orologioFermo(page)
        await avvio(page, pvgis)
        await page.getByText('Come è calcolata la stima').click()
        await page.getByText('Tabella dei valori mensili').click()
        expect(await sporgenze(page), 'normale').toEqual([])
        // Stato non aggiornato (attesa).
        await impostaPosizione(page, MILANO.lat, MILANO.lon)
        await expect(page.getByText('Valori della posizione precedente')).toHaveCount(2)
        expect(await sporgenze(page), 'non aggiornato').toEqual([])
        // Errore con messaggio lungo e senza spazi, sopra i risultati vecchi.
        pvgis.failWithBody(400, { message: 'Q'.repeat(400) })
        await page.clock.runFor(DEBOUNCE_MS)
        await expect(page.getByRole('alert')).toBeVisible()
        expect(await sporgenze(page), 'errore lungo').toEqual([])
        // Valori estremi nei campi e nei comandi.
        await apriAvanzate(page)
        await page.getByLabel('Numero di pannelli', { exact: true }).fill('50')
        await page.getByLabel('Potenza di un pannello', { exact: true }).fill('700')
        await page.getByLabel("Potenza totale dell'impianto", { exact: true }).fill('35')
        await page.getByLabel('Inclinazione', { exact: true }).fill('90')
        await page.getByLabel('Orientamento (azimut da Nord)', { exact: true }).fill('359')
        expect(await sporgenze(page), 'valori estremi').toEqual([])
    })
  }
}

// ---------------------------------------------------------------------------------------------
// Barra fissa del telefono: aria-hidden, non copre l'ultimo contenuto, incollata in basso, altezza
// uguale in tutti gli stati.
// ---------------------------------------------------------------------------------------------
test.describe('barra fissa', () => {
  for (const larghezza of [320, 390, 412, 819]) {
    test(`${larghezza} px: aria-hidden, senza elementi focalizzabili, incollata in basso, fine pagina non coperta`, async ({ page, pvgis }) => {
      await page.setViewportSize({ width: larghezza, height: 700 })
      await orologioFermo(page)
      await avvio(page, pvgis)
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      const m = await page.evaluate(() => {
        const bar = document.querySelector('.sticky-total')!.getBoundingClientRect()
        const foot = document.querySelector('footer')!.getBoundingClientRect()
        return { h: Math.round(bar.height), top: bar.top, bottom: bar.bottom, vh: window.innerHeight, footBottom: foot.bottom, hidden: document.querySelector('.sticky-total')!.getAttribute('aria-hidden'), focusable: document.querySelectorAll('.sticky-total a, .sticky-total button, .sticky-total [tabindex]').length }
      })
      expect(m.hidden).toBe('true')
      expect(m.focusable).toBe(0)
      expect(m.h).toBe(64)
      expect(Math.abs(m.bottom - m.vh)).toBeLessThanOrEqual(1) // incollata in basso
      expect(m.footBottom).toBeLessThanOrEqual(m.top + 0.5)
    })
  }

  test('390 px: stati «Aggiorno…», «Scarico…», errore: stessa altezza (64 px) e testo atteso', async ({ page, pvgis, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource/)
    await page.setViewportSize({ width: 390, height: 700 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    const altezza = () => page.locator('.sticky-total').evaluate((e) => Math.round(e.getBoundingClientRect().height))
    const testo = () => page.locator('.sticky-total').innerText()
    const gate = pvgis.hold()
    await impostaPosizione(page, MILANO.lat, MILANO.lon)
    expect(await altezza(), 'attesa').toBe(64)
    expect(await testo(), 'attesa').toContain('Aggiorno')
    await page.clock.runFor(DEBOUNCE_MS)
    expect(await altezza(), 'download').toBe(64)
    expect(await testo(), 'download').toContain('Aggiorno')
    gate.release()
    await expect(page.getByText('Scarico l\'anno tipo da PVGIS…')).toHaveCount(0)
    pvgis.gatewayError(503)
    await impostaPosizione(page, NAPOLI_LAT, NAPOLI_LON)
    await page.clock.runFor(DEBOUNCE_MS)
    await expect(page.getByRole('alert')).toBeVisible()
    expect(await altezza(), 'errore').toBe(64)
    expect(await testo(), 'errore').toContain('Dati non disponibili')
  })
})
const NAPOLI_LAT = '40,8518' // Roma e Milano sono già in memoria: una posizione nuova forza il download
const NAPOLI_LON = '14,2681'

// ---------------------------------------------------------------------------------------------
// Grafico: regole dataviz (barre ≤ 24 px, valori solo su massimo e minimo, tabella, anello di focus).
// ---------------------------------------------------------------------------------------------
test.describe('grafico', () => {
  for (const larghezza of [320, 390, 1280, 1440]) {
    test(`${larghezza} px: barre ≤ 24 px, due soli valori scritti (max e min), tabella, anello di focus visibile`, async ({ page, pvgis }) => {
      await page.setViewportSize({ width: larghezza, height: 900 })
      await orologioFermo(page)
      await avvio(page, pvgis)
      const m = await page.evaluate(() => {
        const bars = [...document.querySelectorAll('.chart-bar-fill')].map((e) => e.getBoundingClientRect().width)
        const valori = [...document.querySelectorAll('.chart-value')].map((e) => e.textContent)
        const kwh = [...document.querySelectorAll('.chart-bar')].map((e) => Number(e.getAttribute('aria-label')!.replace(/\D/g, '')))
        return { bars, valori, kwh }
      })
      expect(m.bars).toHaveLength(12)
      for (const w of m.bars) expect(w).toBeLessThanOrEqual(24.01)
      expect(m.valori).toHaveLength(2)
      expect(m.valori.map((v) => Number(v!.replace(/\D/g, ''))).sort((a, b) => a - b)).toEqual([Math.min(...m.kwh), Math.max(...m.kwh)])
      // Tabella dei valori disponibile, 12 righe.
      await page.getByText('Tabella dei valori mensili').click()
      await expect(page.locator('.chart-table tbody tr')).toHaveCount(12)
      // Tab sul primo mese: l'anello compare, attorno alla fascia, tratto ≥ 2 px, non sulla barra.
      const primo = page.locator('.chart-bar').first()
      await primo.focus()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Tab')
      await expect(primo).toBeFocused()
      const f = await primo.evaluate((el) => {
        const cf = el.querySelector('.chart-focus')!
        const s = getComputedStyle(cf)
        const rf = cf.getBoundingClientRect()
        const bf = el.querySelector('.chart-bar-fill')!.getBoundingClientRect()
        return { display: s.display, w: parseFloat(s.strokeWidth), stroke: s.stroke, fill: s.fill, rfW: rf.width, bfW: bf.width, rfL: rf.left, bfL: bf.left, rfR: rf.right, bfR: bf.right }
      })
      expect(f.display).not.toBe('none')
      expect(f.w).toBeGreaterThanOrEqual(2)
      expect(f.fill).toBe('none')
      expect(f.rfW).toBeGreaterThan(f.bfW)
      expect(f.rfL).toBeLessThan(f.bfL)
      expect(f.rfR).toBeGreaterThan(f.bfR)
    })
  }

  test('passaggio del mouse: valore del mese in un suggerimento, nessun errore', async ({ page, pvgis }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.locator('.chart-bar').nth(6).hover()
    await expect(page.locator('.chart-tooltip')).toContainText('Luglio')
  })
})

// ---------------------------------------------------------------------------------------------
// Preferenze del sistema: forced-colors, riduzione del movimento, ingrandimento del testo.
// ---------------------------------------------------------------------------------------------
test.describe('preferenze del sistema', () => {
  test('forced-colors: anello di focus del primo comando con colori di sistema', async ({ page, pvgis }) => {
    await page.emulateMedia({ forcedColors: 'active' })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.locator('body').click({ position: { x: 1, y: 1 } })
    await page.keyboard.press('Tab') // interruttore del tema
    await page.keyboard.press('Tab')
    const primo = page.getByRole('slider', { name: 'Inclinazione (slider)', exact: true })
    await expect(primo).toBeFocused()
    const anello = await page.evaluate(() => {
      const r = document.querySelector('.angle-dial-tilt .dial-ring') as SVGElement
      const s = getComputedStyle(r)
      return { stroke: s.stroke, w: parseFloat(s.strokeWidth), display: s.display, testo: getComputedStyle(document.body).color, bg: getComputedStyle(document.body).backgroundColor }
    })
    expect(anello.display).not.toBe('none')
    expect(anello.w).toBeGreaterThan(0)
    expect(contrasto(anello.stroke, anello.bg)).toBeGreaterThanOrEqual(3)
  })

  test('B: forced-colors con risultati non aggiornati: due cornici in CanvasText, etichette leggibili', async ({ page, pvgis }) => {
    await page.emulateMedia({ forcedColors: 'active' })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await impostaPosizione(page, MILANO.lat, MILANO.lon)
    await expect(page.getByText('Valori della posizione precedente')).toHaveCount(2)
    const m = await page.evaluate(() => {
      const text = getComputedStyle(document.body).color
      const cornici = [...document.querySelectorAll('.stale-results.is-stale')].map((e) => { const s = getComputedStyle(e); return { c: s.borderTopColor, st: s.borderTopStyle, w: parseFloat(s.borderTopWidth) } })
      const et = [...document.querySelectorAll('.stale-label')].map((e) => { const s = getComputedStyle(e); return { c: s.color, bg: s.backgroundColor, b: s.borderTopColor } })
      return { text, cornici, et }
    })
    expect(m.cornici).toHaveLength(2)
    for (const c of m.cornici) { expect(c.c).toBe(m.text); expect(c.st).toBe('dashed'); expect(c.w).toBe(2) }
    for (const e of m.et) { expect(e.c).toBe(m.text); expect(contrasto(e.c, e.bg)).toBeGreaterThanOrEqual(4.5) }
  })

  test('prefers-reduced-motion: nessuna animazione né transizione attiva', async ({ page, pvgis }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await orologioFermo(page)
    await avvio(page, pvgis)
    const m = await page.evaluate(() => ({
      anim: document.getAnimations().map((a) => a.constructor.name + ':' + ((a.effect as KeyframeEffect | null)?.target as Element | null)?.className),
      lunghe: [...document.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return parseFloat(s.transitionDuration) > 0 || parseFloat(s.animationDuration) > 0 }).map((e) => `${e.tagName}.${(e.getAttribute('class') ?? '')}`).filter((x) => !/leaflet/.test(x)).slice(0, 5),
    }))
    expect(m.anim).toEqual([])
    expect(m.lunghe).toEqual([])
  })

  test('testo ingrandito al 200 % e finestra stretta (400 %): niente scorrimento orizzontale', async ({ page, pvgis }) => {
    await page.setViewportSize({ width: 640, height: 900 }) // 1280 px a zoom 200 %
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
    expect(await sporgenze(page), 'testo 200 %').toEqual([])
    await page.setViewportSize({ width: 320, height: 900 }) // 1280 px a zoom 400 % (reflow WCAG 1.4.10)
    expect(await sporgenze(page), 'reflow 320 px con testo 200 %').toEqual([])
  })
})

// ---------------------------------------------------------------------------------------------
// Piè di pagina sulla privacy: testo nuovo (#94), nessuna menzione di aspetto salvato.
// ---------------------------------------------------------------------------------------------
test('piè di pagina: dice che sul dispositivo non si salva nulla; nessun accenno ad aspetti', async ({ page, pvgis }) => {
  await orologioFermo(page)
  await avvio(page, pvgis)
  const testo = (await page.locator('footer').innerText()).replace(/\s+/g, ' ')
  expect(testo).toContain('non usa cookie')
  expect(testo).toContain('Sul tuo dispositivo non salva nulla')
  expect(testo).not.toMatch(/Strumento|Giornata di sole|l'aspetto/)
  expect(testo).toContain('PVGIS')
  expect(testo).toContain('OpenStreetMap')
})
