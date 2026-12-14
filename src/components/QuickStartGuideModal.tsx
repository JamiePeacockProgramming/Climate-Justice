import { useEffect } from 'react'
import { CircleHelp, X } from 'lucide-react'

interface QuickStartGuideModalProps {
  onClose: () => void
}

export function QuickStartGuideModal({ onClose }: QuickStartGuideModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      className="upload-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        aria-labelledby="quick-start-title"
        aria-modal="true"
        className="upload-modal panel quick-start-modal"
        role="dialog"
      >
        <div className="upload-modal-heading">
          <div className="upload-modal-icon"><CircleHelp size={18} /></div>
          <div>
            <p className="panel-kicker">RESEARCHER ORIENTATION</p>
            <h2 id="quick-start-title">CJCM Quick-Start Guide</h2>
          </div>
          <button
            aria-label="Close quick-start guide"
            autoFocus
            className="quiet-icon"
            onClick={onClose}
            type="button"
          >
            <X size={15} />
          </button>
        </div>
        <p className="upload-modal-intro">
          A short route from regional screening to a shareable, reviewable research briefing.
        </p>
        <ol className="quick-start-steps">
          <li>
            <span>01</span>
            <div>
              <h3>Choose a place and scenario</h3>
              <p>
                Apply a research preset above the map, or select a region directly. Set the SSP,
                horizon, hazard, system focus and justice weights in the controls; the map and
                regional assessment update together.
              </p>
            </div>
          </li>
          <li>
            <span>02</span>
            <div>
              <h3>Explore evidence and add local data</h3>
              <p>
                Expand the Bottom Research Dock for trajectories, provincial benchmarks and
                cascading impacts. Use the four analytics tabs—Overview &amp; Timeline, CJC
                Alternatives, IDP Budget &amp; Transition, and Community Logs—and upload CSV or
                GeoJSON overlays when you have locally reviewed data.
              </p>
            </div>
          </li>
          <li>
            <span>03</span>
            <div>
              <h3>Compare, preserve and share your analysis</h3>
              <p>
                Pin Snapshot A before changing assumptions to compare it with the active view.
                Copy a scenario link to share the filters, export or import a Workspace JSON
                backup, and generate a Constitutional &amp; Policy Submission from the Evidence
                tab.
              </p>
            </div>
          </li>
        </ol>
        <p className="quick-start-note">
          Check each metric’s provenance and availability. Study areas and some screening inputs
          are illustrative; missing climate projections are not inferred.
        </p>
      </section>
    </div>
  )
}
