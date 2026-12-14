import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, CircleHelp, Database, Globe2, Leaf, Link2, MapPin, Moon, RotateCcw, Sun, Upload } from 'lucide-react'
import { ComponentErrorBoundary } from './components/ComponentErrorBoundary'
import { CommunityGlossary } from './components/CommunityGlossary'
import { ApiTelemetryPill } from './components/ApiTelemetryPill'
import { QuickStartGuideModal } from './components/QuickStartGuideModal'
import { ScenarioPresetBar } from './components/ScenarioPresetBar'
import { WorkshopPrintSheet } from './components/WorkshopPrintSheet'
import { VulnerabilitySidebar } from './components/VulnerabilitySidebar'
import {
  getCommunityRiskSummary,
  type CommunityLanguage,
} from './data/communityGlossary'
import { regions } from './data/regions'
import type { ResearchScenarioPreset } from './data/researchScenarioPresets'
import { createAdaptationBriefings } from './data/adaptationGuidanceEngine'
import { defaultBudgetAllocations } from './data/budgetAllocations'
import { createPolicySubmissionMarkdown, downloadPolicySubmission, printPolicySubmission } from './utils/dossierExporter'
import { summarizeProvenance } from './utils/provenanceAudit'
import { createReproducibleCitation } from './utils/reproducibleCitation'
import { parseWorkspaceBackup, type WorkspaceBackup } from './utils/workspaceState'
import { readLocalStorage, removeLocalStorage, writeLocalStorage } from './utils/safeStorage'
import { createBaselineClimateBundle, fetchClimateBundle, type ClimateBundle } from './services/climateApi'
import { useApiCooldown } from './hooks/useApiCooldown'
import {
  loadCommunityObservations,
  observationsToCsv,
  saveCommunityObservations,
} from './services/communityObservations'
import {
  calculateRegionalRisk,
  calculateVulnerabilityWeightSensitivity,
  getRiskLevel,
} from './utils/riskEngine'
import type {
  AssessmentOptions,
  AuditEvent,
  Archetype,
  CommunityObservation,
  HazardFilter,
  IdpBudgetAllocations,
  Region,
  ResearcherDataset,
  Scenario,
  ScenarioSnapshot,
  Sector,
  SystemFocus,
  TimeHorizon,
  VulnerabilityWeights,
} from './types'
import './App.css'

const AnalyticsPanel = lazy(() =>
  import('./components/AnalyticsPanel').then((module) => ({
    default: module.AnalyticsPanel,
  })),
)
const MapView = lazy(() =>
  import('./components/MapView').then((module) => ({
    default: module.MapView,
  })),
)
const UploadDatasetModal = lazy(() =>
  import('./components/UploadDatasetModal').then((module) => ({
    default: module.UploadDatasetModal,
  })),
)
const CommunityObservationModal = lazy(() =>
  import('./components/CommunityObservationModal').then((module) => ({
    default: module.CommunityObservationModal,
  })),
)
const LazyBottomResearchDock = lazy(() =>
  import('./components/BottomResearchDock').then((module) => ({
    default: module.BottomResearchDock,
  })),
)

const defaultWeights: VulnerabilityWeights = {
  inequality: 55,
  gender: 50,
  services: 65,
}

const allSectors: Sector[] = [
  'Agriculture',
  'Mining & extractives',
  'Forestry & biodiversity',
  'Coastal & marine',
]
const scenarioSnapshotStorageKey = 'cra-scenario-snapshot-a-v1'

function isScenarioSnapshot(value: unknown): value is ScenarioSnapshot {
  if (!value || typeof value !== 'object') return false
  const snapshot = value as Partial<ScenarioSnapshot>
  const weights = snapshot.weights
  if (
    snapshot.schemaVersion !== 1 ||
    typeof snapshot.pinnedAt !== 'string' ||
    typeof snapshot.selectedRegionId !== 'string' ||
    !['SSP1-2.6', 'SSP2-4.5', 'SSP5-8.5'].includes(snapshot.scenario ?? '') ||
    ![2030, 2034, 2050, 2080].includes(snapshot.year ?? 0) ||
    typeof snapshot.hazard !== 'string' ||
    typeof snapshot.system !== 'string' ||
    typeof snapshot.compoundShockMode !== 'boolean' ||
    !weights ||
    !Number.isFinite(weights.inequality) ||
    !Number.isFinite(weights.gender) ||
    !Number.isFinite(weights.services) ||
    !Array.isArray(snapshot.sectors) ||
    !snapshot.sectors.every((item) => typeof item === 'string') ||
    !Array.isArray(snapshot.archetypes) ||
    !snapshot.archetypes.every((item) => typeof item === 'string') ||
    typeof snapshot.extractivePressureLayer !== 'boolean' ||
    typeof snapshot.foodChokepointLayer !== 'boolean' ||
    typeof snapshot.byRegion !== 'object' ||
    snapshot.byRegion === null
  ) return false
  return Object.values(snapshot.byRegion).every((components) =>
    !!components &&
    Number.isFinite(components.risk) &&
    Number.isFinite(components.hazard) &&
    Number.isFinite(components.exposure) &&
    Number.isFinite(components.vulnerability),
  )
}

