import { describe, expect, it } from 'vitest'
import { PVGIS_LINK_LABEL, PVGIS_URL, shadingNote, SOURCE_AFTER_LINK, SOURCE_BEFORE_LINK } from './sourceNote'

describe('shadingNote', () => {
  it('con orizzonte: ombre del terreno sì, edifici e alberi no, spettrale no', () => {
    const text = shadingNote(true)
    expect(text).toContain('Considera le ombre di montagne e colline')
    expect(text).toContain('non quelle di edifici e alberi vicini')
    expect(text).toContain('effetto spettrale (±1 %)')
  })

  it('senza orizzonte: nessuna ombra e nessun effetto spettrale', () => {
    const text = shadingNote(false)
    expect(text).toBe("Non considera le ombre di montagne, colline, edifici e alberi né l'effetto spettrale (±1 %).")
    expect(text).not.toContain('Considera le ombre')
  })

  it('attribuzione di PVGIS approvata dal PO (D17), parola per parola', () => {
    expect(SOURCE_BEFORE_LINK + 'PVGIS' + SOURCE_AFTER_LINK).toBe(
      'Dati: anno meteorologico tipo di PVGIS – © Unione europea, Centro comune di ricerca (JRC)',
    )
    expect(PVGIS_URL).toBe('https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis_en')
  })

  it('il nome accessibile del collegamento inizia con il testo visibile e avvisa della nuova scheda', () => {
    expect(PVGIS_LINK_LABEL).toBe('PVGIS (si apre in una nuova scheda)')
    expect(PVGIS_LINK_LABEL.startsWith('PVGIS')).toBe(true)
  })
})
