import type { ApiErrorCode, ApiErrorResponse, ApiSuccessResponse } from '../../../../shared/types';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode;
  public readonly details?: Record<string, string[]>;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    details?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || '/api/v1'
).replace(/\/+$/, '');

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

/**
 * Centralized fetch wrapper for all API calls.
 * Always sends `credentials: 'include'` so HttpOnly session cookies are transmitted securely.
 * Never reads or writes tokens in localStorage or sessionStorage.
 */
export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const headers = new Headers(options.headers);
  const isFormData = options.body instanceof FormData;

  if (!isFormData && options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
      credentials: 'include',
      body: isFormData
        ? (options.body as FormData)
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
    });
  } catch {
    throw new ApiClientError(
      0,
      'INTERNAL_ERROR',
      'Unable to reach the server. Please verify the API service is running and try again.',
    );
  }

  let parsed: ApiSuccessResponse<T> | ApiErrorResponse | null = null;
  try {
    parsed = (await response.json()) as ApiSuccessResponse<T> | ApiErrorResponse;
  } catch {
    throw new ApiClientError(
      response.status,
      'INTERNAL_ERROR',
      response.ok
        ? 'Received an unexpected non-JSON response from the server.'
        : `Request failed with status ${response.status}.`,
    );
  }

  if (!response.ok || !parsed || !parsed.success) {
    const errorBody = parsed && !parsed.success ? parsed.error : null;
    throw new ApiClientError(
      response.status,
      errorBody?.code ?? 'INTERNAL_ERROR',
      errorBody?.message ?? `Request failed with status ${response.status}.`,
      errorBody?.details,
    );
  }

  return parsed.data;
}
