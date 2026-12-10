import { useCallback, useEffect, useState } from 'react'
import type { AppRoute, MainTab } from '../types'

const VALID_TABS: ReadonlySet<string> = new Set(['today', 'voice', 'vocab', 'ielts', 'content'])

export function parseHashRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#\/?/, '').trim()
  if (!cleaned) return { tab: 'today' }
  const parts = cleaned.split('/').map((p) => decodeURIComponent(p))
  const tabCandidate = parts[0]
  const tab: MainTab = VALID_TABS.has(tabCandidate) ? (tabCandidate as MainTab) : 'today'
  return {
    tab,
    sub: parts[1] || undefined,
    param: parts[2] || undefined,
  }
}

export function buildHashRoute(route: AppRoute): string {
  const segs: string[] = [route.tab]
  if (route.sub) segs.push(encodeURIComponent(route.sub))
  if (route.param) segs.push(encodeURIComponent(route.param))
  return `#/${segs.join('/')}`
}

export function useHashRoute(): {
  route: AppRoute
  navigate: (next: AppRoute, options?: { replace?: boolean }) => void
  goBack: (fallback: AppRoute) => void
} {
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute(window.location.hash))

  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState(null, '', buildHashRoute({ tab: 'today' }))
    }
    const onHashChange = () => {
      setRoute(parseHashRoute(window.location.hash))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const navigate = useCallback((next: AppRoute, options?: { replace?: boolean }) => {
    const targetHash = buildHashRoute(next)
    if (window.location.hash === targetHash) {
      setRoute(next)
      return
    }
    if (options?.replace) {
      window.history.replaceState(null, '', targetHash)
      setRoute(next)
    } else {
      window.location.hash = targetHash
    }
  }, [])

  const goBack = useCallback(
    (fallback: AppRoute) => {
      if (window.history.length > 1) {
        window.history.back()
      } else {
        navigate(fallback, { replace: true })
      }
    },
    [navigate],
  )

  return { route, navigate, goBack }
}
