import type { Feature, FeatureCollection, Polygon } from 'geojson'

export type JusticeZoneKind = 'coal-belt' | 'offshore-exploration' | 'mine-catchment'

export interface JusticeZoneProperties {
  id: string
  label: string
  kind: JusticeZoneKind
}

const zones: Feature<Polygon, JusticeZoneProperties>[] = [
  {
    type: 'Feature',
    properties: {
      id: 'mpumalanga-limpopo-coal-belt',
      label: 'Mpumalanga–Limpopo coal/extractive pressure (illustrative)',
      kind: 'coal-belt',
    },
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [28.35, -24.55],
        [29.25, -24.35],
        [30.25, -24.9],
        [30.55, -25.75],
        [29.75, -26.65],
        [28.65, -26.4],
        [28.35, -24.55],
      ]],
    },
  },
  {
    type: 'Feature',
    properties: {
      id: 'west-coast-offshore',
      label: 'West Coast offshore oil/gas exploration area (illustrative)',
      kind: 'offshore-exploration',
    },
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [16.4, -33.2],
        [17.6, -33.2],
        [17.6, -34.5],
        [16.4, -34.5],
        [16.4, -33.2],
      ]],
    },
  },
  {
    type: 'Feature',
    properties: {
      id: 'east-coast-offshore',
      label: 'East Coast offshore oil/gas exploration area (illustrative)',
      kind: 'offshore-exploration',
    },
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [31.9, -29.0],
        [33.0, -29.0],
        [33.0, -30.4],
        [31.9, -30.4],
        [31.9, -29.0],
      ]],
    },
  },
  {
    type: 'Feature',
    properties: {
      id: 'highveld-mine-catchments',
      label: 'Highveld water-stressed mine catchments (illustrative)',
      kind: 'mine-catchment',
    },
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [28.3, -25.2],
        [29.6, -25.2],
        [30.05, -26.15],
        [29.05, -26.75],
        [28.35, -26.25],
        [28.3, -25.2],
      ]],
    },
  },
]

export const justiceZonesGeoJson: FeatureCollection<Polygon, JusticeZoneProperties> = {
  type: 'FeatureCollection',
  features: zones,
}

export const illustrativeTailingsSites = [
  { id: 'highveld-tailings', label: 'Highveld tailings-dam cluster (illustrative)', center: [-26.0, 29.2] as [number, number] },
  { id: 'gauteng-tailings', label: 'Gauteng tailings-dam cluster (illustrative)', center: [-26.25, 28.1] as [number, number] },
  { id: 'limpopo-tailings', label: 'Limpopo mine-waste site cluster (illustrative)', center: [-23.9, 29.55] as [number, number] },
]
