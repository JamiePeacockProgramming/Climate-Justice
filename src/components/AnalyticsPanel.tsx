import { useState, type KeyboardEvent } from 'react'
import {
  ArrowDownToLine,
  ArrowUpRight,
  BookOpen,
  ChartNoAxesCombined,
  ChevronDown,
  Download,
  RefreshCw,
  ShieldCheck,
  UsersRound,
  WalletCards,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type {
  AdaptationBriefing,
  AuditEvent,
  HazardFilter,
  IdpBudgetAllocations,
  RegionClimateRecord,
  RegionalAssessment,
  CommunityObservation,
  ResearcherDataset,
  Scenario,
  ScenarioSnapshot,
  Sector,
  SystemFocus,
  TimeHorizon,
  VulnerabilityWeights,
} from '../types'
import { getRiskLevel } from '../utils/riskEngine'
import { summarizeProvenance } from '../utils/provenanceAudit'
import { defaultBudgetAllocations } from '../data/budgetAllocations'
import { BudgetAccountabilityPanel } from './BudgetAccountabilityPanel'
import { CommunityLogsPanel } from './CommunityLogsPanel'
import { EvidenceWorkshopPanel } from './EvidenceWorkshopPanel'
import { JustTransitionCalculator } from './JustTransitionCalculator'

interface AnalyticsPanelProps {
  assessment: RegionalAssessment
  briefings: AdaptationBriefing[]
  climate: RegionClimateRecord
  climateWarnings: string[]
  scenario: Scenario
  hazard: HazardFilter
  system: SystemFocus
  primarySector: Sector
  year: TimeHorizon
  weights: VulnerabilityWeights
  assessments: RegionalAssessment[]
  scenarioSnapshot?: ScenarioSnapshot
  vulnerabilitySensitivity: {
    key: keyof VulnerabilityWeights
    currentWeight: number
    adjustedWeight: number
    adjustedRisk: number
    deltaRisk: number
  }[]
  onPinSnapshot: () => void
  onClearSnapshot: () => void
  activeOverrides: string[]
  unavailableMetrics: string[]
  citationPreview: string
  onCopyCitation: () => void
  compoundShockMode: boolean
  budgetAllocations: IdpBudgetAllocations
  onBudgetAllocationsChange: (allocations: IdpBudgetAllocations) => void
  auditLog: AuditEvent[]
  datasetName?: string
  datasetWarnings: string[]
  communityObservations: CommunityObservation[]
  onExportCommunityObservations: (format: 'json' | 'csv') => void
  onAddObservation: () => void
  researcherDataset?: ResearcherDataset
  historicalBenchmarkLayer: boolean
  foodChokepointLayer: boolean
  onDownloadSubmission: () => void
  onPrintSubmission: () => void
  onWorkshopPrint: () => void
  actionError?: string
  onExport: (format: 'json' | 'csv') => void
  onRefresh: () => void
  refreshing: boolean
}

const barColors = ['#e17d4e', '#81a9a0', '#d2ad54']
const budgetAllocationKeys: (keyof IdpBudgetAllocations)[] = [
  'waterMaintenance',
  'settlementStormwater',
  'communityRenewables',
  'carbonInfrastructure',
]

function metricValue(value: number | null, unit: string, delta = false): string {
  if (value === null || !Number.isFinite(value)) return 'Unavailable'
  const formatted = value.toFixed(2)
  const signed = delta && value > 0 ? `+${formatted}` : formatted
  return `${signed} ${unit}`
}

function coordinateText(metric: RegionClimateRecord['telemetry']['temperature']): string {
  return `${metric.latitude.toFixed(6)}, ${metric.longitude.toFixed(6)}`
}

function MetricCard({
  label,
  metric,
  delta = false,
}: {
  label: string
  metric: RegionClimateRecord['telemetry']['temperature']
  delta?: boolean
}) {
  const timestampLabel = metric.source === 'Unavailable'
    ? `${metric.period ?? 'Projection'} · no API timestamp`
    : metric.source === 'Cached Projection (Rate-Limited)'
    ? `${metric.period ?? 'Model period'} · cached ${metric.timestamp} · HTTP 429 fallback`
    : metric.source === 'Cached Projection'
      ? `${metric.period ?? 'Model period'} · cached ${metric.timestamp}`
    : metric.source === 'Cached Live Data (Rate-Limited)'
      ? `Cached ${metric.timestamp} · HTTP 429 fallback`
      : metric.source === 'Cached Live Data'
        ? `Cached ${metric.timestamp}`
      : metric.source === 'CMIP6 Model Projection'
        ? `${metric.period ?? 'Model period'} · retrieved ${metric.timestamp}`
        : metric.source === 'IPCC AR6 Reference Baseline (Offline Fallback)'
          ? `${metric.period ?? 'Reference period'} · static reference`
        : metric.source === 'Live API'
          ? `Observed ${metric.timestamp}`
          : `Baseline snapshot ${metric.timestamp}`

  return (
    <article className="climate-metric-card">
      <div className="climate-metric-title">
        <span>{label}</span>
        <span className={`provenance-badge ${metric.source.toLowerCase().replaceAll(' ', '-').replaceAll(/[()]/g, '')}`}>
          {metric.source}
        </span>
      </div>
      <strong className={metric.value === null ? 'metric-unavailable' : ''}>
        {metricValue(metric.value, metric.unit, delta)}
      </strong>
      <span className="metric-timestamp">{timestampLabel}</span>
      <span className="metric-coordinate">Coordinates {coordinateText(metric)}</span>
      {metric.modelValues && (
        <span className="metric-models">
          {Object.entries(metric.modelValues)
            .map(([model, value]) => `${model.replaceAll('_', '-')} ${value > 0 ? '+' : ''}${value.toFixed(2)}`)
            .join(' · ')}
        </span>
      )}
      {metric.note && <span className="metric-note">{metric.note}</span>}
    </article>
  )
}

export function AnalyticsPanel({
  assessment,
  briefings,
  climate,
  climateWarnings,
  scenario,
  hazard,
  system,
  primarySector,
  year,
  weights,
  assessments,
  scenarioSnapshot,
  vulnerabilitySensitivity,
  onPinSnapshot,
  onClearSnapshot,
  activeOverrides,
  unavailableMetrics,
  citationPreview,
  onCopyCitation,
  compoundShockMode,
  budgetAllocations,
  onBudgetAllocationsChange,
  auditLog,
  datasetName,
  datasetWarnings,
  communityObservations,
  onExportCommunityObservations,
  onAddObservation,
  researcherDataset,
  historicalBenchmarkLayer,
  foodChokepointLayer,
  onDownloadSubmission,
  onPrintSubmission,
  onWorkshopPrint,
  actionError,
  onExport,
  onRefresh,
  refreshing,
}: AnalyticsPanelProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'alternatives' | 'budget-transition' | 'community'>('overview')
  const riskLevel = getRiskLevel(assessment.score)
  const provenance = summarizeProvenance(climate, researcherDataset)
  const budgetIsOverridden = budgetAllocationKeys.some((key) =>
    budgetAllocations[key] !== defaultBudgetAllocations[key],
  )
  const chartData = [
    { name: 'Hazard (H)', value: assessment.hazardIntensity, color: barColors[0] },
    { name: 'Exposure (E)', value: assessment.exposure, color: barColors[1] },
    { name: 'Vulnerability (V)', value: assessment.vulnerability, color: barColors[2] },
  ]
  const factorBreakdown = [
    { key: 'Hazard', value: assessment.hazardIntensity, derivative: assessment.exposure * assessment.vulnerability },
    { key: 'Exposure', value: assessment.exposure, derivative: assessment.hazardIntensity * assessment.vulnerability },
    { key: 'Vulnerability', value: assessment.vulnerability, derivative: assessment.hazardIntensity * assessment.exposure },
  ].map((factor) => {
    const adjustedValue = Math.min(1, factor.value + 0.1)
    return {
      ...factor,
      deltaRisk: (adjustedValue - factor.value) * factor.derivative,
    }
  })
  const largestWeightSensitivity = [...vulnerabilitySensitivity]
    .sort((left, right) => Math.abs(right.deltaRisk) - Math.abs(left.deltaRisk))[0]
  const selectedSnapshot = scenarioSnapshot?.byRegion[assessment.region.id]
  const regionSnapshotRows = assessments.map((current) => ({
    current,
    baseline: scenarioSnapshot?.byRegion[current.region.id],
  }))
  const formatDelta = (current: number, baseline: number | undefined) => {
    if (baseline === undefined) return 'Unavailable'
    const delta = Number((current - baseline).toFixed(4))
    return `${delta > 0 ? '+' : ''}${delta.toFixed(4)}`
  }
  const telemetryCards = [
    ['Temperature', climate.telemetry.temperature],
    ['Precipitation', climate.telemetry.precipitation],
    ['Wind speed', climate.telemetry.windSpeed],
    ['Soil moisture · 0–7 cm', climate.telemetry.soilMoisture],
  ] as const
  const projectionCards = [
    ['Mean temperature anomaly', climate.projections.temperatureAnomaly],
    ['Consecutive dry days Δ', climate.projections.consecutiveDryDays],
    ['Extreme heat days Δ · >35 °C', climate.projections.extremeHeatDays],
    ['Heavy precipitation Δ · >20 mm/day', climate.projections.heavyPrecipitationEvents],
  ] as const
  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    current: typeof activeTab,
  ) => {
    const tabs: typeof activeTab[] = ['overview', 'alternatives', 'budget-transition', 'community']
    const currentIndex = tabs.indexOf(current)
    const nextIndex = event.key === 'ArrowRight'
      ? (currentIndex + 1) % tabs.length
      : event.key === 'ArrowLeft'
        ? (currentIndex - 1 + tabs.length) % tabs.length
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : -1
    if (nextIndex < 0) return
    event.preventDefault()
    setActiveTab(tabs[nextIndex])
    event.currentTarget.parentElement
      ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]
      ?.focus()
  }

  return (
    <aside className="analytics-column">
      <nav className="right-panel-tabs" aria-label="Regional analysis tools" role="tablist">
        <button aria-controls="overview-panel" aria-selected={activeTab === 'overview'} className={activeTab === 'overview' ? 'active' : ''} id="overview-tab" onClick={() => setActiveTab('overview')} onKeyDown={(event) => handleTabKeyDown(event, 'overview')} role="tab" tabIndex={activeTab === 'overview' ? 0 : -1} type="button">
          <ChartNoAxesCombined size={13} /> Overview & Timeline
        </button>
        <button aria-controls="alternatives-panel" aria-selected={activeTab === 'alternatives'} className={activeTab === 'alternatives' ? 'active' : ''} id="alternatives-tab" onClick={() => setActiveTab('alternatives')} onKeyDown={(event) => handleTabKeyDown(event, 'alternatives')} role="tab" tabIndex={activeTab === 'alternatives' ? 0 : -1} type="button">
          <BookOpen size={13} /> CJC Alternatives
        </button>
        <button aria-controls="budget-transition-panel" aria-selected={activeTab === 'budget-transition'} className={activeTab === 'budget-transition' ? 'active' : ''} id="budget-transition-tab" onClick={() => setActiveTab('budget-transition')} onKeyDown={(event) => handleTabKeyDown(event, 'budget-transition')} role="tab" tabIndex={activeTab === 'budget-transition' ? 0 : -1} type="button">
          <WalletCards size={13} /> IDP Budget & Transition
        </button>
        <button aria-controls="community-panel" aria-selected={activeTab === 'community'} className={activeTab === 'community' ? 'active' : ''} id="community-tab" onClick={() => setActiveTab('community')} onKeyDown={(event) => handleTabKeyDown(event, 'community')} role="tab" tabIndex={activeTab === 'community' ? 0 : -1} type="button">
          <UsersRound size={13} /> Community Logs
        </button>
      </nav>
      <div className="analytics-tab-content">
      <div aria-labelledby="overview-tab" className="analytics-risk-content" hidden={activeTab !== 'overview'} id="overview-panel" role="tabpanel" tabIndex={0}>
      <section className="analytics-panel panel">
        <div className="panel-heading">
          <div>
            <p className="panel-kicker">REGIONAL ANALYTICS</p>
            <h3>Risk profile</h3>
          </div>
          <span className={`risk-pill ${riskLevel.toLowerCase()}`}>
            <span className="risk-pill-dot" />{riskLevel}
          </span>
        </div>
        <div className="region-stat">
          <div>
            <span className="stat-label">{assessment.region.province}</span>
            <strong>{assessment.region.name}</strong>
          </div>
          <div className="score-display">
            <strong>{assessment.score.toFixed(2)}</strong>
            <span>RISK INDEX · 0–1</span>
          </div>
        </div>
        <div className="risk-chart">
          <div className="chart-caption">
            <span>Risk components</span>
            <span className="chart-scale">NORMALIZED · 0–1</span>
          </div>
          <ResponsiveContainer width="100%" height={130}>
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 0, right: 12, bottom: 0, left: 0 }}
              barCategoryGap={13}
            >
              <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
              <XAxis domain={[0, 1]} hide type="number" />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--muted)', fontSize: 9 }}
                type="category"
                dataKey="name"
                width={102}
              />
              <Tooltip
                cursor={{ fill: 'var(--chart-cursor)' }}
                contentStyle={{
                  background: 'var(--panel-raised)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  color: 'var(--text)',
                  fontSize: 11,
                }}
                formatter={(value) => Number(value).toFixed(2)}
              />
              <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={9}>
                {chartData.map((item) => <Cell fill={item.color} key={item.name} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <section className="factor-sensitivity-card" aria-label="Factor contribution and sensitivity analysis">
          <div className="factor-card-heading">
            <div>
              <strong>Factor Contribution & Sensitivity</strong>
              <span>R = H × E × V · normalized 0–1</span>
            </div>
            <span>SCREENING</span>
          </div>
          <div className="factor-breakdown-grid">
            <div className="factor-breakdown-header"><span>Factor</span><span>Active</span><span>∂R / ∂factor</span><span>ΔR if +0.10</span></div>
            {factorBreakdown.map((factor) => (
              <div className="factor-breakdown-row" key={factor.key}>
                <strong>{factor.key}</strong>
                <span>{factor.value.toFixed(3)}</span>
                <span>{factor.derivative.toFixed(3)}</span>
                <span>{factor.deltaRisk > 0 ? '+' : ''}{factor.deltaRisk.toFixed(4)}</span>
              </div>
            ))}
          </div>
          <p>Marginal effects are conditional on the other active factors; they are not additive shares of R.</p>
          <div className="weight-sensitivity">
            <strong>Vulnerability-slider check · +0.10 normalized (capped at 1.00)</strong>
            {vulnerabilitySensitivity.map((item) => (
              <span key={item.key}>
                {item.key === 'inequality' ? 'Income/class inequality' : item.key === 'gender' ? 'Gender-headed household' : 'Basic services'}
                {' '}· {item.currentWeight} → {item.adjustedWeight}/100 · ΔR {item.deltaRisk > 0 ? '+' : ''}{item.deltaRisk.toFixed(4)}
              </span>
            ))}
            {largestWeightSensitivity && (
              <b>
                Largest absolute change: {largestWeightSensitivity.key} ({largestWeightSensitivity.deltaRisk > 0 ? '+' : ''}{largestWeightSensitivity.deltaRisk.toFixed(4)} R).
              </b>
            )}
          </div>
        </section>
        <section className="snapshot-comparison-card" aria-label="Scenario snapshot comparison">
          <div className="snapshot-heading">
            <div>
              <strong>Compare A vs. B</strong>
              <span>Snapshot A is a pinned baseline; B is the active view. Deltas are B − A.</span>
            </div>
            <div className="snapshot-actions">
              <button onClick={onPinSnapshot} type="button">{scenarioSnapshot ? 'Replace Snapshot A' : 'Pin Snapshot A'}</button>
              {scenarioSnapshot && <button className="snapshot-clear" onClick={onClearSnapshot} type="button">Clear A</button>}
            </div>
          </div>
          {scenarioSnapshot ? (
            <>
              <p className="snapshot-config">
                A pinned {new Date(scenarioSnapshot.pinnedAt).toLocaleString()} · {scenarioSnapshot.scenario} · {scenarioSnapshot.year} · {scenarioSnapshot.hazard} · {scenarioSnapshot.system} · compound {scenarioSnapshot.compoundShockMode ? 'on' : 'off'} · weights {scenarioSnapshot.weights.inequality}/{scenarioSnapshot.weights.gender}/{scenarioSnapshot.weights.services}
                {' '}· sectors {scenarioSnapshot.sectors.join(', ') || 'none'} · household types {scenarioSnapshot.archetypes.join(', ') || 'none'}
                {' '}· extractives {scenarioSnapshot.extractivePressureLayer ? 'on' : 'off'} · food chokepoints {scenarioSnapshot.foodChokepointLayer ? 'on' : 'off'}
                {scenarioSnapshot.datasetName ? ` · dataset ${scenarioSnapshot.datasetName}` : ''}
              </p>
              <div className="snapshot-selected-deltas">
                <strong>{assessment.region.name} · Δ (B − A)</strong>
                {([
                  ['risk', 'Risk'],
                  ['hazard', 'H'],
                  ['exposure', 'E'],
                  ['vulnerability', 'V'],
                ] as const).map(([key, label]) => (
                  <span key={key}>Δ {label} <b>{formatDelta(
                    key === 'risk' ? assessment.score : assessment[key === 'hazard' ? 'hazardIntensity' : key],
                    selectedSnapshot?.[key],
                  )}</b></span>
                ))}
              </div>
              <div className="snapshot-table-wrap">
                <table aria-label="Scenario A versus active scenario risk deltas by region">
                  <thead><tr><th scope="col">Region</th><th scope="col">Δ Risk</th><th scope="col">Δ H</th><th scope="col">Δ E</th><th scope="col">Δ V</th></tr></thead>
                  <tbody>
                    {regionSnapshotRows.map(({ current, baseline }) => (
                      <tr className={current.region.id === assessment.region.id ? 'selected' : ''} key={current.region.id}>
                        <th scope="row">{current.region.name}</th>
                        <td>{formatDelta(current.score, baseline?.risk)}</td>
                        <td>{formatDelta(current.hazardIntensity, baseline?.hazard)}</td>
                        <td>{formatDelta(current.exposure, baseline?.exposure)}</td>
                        <td>{formatDelta(current.vulnerability, baseline?.vulnerability)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="snapshot-empty">Pin the current view as A. The active scenario then becomes B, with signed deltas shown for the selected region and all study regions.</p>
          )}
        </section>
        <div className="profile-footnote">
          <span>Population exposed</span>
          <strong>{(assessment.region.population / 1_000_000).toFixed(2)}m</strong>
          <span className="footnote-divider" />
          <span>Active horizon</span>
          <strong>{year}</strong>
        </div>
        <section className="justice-indicator" aria-label="Ecological debt and just transition readiness">
          <div className="justice-indicator-heading">
            <strong>Ecological Debt & Just Transition Readiness</strong>
            <span>{assessment.extractivePressureContribution > 0 ? 'FACTOR ACTIVE' : 'SCREENING CONTEXT'}</span>
          </div>
          {[
            ['Fossil-job dependence', assessment.region.fossilEmploymentDependence],
            ['Extractive pressure', assessment.region.extractivePressure],
            ['Worker-owned transition potential', assessment.region.workerTransitionPotential],
          ].map(([label, value]) => (
            <div className="justice-meter" key={label as string}>
              <div><span>{label}</span><b>{Math.round(Number(value) * 100)}%</b></div>
              <span className="justice-meter-track">
                <i style={{ width: `${Math.round(Number(value) * 100)}%` }} />
              </span>
            </div>
          ))}
          <p>
            Illustrative planning proxies, not verified employment or ecological-debt statistics.
            Overlay E contribution: +{assessment.extractivePressureContribution.toFixed(2)}.
          </p>
          <p>
            Food-system chokepoint proxy: {(assessment.foodChokepointIndex * 100).toFixed(0)}/100
            {foodChokepointLayer ? ` · E contribution +${assessment.foodChokepointContribution.toFixed(2)}` : ' · layer off'}.
            {' '}Not a measured food-insecurity rate.
          </p>
        </section>
      </section>

      <section className="climate-data-panel panel">
        <div className="panel-heading compact-heading">
          <div>
            <p className="panel-kicker">OPEN-METEO · LIVE + CMIP6</p>
            <h3>Climate observations & projections</h3>
          </div>
          <button
            aria-label="Refresh Open-Meteo data"
            className={`quiet-icon ${refreshing ? 'refreshing' : ''}`}
            disabled={refreshing}
            onClick={onRefresh}
            title="Refresh climate data"
            type="button"
          >
            <RefreshCw size={14} />
          </button>
        </div>
        <div className="climate-subheading">
          <span>Current conditions</span>
          <span>LIVE TELEMETRY</span>
        </div>
        <div className="climate-metrics-grid">
          {telemetryCards.map(([label, metric]) => (
            <MetricCard key={label} label={label} metric={metric} />
          ))}
        </div>
        <div className="climate-subheading projection-subheading">
          <span>CMIP6 change from 1991–2020 baseline</span>
          <span>{year} HORIZON</span>
        </div>
        <div className="climate-metrics-grid">
          {projectionCards.map(([label, metric]) => (
            <MetricCard delta key={label} label={label} metric={metric} />
          ))}
        </div>
        <div className="model-agreement">
          <span>Two-model directional agreement</span>
          <strong className={`agreement-${climate.modelAgreement.toLowerCase()}`}>
            {climate.modelAgreement}
          </strong>
          <span>{climate.models.join(' · ')}</span>
        </div>
        {climate.limitations.length > 0 && (
          <div className="provider-limitations">
            {climate.limitations.slice(0, 2).map((limitation) => <p key={limitation}>{limitation}</p>)}
          </div>
        )}
        {climateWarnings.length > 0 && (
          <div className="climate-warning">
            {climateWarnings.map((warning) => <p key={warning}>{warning}</p>)}
          </div>
        )}
      </section>

      <details className="methodology-panel panel">
        <summary>
          <div>
            <p className="panel-kicker">TRANSPARENT SCREENING MODEL</p>
            <h3>Methodology & formula breakdown</h3>
          </div>
          <ChevronDown size={16} />
        </summary>
        <div className="formula-display">
          <span>R = H × E × V</span>
          <strong>
            {assessment.hazardIntensity.toFixed(2)} × {assessment.exposure.toFixed(2)} × {assessment.vulnerability.toFixed(2)} = {assessment.score.toFixed(2)}
          </strong>
          <small>
            Single-hazard H {assessment.baseHazardIntensity.toFixed(2)} · compound interaction +{assessment.compoundShockContribution.toFixed(2)}
          </small>
        </div>
        <div className="calculation-feedback">
          Synchronous client recalculation · no API request on filter changes · H source: <b>{assessment.hazardSource}</b>
        </div>
        <p className="methodology-copy">
          IPCC AR6 WGII frames climate risk through interacting hazard, exposure and vulnerability.
          This dashboard operationalises that framing as a normalized screening index; it is not an
          official IPCC risk calculation or a substitute for local assessment. Its people- and
          worker-driven framing is aligned with the Climate Justice Charter movement; Constitution
          section 234 permits Parliament to adopt charters consistent with the Constitution.
        </p>
        <p className="methodology-copy">
          The 2034 milestone follows the movement brief's 1.5 °C global overshoot / ~3 °C Southern
          Africa framing (~2× global average). It is a planning milestone, not an Open-Meteo or SSP-specific projection.
        </p>
        <div className="weight-breakdown">
          <span>Inequality weight <b>{weights.inequality}/100</b></span>
          <span>Gender vulnerability <b>{weights.gender}/100</b></span>
          <span>Basic-services weight <b>{weights.services}/100</b></span>
          <span>Scenario sensitivity <b>{scenario}</b></span>
          <span>Extractive exposure add-on <b>+{assessment.extractivePressureContribution.toFixed(2)}</b></span>
          <span>Food-system exposure add-on <b>+{assessment.foodChokepointContribution.toFixed(2)}</b></span>
        </div>
        <div className="methodology-status">
          <span>CMIP6 directional agreement</span>
          <b className={`agreement-${climate.modelAgreement.toLowerCase()}`}>{climate.modelAgreement}</b>
          <small>Two selected models only; agreement is not an IPCC-calibrated confidence statement.</small>
        </div>
        <p className="methodology-copy">
          H source: climate metric or baseline fallback; E: selected system exposure adjusted by
          sector and household filters; V: regional or researcher vulnerability adjusted by the
          active equity weights. The SSP sensitivity factor (0.92 / 1.00 / 1.08) is a disclosed
          dashboard assumption because this Open-Meteo endpoint has no SSP query parameter.
        </p>
        <p className="methodology-copy">
          Compound Shock Mode {compoundShockMode ? 'is active' : 'is inactive'}. When active, the screening H
          component adds up to 0.12 × the weaker modeled signal in a drought→flood pair or a heat×water-stress
          pair (then applies the selected SSP sensitivity). This is an explicit interaction assumption, not a
          calibrated forecast; source API values remain unmodified.
        </p>
        <div className="research-dataset-status">
          Research overlay: <strong>{datasetName ?? 'none applied'}</strong>
          {assessment.researcherData && (
            <span> · {assessment.researcherData.joinedFeatures} joined record(s) · H={assessment.researcherData.hazardIndex?.toFixed(2) ?? '—'}, V={assessment.researcherData.vulnerabilityScore?.toFixed(2) ?? '—'}, sector E={assessment.researcherData.sectorExposure?.toFixed(2) ?? '—'}</span>
          )}
        </div>
        {datasetWarnings.length > 0 && (
          <div className="upload-warning">
            {datasetWarnings.map((warning) => <p key={warning}>{warning}</p>)}
          </div>
        )}
        <div className="source-citations">
          <a href="https://open-meteo.com/en/docs" rel="noreferrer" target="_blank">Open-Meteo Forecast API</a>
          <a href="https://open-meteo.com/en/docs/climate-api" rel="noreferrer" target="_blank">Open-Meteo Climate / CMIP6</a>
          <a href="https://www.statssa.gov.za/" rel="noreferrer" target="_blank">Stats SA</a>
          <a href="https://www.sanbi.org/" rel="noreferrer" target="_blank">SANBI</a>
          <a href="https://www.dws.gov.za/" rel="noreferrer" target="_blank">DWS</a>
          <a href="https://cjcm.org.za/" rel="noreferrer" target="_blank">Climate Justice Charter Movement</a>
          <a href="https://www.justice.gov.za/constitution/SAConstitution-web-eng.pdf" rel="noreferrer" target="_blank">Constitution · sections 24 & 234</a>
          <a href="https://www.ipcc.ch/report/ar6/wg2/" rel="noreferrer" target="_blank">IPCC AR6 WGII</a>
        </div>
      </details>

      <details className="audit-provenance-panel panel">
        <summary>
          <div>
            <p className="panel-kicker">SESSION TRACE</p>
            <h3>Audit & provenance summary</h3>
          </div>
          <ChevronDown size={16} />
        </summary>
        <div className="audit-active-overrides">
          <strong>Active assessment</strong>
          <span>Region: {assessment.region.name}, {assessment.region.province}</span>
          <span>{scenario} · {year} · {hazard} · {system}</span>
          <span>Compound Shock Mode: {compoundShockMode ? 'on' : 'off'}</span>
          <span>Justice weights: inequality {weights.inequality}/100 · gender {weights.gender}/100 · services {weights.services}/100</span>
          <span>Simulated budget: water R{budgetAllocations.waterMaintenance}m · stormwater R{budgetAllocations.settlementStormwater}m · renewables R{budgetAllocations.communityRenewables}m · carbon infrastructure R{budgetAllocations.carbonInfrastructure}m {budgetIsOverridden ? '(custom override)' : '(demonstration defaults)'}</span>
          <span>Custom upload: {researcherDataset ? `${researcherDataset.fileName} · ${researcherDataset.joinedRegionCount} joined region(s)` : 'none applied'}</span>
        </div>
        <div className="audit-provenance-counts" role="group" aria-label="Selected-region data provenance counts">
          <span><b>Live</b>{provenance.live} metrics</span>
          <span><b>Cached</b>{provenance.cached} metrics</span>
          <span><b>Custom Upload</b>{provenance.customUploadRegions} joined regions</span>
          <span><b>Unavailable</b>{provenance.unavailable} metrics</span>
        </div>
        <div className="audit-action-list" role="group" aria-label="Chronological session actions">
          <strong>Recent session actions</strong>
          {auditLog.length > 0 ? (
            <ol>
              {auditLog.slice(-8).map((event, index) => (
                <li key={`${event.timestamp}-${index}`}>
                  <time dateTime={event.timestamp}>{event.timestamp}</time>
                  <b>{event.action}</b>
                  <span>{event.detail}</span>
                </li>
              ))}
            </ol>
          ) : <p>No region, scenario, upload or community-log actions recorded this session.</p>}
        </div>
      </details>

      <section className="timeline-panel panel">
        <div className="panel-heading compact-heading">
          <div>
            <p className="panel-kicker">THRESHOLD WATCH</p>
            <h3>Asset failure timeline</h3>
          </div>
          <span className="scenario-mini">{scenario}</span>
        </div>
        <div className="timeline-list">
          {assessment.failures.length > 0 ? assessment.failures.slice(0, 4).map((failure, index) => (
            <div className="timeline-row" key={`${failure.asset}-${index}`}>
              <div className={`timeline-marker ${index === 0 ? 'earliest' : ''}`} />
              <div className="timeline-copy">
                <strong>{failure.asset}</strong>
                <span>Threshold R ≥ {failure.riskThreshold.toFixed(2)}</span>
              </div>
              <span className="timeline-year">{failure.year}</span>
            </div>
          )) : (
            <div className="timeline-empty">
              <ShieldCheck size={16} />
              <span>No asset thresholds exceeded by {year}.</span>
            </div>
          )}
        </div>
        <p className="timeline-note">Indicative screening thresholds; validate with asset-specific engineering analysis.</p>
      </section>
      </div>

      <div aria-labelledby="alternatives-tab" className="analytics-alternatives-content" hidden={activeTab !== 'alternatives'} id="alternatives-panel" role="tabpanel" tabIndex={0}>
      <section className="responses-panel panel">
        <div className="panel-heading compact-heading">
          <div>
            <p className="panel-kicker">ADAPTATION PATHWAYS</p>
            <h3>CJC systemic transformation streams</h3>
          </div>
          <span className="ranked-label">CONTEXTUAL</span>
        </div>
        <div className="briefing-context">
          {assessment.region.name} · {hazard} · {system} · {primarySector} · {scenario}
        </div>
        <div className="briefing-list">
          {briefings.map((briefing, index) => (
            <article className="briefing-card" key={briefing.id}>
              <div className="briefing-card-heading">
                <span className="response-rank">{String(index + 1).padStart(2, '0')}</span>
                <div>
                  <strong>{briefing.title}</strong>
                  <span className="justice-stream-label">{briefing.justiceStream}</span>
                  <span className="briefing-classification">{briefing.classification}</span>
                </div>
                <span className="briefing-priority">{briefing.priorityScore.toFixed(0)}</span>
              </div>
              <div className="briefing-section">
                <h4>Implementation mechanism</h4>
                <p className="briefing-prose">{briefing.mechanism}</p>
              </div>
              <div className="briefing-section">
                <h4>South African equity & disparity impact</h4>
                <p>{briefing.equityImpact}</p>
              </div>
              <div className="briefing-section">
                <h4>Lead implementing stakeholders</h4>
                <p>{briefing.stakeholders.join(' · ')}</p>
              </div>
              <div className="briefing-section">
                <h4>Institutional / collective actors</h4>
                <p>{briefing.institutionalActors.join(' · ')}</p>
              </div>
              <div className="briefing-section">
                <h4>Key implementation friction</h4>
                <p>{briefing.implementationFriction}</p>
              </div>
              <div className="briefing-section oversight-question">
                <h4>Oversight / community assembly question</h4>
                <p>{briefing.oversightQuestion}</p>
              </div>
              <div className="briefing-section">
                <h4>Implementation horizon</h4>
                <p>{briefing.horizon}</p>
              </div>
              <div className="briefing-columns">
                <div className="briefing-section">
                  <h4>Co-benefits</h4>
                  <ul>{briefing.coBenefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
                </div>
                <div className="briefing-section">
                  <h4>Key risks</h4>
                  <ul>{briefing.keyRisks.map((risk) => <li key={risk}>{risk}</li>)}</ul>
                </div>
              </div>
            </article>
          ))}
        </div>
        <div className="export-row">
          <span><ArrowUpRight size={13} /> {assessment.region.name} research dossier</span>
          <div className="export-actions">
            <button onClick={() => onExport('csv')} type="button">
              <Download size={13} /> CSV
            </button>
            <button className="export-primary" onClick={() => onExport('json')} type="button">
              <ArrowDownToLine size={13} /> JSON
            </button>
          </div>
        </div>
      </section>
      </div>

      <div aria-labelledby="budget-transition-tab" className="analytics-budget-transition-content" hidden={activeTab !== 'budget-transition'} id="budget-transition-panel" role="tabpanel" tabIndex={0}>
        <BudgetAccountabilityPanel
          allocations={budgetAllocations}
          assessment={assessment}
          onAllocationsChange={onBudgetAllocationsChange}
          year={year}
        />
        <JustTransitionCalculator assessment={assessment} />
      </div>
      <div aria-labelledby="community-tab" className="analytics-community-content" hidden={activeTab !== 'community'} id="community-panel" role="tabpanel" tabIndex={0}>
        <EvidenceWorkshopPanel
          assessment={assessment}
          climate={climate}
          scenario={scenario}
          year={year}
          onDownloadSubmission={onDownloadSubmission}
          onPrintSubmission={onPrintSubmission}
          onWorkshopPrint={onWorkshopPrint}
          activeOverrides={activeOverrides}
          unavailableMetrics={unavailableMetrics}
          citationPreview={citationPreview}
          onCopyCitation={onCopyCitation}
          actionError={actionError}
        />
        <CommunityLogsPanel
          observations={communityObservations}
          onExport={onExportCommunityObservations}
          onAddObservation={onAddObservation}
        />
        <div className="active-overlays-note">
          Map layers: historical benchmarks {historicalBenchmarkLayer ? 'on' : 'off'} · food chokepoints {foodChokepointLayer ? 'on' : 'off'}.
          {' '}{communityObservations.length} local observation(s) stored.
          {researcherDataset ? ` Research overlay: ${researcherDataset.fileName}.` : ' No researcher dataset applied.'}
        </div>
      </div>
      </div>
    </aside>
  )
}
