import { useSyncExternalStore } from 'react'
import { THEME_SWITCH_LABEL, type Theme, type ThemeStore } from './theme'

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
 * Interruttore del tema (#115): UN SOLO `<button role="switch">` con nome accessibile FISSO «Tema scuro»
 * (mai variabile con lo stato: lo stato lo dice `aria-checked`, scuro = acceso). Un tocco o clic in
 * qualsiasi punto della pillola inverte il tema, anche sull'icona già attiva; tastiera: Spazio e Invio
 * (comportamento nativo del pulsante, nessuna freccia). Le due metà (sole, luna) sono decorative: quella
 * del tema in uso ha `data-active`. Il tema mostrato è sempre quello IN USO (scelto o, all'apertura, del sistema).
 */
export default function ThemeSwitch({ store }: { store: ThemeStore }) {
  const theme = useSyncExternalStore(store.subscribe, store.getSnapshot, () => 'light' as const)
  return (
    <button type="button" role="switch" aria-checked={theme === 'dark'} aria-label={THEME_SWITCH_LABEL}
      className="theme-switch" onClick={store.toggle}>
      {(['light', 'dark'] as const).map((value) => (
        <span key={value} className="theme-option" data-active={theme === value ? 'true' : undefined}>
          <Icon theme={value} />
        </span>
      ))}
    </button>
  )
}
