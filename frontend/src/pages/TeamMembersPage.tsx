import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  AVAILABILITY_STATUSES,
  TEAM_MEMBER_ROLES,
  type AvailabilityStatus,
  type ExpertInvitationLink,
  type TeamMember,
  type TeamMemberRole,
} from '@metamate/shared'
import ErrorMessage from '@/components/ErrorMessage'
import LoadingSpinner from '@/components/LoadingSpinner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDateTime, TEAM_ROLE_LABELS } from '@/lib/format'
import { ApiClientError, isAbortError } from '@/services/apiClient'
import {
  createTeamMember,
  listExpertInvitations,
  listTeamMembers,
  loadOperatorKey,
  saveOperatorKey,
  updateTeamMemberAvailability,
} from '@/services/teamMemberApi'

const AVAILABILITY_LABELS: Record<AvailabilityStatus, string> = { AVAILABLE: 'Available', BUSY: 'Busy', OFFLINE: 'Offline' }
const INVITATIONS_POLL_MS = 5000
const selectClass = 'h-8 rounded-md border bg-background px-2 text-sm disabled:opacity-50'

const isAuthError = (error: unknown) => error instanceof ApiClientError && error.code === 'OPERATOR_AUTH_REQUIRED'

/**
 * Operator console (minimal, for the demo): team availability, add a member, and the invitation
 * links of live hand-offs (there is no email/Slack notification yet, so this is how the expert gets
 * the link). Operator-only: the backend requires OPERATOR_API_KEY when set, and disables these
 * endpoints in production when it is not.
 */
