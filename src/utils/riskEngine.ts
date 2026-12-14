import type {
  AssessmentOptions,
  ClimateMetric,
  ClimateDataSource,
  Region,
  RegionClimateRecord,
  RegionalAssessment,
  ResearcherRegionData,
  VulnerabilityWeights,
} from '../types'
import { calculateFoodChokepointIndex } from './foodSystemRisk'

const hazardKeys = {
  'Drought & water scarcity': 'drought',
  'Extreme heat': 'heat',
  'Coastal & inland flooding': 'flood',
  Wildfire: 'wildfire',
} as const

const systemKeys = {
  'Human systems': 'human',
  'Economic systems': 'economic',
  'Natural systems': 'natural',
} as const

const scenarioSensitivity = {
  'SSP1-2.6': 0.92,
  'SSP2-4.5': 1,
  'SSP5-8.5': 1.08,
} as const

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function baselineHazard(region: Region, options: AssessmentOptions): number {
  if (options.hazard !== 'All hazards') {
    return region.baselineHazardScores[hazardKeys[options.hazard]] / 100
  }
  const scores = Object.values(region.baselineHazardScores)
  return scores.reduce((sum, score) => sum + score, 0) / (scores.length * 100)
}

function deltaValue(metric?: ClimateMetric): number | null {
  return metric?.source === 'CMIP6 Model Projection' ||
    metric?.source === 'Cached Projection' ||
    metric?.source === 'Cached Projection (Rate-Limited)'
    ? metric.value
    : null
}

function deriveHazard(
  region: Region,
  options: AssessmentOptions,
  climate: RegionClimateRecord | undefined,
): { value: number; source: ClimateDataSource } {
  if (options.hazard === 'All hazards') {
    const componentHazards: AssessmentOptions['hazard'][] = [
      'Drought & water scarcity',
      'Extreme heat',
      'Coastal & inland flooding',
      'Wildfire',
    ]
    const components = componentHazards.map((hazard) =>
      deriveHazard(region, { ...options, hazard }, climate),
    )
    const sourceOrder: ClimateDataSource[] = [
      'Cached Projection (Rate-Limited)',
      'Cached Projection',
      'CMIP6 Model Projection',
      'Cached Live Data (Rate-Limited)',
      'Cached Live Data',
      'Live API',
      'Baseline Dataset',
    ]
    const source = sourceOrder.find((candidate) =>
      components.some((component) => component.source === candidate),
    ) ?? 'Baseline Dataset'
    return {
      value: components.reduce((sum, component) => sum + component.value, 0) / components.length,
      source,
    }
  }

  const fallback = baselineHazard(region, options)
  if (!climate) return { value: fallback, source: 'Baseline Dataset' }

  const projections = climate.projections
  const temperature = deltaValue(projections.temperatureAnomaly)
  const dryDays = deltaValue(projections.consecutiveDryDays)
  const hotDays = deltaValue(projections.extremeHeatDays)
  const heavyRain = deltaValue(projections.heavyPrecipitationEvents)
  const observedSoil = climate.telemetry.soilMoisture.value
  const observedTemperature = climate.telemetry.temperature.value
  const soilDryness =
    observedSoil !== null && observedSoil !== undefined
      ? clamp01(1 - observedSoil / 0.35)
      : fallback

  let projected: number | null = null
  switch (options.hazard) {
    case 'Drought & water scarcity':
      if (dryDays !== null) {
        projected = (clamp01(0.48 + dryDays / 45) * 0.7 + soilDryness * 0.3)
      } else if (climate.telemetry.soilMoisture.source !== 'Baseline Dataset') {
        projected = soilDryness * 0.65 + fallback * 0.35
      }
      break
    case 'Extreme heat':
      if (temperature !== null || hotDays !== null) {
        const anomalySignal = temperature === null ? fallback : clamp01(0.3 + temperature / 5)
        const heatDaySignal = hotDays === null ? anomalySignal : clamp01(0.3 + hotDays / 35)
        projected = anomalySignal * 0.55 + heatDaySignal * 0.45
      } else if (climate.telemetry.temperature.source !== 'Baseline Dataset' && observedTemperature !== null) {
        projected = clamp01((observedTemperature - 20) / 25) * 0.65 + fallback * 0.35
      }
      break
    case 'Coastal & inland flooding':
      if (heavyRain !== null) projected = clamp01(0.42 + heavyRain / 18)
      break
    case 'Wildfire': {
      if (
        temperature !== null ||
        dryDays !== null ||
        climate.telemetry.temperature.source !== 'Baseline Dataset' ||
        climate.telemetry.soilMoisture.source !== 'Baseline Dataset'
      ) {
        const heatSignal = temperature !== null
          ? clamp01(0.3 + temperature / 5)
          : observedTemperature !== null
            ? clamp01((observedTemperature - 20) / 25)
            : fallback
        const drynessSignal = dryDays === null
          ? soilDryness
          : clamp01(0.48 + dryDays / 45) * 0.7 + soilDryness * 0.3
        projected = heatSignal * 0.45 + drynessSignal * 0.55
      }
      break
    }
  }

  if (projected === null) return { value: fallback, source: 'Baseline Dataset' }
  const usesProjection =
    (options.hazard === 'Drought & water scarcity' && dryDays !== null) ||
    (options.hazard === 'Extreme heat' && (temperature !== null || hotDays !== null)) ||
    (options.hazard === 'Coastal & inland flooding' && heavyRain !== null) ||
    (options.hazard === 'Wildfire' && (temperature !== null || dryDays !== null))
  const projectionSources: ClimateDataSource[] = [
    'Cached Projection (Rate-Limited)',
    'Cached Projection',
    'CMIP6 Model Projection',
  ]
  const projectionSource = projectionSources.find((candidate) =>
    [projections.temperatureAnomaly, projections.consecutiveDryDays, projections.extremeHeatDays, projections.heavyPrecipitationEvents]
      .some((metric) => metric.source === candidate && metric.value !== null),
  )
  const telemetrySources: ClimateDataSource[] = [
    'Cached Live Data (Rate-Limited)',
    'Cached Live Data',
    'Live API',
  ]
  const telemetrySource = telemetrySources.find((candidate) =>
    [climate.telemetry.soilMoisture, climate.telemetry.temperature]
      .some((metric) => metric.source === candidate),
  )
  return {
    value: clamp01(projected),
    source: usesProjection
      ? projectionSource ?? 'CMIP6 Model Projection'
      : telemetrySource ?? 'Live API',
  }
}

