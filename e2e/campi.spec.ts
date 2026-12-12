import type { Locator } from '@playwright/test'
import { expect, test } from './fixtures'
import { MONTH_NAMES } from '../src/ui/format'
import { DEBOUNCE_MS, ETICHETTE, avvio, campo, contrasto, orologioFermo, sincronizza, slider, totale, apriAvanzate } from './helpers'

/** Anello di focus della barra a fuoco: colore, spessore, contrasto e distanza dalla barra (#20). */
async function verificaAnello(barra: Locator, nome: string): Promise<void> {
  const d = await barra.evaluate((g) => {
    const anello = g.querySelector('.chart-focus')!
    const s = getComputedStyle(anello)
    const r = anello.getBoundingClientRect()
    const b = g.querySelector('.chart-bar-fill')!.getBoundingClientRect()
    // --focus-ring risolto come colore di testo: il browser lo restituisce nello stesso formato del tratto.
    // (#94: nel tema scuro non coincide più con --ink, è bianco.)
    const sonda = document.createElement('span')
    sonda.style.color = 'var(--focus-ring)'
    document.body.append(sonda)
    const fg = getComputedStyle(sonda).color
    sonda.remove()
    return {
      display: s.display, stroke: s.stroke, fg, sfondo: getComputedStyle(document.body).backgroundColor,
      width: parseFloat(s.strokeWidth), vector: s.vectorEffect,
      ring: { l: r.left, r: r.right, t: r.top, b: r.bottom },
      bar: { l: b.left, r: b.right, t: b.top, b: b.bottom },
    }
  })
  expect(d.display, `${nome}: anello visibile`).not.toBe('none')
  expect(d.stroke, `${nome}: tratto = --focus-ring`).toBe(d.fg)
  expect(d.width, `${nome}: spessore`).toBeGreaterThanOrEqual(2)
  expect(d.vector, `${nome}: vector-effect`).toBe('non-scaling-stroke')
  expect(contrasto(d.stroke, d.sfondo), `${nome}: contrasto tratto/sfondo`).toBeGreaterThanOrEqual(3)
  // L'anello non tocca la barra: tra la barra e il bordo interno del tratto resta spazio libero.
  const w = d.width
  expect(d.bar.l, `${nome}: sinistra`).toBeGreaterThan(d.ring.l + w)
  expect(d.bar.r, `${nome}: destra`).toBeLessThan(d.ring.r - w)
  expect(d.bar.t, `${nome}: sopra`).toBeGreaterThan(d.ring.t + w)
  expect(d.bar.b, `${nome}: sotto`).toBeLessThan(d.ring.b - w)
}

// Controllo dei campi numerici e uso da tastiera.
// Comportamento reale dell'app (NumberSlider): un testo non valido mostra il messaggio e
// aria-invalid=true, il valore dell'app resta l'ultimo valido; all'uscita dal campo (blur)
// il campo torna a mostrare l'ultimo valore valido.

const MSG_NUMERO = 'Inserisci un numero'
const MSG_INTERO = 'Inserisci un numero intero'

interface Caso {
  titolo: string
  etichetta: string
  testo: string
  messaggio: string
  /** Valore che il campo deve mostrare dopo l'uscita (ultimo valore valido). */
  dopoBlur: string
}

