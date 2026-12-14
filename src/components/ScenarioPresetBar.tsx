import { researchScenarioPresets, type ResearchScenarioPreset } from '../data/researchScenarioPresets'

interface ScenarioPresetBarProps {
  onApply: (preset: ResearchScenarioPreset) => void
}

export function ScenarioPresetBar({ onApply }: ScenarioPresetBarProps) {
  return (
    <nav className="scenario-preset-bar" aria-label="Research scenario presets">
      <span className="preset-bar-label">RESEARCH PRESETS</span>
      {researchScenarioPresets.map((preset) => {
        const Icon = preset.icon
        return (
          <button
            aria-label={`Apply ${preset.label} preset`}
            key={preset.id}
            onClick={() => onApply(preset)}
            type="button"
          >
            <Icon size={13} />
            <span>{preset.label}</span>
          </button>
        )
      })}
    </nav>
  )
}
