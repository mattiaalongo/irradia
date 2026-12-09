import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import ErrorBoundary, { ReloadFallback } from './ui/ErrorBoundary'
import { APP_ERROR_TEXT } from './ui/errorBoundaryText'
import { browserStorage, forgetLegacyKeys } from './ui/deviceStorage'

// Prima del primo disegno. Qui si cancellano le voci lasciate sul dispositivo dalle versioni
// precedenti (decisione D1 del PO del 09/12/2026, #94); non lancia mai, anche senza memoria.
// È anche il punto in cui la #96 applicherà il tema scelto, così da non avere lampeggi.
forgetLegacyKeys(browserStorage())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Rete di sicurezza: un errore imprevisto non lascia la pagina bianca. */}
    <ErrorBoundary
      fallback={
        <main>
          <ReloadFallback className="app-error" text={APP_ERROR_TEXT} />
        </main>
      }
    >
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
