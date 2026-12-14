import { useCallback, useEffect, useState } from 'react'
import {
  clearApiRateLimitCooldown,
  getApiRateLimitResetTimestamp,
} from '../services/climateApi'

const rateLimitEvent = 'cra-open-meteo-rate-limit-change'

export interface ApiCooldownState {
  isRateLimited: boolean
  secondsRemaining: number
  clearCooldown: () => void
}

export function useApiCooldown(): ApiCooldownState {
  const [secondsRemaining, setSecondsRemaining] = useState(() => {
    const resetTimestamp = getApiRateLimitResetTimestamp()
    return resetTimestamp === null
      ? 0
      : Math.max(0, Math.ceil((resetTimestamp - Date.now()) / 1000))
  })

  const clearCooldown = useCallback(() => {
    clearApiRateLimitCooldown()
    setSecondsRemaining(0)
  }, [])

  useEffect(() => {
    const syncCooldown = () => {
      const resetTimestamp = getApiRateLimitResetTimestamp()
      setSecondsRemaining(resetTimestamp === null
        ? 0
        : Math.max(0, Math.ceil((resetTimestamp - Date.now()) / 1000)))
    }

    window.addEventListener(rateLimitEvent, syncCooldown)
    window.addEventListener('storage', syncCooldown)
    const intervalId = window.setInterval(syncCooldown, 1000)
    return () => {
      window.removeEventListener(rateLimitEvent, syncCooldown)
      window.removeEventListener('storage', syncCooldown)
      window.clearInterval(intervalId)
    }
  }, [])

  return {
    isRateLimited: secondsRemaining > 0,
    secondsRemaining,
    clearCooldown,
  }
}
