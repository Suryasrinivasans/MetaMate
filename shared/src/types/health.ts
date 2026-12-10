/**
 * GET /api/health: liveness. Always HTTP 200 while the process is serving.
 * `database` is informational (bounded check); the landing page displays it.
 */
export interface HealthStatus {
  status: 'ok';
  service: 'metamate-backend';
  environment: string;
  database: 'up' | 'down';
  /** ISO-8601 timestamp */
  timestamp: string;
  uptimeSeconds: number;
}

/**
 * GET /api/ready: readiness. HTTP 200 with this body when the database answers.
 * When it doesn't: HTTP 503 with ApiErrorResponse, code 'DATABASE_UNAVAILABLE'.
 */
export interface ReadinessStatus {
  status: 'ready';
  database: 'connected';
}
