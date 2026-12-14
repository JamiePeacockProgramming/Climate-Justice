import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import type { HazardFilter, Scenario, TimeHorizon } from '../types'

const scenarios: { value: Scenario; label: string; short: string }[] = [
  { value: 'SSP1-2.6', label: 'SSP1-2.6 · Low emissions', short: 'SSP1-2.6' },
  { value: 'SSP2-4.5', label: 'SSP2-4.5 · Intermediate', short: 'SSP2-4.5' },
  { value: 'SSP5-8.5', label: 'SSP5-8.5 · High emissions', short: 'SSP5-8.5' },
]

const hazards: HazardFilter[] = [
  'All hazards',
  'Drought & water scarcity',
  'Extreme heat',
  'Coastal & inland flooding',
  'Wildfire',
]

interface ScenarioControlsProps {
  scenario: Scenario
  year: TimeHorizon
  hazard: HazardFilter
  compoundShockMode: boolean
  onScenarioChange: (scenario: Scenario) => void
  onYearChange: (year: TimeHorizon) => void
  onHazardChange: (hazard: HazardFilter) => void
  onCompoundShockChange: (enabled: boolean) => void
}

export function ScenarioControls({
  scenario,
  year,
  hazard,
  compoundShockMode,
  onScenarioChange,
  onYearChange,
  onHazardChange,
  onCompoundShockChange,
}: ScenarioControlsProps) {
  return (
    <div className="scenario-controls">
      <label className="control-select scenario-select">
        <span className="control-caption">SCENARIO</span>
        <span className="select-wrap">
          <select
            aria-label="Climate scenario"
            value={scenario}
            onChange={(event) => onScenarioChange(event.target.value as Scenario)}
          >
            {scenarios.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          <ChevronDown size={14} />
        </span>
      </label>
      <div className="horizon-control" role="group" aria-label="Time horizon">
        <span className="control-caption">TIME HORIZON</span>
        <div className="horizon-options">
          {([2030, 2034, 2050, 2080] as const).map((option) => (
            <button
              aria-label={option === 2034
                ? '2034 milestone: 1.5°C global overshoot and approximately 3°C Southern Africa regional heating'
                : String(option)}
              aria-pressed={year === option}
              className={[
                'horizon-option',
                year === option && 'active',
                option === 2034 && 'horizon-milestone',
              ].filter(Boolean).join(' ')}
              key={option}
              onClick={() => onYearChange(option)}
              title={option === 2034
                ? '2034 · 1.5°C global overshoot / ~3°C Southern Africa regional heating (~2× global warming)'
                : undefined}
              type="button"
            >
              {option === 2034 ? <><span>2034</span><small>1.5° / ~3°</small></> : option}
            </button>
          ))}
        </div>
        <span className="horizon-context">
          2034 milestone: ~2× global warming in Southern Africa
        </span>
      </div>
      <label className="control-select hazard-select">
        <span className="control-caption"><SlidersHorizontal size={10} /> HAZARD</span>
        <span className="select-wrap">
          <select
            aria-label="Primary hazard filter"
            value={hazard}
            onChange={(event) => onHazardChange(event.target.value as HazardFilter)}
          >
            {hazards.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
          <ChevronDown size={14} />
        </span>
      </label>
      <label className="compound-shock-toggle">
        <input
          aria-describedby="compound-shock-explanation"
          checked={compoundShockMode}
          onChange={(event) => onCompoundShockChange(event.target.checked)}
          type="checkbox"
        />
        <span>
          <strong>Compound Shock Mode</strong>
          <small id="compound-shock-explanation">
            Adds a disclosed screening interaction for drought→flood and heat×water stress.
            Climate API observations and projections remain unchanged.
          </small>
        </span>
      </label>
    </div>
  )
}
