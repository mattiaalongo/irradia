import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import PanelPreview from './PanelPreview'
import { PREVIEW_SCENE } from './panelPreviewScene'
import { projectPanel } from './panelProjection'

const render = (tilt: number, az: number) => renderToStaticMarkup(<PanelPreview tiltDeg={tilt} azimuthDeg={az} />)

describe('PanelPreview', () => {
  it('parametri del prototipo: elevazione 40°, yaw 20°, osservatore a 10 m', () => {
    expect(PREVIEW_SCENE.scene).toMatchObject({ elevationDeg: 40, yawDeg: 20, distanceM: 10 })
  })

  it('solo disegno: aria-hidden, lettere N E S O, niente riquadro di profilo né sole né animazioni', () => {
    const html = render(35, 180)
    expect(html).toMatch(/^<div class="panel-preview"><svg viewBox="0 0 640 392" aria-hidden="true"/)
    expect(html).not.toMatch(/<animate|<style|filter=|<title|pp-side-|pp-guide/)
    expect(html).not.toContain('>35°<')
    for (const l of ['>N<', '>E<', '>S<', '>O<']) expect(html).toContain(l)
  })

  it('data-face dice quale faccia si vede, coerente con la proiezione in prospettiva', () => {
    for (const [tilt, az] of [[35, 180], [35, 0], [60, 270], [10, 90], [90, 0], [0, 180]] as const) {
      const front = projectPanel(tilt, az, PREVIEW_SCENE.scene).front
      expect(render(tilt, az)).toContain(`data-face="${front ? 'front' : 'back'}"`)
    }
    expect(render(35, 180)).toContain('data-face="front"')
    expect(render(60, 0)).toContain('data-face="back"')
  })

  it('faccia: con le celle (griglia 6 × 10 = 5 + 9 linee) o con il retro tratteggiato', () => {
    const front = render(35, 180)
    expect(front.match(/class="pp-cell-line"/g)).toHaveLength(14)
    expect(front).not.toContain('pp-hatched')
    const back = render(60, 0)
    expect(back).not.toContain('pp-cell-line')
    expect(back).toContain('pp-hatched')
  })

  it('disegna 4 sostegni e le lettere prima del pannello', () => {
    const html = render(35, 180)
    expect(html.match(/class="pp-post"/g)).toHaveLength(4)
    expect(html.indexOf('class="pp-letter"')).toBeLessThan(html.indexOf('class="pp-cells"'))
  })

  it('lettere sempre dentro il riquadro, per ogni posa', () => {
    for (let tilt = 0; tilt <= 90; tilt += 15) {
      for (let az = 0; az < 360; az += 15) {
        const html = render(tilt, az)
        for (const m of html.matchAll(/class="pp-letter" x="([-\d.]+)" y="([-\d.]+)"/g)) {
          expect(Number(m[1])).toBeGreaterThanOrEqual(12)
          expect(Number(m[1])).toBeLessThanOrEqual(628)
          expect(Number(m[2])).toBeGreaterThanOrEqual(14)
          expect(Number(m[2])).toBeLessThanOrEqual(378)
        }
        expect(html).not.toContain('NaN')
      }
    }
  })
})
