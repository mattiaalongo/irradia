import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { Tmy } from './engine/pvgisTmy'
import { DEFAULT_SYSTEM_LOSS_PCT, simulateYear, type PvSystem, type YearResult } from './engine/simulate'
import {
  DEFAULT_SYSTEM_POWER, PANEL_COUNT_MAX, PANEL_COUNT_MIN, PANEL_COUNT_STEP, PANEL_POWER_MAX_WP, PANEL_POWER_MIN_WP,
  PANEL_POWER_STEP_WP, TOTAL_MAX_WP, TOTAL_MIN_WP, TOTAL_STEP_WP, panelsShown, setPanelCount, setPanelPower, setTotal,
  toPvSystem, type SystemPowerState,
} from './ui/systemPower'
import AnnualTotal from './ui/AnnualTotal'
import EstimateMethod from './ui/EstimateMethod'
import AngleDial from './ui/AngleDial'
import LocationMap from './ui/LocationMap'
import MonthlyChart from './ui/MonthlyChart'
import NumberField from './ui/NumberField'
import NumberSlider from './ui/NumberSlider'
import PageLayout, { type PageParts } from './ui/PageLayout'
import SiteFooter from './ui/SiteFooter'
import ThemeSwitch from './ui/ThemeSwitch'
import StickyTotal, { type StickyTotalState } from './ui/StickyTotal'
import { describeTmyError } from './ui/errorMessage'
import { cardinalDirection, formatKwp, formatNumber } from './ui/format'
import { KWP_MAX_DECIMALS, kwpToWp } from './ui/parseInput'
import { AREA_MAX_LAT, AREA_MAX_LON, AREA_MIN_LAT, AREA_MIN_LON } from './ui/mapArea'
import { PVGIS_LINK_LABEL, PVGIS_URL, shadingNote, SOURCE_AFTER_LINK, SOURCE_BEFORE_LINK } from './ui/sourceNote'
import { getBrowserThemeStore } from './ui/theme'
import { useTmy } from './ui/useTmy'
import { DEVICE_LOCATION_BUTTON, useDeviceLocation } from './ui/useDeviceLocation'

/**
 * Simula l'anno; restituisce un messaggio invece di bloccare la pagina se il motore rifiuta i parametri.
 * Il risultato porta con sé i parametri dell'impianto con cui è stato calcolato (`system`): il calcolo
 * resta un attimo indietro rispetto allo stato immediato degli slider, quindi chi mostra il riepilogo
 * (kWp, numero e potenza dei pannelli) deve leggere tutto da qui, mai dallo stato immediato (issue #15).
 */
function runSimulation<S extends PvSystem>(
  tmy: Tmy | null,
  system: S,
): { year: YearResult; system: S } | { error: string } | null {
  if (!tmy) return null
  try {
    return { year: simulateYear(tmy, system), system }
  } catch (err) {
    return { error: (err as Error).message }
  }
}

