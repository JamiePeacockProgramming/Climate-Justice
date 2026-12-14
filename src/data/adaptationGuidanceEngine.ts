import type {
  AdaptationBriefing,
  AdaptationClassification,
  AssessmentOptions,
  CjcSystemicStream,
  HazardFilter,
  RegionalAssessment,
  Sector,
  SystemFocus,
} from '../types'

interface GuidanceContext {
  assessment: RegionalAssessment
  hazard: HazardFilter
  system: SystemFocus
  primarySector: Sector
  year: number
  extractivePressureLayer: boolean
}

interface StreamTemplate {
  id: string
  stream: CjcSystemicStream
  classification: AdaptationClassification
  title(context: GuidanceContext): string
  mechanism(context: GuidanceContext): string
  equityImpact(context: GuidanceContext): string
  stakeholders: string[]
  horizon: string
  coBenefits: string[]
  keyRisks: string[]
  relevance(context: GuidanceContext): number
}

function activeHazard(context: GuidanceContext): string {
  if (context.hazard !== 'All hazards') return context.hazard.toLowerCase()
  const scores = context.assessment.region.baselineHazardScores
  const highest = Object.entries(scores).sort((left, right) => right[1] - left[1])[0]?.[0]
  const names: Record<string, string> = {
    drought: 'drought and water scarcity',
    heat: 'extreme heat',
    flood: 'coastal and inland flooding',
    wildfire: 'wildfire',
  }
  return names[highest ?? 'drought']
}

function systemNeed(system: SystemFocus): string {
  switch (system) {
    case 'Human systems':
      return 'health, secure housing, safe mobility and reliable basic services'
    case 'Economic systems':
      return 'livelihoods, worker safety, local supply chains and productive assets'
    case 'Natural systems':
      return 'catchment function, ecological connectivity and the wellbeing of non-human life'
  }
}

function sectorNeed(sector: Sector): string {
  switch (sector) {
    case 'Agriculture':
      return 'small-scale and subsistence farms, farm workers, seed systems and rain-fed production'
    case 'Mining & extractives':
      return 'mine workers, mine-water balances, tailings safety and downstream water users'
    case 'Forestry & biodiversity':
      return 'indigenous vegetation, commercial forestry interfaces and biodiversity corridors'
    case 'Coastal & marine':
      return 'coastal settlements, small-scale fishers, estuaries and port-linked livelihoods'
  }
}

function systemLens(context: GuidanceContext): string {
  const { assessment, primarySector, system, year } = context
  const priority: Record<SystemFocus, string> = {
    'Human systems': 'protect essential services, health, safe housing and the people facing the greatest barriers to support',
    'Economic systems': 'protect worker safety, secure livelihoods, fair local value and collective bargaining during transition',
    'Natural systems': 'keep ecological thresholds, environmental flows and habitat connectivity central, without shifting harm downstream',
  }
  return `System lens for ${system} in ${assessment.region.name}: ${priority[system]}. Apply this to the active ${activeHazard(context)} pathway affecting ${sectorNeed(primarySector)} over the selected ${year} planning horizon.`
}

function relevanceForSector(context: GuidanceContext, sectors: Sector[]): number {
  return sectors.includes(context.primarySector) ? 0.14 : 0
}

