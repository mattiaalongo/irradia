import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import romaRaw from './__fixtures__/pvgis-tmy-roma.json'
import { PVGIS_COVERAGE_PHRASE, PVGIS_SEA_PHRASE, PvgisError, fetchPvgisTmy, parsePvgisTmy } from './pvgisTmy'

// Il lettore deve RIFIUTARE (PvgisError) qualunque risposta malformata invece di restituire numeri
// sbagliati, e non deve mai lasciar uscire un TypeError/RangeError generico.

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const raw = romaRaw as unknown as Json
const RAW_TEXT = JSON.stringify(raw)

// Timeout esplicito (Vitest: 5000 ms di default) per i test di proprietà che qui durano più di ~100 ms.
// Regola: >= 20x la durata misurata nel cloud, arrotondata (qui 30 s; il più lento misura ~1,2 s).
// Motivo: macchine più lente o cariche (PC Windows del PO ~4,4x, runner CI a 2 core, più processi in
// parallelo) superavano i 5 s. Resta comunque un limite: una lentezza vera (cicli infiniti, costo
// per caso esploso) fallisce lo stesso.
const TIMEOUT_MS = 30_000

/** Un punto del JSON che il lettore controlla, con il modo di raggiungerlo. */
interface Target {
  nome: string
  /** `true` se un numero negativo è comunque non valido (irradianze e vento). */
  nonNegative: boolean
  kind: 'number' | 'string'
  holder: () => Json
  key: string
}

const HOURLY_KEYS = [
  { key: 'G(h)', nonNegative: true },
  { key: 'Gb(n)', nonNegative: true },
  { key: 'Gd(h)', nonNegative: true },
  { key: 'T2m', nonNegative: false },
  { key: 'WS10m', nonNegative: true },
] as const

function buildTargets(row: number, monthIdx: number): Target[] {
  const t: Target[] = []
  const loc = () => raw.inputs.location
  const meteo = () => raw.inputs.meteo_data
  for (const k of ['latitude', 'longitude', 'elevation', 'irradiance_time_offset']) {
    t.push({ nome: `inputs.location.${k}`, nonNegative: false, kind: 'number', holder: loc, key: k })
  }
  for (const k of ['year_min', 'year_max']) {
    t.push({ nome: `inputs.meteo_data.${k}`, nonNegative: false, kind: 'number', holder: meteo, key: k })
  }
  for (const k of ['radiation_db', 'meteo_db']) {
    t.push({ nome: `inputs.meteo_data.${k}`, nonNegative: false, kind: 'string', holder: meteo, key: k })
  }
  for (const c of HOURLY_KEYS) {
    t.push({
      nome: `meta unità ${c.key}`, nonNegative: false, kind: 'string',
      holder: () => raw.meta.outputs.tmy_hourly.variables[c.key], key: 'units',
    })
    t.push({
      nome: `tmy_hourly[${row}].${c.key}`, nonNegative: c.nonNegative, kind: 'number',
      holder: () => raw.outputs.tmy_hourly[row], key: c.key,
    })
  }
  t.push({ nome: `tmy_hourly[${row}].time(UTC)`, nonNegative: false, kind: 'string', holder: () => raw.outputs.tmy_hourly[row], key: 'time(UTC)' })
  for (const k of ['month', 'year']) {
    t.push({ nome: `months_selected[${monthIdx}].${k}`, nonNegative: false, kind: 'number', holder: () => raw.outputs.months_selected[monthIdx], key: k })
  }
  return t
}

/**
 * Oracolo: vero se la riga `row` dell'anno tipo (0-8759, ora UTC dall'inizio del calendario non
 * bisestile del TMY) cade nella finestra in cui il motore accetta un vento negativo e lo porta a 0:
 * ultime 8 ore di un mese o prime 8 del successivo, compreso il passaggio 31/12 → 1/1 (issue #28,
 * decisione del PO del 10/11/2026; casi espliciti in `pvgisTmy.test.ts`).
 *
 * È scritto apposta in modo DIVERSO da `isNearMonthJunction` del motore (che sposta un `Date` di ±8 h
 * e confronta il mese UTC): qui solo aritmetica intera sugli inizi dei mesi in ore. Una seconda
 * formulazione indipendente, non una copia, così un errore nel motore non si ripete nell'oracolo
 * (issue #92).
 */
