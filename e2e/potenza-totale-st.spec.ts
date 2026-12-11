import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { parsePvgisTmy } from '../src/engine/pvgisTmy'
import { simulateYear } from '../src/engine/simulate'
import { formatKwp, formatNumber } from '../src/ui/format'
import { expect, test } from './fixtures'
import { DEBOUNCE_MS, ETICHETTE, apriAvanzate, avvio, campo, contrasto, orologioFermo, sincronizza, slider, totale } from './helpers'

// Prove del tester sulla potenza totale (#98): casi limite del campo, confronto con un calcolo indipendente,
// coerenza durante il rinvio (#15), ricaricamento, tastiera del sommario, memoria del dispositivo, contrasti,
// forced-colors, stabilità dell'impaginazione. PVGIS simulato con il fixture di Roma (predefinito).

const tmy = parsePvgisTmy(JSON.parse(readFileSync('src/engine/__fixtures__/pvgis-tmy-roma.json', 'utf-8')))
const kwhTesto = (wp: number): string =>
  `${formatNumber(simulateYear(tmy, { tiltDeg: 35, azimuthDeg: 180, peakPowerWp: wp, systemLossPct: 14 }).annualKwh)} kWh`

const eroe = (page: Page) => totale(page).locator('.hero')
const dettaglio = (page: Page) => totale(page).locator('.hero-detail')
const barra = (page: Page) => page.getByTestId('sticky-total')

/** Stato atteso dopo aver scritto `testo` nel campo del totale: `wp` se accettato, altrimenti il messaggio d'errore. */
const CASI: { testo: string; wp?: number; errore?: string }[] = [
  { testo: '0,1', wp: 100 },
  { testo: '0.1', wp: 100 },
  { testo: '35', wp: 35_000 },
  { testo: '0,09', errore: 'Il valore deve essere tra 0,1 e 35' },
  { testo: '35,001', errore: 'Il valore deve essere tra 0,1 e 35' },
  { testo: '0', errore: 'Il valore deve essere tra 0,1 e 35' },
  { testo: '-1', errore: 'Il valore deve essere tra 0,1 e 35' },
  { testo: '4,3001', errore: 'Usa al massimo 3 cifre decimali' },
  { testo: '4,3000', wp: 4300 },
  { testo: '4,300000000000000000', wp: 4300 },
  { testo: '3,045', wp: 3045 },
  { testo: '1e3', errore: 'Inserisci un numero' },
  { testo: '1E-1', errore: 'Inserisci un numero' },
  { testo: '  5 ', wp: 5000 },
  { testo: '5,', wp: 5000 },
  { testo: ',5', wp: 500 },
  { testo: '', errore: 'Inserisci un numero' },
  { testo: 'Infinity', errore: 'Inserisci un numero' },
  { testo: 'NaN', errore: 'Inserisci un numero' },
  { testo: '0x10', errore: 'Inserisci un numero' },
  { testo: '4,3,0', errore: 'Inserisci un numero' },
  { testo: '4 3', errore: 'Inserisci un numero' },
  { testo: '<script>window.__pwned=1</script>', errore: 'Inserisci un numero' },
  { testo: '9'.repeat(2_000_000), errore: 'Il valore deve essere tra 0,1 e 35' },
  { testo: `0,${'0'.repeat(1_000_000)}1`, errore: 'Il valore deve essere tra 0,1 e 35' }, // intervallo prima delle cifre
  { testo: `4,3${'0'.repeat(1_000_000)}1`, errore: 'Usa al massimo 3 cifre decimali' },
]

test.describe('campo della potenza totale: valori limite e testi ostili', () => {
  for (const c of CASI) {
    const nome = c.testo.length > 30 ? `testo di ${c.testo.length} caratteri` : JSON.stringify(c.testo)
    test(`${nome} → ${c.wp !== undefined ? `${c.wp} W` : c.errore}`, async ({ page, pvgis }) => {
      await orologioFermo(page)
      await avvio(page, pvgis)
      const f = campo(page, ETICHETTE.totale)
      await f.fill(c.testo)
      if (c.wp !== undefined) {
        await expect(page.getByRole('alert')).toHaveCount(0)
        await expect(dettaglio(page)).toHaveText(`Impianto da ${formatKwp(c.wp)} kWp`)
        await expect(eroe(page)).toContainText(kwhTesto(c.wp))
      } else {
        await expect(page.getByRole('alert')).toHaveText(c.errore!)
        // Nulla cambia: il risultato resta quello del totale predefinito.
        await expect(dettaglio(page)).toHaveText('Impianto da 4,30 kWp')
        await expect(eroe(page)).toContainText(kwhTesto(4300))
        await expect(f).toHaveAttribute('aria-invalid', 'true')
      }
      expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined()
      // Nessun download in più né errori nella pagina.
      await page.clock.runFor(5_000)
      await sincronizza(page)
      expect(pvgis.count).toBe(1)
    })
  }
})

