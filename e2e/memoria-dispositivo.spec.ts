import { expect, test } from './fixtures'
import { DEBOUNCE_MS, MILANO, avvio, contrasto, impostaPosizione, orologioFermo, totale } from './helpers'

// Memoria del dispositivo (#94, decisione D1 del PO del 09/12/2026): con un solo aspetto la voce
// `irradia.look` lasciata dalle versioni precedenti va CANCELLATA all'avvio, nessun'altra voce va toccata,
// e la pagina funziona anche con la memoria bloccata. Profilo pulito: Irradia non scrive nulla.
// Questo file è l'UNICO in e2e/ che nomina `irradia.look` (voce vecchia, solo per provare la cancellazione).
// Solo coordinate di città.

const VOCE_VECCHIA = 'irradia.look'

const voce = (page: import('@playwright/test').Page, chiave: string) =>
  page.evaluate((k) => localStorage.getItem(k), chiave)

/** Il nuovo (e unico) aspetto: cielo `main::before` con la sfumatura, nessun `data-look`, nessun radio: il tema è un pulsante switch (#115). */
async function verificaAspetto(page: import('@playwright/test').Page): Promise<void> {
  const m = await page.evaluate(() => ({
    cielo: getComputedStyle(document.querySelector('main')!, '::before').backgroundImage,
    dataLook: document.documentElement.getAttribute('data-look'),
    radio: document.querySelectorAll('input[type="radio"]').length,
  }))
  expect(m.cielo).toContain('linear-gradient')
  expect(m.dataLook).toBeNull()
  expect(m.radio).toBe(0) // l'interruttore del tema è un pulsante, nessun radio dell'aspetto
  await expect(page.getByRole('group', { name: 'Aspetto della pagina' })).toHaveCount(0)
}

test.describe('cancellazione della voce vecchia', () => {
  const VALORI: [string, string][] = [
    ['a', 'a'],
    ['b', 'b'],
    ['valore sconosciuto', 'giornata'],
    ['vuoto', ''],
    ['maiuscola', 'B'],
    ['con carattere nullo', 'b\u0000'],
    ['JSON', '"b"'],
    ['script', '<script>window.__pwned=1</script>'],
    ['attributo che esce dal valore', 'b" onload="window.__pwned=1'],
    ['__proto__', '__proto__'],
    ['2 MB di testo', 'b'.repeat(2_000_000)],
  ]
  for (const [nome, valore] of VALORI) {
    test(`irradia.look preimpostata (${nome}): nuovo aspetto, voce cancellata, niente codice eseguito, nessun errore`, async ({ page, pvgis }) => {
      // Si preimposta SOLO alla prima navigazione (marcatore in sessionStorage): un secondo
      // caricamento dimostra che l'app non la riscrive.
      await page.addInitScript(
        ([k, v]) => {
          try {
            if (!sessionStorage.getItem('__seeded')) {
              sessionStorage.setItem('__seeded', '1')
              localStorage.setItem(k, v)
              localStorage.setItem('altra.voce', 'resta')
            }
          } catch {
            /* memoria piena: la prova diventa "nessun valore" */
          }
        },
        [VOCE_VECCHIA, valore],
      )
      await orologioFermo(page)
      await avvio(page, pvgis)
      await verificaAspetto(page)
      expect(await voce(page, VOCE_VECCHIA)).toBeNull()
      // Una voce estranea della stessa origine NON si tocca (se la memoria ha accettato la scrittura).
      const estranea = await voce(page, 'altra.voce')
      expect(['resta', null]).toContain(estranea)
      expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined()
      expect(await page.evaluate(() => document.documentElement.outerHTML.slice(0, 300))).not.toContain('onload')
      await expect(totale(page)).toContainText('6.498')
    })
  }

  test('una voce estranea dell\'origine (anche con nome simile) NON viene toccata', async ({ page, pvgis }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
      localStorage.setItem('irradia.look', 'b')
      for (const k of ['irradia.theme', 'irradia.look2', 'irradia', 'irradia.look.x', 'Irradia.look', 'altra.voce']) localStorage.setItem(k, `valore di ${k}`)
    })
    await orologioFermo(page)
    await avvio(page, pvgis)
    expect(await voce(page, VOCE_VECCHIA)).toBeNull()
    for (const k of ['irradia.theme', 'irradia.look2', 'irradia', 'irradia.look.x', 'Irradia.look', 'altra.voce']) {
      expect(await voce(page, k), k).toBe(`valore di ${k}`)
    }
  })

  test('la voce vecchia è già cancellata al PRIMO disegno (prima che React mostri qualcosa)', async ({ page, pvgis }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('__seeded')) {
        sessionStorage.setItem('__seeded', '1')
        localStorage.setItem('irradia.look', 'b')
      }
      const w = window as unknown as { __alPrimoDisegno?: string | null }
      const mo = new MutationObserver(() => {
        const root = document.getElementById('root')
        if (root && root.childElementCount > 0 && w.__alPrimoDisegno === undefined) {
          w.__alPrimoDisegno = localStorage.getItem('irradia.look')
          mo.disconnect()
        }
      })
      mo.observe(document, { childList: true, subtree: true })
    })
    await orologioFermo(page)
    await avvio(page, pvgis)
    expect(await page.evaluate(() => (window as unknown as { __alPrimoDisegno?: string | null }).__alPrimoDisegno)).toBeNull()
  })

  test('ricaricamento: la voce non ricompare e l\'aspetto resta lo stesso', async ({ page, pvgis }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('__seeded')) {
        sessionStorage.setItem('__seeded', '1')
        localStorage.setItem('irradia.look', 'a')
      }
    })
    await orologioFermo(page)
    await avvio(page, pvgis)
    const prima = pvgis.count
    await page.reload()
    await expect
      .poll(async () => {
        await page.clock.runFor(DEBOUNCE_MS)
        return pvgis.count
      })
      .toBe(prima + 1)
    await expect(totale(page)).toContainText('kWh')
    expect(await voce(page, VOCE_VECCHIA)).toBeNull()
    await verificaAspetto(page)
  })
})

