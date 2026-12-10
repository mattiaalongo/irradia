import type { Locator } from '@playwright/test'
import { CONTACT_EMAIL } from '../src/shared/contact'
import { expect, test } from './fixtures'
import { avvio, contrasto, orologioFermo } from './helpers'

// Informativa, pagine delle licenze e collegamenti del piè di pagina (fase 6, PR 3, issue #77).
// Criteri del piano: 3 (pagine senza JavaScript e senza richieste esterne), 8 (collegamenti),
// 10 (contrasto e anello di focus), 11 (impaginazione sul telefono). Il valore dell'email non è mai
// scritto qui: si importa da `src/shared/contact.ts`.

const PAGINE = [
  { path: '/informativa', title: 'Informativa sulla privacy – Irradia', h1: 'Informativa sulla privacy di Irradia', altra: '/licenze' },
  { path: '/licenze', title: 'Licenze – Irradia', h1: 'Licenze', altra: '/informativa' },
] as const

const SCHEMI = ['light', 'dark'] as const

/** Colore di sfondo effettivo: primo antenato con un colore pieno, altrimenti quello del corpo. */
async function sfondo(el: Locator): Promise<string> {
  return el.evaluate((n) => {
    const opaco = (c: string) => !/rgba?\(.*,\s*0\)$/.test(c) && c !== 'transparent'
    for (let e: Element | null = n; e; e = e.parentElement) {
      const bg = getComputedStyle(e).backgroundColor
      if (opaco(bg)) return bg
    }
    return getComputedStyle(document.body).backgroundColor
  })
}

const colore = (el: Locator): Promise<string> => el.evaluate((n) => getComputedStyle(n).color)

test.describe('pagine documento senza JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  for (const { path, title, h1 } of PAGINE) {
    test(`${path}: si apre, titolo, lingua, un solo h1, nessuno script, nessuna richiesta fuori dall'origine`, async ({ page, baseURL }) => {
      const richieste: string[] = []
      page.on('request', (r) => richieste.push(r.url()))
      const risposta = await page.goto(path)
      expect(risposta!.status()).toBe(200)
      await expect(page).toHaveTitle(title)
      await expect(page.locator('html')).toHaveAttribute('lang', 'it')
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(h1)
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
      await expect(page.locator('script')).toHaveCount(0)
      await expect(page.locator('link[rel="modulepreload"]')).toHaveCount(0)
      // Nessun segnaposto rimasto nel testo mostrato.
      const testo = await page.locator('body').innerText()
      expect(testo).not.toContain('%IRRADIA_')
      expect(testo).not.toMatch(/\[(NOME|EMAIL DEDICATA|DATA DI APPROVAZIONE)\]/)
      // Tutto ciò che il browser ha chiesto (HTML, CSS, caratteri) sta sull'origine locale.
      const origine = new URL(baseURL!).origin
      expect(richieste.length).toBeGreaterThan(1)
      expect(richieste.filter((u) => new URL(u).origin !== origine)).toEqual([])
    })

    test(`${path}: un solo punto di riferimento principale, nessuno scorrimento orizzontale a 320 px`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 })
      await page.goto(path)
      await expect(page.getByRole('main')).toHaveCount(1)
      const m = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
      expect(m[0]).toBeLessThanOrEqual(m[1])
    })

    for (const scheme of SCHEMI) {
      test(`${path}: contrasto di testo e collegamenti (${scheme}) e anello di focus visibile`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme })
        await page.goto(path)
        const corpo = page.locator('body')
        const fondo = await sfondo(corpo)
        // Testi: tutti i paragrafi e le voci di elenco visibili.
        const blocchi = page.locator('main p, main li, header p')
        const n = await blocchi.count()
        expect(n).toBeGreaterThan(1)
        for (let i = 0; i < n; i++) {
          const b = blocchi.nth(i)
          const bg = await sfondo(b)
          expect(contrasto(await colore(b), bg), `testo ${i} (${scheme})`).toBeGreaterThanOrEqual(4.5)
        }
        // Collegamenti: colore, sottolineatura (non solo il colore, WCAG 1.4.1).
        const link = page.locator('body a')
        expect(await link.count()).toBeGreaterThan(0)
        for (const a of await link.all()) {
          expect(contrasto(await colore(a), await sfondo(a)), `collegamento (${scheme})`).toBeGreaterThanOrEqual(4.5)
          expect(await a.evaluate((x) => getComputedStyle(x).textDecorationLine)).toContain('underline')
        }
        // Anello di focus raggiunto con la tastiera: spesso, e ≥ 3:1 sul fondo.
        await page.keyboard.press('Tab')
        const focus = page.locator(':focus')
        await expect(focus).toHaveCount(1)
        const anello = await focus.evaluate((x) => {
          const s = getComputedStyle(x)
          return { stile: s.outlineStyle, spessore: parseFloat(s.outlineWidth), colore: s.outlineColor }
        })
        expect(anello.stile).not.toBe('none')
        expect(anello.spessore).toBeGreaterThanOrEqual(2)
        expect(contrasto(anello.colore, fondo), `anello di focus (${scheme})`).toBeGreaterThanOrEqual(3)
      })
    }
  }

  test('l\'email di contatto dell\'informativa è un mailto: con l\'indirizzo di contact.ts', async ({ page }) => {
    await page.goto('/informativa')
    const mail = page.locator('a[href^="mailto:"]')
    expect(await mail.count()).toBeGreaterThan(0)
    for (const a of await mail.all()) {
      expect(await a.getAttribute('href')).toBe(`mailto:${CONTACT_EMAIL}`)
    }
  })

  test('collegamenti dell\'informativa verso l\'esterno: nuova scheda, noopener, mai noreferrer', async ({ page, baseURL }) => {
    for (const { path } of PAGINE) {
      await page.goto(path)
      const esterni = await page.locator('a[href^="http"]').evaluateAll((as) =>
        as.map((a) => ({ href: a.getAttribute('href')!, target: a.getAttribute('target'), rel: a.getAttribute('rel') ?? '' })),
      )
      for (const e of esterni) {
        expect(e.target, e.href).toBe('_blank')
        expect(e.rel, e.href).toContain('noopener')
        expect(e.rel, e.href).not.toContain('noreferrer')
        expect(e.href.startsWith('https://'), e.href).toBe(true)
        expect(new URL(e.href).origin).not.toBe(new URL(baseURL!).origin)
      }
      expect(await page.content()).not.toContain('noreferrer')
    }
  })
})

