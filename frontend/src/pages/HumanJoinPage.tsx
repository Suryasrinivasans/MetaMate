import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { LinkIcon } from 'lucide-react'
import { Logo } from '@/common/components/Logo'
import { EmptyState } from '@/common/components/EmptyState'
import '@/meeting/meeting.css'
import { saveJoinKey } from '@/lib/joinKeyStore'

/**
 * Invitation landing for prospects and teammates: /join/:sessionId#invite=<joinKey>.
 * The key is in the #fragment (never sent to any server). It is moved into this tab's
 * sessionStorage, removed from the address bar and history, and the demo lobby opens.
 * The backend verifies the key (signature, expiry, session, role) on every call; the role in the
 * key, not anything in the URL, decides whether this is the prospect or the teammate view.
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

  return (
    <div className="mm-lobby-page">
      <header className="mm-lobby-top"><Logo /></header>
      <main className="mm-lobby" id="mm-main">
        {missing ? (
          <EmptyState icon={<LinkIcon size={24} />} title="This link is incomplete" body="It’s missing its invitation code. Open the full link from your invitation, or ask for a new one." />
        ) : (
          <p className="mm-caption" role="status">Opening your demo…</p>
        )}
      </main>
    </div>
  )
}
