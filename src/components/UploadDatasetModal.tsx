import { useMemo, useState } from 'react'
import { AlertCircle, Check, Download, FileUp, LoaderCircle, MapPinned, X } from 'lucide-react'
import {
  sampleSaCsvTemplate,
  sampleStatsSaSanbiCsv,
} from '../data/sampleResearcherDataset'
import {
  joinResearcherDataset,
  parseResearcherFile,
  type DatasetMappings,
  type ParsedResearcherDataset,
} from '../services/researcherDataset'
import { readLocalStorage, writeLocalStorage } from '../utils/safeStorage'
import type { Region, ResearcherDataset } from '../types'

interface UploadDatasetModalProps {
  regions: Region[]
  onClose: () => void
  onApply: (dataset: ResearcherDataset) => void
}

const fieldOptions: { key: keyof DatasetMappings; label: string }[] = [
  { key: 'regionId', label: 'Region identifier' },
  { key: 'hazardIndex', label: 'Hazard index (0–1 or 0–100)' },
  { key: 'vulnerabilityScore', label: 'Vulnerability score (0–1 or 0–100)' },
  { key: 'sectorExposure', label: 'Sector exposure (0–1 or 0–100)' },
]

const blankMappings: DatasetMappings = {
  regionId: '',
  hazardIndex: '',
  vulnerabilityScore: '',
  sectorExposure: '',
}

const savedMappingsPrefix = 'cra-researcher-mappings-v1:'

function guessColumn(headers: string[], pattern: RegExp): string {
  return headers.find((header) => pattern.test(header.replaceAll(/[_-]+/g, ' '))) ?? ''
}

function defaultMappings(headers: string[]): DatasetMappings {
  return {
    regionId: guessColumn(headers, /region|municip|district|ward|area.?id/i),
    hazardIndex: guessColumn(headers, /hazard|risk.?index/i),
    vulnerabilityScore: guessColumn(headers, /vulnerab|sensitivity/i),
    sectorExposure: guessColumn(headers, /sector.?exposure|exposure/i),
  }
}

function mappingStorageKey(headers: string[]): string {
  const signature = headers.map((header) => header.trim().toLowerCase()).sort().join('|')
  return `${savedMappingsPrefix}${signature}`
}

function reusableMappings(headers: string[]): { mappings: DatasetMappings; notice: string } {
  const suggested = defaultMappings(headers)
  const { value: saved, available } = readLocalStorage(mappingStorageKey(headers))
  if (!available) {
    return {
      mappings: suggested,
      notice: 'Browser storage is unavailable; suggested columns will be used for this file only.',
    }
  }
  if (!saved) return { mappings: suggested, notice: '' }
  try {
    const parsed: unknown = JSON.parse(saved)
    if (!parsed || typeof parsed !== 'object') return { mappings: suggested, notice: '' }
    const mapping = parsed as Partial<DatasetMappings>
    const restore = (value: unknown, fallback: string) =>
      typeof value === 'string' && (value === '' || headers.includes(value))
        ? value
        : fallback
    return {
      mappings: {
        regionId: restore(mapping.regionId, suggested.regionId),
        hazardIndex: restore(mapping.hazardIndex, suggested.hazardIndex),
        vulnerabilityScore: restore(mapping.vulnerabilityScore, suggested.vulnerabilityScore),
        sectorExposure: restore(mapping.sectorExposure, suggested.sectorExposure),
      },
      notice: 'Saved column mapping restored for matching headers.',
    }
  } catch {
    return {
      mappings: suggested,
      notice: 'Saved mapping could not be read; suggested columns were selected instead.',
    }
  }
}

