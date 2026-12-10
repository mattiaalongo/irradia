/**
 * Anteprima del pannello (issue #56): disegno di un pannello su sostegni, posato su un disco di
 * terreno con i punti cardinali, in prospettiva (elevazione 40°, yaw 20°, osservatore a 10 m: valori
 * in `PREVIEW_SCENE`, dal prototipo approvato dal PO). Tacche del disco solo ogni 45°.
 *
 * È solo un'illustrazione di inclinazione e orientamento (nessun sole, nessuna ombra, nessuna
 * animazione): la geometria viene da `projectPanel` (panelProjection.ts, testata a parte) e non
 * entra nel calcolo dell'energia. L'SVG è `aria-hidden`: i valori veri sono nei campi e nei comandi.
 * `data-face` dice quale faccia si vede: "front" (celle) o "back" (retro).
 * Legge il valore IMMEDIATO dei due angoli, non quello differito del calcolo.
 */

import { useId } from 'react'
import './panelPreview.css'
import { pointsAttribute, projectPanel, type Point2 } from './panelProjection'
import { PREVIEW_SCENE } from './panelPreviewScene'

const CARDINALS: readonly (readonly [string, number])[] = [['N', 0], ['E', 90], ['S', 180], ['O', 270]]

const f1 = (n: number) => (Math.round(n * 10) / 10).toString()
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export interface PanelPreviewProps {
  tiltDeg: number
  azimuthDeg: number
}

export default function PanelPreview({ tiltDeg, azimuthDeg }: PanelPreviewProps) {
  const hatchId = `hatch-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const VIEW = PREVIEW_SCENE.view
  const m = projectPanel(tiltDeg, azimuthDeg, PREVIEW_SCENE.scene)
  const R = PREVIEW_SCENE.scene.groundRadiusM
  const G = m.groundPoint

  // Tacche sul bordo del disco, verso l'interno (dentro il disco).
  let ticks = ''
  for (let a = 0; a < 360; a += PREVIEW_SCENE.tickStepDeg) {
    const p = G(a, R)
    const q = G(a, R - 0.1 * R)
    ticks += `M${f1(p.x)} ${f1(p.y)}L${f1(q.x)} ${f1(q.y)}`
  }

  // Freccia: dal centro del disco verso l'azimut del pannello.
  const from = m.facing[0]
  const tip = G(azimuthDeg, R * 0.92)
  const ang = Math.atan2(tip.y - from.y, tip.x - from.x)
  const head = [[0, 0], [-11, -4.5], [-11, 4.5]]
    .map(([dx, dy]): Point2 => ({
      x: tip.x + dx * Math.cos(ang) - dy * Math.sin(ang),
      y: tip.y + dx * Math.sin(ang) + dy * Math.cos(ang),
    }))

  return (
    <div className="panel-preview">
      <svg viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} aria-hidden="true" focusable="false" data-face={m.front ? 'front' : 'back'}>
        <defs>
          <pattern id={hatchId} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line className="pp-hatch" x1="0" y1="0" x2="0" y2="7" />
          </pattern>
        </defs>

        <polygon className="pp-ground" points={pointsAttribute(m.groundOutline)} />
        <path className="pp-ticks" d={ticks} />

        {/* Lettere dei punti cardinali: fuori dal disco, disegnate PRIMA del pannello.
            Sono tenute dentro il riquadro, come nel prototipo. */}
        {CARDINALS.map(([letter, az]) => {
          const p = G(az, R * PREVIEW_SCENE.letterRadii[az === 0 ? 0 : 1])
          const x = clamp(p.x, 12, VIEW.width - 12)
          const y = clamp(p.y, 14, VIEW.height - 14)
          return <text key={letter} className="pp-letter" x={f1(x)} y={f1(y)}>{letter}</text>
        })}

        {/* Impronta verticale del pannello (non è l'ombra del sole). */}
        <polygon className="pp-footprint" points={pointsAttribute(m.footprint)} />

        {/* Direzione verso cui guarda il pannello. */}
        <line className="pp-facing" x1={f1(from.x)} y1={f1(from.y)} x2={f1(tip.x)} y2={f1(tip.y)} />
        <polygon className="pp-arrow" points={pointsAttribute(head)} />

        {m.front ? (
          <>
            <Posts posts={m.posts} />
            <polygon className="pp-cells" points={pointsAttribute(m.panel)} />
            {m.grid.map((s, i) => (
              <line key={i} className="pp-cell-line" x1={f1(s[0].x)} y1={f1(s[0].y)} x2={f1(s[1].x)} y2={f1(s[1].y)} />
            ))}
            <polygon className="pp-edge" points={pointsAttribute(m.panel)} />
          </>
        ) : (
          <>
            <polygon className="pp-back pp-edge" points={pointsAttribute(m.panel)} />
            <polygon className="pp-hatched" points={pointsAttribute(m.panel)} fill={`url(#${hatchId})`} />
            <Posts posts={m.posts} />
          </>
        )}

      </svg>
    </div>
  )
}

/** Sostegni verticali dal pannello al terreno, con il piede segnato. */
function Posts({ posts }: { posts: readonly (readonly [Point2, Point2])[] }) {
  return (
    <>
      {posts.map(([top, foot], i) => (
        <g key={i}>
          <line className="pp-post" x1={f1(top.x)} y1={f1(top.y)} x2={f1(foot.x)} y2={f1(foot.y)} />
          <circle className="pp-foot" cx={f1(foot.x)} cy={f1(foot.y)} r="2.6" />
        </g>
      ))}
    </>
  )
}
