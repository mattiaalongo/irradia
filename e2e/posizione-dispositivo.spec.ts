import type { Page } from '@playwright/test'
import { expect, test, type PvgisMock } from './fixtures'
import { geo, impostaGeo, installaGeo, rispondiErr, rispondiOk, type GeoMode } from './geolocation-stub'
import { DEBOUNCE_MS, ETICHETTE, MILANO, ROMA, avvio, campo, contrasto, impostaPosizione, orologioFermo, sincronizza } from './helpers'

// «Usa posizione corrente» (issue #99). Prove del tester (livelli 1-4a).
// Geolocalizzazione: finta in `geolocation-stub.ts` (conta le chiamate, simula errori e risposte tardive) e,
// dove serve il browser vero, `grantPermissions` + `setGeolocation`. Solo coordinate di città
// (Milano 45,46423 / 9,18998; Il Cairo 30,04 / 31,24 per «fuori area»).

const TESTI = {
  riposo: 'Il browser può chiederti il permesso. Irradia non salva la posizione.',
  ricerca: 'Cerco la posizione del dispositivo…',
  trovata30: 'Posizione trovata (precisione circa 30 m). Se serve, correggila sulla mappa.',
  negato: 'Permesso negato: puoi concederlo nelle impostazioni del browser o del dispositivo.',
  nonDisponibile: 'Il dispositivo non trova la posizione. Riprova o scegli il punto sulla mappa.',
  scaduto: 'La posizione non è arrivata in tempo. Riprova o scegli il punto sulla mappa.',
  fuoriArea: "Il dispositivo è fuori dall'area coperta (latitudine 34-72°, longitudine −25-45°).",
  nonSupportato: 'Questo browser non fornisce la posizione: scegli il punto sulla mappa.',
  nonCaricato: 'Funzione non caricata: ricarica la pagina; i parametri tornano ai valori iniziali.',
} as const

const OPZIONI = { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }

test.use({ viewport: { width: 1280, height: 1500 } })

const bottone = (page: Page) => page.getByRole('button', { name: 'Usa posizione corrente', exact: true })
const stato = (page: Page) => page.locator('.device-location').getByRole('status')
const mappa = (page: Page) => page.getByRole('group', { name: /^Mappa: clicca o tocca/ })

async function pronto(page: Page, pvgis: PvgisMock, mode: GeoMode = 'ok'): Promise<void> {
  await installaGeo(page, mode)
  await orologioFermo(page)
  await avvio(page, pvgis)
  await expect(stato(page)).toHaveText(TESTI.riposo)
}

async function lat(page: Page) {
  return campo(page, ETICHETTE.lat).inputValue()
}
async function lon(page: Page) {
  return campo(page, ETICHETTE.lon).inputValue()
}

/** Aspetta che la richiesta della posizione sia stata fatta e che l'esito sia comparso. */
async function tocca(page: Page, atteso: string | RegExp) {
  await bottone(page).click()
  await expect(stato(page)).toHaveText(atteso)
}

/** Posizione del marcatore rispetto al centro della mappa, in px. */
async function scartoDalCentro(page: Page): Promise<{ dx: number; dy: number; marker: boolean }> {
  return page.evaluate(() => {
    const m = document.querySelector('.map')!.getBoundingClientRect()
    const pin = document.querySelector('.leaflet-marker-icon')
    if (!pin) return { dx: 1e9, dy: 1e9, marker: false }
    const p = pin.getBoundingClientRect()
    // Ancora del marcatore: centro in orizzontale, bordo inferiore (la punta) in verticale.
    return { dx: p.left + p.width / 2 - (m.left + m.width / 2), dy: p.bottom - (m.top + m.height / 2), marker: true }
  })
}

/** Zoom massimo delle tessere richieste dopo l'indice `da`. */
const zoomMax = (richieste: string[], da = 0) =>
  Math.max(0, ...richieste.slice(da).map((p) => Number(p.split('/')[1])))

// ---------------------------------------------------------------------------------------------
// Criterio 1-2: nessuna chiamata prima del tocco; una sola per tocco; opzioni esatte
// ---------------------------------------------------------------------------------------------
test.describe('chiamate al browser', () => {
  test('all\'apertura e usando ogni altro comando: nessuna chiamata a getCurrentPosition, watchPosition, permissions.query', async ({ page, pvgis }) => {
    await pronto(page, pvgis)
    await impostaPosizione(page, MILANO.lat, MILANO.lon)
    await page.clock.runFor(DEBOUNCE_MS)
    await campo(page, ETICHETTE.perdite).fill('12')
    await page.getByRole('slider', { name: `${ETICHETTE.inclinazione} (slider)` }).press('ArrowRight')
    await page.getByRole('radio', { name: 'Scuro', exact: true }).click()
    await page.getByRole('radio', { name: 'Chiaro', exact: true }).click()
    await page.getByText('Come è calcolata la stima').click()
    await page.getByText('Opzioni avanzate', { exact: true }).click()
    const box = (await mappa(page).boundingBox())!
    await page.mouse.click(box.x + box.width / 2 + 50, box.y + box.height / 2 + 20)
    await page.clock.runFor(DEBOUNCE_MS)
    await page.reload()
    await expect(bottone(page)).toBeVisible()
    await sincronizza(page)
    const g = await geo(page)
    expect(g.calls).toEqual([])
    expect(g.watch).toBe(0)
    expect(g.permissionsQuery).toBe(0)
  })

  test('una sola chiamata per tocco, con le opzioni esatte; mai watchPosition né permissions.query', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'hang')
    await bottone(page).click()
    await expect(stato(page)).toHaveText(TESTI.ricerca)
    const g = await geo(page)
    expect(g.calls).toEqual([{ options: OPZIONI }])
    expect(g.watch).toBe(0)
    expect(g.clearWatch).toBe(0)
    expect(g.permissionsQuery).toBe(0)
  })

  test('doppio clic, clic ripetuti e 12 clic nello stesso istante: una sola chiamata; il pulsante è aria-disabled e tiene il focus', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'hang')
    await bottone(page).dblclick()
    await expect(bottone(page)).toHaveAttribute('aria-disabled', 'true')
    await bottone(page).click({ clickCount: 3, force: true })
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Usa posizione corrente')!
      for (let i = 0; i < 12; i++) b.click()
    })
    await sincronizza(page)
    expect((await geo(page)).calls).toHaveLength(1)
    await expect(bottone(page)).toBeFocused()
    await expect(bottone(page)).toHaveText('Usa posizione corrente') // testo invariato durante la ricerca
    await expect(stato(page)).toHaveText(TESTI.ricerca)
  })

  test('dopo la risposta un nuovo tocco rifà la richiesta (una per tocco)', async ({ page, pvgis }) => {
    await pronto(page, pvgis)
    await tocca(page, TESTI.trovata30)
    await expect(bottone(page)).toHaveAttribute('aria-disabled', 'false')
    await tocca(page, TESTI.trovata30)
    expect((await geo(page)).calls).toHaveLength(2)
  })
})

