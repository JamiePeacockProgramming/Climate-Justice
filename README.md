# South Africa Climate Risk Assessment (CRA) Platform

Open-access React, TypeScript, Leaflet and Recharts dashboard for exploring climate observations, model deltas, vulnerability, researcher overlays, Climate Justice Charter (CJC)-aligned transformation pathways and community-reported impacts in South Africa. It is an independent planning aid framed by climate justice, worker and community participation, and South Africa's constitutional sections 24 and 234; it is not an official CJCM product or a statutory/legal assessment.

## Run locally

```sh
npm install
npm run dev
```

Verify the production build and TypeScript project with `npm run build`; run static checks with `npm run lint`.

## Static deployment

Connect the repository to Vercel or Netlify and use `npm run build` with `dist` as the output directory; the included `vercel.json` and `netlify.toml` provide SPA fallbacks so direct links and refreshes serve the app. Vite uses `/` as the default asset base. For a deployment under a URL prefix, set `VITE_BASE_PATH` to that prefix with leading and trailing slashes (for example, `/cra/`) before building. Keep the provider's SPA fallback enabled for that path.

## Project structure

```text
src/
  components/
    AnalyticsPanel.tsx
    BudgetAccountabilityPanel.tsx
    CommunityGlossary.tsx
    CommunityObservationModal.tsx
    EvidenceWorkshopPanel.tsx
    JustTransitionCalculator.tsx
    MapView.tsx
    ScenarioControls.tsx
    UploadDatasetModal.tsx
    VulnerabilitySidebar.tsx
    WorkshopPrintSheet.tsx
  data/
    adaptationGuidanceEngine.ts
    communityGlossary.ts
    historicalBenchmarks.ts
    justiceLayers.ts
    regions.ts
  services/
    climateApi.ts
    researcherDataset.ts
    communityObservations.ts
  utils/
    dossierExporter.ts
    foodSystemRisk.ts
    reproducibleCitation.ts
    riskEngine.ts
    workspaceState.ts
  App.tsx
  App.css
  index.css
  main.tsx
  types.ts
```

## Climate data, caching and limitations

`src/services/climateApi.ts` fetches current temperature, precipitation, wind speed and shallow soil moisture from Open-Meteo's no-key Forecast API for included study-area coordinates. Successful forecast responses are cached in `localStorage` for one hour and climate/projection responses for 24 hours. Identical in-flight requests are shared and scenario/horizon changes are debounced by 300 ms. The SSP value is a client-side cache dimension and a separate risk-engine sensitivity setting; Open-Meteo's Climate API does not return SSP-conditioned projections.

Metric-card provenance is explicit: **Live** means a non-null `Live API` or `CMIP6 Model Projection` value; **Cached** means a non-null cached API response; **Cached Projection (Rate-Limited)** identifies a stale projection served after HTTP 429 and includes its original timestamp; **Unavailable** labels projection values that have no usable API result. Cards retain their more specific `Baseline Dataset` label when displaying illustrative built-in baselines. Rate-limit handling uses an expired cached response when present and otherwise leaves projection values unavailable.

Known upstream limitations: some Open-Meteo Climate API requests have returned HTTP 400 in browser testing; affected projection metrics remain unavailable rather than being inferred. A 400 response marks the bundled model/horizon/variable combinations as unavailable for the current page session, preventing repeat requests for those combinations. Open-Meteo's Climate API has no SSP selector and currently does not supply 2080 values in this dashboard. `src/data/ipccReferenceBaselines.ts` currently contains **null numeric cells for all four requested metrics at every horizon**: the cited IPCC/CSIR references do not provide the required municipality-scale, API-compatible values. It is provenance/context scaffolding, not a numeric fallback dataset. No missing value is interpolated or fabricated.

The additional **2034** horizon uses the 2025–2034 model window and is explicitly presented as a CJC-movement planning milestone (1.5 °C global overshoot / approximately 3 °C Southern Africa heating, roughly 2× global average), not as a separate Open-Meteo scenario projection. This regional-heating framing is indicative.

The upstream Climate API currently ends at 2050-01-01 and does not expose an SSP selector. Directional agreement is calculated across two models only and is not an IPCC-calibrated confidence statement. If an API request fails and no usable cached response exists, a clearly labelled illustrative `Baseline Dataset` may be shown for supported telemetry; unavailable projection metrics remain null, with a visible warning. The separate IPCC reference entries are also null until verified numerical sources are available.

## Risk model and researcher uploads