// Valori fissi (non calcolati dal motore del repository): se il motore ignorasse la potenza, un confronto
// con il motore stesso darebbe un verde falso. Roma (fixture), Sud 35°, perdite 14 %.
test('valori fissi per Roma, Sud 35°, perdite 14 %: 0,1 / 3,045 / 4,30 / 35 kWp', async ({ page, pvgis }) => {
  await orologioFermo(page)
  await avvio(page, pvgis)
  for (const [testo, kwh] of [['0,1', '151'], ['3,045', '4.602'], ['4,3', '6.498'], ['35', '52.891']]) {
    await campo(page, ETICHETTE.totale).fill(testo)
    await expect(eroe(page)).toHaveText(`${kwh} kWh`)
  }
})

// Valori il cui kWp × 1000 in double sta appena sotto l'intero (1,005 × 1000 = 1004,9999999999999): con un
// troncamento al posto dell'arrotondamento il campo mostrerebbe un watt in meno.
test('conversione kWp → W esatta: 1,001 / 1,005 / 2,002 scritti, 32,3 dallo slider', async ({ page, pvgis }) => {
  await orologioFermo(page)
  await avvio(page, pvgis)
  for (const [testo, wp] of [['1,001', 1001], ['1,005', 1005], ['2,002', 2002], ['1,007', 1007]] as const) {
    await campo(page, ETICHETTE.totale).fill(testo)
    await expect(dettaglio(page)).toHaveText(`Impianto da ${testo} kWp`)
    await expect(eroe(page)).toContainText(kwhTesto(wp))
  }
  await slider(page, ETICHETTE.totale).fill('32.3')
  await expect(dettaglio(page)).toHaveText('Impianto da 32,30 kWp')
  await expect(eroe(page)).toContainText(kwhTesto(32_300))
  await campo(page, ETICHETTE.totale).blur()
  await expect(campo(page, ETICHETTE.totale)).toHaveValue('32,30')
})

test('totale: campo, riepilogo, barra fissa e kWh coincidono con un calcolo indipendente (strada del totale e dei pannelli)', async ({ page, pvgis }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await orologioFermo(page)
  await avvio(page, pvgis)
  const numero = (t: string) => t.replace(/[^\d.]/g, '')
  const controlla = async (wp: number, dettaglioAtteso: string) => {
    await campo(page, ETICHETTE.totale).blur() // la bozza scritta resta nel campo finché è a fuoco
    await expect(campo(page, ETICHETTE.totale)).toHaveValue(formatKwp(wp))
    await expect(dettaglio(page)).toHaveText(dettaglioAtteso)
    await expect(eroe(page)).toContainText(kwhTesto(wp))
    await expect(barra(page)).toContainText(kwhTesto(wp).replace(' kWh', ''))
    expect(numero(await barra(page).innerText())).toContain(numero(kwhTesto(wp).replace(' kWh', '')))
  }
  await controlla(4300, 'Impianto da 4,30 kWp')
  await campo(page, ETICHETTE.totale).fill('6,125')
  await controlla(6125, 'Impianto da 6,125 kWp')
  await apriAvanzate(page)
  await campo(page, ETICHETTE.pannelli).fill('7')
  await campo(page, ETICHETTE.potenza).fill('435')
  await controlla(3045, 'Impianto da 3,045 kWp (7 × 435 Wp)')
  // Totale non divisibile per un numero intero di pannelli del dettaglio: le parentesi spariscono.
  await campo(page, ETICHETTE.totale).fill('3,5')
  await controlla(3500, 'Impianto da 3,50 kWp')
  // Dal totale al dettaglio e ritorno: chi vince è sempre l'ultimo.
  await campo(page, ETICHETTE.pannelli).fill('8')
  await controlla(3480, 'Impianto da 3,48 kWp (8 × 435 Wp)')
  await slider(page, ETICHETTE.totale).press('Home')
  await controlla(100, 'Impianto da 0,10 kWp')
  await slider(page, ETICHETTE.totale).press('End')
  await controlla(35_000, 'Impianto da 35,00 kWp')
  await slider(page, ETICHETTE.potenza).press('End')
  await controlla(8 * 700, 'Impianto da 5,60 kWp (8 × 700 Wp)')
})

