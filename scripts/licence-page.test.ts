import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import {
  ALLOWED_LICENCES,
  FONT_SOURCES,
  LICENCE_PLACEHOLDER,
  LicencePageError,
  checkEntry,
  escapeHtml,
  fillLicencePage,
  fontsInBundle,
  parseLicenceJson,
  renderLicences,
  viteCoreLicence,
  type LicenceEntry,
} from './licence-page.ts'
import { productionPackages } from './check-document-pages.ts'

const root = new URL('../', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root), 'utf8')

const mit: LicenceEntry = { name: 'pkg', version: '1.0.0', identifier: 'MIT', text: 'MIT License\n\nCopyright (c) Autori' }

describe('escapeHtml', () => {
  it('protegge i cinque caratteri speciali', () => {
    expect(escapeHtml(`& < > " '`)).toBe('&amp; &lt; &gt; &quot; &#39;')
  })

  it('protegge & per primo (nessuna doppia protezione sbagliata)', () => {
    expect(escapeHtml('&lt;')).toBe('&amp;lt;')
  })
})

describe('renderLicences', () => {
  it('uno <script> nel testo di una licenza resta testo', () => {
    const html = renderLicences({
      packages: [{ ...mit, name: 'evil<script>', text: '<script>alert(1)</script>' }],
      toolRuntime: [],
      fonts: [],
    })
    expect(html).not.toMatch(/<script/i)
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('<h2>evil&lt;script&gt; 1.0.0</h2>')
  })

  it('scrive nome, versione, identificatore e testo in <pre>', () => {
    const html = renderLicences({ packages: [mit], toolRuntime: [], fonts: [] })
    expect(html).toContain('<h2>pkg 1.0.0</h2>')
    expect(html).toContain('Licenza: MIT')
    expect(html).toContain('<pre>MIT License\n\nCopyright (c) Autori</pre>')
  })

  it('aggiunge codice di supporto e caratteri dopo i pacchetti', () => {
    const html = renderLicences({
      packages: [mit],
      toolRuntime: [{ ...mit, name: 'Vite (codice di supporto nel JS)' }],
      fonts: [{ family: 'Barlow', files: [], identifier: 'OFL-1.1', text: 'SIL OPEN FONT LICENSE' }],
    })
    expect(html.indexOf('pkg 1.0.0')).toBeLessThan(html.indexOf('Vite'))
    expect(html.indexOf('Vite')).toBeLessThan(html.indexOf('Carattere Barlow'))
  })

  it('rifiuta una licenza non ammessa', () => {
    expect(() => renderLicences({ packages: [{ ...mit, identifier: 'GPL-3.0-only' }], toolRuntime: [], fonts: [] })).toThrow(
      /GPL-3\.0-only.*non ammessa/,
    )
  })

  it('rifiuta anche il codice di supporto con una licenza non ammessa', () => {
    expect(() =>
      renderLicences({ packages: [mit], toolRuntime: [{ ...mit, identifier: 'LGPL-3.0-or-later' }], fonts: [] }),
    ).toThrow(LicencePageError)
  })

  it('rifiuta un pacchetto senza testo o con testo vuoto', () => {
    expect(() => renderLicences({ packages: [{ ...mit, text: undefined }], toolRuntime: [], fonts: [] })).toThrow(/manca il testo/)
    expect(() => renderLicences({ packages: [{ ...mit, text: '  \n ' }], toolRuntime: [], fonts: [] })).toThrow(/manca il testo/)
  })

  it('rifiuta un carattere con testo vuoto', () => {
    expect(() =>
      renderLicences({ packages: [mit], toolRuntime: [], fonts: [{ family: 'X', files: [], identifier: 'OFL-1.1', text: '' }] }),
    ).toThrow(/X: manca il testo/)
  })

  it('rifiuta un elenco di pacchetti vuoto', () => {
    expect(() => renderLicences({ packages: [], toolRuntime: [], fonts: [] })).toThrow(/nessun pacchetto/)
  })
})

describe('checkEntry', () => {
  it('rifiuta un identificatore mancante', () => {
    expect(() => checkEntry({ ...mit, identifier: undefined })).toThrow(/mancante/)
  })

  it('rifiuta espressioni SPDX composte (vanno valutate a mano)', () => {
    expect(() => checkEntry({ ...mit, identifier: '(MIT OR GPL-3.0)' })).toThrow(/non ammessa/)
  })

  it('ammette solo MIT, BSD-2-Clause e ISC', () => {
    expect([...ALLOWED_LICENCES].sort()).toEqual(['BSD-2-Clause', 'ISC', 'MIT'])
    for (const identifier of ALLOWED_LICENCES) expect(() => checkEntry({ ...mit, identifier })).not.toThrow()
  })
})

