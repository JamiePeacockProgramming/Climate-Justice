import type { TimeHorizon } from '../types'

export type ReferenceMetricKey =
  | 'temperatureAnomaly'
  | 'consecutiveDryDays'
  | 'extremeHeatDays'
  | 'heavyPrecipitationEvents'

export interface IPCCReferenceBaseline {
  period: string
  metrics: Record<ReferenceMetricKey, { value: null; unit: string }>
  citations: { label: string; url: string }[]
  limitation: string
}

const citations = [
  {
    label: 'IPCC AR6 WGI Chapter 12',
    url: 'https://www.ipcc.ch/report/ar6/wg1/chapter/chapter-12/',
  },
  {
    label: 'CSIR GreenBook Risk Profile Tool',
    url: 'https://greenbook.co.za/about-the-risk-profile-tool.html',
  },
]

function reference(
  period: string,
  limitation: string,
): IPCCReferenceBaseline {
  return {
    period,
    metrics: {
      temperatureAnomaly: { value: null, unit: '°C' },
      consecutiveDryDays: { value: null, unit: 'days/year' },
      extremeHeatDays: { value: null, unit: 'days/year' },
      heavyPrecipitationEvents: { value: null, unit: 'events/year' },
    },
    citations,
    limitation,
  }
}

// These public references do not provide the requested metric values at the
// dashboard's municipality scale, so nulls are intentional rather than estimates.
export const ipccReferenceBaselines: Record<TimeHorizon, IPCCReferenceBaseline> = {
  2030: reference(
    '2021–2040 near-term assessment period',
    'The cited sources do not publish municipality-scale values for the four requested metrics for this period.',
  ),
  2034: reference(
    '2021–2040 near-term assessment period',
    'The cited sources do not publish municipality-scale values for the four requested metrics for this period.',
  ),
  2050: reference(
    '2041–2060 mid-term assessment period',
    'CSIR GreenBook provides forward-looking municipal risk profiles to 2050, but not these four API-compatible climate metric values.',
  ),
  2080: reference(
    '2081–2100 late-century assessment period',
    'The cited sources do not provide an exact 2080 municipal value for the four requested metrics; no interpolation or extrapolation is applied.',
  ),
}