export default function TeamMembersPage() {
  const [members, setMembers] = useState<TeamMember[] | null>(null)
  const [loadError, setLoadError] = useState<ApiClientError | null>(null)
  const [needsKey, setNeedsKey] = useState(false)
  const [keyInput, setKeyInput] = useState('')
  const [rowState, setRowState] = useState<Record<string, { saving?: boolean; error?: string; saved?: boolean }>>({})
  const [invitations, setInvitations] = useState<ExpertInvitationLink[]>([])
  const [invitationsError, setInvitationsError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setMembers(await listTeamMembers(signal))
      setLoadError(null)
      setNeedsKey(false)
    } catch (error) {
      if (isAbortError(error)) return
      if (isAuthError(error)) setNeedsKey(true)
      else setLoadError(error instanceof ApiClientError ? error : new ApiClientError('INTERNAL_ERROR', 'Could not load the team.'))
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  // Live hand-off links: refreshed while the page is open (once the operator is authorised).
  const loaded = members !== null
  useEffect(() => {
    if (!loaded) return
    let cancelled = false
    const refresh = () =>
      listExpertInvitations()
        .then((links) => {
          if (cancelled) return
          setInvitations(links)
          setInvitationsError(null)
        })
        .catch((error: unknown) => {
          if (!cancelled) setInvitationsError(error instanceof Error ? error.message : 'Could not load invitations.')
        })
    void refresh()
    const timer = setInterval(() => void refresh(), INVITATIONS_POLL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [loaded])

  async function changeAvailability(member: TeamMember, availabilityStatus: AvailabilityStatus) {
    setRowState((state) => ({ ...state, [member.id]: { saving: true } }))
    try {
      const updated = await updateTeamMemberAvailability(member.id, availabilityStatus)
      setMembers((list) => list?.map((m) => (m.id === updated.id ? updated : m)) ?? null)
      setRowState((state) => ({ ...state, [member.id]: { saved: true } }))
    } catch (error) {
      if (isAuthError(error)) setNeedsKey(true)
      setRowState((state) => ({ ...state, [member.id]: { error: error instanceof Error ? error.message : 'Could not save.' } }))
    }
  }

  function submitKey(event: FormEvent) {
    event.preventDefault()
    saveOperatorKey(keyInput.trim() || null)
    setKeyInput('')
    void load()
  }

  async function copyLink(link: ExpertInvitationLink) {
    try {
      await navigator.clipboard.writeText(link.inviteUrl)
      setCopied(link.escalation.id)
    } catch {
      setCopied(null)
    }
  }

  if (needsKey) {
    return (
      <Card className="mx-auto max-w-md">
        <CardHeader>
          <CardTitle>Operator key required</CardTitle>
          <CardDescription>Team management is restricted. Enter the operator key configured on the server (kept for this tab only).</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submitKey} className="space-y-3">
            <Label htmlFor="operator-key">Operator key</Label>
            <Input id="operator-key" type="password" autoComplete="off" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} />
            {loadOperatorKey() && <p className="text-sm text-destructive">The saved key was rejected.</p>}
            <Button type="submit" disabled={!keyInput.trim()}>
              Continue
            </Button>
          </form>
        </CardContent>
      </Card>
    )
  }
  if (loadError) return <ErrorMessage title="Couldn't load the team" message={loadError.message} onRetry={() => void load()} />
  if (!members) return <LoadingSpinner label="Loading team…" />

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Team</h1>
        <p className="text-sm text-muted-foreground">
          Who MetaMate can bring into a live demo. Only people marked Available are assigned; set everyone to Busy to demo the unavailable path.
        </p>
      </div>

      <section aria-labelledby="invitations-heading" className="space-y-3">
        <h2 id="invitations-heading" className="text-lg font-medium">
          Live hand-off invitations
        </h2>
        {invitationsError && <ErrorMessage title="Couldn't load invitations" message={invitationsError} />}
        {invitations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hand-off is waiting for an expert right now.</p>
        ) : (
          <ul className="space-y-2">
            {invitations.map((link) => (
              <li key={link.escalation.id} className="rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{link.teamMember.name}</span>
                  <Badge variant={link.escalation.status === 'ACCEPTED' ? 'default' : 'secondary'}>
                    {link.escalation.status === 'ACCEPTED' ? 'Accepted' : 'Waiting for expert'}
                  </Badge>
                  <span className="text-muted-foreground">
                    {link.productName} demo with {link.prospectName} · {formatDateTime(link.escalation.createdAt)}
                  </span>
                </div>
                <p className="mt-1 italic">“{link.escalation.question}”</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button asChild size="sm">
                    <a href={link.inviteUrl} target="_blank" rel="noopener noreferrer">
                      Open invitation
                    </a>
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void copyLink(link)}>
                    {copied === link.escalation.id ? 'Copied' : 'Copy link for the expert'}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">
          Invitation links contain a secret valid for 30 minutes. Send each one only to that expert.
        </p>
      </section>

      <section aria-labelledby="members-heading" className="space-y-3">
        <h2 id="members-heading" className="text-lg font-medium">
          Members
        </h2>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">Role</th>
                <th className="px-3 py-2 font-medium">Email</th>
                <th className="px-3 py-2 font-medium">Availability</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const state = rowState[member.id] ?? {}
                return (
                  <tr key={member.id} className="border-t">
                    <td className="px-3 py-2">{member.name}</td>
                    <td className="px-3 py-2">{TEAM_ROLE_LABELS[member.role]}</td>
                    <td className="px-3 py-2 text-muted-foreground">{member.email}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Availability of ${member.name}`}
                          className={selectClass}
                          value={member.availabilityStatus}
                          disabled={state.saving}
                          onChange={(event) => void changeAvailability(member, event.target.value as AvailabilityStatus)}
                        >
                          {AVAILABILITY_STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {AVAILABILITY_LABELS[status]}
                            </option>
                          ))}
                        </select>
                        {state.saving && <span className="text-xs text-muted-foreground">Saving…</span>}
                        {state.saved && <span className="text-xs text-emerald-600">Saved</span>}
                        {state.error && <span className="text-xs text-destructive">{state.error}</span>}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {members.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-center text-muted-foreground">
                    No team members yet. Add one below, or run npm run db:seed.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <AddMemberForm onCreated={(member) => setMembers((list) => [...(list ?? []), member].sort((a, b) => a.name.localeCompare(b.name)))} />
    </div>
  )
}

function AddMemberForm({ onCreated }: { onCreated: (member: TeamMember) => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<TeamMemberRole>('SALES')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      onCreated(await createTeamMember({ name: name.trim(), email: email.trim(), role }))
      setName('')
      setEmail('')
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Could not add the team member.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-labelledby="add-member-heading" className="space-y-3">
      <h2 id="add-member-heading" className="text-lg font-medium">
        Add a team member
      </h2>
      <form onSubmit={(event) => void submit(event)} className="grid gap-3 sm:grid-cols-4 sm:items-end">
        <div className="space-y-1">
          <Label htmlFor="member-name">Name</Label>
          <Input id="member-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="member-email">Email</Label>
          <Input id="member-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={320} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="member-role">Role</Label>
          <select id="member-role" className={`${selectClass} h-9 w-full`} value={role} onChange={(e) => setRole(e.target.value as TeamMemberRole)}>
            {TEAM_MEMBER_ROLES.map((value) => (
              <option key={value} value={value}>
                {TEAM_ROLE_LABELS[value]}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" disabled={saving || !name.trim() || !email.trim()}>
          {saving ? 'Adding…' : 'Add member'}
        </Button>
      </form>
      {error && <ErrorMessage title="Couldn't add the team member" message={error} />}
    </section>
  )
}