test.describe('percorsi e risposte delle pagine documento', () => {
  for (const { path, title, altra } of PAGINE) {
    test(`${path} e ${path}.html rispondono 200 con la pagina giusta, ${altra} dal collegamento incrociato`, async ({ request }) => {
      for (const p of [path, `${path}.html`]) {
        const r = await request.get(p)
        expect(r.status(), p).toBe(200)
        expect(r.headers()['content-type'], p).toContain('text/html')
        expect(await r.text(), p).toContain(`<title>${title}</title>`)
      }
      expect((await request.get(altra)).status()).toBe(200)
    })
  }

  test('un parametro nell\'indirizzo non viene mai riportato nella pagina', async ({ request }) => {
    const r = await request.get('/licenze?x=%3Cscript%3Ealert(1)%3C/script%3E&y="onload=alert(2)')
    expect(r.status()).toBe(200)
    const html = await r.text()
    expect(html).not.toContain('alert(1)')
    expect(html).not.toContain('alert(2)')
    expect(html).not.toMatch(/<script\b/i)
  })

  test('nessun segnaposto né resto della build nelle pagine servite', async ({ request }) => {
    for (const { path } of PAGINE) {
      const html = await (await request.get(path)).text()
      expect(html).not.toContain('%IRRADIA_')
      expect(html).not.toContain('irradia:licenses')
      expect(html).not.toMatch(/<script\b/i)
      expect(html).not.toContain('noreferrer')
    }
  })

  test('la pagina delle licenze elenca esattamente le librerie e i caratteri attesi', async ({ page }) => {
    await page.goto('/licenze')
    const titoli = await page.locator('main h2').allInnerTexts()
    const nomi = titoli.map((t) => t.replace(/\s+\d[\d.]*.*$/, '').trim())
    expect(nomi.slice().sort()).toEqual(
      [
        'leaflet',
        'react',
        'react-dom',
        'scheduler',
        'Vite (codice di supporto nel JS)',
        'Rolldown (codice di supporto nel JS)',
        'Carattere Figtree',
      ].sort(),
    )
  })
})