function sectorCoverage(region: Region, options: AssessmentOptions): number {
  if (options.sectors.length === 0) return 0.35
  const matching = region.sectors.filter((sector) => options.sectors.includes(sector)).length
  return matching / Math.max(1, region.sectors.length)
}

function householdCoverage(region: Region, options: AssessmentOptions): number {
  if (options.archetypes.length === 0) return 0.6
  const matching = region.archetypes.filter((item) => options.archetypes.includes(item)).length
  return matching / Math.max(1, region.archetypes.length)
}

function riskThresholdYear(threshold: number, risk: number): number {
  return Math.ceil((2045 + (threshold - risk) * 65) / 5) * 5
}

function compoundStressSignal(
  region: Region,
  options: AssessmentOptions,
  climate: RegionClimateRecord | undefined,
): number {
  if (!options.compoundShockMode) return 0

  const component = (hazard: Exclude<AssessmentOptions['hazard'], 'All hazards'>) =>
    deriveHazard(region, { ...options, hazard }, climate).value
  const drought = component('Drought & water scarcity')
  const flooding = component('Coastal & inland flooding')
  const heat = component('Extreme heat')
  const droughtThenFlooding = Math.min(drought, flooding)
  const heatWithWaterStress = Math.min(heat, drought)
  const pairSignal = options.hazard === 'All hazards'
    ? Math.max(droughtThenFlooding, heatWithWaterStress)
    : options.hazard === 'Drought & water scarcity' || options.hazard === 'Coastal & inland flooding'
      ? droughtThenFlooding
      : heatWithWaterStress

  return pairSignal * 0.12
}