test('coerenza durante il rinvio (#15): in nessun istante «Impianto da» e kWh appartengono a potenze diverse', async ({ page, pvgis }) => {
  await orologioFermo(page)
  await avvio(page, pvgis)
  await apriAvanzate(page)
  // Registra ogni coppia (riepilogo, kWh) che il DOM mostra, anche per un solo disegno.
  await page.evaluate(() => {
    const w = window as unknown as { __coppie: string[] }
    w.__coppie = []
    const leggi = () => {
      const d = document.querySelector('.hero-detail')?.textContent ?? ''
      const h = document.querySelector('.hero')?.textContent ?? ''
      const c = `${d}|${h}`
      if (w.__coppie[w.__coppie.length - 1] !== c) w.__coppie.push(c)
    }
    new MutationObserver(leggi).observe(document.body, { subtree: true, childList: true, characterData: true })
    leggi()
  })
  const s = slider(page, ETICHETTE.totale)
  await s.focus()
  for (let i = 0; i < 40; i++) await page.keyboard.press(i % 7 === 6 ? 'ArrowLeft' : 'ArrowRight')
  const n = slider(page, ETICHETTE.pannelli)
  await n.focus()
  for (let i = 0; i < 12; i++) await page.keyboard.press(i % 3 === 2 ? 'ArrowLeft' : 'ArrowRight')
  await sincronizza(page)
  const coppie = await page.evaluate(() => (window as unknown as { __coppie: string[] }).__coppie)
  expect(coppie.length).toBeGreaterThan(5)
  for (const c of coppie) {
    const m = c.match(/Impianto da ([\d.]+,\d+) kWp/)
    expect(m, c).not.toBeNull()
    const wp = Math.round(Number(m![1].replace(/\./g, '').replace(',', '.')) * 1000)
    expect(c.split('|')[1].replace(/\s+/g, ' ').trim(), `coppia incoerente: ${c}`).toBe(kwhTesto(wp))
  }
})

test('ricaricando la pagina: area chiusa e valori predefiniti, nessuna scrittura sul dispositivo', async ({ page, pvgis }) => {
  await orologioFermo(page)
  await avvio(page, pvgis)
  await apriAvanzate(page)
  await campo(page, ETICHETTE.totale).fill('9,9')
  await campo(page, ETICHETTE.pannelli).fill('3')
  const memoria = () =>
    page.evaluate(async () => ({
      ls: localStorage.length,
      ss: sessionStorage.length,
      cookie: document.cookie,
      idb: (await indexedDB.databases()).length,
      cache: (await caches.keys()).length,
    }))
  expect(await memoria()).toEqual({ ls: 0, ss: 0, cookie: '', idb: 0, cache: 0 })
  await page.reload()
  await expect(campo(page, ETICHETTE.totale)).toHaveValue('4,30')
  expect(await page.locator('details.advanced').getAttribute('open')).toBeNull()
  await apriAvanzate(page)
  await expect(campo(page, ETICHETTE.pannelli)).toHaveValue('10')
  await expect(campo(page, ETICHETTE.potenza)).toHaveValue('430')
  expect(await memoria()).toEqual({ ls: 0, ss: 0, cookie: '', idb: 0, cache: 0 })
})

