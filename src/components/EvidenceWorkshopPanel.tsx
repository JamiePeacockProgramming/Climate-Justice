import { ClipboardCopy, Printer } from 'lucide-react'
import { historicalDisasterBenchmarks } from '../data/historicalBenchmarks'
import type { RegionClimateRecord, RegionalAssessment, Scenario, TimeHorizon } from '../types'

interface EvidenceWorkshopPanelProps {
  assessment: RegionalAssessment
  climate: RegionClimateRecord
  scenario: Scenario
  year: TimeHorizon
  onDownloadSubmission: () => void
  onPrintSubmission: () => void
  onWorkshopPrint: () => void
  activeOverrides: string[]
  unavailableMetrics: string[]
  citationPreview: string
  onCopyCitation: () => void
  actionError?: string
}

export function EvidenceWorkshopPanel({
  assessment,
  climate,
  scenario,
  year,
  onDownloadSubmission,
  onPrintSubmission,
  onWorkshopPrint,
  activeOverrides,
  unavailableMetrics,
  citationPreview,
  onCopyCitation,
  actionError,
}: EvidenceWorkshopPanelProps) {
  const climateComparison = year === 2080
    ? 'No model value supplied for 2080; the dashboard does not extrapolate.'
    : `${scenario} sensitivity setting · Open-Meteo CMIP6 values are not SSP-conditioned.`
  return (
    <section className="evidence-workshop-panel panel">
      <div className="panel-heading compact-heading">
        <div>
          <p className="panel-kicker">EVIDENCE · HISTORICAL CONTEXT · ASSEMBLY</p>
          <h3>Research & community tools</h3>
        </div>
      </div>
      <div className="evidence-current-context">
        <strong>{assessment.region.name} · {year}</strong>
        <span>{climateComparison}</span>
        <span>Temperature anomaly: {climate.projections.temperatureAnomaly.value === null ? 'unavailable' : `${climate.projections.temperatureAnomaly.value > 0 ? '+' : ''}${climate.projections.temperatureAnomaly.value.toFixed(2)} °C`} · {climate.projections.temperatureAnomaly.source} · {climate.projections.temperatureAnomaly.timestamp}</span>
      </div>
      <h4 className="subsection-title">Historical disaster benchmarks</h4>
      <p className="illustrative-warning">
        Historical events provide context, not a direct magnitude or recurrence comparison with
        model projections. Read each cited study’s geography and methods before drawing conclusions.
      </p>
      <div className="benchmark-list">
        {historicalDisasterBenchmarks.map((benchmark) => (
          <article className="benchmark-card" key={benchmark.id}>
            <div className="benchmark-heading">
              <strong>{benchmark.title}</strong>
              <span>{benchmark.period}</span>
            </div>
            <p>{benchmark.context}</p>
            <div className="benchmark-relevance">
              {benchmark.regionId === assessment.region.id
                ? `Regional reference: ${assessment.region.name}`
                : 'Wider South African historical context'}
              {' · '}{benchmark.hazard}
            </div>
            <div className="benchmark-projection-context">
              Active {year} comparison: {benchmark.hazard === 'Drought'
                ? `dry-day change ${climate.projections.consecutiveDryDays.value === null ? 'unavailable' : `${climate.projections.consecutiveDryDays.value > 0 ? '+' : ''}${climate.projections.consecutiveDryDays.value.toFixed(1)} ${climate.projections.consecutiveDryDays.unit}`} · soil moisture ${climate.telemetry.soilMoisture.value === null ? 'unavailable' : `${climate.telemetry.soilMoisture.value.toFixed(3)} m³/m³`}`
                : `heavy-rain event change ${climate.projections.heavyPrecipitationEvents.value === null ? 'unavailable' : `${climate.projections.heavyPrecipitationEvents.value > 0 ? '+' : ''}${climate.projections.heavyPrecipitationEvents.value.toFixed(1)} ${climate.projections.heavyPrecipitationEvents.unit}`}`}
              {' · '}Retrieved {benchmark.hazard === 'Drought'
                ? climate.projections.consecutiveDryDays.timestamp
                : climate.projections.heavyPrecipitationEvents.timestamp}
            </div>
            <a href={benchmark.sourceUrl} rel="noreferrer" target="_blank">{benchmark.sourceLabel}</a>
          </article>
        ))}
      </div>
      <h4 className="subsection-title">Constitutional & policy evidence dossier</h4>
      <p className="accountability-intro">
        Includes Section 24 and Section 234 framing, regional screening results, climate API
        provenance, user-applied equity weights, researcher overlay metadata, observations and
        aligned CJC systemic alternatives.
      </p>
      <section className="export-readiness" aria-label="Pre-export readiness summary">
        <strong>Pre-Export Readiness Summary</strong>
        <span>Active overrides: {activeOverrides.join(' · ')}</span>
        <span>
          Unavailable metrics ({unavailableMetrics.length}): {unavailableMetrics.length
            ? unavailableMetrics.join(', ')
            : 'none'}
        </span>
      </section>
      <div className="evidence-actions">
        <button onClick={onCopyCitation} type="button"><ClipboardCopy size={13} /> Copy Citation</button>
        <button className="evidence-primary" onClick={onDownloadSubmission} type="button">Download Markdown submission</button>
        <button onClick={onPrintSubmission} type="button">Print policy submission</button>
        <button onClick={onWorkshopPrint} type="button"><Printer size={13} /> Workshop print view</button>
      </div>
      {citationPreview && (
        <details className="citation-preview">
          <summary>Plain-text citation & BibTeX-style record</summary>
          <pre>{citationPreview}</pre>
        </details>
      )}
      {actionError && <p className="action-error" role="alert">{actionError}</p>}
      <p className="illustrative-warning">
        The Constitution and cited research are source material; this generated dossier is an
        independent planning aid, not legal advice or an official CJCM submission.
      </p>
    </section>
  )
}
