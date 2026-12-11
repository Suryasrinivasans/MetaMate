import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { ArrowRight } from 'lucide-react'
import { Logo } from '@/common/components/Logo'
import { Orb } from '@/common/components/Orb'
import { Input } from '@/common/components/Input'
import { Button } from '@/common/components/Button'
import '@/meeting/meeting.css'
import { homeFor } from '@/routes/shells'
import { ApiClientError } from '@/services/apiClient'
import { loginStaff } from '@/services/authApi'
import { useStaffUser } from '@/services/authStore'

/**
 * Staff sign-in (Admin / Support), built from the delivered components and tokens (no login page was
 * delivered). Prospects never see this: they arrive through a scoped link.
 */
export default function LoginPage() {
  const user = useStaffUser()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const next = params.get('next')
  // Only same-app paths: never an open redirect.
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null

  if (user) return <Navigate to={safeNext ?? homeFor(user.role)} replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await loginStaff(email.trim(), code)
      const target = safeNext && (result.user.role === 'ADMIN' || !safeNext.startsWith('/admin')) ? safeNext : homeFor(result.user.role)
      navigate(target, { replace: true })
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not sign in. Please try again.')
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mm-lobby-page">
      <header className="mm-lobby-top"><Logo /></header>
      <main className="mm-lobby" id="mm-main">
        <div className="mm-lobby__grid">
          <form className="mm-card mm-col" onSubmit={submit} noValidate style={{ maxWidth: 440, width: '100%', justifySelf: 'center', gap: 'var(--mm-space-4)' }}>
            <div>
              <h1 className="mm-h2">Sign in to MetaMate</h1>
              <p className="mm-caption">For admins and support teammates.</p>
            </div>
            <Input label="Work email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <Input label="Access code" type="password" autoComplete="current-password" value={code} onChange={(e) => setCode(e.target.value)} error={error} required />
            <Button type="submit" size="lg" block loading={busy} disabled={!email.trim() || !code} icon={<ArrowRight size={18} />}>
              Sign in
            </Button>
            <p className="mm-caption">Joining a demo? Use the link from your invitation; no sign-in needed.</p>
          </form>
          <div className="mm-lobby__bot" aria-hidden>
            <Orb size={260} face label="" state="idle" />
            <span className="mm-lobby__botcap"><Orb size={20} label="" /> <b>MetaMate</b> · your AI demo teammate</span>
          </div>
        </div>
      </main>
    </div>
  )
}