test('sommario: Invio e Spazio aprono e chiudono; Tab dal sommario chiuso salta i campi nascosti', async ({ page, pvgis }) => {
  await orologioFermo(page)
  await avvio(page, pvgis)
  const area = page.locator('details.advanced')
  const sommario = area.locator('summary')
  await sommario.focus()
  await page.keyboard.press('Enter')
  await expect(area).toHaveAttribute('open', '')
  await page.keyboard.press('Enter')
  expect(await area.getAttribute('open')).toBeNull()
  await page.keyboard.press('Space')
  await expect(area).toHaveAttribute('open', '')
  await page.keyboard.press('Space')
  expect(await area.getAttribute('open')).toBeNull()
  await page.keyboard.press('Tab')
  const dopo = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id ?? '')
  expect(dopo).not.toMatch(/pannell/i)
  // Dopo la chiusura i valori scritti restano e il risultato non cambia.
  await apriAvanzate(page)
  await campo(page, ETICHETTE.potenza).fill('500')
  await expect(campo(page, ETICHETTE.totale)).toHaveValue('5,00')
  await sommario.click()
  await expect(campo(page, ETICHETTE.totale)).toHaveValue('5,00')
  await expect(dettaglio(page)).toHaveText('Impianto da 5,00 kWp (10 × 500 Wp)')
})

test('nessun download PVGIS cambiando la potenza (totale, slider, numero, potenza)', async ({ page, pvgis }) => {
  await orologioFermo(page)
  await avvio(page, pvgis)
  await apriAvanzate(page)
  await campo(page, ETICHETTE.totale).fill('12')
  await slider(page, ETICHETTE.totale).press('ArrowRight')
  await campo(page, ETICHETTE.pannelli).fill('33')
  await slider(page, ETICHETTE.potenza).press('ArrowLeft')
  await page.clock.runFor(10 * DEBOUNCE_MS)
  await sincronizza(page)
  expect(pvgis.count).toBe(1)
})

