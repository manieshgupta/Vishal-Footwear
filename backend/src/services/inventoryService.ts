import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_UPLOAD_BYTES,
  type AdminFootwearArticle,
  type AllowedImageMimeType,
  type CatalogFilterParams,
  type CreateArticleInput,
  type ImageUploadResponse,
  type PublicCatalogResponse,
  type SizeSystem,
  type UpdateArticleInput,
} from '../../../shared/types';
import { InventoryRepository } from '../repositories/inventoryRepository';
import type { Env } from '../types/env';
import {
  AppError,
  conflictError,
  notFoundError,
  validationError,
} from '../utils/errors';

const EXTENSION_BY_MIME: Record<AllowedImageMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const VALID_IMAGE_KEY_PATTERN = /^footwear\/[0-9a-f-]{36}\.(jpg|png|webp)$/i;

/**
 * Inspects leading file magic bytes to verify the uploaded binary genuinely
 * matches the declared image MIME type (prevents content-type spoofing).
 */
function matchesImageMagicBytes(bytes: Uint8Array, mime: AllowedImageMimeType): boolean {
  if (bytes.length < 12) {
    return false;
  }

  if (mime === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (mime === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (mime === 'image/webp') {
    const riff =
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46;
    const webp =
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;
    return riff && webp;
  }

  return false;
}

function formatDisplayLabel(
  sizeSystem: SizeSystem,
  sizeValue: string,
  providedLabel?: string,
): string {
  const trimmedProvided = providedLabel?.trim();
  if (trimmedProvided) {
    return trimmedProvided;
  }
  if (sizeSystem === 'CUSTOM') {
    return sizeValue;
  }
  return `${sizeSystem} ${sizeValue}`;
}

export class InventoryService {
  private readonly repo: InventoryRepository;

  constructor(private readonly env: Env) {
    this.repo = new InventoryRepository(env.DB);
  }

  /**
   * Validates image MIME type, magic bytes, and 5MB size limit, then uploads
   * the photo to Cloudflare R2 under a randomized UUID key.
   */
  async uploadFootwearImage(file: File): Promise<ImageUploadResponse> {
    const maxBytes = Math.min(
      MAX_IMAGE_UPLOAD_BYTES,
      Number(this.env.MAX_UPLOAD_BYTES) || MAX_IMAGE_UPLOAD_BYTES,
    );

    if (file.size <= 0) {
      throw validationError('Uploaded image file is empty.');
    }

    if (file.size > maxBytes) {
      throw new AppError(
        413,
        'PAYLOAD_TOO_LARGE',
        `Image exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      );
    }

    const mimeType = file.type.toLowerCase() as AllowedImageMimeType;
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(mimeType)) {
      throw new AppError(
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'Only JPEG, PNG, and WebP images are supported.',
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    if (!matchesImageMagicBytes(bytes, mimeType)) {
      throw new AppError(
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'File contents do not match a valid JPEG, PNG, or WebP image.',
      );
    }

    const extension = EXTENSION_BY_MIME[mimeType];
    const imageKey = `footwear/${crypto.randomUUID()}.${extension}`;

    await this.env.FOOTWEAR_IMAGES.put(imageKey, arrayBuffer, {
      httpMetadata: {
        contentType: mimeType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });

    const baseUrl = (this.env.R2_PUBLIC_BASE_URL || '/api/v1/catalog/images').replace(
      /\/+$/,
      '',
    );

    return {
      imageKey,
      imageUrl: `${baseUrl}/${imageKey}`,
      contentType: mimeType,
      sizeBytes: file.size,
    };
  }

  /**
   * Retrieves an uploaded footwear image from Cloudflare R2 after validating key safety.
   */
  async getFootwearImageObject(key: string) {
    if (!VALID_IMAGE_KEY_PATTERN.test(key)) {
      throw notFoundError('Image not found.');
    }

    const object = await this.env.FOOTWEAR_IMAGES.get(key);
    if (!object) {
      throw notFoundError('Image not found.');
    }

    return object;
  }

  async listAdminArticles(search?: string): Promise<AdminFootwearArticle[]> {
    return this.repo.listAdminArticles(search);
  }

  async getAdminArticleById(id: string): Promise<AdminFootwearArticle> {
    const article = await this.repo.getAdminArticleById(id);
    if (!article) {
      throw notFoundError('Footwear article not found.');
    }
    return article;
  }

  /**
   * Creates a new footwear article and its size variants atomically.
   */
  async createArticle(input: CreateArticleInput): Promise<AdminFootwearArticle> {
    const normalizedCode = input.articleCode.trim().toUpperCase();
    const existing = await this.repo.findByArticleCode(normalizedCode);
    if (existing) {
      throw conflictError(`Article code "${normalizedCode}" already exists.`);
    }

    if (input.sellingPricePaise > input.mrpPaise) {
      throw validationError('Selling price cannot exceed MRP.');
    }

    const normalizedSizes = this.normalizeAndValidateSizes(input.sizeSystem, input.sizes);

    return this.repo.createArticleWithSizes({
      id: crypto.randomUUID(),
      articleCode: normalizedCode,
      name: input.name.trim(),
      brand: input.brand.trim(),
      category: input.category.trim(),
      gender: input.gender,
      color: input.color.trim(),
      material: input.material?.trim() || null,
      description: input.description?.trim() || null,
      mrpPaise: input.mrpPaise,
      sellingPricePaise: input.sellingPricePaise,
      costPricePaise: input.costPricePaise ?? null,
      sizeSystem: input.sizeSystem,
      imageKey: input.imageKey?.trim() || null,
      imageUrl: input.imageUrl?.trim() || null,
      isActive: input.isActive ?? true,
      sizes: normalizedSizes.map((s) => ({
        id: crypto.randomUUID(),
        ...s,
      })),
    });
  }

  /**
   * Updates an existing footwear article and synchronizes its size variants.
   */
  async updateArticle(
    id: string,
    input: UpdateArticleInput,
  ): Promise<AdminFootwearArticle> {
    const current = await this.repo.getAdminArticleById(id);
    if (!current) {
      throw notFoundError('Footwear article not found.');
    }

    const nextArticleCode = input.articleCode
      ? input.articleCode.trim().toUpperCase()
      : current.articleCode;

    if (nextArticleCode !== current.articleCode) {
      const duplicate = await this.repo.findByArticleCode(nextArticleCode);
      if (duplicate && duplicate.id !== id) {
        throw conflictError(`Article code "${nextArticleCode}" already exists.`);
      }
    }

    const nextMrp = input.mrpPaise ?? current.mrpPaise;
    const nextSellingPrice = input.sellingPricePaise ?? current.sellingPricePaise;
    if (nextSellingPrice > nextMrp) {
      throw validationError('Selling price cannot exceed MRP.');
    }

    const nextSizeSystem = input.sizeSystem ?? current.sizeSystem;
    const normalizedSizes = input.sizes
      ? this.normalizeAndValidateSizes(nextSizeSystem, input.sizes)
      : undefined;

    return this.repo.updateArticleWithSizes(id, {
      articleCode: nextArticleCode,
      name: input.name !== undefined ? input.name.trim() : current.name,
      brand: input.brand !== undefined ? input.brand.trim() : current.brand,
      category: input.category !== undefined ? input.category.trim() : current.category,
      gender: input.gender ?? current.gender,
      color: input.color !== undefined ? input.color.trim() : current.color,
      material:
        input.material !== undefined ? input.material?.trim() || null : current.material,
      description:
        input.description !== undefined
          ? input.description?.trim() || null
          : current.description,
      mrpPaise: nextMrp,
      sellingPricePaise: nextSellingPrice,
      costPricePaise:
        input.costPricePaise !== undefined
          ? input.costPricePaise
          : current.costPricePaise,
      sizeSystem: nextSizeSystem,
      imageKey: input.imageKey !== undefined ? input.imageKey : current.imageKey,
      imageUrl: input.imageUrl !== undefined ? input.imageUrl : current.imageUrl,
      isActive: input.isActive ?? current.isActive,
      sizes: normalizedSizes,
    });
  }

  async toggleArticleStatus(
    id: string,
    isActive: boolean,
  ): Promise<AdminFootwearArticle> {
    const updated = await this.repo.setArticleActiveStatus(id, isActive);
    if (!updated) {
      throw notFoundError('Footwear article not found.');
    }
    return updated;
  }

  /**
   * Read-only public catalog query returning active footwear articles and size stock availability.
   */
  async getPublicCatalog(filters: CatalogFilterParams): Promise<PublicCatalogResponse> {
    const { items, facets } = await this.repo.listPublicCatalog(filters);
    return {
      items,
      facets,
      total: items.length,
    };
  }

  private normalizeAndValidateSizes(
    sizeSystem: SizeSystem,
    sizes: CreateArticleInput['sizes'],
  ): Array<{
    sizeValue: string;
    displayLabel: string;
    sortOrder: number;
    stockQty: number;
  }> {
    if (sizes.length === 0) {
      throw validationError('At least one size variant is required.');
    }

    const seen = new Set<string>();
    const normalized: Array<{
      sizeValue: string;
      displayLabel: string;
      sortOrder: number;
      stockQty: number;
    }> = [];

    for (let idx = 0; idx < sizes.length; idx++) {
      const raw = sizes[idx];
      const sizeValue = raw.sizeValue.trim();
      if (!sizeValue) {
        throw validationError('Size value cannot be blank.');
      }

      const dedupeKey = sizeValue.toLowerCase();
      if (seen.has(dedupeKey)) {
        throw validationError(`Duplicate size "${sizeValue}" is not allowed on the same article.`);
      }
      seen.add(dedupeKey);

      normalized.push({
        sizeValue,
        displayLabel: formatDisplayLabel(sizeSystem, sizeValue, raw.displayLabel),
        sortOrder: Number.isInteger(raw.sortOrder) ? raw.sortOrder : idx,
        stockQty: raw.stockQty,
      });
    }

    return normalized;
  }
}
