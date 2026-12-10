/**
 * DEV ONLY: prints an invitation link for a team member to join a running demo, until Dev B's
 * escalation accept flow sends invitations itself (it should call createHumanInvitation).
 * Runs locally with direct DB + secret access; there is deliberately no HTTP endpoint for this.
 *
 * Usage (from repo root):
 *   npm run dev:invite -w @metamate/backend -- <sessionId> [teamMemberId]
 * Defaults to the first seeded team member. Requires SESSION_JOIN_SECRET in backend/.env
 * (the same one the running backend uses), otherwise the link won't verify.
 */
import { environment } from './config/environment.js';
import { createHumanInvitation } from './services/demoSessionService.js';
import { closeDatabase } from './storage/database.js';
import { findFirstTeamMember } from './storage/teamMemberStore.js';

async function main(): Promise<void> {
  const [sessionId, teamMemberIdArg] = process.argv.slice(2);
  if (!sessionId) {
    console.error('Usage: npm run dev:invite -w @metamate/backend -- <sessionId> [teamMemberId]');
    process.exitCode = 1;
    return;
  }
  if (!environment.sessionJoinSecret) {
    console.error('SESSION_JOIN_SECRET is not set in backend/.env: the running backend could not verify this link.');
    process.exitCode = 1;
    return;
  }
  const teamMemberId = teamMemberIdArg ?? (await findFirstTeamMember())?.id;
  if (!teamMemberId) {
    console.error('No team members found. Run npm run db:seed first.');
    process.exitCode = 1;
    return;
  }
  const invitation = await createHumanInvitation(sessionId, teamMemberId);
  console.log(`\nInvitation for ${invitation.teamMemberName} (expires ${invitation.expiresAt}). Send it only to them:\n\n  ${invitation.inviteUrl}\n`);
}

main()
  .catch((error: unknown) => {
    console.error('Failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
