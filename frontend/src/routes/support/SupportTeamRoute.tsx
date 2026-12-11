import { SupportTeamPage } from '@/support/SupportTeamPage'
import { useLoad } from '@/hooks/useLoad'
import { listTeam } from '@/services/directoryApi'
import { useStaffUser } from '@/services/authStore'
import { toTeamMember } from '@/routes/admin/data'

/** /support/team: read-only roster (GET /api/team-members). No per-product assignment yet, so no product filter. */
export default function SupportTeamRoute() {
  const user = useStaffUser()
  const { state, reload } = useLoad((s) => listTeam(s), [])
  return (
    <SupportTeamPage
      members={state.status === 'ready' ? state.data.map(toTeamMember) : []}
      products={[]}
      productFilter=""
      onProductFilterChange={() => undefined}
      currentUserId={user?.teamMemberId ?? ''}
      loading={state.status === 'loading'}
      error={state.status === 'error' ? state.message : null}
      onRetry={reload}
    />
  )
}
