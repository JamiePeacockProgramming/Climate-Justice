import type { HazardFilter } from '../types'

export type CommunityLanguage = 'en' | 'zu' | 'xh' | 'st' | 'af'

export const communityLanguages: { id: CommunityLanguage; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'zu', label: 'isiZulu' },
  { id: 'xh', label: 'isiXhosa' },
  { id: 'st', label: 'Sesotho' },
  { id: 'af', label: 'Afrikaans' },
]

export const communityGlossary: {
  term: string
  translations: Record<CommunityLanguage, string>
  explanation: string
}[] = [
  {
    term: 'Climate justice',
    translations: {
      en: 'Climate justice',
      zu: 'Ubulungiswa besimo sezulu',
      xh: 'Ubulungisa bemozulu',
      st: 'Toka ea phetoho ea maemo a leholimo',
      af: 'Klimaatgeregtigheid',
    },
    explanation: 'Climate action that recognises unequal responsibility, impacts and decision-making power.',
  },
  {
    term: 'Food sovereignty',
    translations: {
      en: 'Food sovereignty',
      zu: 'Ilungelo lomphakathi lokulawula uhlelo lokudla',
      xh: 'Ilungelo loluntu lokulawula inkqubo yokutya',
      st: 'Bolaoli ba sechaba tsamaisong ea lijo',
      af: 'Voedselsoewereiniteit',
    },
    explanation: 'Communities’ power to shape fair, locally rooted food systems and support small-scale producers.',
  },
  {
    term: 'Water commons',
    translations: {
      en: 'Water commons',
      zu: 'Amanzi njengomthombo womphakathi',
      xh: 'Amanzi njengobutyebi boluntu',
      st: 'Metsi e le mohloli oa sechaba',
      af: 'Water as ’n gemeenskaplike hulpbron',
    },
    explanation: 'Water governed as a shared public resource, with universal basic access and catchment care.',
  },
  {
    term: 'Just transition',
    translations: {
      en: 'Just transition',
      zu: 'Ushintsho olunobulungiswa',
      xh: 'Utshintsho olunobulungisa',
      st: 'Phetoho e nang le toka',
      af: 'Regverdige oorgang',
    },
    explanation: 'A worker- and community-led shift away from fossil fuels that protects livelihoods and shares benefits.',
  },
  {
    term: 'Ecological debt',
    translations: {
      en: 'Ecological debt',
      zu: 'Isikweletu semvelo',
      xh: 'Ityala lokusingqongileyo',
      st: 'Mokoloto oa tikoloho',
      af: 'Ekologiese skuld',
    },
    explanation: 'The accumulated social and environmental costs associated with resource extraction and pollution.',
  },
  {
    term: 'Community observation',
    translations: {
      en: 'Community observation',
      zu: 'Umbiko womphakathi',
      xh: 'Ingxelo yoluntu',
      st: 'Tlaleho ea sechaba',
      af: 'Gemeenskapswaarneming',
    },
    explanation: 'A locally submitted account of an impact; it is not independently verified by this dashboard.',
  },
]

const riskLabels: Record<CommunityLanguage, Record<'low' | 'moderate' | 'high' | 'critical', string>> = {
  en: { low: 'low', moderate: 'moderate', high: 'high', critical: 'critical' },
  zu: { low: 'ephansi', moderate: 'emaphakathi', high: 'ephezulu', critical: 'ebucayi kakhulu' },
  xh: { low: 'isezantsi', moderate: 'iphakathi', high: 'iphezulu', critical: 'iphezulu kakhulu' },
  st: { low: 'tlase', moderate: 'mahareng', high: 'holimo', critical: 'holimo haholo' },
  af: { low: 'laag', moderate: 'matig', high: 'hoog', critical: 'kritiek' },
}

const hazardLabels: Record<CommunityLanguage, Record<HazardFilter, string>> = {
  en: {
    'All hazards': 'all hazards',
    'Drought & water scarcity': 'drought and water scarcity',
    'Extreme heat': 'extreme heat',
    'Coastal & inland flooding': 'coastal and inland flooding',
    Wildfire: 'wildfire',
  },
  zu: {
    'All hazards': 'zonke izingozi',
    'Drought & water scarcity': 'isomiso nokushoda kwamanzi',
    'Extreme heat': 'ukushisa okukhulu',
    'Coastal & inland flooding': 'izikhukhula zasogwini nezangaphakathi',
    Wildfire: 'imililo yequbula',
  },
  xh: {
    'All hazards': 'zonke iingozi',
    'Drought & water scarcity': 'imbalela nokunqongophala kwamanzi',
    'Extreme heat': 'ubushushu obugqithisileyo',
    'Coastal & inland flooding': 'izikhukula zaselunxwemeni nezangaphakathi',
    Wildfire: 'imililo yasendle',
  },
  st: {
    'All hazards': 'likotsi tsohle',
    'Drought & water scarcity': 'komello le khaello ea metsi',
    'Extreme heat': 'mocheso o feteletseng',
    'Coastal & inland flooding': 'likhohola tsa lebopo le tsa ka hare ho naha',
    Wildfire: 'mello ea naha',
  },
  af: {
    'All hazards': 'alle gevare',
    'Drought & water scarcity': 'droogte en waterskaarste',
    'Extreme heat': 'uiterste hitte',
    'Coastal & inland flooding': 'kus- en binnelandse oorstromings',
    Wildfire: 'veldbrand',
  },
}

const summaryTemplates: Record<
  CommunityLanguage,
  (region: string, level: string, hazard: string, year: number, observations: number) => string
> = {
  en: (region, level, hazard, year, observations) =>
    `${region}: ${level} screening risk for ${hazard} in ${year}. ${observations} community observation(s) logged.`,
  zu: (region, level, hazard, year, observations) =>
    `${region}: ingozi yokuhlola ${level} ngenxa ye-${hazard} ngo-${year}. Kubikwe imibiko yomphakathi engu-${observations}.`,
  xh: (region, level, hazard, year, observations) =>
    `${region}: umngcipheko wovavanyo ${level} ngenxa ye-${hazard} ngo-${year}. Iingxelo zoluntu ezingenisiweyo: ${observations}.`,
  st: (region, level, hazard, year, observations) =>
    `${region}: kotsi ea tlhahlobo e ${level} ka lebaka la ${hazard} ka ${year}. Litlaleho tsa sechaba tse kentsoeng: ${observations}.`,
  af: (region, level, hazard, year, observations) =>
    `${region}: ${level} siftingsrisiko vir ${hazard} in ${year}. ${observations} gemeenskapswaarneming(s) aangeteken.`,
}

export function getCommunityRiskSummary(
  language: CommunityLanguage,
  region: string,
  level: 'Low' | 'Moderate' | 'High' | 'Critical',
  hazard: HazardFilter,
  year: number,
  observationCount: number,
): string {
  const languageKey = level.toLowerCase() as keyof typeof riskLabels.en
  return summaryTemplates[language](
    region,
    riskLabels[language][languageKey],
    hazardLabels[language][hazard],
    year,
    observationCount,
  )
}
