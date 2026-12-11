import type { StaffLoginResponse, StaffUser } from '@metamate/shared'
import { apiRequest } from './apiClient'
import { saveStaffSession } from './authStore'

export async function loginStaff(email: string, accessCode: string): Promise<StaffLoginResponse> {
  const { data } = await apiRequest<StaffLoginResponse>('/auth/login', { method: 'POST', body: { email, accessCode }, auth: 'none' })
  saveStaffSession(data)
  return data
}

export async function getMe(signal?: AbortSignal): Promise<StaffUser> {
  return (await apiRequest<StaffUser>('/auth/me', { signal })).data
}
