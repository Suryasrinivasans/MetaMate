import { Orb } from '@/common/components/Orb'
import { Button } from '@/common/components/Button'

export interface NotFoundPageProps { onHome: () => void }

export function NotFoundPage({ onHome }: NotFoundPageProps) {
  return (
    <main className="mm-nf">
      <Orb size={96} face label="" />
      <p className="mm-label">404</p>
      <h1 className="mm-h1">This page doesn't exist</h1>
      <p className="mm-caption">The link may be old or mistyped.</p>
      <Button onClick={onHome}>Go to home</Button>
    </main>
  )
}