const DAYS_PER_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] // anno non bisestile
const JUNCTION_HOURS = 8 // issue #28
const MONTH_STARTS_H: number[] = DAYS_PER_MONTH.reduce((inizi, giorni) => [...inizi, inizi[inizi.length - 1] + giorni * 24], [0])
// MONTH_STARTS_H = [0, 744, 1416, …, 8016, 8760]: l'ultimo (8760) è l'inizio del gennaio successivo,
// che chiude la finestra delle ultime ore dell'anno.

function isMonthJunctionRow(row: number): boolean {
  return MONTH_STARTS_H.some((b) => b - JUNCTION_HOURS <= row && row <= b + JUNCTION_HOURS - 1)
}

/** Valori sbagliati per il TIPO del campo: per i numeri testi/null/NaN/…, per i testi numeri/null/…. */
const BAD_FOR_NUMBER: unknown[] = ['abc', '12.5', '', null, Number.NaN, Infinity, -Infinity, {}, [], [1], true]
const BAD_FOR_STRING: unknown[] = [12, 0, null, Number.NaN, {}, [], false]

describe('parsePvgisTmy (proprietà)', () => {
  it('il fixture non modificato è valido (controllo di partenza)', () => {
    expect(() => parsePvgisTmy(raw)).not.toThrow()
  })

  it('oracolo della finestra di raccordo tra mesi (#28): casi noti e 192 ore su 8760', () => {
    expect(MONTH_STARTS_H).toHaveLength(13)
    expect(MONTH_STARTS_H[12]).toBe(8760)
    for (const r of [0, 7, 736, 751, 1408, 8752, 8759]) expect(isMonthJunctionRow(r), `riga ${r}`).toBe(true)
    for (const r of [8, 735, 752, 1407, 8751]) expect(isMonthJunctionRow(r), `riga ${r}`).toBe(false)
    // 12 cambi di mese × 16 ore (8 prima e 8 dopo; il 31/12 → 1/1 si divide tra la fine e l'inizio).
    let n = 0
    for (let r = 0; r < 8760; r++) if (isMonthJunctionRow(r)) n++
    expect(n).toBe(192)
  })

  it('una modifica casuale (tipo sbagliato, null, NaN, chiave tolta, negativo) dà PvgisError, salvo il vento negativo nella finestra di raccordo (#28)', () => {
    const bersaglio = buildTargets(0, 0).length
    const tiWS10m = buildTargets(0, 0).findIndex((t) => t.nome === 'tmy_hourly[0].WS10m')
    expect(tiWS10m).toBeGreaterThanOrEqual(0)
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: bersaglio - 1 }),
        fc.integer({ min: 0, max: 8759 }),
        fc.integer({ min: 0, max: 11 }),
        fc.constantFrom('tipo', 'rimossa', 'negativo'),
        fc.nat(20),
        (ti, row, monthIdx, modo, scelta) => {
          const target = buildTargets(row, monthIdx)[ti]
          const holder = target.holder()
          const originale = holder[target.key]
          try {
            let iniettato: unknown
            if (modo === 'rimossa') delete holder[target.key]
            else if (modo === 'negativo' && target.nonNegative) holder[target.key] = iniettato = -(Math.abs(Number(originale)) + 0.01)
            else {
              const lista = target.kind === 'number' ? BAD_FOR_NUMBER : BAD_FOR_STRING
              holder[target.key] = lista[scelta % lista.length]
            }
            // `negativo` su un campo che ammette negativi non è una modifica invalida: la saltiamo.
            fc.pre(!(modo === 'negativo' && !target.nonNegative))
            const ventoInFinestra =
              modo === 'negativo' && target.nome === `tmy_hourly[${row}].WS10m` && isMonthJunctionRow(row)
            if (ventoInFinestra) {
              // Issue #28: accettato, portato a 0 m/s e registrato con il valore originale.
              const tmy = parsePvgisTmy(raw)
              expect(tmy.windSpeedClamped, target.nome).toEqual([{ index: row, originalMs: iniettato }])
              expect(tmy.hours[row].windSpeedMs, target.nome).toBe(0)
            } else {
              expect(() => parsePvgisTmy(raw), target.nome).toThrow(PvgisError)
            }
          } finally {
            holder[target.key] = originale
          }
        },
      ),
      {
        numRuns: 50,
        // Casi fissi del vento negativo: a caso la combinazione «WS10m orario + negativo + riga nella
        // finestra» esce con probabilità ≈ 0,03 % per esecuzione, quindi non sarebbe mai provata.
        // Il primo (riga 0, inizio di gennaio) è il controesempio trovato con FC_SEED=123 (issue #92);
        // il secondo è la prima riga fuori finestra (deve fallire); il terzo una riga in mezzo a giugno.
        examples: [
          [tiWS10m, 0, 0, 'negativo', 0],
          [tiWS10m, 8, 0, 'negativo', 0],
          [tiWS10m, 4000, 0, 'negativo', 0],
        ],
      },
    )
    expect(() => parsePvgisTmy(raw)).not.toThrow() // il fixture è stato ripristinato
  }, TIMEOUT_MS)

  it('data impossibile, fuori sequenza o righe mancanti/duplicate/scambiate → PvgisError', () => {
    const rows = raw.outputs.tmy_hourly as Json[]
    const IMPOSSIBILI = ['20180431:0000', '20180230:0000', '20181301:0000', '20180101:2500', '20180101:0060', '2018-01-01', '', '20180101:00', '20180101:0000 ']
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 8759 }),
        fc.constantFrom('data', 'rimuovi', 'duplica', 'scambia'),
        fc.nat(50),
        (i, modo, scelta) => {
          const copia = rows.slice()
          const json = { ...raw, outputs: { ...raw.outputs, tmy_hourly: copia } }
          if (modo === 'data') copia[i] = { ...rows[i], 'time(UTC)': IMPOSSIBILI[scelta % IMPOSSIBILI.length] }
          else if (modo === 'rimuovi') copia.splice(i, 1)
          else if (modo === 'duplica') copia.splice(i, 0, rows[i])
          else {
            const j = (i + 1 + (scelta % 8000)) % 8760
            fc.pre(j !== i)
            ;[copia[i], copia[j]] = [copia[j], copia[i]]
          }
          expect(() => parsePvgisTmy(json)).toThrow(PvgisError)
        },
      ),
      { numRuns: 50 },
    )
  }, TIMEOUT_MS)

  it('qualunque JSON arbitrario → PvgisError, mai TypeError', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (j) => {
        try {
          parsePvgisTmy(j)
          throw new Error('un JSON arbitrario non dovrebbe essere accettato')
        } catch (e) {
          expect(e).toBeInstanceOf(PvgisError)
        }
      }),
      { numRuns: 200 },
    )
  })

  it('anche con la struttura giusta e contenuti arbitrari → PvgisError, mai TypeError', () => {
    const sezione = fc.oneof(fc.jsonValue(), fc.dictionary(fc.constantFrom('location', 'meteo_data', 'tmy_hourly', 'months_selected', 'outputs', 'tmy_hourly', 'variables'), fc.jsonValue()))
    fc.assert(
      fc.property(sezione, sezione, sezione, (inputs, outputs, meta) => {
        try {
          parsePvgisTmy({ inputs, outputs, meta })
          throw new Error('non dovrebbe essere accettato')
        } catch (e) {
          expect(e).toBeInstanceOf(PvgisError)
        }
      }),
      { numRuns: 200 },
    )
  })

  it('valori non oggetto in input (null, numeri, testi, array) → PvgisError', () => {
    for (const v of [null, undefined, 0, 'x', [], [raw], true]) expect(() => parsePvgisTmy(v)).toThrow(PvgisError)
  })
})