function downloadCsv(fileName: string, contents: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export function UploadDatasetModal({
  regions,
  onClose,
  onApply,
}: UploadDatasetModalProps) {
  const [parsed, setParsed] = useState<ParsedResearcherDataset>()
  const [mappings, setMappings] = useState(blankMappings)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [mappingNotice, setMappingNotice] = useState('')
  const validation = useMemo(
    () => parsed ? joinResearcherDataset(parsed, mappings, regions) : undefined,
    [parsed, mappings, regions],
  )
  const coverageFields = [
    { key: 'hazardIndex', label: 'Hazard H', mapping: mappings.hazardIndex },
    { key: 'sectorExposure', label: 'Exposure E', mapping: mappings.sectorExposure },
    { key: 'vulnerabilityScore', label: 'Vulnerability V', mapping: mappings.vulnerabilityScore },
  ] as const
  const mappedCoverageFields = coverageFields.filter((field) => field.mapping)
  const customOverrideCount = validation
    ? regions.reduce((total, region) => {
        const values = validation.byRegion[region.id]
        return total + mappedCoverageFields.filter(({ key }) =>
          typeof values?.[key] === 'number',
        ).length
      }, 0)
    : 0
  const unavailableFieldCount = validation
    ? regions.reduce((total, region) => {
        const values = validation.byRegion[region.id]
        return total + mappedCoverageFields.filter(({ key }) =>
          typeof values?.[key] !== 'number',
        ).length
      }, 0)
    : 0

  const handleFile = async (file?: File) => {
    if (!file) return
    setError('')
    setBusy(true)
    try {
      const dataset = await parseResearcherFile(file)
      const reusable = reusableMappings(dataset.headers)
      setParsed(dataset)
      setMappingNotice(reusable.notice)
      setMappings(reusable.mappings)
    } catch (reason) {
      setParsed(undefined)
      setError(reason instanceof Error ? reason.message : 'Unable to read this dataset.')
    } finally {
      setBusy(false)
    }
  }

  const apply = () => {
    if (!parsed) return
    if (parsed.fileType === 'csv' && !mappings.regionId) {
      setError('Map a region identifier for CSV files. GeoJSON can use spatial matching instead.')
      return
    }
    if (!mappings.hazardIndex && !mappings.vulnerabilityScore && !mappings.sectorExposure) {
      setError('Map at least one numeric risk field to apply this dataset.')
      return
    }
    if (!validation || validation.matchedRecordCount === 0) {
      setError('No rows have both a matched region and at least one usable numeric value.')
      return
    }
    setBusy(true)
    try {
      onApply(validation)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to join dataset to study areas.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="upload-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section
        aria-labelledby="upload-modal-title"
        aria-modal="true"
        className="upload-modal panel"
        role="dialog"
      >
        <div className="upload-modal-heading">
          <div className="upload-modal-icon"><MapPinned size={18} /></div>
          <div>
            <p className="panel-kicker">LOCAL RESEARCH DATA</p>
            <h2 id="upload-modal-title">Upload Researcher Dataset</h2>
          </div>
          <button aria-label="Close upload dialog" className="quiet-icon" onClick={onClose} type="button">
            <X size={15} />
          </button>
        </div>
        <p className="upload-modal-intro">
          Import a CSV or GeoJSON, map its risk fields, and join records to the current study areas.
          Files are processed in this browser and are not uploaded to a server.
        </p>

        <label className="file-drop">
          <input
            accept=".csv,.geojson,.json,text/csv,application/geo+json,application/json"
            onChange={(event) => void handleFile(event.target.files?.[0])}
            type="file"
          />
          {busy ? <LoaderCircle className="spin-icon" size={20} /> : <FileUp size={20} />}
          <strong>{parsed?.fileName ?? 'Choose a researcher data file'}</strong>
          <span>CSV table or GeoJSON Feature / FeatureCollection</span>
        </label>
        <div className="sample-dataset-actions">
          <button
            onClick={() => downloadCsv('south-africa-cra-sample-template.csv', sampleSaCsvTemplate)}
            type="button"
          >
            <Download size={13} /> Download Sample SA CSV Template
          </button>
          <button
            onClick={() => void handleFile(new File(
              [sampleStatsSaSanbiCsv],
              'sample-statssa-sanbi-style.csv',
              { type: 'text/csv' },
            ))}
            type="button"
          >
            <FileUp size={13} /> Load Sample StatsSA/SANBI Dataset
          </button>
        </div>
        <p className="sample-dataset-disclaimer">
          The built-in example uses StatsSA/SANBI-style fields and invented values for testing only; it is not official data.
        </p>

        {parsed && (
          <div className="mapping-area">
            <div className="mapping-summary">
              <span><Check size={13} /> {parsed.fileType.toUpperCase()} parsed</span>
              <span>{parsed.fileType === 'csv' ? parsed.rows.length : parsed.features.length} records · {parsed.headers.length} columns</span>
            </div>
            {fieldOptions.map(({ key, label }) => (
              <label className="mapping-row" key={key}>
                <span>{label}{key === 'regionId' && parsed.fileType === 'geojson' ? ' · optional' : ''}</span>
                <select
                  aria-label={label}
                  onChange={(event) => {
                    const nextMappings = { ...mappings, [key]: event.target.value }
                    setMappings(nextMappings)
                    if (!parsed) return
                    const saved = writeLocalStorage(
                      mappingStorageKey(parsed.headers),
                      JSON.stringify(nextMappings),
                    )
                    setMappingNotice(saved
                      ? 'Column mapping saved for files with matching headers.'
                      : 'Mapping applies to this file but could not be saved in browser storage.')
                  }}
                  value={mappings[key]}
                >
                  <option value="">Do not map</option>
                  {parsed.headers.map((header) => <option key={header} value={header}>{header}</option>)}
                </select>
              </label>
            ))}
            <p className="mapping-help">
              Unscaled numeric columns are Min–Max normalized to 0–1. Missing cells are skipped.
              Region names, provincial codes and ZA-* codes are matched automatically; GeoJSON without a
              usable identifier is spatially joined by feature centroid.
            </p>
            {mappingNotice && <p className="mapping-storage-notice" role="status">{mappingNotice}</p>}
            {validation && (
              <div className="dataset-validation-summary" role="status">
                <strong>Pre-apply validation</strong>
                <span>Matched regions <b>{validation.joinedRegionCount}</b></span>
                <span>Matched rows <b>{validation.matchedRecordCount}</b> · skipped rows <b>{validation.skippedRows}</b></span>
                <span>
                  Normalized columns{' '}
                  <b>{validation.normalizedColumns.length ? validation.normalizedColumns.join(', ') : 'None'}</b>
                </span>
                {validation.invalidNumericCells > 0 && (
                  <span>Invalid numeric cells skipped <b>{validation.invalidNumericCells}</b></span>
                )}
              </div>
            )}
            {validation && (
              <section className="dataset-coverage" aria-label="Region by field data coverage">
                <div className="dataset-coverage-heading">
                  <strong>Region × Field Coverage & Missingness</strong>
                  <span>{validation.joinedRegionCount}/{regions.length} regions matched · {customOverrideCount} custom overrides · {unavailableFieldCount} unavailable mapped values</span>
                </div>
                <div className="dataset-coverage-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Region</th>
                        {coverageFields.map((field) => <th key={field.key} scope="col">{field.label}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {regions.map((region) => {
                        const values = validation.byRegion[region.id]
                        return (
                          <tr key={region.id}>
                            <th scope="row">{region.name}</th>
                            {coverageFields.map(({ key, mapping }) => {
                              const value = values?.[key]
                              const status = typeof value === 'number'
                                ? value.toFixed(2)
                                : mapping
                                  ? values ? 'Unavailable' : 'Not matched'
                                  : 'Not mapped'
                              return <td className={typeof value === 'number' ? 'covered' : 'missing'} key={key}>{status}</td>
                            })}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {parsed.warnings.length > 0 && (
              <div className="upload-warning"><AlertCircle size={14} /> {parsed.warnings.slice(0, 2).join(' ')}</div>
            )}
          </div>
        )}

        {error && <div className="upload-error"><AlertCircle size={14} /> {error}</div>}
        <div className="upload-modal-footer">
          <span>Current supported regions: {regions.length}</span>
          <div>
            <button className="upload-cancel" onClick={onClose} type="button">Cancel</button>
            <button
              className="upload-apply"
              disabled={!parsed || busy}
              onClick={apply}
              type="button"
            >
              <MapPinned size={14} /> Apply spatial join
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