const LAT_OK = '41,9028'
const casi: Caso[] = [
  { titolo: 'latitudine 33,9 (sotto il minimo 34)', etichetta: ETICHETTE.lat, testo: '33,9', messaggio: 'Il valore deve essere tra 34 e 72', dopoBlur: LAT_OK },
  { titolo: 'latitudine 72,1 (sopra il massimo 72)', etichetta: ETICHETTE.lat, testo: '72,1', messaggio: 'Il valore deve essere tra 34 e 72', dopoBlur: LAT_OK },
  { titolo: 'latitudine "abc"', etichetta: ETICHETTE.lat, testo: 'abc', messaggio: MSG_NUMERO, dopoBlur: LAT_OK },
  { titolo: 'latitudine "1e3" (notazione esponenziale)', etichetta: ETICHETTE.lat, testo: '1e3', messaggio: MSG_NUMERO, dopoBlur: LAT_OK },
  { titolo: 'latitudine vuota', etichetta: ETICHETTE.lat, testo: '', messaggio: MSG_NUMERO, dopoBlur: LAT_OK },
  { titolo: 'latitudine "NaN"', etichetta: ETICHETTE.lat, testo: 'NaN', messaggio: MSG_NUMERO, dopoBlur: LAT_OK },
  { titolo: 'latitudine "Infinity"', etichetta: ETICHETTE.lat, testo: 'Infinity', messaggio: MSG_NUMERO, dopoBlur: LAT_OK },
  { titolo: 'latitudine "41,5,2" (due virgole)', etichetta: ETICHETTE.lat, testo: '41,5,2', messaggio: MSG_NUMERO, dopoBlur: LAT_OK },
  { titolo: 'latitudine "41.5.2" (due punti)', etichetta: ETICHETTE.lat, testo: '41.5.2', messaggio: MSG_NUMERO, dopoBlur: LAT_OK },
  { titolo: 'latitudine "41,5.2" (virgola e punto)', etichetta: ETICHETTE.lat, testo: '41,5.2', messaggio: MSG_NUMERO, dopoBlur: LAT_OK },
  { titolo: 'longitudine -25,1 (sotto il minimo -25)', etichetta: ETICHETTE.lon, testo: '-25,1', messaggio: 'Il valore deve essere tra -25 e 45', dopoBlur: '12,4964' },
  { titolo: 'longitudine 45,1 (sopra il massimo 45)', etichetta: ETICHETTE.lon, testo: '45,1', messaggio: 'Il valore deve essere tra -25 e 45', dopoBlur: '12,4964' },
  { titolo: 'potenza totale 0,09 (minimo 0,1)', etichetta: ETICHETTE.totale, testo: '0,09', messaggio: 'Il valore deve essere tra 0,1 e 35', dopoBlur: '4,30' },
  { titolo: 'potenza totale 35,1 (massimo 35)', etichetta: ETICHETTE.totale, testo: '35,1', messaggio: 'Il valore deve essere tra 0,1 e 35', dopoBlur: '4,30' },
  { titolo: 'potenza totale 4,3001 (quattro decimali)', etichetta: ETICHETTE.totale, testo: '4,3001', messaggio: 'Usa al massimo 3 cifre decimali', dopoBlur: '4,30' },
  { titolo: 'potenza totale "abc"', etichetta: ETICHETTE.totale, testo: 'abc', messaggio: MSG_NUMERO, dopoBlur: '4,30' },
  { titolo: 'potenza totale vuota', etichetta: ETICHETTE.totale, testo: '', messaggio: MSG_NUMERO, dopoBlur: '4,30' },
  { titolo: 'pannelli "2,5" (non intero)', etichetta: ETICHETTE.pannelli, testo: '2,5', messaggio: MSG_INTERO, dopoBlur: '10' },
  { titolo: 'pannelli 0 (sotto il minimo 1)', etichetta: ETICHETTE.pannelli, testo: '0', messaggio: 'Il valore deve essere tra 1 e 50', dopoBlur: '10' },
  { titolo: 'pannelli 51 (sopra il massimo 50)', etichetta: ETICHETTE.pannelli, testo: '51', messaggio: 'Il valore deve essere tra 1 e 50', dopoBlur: '10' },
  { titolo: 'pannelli negativo', etichetta: ETICHETTE.pannelli, testo: '-3', messaggio: 'Il valore deve essere tra 1 e 50', dopoBlur: '10' },
  { titolo: 'inclinazione 91', etichetta: ETICHETTE.inclinazione, testo: '91', messaggio: 'Il valore deve essere tra 0 e 90', dopoBlur: '35' },
  { titolo: 'inclinazione -1', etichetta: ETICHETTE.inclinazione, testo: '-1', messaggio: 'Il valore deve essere tra 0 e 90', dopoBlur: '35' },
  { titolo: 'inclinazione decimale 35,5', etichetta: ETICHETTE.inclinazione, testo: '35,5', messaggio: MSG_INTERO, dopoBlur: '35' },
  { titolo: 'azimut 360 (massimo 359)', etichetta: ETICHETTE.azimut, testo: '360', messaggio: 'Il valore deve essere tra 0 e 359', dopoBlur: '180' },
  { titolo: 'potenza 99 (minimo 100)', etichetta: ETICHETTE.potenza, testo: '99', messaggio: 'Il valore deve essere tra 100 e 700', dopoBlur: '430' },
  { titolo: 'potenza 701 (massimo 700)', etichetta: ETICHETTE.potenza, testo: '701', messaggio: 'Il valore deve essere tra 100 e 700', dopoBlur: '430' },
  { titolo: 'perdite 30,1 (massimo 30)', etichetta: ETICHETTE.perdite, testo: '30,1', messaggio: 'Il valore deve essere tra 0 e 30', dopoBlur: '14,0' },
  { titolo: 'perdite -0,1 (minimo 0)', etichetta: ETICHETTE.perdite, testo: '-0,1', messaggio: 'Il valore deve essere tra 0 e 30', dopoBlur: '14,0' },
]