for (const larghezza of [360, 390, 412]) {
  test(`${larghezza} px: sommario ≥ 44 px, nessuno scorrimento orizzontale con area aperta e totale estremo`, async ({ page, pvgis }) => {
    await page.setViewportSize({ width: larghezza, height: 800 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await apriAvanzate(page)
    for (const testo of ['35', '0,1', '3,045']) {
      await campo(page, ETICHETTE.totale).fill(testo)
      const m = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
      expect(m[0]).toBeLessThanOrEqual(m[1])
    }
    const box = (await page.locator('details.advanced summary').boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.width).toBeGreaterThanOrEqual(44)
  })
}

for (const larghezza of [1280, 390]) {
  test(`${larghezza} px: cambiare totale o pannelli con l'area aperta non sposta la scena né la pagina sopra le opzioni`, async ({ page, pvgis }) => {
    await page.setViewportSize({ width: larghezza, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await apriAvanzate(page)
    const misura = () =>
      page.evaluate(() => ({
        fondoScena: document.querySelector('.scene')!.getBoundingClientRect().bottom + window.scrollY,
        params: document.querySelector('section.params')!.getBoundingClientRect().top + window.scrollY,
        sommario: document.querySelector('details.advanced summary')!.getBoundingClientRect().top + window.scrollY,
        altezzaPagina: document.documentElement.scrollHeight,
      }))
    const base = await misura()
    for (const azione of [
      () => campo(page, ETICHETTE.totale).fill('7,777'),
      () => campo(page, ETICHETTE.pannelli).fill('9'),
      () => campo(page, ETICHETTE.potenza).fill('435'),
      () => campo(page, ETICHETTE.totale).fill('12'),
      () => campo(page, ETICHETTE.pannelli).fill('50'),
    ]) {
      await azione()
      const ora = await misura()
      expect(Math.abs(ora.fondoScena - base.fondoScena), `${larghezza}px fondo scena`).toBeLessThanOrEqual(0.5)
      expect(Math.abs(ora.params - base.params), `${larghezza}px params`).toBeLessThanOrEqual(0.5)
      expect(Math.abs(ora.sommario - base.sommario), `${larghezza}px sommario`).toBeLessThanOrEqual(0.5)
    }
  })
}

// D1 (corretto): le due note stanno nella stessa cella, l'altezza non cambia tra «Ora il calcolo…» e «Potenza totale…».
for (const larghezza of [360, 390, 412, 1280]) {
  test(`${larghezza} px: la nota delle opzioni avanzate non cambia l'altezza della pagina; l'inattiva è nascosta a tutti`, async ({ page, pvgis }) => {
    await page.setViewportSize({ width: larghezza, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await apriAvanzate(page)
    const altezza = () => page.evaluate(() => document.documentElement.scrollHeight)
    const nota = (page_: Page) => page_.locator('.advanced-note')
    const stato = () =>
      page.evaluate(() => {
        const ps = [...document.querySelectorAll<HTMLElement>('.advanced-note > p')]
        return ps.map((p) => ({
          testo: p.textContent!.slice(0, 12),
          vis: getComputedStyle(p).visibility,
          aria: p.getAttribute('aria-hidden'),
          focusabili: p.querySelectorAll('a,button,input,[tabindex]').length,
        }))
      })
    const prima = await altezza()
    const trovata = (t: string) => page.evaluate((x) => (window as unknown as { find: (s: string) => boolean }).find(x), t)
    // Strada del totale: la nota «Ora il calcolo…» è attiva, l'altra nascosta.
    let st = await stato()
    expect(st.map((x) => x.vis)).toEqual(['hidden', 'visible'])
    expect(st.map((x) => x.aria)).toEqual(['true', 'false'])
    expect(st.every((x) => x.focusabili === 0)).toBe(true)
    expect(await trovata('Potenza totale: 10')).toBe(false)
    await campo(page, ETICHETTE.pannelli).fill('9')
    await expect(nota(page).getByText('Potenza totale: 9 ×')).toBeVisible()
    st = await stato()
    expect(st.map((x) => x.vis)).toEqual(['visible', 'hidden'])
    expect(st.map((x) => x.aria)).toEqual(['false', 'true'])
    expect(await trovata('Ora il calcolo usa')).toBe(false)
    expect(Math.abs((await altezza()) - prima)).toBeLessThanOrEqual(0.5)
    await campo(page, ETICHETTE.totale).fill('7')
    await expect(nota(page).getByText('Ora il calcolo usa')).toBeVisible()
    expect(Math.abs((await altezza()) - prima)).toBeLessThanOrEqual(0.5)
    // Il testo nascosto non è nel testo letto dalla tecnologia assistiva (albero di accessibilità).
    await expect(page.getByText('Potenza totale: 9 ×')).toHaveCount(1) // nel DOM ma non visibile
    await expect(page.getByText('Potenza totale: 9 ×')).toBeHidden()
    const m = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
    expect(m[0]).toBeLessThanOrEqual(m[1])
  })
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`contrasto di sommario, nota e riepilogo: tema ${colorScheme} (≥ 4,5:1 sul fondo reale)`, async ({ page, pvgis }) => {
    await page.emulateMedia({ colorScheme })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await apriAvanzate(page)
    const leggi = (sel: string) =>
      page.evaluate((s) => {
        const el = document.querySelector(s)!
        const fg = getComputedStyle(el).color
        // Fondo: primo antenato con colore di fondo non trasparente (il cielo è una sfumatura: si prendono i due estremi).
        let n: Element | null = el
        let bg = ''
        while (n) {
          const c = getComputedStyle(n).backgroundColor
          if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') { bg = c; break }
          n = n.parentElement
        }
        return { fg, bg }
      }, sel)
    for (const sel of ['details.advanced summary', '.advanced-note', '.hero-detail']) {
      const { fg, bg } = await leggi(sel)
      expect(contrasto(fg, bg), `${sel} ${fg} su ${bg}`).toBeGreaterThanOrEqual(4.5)
    }
    // Anche con la nota nell'altra forma (totale scelto dopo i pannelli).
    await campo(page, ETICHETTE.pannelli).fill('12')
    const { fg, bg } = await leggi('.advanced-note')
    expect(contrasto(fg, bg)).toBeGreaterThanOrEqual(4.5)
  })
}

test('forced-colors: il sommario resta visibile, ≥ 44 px, colore diverso dal fondo', async ({ page, pvgis }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await orologioFermo(page)
  await avvio(page, pvgis)
  const s = page.locator('details.advanced summary')
  await expect(s).toBeVisible()
  expect((await s.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  const c = await s.evaluate((el) => {
    const st = getComputedStyle(el)
    return { fg: st.color, bg: st.backgroundColor, tri: getComputedStyle(el, '::marker').color }
  })
  expect(c.fg).not.toBe(c.bg)
  await apriAvanzate(page)
  await expect(page.locator('.advanced-note')).toBeVisible()
})
