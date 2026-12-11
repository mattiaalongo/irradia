import type { Page } from '@playwright/test'
import { expect, test, type PvgisMock } from './fixtures'
import { geo, impostaGeo, installaGeo, rispondiErr, rispondiOk, type GeoMode } from './geolocation-stub'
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

// ---------------------------------------------------------------------------------------------
// «Usa posizione corrente» (#99, criterio 8): la riga di stato riserva 2 righe; fra riposo, ricerca e ogni
// messaggio niente sopra, sotto o accanto si sposta (parametri, pulsante, mappa o «Scegli sulla mappa»,
// campo latitudine, slider, altezza della pagina) e ogni testo sta in 2 righe senza traboccare.
// ---------------------------------------------------------------------------------------------
interface MisureDispositivo {
  scenaFondo: number
  params: number
  bottone: number
  bottoneH: number
  riga: number
  rigaH: number
  rigaTraboccaDi: number
  sotto: number
  lat: number
  slider: number[]
  paginaH: number
}

async function misuraDispositivo(page: Page): Promise<MisureDispositivo> {
  return page.evaluate(() => {
    const top = (el: Element | null) => {
      if (!el) throw new Error('elemento mancante')
      return el.getBoundingClientRect().top + window.scrollY
    }
    const bottone = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Usa posizione corrente')!
    const riga = document.querySelector('.device-status')!
    const sotto = document.querySelector('.map-toggle') ?? document.querySelector('.map')
    const lat = [...document.querySelectorAll('label')].find((l) => l.textContent?.trim().startsWith('Latitudine'))
    const input = lat ? document.getElementById(lat.htmlFor) : null
    return {
      scenaFondo: document.querySelector('.scene')!.getBoundingClientRect().bottom + window.scrollY,
      params: top(document.querySelector('section.params')),
      bottone: top(bottone),
      bottoneH: bottone.getBoundingClientRect().height,
      riga: top(riga),
      rigaH: riga.getBoundingClientRect().height,
      rigaTraboccaDi: riga.scrollHeight - riga.clientHeight,
      sotto: top(sotto),
      lat: top(input),
      slider: [...document.querySelectorAll('input[type="range"]')].map(top),
      paginaH: document.documentElement.scrollHeight,
    }
  })
}

const CASI_STATO: { nome: string; mode: GeoMode; coords?: object; testo: RegExp }[] = [
  { nome: 'trovata (30 m)', mode: 'ok', testo: /^Posizione trovata \(precisione circa 30 m\)/ },
  { nome: 'trovata (precisione 20.000 km, testo più lungo)', mode: 'ok', coords: { accuracy: 20_000_000 }, testo: /^Posizione trovata \(precisione circa 20\.000 km\)/ },
  { nome: 'negato', mode: 'denied', testo: /^Permesso negato/ },
  { nome: 'non disponibile', mode: 'unavailable', testo: /^Il dispositivo non trova/ },
  { nome: 'scaduto', mode: 'timeout', testo: /^La posizione non è arrivata/ },
  { nome: 'fuori area', mode: 'ok', coords: { latitude: 30.04, longitude: 31.24, accuracy: 30 }, testo: /^Il dispositivo è fuori dall'area/ },
]

for (const larghezza of LARGHEZZE) {
  test.describe(`posizione del dispositivo, ${larghezza} px`, () => {
    test.use({ viewport: { width: larghezza, height: larghezza >= 820 ? 1500 : 900 } })

    test('niente spostamenti fra riposo, ricerca e ogni messaggio; ogni testo in 2 righe', async ({ page, pvgis }, info) => {
      await installaGeo(page, 'hang')
      await orologioFermo(page)
      await avvio(page, pvgis)
      if (larghezza >= 820) await attendiMappa(page)
      const base = await misuraDispositivo(page)
      expect(base.rigaH, 'la riga a riposo riserva almeno 2 righe').toBeGreaterThan(30)
      const log: string[] = []
      const controlla = (fase: string, m: MisureDispositivo) => {
        log.push(`${fase}: riga ${m.riga.toFixed(2)} h ${m.rigaH.toFixed(2)} (trabocca ${m.rigaTraboccaDi}), pagina ${m.paginaH}`)
        for (const k of ['scenaFondo', 'params', 'bottone', 'bottoneH', 'riga', 'rigaH', 'sotto', 'lat', 'paginaH'] as const) {
          expect(Math.abs(m[k] - base[k]), `${fase}: ${k} (${base[k].toFixed(2)} → ${m[k].toFixed(2)})`).toBeLessThanOrEqual(TOLLERANZA_PX)
        }
        expect(m.slider.length).toBe(base.slider.length)
        m.slider.forEach((t, i) => expect(Math.abs(t - base.slider[i]), `${fase}: slider ${i}`).toBeLessThanOrEqual(TOLLERANZA_PX))
        expect(m.rigaTraboccaDi, `${fase}: il testo supera le 2 righe riservate`).toBeLessThanOrEqual(1)
      }
      const stato = page.locator('.device-location').getByRole('status')
      const bottone = page.getByRole('button', { name: 'Usa posizione corrente', exact: true })

      // ricerca
      await bottone.click()
      await expect(stato).toHaveText(/^Cerco/)
      controlla('ricerca', await misuraDispositivo(page))

      // ogni esito, uno dopo l'altro, partendo da una ricerca in sospeso
      for (const c of CASI_STATO) {
        await impostaGeo(page, { coords: { latitude: 45.46423, longitude: 9.18998, accuracy: 30, ...(c.coords ?? {}) } })
        const n = (await geo(page)).pending
        if (c.mode === 'denied') await rispondiErr(page, n - 1, 1)
        else if (c.mode === 'unavailable') await rispondiErr(page, n - 1, 2)
        else if (c.mode === 'timeout') await rispondiErr(page, n - 1, 3)
        else await rispondiOk(page, n - 1, c.coords)
        await expect(stato).toHaveText(c.testo)
        controlla(c.nome, await misuraDispositivo(page))
        // Sul telefono la mappa è chiusa: il successo non deve spostare nulla anche dopo l'attesa e il download.
        await bottone.click() // nuova ricerca in sospeso per il caso successivo
        await expect(stato).toHaveText(/^Cerco/)
      }
      // Fine: la posizione cambiata dopo l'ultimo successo riporta il testo a riposo
      await campo(page, ETICHETTE.lat).fill('45,5')
      await expect(stato).toHaveText(/^Il browser può chiederti/)
      controlla('riposo dopo cambio', await misuraDispositivo(page))
      // Il successo ha mosso la posizione (Milano) e quindi il download: dopo averlo atteso la pagina è ferma.
      await page.clock.runFor(DEBOUNCE_MS * 2)
      await info.attach('misure', { body: log.join('\n') })
      console.log(`[dispositivo ${larghezza}px]\n${log.join('\n')}`)
    })
  })
}
