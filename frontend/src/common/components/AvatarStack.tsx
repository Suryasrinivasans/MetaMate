import { Avatar } from '@/common/components/Avatar'

export interface AvatarStackProps { names: string[]; size?: number; max?: number }

export function AvatarStack({ names, size = 28, max = 3 }: AvatarStackProps) {
  const shown = names.slice(0, max)
  const extra = names.length - shown.length
  return (
    <span className="mm-avatar-stack" aria-label={names.join(', ')}>
      {shown.map((n) => <Avatar key={n} name={n} size={size} />)}
      {extra > 0 && <span className="mm-avatar" style={{ width: size, height: size, fontSize: 11, background: 'var(--mm-surface-2)', color: 'var(--mm-ink-soft)' }}>+{extra}</span>}
    </span>
  )
}