export function calculateRegionalRisk(
  region: Region,
  options: AssessmentOptions,
  climate?: RegionClimateRecord,
  researcherData?: ResearcherRegionData,
): RegionalAssessment {
  const hazard = deriveHazard(region, options, climate)
  const hazardIndex = researcherData?.hazardIndex === undefined
    ? hazard.value
    : researcherData.hazardIndex
  const sensitivity = scenarioSensitivity[options.scenario]
  const baseHazardIntensity = clamp01(hazardIndex * sensitivity)
  const hazardScore = clamp01(
    baseHazardIntensity + compoundStressSignal(region, options, climate) * sensitivity,
  )
  const compoundShockContribution = Number((hazardScore - baseHazardIntensity).toFixed(4))

  const baseExposure = region.exposure[systemKeys[options.system]] / 100
  const researcherExposure =
    researcherData?.sectorExposure === undefined
      ? baseExposure
      : (baseExposure + researcherData.sectorExposure) / 2
  const extractivePressureContribution = options.extractivePressureLayer
    ? region.extractivePressure * 0.18
    : 0
  const foodChokepointIndex = calculateFoodChokepointIndex(region, climate)
  const foodChokepointContribution = options.foodChokepointLayer
    ? foodChokepointIndex * 0.14
    : 0
  const exposureScore = clamp01(
    researcherExposure *
        (0.62 + 0.38 * sectorCoverage(region, options)) *
        (0.76 + 0.24 * householdCoverage(region, options)) +
      extractivePressureContribution +
      foodChokepointContribution,
  )

  const baselineVulnerability =
    researcherData?.vulnerabilityScore === undefined
      ? region.vulnerability / 100
      : researcherData.vulnerabilityScore
  const equityPressure = (
    region.inequality * options.weights.inequality +
    region.gender * options.weights.gender +
    region.services * options.weights.services
  ) / 30_000
  const vulnerabilityScore = clamp01(
    baselineVulnerability * (0.7 + 0.3 * equityPressure),
  )
  const riskScore = Number((hazardScore * exposureScore * vulnerabilityScore).toFixed(4))

  const failures = region.assets
    .map((asset, index) => {
      const threshold = 0.42 + index * 0.08
      return {
        asset,
        year: riskThresholdYear(threshold, riskScore),
        riskThreshold: threshold,
      }
    })
    .filter((failure) => failure.year <= options.year)
    .sort((left, right) => left.year - right.year)

  if (riskScore >= 0.28) {
    const sectorAsset = options.sectors.find((sector) => region.sectors.includes(sector))
    if (sectorAsset) {
      const asset = `${sectorAsset} assets`
      const year = riskThresholdYear(0.54, riskScore)
      if (year <= options.year && !failures.some((failure) => failure.asset === asset)) {
        failures.push({ asset, year, riskThreshold: 0.54 })
      }
    }
  }

  return {
    region,
    score: riskScore,
    baseHazardIntensity: Number(baseHazardIntensity.toFixed(4)),
    hazardIntensity: Number(hazardScore.toFixed(4)),
    compoundShockContribution,
    hazardSource: researcherData?.hazardIndex === undefined
      ? hazard.source
      : 'Researcher Dataset',
    exposure: Number(exposureScore.toFixed(4)),
    vulnerability: Number(vulnerabilityScore.toFixed(4)),
    weightsApplied: options.weights,
    extractivePressureContribution: Number(extractivePressureContribution.toFixed(4)),
    foodChokepointIndex,
    foodChokepointContribution: Number(foodChokepointContribution.toFixed(4)),
    researcherData,
    failures: failures.sort((left, right) => left.year - right.year),
  }
}

export function calculateVulnerabilityWeightSensitivity(
  region: Region,
  options: AssessmentOptions,
  climate?: RegionClimateRecord,
  researcherData?: ResearcherRegionData,
): {
  key: keyof VulnerabilityWeights
  currentWeight: number
  adjustedWeight: number
  adjustedRisk: number
  deltaRisk: number
}[] {
  const baselineRisk = calculateRegionalRisk(region, options, climate, researcherData).score
  const keys: (keyof VulnerabilityWeights)[] = ['inequality', 'gender', 'services']
  return keys.map((key) => {
    const adjustedWeight = Math.min(100, options.weights[key] + 10)
    const adjustedOptions: AssessmentOptions = {
      ...options,
      weights: { ...options.weights, [key]: adjustedWeight },
    }
    const adjustedRisk = calculateRegionalRisk(
      region,
      adjustedOptions,
      climate,
      researcherData,
    ).score
    return {
      key,
      currentWeight: options.weights[key],
      adjustedWeight,
      adjustedRisk,
      deltaRisk: Number((adjustedRisk - baselineRisk).toFixed(4)),
    }
  })
}

export function getRiskLevel(score: number): 'Low' | 'Moderate' | 'High' | 'Critical' {
  if (score < 0.25) return 'Low'
  if (score < 0.45) return 'Moderate'
  if (score < 0.65) return 'High'
  return 'Critical'
}
