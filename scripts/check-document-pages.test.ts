import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { checkDist, checkLicencePage, checkPlaceholders, checkStaticPage, productionPackages } from './check-document-pages.ts'

const lock = JSON.stringify({
  lockfileVersion: 3,
  packages: {
    '': { name: 'irradia' },
    'node_modules/react': { version: '19.3.1' },
    'node_modules/vite': { version: '8.3.8', dev: true },
    'node_modules/a/node_modules/scheduler': { version: '0.28.0' },
  },
})

const goodLicences =
  '<h2>react 19.3.1</h2><h2>scheduler 0.28.0</h2><h2>Vite (x) 8.3.8</h2><h2>Rolldown (x) 1.2.19</h2><pre>SIL OPEN FONT LICENSE</pre>'

describe('productionPackages', () => {
  it('esclude radice e dipendenze di sviluppo; nome dopo l\'ultimo node_modules/', () => {
    expect(productionPackages(lock)).toEqual([
      { name: 'react', version: '19.3.1' },
      { name: 'scheduler', version: '0.28.0' },
    ])
  })

  it('rifiuta un lock senza "packages"', () => {
    expect(() => productionPackages('{"lockfileVersion":1}')).toThrow(/packages/)
  })
})

describe('checkStaticPage', () => {
  it('accetta una pagina con solo CSS', () => {
    expect(checkStaticPage('p.html', '<link rel="stylesheet" href="/assets/d.css">')).toEqual([])
  })

  it('segnala script e modulepreload, in qualsiasi maiuscola', () => {
    expect(checkStaticPage('p.html', '<SCRIPT src="/a.js"></SCRIPT>')).toHaveLength(1)
    expect(checkStaticPage('p.html', '<link rel="modulepreload" href="/a.js">')).toHaveLength(1)
  })
})

describe('checkLicencePage', () => {
  const packages = productionPackages(lock)

  it('accetta una pagina completa', () => {
    expect(checkLicencePage(goodLicences, packages)).toEqual([])
  })

  it('segnala versione diversa, OFL, Vite o Rolldown mancanti e segnaposto rimasto', () => {
    const html = '<h2>react 19.3.0</h2><h2>scheduler 0.28.0</h2><!-- irradia:licenses -->'
    const problems = checkLicencePage(html, packages)
    expect(problems.join('\n')).toMatch(/react 19\.3\.1/)
    expect(problems.join('\n')).toMatch(/SIL OPEN FONT LICENSE/)
    expect(problems.join('\n')).toMatch(/Vite/)
    expect(problems.join('\n')).toMatch(/Rolldown/)
    expect(problems.join('\n')).toMatch(/segnaposto/)
  })
})

describe('checkPlaceholders', () => {
  it('segnala un %IRRADIA_ rimasto', () => {
    expect(checkPlaceholders('i.html', '%IRRADIA_EMAIL%')).toHaveLength(1)
    expect(checkPlaceholders('i.html', 'ok')).toEqual([])
  })
})

describe('checkDist', () => {
  let dir = ''
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  function makeDist(files: Record<string, string>): string {
    dir = mkdtempSync(join(tmpdir(), 'irradia-dist-'))
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(join(dir, name, '..'), { recursive: true })
      writeFileSync(join(dir, name), content)
    }
    return dir
  }

  it('accetta una dist corretta', () => {
    const d = makeDist({ 'index.html': '<script type="module" src="/a.js"></script>', 'informativa.html': '<p>ok</p>', 'licenze.html': goodLicences })
    expect(checkDist(d, lock)).toEqual([])
  })

  it('segnala pagine mancanti', () => {
    const d = makeDist({ 'index.html': '' })
    expect(checkDist(d, lock).join('\n')).toMatch(/Manca .*informativa\.html[\s\S]*Manca .*licenze\.html/)
  })

  it('segnala .vite/, segnaposto in qualsiasi pagina e script nelle pagine documento', () => {
    const d = makeDist({
      'index.html': '%IRRADIA_CONTROLLER%',
      'informativa.html': '<script>x</script>',
      'licenze.html': goodLicences,
      '.vite/licenses.json': '[]',
    })
    const problems = checkDist(d, lock).join('\n')
    expect(problems).toMatch(/index\.html contiene ancora un segnaposto/)
    expect(problems).toMatch(/informativa\.html contiene uno <script>/)
    expect(problems).toMatch(/\.vite/)
  })
})
