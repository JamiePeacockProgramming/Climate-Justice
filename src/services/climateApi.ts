import type { RegionClimateRecord, ClimateMetric, Region, Scenario, TimeHorizon } from '../types'
import { ipccReferenceBaselines } from '../data/ipccReferenceBaselines'
import { readLocalStorage, removeLocalStorage, writeLocalStorage } from '../utils/safeStorage'

export const climateModels = ['EC_Earth3P_HR', 'MPI_ESM1_2_XR'] as const

const forecastEndpoint = 'https://api.open-meteo.com/v1/forecast'
const climateEndpoint = 'https://climate-api.open-meteo.com/v1/climate'
const liveCacheTtl = 60 * 60 * 1000
const projectionCacheTtl = 24 * 60 * 60 * 1000
const baselineTimestamp = '2020-12-31T23:59:59Z'
const scenarios: Scenario[] = ['SSP1-2.6', 'SSP2-4.5', 'SSP5-8.5']
const rateLimitStorageKey = 'cra-open-meteo-rate-limit-reset'
const rateLimitEvent = 'cra-open-meteo-rate-limit-change'
const projectionVariables = [
  'temperature_2m_mean',
  'temperature_2m_max',
  'precipitation_sum',
] as const

const inFlightRequests = new Map<string, Promise<ApiResponse<unknown>>>()
const knownBadProjectionCombinations = new Set<string>()
let inMemoryRateLimitResetTimestamp: number | null = null

interface ApiResponse<T> {
  data: T
  updatedAt: string
  warning?: string
  stale?: boolean
  cached?: boolean
  rateLimited?: boolean
}

interface CurrentLocation {
  latitude: number
  longitude: number
  location_id?: number
  current?: {
    time: string
    temperature_2m: number | null
    precipitation: number | null
    wind_speed_10m: number | null
    soil_moisture_0_to_7cm: number | null
  }
}

interface DailyLocation {
  latitude: number
  longitude: number
  location_id?: number
  daily?: Record<string, (string | number | null)[]>
}

interface AnnualSummary {
  meanTemperature: number | null
  consecutiveDryDays: number | null
  extremeHeatDays: number | null
  heavyPrecipitationEvents: number | null
}

type ProjectionSummary = Record<string, Pick<RegionClimateRecord, 'projections' | 'modelAgreement'>>
type CachedValue<T> = { data: T; updatedAt: string }

export interface ClimateBundle {
  byRegion: Record<string, RegionClimateRecord>
  retrievedAt: string
  warnings: string[]
  limitations: string[]
}

class HttpError extends Error {
  readonly status: number
  readonly retryAfter: string | null

  constructor(
    status: number,
    url: URL,
    retryAfter: string | null,
  ) {
    super(`Open-Meteo returned HTTP ${status} for ${url.pathname}.`)
    this.name = 'HttpError'
    this.status = status
    this.retryAfter = retryAfter
  }
}

class ApiCooldownError extends Error {
  readonly resetTimestamp: number

  constructor(resetTimestamp: number) {
    super(`Open-Meteo is rate-limited for another ${Math.max(1, Math.ceil((resetTimestamp - Date.now()) / 1000))} seconds.`)
    this.name = 'ApiCooldownError'
    this.resetTimestamp = resetTimestamp
  }
}

function notifyRateLimitChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(rateLimitEvent))
  }
}

export function getApiRateLimitResetTimestamp(): number | null {
  const { value: stored } = readLocalStorage(rateLimitStorageKey)
  const parsed = stored === null ? null : Number(stored)
  const timestamp = parsed && Number.isFinite(parsed)
    ? parsed
    : inMemoryRateLimitResetTimestamp
  if (timestamp !== null && timestamp > Date.now()) {
    inMemoryRateLimitResetTimestamp = timestamp
    return timestamp
  }
  if (stored !== null) removeLocalStorage(rateLimitStorageKey)
  inMemoryRateLimitResetTimestamp = null
  return null
}

export function persistApiRateLimitCooldown(retryAfter: string | null): number {
  const now = Date.now()
  const retrySeconds = retryAfter?.trim()
  let resetTimestamp: number
  if (retrySeconds && /^\d+(?:\.\d+)?$/.test(retrySeconds)) {
    resetTimestamp = now + Number(retrySeconds) * 1000
  } else if (retrySeconds && Number.isFinite(Date.parse(retrySeconds))) {
    resetTimestamp = Math.max(now, Date.parse(retrySeconds))
  } else {
    resetTimestamp = now + 60_000
  }
  inMemoryRateLimitResetTimestamp = resetTimestamp
  writeLocalStorage(rateLimitStorageKey, String(resetTimestamp))
  notifyRateLimitChange()
  return resetTimestamp
}

