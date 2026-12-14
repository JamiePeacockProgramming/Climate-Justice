export interface HistoricalDisasterBenchmark {
  id: string
  title: string
  period: string
  regionId: string
  hazard: 'Drought' | 'Flooding'
  context: string
  sourceLabel: string
  sourceUrl: string
}

export const historicalDisasterBenchmarks: HistoricalDisasterBenchmark[] = [
  {
    id: 'cape-town-day-zero',
    title: 'Cape Town “Day Zero” drought',
    period: '2015–2018',
    regionId: 'cape-town',
    hazard: 'Drought',
    context: 'A severe multi-year water-supply drought and a near-term municipal water crisis. The cited study examines the drought and large-scale circulation context; it is a historical analogue, not a forecast of recurrence.',
    sourceLabel: 'Burls et al. · npj Climate and Atmospheric Science (2019)',
    sourceUrl: 'https://doi.org/10.1038/s41612-019-0084-6',
  },
  {
    id: 'kzn-floods',
    title: 'KwaZulu-Natal and Eastern Cape floods',
    period: 'April 2022',
    regionId: 'ethekwini',
    hazard: 'Flooding',
    context: 'Exceptional two-day rainfall triggered catastrophic floods and landslides. World Weather Attribution reported that human-induced climate change approximately doubled the likelihood of rainfall of this magnitude in its study area; this event-specific result is not a local return-period estimate for other regions.',
    sourceLabel: 'World Weather Attribution · 13 May 2022',
    sourceUrl: 'https://www.worldweatherattribution.org/climate-change-exacerbated-rainfall-causing-devastating-flooding-in-eastern-south-africa/',
  },
  {
    id: 'eastern-cape-drought',
    title: 'Eastern Cape extended drought',
    period: '2019–2021 comparison window',
    regionId: 'nelson-mandela-bay',
    hazard: 'Drought',
    context: 'A regional extended-drought comparison window informed by research on Eastern Cape rainfall characteristics. The selected dates are a dashboard comparison period, not a claim that the cited study defines a drought event beginning and ending exactly in those years.',
    sourceLabel: 'Mahlalela et al. · Climate Dynamics (2020)',
    sourceUrl: 'https://doi.org/10.1007/s00382-020-05413-0',
  },
]