// ---------------------------------------------------------------------------------------------
// Criterio 3: Milano, attesa e richiesta PVGIS; ritorno a posizione già vista
// ---------------------------------------------------------------------------------------------
test.describe('posizione trovata', () => {
  test('Milano: campi arrotondati, nessuna richiesta prima di 0,8 s, una sola dopo con lat=45.4642&lon=9.19', async ({ page, pvgis }) => {
    await pronto(page, pvgis)
    await tocca(page, TESTI.trovata30)
    await expect(campo(page, ETICHETTE.lat)).toHaveValue('45,4642')
    expect(await lon(page)).toMatch(/^9,19(00)?$/)
    await page.clock.runFor(DEBOUNCE_MS - 1)
    await sincronizza(page)
    expect(pvgis.count).toBe(1) // solo quella iniziale (Roma)
    await page.clock.runFor(1)
    await expect.poll(() => pvgis.count).toBe(2)
    const url = new URL('http://x' + pvgis.requests[1].url)
    expect(url.searchParams.get('lat')).toBe('45.4642')
    expect(url.searchParams.get('lon')).toBe('9.19')
    await expect(page.getByRole('group', { name: 'Produzione stimata in un anno' })).toContainText('kWh')
    await sincronizza(page)
    expect(pvgis.count).toBe(2)
    // Nessuna cifra grezza in pagina.
    expect(await page.locator('body').innerText()).not.toMatch(/45[,.]46423|9[,.]18998/)
  })

  test('torno a una posizione già vista (campi) e poi la riprendo dal dispositivo: nessuna richiesta nuova', async ({ page, pvgis }) => {
    await pronto(page, pvgis)
    await tocca(page, TESTI.trovata30)
    await page.clock.runFor(DEBOUNCE_MS)
    await expect.poll(() => pvgis.count).toBe(2)
    await impostaPosizione(page, ROMA.lat, ROMA.lon)
    await page.clock.runFor(DEBOUNCE_MS)
    await sincronizza(page)
    expect(pvgis.count).toBe(2) // Roma era in memoria
    await tocca(page, TESTI.trovata30)
    await page.clock.runFor(DEBOUNCE_MS)
    await sincronizza(page)
    expect(pvgis.count).toBe(2) // Milano era in memoria
    await expect(campo(page, ETICHETTE.lat)).toHaveValue('45,4642')
  })

  test('stessa posizione già mostrata: nessuna richiesta', async ({ page, pvgis }) => {
    await pronto(page, pvgis)
    await impostaGeo(page, { coords: { latitude: 41.90281, longitude: 12.49639, accuracy: 30 } })
    await tocca(page, TESTI.trovata30)
    await page.clock.runFor(DEBOUNCE_MS)
    await sincronizza(page)
    expect(pvgis.count).toBe(1)
  })

  test('il focus resta sul pulsante; la riga di stato è role=status fin dal primo disegno e non c\'è alert', async ({ page, pvgis }) => {
    await installaGeo(page)
    await orologioFermo(page)
    await page.goto('/')
    await expect(stato(page)).toHaveText(TESTI.riposo) // già al primo disegno
    await avvio(page, pvgis)
    await bottone(page).click()
    await expect(stato(page)).toHaveText(TESTI.trovata30)
    await expect(bottone(page)).toBeFocused()
    await expect(page.locator('.device-location [role="alert"]')).toHaveCount(0)
    await expect(stato(page)).toHaveCount(1)
  })

  test('precisione: arrotondata alle decine, minimo 10 m, km interi da 1000 m', async ({ page, pvgis }) => {
    await pronto(page, pvgis)
    const casi: [number, string][] = [
      [0, '10 m'],
      [4, '10 m'],
      [14, '10 m'],
      [15, '20 m'],
      [994, '990 m'],
      [995, '1 km'],
      [1499, '1 km'],
      [3000, '3 km'],
      [25_000, '25 km'],
      [20_000_000, '20.000 km'],
    ]
    for (const [acc, testo] of casi) {
      await impostaGeo(page, { coords: { accuracy: acc } })
      await tocca(page, `Posizione trovata (precisione circa ${testo}). Se serve, correggila sulla mappa.`)
    }
  })

  test('browser vero: permesso concesso e setGeolocation (nessuna finta)', async ({ page, context, pvgis }) => {
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation({ latitude: 45.46423, longitude: 9.18998, accuracy: 30 })
    await pronto(page, pvgis, 'real')
    await bottone(page).click()
    await expect(stato(page)).toHaveText(TESTI.trovata30)
    await expect(campo(page, ETICHETTE.lat)).toHaveValue('45,4642')
    expect((await geo(page)).calls).toEqual([{ options: OPZIONI }])
    await page.clock.runFor(DEBOUNCE_MS)
    await expect.poll(() => pvgis.count).toBe(2)
    expect(pvgis.requests[1].url).toContain('lat=45.4642&lon=9.19')
  })

  test('browser vero: senza permesso l\'esito è «Permesso negato» (o un errore del browser con testo approvato) e nulla cambia', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'real')
    await bottone(page).click()
    await expect(stato(page)).not.toHaveText(TESTI.ricerca)
    await expect(stato(page)).toHaveText(new RegExp(`^(${TESTI.negato}|${TESTI.nonDisponibile})$`))
    await expect(campo(page, ETICHETTE.lat)).toHaveValue(ROMA.lat)
    await page.clock.runFor(DEBOUNCE_MS)
    await sincronizza(page)
    expect(pvgis.count).toBe(1)
  })
})