test.describe('piè di pagina dell\'app', () => {
  test('punto di riferimento contentinfo unico, fuori da main, con i collegamenti e il contatto', async ({ page, pvgis }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    const footer = page.getByRole('contentinfo')
    await expect(footer).toHaveCount(1)
    expect(await footer.evaluate((f) => f.closest('main'))).toBeNull()

    const privacy = footer.getByRole('link', { name: 'Informativa sulla privacy (si apre in una nuova scheda)', exact: true })
    const licenze = footer.getByRole('link', { name: 'Licenze (si apre in una nuova scheda)', exact: true })
    for (const [l, href] of [[privacy, '/informativa'], [licenze, '/licenze']] as const) {
      await expect(l).toHaveAttribute('href', href)
      await expect(l).toHaveAttribute('target', '_blank')
      expect(await l.getAttribute('rel')).toContain('noopener')
    }
    const mail = footer.locator('a[href^="mailto:"]')
    await expect(mail).toHaveCount(1)
    await expect(mail).toHaveAttribute('href', `mailto:${CONTACT_EMAIL}`)
    await expect(mail).toHaveText(CONTACT_EMAIL)
  })

  test('PVGIS: collegamento con nome accessibile che avvisa della nuova scheda; nessun noreferrer', async ({ page, pvgis }) => {
    await orologioFermo(page)
    await avvio(page, pvgis)
    const l = page.getByRole('link', { name: 'PVGIS (si apre in una nuova scheda)', exact: true })
    await expect(l).toHaveCount(1)
    await expect(l).toHaveText('PVGIS')
    await expect(l).toHaveAttribute('target', '_blank')
    expect(await l.getAttribute('rel')).toContain('noopener')
    await expect(l).toHaveAttribute('href', /^https:\/\/joint-research-centre\.ec\.europa\.eu\//)
    expect(await page.content()).not.toContain('noreferrer')
  })

  test('i collegamenti del piè di pagina si raggiungono con Tab (in ordine) e hanno l\'anello di focus', async ({ page, pvgis }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    const footer = page.getByRole('contentinfo')
    const mail = footer.locator('a[href^="mailto:"]')
    await mail.focus()
    const vuoti: string[] = []
    // Dall'ultimo collegamento indietro con Maiusc+Tab: tastiera = focus-visible.
    for (const nome of ['Licenze (si apre in una nuova scheda)', 'Informativa sulla privacy (si apre in una nuova scheda)']) {
      await page.keyboard.press('Shift+Tab')
      const l = footer.getByRole('link', { name: nome, exact: true })
      await expect(l).toBeFocused()
      const a = await l.evaluate((x) => {
        const s = getComputedStyle(x)
        return { stile: s.outlineStyle, w: parseFloat(s.outlineWidth), c: s.outlineColor }
      })
      if (a.stile === 'none' || a.w < 2) vuoti.push(nome)
      const bg = await sfondo(footer)
      expect(contrasto(a.c, bg), `anello su ${nome}`).toBeGreaterThanOrEqual(3)
    }
    expect(vuoti, 'collegamenti senza anello di focus').toEqual([])
    // Avanti con Tab (siamo sul primo collegamento): Licenze, poi l'email.
    await page.keyboard.press('Tab')
    await expect(footer.getByRole('link', { name: 'Licenze (si apre in una nuova scheda)', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(mail).toBeFocused()
  })
})

for (const scheme of SCHEMI) {
  test(`contrasto dei collegamenti e dei testi del piè di pagina e della nota delle fonti (${scheme})`, async ({ page, pvgis }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)

    /** Sfondi possibili: se l'elemento sta sul cielo i due estremi della sfumatura, altrimenti il fondo effettivo. */
    const fondi = async (el: Locator): Promise<string[]> =>
      el.evaluate((n) => {
        const rgb = (v: string): string => {
          const e = document.createElement('i')
          e.style.color = `var(${v})`
          document.body.appendChild(e)
          const c = getComputedStyle(e).color
          e.remove()
          return c
        }
        const opaco = (c: string) => !/rgba?\(.*,\s*0\)$/.test(c) && c !== 'transparent'
          for (let e: Element | null = n; e; e = e.parentElement) {
          const bg = getComputedStyle(e).backgroundColor
          if (opaco(bg)) return [bg]
          if (e.matches('.scene, main > header')) return [rgb('--sky-top'), rgb('--sky-bot')]
        }
        return [getComputedStyle(document.body).backgroundColor]
      })

    const voci: { nome: string; el: Locator }[] = [
      { nome: 'collegamento PVGIS (nota delle fonti)', el: page.getByRole('link', { name: 'PVGIS (si apre in una nuova scheda)' }) },
      { nome: 'nota delle fonti', el: page.locator('p.source') },
      { nome: 'collegamento Informativa', el: page.getByRole('contentinfo').getByRole('link', { name: /^Informativa/ }) },
      { nome: 'collegamento Licenze', el: page.getByRole('contentinfo').getByRole('link', { name: /^Licenze/ }) },
      { nome: 'collegamento email', el: page.getByRole('contentinfo').locator('a[href^="mailto:"]') },
      { nome: 'testo Privacy', el: page.getByRole('contentinfo').locator('p').first() },
      { nome: 'testo Avvertenza', el: page.getByRole('contentinfo').locator('p').nth(1) },
    ]
    const sotto: string[] = []
    for (const { nome, el } of voci) {
      await expect(el, nome).toHaveCount(1)
      const fg = await colore(el)
      for (const bg of await fondi(el)) {
        const c = contrasto(fg, bg)
        if (c < 4.5) sotto.push(`${nome}: ${c.toFixed(2)} < 4,5`)
      }
      const deco = await el.evaluate((x) => getComputedStyle(x).textDecorationLine)
      if (nome.startsWith('collegamento') && !deco.includes('underline')) sotto.push(`${nome}: non sottolineato`)
    }
    // Anello di focus (variabile --focus-ring) contro il fondo del piè di pagina: ≥ 3:1.
    const anello = await page.evaluate(() => {
      const e = document.createElement('i')
      e.style.color = 'var(--focus-ring)'
      document.body.appendChild(e)
      const c = getComputedStyle(e).color
      e.remove()
      return c
    })
    for (const bg of await fondi(page.getByRole('contentinfo'))) {
      const c = contrasto(anello, bg)
      if (c < 3) sotto.push(`anello di focus: ${c.toFixed(2)} < 3`)
    }
    expect(sotto).toEqual([])
  })
}

for (const width of [360, 390, 412]) {
  test(`${width} px: ultima riga del piè di pagina sopra la barra fissa, nessuno scorrimento orizzontale`, async ({ page, pvgis }) => {
    await page.setViewportSize({ width, height: 700 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const footer = page.getByRole('contentinfo')
    const ultima = footer.locator('.site-footer-links')
    await expect(ultima).toBeInViewport({ ratio: 1 })
    const barra = page.getByTestId('sticky-total')
    await expect(barra).toBeVisible()
    const b = (await barra.boundingBox())!
    const u = (await ultima.boundingBox())!
    expect(u.y + u.height, 'ultima riga sopra la barra').toBeLessThanOrEqual(b.y)
    // Tutto il piè di pagina sta nella larghezza dello schermo.
    const f = (await footer.boundingBox())!
    expect(f.x).toBeGreaterThanOrEqual(0)
    expect(f.x + f.width).toBeLessThanOrEqual(width)
    const m = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
    expect(m[0]).toBeLessThanOrEqual(m[1])
  })
}

// ---------------------------------------------------------------------------------------------
// Pagine documento nell'aspetto unico (#97): colori della palette condivisa, intestazione sul cielo
// (variante C), carattere Figtree. I contrasti si misurano sui colori calcolati dal browser.
// ---------------------------------------------------------------------------------------------

/** Variabile CSS di :root risolta in colore calcolato (`rgb(...)`). */
const variabile = (page: import('@playwright/test').Page, nome: string): Promise<string> =>
  page.evaluate((v) => {
    const e = document.createElement('i')
    e.style.color = `var(${v})`
    document.body.appendChild(e)
    const c = getComputedStyle(e).color
    e.remove()
    return c
  }, nome)

/**
 * Sfondi possibili di un elemento delle pagine documento. Regole contro i verdi falsi:
 * - nessun antenato (elemento compreso) può avere un `background-image`: sarebbe una sfumatura
 *   sconosciuta e il colore pieno sotto di essa non dice nulla;
 * - l'intestazione sta sul cielo (`body::before`): la sfumatura calcolata deve essere ESATTAMENTE
 *   `linear-gradient(180deg, --sky-top, --sky-bot)` e si restituiscono i DUE estremi;
 * - mai ripiegare sul colore del corpo: se non si trova uno sfondo pieno si fallisce.
 */
async function fondiDocumento(page: import('@playwright/test').Page, el: Locator): Promise<string[]> {
  const top = await variabile(page, '--sky-top')
  const bot = await variabile(page, '--sky-bot')
  return el.evaluate(
    (n, [t, b]) => {
      const opaco = (c: string) => !/rgba?\(.*,\s*0\)$/.test(c) && c !== 'transparent'
      const sulCielo = n.closest('body > header') !== null
      if (sulCielo) {
        const img = getComputedStyle(document.body, '::before').backgroundImage
        // Il browser omette `180deg` (è il valore predefinito): si accettano solo queste due forme.
        const atteso = `linear-gradient(${t}, ${b})`
        if (img !== atteso && img !== `linear-gradient(180deg, ${t}, ${b})`) throw new Error(`sfumatura del cielo inattesa: ${img} (attesa ${atteso})`)
        if (getComputedStyle(document.body, '::before').content === 'none') throw new Error('cielo assente')
        for (let e: Element | null = n; e && e !== document.body; e = e.parentElement) {
          if (getComputedStyle(e).backgroundImage !== 'none') throw new Error(`sfumatura su ${e.tagName}.${e.className}`)
          if (opaco(getComputedStyle(e).backgroundColor)) throw new Error(`sfondo pieno su ${e.tagName} che copre il cielo`)
        }
        return [t, b]
      }
      for (let e: Element | null = n; e; e = e.parentElement) {
        if (getComputedStyle(e).backgroundImage !== 'none') throw new Error(`sfumatura inattesa su ${e.tagName}.${e.className}`)
        const bg = getComputedStyle(e).backgroundColor
        if (opaco(bg)) return [bg]
      }
      throw new Error('nessuno sfondo pieno trovato')
    },
    [top, bot],
  )
}

const VARIABILI_PALETTE = ['--paper', '--sheet', '--ink', '--ink2', '--hair', '--link', '--sky-top', '--sky-bot', '--focus-ring', '--bar'] as const

test.describe('pagine documento: aspetto unico', () => {
  for (const { path } of PAGINE) {
    for (const scheme of SCHEMI) {
      test(`${path} (${scheme}): contrasti di titoli, testo, secondario, collegamenti, code, pre, .lead, .licence-id, piè di pagina`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme })
        for (const larghezza of [1280, 360]) {
          await page.setViewportSize({ width: larghezza, height: 800 })
          await page.goto(path)
          const sotto: string[] = []
          const selettori = [
            'h1', 'h2', 'h3', '.updated', 'main p', 'main li', '.lead', '.lead strong', '.licence-id', 'pre', 'code',
            'body > footer p', 'body > footer a', 'main a',
          ]
          let visti = 0
          for (const sel of selettori) {
            for (const el of await page.locator(sel).all()) {
              visti++
              const fg = await colore(el)
              for (const bg of await fondiDocumento(page, el)) {
                const c = contrasto(fg, bg)
                if (c < 4.5) sotto.push(`${sel} (${larghezza}px): ${c.toFixed(2)} < 4,5`)
              }
            }
          }
          expect(visti).toBeGreaterThan(5)
          // Il testo secondario sul cielo è il caso più stretto (4,57:1 nel tema scuro): deve esistere in /informativa.
          if (path === '/informativa') {
            const upd = page.locator('.updated')
            await expect(upd).toHaveCount(1)
            expect((await fondiDocumento(page, upd)).length).toBe(2)
          }
          expect(sotto).toEqual([])
          // Strutture non testuali (WCAG 1.4.11): filetto a sinistra di .lead e anello di focus ≥ 3:1.
          // Il --hair dei bordi dei riquadri e del piè di pagina è decorativo (come nell'app) e non si misura.
          const lead = page.locator('.lead').first()
          const [bordo, fondo] = await lead.evaluate((x) => [getComputedStyle(x).borderLeftColor, getComputedStyle(document.body).backgroundColor])
          expect(contrasto(bordo, fondo), `filetto del riquadro (${scheme})`).toBeGreaterThanOrEqual(3)
          await page.keyboard.press('Tab')
          const anello = await page.locator(':focus').evaluate((x) => getComputedStyle(x).outlineColor)
          for (const bg of await fondiDocumento(page, page.locator(':focus'))) {
            expect(contrasto(anello, bg), `anello di focus (${scheme}, ${larghezza}px)`).toBeGreaterThanOrEqual(3)
          }
        }
      })

      test(`${path} (${scheme}): variabili della palette uguali a quelle dell'app`, async ({ page, pvgis }) => {
        await page.emulateMedia({ colorScheme: scheme })
        await orologioFermo(page)
        await avvio(page, pvgis)
        const app: string[] = []
        for (const v of VARIABILI_PALETTE) app.push(await variabile(page, v))
        await page.goto(path)
        const doc: string[] = []
        for (const v of VARIABILI_PALETTE) doc.push(await variabile(page, v))
        expect(doc).toEqual(app)
        // Il tema è davvero quello richiesto (nessun valore vuoto o rimasto di un altro tema).
        expect(new Set(doc).size).toBeGreaterThan(5)
        const ink = await variabile(page, '--ink')
        expect(contrasto(ink, await variabile(page, '--paper'))).toBeGreaterThan(10)
      })

      test(`${path} (${scheme}): a 320 px nessuno scorrimento orizzontale e un solo main e h1`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme })
        await page.setViewportSize({ width: 320, height: 640 })
        await page.goto(path)
        await expect(page.getByRole('main')).toHaveCount(1)
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
        const m = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
        expect(m[0]).toBeLessThanOrEqual(m[1])
      })
    }

    test(`${path}: alto contrasto forzato senza cielo, stampa su carta bianca con testo nero`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active' })
      await page.goto(path)
      const forzato = await page.evaluate(() => {
        const b = getComputedStyle(document.body, '::before')
        return { display: b.display, img: b.backgroundImage }
      })
      expect(forzato.display === 'none' || forzato.img === 'none').toBe(true)
      await page.emulateMedia({ forcedColors: 'none', media: 'print', colorScheme: 'dark' })
      const stampa = await page.evaluate(() => {
        const b = getComputedStyle(document.body, '::before')
        return {
          sfondo: getComputedStyle(document.body).backgroundColor,
          testo: getComputedStyle(document.body).color,
          cielo: b.display === 'none' || b.backgroundImage === 'none',
          h1: getComputedStyle(document.querySelector('h1')!).color,
        }
      })
      expect(stampa.sfondo).toBe('rgb(255, 255, 255)')
      expect(stampa.testo).toBe('rgb(0, 0, 0)')
      expect(stampa.cielo).toBe(true)
      expect(contrasto(stampa.h1, stampa.sfondo)).toBeGreaterThanOrEqual(7)
    })
  }

  test('il cercatore dello sfondo fallisce su una sfumatura qualunque (no verde falso)', async ({ page }) => {
    await page.goto('/informativa')
    // Una sfumatura diversa sul cielo.
    await page.addStyleTag({ content: 'body::before { background: linear-gradient(180deg, #000, #fff) !important; }' })
    await expect(fondiDocumento(page, page.locator('.updated'))).rejects.toThrow(/sfumatura del cielo inattesa/)
    // Una sfumatura sull'elemento di una pagina qualunque.
    await page.goto('/licenze')
    await page.addStyleTag({ content: 'main { background-image: linear-gradient(#000, #fff); }' })
    await expect(fondiDocumento(page, page.locator('main h2').first())).rejects.toThrow(/sfumatura inattesa/)
  })
})