describe('parseLicenceJson', () => {
  it('legge il formato di Vite', () => {
    expect(parseLicenceJson(JSON.stringify([mit, { name: 'b', version: '2.0.0' }]))).toEqual([
      mit,
      { name: 'b', version: '2.0.0', identifier: undefined, text: undefined },
    ])
  })

  it('rifiuta un formato diverso', () => {
    expect(() => parseLicenceJson('# Licenses')).toThrow(/non è JSON/)
    expect(() => parseLicenceJson('{}')).toThrow(/non è un elenco/)
    expect(() => parseLicenceJson('[{"name":"a"}]')).toThrow(/senza nome o versione/)
    expect(() => parseLicenceJson('[{"name":"a","version":"1","text":3}]')).toThrow(/testo non valido/)
  })
})

describe('fontsInBundle', () => {
  it('restituisce le famiglie emesse, nell\'ordine della tabella', () => {
    expect(fontsInBundle(['figtree-latin-wght-normal.woff2', 'barlow-latin-400-normal.woff2'], FONT_SOURCES)).toEqual([
      'Barlow',
      'Figtree',
    ])
  })

  it('rifiuta un carattere sconosciuto', () => {
    expect(() => fontsInBundle(['inter-latin-400-normal.woff2'], FONT_SOURCES)).toThrow(/inter-latin-400-normal\.woff2.*senza|non ha una licenza/)
  })

  it('rifiuta un nome con impronta (se Rolldown non desse il nome originale)', () => {
    expect(() => fontsInBundle(['barlow-latin-400-normal-qiz4-Cze.woff2'], FONT_SOURCES)).toThrow(LicencePageError)
  })
})

describe('fillLicencePage', () => {
  it('sostituisce il segnaposto', () => {
    expect(fillLicencePage(`<main>${LICENCE_PLACEHOLDER}</main>`, '<p>x</p>')).toBe('<main><p>x</p></main>')
  })

  it('non interpreta $& e simili nel testo inserito', () => {
    expect(fillLicencePage(LICENCE_PLACEHOLDER, '$& $1 $$')).toBe('$& $1 $$')
  })

  it('rifiuta una pagina senza segnaposto o con due segnaposto', () => {
    expect(() => fillLicencePage('<main></main>', 'x')).toThrow(/manca il segnaposto/)
    expect(() => fillLicencePage(LICENCE_PLACEHOLDER + LICENCE_PLACEHOLDER, 'x')).toThrow(/più di una volta/)
  })
})

describe('viteCoreLicence', () => {
  it('prende solo la prima sezione', () => {
    const md = '# Vite core license\nVite is MIT:\n\nMIT License\n\n# Licenses of bundled dependencies\nAltro'
    expect(viteCoreLicence(md)).toBe('Vite is MIT:\n\nMIT License')
  })

  it('rifiuta un formato cambiato', () => {
    expect(() => viteCoreLicence('MIT License')).toThrow(/formato/)
  })
})

describe('repository vero', () => {
  it('i pacchetti di produzione del lock sono esattamente leaflet, react, react-dom, scheduler', () => {
    const names = productionPackages(read('package-lock.json')).map((p) => p.name)
    // Se questo test fallisce è entrata (o uscita) una dipendenza di produzione: prima di
    // aggiornare l'elenco valuta la sua licenza con l'agente `compliance` (deve essere tra quelle
    // ammesse in scripts/licence-page.ts, altrimenti decide il PO), controlla che compaia nella
    // pagina delle licenze (npm run build && npm run check:pages) e aggiorna THIRD_PARTY_NOTICES.md
    // e CLAUDE.md («npm ls --omit=dev»).
    expect(names, 'Dipendenze di produzione cambiate: valuta licenza e pagina delle licenze prima di aggiornare questo elenco.').toEqual([
      'leaflet',
      'react',
      'react-dom',
      'scheduler',
    ])
  })

  it('ogni carattere in src/assets/fonts/ ha una licenza nella tabella, e viceversa', () => {
    const onDisk = readdirSync(new URL('src/assets/fonts/', root)).filter((f) => f.endsWith('.woff2')).sort()
    expect(FONT_SOURCES.flatMap((s) => s.files).sort()).toEqual(onDisk)
  })

  it('i file di licenza dei caratteri esistono e sono la OFL 1.1', () => {
    for (const s of FONT_SOURCES) {
      const text = read(s.licenceFile)
      expect(text, s.licenceFile).toContain('SIL OPEN FONT LICENSE Version 1.1')
    }
  })

  it('la licenza di Vite installata si estrae e quella di Rolldown esiste', () => {
    expect(viteCoreLicence(read('node_modules/vite/LICENSE.md'))).toMatch(/^Vite is released under the MIT license/)
    expect(read('node_modules/rolldown/LICENSE')).toMatch(/^MIT License/)
  })
})
