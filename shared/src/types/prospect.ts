export interface Prospect {
  id: string;
  name: string;
  email: string;
  company: string | null;
  jobTitle: string | null;
  /** ISO-8601 timestamp */
  createdAt: string;
}
