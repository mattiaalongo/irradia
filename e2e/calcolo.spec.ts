import { readFileSync } from 'node:fs'
import { parsePvgisTmy } from '../src/engine/pvgisTmy'
import { simulateYear } from '../src/engine/simulate'
import { MONTH_NAMES, formatNumber } from '../src/ui/format'
import { expect, test } from './fixtures'
import { ETICHETTE, MILANO, apriAvanzate, campo, impostaPosizione, totale } from './helpers'

test('Roma all\'avvio mostra il totale annuo e il grafico', async ({ page, pvgis }) => {
  await page.goto('/')
  // Valore predefinito: 4,30 kWp (dettaglio 10 × 430 Wp nelle opzioni avanzate, non nel riepilogo).
  await expect(totale(page)).toContainText('kWh')
  await expect(totale(page)).toContainText('Impianto da 4,30 kWp')
  await expect(totale(page)).not.toContainText('×')
  await expect(page.getByRole('img', { name: /^Gennaio: .* kWh$/ })).toBeVisible()
  expect(pvgis.count).toBe(1)
  expect(pvgis.requests[0].url).toBe('/api/pvgis/v5_3/tmy?lat=41.9028&lon=12.4964&usehorizon=1&outputformat=json')
})

test.describe('Milano, 20 × 430 Wp, 35°, Sud, perdite 0', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await expect(totale(page)).toContainText('kWh')
    // Strada dei pannelli: 20 × 430 Wp dalle opzioni avanzate.
    await apriAvanzate(page)
    await campo(page, ETICHETTE.pannelli).fill('20')
    await campo(page, ETICHETTE.potenza).fill('430')
    await campo(page, ETICHETTE.inclinazione).fill('35')
    await campo(page, ETICHETTE.azimut).fill('180')
    await campo(page, ETICHETTE.perdite).fill('0')
    await impostaPosizione(page, MILANO.lat, MILANO.lon)
  })

  test('totale annuo 14.122 kWh e 8,60 kWp (valore di non regressione del motore)', async ({ page }) => {
    await expect(totale(page)).toContainText('14.122 kWh')
    await expect(totale(page)).toContainText('Impianto da 8,60 kWp (20 × 430 Wp)')
  })

  test('i 12 valori della tabella sono quelli del motore', async ({ page }) => {
    const tmy = parsePvgisTmy(JSON.parse(readFileSync('src/engine/__fixtures__/pvgis-tmy-milano.json', 'utf-8')))
    const year = simulateYear(tmy, {
      tiltDeg: 35, azimuthDeg: 180, peakPowerWp: 8600, systemLossPct: 0,
    })
    await expect(totale(page)).toContainText(`${formatNumber(year.annualKwh)} kWh`)

    await page.getByText('Tabella dei valori mensili').click()
    const righe = page.getByRole('row')
    // Intestazione + 12 mesi.
    await expect(righe).toHaveCount(13)
    for (let m = 0; m < 12; m++) {
      const riga = righe.nth(m + 1)
      await expect(riga.getByRole('rowheader')).toHaveText(MONTH_NAMES[m])
      await expect(riga.getByRole('cell')).toHaveText(formatNumber(year.monthlyKwh[m]))
    }
  })
})

// Strada del totale (#98): 8,6 kWp scritti nel campo danno lo stesso risultato di 20 × 430 Wp, senza «(n × p Wp)».
test.describe('Milano, 8,6 kWp scritti nel totale, 35°, Sud, perdite 0', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await expect(totale(page)).toContainText('kWh')
    await campo(page, ETICHETTE.totale).fill('8,6')
    await campo(page, ETICHETTE.inclinazione).fill('35')
    await campo(page, ETICHETTE.azimut).fill('180')
    await campo(page, ETICHETTE.perdite).fill('0')
    await impostaPosizione(page, MILANO.lat, MILANO.lon)
  })

  test('totale annuo 14.122 kWh (identico alla strada dei pannelli) e riepilogo senza pannelli', async ({ page }) => {
    await expect(totale(page)).toContainText('14.122 kWh')
    await expect(totale(page)).toContainText('Impianto da 8,60 kWp')
    await expect(totale(page)).not.toContainText('×')
  })
})
