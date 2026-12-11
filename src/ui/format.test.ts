import { describe, expect, it } from 'vitest'
import { cardinalDirection, formatKwp, formatNumber } from './format'
import { parseDecimal, kwpToWp, tooManyDecimalsMessage, validationMessage } from './parseInput'

describe('cardinalDirection (azimut da Nord in senso orario, convenzione del motore)', () => {
  it('riconosce le otto direzioni principali', () => {
    expect([0, 45, 90, 135, 180, 225, 270, 315].map(cardinalDirection)).toEqual([
      'Nord', 'Nord-Est', 'Est', 'Sud-Est', 'Sud', 'Sud-Ovest', 'Ovest', 'Nord-Ovest',
    ])
  })

  it('usa settori di 45° centrati sulla direzione', () => {
    expect(cardinalDirection(158)).toBe('Sud')
    expect(cardinalDirection(157)).toBe('Sud-Est')
    expect(cardinalDirection(202)).toBe('Sud')
    expect(cardinalDirection(359)).toBe('Nord')
  })
})

describe('formatNumber', () => {
  it('usa il formato italiano', () => {
    expect(formatNumber(4870.4)).toBe('4.870')
    expect(formatNumber(612)).toBe('612')
    expect(formatNumber(14870.4)).toBe('14.870')
    expect(formatNumber(4.3, 2)).toBe('4,30')
  })
})

describe('lettura dei campi numerici', () => {
  it('accetta virgola e punto decimali', () => {
    expect(parseDecimal('41,9028')).toBe(41.9028)
    expect(parseDecimal(' 12.5 ')).toBe(12.5)
    expect(parseDecimal('-3')).toBe(-3)
  })

  it('rifiuta testo che non è un numero', () => {
    for (const t of ['', '-', ',', '1,2,3', 'abc', '1e3']) expect(parseDecimal(t)).toBeNull()
  })

  it('segnala valori fuori intervallo o non interi', () => {
    expect(validationMessage('35', 0, 90, true)).toBeNull()
    expect(validationMessage('95', 0, 90, true)).toBe('Il valore deve essere tra 0 e 90')
    expect(validationMessage('2,5', 1, 50, true)).toBe('Inserisci un numero intero')
    expect(validationMessage('', 1, 50, true)).toBe('Inserisci un numero')
  })
})

describe('formatKwp (watt interi → kWp, issue #98)', () => {
  it('due decimali, tre se il terzo non è zero', () => {
    expect(formatKwp(4300)).toBe('4,30')
    expect(formatKwp(3045)).toBe('3,045')
    expect(formatKwp(35_000)).toBe('35,00')
    expect(formatKwp(100)).toBe('0,10')
    expect(formatKwp(8600)).toBe('8,60')
    expect(formatKwp(1)).toBe('0,001')
    expect(formatKwp(10)).toBe('0,01')
    expect(formatKwp(0)).toBe('0,00')
  })

  it('separatore delle migliaia come gli altri numeri', () => {
    expect(formatKwp(1_000_000)).toBe('1.000,00')
  })

  it('rifiuta ciò che non è un intero di watt ≥ 0', () => {
    for (const w of [4.5, -1, Number.NaN, Infinity, 2 ** 53]) expect(() => formatKwp(w)).toThrow(RangeError)
  })
})

describe('cifre decimali massime (issue #98)', () => {
  it('il testo per 3 cifre è quello approvato', () => {
    expect(tooManyDecimalsMessage(3)).toBe('Usa al massimo 3 cifre decimali')
    expect(validationMessage('4,3001', 0.1, 35, false, 3)).toBe('Usa al massimo 3 cifre decimali')
  })

  it('generalizzato al numero dato, singolare per 1', () => {
    expect(validationMessage('4,35', 0, 35, false, 1)).toBe('Usa al massimo 1 cifra decimale')
    expect(validationMessage('4,355', 0, 35, false, 2)).toBe('Usa al massimo 2 cifre decimali')
  })

  it('gli zeri finali non contano; senza maxDecimals nessun limite', () => {
    expect(validationMessage('4,3000', 0.1, 35, false, 3)).toBeNull()
    expect(validationMessage('3,045', 0.1, 35, false, 3)).toBeNull()
    expect(validationMessage('4,30012345', 0.1, 35, false)).toBeNull()
  })

  it('l\'intervallo viene prima e scrive gli estremi con i loro decimali', () => {
    expect(validationMessage('40,1234', 0.1, 35, false, 3)).toBe('Il valore deve essere tra 0,1 e 35')
    expect(validationMessage('0,05', 0.1, 35, false, 3)).toBe('Il valore deve essere tra 0,1 e 35')
  })

  it('kwpToWp: kWp emessi dal campo o dallo slider → watt interi', () => {
    expect(kwpToWp(parseDecimal('4,3')!)).toBe(4300)
    expect(kwpToWp(parseDecimal('3,045')!)).toBe(3045)
    expect(kwpToWp(parseDecimal(' 8.6 ')!)).toBe(8600)
    expect(kwpToWp(0.1)).toBe(100)
    expect(kwpToWp(0.30000000000000004)).toBe(300)
    expect(validationMessage('4,3001', 0.1, 35, false, 3)).toBe('Usa al massimo 3 cifre decimali')
  })
})
