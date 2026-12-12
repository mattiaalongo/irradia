import { useSyncExternalStore } from 'react'
import { THEME_LABELS, THEME_LEGEND, type Theme, type ThemeStore } from './theme'

/** Un solo interruttore nella pagina: un nome fisso del gruppo basta. */
const RADIO_NAME = 'irradia-theme'

/** Sole (cerchio + 8 raggi) e luna (un tracciato), disegnati a mano su 24×24, colore = `currentColor`. */
const SUN_RAYS = [0, 45, 90, 135, 180, 225, 270, 315]
function Icon({ theme }: { theme: Theme }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {theme === 'light' ? (
        <>
          <circle cx="12" cy="12" r="4" />
          {SUN_RAYS.map((a) => (
            <line key={a} x1="12" y1="2.5" x2="12" y2="5" transform={`rotate(${a} 12 12)`} />
          ))}
        </>
      ) : (
        <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z" />
      )}
    </svg>
  )
}

/**
 * Interruttore del tema: `<fieldset>` con `<legend>` (nascosta alla vista, letta dai lettori di schermo) e due radio NATIVI (tastiera a frecce, lettori di
 * schermo e telefoni senza codice nostro). Il nome accessibile di ogni radio è il testo nascosto
 * «Chiaro»/«Scuro»; le icone sono decorative. Nessun `aria-live`: basta lo stato del radio.
 * Il radio scelto è sempre il tema IN USO (scelto o, all'apertura, quello del sistema).
 */
export default function ThemeSwitch({ store }: { store: ThemeStore }) {
  const theme = useSyncExternalStore(store.subscribe, store.getSnapshot, () => 'light' as const)
  return (
    <fieldset className="theme-switch">
      {/* Legenda solo per i lettori di schermo: chi guarda vede le icone (decisione del PO del 12/12/2026). */}
      <legend className="visually-hidden">{THEME_LEGEND}</legend>
      <div className="theme-options">
        {(['light', 'dark'] as const).map((value) => (
          <label key={value} className="theme-option">
            <input type="radio" name={RADIO_NAME} value={value} checked={theme === value}
              onChange={() => store.choose(value)} />
            <Icon theme={value} />
            <span className="visually-hidden">{THEME_LABELS[value]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
