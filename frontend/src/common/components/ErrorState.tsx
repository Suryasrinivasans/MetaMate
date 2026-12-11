import { AlertTriangle, RotateCw } from 'lucide-react'
import { Button } from '@/common/components/Button'

export interface ErrorStateProps { title?: string; message: string; onRetry: () => void; retrying?: boolean }

export function ErrorState({ title = 'Something went wrong', message, onRetry, retrying }: ErrorStateProps) {
  return (
    <div className="mm-state mm-state--error" role="alert">
      <div className="mm-state__icon" aria-hidden><AlertTriangle size={24} /></div>
      <h3>{title}</h3>
      <p>{message}</p>
      <Button variant="secondary" icon={<RotateCw size={16} />} loading={retrying} onClick={onRetry}>Try again</Button>
    </div>
  )
}
