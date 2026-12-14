import { Droplets, Factory, Waves } from 'lucide-react'
import type { HazardFilter, SystemFocus } from '../types'

export interface ResearchScenarioPreset {
  id: string
  label: string
  regionId: string
  hazard: HazardFilter
  system: SystemFocus
  icon: typeof Factory
}

export const researchScenarioPresets: ResearchScenarioPreset[] = [
  {
    id: 'mpumalanga-coal',
    label: 'Mpumalanga Coal & Just Transition',
    regionId: 'nkangala',
    hazard: 'Drought & water scarcity',
    system: 'Economic systems',
    icon: Factory,
  },
  {
    id: 'western-cape-water',
    label: 'Western Cape “Day Zero” Water Stress',
    regionId: 'cape-town',
    hazard: 'Drought & water scarcity',
    system: 'Human systems',
    icon: Droplets,
  },
  {
    id: 'kzn-flood-food',
    label: 'KZN Flood & Food Chokepoints',
    regionId: 'ethekwini',
    hazard: 'Coastal & inland flooding',
    system: 'Human systems',
    icon: Waves,
  },
]
