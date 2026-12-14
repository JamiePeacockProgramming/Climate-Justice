import { booleanPointInPolygon, booleanValid, centerOfMass, distance, point } from '@turf/turf'
import Papa from 'papaparse'
import type { Feature, Geometry } from 'geojson'
import type {
  ResearcherDataset,
  ResearcherRegionData,
  Region,
} from '../types'
import { studyAreasGeoJson } from '../data/regions'

export interface DatasetMappings {
  regionId: string
  hazardIndex: string
  vulnerabilityScore: string
  sectorExposure: string
}

export interface ParsedResearcherDataset {
  fileName: string
  fileType: 'csv' | 'geojson'
  headers: string[]
  rows: Record<string, unknown>[]
  features: Feature<Geometry, Record<string, unknown>>[]
  warnings: string[]
  skippedFeatureCount: number
}

export async function parseResearcherFile(file: File): Promise<ParsedResearcherDataset> {
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (extension === 'csv') {
    return new Promise((resolve, reject) => {
      Papa.parse<Record<string, unknown>>(file, {
        header: true,
        skipEmptyLines: 'greedy',
        complete: (result) => {
          const headers = result.meta.fields ?? []
          if (headers.length === 0 || result.data.length === 0) {
            reject(new Error('The CSV must include a header row and at least one data row.'))
            return
          }
          resolve({
            fileName: file.name,
            fileType: 'csv',
            headers,
            rows: result.data,
            features: [],
            warnings: result.errors.map((error) => error.message),
            skippedFeatureCount: 0,
          })
        },
        error: (error) => reject(new Error(`Unable to parse CSV: ${error.message}`)),
      })
    })
  }

  if (extension !== 'geojson' && extension !== 'json') {
    throw new Error('Choose a .csv, .geojson, or GeoJSON .json file.')
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(await file.text()) as unknown
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON.'
    throw new Error(`Unable to parse GeoJSON: ${message}`)
  }
  const { features, skippedFeatures } = extractFeatures(parsed)
  if (features.length === 0) throw new Error('The GeoJSON contains no features.')
  const headers = [
    ...new Set(features.flatMap((feature) => Object.keys(feature.properties ?? {}))),
  ]
  if (headers.length === 0) {
    throw new Error('GeoJSON features need properties to map climate-risk fields.')
  }
  return {
    fileName: file.name,
    fileType: 'geojson',
    headers,
    rows: [],
    features,
    warnings: skippedFeatures > 0
      ? [`${skippedFeatures} malformed GeoJSON feature(s) were skipped during validation.`]
      : [],
    skippedFeatureCount: skippedFeatures,
  }
}

function extractFeatures(value: unknown): {
  features: Feature<Geometry, Record<string, unknown>>[]
  skippedFeatures: number
} {
  if (!value || typeof value !== 'object') {
    throw new Error('The file must contain a GeoJSON Feature or FeatureCollection.')
  }
  const candidate = value as { type?: unknown; features?: unknown }
  const rawFeatures = candidate.type === 'Feature'
    ? [value]
    : candidate.type === 'FeatureCollection' && Array.isArray(candidate.features)
      ? candidate.features
      : undefined
  if (!rawFeatures) {
    throw new Error('The file must contain a GeoJSON Feature or FeatureCollection.')
  }
  let skippedFeatures = 0
  const features: Feature<Geometry, Record<string, unknown>>[] = []
  for (const rawFeature of rawFeatures) {
    if (!rawFeature || typeof rawFeature !== 'object') {
      skippedFeatures += 1
      continue
    }
    const feature = rawFeature as {
      type?: unknown
      geometry?: unknown
      properties?: unknown
    }
    if (feature.type !== 'Feature' || !feature.geometry || typeof feature.geometry !== 'object') {
      skippedFeatures += 1
      continue
    }
    const properties = feature.properties && typeof feature.properties === 'object'
      ? feature.properties as Record<string, unknown>
      : {}
    const normalizedFeature = {
      ...rawFeature,
      properties,
    } as Feature<Geometry, Record<string, unknown>>
    try {
      if (!booleanValid(normalizedFeature)) {
        skippedFeatures += 1
        continue
      }
    } catch {
      skippedFeatures += 1
      continue
    }
    features.push(normalizedFeature)
  }
  return { features, skippedFeatures }
}