export function clearApiRateLimitCooldown(): void {
  inMemoryRateLimitResetTimestamp = null
  removeLocalStorage(rateLimitStorageKey)
  notifyRateLimitChange()
}

function projectionCombinationKey(
  model: string,
  period: '2025-2034' | '2040-2049',
  variable: (typeof projectionVariables)[number],
): string {
  return `${model}:${period}:${variable}`
}

function projectionPeriod(year: TimeHorizon): '2025-2034' | '2040-2049' {
  return year === 2030 || year === 2034 ? '2025-2034' : '2040-2049'
}

function markProjectionRequestKnownBad(year: TimeHorizon): void {
  const period = projectionPeriod(year)
  for (const model of climateModels) {
    for (const variable of projectionVariables) {
      knownBadProjectionCombinations.add(projectionCombinationKey(model, period, variable))
    }
  }
}

function isProjectionRequestKnownBad(year: TimeHorizon): boolean {
  const period = projectionPeriod(year)
  return climateModels.some((model) =>
    projectionVariables.some((variable) =>
      knownBadProjectionCombinations.has(projectionCombinationKey(model, period, variable)),
    ),
  )
}

function coordinateCacheKey(regions: Region[]): string {
  return regions
    .map((region) => `${region.center[0]}_${region.center[1]}`)
    .join('__')
}

function requestCacheKey(
  regions: Region[],
  scenario: Scenario,
  horizon: TimeHorizon,
  requestType: string,
  period = '',
): string {
  return `cra-climate:v2:${coordinateCacheKey(regions)}_${scenario}_${horizon}_${requestType}_${period}`
}

function cacheKeyVariants(
  key: string,
  scenario: Scenario,
  horizonIndependent = false,
): string[] {
  const marker = `_${scenario}_`
  const index = key.lastIndexOf(marker)
  if (index < 0) return [key]
  const prefix = key.slice(0, index)
  const suffix = key.slice(index + marker.length)
  const horizonMatch = /^(2030|2034|2050|2080)_(.+)$/.exec(suffix)
  if (!horizonIndependent || !horizonMatch) {
    return scenarios.map((candidate) => `${prefix}_${candidate}_${suffix}`)
  }
  const [, , periodAndType] = horizonMatch
  const horizons: TimeHorizon[] = [2030, 2034, 2050, 2080]
  return scenarios.flatMap((candidate) =>
    horizons.map((horizon) => `${prefix}_${candidate}_${horizon}_${periodAndType}`),
  )
}

function isFresh(updatedAt: string, ttl: number): boolean {
  const timestamp = Date.parse(updatedAt)
  return Number.isFinite(timestamp) && Date.now() - timestamp < ttl
}

function awaitWithSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'))
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener('abort', onAbort)
      reject(new DOMException('The operation was aborted.', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

function cacheRead<T>(key: string): { data: T; updatedAt: string } | undefined {
  const { value: raw } = readLocalStorage(key)
  if (!raw) return undefined
  try {
    const value = JSON.parse(raw) as { data: T; updatedAt: string }
    return value.data && Number.isFinite(Date.parse(value.updatedAt)) ? value : undefined
  } catch (error) {
    console.warn('Climate cache read failed; a fresh API request will be attempted.', error)
    return undefined
  }
}

function cacheWrite<T>(key: string, value: { data: T; updatedAt: string }): void {
  writeLocalStorage(key, JSON.stringify(value))
}

async function requestJson<T>(
  url: URL,
  key: string,
  scenario: Scenario,
  ttl: number,
  signal: AbortSignal,
  forceRefresh = false,
  horizonIndependent = false,
  failOnBadRequest = false,
): Promise<ApiResponse<T>> {
  const candidateKeys = cacheKeyVariants(key, scenario, horizonIndependent)
  const cachedEntry = candidateKeys
    .map((candidate) => ({ key: candidate, value: cacheRead<T>(candidate) }))
    .filter((entry) => entry.value)
    .sort((left, right) =>
      Date.parse(right.value?.updatedAt ?? '') - Date.parse(left.value?.updatedAt ?? ''),
    )[0]
  const cached = cachedEntry?.value
  const cachedUnderAnotherScenario = cachedEntry && cachedEntry.key !== key
  if (!forceRefresh && cached && isFresh(cached.updatedAt, ttl)) {
    if (cachedUnderAnotherScenario) cacheWrite(key, cached)
    return { ...cached, cached: true }
  }

  const cooldownResetTimestamp = getApiRateLimitResetTimestamp()
  if (cooldownResetTimestamp !== null) {
    if (cached) {
      return {
        ...cached,
        warning: `Open-Meteo is rate-limited until ${new Date(cooldownResetTimestamp).toISOString()}. Showing cached data captured ${cached.updatedAt}.`,
        stale: true,
        cached: true,
        rateLimited: true,
      }
    }
    throw new ApiCooldownError(cooldownResetTimestamp)
  }

  let dedupeKey = key.replace(
    /_(SSP1-2\.6|SSP2-4\.5|SSP5-8\.5)_/,
    '_scenario-independent_',
  )
  if (horizonIndependent) {
    dedupeKey = dedupeKey.replace(
      /_(2030|2034|2050|2080)_/,
      '_horizon-independent_',
    )
  }
  let sharedRequest = inFlightRequests.get(dedupeKey) as Promise<ApiResponse<T>> | undefined
  if (!sharedRequest) {
    sharedRequest = (async () => {
      try {
        const response = await fetch(url)
        if (!response.ok) {
          throw new HttpError(
            response.status,
            url,
            response.status === 429 ? response.headers.get('Retry-After') : null,
          )
        }
        const data = (await response.json()) as T
        const successfulResponse = { data, updatedAt: new Date().toISOString() }
        cacheWrite(key, successfulResponse)
        return successfulResponse
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown network error.'
        if (error instanceof HttpError && error.status === 429) {
          persistApiRateLimitCooldown(error.retryAfter)
        }
        if (failOnBadRequest && error instanceof HttpError && error.status === 400) {
          throw error
        }
        if (cached && error instanceof HttpError && error.status === 429) {
          const fallbackResponse = {
            ...cached,
            warning: `${message} Showing the cached Open-Meteo response captured ${cached.updatedAt}.`,
            stale: true,
            cached: true,
            rateLimited: true,
          }
          cacheWrite(key, cached)
          return fallbackResponse
        }
        if (cached) {
          const fallbackResponse = {
            ...cached,
            warning: `${message} Showing cached Open-Meteo data captured ${cached.updatedAt}.`,
            stale: true,
            cached: true,
          }
          cacheWrite(key, cached)
          return fallbackResponse
        }
        throw error
      }
    })()
    inFlightRequests.set(dedupeKey, sharedRequest as Promise<ApiResponse<unknown>>)
    void sharedRequest.then(
      () => {
        if (inFlightRequests.get(dedupeKey) === sharedRequest) inFlightRequests.delete(dedupeKey)
      },
      () => {
        if (inFlightRequests.get(dedupeKey) === sharedRequest) inFlightRequests.delete(dedupeKey)
      },
    )
  }

  const result = await awaitWithSignal(sharedRequest, signal)
  cacheWrite(key, { data: result.data, updatedAt: result.updatedAt })
  return result
}

function asLocations<T extends { location_id?: number }>(data: T | T[]): T[] {
  return Array.isArray(data) ? data : [data]
}

function locationMap<T extends { location_id?: number }>(data: T | T[]): Map<number, T> {
  return new Map(
    asLocations(data).map((location, index) => [
      location.location_id ?? index,
      location,
    ]),
  )
}

function makeMetric(
  value: number | null,
  unit: string,
  source: ClimateMetric['source'],
  timestamp: string,
  latitude: number,
  longitude: number,
  extra: Partial<ClimateMetric> = {},
): ClimateMetric {
  return { value, unit, source, timestamp, latitude, longitude, ...extra }
}

function baselineMetric(
  region: Region,
  value: number,
  unit: string,
  note: string,
): ClimateMetric {
  return makeMetric(
    value,
    unit,
    'Baseline Dataset',
    baselineTimestamp,
    region.center[0],
    region.center[1],
    { note },
  )
}

function unavailableProjection(
  region: Region,
  year: TimeHorizon,
  note: string,
): ClimateMetric {
  return makeMetric(
    null,
    '',
    'Unavailable',
    '',
    region.center[0],
    region.center[1],
    { period: `${year} horizon`, note },
  )
}

function offlineReferenceRecord(
  region: Region,
  year: TimeHorizon,
  reason: string,
): RegionClimateRecord['projections'] {
  const baseline = ipccReferenceBaselines[year]
  const citationText = baseline.citations
    .map(({ label, url }) => `${label}: ${url}`)
    .join(' · ')
  const note = `${reason} ${baseline.limitation} References: ${citationText}`
  const metric = (
    key: keyof typeof baseline.metrics,
  ): ClimateMetric => makeMetric(
    baseline.metrics[key].value,
    baseline.metrics[key].unit,
    'IPCC AR6 Reference Baseline (Offline Fallback)',
    `Static reference · ${baseline.period}`,
    region.center[0],
    region.center[1],
    { period: baseline.period, note },
  )

  return {
    temperatureAnomaly: metric('temperatureAnomaly'),
    consecutiveDryDays: metric('consecutiveDryDays'),
    extremeHeatDays: metric('extremeHeatDays'),
    heavyPrecipitationEvents: metric('heavyPrecipitationEvents'),
  }
}

function baselineRecord(region: Region, year: TimeHorizon, note: string): RegionClimateRecord {
  const projectionNote = year === 2080
    ? 'No 2080 projection is available: the Open-Meteo Climate API ends at 2050-01-01. No extrapolation is supplied.'
    : note
  return {
    regionId: region.id,
    telemetry: {
      temperature: baselineMetric(region, region.baselineClimate.temperatureC, '°C', note),
      precipitation: baselineMetric(region, region.baselineClimate.precipitationMm, 'mm', note),
      windSpeed: baselineMetric(region, region.baselineClimate.windSpeedKmh, 'km/h', note),
      soilMoisture: baselineMetric(region, region.baselineClimate.soilMoisture, 'm³/m³', note),
    },
    projections: {
      temperatureAnomaly: unavailableProjection(region, year, projectionNote),
      consecutiveDryDays: unavailableProjection(region, year, projectionNote),
      extremeHeatDays: unavailableProjection(region, year, projectionNote),
      heavyPrecipitationEvents: unavailableProjection(region, year, projectionNote),
    },
    modelAgreement: 'Low',
    models: [...climateModels],
    limitations: [],
  }
}

export function createBaselineClimateBundle(
  regions: Region[],
  year: TimeHorizon,
  note = 'Waiting for Open-Meteo API data.',
): ClimateBundle {
  return {
    byRegion: Object.fromEntries(
      regions.map((region) => [region.id, baselineRecord(region, year, note)]),
    ),
    retrievedAt: new Date().toISOString(),
    warnings: [],
    limitations: [
      'Open-Meteo Climate API HighResMIP data are available through 2050-01-01; 2080 projections are not supplied or extrapolated.',
      'The Climate API has no SSP selector. CMIP6 figures are not SSP-conditioned; SSP is only a separately disclosed sensitivity adjustment in the dashboard risk engine.',
    ],
  }
}

function coordinates(regions: Region[]): { latitude: string; longitude: string } {
  return {
    latitude: regions.map((region) => region.center[0]).join(','),
    longitude: regions.map((region) => region.center[1]).join(','),
  }
}

async function fetchCurrent(
  regions: Region[],
  scenario: Scenario,
  horizon: TimeHorizon,
  signal: AbortSignal,
  forceRefresh: boolean,
): Promise<ApiResponse<CurrentLocation | CurrentLocation[]>> {
  const location = coordinates(regions)
  const url = new URL(forecastEndpoint)
  url.searchParams.set('latitude', location.latitude)
  url.searchParams.set('longitude', location.longitude)
  url.searchParams.set(
    'current',
    'temperature_2m,precipitation,wind_speed_10m,soil_moisture_0_to_7cm',
  )
  url.searchParams.set('timezone', 'GMT')
  return requestJson(
    url,
    requestCacheKey(regions, scenario, horizon, 'forecast'),
    scenario,
    liveCacheTtl,
    signal,
    forceRefresh,
    true,
  )
}

async function fetchDailyPeriod(
  regions: Region[],
  startDate: string,
  endDate: string,
  scenario: Scenario,
  horizon: TimeHorizon,
  signal: AbortSignal,
  forceRefresh: boolean,
): Promise<ApiResponse<DailyLocation | DailyLocation[]>> {
  const location = coordinates(regions)
  const url = new URL(climateEndpoint)
  url.searchParams.set('latitude', location.latitude)
  url.searchParams.set('longitude', location.longitude)
  url.searchParams.set('start_date', startDate)
  url.searchParams.set('end_date', endDate)
  url.searchParams.set('models', climateModels.join(','))
  url.searchParams.set('daily', projectionVariables.join(','))
  url.searchParams.set('timezone', 'GMT')
  return requestJson(
    url,
    requestCacheKey(regions, scenario, horizon, 'climate', `${startDate}_${endDate}`),
    scenario,
    projectionCacheTtl,
    signal,
    forceRefresh,
    startDate === '1991-01-01',
    true,
  )
}

function summarize(
  daily: Record<string, (string | number | null)[]>,
  model: string,
): AnnualSummary {
  const dates = daily.time
  const means = daily[`temperature_2m_mean_${model}`]
  const maxima = daily[`temperature_2m_max_${model}`]
  const precipitation = daily[`precipitation_sum_${model}`]
  if (!dates || !means || !maxima || !precipitation) {
    return {
      meanTemperature: null,
      consecutiveDryDays: null,
      extremeHeatDays: null,
      heavyPrecipitationEvents: null,
    }
  }

  const annual = new Map<string, {
    meanTotal: number
    meanCount: number
    hotDays: number
    heavyDays: number
    dryRun: number
    longestDryRun: number
  }>()

  for (let index = 0; index < dates.length; index += 1) {
    const date = dates[index]
    if (typeof date !== 'string') continue
    const year = date.slice(0, 4)
    const stats = annual.get(year) ?? {
      meanTotal: 0,
      meanCount: 0,
      hotDays: 0,
      heavyDays: 0,
      dryRun: 0,
      longestDryRun: 0,
    }
    const mean = means[index]
    const maximum = maxima[index]
    const rain = precipitation[index]
    if (typeof mean === 'number' && Number.isFinite(mean)) {
      stats.meanTotal += mean
      stats.meanCount += 1
    }
    if (typeof maximum === 'number' && maximum > 35) stats.hotDays += 1
    if (typeof rain === 'number') {
      if (rain > 20) stats.heavyDays += 1
      if (rain < 1) {
        stats.dryRun += 1
        stats.longestDryRun = Math.max(stats.longestDryRun, stats.dryRun)
      } else {
        stats.dryRun = 0
      }
    }
    annual.set(year, stats)
  }

  const years = [...annual.values()]
  if (years.length === 0) {
    return {
      meanTemperature: null,
      consecutiveDryDays: null,
      extremeHeatDays: null,
      heavyPrecipitationEvents: null,
    }
  }
  const mean = (pick: (value: (typeof years)[number]) => number) =>
    years.reduce((sum, year) => sum + pick(year), 0) / years.length
  const meanTemperatures = years
    .filter((year) => year.meanCount > 0)
    .map((year) => year.meanTotal / year.meanCount)

  return {
    meanTemperature: meanTemperatures.length
      ? meanTemperatures.reduce((sum, value) => sum + value, 0) / meanTemperatures.length
      : null,
    consecutiveDryDays: mean((year) => year.longestDryRun),
    extremeHeatDays: mean((year) => year.hotDays),
    heavyPrecipitationEvents: mean((year) => year.heavyDays),
  }
}

function delta(target: number | null, baseline: number | null): number | null {
  return target === null || baseline === null ? null : target - baseline
}

function projectionMetric(
  value: number | null,
  unit: string,
  period: string,
  fetchedAt: string,
  latitude: number,
  longitude: number,
  modelValues: Record<string, number>,
  baselineFetchedAt: string,
  cachedAt?: string,
  rateLimitedAt?: string,
): ClimateMetric {
  const isRateLimitedCache = rateLimitedAt !== undefined
  const isCached = cachedAt !== undefined || isRateLimitedCache
  return makeMetric(
    value === null ? null : Number(value.toFixed(2)),
    unit,
    isRateLimitedCache
      ? 'Cached Projection (Rate-Limited)'
      : isCached
        ? 'Cached Projection'
        : 'CMIP6 Model Projection',
    rateLimitedAt ?? cachedAt ?? fetchedAt,
    latitude,
    longitude,
    {
      period,
      modelValues,
      note: rateLimitedAt
        ? `HTTP 429 rate limit. Showing cached projection captured ${rateLimitedAt}; baseline API retrieval ${baselineFetchedAt}; models: ${climateModels.join(', ')}.`
        : cachedAt
          ? `Showing cached Open-Meteo model data captured ${cachedAt}; baseline API retrieval ${baselineFetchedAt}; models: ${climateModels.join(', ')}.`
          : `Multi-model change from the 1991–2020 baseline; baseline API retrieval ${baselineFetchedAt}; models: ${climateModels.join(', ')}.`,
    },
  )
}

function buildProjection(
  region: Region,
  year: TimeHorizon,
  baselineLocation: DailyLocation | undefined,
  targetLocation: DailyLocation | undefined,
  baselineFetchedAt: string,
  targetFetchedAt: string,
  cachedAt?: string,
  rateLimitedAt?: string,
): Pick<RegionClimateRecord, 'projections' | 'modelAgreement'> {
  const targetWindow = year === 2030 || year === 2034 ? '2025–2034' : '2040–2049'
  const baselineData = baselineLocation?.daily
  const targetData = targetLocation?.daily
  if (!baselineData || !targetData) {
    const empty = unavailableProjection(
      region,
      year,
      'The selected model output was unavailable. No projection value has been imputed.',
    )
    return {
      projections: {
        temperatureAnomaly: empty,
        consecutiveDryDays: empty,
        extremeHeatDays: empty,
        heavyPrecipitationEvents: empty,
      },
      modelAgreement: 'Low',
    }
  }

  const metricBuilders = [
    {
      key: 'temperatureAnomaly' as const,
      unit: '°C',
      get: (summary: AnnualSummary) => summary.meanTemperature,
    },
    {
      key: 'consecutiveDryDays' as const,
      unit: 'days/year',
      get: (summary: AnnualSummary) => summary.consecutiveDryDays,
    },
    {
      key: 'extremeHeatDays' as const,
      unit: 'days/year',
      get: (summary: AnnualSummary) => summary.extremeHeatDays,
    },
    {
      key: 'heavyPrecipitationEvents' as const,
      unit: 'events/year',
      get: (summary: AnnualSummary) => summary.heavyPrecipitationEvents,
    },
  ]
  const metrics = Object.fromEntries(
    metricBuilders.map((metric) => {
      const byModel = Object.fromEntries(
        climateModels.flatMap((model) => {
          const base = summarize(baselineData, model)
          const target = summarize(targetData, model)
          const change = delta(metric.get(target), metric.get(base))
          return change === null ? [] : [[model, change]]
        }),
      )
      const values = Object.values(byModel)
      const average = values.length
        ? values.reduce((sum, value) => sum + value, 0) / values.length
        : null
      const latitude = targetLocation?.latitude ?? region.center[0]
      const longitude = targetLocation?.longitude ?? region.center[1]
      return [
        metric.key,
        projectionMetric(
          average,
          metric.unit,
          targetWindow,
          targetFetchedAt,
          latitude,
          longitude,
          byModel,
          baselineFetchedAt,
          cachedAt,
          rateLimitedAt,
        ),
      ]
    }),
  ) as RegionClimateRecord['projections']

  let comparableMetrics = 0
  let agreeingMetrics = 0
  for (const metric of Object.values(metrics)) {
    const values = Object.values(metric.modelValues ?? {})
    if (values.length < 2) continue
    comparableMetrics += 1
    if (Math.sign(values[0]) === Math.sign(values[1])) agreeingMetrics += 1
  }
  const agreement = comparableMetrics ? agreeingMetrics / comparableMetrics : 0
  const modelAgreement =
    comparableMetrics && agreement >= 0.75
      ? 'High'
      : comparableMetrics && agreement >= 0.5
        ? 'Medium'
        : 'Low'

  return { projections: metrics, modelAgreement }
}

export async function fetchClimateBundle(
  regions: Region[],
  year: TimeHorizon,
  signal: AbortSignal,
  forceRefresh = false,
  scenario: Scenario = 'SSP2-4.5',
): Promise<ClimateBundle> {
  const warnings: string[] = []
  const limitations = [
    'Open-Meteo Climate API HighResMIP data are available through 2050-01-01; 2080 projections are not supplied or extrapolated.',
    'The Climate API has no SSP selector. CMIP6 figures are not SSP-conditioned; SSP is only a separately disclosed sensitivity adjustment in the dashboard risk engine.',
    'Consecutive dry days use precipitation <1 mm/day; extreme heat days use daily maximum temperature >35 °C; heavy precipitation events use >20 mm/day.',
  ]
  const baseline = regions.map((region) => baselineRecord(region, year, 'Live API request pending.'))
  const supportedProjectionYear = year !== 2080
  let staleProjection: CachedValue<ProjectionSummary> | undefined

  const telemetryPromise = fetchCurrent(regions, scenario, year, signal, forceRefresh)
    .then((response) => {
      if (response.warning) warnings.push(response.warning)
      const byLocation = locationMap(response.data)
      for (const [index, region] of regions.entries()) {
        const location = byLocation.get(index)
        const current = location?.current
        const latitude = location?.latitude ?? region.center[0]
        const longitude = location?.longitude ?? region.center[1]
        const timestamp = response.rateLimited
          ? response.updatedAt
          : current?.time
          ? `${current.time}:00Z`
          : response.updatedAt
        const fallbackNote = response.warning ?? (current
          ? undefined
          : 'Current API observation unavailable; displaying the clearly marked local baseline fallback.')
        const source = (value: number | null | undefined): ClimateMetric['source'] =>
          value === null || value === undefined
            ? 'Baseline Dataset'
            : response.rateLimited
              ? 'Cached Live Data (Rate-Limited)'
              : response.cached
                ? 'Cached Live Data'
                : 'Live API'
        baseline[index].telemetry = {
          temperature: makeMetric(
            current?.temperature_2m ?? region.baselineClimate.temperatureC,
            '°C',
            source(current?.temperature_2m),
            timestamp,
            latitude,
            longitude,
            { note: fallbackNote },
          ),
          precipitation: makeMetric(
            current?.precipitation ?? region.baselineClimate.precipitationMm,
            'mm',
            source(current?.precipitation),
            timestamp,
            latitude,
            longitude,
            { note: fallbackNote },
          ),
          windSpeed: makeMetric(
            current?.wind_speed_10m ?? region.baselineClimate.windSpeedKmh,
            'km/h',
            source(current?.wind_speed_10m),
            timestamp,
            latitude,
            longitude,
            { note: fallbackNote },
          ),
          soilMoisture: makeMetric(
            current?.soil_moisture_0_to_7cm ?? region.baselineClimate.soilMoisture,
            'm³/m³',
            source(current?.soil_moisture_0_to_7cm),
            timestamp,
            latitude,
            longitude,
            { note: fallbackNote },
          ),
        }
      }
    })
    .catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') throw error
      const message = error instanceof Error ? error.message : 'Unknown forecast API error.'
      warnings.push(`Live forecast unavailable: ${message} Local baseline values are shown.`)
      for (const record of baseline) {
        for (const metric of Object.values(record.telemetry)) {
          metric.note = `Forecast request failed: ${message} Showing a synthetic baseline value.`
        }
      }
    })

  const projectionPromise = (async () => {
    if (!supportedProjectionYear) {
      limitations.push('2080 metrics are unavailable from this API; the metric cards show no fabricated future values.')
      for (const [index, region] of regions.entries()) {
        baseline[index].projections = offlineReferenceRecord(
          region,
          year,
          'Open-Meteo does not provide this projection horizon.',
        )
        baseline[index].limitations.push(ipccReferenceBaselines[year].limitation)
      }
      return
    }
    if (isProjectionRequestKnownBad(year)) {
      const note = `A previous Open-Meteo request for this horizon returned HTTP 400. Its bundled model/variable combinations are marked unavailable and will not be retried during this session.`
      warnings.push(`CMIP6 Climate API request skipped for ${year}: a prior request returned HTTP 400. Affected metrics remain unavailable.`)
      for (const record of baseline) {
        const region = regions.find((item) => item.id === record.regionId) ?? regions[0]
        const unavailable = unavailableProjection(region, year, note)
        record.projections = {
          temperatureAnomaly: unavailable,
          consecutiveDryDays: unavailable,
          extremeHeatDays: unavailable,
          heavyPrecipitationEvents: unavailable,
        }
        record.modelAgreement = 'Low'
      }
      return
    }
    const projectionCacheKey = requestCacheKey(
      regions,
      scenario,
      year,
      'projection-summary',
      climateModels.join('_'),
    )
    const cachedProjectionEntry = cacheKeyVariants(projectionCacheKey, scenario)
      .map((key) => ({ key, value: cacheRead<ProjectionSummary>(key) }))
      .filter((entry) => entry.value)
      .sort((left, right) =>
        Date.parse(right.value?.updatedAt ?? '') - Date.parse(left.value?.updatedAt ?? ''),
      )[0]
    const cachedProjection = cachedProjectionEntry?.value
    const legacyRegionCacheScope = regions
      .map((region) => `${region.id}:${region.center.join(',')}`)
      .join(';')
    const legacyProjectionCacheKey =
      `cra-climate-summary:v1:${year}:${climateModels.join(',')}:${legacyRegionCacheScope}`
    const legacyProjection = cacheRead<ProjectionSummary>(legacyProjectionCacheKey)
    staleProjection = cachedProjection ?? legacyProjection
    if (
      cachedProjection &&
      isFresh(cachedProjection.updatedAt, projectionCacheTtl) &&
      !forceRefresh
    ) {
      for (const record of baseline) {
        const cached = cachedProjection.data[record.regionId]
        if (cached) {
          const markCached = (metric: ClimateMetric): ClimateMetric => metric.value === null
            ? metric
            : {
                ...metric,
                source: 'Cached Projection',
                timestamp: cachedProjection.updatedAt,
                note: `Showing cached Open-Meteo model projection captured ${cachedProjection.updatedAt}.`,
              }
          record.projections = {
            temperatureAnomaly: markCached(cached.projections.temperatureAnomaly),
            consecutiveDryDays: markCached(cached.projections.consecutiveDryDays),
            extremeHeatDays: markCached(cached.projections.extremeHeatDays),
            heavyPrecipitationEvents: markCached(cached.projections.heavyPrecipitationEvents),
          }
          record.modelAgreement = cached.modelAgreement
        }
      }
      if (cachedProjectionEntry?.key !== projectionCacheKey) {
        cacheWrite(projectionCacheKey, cachedProjection)
      }
      return
    }
    if (legacyProjection && isFresh(legacyProjection.updatedAt, projectionCacheTtl) && !forceRefresh) {
      for (const record of baseline) {
        const cached = legacyProjection.data[record.regionId]
        if (cached) {
          const markCached = (metric: ClimateMetric): ClimateMetric => metric.value === null
            ? metric
            : {
                ...metric,
                source: 'Cached Projection',
                timestamp: legacyProjection.updatedAt,
                note: `Showing cached Open-Meteo model projection captured ${legacyProjection.updatedAt}.`,
              }
          record.projections = {
            temperatureAnomaly: markCached(cached.projections.temperatureAnomaly),
            consecutiveDryDays: markCached(cached.projections.consecutiveDryDays),
            extremeHeatDays: markCached(cached.projections.extremeHeatDays),
            heavyPrecipitationEvents: markCached(cached.projections.heavyPrecipitationEvents),
          }
          record.modelAgreement = cached.modelAgreement
        }
      }
      cacheWrite(projectionCacheKey, legacyProjection)
      return
    }

    const baselineResponse = await fetchDailyPeriod(
      regions,
      '1991-01-01',
      '2020-12-31',
      scenario,
      year,
      signal,
      forceRefresh,
    )
    const targetResponse = await fetchDailyPeriod(
      regions,
      year === 2030 || year === 2034 ? '2025-01-01' : '2040-01-01',
      year === 2030 || year === 2034 ? '2034-12-31' : '2049-12-31',
      scenario,
      year,
      signal,
      forceRefresh,
    )
    if (baselineResponse.warning) warnings.push(baselineResponse.warning)
    if (targetResponse.warning) warnings.push(targetResponse.warning)
    const baselineByLocation = locationMap(baselineResponse.data)
    const targetByLocation = locationMap(targetResponse.data)
    const summary: Record<string, Pick<RegionClimateRecord, 'projections' | 'modelAgreement'>> = {}
    for (const [index, region] of regions.entries()) {
      const projection = buildProjection(
        region,
        year,
        baselineByLocation.get(index),
        targetByLocation.get(index),
        baselineResponse.updatedAt,
        targetResponse.updatedAt,
        targetResponse.cached || baselineResponse.cached
          ? [targetResponse.cached ? targetResponse.updatedAt : '', baselineResponse.cached ? baselineResponse.updatedAt : '']
              .filter(Boolean)
              .sort((left, right) => Date.parse(right) - Date.parse(left))[0]
          : undefined,
        targetResponse.rateLimited
          ? targetResponse.updatedAt
          : baselineResponse.rateLimited
            ? baselineResponse.updatedAt
            : undefined,
      )
      baseline[index].projections = projection.projections
      baseline[index].modelAgreement = projection.modelAgreement
      summary[region.id] = projection
    }
    if (!baselineResponse.stale && !targetResponse.stale) {
      cacheWrite(projectionCacheKey, {
        data: summary,
        updatedAt: new Date().toISOString(),
      })
    }
  })().catch((error: unknown) => {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    const message = error instanceof Error ? error.message : 'Unknown climate API error.'
    if (error instanceof HttpError && error.status === 400) {
      markProjectionRequestKnownBad(year)
    }
    warnings.push(`CMIP6 Climate API unavailable: ${message} Projection values are withheld.`)
    const isEligibleForOfflineFallback = error instanceof ApiCooldownError ||
      error instanceof TypeError ||
      (error instanceof HttpError && (error.status === 429 || error.status >= 500))
    for (const record of baseline) {
      const stale = staleProjection?.data[record.regionId]
      if (stale && staleProjection) {
        const rateLimitedAt = staleProjection.updatedAt
        const isRateLimited = error instanceof HttpError && error.status === 429
        const markCached = (metric: ClimateMetric): ClimateMetric => metric.value === null
          ? metric
          : {
              ...metric,
              source: isRateLimited ? 'Cached Projection (Rate-Limited)' : 'Cached Projection',
              timestamp: rateLimitedAt,
              note: isRateLimited
                ? `HTTP 429 rate limit. Showing cached projection captured ${rateLimitedAt}; no fresh response was available.`
                : `Open-Meteo request failed. Showing cached projection captured ${rateLimitedAt}; no fresh response was available.`,
            }
        record.projections = {
          temperatureAnomaly: markCached(stale.projections.temperatureAnomaly),
          consecutiveDryDays: markCached(stale.projections.consecutiveDryDays),
          extremeHeatDays: markCached(stale.projections.extremeHeatDays),
          heavyPrecipitationEvents: markCached(stale.projections.heavyPrecipitationEvents),
        }
        record.modelAgreement = stale.modelAgreement
        continue
      }
      if (isEligibleForOfflineFallback) {
        const region = regions.find((item) => item.id === record.regionId)
        if (region) {
          record.projections = offlineReferenceRecord(region, year, `Open-Meteo request failed: ${message}`)
          record.modelAgreement = 'Low'
          record.limitations.push(ipccReferenceBaselines[year].limitation)
          continue
        }
      }
      const unavailable = unavailableProjection(
        regions.find((region) => region.id === record.regionId) ?? regions[0],
        year,
        `Climate API request failed: ${message}`,
      )
      record.projections = {
        temperatureAnomaly: unavailable,
        consecutiveDryDays: unavailable,
        extremeHeatDays: unavailable,
        heavyPrecipitationEvents: unavailable,
      }
      record.modelAgreement = 'Low'
    }
  })

  await Promise.all([telemetryPromise, projectionPromise])
  return {
    byRegion: Object.fromEntries(baseline.map((record) => [record.regionId, record])),
    retrievedAt: new Date().toISOString(),
    warnings,
    limitations,
  }
}
