import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import ErrorMessage from '@/components/ErrorMessage'
import LoadingSpinner from '@/components/LoadingSpinner'
import { saveJoinKey } from '@/lib/joinKeyStore'

/**
 * Invitation landing for team members: /join/:sessionId#invite=<joinKey>.
 * The key is in the #fragment (never sent to any server). It is moved into this tab's
 * sessionStorage, removed from the address bar and history, and the meeting lobby opens.
 * The backend verifies the key (signature, expiry, session, team member) on join.
 */
export default function HumanJoinPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    const invite = new URLSearchParams(window.location.hash.slice(1)).get('invite')
    // Drop the fragment immediately so the key doesn't stay in the URL or history.
    window.history.replaceState(window.history.state, '', window.location.pathname)
    if (!invite) {
      setMissing(true)
      return
    }
    saveJoinKey(id, invite)
    navigate(`/demo/${id}`, { replace: true })
  }, [id, navigate])

  if (!missing) return <LoadingSpinner label="Opening the meeting…" />
  return (
    <div className="mx-auto max-w-lg px-4 py-16">
      <ErrorMessage
        title="Incomplete invitation link"
        message="This link is missing its invitation code. Open the full link from your invitation, or ask for a new one."
      >
        <Link to="/" className="mt-2 inline-block text-sm underline">
          Go to MetaMate
        </Link>
      </ErrorMessage>
    </div>
  )
}
