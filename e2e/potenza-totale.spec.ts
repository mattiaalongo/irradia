import { expect, test } from './fixtures'
import { ETICHETTE, apriAvanzate, avvio, campo, orologioFermo, sincronizza, slider, totale } from './helpers'

// Issue #98: potenza totale in kWp + «Opzioni avanzate» (numero e potenza dei pannelli).

const NOTA_PANNELLI = (n: number, p: number, kwp: string) => `Potenza totale: ${n} × ${p} Wp = ${kwp} kWp.`
const NOTA_TOTALE =
  'Ora il calcolo usa la potenza totale scelta sopra. Se cambi il numero o la potenza dei pannelli, la potenza totale diventa numero × potenza.'

const area = (page: import('@playwright/test').Page) => page.locator('details.advanced')

test.describe('potenza totale e opzioni avanzate', () => {
  test('all\'apertura: totale 4,30 kWp con l\'aiuto scelto dal PO; area chiusa, nome del gruppo «Impianto»', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    await expect(campo(page, ETICHETTE.totale)).toHaveValue('4,30')
    await expect(slider(page, ETICHETTE.totale)).toHaveAttribute('min', '0.1')
    await expect(slider(page, ETICHETTE.totale)).toHaveAttribute('max', '35')
    await expect(slider(page, ETICHETTE.totale)).toHaveAttribute('step', '0.1')
    await expect(page.getByText('Somma della potenza di tutti i pannelli')).toBeVisible()
    const gruppo = page.getByRole('group', { name: 'Impianto', exact: true })
    await expect(gruppo).toBeVisible()
    await expect(gruppo.locator('details.advanced')).toHaveCount(1)
    expect(await area(page).getAttribute('open')).toBeNull()
    await expect(campo(page, ETICHETTE.pannelli)).toBeHidden()
    // Il sommario è un bersaglio da almeno 44 px.
    const h = (await area(page).locator('summary').boundingBox())!.height
    expect(h).toBeGreaterThanOrEqual(44)
  })

  test('aprire e chiudere l\'area non cambia valori, risultato né richieste; i campi restano montati', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const prima = pvgis.count
    const risultato = await totale(page).innerText()
    await apriAvanzate(page)
    await expect(page.getByRole('group', { name: 'Numero e potenza dei pannelli' })).toBeVisible()
    await expect(campo(page, ETICHETTE.pannelli)).toHaveValue('10')
    await expect(campo(page, ETICHETTE.potenza)).toHaveValue('430')
    await expect(page.getByText(NOTA_TOTALE)).toBeVisible()
    await area(page).locator('summary').click()
    expect(await area(page).getAttribute('open')).toBeNull()
    // Chiusa, i campi esistono ancora (e conservano il valore).
    await expect(campo(page, ETICHETTE.pannelli)).toHaveCount(1)
    await expect(campo(page, ETICHETTE.pannelli)).toHaveValue('10')
    await expect(campo(page, ETICHETTE.totale)).toHaveValue('4,30')
    expect(await totale(page).innerText()).toBe(risultato)
    await page.clock.runFor(5_000)
    await sincronizza(page)
    expect(pvgis.count).toBe(prima)
  })

  test('l\'ultimo comando toccato vince: pannelli → totale 8,60, nota «10 × …»; totale → nota «Ora il calcolo…», dettaglio invariato', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    await apriAvanzate(page)
    await campo(page, ETICHETTE.pannelli).fill('20')
    await expect(campo(page, ETICHETTE.totale)).toHaveValue('8,60')
    await expect(slider(page, ETICHETTE.totale)).toHaveValue('8.6')
    await expect(page.getByText(NOTA_PANNELLI(20, 430, '8,60'))).toBeVisible()
    await expect(totale(page)).toContainText('Impianto da 8,60 kWp (20 × 430 Wp)')

    await campo(page, ETICHETTE.totale).fill('6')
    await expect(page.getByText(NOTA_TOTALE)).toBeVisible()
    await expect(campo(page, ETICHETTE.pannelli)).toHaveValue('20')
    await expect(campo(page, ETICHETTE.potenza)).toHaveValue('430')
    await expect(totale(page)).toContainText('Impianto da 6,00 kWp')
    await expect(totale(page)).not.toContainText('×')

    await slider(page, ETICHETTE.potenza).fill('435')
    await expect(campo(page, ETICHETTE.totale)).toHaveValue('8,70')
    await expect(page.getByText(NOTA_PANNELLI(20, 435, '8,70'))).toBeVisible()
  })

  test('3 decimali: 7 × 435 Wp = 3,045 kWp; lo slider mostra la posizione vicina ma il valore resta finché non si muove', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    await apriAvanzate(page)
    await campo(page, ETICHETTE.pannelli).fill('7')
    await campo(page, ETICHETTE.potenza).fill('435')
    await expect(campo(page, ETICHETTE.totale)).toHaveValue('3,045')
    await expect(totale(page)).toContainText('Impianto da 3,045 kWp (7 × 435 Wp)')
    // Il campo e il riepilogo dicono 3,045: lo slider (passo 0,1) sta nella posizione più vicina.
    expect(Number(await slider(page, ETICHETTE.totale).inputValue())).toBeCloseTo(3, 1)
    await expect(campo(page, ETICHETTE.totale)).toHaveValue('3,045')
    await slider(page, ETICHETTE.totale).press('ArrowRight')
    await expect(campo(page, ETICHETTE.totale)).toHaveValue('3,10')
    await expect(totale(page)).toContainText('Impianto da 3,10 kWp')
  })

  test('digitando: la bozza resta finché è valida; più di 3 decimali è un errore e non cambia nulla', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const campoTot = campo(page, ETICHETTE.totale)
    await campoTot.fill('7,5')
    await expect(campoTot).toHaveValue('7,5')
    await expect(totale(page)).toContainText('Impianto da 7,50 kWp')
    await campoTot.fill('7,5001')
    await expect(page.getByRole('alert')).toHaveText('Usa al massimo 3 cifre decimali')
    await expect(totale(page)).toContainText('Impianto da 7,50 kWp')
    await campoTot.blur()
    await expect(campoTot).toHaveValue('7,50')
  })

  test('la strada del totale e quella dei pannelli danno lo stesso risultato (4,3 kWp = 10 × 430 Wp)', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const iniziale = await page.locator('.hero').first().innerText()
    await apriAvanzate(page)
    await campo(page, ETICHETTE.pannelli).fill('20')
    await campo(page, ETICHETTE.pannelli).fill('10') // di nuovo 4,30 kWp, ora «dai pannelli»
    await expect(totale(page)).toContainText('Impianto da 4,30 kWp (10 × 430 Wp)')
    expect(await page.locator('.hero').first().innerText()).toBe(iniziale)
  })

  for (const larghezza of [360, 390]) {
    test(`${larghezza} px: area aperta senza scorrimento orizzontale e riepilogo con e senza parentesi della stessa altezza`, async ({ page, pvgis }) => {
      await page.setViewportSize({ width: larghezza, height: 800 })
      await orologioFermo(page)
      await avvio(page, pvgis)
      const dettaglio = page.locator('.hero-detail')
      await campo(page, ETICHETTE.totale).fill('35')
      await expect(dettaglio).toHaveText('Impianto da 35,00 kWp')
      const senza = (await dettaglio.boundingBox())!.height
      await apriAvanzate(page)
      await campo(page, ETICHETTE.pannelli).fill('50')
      await campo(page, ETICHETTE.potenza).fill('700')
      await expect(dettaglio).toHaveText('Impianto da 35,00 kWp (50 × 700 Wp)')
      const con = (await dettaglio.boundingBox())!.height
      expect(con).toBe(senza)
      const m = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
      expect(m[0]).toBeLessThanOrEqual(m[1])
    })
  }

  for (const larghezza of [360, 390, 412, 1280]) {
    test(`${larghezza} px: cambiare la nota delle opzioni avanzate non sposta nulla sotto, e la nota non attiva non si trova`, async ({ page, pvgis }) => {
      await page.setViewportSize({ width: larghezza, height: 900 })
      await orologioFermo(page)
      await avvio(page, pvgis)
      await apriAvanzate(page)
      const misura = () => page.evaluate(() => ({
        alto: document.documentElement.scrollHeight,
        grafico: document.querySelector('.chartsheet')!.getBoundingClientRect().top + window.scrollY,
        piede: document.querySelector('footer')!.getBoundingClientRect().top + window.scrollY,
      }))
      const base = await misura()
      await expect(page.getByText(NOTA_TOTALE)).toBeVisible()
      await expect(page.getByText(NOTA_PANNELLI(10, 430, '4,30'))).toBeHidden()
      await campo(page, ETICHETTE.pannelli).fill('9')
      await expect(page.getByText(NOTA_PANNELLI(9, 430, '3,87'))).toBeVisible()
      await expect(page.getByText(NOTA_TOTALE)).toBeHidden()
      const ora = await misura()
      expect(Math.abs(ora.alto - base.alto)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(ora.grafico - base.grafico)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(ora.piede - base.piede)).toBeLessThanOrEqual(0.5)
    })
  }
})
