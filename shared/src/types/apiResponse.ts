export interface ApiSuccessResponse<TData> {
  success: true;
  data: TData;
  message?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
  };
}

export type ApiResponse<TData> = ApiSuccessResponse<TData> | ApiErrorResponse;

export interface HealthStatus {
  status: 'ok';
  service: 'metamate-backend';
  environment: string;
  database: 'up' | 'down';
  /** ISO-8601 timestamp */
  timestamp: string;
  uptimeSeconds: number;
}
