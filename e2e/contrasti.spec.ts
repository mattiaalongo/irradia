import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { DEBOUNCE_MS, MILANO, avvio, contrasto, impostaPosizione, orologioFermo } from './helpers'

// Contrasti dell'unico aspetto («Giornata di sole», #94), chiaro e scuro, sui colori REALI calcolati dal
// browser. La scena ha una SFUMATURA (cielo, `main::before`): ogni elemento che sta sul cielo è misurato
// contro ENTRAMBI gli estremi (--sky-top e --sky-bot) e vale il peggiore. Soglie: testi ≥ 4,5:1 (WCAG 1.4.3);
// parti grafiche, cornice «non aggiornato», anello di focus ≥ 3:1 (1.4.11). In più, i valori minimi
// dichiarati in CLAUDE.md (testo secondario 5,09 chiaro / 4,57 scuro; arco vuoto dei comandi 3,77 / 3,39;
// barre 5,61 / 8,32; anello di focus ≥ 8,82): se un colore peggiora, la prova fallisce anche sopra 4,5 o 3.
// NB: la prova «ogni testo ≥ 4,5» di aspetto-nuovo.spec.ts (`testiDebili`) è stata tolta: risaliva agli
// antenati con `backgroundColor` e non vedeva il cielo (pseudo-elemento), quindi misurava il fondo sbagliato.

/** `fg2`: secondo colore dello stesso elemento (cursore = riempimento + bordo): basta che UNO dei due si stacchi dal fondo. */
interface Voce { nome: string; fg: string; fg2?: string; bgs: string[]; soglia: number }

