/**
 * Parametri della scena dell'anteprima del pannello (PanelPreview.tsx), in un file a parte perché i
 * test li leggano senza che il file del componente esporti altro (Fast Refresh di Vite).
 */

import type { PanelProjectionOptions } from './panelProjection'

export interface PreviewScene {
  readonly view: { readonly width: number; readonly height: number }
  readonly scene: PanelProjectionOptions & { readonly ox: number; readonly oy: number; readonly groundRadiusM: number }
  /** Passo delle tacche sul bordo del disco (gradi). */
  readonly tickStepDeg: number
  /** Distanza delle lettere N/E/S/O dal centro, in raggi del disco: [Nord, altri]. */
  readonly letterRadii: readonly [number, number]
}

/** Valori dal prototipo approvato dal PO il 14/11/2026 (`drawScene`): prospettiva, osservatore a 10 m. */
export const PREVIEW_SCENE: PreviewScene = {
  view: { width: 640, height: 392 },
  scene: { ox: 320, oy: 198, scale: 100, elevationDeg: 40, yawDeg: 20, distanceM: 10, groundRadiusM: 2, clearanceM: 0.3 },
  tickStepDeg: 45,
  letterRadii: [1.62, 1.3],
}
