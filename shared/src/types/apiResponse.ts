/**
 * Standard JSON envelope for every /api endpoint.
 * Matches backend/src/middleware/errorHandler.ts and the route handlers exactly.
 */
export interface ApiSuccessResponse<TData> {
  success: true;
  data: TData;
  message?: string;
}

/**
 * Machine-readable error codes the backend returns today. Feature-specific codes are
 * allowed (any string), but add common ones here so both apps can rely on them.
 */
export type ApiErrorCode =
  | 'BAD_REQUEST'
  | 'INVALID_JSON'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'PAYLOAD_TOO_LARGE'
  | 'SERVICE_UNAVAILABLE'
  | 'DATABASE_UNAVAILABLE'
  | 'INTERNAL_ERROR'
  | (string & {});

export interface ApiErrorResponse {
  success: false;
  error: {
    code: ApiErrorCode;
    /** User-safe message. Never contains stack traces, SQL, hosts or secrets. */
    message: string;
  };
}

/** Discriminate on `success`. */
export type ApiResponse<TData> = ApiSuccessResponse<TData> | ApiErrorResponse;
