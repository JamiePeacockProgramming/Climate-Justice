import { Download, MapPin, Plus, ShieldAlert } from 'lucide-react'
import type { CommunityObservation } from '../types'

interface CommunityLogsPanelProps {
  observations: CommunityObservation[]
  onExport: (format: 'json' | 'csv') => void
  onAddObservation: () => void
}

export function CommunityLogsPanel({
  observations,
  onExport,
  onAddObservation,
}: CommunityLogsPanelProps) {
  return (
    <section className="community-logs-panel panel">
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">LIVED EXPERIENCE · LOCAL ONLY</p>
          <h3>Community & worker observations</h3>
        </div>
        <span className="count-badge">{observations.length} logged</span>
      </div>
      <p className="community-logs-intro">
        Community-submitted reports are stored in this browser and are not independently verified
        or uploaded to a server.
      </p>
      <div className="community-log-actions">
        <button className="export-primary" onClick={onAddObservation} type="button">
          <Plus size={13} /> Log observation
        </button>
        <button onClick={() => onExport('csv')} type="button">
          <Download size={13} /> CSV
        </button>
        <button onClick={() => onExport('json')} type="button">
          <Download size={13} /> JSON
        </button>
      </div>
      {observations.length === 0 ? (
        <div className="community-log-empty">
          <MapPin size={17} />
          <span>No observations stored yet. Add a location-based report to pair lived experience with the screening data.</span>
        </div>
      ) : (
        <div className="community-log-list">
          {[...observations].reverse().map((observation) => (
            <article className="community-log-card" key={observation.id}>
              <div className="community-log-heading">
                <strong>{observation.category}</strong>
                <span>Severity {observation.severity}/5</span>
              </div>
              <p>{observation.description}</p>
              <div className="community-log-meta">
                <span><MapPin size={11} /> {observation.municipality}{observation.ward ? ` · Ward ${observation.ward}` : ''}</span>
                <span>{observation.latitude.toFixed(4)}, {observation.longitude.toFixed(4)}</span>
                <time dateTime={observation.createdAt}>
                  {new Date(observation.createdAt).toLocaleString()}
                </time>
              </div>
              <div className="community-log-disclaimer">
                <ShieldAlert size={11} /> Community-submitted · not independently verified
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
