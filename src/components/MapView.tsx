import { useEffect, useRef, useState } from 'react'
import { CircleMarker, GeoJSON, MapContainer, Marker, ScaleControl, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import { divIcon } from 'leaflet'
import type { Feature, Geometry } from 'geojson'
import type { Layer, PathOptions } from 'leaflet'
import type { CommunityObservation, RegionalAssessment, Region } from '../types'
import { illustrativeTailingsSites, justiceZonesGeoJson } from '../data/justiceLayers'
import { historicalDisasterBenchmarks } from '../data/historicalBenchmarks'
import { regions, studyAreasGeoJson } from '../data/regions'
import { getRiskLevel } from '../utils/riskEngine'

type MarkerShape = 'community' | 'extractive' | 'food'

const markerSvg: Record<MarkerShape, string> = {
  community: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 22 21H2Z"/></svg>',
  extractive: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>',
  food: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1 23 12 12 23 1 12Z"/></svg>',
}

function markerIcon(shape: MarkerShape, size: number) {
  return divIcon({
    className: `cra-map-marker cra-map-marker-${shape}`,
    html: markerSvg[shape],
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    tooltipAnchor: [0, -size / 2],
  })
}

interface MapViewProps {
  assessments: RegionalAssessment[]
  selectedRegionId: string
  observations: CommunityObservation[]
  extractivePressureLayer: boolean
  historicalBenchmarkLayer: boolean
  foodChokepointLayer: boolean
  colorblindSafePalette: boolean
  observationPinMode: boolean
  observationPin: [number, number] | null
  focusRequest: number
  onRegionSelect: (region: Region) => void
  onObservationPin: (coordinate: [number, number]) => void
}

function ObservationMapClick({
  enabled,
  onPick,
}: {
  enabled: boolean
  onPick: (coordinate: [number, number]) => void
}) {
  useMapEvents({
    click(event) {
      if (enabled) onPick([event.latlng.lat, event.latlng.lng])
    },
  })
  return null
}

function FitSouthAfrica() {
  const map = useMap()
  useEffect(() => {
    map.setView([-29.1, 25.2], 5)
  }, [map])
  return null
}

function regionBounds(regionId: string): [[number, number], [number, number]] | undefined {
  const feature = studyAreasGeoJson.features.find((item) => item.properties.id === regionId)
  if (!feature) return undefined
  const positions = feature.geometry.coordinates.flat()
  const longitudes = positions.map(([longitude]) => longitude).filter(Number.isFinite)
  const latitudes = positions.map(([, latitude]) => latitude).filter(Number.isFinite)
  if (!longitudes.length || !latitudes.length) return undefined
  return [
    [Math.min(...latitudes), Math.min(...longitudes)],
    [Math.max(...latitudes), Math.max(...longitudes)],
  ]
}

function MapNavigationController({
  region,
  focusRequest,
  resetRequest,
  autoZoomOnLeave,
  onZoomStateChange,
}: {
  region?: Region
  focusRequest: number
  resetRequest: number
  autoZoomOnLeave: boolean
  onZoomStateChange: (zoomedIn: boolean) => void
}) {
  const map = useMap()
  const lastRequest = useRef(0)
  const lastResetRequest = useRef(0)
  const zoomedIn = useRef(false)
  const pointerInside = useRef(false)
  const leaveTimer = useRef<number | null>(null)
  const suppressLeaveUntil = useRef(0)

  useEffect(() => {
    if (!region || focusRequest === lastRequest.current) return
    lastRequest.current = focusRequest
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current)
      leaveTimer.current = null
    }
    zoomedIn.current = true
    onZoomStateChange(true)
    const bounds = regionBounds(region.id)
    if (bounds) {
      map.flyToBounds(bounds, {
        animate: true,
        duration: 0.65,
        maxZoom: 8,
        padding: [38, 38],
      })
    } else {
      map.flyTo(region.center, 7, { animate: true, duration: 0.65 })
    }
  }, [focusRequest, map, onZoomStateChange, region])

  useEffect(() => {
    if (resetRequest === lastResetRequest.current) return
    lastResetRequest.current = resetRequest
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current)
      leaveTimer.current = null
    }
    zoomedIn.current = false
    onZoomStateChange(false)
    map.flyTo([-29.1, 25.2], 5, { animate: true, duration: 0.65 })
  }, [map, onZoomStateChange, resetRequest])

  useEffect(() => {
    let animationFrame = 0
    const container = map.getContainer()
    let previousWidth = container.clientWidth
    let previousHeight = container.clientHeight
    const invalidate = () => {
      window.cancelAnimationFrame(animationFrame)
      animationFrame = window.requestAnimationFrame(() => {
        map.invalidateSize({ pan: false, animate: false })
      })
    }
    const observer = typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver((entries) => {
          const entry = entries[0]
          if (entry && (
            Math.abs(entry.contentRect.width - previousWidth) > 1 ||
            Math.abs(entry.contentRect.height - previousHeight) > 1
          )) {
            suppressLeaveUntil.current = Date.now() + 600
          }
          if (entry) {
            previousWidth = entry.contentRect.width
            previousHeight = entry.contentRect.height
          }
          invalidate()
        })
    observer?.observe(container)
    const handleWindowResize = () => {
      suppressLeaveUntil.current = Date.now() + 600
      invalidate()
    }
    window.addEventListener('resize', handleWindowResize)
    invalidate()
    return () => {
      window.cancelAnimationFrame(animationFrame)
      observer?.disconnect()
      window.removeEventListener('resize', handleWindowResize)
    }
  }, [map])

  useEffect(() => {
    const container = map.getContainer()
    const clearLeaveTimer = () => {
      if (leaveTimer.current !== null) {
        window.clearTimeout(leaveTimer.current)
        leaveTimer.current = null
      }
    }
    const handleMouseEnter = () => {
      pointerInside.current = true
      clearLeaveTimer()
    }
    const handleMouseLeave = () => {
      pointerInside.current = false
      if (
        !autoZoomOnLeave ||
        !zoomedIn.current ||
        Date.now() < suppressLeaveUntil.current
      ) return
      clearLeaveTimer()
      leaveTimer.current = window.setTimeout(() => {
        leaveTimer.current = null
        if (
          !autoZoomOnLeave ||
          pointerInside.current ||
          !zoomedIn.current ||
          Date.now() < suppressLeaveUntil.current
        ) return
        zoomedIn.current = false
        onZoomStateChange(false)
        map.flyTo([-29.1, 25.2], 5, { animate: true, duration: 0.65 })
      }, 400)
    }
    container.addEventListener('mouseenter', handleMouseEnter)
    container.addEventListener('mouseleave', handleMouseLeave)
    return () => {
      container.removeEventListener('mouseenter', handleMouseEnter)
      container.removeEventListener('mouseleave', handleMouseLeave)
      clearLeaveTimer()
    }
  }, [autoZoomOnLeave, map, onZoomStateChange])

  return null
}