const streams: StreamTemplate[] = [
  {
    id: 'food-sovereignty',
    stream: 'Food Sovereignty & Solidarity Economy',
    classification: 'Ecosystem-Based Adaptation',
    title: ({ primarySector, hazard }) =>
      `Community-led food sovereignty for ${primarySector.toLowerCase()} under ${hazard}`,
    mechanism: ({ assessment, primarySector, system }) =>
      `In ${assessment.region.name}, organise agroecology support around locally governed seed banks, farmer-to-farmer learning, soil-water conservation and diverse locally adapted crops. Prioritise small-scale and subsistence producers in ${assessment.region.province}; strengthen cooperative storage, processing and solidarity-market links so climate shocks do not force distress sales or dependence on a single industrial crop. This directly supports ${sectorNeed(primarySector)} while ${systemNeed(system)}.\n\n`,
    equityImpact: ({ assessment }) =>
      `Direct extension, land and water access to women farmers, farm workers and low-income households, including informal-settlement food networks. Publish who receives seed, finance and market access by gender and income; protect communal tenure and avoid procurement rules that privilege large commercial farms over small producers in ${assessment.region.name}.`,
    stakeholders: ['DALRRD', 'Provincial agriculture departments', 'Small-scale farmers and farm-worker organisations', 'Community seed and food-sovereignty networks', 'Traditional Authorities'],
    horizon: '0–12 months: map farmer priorities and seed assets; 1–3 years: establish cooperative pilots; 3–5 years: expand with locally led monitoring.',
    coBenefits: ['Crop and livelihood diversity', 'Soil health and water retention', 'Local food access and cooperative employment'],
    keyRisks: ['Seed programmes can displace local varieties unless communities govern access and benefit sharing.', 'Secure land and water rights are prerequisites; agroecology does not replace public support or fair markets.'],
    relevance: (context) =>
      0.68 + relevanceForSector(context, ['Agriculture']) +
      (context.system === 'Economic systems' ? 0.04 : context.system === 'Natural systems' ? 0.03 : 0),
  },
  {
    id: 'water-commons',
    stream: 'Democratising the Water Commons',
    classification: 'Governance/Policy',
    title: ({ hazard }) => `Water commons and "Day Zero" resilience for ${hazard}`,
    mechanism: ({ assessment, system }) =>
      `Create a catchment-to-household water-security plan for ${assessment.region.name}. Pair repair of leaking networks and transparent allocation with community rainwater harvesting, protection of wetlands and recharge areas, reuse of treated wastewater, and publicly accountable drought triggers. Establish a minimum basic water-access protocol and a community-facing service dashboard so that scarcity responses protect people before discretionary or high-volume uses. This supports ${systemNeed(system)} while reducing pressure on the ${assessment.region.province} catchment.\n\n`,
    equityImpact: ({ assessment }) =>
      `Guarantee dignified water access for informal settlements, rural households and clinics, including during rationing. Publish service interruptions by ward and income group, consult women who carry disproportionate water collection and care burdens, and provide accessible routes to contest disconnections or unequal allocation in ${assessment.region.name}.`,
    stakeholders: ['DWS', 'Water Services Authorities', 'Catchment Management Agencies', 'Community water forums', 'Traditional Authorities'],
    horizon: '0–6 months: agree minimum service and drought triggers; 1–2 years: fund harvesting, leakage and catchment pilots; ongoing: public reporting and maintenance.',
    coBenefits: ['Reliable basic water access', 'Wetland and aquifer protection', 'Reduced household time spent collecting water'],
    keyRisks: ['Harvesting projects fail without maintenance, safe storage and water-quality testing.', 'Scarcity rules can entrench inequality unless large users and ecological flows are included.'],
    relevance: (context) =>
      0.67 + (activeHazard(context).includes('drought') ? 0.15 : 0) +
      (context.hazard === 'All hazards' ? 0.04 : 0) +
      (context.system === 'Human systems' ? 0.08 : 0),
  },
  {
    id: 'community-renewables',
    stream: 'Socially Owned & Community-Based Renewable Energy',
    classification: 'Governance/Policy',
    title: ({ assessment }) => `Worker- and community-owned energy transition in ${assessment.region.name}`,
    mechanism: ({ assessment, primarySector }) =>
      `Develop municipal and cooperative solar-plus-storage projects for clinics, water pumps, community facilities and locally owned enterprises in ${assessment.region.name}. Use public procurement, cooperative ownership and transparent power-purchase arrangements to keep value in the area; connect projects to accredited training, union-negotiated worker-transition plans and rehabilitation-linked employment where fossil infrastructure is present. Design the programme around ${sectorNeed(primarySector)} and avoid extending coal, oil or gas lock-in through new long-lived assets.\n\n`,
    equityImpact: ({ assessment }) =>
      `Reserve meaningful ownership, paid training and reliable energy access for low-income households, informal settlements and workers facing fossil-fuel job loss. Track participation and earnings by gender, prevent unpaid community labour from substituting for jobs, and make tariff benefits visible to residents of ${assessment.region.name}.`,
    stakeholders: ['District and Local Municipalities', 'DMRE', 'DFFE', 'Worker unions and worker-owned cooperatives', 'Community energy organisations'],
    horizon: '0–2 years: worker and grid assessment plus pilots; 2–5 years: expand cooperative generation and storage; 5+ years: align with a funded, worker-led fossil phase-down.',
    coBenefits: ['Energy access and resilience for clinics and water systems', 'Worker-owned livelihoods', 'Lower air pollution and fossil-fuel dependence'],
    keyRisks: ['Projects can reproduce energy inequality without affordable tariffs, grid access and community ownership.', 'Worker transition requires wage, pension, skills and place-based guarantees, not training alone.'],
    relevance: (context) =>
      0.55 + context.assessment.region.workerTransitionPotential * 0.22 +
      (context.extractivePressureLayer ? 0.12 : 0) +
      (context.system === 'Economic systems' ? 0.06 : 0),
  },
  {
    id: 'eco-social-housing',
    stream: 'Eco-Social Housing & Transition Towns',
    classification: 'Engineering/Infrastructure',
    title: ({ assessment, hazard }) => `Community-designed housing safety for ${hazard} in ${assessment.region.name}`,
    mechanism: ({ assessment, hazard }) =>
      `Co-design in-situ upgrading with residents in ${assessment.region.name}: map flood pathways and heat exposure, improve stormwater drainage and safe access, add shade and passive cooling, strengthen roofs and community facilities, and phase infrastructure to local priorities. Use flood-safe zoning to prevent new exposure, but treat relocation as a last resort with consent, secure tenure and equivalent access to work and services. Keep neighbourhood networks and local livelihoods intact as ${hazard} risks are reduced.\n\n`,
    equityImpact: ({ assessment }) =>
      `Prioritise informal settlements, rental households and residents without secure tenure for essential works rather than using risk maps to justify eviction. Guard against rent increases and displacement, publish budget allocations by settlement and income, and involve women, caregivers, disabled residents and local worker groups in safety and design decisions in ${assessment.region.name}.`,
    stakeholders: ['District and Local Municipalities', 'Human Settlements departments', 'Community-based organisations', 'Ward committees', 'Disaster management teams'],
    horizon: '0–1 year: participatory risk mapping and no-displacement safeguards; 1–3 years: priority upgrading; ongoing: resident-led maintenance and climate review.',
    coBenefits: ['Safer homes and public space', 'Reduced heat exposure', 'Better stormwater, sanitation and neighbourhood access'],
    keyRisks: ['Flood works can shift water downstream if designed without catchment-scale assessment.', 'Upgrading can trigger displacement unless tenure and anti-eviction protections are funded.'],
    relevance: (context) =>
      0.58 + (context.system === 'Human systems' ? 0.16 : 0) +
      (activeHazard(context).includes('flood') || activeHazard(context).includes('heat') ? 0.1 : 0),
  },
  {
    id: 'eco-mobility',
    stream: 'Eco-Mobility & Clean Public Transport',
    classification: 'Engineering/Infrastructure',
    title: ({ assessment }) => `Climate-safe, low-carbon worker mobility in ${assessment.region.name}`,
    mechanism: ({ assessment, primarySector }) =>
      `Map how workers and residents reach jobs, schools, clinics and water services in ${assessment.region.name}; then prioritise dependable public transport, shaded and accessible walking links, safer crossings and flood-resilient routes. Coordinate routes and operating plans with major employment areas and community facilities so workers in ${sectorNeed(primarySector)} are not stranded during heat, flood or fuel-price shocks. Keep fares affordable and reduce car-dependent investment where public transport can meet access needs.\n\n`,
    equityImpact: ({ assessment }) =>
      `Protect low-wage and informal workers from fare burdens and unsafe journeys; include informal-settlement routes, off-peak shifts and rural connections. Co-design safety standards with women commuters and monitor travel time, affordability and service access by gender and income in ${assessment.region.name}.`,
    stakeholders: ['Municipal transport authorities', 'Provincial transport departments', 'Worker and commuter organisations', 'Taxi and public-transport operators', 'Ward committees'],
    horizon: '0–12 months: worker-route and hazard audit; 1–3 years: upgrade priority links and service plans; 3–5 years: scale clean fleets with just-transition safeguards.',
    coBenefits: ['Lower transport emissions and household costs', 'Safer access to work and services', 'More resilient routes during extreme weather'],
    keyRisks: ['Electrification without reliable power, depot planning and worker protections can strand services.', 'Route redesign can disrupt livelihoods if existing operators and communities are excluded.'],
    relevance: (context) =>
      0.48 + (context.system === 'Economic systems' ? 0.12 : 0) +
      (activeHazard(context).includes('flood') ? 0.1 : 0),
  },
  {
    id: 'rights-of-nature',
    stream: 'Rights of Nature & Multispecies Justice',
    classification: 'Ecosystem-Based Adaptation',
    title: ({ hazard }) => `Protect living catchments and biodiversity from ${hazard}`,
    mechanism: ({ assessment, primarySector, system }) =>
      `Identify the wetlands, rivers, coastal habitats and ecological corridors that sustain people and other species in ${assessment.region.name}. Co-govern restoration priorities with affected communities, Traditional Authorities and ecological practitioners; protect environmental flows, reconnect fragmented habitat and monitor cumulative pressures from ${sectorNeed(primarySector)}. Explore rights-of-nature or watershed guardianship approaches through lawful, locally led processes rather than treating ecosystem health as an offset for continued damage. This directly supports ${systemNeed(system)}.\n\n`,
    equityImpact: ({ assessment }) =>
      `Include customary stewardship and community access rights when setting conservation measures; do not criminalise subsistence use or transfer land control away from residents. Fund local and women-led stewardship work, disclose who receives restoration contracts, and include downstream low-income communities in monitoring decisions in ${assessment.region.name}.`,
    stakeholders: ['DFFE', 'SANBI', 'Catchment Management Agencies', 'Traditional Authorities', 'Community and Indigenous stewardship groups'],
    horizon: '0–2 years: map ecological and customary priorities; 2–5 years: restore and connect sites; ongoing: community-governed condition and flow monitoring.',
    coBenefits: ['Biodiversity and habitat connectivity', 'Water regulation and soil retention', 'Community stewardship and cultural values'],
    keyRisks: ['Conservation boundaries can restrict livelihoods unless rights, consent and benefit sharing are clear.', 'Ecological restoration is not a substitute for pollution control or urgent public infrastructure.'],
    relevance: (context) =>
      0.58 + (context.system === 'Natural systems' ? 0.19 : 0) +
      (context.primarySector === 'Forestry & biodiversity' ? 0.1 : 0),
  },
  {
    id: 'community-health',
    stream: 'Holistic & Preventative Community Healthcare',
    classification: 'Social Protection',
    title: ({ assessment, hazard }) => `Community health protection for ${hazard} in ${assessment.region.name}`,
    mechanism: ({ assessment, hazard, primarySector }) =>
      `Equip local clinics and community health workers in ${assessment.region.name} with a seasonal action protocol for ${hazard}: heat-health alerts and cooling access, safe-water and waterborne-disease prevention, flood-related continuity plans, and nutrition support when ${sectorNeed(primarySector)} are disrupted. Link trusted local observation to clinic staffing, supplies and referral triggers, and provide accessible public information in relevant languages before an emergency peaks.\n\n`,
    equityImpact: ({ assessment }) =>
      `Prioritise informal settlements, outdoor workers, older people, children and households facing food insecurity; do not rely on smartphone-only alerts or ability to pay for cooling and transport. Track clinic strain and service access by ward, income and gender, recognising unpaid care work and the safety needs of women-headed households in ${assessment.region.name}.`,
    stakeholders: ['National and Provincial Departments of Health', 'District health services', 'Community health workers', 'Worker unions', 'Community organisations'],
    horizon: 'Before each hazard season: train teams and stock essential supplies; 0–12 months: test referral and alert protocols; annually: review outcomes with communities.',
    coBenefits: ['Reduced heat illness and waterborne disease', 'Continuity of primary healthcare', 'Earlier response to food and livelihood shocks'],
    keyRisks: ['Understaffed clinics cannot deliver new protocols without funded staff, equipment and referral capacity.', 'Warnings can increase anxiety if they are not paired with practical support.'],
    relevance: (context) =>
      0.56 + (context.system === 'Human systems' ? 0.15 : 0) +
      (activeHazard(context).includes('heat') ? 0.15 : 0),
  },
  {
    id: 'ecological-debt',
    stream: 'Ecological Debt & Polluter Accountability',
    classification: 'Governance/Policy',
    title: ({ assessment }) => `Track ecological debt and fund a worker-led transition in ${assessment.region.name}`,
    mechanism: ({ assessment, extractivePressureLayer }) =>
      `Build a public regional register for ${assessment.region.name} that links extractive permits, emissions and pollution disclosures, water use, mine-closure liabilities, rehabilitation progress and affected-community reports. Where evidence supports it, require responsible polluters to fund independent monitoring, rehabilitation and remedy; pair enforcement with a negotiated worker transition plan, income protection and community- or worker-owned alternatives. ${extractivePressureLayer ? 'The active map overlay is illustrative and should be replaced with verified mine, tailings and exploration data before regulatory use.' : 'Use the extractive-pressure overlay only as a screening signal, not as evidence of a particular operator’s liability.'}\n\n`,
    equityImpact: ({ assessment }) =>
      `Direct remediation and transition finance to communities bearing cumulative pollution and water stress, including informal settlements and low-income households. Publish who pays, who benefits and which workers are covered; include women workers and women-headed households in health, livelihood and remedy decisions, and provide accessible grievance and independent evidence-review routes in ${assessment.region.name}.`,
    stakeholders: ['DFFE', 'DMRE', 'DWS', 'National Treasury', 'Worker unions', 'Affected-community organisations'],
    horizon: '0–12 months: establish transparent baseline and worker/community forum; 1–3 years: secure funded liability and rehabilitation plans; ongoing: independent monitoring and public remedy reporting.',
    coBenefits: ['Accountability for pollution and closure liabilities', 'Mine rehabilitation and catchment recovery', 'Worker security and just-transition finance'],
    keyRisks: ['Indicative pressure values are not proof of legal fault, emissions or a specific company’s liability.', 'A transition can deepen unemployment if closure proceeds without funded worker guarantees and locally owned alternatives.'],
    relevance: (context) =>
      0.45 + context.assessment.region.extractivePressure * 0.28 +
      (context.extractivePressureLayer ? 0.15 : 0) +
      (context.primarySector === 'Mining & extractives' ? 0.12 : 0) +
      (context.system === 'Economic systems' ? 0.06 : 0),
  },
]

