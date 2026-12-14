import type { Region, RegionClimateRecord } from '../types'

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

export function calculateFoodChokepointIndex(
  region: Region,
  climate?: RegionClimateRecord,
): number {
  const agriculturalLink = region.sectors.includes('Agriculture') ? 1 : 0.35
  const soilMoisture = climate?.telemetry.soilMoisture.value
  const dryDays = climate?.projections.consecutiveDryDays
  const waterStress = (
    dryDays?.source === 'CMIP6 Model Projection' ||
    dryDays?.source === 'Cached Projection' ||
    dryDays?.source === 'Cached Projection (Rate-Limited)'
  ) && dryDays.value !== null
    ? clamp01(0.55 + dryDays.value / 45)
    : soilMoisture !== null && soilMoisture !== undefined
      ? clamp01(1 - soilMoisture / 0.35)
      : region.baselineHazardScores.drought / 100
  const index = agriculturalLink * (
    waterStress * 0.5 +
    (region.vulnerability / 100) * 0.3 +
    (region.inequality / 100) * 0.2
  )
  return Number(clamp01(index).toFixed(4))
}