function loadScenarioSnapshot(): ScenarioSnapshot | undefined {
  const { value: saved, available } = readLocalStorage(scenarioSnapshotStorageKey)
  if (!available || !saved) return undefined
  try {
    const parsed: unknown = JSON.parse(saved)
    return isScenarioSnapshot(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Continue to the document-based clipboard fallback.
  }
  try {
    const input = document.createElement('textarea')
    input.value = text
    input.setAttribute('readonly', '')
    input.style.position = 'fixed'
    input.style.opacity = '0'
    document.body.append(input)
    input.select()
    const copied = document.execCommand('copy')
    input.remove()
    return copied
  } catch {
    return false
  }
}

interface ScenarioUrlState {
  scenario: Scenario
  year: TimeHorizon
  hazard: HazardFilter
  system: SystemFocus
  selectedRegionId: string
  weights: VulnerabilityWeights
  compoundShockMode: boolean
  colorblindSafePalette: boolean
}

function readScenarioUrl(): ScenarioUrlState {
  const defaults: ScenarioUrlState = {
    scenario: 'SSP2-4.5',
    year: 2050,
    hazard: 'All hazards',
    system: 'Human systems',
    selectedRegionId: regions[0].id,
    weights: defaultWeights,
    compoundShockMode: false,
    colorblindSafePalette: false,
  }
  if (typeof window === 'undefined') return defaults
  const params = new URLSearchParams(window.location.search)
  const select = <T extends string>(key: string, values: readonly T[], fallback: T): T => {
    const value = params.get(key)
    return value !== null && values.includes(value as T) ? value as T : fallback
  }
  const weight = (key: keyof VulnerabilityWeights, fallback: number): number => {
    const raw = params.get(key)
    if (raw === null || raw.trim() === '') return fallback
    const value = Number(raw)
    return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : fallback
  }
  const horizon = Number(params.get('year'))
  return {
    scenario: select('scenario', ['SSP1-2.6', 'SSP2-4.5', 'SSP5-8.5'], defaults.scenario),
    year: ([2030, 2034, 2050, 2080] as const).includes(horizon as TimeHorizon)
      ? horizon as TimeHorizon
      : defaults.year,
    hazard: select(
      'hazard',
      ['All hazards', 'Drought & water scarcity', 'Extreme heat', 'Coastal & inland flooding', 'Wildfire'],
      defaults.hazard,
    ),
    system: select('system', ['Human systems', 'Economic systems', 'Natural systems'], defaults.system),
    selectedRegionId: regions.some((region) => region.id === params.get('region'))
      ? params.get('region') as string
      : defaults.selectedRegionId,
    weights: {
      inequality: weight('inequality', defaults.weights.inequality),
      gender: weight('gender', defaults.weights.gender),
      services: weight('services', defaults.weights.services),
    },
    compoundShockMode: params.get('compound') === '1',
    colorblindSafePalette: params.get('palette') === 'cb',
  }
}

function App() {
  const [initialScenarioUrl] = useState(readScenarioUrl)
  const [scenario, setScenario] = useState<Scenario>(initialScenarioUrl.scenario)
  const [year, setYear] = useState<TimeHorizon>(initialScenarioUrl.year)
  const [hazard, setHazard] = useState<HazardFilter>(initialScenarioUrl.hazard)
  const [system, setSystem] = useState<SystemFocus>(initialScenarioUrl.system)
  const [sectors, setSectors] = useState<Sector[]>(allSectors)
  const [archetypes, setArchetypes] = useState<Archetype[]>([
    'Informal settlements',
    'Rural traditional',
  ])
  const [weights, setWeights] = useState(initialScenarioUrl.weights)
  const [compoundShockMode, setCompoundShockMode] = useState(initialScenarioUrl.compoundShockMode)
  const [colorblindSafePalette, setColorblindSafePalette] = useState(initialScenarioUrl.colorblindSafePalette)
  const [budgetAllocations, setBudgetAllocations] = useState<IdpBudgetAllocations>(defaultBudgetAllocations)
  const [auditLog, setAuditLog] = useState<AuditEvent[]>([])
  const [scenarioSnapshot, setScenarioSnapshot] = useState<ScenarioSnapshot | undefined>(
    loadScenarioSnapshot,
  )
  const [citationPreview, setCitationPreview] = useState('')
  const [selectedRegionId, setSelectedRegionId] = useState(initialScenarioUrl.selectedRegionId)
  const [mapFocusRequest, setMapFocusRequest] = useState(0)
  const [researchDockCollapsed, setResearchDockCollapsed] = useState(false)
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false)
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false)
  const [linkToast, setLinkToast] = useState('')
  const linkToastTimer = useRef<number | null>(null)
  const workspaceInputRef = useRef<HTMLInputElement>(null)
  const [isDark, setIsDark] = useState(true)
  const [researchDataset, setResearchDataset] = useState<ResearcherDataset>()
  const [uploadOpen, setUploadOpen] = useState(false)
  const [extractivePressureLayer, setExtractivePressureLayer] = useState(false)
  const [historicalBenchmarkLayer, setHistoricalBenchmarkLayer] = useState(false)
  const [foodChokepointLayer, setFoodChokepointLayer] = useState(false)
  const [evidenceActionError, setEvidenceActionError] = useState<string>()
  const [communityObservationStore] = useState(loadCommunityObservations)
  const [communityObservations, setCommunityObservations] = useState<CommunityObservation[]>(
    communityObservationStore.observations,
  )
  const [observationStorageWarning, setObservationStorageWarning] = useState(
    communityObservationStore.warning,
  )
  const [observationOpen, setObservationOpen] = useState(false)
  const [observationPinMode, setObservationPinMode] = useState(false)
  const [observationPin, setObservationPin] = useState<[number, number] | null>(null)
  const [language, setLanguage] = useState<CommunityLanguage>('en')
  const [glossaryOpen, setGlossaryOpen] = useState(false)
  const [quickStartOpen, setQuickStartOpen] = useState(false)
  const [climateBundle, setClimateBundle] = useState<ClimateBundle>(() =>
    createBaselineClimateBundle(regions, initialScenarioUrl.year),
  )
  const [climateLoading, setClimateLoading] = useState(true)
  const requestController = useRef<AbortController | null>(null)
  const {
    isRateLimited,
    secondsRemaining,
    clearCooldown,
  } = useApiCooldown()
  const recordAudit = useCallback((action: AuditEvent['action'], detail: string) => {
    setAuditLog((current) => [
      ...current,
      { timestamp: new Date().toISOString(), action, detail },
    ].slice(-50))
  }, [])
  const handleScenarioChange = useCallback((nextScenario: Scenario) => {
    if (nextScenario !== scenario) {
      recordAudit('Scenario switched', `${scenario} → ${nextScenario}`)
      setScenario(nextScenario)
    }
  }, [recordAudit, scenario])

  const loadClimate = useCallback((forceRefresh = false, targetRegions: Region[] = regions) => {
    requestController.current?.abort()
    const controller = new AbortController()
    requestController.current = controller
    if (forceRefresh) setClimateLoading(true)
    const isFullBundle = targetRegions.length === regions.length &&
      targetRegions.every((region, index) => region.id === regions[index].id)
    void fetchClimateBundle(targetRegions, year, controller.signal, forceRefresh, scenario)
      .then((bundle) => {
        if (controller.signal.aborted) return
        setClimateBundle((current) => isFullBundle
          ? bundle
          : {
              ...current,
              byRegion: { ...current.byRegion, ...bundle.byRegion },
              retrievedAt: bundle.retrievedAt,
              warnings: bundle.warnings,
              limitations: bundle.limitations,
            })
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        const message = error instanceof Error ? error.message : 'Unexpected climate data error.'
        setClimateBundle((current) => ({
          ...current,
          warnings: [...current.warnings, message],
        }))
      })
      .finally(() => {
        if (!controller.signal.aborted) setClimateLoading(false)
      })
  }, [year, scenario])

  useEffect(() => {
    requestController.current?.abort()
    const request = window.setTimeout(() => loadClimate(), 300)
    return () => {
      window.clearTimeout(request)
      requestController.current?.abort()
    }
  }, [loadClimate])

  useEffect(() => {
    const timer = window.setInterval(() => loadClimate(), 15 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [loadClimate])

  const riskOptions = useMemo<AssessmentOptions>(
    () => ({
        scenario,
        year,
        hazard,
        system,
        sectors,
        archetypes,
        weights,
        compoundShockMode,
        extractivePressureLayer,
        foodChokepointLayer,
      }),
    [scenario, year, hazard, system, sectors, archetypes, weights, compoundShockMode, extractivePressureLayer, foodChokepointLayer],
  )

  const assessments = useMemo(
    () => regions.map((region) =>
      calculateRegionalRisk(
        region,
        riskOptions,
        climateBundle.byRegion[region.id],
        researchDataset?.byRegion[region.id],
      ),
    ),
    [riskOptions, climateBundle, researchDataset],
  )

  const selectedAssessment =
    assessments.find((assessment) => assessment.region.id === selectedRegionId) ??
    assessments[0]
  const cooldownWasActive = useRef(isRateLimited)
  useEffect(() => {
    if (cooldownWasActive.current && !isRateLimited) {
      clearCooldown()
      loadClimate(true, [selectedAssessment.region])
    }
    cooldownWasActive.current = isRateLimited
  }, [
    isRateLimited,
    clearCooldown,
    loadClimate,
    selectedAssessment.region,
  ])
  const primarySector = sectors.find((sector) =>
    selectedAssessment.region.sectors.includes(sector),
  ) ?? selectedAssessment.region.sectors[0]
  const selectedClimate = climateBundle.byRegion[selectedAssessment.region.id]
  const vulnerabilitySensitivity = useMemo(
    () => calculateVulnerabilityWeightSensitivity(
      selectedAssessment.region,
      riskOptions,
      selectedClimate,
      selectedAssessment.researcherData,
    ),
    [selectedAssessment, riskOptions, selectedClimate],
  )
  const cachedRegionCount = Object.values(climateBundle.byRegion).filter((record) =>
    [...Object.values(record.telemetry), ...Object.values(record.projections)]
      .some((metric) => metric.source !== 'Baseline Dataset'),
  ).length
  const briefings = useMemo(
    () => createAdaptationBriefings(selectedAssessment, {
      scenario,
      year,
      hazard,
      system,
      sectors,
      archetypes,
      weights,
      compoundShockMode,
      extractivePressureLayer,
      foodChokepointLayer,
    }, primarySector),
    [selectedAssessment, scenario, year, hazard, system, sectors, archetypes, weights, compoundShockMode, primarySector, extractivePressureLayer, foodChokepointLayer],
  )

  useEffect(() => {
    const url = new URL(window.location.href)
    url.searchParams.set('region', selectedRegionId)
    url.searchParams.set('scenario', scenario)
    url.searchParams.set('year', String(year))
    url.searchParams.set('hazard', hazard)
    url.searchParams.set('system', system)
    url.searchParams.set('inequality', String(weights.inequality))
    url.searchParams.set('gender', String(weights.gender))
    url.searchParams.set('services', String(weights.services))
    if (compoundShockMode) url.searchParams.set('compound', '1')
    else url.searchParams.delete('compound')
    if (colorblindSafePalette) url.searchParams.set('palette', 'cb')
    else url.searchParams.delete('palette')
    const nextLocation = `${url.pathname}${url.search}${url.hash}`
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== nextLocation) {
      window.history.replaceState(window.history.state, '', nextLocation)
    }
  }, [selectedRegionId, scenario, year, hazard, system, weights, compoundShockMode, colorblindSafePalette])

  useEffect(() => () => {
    if (linkToastTimer.current !== null) window.clearTimeout(linkToastTimer.current)
  }, [])

  const toggleSector = (sector: Sector) => {
    setSectors((current) =>
      current.includes(sector)
        ? current.filter((item) => item !== sector)
        : [...current, sector],
    )
  }

  const toggleArchetype = (archetype: Archetype) => {
    setArchetypes((current) =>
      current.includes(archetype)
        ? current.filter((item) => item !== archetype)
        : [...current, archetype],
    )
  }
  const changeYear = (nextYear: TimeHorizon) => {
    setClimateLoading(true)
    setClimateBundle(createBaselineClimateBundle(regions, nextYear))
    setYear(nextYear)
  }

  const handleCommunityObservationSubmit = (
    input: Omit<CommunityObservation, 'id' | 'createdAt'>,
  ) => {
    const observation: CommunityObservation = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    }
    const nextObservations = [...communityObservations, observation]
    const stored = saveCommunityObservations(nextObservations)
    setCommunityObservations(nextObservations)
    recordAudit(
      'Community observation logged',
      `${input.category} · ${input.municipality}${input.ward ? `, Ward ${input.ward}` : ''} · severity ${input.severity}/5`,
    )
    setObservationStorageWarning(stored
      ? undefined
      : 'Observation was added for this session only because browser storage is unavailable or full. Export it before closing this page.')
    setObservationOpen(false)
    setObservationPinMode(false)
    setObservationPin(null)
    if (!stored) {
      setLinkToast('Observation added for this session only')
      if (linkToastTimer.current !== null) window.clearTimeout(linkToastTimer.current)
      linkToastTimer.current = window.setTimeout(() => setLinkToast(''), 3_500)
    }
  }

  const exportCommunityObservations = (format: 'json' | 'csv') => {
    const content = format === 'json'
      ? JSON.stringify(communityObservations, null, 2)
      : observationsToCsv(communityObservations)
    const blob = new Blob([content], {
      type: format === 'json' ? 'application/json' : 'text/csv',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `community-climate-observations.${format}`
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
  }

  const exportReport = (format: 'json' | 'csv') => {
    const reportAssessments = assessments.map((assessment) => {
      const regionClimate = climateBundle.byRegion[assessment.region.id]
      const regionPrimarySector = sectors.find((sector) =>
        assessment.region.sectors.includes(sector),
      ) ?? assessment.region.sectors[0]
      const adaptationBriefings = createAdaptationBriefings(assessment, {
        scenario,
        year,
        hazard,
        system,
        sectors,
        archetypes,
        weights,
        compoundShockMode,
        extractivePressureLayer,
        foodChokepointLayer,
      }, regionPrimarySector)
      return {
        region: assessment.region.name,
        regionId: assessment.region.id,
        province: assessment.region.province,
        coordinates: {
          latitude: assessment.region.center[0],
          longitude: assessment.region.center[1],
        },
        risk: {
          hazard: assessment.hazardIntensity,
          baseHazardIntensity: assessment.baseHazardIntensity,
          compoundShockContribution: assessment.compoundShockContribution,
          exposure: assessment.exposure,
          vulnerability: assessment.vulnerability,
          composite: assessment.score,
          hazardSource: assessment.hazardSource,
          equation: 'R = H × E × V',
          source: regionClimate,
          foodChokepointIndex: assessment.foodChokepointIndex,
          foodChokepointLayerIncluded: foodChokepointLayer,
          foodChokepointExposureContribution: assessment.foodChokepointContribution,
        },
        ecologicalDebtAndJustTransition: {
          extractivePressure: assessment.region.extractivePressure,
          fossilEmploymentDependence: assessment.region.fossilEmploymentDependence,
          workerTransitionPotential: assessment.region.workerTransitionPotential,
          extractiveOverlayIncluded: extractivePressureLayer,
          exposureContribution: assessment.extractivePressureContribution,
          foodChokepointIndex: assessment.foodChokepointIndex,
          foodChokepointLayerIncluded: foodChokepointLayer,
          foodChokepointExposureContribution: assessment.foodChokepointContribution,
        },
        researcherData: assessment.researcherData ?? null,
        provenance: summarizeProvenance(regionClimate, researchDataset),
        assetFailures: assessment.failures,
        adaptationBriefings,
      }
    })
    const report = {
      generatedAt: new Date().toISOString(),
      geography: 'South Africa — synthetic illustrative study areas, not official boundaries',
      scenario,
      timeHorizon: year,
      compoundShockMode,
      colorblindSafePalette,
      timeHorizonNote: year === 2034
        ? 'CJC movement planning milestone: 1.5°C global overshoot / approximately 3°C Southern Africa regional heating; a framing milestone, not an Open-Meteo scenario projection.'
        : undefined,
      hazard,
      systemFocus: system,
      primarySector,
      selectedSectors: sectors,
      justiceFramework: {
        alignment: 'Climate Justice Charter movement values; independent dashboard, not an official CJC adoption or CJCM endorsement.',
        constitutionalContext: 'South African Constitution section 234 permits Parliament to adopt charters consistent with the Constitution.',
        ecologicalDebtOverlayIncluded: extractivePressureLayer,
        foodChokepointOverlayIncluded: foodChokepointLayer,
        historicalBenchmarkLayerIncluded: historicalBenchmarkLayer,
        extractivePressureData: 'Illustrative screening layer; not verified permit, emissions, tailings or employment data.',
      },
      vulnerabilityWeights: weights,
      idpBudgetAllocations: budgetAllocations,
      auditAndProvenance: {
        activeOverrides: {
          scenario,
          year,
          hazard,
          system,
          compoundShockMode,
          colorblindSafePalette,
          vulnerabilityWeights: weights,
          idpBudgetAllocations: budgetAllocations,
        },
        actions: auditLog,
        provenanceByRegion: reportAssessments.map((assessment) => ({
          regionId: assessment.regionId,
          region: assessment.region,
          counts: assessment.provenance,
        })),
      },
      method: {
        formula: 'R = H × E × V',
        scale: '0.00–1.00',
        scenarioSensitivity: {
          'SSP1-2.6': 0.92,
          'SSP2-4.5': 1,
          'SSP5-8.5': 1.08,
        }[scenario],
        compoundShock: {
          enabled: compoundShockMode,
          screeningRule: 'Add up to 0.12 × the weaker modeled signal in a drought/flood or heat/water-stress pair, then apply scenario sensitivity.',
          rawClimateMetricsModified: false,
        },
        interpretation: 'IPCC AR6 WGII conceptual framing; dashboard screening index, not an official IPCC risk calculation.',
      },
      climateApi: {
        provider: 'Open-Meteo',
        forecastEndpoint: 'https://api.open-meteo.com/v1/forecast',
        climateEndpoint: 'https://climate-api.open-meteo.com/v1/climate',
        retrievedAt: climateBundle.retrievedAt,
        models: ['EC_Earth3P_HR', 'MPI_ESM1_2_XR'],
        modelAgreement: selectedClimate?.modelAgreement ?? 'Low',
        cache: 'Persistent local cache: forecast 1 hour; climate projections 24 hours; request key includes coordinates, scenario setting and horizon.',
        warnings: climateBundle.warnings,
        limitations: climateBundle.limitations,
      },
      researcherDataset: researchDataset ?? null,
      communityObservations,
      assessments: reportAssessments,
    }

    const contents =
      format === 'json'
        ? JSON.stringify(report, null, 2)
        : [
            [
              'region_id',
              'region',
              'province',
              'latitude',
              'longitude',
              'scenario',
              'time_horizon',
              'compound_shock_mode',
              'hazard',
              'system',
              'primary_sector',
              'risk_r',
              'risk_level',
              'risk_h',
              'base_risk_h',
              'compound_h_contribution',
              'risk_h_source',
              'risk_e',
              'risk_v',
              'extractive_pressure',
              'fossil_employment_dependence',
              'worker_transition_potential',
              'extractive_exposure_contribution',
              'food_chokepoint_index',
              'food_chokepoint_layer_included',
              'food_chokepoint_exposure_contribution',
              'inequality_weight',
              'gender_weight',
              'services_weight',
              'asset_failure',
              'failure_year',
              'failure_threshold',
              'briefing_title',
              'cjc_systemic_stream',
              'classification',
              'implementation_mechanism',
              'equity_impact',
              'lead_stakeholders',
              'institutional_collective_actors',
              'implementation_friction',
              'oversight_community_assembly_question',
              'implementation_horizon',
              'co_benefits',
              'key_risks',
              'briefing_priority',
              'live_and_cmip6_inputs_json',
              'researcher_overlay_json',
              'researcher_dataset_summary_json',
              'community_observations_json',
              'idp_budget_allocations_json',
              'provenance_counts_json',
              'session_audit_actions_json',
            ].join(','),
            ...reportAssessments.flatMap((assessment) => {
              const failures = assessment.assetFailures.length
                ? assessment.assetFailures
                : [{ asset: 'No threshold exceeded', year: '', riskThreshold: '' }]
              return failures.flatMap((failure) => assessment.adaptationBriefings.map((briefing) => {
                const row = [
                  assessment.regionId,
                  assessment.region,
                  assessment.province,
                  assessment.coordinates.latitude,
                  assessment.coordinates.longitude,
                  scenario,
                  year,
                  compoundShockMode,
                  hazard,
                  system,
                  primarySector,
                  assessment.risk.composite,
                  getRiskLevel(assessment.risk.composite),
                  assessment.risk.hazard,
                  assessment.risk.baseHazardIntensity,
                  assessment.risk.compoundShockContribution,
                  assessment.risk.hazardSource,
                  assessment.risk.exposure,
                  assessment.risk.vulnerability,
                  assessment.ecologicalDebtAndJustTransition.extractivePressure,
                  assessment.ecologicalDebtAndJustTransition.fossilEmploymentDependence,
                  assessment.ecologicalDebtAndJustTransition.workerTransitionPotential,
                  assessment.ecologicalDebtAndJustTransition.exposureContribution,
                  assessment.risk.foodChokepointIndex,
                  assessment.risk.foodChokepointLayerIncluded,
                  assessment.risk.foodChokepointExposureContribution,
                  weights.inequality,
                  weights.gender,
                  weights.services,
                  failure.asset,
                  failure.year,
                  failure.riskThreshold,
                  briefing.title,
                  briefing.justiceStream,
                  briefing.classification,
                  briefing.mechanism,
                  briefing.equityImpact,
                  briefing.stakeholders.join('; '),
                  briefing.institutionalActors.join('; '),
                  briefing.implementationFriction,
                  briefing.oversightQuestion,
                  briefing.horizon,
                  briefing.coBenefits.join('; '),
                  briefing.keyRisks.join('; '),
                  briefing.priorityScore,
                  JSON.stringify(assessment.risk.source),
                  JSON.stringify(assessment.researcherData),
                  JSON.stringify(researchDataset ?? null),
                  JSON.stringify(communityObservations),
                  JSON.stringify(budgetAllocations),
                  JSON.stringify(assessment.provenance),
                  JSON.stringify(auditLog),
                ]
                return row.map((value) =>
                  `"${String(value ?? '').replaceAll('"', '""')}"`,
                ).join(',')
              }))
            }),
          ].join('\n')
    const blob = new Blob([contents], {
      type: format === 'json' ? 'application/json' : 'text/csv',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `south-africa-cra-${year}-${scenario.toLowerCase()}.${format}`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1_000)
  }

  const createSubmission = () => createPolicySubmissionMarkdown({
    assessment: selectedAssessment,
    climate: selectedClimate,
    scenario,
    year,
    hazard,
    system,
    primarySector,
    selectedSectors: sectors,
    weights,
    compoundShockMode,
    budgetAllocations,
    auditLog,
    briefings,
    observations: communityObservations,
    researcherDataset: researchDataset,
    climateWarnings: climateBundle.warnings,
    historicalBenchmarkLayer,
    foodChokepointLayer,
  })

  const pinScenarioSnapshot = () => {
    const snapshot: ScenarioSnapshot = {
      schemaVersion: 1,
      pinnedAt: new Date().toISOString(),
      selectedRegionId,
      scenario,
      year,
      hazard,
      system,
      compoundShockMode,
      weights: { ...weights },
      sectors: [...sectors],
      archetypes: [...archetypes],
      extractivePressureLayer,
      foodChokepointLayer,
      datasetName: researchDataset?.fileName,
      byRegion: Object.fromEntries(assessments.map((assessment) => [
        assessment.region.id,
        {
          risk: assessment.score,
          hazard: assessment.hazardIntensity,
          exposure: assessment.exposure,
          vulnerability: assessment.vulnerability,
        },
      ])),
    }
    setScenarioSnapshot(snapshot)
    recordAudit(
      'Snapshot pinned',
      `Snapshot A saved for ${snapshot.scenario} · ${snapshot.year} · ${snapshot.hazard} · ${snapshot.system}`,
    )
    const stored = writeLocalStorage(scenarioSnapshotStorageKey, JSON.stringify(snapshot))
    setLinkToast(stored ? 'Snapshot A pinned' : 'Snapshot A pinned for this session only')
    if (linkToastTimer.current !== null) window.clearTimeout(linkToastTimer.current)
    linkToastTimer.current = window.setTimeout(() => setLinkToast(''), 2_500)
  }

  const clearScenarioSnapshot = () => {
    setScenarioSnapshot(undefined)
    const removed = removeLocalStorage(scenarioSnapshotStorageKey)
    setLinkToast(removed ? 'Snapshot A cleared' : 'Snapshot cleared for this session only')
    if (linkToastTimer.current !== null) window.clearTimeout(linkToastTimer.current)
    linkToastTimer.current = window.setTimeout(() => setLinkToast(''), 2_500)
  }

  const budgetKeys: (keyof IdpBudgetAllocations)[] = [
    'waterMaintenance',
    'settlementStormwater',
    'communityRenewables',
    'carbonInfrastructure',
  ]
  const budgetOverridesActive = budgetKeys.some((key) =>
    budgetAllocations[key] !== defaultBudgetAllocations[key],
  )

  const copyCitation = async () => {
    const exportTimestamp = new Date().toISOString()
    const citation = createReproducibleCitation({
      exportTimestamp,
      region: selectedAssessment.region.name,
      province: selectedAssessment.region.province,
      scenario,
      year,
      hazard,
      system,
      compoundShockMode,
      weights,
      sectors,
      archetypes,
      extractivePressureLayer,
      foodChokepointLayer,
      budgetAllocations,
      budgetOverridesActive,
      datasetName: researchDataset?.fileName,
      provenance: summarizeProvenance(selectedClimate, researchDataset),
    })
    const citationText = `${citation.plainText}\n\n${citation.bibtex}`
    setCitationPreview(citationText)
    const copied = await copyTextToClipboard(citationText)
    setLinkToast(copied ? 'Citation Copied' : 'Citation prepared below; clipboard access failed')
    if (linkToastTimer.current !== null) window.clearTimeout(linkToastTimer.current)
    linkToastTimer.current = window.setTimeout(() => setLinkToast(''), 3_500)
  }

  const unavailableMetrics = selectedClimate
    ? [
        { label: 'Temperature', metric: selectedClimate.telemetry.temperature },
        { label: 'Precipitation', metric: selectedClimate.telemetry.precipitation },
        { label: 'Wind speed', metric: selectedClimate.telemetry.windSpeed },
        { label: 'Soil moisture', metric: selectedClimate.telemetry.soilMoisture },
        { label: 'Temperature anomaly', metric: selectedClimate.projections.temperatureAnomaly },
        { label: 'Consecutive dry days', metric: selectedClimate.projections.consecutiveDryDays },
        { label: 'Extreme heat days', metric: selectedClimate.projections.extremeHeatDays },
        { label: 'Heavy precipitation events', metric: selectedClimate.projections.heavyPrecipitationEvents },
      ].filter(({ metric }) => metric.value === null).map(({ label }) => label)
    : ['Regional climate record']
  const activeOverrides = [
    `${scenario} · ${year} · ${hazard} · ${system}`,
    `Compound mode ${compoundShockMode ? 'on' : 'off'}`,
    `Weights I/G/S ${weights.inequality}/${weights.gender}/${weights.services}`,
    `Sectors ${sectors.join(', ') || 'none'}`,
    `Household archetypes ${archetypes.join(', ') || 'none'}`,
    `Extractives ${extractivePressureLayer ? 'on' : 'off'} · food chokepoints ${foodChokepointLayer ? 'on' : 'off'}`,
    `Budget water/stormwater/renewables/carbon R${budgetAllocations.waterMaintenance}/${budgetAllocations.settlementStormwater}/${budgetAllocations.communityRenewables}/${budgetAllocations.carbonInfrastructure}m ${budgetOverridesActive ? '(custom)' : '(demo defaults)'}`,
    researchDataset ? `Researcher dataset ${researchDataset.fileName}` : 'No researcher dataset',
  ]
  const activeOverrideBadges: string[] = []
  if (scenario !== 'SSP2-4.5') activeOverrideBadges.push(scenario)
  if (year !== 2050) activeOverrideBadges.push(`Horizon ${year}`)
  if (hazard !== 'All hazards') activeOverrideBadges.push(hazard)
  if (system !== 'Human systems') activeOverrideBadges.push(system)
  if (compoundShockMode) activeOverrideBadges.push('Compound Shock Mode')
  if (Object.keys(defaultWeights).some((key) =>
    weights[key as keyof VulnerabilityWeights] !== defaultWeights[key as keyof VulnerabilityWeights],
  )) activeOverrideBadges.push('Custom Weights')
  if (sectors.length !== allSectors.length || allSectors.some((sector) => !sectors.includes(sector))) {
    activeOverrideBadges.push('Custom Sector Layers')
  }
  if (
    archetypes.length !== 2 ||
    !archetypes.includes('Informal settlements') ||
    !archetypes.includes('Rural traditional')
  ) activeOverrideBadges.push('Custom Household Archetypes')
  if (extractivePressureLayer) activeOverrideBadges.push('Fossil Fuel & Extractives')
  if (historicalBenchmarkLayer) activeOverrideBadges.push('Historical Benchmarks')
  if (foodChokepointLayer) activeOverrideBadges.push('Food Chokepoints')
  if (budgetOverridesActive) activeOverrideBadges.push('Custom IDP Budget')
  if (colorblindSafePalette) activeOverrideBadges.push('Colorblind-Safe Palette')
  if (scenarioSnapshot) activeOverrideBadges.push('Snapshot A Pinned')
  if (researchDataset) activeOverrideBadges.push('Custom Dataset Active')

  const createWorkspaceBackup = (): WorkspaceBackup => ({
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    settings: {
      selectedRegionId,
      scenario,
      year,
      hazard,
      system,
      weights: { ...weights },
      sectors: [...sectors],
      archetypes: [...archetypes],
      compoundShockMode,
      colorblindSafePalette,
      extractivePressureLayer,
      historicalBenchmarkLayer,
      foodChokepointLayer,
    },
    budgetAllocations: { ...budgetAllocations },
    researcherDataset: researchDataset ?? null,
    scenarioSnapshot: scenarioSnapshot ?? null,
    communityObservations: [...communityObservations],
    auditLog: [...auditLog],
  })

  const exportWorkspaceJson = () => {
    const contents = JSON.stringify(createWorkspaceBackup(), null, 2)
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `south-africa-cra-workspace-${new Date().toISOString().slice(0, 10)}.json`
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
    setLinkToast('Workspace JSON exported')
    if (linkToastTimer.current !== null) window.clearTimeout(linkToastTimer.current)
    linkToastTimer.current = window.setTimeout(() => setLinkToast(''), 2_500)
  }

  const importWorkspaceJson = async (file?: File) => {
    if (!file) return
    try {
      if (file.size > 20 * 1024 * 1024) {
        throw new Error('Workspace files must be 20 MB or smaller.')
      }
      const workspace = parseWorkspaceBackup(
        await file.text(),
        regions.map((region) => region.id),
      )
      setSelectedRegionId(workspace.settings.selectedRegionId)
      setScenario(workspace.settings.scenario)
      setYear(workspace.settings.year)
      setHazard(workspace.settings.hazard)
      setSystem(workspace.settings.system)
      setWeights({ ...workspace.settings.weights })
      setSectors([...workspace.settings.sectors])
      setArchetypes([...workspace.settings.archetypes])
      setCompoundShockMode(workspace.settings.compoundShockMode)
      setColorblindSafePalette(workspace.settings.colorblindSafePalette)
      setExtractivePressureLayer(workspace.settings.extractivePressureLayer)
      setHistoricalBenchmarkLayer(workspace.settings.historicalBenchmarkLayer)
      setFoodChokepointLayer(workspace.settings.foodChokepointLayer)
      setBudgetAllocations({ ...workspace.budgetAllocations })
      setResearchDataset(workspace.researcherDataset ?? undefined)
      setScenarioSnapshot(workspace.scenarioSnapshot ?? undefined)
      setCommunityObservations([...workspace.communityObservations])
      setAuditLog([
        ...workspace.auditLog.slice(-49),
        {
          timestamp: new Date().toISOString(),
          action: 'Workspace imported',
          detail: `${file.name} · validated workspace schema v1`,
        },
      ])
      setMapFocusRequest((current) => current + 1)
      setUploadOpen(false)
      setObservationOpen(false)
      let storageWarning = ''
      if (saveCommunityObservations(workspace.communityObservations)) {
        setObservationStorageWarning(undefined)
      } else {
        storageWarning = ' Community logs are active for this session but could not be saved to browser storage.'
        setObservationStorageWarning('Imported community logs are active for this session but could not be saved to browser storage.')
      }
      const snapshotStored = workspace.scenarioSnapshot
        ? writeLocalStorage(scenarioSnapshotStorageKey, JSON.stringify(workspace.scenarioSnapshot))
        : removeLocalStorage(scenarioSnapshotStorageKey)
      if (!snapshotStored) {
        storageWarning += ' Snapshot A is active for this session but could not be persisted.'
      }
      setLinkToast(`Workspace imported${storageWarning}`)
    } catch (error) {
      setLinkToast(`Workspace import failed: ${error instanceof Error ? error.message : 'Unexpected import error.'}`)
    } finally {
      if (workspaceInputRef.current) workspaceInputRef.current.value = ''
      if (linkToastTimer.current !== null) window.clearTimeout(linkToastTimer.current)
      linkToastTimer.current = window.setTimeout(() => setLinkToast(''), 6_000)
    }
  }

  const resetFiltersAndWeights = () => {
    setSelectedRegionId(regions[0].id)
    setScenario('SSP2-4.5')
    setYear(2050)
    setHazard('All hazards')
    setSystem('Human systems')
    setWeights({ ...defaultWeights })
    setSectors([...allSectors])
    setArchetypes(['Informal settlements', 'Rural traditional'])
    setCompoundShockMode(false)
    setColorblindSafePalette(false)
    setExtractivePressureLayer(false)
    setHistoricalBenchmarkLayer(false)
    setFoodChokepointLayer(false)
    setMapFocusRequest((current) => current + 1)
    recordAudit('Workspace reset', 'Filters and vulnerability weights restored to defaults; climate records, dataset, budget edits, snapshots and community logs preserved.')
    setLinkToast('Filters & weights reset; climate data and research records preserved')
    if (linkToastTimer.current !== null) window.clearTimeout(linkToastTimer.current)
    linkToastTimer.current = window.setTimeout(() => setLinkToast(''), 4_000)
  }

  const downloadPolicyDossier = () => {
    setEvidenceActionError(undefined)
    try {
      downloadPolicySubmission(createSubmission())
    } catch (error) {
      setEvidenceActionError(error instanceof Error ? error.message : 'Could not create the policy submission.')
    }
  }

  const printPolicyDossier = () => {
    setEvidenceActionError(undefined)
    try {
      printPolicySubmission(createSubmission())
    } catch (error) {
      setEvidenceActionError(error instanceof Error ? error.message : 'Could not open the printable policy submission.')
    }
  }

  const selectRegion = (region: Region) => {
    if (region.id !== selectedRegionId) {
      recordAudit(
        'Region selected',
        `${selectedAssessment.region.name} → ${region.name}`,
      )
    }
    setSelectedRegionId(region.id)
    setMapFocusRequest((current) => current + 1)
  }

  const applyResearchDataset = (dataset: ResearcherDataset) => {
    setResearchDataset(dataset)
    recordAudit(
      'Dataset uploaded',
      `${dataset.fileName} · ${dataset.joinedRegionCount} joined region(s)`,
    )
  }

  const applyResearchPreset = (preset: ResearchScenarioPreset) => {
    const region = regions.find((item) => item.id === preset.regionId)
    if (!region) return
    selectRegion(region)
    setHazard(preset.hazard)
    setSystem(preset.system)
  }

  const copyScenarioLink = async () => {
    const copied = await copyTextToClipboard(window.location.href)
    setLinkToast(copied ? 'Link Copied' : 'Could not copy scenario link')
    if (linkToastTimer.current !== null) window.clearTimeout(linkToastTimer.current)
    linkToastTimer.current = window.setTimeout(() => setLinkToast(''), 2_500)
  }

  return (
    <main className={`app-shell ${isDark ? 'theme-dark' : 'theme-light'}`}>
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark">
            <Leaf size={19} strokeWidth={2.2} />
          </div>
          <div className="brand-copy">
            <p className="eyebrow">CJC-ALIGNED · COMMUNITY / WORKER-DRIVEN</p>
            <h1>South Africa People- & Worker-Driven Climate Justice Risk Platform</h1>
          </div>
        </div>
        <div className="header-controls">
          <div className="header-actions">
            <ApiTelemetryPill
              isRateLimited={isRateLimited}
              secondsRemaining={secondsRemaining}
              cachedRegionCount={cachedRegionCount}
            />
            <button
              aria-label="Open CJCM Quick-Start Guide"
              className="icon-button quick-start-trigger"
              onClick={() => setQuickStartOpen(true)}
              title="CJCM Quick-Start Guide"
              type="button"
            >
              <CircleHelp size={17} />
            </button>
            <button
              aria-label="Copy Scenario Link"
              className="scenario-link-trigger"
              onClick={() => void copyScenarioLink()}
              type="button"
            >
              <Link2 size={14} /> <span>Copy Scenario Link</span>
            </button>
            {linkToast && <span className="scenario-link-toast" role="status">{linkToast}</span>}
            <button
              className="upload-trigger"
              onClick={() => {
                setGlossaryOpen(false)
                setUploadOpen(true)
              }}
              type="button"
            >
              {researchDataset ? <Database size={14} /> : <Upload size={14} />}
              <span>
                {researchDataset
                  ? `${researchDataset.joinedRegionCount} regions loaded`
                  : 'Upload Researcher Dataset'}
              </span>
            </button>
            <button
              aria-label="Log Community / Worker Observation"
              className="community-trigger"
              onClick={() => {
                setGlossaryOpen(false)
                setObservationPin(null)
                setObservationPinMode(false)
                setObservationOpen(true)
              }}
              type="button"
            >
              <MapPin size={14} />
              <span>Log Community / Worker Observation</span>
              {communityObservations.length > 0 && <b>{communityObservations.length}</b>}
            </button>
            <CommunityGlossary
              language={language}
              region={selectedAssessment.region.name}
              riskLevel={getRiskLevel(selectedAssessment.score)}
              hazard={hazard}
              year={year}
              observationCount={communityObservations.length}
              open={glossaryOpen}
              onOpenChange={setGlossaryOpen}
              onLanguageChange={setLanguage}
            />
            <button
              aria-label={`Switch to ${isDark ? 'light' : 'dark'} theme`}
              className="icon-button theme-toggle"
              onClick={() => setIsDark((current) => !current)}
              title="Toggle light and dark theme"
              type="button"
            >
              {isDark ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </div>
      </header>

      <section className="active-overrides-strip" aria-label="Active workspace overrides and actions">
        <div className="active-overrides-content">
          <strong>Active Overrides</strong>
          <div className="active-override-badges">
            {activeOverrideBadges.length
              ? activeOverrideBadges.map((override) => <span key={override}>{override}</span>)
              : <span className="no-active-overrides">None · default screening settings</span>}
          </div>
        </div>
        <div className="workspace-actions">
          <button aria-label="Reset filters and vulnerability weights" onClick={resetFiltersAndWeights} type="button">
            <RotateCcw size={13} /> Reset Filters & Weights
          </button>
          <button aria-label="Export workspace as JSON" onClick={exportWorkspaceJson} type="button">
            <ArrowDownToLine size={13} /> Export Workspace JSON
          </button>
          <button aria-label="Import workspace from JSON" onClick={() => workspaceInputRef.current?.click()} type="button">
            <Upload size={13} /> Import Workspace JSON
          </button>
          <input
            accept=".json,application/json"
            aria-label="Select workspace JSON file"
            hidden
            onChange={(event) => void importWorkspaceJson(event.currentTarget.files?.[0])}
            ref={workspaceInputRef}
            type="file"
          />
        </div>
        <small className="workspace-data-note">
          Workspace files include community logs and joined researcher overlays; climate API responses and caches stay local.
        </small>
      </section>

      <section className="dashboard-intro">
        <div>
          <div className="breadcrumb">
            <Globe2 size={13} />
            <span>National overview</span>
            <span className="breadcrumb-divider">/</span>
            <span className="breadcrumb-current">{selectedAssessment.region.name}</span>
          </div>
          <h2>Understand risk. Organise a just transition.</h2>
          <p>
            A people- and worker-driven planning aid aligned with the Climate Justice Charter.
            Section 234 of the Constitution provides for Parliament to adopt charters consistent with the Constitution.
          </p>
        </div>
        <div className="intro-meta">
          <span className="live-dot" />
          <span>Scenario analysis</span>
          <span className="meta-divider" />
          <span>Updated for {year}</span>
        </div>
      </section>

      <div className="responsive-drawer-controls" role="group" aria-label="Dashboard panels">
        <button
          aria-label={leftDrawerOpen ? 'Close risk and justice controls' : 'Open risk and justice controls'}
          aria-controls="risk-control-panel"
          aria-expanded={leftDrawerOpen}
          onClick={() => {
            setLeftDrawerOpen((current) => !current)
            setRightDrawerOpen(false)
          }}
          type="button"
        >
          {leftDrawerOpen ? 'Hide controls' : 'Show controls'}
        </button>
        <button
          aria-label={rightDrawerOpen ? 'Close regional analytics' : 'Open regional analytics'}
          aria-controls="regional-analytics-panel"
          aria-expanded={rightDrawerOpen}
          onClick={() => {
            setRightDrawerOpen((current) => !current)
            setLeftDrawerOpen(false)
          }}
          type="button"
        >
          {rightDrawerOpen ? 'Hide analytics' : 'Show analytics'}
        </button>
      </div>

      <div className={`workspace-grid${leftDrawerOpen ? ' left-drawer-open' : ''}${rightDrawerOpen ? ' right-drawer-open' : ''}`}>
        <div className={`left-drawer-slot${leftDrawerOpen ? ' open' : ''}`} id="risk-control-panel">
          <VulnerabilitySidebar
            scenario={scenario}
            year={year}
            hazard={hazard}
            system={system}
            sectors={sectors}
            archetypes={archetypes}
            weights={weights}
            compoundShockMode={compoundShockMode}
            extractivePressureLayer={extractivePressureLayer}
            historicalBenchmarkLayer={historicalBenchmarkLayer}
            foodChokepointLayer={foodChokepointLayer}
            onScenarioChange={handleScenarioChange}
            onYearChange={changeYear}
            onHazardChange={setHazard}
            onCompoundShockChange={setCompoundShockMode}
            onSystemChange={setSystem}
            onSectorToggle={toggleSector}
            onSectorsChange={setSectors}
            onArchetypeToggle={toggleArchetype}
            onArchetypesChange={setArchetypes}
            onWeightsChange={setWeights}
            onExtractivePressureChange={setExtractivePressureLayer}
            onHistoricalBenchmarkChange={setHistoricalBenchmarkLayer}
            onFoodChokepointChange={setFoodChokepointLayer}
          />
        </div>

        <section
          className={`map-column${researchDockCollapsed ? ' dock-collapsed' : ''}`}
          aria-label="South Africa risk map and research dock"
        >
          <div className="map-panel panel">
            <div className="map-heading">
              <div>
                <p className="panel-kicker">SPATIAL RISK INDEX</p>
                <h3>South Africa</h3>
              </div>
              <div className="map-heading-right">
                <span className="map-layer-label">
                  <span className={`layer-dot${extractivePressureLayer ? ' extractive-layer-dot' : ''}`} />
                  {extractivePressureLayer ? 'Risk + extractive pressure' : 'Composite risk'}
                </span>
                <span className="map-zoom-label">CRS · {scenario}</span>
              </div>
            </div>
            <ScenarioPresetBar onApply={applyResearchPreset} />
            <div className="map-stage">
              <ComponentErrorBoundary label="GIS map">
                <Suspense fallback={<div className="map-canvas map-loading">Loading map layers…</div>}>
                  <MapView
                    assessments={assessments}
                    selectedRegionId={selectedRegionId}
                    observations={communityObservations}
                    extractivePressureLayer={extractivePressureLayer}
                    historicalBenchmarkLayer={historicalBenchmarkLayer}
                    foodChokepointLayer={foodChokepointLayer}
                    colorblindSafePalette={colorblindSafePalette}
                    observationPinMode={observationPinMode}
                    observationPin={observationPin}
                    focusRequest={mapFocusRequest}
                    onRegionSelect={selectRegion}
                    onObservationPin={(coordinate) => {
                      setObservationPin(coordinate)
                      setObservationPinMode(false)
                    }}
                  />
                </Suspense>
              </ComponentErrorBoundary>
              <div className="map-region-hud" title={`Coordinates ${selectedAssessment.region.center[0].toFixed(6)}, ${selectedAssessment.region.center[1].toFixed(6)} · Temperature ${selectedClimate?.telemetry.temperature.timestamp ?? 'unavailable'}`}>
                <div className="map-hud-score">
                  <span>SELECTED REGION</span>
                  <strong>{selectedAssessment.score.toFixed(2)}</strong>
                </div>
                <strong className="map-hud-region">{selectedAssessment.region.name}</strong>
                <span className="map-hud-risk">
                  {selectedAssessment.region.province} · {getRiskLevel(selectedAssessment.score)} risk
                </span>
                <div className="map-hud-temperature">
                  <span>
                    {selectedClimate?.telemetry.temperature.value === null ||
                      selectedClimate?.telemetry.temperature.value === undefined
                      ? 'Temperature unavailable'
                      : `${selectedClimate.telemetry.temperature.value.toFixed(1)} ${selectedClimate.telemetry.temperature.unit}`}
                  </span>
                  <small>{selectedClimate?.telemetry.temperature.source ?? 'Baseline Dataset'}</small>
                </div>
                <p>{getCommunityRiskSummary(
                  language,
                  selectedAssessment.region.name,
                  getRiskLevel(selectedAssessment.score),
                  hazard,
                  year,
                  communityObservations.length,
                )}</p>
                {selectedAssessment.failures[0] && (
                  <small className="map-hud-failure">
                    {selectedAssessment.failures[0].asset} · threshold by {selectedAssessment.failures[0].year}
                  </small>
                )}
              </div>
              <div
                className={`legend floating-map-legend${colorblindSafePalette ? ' colorblind-safe' : ''}`}
                role="group"
                aria-label="Map risk legend and display options"
              >
                <span className="legend-title">RISK</span>
                <span><i className="legend-swatch low" />Low</span>
                <span><i className="legend-swatch moderate" />Moderate</span>
                <span><i className="legend-swatch high" />High</span>
                <span><i className="legend-swatch critical" />Critical</span>
                <span><i className="legend-swatch unavailable" />Unavailable</span>
                <span><i className="legend-swatch community-report" />Community reports</span>
                {extractivePressureLayer && <span><i className="legend-swatch extractive-pressure" />Extractives</span>}
                {historicalBenchmarkLayer && <span><i className="legend-swatch historical-benchmark" />History</span>}
                {foodChokepointLayer && <span><i className="legend-swatch food-chokepoint" />Food-system</span>}
                <button
                  aria-label="Toggle colorblind-safe map palette"
                  aria-pressed={colorblindSafePalette}
                  className="legend-palette-toggle"
                  onClick={() => setColorblindSafePalette((current) => !current)}
                  type="button"
                >
                  {colorblindSafePalette ? 'Colorblind palette on' : 'Colorblind-safe palette'}
                </button>
              </div>
            </div>
            <div className="map-context-note">
              Illustrative study areas · not official boundaries · {communityObservations.length} community report{communityObservations.length === 1 ? '' : 's'} · not independently verified
            </div>
          </div>
          <Suspense fallback={<div className="research-dock-loading panel">Loading regional research tools…</div>}>
            <LazyBottomResearchDock
              assessment={selectedAssessment}
              assessments={assessments}
              climate={selectedClimate}
              scenario={scenario}
              hazard={hazard}
              system={system}
              primarySector={primarySector}
              options={riskOptions}
              selectedRegionId={selectedRegionId}
              collapsed={researchDockCollapsed}
              onToggleCollapsed={() => setResearchDockCollapsed((current) => !current)}
              onRegionSelect={selectRegion}
            />
          </Suspense>
        </section>

        <div className={`analytics-drawer-slot${rightDrawerOpen ? ' open' : ''}`} id="regional-analytics-panel">
          <Suspense fallback={<div className="analytics-loading panel">Loading regional analytics…</div>}>
            <AnalyticsPanel
              assessment={selectedAssessment}
              briefings={briefings}
              climate={selectedClimate}
              climateWarnings={climateBundle.warnings}
              scenario={scenario}
              hazard={hazard}
              system={system}
              primarySector={primarySector}
              year={year}
              weights={weights}
              assessments={assessments}
              scenarioSnapshot={scenarioSnapshot}
              vulnerabilitySensitivity={vulnerabilitySensitivity}
              onPinSnapshot={pinScenarioSnapshot}
              onClearSnapshot={clearScenarioSnapshot}
              activeOverrides={activeOverrides}
              unavailableMetrics={unavailableMetrics}
              citationPreview={citationPreview}
              onCopyCitation={() => void copyCitation()}
              compoundShockMode={compoundShockMode}
              budgetAllocations={budgetAllocations}
              onBudgetAllocationsChange={setBudgetAllocations}
              auditLog={auditLog}
              datasetName={researchDataset?.fileName}
              datasetWarnings={researchDataset?.warnings ?? []}
              communityObservations={communityObservations}
              onExportCommunityObservations={exportCommunityObservations}
              onAddObservation={() => {
                setGlossaryOpen(false)
                setObservationPin(null)
                setObservationPinMode(false)
                setObservationOpen(true)
              }}
              researcherDataset={researchDataset}
              historicalBenchmarkLayer={historicalBenchmarkLayer}
              foodChokepointLayer={foodChokepointLayer}
              onExport={exportReport}
              onRefresh={() => loadClimate(true)}
              refreshing={climateLoading}
              onDownloadSubmission={downloadPolicyDossier}
              onPrintSubmission={printPolicyDossier}
              onWorkshopPrint={() => window.print()}
              actionError={evidenceActionError}
            />
          </Suspense>
        </div>
      </div>
      <WorkshopPrintSheet
        assessment={selectedAssessment}
        assessments={assessments}
        climate={selectedClimate}
        year={year}
        hazard={hazard}
        observations={communityObservations}
        briefings={briefings}
        historicalBenchmarkLayer={historicalBenchmarkLayer}
        foodChokepointLayer={foodChokepointLayer}
      />
      <footer className="app-footer">
        <span>People- & worker-driven climate justice planning aid <span className="footer-dot">·</span> Open access</span>
        <span>Independent CJC-aligned tool · not CJCM-endorsed · synthetic areas/proxies · validate with local and official data</span>
      </footer>
      <button
        className="mobile-export"
        onClick={() => exportReport('json')}
        type="button"
      >
        <ArrowDownToLine size={16} /> Export JSON
      </button>
      {uploadOpen && (
        <ComponentErrorBoundary label="Dataset uploader">
          <Suspense fallback={null}>
            <UploadDatasetModal
              regions={regions}
              onClose={() => setUploadOpen(false)}
              onApply={applyResearchDataset}
            />
          </Suspense>
        </ComponentErrorBoundary>
      )}
      {observationOpen && (
        <Suspense fallback={null}>
          <CommunityObservationModal
            observations={communityObservations}
            pin={observationPin}
            pinMode={observationPinMode}
            storageWarning={observationStorageWarning}
            onClose={() => {
              setObservationOpen(false)
              setObservationPinMode(false)
            }}
            onStartPin={() => setObservationPinMode((current) => !current)}
            onSubmit={handleCommunityObservationSubmit}
            onExport={exportCommunityObservations}
          />
        </Suspense>
      )}
      {quickStartOpen && <QuickStartGuideModal onClose={() => setQuickStartOpen(false)} />}
    </main>
  )
}

export default App
