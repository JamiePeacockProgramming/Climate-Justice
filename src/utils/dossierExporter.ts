import { historicalDisasterBenchmarks } from '../data/historicalBenchmarks'
import type {
  AdaptationBriefing,
  AuditEvent,
  CommunityObservation,
  IdpBudgetAllocations,
  RegionClimateRecord,
  RegionalAssessment,
  ResearcherDataset,
  Scenario,
  Sector,
  SystemFocus,
  TimeHorizon,
  VulnerabilityWeights,
} from '../types'
import { summarizeProvenance } from './provenanceAudit'

export interface PolicySubmissionInput {
  assessment: RegionalAssessment
  climate?: RegionClimateRecord
  scenario: Scenario
  year: TimeHorizon
  hazard: string
  system: SystemFocus
  primarySector: Sector
  selectedSectors: Sector[]
  weights: VulnerabilityWeights
  compoundShockMode: boolean
  budgetAllocations: IdpBudgetAllocations
  auditLog: AuditEvent[]
  briefings: AdaptationBriefing[]
  observations: CommunityObservation[]
  researcherDataset?: ResearcherDataset
  climateWarnings: string[]
  historicalBenchmarkLayer: boolean
  foodChokepointLayer: boolean
}

function oneLine(value: string): string {
  return value.replaceAll('\r', ' ').replaceAll('\n', ' ').trim()
}

function metricDescription(
  label: string,
  metric: RegionClimateRecord['telemetry']['temperature'] | undefined,
): string {
  if (!metric) return `- ${label}: unavailable (no regional climate record).`
  const value = metric.value === null ? 'unavailable' : `${metric.value} ${metric.unit}`
  const period = metric.period ? `; period ${metric.period}` : ''
  return `- ${label}: ${value}; source ${metric.source}; timestamp ${metric.timestamp}; coordinates ${metric.latitude}, ${metric.longitude}${period}${metric.note ? `; note: ${oneLine(metric.note)}` : ''}.`
}

function observationsSection(
  observations: CommunityObservation[],
  regionName: string,
  province: string,
): string[] {
  if (!observations.length) return ['No community or worker observations are currently stored in this browser.']
  const terms = [regionName.toLowerCase(), province.toLowerCase()]
  return observations.map((observation) => {
    const location = `${observation.municipality} ${observation.ward}`.toLowerCase()
    const possibleMatch = terms.some((term) => location.includes(term))
    return `- ${observation.createdAt} · ${oneLine(observation.category)} · severity ${observation.severity}/5 · ${oneLine(observation.municipality)}${observation.ward ? `, Ward ${oneLine(observation.ward)}` : ''}${possibleMatch ? ' · possible region match by entered location text' : ''}. Description: ${oneLine(observation.description)}. Map pin: ${observation.latitude}, ${observation.longitude}. Community-submitted and not independently verified.`
  })
}