describe('fetchPvgisTmy (proprietà, con fetch finta)', () => {
  // Stati ammessi dal costruttore di Response con un corpo (esclusi 204/205/304, che non lo ammettono).
  const stato = fc.integer({ min: 200, max: 599 }).filter((s) => ![204, 205, 304].includes(s))
  const finta = (status: number, body: string): typeof fetch => async () => new Response(body, { status })

  it('con un TMY valido risolve solo per gli stati 2xx; altrimenti PvgisError con lo stato', async () => {
    await fc.assert(
      fc.asyncProperty(stato, async (status) => {
        const p = fetchPvgisTmy(41.9, 12.5, { baseUrl: '/api/pvgis', fetch: finta(status, RAW_TEXT) })
        if (status >= 200 && status < 300) {
          expect((await p).hours).toHaveLength(8760)
        } else {
          const err = await p.catch((e: unknown) => e)
          expect(err).toBeInstanceOf(PvgisError)
          expect((err as PvgisError).status).toBe(status)
        }
      }),
      { numRuns: 100 },
    )
  }, TIMEOUT_MS)

  it('con un corpo arbitrario (testo, JSON qualsiasi) e uno stato qualsiasi → sempre PvgisError', async () => {
    await fc.assert(
      fc.asyncProperty(stato, fc.oneof(fc.string(), fc.jsonValue().map((j) => JSON.stringify(j))), async (status, body) => {
        const err = await fetchPvgisTmy(41.9, 12.5, { baseUrl: '/api/pvgis', fetch: finta(status, body) }).catch((e: unknown) => e)
        expect(err).toBeInstanceOf(PvgisError)
      }),
      { numRuns: 100 },
    )
  })

  it('errore di rete qualunque (anche non Error) → PvgisError', async () => {
    await fc.assert(
      fc.asyncProperty(fc.anything(), async (motivo) => {
        const rifiuta: typeof fetch = () => Promise.reject(motivo)
        const err = await fetchPvgisTmy(41.9, 12.5, { baseUrl: '/api/pvgis', fetch: rifiuta }).catch((e: unknown) => e)
        expect(err).toBeInstanceOf(PvgisError)
      }),
      { numRuns: 100 },
    )
  })

  it('risposta senza corpo (204) → PvgisError', async () => {
    const f: typeof fetch = async () => new Response(null, { status: 204 })
    await expect(fetchPvgisTmy(41.9, 12.5, { baseUrl: '/api/pvgis', fetch: f })).rejects.toBeInstanceOf(PvgisError)
  })

  // Issue #11: il tipo dell'errore di una risposta HTTP con JSON dipende solo da stato e testo.
  const erroreHttp = fc.integer({ min: 400, max: 599 })
  const contiene = (testo: string, frase: string) => testo.toLowerCase().replace(/\s+/g, ' ').includes(frase)
  const tipoDi = async (status: number, message: unknown) => {
    const f = finta(status, JSON.stringify({ message, status }))
    const err = await fetchPvgisTmy(41.9, 12.5, { baseUrl: '/api/pvgis', fetch: f }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(PvgisError)
    return (err as PvgisError).kind
  }

  it('qualunque message senza le due frasi di PVGIS, con qualunque stato di errore → rejected', async () => {
    await fc.assert(
      fc.asyncProperty(
        erroreHttp,
        fc
          .oneof(fc.string(), fc.string({ unit: 'grapheme-ascii' }), fc.lorem({ maxCount: 12 }))
          .filter((m) => !contiene(m, PVGIS_SEA_PHRASE) && !contiene(m, PVGIS_COVERAGE_PHRASE)),
        async (status, message) => {
          expect(await tipoDi(status, message)).toBe('rejected')
        },
      ),
      { numRuns: 200 },
    )
  }, TIMEOUT_MS)

  it('una frase di PVGIS con maiuscole e spazi a caso dentro un testo qualsiasi → riconosciuta solo con 4xx', async () => {
    // Ogni lettera in maiuscolo o minuscolo, ogni spazio sostituito da 1-3 spazi bianchi qualsiasi.
    const spazio = fc.string({ unit: fc.constantFrom(' ', '\t', '\n', '\r'), minLength: 1, maxLength: 3 })
    const variante = (frase: string) =>
      fc
        .tuple(...[...frase].map((c) => (c === ' ' ? spazio : fc.constantFrom(c.toLowerCase(), c.toUpperCase()))))
        .map((pezzi) => pezzi.join(''))
    const caso = fc
      .constantFrom(['seaLocation', PVGIS_SEA_PHRASE] as const, ['outsideCoverage', PVGIS_COVERAGE_PHRASE] as const)
      .chain(([tipo, frase]) => variante(frase).map((testo) => ({ tipo, testo })))
    await fc.assert(
      fc.asyncProperty(erroreHttp, caso, fc.string(), fc.string(), async (status, { tipo, testo }, prima, dopo) => {
        const message = `${prima} ${testo} ${dopo}`
        // Se il testo a caso contiene ANCHE la frase del mare, il mare ha la precedenza.
        const atteso = status < 500 ? (contiene(message, PVGIS_SEA_PHRASE) ? 'seaLocation' : tipo) : 'rejected'
        expect(await tipoDi(status, message)).toBe(atteso)
      }),
      { numRuns: 200 },
    )
  }, TIMEOUT_MS)

  it('coordinate fuori intervallo o NaN → RangeError prima di qualunque richiesta', async () => {
    let chiamate = 0
    const f: typeof fetch = async () => (chiamate++, new Response(RAW_TEXT))
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(fc.double({ min: 90, minExcluded: true }), fc.double({ max: -90, maxExcluded: true }), fc.constant(Number.NaN)),
        async (lat) => {
          await expect(fetchPvgisTmy(lat, 0, { baseUrl: '/api/pvgis', fetch: f })).rejects.toBeInstanceOf(RangeError)
        },
      ),
      { numRuns: 100 },
    )
    expect(chiamate).toBe(0)
  })
})
