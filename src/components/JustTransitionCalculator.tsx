import { useState } from 'react'
import type { RegionalAssessment } from '../types'

interface CostAssumptions {
  healthCostRate: number
  waterDegradationRate: number
  strandedAssetRate: number
  transitionFunding: number
}

const defaultAssumptions: CostAssumptions = {
  healthCostRate: 420,
  waterDegradationRate: 310,
  strandedAssetRate: 720,
  transitionFunding: 120,
}

const fields: { key: keyof CostAssumptions; label: string; max: number }[] = [
  { key: 'healthCostRate', label: 'Health externality rate · Rm per pressure index', max: 1500 },
  { key: 'waterDegradationRate', label: 'Water degradation rate · Rm per pressure index', max: 1500 },
  { key: 'strandedAssetRate', label: 'Stranded-asset exposure rate · Rm', max: 2500 },
  { key: 'transitionFunding', label: 'Community transition programme · Rm', max: 1000 },
]

interface JustTransitionCalculatorProps {
  assessment: RegionalAssessment
}

export function JustTransitionCalculator({ assessment }: JustTransitionCalculatorProps) {
  const [assumptions, setAssumptions] = useState(defaultAssumptions)
  const region = assessment.region
  const healthCost = assumptions.healthCostRate * region.extractivePressure
  const waterCost = assumptions.waterDegradationRate * region.extractivePressure
  const strandedAssetRisk = assumptions.strandedAssetRate * region.fossilEmploymentDependence
  const transitionCapacity = region.workerTransitionPotential
  const jobs = Math.round(assumptions.transitionFunding * transitionCapacity * 2.4)
  const households = Math.round(assumptions.transitionFunding * transitionCapacity * 5.2)
  const hectares = Math.round(assumptions.transitionFunding * transitionCapacity * 1.7)

  return (
    <section className="transition-panel panel">
      <div className="panel-heading compact-heading">
        <div>
          <p className="panel-kicker">ECOLOGICAL DEBT · JUST TRANSITION</p>
          <h3>{region.name} transition scenarios</h3>
        </div>
      </div>
      <p className="accountability-intro">
        Adjust the assumptions to compare extractive externality proxies with socially owned
        alternatives. All rates and outputs are illustrative, not verified economic estimates.
      </p>
      <div className="transition-columns">
        <section className="transition-side externalities">
          <h4>Extractive externality proxies</h4>
          <div className="transition-output"><span>Estimated health costs</span><strong>R{Math.round(healthCost)}m</strong></div>
          <div className="transition-output"><span>Water-table degradation</span><strong>R{Math.round(waterCost)}m</strong></div>
          <div className="transition-output"><span>Stranded-asset exposure</span><strong>R{Math.round(strandedAssetRisk)}m</strong></div>
          <small>Pressure index {(region.extractivePressure * 100).toFixed(0)}% · fossil-job dependence {(region.fossilEmploymentDependence * 100).toFixed(0)}%</small>
        </section>
        <section className="transition-side alternatives">
          <h4>Community-owned alternatives</h4>
          <div className="transition-output"><span>Potential local jobs</span><strong>{jobs.toLocaleString()}</strong></div>
          <div className="transition-output"><span>Households electrified</span><strong>{households.toLocaleString()}</strong></div>
          <div className="transition-output"><span>Hectares restored</span><strong>{hectares.toLocaleString()}</strong></div>
          <small>Scaled by worker-transition potential {(transitionCapacity * 100).toFixed(0)}%.</small>
        </section>
      </div>
      <h4 className="subsection-title">Editable scenario assumptions</h4>
      <div className="transition-assumptions">
        {fields.map(({ key, label, max }) => (
          <label key={key}>
            <span>{label}</span>
            <div>
              <input
                aria-label={label}
                min="0"
                max={max}
                onChange={(event) =>
                  setAssumptions((current) => ({ ...current, [key]: Number(event.target.value) }))
                }
                step="5"
                type="number"
                value={assumptions[key]}
              />
              <small>R m</small>
            </div>
          </label>
        ))}
      </div>
      <p className="illustrative-warning">
        Job, household and restoration outputs are simple scenario multipliers for workshop
        comparison. Replace with locally costed, worker-approved project data before use in a
        funding or employment claim.
      </p>
    </section>
  )
}