// ---------------------------------------------------------------------------------------------
// Criterio 4: ogni errore, testo esatto, nulla cambia, nessuna richiesta
// ---------------------------------------------------------------------------------------------
test.describe('errori', () => {
  const CASI: { nome: string; mode: GeoMode; coords?: object; testo: string }[] = [
    { nome: 'permesso negato (codice 1)', mode: 'denied', testo: TESTI.negato },
    { nome: 'non disponibile (codice 2)', mode: 'unavailable', testo: TESTI.nonDisponibile },
    { nome: 'tempo scaduto (codice 3)', mode: 'timeout', testo: TESTI.scaduto },
    { nome: 'codice sconosciuto (9)', mode: 'code9', testo: TESTI.nonDisponibile },
    { nome: 'fuori area: Il Cairo', mode: 'ok', coords: { latitude: 30.04, longitude: 31.24, accuracy: 30 }, testo: TESTI.fuoriArea },
    { nome: 'getCurrentPosition lancia un\'eccezione', mode: 'throw', testo: TESTI.nonDisponibile },
  ]
  for (const c of CASI) {
    test(`${c.nome}: testo esatto, campi, mappa e risultati invariati, nessuna richiesta PVGIS`, async ({ page, pvgis }) => {
      await pronto(page, pvgis, c.mode)
      if (c.coords) await impostaGeo(page, { coords: c.coords })
      const prima = { lat: await lat(page), lon: await lon(page), totale: await page.locator('section.results').innerText() }
      const marker = await scartoDalCentro(page)
      await tocca(page, c.testo)
      await expect(stato(page)).toHaveClass(/is-error/)
      await expect(bottone(page)).toHaveAttribute('aria-disabled', 'false')
      await expect(bottone(page)).toBeFocused()
      await page.clock.runFor(DEBOUNCE_MS * 2)
      await sincronizza(page)
      expect(pvgis.count).toBe(1)
      expect({ lat: await lat(page), lon: await lon(page), totale: await page.locator('section.results').innerText() }).toEqual(prima)
      expect(await scartoDalCentro(page)).toEqual(marker)
      await expect(page.getByText('Valori della posizione precedente')).toHaveCount(0)
    })
  }

  test('nessuna geolocalizzazione nel browser', async ({ page, pvgis }) => {
    await pronto(page, pvgis)
    await page.evaluate(() => Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true }))
    await tocca(page, TESTI.nonSupportato)
    await expect(stato(page)).toHaveClass(/is-error/)
    await sincronizza(page)
    expect(pvgis.count).toBe(1)
  })

  test('contesto non sicuro (isSecureContext falso)', async ({ page, pvgis }) => {
    await pronto(page, pvgis)
    const ok = await page.evaluate(() => {
      try {
        Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true })
      } catch {
        return false
      }
      return window.isSecureContext === false
    })
    test.skip(!ok, 'isSecureContext non sovrascrivibile in questo browser')
    await tocca(page, TESTI.nonSupportato)
    expect((await geo(page)).calls).toEqual([]) // nemmeno una chiamata
  })

  test('il modulo differito non si carica: messaggio dedicato, nessuna pagina bianca, nessuna richiesta PVGIS', async ({ page, pvgis, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource|Failed to fetch dynamically imported module/)
    await page.route(/\/assets\/geolocation-[^/]+\.js$/, (r) => r.abort('failed'))
    await pronto(page, pvgis)
    await tocca(page, TESTI.nonCaricato)
    await expect(stato(page)).toHaveClass(/is-error/)
    await expect(campo(page, ETICHETTE.lat)).toHaveValue(ROMA.lat)
    // Un secondo tocco dà di nuovo lo stesso messaggio (il browser ricorda il fallimento) e non blocca nulla.
    await tocca(page, TESTI.nonCaricato)
    await sincronizza(page)
    expect(pvgis.count).toBe(1)
    await expect(bottone(page)).toHaveAttribute('aria-disabled', 'false')
  })

  test('il modulo differito arriva in ritardo: nessun risultato prima che sia arrivato, poi tutto normale', async ({ page, pvgis }) => {
    let sblocca!: () => void
    const cancello = new Promise<void>((r) => (sblocca = r))
    await page.route(/\/assets\/geolocation-[^/]+\.js$/, async (r) => {
      await cancello
      await r.continue()
    })
    await pronto(page, pvgis)
    await bottone(page).click()
    await expect(stato(page)).toHaveText(TESTI.ricerca)
    await sincronizza(page)
    expect((await geo(page)).calls).toHaveLength(1) // la richiesta del permesso parte subito, in parallelo
    await expect(stato(page)).toHaveText(TESTI.ricerca)
    sblocca()
    await expect(stato(page)).toHaveText(TESTI.trovata30)
  })

  test('un errore non lascia la ricerca bloccata: dopo un errore si può riprovare e riuscire', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'timeout')
    await tocca(page, TESTI.scaduto)
    await impostaGeo(page, { mode: 'ok' })
    await tocca(page, TESTI.trovata30)
    await expect(stato(page)).not.toHaveClass(/is-error/)
    await expect(campo(page, ETICHETTE.lat)).toHaveValue('45,4642')
  })
})

