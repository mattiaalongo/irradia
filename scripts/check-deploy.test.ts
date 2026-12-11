import { describe, expect, it } from 'vitest'
import { checkRobots, checkUnauthorized, normalizeBaseUrl } from './check-deploy.ts'

const GOOD = {
  'x-robots-tag': 'noindex, nofollow',
  'content-security-policy': "default-src 'self'; img-src 'self'",
  'x-content-type-options': 'nosniff',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(self), payment=(), usb=()',
}
const h = (extra: Record<string, string> = {}, drop: string[] = []) => {
  const all: Record<string, string> = { ...GOOD, ...extra }
  for (const name of drop) delete all[name]
  return new Headers(all)
}
const basic = { 'www-authenticate': 'Basic realm="Irradia", charset="UTF-8"' }

describe('normalizeBaseUrl', () => {
  it('accetta https e restituisce l\'origine', () => {
    expect(normalizeBaseUrl('https://irradia.example.invalid/')).toBe('https://irradia.example.invalid')
    expect(normalizeBaseUrl(' https://irradia.example.invalid ')).toBe('https://irradia.example.invalid')
  })
  it('rifiuta vuoto, http, percorsi e credenziali', () => {
    for (const bad of [undefined, '', 'irradia.example.invalid', 'http://irradia.example.invalid', 'https://irradia.example.invalid/app', 'https://u:p@irradia.example.invalid']) {
      expect(() => normalizeBaseUrl(bad), String(bad)).toThrow(RangeError)
    }
  })
})

describe('checkUnauthorized', () => {
  it('401 con richiesta di password e intestazioni: nessun problema', () => {
    expect(checkUnauthorized('/', 401, h(basic))).toEqual([])
  })
  it('segnala stato diverso da 401 (pagina servita senza password)', () => {
    expect(checkUnauthorized('/', 200, h(basic)).join()).toContain('atteso 401')
  })
  it('segnala mancanza di WWW-Authenticate, X-Robots-Tag, CSP, nosniff', () => {
    expect(checkUnauthorized('/', 401, h({}, ['x-robots-tag'])).length).toBeGreaterThan(1)
    expect(checkUnauthorized('/', 401, h(basic, ['x-robots-tag']))).toHaveLength(1)
    expect(checkUnauthorized('/', 401, h(basic, ['content-security-policy']))).toHaveLength(1)
    expect(checkUnauthorized('/', 401, h(basic, ['x-content-type-options']))).toHaveLength(1)
    expect(checkUnauthorized('/', 401, h())).toHaveLength(1)
  })
  it('Permissions-Policy: ordine libero, ma geolocation=(self) e il resto vietato', () => {
    const reordered = 'usb=(), payment=(), geolocation=(self), microphone=(), camera=()'
    expect(checkUnauthorized('/', 401, h({ ...basic, 'permissions-policy': reordered }))).toEqual([])
  })
  it('rottura voluta: geolocation=() (vecchio Worker) fa fallire, senza indirizzo nel messaggio', () => {
    const old = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
    const problems = checkUnauthorized('/', 401, h({ ...basic, 'permissions-policy': old }))
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('Permissions-Policy')
    expect(problems[0]).not.toMatch(/https?:/)
  })
  it('Permissions-Policy: manca, camera aperta, geolocalizzazione a tutti o direttiva in più fanno fallire', () => {
    expect(checkUnauthorized('/', 401, h(basic, ['permissions-policy']))).toHaveLength(1)
    for (const bad of [
      'camera=(self), microphone=(), geolocation=(self), payment=(), usb=()',
      'camera=(), microphone=(), geolocation=*, payment=(), usb=()',
      'camera=(), microphone=(), geolocation=(self), payment=()',
      'camera=(), microphone=(), geolocation=(self), payment=(), usb=(), fullscreen=()',
    ]) {
      expect(checkUnauthorized('/', 401, h({ ...basic, 'permissions-policy': bad })), bad).toHaveLength(1)
    }
  })
  it('anche /robots.txt controlla la Permissions-Policy', () => {
    expect(checkRobots(200, h({}, ['permissions-policy']), 'Disallow: /')).toHaveLength(1)
  })
  it('segnala un Set-Cookie', () => {
    expect(checkUnauthorized('/', 401, h({ ...basic, 'set-cookie': 'a=b' })).join()).toContain('cookie')
  })
})

describe('checkRobots', () => {
  it('200 con Disallow: / è in regola', () => {
    expect(checkRobots(200, h(), 'User-agent: *\nDisallow: /\n')).toEqual([])
  })
  it('segnala 401, corpo senza Disallow, cookie', () => {
    expect(checkRobots(401, h(), 'User-agent: *\nDisallow: /\n')).toHaveLength(1)
    expect(checkRobots(200, h(), 'User-agent: *\nDisallow:\n')).toHaveLength(1)
    expect(checkRobots(200, h({ 'set-cookie': 'a=b' }), 'Disallow: /')).toHaveLength(1)
  })
})
