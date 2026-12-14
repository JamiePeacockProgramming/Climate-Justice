import type { CommunityObservation, CommunityObservationCategory } from '../types'
import { readLocalStorage, writeLocalStorage } from '../utils/safeStorage'

const storageKey = 'sa-cra-community-observations:v1'

const categories: CommunityObservationCategory[] = [
  'Water Cutoff / Day Zero Stress',
  'Food Insecurity / Crop Loss',
  'Extreme Heat / Clinic Strain',
  'Flooding / Stormwater Failure',
  'Mining / Air & Water Pollution',
]

export function isCommunityObservation(value: unknown): value is CommunityObservation {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.createdAt === 'string' &&
    categories.includes(record.category as CommunityObservationCategory) &&
    typeof record.municipality === 'string' &&
    typeof record.ward === 'string' &&
    typeof record.description === 'string' &&
    [1, 2, 3, 4, 5].includes(record.severity as number) &&
    typeof record.latitude === 'number' &&
    record.latitude >= -90 &&
    record.latitude <= 90 &&
    typeof record.longitude === 'number' &&
    record.longitude >= -180 &&
    record.longitude <= 180
  )
}

export function loadCommunityObservations(): {
  observations: CommunityObservation[]
  warning?: string
} {
  const { value: stored, available } = readLocalStorage(storageKey)
  if (!available) {
    return {
      observations: [],
      warning: 'Browser storage is unavailable. Community reports can be used during this session but will not persist after closing the page.',
    }
  }
  if (!stored) return { observations: [] }
  try {
    const parsed: unknown = JSON.parse(stored)
    if (!Array.isArray(parsed) || !parsed.every(isCommunityObservation)) {
      return {
        observations: [],
        warning: 'Saved community reports were invalid and were not loaded. Export or clear browser storage before saving new reports.',
      }
    }
    return { observations: parsed }
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : 'browser storage is unavailable'
    return {
      observations: [],
      warning: `Community reports could not be read from local storage: ${reason}`,
    }
  }
}

export function saveCommunityObservations(observations: CommunityObservation[]): boolean {
  return writeLocalStorage(storageKey, JSON.stringify(observations))
}

export function observationsToCsv(observations: CommunityObservation[]): string {
  const fields: (keyof CommunityObservation)[] = [
    'id',
    'createdAt',
    'category',
    'municipality',
    'ward',
    'description',
    'severity',
    'latitude',
    'longitude',
  ]
  const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`
  return [
    fields.join(','),
    ...observations.map((observation) =>
      fields.map((field) => escape(observation[field])).join(','),
    ),
  ].join('\n')
}