// ---------------------------------------------------------------------------------------------
// Livello 1-2: casi limite e valori ostili che il browser non dovrebbe mai dare
// ---------------------------------------------------------------------------------------------
test.describe('valori limite e ostili', () => {
  const nelBordo: [string, number, number][] = [
    ['latitudine minima 34', 34, 10],
    ['latitudine massima 72', 72, 10],
    ['longitudine minima -25', 45, -25],
    ['longitudine massima 45', 45, 45],
    ['33,99996 si arrotonda a 34', 33.99996, 10],
    ['72,00004 si arrotonda a 72', 72.00004, 10],
    ['-25,00004 si arrotonda a -25', 45, -25.00004],
    ['45,00004 si arrotonda a 45', 45, 45.00004],
    ['longitudine 369,19 = 9,19 (giro del mondo)', 45.4642, 369.19],
  ]
  for (const [nome, la, lo] of nelBordo) {
    test(`accettata: ${nome}`, async ({ page, pvgis }) => {
      await pronto(page, pvgis)
      await impostaGeo(page, { coords: { latitude: la, longitude: lo, accuracy: 10 } })
      await tocca(page, /^Posizione trovata/)
      await page.clock.runFor(DEBOUNCE_MS)
      await expect.poll(() => pvgis.count).toBe(2)
      const u = new URL('http://x' + pvgis.requests[1].url)
      const rLat = Number(u.searchParams.get('lat'))
      const rLon = Number(u.searchParams.get('lon'))
      expect(rLat).toBeGreaterThanOrEqual(34)
      expect(rLat).toBeLessThanOrEqual(72)
      expect(rLon).toBeGreaterThanOrEqual(-25)
      expect(rLon).toBeLessThanOrEqual(45)
      expect(u.search).toMatch(/lat=-?\d+(\.\d{1,4})?&lon=-?\d+(\.\d{1,4})?&/)
    })
  }

  const fuori: [string, number, number][] = [
    ['33,9999', 33.9999, 10],
    ['72,0001', 72.0001, 10],
    ['longitudine -25,0001', 45, -25.0001],
    ['longitudine 45,0001', 45, 45.0001],
    ['longitudine 189', 45, 189],
    ['Nord 90', 90, 0],
    ['Sud -90', -90, 0],
    ['New York', 40.71, -74.0],
  ]
  for (const [nome, la, lo] of fuori) {
    test(`fuori area: ${nome}`, async ({ page, pvgis }) => {
      await pronto(page, pvgis)
      await impostaGeo(page, { coords: { latitude: la, longitude: lo, accuracy: 10 } })
      await tocca(page, TESTI.fuoriArea)
      await page.clock.runFor(DEBOUNCE_MS)
      await sincronizza(page)
      expect(pvgis.count).toBe(1)
      await expect(campo(page, ETICHETTE.lat)).toHaveValue(ROMA.lat)
    })
  }

  const ostili: [string, unknown][] = [
    ['latitudine NaN', { coords: { latitude: NaN, longitude: 9.19, accuracy: 10 } }],
    ['longitudine Infinity', { coords: { latitude: 45.46, longitude: Infinity, accuracy: 10 } }],
    ['latitudine -Infinity', { coords: { latitude: -Infinity, longitude: 9.19, accuracy: 10 } }],
    ['precisione NaN', { coords: { latitude: 45.46, longitude: 9.19, accuracy: NaN } }],
    ['precisione negativa', { coords: { latitude: 45.46, longitude: 9.19, accuracy: -5 } }],
    ['precisione Infinity', { coords: { latitude: 45.46, longitude: 9.19, accuracy: Infinity } }],
    ['precisione 1e300', { coords: { latitude: 45.46, longitude: 9.19, accuracy: 1e300 } }],
    ['coordinate come stringhe', { coords: { latitude: '45.46', longitude: '9.19', accuracy: '10' } }],
    ['coordinate null', { coords: { latitude: null, longitude: null, accuracy: null } }],
    ['coordinate mancanti', { coords: {} }],
    ['coords null', { coords: null }],
    ['oggetto vuoto', {}],
    ['solo un codice come stringa', { code: '1' }],
    ['undefined', undefined],
    ['null', null],
    ['un numero', 42],
    ['una stringa', 'ciao'],
  ]
  // DIFETTO D1 (bassa gravità, issue da aprire): una risposta che non è né `null` né un oggetto, o con
  // `coords: null`, fa lanciare `describeReading` (`'coords' in x`, destrutturazione): errore di pagina non
  // gestito e riga bloccata su «Cerco la posizione del dispositivo…» per sempre. I browser veri non la
  // producono (la specifica dà sempre un oggetto GeolocationPosition), ma un polyfill o un'estensione sì.
  const DIFETTO_D1 = new Set(['coords null', 'undefined', 'un numero', 'una stringa'])
  for (const [nome, raw] of ostili) {
    test(`risposta ostile (${nome}): nessuna eccezione, nessuna posizione applicata, il pulsante non resta bloccato`, async ({ page, pvgis }) => {
      test.fail(DIFETTO_D1.has(nome), 'D1: describeReading lancia su una risposta che non è un oggetto GeolocationPosition')
      await pronto(page, pvgis, 'raw')
      await impostaGeo(page, { raw })
      await bottone(page).click()
      // Esito atteso: un messaggio d'errore approvato; mai «Cerco…» per sempre e mai una posizione trovata.
      await expect(stato(page)).not.toHaveText(TESTI.ricerca)
      await expect(stato(page)).not.toHaveText(/^Posizione trovata/)
      await expect(bottone(page)).toHaveAttribute('aria-disabled', 'false')
      await page.clock.runFor(DEBOUNCE_MS)
      await sincronizza(page)
      expect(pvgis.count).toBe(1)
      await expect(campo(page, ETICHETTE.lat)).toHaveValue(ROMA.lat)
    })
  }

  test('precisione 0 e coordinate sul confine: nessun NaN in pagina', async ({ page, pvgis }) => {
    await pronto(page, pvgis)
    await impostaGeo(page, { coords: { latitude: 34, longitude: -25, accuracy: 0 } })
    await tocca(page, 'Posizione trovata (precisione circa 10 m). Se serve, correggila sulla mappa.')
    expect(await page.locator('body').innerText()).not.toMatch(/NaN|Infinity|undefined/)
  })

  test('il browser richiama la callback di successo due volte (e poi quella d\'errore): si applica una volta sola', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'twice')
    await tocca(page, TESTI.trovata30)
    await page.clock.runFor(DEBOUNCE_MS * 3)
    await expect.poll(() => pvgis.count).toBe(2)
    await sincronizza(page)
    expect(pvgis.count).toBe(2)
    await expect(stato(page)).toHaveText(TESTI.trovata30)
    expect((await geo(page)).calls).toHaveLength(1)
  })

  test('risposta dopo un errore dello stesso tocco: vale la prima', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'hang')
    await bottone(page).click()
    await rispondiErr(page, 0, 3)
    await expect(stato(page)).toHaveText(TESTI.scaduto)
    await rispondiOk(page, 0) // tardiva, già chiusa
    await sincronizza(page)
    await expect(stato(page)).toHaveText(TESTI.scaduto)
    await page.clock.runFor(DEBOUNCE_MS)
    await sincronizza(page)
    expect(pvgis.count).toBe(1)
  })

  test('20 tocchi con risposta immediata uno dopo l\'altro: ogni tocco una chiamata, nessun errore', async ({ page, pvgis }) => {
    await pronto(page, pvgis)
    for (let i = 0; i < 20; i++) {
      await bottone(page).click()
      await expect(stato(page)).toHaveText(TESTI.trovata30)
      await expect(bottone(page)).toHaveAttribute('aria-disabled', 'false')
    }
    expect((await geo(page)).calls).toHaveLength(20)
    await page.clock.runFor(DEBOUNCE_MS)
    await expect.poll(() => pvgis.count).toBe(2)
  })
})

