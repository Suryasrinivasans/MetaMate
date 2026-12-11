import { initials } from '@/common/lib/format'

export interface AvatarProps { name: string; size?: number; title?: string }

/** Initials avatar for people. Colour is picked from the warm avatar palette by name. */
export function Avatar({ name, size = 36, title }: AvatarProps) {
  const n = Array.from(name).reduce((a, c) => a + c.charCodeAt(0), 0) % 6
  return (
    <span className="mm-avatar" role="img" aria-label={title ?? name} title={title ?? name}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)), background: `var(--mm-av-${n + 1})` }}>
      <span aria-hidden>{initials(name)}</span>
    </span>
  )
}
