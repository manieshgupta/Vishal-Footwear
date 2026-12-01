import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AuthSessionResponse, LoginInput } from '../../../shared/types';
import { fetchAuthSession, loginAdmin, logoutAdmin } from '../services/api/authApi';

export const AUTH_SESSION_QUERY_KEY = ['auth', 'me'] as const;

/**
 * Queries `/api/v1/auth/me` via HTTP-only cookie session verification.
 */
export function useAuthSession() {
  return useQuery<AuthSessionResponse>({
    queryKey: AUTH_SESSION_QUERY_KEY,
    queryFn: fetchAuthSession,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: true,
  });
}

/**
 * Authenticates the shop owner and updates the React Query session cache.
 */
export function useLoginMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: LoginInput) => loginAdmin(input),
    onSuccess: (session) => {
      queryClient.setQueryData(AUTH_SESSION_QUERY_KEY, session);
    },
  });
}

/**
 * Signs out the shop owner and clears cached session queries.
 */
export function useLogoutMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => logoutAdmin(),
    onSuccess: (session) => {
      queryClient.setQueryData(AUTH_SESSION_QUERY_KEY, session);
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] === 'admin',
      });
    },
  });
}