/** Misure fatte nella pagina: colore calcolato del primo piano e fondi possibili (uno, o i due estremi del cielo). */
async function misura(page: Page, conStale: boolean): Promise<Voce[]> {
  return page.evaluate((conStale) => {
    const rgb = (v: string): string => {
      const e = document.createElement('i')
      e.style.color = `var(${v})`
      document.body.appendChild(e)
      const c = getComputedStyle(e).color
      e.remove()
      return c
    }
    const cielo = [rgb('--sky-top'), rgb('--sky-bot')]
    const opaco = (c: string) => !/rgba?\(.*,\s*0\)$/.test(c) && c !== 'transparent'
    /** Fondi possibili dietro un elemento: primo antenato con colore pieno; se manca e sta sul cielo, i due estremi. */
    const fondi = (el: Element): string[] => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        if (e instanceof SVGElement && e.tagName === 'svg') continue
        if (e === document.documentElement) break
        const bg = getComputedStyle(e).backgroundColor
        if (opaco(bg)) return [bg]
        if (e.tagName === 'MAIN' || e === document.body) break
        if (e.matches('.scene, main > header')) return cielo
      }
      return [getComputedStyle(document.body).backgroundColor]
    }
    const out: { nome: string; fg: string; fg2?: string; bgs: string[]; soglia: number }[] = []
    const nome = (el: Element, extra = '') => `${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').split(' ')[0]} ${extra}`.trim()

    // Testi
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('.leaflet-container')) continue
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim() !== '')) continue
      if (el.getClientRects().length === 0 && !(el instanceof SVGElement)) continue
      const s = getComputedStyle(el)
      if (s.visibility === 'hidden' || s.display === 'none' || s.opacity === '0') continue
      if (el.closest('details:not([open])') && !el.closest('summary')) continue
      if (el instanceof SVGElement && s.display === 'none') continue
      const fg = el instanceof SVGElement ? s.fill : s.color
      out.push({ nome: `testo ${nome(el, `"${el.textContent!.trim().slice(0, 24)}"`)}`, fg, bgs: fondi(el), soglia: 4.5 })
    }

    // Parti grafiche: [selettore, proprietà, etichetta]
    const grafiche: [string, 'stroke' | 'fill' | 'borderTopColor', string][] = [
      ['.dial-arc', 'stroke', 'arco vuoto dei comandi'],
      ['.dial-ticks', 'stroke', 'tacche dei comandi'],
      ['.dial-sweep', 'stroke', 'arco pieno (inclinazione)'],
      ['.dial-needle', 'stroke', 'ago'],
      ['.scene-dials .num', 'borderTopColor', 'bordo dei campi (sul cielo)'],
      ['.params .num', 'borderTopColor', 'bordo dei campi (sul fondo)'],
      ['.chart-bar-fill', 'fill', 'barre del grafico'],
    ]
    for (const [sel, prop, etichetta] of grafiche) {
      const els = [...document.querySelectorAll(sel)]
      for (const el of els.slice(0, 2)) {
        const s = getComputedStyle(el)
        const fg = s[prop]
        if (!fg || fg === 'none') continue
        // Il cursore giallo e gli archi nel cielo: fondo = cielo; l'ago è disegnato su fondo = antenato.
        out.push({ nome: `grafica ${etichetta}`, fg, bgs: fondi(el), soglia: 3 })
      }
    }
    // Cursore dei comandi: riempimento o bordo, basta che uno si stacchi dal fondo.
    for (const el of [...document.querySelectorAll('.dial-handle')].slice(0, 2)) {
      const st = getComputedStyle(el)
      out.push({ nome: 'grafica cursore dei comandi (riempimento o bordo)', fg: st.fill, fg2: st.stroke, bgs: fondi(el), soglia: 3 })
    }
    // Anello di focus: colore della variabile, sul cielo e sul fondo pagina.
    out.push({ nome: 'anello di focus sul fondo pagina', fg: rgb('--focus-ring'), bgs: [getComputedStyle(document.body).backgroundColor], soglia: 3 })
    out.push({ nome: 'anello di focus sul cielo', fg: rgb('--focus-ring'), bgs: cielo, soglia: 3 })
    // Interruttore del tema (#96): bordo del comando contro entrambi gli estremi del cielo; icona scelta sul
    // suo segmento pieno e icona non scelta sul fondo del comando (parti grafiche, ≥ 3:1).
    {
      const comando = document.querySelector('.theme-options')
      if (comando) out.push({ nome: 'grafica interruttore del tema: bordo del comando (sul cielo)', fg: getComputedStyle(comando).borderTopColor, bgs: cielo, soglia: 3 })
      for (const input of document.querySelectorAll<HTMLInputElement>('.theme-option input')) {
        const seg = input.closest('.theme-option')!
        out.push({ nome: `grafica interruttore del tema: icona ${input.checked ? 'scelta' : 'non scelta'}`, fg: getComputedStyle(seg).color, bgs: fondi(seg), soglia: 3 })
      }
    }
    // Cursori degli slider (pseudo-elementi: non leggibili dal browser, si usano le variabili).
    {
      out.push({ nome: 'slider: cursore (giallo-sole o bordo) vs fondo', fg: rgb('--signal'), fg2: rgb('--thumb-edge'), bgs: [getComputedStyle(document.body).backgroundColor], soglia: 3 })
      out.push({ nome: 'slider: parte vuota vs fondo', fg: rgb('--track'), bgs: [getComputedStyle(document.body).backgroundColor], soglia: 3 })
      out.push({ nome: 'slider: parte piena vs fondo', fg: rgb('--bar'), bgs: [getComputedStyle(document.body).backgroundColor], soglia: 3 })
    }
    // Cornice «Valori della posizione precedente» (#42)
    if (conStale) {
      for (const el of document.querySelectorAll('.stale-results.is-stale')) {
        out.push({ nome: `cornice #42 (${el.closest('.scene') ? 'sul cielo' : 'sul fondo'})`, fg: getComputedStyle(el).borderTopColor, bgs: fondi(el), soglia: 3 })
      }
    }
    return out
  }, conStale)
}

/** Contrasto peggiore di una voce contro tutti i suoi fondi. */
const peggiore = (v: Voce) =>
  Math.min(...v.bgs.map((bg) => Math.max(contrasto(v.fg, bg), v.fg2 ? contrasto(v.fg2, bg) : 0)))

/** Valori minimi dichiarati in CLAUDE.md (chiaro, scuro), con 0,01 di tolleranza sull'arrotondamento. */
const TOLLERANZA = 0.01
const MINIMI: { nome: string; chiaro: number; scuro: number; tipo: 'prefisso' | 'tuttiITesti' }[] = [
  { nome: 'testo (secondario: il peggiore di tutti i testi)', chiaro: 5.09, scuro: 4.57, tipo: 'tuttiITesti' },
  { nome: 'grafica arco vuoto dei comandi', chiaro: 3.77, scuro: 3.39, tipo: 'prefisso' },
  { nome: 'grafica barre del grafico', chiaro: 5.61, scuro: 8.32, tipo: 'prefisso' },
  { nome: 'anello di focus sul cielo', chiaro: 8.82, scuro: 8.82, tipo: 'prefisso' },
  { nome: 'anello di focus sul fondo pagina', chiaro: 8.82, scuro: 8.82, tipo: 'prefisso' },
]

