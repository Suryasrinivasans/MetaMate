export interface SkeletonProps { width?: number | string; height?: number | string; radius?: number | string; label?: string }

export function Skeleton({ width = '100%', height = 16, radius }: SkeletonProps) {
  return <span className="mm-skel" aria-hidden style={{ display: 'block', width, height, borderRadius: radius }} />
}

/** Wraps a loading region so screen readers hear one "Loading" announcement. */
export function LoadingRegion({ label = 'Loading', children }: { label?: string; children: React.ReactNode }) {
  return <div role="status" aria-live="polite" aria-busy="true"><span className="mm-sr-only">{label}</span>{children}</div>
}
