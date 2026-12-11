import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import AnnualTotal, { ANNUAL_NOTE } from './AnnualTotal'

const html = renderToStaticMarkup(
  <AnnualTotal annualKwh={6498} power={{ totalWp: 4300, panelCount: 10, panelPowerWp: 430, source: 'panels' }} />,
)
const htmlTotalOnly = renderToStaticMarkup(<AnnualTotal annualKwh={6498} power={{ totalWp: 6000, panelCount: 10, panelPowerWp: 430, source: 'total' }} />)

describe('AnnualTotal', () => {
  it('riepilogo con i pannelli solo se il totale viene da numero × potenza', () => {
    expect(html.replace(/<!-- -->/g, '')).toContain('Impianto da 4,30 kWp (10 × 430 Wp)')
    const solo = htmlTotalOnly.replace(/<!-- -->/g, '')
    expect(solo).toContain('Impianto da 6,00 kWp')
    expect(solo).not.toContain('×')
  })

  it('mostra il totale con il separatore delle migliaia', () => {
    expect(html).toContain('6.498')
  })

  it('mostra la nota sull\'anno tipo accanto al totale', () => {
    expect(html).toContain('anno tipo')
    expect(html).toContain('2005')
    expect(html).toContain('media di tutti gli anni')
    expect(html).toContain(ANNUAL_NOTE)
  })

  it('la nota comincia con l\'avvertenza approvata dal PO (D8, 08/12/2026) e il resto è invariato', () => {
    expect(ANNUAL_NOTE).toBe(
      'Stima dimostrativa, non una garanzia. Stima su un anno tipo, composto da mesi reali scelti tra il 2005 e il 2023. Il sito PVGIS mostra invece la media di tutti gli anni: le due cifre possono differire di qualche punto percentuale.',
    )
  })

  it('collega la nota al totale con aria-describedby', () => {
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1]
    expect(describedBy).toBeTruthy()
    expect(html).toMatch(new RegExp(`id="${describedBy}"[^>]*>${ANNUAL_NOTE}`))
  })

  it('non contiene cifre specifiche di una città', () => {
    expect(ANNUAL_NOTE).not.toMatch(/Milano|\d+\s?%/)
  })
})
