import { useId, useState, type FormEvent } from 'react'
import { Building2, Plus, Trash2, UserPlus, Users } from 'lucide-react'
import { AVAILABILITY_STATUSES, TEAM_MEMBER_ROLES, type AvailabilityStatus, type TeamMember, type TeamMemberRole } from '@metamate/shared'
import { roleName } from '@/components/meeting/EscalationOverlay'
import { Avatar } from '@/components/mm/Orb'
import { availabilityLabel, AvailabilityPill, EmptyState, ErrorNote, Field, Modal, PageHead, PageLoading, Seg, useToast } from '@/components/mm/ui'
import { useLoad } from '@/hooks/useLoad'
import { formatDateTime } from '@/lib/format'
import { createClient, createTeamMember, deleteTeamMember, listClients, listTeam, updateTeamMember } from '@/services/directoryApi'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Shared team-member table (Admin edits; Support sees it read-only). */
export function TeamTable({ team, onEdit }: { team: TeamMember[]; onEdit?: (m: TeamMember) => void }) {
  return (
    <div className="mm-tablewrap">
      <table className="tbl">
        <thead>
          <tr>
            <th>Name</th>
            <th>Role</th>
            <th>Email</th>
            <th>Status</th>
            {onEdit && <th aria-label="Actions" />}
          </tr>
        </thead>
        <tbody>
          {team.map((m) => (
            <tr key={m.id}>
              <td>
                <span className="row" style={{ gap: 10 }}>
                  <Avatar name={m.name} size={32} /> <b>{m.name}</b>
                </span>
              </td>
              <td>{roleName(m.role)}</td>
              <td className="mut">{m.email}</td>
              <td>
                <AvailabilityPill status={m.availabilityStatus} />
              </td>
              {onEdit && (
                <td style={{ textAlign: 'right' }}>
                  <button type="button" className="ghost" onClick={() => onEdit(m)}>
                    Edit
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function MemberModal({ member, open, onOpenChange, onSaved }: { member: TeamMember | null; open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  const ids = useId()
  const toast = useToast()
  const [name, setName] = useState(member?.name ?? '')
  const [email, setEmail] = useState(member?.email ?? '')
  const [role, setRole] = useState<TeamMemberRole>(member?.role ?? 'SALES')
  const [availability, setAvailability] = useState<AvailabilityStatus>(member?.availabilityStatus ?? 'AVAILABLE')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Enter a name.')
    if (!EMAIL.test(email.trim())) return setError('Enter a valid email.')
    setBusy(true)
    setError(null)
    try {
      if (member) await updateTeamMember(member.id, { name: name.trim(), email: email.trim(), role, availabilityStatus: availability })
      else await createTeamMember({ name: name.trim(), email: email.trim(), role, availabilityStatus: availability })
      toast(member ? 'Teammate updated' : 'Teammate added')
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!member) return
    setBusy(true)
    try {
      await deleteTeamMember(member.id)
      toast(`${member.name} removed`)
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={member ? `Edit ${member.name}` : 'Add a teammate'} description="Teammates sign in with their email and the team access code." icon={<UserPlus size={20} />}>
      <form className="mm-form" onSubmit={submit} noValidate>
        <Field label="Name" htmlFor={`${ids}-n`}>
          <input id={`${ids}-n`} className="inp" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
        </Field>
        <Field label="Email" htmlFor={`${ids}-e`}>
          <input id={`${ids}-e`} className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={320} />
        </Field>
        <div className="mm-row2">
          <Field label="Role" htmlFor={`${ids}-r`} hint="Decides which questions they’re pulled in for.">
            <select id={`${ids}-r`} className="inp" value={role} onChange={(e) => setRole(e.target.value as TeamMemberRole)}>
              {TEAM_MEMBER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {roleName(r)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status" htmlFor={`${ids}-a`}>
            <select id={`${ids}-a`} className="inp" value={availability} onChange={(e) => setAvailability(e.target.value as AvailabilityStatus)}>
              {AVAILABILITY_STATUSES.map((a) => (
                <option key={a} value={a}>
                  {availabilityLabel(a)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="fine mut">Assigning teammates to specific products is coming soon; today anyone with the right role can be pulled in.</p>
        {error && (
          <p className="mm-field-error" role="alert">
            {error}
          </p>
        )}
        <div className="mm-actions">
          {member &&
            (confirmDelete ? (
              <button type="button" className="ghost bad" onClick={() => void remove()} disabled={busy} style={{ marginRight: 'auto' }}>
                Confirm remove
              </button>
            ) : (
              <button type="button" className="ghost bad" onClick={() => setConfirmDelete(true)} disabled={busy} style={{ marginRight: 'auto' }}>
                <Trash2 size={14} /> Remove
              </button>
            ))}
          <button type="button" className="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Saving…' : member ? 'Save' : 'Add teammate'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function ClientModal({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  const ids = useId()
  const toast = useToast()
  const [v, setV] = useState({ name: '', email: '', company: '', jobTitle: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!v.name.trim()) return setError('Enter a name.')
    if (!EMAIL.test(v.email.trim())) return setError('Enter a valid email.')
    setBusy(true)
    setError(null)
    try {
      await createClient({ name: v.name.trim(), email: v.email.trim(), ...(v.company.trim() ? { company: v.company.trim() } : {}), ...(v.jobTitle.trim() ? { jobTitle: v.jobTitle.trim() } : {}) })
      toast('Client added')
      setV({ name: '', email: '', company: '', jobTitle: '' })
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the client.')
    } finally {
      setBusy(false)
    }
  }
  const input = (key: keyof typeof v, label: string, type = 'text') => (
    <Field label={label} htmlFor={`${ids}-${key}`}>
      <input id={`${ids}-${key}`} className="inp" type={type} value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} maxLength={key === 'email' ? 320 : 200} />
    </Field>
  )
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Add a client" description="You can schedule a demo for them straight away." icon={<Building2 size={20} />}>
      <form className="mm-form" onSubmit={submit} noValidate>
        {input('name', 'Name')}
        {input('email', 'Email', 'email')}
        <div className="mm-row2">
          {input('company', 'Company (optional)')}
          {input('jobTitle', 'Job title (optional)')}
        </div>
        {error && (
          <p className="mm-field-error" role="alert">
            {error}
          </p>
        )}
        <div className="mm-actions">
          <button type="button" className="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Adding…' : 'Add client'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** Admin → People: the team (who can be pulled into demos) and clients (who demos are for). */
export default function PeoplePage() {
  const [tab, setTab] = useState<'team' | 'clients'>('team')
  const team = useLoad((s) => listTeam(s), [])
  const clients = useLoad((s) => listClients(s), [])
  const [editing, setEditing] = useState<TeamMember | 'new' | null>(null)
  const [addingClient, setAddingClient] = useState(false)

  const action =
    tab === 'team' ? (
      <button type="button" className="btn" onClick={() => setEditing('new')}>
        <Plus size={16} style={{ verticalAlign: -3 }} /> Add teammate
      </button>
    ) : (
      <button type="button" className="btn" onClick={() => setAddingClient(true)}>
        <Plus size={16} style={{ verticalAlign: -3 }} /> Add client
      </button>
    )

  return (
    <>
      <PageHead title="People" sub="Your team on standby for demos, and the clients you demo to." actions={action} />
      <div style={{ marginBottom: 16 }}>
        <Seg
          label="People"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'team', label: `Team${team.state.status === 'ready' ? ` · ${team.state.data.length}` : ''}` },
            { value: 'clients', label: `Clients${clients.state.status === 'ready' ? ` · ${clients.state.data.length}` : ''}` },
          ]}
        />
      </div>
      {tab === 'team' && (
        <>
          {team.state.status === 'loading' && <PageLoading />}
          {team.state.status === 'error' && <ErrorNote message={team.state.message} />}
          {team.state.status === 'ready' &&
            (team.state.data.length === 0 ? (
              <EmptyState icon={<Users size={22} />} title="No teammates yet" action={action}>
                Add the people MetaMate can bring into a demo when a prospect asks for a person.
              </EmptyState>
            ) : (
              <TeamTable team={team.state.data} onEdit={(m) => setEditing(m)} />
            ))}
        </>
      )}
      {tab === 'clients' && (
        <>
          {clients.state.status === 'loading' && <PageLoading />}
          {clients.state.status === 'error' && <ErrorNote message={clients.state.message} />}
          {clients.state.status === 'ready' &&
            (clients.state.data.length === 0 ? (
              <EmptyState icon={<Building2 size={22} />} title="No clients yet" action={action}>
                Clients appear here when you add them or schedule a demo.
              </EmptyState>
            ) : (
              <div className="mm-tablewrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Company</th>
                      <th>Email</th>
                      <th>Demos</th>
                      <th>Next demo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clients.state.data.map((c) => (
                      <tr key={c.email}>
                        <td>
                          <span className="row" style={{ gap: 10 }}>
                            <Avatar name={c.name} size={32} /> <b>{c.name}</b>
                          </span>
                        </td>
                        <td>{c.company ?? <span className="mut">None</span>}</td>
                        <td className="mut">{c.email}</td>
                        <td>{c.demoCount}</td>
                        <td>{c.nextDemoAt ? formatDateTime(c.nextDemoAt) : <span className="mut">None scheduled</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          <p className="fine mut" style={{ marginTop: 10 }}>
            Editing and removing clients is coming soon.
          </p>
        </>
      )}
      {editing && <MemberModal key={editing === 'new' ? 'new' : editing.id} member={editing === 'new' ? null : editing} open onOpenChange={(o) => !o && setEditing(null)} onSaved={team.reload} />}
      <ClientModal open={addingClient} onOpenChange={setAddingClient} onSaved={clients.reload} />
    </>
  )
}