const accountabilityPrompts: Record<
  string,
  {
    actors: string[]
    friction(context: GuidanceContext): string
    question(context: GuidanceContext): string
  }
> = {
  'food-sovereignty': {
    actors: ['DALRRD', 'small-scale farmer and farm-worker organisations', 'community seed networks', 'Traditional Authorities'],
    friction: ({ assessment }) =>
      `Land tenure, water access, extension capacity and procurement rules may block locally governed production in ${assessment.region.name}.`,
    question: ({ assessment }) =>
      `At the next IDP or field meeting in ${assessment.region.name}, which wards and women-led producer groups will control seed, land, water and procurement decisions, and how will progress be reported?`,
  },
  'water-commons': {
    actors: ['DWS', 'Water Services Authority', 'Catchment Management Agency', 'community water forums'],
    friction: ({ assessment }) =>
      `Repair backlogs, fragmented catchment mandates and unequal allocation between households and large users can delay reliable basic access in ${assessment.region.name}.`,
    question: ({ assessment }) =>
      `Will the municipality publish ward-level water interruptions, repair deadlines and large-user allocations for ${assessment.region.name}, and who can challenge missed service standards?`,
  },
  'community-renewables': {
    actors: ['District Municipality', 'DMRE', 'worker unions', 'community energy cooperatives'],
    friction: ({ assessment }) =>
      `Grid access, financing, procurement rules and worker wage or pension guarantees may constrain community ownership in ${assessment.region.name}.`,
    question: ({ assessment }) =>
      `Which local workers and households in ${assessment.region.name} will hold ownership or paid roles, and what funded wage, pension and tariff protections will be publicly audited?`,
  },
  'eco-social-housing': {
    actors: ['Human Settlements departments', 'District Municipality', 'informal-settlement resident organisations', 'ward committees'],
    friction: ({ assessment }) =>
      `Uncertain tenure, limited maintenance budgets and flood projects that shift risk downstream can stall safe in-situ upgrading in ${assessment.region.name}.`,
    question: ({ assessment }) =>
      `What written no-displacement safeguards, resident-approved designs and ward-level delivery dates will be tabled for high-risk settlements in ${assessment.region.name}?`,
  },
  'eco-mobility': {
    actors: ['Municipal transport authority', 'worker and commuter organisations', 'public-transport operators', 'accessibility advocates'],
    friction: ({ assessment }) =>
      `Fare affordability, fragmented route governance, infrastructure maintenance and worker protections can undermine reliable low-carbon service in ${assessment.region.name}.`,
    question: ({ assessment }) =>
      `Which worker routes in ${assessment.region.name} will receive climate-safety upgrades first, and how will fares, service reliability and women commuters’ safety be tracked?`,
  },
  'rights-of-nature': {
    actors: ['DFFE', 'SANBI', 'Catchment Management Agency', 'Traditional Authorities', 'community stewardship groups'],
    friction: ({ assessment }) =>
      `Competing land and water claims, weak monitoring capacity and conservation rules that restrict customary access may create conflict in ${assessment.region.name}.`,
    question: ({ assessment }) =>
      `Who will co-govern catchment and biodiversity indicators in ${assessment.region.name}, and how will customary access and downstream community rights be protected?`,
  },
  'community-health': {
    actors: ['District health services', 'community health workers', 'worker unions', 'community care organisations'],
    friction: ({ assessment }) =>
      `Clinic staffing, supply continuity, transport and non-digital alert access may limit prevention during ${assessment.region.name}'s hazard periods.`,
    question: ({ assessment }) =>
      `Which clinics and community health workers in ${assessment.region.name} have funded heat, waterborne-disease and nutrition protocols, and how will ward-level readiness be reviewed?`,
  },
  'ecological-debt': {
    actors: ['DFFE', 'DMRE', 'DWS', 'affected-community organisations', 'worker unions'],
    friction: ({ assessment }) =>
      `Incomplete public emissions, water-use and rehabilitation records, contested liability and unfunded worker guarantees can obstruct accountability in ${assessment.region.name}.`,
    question: ({ assessment }) =>
      `Will the IDP hearing require a public, independently reviewed register of local pollution, rehabilitation liabilities and worker-transition commitments for ${assessment.region.name}?`,
  },
}

