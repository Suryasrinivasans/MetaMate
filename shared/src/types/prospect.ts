export interface Prospect {
  id: string;
  name: string;
  email: string;
  company: string | null;
  jobTitle: string | null;
  /** ISO-8601 timestamp */
  createdAt: string;
}

/** Prospect details collected by the demo request form. No account or password. */
export interface CreateProspectRequest {
  name: string;
  email: string;
  company?: string;
  jobTitle?: string;
}