/** Peggiore contrasto per ogni nome distinto (i testi senza il contenuto tra virgolette). */
function perNome(voci: Voce[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const v of voci) {
    const n = v.nome.replace(/ "[^"]*"$/, '')
    m.set(n, Math.min(m.get(n) ?? 99, peggiore(v)))
  }
  return m
}

function sottoMinimi(voci: Voce[], tema: 'chiaro' | 'scuro'): string[] {
  const out: string[] = []
  for (const min of MINIMI) {
    const soglia = min[tema] - TOLLERANZA
    const trovati =
      min.tipo === 'tuttiITesti'
        ? voci.filter((v) => v.nome.startsWith('testo '))
        : voci.filter((v) => v.nome.startsWith(min.nome))
    if (trovati.length === 0) {
      out.push(`${min.nome}: nessuna misura (selettore cambiato?)`)
      continue
    }
    const p = Math.min(...trovati.map(peggiore))
    if (p < soglia) out.push(`${min.nome}: ${p.toFixed(2)} < ${min[tema]} (${tema})`)
  }
  return out
}

/** Ricava il tema delle prove: stesso nome usato da `emulateMedia`. */
const NOME_TEMA = { light: 'chiaro', dark: 'scuro' } as const

for (const colorScheme of ['light', 'dark'] as const) {
  test(`contrasti normale: tema ${colorScheme} (fondo peggiore della sfumatura)`, async ({ page, pvgis }) => {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.getByText('Come è calcolata la stima').click()
    await page.getByText('Tabella dei valori mensili').click()
    const voci = await misura(page, false)
    const sotto = voci.filter((v) => peggiore(v) < v.soglia).map((v) => `${v.nome}: ${peggiore(v).toFixed(2)} < ${v.soglia}`)
    console.log(`# normale ${colorScheme}\n` + [...perNome(voci)].map(([n, c]) => `${n}\t${c.toFixed(2)}`).join('\n'))
    expect(sotto).toEqual([])
    expect(sottoMinimi(voci, NOME_TEMA[colorScheme])).toEqual([])
  })

  test(`contrasti con risultati non aggiornati: tema ${colorScheme}`, async ({ page, pvgis }) => {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await impostaPosizione(page, MILANO.lat, MILANO.lon)
    await expect(page.getByText('Valori della posizione precedente')).toHaveCount(2)
    const voci = await misura(page, true)
    const cornici = voci.filter((v) => v.nome.startsWith('cornice #42'))
    expect(cornici.map((v) => v.nome).sort()).toEqual(['cornice #42 (sul cielo)', 'cornice #42 (sul fondo)'])
    const stale = voci.filter((v) => v.nome.startsWith('cornice #42') || /Valori della posizione|6\.498|kWh/.test(v.nome))
    expect(stale.length).toBeGreaterThan(2)
    const sotto = voci.filter((v) => peggiore(v) < v.soglia).map((v) => `${v.nome}: ${peggiore(v).toFixed(2)} < ${v.soglia}`)
    console.log(`# non aggiornato ${colorScheme}\n` + stale.map((v) => `${v.nome}\t${peggiore(v).toFixed(2)}`).join('\n'))
    expect(sotto).toEqual([])
    expect(sottoMinimi(voci, NOME_TEMA[colorScheme])).toEqual([])
  })

  test(`contrasti con errore di PVGIS (messaggio e «Riprova» sulla scena): tema ${colorScheme}`, async ({ page, pvgis, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource/)
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    pvgis.gatewayError(502)
    await impostaPosizione(page, MILANO.lat, MILANO.lon)
    await page.clock.runFor(DEBOUNCE_MS)
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Riprova', exact: true })).toBeVisible()
    const voci = await misura(page, true)
    const err = voci.filter((v) => /status|reload-button/.test(v.nome))
    expect(err.length).toBeGreaterThan(1)
    console.log(`# errore ${colorScheme}\n` + err.map((v) => `${v.nome}\t${peggiore(v).toFixed(2)}`).join('\n'))
    expect(voci.filter((v) => peggiore(v) < v.soglia).map((v) => `${v.nome}: ${peggiore(v).toFixed(2)}`)).toEqual([])
    expect(sottoMinimi(voci, NOME_TEMA[colorScheme])).toEqual([])
  })
}

