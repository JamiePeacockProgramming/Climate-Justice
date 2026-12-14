import { Clock3 } from 'lucide-react'

interface ApiTelemetryPillProps {
  isRateLimited: boolean
  secondsRemaining: number
  cachedRegionCount: number
}

export function ApiTelemetryPill({
  isRateLimited,
  secondsRemaining,
  cachedRegionCount,
}: ApiTelemetryPillProps) {
  return (
    <div
      className={`api-telemetry-pill ${isRateLimited ? 'limited' : 'live'}`}
      role="status"
      aria-live="polite"
      title={isRateLimited
        ? `Open-Meteo has asked the app to retry after ${secondsRemaining} seconds.`
        : `Open-Meteo available. Climate data is cached for ${cachedRegionCount} regions.`}
    >
      {isRateLimited
        ? <Clock3 size={14} />
        : <span className="api-status-dot" aria-hidden="true" />}
      <span>
        {isRateLimited
          ? `Rate-Limited · Retrying in ${secondsRemaining}s`
          : 'Open-Meteo Live'}
      </span>
    </div>
  )
}