test.describe('valori non validi', () => {
  for (const c of casi) {
    test(`${c.titolo}: messaggio, aria-invalid, nessuna richiesta, ultimo valore valido all'uscita`, async ({ page, pvgis }) => {
      await orologioFermo(page)
      await avvio(page, pvgis)
      if (c.etichetta === ETICHETTE.pannelli || c.etichetta === ETICHETTE.potenza) await apriAvanzate(page)
      const prima = pvgis.count
      const risultatoPrima = await totale(page).innerText()

      const input = campo(page, c.etichetta)
      await input.fill(c.testo)
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      // Un solo avviso nella pagina, con il testo giusto.
      await expect(page.getByRole('alert')).toHaveText(c.messaggio)

      // Passa più tempo dell'attesa: nessun download e il risultato non cambia.
      await page.clock.runFor(5 * DEBOUNCE_MS)
      await sincronizza(page)
      expect(pvgis.count).toBe(prima)
      expect(await totale(page).innerText()).toBe(risultatoPrima)
      await expect(page.locator('body')).not.toContainText('NaN')

      // All'uscita dal campo torna l'ultimo valore valido e l'avviso sparisce.
      await input.blur()
      await expect(input).toHaveValue(c.dopoBlur)
      await expect(input).toHaveAttribute('aria-invalid', 'false')
      await expect(page.getByRole('alert')).toHaveCount(0)
    })
  }

  test('lo slider non cambia mentre il testo è non valido', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    await campo(page, ETICHETTE.inclinazione).fill('abc')
    await expect(slider(page, ETICHETTE.inclinazione)).toHaveValue('35')
  })

  test('ultimo valore valido: scrivo 45, poi un testo non valido, esco dal campo', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const lat = campo(page, ETICHETTE.lat)
    await lat.fill('45')
    await expect(lat).toHaveAttribute('aria-invalid', 'false')
    await lat.fill('33,9')
    await expect(lat).toHaveAttribute('aria-invalid', 'true')
    await lat.blur()
    await expect(lat).toHaveValue('45,0000')
  })
})

test.describe('input malevoli', () => {
  const ostili = [
    '<script>window.__xss = 1</script>',
    '<img src=x onerror="window.__xss=1">',
    '"><svg onload=window.__xss=1>',
    "'; DROP TABLE x; --",
    '../../etc/passwd',
    '${7*7}',
    '{{7*7}}',
    'A'.repeat(200_000),
  ]
  for (const testo of ostili) {
    test(`testo ostile (${testo.slice(0, 30)}${testo.length > 30 ? '…' : ''}) nei campi: solo "Inserisci un numero", nessuna esecuzione`, async ({ page, pvgis }) => {
      await orologioFermo(page)
      await avvio(page, pvgis)
      await apriAvanzate(page)
      const prima = pvgis.count
      for (const etichetta of [ETICHETTE.lat, ETICHETTE.totale, ETICHETTE.pannelli, ETICHETTE.perdite]) {
        const input = campo(page, etichetta)
        await input.fill(testo)
        await expect(page.getByRole('alert')).toHaveText(MSG_NUMERO)
        await expect(input).toHaveAttribute('aria-invalid', 'true')
        await input.blur()
      }
      expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
      await page.clock.runFor(5 * DEBOUNCE_MS)
      await sincronizza(page)
      // Nessun dato dell'utente finisce in una richiesta: nessuna richiesta, e il risultato resta.
      expect(pvgis.count).toBe(prima)
      await expect(totale(page)).toContainText('kWh')
    })
  }
})