The client-side screening model uses `R = H × E × V`, with all three sub-scores and the composite normalized to 0–1. Sliders, system focus, archetypes, sector filters, scenario sensitivity, the extractive-pressure and optional food-chokepoint exposure increments, and imported regional fields recalculate synchronously without waiting on the network. The method is informed by the IPCC AR6 WGII risk framing; it is not an official IPCC risk calculation.

The right analytics sidebar has Risk, IDP budget, Just transition, and Evidence tabs. IDP allocations are editable simulated R-million inputs; the Climate Justice Deficit is an explicitly illustrative risk-versus-resilience-allocation index, not an audited municipal funding gap. The externality calculator uses editable illustrative rates to frame health, water and stranded-asset proxies against community-owned transition scenarios; its job, electrification and restoration outputs are not verified estimates.

The historical disaster layer links to research on the 2015–2018 Cape Town drought, April 2022 KwaZulu-Natal/Eastern Cape floods, and an explicitly labelled 2019–2021 Eastern Cape comparison window. These are contextual analogues, not quantitative recurrence forecasts. The food-sovereignty layer combines agricultural linkage, water stress and vulnerability/inequality proxies, adds a disclosed exposure contribution when enabled, and must not be interpreted as measured food insecurity.

The Evidence tab exports a constitutional and policy dossier as Markdown or a print-ready report, including Sections 24 and 234 framing, climate metric provenance, user-applied equity weights, researcher overlay metadata, community observations and CJC-aligned alternatives. The Workshop print view provides an illustrative regional map, key metrics, five-language risk summaries and glossary terms, systemic alternatives, and matching local observations. Printed or exported material is a planning aid, not legal advice or a formal municipal audit.

The **Active Overrides** strip summarizes non-default filters and overlays. **Reset Filters & Weights** restores screening defaults without clearing climate API records/caches, researcher uploads, budget edits, community logs or a pinned Snapshot A. **Export Workspace JSON** and **Import Workspace JSON** back up and restore validated settings, vulnerability weights, budget inputs, researcher overlay values, Snapshot A, audit history and community logs. Imports are schema- and range-validated before application. Workspace files do not contain Open-Meteo responses or API caches; those remain local and retain their original provenance. Workspace exports do include community-submitted locations/descriptions and joined researcher overlay values; store and share them with appropriate care.

All browser persistence uses `src/utils/safeStorage.ts`. Storage access restrictions and quota failures are caught; optional caches and reusable mappings fall back to in-session behavior, and actions that cannot persist report that state instead of crashing.

Use **Upload Researcher Dataset** to load CSV or GeoJSON locally. Map available columns to region ID, hazard index, vulnerability score and sector exposure. CSV rows join by region ID/name; GeoJSON joins by mapped ID or by feature centroid to the illustrative study-area polygons. Numeric values accept 0–1 or 0–100 and records are averaged by region. The browser does not upload researcher files to a server. JSON and CSV research dossiers include active weights, model inputs and provenance, sub-scores, asset thresholds, uploaded overlay values and the full adaptation briefings.

## Climate Justice Charter framing and community evidence

The dashboard uses the eight transformation streams named in its implementation brief to frame ranked adaptation guidance. It is an independent planning aid aligned with Climate Justice Charter Movement values, not an official adoption of the Charter or a CJCM-endorsed product. Section 234 of the Constitution provides that Parliament may adopt charters consistent with the Constitution; this application does not assert that the CJC itself is a statutory charter adopted under that section. The user brief named eight streams while referring to fourteen; the remaining six are not inferred or fabricated here.

The ecological-debt overlay and regional fossil-job / worker-transition indicators are illustrative planning proxies, not verified emissions inventories, operator liability, employment statistics, permits, tailings locations or offshore licence boundaries. Replace them with authoritative, locally reviewed data before operational use.

**Log Community / Worker Observation** lets users place a map pin and submit a category, municipality/ward, description and severity. Observations are stored in browser `localStorage` when available and can be exported as JSON or CSV. If storage is blocked or full, persistent actions report the problem and use in-session fallbacks where possible; no reports are sent to a server. Map markers and exports identify these as community-submitted and not independently verified. The English, isiZulu, isiXhosa, Sesotho and Afrikaans glossary translations are working terms that need review by local language speakers.

## Interpretation

Study-area polygons, socioeconomic attributes, extractive overlays, transition indicators and baseline fallback values are synthetic demonstration data, not official boundaries, observations or climate projections. Open-Meteo values are real API responses when available; the metric cards show provenance, retrieval/observation time and returned coordinates. Validate all synthetic areas, risk thresholds, source data and adaptation proposals against authoritative local data and stakeholder review before research, policy or investment use. OpenStreetMap tiles require an internet connection and are subject to OSM tile usage policies.
