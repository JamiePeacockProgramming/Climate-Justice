import type {
  Archetype,
  AuditEvent,
  CommunityObservation,
  HazardFilter,
  IdpBudgetAllocations,
  ResearcherDataset,
  Scenario,
  ScenarioSnapshot,
  Sector,
  SystemFocus,
  TimeHorizon,
  VulnerabilityWeights,
} from '../types'
import { isCommunityObservation } from '../services/communityObservations'

export interface WorkspaceSettings {
  selectedRegionId: string
  scenario: Scenario
  year: TimeHorizon
  hazard: HazardFilter
  system: SystemFocus
  weights: VulnerabilityWeights
  sectors: Sector[]
  archetypes: Archetype[]
  compoundShockMode: boolean
  colorblindSafePalette: boolean
  extractivePressureLayer: boolean
  historicalBenchmarkLayer: boolean
  foodChokepointLayer: boolean
}

export interface WorkspaceBackup {
  schemaVersion: 1
  exportedAt: string
  settings: WorkspaceSettings
  budgetAllocations: IdpBudgetAllocations
  researcherDataset: ResearcherDataset | null
  scenarioSnapshot: ScenarioSnapshot | null
  communityObservations: CommunityObservation[]
  auditLog: AuditEvent[]
}

const scenarios: Scenario[] = ['SSP1-2.6', 'SSP2-4.5', 'SSP5-8.5']
const years: TimeHorizon[] = [2030, 2034, 2050, 2080]
const hazards: HazardFilter[] = [
  'All hazards',
  'Drought & water scarcity',
  'Extreme heat',
  'Coastal & inland flooding',
  'Wildfire',
]
const systems: SystemFocus[] = ['Human systems', 'Economic systems', 'Natural systems']
const sectors: Sector[] = [
  'Agriculture',
  'Mining & extractives',
  'Forestry & biodiversity',
  'Coastal & marine',
]
const archetypes: Archetype[] = [
  'Informal settlements',
  'Rural traditional',
  'Urban formal',
]
const auditActions: AuditEvent['action'][] = [
  'Region selected',
  'Scenario switched',
  'Dataset uploaded',
  'Community observation logged',
  'Snapshot pinned',
  'Workspace reset',
  'Workspace imported',
]
const budgetKeys: (keyof IdpBudgetAllocations)[] = [
  'waterMaintenance',
  'settlementStormwater',
  'communityRenewables',
  'carbonInfrastructure',
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteRange(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum
}

function isUniqueOptionArray<T extends string>(
  value: unknown,
  allowed: T[],
): value is T[] {
  return Array.isArray(value) &&
    value.every((item) => typeof item === 'string' && allowed.includes(item as T)) &&
    new Set(value).size === value.length
}

function isVulnerabilityWeights(value: unknown): value is VulnerabilityWeights {
  if (!isRecord(value)) return false
  return ['inequality', 'gender', 'services'].every((key) =>
    Number.isInteger(value[key]) && isFiniteRange(value[key], 0, 100),
  )
}

function isWorkspaceSettings(
  value: unknown,
  regionIds: Set<string>,
): value is WorkspaceSettings {
  if (!isRecord(value)) return false
  return (
    typeof value.selectedRegionId === 'string' &&
    regionIds.has(value.selectedRegionId) &&
    scenarios.includes(value.scenario as Scenario) &&
    years.includes(value.year as TimeHorizon) &&
    hazards.includes(value.hazard as HazardFilter) &&
    systems.includes(value.system as SystemFocus) &&
    isVulnerabilityWeights(value.weights) &&
    isUniqueOptionArray(value.sectors, sectors) &&
    isUniqueOptionArray(value.archetypes, archetypes) &&
    typeof value.compoundShockMode === 'boolean' &&
    typeof value.colorblindSafePalette === 'boolean' &&
    typeof value.extractivePressureLayer === 'boolean' &&
    typeof value.historicalBenchmarkLayer === 'boolean' &&
    typeof value.foodChokepointLayer === 'boolean'
  )
}

function isBudgetAllocations(value: unknown): value is IdpBudgetAllocations {
  return isRecord(value) &&
    budgetKeys.every((key) => isFiniteRange(value[key], 0, 500))
}

function isCommunityObservations(value: unknown): value is CommunityObservation[] {
  return Array.isArray(value) &&
    value.length <= 5_000 &&
    value.every((observation) =>
      isCommunityObservation(observation) &&
      Number.isFinite(Date.parse(observation.createdAt)) &&
      observation.municipality.length <= 200 &&
      observation.ward.length <= 100 &&
      observation.description.length <= 10_000,
    )
}

function isSnapshot(
  value: unknown,
  regionIds: Set<string>,
): value is ScenarioSnapshot {
  if (!isRecord(value)) return false
  if (
    value.schemaVersion !== 1 ||
    typeof value.pinnedAt !== 'string' ||
    !Number.isFinite(Date.parse(value.pinnedAt)) ||
    typeof value.selectedRegionId !== 'string' ||
    !regionIds.has(value.selectedRegionId) ||
    !scenarios.includes(value.scenario as Scenario) ||
    !years.includes(value.year as TimeHorizon) ||
    !hazards.includes(value.hazard as HazardFilter) ||
    !systems.includes(value.system as SystemFocus) ||
    typeof value.compoundShockMode !== 'boolean' ||
    !isVulnerabilityWeights(value.weights) ||
    !isUniqueOptionArray(value.sectors, sectors) ||
    !isUniqueOptionArray(value.archetypes, archetypes) ||
    typeof value.extractivePressureLayer !== 'boolean' ||
    typeof value.foodChokepointLayer !== 'boolean' ||
    (value.datasetName !== undefined && typeof value.datasetName !== 'string') ||
    !isRecord(value.byRegion)
  ) return false
  return Object.entries(value.byRegion).every(([regionId, components]) =>
    regionIds.has(regionId) &&
    isRecord(components) &&
    isFiniteRange(components.risk, 0, 1) &&
    isFiniteRange(components.hazard, 0, 1) &&
    isFiniteRange(components.exposure, 0, 1) &&
    isFiniteRange(components.vulnerability, 0, 1),
  )
}

function isResearcherDataset(
  value: unknown,
  regionIds: Set<string>,
): value is ResearcherDataset {
  if (!isRecord(value)) return false
  if (
    typeof value.fileName !== 'string' ||
    value.fileName.length > 500 ||
    (value.fileType !== 'csv' && value.fileType !== 'geojson') ||
    typeof value.appliedAt !== 'string' ||
    !Number.isFinite(Date.parse(value.appliedAt)) ||
    !isRecord(value.mappings) ||
    !Number.isInteger(value.joinedRegionCount) ||
    !isFiniteRange(value.joinedRegionCount, 0, regionIds.size) ||
    !Number.isInteger(value.featureCount) ||
    !isFiniteRange(value.featureCount, 0, 10_000_000) ||
    !Number.isInteger(value.matchedRecordCount) ||
    !isFiniteRange(value.matchedRecordCount, 0, 10_000_000) ||
    !Number.isInteger(value.skippedRows) ||
    !isFiniteRange(value.skippedRows, 0, 10_000_000) ||
    !Number.isInteger(value.invalidNumericCells) ||
    !isFiniteRange(value.invalidNumericCells, 0, 10_000_000) ||
    !Array.isArray(value.normalizedColumns) ||
    !value.normalizedColumns.every((column) => typeof column === 'string' && column.length <= 500) ||
    !isRecord(value.byRegion) ||
    !Array.isArray(value.warnings) ||
    !value.warnings.every((warning) => typeof warning === 'string' && warning.length <= 5_000)
  ) return false

  const mappings = value.mappings
  if (!['regionId', 'hazardIndex', 'vulnerabilityScore', 'sectorExposure'].every((key) =>
    typeof mappings[key] === 'string',
  )) return false
  const regionEntries = Object.entries(value.byRegion)
  if (regionEntries.length !== value.joinedRegionCount) return false
  return regionEntries.every(([regionId, data]) =>
    regionIds.has(regionId) &&
    isRecord(data) &&
    Number.isInteger(data.joinedFeatures) &&
    isFiniteRange(data.joinedFeatures, 1, 10_000_000) &&
    ['hazardIndex', 'vulnerabilityScore', 'sectorExposure'].every((key) =>
      data[key] === undefined || isFiniteRange(data[key], 0, 1),
    ),
  )
}

function isAuditLog(value: unknown): value is AuditEvent[] {
  return Array.isArray(value) &&
    value.length <= 1_000 &&
    value.every((item) =>
      isRecord(item) &&
      typeof item.timestamp === 'string' &&
      Number.isFinite(Date.parse(item.timestamp)) &&
      auditActions.includes(item.action as AuditEvent['action']) &&
      typeof item.detail === 'string' &&
      item.detail.length <= 2_000,
    )
}

export function parseWorkspaceBackup(
  text: string,
  regionIds: string[],
): WorkspaceBackup {
  let value: unknown
  try {
    value = JSON.parse(text) as unknown
  } catch {
    throw new Error('The selected file is not valid JSON.')
  }
  if (!isRecord(value) || value.schemaVersion !== 1) {
    throw new Error('Unsupported workspace file. Expected CRA workspace schema version 1.')
  }

  const regionIdSet = new Set(regionIds)
  const exportedAt = value.exportedAt
  const settings = value.settings
  if (typeof exportedAt !== 'string' || !Number.isFinite(Date.parse(exportedAt))) {
    throw new Error('Workspace export timestamp is invalid.')
  }
  if (!isWorkspaceSettings(settings, regionIdSet)) {
    throw new Error('Workspace settings are missing or contain unsupported values.')
  }

  const budgetAllocations = value.budgetAllocations
  if (!isBudgetAllocations(budgetAllocations)) {
    throw new Error('Budget allocations must be numeric values from 0 to 500 R million.')
  }
  const communityObservations = value.communityObservations
  if (!isCommunityObservations(communityObservations)) {
    throw new Error('Community observations contain invalid records or exceed the import limit.')
  }
  const auditLog = value.auditLog
  if (!isAuditLog(auditLog)) {
    throw new Error('Audit history contains invalid records.')
  }
  const rawDataset = value.researcherDataset
  let researcherDataset: ResearcherDataset | null
  if (rawDataset === null) {
    researcherDataset = null
  } else if (isResearcherDataset(rawDataset, regionIdSet)) {
    researcherDataset = rawDataset
  } else {
    throw new Error('Researcher dataset overlay contains invalid or unsupported values.')
  }
  const rawSnapshot = value.scenarioSnapshot
  let scenarioSnapshot: ScenarioSnapshot | null
  if (rawSnapshot === null) {
    scenarioSnapshot = null
  } else if (isSnapshot(rawSnapshot, regionIdSet)) {
    scenarioSnapshot = rawSnapshot
  } else {
    throw new Error('Pinned Snapshot A contains invalid or unsupported values.')
  }

  return {
    schemaVersion: 1,
    exportedAt,
    settings,
    budgetAllocations,
    researcherDataset,
    scenarioSnapshot,
    communityObservations,
    auditLog,
  }
}
