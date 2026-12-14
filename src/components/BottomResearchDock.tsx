import { useMemo, useState, type KeyboardEvent } from 'react'
import {
  ArrowDown,
  ArrowRight,
  Maximize2,
  Minimize2,
} from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ComponentErrorBoundary } from './ComponentErrorBoundary'
import type {
  AssessmentOptions,
  ClimateMetric,
  Region,
  RegionClimateRecord,
  RegionalAssessment,
  Scenario,
  TimeHorizon,
} from '../types'
import { calculateRegionalRisk } from '../utils/riskEngine'

const pathways: { scenario: Scenario; color: string }[] = [
  { scenario: 'SSP1-2.6', color: '#74b98a' },
  { scenario: 'SSP2-4.5', color: '#d8b65b' },
  { scenario: 'SSP5-8.5', color: '#e17d4e' },
]

const horizons: { year: number; label: string }[] = [
  { year: 2020, label: 'Baseline' },
  { year: 2030, label: '2030' },
  { year: 2034, label: '2034' },
  { year: 2050, label: '2050' },
  { year: 2080, label: '2080' },
]

const resilienceAllocationShare = (68 + 24 + 18) / (68 + 24 + 18 + 42)

interface BottomResearchDockProps {
  assessment: RegionalAssessment
  assessments: RegionalAssessment[]
  climate?: RegionClimateRecord
  scenario: Scenario
  hazard: AssessmentOptions['hazard']
  system: AssessmentOptions['system']
  primarySector: AssessmentOptions['sectors'][number]
  options: AssessmentOptions
  selectedRegionId: string
  collapsed: boolean
  onToggleCollapsed: () => void
  onRegionSelect: (region: Region) => void
}

interface TrajectoryPoint {
  year: number
  label: string
  [key: string]: number | string | null
}

function isProjection(metric?: ClimateMetric): metric is ClimateMetric {
  return Boolean(
    metric &&
      metric.value !== null &&
      (metric.source === 'CMIP6 Model Projection' ||
      metric.source === 'Cached Projection' ||
        metric.source === 'Cached Projection (Rate-Limited)'),
  )
}

function matchesHorizon(metric: ClimateMetric | undefined, year: number): metric is ClimateMetric {
  if (!isProjection(metric)) return false
  if (year === 2030 || year === 2034) return metric.period?.includes('2025') === true
  if (year === 2050) return metric.period?.includes('2040') === true
  return false
}

function hazardProjectionAvailable(
  climate: RegionClimateRecord | undefined,
  hazard: AssessmentOptions['hazard'],
  year: number,
): boolean {
  if (!climate || year === 2080) return false
  const projections = climate.projections
  const available = (metric: ClimateMetric) => matchesHorizon(metric, year)
  switch (hazard) {
    case 'Drought & water scarcity':
      return available(projections.consecutiveDryDays)
    case 'Extreme heat':
      return available(projections.temperatureAnomaly) || available(projections.extremeHeatDays)
    case 'Coastal & inland flooding':
      return available(projections.heavyPrecipitationEvents)
    case 'Wildfire':
      return available(projections.temperatureAnomaly) && available(projections.consecutiveDryDays)
    case 'All hazards':
      return Object.values(projections).every(available)
  }
}

function metricText(metric: ClimateMetric | undefined, digits = 2): string {
  if (!metric || metric.value === null) return 'Unavailable'
  return `${metric.value.toFixed(digits)} ${metric.unit}`.trim()
}

function getThresholdFailure(
  assessment: RegionalAssessment,
  pattern: RegExp,
): RegionalAssessment['failures'][number] | undefined {
  return assessment.failures.find((failure) => pattern.test(failure.asset))
}

function provinceBenchmarks(assessments: RegionalAssessment[]) {
  const byProvince = new Map<string, RegionalAssessment[]>()
  for (const assessment of assessments) {
    const provinceAssessments = byProvince.get(assessment.region.province) ?? []
    provinceAssessments.push(assessment)
    byProvince.set(assessment.region.province, provinceAssessments)
  }

  return [...byProvince.entries()]
    .map(([province, areas]) => {
      const population = areas.reduce((total, area) => total + area.region.population, 0)
      const populationWeighted = (value: (area: RegionalAssessment) => number) =>
        areas.reduce((total, area) => total + value(area) * area.region.population, 0) /
        Math.max(1, population)
      const representative = [...areas].sort(
        (left, right) => right.region.population - left.region.population,
      )[0]
      return {
        province,
        areas,
        representative,
        risk: populationWeighted((area) => area.score),
        vulnerability: populationWeighted((area) => area.vulnerability),
        deficit: populationWeighted((area) =>
          area.score * (1 - resilienceAllocationShare),
        ),
      }
    })
    .sort((left, right) => left.province.localeCompare(right.province))
}

