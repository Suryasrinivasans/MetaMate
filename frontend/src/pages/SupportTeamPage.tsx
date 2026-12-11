import { ErrorNote, PageHead, PageLoading } from '@/components/mm/ui'
import { useLoad } from '@/hooks/useLoad'
import { listTeam } from '@/services/directoryApi'
import { TeamTable } from './PeoplePage'

/** Support → Team: read-only roster (only admins change other people's details or status). */
export default function SupportTeamPage() {
  const team = useLoad((s) => listTeam(s), [])
  return (
    <>
      <PageHead title="Team" sub="Who’s around to help. Change your own status from My demos." />
      {team.state.status === 'loading' && <PageLoading />}
      {team.state.status === 'error' && <ErrorNote message={team.state.message} />}
      {team.state.status === 'ready' && <TeamTable team={team.state.data} />}
    </>
  )
}
