import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { PeoplePage, type PeopleTab } from '@/admin/people/PeoplePage'
import { MemberModal, type MemberValues } from '@/admin/people/MemberModal'
import { ClientModal, type ClientValues } from '@/admin/people/ClientModal'
import { useLoad } from '@/hooks/useLoad'
import { createClient, createTeamMember, deleteTeamMember, listClients, listTeam, updateTeamMember } from '@/services/directoryApi'
import { errorText, roleCategory, roleLabel, roleTopics } from '@/routes/adapters'
import { categoryRole, toClient, toTeamMember } from './data'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const emptyMember: MemberValues = { name: '', email: '', role: roleLabel('PRODUCT_SPECIALIST'), category: 'product', topics: roleTopics('PRODUCT_SPECIALIST'), productIds: [] }
const emptyClient: ClientValues = { name: '', email: '', company: '', productIds: [] }

/**
 * /admin/people: the delivered PeoplePage, MemberModal and ClientModal on the real directory API.
 * A teammate's backend role is derived from the "Expert area" (the role and topics text follow it).
 * Product assignment and client edit/remove have no backend yet, so the product lists are empty and
 * the client modal only adds.
 */
export default function PeopleRoute() {
  const [params, setParams] = useSearchParams()
  const tab: PeopleTab = params.get('tab') === 'clients' ? 'clients' : 'team'
  const [search, setSearch] = useState('')
  const { state, reload } = useLoad(async (signal) => {
    const [team, clients] = await Promise.all([listTeam(signal), listClients(signal)])
    return { team, clients }
  }, [])
  const data = state.status === 'ready' ? state.data : null

  const [member, setMember] = useState<{ mode: 'add' | 'edit'; id?: string; values: MemberValues } | null>(null)
  const [memberErrors, setMemberErrors] = useState<Partial<Record<'name' | 'email' | 'role', string>>>({})
  const [client, setClient] = useState<ClientValues | null>(null)
  const [clientErrors, setClientErrors] = useState<Partial<Record<'name' | 'email' | 'company', string>>>({})
  const [saving, setSaving] = useState(false)

  function editMember(id: string) {
    const m = data?.team.find((x) => x.id === id)
    if (!m) return
    setMemberErrors({})
    setMember({ mode: 'edit', id, values: { name: m.name, email: m.email, role: roleLabel(m.role), category: roleCategory(m.role), topics: roleTopics(m.role), productIds: [] } })
  }

  async function saveMember() {
    if (!member) return
    const v = member.values
    const e: typeof memberErrors = {}
    if (!v.name.trim()) e.name = 'Name is required.'
    if (!EMAIL.test(v.email.trim())) e.email = 'Enter a valid email address.'
    setMemberErrors(e)
    if (Object.keys(e).length) return
    setSaving(true)
    try {
      const original = member.id ? data?.team.find((x) => x.id === member.id) : undefined
      const role = original && roleCategory(original.role) === v.category ? original.role : categoryRole(v.category)
      if (member.mode === 'add') await createTeamMember({ name: v.name.trim(), email: v.email.trim(), role })
      else if (member.id) await updateTeamMember(member.id, { name: v.name.trim(), email: v.email.trim(), role })
      setMember(null)
      reload()
    } catch (error) {
      setMemberErrors({ email: errorText(error, 'Could not save.') })
    } finally {
      setSaving(false)
    }
  }

  async function removeMember() {
    if (!member?.id) return
    setSaving(true)
    try {
      await deleteTeamMember(member.id)
      setMember(null)
      reload()
    } catch (error) {
      setMemberErrors({ name: errorText(error, 'Could not remove.') })
    } finally {
      setSaving(false)
    }
  }

  async function saveClient() {
    if (!client) return
    const e: typeof clientErrors = {}
    if (!client.name.trim()) e.name = 'Name is required.'
    if (!EMAIL.test(client.email.trim())) e.email = 'Enter a valid email address.'
    setClientErrors(e)
    if (Object.keys(e).length) return
    setSaving(true)
    try {
      await createClient({ name: client.name.trim(), email: client.email.trim(), ...(client.company.trim() ? { company: client.company.trim() } : {}) })
      setClient(null)
      reload()
    } catch (error) {
      setClientErrors({ email: errorText(error, 'Could not add the client.') })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PeoplePage
        tab={tab}
        onTabChange={(t) => setParams(t === 'clients' ? { tab: 'clients' } : {}, { replace: true })}
        members={data ? data.team.map(toTeamMember) : []}
        clients={data ? data.clients.map(toClient) : []}
        products={[]}
        productFilter=""
        onProductFilterChange={() => undefined}
        search={search}
        onSearchChange={setSearch}
        loading={state.status === 'loading'}
        error={state.status === 'error' ? state.message : null}
        onRetry={reload}
        onAddMember={() => {
          setMemberErrors({})
          setMember({ mode: 'add', values: emptyMember })
        }}
        onEditMember={editMember}
        onAddClient={() => {
          setClientErrors({})
          setClient(emptyClient)
        }}
        onEditClient={() => undefined}
      />
      <MemberModal
        open={!!member}
        mode={member?.mode ?? 'add'}
        values={member?.values ?? emptyMember}
        onChange={(patch) =>
          setMember((m) => {
            if (!m) return m
            const values = { ...m.values, ...patch }
            // Role and topics follow the expert area (that is what the backend routes on).
            if (patch.category) {
              const role = categoryRole(patch.category)
              values.role = roleLabel(role)
              values.topics = roleTopics(role)
            }
            return { ...m, values }
          })
        }
        products={[]}
        errors={memberErrors}
        onSave={() => void saveMember()}
        saving={saving}
        onRemove={member?.mode === 'edit' ? () => void removeMember() : undefined}
        onClose={() => setMember(null)}
      />
      <ClientModal
        open={!!client}
        mode="add"
        values={client ?? emptyClient}
        onChange={(patch) => setClient((c) => (c ? { ...c, ...patch } : c))}
        products={[]}
        errors={clientErrors}
        onSave={() => void saveClient()}
        saving={saving}
        onClose={() => setClient(null)}
      />
    </>
  )
}
