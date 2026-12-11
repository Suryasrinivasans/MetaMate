import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { ArrowRight } from 'lucide-react'
import { Logo } from '@/components/mm/Logo'
import { GlassOrb } from '@/components/mm/Orb'
import { Field } from '@/components/mm/ui'
import { homeFor } from '@/components/shell/Shells'
import { ApiClientError } from '@/services/apiClient'
import { loginStaff } from '@/services/authApi'
import { useStaffUser } from '@/services/authStore'

/** Staff sign-in (Admin / Support). Prospects never see this: they arrive through a scoped link. */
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
    <div className="mm-login">
      <div className="mm-login-hero">
        <GlassOrb size={220} />
        <div className="h2">Your AI demo teammate</div>
        <p className="mut">MetaMate demos your product live, and brings in your team when a human is needed.</p>
      </div>
      <form className="mm-login-card" onSubmit={submit} noValidate>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Logo size={36} />
          <div>
            <h1 className="h3">Sign in to MetaMate</h1>
            <p className="cap mut">For admins and support teammates.</p>
          </div>
        </div>
        <Field label="Work email" htmlFor="email">
          <input id="email" className="inp" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Access code" htmlFor="code" error={error}>
          <input id="code" className="inp" type="password" autoComplete="current-password" value={code} onChange={(e) => setCode(e.target.value)} required />
        </Field>
        <button className="btn" type="submit" disabled={busy || !email.trim() || !code}>
          {busy ? 'Signing in…' : 'Sign in'} <ArrowRight size={16} aria-hidden="true" />
        </button>
        <p className="fine mut">Joining a demo? Use the link from your invitation; no sign-in needed.</p>
      </form>
    </div>
  )
}
