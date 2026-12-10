import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { HealthStatus } from '@metamate/shared'
import { Button } from '@/components/ui/button'
import { getHealth } from '@/services/apiClient'

/**
 * Temporary landing page used to verify frontend <-> backend connectivity.
 * Will be replaced with the designer's landing page HTML.
 */
export default function LandingPage() {
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const checkHealth = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setHealth(await getHealth())
    } catch (err) {
      setHealth(null)
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void checkHealth()
  }, [checkHealth])

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <div className="text-center">
        <h1 className="text-4xl font-semibold tracking-tight">MetaMate</h1>
        <p className="mt-2 text-muted-foreground">Your demo&apos;s best teammate.</p>
      </div>

      <section className="w-full max-w-sm rounded-lg border p-4 text-sm">
        <h2 className="mb-2 font-medium">Backend connection</h2>
        {loading && <p className="text-muted-foreground">Checking…</p>}
        {!loading && health && (
          <>
            <p className="text-green-600">
              Connected · {health.environment} · up {health.uptimeSeconds}s
            </p>
            <p className={health.database === 'up' ? 'text-green-600' : 'text-destructive'}>
              Database {health.database}
            </p>
          </>
        )}
        {!loading && error && <p className="text-destructive">{error}</p>}
      </section>

      <div className="flex gap-2">
        <Button variant="outline" onClick={() => void checkHealth()} disabled={loading}>
          Re-check connection
        </Button>
        <Button asChild variant="outline">
          <Link to="/dashboard">Manage products</Link>
        </Button>
        <Button asChild>
          <Link to="/demo">Start a demo</Link>
        </Button>
      </div>
    </main>
  )
}