export function createAdaptationBriefings(
  assessment: RegionalAssessment,
  options: AssessmentOptions,
  primarySector: Sector,
): AdaptationBriefing[] {
  const context: GuidanceContext = {
    assessment,
    hazard: options.hazard,
    system: options.system,
    primarySector,
    year: options.year,
    extractivePressureLayer: options.extractivePressureLayer,
  }
  return streams
    .map((template) => {
      const accountability = accountabilityPrompts[template.id]
      return {
        id: template.id,
        title: template.title(context),
        justiceStream: template.stream,
        classification: template.classification,
        mechanism: `${template.mechanism(context).trim()}\n\n${systemLens(context)}`,
        equityImpact: template.equityImpact(context),
        stakeholders: template.stakeholders,
        institutionalActors: accountability.actors,
        implementationFriction: accountability.friction(context),
        oversightQuestion: accountability.question(context),
        horizon: template.horizon,
        coBenefits: template.coBenefits,
        keyRisks: template.keyRisks,
        priorityScore: Math.round(
          Math.min(
            100,
            15 +
              assessment.score * 32 +
              assessment.vulnerability * 18 +
              template.relevance(context) * 35,
          ),
        ),
      }
    })
    .sort((left, right) => right.priorityScore - left.priorityScore)
    .slice(0, 3)
}