test.describe('memoria bloccata o guasta: la pagina funziona lo stesso', () => {
  test('getter di localStorage che lancia (dati del sito bloccati)', async ({ page, pvgis }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new DOMException('negato', 'SecurityError')
        },
      })
    })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await expect(totale(page)).toContainText('6.498')
    await verificaAspetto(page)
  })

  test('removeItem che lancia: nessun errore, calcolo corretto', async ({ page, pvgis }) => {
    await page.addInitScript(() => {
      Storage.prototype.removeItem = () => {
        throw new DOMException('negato', 'SecurityError')
      }
    })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await expect(totale(page)).toContainText('6.498')
    await verificaAspetto(page)
  })

  for (const [nome, valore] of [['null', null], ['undefined', undefined]] as const) {
    test(`localStorage ${nome}: nessun errore, calcolo corretto`, async ({ page, pvgis }) => {
      await page.addInitScript((v) => {
        Object.defineProperty(window, 'localStorage', { configurable: true, get: () => v })
      }, valore)
      await orologioFermo(page)
      await avvio(page, pvgis)
      await expect(totale(page)).toContainText('6.498')
      await verificaAspetto(page)
    })
  }

  test('localStorage senza removeItem (oggetto finto): nessun errore', async ({ page, pvgis }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { configurable: true, get: () => ({}) })
    })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await expect(totale(page)).toContainText('6.498')
  })
})

test.describe('profilo pulito: Irradia non scrive nulla sul dispositivo', () => {
  test('dopo un uso completo localStorage, sessionStorage, cookie e IndexedDB sono vuoti', async ({ page, pvgis, context }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    await impostaPosizione(page, MILANO.lat, MILANO.lon)
    await page.clock.runFor(DEBOUNCE_MS)
    await expect(totale(page)).toContainText('kWh')
    await page.getByText('Come è calcolata la stima').click()
    await page.getByText('Tabella dei valori mensili').click()
    await page.getByLabel("Potenza totale dell'impianto", { exact: true }).fill('5')
    expect(await page.evaluate(() => Object.entries(localStorage))).toEqual([])
    expect(await page.evaluate(() => sessionStorage.length)).toBe(0)
    expect(await page.evaluate(() => document.cookie)).toBe('')
    expect(await context.cookies()).toEqual([])
    expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0)
    expect(await page.evaluate(async () => (await caches.keys()).length)).toBe(0)
  })
})

test.describe('barriera d\'errore con il nuovo aspetto', () => {
  test('messaggio leggibile (contrasto ≥ 4,5:1), nessuno scorrimento orizzontale, la ricarica riparte con i valori iniziali', async ({ page, pvgis, consoleGuard }) => {
    consoleGuard.allow(/./)
    await orologioFermo(page)
    await avvio(page, pvgis)
    // Fa lanciare il disegno: la formattazione dei numeri è usata a ogni render.
    await page.evaluate(() => {
      Number.prototype.toLocaleString = () => {
        throw new Error('rotto apposta')
      }
    })
    await page.getByLabel("Potenza totale dell'impianto", { exact: true }).fill('5')
    await expect(page.getByRole('alert')).toContainText('Qualcosa non ha funzionato')
    const ricarica = page.getByRole('button', { name: 'Ricarica la pagina' })
    await expect(ricarica).toBeVisible()
    const m = await page.evaluate(() => {
      const bg = getComputedStyle(document.body).backgroundColor
      const p = document.querySelector('.app-error p')!
      const b = document.querySelector('.app-error button')!
      return {
        bg,
        p: getComputedStyle(p).color,
        b: getComputedStyle(b).color,
        bb: getComputedStyle(b).backgroundColor,
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth,
      }
    })
    expect(contrasto(m.p, m.bg)).toBeGreaterThanOrEqual(4.5)
    expect(contrasto(m.b, /rgba?\(.*,\s*0\)/.test(m.bb) ? m.bg : m.bb)).toBeGreaterThanOrEqual(4.5)
    expect(m.sw).toBeLessThanOrEqual(m.cw)
    await Promise.all([page.waitForEvent('load'), ricarica.click()])
    await expect(page.getByLabel("Potenza totale dell'impianto", { exact: true })).toHaveValue('4,30')
    expect(await voce(page, VOCE_VECCHIA)).toBeNull()
  })
})
