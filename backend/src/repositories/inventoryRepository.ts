import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type {
  AdminFootwearArticle,
  AdminFootwearSize,
  CatalogFacets,
  CatalogFilterParams,
  GenderCategory,
  PublicCatalogArticle,
  PublicCatalogSize,
  SizeSystem,
} from '../../../shared/types';

interface ArticleRow {
  id: string;
  article_code: string;
  name: string;
  brand: string;
  category: string;
  gender: GenderCategory;
  color: string;
  material: string | null;
  description: string | null;
  mrp_paise: number;
  selling_price_paise: number;
  cost_price_paise: number | null;
  size_system: SizeSystem;
  image_key: string | null;
  image_url: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

interface PublicArticleRow {
  id: string;
  article_code: string;
  name: string;
  brand: string;
  category: string;
  gender: GenderCategory;
  color: string;
  material: string | null;
  description: string | null;
  mrp_paise: number;
  selling_price_paise: number;
  size_system: SizeSystem;
  image_url: string | null;
  updated_at: string;
}

interface SizeRow {
  id: string;
  article_id: string;
  size_value: string;
  display_label: string;
  size_label: string;
  sort_order: number;
  stock_qty: number;
  updated_at: string;
}

function mapPublicSize(row: SizeRow): PublicCatalogSize {
  return {
    id: row.id,
    sizeValue: row.size_value,
    displayLabel: row.display_label,
    sizeLabel: row.size_label,
    sortOrder: row.sort_order,
    stockQty: row.stock_qty,
    inStock: row.stock_qty > 0,
  };
}

function mapAdminSize(row: SizeRow): AdminFootwearSize {
  return {
    ...mapPublicSize(row),
    articleId: row.article_id,
    updatedAt: row.updated_at,
  };
}

function mapAdminArticle(row: ArticleRow, sizes: AdminFootwearSize[]): AdminFootwearArticle {
  const totalStockQty = sizes.reduce((sum, size) => sum + size.stockQty, 0);
  return {
    id: row.id,
    articleCode: row.article_code,
    name: row.name,
    brand: row.brand,
    category: row.category,
    gender: row.gender,
    color: row.color,
    material: row.material,
    description: row.description,
    mrpPaise: row.mrp_paise,
    sellingPricePaise: row.selling_price_paise,
    costPricePaise: row.cost_price_paise,
    sizeSystem: row.size_system,
    imageKey: row.image_key,
    imageUrl: row.image_url,
    isActive: row.is_active === 1,
    totalStockQty,
    sizes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPublicArticle(row: PublicArticleRow, sizes: PublicCatalogSize[]): PublicCatalogArticle {
  const totalStockQty = sizes.reduce((sum, size) => sum + size.stockQty, 0);
  return {
    id: row.id,
    articleCode: row.article_code,
    name: row.name,
    brand: row.brand,
    category: row.category,
    gender: row.gender,
    color: row.color,
    material: row.material,
    description: row.description,
    mrpPaise: row.mrp_paise,
    sellingPricePaise: row.selling_price_paise,
    sizeSystem: row.size_system,
    imageUrl: row.image_url,
    totalStockQty,
    sizes,
    updatedAt: row.updated_at,
  };
}

/**
 * Repository for footwear articles and size stock variants.
 * Uses strictly parameterized D1 `.bind()` queries and D1 batches for atomic writes.
 */
export class InventoryRepository {
  constructor(private readonly db: D1Database) {}

  async findByArticleCode(articleCode: string): Promise<{ id: string } | null> {
    const row = await this.db
      .prepare('SELECT id FROM footwear_articles WHERE article_code = ? LIMIT 1')
      .bind(articleCode)
      .first<{ id: string }>();
    return row ?? null;
  }

  async getAdminArticleById(id: string): Promise<AdminFootwearArticle | null> {
    const article = await this.db
      .prepare(
        `SELECT id, article_code, name, brand, category, gender, color, material,
                description, mrp_paise, selling_price_paise, cost_price_paise,
                size_system, image_key, image_url, is_active, created_at, updated_at
         FROM footwear_articles
         WHERE id = ?
         LIMIT 1`,
      )
      .bind(id)
      .first<ArticleRow>();

    if (!article) {
      return null;
    }

    const sizesResult = await this.db
      .prepare(
        `SELECT id, article_id, size_value, display_label, size_label,
                sort_order, stock_qty, updated_at
         FROM footwear_sizes
         WHERE article_id = ?
         ORDER BY sort_order ASC, size_value ASC`,
      )
      .bind(id)
      .all<SizeRow>();

    const sizes = (sizesResult.results ?? []).map(mapAdminSize);
    return mapAdminArticle(article, sizes);
  }

  async listAdminArticles(search?: string): Promise<AdminFootwearArticle[]> {
    const trimmedSearch = search?.trim();
    const params: unknown[] = [];
    let whereSql = '';

    if (trimmedSearch) {
      const likePattern = `%${trimmedSearch}%`;
      whereSql = `WHERE article_code LIKE ? OR name LIKE ? OR brand LIKE ? OR category LIKE ? OR color LIKE ?`;
      params.push(likePattern, likePattern, likePattern, likePattern, likePattern);
    }

    const articlesResult = await this.db
      .prepare(
        `SELECT id, article_code, name, brand, category, gender, color, material,
                description, mrp_paise, selling_price_paise, cost_price_paise,
                size_system, image_key, image_url, is_active, created_at, updated_at
         FROM footwear_articles
         ${whereSql}
         ORDER BY updated_at DESC, created_at DESC`,
      )
      .bind(...params)
      .all<ArticleRow>();

    const articles = articlesResult.results ?? [];
    if (articles.length === 0) {
      return [];
    }

    const sizesByArticle = await this.fetchSizesMapForArticles(
      articles.map((article) => article.id),
    );

    return articles.map((article) => {
      const rows = sizesByArticle.get(article.id) ?? [];
      return mapAdminArticle(article, rows.map(mapAdminSize));
    });
  }

  async createArticleWithSizes(input: {
    id: string;
    articleCode: string;
    name: string;
    brand: string;
    category: string;
    gender: GenderCategory;
    color: string;
    material: string | null;
    description: string | null;
    mrpPaise: number;
    sellingPricePaise: number;
    costPricePaise: number | null;
    sizeSystem: SizeSystem;
    imageKey: string | null;
    imageUrl: string | null;
    isActive: boolean;
    sizes: Array<{
      id: string;
      sizeValue: string;
      displayLabel: string;
      sortOrder: number;
      stockQty: number;
    }>;
  }): Promise<AdminFootwearArticle> {
    const nowIso = new Date().toISOString();
    const statements: D1PreparedStatement[] = [
      this.db
        .prepare(
          `INSERT INTO footwear_articles (
             id, article_code, name, brand, category, gender, color, material,
             description, mrp_paise, selling_price_paise, cost_price_paise,
             size_system, image_key, image_url, is_active, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          input.id,
          input.articleCode,
          input.name,
          input.brand,
          input.category,
          input.gender,
          input.color,
          input.material,
          input.description,
          input.mrpPaise,
          input.sellingPricePaise,
          input.costPricePaise,
          input.sizeSystem,
          input.imageKey,
          input.imageUrl,
          input.isActive ? 1 : 0,
          nowIso,
          nowIso,
        ),
    ];

    for (const size of input.sizes) {
      statements.push(
        this.db
          .prepare(
            `INSERT INTO footwear_sizes (
               id, article_id, size_value, display_label, size_label,
               sort_order, stock_qty, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            size.id,
            input.id,
            size.sizeValue,
            size.displayLabel,
            size.displayLabel,
            size.sortOrder,
            size.stockQty,
            nowIso,
          ),
      );
    }

    await this.db.batch(statements);

    const created = await this.getAdminArticleById(input.id);
    if (!created) {
      throw new Error('Created article could not be retrieved.');
    }
    return created;
  }

  async updateArticleWithSizes(
    id: string,
    input: {
      articleCode: string;
      name: string;
      brand: string;
      category: string;
      gender: GenderCategory;
      color: string;
      material: string | null;
      description: string | null;
      mrpPaise: number;
      sellingPricePaise: number;
      costPricePaise: number | null;
      sizeSystem: SizeSystem;
      imageKey: string | null;
      imageUrl: string | null;
      isActive: boolean;
      sizes?: Array<{
        sizeValue: string;
        displayLabel: string;
        sortOrder: number;
        stockQty: number;
      }>;
    },
  ): Promise<AdminFootwearArticle> {
    const nowIso = new Date().toISOString();
    const statements: D1PreparedStatement[] = [
      this.db
        .prepare(
          `UPDATE footwear_articles
           SET article_code = ?,
               name = ?,
               brand = ?,
               category = ?,
               gender = ?,
               color = ?,
               material = ?,
               description = ?,
               mrp_paise = ?,
               selling_price_paise = ?,
               cost_price_paise = ?,
               size_system = ?,
               image_key = ?,
               image_url = ?,
               is_active = ?,
               updated_at = ?
           WHERE id = ?`,
        )
        .bind(
          input.articleCode,
          input.name,
          input.brand,
          input.category,
          input.gender,
          input.color,
          input.material,
          input.description,
          input.mrpPaise,
          input.sellingPricePaise,
          input.costPricePaise,
          input.sizeSystem,
          input.imageKey,
          input.imageUrl,
          input.isActive ? 1 : 0,
          nowIso,
          id,
        ),
    ];

    if (input.sizes) {
      const existingSizesResult = await this.db
        .prepare(
          `SELECT s.id, s.size_value,
                  EXISTS(SELECT 1 FROM invoice_items ii WHERE ii.size_id = s.id) AS is_referenced
           FROM footwear_sizes s
           WHERE s.article_id = ?`,
        )
        .bind(id)
        .all<{ id: string; size_value: string; is_referenced: number }>();

      const existingByValue = new Map<
        string,
        { id: string; isReferenced: boolean }
      >();
      for (const row of existingSizesResult.results ?? []) {
        existingByValue.set(row.size_value, {
          id: row.id,
          isReferenced: row.is_referenced === 1,
        });
      }

      const incomingValues = new Set(input.sizes.map((s) => s.sizeValue));

      // Upsert incoming size variants while preserving existing size IDs
      for (const size of input.sizes) {
        const existing = existingByValue.get(size.sizeValue);
        if (existing) {
          statements.push(
            this.db
              .prepare(
                `UPDATE footwear_sizes
                 SET display_label = ?,
                     size_label = ?,
                     sort_order = ?,
                     stock_qty = ?,
                     updated_at = ?
                 WHERE id = ?`,
              )
              .bind(
                size.displayLabel,
                size.displayLabel,
                size.sortOrder,
                size.stockQty,
                nowIso,
                existing.id,
              ),
          );
        } else {
          statements.push(
            this.db
              .prepare(
                `INSERT INTO footwear_sizes (
                   id, article_id, size_value, display_label, size_label,
                   sort_order, stock_qty, updated_at
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .bind(
                crypto.randomUUID(),
                id,
                size.sizeValue,
                size.displayLabel,
                size.displayLabel,
                size.sortOrder,
                size.stockQty,
                nowIso,
              ),
          );
        }
      }

      // Remove unreferenced omitted sizes; zero out referenced ones to protect invoice history
      for (const [sizeValue, meta] of existingByValue.entries()) {
        if (!incomingValues.has(sizeValue)) {
          if (meta.isReferenced) {
            statements.push(
              this.db
                .prepare(
                  `UPDATE footwear_sizes
                   SET stock_qty = 0, updated_at = ?
                   WHERE id = ?`,
                )
                .bind(nowIso, meta.id),
            );
          } else {
            statements.push(
              this.db
                .prepare('DELETE FROM footwear_sizes WHERE id = ?')
                .bind(meta.id),
            );
          }
        }
      }
    }

    await this.db.batch(statements);

    const updated = await this.getAdminArticleById(id);
    if (!updated) {
      throw new Error('Updated article could not be retrieved.');
    }
    return updated;
  }

  async setArticleActiveStatus(id: string, isActive: boolean): Promise<AdminFootwearArticle | null> {
    const nowIso = new Date().toISOString();
    await this.db
      .prepare(
        `UPDATE footwear_articles
         SET is_active = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(isActive ? 1 : 0, nowIso, id)
      .run();

    return this.getAdminArticleById(id);
  }

  async listPublicCatalog(filters: CatalogFilterParams): Promise<{
    items: PublicCatalogArticle[];
    facets: CatalogFacets;
  }> {
    const conditions: string[] = ['a.is_active = 1'];
    const params: unknown[] = [];

    if (filters.search?.trim()) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(
        '(a.article_code LIKE ? OR a.name LIKE ? OR a.brand LIKE ? OR a.color LIKE ?)',
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    if (filters.category?.trim()) {
      conditions.push('a.category = ?');
      params.push(filters.category.trim());
    }

    if (filters.brand?.trim()) {
      conditions.push('a.brand = ?');
      params.push(filters.brand.trim());
    }

    if (filters.gender) {
      conditions.push('a.gender = ?');
      params.push(filters.gender);
    }

    if (filters.sizeSystem) {
      conditions.push('a.size_system = ?');
      params.push(filters.sizeSystem);
    }

    if (filters.minPricePaise !== undefined) {
      conditions.push('a.selling_price_paise >= ?');
      params.push(filters.minPricePaise);
    }

    if (filters.maxPricePaise !== undefined) {
      conditions.push('a.selling_price_paise <= ?');
      params.push(filters.maxPricePaise);
    }

    const sizeFilterValue = filters.sizeValue?.trim() || filters.sizeLabel?.trim();
    if (sizeFilterValue) {
      conditions.push(
        `EXISTS (
           SELECT 1 FROM footwear_sizes fs
           WHERE fs.article_id = a.id
             AND (fs.size_value = ? OR fs.display_label = ?)
             AND fs.stock_qty > 0
         )`,
      );
      params.push(sizeFilterValue, sizeFilterValue);
    } else if (filters.inStockOnly) {
      conditions.push(
        `EXISTS (
           SELECT 1 FROM footwear_sizes fs
           WHERE fs.article_id = a.id AND fs.stock_qty > 0
         )`,
      );
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    // Explicitly exclude cost_price_paise in public SELECT
    const articlesResult = await this.db
      .prepare(
        `SELECT a.id, a.article_code, a.name, a.brand, a.category, a.gender,
                a.color, a.material, a.description, a.mrp_paise,
                a.selling_price_paise, a.size_system, a.image_url, a.updated_at
         FROM footwear_articles a
         ${whereClause}
         ORDER BY a.updated_at DESC, a.name ASC`,
      )
      .bind(...params)
      .all<PublicArticleRow>();

    const articleRows = articlesResult.results ?? [];
    const sizesMap =
      articleRows.length > 0
        ? await this.fetchSizesMapForArticles(articleRows.map((a) => a.id))
        : new Map<string, SizeRow[]>();

    const items = articleRows.map((row) => {
      const sizeRows = sizesMap.get(row.id) ?? [];
      return mapPublicArticle(row, sizeRows.map(mapPublicSize));
    });

    const facets = await this.fetchPublicCatalogFacets();
    return { items, facets };
  }

  private async fetchPublicCatalogFacets(): Promise<CatalogFacets> {
    const [categoriesRes, brandsRes, systemsRes, sizesRes] = await this.db.batch([
      this.db.prepare(
        `SELECT DISTINCT category FROM footwear_articles
         WHERE is_active = 1 ORDER BY category ASC`,
      ),
      this.db.prepare(
        `SELECT DISTINCT brand FROM footwear_articles
         WHERE is_active = 1 ORDER BY brand ASC`,
      ),
      this.db.prepare(
        `SELECT DISTINCT size_system FROM footwear_articles
         WHERE is_active = 1 ORDER BY size_system ASC`,
      ),
      this.db.prepare(
        `SELECT DISTINCT s.size_value
         FROM footwear_sizes s
         INNER JOIN footwear_articles a ON a.id = s.article_id
         WHERE a.is_active = 1
         ORDER BY CAST(s.size_value AS INTEGER) ASC, s.size_value ASC`,
      ),
    ]);

    return {
      categories: ((categoriesRes.results ?? []) as Array<{ category: string }>).map(
        (r) => r.category,
      ),
      brands: ((brandsRes.results ?? []) as Array<{ brand: string }>).map((r) => r.brand),
      sizeSystems: (
        (systemsRes.results ?? []) as Array<{ size_system: SizeSystem }>
      ).map((r) => r.size_system),
      sizeValues: ((sizesRes.results ?? []) as Array<{ size_value: string }>).map(
        (r) => r.size_value,
      ),
    };
  }

  private async fetchSizesMapForArticles(
    articleIds: string[],
  ): Promise<Map<string, SizeRow[]>> {
    const map = new Map<string, SizeRow[]>();
    if (articleIds.length === 0) {
      return map;
    }

    // Chunk IN (...) clauses to stay well within SQLite bind parameter limits
    const chunkSize = 80;
    for (let i = 0; i < articleIds.length; i += chunkSize) {
      const chunk = articleIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(', ');
      const result = await this.db
        .prepare(
          `SELECT id, article_id, size_value, display_label, size_label,
                  sort_order, stock_qty, updated_at
           FROM footwear_sizes
           WHERE article_id IN (${placeholders})
           ORDER BY sort_order ASC, size_value ASC`,
        )
        .bind(...chunk)
        .all<SizeRow>();

      for (const row of result.results ?? []) {
        const list = map.get(row.article_id);
        if (list) {
          list.push(row);
        } else {
          map.set(row.article_id, [row]);
        }
      }
    }

    return map;
  }
}
