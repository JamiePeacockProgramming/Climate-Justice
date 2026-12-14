export type Scenario = 'SSP1-2.6' | 'SSP2-4.5' | 'SSP5-8.5'
export type TimeHorizon = 2030 | 2034 | 2050 | 2080
export type HazardFilter =
  | 'All hazards'
  | 'Drought & water scarcity'
  | 'Extreme heat'
  | 'Coastal & inland flooding'
  | 'Wildfire'
export type SystemFocus = 'Human systems' | 'Economic systems' | 'Natural systems'
export type Sector =
  | 'Agriculture'
  | 'Mining & extractives'
  | 'Forestry & biodiversity'
  | 'Coastal & marine'
export type Archetype =
  | 'Informal settlements'
  | 'Rural traditional'
  | 'Urban formal'

export interface VulnerabilityWeights {
  inequality: number
  gender: number
  services: number
}

export interface SnapshotRiskComponents {
  risk: number
  hazard: number
  exposure: number
  vulnerability: number
}

export interface ScenarioSnapshot {
  schemaVersion: 1
  pinnedAt: string
  selectedRegionId: string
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
  datasetName?: string
  byRegion: Record<string, SnapshotRiskComponents>
}

export interface Region {
  id: string
  name: string
  province: string
  center: [number, number]
  footprint: [number, number]
  population: number
  baselineHazardScores: Record<'drought' | 'heat' | 'flood' | 'wildfire', number>
  exposure: Record<'human' | 'economic' | 'natural', number>
  vulnerability: number
  inequality: number
  gender: number
  services: number
  archetypes: Archetype[]
  sectors: Sector[]
  assets: string[]
  extractivePressure: number
  fossilEmploymentDependence: number
  workerTransitionPotential: number
  baselineClimate: {
    temperatureC: number
    precipitationMm: number
    windSpeedKmh: number
    soilMoisture: number
  }
}

export type ClimateDataSource =
  | 'Live API'
  | 'CMIP6 Model Projection'
  | 'Cached Live Data'
  | 'Cached Projection'
  | 'Cached Live Data (Rate-Limited)'
  | 'Cached Projection (Rate-Limited)'
  | 'IPCC AR6 Reference Baseline (Offline Fallback)'
  | 'Baseline Dataset'
  | 'Unavailable'

export interface ClimateMetric {
  value: number | null
  unit: string
  source: ClimateDataSource
  timestamp: string
  latitude: number
  longitude: number
  period?: string
  note?: string
  modelValues?: Record<string, number>
}

export interface RegionClimateRecord {
  regionId: string
  telemetry: {
    temperature: ClimateMetric
    precipitation: ClimateMetric
    windSpeed: ClimateMetric
    soilMoisture: ClimateMetric
  }
  projections: {
    temperatureAnomaly: ClimateMetric
    consecutiveDryDays: ClimateMetric
    extremeHeatDays: ClimateMetric
    heavyPrecipitationEvents: ClimateMetric
  }
  modelAgreement: 'High' | 'Medium' | 'Low'
  models: string[]
  limitations: string[]
}

export interface ResearcherRegionData {
  hazardIndex?: number
  vulnerabilityScore?: number
  sectorExposure?: number
  joinedFeatures: number
}

export interface ResearcherDataset {
  fileName: string
  fileType: 'csv' | 'geojson'
  appliedAt: string
  mappings: {
    regionId: string
    hazardIndex: string
    vulnerabilityScore: string
    sectorExposure: string
  }
  joinedRegionCount: number
  featureCount: number
  matchedRecordCount: number
  skippedRows: number
  invalidNumericCells: number
  normalizedColumns: string[]
  byRegion: Record<string, ResearcherRegionData>
  warnings: string[]
}

export interface AssetFailure {
  asset: string
  year: number
  riskThreshold: number
}

export interface RegionalAssessment {
  region: Region
  score: number
  baseHazardIntensity: number
  hazardIntensity: number
  compoundShockContribution: number
  hazardSource: ClimateDataSource | 'Researcher Dataset'
  exposure: number
  vulnerability: number
  weightsApplied: VulnerabilityWeights
  extractivePressureContribution: number
  foodChokepointIndex: number
  foodChokepointContribution: number
  researcherData?: ResearcherRegionData
  failures: AssetFailure[]
}

export type CjcSystemicStream =
  | 'Food Sovereignty & Solidarity Economy'
  | 'Democratising the Water Commons'
  | 'Socially Owned & Community-Based Renewable Energy'
  | 'Eco-Social Housing & Transition Towns'
  | 'Eco-Mobility & Clean Public Transport'
  | 'Rights of Nature & Multispecies Justice'
  | 'Holistic & Preventative Community Healthcare'
  | 'Ecological Debt & Polluter Accountability'

export interface AssessmentOptions {
  scenario: Scenario
  year: TimeHorizon
  hazard: HazardFilter
  system: SystemFocus
  sectors: Sector[]
  archetypes: Archetype[]
  weights: VulnerabilityWeights
  compoundShockMode: boolean
  extractivePressureLayer: boolean
  foodChokepointLayer: boolean
}

export type AdaptationClassification =
  | 'Engineering/Infrastructure'
  | 'Ecosystem-Based Adaptation'
  | 'Governance/Policy'
  | 'Social Protection'

export interface AdaptationBriefing {
  id: string
  title: string
  justiceStream: CjcSystemicStream
  classification: AdaptationClassification
  mechanism: string
  equityImpact: string
  stakeholders: string[]
  institutionalActors: string[]
  implementationFriction: string
  oversightQuestion: string
  horizon: string
  coBenefits: string[]
  keyRisks: string[]
  priorityScore: number
}

export interface IdpBudgetAllocations {
  waterMaintenance: number
  settlementStormwater: number
  communityRenewables: number
  carbonInfrastructure: number
}

export interface AuditEvent {
  timestamp: string
  action:
    | 'Region selected'
    | 'Scenario switched'
    | 'Dataset uploaded'
    | 'Community observation logged'
    | 'Snapshot pinned'
    | 'Workspace reset'
    | 'Workspace imported'
  detail: string
}

export type CommunityObservationCategory =
  | 'Water Cutoff / Day Zero Stress'
  | 'Food Insecurity / Crop Loss'
  | 'Extreme Heat / Clinic Strain'
  | 'Flooding / Stormwater Failure'
  | 'Mining / Air & Water Pollution'

export interface CommunityObservation {
  id: string
  createdAt: string
  category: CommunityObservationCategory
  municipality: string
  ward: string
  description: string
  severity: 1 | 2 | 3 | 4 | 5
  latitude: number
  longitude: number
}