// ---------------------------------------------------------------------------------------------
// #96: tema FORZATO con l'interruttore contro il sistema opposto. Stesse soglie e stessi minimi del tema
// naturale (i colori calcolati sono identici: lo prova e2e/tema.spec.ts); qui si misura la pagina vera.
// ---------------------------------------------------------------------------------------------
for (const [sistema, forzato] of [['light', 'dark'], ['dark', 'light']] as const) {
  const nomeRadio = forzato === 'dark' ? 'Scuro' : 'Chiaro'
  const etichetta = `tema ${forzato} forzato su sistema ${sistema}`

  test(`contrasti normale: ${etichetta}`, async ({ page, pvgis }) => {
    await page.emulateMedia({ colorScheme: sistema })
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.getByRole('radio', { name: nomeRadio, exact: true }).click()
    await page.getByText('Come è calcolata la stima').click()
    await page.getByText('Tabella dei valori mensili').click()
    const voci = await misura(page, false)
    expect(voci.filter((v) => v.nome.startsWith('grafica interruttore del tema')).map((v) => v.nome).sort()).toEqual([
      'grafica interruttore del tema: bordo del comando (sul cielo)',
      'grafica interruttore del tema: icona non scelta',
      'grafica interruttore del tema: icona scelta',
    ])
    const sotto = voci.filter((v) => peggiore(v) < v.soglia).map((v) => `${v.nome}: ${peggiore(v).toFixed(2)} < ${v.soglia}`)
    console.log(`# forzato ${etichetta}\n` + [...perNome(voci)].map(([n, c]) => `${n}\t${c.toFixed(2)}`).join('\n'))
    expect(sotto).toEqual([])
    expect(sottoMinimi(voci, NOME_TEMA[forzato])).toEqual([])
  })

  test(`contrasti con risultati non aggiornati: ${etichetta}`, async ({ page, pvgis }) => {
    await page.emulateMedia({ colorScheme: sistema })
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.getByRole('radio', { name: nomeRadio, exact: true }).click()
    await impostaPosizione(page, MILANO.lat, MILANO.lon)
    await expect(page.getByText('Valori della posizione precedente')).toHaveCount(2)
    const voci = await misura(page, true)
    expect(voci.filter((v) => v.nome.startsWith('cornice #42'))).toHaveLength(2)
    expect(voci.filter((v) => peggiore(v) < v.soglia).map((v) => `${v.nome}: ${peggiore(v).toFixed(2)}`)).toEqual([])
    expect(sottoMinimi(voci, NOME_TEMA[forzato])).toEqual([])
  })

  test(`contrasti con errore di PVGIS: ${etichetta}`, async ({ page, pvgis, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource/)
    await page.emulateMedia({ colorScheme: sistema })
    await page.setViewportSize({ width: 1280, height: 900 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.getByRole('radio', { name: nomeRadio, exact: true }).click()
    pvgis.gatewayError(502)
    await impostaPosizione(page, MILANO.lat, MILANO.lon)
    await page.clock.runFor(DEBOUNCE_MS)
    await expect(page.getByRole('alert')).toBeVisible()
    const voci = await misura(page, true)
    expect(voci.filter((v) => /status|reload-button/.test(v.nome)).length).toBeGreaterThan(1)
    expect(voci.filter((v) => peggiore(v) < v.soglia).map((v) => `${v.nome}: ${peggiore(v).toFixed(2)}`)).toEqual([])
    expect(sottoMinimi(voci, NOME_TEMA[forzato])).toEqual([])
  })

  test(`contrasti sul telefono (390 px, barra fissa): ${etichetta}`, async ({ page, pvgis }) => {
    await page.emulateMedia({ colorScheme: sistema })
    await page.setViewportSize({ width: 390, height: 844 })
    await orologioFermo(page)
    await avvio(page, pvgis)
    await page.getByRole('radio', { name: nomeRadio, exact: true }).click()
    const voci = await misura(page, false)
    expect(voci.filter((v) => peggiore(v) < v.soglia).map((v) => `${v.nome}: ${peggiore(v).toFixed(2)}`)).toEqual([])
    expect(voci.some((v) => v.nome.startsWith('grafica interruttore del tema'))).toBe(true)
  })
}