// ---------------------------------------------------------------------------------------------
// Criterio 5: vince l'ultima azione
// ---------------------------------------------------------------------------------------------
test.describe('l\'ultima azione vince', () => {
  test('un campo cambiato durante la ricerca chiude la ricerca; la risposta tardiva è ignorata', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'hang')
    await bottone(page).click()
    await expect(stato(page)).toHaveText(TESTI.ricerca)
    await expect(bottone(page)).toHaveAttribute('aria-disabled', 'true')
    await campo(page, ETICHETTE.lat).fill('48,8566') // Parigi
    await expect(stato(page)).toHaveText(TESTI.riposo)
    await expect(bottone(page)).toHaveAttribute('aria-disabled', 'false')
    await rispondiOk(page, 0)
    await sincronizza(page)
    await expect(stato(page)).toHaveText(TESTI.riposo)
    await expect(campo(page, ETICHETTE.lat)).toHaveValue('48,8566')
    await expect(campo(page, ETICHETTE.lon)).toHaveValue(ROMA.lon)
    await page.clock.runFor(DEBOUNCE_MS)
    await expect.poll(() => pvgis.count).toBe(2)
    expect(pvgis.requests[1].url).toContain('lat=48.8566&lon=12.4964')
    expect((await geo(page)).watch).toBe(0)
  })

  test('anche il campo longitudine e lo svuotare un campo contano come cambio di posizione', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'hang')
    await bottone(page).click()
    await campo(page, ETICHETTE.lon).fill('13')
    await expect(stato(page)).toHaveText(TESTI.riposo)
    await rispondiOk(page, 0)
    await sincronizza(page)
    await expect(campo(page, ETICHETTE.lat)).toHaveValue(ROMA.lat)
    await expect(campo(page, ETICHETTE.lon)).toHaveValue('13')
  })

  test('un clic sulla mappa durante la ricerca vince; errore tardivo e successo tardivo ignorati', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'hang')
    await bottone(page).click()
    await expect(stato(page)).toHaveText(TESTI.ricerca)
    await expect.poll(async () => {
      await page.clock.runFor(100)
      return page.locator('.leaflet-marker-icon').count()
    }).toBeGreaterThan(0)
    const box = (await mappa(page).boundingBox())!
    await page.mouse.click(box.x + box.width / 2 + 80, box.y + box.height / 2 + 30)
    await expect(campo(page, ETICHETTE.lat)).not.toHaveValue(ROMA.lat)
    await expect(stato(page)).toHaveText(TESTI.riposo)
    const dopoClic = { lat: await lat(page), lon: await lon(page) }
    await rispondiOk(page, 0)
    await sincronizza(page)
    expect({ lat: await lat(page), lon: await lon(page) }).toEqual(dopoClic)
    await expect(stato(page)).toHaveText(TESTI.riposo)
  })

  test('un nuovo tocco dopo l\'annullamento vince sulla risposta tardiva del vecchio', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'hang')
    await bottone(page).click() // chiamata 0
    await campo(page, ETICHETTE.lat).fill('48,8566')
    await expect(bottone(page)).toHaveAttribute('aria-disabled', 'false')
    await bottone(page).click() // chiamata 1
    await expect(stato(page)).toHaveText(TESTI.ricerca)
    expect((await geo(page)).calls).toHaveLength(2)
    await rispondiErr(page, 0, 1) // la vecchia: ignorata, non deve mostrare «Permesso negato»
    await sincronizza(page)
    await expect(stato(page)).toHaveText(TESTI.ricerca)
    await expect(bottone(page)).toHaveAttribute('aria-disabled', 'true')
    await rispondiOk(page, 1, { latitude: 45.46423, longitude: 9.18998, accuracy: 30 })
    await expect(stato(page)).toHaveText(TESTI.trovata30)
    await expect(campo(page, ETICHETTE.lat)).toHaveValue('45,4642')
  })

  test('un successo tardivo della vecchia chiamata non scavalca il nuovo tocco già concluso', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'hang')
    await bottone(page).click() // 0
    await campo(page, ETICHETTE.lat).fill('48,8566')
    await bottone(page).click() // 1
    await rispondiOk(page, 1, { latitude: 45.46423, longitude: 9.18998, accuracy: 30 })
    await expect(stato(page)).toHaveText(TESTI.trovata30)
    await rispondiOk(page, 0, { latitude: 41.9028, longitude: 12.4964, accuracy: 1000 })
    await sincronizza(page)
    await expect(stato(page)).toHaveText(TESTI.trovata30)
    await expect(campo(page, ETICHETTE.lat)).toHaveValue('45,4642')
  })

  test('il messaggio d\'errore torna al testo a riposo appena la posizione cambia (campo o mappa)', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'denied')
    await tocca(page, TESTI.negato)
    await campo(page, ETICHETTE.lat).fill('45,1')
    await expect(stato(page)).toHaveText(TESTI.riposo)
    await expect(stato(page)).not.toHaveClass(/is-error/)
  })

  test('cambiare altro (slider, tema, perdite) non cancella il messaggio', async ({ page, pvgis }) => {
    await pronto(page, pvgis)
    await tocca(page, TESTI.trovata30)
    await campo(page, ETICHETTE.perdite).fill('10')
    await page.getByRole('radio', { name: 'Scuro', exact: true }).click()
    await expect(stato(page)).toHaveText(TESTI.trovata30)
  })
})

