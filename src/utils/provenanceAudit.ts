import type {
  ClimateMetric,
  RegionClimateRecord,
  ResearcherDataset,
} from '../types'

export interface ProvenanceCounts {
  live: number
  cached: number
  customUploadRegions: number
  unavailable: number
}

export function summarizeProvenance(
  climate?: RegionClimateRecord,
  dataset?: ResearcherDataset,
): ProvenanceCounts {
  const metrics = climate
    ? [...Object.values(climate.telemetry), ...Object.values(climate.projections)]
    : []
  const isLive = (metric: ClimateMetric) =>
    metric.value !== null &&
    (metric.source === 'Live API' || metric.source === 'CMIP6 Model Projection')
  const isCached = (metric: ClimateMetric) =>
    metric.value !== null && metric.source.startsWith('Cached ')

  return {
    live: metrics.filter(isLive).length,
    cached: metrics.filter(isCached).length,
    customUploadRegions: dataset?.joinedRegionCount ?? 0,
    unavailable: metrics.filter((metric) => !isLive(metric) && !isCached(metric)).length,
  }
}