export default function App() {
  // Posizione: è l'UNICO ingresso del download dei dati PVGIS (vedi useTmy).
  const [latitude, setLatitude] = useState(41.9028) // Roma centro, come le fixture dei test
  const [longitude, setLongitude] = useState(12.4964)

  // Impianto: entra solo nel calcolo locale, non provoca mai download.
  const [tiltDeg, setTiltDeg] = useState(35)
  const [azimuthDeg, setAzimuthDeg] = useState(180)
  // Potenza: totale in watt interi + dettaglio facoltativo (numero × potenza); vince l'ultimo comando toccato.
  const [power, setPower] = useState<SystemPowerState>(DEFAULT_SYSTEM_POWER)
  const [systemLossPct, setSystemLossPct] = useState(DEFAULT_SYSTEM_LOSS_PCT)

  // «Usa posizione corrente» (#99): il punto trovato (già arrotondato, nell'area) entra come un clic sulla mappa.
  const applyDevicePoint = useCallback((lat: number, lon: number) => {
    setLatitude(lat)
    setLongitude(lon)
  }, [])
  const device = useDeviceLocation(applyDevicePoint)
  const { cancel: cancelDevice } = device

  const tmyState = useTmy(latitude, longitude)
  const tmy = tmyState.status === 'ready' ? tmyState.tmy : tmyState.previousTmy

  // Il motore riceve sempre e solo la potenza totale. Sorgente, numero e potenza dei pannelli viaggiano
  // con il sistema rinviato, così la riga «Impianto da …» resta coerente con il risultato mostrato (#15).
  const system = useMemo(
    () => ({ ...toPvSystem(power, { tiltDeg, azimuthDeg, systemLossPct }), power }),
    [tiltDeg, azimuthDeg, power, systemLossPct],
  )
  // Il calcolo (~15 ms) può restare un attimo indietro rispetto allo slider, che così resta fluido.
  const deferredSystem = useDeferredValue(system)
  const simulation = useMemo(() => runSimulation(tmy, deferredSystem), [tmy, deferredSystem])

  const stale = tmyState.status !== 'ready'

  const errorText = tmyState.status === 'error' ? describeTmyError(tmyState.error) : null

  // "Riprova" (#21): resta visibile (disattivato) durante il nuovo tentativo, così il focus non va perso.
  const retrying = tmyState.status === 'loading' && tmyState.retrying
  const showRetry = Boolean(errorText?.retry) || retrying
  const { retry } = tmyState
  const resultsRef = useRef<HTMLElement>(null)
  const focusResults = useRef(false)
  // Quando il pulsante sparisce (nuovo tentativo riuscito, o altra posizione) mentre ha il focus, il
  // browser lo porterebbe su <body>: lo si sposta sulla sezione dei risultati. Il ref chiama la
  // funzione di pulizia durante la rimozione, quando il pulsante è ancora nel documento.
  const retryButtonRef = useCallback((node: HTMLButtonElement | null) => {
    if (!node) return
    return () => {
      if (document.activeElement === node) focusResults.current = true
    }
  }, [])
  useEffect(() => {
    if (focusResults.current && !showRetry) {
      focusResults.current = false
      resultsRef.current?.focus()
    }
  })

  let sticky: StickyTotalState
  if (simulation && 'year' in simulation) sticky = { kind: 'ready', annualKwh: simulation.year.annualKwh, updating: tmyState.status === 'loading', failed: tmyState.status === 'error', shortError: errorText?.short }
  else if (tmyState.status === 'loading') sticky = { kind: 'loading' }
  else sticky = { kind: 'error', shortError: errorText?.short }

  // Ogni pezzo è costruito UNA volta; PageLayout (ui/PageLayout.tsx) decide solo dove metterlo.
  const hasResults = Boolean(simulation && 'year' in simulation && tmy)
  const parts: PageParts = {
    tiltDeg,
    azimuthDeg,
    // I comandi leggono il valore IMMEDIATO (tiltDeg, azimuthDeg), non quello differito del calcolo.
    dials: (
      <div className="dials">
        <AngleDial kind="tilt" label="Inclinazione" value={tiltDeg} onChange={setTiltDeg}
          hint={(v) => (v === 0 ? 'Piatti' : v === 90 ? 'Verticali' : '0° = piatti, 90° = verticali')} />
        <AngleDial kind="azimuth" label="Orientamento (azimut da Nord)" value={azimuthDeg} onChange={setAzimuthDeg}
          hint={(v) => `Verso ${cardinalDirection(v)}`} />
      </div>
    ),
    location: (
      <>
        {/* Sempre visibile, anche con la mappa chiusa sul telefono. Il testo non cambia durante la ricerca. */}
        <div className="device-location">
          <button type="button" className="reload-button device-button" aria-disabled={device.searching}
            onClick={device.request}>
            {DEVICE_LOCATION_BUTTON}
          </button>
          <p className={device.error ? 'device-status is-error' : 'device-status'} role="status">{device.text}</p>
        </div>
        {/* Una sola chiamata: le due coordinate cambiano insieme, quindi un solo download. Ogni cambio di
            posizione da mappa o campi chiude la ricerca in corso e il messaggio del dispositivo. */}
        <LocationMap
          latitude={latitude}
          longitude={longitude}
          focusAt={device.fix}
          onChange={(lat, lon) => {
            cancelDevice()
            setLatitude(lat)
            setLongitude(lon)
          }}
        />
        <div className="row2">
          <NumberField label="Latitudine (Nord)" unit="°" value={latitude}
            onChange={(v) => { cancelDevice(); setLatitude(v) }}
            min={AREA_MIN_LAT} max={AREA_MAX_LAT} step={0.0001} decimals={4} />
          <NumberField label="Longitudine (Est)" unit="°" value={longitude}
            onChange={(v) => { cancelDevice(); setLongitude(v) }}
            min={AREA_MIN_LON} max={AREA_MAX_LON} step={0.0001} decimals={4} />
        </div>
      </>
    ),
    sliders: (
      <>
        {/* Il campo lavora in kWp (valore = watt / 1000); lo stato resta in watt interi. */}
        <NumberSlider label="Potenza totale dell'impianto" unit="kWp" value={power.totalWp / 1000}
          onChange={(kwp) => setPower((p) => setTotal(p, kwpToWp(kwp)))}
          min={TOTAL_MIN_WP / 1000} max={TOTAL_MAX_WP / 1000} step={TOTAL_STEP_WP / 1000}
          format={() => formatKwp(power.totalWp)} maxDecimals={KWP_MAX_DECIMALS}
          hint={() => 'Somma della potenza di tutti i pannelli'} />
        <NumberSlider label="Perdite di sistema" unit="%" value={systemLossPct} onChange={setSystemLossPct}
          min={0} max={30} step={0.5} decimals={1} hint={() => `Inverter, cavi, sporcizia… PVGIS suggerisce ${DEFAULT_SYSTEM_LOSS_PCT} %`} />
        {/* Non controllato da React: si apre e si chiude da solo, i campi restano montati. */}
        <details className="advanced">
          <summary>Opzioni avanzate</summary>
          <fieldset className="advanced-body">
            <legend>Numero e potenza dei pannelli</legend>
            <NumberSlider label="Numero di pannelli" value={power.panelCount}
              onChange={(n) => setPower((p) => setPanelCount(p, n))}
              min={PANEL_COUNT_MIN} max={PANEL_COUNT_MAX} step={PANEL_COUNT_STEP} />
            <NumberSlider label="Potenza di un pannello" unit="Wp" value={power.panelPowerWp}
              onChange={(w) => setPower((p) => setPanelPower(p, w))}
              min={PANEL_POWER_MIN_WP} max={PANEL_POWER_MAX_WP} step={PANEL_POWER_STEP_WP} />
            {/* Le due note stanno nella stessa cella: l'altezza è sempre quella della più lunga, a ogni larghezza, e
                niente sotto si sposta. La nota non attiva è `visibility: hidden` (e `aria-hidden`): Ctrl+F e
                lettori di schermo non la vedono. */}
            <div className="advanced-note">
              <p className="help" data-inactive={panelsShown(power) ? undefined : 'true'} aria-hidden={!panelsShown(power)}>
                {`Potenza totale: ${power.panelCount} × ${formatNumber(power.panelPowerWp)} Wp = ${formatKwp(power.totalWp)} kWp.`}
              </p>
              <p className="help" data-inactive={panelsShown(power) ? 'true' : undefined} aria-hidden={panelsShown(power)}>
                Ora il calcolo usa la potenza totale scelta sopra. Se cambi il numero o la potenza dei pannelli, la potenza totale diventa numero × potenza.
              </p>
            </div>
          </fieldset>
        </details>
      </>
    ),
    resultsRef,
    resultsBusy: tmyState.status === 'loading',
    status: (
      <>
        {tmyState.status === 'loading' && <p className="status">Scarico l'anno tipo da PVGIS…</p>}
        {errorText && (
          <p className="status error" role="alert">
            {errorText.message}
            {errorText.detail ? ` ${errorText.detail}` : ''}
            {tmy ? ' I valori mostrati sono quelli della posizione precedente.' : ''}
          </p>
        )}
      </>
    ),
    messages: (
      <>
        {showRetry && (
          <button type="button" className="reload-button retry-button" ref={retryButtonRef}
            aria-disabled={retrying} onClick={() => { if (!retrying) retry() }}>
            Riprova
          </button>
        )}

        {simulation && 'error' in simulation && <p className="status error">{simulation.error}</p>}
      </>
    ),
    hasResults,
    stale,
    total: simulation && 'year' in simulation && (
      <AnnualTotal
        annualKwh={simulation.year.annualKwh}
        power={simulation.system.power}
      />
    ),
    details: simulation && 'year' in simulation && tmy && (
      <>
        <div className="sheet chartsheet">
          <h2>Produzione mese per mese (kWh)</h2>
          <MonthlyChart monthlyKwh={simulation.year.monthlyKwh} />
        </div>

        <p className="source">
          {SOURCE_BEFORE_LINK}
          <a href={PVGIS_URL} target="_blank" rel="noopener" aria-label={PVGIS_LINK_LABEL}>PVGIS</a>
          {SOURCE_AFTER_LINK}, {tmy.radiationDb} e {tmy.meteoDb},
          mesi scelti tra il {tmy.yearMin} e il {tmy.yearMax}; punto {formatNumber(tmy.latitude, 4)}° N,{' '}
          {formatNumber(tmy.longitude, 4)}° E, {formatNumber(tmy.elevationM)} m s.l.m.{' '}
          {shadingNote(tmy.usesHorizon)}
        </p>
      </>
    ),
    method: simulation && 'year' in simulation && tmy && (
      <EstimateMethod usesHorizon={tmy.usesHorizon} yearMin={tmy.yearMin} yearMax={tmy.yearMax} />
    ),
  }

  return (
    <>
    <main>
      <header>
        <h1>Irradia</h1>
        <ThemeSwitch store={getBrowserThemeStore()} />
        <p className="subtitle">Stima della produzione di un impianto fotovoltaico</p>
      </header>

      <PageLayout parts={parts} />

      <StickyTotal state={sticky} />
    </main>

    {/* Fuori da <main>: così è il punto di riferimento «contentinfo» per i lettori di schermo. */}
    <SiteFooter />
    </>
  )
}
