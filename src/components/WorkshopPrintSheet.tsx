import { communityGlossary, communityLanguages, getCommunityRiskSummary } from '../data/communityGlossary'
import { studyAreasGeoJson } from '../data/regions'
import type {
  AdaptationBriefing,
  CommunityObservation,
  RegionClimateRecord,
  RegionalAssessment,
  HazardFilter,
  TimeHorizon,
} from '../types'
import { getRiskLevel } from '../utils/riskEngine'

interface WorkshopPrintSheetProps {
  assessment: RegionalAssessment
  assessments: RegionalAssessment[]
  climate: RegionClimateRecord
  year: TimeHorizon
  hazard: HazardFilter
  observations: CommunityObservation[]
  briefings: AdaptationBriefing[]
  historicalBenchmarkLayer: boolean
  foodChokepointLayer: boolean
}

function mapPoint(longitude: number, latitude: number): [number, number] {
  return [(longitude - 16) * 12.2, (-22 - latitude) * 19]
}

function polygonPath(coordinates: number[][]): string {
  return coordinates
    .map(([longitude, latitude], index) => {
      const [x, y] = mapPoint(longitude, latitude)
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ') + ' Z'
}

export function WorkshopPrintSheet({
  assessment,
  assessments,
  climate,
  year,
  hazard,
  observations,
  briefings,
  historicalBenchmarkLayer,
  foodChokepointLayer,
}: WorkshopPrintSheetProps) {
  const riskLevel = getRiskLevel(assessment.score)
  const regionTerms = [assessment.region.name.toLowerCase(), assessment.region.province.toLowerCase()]
  const localObservations = observations.filter((observation) => {
    const location = `${observation.municipality} ${observation.ward}`.toLowerCase()
    return regionTerms.some((term) => location.includes(term))
  })

  return (
    <section className="workshop-print-sheet" aria-label="Community assembly workshop print summary">
      <header className="workshop-print-header">
        <div>
          <p>PEOPLE- & WORKER-DRIVEN CLIMATE JUSTICE RISK PLATFORM</p>
          <h1>Community Assembly · Regional Risk Brief</h1>
          <strong>{assessment.region.name}, {assessment.region.province}</strong>
        </div>
        <div className={`workshop-risk-chip ${riskLevel.toLowerCase()}`}>
          <span>{riskLevel} screening risk</span>
          <b>{assessment.score.toFixed(2)} / 1.00</b>
        </div>
      </header>
      <div className="workshop-print-grid">
        <section className="workshop-map-card">
          <h2>Regional screening map</h2>
          <svg aria-label={`${assessment.region.name} highlighted on illustrative South Africa study area map`} role="img" viewBox="0 0 220 270">
            {studyAreasGeoJson.features.map((feature) => {
              const regionalAssessment = assessments.find((item) => item.region.id === feature.properties.id)
              const outerRing = feature.geometry.coordinates[0]
              const paths = [polygonPath(outerRing)]
              const selected = feature.properties.id === assessment.region.id
              const level = getRiskLevel(regionalAssessment?.score ?? 0)
              return (
                <g key={feature.properties.id}>
                  {paths.map((path, index) => (
                    <path
                      d={path}
                      fill={selected ? '#d8764b' : ({ Low: '#d9ead9', Moderate: '#f0df9e', High: '#edb18e', Critical: '#dc8f8d' } as const)[level]}
                      key={index}
                      stroke={selected ? '#1a1a1a' : '#59675e'}
                      strokeWidth={selected ? 2.4 : 1}
                    />
                  ))}
                </g>
              )
            })}
          </svg>
          <p>Illustrative study-area footprints, not official administrative boundaries.</p>
          <small>Map layers active: historical benchmarks {historicalBenchmarkLayer ? 'yes' : 'no'} · food chokepoints {foodChokepointLayer ? 'yes' : 'no'}.</small>
        </section>
        <section className="workshop-metrics-card">
          <h2>Key assessment measures</h2>
          <dl>
            <div><dt>Hazard (H)</dt><dd>{assessment.hazardIntensity.toFixed(2)}</dd></div>
            <div><dt>Exposure (E)</dt><dd>{assessment.exposure.toFixed(2)}</dd></div>
            <div><dt>Vulnerability (V)</dt><dd>{assessment.vulnerability.toFixed(2)}</dd></div>
            <div><dt>Horizon / hazard</dt><dd>{year} · {hazard}</dd></div>
            <div><dt>Temperature</dt><dd>{climate.telemetry.temperature.value === null ? 'Unavailable' : `${climate.telemetry.temperature.value.toFixed(1)} °C`}</dd></div>
            <div><dt>Temperature anomaly</dt><dd>{climate.projections.temperatureAnomaly.value === null ? 'Unavailable' : `${climate.projections.temperatureAnomaly.value.toFixed(2)} °C`}</dd></div>
            <div><dt>Dry-day change</dt><dd>{climate.projections.consecutiveDryDays.value === null ? 'Unavailable' : `${climate.projections.consecutiveDryDays.value.toFixed(1)} days`}</dd></div>
            <div><dt>Food chokepoint</dt><dd>{(assessment.foodChokepointIndex * 100).toFixed(0)} / 100 proxy</dd></div>
          </dl>
          <p>Formula: R = H × E × V · normalized screening score, not an official IPCC risk calculation.</p>
          <p>CMIP6 values are not SSP-conditioned. Missing horizons are not extrapolated. Proxies require local verification.</p>
        </section>
      </div>
      <section className="workshop-language-section">
        <h2>Community risk summary · five languages</h2>
        <div className="workshop-language-grid">
          {communityLanguages.map((language) => (
            <p key={language.id}>
              <strong>{language.label}</strong>
              <span>{getCommunityRiskSummary(language.id, assessment.region.name, riskLevel, hazard, year, localObservations.length)}</span>
            </p>
          ))}
        </div>
        <div className="workshop-glossary">
          {communityGlossary
            .filter(({ term }) => ['Food sovereignty', 'Water commons', 'Just transition', 'Ecological debt'].includes(term))
            .map((item) => (
              <div key={item.term}>
                <strong>{item.term}</strong>
                <span>{communityLanguages.map((language) => `${language.label}: ${item.translations[language.id]}`).join(' · ')}</span>
              </div>
            ))}
        </div>
      </section>
      <section className="workshop-alternatives">
        <h2>Prioritized Climate Justice Charter systemic alternatives</h2>
        <div className="workshop-alternative-grid">
          {briefings.map((briefing, index) => (
            <article key={briefing.id}>
              <strong>{String(index + 1).padStart(2, '0')} · {briefing.justiceStream}</strong>
              <span>{briefing.title}</span>
            </article>
          ))}
        </div>
      </section>
      <section className="workshop-observations">
        <h2>Lived community evidence</h2>
        {localObservations.length ? (
          localObservations.map((observation) => (
            <p key={observation.id}>
              <strong>{observation.category} · severity {observation.severity}/5 · {observation.municipality}{observation.ward ? `, Ward ${observation.ward}` : ''}</strong>
              <span>{observation.description}</span>
              <small>Community-submitted and not independently verified · {observation.createdAt}</small>
            </p>
          ))
        ) : (
          <p>No community observation is currently tagged to this region. A blank section is not evidence that no impacts are occurring.</p>
        )}
      </section>
      <footer>
        Climate Justice Charter and South African Constitution framing, including sections 24 and 234.
        Independent planning aid · not legal advice · not CJCM-endorsed · validate with local assemblies.
      </footer>
    </section>
  )
}