export function MapView({
  assessments,
  selectedRegionId,
  observations,
  extractivePressureLayer,
  historicalBenchmarkLayer,
  foodChokepointLayer,
  colorblindSafePalette,
  observationPinMode,
  observationPin,
  focusRequest,
  onRegionSelect,
  onObservationPin,
}: MapViewProps) {
  const [autoZoomOnLeave, setAutoZoomOnLeave] = useState(true)
  const [isZoomedIn, setIsZoomedIn] = useState(false)
  const [resetRequest, setResetRequest] = useState(0)
  const assessmentById = new Map(
    assessments.map((assessment) => [assessment.region.id, assessment]),
  )
  const regionById = new Map(regions.map((region) => [region.id, region]))
  const selectedRegion = assessmentById.get(selectedRegionId)?.region ??
    regionById.get(selectedRegionId)

  const styleFeature = (feature?: Feature<Geometry, { id: string }>): PathOptions => {
    const assessment = feature?.properties
      ? assessmentById.get(feature.properties.id)
      : undefined
    const hasScore = assessment !== undefined && Number.isFinite(assessment.score)
    const score = hasScore ? assessment.score : 0
    const colors: Record<string, string> = {
      Low: colorblindSafePalette ? '#009e73' : '#41b883',
      Moderate: colorblindSafePalette ? '#e69f00' : '#d8b84f',
      High: colorblindSafePalette ? '#0072b2' : '#ef8b4e',
      Critical: colorblindSafePalette ? '#d55e00' : '#da5d58',
    }
    const selected = feature?.properties?.id === selectedRegionId
    return {
      className: hasScore ? 'risk-region-path' : 'unavailable-region-path',
      color: hasScore ? selected ? '#ffffff' : '#273832' : '#64716d',
      weight: selected ? 3 : hasScore ? 1.1 : 1.8,
      opacity: hasScore ? 0.96 : 0.9,
      fillColor: hasScore ? colors[getRiskLevel(score)] : '#aeb7b3',
      fillOpacity: hasScore
        ? selected
          ? colorblindSafePalette ? 0.94 : 0.86
          : colorblindSafePalette ? 0.82 : 0.72
        : 0.48,
      dashArray: hasScore ? undefined : '5 4',
    }
  }

  const bindFeature = (
    feature: Feature<Geometry, { id: string; name: string; province: string }>,
    layer: Layer,
  ) => {
    const assessment = assessmentById.get(feature.properties.id)
    const region = assessment?.region ?? regionById.get(feature.properties.id)
    if (!region) return
    layer.on({
      click: () => onRegionSelect(region),
      mouseover: (event) => {
        const target = event.target as Layer & { setStyle?: (style: PathOptions) => void }
        const hasScore = assessment !== undefined && Number.isFinite(assessment.score)
        target.setStyle?.({
          weight: feature.properties.id === selectedRegionId ? 3 : 2.4,
          color: hasScore ? '#ffffff' : '#485653',
          fillOpacity: hasScore ? 0.9 : 0.62,
        })
      },
      mouseout: (event) => {
        const target = event.target as Layer & { setStyle?: (style: PathOptions) => void }
        target.setStyle?.(styleFeature(feature))
      },
    })
  }

  return (
    <div className="map-canvas" role="region" aria-label="Interactive South Africa climate risk map">
      <MapContainer
        center={[-29.1, 25.2]}
        className="leaflet-map"
        zoom={5}
        minZoom={4}
        maxZoom={9}
        scrollWheelZoom
        zoomControl
      >
        <FitSouthAfrica />
        <MapNavigationController
          autoZoomOnLeave={autoZoomOnLeave}
          focusRequest={focusRequest}
          resetRequest={resetRequest}
          onZoomStateChange={setIsZoomedIn}
          region={selectedRegion}
        />
        <ObservationMapClick enabled={observationPinMode} onPick={onObservationPin} />
        <ScaleControl imperial={false} metric maxWidth={120} position="bottomright" />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {studyAreasGeoJson.features.map((feature) => {
          const assessment = assessmentById.get(feature.properties.id)
          const hasScore = assessment !== undefined && Number.isFinite(assessment.score)
          return (
            <GeoJSON
              data={feature}
              key={`${feature.properties.id}-${selectedRegionId}`}
              onEachFeature={bindFeature}
              style={styleFeature}
            >
              <Tooltip
                direction="center"
                className={`region-label${hasScore ? '' : ' region-label-unavailable'}`}
                permanent={feature.properties.id === selectedRegionId}
              >
                <span className="region-tooltip-content">
                  <strong>{assessment?.region.name ?? feature.properties.name}</strong>
                  {hasScore ? (
                    <>
                      <span>
                        Risk {(assessment.score * 100).toFixed(0)}/100 · {getRiskLevel(assessment.score)}
                      </span>
                      <small>{assessment.hazardSource}</small>
                    </>
                  ) : (
                    <span className="region-unavailable-status">Risk score unavailable</span>
                  )}
                </span>
              </Tooltip>
            </GeoJSON>
          )
        })}
        {extractivePressureLayer && (
          <>
            {justiceZonesGeoJson.features.map((feature) => {
              const isCoal = feature.properties.kind === 'coal-belt'
              const isOffshore = feature.properties.kind === 'offshore-exploration'
              const color = isCoal ? '#c06438' : isOffshore ? '#8054a2' : '#37827d'
              return (
                <GeoJSON
                  data={feature}
                  key={feature.properties.id}
                  style={{
                    color,
                    fillColor: color,
                    fillOpacity: 0.19,
                    weight: 2,
                    dashArray: isOffshore ? '5 5' : '3 3',
                  }}
                >
                  <Tooltip className="justice-zone-tooltip">{feature.properties.label}</Tooltip>
                </GeoJSON>
              )
            })}
            {illustrativeTailingsSites.map((site) => (
              <Marker
                position={site.center}
                icon={markerIcon('extractive', 17)}
                key={site.id}
              >
                <Tooltip>{site.label}</Tooltip>
              </Marker>
            ))}
          </>
        )}
        {historicalBenchmarkLayer && historicalDisasterBenchmarks.map((benchmark) => {
          const region = assessmentById.get(benchmark.regionId)?.region ??
            regionById.get(benchmark.regionId)
          if (!region) return null
          const flood = benchmark.hazard === 'Flooding'
          return (
            <CircleMarker
              center={region.center}
              key={benchmark.id}
              pathOptions={{
                color: flood ? '#873f9c' : '#9a6b22',
                fillColor: flood ? '#cb7bd0' : '#f3bd56',
                fillOpacity: 0.82,
                weight: 2,
              }}
              radius={10}
            >
              <Tooltip>
                <strong>{benchmark.title}</strong>
                <br />
                {benchmark.period} · historical {benchmark.hazard.toLowerCase()} reference
                <br />
                <a href={benchmark.sourceUrl} rel="noreferrer" target="_blank">{benchmark.sourceLabel}</a>
              </Tooltip>
            </CircleMarker>
          )
        })}
        {foodChokepointLayer && assessments.map((assessment) => {
          const index = assessment.foodChokepointIndex
          if (index < 0.3) return null
          return (
            <Marker
              position={assessment.region.center}
              icon={markerIcon('food', 14 + Math.round(index * 10))}
              key={`food-${assessment.region.id}`}
            >
              <Tooltip>
                <strong>Food sovereignty & supply-chain chokepoint</strong>
                <br />
                {assessment.region.name} · illustrative index {(index * 100).toFixed(0)}/100
                <br />
                Links agricultural exposure and water stress with vulnerability and inequality proxies; not a measured food-insecurity rate.
              </Tooltip>
            </Marker>
          )
        })}
        {observations.map((observation) => (
          <Marker
            position={[observation.latitude, observation.longitude]}
            icon={markerIcon('community', 12 + observation.severity * 2)}
            key={observation.id}
          >
            <Tooltip>
              <strong>Community-submitted · not independently verified</strong>
              <br />
              {observation.category} · severity {observation.severity}/5
              <br />
              {observation.municipality}{observation.ward ? ` · Ward ${observation.ward}` : ''}
            </Tooltip>
          </Marker>
        ))}
        {observationPin && (
          <CircleMarker
            center={observationPin}
            pathOptions={{ color: '#fff', fillColor: '#d96b43', fillOpacity: 1, weight: 2 }}
            radius={9}
          >
            <Tooltip>Selected observation location</Tooltip>
          </CircleMarker>
        )}
      </MapContainer>
      <div className="map-auto-zoom-control" role="group" aria-label="Map zoom behavior">
        <button
          aria-label="Reset map to South Africa overview"
          className="map-reset-control"
          onClick={() => setResetRequest((current) => current + 1)}
          title="Return to the South Africa overview"
          type="button"
        >
          Reset View
        </button>
        <button
          aria-label="Toggle automatic zoom-out when pointer leaves the map"
          aria-pressed={autoZoomOnLeave}
          onClick={() => setAutoZoomOnLeave((current) => !current)}
          title="Return to the South Africa overview after leaving the map"
          type="button"
        >
          Auto-Zoom <span>{autoZoomOnLeave ? 'On' : 'Off'}</span>
        </button>
        <small>{isZoomedIn ? 'Regional view' : 'National view'}</small>
      </div>
      {observationPinMode && (
        <div className="map-pick-instruction">Click the map to place the community observation pin</div>
      )}
      <div className="map-attribution-note">OpenStreetMap · Cartographic base</div>
    </div>
  )
}
