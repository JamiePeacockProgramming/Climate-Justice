import type { IdpBudgetAllocations, RegionalAssessment } from '../types'

const allocationFields: {
  key: keyof IdpBudgetAllocations
  label: string
}[] = [
  { key: 'waterMaintenance', label: 'Water & sanitation maintenance' },
  { key: 'settlementStormwater', label: 'Informal settlement stormwater' },
  { key: 'communityRenewables', label: 'Community renewables' },
  { key: 'carbonInfrastructure', label: 'Carbon-intensive infrastructure' },
]

interface BudgetAccountabilityPanelProps {
  assessment: RegionalAssessment
  year: number
  allocations: IdpBudgetAllocations
  onAllocationsChange: (allocations: IdpBudgetAllocations) => void
}

export function BudgetAccountabilityPanel({
  assessment,
  year,
  allocations,
  onAllocationsChange,
}: BudgetAccountabilityPanelProps) {
  const resilienceAllocation =
    allocations.waterMaintenance +
    allocations.settlementStormwater +
    allocations.communityRenewables
  const totalAllocation = resilienceAllocation + allocations.carbonInfrastructure
  const resilienceShare = totalAllocation > 0 ? resilienceAllocation / totalAllocation : 0
  const deficitIndex = Math.round(100 * assessment.score * (1 - resilienceShare))

  const talkingPoints = [
    `For ${assessment.region.name}, publish ward-level allocations for water maintenance, settlement stormwater and community-owned renewables alongside the ${assessment.score.toFixed(2)} screening risk score.`,
    `Explain how the ${Math.round(resilienceShare * 100)}% illustrative resilience share addresses the needs of high-risk informal settlements, rural households and essential services in the ${year} planning horizon.`,
    'Request a public schedule of maintenance backlogs, project locations, procurement milestones and responsible officials, with progress disaggregated by ward and settlement type.',
    'Ask the municipality to disclose the climate-risk rationale, lifecycle costs and transition implications of carbon-intensive infrastructure allocations.',
  ]

  return (
    <section className="accountability-panel panel">
      <div className="panel-heading compact-heading">
        <div>
          <p className="panel-kicker">MUNICIPAL IDP · BUDGET ACCOUNTABILITY</p>
          <h3>Climate justice budget screen</h3>
        </div>
      </div>
      <p className="accountability-intro">
        Compare this region’s screening risk with editable demonstration allocations.
        Amounts below are simulated R millions, not municipal IDP figures.
      </p>
      <div className="budget-risk-summary">
        <div>
          <span>Composite climate risk</span>
          <strong>{assessment.score.toFixed(2)} / 1.00</strong>
        </div>
        <div className={deficitIndex >= 35 ? 'deficit-value elevated' : 'deficit-value'}>
          <span>Climate Justice Deficit proxy</span>
          <strong>{deficitIndex} / 100</strong>
        </div>
      </div>
      <div className="budget-allocation-list">
        {allocationFields.map(({ key, label }) => (
          <label className="budget-allocation" key={key}>
            <span>{label}</span>
            <div>
              <input
                aria-label={`${label} allocation in simulated R millions`}
                min="0"
                max="500"
                onChange={(event) => onAllocationsChange({
                  ...allocations,
                  [key]: Math.min(500, Math.max(0, Number(event.target.value) || 0)),
                })}
                step="1"
                type="number"
                value={allocations[key]}
              />
              <small>R m</small>
            </div>
          </label>
        ))}
      </div>
      <div className="budget-share-track" aria-label={`${Math.round(resilienceShare * 100)} percent of modeled allocation assigned to resilience`}>
        <i style={{ width: `${resilienceShare * 100}%` }} />
      </div>
      <div className="budget-share-caption">
        <span>Resilience & basic services: R{resilienceAllocation}m</span>
        <span>Total modeled: R{totalAllocation}m</span>
      </div>
      <p className="illustrative-warning">
        Deficit proxy = risk × (1 − resilience allocation share). It is a discussion indicator,
        not an audited funding gap or a legal finding.
      </p>
      <h4 className="subsection-title">IDP public participation talking points</h4>
      <ol className="hearing-points">
        {talkingPoints.map((point) => <li key={point}>{point}</li>)}
      </ol>
    </section>
  )
}