test.describe('valori validi', () => {
  const validi: [string, string, string][] = [
    ['virgola decimale', ETICHETTE.lat, '41,5'],
    ['punto decimale', ETICHETTE.lat, '41.5'],
    ['spazi attorno al numero', ETICHETTE.lat, '  41,5  '],
    ['minimo della latitudine', ETICHETTE.lat, '34'],
    ['massimo della latitudine', ETICHETTE.lat, '72'],
    ['minimo della longitudine', ETICHETTE.lon, '-25'],
    ['massimo della longitudine', ETICHETTE.lon, '45'],
    ['inclinazione 0', ETICHETTE.inclinazione, '0'],
    ['inclinazione 90', ETICHETTE.inclinazione, '90'],
    ['azimut 0', ETICHETTE.azimut, '0'],
    ['azimut 359', ETICHETTE.azimut, '359'],
    ['potenza totale minima 0,1', ETICHETTE.totale, '0,1'],
    ['potenza totale massima 35', ETICHETTE.totale, '35'],
    ['potenza totale con 3 decimali 3,045', ETICHETTE.totale, '3,045'],
    ['potenza totale con punto 7.5', ETICHETTE.totale, '7.5'],
    ['potenza totale con zeri finali 4,3000', ETICHETTE.totale, '4,3000'],
    ['1 pannello', ETICHETTE.pannelli, '1'],
    ['50 pannelli', ETICHETTE.pannelli, '50'],
    ['potenza 100', ETICHETTE.potenza, '100'],
    ['potenza 700', ETICHETTE.potenza, '700'],
    ['perdite 0', ETICHETTE.perdite, '0'],
    ['perdite 30', ETICHETTE.perdite, '30'],
    ['perdite con punto 12.5', ETICHETTE.perdite, '12.5'],
  ]
  for (const [titolo, etichetta, testo] of validi) {
    test(`${titolo} ("${testo}") è accettato: nessun errore e nessun NaN`, async ({ page, pvgis }) => {
      await orologioFermo(page)
      await avvio(page, pvgis)
      if (etichetta === ETICHETTE.pannelli || etichetta === ETICHETTE.potenza) await apriAvanzate(page)
      const input = campo(page, etichetta)
      await input.fill(testo)
      await expect(input).toHaveAttribute('aria-invalid', 'false')
      await expect(page.getByRole('alert')).toHaveCount(0)
      await page.clock.runFor(DEBOUNCE_MS)
      await expect(totale(page)).toContainText('kWh')
      await expect(page.locator('body')).not.toContainText('NaN')
    })
  }
})