function trajectoryPoints(
  assessment: RegionalAssessment,
  climate: RegionClimateRecord | undefined,
  options: AssessmentOptions,
): TrajectoryPoint[] {
  const baseline = calculateRegionalRisk(
    assessment.region,
    { ...options, scenario: 'SSP2-4.5', year: 2050 },
    undefined,
    assessment.researcherData,
  )
  const baselineTemperature = 0

  return horizons.map(({ year, label }) => {
    const point: TrajectoryPoint = { year, label }
    if (year === 2020) {
      pathways.forEach(({ scenario }) => {
        point[`${scenario}-risk`] = baseline.score
        point[`${scenario}-temperature`] = baselineTemperature
      })
      return point
    }

    const hasHazardProjection = hazardProjectionAvailable(climate, options.hazard, year)
    const temperatureMetric = climate?.projections.temperatureAnomaly
    const hasTemperatureProjection = matchesHorizon(temperatureMetric, year)
    pathways.forEach(({ scenario }) => {
      point[`${scenario}-risk`] = hasHazardProjection
        ? calculateRegionalRisk(
            assessment.region,
            { ...options, scenario, year: year as TimeHorizon },
            climate,
            assessment.researcherData,
          ).score
        : null
      point[`${scenario}-temperature`] = hasTemperatureProjection
        ? temperatureMetric.value
        : null
    })
    return point
  })
}

function NexusStage({
  number,
  title,
  detail,
  metric,
  pillar,
}: {
  number: number
  title: string
  detail: string
  metric: string
  pillar: string
}) {
  return (
    <article className="nexus-stage">
      <div className="nexus-stage-heading">
        <span>{String(number).padStart(2, '0')}</span>
        <strong>{title}</strong>
      </div>
      <p>{detail}</p>
      <div className="nexus-stage-metric">{metric}</div>
      <span className="nexus-pillar-tag">{pillar}</span>
    </article>
  )
}

