import type {
  HazardFilter,
  IdpBudgetAllocations,
  Archetype,
  Scenario,
  Sector,
  SystemFocus,
  TimeHorizon,
  VulnerabilityWeights,
} from '../types'
import type { ProvenanceCounts } from './provenanceAudit'

export interface ReproducibleCitationInput {
  exportTimestamp: string
  region: string
  province: string
  scenario: Scenario
  year: TimeHorizon
  hazard: HazardFilter
  system: SystemFocus
  compoundShockMode: boolean
  weights: VulnerabilityWeights
  sectors: Sector[]
  archetypes: Archetype[]
  extractivePressureLayer: boolean
  foodChokepointLayer: boolean
  budgetAllocations: IdpBudgetAllocations
  budgetOverridesActive: boolean
  datasetName?: string
  provenance: ProvenanceCounts
}

export interface ReproducibleCitation {
  plainText: string
  bibtex: string
}

function bibtexEscape(value: string): string {
  return value
    .replaceAll('\\', '\\textbackslash{}')
    .replaceAll('{', '\\{')
    .replaceAll('}', '\\}')
    .replaceAll('\n', ' ')
}

export function createReproducibleCitation(
  input: ReproducibleCitationInput,
): ReproducibleCitation {
  const context = [
    `${input.scenario}, ${input.year}`,
    `hazard: ${input.hazard}`,
    `system: ${input.system}`,
    `compound mode: ${input.compoundShockMode ? 'on' : 'off'}`,
    `vulnerability weights: inequality ${input.weights.inequality}/100, gender ${input.weights.gender}/100, services ${input.weights.services}/100`,
    `sectors: ${input.sectors.join(', ') || 'none'}`,
    `household archetypes: ${input.archetypes.join(', ') || 'none'}`,
    `extractives layer: ${input.extractivePressureLayer ? 'on' : 'off'}`,
    `food chokepoint layer: ${input.foodChokepointLayer ? 'on' : 'off'}`,
    `IDP budget: water R${input.budgetAllocations.waterMaintenance}m, stormwater R${input.budgetAllocations.settlementStormwater}m, renewables R${input.budgetAllocations.communityRenewables}m, carbon infrastructure R${input.budgetAllocations.carbonInfrastructure}m${input.budgetOverridesActive ? ' (custom override)' : ' (demonstration defaults)'}`,
    `researcher dataset: ${input.datasetName ?? 'none'}`,
    `provenance metrics: Live ${input.provenance.live}, Cached ${input.provenance.cached}, Unavailable ${input.provenance.unavailable}; Custom Upload ${input.provenance.customUploadRegions} joined region(s)`,
  ].join('; ')
  const title = `South Africa Climate Risk Assessment: ${input.region}, ${input.province}`
  const plainText = `${title}. Exported ${input.exportTimestamp}. Active view: ${context}. Independent screening analysis; verify data and methods before citation or policy use.`
  const citationKey = `south_africa_cra_${input.exportTimestamp.replaceAll(/[^0-9]/g, '').slice(0, 14)}`
  const bibtex = [
    `@misc{${citationKey},`,
    `  title = {${bibtexEscape(title)}},`,
    '  author = {People- and Worker-Driven Climate Justice Risk Platform},',
    `  year = {${input.exportTimestamp.slice(0, 4)}},`,
    `  note = {Export timestamp: ${bibtexEscape(input.exportTimestamp)}. Active view: ${bibtexEscape(context)}},`,
    '  howpublished = {https://cjcm.org.za/},',
    '}',
  ].join('\n')
  return { plainText, bibtex }
}
