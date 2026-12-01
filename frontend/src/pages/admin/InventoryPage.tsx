import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_UPLOAD_BYTES,
  SIZE_PRESETS,
  type AdminFootwearArticle,
  type AllowedImageMimeType,
  type GenderCategory,
  type SizePresetKey,
  type SizeSystem,
} from '../../../../shared/types';
import { FootwearImage } from '../../components/common/FootwearImage';
import {
  useAdminArticles,
  useCreateArticleMutation,
  useToggleArticleStatusMutation,
  useUpdateArticleMutation,
  useUploadFootwearImageMutation,
} from '../../hooks/useInventory';
import { ApiClientError } from '../../services/api/client';
import {
  formatInr,
  paiseToRupeesInput,
  rupeesToPaise,
} from '../../utils/currency';

interface EditableSizeRow {
  localId: string;
  sizeValue: string;
  displayLabel: string;
  stockQty: string;
}

interface ArticleFormState {
  articleCode: string;
  name: string;
  brand: string;
  category: string;
  gender: GenderCategory;
  color: string;
  material: string;
  description: string;
  mrpRupees: string;
  sellingPriceRupees: string;
  costPriceRupees: string;
  sizeSystem: SizeSystem;
  imageKey: string | null;
  imageUrl: string | null;
  isActive: boolean;
  sizes: EditableSizeRow[];
}

const DEFAULT_CATEGORIES = [
  'Sneakers',
  'Formal',
  'Loafers',
  'Sandals',
  'Boots',
  'Sports',
  'Casual',
  'Ethnic',
];

function createEmptyForm(): ArticleFormState {
  return {
    articleCode: '',
    name: '',
    brand: '',
    category: 'Sneakers',
    gender: 'UNISEX',
    color: '',
    material: '',
    description: '',
    mrpRupees: '',
    sellingPriceRupees: '',
    costPriceRupees: '',
    sizeSystem: 'IND',
    imageKey: null,
    imageUrl: null,
    isActive: true,
    sizes: SIZE_PRESETS.IND_6_10.sizes.map((val) => ({
      localId: crypto.randomUUID(),
      sizeValue: val,
      displayLabel: `IND ${val}`,
      stockQty: '0',
    })),
  };
}

function formFromArticle(article: AdminFootwearArticle): ArticleFormState {
  return {
    articleCode: article.articleCode,
    name: article.name,
    brand: article.brand,
    category: article.category,
    gender: article.gender,
    color: article.color,
    material: article.material ?? '',
    description: article.description ?? '',
    mrpRupees: paiseToRupeesInput(article.mrpPaise),
    sellingPriceRupees: paiseToRupeesInput(article.sellingPricePaise),
    costPriceRupees: paiseToRupeesInput(article.costPricePaise),
    sizeSystem: article.sizeSystem,
    imageKey: article.imageKey,
    imageUrl: article.imageUrl,
    isActive: article.isActive,
    sizes: article.sizes.map((s) => ({
      localId: s.id,
      sizeValue: s.sizeValue,
      displayLabel: s.displayLabel,
      stockQty: String(s.stockQty),
    })),
  };
}