export function BottomResearchDock({
  assessment,
  assessments,
  climate,
  scenario,
  hazard,
  system,
  primarySector,
  options,
  selectedRegionId,
  collapsed,
  onToggleCollapsed,
  onRegionSelect,
}: BottomResearchDockProps) {
  const [activeTab, setActiveTab] = useState<'trajectory' | 'benchmark' | 'nexus'>('trajectory')
  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    current: typeof activeTab,
  ) => {
    const tabs: typeof activeTab[] = ['trajectory', 'benchmark', 'nexus']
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
  const points = useMemo(
    () => trajectoryPoints(assessment, climate, options),
    [assessment, climate, options],
  )
  const benchmarks = useMemo(() => provinceBenchmarks(assessments), [assessments])
  const projectedAssessment = calculateRegionalRisk(
    assessment.region,
    { ...options, scenario, year: 2080 },
    climate,
    assessment.researcherData,
  )
  const waterFailure = getThresholdFailure(projectedAssessment, /water|supply|catchment/i)
  const agricultureFailure = getThresholdFailure(projectedAssessment, /agric|crop|maize|farm|food/i)
  const temperatureProjection = climate?.projections.temperatureAnomaly
  const dryDaysProjection = climate?.projections.consecutiveDryDays
  const heatDaysProjection = climate?.projections.extremeHeatDays
  const heavyRainProjection = climate?.projections.heavyPrecipitationEvents
  const sourceProjection = [
    temperatureProjection,
    dryDaysProjection,
    heatDaysProjection,
    heavyRainProjection,
  ].find((metric) => isProjection(metric))
  const availableHorizons = horizons.slice(1).map(({ year }) => {
    return {
      year,
      riskAvailable: hazardProjectionAvailable(climate, hazard, year),
      temperatureAvailable: matchesHorizon(temperatureProjection, year),
    }
  })

  return (
    <section className={`bottom-research-dock panel${collapsed ? ' collapsed' : ''}`} aria-label="Bottom Research Dock">
      <header className="research-dock-header">
        <div>
          <p className="panel-kicker">RESEARCH DOCK · {assessment.region.province.toUpperCase()}</p>
          <h3>Regional pathways & justice evidence</h3>
        </div>
        <div className="research-dock-header-actions">
          {!collapsed && <span>{assessment.region.name}</span>}
          <button
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand research dock' : 'Collapse research dock and maximize map'}
            onClick={onToggleCollapsed}
            title={collapsed ? 'Expand research dock' : 'Maximize map'}
            type="button"
          >
            {collapsed ? <Maximize2 size={14} /> : <Minimize2 size={14} />}
          </button>
        </div>
      </header>
      {!collapsed && (
        <>
          <nav className="research-dock-tabs" aria-label="Research dock views" role="tablist">
            <button
              aria-selected={activeTab === 'trajectory'}
              className={activeTab === 'trajectory' ? 'active' : ''}
              id="trajectory-tab"
              onClick={() => setActiveTab('trajectory')}
              onKeyDown={(event) => handleTabKeyDown(event, 'trajectory')}
              role="tab"
              tabIndex={activeTab === 'trajectory' ? 0 : -1}
              type="button"
            >
              SSP Trajectory & Thresholds
            </button>
            <button
              aria-selected={activeTab === 'benchmark'}
              className={activeTab === 'benchmark' ? 'active' : ''}
              id="benchmark-tab"
              onClick={() => setActiveTab('benchmark')}
              onKeyDown={(event) => handleTabKeyDown(event, 'benchmark')}
              role="tab"
              tabIndex={activeTab === 'benchmark' ? 0 : -1}
              type="button"
            >
              Provincial Justice Benchmark
            </button>
            <button
              aria-selected={activeTab === 'nexus'}
              className={activeTab === 'nexus' ? 'active' : ''}
              id="nexus-tab"
              onClick={() => setActiveTab('nexus')}
              onKeyDown={(event) => handleTabKeyDown(event, 'nexus')}
              role="tab"
              tabIndex={activeTab === 'nexus' ? 0 : -1}
              type="button"
            >
              Cascading Impact Nexus
            </button>
          </nav>
          <div className="research-dock-content">
            {activeTab === 'trajectory' && (
            <div aria-labelledby="trajectory-tab" className="trajectory-view" id="trajectory-panel" role="tabpanel" tabIndex={0}>
              <div className="trajectory-chart-heading">
                <div>
                  <strong>Composite risk & regional temperature delta</strong>
                  <span>{assessment.region.name} · active hazard: {hazard}</span>
                </div>
                <small>
                  {sourceProjection?.period
                    ? `Available model window: ${sourceProjection.period}`
                    : 'No CMIP6 projection loaded for the selected window'}
                </small>
              </div>
              <div className="trajectory-legend">
                {pathways.map(({ scenario: pathway, color }) => (
                  <span key={pathway}>
                    <i style={{ background: color }} />
                    {pathway}
                    <b>risk</b>
                    <i className="temperature-line-key" style={{ borderColor: color }} />
                    <b>temperature</b>
                  </span>
                ))}
              </div>
              <div className="trajectory-chart">
                <ComponentErrorBoundary label="Trajectory chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={points} margin={{ top: 16, right: 12, bottom: 4, left: 0 }}>
                    <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="year"
                      domain={[2020, 2080]}
                      ticks={[2020, 2030, 2034, 2050, 2080]}
                      tickFormatter={(value: number) => value === 2020 ? 'Baseline' : String(value)}
                      type="number"
                      tick={{ fill: 'var(--muted)', fontSize: 8 }}
                      axisLine={{ stroke: 'var(--border)' }}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="risk"
                      domain={[0, 1]}
                      tick={{ fill: 'var(--muted)', fontSize: 8 }}
                      axisLine={false}
                      tickLine={false}
                      width={27}
                    />
                    <YAxis
                      yAxisId="temperature"
                      orientation="right"
                      domain={['auto', 'auto']}
                      tick={{ fill: 'var(--muted)', fontSize: 8 }}
                      axisLine={false}
                      tickLine={false}
                      width={32}
                    />
                    <Tooltip
                      contentStyle={{
                        background: 'var(--panel-raised)',
                        border: '1px solid var(--border)',
                        borderRadius: 6,
                        color: 'var(--text)',
                        fontSize: 8,
                      }}
                      labelFormatter={(value) => Number(value) === 2020 ? 'Baseline' : String(value)}
                      formatter={(value, name) => [
                        value === null || value === undefined
                          ? 'Unavailable'
                          : Number(value).toFixed(2),
                        String(name).replaceAll('-risk', ' · composite risk').replaceAll('-temperature', ' · temperature Δ °C'),
                      ]}
                    />
                    {waterFailure && waterFailure.year >= 2020 && waterFailure.year <= 2080 && (
                      <ReferenceLine
                        x={waterFailure.year}
                        stroke="#49a7a0"
                        strokeDasharray="4 3"
                        label={{ value: 'Water Commons Stress', fill: '#49a7a0', fontSize: 7, position: 'insideTopLeft' }}
                      />
                    )}
                    {agricultureFailure && agricultureFailure.year >= 2020 && agricultureFailure.year <= 2080 && (
                      <ReferenceLine
                        x={agricultureFailure.year}
                        stroke="#d7a348"
                        strokeDasharray="4 3"
                        label={{ value: 'Agricultural Viability Limit', fill: '#d7a348', fontSize: 7, position: 'insideTopRight' }}
                      />
                    )}
                    {pathways.map(({ scenario: pathway, color }) => (
                      <Line
                        key={`${pathway}-risk`}
                        yAxisId="risk"
                        type="monotone"
                        dataKey={`${pathway}-risk`}
                        name={pathway}
                        stroke={color}
                        strokeWidth={2}
                        dot={{ r: 2 }}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                    ))}
                    {pathways.map(({ scenario: pathway, color }) => (
                      <Line
                        key={`${pathway}-temperature`}
                        yAxisId="temperature"
                        type="monotone"
                        dataKey={`${pathway}-temperature`}
                        name={`${pathway}-temperature`}
                        stroke={color}
                        strokeWidth={1.5}
                        strokeDasharray="5 4"
                        dot={{ r: 2 }}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                    ))}
                    </LineChart>
                  </ResponsiveContainer>
                </ComponentErrorBoundary>
              </div>
              <div className="trajectory-availability">
                {availableHorizons.map(({ year, riskAvailable, temperatureAvailable }) => (
                  <span className={riskAvailable && temperatureAvailable ? 'available' : 'unavailable'} key={year}>
                    {year}: Risk {riskAvailable ? 'model-window estimate' : 'unavailable'} · ΔT {temperatureAvailable ? 'model-window estimate' : year === 2080 ? 'unavailable · API ends at 2050' : 'unavailable'}
                  </span>
                ))}
              </div>
              <p className="trajectory-method-note">
                Baseline risk is the normalized screening index; unavailable future values are left blank.
                CMIP6 data are not SSP-conditioned: the same regional temperature delta is shown across pathways,
                while only the disclosed risk-engine sensitivity varies by SSP. The 2030/2034 points use the
                API’s 2025–2034 mean when available. Wet-bulb labor risk is unavailable because no WBGT or
                humidity threshold is modeled.
                {' '}Indicative thresholds: {waterFailure
                  ? `Water Commons Stress · ${waterFailure.year}`
                  : 'Water Commons Stress · not crossed in screening'}
                {' · '}{agricultureFailure
                  ? `Agricultural Viability Limit · ${agricultureFailure.year}`
                  : 'Agricultural Viability Limit · not crossed in screening'}.
              </p>
            </div>
            )}

            {activeTab === 'benchmark' && (
            <div aria-labelledby="benchmark-tab" className="benchmark-view" id="benchmark-panel" role="tabpanel" tabIndex={0}>
              <div className="benchmark-view-heading">
                <div>
                  <strong>Nine-province justice benchmark</strong>
                  <span>Population-weighted synthetic study-area screening · click a province to focus its representative municipality</span>
                </div>
                <small>Illustrative 72% resilience allocation assumption</small>
              </div>
              <div className="province-benchmark-strip">
                {benchmarks.map((benchmark) => (
                  <button
                    aria-pressed={benchmark.areas.some((area) => area.region.id === selectedRegionId)}
                    className={benchmark.areas.some((area) => area.region.id === selectedRegionId)
                      ? 'province-benchmark-card selected'
                      : 'province-benchmark-card'}
                    key={benchmark.province}
                    onClick={() => onRegionSelect(benchmark.representative.region)}
                    type="button"
                  >
                    <span className="province-card-name">{benchmark.province}</span>
                    <small>{benchmark.areas.length} study area{benchmark.areas.length === 1 ? '' : 's'}</small>
                    <span className="province-card-metrics">
                      <span><b>Risk</b>{benchmark.risk.toFixed(2)}</span>
                      <span><b>Vulnerability</b>{benchmark.vulnerability.toFixed(2)}</span>
                      <span><b>IDP deficit</b>{(benchmark.deficit * 100).toFixed(0)}/100</span>
                    </span>
                    <i className="province-card-risk-track">
                      <i style={{ width: `${Math.min(100, benchmark.risk * 100)}%` }} />
                    </i>
                    <span className="province-card-focus">Focus {benchmark.representative.region.name} <ArrowRight size={10} /></span>
                  </button>
                ))}
              </div>
              <p className="benchmark-disclaimer">
                Province values are population-weighted summaries of the synthetic study areas available in this dashboard,
                not official provincial statistics or municipal IDP allocations. The IDP deficit is a comparison proxy
                using the same editable-default scenario as the accountability panel.
              </p>
            </div>
            )}

            {activeTab === 'nexus' && (
            <div aria-labelledby="nexus-tab" className="nexus-view" id="nexus-panel" role="tabpanel" tabIndex={0}>
              <div className="nexus-intro">
                <div>
                  <strong>{assessment.region.name} · {hazard} · {system}</strong>
                  <span>Four linked screening stages; values are proxies unless an API provenance label is shown.</span>
                </div>
                <span>{scenario} · {primarySector}</span>
              </div>
              <div className="nexus-flow">
                <NexusStage
                  number={1}
                  title="Climate Driver"
                  detail={`${hazard} signal for ${assessment.region.province}; the selected system is ${system.toLowerCase()}.`}
                  metric={`H ${assessment.hazardIntensity.toFixed(2)} · ${assessment.hazardSource}`}
                  pillar="Climate hazard"
                />
                <ArrowRight className="nexus-arrow" size={16} />
                <NexusStage
                  number={2}
                  title="Catchment & Land-Cover Shock"
                  detail={`Physical stress reaches ${assessment.region.assets.slice(0, 2).join(' and ').toLowerCase()} and the region’s land-cover system.`}
                  metric={`ΔT ${metricText(temperatureProjection)} · dry days ${metricText(dryDaysProjection)}`}
                  pillar="Water commons · rights of nature"
                />
                <ArrowRight className="nexus-arrow" size={16} />
                <NexusStage
                  number={3}
                  title="Sector & Worker Impact"
                  detail={`${primarySector} exposure under ${system.toLowerCase()}, including the region’s livelihood and infrastructure dependencies.`}
                  metric={`E ${assessment.exposure.toFixed(2)} · fossil-job proxy ${Math.round(assessment.region.fossilEmploymentDependence * 100)}%`}
                  pillar="Food sovereignty · just transition"
                />
                <ArrowRight className="nexus-arrow" size={16} />
                <NexusStage
                  number={4}
                  title="Household, Class & Gendered Burden"
                  detail={`Vulnerability is weighted for ${options.archetypes.length ? options.archetypes.join(', ').toLowerCase() : 'no selected household archetype'}.`}
                  metric={`V ${assessment.vulnerability.toFixed(2)} · inequality ${options.weights.inequality}/100 · gender ${options.weights.gender}/100`}
                  pillar="Equity · community protection"
                />
              </div>
              <div className="nexus-source-note">
                <span>Heavy-rain delta: {metricText(heavyRainProjection)}</span>
                <span>Extreme-heat-day delta: {metricText(heatDaysProjection)}</span>
                <span>Worker transition potential: {Math.round(assessment.region.workerTransitionPotential * 100)}% · illustrative proxy</span>
                <span>
                  Regional climate values: {climate?.models.join(' · ') ?? 'Baseline dataset / unavailable API projection'}
                  {' · '}{temperatureProjection?.source ?? 'Baseline Dataset'}
                  {' · retrieved '}{temperatureProjection?.timestamp ?? 'timestamp unavailable'}
                </span>
              </div>
            </div>
            )}
          </div>
        </>
      )}
      {collapsed && (
        <div className="research-dock-collapsed-hint">
          <ArrowDown size={12} /> Research dock collapsed · map maximized
        </div>
      )}
    </section>
  )
}
