import { Languages, X } from 'lucide-react'
import {
  communityGlossary,
  communityLanguages,
  getCommunityRiskSummary,
  type CommunityLanguage,
} from '../data/communityGlossary'
import type { HazardFilter } from '../types'

interface CommunityGlossaryProps {
  language: CommunityLanguage
  region: string
  riskLevel: 'Low' | 'Moderate' | 'High' | 'Critical'
  hazard: HazardFilter
  year: number
  observationCount: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onLanguageChange: (language: CommunityLanguage) => void
}

export function CommunityGlossary({
  language,
  region,
  riskLevel,
  hazard,
  year,
  observationCount,
  open,
  onOpenChange,
  onLanguageChange,
}: CommunityGlossaryProps) {
  const summary = getCommunityRiskSummary(
    language,
    region,
    riskLevel,
    hazard,
    year,
    observationCount,
  )

  return (
    <div className="glossary-switcher">
      <button
        aria-controls="community-glossary-panel"
        aria-label={`Open South African language and community glossary; current language ${language}`}
        aria-expanded={open}
        className="glossary-trigger"
        onClick={() => onOpenChange(!open)}
        type="button"
      >
        <Languages size={14} />
        <span>Glossary · {language.toUpperCase()}</span>
      </button>
      <section
        aria-label="South African language and community glossary"
        className="glossary-popover panel"
        hidden={!open}
        id="community-glossary-panel"
      >
          <div className="glossary-heading">
            <div>
              <p className="panel-kicker">CLIMATE JUSTICE CHARTER</p>
              <h2>South African Language & Community Glossary</h2>
            </div>
            <button aria-label="Close glossary" className="quiet-icon" onClick={() => onOpenChange(false)} type="button">
              <X size={14} />
            </button>
          </div>
          <label className="glossary-language">
            <span>Summary language</span>
            <select
              aria-label="Community risk summary language"
              onChange={(event) => onLanguageChange(event.target.value as CommunityLanguage)}
              value={language}
            >
              {communityLanguages.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <div className="glossary-risk-summary">
            <strong>Regional risk summary</strong>
            <p>{summary}</p>
          </div>
          <dl className="glossary-terms">
            {communityGlossary.map((item) => (
              <div key={item.term}>
                <dt>{item.translations[language]}</dt>
                <dd><span>{item.term} · </span>{item.explanation}</dd>
              </div>
            ))}
          </dl>
          <p className="glossary-review-note">
            Working community glossary. Translations are starting points and should be reviewed with local language speakers.
          </p>
      </section>
    </div>
  )
}