// ---------------------------------------------------------------------------------------------
// Criterio 7: mappa (computer e telefono)
// ---------------------------------------------------------------------------------------------
test.describe('mappa sul computer', () => {
  test('dopo il successo la mappa è centrata sul punto, con zoom da precisione (≤ 17)', async ({ page, pvgis, tiles }) => {
    await pronto(page, pvgis)
    await expect.poll(async () => {
      await page.clock.runFor(100)
      return tiles.count
    }).toBeGreaterThan(0)
    const prima = tiles.count
    await tocca(page, TESTI.trovata30)
    await expect.poll(async () => {
      await page.clock.runFor(100)
      const s = await scartoDalCentro(page)
      return Math.abs(s.dx) < 3 && Math.abs(s.dy) < 3 && zoomMax(tiles.requests, prima) >= 16
    }).toBe(true)
    expect(zoomMax(tiles.requests)).toBeLessThanOrEqual(17)
    expect(zoomMax(tiles.requests)).toBe(17) // 30 m di precisione → riquadro di 200 m → tetto 17
  })

  test('una precisione di 8 km (posizione da indirizzo IP) non porta a livello di strada', async ({ page, pvgis, tiles }) => {
    await pronto(page, pvgis)
    await expect.poll(async () => {
      await page.clock.runFor(100)
      return tiles.count
    }).toBeGreaterThan(0)
    const prima = tiles.count
    await impostaGeo(page, { coords: { accuracy: 8000 } })
    await tocca(page, 'Posizione trovata (precisione circa 8 km). Se serve, correggila sulla mappa.')
    await expect.poll(async () => {
      await page.clock.runFor(100)
      const s = await scartoDalCentro(page)
      return Math.abs(s.dx) < 3 && Math.abs(s.dy) < 3 && zoomMax(tiles.requests, prima) > 5
    }).toBe(true)
    await page.clock.runFor(1000)
    const z = zoomMax(tiles.requests, prima)
    expect(z).toBeLessThanOrEqual(12)
    expect(z).toBeGreaterThanOrEqual(9)
  })

  test('una precisione di 20.000 km non rompe la mappa (nessun errore, zoom minimo consentito)', async ({ page, pvgis, tiles }) => {
    await pronto(page, pvgis)
    await expect.poll(async () => {
      await page.clock.runFor(100)
      return tiles.count
    }).toBeGreaterThan(0)
    await impostaGeo(page, { coords: { accuracy: 20_000_000 } })
    await tocca(page, /^Posizione trovata \(precisione circa 20\.000 km\)/)
    await page.clock.runFor(1500)
    await expect(mappa(page)).toBeVisible()
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1)
  })

  test('due successi uguali di seguito: la mappa si ricentra anche la seconda volta', async ({ page, pvgis, tiles }) => {
    await pronto(page, pvgis)
    await expect.poll(async () => {
      await page.clock.runFor(100)
      return tiles.count
    }).toBeGreaterThan(0)
    await tocca(page, TESTI.trovata30)
    await expect.poll(async () => {
      await page.clock.runFor(100)
      const s = await scartoDalCentro(page)
      return Math.abs(s.dx) < 3 && Math.abs(s.dy) < 3
    }).toBe(true)
    // L'utente trascina la mappa altrove con la tastiera (frecce sulla mappa a fuoco) e riprova.
    await mappa(page).focus()
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight')
    await page.clock.runFor(1500)
    const spostata = await scartoDalCentro(page)
    expect(Math.abs(spostata.dx)).toBeGreaterThan(20)
    await tocca(page, TESTI.trovata30)
    await expect.poll(async () => {
      await page.clock.runFor(100)
      const s = await scartoDalCentro(page)
      return Math.abs(s.dx) < 3 && Math.abs(s.dy) < 3
    }).toBe(true)
  })
})

