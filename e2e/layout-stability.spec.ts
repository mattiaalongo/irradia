import type { Page } from '@playwright/test'
import { expect, test, type PvgisMock } from './fixtures'
import { DEBOUNCE_MS, ETICHETTE, MILANO, avvio, campo, impostaPosizione, orologioFermo, totale } from './helpers'

// Stabilità dell'impaginazione (issue #101): mentre una nuova posizione aspetta (0,8 s) o scarica, nulla sotto
// i risultati deve spostarsi (parametri, mappa, campi, fondo della scena). Si misurano posizioni nel DOCUMENTO
// (rect + scroll), non nella finestra. Nessun selettore sulla riga di stato: la si cerca per testo, perché
// il Designer potrà metterla in un nuovo contenitore.

const TOLLERANZA_PX = 0.5
const RIGA = /Scarico l'anno tipo da PVGIS/

const LARGHEZZE = [1280, 412, 390, 360] as const

interface Misure {
  params: number
  mappa: number
  lat: number
  fondoScena: number
  altezzaRisultati: number
}

const mappa = (page: Page) => page.locator('.map').first()
const riga = (page: Page) => page.getByText(RIGA)

/** Mappa pronta (caricamento differito finito, marcatore disegnato): prima la sua altezza è quella del segnaposto. */
async function attendiMappa(page: Page) {
  // Con l'orologio fermo il caricamento differito avanza solo facendolo correre.
  await expect
    .poll(async () => {
      await page.clock.runFor(100)
      return page.locator('.leaflet-marker-icon').count()
    })
    .toBeGreaterThan(0)
  await expect(page.locator('.map-loading')).toHaveCount(0)
}

async function misura(page: Page): Promise<Misure> {
  return page.evaluate(() => {
    const top = (el: Element | null) => {
      if (!el) throw new Error('elemento mancante')
      return el.getBoundingClientRect().top + window.scrollY
    }
    const scena = document.querySelector('.scene')
    if (!scena) throw new Error('.scene mancante')
    const lat = [...document.querySelectorAll('label')].find((l) => l.textContent?.trim().startsWith('Latitudine'))
    const input = lat ? document.getElementById(lat.htmlFor) : null
    return {
      params: top(document.querySelector('section.params')),
      mappa: top(document.querySelector('.map')),
      lat: top(input),
      fondoScena: scena.getBoundingClientRect().bottom + window.scrollY,
      altezzaRisultati: document.querySelector('section.results')!.getBoundingClientRect().height,
    }
  })
}

function confronta(fase: string, base: Misure, ora: Misure) {
  for (const k of ['params', 'mappa', 'lat', 'fondoScena'] as const) {
    expect(Math.abs(ora[k] - base[k]), `${fase}: ${k} si è spostato di ${(ora[k] - base[k]).toFixed(2)} px`).toBeLessThanOrEqual(
      TOLLERANZA_PX,
    )
  }
}

async function altezzaRiga(page: Page): Promise<{ altezza: number; lineHeight: number }> {
  return riga(page).evaluate((el) => {
    const stile = getComputedStyle(el)
    const lh = parseFloat(stile.lineHeight)
    return { altezza: el.getBoundingClientRect().height, lineHeight: Number.isNaN(lh) ? parseFloat(stile.fontSize) * 1.2 : lh }
  })
}

for (const larghezza of LARGHEZZE) {
  test.describe(`${larghezza} px`, () => {
    test.use({ viewport: { width: larghezza, height: larghezza >= 820 ? 1500 : 900 } })

    test('niente spostamenti: pronto → attesa → download → pronto', async ({ page, pvgis }, info) => {
      await orologioFermo(page)
      await avvio(page, pvgis)
      if (larghezza < 820) await page.getByRole('button', { name: 'Scegli sulla mappa' }).click()
      await attendiMappa(page)
      await expect(riga(page)).toHaveCount(0)

      const base = await misura(page)
      const log: string[] = []
      const registra = async (fase: string) => {
        const m = await misura(page)
        const d = (k: keyof Misure) => (m[k] - base[k]).toFixed(2)
        log.push(`${fase}: params ${d('params')}, mappa ${d('mappa')}, lat ${d('lat')}, fondoScena ${d('fondoScena')}, risultati ${m.altezzaRisultati.toFixed(2)} (base ${base.altezzaRisultati.toFixed(2)})`)
        return m
      }

      // 1) metà dell'attesa
      const { release } = pvgis.hold()
      await impostaPosizione(page, MILANO.lat, MILANO.lon)
      await page.clock.runFor(DEBOUNCE_MS / 2)
      await expect(riga(page)).toBeVisible() // contro il verde falso: la riga deve esserci
      const m1 = await registra('attesa')

      // 2) download trattenuto
      await page.clock.runFor(DEBOUNCE_MS)
      await expect.poll(() => pvgis.count).toBe(2)
      await expect(riga(page)).toBeVisible()
      await expect(page.locator('section.results')).toHaveAttribute('aria-busy', 'true')
      const m2 = await registra('download')
      if (larghezza === 360) {
        const { altezza, lineHeight } = await altezzaRiga(page)
        expect(altezza, `a 360 px la riga occupa ${altezza} px (line-height ${lineHeight})`).toBeLessThanOrEqual(lineHeight * 1.5)
      }

      // 3) rilascio
      release()
      await expect(page.locator('section.results')).toHaveAttribute('aria-busy', 'false')
      await expect(totale(page)).toContainText('kWh')
      await expect(riga(page)).toHaveCount(0)
      const m3 = await registra('pronto')

      await info.attach('misure', { body: log.join('\n') })
      console.log(`[${larghezza}px]\n${log.join('\n')}`)
      confronta('attesa', base, m1)
      confronta('download', base, m2)
      confronta('pronto', base, m3)
    })
  })
}

test.describe('scenario dell\'issue: clic sulla mappa a 1280 px', () => {
  test.use({ viewport: { width: 1280, height: 1500 } })

  test('la mappa non si muove tra il clic e la fine del download', async ({ page, pvgis }: { page: Page; pvgis: PvgisMock }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    await attendiMappa(page)
    const base = await misura(page)
    const { release } = pvgis.hold()
    const box = (await mappa(page).boundingBox())!
    await page.mouse.click(box.x + box.width / 2 + 100, box.y + box.height / 2 + 40)
    await expect(campo(page, ETICHETTE.lat)).not.toHaveValue('41,9028')
    await page.clock.runFor(DEBOUNCE_MS / 2)
    await expect(riga(page)).toBeVisible()
    confronta('dopo il clic', base, await misura(page))
    await page.clock.runFor(DEBOUNCE_MS)
    await expect.poll(() => pvgis.count).toBe(2)
    await expect(riga(page)).toBeVisible()
    confronta('download', base, await misura(page))
    release()
    await expect(page.locator('section.results')).toHaveAttribute('aria-busy', 'false')
    confronta('pronto', base, await misura(page))
  })
})