function normalizedKey(value: unknown): string {
  return String(value)
    .normalize('NFKD')
    .replaceAll(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '')
}

const provinceAliases: Record<string, { code: string; aliases: string[] }> = {
  'Eastern Cape': { code: 'EC', aliases: ['Eastern Cape Province'] },
  'Free State': { code: 'FS', aliases: ['Free State Province'] },
  Gauteng: { code: 'GP', aliases: ['Gauteng Province'] },
  'KwaZulu-Natal': { code: 'KZN', aliases: ['KwaZulu Natal', 'Kwazulu-Natal Province'] },
  Limpopo: { code: 'LP', aliases: ['Limpopo Province'] },
  Mpumalanga: { code: 'MP', aliases: ['Mpumalanga Province'] },
  'North West': { code: 'NW', aliases: ['North West Province', 'Northwest'] },
  'Northern Cape': { code: 'NC', aliases: ['Northern Cape Province'] },
  'Western Cape': { code: 'WC', aliases: ['Western Cape Province'] },
}

const regionAliases: Record<string, string[]> = {
  'cape-town': ['Cape Town', 'Cape Town Metro', 'CoCT', 'City of Cape Town Municipality'],
  overberg: ['Overberg', 'Overberg District Municipality'],
  johannesburg: ['Johannesburg', 'Joburg', 'JHB', 'City of Joburg', 'CoJ'],
  tshwane: ['Tshwane', 'Pretoria', 'City of Tshwane Municipality'],
  ethekwini: ['eThekwini Metropolitan Municipality', 'Durban', 'Ethekwini Metro'],
  'nelson-mandela-bay': ['NMB', 'Nelson Mandela Metro', 'Port Elizabeth'],
  mangaung: ['Mangaung Metro', 'Bloemfontein'],
  'sol-plaatje': ['Sol Plaatje', 'Kimberley'],
  rustenburg: ['Rustenburg Municipality', 'Rustenburg Local Municipality'],
  'capricorn-district': ['Capricorn', 'Capricorn District Municipality'],
  nkangala: ['Nkangala District Municipality'],
}

function representativeRegion(province: string, regions: Region[]): Region | undefined {
  return regions
    .filter((region) => region.province === province)
    .sort((left, right) => right.population - left.population)[0]
}

function editDistance(left: string, right: string): number {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    let diagonal = previous[0]
    previous[0] = leftIndex
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const above = previous[rightIndex]
      previous[rightIndex] = Math.min(
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + 1,
        diagonal + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
      )
      diagonal = above
    }
  }
  return previous[right.length]
}

function findRegion(value: unknown, regions: Region[]): Region | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined
  const key = normalizedKey(value)
  if (!key) return undefined
  const exactRegion = regions.find((region) =>
    [region.id, region.name, ...(regionAliases[region.id] ?? [])]
      .some((alias) => normalizedKey(alias) === key),
  )
  if (exactRegion) return exactRegion

  const isoCode = key.startsWith('za') ? key.slice(2) : key
  for (const [province, definition] of Object.entries(provinceAliases)) {
    if (
      isoCode === normalizedKey(definition.code) ||
      [province, ...definition.aliases].some((alias) => normalizedKey(alias) === key)
    ) {
      return representativeRegion(province, regions)
    }
  }

  const candidates = new Map<string, { region: Region; score: number }>()
  for (const region of regions) {
    const aliases = [
      region.id,
      region.name,
      ...(regionAliases[region.id] ?? []),
    ]
    for (const alias of aliases) {
      const normalizedAlias = normalizedKey(alias)
      const score = 1 - editDistance(key, normalizedAlias) / Math.max(key.length, normalizedAlias.length)
      const current = candidates.get(region.id)
      if (!current || score > current.score) candidates.set(region.id, { region, score })
    }
  }
  for (const [province, definition] of Object.entries(provinceAliases)) {
    const region = representativeRegion(province, regions)
    if (!region) continue
    for (const alias of [province, ...definition.aliases]) {
      const normalizedAlias = normalizedKey(alias)
      const score = 1 - editDistance(key, normalizedAlias) / Math.max(key.length, normalizedAlias.length)
      const current = candidates.get(region.id)
      if (!current || score > current.score) candidates.set(region.id, { region, score })
    }
  }
  const ranked = [...candidates.values()].sort((left, right) => right.score - left.score)
  const [best, next] = ranked
  if (
    key.length >= 5 &&
    best &&
    best.score >= 0.82 &&
    (!next || best.score - next.score >= 0.04)
  ) {
    return best.region
  }
  return undefined
}