export function InventoryPage() {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [editingArticleId, setEditingArticleId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [form, setForm] = useState<ArticleFormState>(() => createEmptyForm());
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  const { data, isLoading, isError, error, refetch } = useAdminArticles(debouncedSearch);
  const createMutation = useCreateArticleMutation();
  const updateMutation = useUpdateArticleMutation();
  const toggleStatusMutation = useToggleArticleStatusMutation();
  const uploadMutation = useUploadFootwearImageMutation();

  const articles = data?.items ?? [];

  const summary = useMemo(() => {
    let activeCount = 0;
    let totalPairs = 0;
    let outOfStockVariants = 0;

    for (const article of articles) {
      if (article.isActive) activeCount += 1;
      totalPairs += article.totalStockQty;
      for (const size of article.sizes) {
        if (size.stockQty === 0) outOfStockVariants += 1;
      }
    }

    return {
      totalArticles: articles.length,
      activeCount,
      totalPairs,
      outOfStockVariants,
    };
  }, [articles]);

  const openCreateForm = () => {
    setEditingArticleId(null);
    setForm(createEmptyForm());
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setLocalPreviewUrl(null);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditForm = (article: AdminFootwearArticle) => {
    setEditingArticleId(article.id);
    setForm(formFromArticle(article));
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setLocalPreviewUrl(null);
    setFormError(null);
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingArticleId(null);
    setFormError(null);
  };

  const applyPreset = (presetKey: Exclude<SizePresetKey, 'CUSTOM'>) => {
    const preset = SIZE_PRESETS[presetKey];
    setForm((prev) => {
      const existingQtyByVal = new Map<string, string>();
      for (const row of prev.sizes) {
        existingQtyByVal.set(row.sizeValue.trim(), row.stockQty);
      }

      return {
        ...prev,
        sizeSystem: preset.sizeSystem,
        sizes: preset.sizes.map((val) => ({
          localId: crypto.randomUUID(),
          sizeValue: val,
          displayLabel: `${preset.sizeSystem} ${val}`,
          stockQty: existingQtyByVal.get(val) ?? '0',
        })),
      };
    });
  };

  const addCustomSizeRow = () => {
    setForm((prev) => ({
      ...prev,
      sizes: [
        ...prev.sizes,
        {
          localId: crypto.randomUUID(),
          sizeValue: '',
          displayLabel: '',
          stockQty: '0',
        },
      ],
    }));
  };

  const updateSizeRow = (
    localId: string,
    field: 'sizeValue' | 'displayLabel' | 'stockQty',
    value: string,
  ) => {
    setForm((prev) => ({
      ...prev,
      sizes: prev.sizes.map((row) => {
        if (row.localId !== localId) return row;
        if (field === 'sizeValue') {
          const autoLabel =
            prev.sizeSystem === 'CUSTOM'
              ? value
              : value.trim()
                ? `${prev.sizeSystem} ${value.trim()}`
                : '';
          const shouldSyncLabel =
            row.displayLabel === '' ||
            row.displayLabel === `${prev.sizeSystem} ${row.sizeValue.trim()}` ||
            row.displayLabel === row.sizeValue;
          return {
            ...row,
            sizeValue: value,
            displayLabel: shouldSyncLabel ? autoLabel : row.displayLabel,
          };
        }
        return { ...row, [field]: value };
      }),
    }));
  };

  const removeSizeRow = (localId: string) => {
    setForm((prev) => ({
      ...prev,
      sizes: prev.sizes.filter((row) => row.localId !== localId),
    }));
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setFormError(null);

    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as AllowedImageMimeType)) {
      setFormError('Unsupported image format. Please choose a JPEG, PNG, or WebP file.');
      return;
    }

    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      setFormError('Image exceeds the 5 MB limit. Please compress or choose a smaller file.');
      return;
    }

    const preview = URL.createObjectURL(file);
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setLocalPreviewUrl(preview);

    try {
      const uploaded = await uploadMutation.mutateAsync(file);
      setForm((prev) => ({
        ...prev,
        imageKey: uploaded.imageKey,
        imageUrl: uploaded.imageUrl,
      }));
    } catch (err) {
      setFormError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to upload image to Cloudflare R2.',
      );
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFeedbackBanner(null);

    const mrpPaise = rupeesToPaise(form.mrpRupees);
    const sellingPricePaise = rupeesToPaise(form.sellingPriceRupees);
    const costPricePaise = form.costPriceRupees.trim()
      ? rupeesToPaise(form.costPriceRupees)
      : null;

    if (!form.articleCode.trim() || !form.name.trim() || !form.brand.trim() || !form.color.trim()) {
      setFormError('Article code, name, brand, and color are required.');
      return;
    }

    if (mrpPaise <= 0 || sellingPricePaise <= 0) {
      setFormError('MRP and Selling Price must be greater than zero.');
      return;
    }

    if (sellingPricePaise > mrpPaise) {
      setFormError('Selling price cannot exceed MRP.');
      return;
    }

    if (form.sizes.length === 0) {
      setFormError('Add at least one size variant.');
      return;
    }

    const parsedSizes = [];
    const seenValues = new Set<string>();
    for (let i = 0; i < form.sizes.length; i++) {
      const row = form.sizes[i];
      const sizeValue = row.sizeValue.trim();
      const displayLabel =
        row.displayLabel.trim() ||
        (form.sizeSystem === 'CUSTOM' ? sizeValue : `${form.sizeSystem} ${sizeValue}`);
      const stockQty = Number(row.stockQty);

      if (!sizeValue) {
        setFormError(`Size row ${i + 1} is missing a size value.`);
        return;
      }
      if (seenValues.has(sizeValue.toLowerCase())) {
        setFormError(`Duplicate size "${sizeValue}" detected. Each size must be unique.`);
        return;
      }
      if (!Number.isInteger(stockQty) || stockQty < 0) {
        setFormError(`Stock quantity for size "${displayLabel}" must be a whole number >= 0.`);
        return;
      }

      seenValues.add(sizeValue.toLowerCase());
      parsedSizes.push({
        sizeValue,
        displayLabel,
        sortOrder: i,
        stockQty,
      });
    }

    const payload = {
      articleCode: form.articleCode.trim().toUpperCase(),
      name: form.name.trim(),
      brand: form.brand.trim(),
      category: form.category.trim(),
      gender: form.gender,
      color: form.color.trim(),
      material: form.material.trim() || null,
      description: form.description.trim() || null,
      mrpPaise,
      sellingPricePaise,
      costPricePaise,
      sizeSystem: form.sizeSystem,
      imageKey: form.imageKey,
      imageUrl: form.imageUrl,
      isActive: form.isActive,
      sizes: parsedSizes,
    };

    try {
      if (editingArticleId) {
        const updated = await updateMutation.mutateAsync({
          id: editingArticleId,
          input: payload,
        });
        setFeedbackBanner(`Updated ${updated.articleCode} (${updated.name}).`);
      } else {
        const created = await createMutation.mutateAsync(payload);
        setFeedbackBanner(`Added ${created.articleCode} (${created.name}) to inventory.`);
      }
      closeForm();
    } catch (err) {
      setFormError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to save footwear article.',
      );
    }
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const activePreviewUrl = localPreviewUrl || form.imageUrl;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Footwear Inventory
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage articles, R2 product photography, and real-time size stock quantities.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add Footwear Article</span>
        </button>
      </div>

      {/* Single-elevation KPI summary strip */}
      <dl className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Total Articles</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.totalArticles}
          </dd>
        </div>
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Live in Catalog</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.activeCount}
          </dd>
        </div>
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Pairs in Stock</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.totalPairs}
          </dd>
        </div>
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Zero-Stock Sizes</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {summary.outOfStockVariants}
          </dd>
        </div>
      </dl>

      {feedbackBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{feedbackBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            aria-label="Dismiss notification"
            className="p-1 text-emerald-700 hover:text-emerald-950"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className={`grid grid-cols-1 gap-6 ${isFormOpen ? 'xl:grid-cols-12' : ''}`}>
        {/* Inventory Table */}
        <section className={isFormOpen ? 'xl:col-span-7' : 'col-span-1'}>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search by article code, name, brand, or color..."
                  aria-label="Search inventory articles"
                  className="w-full min-h-[40px] pl-10 pr-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-900"
                />
              </div>
              <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                {articles.length} {articles.length === 1 ? 'article' : 'articles'}
              </span>
            </div>

            {isLoading ? (
              <div className="p-6 space-y-3" aria-busy="true">
                {[1, 2, 3, 4].map((row) => (
                  <div
                    key={row}
                    className="h-14 bg-slate-100 rounded-lg animate-pulse"
                  />
                ))}
              </div>
            ) : isError ? (
              <div className="p-8 text-center">
                <AlertCircle className="w-6 h-6 text-red-600 mx-auto" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-slate-900">
                  Failed to load inventory
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {error instanceof Error ? error.message : 'Please try again.'}
                </p>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  Retry
                </button>
              </div>
            ) : articles.length === 0 ? (
              <div className="p-12 text-center">
                <p className="text-sm font-semibold text-slate-900">
                  No footwear articles found
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  {debouncedSearch
                    ? 'Try clearing your search filter or add a new article.'
                    : 'Add your first footwear article to populate the inventory and customer catalog.'}
                </p>
                {!debouncedSearch && (
                  <button
                    type="button"
                    onClick={openCreateForm}
                    className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Add First Article</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Article</th>
                      <th className="py-3 px-4">Price</th>
                      <th className="py-3 px-4">Sizes &amp; Stock</th>
                      <th className="py-3 px-4 text-right">Pairs</th>
                      <th className="py-3 px-4">Catalog</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {articles.map((article) => (
                      <tr key={article.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3 min-w-[220px]">
                            <div className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 shrink-0">
                              <FootwearImage
                                src={article.imageUrl}
                                alt={article.name}
                                compact
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate">
                                {article.name}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                <span className="font-mono text-slate-700">
                                  {article.articleCode}
                                </span>
                                {' · '}
                                {article.brand}
                                {' · '}
                                {article.category}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap tabular-nums">
                          <p className="font-semibold text-slate-900">
                            {formatInr(article.sellingPricePaise)}
                          </p>
                          {article.mrpPaise > article.sellingPricePaise && (
                            <p className="text-xs text-slate-400 line-through">
                              {formatInr(article.mrpPaise)}
                            </p>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap gap-1.5 max-w-xs">
                            {article.sizes.map((size) => (
                              <span
                                key={size.id}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono tabular-nums border ${
                                  size.stockQty > 0
                                    ? 'bg-white border-slate-300 text-slate-800'
                                    : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
                                }`}
                              >
                                {size.displayLabel}: {size.stockQty}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {article.totalStockQty}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              toggleStatusMutation.mutate({
                                id: article.id,
                                isActive: !article.isActive,
                              })
                            }
                            disabled={toggleStatusMutation.isPending}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                              article.isActive
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                                : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {article.isActive ? (
                              <>
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Visible</span>
                              </>
                            ) : (
                              <>
                                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Hidden</span>
                              </>
                            )}
                          </button>
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditForm(article)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* Add / Edit Article Panel */}
        {isFormOpen && (
          <section className="xl:col-span-5">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    {editingArticleId ? 'Edit Footwear Article' : 'New Footwear Article'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Upload photo to R2 and configure dynamic size stock.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeForm}
                  aria-label="Close article editor"
                  className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-5 space-y-5">
                {/* R2 Image Upload */}
                <div>
                  <span className="block text-xs font-medium text-slate-700 mb-2">
                    Footwear Photo (JPEG, PNG, WebP · Max 5 MB)
                  </span>
                  <div className="flex items-center gap-4">
                    <div className="w-24 h-24 rounded-lg border border-slate-200 overflow-hidden shrink-0">
                      <FootwearImage
                        src={activePreviewUrl}
                        alt={form.name || 'Footwear preview'}
                        compact
                      />
                    </div>
                    <div className="flex-1 space-y-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleFileChange}
                        className="sr-only"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={uploadMutation.isPending}
                          className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-60 transition-colors"
                        >
                          <ImagePlus className="w-4 h-4" aria-hidden="true" />
                          <span>
                            {uploadMutation.isPending
                              ? 'Uploading to R2...'
                              : activePreviewUrl
                                ? 'Replace Photo'
                                : 'Upload Photo'}
                          </span>
                        </button>
                        {activePreviewUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
                              setLocalPreviewUrl(null);
                              setForm((prev) => ({
                                ...prev,
                                imageKey: null,
                                imageUrl: null,
                              }));
                            }}
                            className="min-h-[40px] px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      {form.imageKey && (
                        <p className="text-xs font-mono text-slate-500 truncate">
                          R2 Key: {form.imageKey}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Core Article Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="art-code" className="block text-xs font-medium text-slate-700">
                      Article Code (SKU)
                    </label>
                    <input
                      id="art-code"
                      type="text"
                      required
                      value={form.articleCode}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, articleCode: e.target.value.toUpperCase() }))
                      }
                      placeholder="SC-SNK-101"
                      className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>

                  <div>
                    <label htmlFor="art-brand" className="block text-xs font-medium text-slate-700">
                      Brand
                    </label>
                    <input
                      id="art-brand"
                      type="text"
                      required
                      value={form.brand}
                      onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))}
                      placeholder="Clarks, Nike, Woodland..."
                      className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="art-name" className="block text-xs font-medium text-slate-700">
                      Footwear Name / Model
                    </label>
                    <input
                      id="art-name"
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                      placeholder="Derby Handcrafted Oxford"
                      className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>

                  <div>
                    <label htmlFor="art-category" className="block text-xs font-medium text-slate-700">
                      Category
                    </label>
                    <select
                      id="art-category"
                      value={form.category}
                      onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                      className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    >
                      {DEFAULT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="art-gender" className="block text-xs font-medium text-slate-700">
                      Department
                    </label>
                    <select
                      id="art-gender"
                      value={form.gender}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, gender: e.target.value as GenderCategory }))
                      }
                      className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    >
                      <option value="UNISEX">Unisex</option>
                      <option value="MEN">Men</option>
                      <option value="WOMEN">Women</option>
                      <option value="KIDS">Kids</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="art-color" className="block text-xs font-medium text-slate-700">
                      Color
                    </label>
                    <input
                      id="art-color"
                      type="text"
                      required
                      value={form.color}
                      onChange={(e) => setForm((p) => ({ ...p, color: e.target.value }))}
                      placeholder="Tan Brown"
                      className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>

                  <div>
                    <label htmlFor="art-material" className="block text-xs font-medium text-slate-700">
                      Material (Optional)
                    </label>
                    <input
                      id="art-material"
                      type="text"
                      value={form.material}
                      onChange={(e) => setForm((p) => ({ ...p, material: e.target.value }))}
                      placeholder="Full-Grain Leather"
                      className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>
                </div>

                {/* Pricing in INR */}
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="art-mrp" className="block text-xs font-medium text-slate-700">
                      MRP (₹)
                    </label>
                    <input
                      id="art-mrp"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={form.mrpRupees}
                      onChange={(e) => setForm((p) => ({ ...p, mrpRupees: e.target.value }))}
                      className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="art-sell" className="block text-xs font-medium text-slate-700">
                      Selling (₹)
                    </label>
                    <input
                      id="art-sell"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={form.sellingPriceRupees}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, sellingPriceRupees: e.target.value }))
                      }
                      className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="art-cost" className="block text-xs font-medium text-slate-700">
                      Cost (₹)
                    </label>
                    <input
                      id="art-cost"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.costPriceRupees}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, costPriceRupees: e.target.value }))
                      }
                      placeholder="Private"
                      className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>
                </div>

                {/* Dynamic Sizing & One-Click Presets */}
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="art-size-system"
                      className="text-xs font-semibold text-slate-800"
                    >
                      Size System &amp; Stock Matrix
                    </label>
                    <select
                      id="art-size-system"
                      value={form.sizeSystem}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          sizeSystem: e.target.value as SizeSystem,
                        }))
                      }
                      className="px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    >
                      <option value="IND">IND</option>
                      <option value="UK">UK</option>
                      <option value="EU">EU</option>
                      <option value="US">US</option>
                      <option value="CUSTOM">CUSTOM</option>
                    </select>
                  </div>

                  {/* One-Click Preset Buttons */}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyPreset('IND_6_10')}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                    >
                      IND 6–10
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset('IND_6_12')}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                    >
                      IND 6–12
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset('UK_6_10')}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                    >
                      UK 6–10
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset('UK_6_12')}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                    >
                      UK 6–12
                    </button>
                    <button
                      type="button"
                      onClick={addCustomSizeRow}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Custom Size</span>
                    </button>
                  </div>

                  {/* Size Rows */}
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {form.sizes.map((row, idx) => (
                      <div
                        key={row.localId}
                        className="grid grid-cols-12 gap-2 items-center"
                      >
                        <div className="col-span-3">
                          <input
                            type="text"
                            value={row.sizeValue}
                            onChange={(e) =>
                              updateSizeRow(row.localId, 'sizeValue', e.target.value)
                            }
                            placeholder="Size (e.g. 8)"
                            aria-label={`Size value row ${idx + 1}`}
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-mono text-slate-900 border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                          />
                        </div>
                        <div className="col-span-5">
                          <input
                            type="text"
                            value={row.displayLabel}
                            onChange={(e) =>
                              updateSizeRow(row.localId, 'displayLabel', e.target.value)
                            }
                            placeholder="Label (e.g. UK 8)"
                            aria-label={`Display label row ${idx + 1}`}
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs text-slate-900 border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                          />
                        </div>
                        <div className="col-span-3">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={row.stockQty}
                            onChange={(e) =>
                              updateSizeRow(row.localId, 'stockQty', e.target.value)
                            }
                            aria-label={`Stock quantity row ${idx + 1}`}
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                          />
                        </div>
                        <div className="col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeSizeRow(row.localId)}
                            disabled={form.sizes.length <= 1}
                            aria-label={`Remove size row ${idx + 1}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-sm text-slate-700 pt-1">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                  />
                  <span>Visible in Public Customer Catalog</span>
                </label>

                <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={closeForm}
                    className="min-h-[42px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || uploadMutation.isPending}
                    className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    {isSaving
                      ? 'Saving...'
                      : editingArticleId
                        ? 'Save Changes'
                        : 'Create Article'}
                  </button>
                </div>
              </form>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
