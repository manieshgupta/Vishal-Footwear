import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CatalogFilterParams,
  CreateArticleInput,
  UpdateArticleInput,
} from '../../../shared/types';
import {
  createAdminArticle,
  fetchAdminArticles,
  fetchPublicCatalog,
  toggleAdminArticleStatus,
  updateAdminArticle,
  uploadFootwearImage,
} from '../services/api/inventoryApi';

export function usePublicCatalog(filters: CatalogFilterParams) {
  return useQuery({
    queryKey: ['catalog', filters],
    queryFn: () => fetchPublicCatalog(filters),
    staleTime: 15_000,
  });
}

export function useAdminArticles(search?: string) {
  return useQuery({
    queryKey: ['admin', 'articles', search ?? ''],
    queryFn: () => fetchAdminArticles(search),
    staleTime: 15_000,
  });
}

export function useCreateArticleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateArticleInput) => createAdminArticle(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'articles'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

export function useUpdateArticleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateArticleInput }) =>
      updateAdminArticle(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'articles'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

export function useToggleArticleStatusMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      toggleAdminArticleStatus(id, isActive),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'articles'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

export function useUploadFootwearImageMutation() {
  return useMutation({
    mutationFn: (file: File) => uploadFootwearImage(file),
  });
}
