import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppRoute, MainTab } from '../types'

const VALID_TABS: ReadonlySet<string> = new Set(['plan', 'learn', 'voice'])

export function parseHashRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#\/?/, '').trim()
  if (!cleaned) return { tab: 'plan' }
  const parts = cleaned.split('/').map((p) => decodeURIComponent(p))
  const first = parts[0]

  // Legacy route compatibility so old bookmarks keep working seamlessly
  if (first === 'today') return { tab: 'plan' }
  if (first === 'vocab') return { tab: 'learn', sub: 'words', param: parts[1] }
  if (first === 'content') {
    if (parts[1] === 'listen') return { tab: 'voice', sub: 'listen' }
    return { tab: 'learn', sub: 'video', param: parts[2] || parts[1] }
  }
  if (first === 'ielts') return { tab: 'voice', sub: 'ielts', param: parts[1] }

  const tab: MainTab = VALID_TABS.has(first) ? (first as MainTab) : 'plan'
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

/**
 * Pure stack pop helper (testable in Node) so "Назад" always returns to the exact previous
 * in-app screen instead of breaking iOS PWA history or dropping onto an unexpected hub.
 */
export function popRouteStack(
  stack: string[],
  currentHash: string,
  fallback: AppRoute,
): { nextStack: string[]; target: AppRoute } {
  const nextStack = [...stack]
  while (nextStack.length > 0 && nextStack[nextStack.length - 1] === currentHash) {
    nextStack.pop()
  }
  const prevHash = nextStack.pop()
  if (prevHash) {
    return { nextStack, target: parseHashRoute(prevHash) }
  }
  return { nextStack: [], target: fallback }
}

export function useHashRoute(): {
  route: AppRoute
  navigate: (next: AppRoute, options?: { replace?: boolean }) => void
  goBack: (fallback: AppRoute) => void
} {
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute(window.location.hash))
  const stackRef = useRef<string[]>([buildHashRoute(parseHashRoute(window.location.hash))])

  useEffect(() => {
    if (!window.location.hash) {
      const initial = buildHashRoute({ tab: 'plan' })
      window.history.replaceState(null, '', initial)
      stackRef.current = [initial]
    }
    const onHashChange = () => {
      const parsed = parseHashRoute(window.location.hash)
      const normalized = buildHashRoute(parsed)
      if (stackRef.current[stackRef.current.length - 1] !== normalized) {
        stackRef.current = [...stackRef.current.slice(-24), normalized]
      }
      setRoute(parsed)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const navigate = useCallback((next: AppRoute, options?: { replace?: boolean }) => {
    const targetHash = buildHashRoute(next)
    const isRootTabSwitch = !next.sub && !next.param
    if (options?.replace || isRootTabSwitch) {
      window.history.replaceState(null, '', targetHash)
      if (isRootTabSwitch) {
        stackRef.current = [targetHash]
      } else {
        stackRef.current = [...stackRef.current.slice(0, -1), targetHash]
      }
      setRoute(next)
      return
    }
    if (window.location.hash === targetHash) {
      setRoute(next)
      return
    }
    stackRef.current = [...stackRef.current.slice(-24), targetHash]
    window.history.pushState(null, '', targetHash)
    setRoute(next)
  }, [])

  const goBack = useCallback((fallback: AppRoute) => {
    const currentHash = buildHashRoute(parseHashRoute(window.location.hash))
    const { nextStack, target } = popRouteStack(stackRef.current, currentHash, fallback)
    const targetHash = buildHashRoute(target)
    stackRef.current = [...nextStack, targetHash]
    window.history.replaceState(null, '', targetHash)
    setRoute(target)
  }, [])

  return { route, navigate, goBack }
}
