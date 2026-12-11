/** Staff roles (people who sign in). Prospects never sign in: they use a scoped join link. */
export const STAFF_ROLES = ['ADMIN', 'SUPPORT'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** The signed-in staff member. `teamMemberId` is set for SUPPORT (and for an ADMIN who is also on the team). */
export interface StaffUser {
  role: StaffRole;
  name: string;
  email: string;
  teamMemberId: string | null;
}

/** POST /api/auth/login */
export interface StaffLoginRequest {
  email: string;
  accessCode: string;
}

/** Bearer token for `Authorization: Bearer <token>`. Keep it client-side; never log it. */
export interface StaffLoginResponse {
  token: string;
  /** ISO-8601 */
  expiresAt: string;
  user: StaffUser;
}
