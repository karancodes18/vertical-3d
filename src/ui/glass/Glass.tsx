import { useEffect, useId, useRef, useState, type CSSProperties, type HTMLAttributes } from 'react'
import { createDisplacementMap } from './displacementMap'

/** Only Chromium can use an SVG filter on the backdrop. Others get the blur from CSS. */
const canRefract = 'chrome' in window && !matchMedia('(prefers-reduced-transparency)').matches

interface Props extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'nav' | 'aside' | 'header' | 'footer'
}

/**
 * Surface that bends what is behind it at its edges, like a slab of glass. The
 * filter depends on the size, so each surface has its own.
 */
export function Glass({ as: Tag = 'div', className = '', style, children, ...rest }: Props) {
  const id = `glass-${useId().replace(/[^\w-]/g, '')}`
  const element = useRef<HTMLElement>(null)
  const [map, setMap] = useState<{ href: string; width: number; height: number }>()

  useEffect(() => {
    const node = element.current
    if (!canRefract || !node) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const update = () => {
      const { offsetWidth: width, offsetHeight: height } = node
      if (!width || !height) return
      const radius = parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0
      setMap({ href: createDisplacementMap(width, height, radius), width, height })
    }
    const observer = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(update, 60)
    })
    observer.observe(node)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [])

  return (
    <Tag
      ref={element as never}
      className={`glass ${className}`}
      style={map ? ({ ...style, '--refraction': `url(#${id})` } as CSSProperties) : style}
      {...rest}
    >
      {map && (
        <svg className="glass-filter" aria-hidden width="0" height="0">
          <filter
            id={id}
            x="0"
            y="0"
            width={map.width}
            height={map.height}
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feImage
              href={map.href}
              x="0"
              y="0"
              width={map.width}
              height={map.height}
              preserveAspectRatio="none"
              result="map"
            />
            <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="frosted" />
            <feDisplacementMap
              in="frosted"
              in2="map"
              scale="56"
              xChannelSelector="R"
              yChannelSelector="G"
              result="bent"
            />
            <feColorMatrix in="bent" type="saturate" values="1.5" />
          </filter>
        </svg>
      )}
      {children}
    </Tag>
  )
}