export function createPolicySubmissionMarkdown(input: PolicySubmissionInput): string {
  const {
    assessment,
    climate,
    scenario,
    year,
    hazard,
    system,
    primarySector,
    selectedSectors,
    weights,
    compoundShockMode,
    budgetAllocations,
    auditLog,
    briefings,
    observations,
    researcherDataset,
    climateWarnings,
    historicalBenchmarkLayer,
    foodChokepointLayer,
  } = input
  const region = assessment.region
  const c = climate
  const modelPeriodNote = year === 2080
    ? 'Open-Meteo does not provide 2080 values in this dashboard; no extrapolation is supplied.'
    : 'Open-Meteo CMIP6 values are model outputs and are not SSP-conditioned. The SSP label is a separate dashboard sensitivity setting.'
  const observationsForRegion = observationsSection(observations, region.name, region.province)
  const briefingSections = briefings.flatMap((briefing, index) => [
    `### ${index + 1}. ${oneLine(briefing.title)}`,
    `- CJC systemic alternative: ${briefing.justiceStream}`,
    `- Classification: ${briefing.classification}`,
    `- Implementation mechanism: ${oneLine(briefing.mechanism)}`,
    `- Equity impact: ${oneLine(briefing.equityImpact)}`,
    `- Lead stakeholders: ${briefing.stakeholders.map(oneLine).join(', ')}`,
    `- Institutional / collective actors: ${briefing.institutionalActors.map(oneLine).join(', ')}`,
    `- Key implementation friction: ${oneLine(briefing.implementationFriction)}`,
    `- Oversight / community assembly question: ${oneLine(briefing.oversightQuestion)}`,
    `- Horizon: ${oneLine(briefing.horizon)}`,
    `- Co-benefits: ${briefing.coBenefits.map(oneLine).join('; ')}`,
    `- Key risks: ${briefing.keyRisks.map(oneLine).join('; ')}`,
  ])
  const benchmarkSources = historicalDisasterBenchmarks.map(
    (benchmark) => `- ${benchmark.sourceLabel}: ${benchmark.sourceUrl}`,
  )
  const provenance = summarizeProvenance(c, researcherDataset)
  const auditLines = auditLog.length
    ? auditLog.map((event) =>
        `- ${event.timestamp} · ${oneLine(event.action)} · ${oneLine(event.detail)}`,
      )
    : ['- No region, scenario, upload or community-log actions recorded this session.']

  return [
    '# Constitutional & Policy Evidence Submission',
    '',
    `**Prepared:** ${new Date().toISOString()}`,
    `**Region:** ${region.name}, ${region.province} · approximate study-area coordinates ${region.center[0]}, ${region.center[1]}`,
    `**Assessment context:** ${scenario} interface setting · ${year} horizon · ${hazard} · ${system} · primary sector ${primarySector}`,
    '',
    '> Independent, CJC-aligned planning aid. This generated material is not legal advice, an official CJCM position, a statutory finding, or a verified municipal assessment. Study-area geometry and regional baseline proxies are illustrative.',
    '',
    '## Constitutional framing',
    '',
    'Section 24 of the Constitution recognizes the right to an environment that is not harmful to health or well-being and requires environmental protection for present and future generations. Section 234 provides that Parliament may adopt charters consistent with the Constitution. This dossier uses those provisions as a civic-policy framing; it does not claim that the Climate Justice Charter has been adopted as a statutory charter under section 234.',
    '',
    '## Regional screening results',
    '',
    `- Composite risk R: ${assessment.score.toFixed(4)} on a normalized 0–1 scale (${(assessment.score * 100).toFixed(1)} / 100).`,
    `- Risk components: H ${assessment.hazardIntensity.toFixed(4)} × E ${assessment.exposure.toFixed(4)} × V ${assessment.vulnerability.toFixed(4)} = R ${assessment.score.toFixed(4)}.`,
    `- Single-hazard H: ${assessment.baseHazardIntensity.toFixed(4)}; compound interaction increment: ${assessment.compoundShockContribution.toFixed(4)}; Compound Shock Mode ${compoundShockMode ? 'active' : 'inactive'}.`,
    `- Hazard source: ${assessment.hazardSource}; active system: ${system}; sector filter: ${selectedSectors.join(', ') || 'none selected'}.`,
    `- Primary sector: ${primarySector}; regional sector baseline: ${region.sectors.join(', ')}; selected-system exposure proxy: ${(region.exposure[system === 'Human systems' ? 'human' : system === 'Economic systems' ? 'economic' : 'natural'] / 100).toFixed(2)}.`,
    `- Extractive pressure layer: ${assessment.extractivePressureContribution > 0 ? 'active' : 'inactive'}; added exposure contribution ${assessment.extractivePressureContribution.toFixed(4)}. Underlying extractives, jobs and transition indicators are illustrative proxies, not verified inventories.`,
    `- Food sovereignty chokepoint overlay: ${foodChokepointLayer ? 'active' : 'inactive'}; index ${(assessment.foodChokepointIndex * 100).toFixed(1)}/100 and exposure contribution ${assessment.foodChokepointContribution.toFixed(4)}. This links agricultural water stress to vulnerability/inequality proxies and is not a measured food-insecurity rate.`,
    `- Historical disaster benchmark map layer: ${historicalBenchmarkLayer ? 'active' : 'inactive'}; historical event evidence is contextual and is not directly comparable in magnitude or recurrence to projected values.`,
    `- Asset threshold screening: ${assessment.failures.length ? assessment.failures.map((failure) => `${oneLine(failure.asset)} by ${failure.year} (threshold ${failure.riskThreshold.toFixed(2)})`).join('; ') : `no modeled threshold listed by ${year}`}. These are screening thresholds, not engineering failure forecasts.`,
    '',
    '## Climate observations and projections',
    '',
    `- Scenario interface setting: ${scenario}. ${modelPeriodNote}`,
    `- Climate model agreement label: ${c?.modelAgreement ?? 'Low'} across ${c?.models.join(', ') ?? 'no selected model record'}. This is a two-model directional indicator, not an IPCC-calibrated confidence statement.`,
    metricDescription('Current temperature', c?.telemetry.temperature),
    metricDescription('Current precipitation', c?.telemetry.precipitation),
    metricDescription('Current wind speed', c?.telemetry.windSpeed),
    metricDescription('Current shallow soil moisture', c?.telemetry.soilMoisture),
    metricDescription('Mean temperature anomaly', c?.projections.temperatureAnomaly),
    metricDescription('Consecutive dry days change', c?.projections.consecutiveDryDays),
    metricDescription('Extreme heat days change (>35 °C)', c?.projections.extremeHeatDays),
    metricDescription('Heavy precipitation events change (>20 mm/day)', c?.projections.heavyPrecipitationEvents),
    `- Climate API warnings: ${climateWarnings.length ? climateWarnings.map(oneLine).join(' | ') : 'none reported'}.`,
    '',
    '## Equity weights and socioeconomic data boundaries',
    '',
    `The active user-applied screening weights are income/class inequality ${weights.inequality}/100, gender-headed household vulnerability ${weights.gender}/100, and basic-services access ${weights.services}/100.`,
    '',
    'These values are user-selected model weights, not measurements or estimates published by Statistics South Africa. They should be replaced or calibrated using cited, locality-appropriate Stats SA tables and community review before use as empirical socioeconomic findings.',
    researcherDataset
      ? `Researcher overlay: ${oneLine(researcherDataset.fileName)} (${researcherDataset.fileType}); ${researcherDataset.featureCount} uploaded feature(s), ${researcherDataset.joinedRegionCount} joined region(s), applied ${researcherDataset.appliedAt}. Uploaded values are user-supplied and have not been independently validated.`
      : 'No researcher dataset is currently applied.',
    '',
    '## Audit & provenance summary',
    '',
    `- Active overrides: scenario ${scenario}; horizon ${year}; hazard ${hazard}; system ${system}; Compound Shock Mode ${compoundShockMode ? 'on' : 'off'}.`,
    '- Compound screening rule: when enabled, add up to 0.12 × the weaker modeled signal in a drought/flood or heat/water-stress pair, then apply scenario sensitivity; raw climate API metrics are not modified.',
    `- Vulnerability slider overrides: inequality ${weights.inequality}/100; gender ${weights.gender}/100; services ${weights.services}/100.`,
    `- Simulated IDP budget overrides (R millions): water maintenance ${budgetAllocations.waterMaintenance}; settlement stormwater ${budgetAllocations.settlementStormwater}; community renewables ${budgetAllocations.communityRenewables}; carbon-intensive infrastructure ${budgetAllocations.carbonInfrastructure}. These are dashboard inputs, not verified municipal allocations.`,
    `- Selected-region provenance: Live ${provenance.live} metric(s); Cached ${provenance.cached} metric(s); Custom Upload ${provenance.customUploadRegions} joined region(s); Unavailable ${provenance.unavailable} metric(s).`,
    '- Session actions, chronological:',
    ...auditLines,
    '',
    '## Community and worker observations',
    '',
    ...observationsForRegion,
    '',
    '## Climate Justice Charter systemic alternatives',
    '',
    'The following recommendations are context-aware planning options. They are not a claim that the Charter contains only these items or that the proposals have been approved by the cited stakeholders.',
    '',
    ...briefingSections,
    '',
    '## Sources and interpretation',
    '',
    '- Constitution of the Republic of South Africa, 1996 (sections 24 and 234): https://www.justice.gov.za/constitution/SAConstitution-web-eng.pdf',
    '- IPCC AR6 Working Group II, Impacts, Adaptation and Vulnerability: https://www.ipcc.ch/report/ar6/wg2/',
    '- Open-Meteo Forecast API documentation: https://open-meteo.com/en/docs',
    '- Open-Meteo Climate API documentation: https://open-meteo.com/en/docs/climate-api',
    '- Statistics South Africa: https://www.statssa.gov.za/',
    '- SANBI: https://www.sanbi.org/',
    '- Department of Water and Sanitation: https://www.dws.gov.za/',
    '- Climate Justice Charter Movement: https://cjcm.org.za/',
    ...benchmarkSources,
    '',
    '## Limitations',
    '',
    'Regional polygons, baseline socioeconomic attributes, extractive-pressure estimates, transition indicators, asset thresholds and any locally entered budget/calculator figures are illustrative unless separately replaced by verified sources. Compound Shock Mode applies a disclosed screening interaction only; it does not alter source climate metrics and is not a calibrated forecast. Climate API output availability varies by horizon and network response. Community observations are browser-stored submissions and are not independently verified. Validate all evidence, methodology and proposals with local communities, relevant public records and qualified technical reviewers before formal submission.',
  ].join('\n')
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function markdownBodyToHtml(markdown: string): string {
  const output: string[] = []
  let listOpen = false
  for (const rawLine of markdown.split('\n')) {
    const line = escapeHtml(rawLine)
    if (line.startsWith('# ')) {
      if (listOpen) output.push('</ul>')
      listOpen = false
      output.push(`<h1>${line.slice(2)}</h1>`)
    } else if (line.startsWith('## ')) {
      if (listOpen) output.push('</ul>')
      listOpen = false
      output.push(`<h2>${line.slice(3)}</h2>`)
    } else if (line.startsWith('### ')) {
      if (listOpen) output.push('</ul>')
      listOpen = false
      output.push(`<h3>${line.slice(4)}</h3>`)
    } else if (line.startsWith('- ')) {
      if (!listOpen) output.push('<ul>')
      listOpen = true
      output.push(`<li>${line.slice(2)}</li>`)
    } else if (line.startsWith('&gt; ')) {
      if (listOpen) output.push('</ul>')
      listOpen = false
      output.push(`<blockquote>${line.slice(5)}</blockquote>`)
    } else if (line) {
      if (listOpen) output.push('</ul>')
      listOpen = false
      output.push(`<p>${line}</p>`)
    } else if (listOpen) {
      output.push('</ul>')
      listOpen = false
    }
  }
  if (listOpen) output.push('</ul>')
  return output.join('\n')
}

export function downloadPolicySubmission(markdown: string): void {
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'south-africa-climate-justice-policy-submission.md'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export function printPolicySubmission(markdown: string): void {
  const printWindow = window.open('', '_blank')
  if (!printWindow) {
    throw new Error('The printable report window was blocked. Allow pop-ups for this site and try again.')
  }
  printWindow.document.open()
  printWindow.document.write(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Constitutional &amp; Policy Evidence Submission</title>
    <style>
      body { max-width: 860px; margin: 36px auto; padding: 0 28px; color: #17231d; font: 11pt/1.5 Georgia, serif; }
      h1 { font: 700 22pt/1.2 Arial, sans-serif; } h2 { margin-top: 24px; border-bottom: 1px solid #cbd4cd; padding-bottom: 5px; font: 700 15pt Arial, sans-serif; }
      h3 { margin-top: 18px; font: 700 12pt Arial, sans-serif; } li { margin: 4px 0; } blockquote { border-left: 3px solid #789778; margin-left: 0; padding-left: 12px; color: #4a5b50; }
      @media print { body { max-width: none; margin: 0; padding: 0; } h1, h2, h3 { break-after: avoid; } }
    </style>
  </head>
  <body>${markdownBodyToHtml(markdown)}
    <script>window.addEventListener('load', () => window.setTimeout(() => window.print(), 250), { once: true })</script>
  </body>
</html>`)
  printWindow.document.close()
}