test.describe('tastiera', () => {
  test('Tab raggiunge in ordine i parametri e poi le 12 barre, sempre con fuoco visibile', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)

    // Nel DOM (#56, #94): prima i comandi circolari della scena (lo slider precede il campo), poi la mappa,
    // poi latitudine e longitudine (solo campo), poi gli altri parametri (il campo precede lo slider).
    const MAPPA = 'mappa'
    const SOMMARIO = 'sommario'
    const ordine: (Locator | typeof MAPPA | typeof SOMMARIO)[] = [
      slider(page, ETICHETTE.inclinazione), campo(page, ETICHETTE.inclinazione),
      slider(page, ETICHETTE.azimut), campo(page, ETICHETTE.azimut),
      MAPPA,
      campo(page, ETICHETTE.lat), campo(page, ETICHETTE.lon),
      ...[ETICHETTE.totale, ETICHETTE.perdite].flatMap((e) => [campo(page, e), slider(page, e)]),
      // Area «Opzioni avanzate» (si apre sotto): sommario, poi i due parametri dei pannelli.
      SOMMARIO,
      ...[ETICHETTE.pannelli, ETICHETTE.potenza].flatMap((e) => [campo(page, e), slider(page, e)]),
    ]

    // La mappa (contenitore, due pulsanti di zoom, due link all'attribuzione) sta fra i comandi e i campi:
    // dopo i comandi si riparte dall'ultimo suo controllo («Segnala un errore nella mappa», D19), così il
    // primo Tab arriva a latitudine. (La prova della mappa è in mappa.spec.ts.)
    const attribuzione = page.getByRole('link', { name: 'Segnala un errore nella mappa' })
    await expect(attribuzione).toBeVisible()
    await page.locator('body').click({ position: { x: 1, y: 1 } }) // il primo Tab parte dall'inizio pagina
    await page.keyboard.press('Tab') // #96: prima di tutto l'interruttore del tema
    await expect(page.getByRole('switch', { name: 'Tema scuro', exact: true })).toBeFocused()
    for (const controllo of ordine) {
      if (controllo === MAPPA) {
        await attribuzione.focus()
        continue
      }
      if (controllo === SOMMARIO) {
        // Il sommario si apre da tastiera (Invio): solo allora i due parametri dei pannelli entrano nel giro.
        await page.keyboard.press('Tab')
        await expect(page.locator('details.advanced > summary')).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(page.locator('details.advanced')).toHaveAttribute('open', '')
        continue
      }
      await page.keyboard.press('Tab')
      await expect(controllo).toBeFocused()
      // Comandi circolari: niente contorno sul <input> trasparente, il fuoco è l'anello SVG .dial-ring.
      if (await controllo.evaluate((el) => el.classList.contains('dial-input'))) {
        const anello = await controllo.evaluate((el) => {
          const ring = el.closest('.dial-control')!.querySelector('.dial-ring')!
          const s = getComputedStyle(ring)
          return { display: s.display, w: parseFloat(s.strokeWidth), stroke: s.stroke, bg: getComputedStyle(document.body).backgroundColor }
        })
        expect(anello.display, 'anello del comando circolare visibile').not.toBe('none')
        expect(anello.w).toBeGreaterThanOrEqual(2)
        expect(contrasto(anello.stroke, anello.bg), 'anello/sfondo').toBeGreaterThanOrEqual(3)
        continue
      }
      // Fuoco visibile (#56: l'anello non è più sul <input> stesso): campo di testo = contorno del
      // contenitore `.num` (:focus-within); slider = anello a 3 strati sul cursore (box-shadow del pezzo
      // ::-webkit-slider-thumb); in ogni altro caso il contorno dell'elemento. Colore dell'anello = --ink.
      const f = await controllo.evaluate((el) => {
        const sonda = document.createElement('span')
        sonda.style.color = 'var(--focus-ring)'
        document.body.append(sonda)
        const ink = getComputedStyle(sonda).color
        sonda.remove()
        const proprio = getComputedStyle(el)
        const num = el.closest('.num')
        const contorno = (s: CSSStyleDeclaration) => ({ style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor })
        const range = el instanceof HTMLInputElement && el.type === 'range'
        // Chromium non restituisce lo stile calcolato di ::-webkit-slider-thumb (sempre "none"): si legge la
        // regola CSS che si applica al fuoco da tastiera e si controlla che riguardi questo elemento.
        let thumb = ''
        if (range && el.matches(':focus-visible')) {
          for (const sheet of document.styleSheets) {
            for (const rule of sheet.cssRules) {
              if (!(rule instanceof CSSStyleRule) || !rule.selectorText.includes('::-webkit-slider-thumb')) continue
              const base = rule.selectorText.replace('::-webkit-slider-thumb', '')
              if (base.includes(':focus-visible') && el.matches(base)) thumb = rule.style.boxShadow
            }
          }
        }
        return {
          proprio: contorno(proprio), num: num ? contorno(getComputedStyle(num)) : null, thumb, ink,
          sfondo: getComputedStyle(document.body).backgroundColor,
        }
      })
      const conContorno = [f.proprio, f.num].find((c) => c && c.style !== 'none' && c.width > 0)
      if (conContorno) {
        expect(conContorno.width, 'outline-width').toBeGreaterThanOrEqual(2)
        expect(conContorno.color, 'colore del contorno = --focus-ring').toBe(f.ink)
        expect(contrasto(conContorno.color, f.sfondo), 'contorno/sfondo').toBeGreaterThanOrEqual(3)
      } else {
        expect(f.thumb, 'regola :focus-visible::-webkit-slider-thumb con box-shadow').not.toBe('')
        expect(f.thumb, 'anello sul cursore: colore --focus-ring ').toContain('--focus-ring')
      }
    }

    // #116: dopo i parametri viene «Come è calcolata la stima», poi le barre del grafico.
    await page.keyboard.press('Tab')
    await expect(page.locator('details.method > summary')).toBeFocused()

    for (let m = 0; m < 12; m++) {
      await page.keyboard.press('Tab')
      const barra = page.getByRole('img', { name: new RegExp(`^${MONTH_NAMES[m]}:`) })
      await expect(barra).toBeFocused()
      // Le barre non hanno outline (vedi index.css): il fuoco è l'anello .chart-focus (#20).
      await verificaAnello(barra, `barra ${m + 1}`)
    }
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    for (const larghezza of [1280, 360]) {
      test(`anello di focus delle barre: tema ${colorScheme}, ${larghezza} px`, async ({ page, pvgis }) => {
        await page.emulateMedia({ colorScheme })
        await page.setViewportSize({ width: larghezza, height: 900 })
        await orologioFermo(page)
        await avvio(page, pvgis)
        const barra = (m: number) => page.getByRole('img', { name: new RegExp(`^${MONTH_NAMES[m]}:`) })
        const anello = (m: number) => barra(m).locator('.chart-focus')
        // Nessun fuoco: anello nascosto.
        await expect(anello(0)).toBeHidden()
        // Tab fino alla seconda barra: l'anello segue il fuoco.
        await barra(0).focus()
        await page.keyboard.press('Tab')
        await expect(barra(1)).toBeFocused()
        await verificaAnello(barra(1), 'febbraio')
        await expect(anello(0)).toBeHidden()
        await expect(anello(2)).toBeHidden()
      })

      test(`il passaggio del mouse non mostra l'anello: tema ${colorScheme}, ${larghezza} px`, async ({ page, pvgis }) => {
        await page.emulateMedia({ colorScheme })
        await page.setViewportSize({ width: larghezza, height: 900 })
        await orologioFermo(page)
        await avvio(page, pvgis)
        const barra = page.getByRole('img', { name: /^Giugno:/ })
        await barra.locator('.chart-hit').hover()
        await expect(page.getByText(/^Giugno [\d.]+ kWh$/)).toBeVisible()
        await expect(barra.locator('.chart-focus')).toBeHidden()
      })
    }

    test(`anello del pulsante della mappa: tema ${colorScheme}, 360 px`, async ({ page, pvgis }) => {
      await page.emulateMedia({ colorScheme })
      await page.setViewportSize({ width: 360, height: 800 })
      await orologioFermo(page)
      await avvio(page, pvgis)
      const pulsante = page.getByRole('button', { name: 'Scegli sulla mappa' })
      // Prima un Tab (modalità tastiera), poi il fuoco sul pulsante: :focus-visible si applica.
      await page.keyboard.press('Tab')
      await pulsante.focus()
      await expect(pulsante).toBeFocused()
      const d = await pulsante.evaluate((el) => {
        const s = getComputedStyle(el)
        const sonda = document.createElement('span')
        sonda.style.color = 'var(--focus-ring)'
        document.body.append(sonda)
        const fg = getComputedStyle(sonda).color
        sonda.remove()
        return {
          stile: s.outlineStyle, spessore: parseFloat(s.outlineWidth), colore: s.outlineColor, fg,
          sfondo: getComputedStyle(document.body).backgroundColor,
        }
      })
      expect(d.stile).not.toBe('none')
      expect(d.spessore).toBeGreaterThanOrEqual(2)
      expect(d.colore).toBe(d.fg)
      expect(contrasto(d.colore, d.sfondo)).toBeGreaterThanOrEqual(3)
    })
  }

  test('Tab su una barra mostra il valore del mese; spostando il fuoco cambia', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const gennaio = page.getByRole('img', { name: /^Gennaio: .* kWh$/ })
    await gennaio.focus()
    await expect(page.getByText(/^Gennaio [\d.]+ kWh$/)).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(page.getByText(/^Febbraio [\d.]+ kWh$/)).toBeVisible()
    await expect(page.getByText(/^Gennaio [\d.]+ kWh$/)).toHaveCount(0)
  })

  test('freccia destra sullo slider dell\'inclinazione: 35 → 36, anche nel campo', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const s = slider(page, ETICHETTE.inclinazione)
    await s.focus()
    await expect(s).toHaveValue('35')
    await page.keyboard.press('ArrowRight')
    await expect(s).toHaveValue('36')
    await expect(campo(page, ETICHETTE.inclinazione)).toHaveValue('36')
    // Lo slider dell'inclinazione non provoca richieste.
    const prima = pvgis.count
    await page.clock.runFor(5 * DEBOUNCE_MS)
    await sincronizza(page)
    expect(pvgis.count).toBe(prima)
  })

  test('freccia sinistra al minimo dell\'inclinazione non va sotto 0', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const s = slider(page, ETICHETTE.inclinazione)
    await campo(page, ETICHETTE.inclinazione).fill('0')
    await s.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(s).toHaveValue('0')
    await expect(page.locator('body')).not.toContainText('NaN')
  })
})
