import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import api from '../api/client'
import { ACTIVE_JOB_STATUSES } from '../config/jobTypes'

export const DEFAULT_POLL_INTERVAL_MS = 2000
export const MAX_POLL_INTERVAL_MS = 5000

export function hasActiveJobs(jobs = [], activeStatuses = ACTIVE_JOB_STATUSES) {
  return jobs.some((job) => job && activeStatuses.includes(job.status))
}

export function nextPollDelay({
  consecutiveErrors = 0,
  baseIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  maxIntervalMs = MAX_POLL_INTERVAL_MS,
} = {}) {
  if (consecutiveErrors <= 0) return baseIntervalMs
  const backoff = baseIntervalMs * 2 ** consecutiveErrors
  return Math.min(maxIntervalMs, backoff)
}

export function useJobsPolling({
  client = api,
  params = {},
  baseIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  maxIntervalMs = MAX_POLL_INTERVAL_MS,
  activeStatuses = ACTIVE_JOB_STATUSES,
  enabled = true,
  initialJobs = null,
} = {}) {
  const [jobs, setJobs] = useState(initialJobs ?? [])
  const [loading, setLoading] = useState(initialJobs === null)
  const [error, setError] = useState(null)
  const [lastUpdated, setLastUpdated] = useState(null)
  const [pollCount, setPollCount] = useState(0)
  const [pagination, setPagination] = useState({ count: 0, next: null, previous: null })

  const timerRef = useRef(null)
  const inFlightRef = useRef(false)
  const cancelledRef = useRef(false)
  const errorsRef = useRef(0)
  const jobsRef = useRef(jobs)

  const paramsKey = useMemo(() => JSON.stringify(params ?? {}), [params])

  const scheduleNext = useCallback(() => {
    if (cancelledRef.current) return
    if (timerRef.current) clearTimeout(timerRef.current)
    if (!enabled) return
    const shouldPoll = hasActiveJobs(jobsRef.current, activeStatuses) || errorsRef.current > 0
    if (!shouldPoll) return
    const delay = nextPollDelay({
      consecutiveErrors: errorsRef.current,
      baseIntervalMs,
      maxIntervalMs,
    })
    timerRef.current = setTimeout(() => tickRef.current?.(), delay)
  }, [activeStatuses, enabled, baseIntervalMs, maxIntervalMs])

  const tick = useCallback(async () => {
    if (cancelledRef.current || inFlightRef.current) return undefined
    inFlightRef.current = true
    setLoading(false)
    try {
      const data = await client.listJobs(JSON.parse(paramsKey))
      if (cancelledRef.current) return undefined
      const list = Array.isArray(data?.results) ? data.results : Array.isArray(data) ? data : []
      jobsRef.current = list
      errorsRef.current = 0
      setJobs(list)
      setPagination({
        count: Number(data?.count ?? list.length),
        next: data?.next ?? null,
        previous: data?.previous ?? null,
      })
      setError(null)
      setLastUpdated(new Date().toISOString())
      setPollCount((count) => count + 1)
    } catch (err) {
      if (cancelledRef.current) return undefined
      errorsRef.current += 1
      setError(err)
      setPollCount((count) => count + 1)
    } finally {
      inFlightRef.current = false
      scheduleNext()
    }
    return undefined
  }, [client, paramsKey, scheduleNext])

  const tickRef = useRef(tick)
  useEffect(() => {
    tickRef.current = tick
  }, [tick])

  const refresh = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    await tick()
  }, [tick])

  useEffect(() => {
    cancelledRef.current = false
    errorsRef.current = 0
    if (!enabled) {
      if (timerRef.current) clearTimeout(timerRef.current)
      return () => {
        cancelledRef.current = true
      }
    }
    tick()
    return () => {
      cancelledRef.current = true
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [enabled, tick])

  return {
    jobs,
    loading,
    error,
    lastUpdated,
    pollCount,
    pagination,
    refresh,
    isPolling: enabled && (hasActiveJobs(jobs, activeStatuses) || Boolean(error)),
  }
}

export default useJobsPolling
