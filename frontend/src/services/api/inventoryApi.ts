import type {
  AdminFootwearArticle,
  CatalogFilterParams,
  CreateArticleInput,
  ImageUploadResponse,
  PublicCatalogResponse,
  UpdateArticleInput,
} from '../../../../shared/types';
import { apiRequest } from './client';

function buildCatalogQueryString(filters: CatalogFilterParams): string {
  const params = new URLSearchParams();

  if (filters.search?.trim()) params.set('search', filters.search.trim());
  if (filters.category?.trim()) params.set('category', filters.category.trim());
  if (filters.brand?.trim()) params.set('brand', filters.brand.trim());
  if (filters.gender) params.set('gender', filters.gender);
  if (filters.sizeSystem) params.set('sizeSystem', filters.sizeSystem);
  if (filters.sizeValue?.trim()) params.set('sizeValue', filters.sizeValue.trim());
  if (filters.sizeLabel?.trim()) params.set('sizeLabel', filters.sizeLabel.trim());
  if (filters.inStockOnly) params.set('inStockOnly', 'true');

  const query = params.toString();
  return query ? `?${query}` : '';
}

export function fetchPublicCatalog(
  filters: CatalogFilterParams = {},
): Promise<PublicCatalogResponse> {
  return apiRequest<PublicCatalogResponse>(
    `/catalog${buildCatalogQueryString(filters)}`,
    { method: 'GET' },
  );
}

export function fetchAdminArticles(
  search?: string,
): Promise<{ items: AdminFootwearArticle[]; total: number }> {
  const query = search?.trim()
    ? `?search=${encodeURIComponent(search.trim())}`
    : '';
  return apiRequest<{ items: AdminFootwearArticle[]; total: number }>(
    `/admin/articles${query}`,
    { method: 'GET' },
  );
}

export function createAdminArticle(
  input: CreateArticleInput,
): Promise<AdminFootwearArticle> {
  return apiRequest<AdminFootwearArticle>('/admin/articles', {
    method: 'POST',
    body: input,
  });
}

export function updateAdminArticle(
  id: string,
  input: UpdateArticleInput,
): Promise<AdminFootwearArticle> {
  return apiRequest<AdminFootwearArticle>(`/admin/articles/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: input,
  });
}

export function toggleAdminArticleStatus(
  id: string,
  isActive: boolean,
): Promise<AdminFootwearArticle> {
  return apiRequest<AdminFootwearArticle>(
    `/admin/articles/${encodeURIComponent(id)}/status`,
    {
      method: 'PATCH',
      body: { isActive },
    },
  );
}

export function uploadFootwearImage(file: File): Promise<ImageUploadResponse> {
  const formData = new FormData();
  formData.append('file', file);

  return apiRequest<ImageUploadResponse>('/admin/upload-image', {
    method: 'POST',
    body: formData,
  });
}