function numericValue(row: Record<string, unknown>, column: string): number | undefined {
  if (!column) return undefined
  const value = row[column]
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed || /^(?:n\/?a|null|nan|none|-)$/i.test(trimmed)) return undefined
  const parsed = Number(trimmed.replaceAll(',', '').replace(/%$/, '').trim())
  return Number.isFinite(parsed) ? parsed : undefined
}

function spatialRegion(
  feature: Feature<Geometry, Record<string, unknown>>,
  regions: Region[],
): Region | undefined {
  if (!feature.geometry) return undefined
  try {
    const center = centerOfMass(feature).geometry.coordinates
    if (!center.every(Number.isFinite)) return undefined
    const centroid = point(center)
    for (const regionFeature of studyAreasGeoJson.features) {
      if (!booleanPointInPolygon(centroid, regionFeature)) continue
      return regions.find((region) => region.id === regionFeature.properties.id)
    }
    const nearest = regions
      .map((region) => ({
        region,
        distance: distance(
          centroid,
          point([region.center[1], region.center[0]]),
        ),
      }))
      .sort((left, right) => left.distance - right.distance)[0]
    return nearest && nearest.distance <= 100 ? nearest.region : undefined
  } catch {
    return undefined
  }
}

export function joinResearcherDataset(
  parsed: ParsedResearcherDataset,
  mappings: DatasetMappings,
  regions: Region[],
): ResearcherDataset {
  const aggregate = new Map<string, {
    hazard: number[]
    vulnerability: number[]
    exposure: number[]
    joinedFeatures: number
  }>()
  const warnings = [...parsed.warnings]
  let unmatched = 0
  let skippedRows = parsed.skippedFeatureCount
  let matchedRecordCount = 0
  const inputs = parsed.fileType === 'csv'
    ? parsed.rows
    : parsed.features.map((feature) => feature.properties ?? {})
  let invalidNumericCells = 0
  const numericColumns = [...new Set([
    mappings.hazardIndex,
    mappings.vulnerabilityScore,
    mappings.sectorExposure,
  ].filter(Boolean))]
  const rawValues = inputs.map((row) =>
    Object.fromEntries(numericColumns.map((column) => [column, numericValue(row, column)])),
  )
  const normalizedColumns = new Set<string>()
  const normalizedValues = new Map<string, number[]>()
  for (const column of numericColumns) {
    const values = rawValues
      .map((row) => row[column])
      .filter((value): value is number => value !== undefined)
    const needsNormalization = values.some((value) => value > 1)
    if (!needsNormalization) continue
    normalizedColumns.add(column)
    const minimum = values.reduce((current, value) => Math.min(current, value), Infinity)
    const maximum = values.reduce((current, value) => Math.max(current, value), -Infinity)
    normalizedValues.set(column, values.map((value) =>
      maximum === minimum ? 0.5 : (value - minimum) / (maximum - minimum),
    ))
  }
  const columnValues = new Map<string, number[]>()
  for (const column of numericColumns) {
    const values = rawValues.map((row) => row[column])
    const minMaxValues = normalizedValues.get(column)
    let numericIndex = 0
    columnValues.set(column, values.map((value, rowIndex) => {
      if (value === undefined) {
        const raw = inputs[rowIndex][column]
        if (raw !== undefined && raw !== null && String(raw).trim() !== '' &&
          !/^(?:n\/?a|null|nan|none|-)$/i.test(String(raw).trim())) {
          invalidNumericCells += 1
        }
        return Number.NaN
      }
      if (minMaxValues) return minMaxValues[numericIndex++]
      numericIndex += 1
      if (value >= 0 && value <= 1) return value
      invalidNumericCells += 1
      return Number.NaN
    }))
  }

  inputs.forEach((row, index) => {
    const feature = parsed.fileType === 'geojson' ? parsed.features[index] : undefined
    const region =
      (mappings.regionId ? findRegion(row[mappings.regionId], regions) : undefined) ??
      (feature ? spatialRegion(feature, regions) : undefined)
    if (!region) {
      unmatched += 1
      skippedRows += 1
      return
    }

    const target = aggregate.get(region.id) ?? {
      hazard: [],
      vulnerability: [],
      exposure: [],
      joinedFeatures: 0,
    }
    const readMappedValue = (column: string): number | undefined => {
      if (!column) return undefined
      const value = columnValues.get(column)?.[index]
      return value !== undefined && Number.isFinite(value) ? Number(value.toFixed(4)) : undefined
    }
    const hazard = readMappedValue(mappings.hazardIndex)
    const vulnerability = readMappedValue(mappings.vulnerabilityScore)
    const exposure = readMappedValue(mappings.sectorExposure)
    if (hazard === undefined && vulnerability === undefined && exposure === undefined) {
      skippedRows += 1
      return
    }
    if (hazard !== undefined) target.hazard.push(hazard)
    if (vulnerability !== undefined) target.vulnerability.push(vulnerability)
    if (exposure !== undefined) target.exposure.push(exposure)
    target.joinedFeatures += 1
    matchedRecordCount += 1
    aggregate.set(region.id, target)
  })

  if (unmatched > 0) {
    warnings.push(`${unmatched} records could not be matched to a study area and were excluded.`)
  }
  if (invalidNumericCells > 0) {
    warnings.push(`${invalidNumericCells} mapped cells were not numeric or were outside the supported range and were skipped.`)
  }
  if (normalizedColumns.size > 0) {
    warnings.push(`Min–Max normalized unscaled columns to 0–1: ${[...normalizedColumns].join(', ')}.`)
  }
  if (skippedRows > unmatched) {
    warnings.push(`${skippedRows - unmatched} matched rows had no usable numeric values and were skipped.`)
  }
  const byRegion: Record<string, ResearcherRegionData> = {}
  for (const [regionId, values] of aggregate) {
    const average = (items: number[]) =>
      items.length
        ? Number((items.reduce((sum, value) => sum + value, 0) / items.length).toFixed(2))
        : undefined
    byRegion[regionId] = {
      hazardIndex: average(values.hazard),
      vulnerabilityScore: average(values.vulnerability),
      sectorExposure: average(values.exposure),
      joinedFeatures: values.joinedFeatures,
    }
  }

  const selectedFields = [
    mappings.hazardIndex,
    mappings.vulnerabilityScore,
    mappings.sectorExposure,
  ].filter(Boolean)
  if (selectedFields.length === 0) {
    warnings.push('No numeric fields were mapped; the dataset is joined but will not change risk scores.')
  }
  return {
    fileName: parsed.fileName,
    fileType: parsed.fileType,
    appliedAt: new Date().toISOString(),
    mappings,
    joinedRegionCount: Object.keys(byRegion).length,
    featureCount: inputs.length + parsed.skippedFeatureCount,
    matchedRecordCount,
    skippedRows,
    invalidNumericCells,
    normalizedColumns: [...normalizedColumns],
    byRegion,
    warnings,
  }
}
