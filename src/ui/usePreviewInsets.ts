import { useMemo, useSyncExternalStore } from 'react'

const query = '(max-width: 899px)'

function subscribe(onChange: () => void) {
  const media = window.matchMedia(query)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

/**
 * How much of the full-size 3D view is covered by panels, matching index.css.
 * The camera uses it to centre the product in the visible part.
 */
export function usePreviewInsets(fullSize: boolean, panelOpen: boolean) {
  const isSmall = useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
  return useMemo(() => {
    if (!fullSize) return undefined
    if (isSmall) {
      // The open sheet ends 48% above the bottom. Closed, only the toolbars are there.
      const bottom = panelOpen ? Math.round(window.innerHeight * 0.48) + 24 : 130
      return { left: 0, right: 0, top: 170, bottom }
    }
    return { left: panelOpen ? 408 : 104, right: 308, top: 70, bottom: 60 }
  }, [fullSize, isSmall, panelOpen])
}
