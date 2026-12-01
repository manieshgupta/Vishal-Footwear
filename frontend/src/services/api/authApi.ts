import type { AuthSessionResponse, LoginInput } from '../../../../shared/types';
import { apiRequest } from './client';

export function fetchAuthSession(): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/auth/me', {
    method: 'GET',
  });
}

export function loginAdmin(input: LoginInput): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/auth/login', {
    method: 'POST',
    body: input,
  });
}

export function logoutAdmin(): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/auth/logout', {
    method: 'POST',
  });
}
