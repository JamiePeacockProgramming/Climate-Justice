import { AlertTriangle, Download, MapPin, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import type {
  CommunityObservation,
  CommunityObservationCategory,
} from '../types'

export type CommunityObservationInput = Omit<CommunityObservation, 'id' | 'createdAt'>

const categories: CommunityObservationCategory[] = [
  'Water Cutoff / Day Zero Stress',
  'Food Insecurity / Crop Loss',
  'Extreme Heat / Clinic Strain',
  'Flooding / Stormwater Failure',
  'Mining / Air & Water Pollution',
]

interface CommunityObservationModalProps {
  observations: CommunityObservation[]
  pin: [number, number] | null
  pinMode: boolean
  storageWarning?: string
  onClose: () => void
  onStartPin: () => void
  onSubmit: (observation: CommunityObservationInput) => void
  onExport: (format: 'json' | 'csv') => void
}

export function CommunityObservationModal({
  observations,
  pin,
  pinMode,
  storageWarning,
  onClose,
  onStartPin,
  onSubmit,
  onExport,
}: CommunityObservationModalProps) {
  const [category, setCategory] = useState<CommunityObservationCategory>(categories[0])
  const [municipality, setMunicipality] = useState('')
  const [ward, setWard] = useState('')
  const [description, setDescription] = useState('')
  const [severity, setSeverity] = useState<1 | 2 | 3 | 4 | 5>(3)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!pin) return
    onSubmit({
      category,
      municipality: municipality.trim(),
      ward: ward.trim(),
      description: description.trim(),
      severity,
      latitude: pin[0],
      longitude: pin[1],
    })
  }

  return (
    <div
      className={`upload-modal-backdrop observation-modal-backdrop${pinMode ? ' is-picking' : ''}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pinMode) onClose()
      }}
    >
      {pinMode ? (
        <section aria-label="Choose community observation location" className="observation-pick-dialog panel">
          <strong>Choose a location on the map</strong>
          <span>Click once to place the report pin. It will be stored only in this browser.</span>
          <button className="upload-cancel" onClick={onStartPin} type="button">Cancel pin selection</button>
        </section>
      ) : (
        <section
          aria-labelledby="community-observation-title"
          aria-modal="true"
          className="upload-modal panel community-observation-modal"
          role="dialog"
        >
          <div className="upload-modal-heading">
            <div className="upload-modal-icon"><MapPin size={18} /></div>
            <div>
              <p className="panel-kicker">FROM BELOW · LIVED EXPERIENCE</p>
              <h2 id="community-observation-title">Log Community / Worker Observation</h2>
            </div>
            <button aria-label="Close observation form" className="quiet-icon" onClick={onClose} type="button">
              <X size={15} />
            </button>
          </div>
          <p className="upload-modal-intro">
            Pair local experience with model data. Reports remain in this browser and are not independently verified.
          </p>
          {storageWarning && (
            <div className="upload-error"><AlertTriangle size={14} /> {storageWarning}</div>
          )}
          <form onSubmit={submit}>
            <label className="observation-field">
              <span>Impact category</span>
              <select value={category} onChange={(event) => setCategory(event.target.value as CommunityObservationCategory)}>
                {categories.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <div className="observation-field-pair">
              <label className="observation-field">
                <span>Municipality / district</span>
                <input
                  maxLength={100}
                  onChange={(event) => setMunicipality(event.target.value)}
                  placeholder="e.g. Nkangala District"
                  required
                  value={municipality}
                />
              </label>
              <label className="observation-field">
                <span>Ward (optional)</span>
                <input
                  maxLength={40}
                  onChange={(event) => setWard(event.target.value)}
                  placeholder="Ward number or name"
                  value={ward}
                />
              </label>
            </div>
            <label className="observation-field">
              <span>What happened?</span>
              <textarea
                maxLength={1200}
                minLength={10}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Describe the impact, who is affected, and when it occurred."
                required
                rows={4}
                value={description}
              />
            </label>
            <div className="observation-field-pair observation-location-row">
              <div>
                <span className="observation-field-label">Map pin</span>
                <p>{pin
                  ? `${pin[0].toFixed(5)}, ${pin[1].toFixed(5)}`
                  : 'No location selected'}</p>
              </div>
              <button className="upload-cancel" onClick={onStartPin} type="button">
                <MapPin size={13} /> {pin ? 'Change pin' : 'Choose on map'}
              </button>
            </div>
            <label className="observation-field severity-field">
              <span>Severity (1 = low, 5 = very high)</span>
              <select
                onChange={(event) => setSeverity(Number(event.target.value) as 1 | 2 | 3 | 4 | 5)}
                value={severity}
              >
                {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <div className="observation-actions">
              <button className="upload-apply" disabled={!pin} type="submit">
                <MapPin size={13} /> Save observation locally
              </button>
              <button className="upload-cancel" onClick={onClose} type="button">Cancel</button>
            </div>
          </form>
          <div className="observation-records">
            <div className="observation-records-heading">
              <strong>{observations.length} local report{observations.length === 1 ? '' : 's'}</strong>
              <div>
                <button aria-label="Export community reports as JSON" onClick={() => onExport('json')} type="button">
                  <Download size={12} /> JSON
                </button>
                <button aria-label="Export community reports as CSV" onClick={() => onExport('csv')} type="button">
                  <Download size={12} /> CSV
                </button>
              </div>
            </div>
            {observations.slice(-3).reverse().map((observation) => (
              <div className="observation-record" key={observation.id}>
                <span>{observation.category} · severity {observation.severity}/5</span>
                <small>{observation.municipality}{observation.ward ? ` · Ward ${observation.ward}` : ''} · {new Date(observation.createdAt).toLocaleDateString()}</small>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