test.describe('mappa sul telefono', () => {
  test.use({ viewport: { width: 390, height: 800 } })
  const apri = async (page: Page) => {
    await page.getByRole('button', { name: 'Scegli sulla mappa' }).click()
    await expect.poll(async () => {
      await page.clock.runFor(300)
      return mappa(page).isVisible()
    }).toBe(true)
  }

  test('il pulsante c\'è con la mappa chiusa; il successo non apre la mappa e non chiede nessuna tessera', async ({ page, pvgis, tiles }) => {
    await pronto(page, pvgis)
    await expect(bottone(page)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Scegli sulla mappa' })).toHaveAttribute('aria-expanded', 'false')
    await tocca(page, TESTI.trovata30)
    await page.clock.runFor(DEBOUNCE_MS * 2)
    await expect.poll(() => pvgis.count).toBe(2)
    await page.clock.runFor(2000)
    await sincronizza(page)
    await expect(mappa(page)).toBeHidden()
    await expect(page.getByRole('button', { name: 'Scegli sulla mappa' })).toHaveAttribute('aria-expanded', 'false')
    expect(tiles.count).toBe(0)
    // Né errori né successi aprono la mappa o scaricano il suo file.
    await impostaGeo(page, { mode: 'denied' })
    await tocca(page, TESTI.negato)
    expect(tiles.count).toBe(0)
  })

  test('aprendo la mappa dopo il successo, è centrata sul dispositivo', async ({ page, pvgis, tiles }) => {
    await pronto(page, pvgis)
    await tocca(page, TESTI.trovata30)
    expect(tiles.count).toBe(0)
    await apri(page)
    await expect.poll(async () => {
      await page.clock.runFor(100)
      const s = await scartoDalCentro(page)
      return Math.abs(s.dx) < 3 && Math.abs(s.dy) < 3
    }).toBe(true)
    await expect.poll(() => zoomMax(tiles.requests)).toBe(17)
  })

  test('mappa aperta, chiusa e poi successo: riaprendola è centrata', async ({ page, pvgis, tiles }) => {
    // DIFETTO D2 (media, in parte preesistente): se la mappa era già stata aperta e chiusa, dopo il successo
    // e la riapertura il marcatore sta sul bordo sinistro (mezzo fuori dal riquadro) invece che al centro.
    // Succede uguale con i campi (lat/lon cambiati a mappa chiusa): vedi rapporto.
    test.fail(true, 'D2: mappa nascosta e riaperta non si centra sulla nuova posizione')
    await pronto(page, pvgis)
    await apri(page)
    await expect.poll(() => tiles.count).toBeGreaterThan(0)
    await page.getByRole('button', { name: 'Chiudi la mappa' }).click()
    await expect(mappa(page)).toBeHidden()
    await tocca(page, TESTI.trovata30)
    await page.getByRole('button', { name: 'Scegli sulla mappa' }).click()
    await expect.poll(async () => {
      await page.clock.runFor(100)
      const s = await scartoDalCentro(page)
      return Math.abs(s.dx) < 3 && Math.abs(s.dy) < 3
    }).toBe(true)
  })

  test('mappa già aperta: il successo la ricentra; non apre una mappa chiusa', async ({ page, pvgis, tiles }) => {
    await pronto(page, pvgis)
    await apri(page)
    await expect.poll(() => tiles.count).toBeGreaterThan(0)
    await tocca(page, TESTI.trovata30)
    await expect.poll(async () => {
      await page.clock.runFor(100)
      const s = await scartoDalCentro(page)
      return Math.abs(s.dx) < 3 && Math.abs(s.dy) < 3
    }).toBe(true)
  })

  test('posizione cambiata a mano dopo il successo: aprendo la mappa non si ricentra più sul dispositivo (niente zoom 17)', async ({ page, pvgis, tiles }) => {
    await pronto(page, pvgis)
    await tocca(page, TESTI.trovata30)
    await campo(page, ETICHETTE.lat).fill('48,8566')
    await expect(stato(page)).toHaveText(TESTI.riposo)
    await apri(page)
    await expect.poll(() => tiles.count).toBeGreaterThan(0)
    await page.clock.runFor(2000)
    expect(zoomMax(tiles.requests)).toBeLessThan(10)
  })

  test('un errore non sposta né apre la mappa; i risultati non si muovono', async ({ page, pvgis, tiles }) => {
    await pronto(page, pvgis, 'unavailable')
    await tocca(page, TESTI.nonDisponibile)
    await apri(page)
    await expect.poll(() => tiles.count).toBeGreaterThan(0)
    await page.clock.runFor(2000)
    expect(zoomMax(tiles.requests)).toBeLessThanOrEqual(5)
  })
})

// ---------------------------------------------------------------------------------------------
// Criterio 9: bersaglio, tastiera, forced-colors
// ---------------------------------------------------------------------------------------------
test.describe('accessibilità del pulsante', () => {
  for (const w of [360, 390, 412, 1280]) {
    test(`bersaglio ≥ 44×44 px a ${w} px`, async ({ page, pvgis }) => {
      await page.setViewportSize({ width: w, height: w > 820 ? 1500 : 900 })
      await pronto(page, pvgis)
      const box = (await bottone(page).boundingBox())!
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
      if (w < 820) expect(box.width).toBeGreaterThan(w - 80) // a tutta larghezza sul telefono
    })
  }

  test('tastiera: Tab raggiunge il pulsante; Invio e Spazio fanno una chiamata a testa; anello di focus visibile', async ({ page, pvgis }) => {
    await pronto(page, pvgis, 'hang')
    await page.locator('body').click({ position: { x: 1, y: 1 } })
    let n = 0
    while (n++ < 30 && !(await bottone(page).evaluate((b) => b === document.activeElement))) await page.keyboard.press('Tab')
    await expect(bottone(page)).toBeFocused()
    const anello = await bottone(page).evaluate((b) => {
      const s = getComputedStyle(b)
      return { stile: s.outlineStyle, spessore: parseFloat(s.outlineWidth), colore: s.outlineColor }
    })
    expect(anello.stile).not.toBe('none')
    expect(anello.spessore).toBeGreaterThanOrEqual(2)
    await page.keyboard.press('Enter')
    await expect(stato(page)).toHaveText(TESTI.ricerca)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Space')
    await sincronizza(page)
    expect((await geo(page)).calls).toHaveLength(1) // ignorati durante la ricerca
    await rispondiOk(page, 0)
    await expect(stato(page)).toHaveText(TESTI.trovata30)
    await expect(bottone(page)).toBeFocused()
    await page.keyboard.press('Space')
    await expect(stato(page)).toHaveText(TESTI.ricerca)
    expect((await geo(page)).calls).toHaveLength(2)
  })

  test('forced-colors: bordo e testo visibili, stato disabilitato distinguibile', async ({ page, pvgis }) => {
    await page.emulateMedia({ forcedColors: 'active' })
    await pronto(page, pvgis, 'hang')
    const leggi = () =>
      bottone(page).evaluate((b) => {
        const s = getComputedStyle(b)
        return { colore: s.color, bordo: s.borderTopColor, spessore: parseFloat(s.borderTopWidth), stile: s.borderTopStyle, fondo: s.backgroundColor }
      })
    const riposo = await leggi()
    expect(riposo.stile).not.toBe('none')
    expect(riposo.spessore).toBeGreaterThan(0)
    expect(riposo.bordo).not.toBe(riposo.fondo)
    expect(riposo.colore).not.toBe(riposo.fondo)
    await bottone(page).click()
    await expect(bottone(page)).toHaveAttribute('aria-disabled', 'true')
    const cerca = await leggi()
    expect(cerca.colore, 'testo disabilitato uguale a quello normale').not.toBe(riposo.colore)
    expect(cerca.bordo, 'bordo disabilitato uguale a quello normale').not.toBe(riposo.bordo)
    // La riga di stato resta leggibile: colore del testo ≠ fondo.
    const riga = await stato(page).evaluate((e) => ({ c: getComputedStyle(e).color, b: getComputedStyle(document.body).backgroundColor }))
    expect(riga.c).not.toBe(riga.b)
  })
})

// ---------------------------------------------------------------------------------------------
// Criterio 10: contrasti nelle 4 combinazioni di tema
// ---------------------------------------------------------------------------------------------
test.describe('contrasti della riga di stato', () => {
  const COMBINAZIONI = [
    { nome: 'chiaro (sistema)', sistema: 'light', forza: null },
    { nome: 'scuro (sistema)', sistema: 'dark', forza: null },
    { nome: 'scuro forzato su sistema chiaro', sistema: 'light', forza: 'Scuro' },
    { nome: 'chiaro forzato su sistema scuro', sistema: 'dark', forza: 'Chiaro' },
  ] as const
  for (const c of COMBINAZIONI) {
    test(`testo secondario, errore e pulsante disabilitato ≥ 4,5:1: ${c.nome}`, async ({ page, pvgis }) => {
      await page.emulateMedia({ colorScheme: c.sistema })
      await pronto(page, pvgis, 'hang')
      if (c.forza) await page.getByRole('radio', { name: c.forza, exact: true }).click()
      const misura = async () =>
        page.evaluate(() => {
          const riga = document.querySelector('.device-status')!
          const b = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Usa posizione corrente')!
          const opaco = (col: string) => !/rgba?\(.*,\s*0\)$/.test(col) && col !== 'transparent'
          const fondo = (el: Element) => {
            for (let e: Element | null = el; e; e = e.parentElement) {
              const bg = getComputedStyle(e).backgroundColor
              if (opaco(bg)) return bg
            }
            return getComputedStyle(document.body).backgroundColor
          }
          return {
            testo: getComputedStyle(riga).color,
            bordoPulsante: getComputedStyle(b).borderTopColor,
            testoPulsante: getComputedStyle(b).color,
            fondoRiga: fondo(riga),
            fondoPulsante: getComputedStyle(b).backgroundColor,
            fondoSotto: fondo(b.parentElement!),
          }
        })
      const risultati: Record<string, number> = {}
      // A riposo (secondario)
      let m = await misura()
      risultati.riposo = contrasto(m.testo, m.fondoRiga)
      // In ricerca (secondario + pulsante disabilitato)
      await bottone(page).click()
      await expect(stato(page)).toHaveText(TESTI.ricerca)
      m = await misura()
      risultati.ricerca = contrasto(m.testo, m.fondoRiga)
      risultati.testoPulsanteDisabilitato = contrasto(m.testoPulsante, m.fondoPulsante.startsWith('rgba(0, 0, 0, 0') ? m.fondoSotto : m.fondoPulsante)
      risultati.bordoPulsanteDisabilitato = contrasto(m.bordoPulsante, m.fondoSotto)
      // Errore e trovata
      for (const [nome, azione, testo] of [
        ['errore negato', () => rispondiErr(page, 0, 1), TESTI.negato],
        ['trovata', async () => { await impostaGeo(page, { mode: 'ok' }); await bottone(page).click() }, TESTI.trovata30],
      ] as const) {
        await azione()
        await expect(stato(page)).toHaveText(testo)
        m = await misura()
        risultati[nome] = contrasto(m.testo, m.fondoRiga)
      }
      console.log(`# ${c.nome}`, JSON.stringify(risultati))
      for (const [k, v] of Object.entries(risultati)) {
        const soglia = k.startsWith('bordo') ? 3 : 4.5
        expect(v, `${k} (${c.nome}) = ${v.toFixed(2)}`).toBeGreaterThanOrEqual(soglia)
      }
      // Tutti i testi d'errore (anche gli altri) usano lo stesso colore: provo un secondo errore.
      await impostaGeo(page, { mode: 'timeout' })
      await bottone(page).click()
      await expect(stato(page)).toHaveText(TESTI.scaduto)
      m = await misura()
      expect(contrasto(m.testo, m.fondoRiga)).toBeGreaterThanOrEqual(4.5)
    })
  }
})

// ---------------------------------------------------------------------------------------------
// Criterio 12: nulla sul dispositivo; nessun dato raw in rete
// ---------------------------------------------------------------------------------------------
test.describe('niente sul dispositivo e niente verso l\'esterno', () => {
  test('dopo un successo memoria, cookie, IndexedDB e Cache API sono vuoti', async ({ page, pvgis }) => {
    await pronto(page, pvgis)
    await tocca(page, TESTI.trovata30)
    await page.clock.runFor(DEBOUNCE_MS)
    await expect.poll(() => pvgis.count).toBe(2)
    const m = await page.evaluate(async () => ({
      local: localStorage.length,
      sessione: sessionStorage.length,
      cookie: document.cookie,
      idb: 'databases' in indexedDB ? (await indexedDB.databases()).length : 0,
      cache: 'caches' in window ? (await caches.keys()).length : 0,
    }))
    expect(m).toEqual({ local: 0, sessione: 0, cookie: '', idb: 0, cache: 0 })
  })

  test('negli indirizzi delle richieste ci sono solo le coordinate arrotondate (mai le cifre grezze)', async ({ page, pvgis, tiles }) => {
    const viste: string[] = []
    page.on('request', (r) => viste.push(r.url()))
    await pronto(page, pvgis)
    await tocca(page, TESTI.trovata30)
    await page.clock.runFor(DEBOUNCE_MS)
    await expect.poll(() => pvgis.count).toBe(2)
    await page.clock.runFor(1500)
    void tiles
    expect(viste.filter((u) => /45\.46423|9\.18998|45\.4642\d|9\.1899/.test(u))).toEqual([])
  })
})
