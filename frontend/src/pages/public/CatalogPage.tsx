import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, RotateCcw, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import type {
  CatalogFilterParams,
  GenderCategory,
  SizeSystem,
} from '../../../../shared/types';
import { FootwearImage } from '../../components/common/FootwearImage';
import { usePublicCatalog } from '../../hooks/useInventory';
import { formatInr } from '../../utils/currency';

const GENDER_NAV_ITEMS: Array<{ label: string; value?: GenderCategory }> = [
  { label: 'All Footwear', value: undefined },
  { label: 'Men', value: 'MEN' },
  { label: 'Women', value: 'WOMEN' },
  { label: 'Kids', value: 'KIDS' },
];

const SIZE_SYSTEM_TABS: Array<{ label: string; value?: SizeSystem }> = [
  { label: 'All Systems', value: undefined },
  { label: 'IND', value: 'IND' },
  { label: 'UK', value: 'UK' },
  { label: 'EU', value: 'EU' },
  { label: 'Custom', value: 'CUSTOM' },
];

/**
 * Public Read-Only Customer Catalog.
 * Displays live shop footwear articles, pricing, and real-time size stock.
 * Customer interactions strictly filter/inspect availability and NEVER mutate stock.
 */
export function CatalogPage() {
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [gender, setGender] = useState<GenderCategory | undefined>(undefined);
  const [category, setCategory] = useState<string>('');
  const [brand, setBrand] = useState<string>('');
  const [sizeSystem, setSizeSystem] = useState<SizeSystem | undefined>(undefined);
  const [selectedSizeValue, setSelectedSizeValue] = useState<string>('');
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchText.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const filters: CatalogFilterParams = useMemo(
    () => ({
      search: debouncedSearch || undefined,
      gender,
      category: category || undefined,
      brand: brand || undefined,
      sizeSystem,
      sizeValue: selectedSizeValue || undefined,
      inStockOnly: inStockOnly || undefined,
    }),
    [debouncedSearch, gender, category, brand, sizeSystem, selectedSizeValue, inStockOnly],
  );

  const { data, isLoading, isError, error, refetch } = usePublicCatalog(filters);
  const items = data?.items ?? [];
  const facets = data?.facets;

  const hasActiveFilters = Boolean(
    debouncedSearch ||
      gender ||
      category ||
      brand ||
      sizeSystem ||
      selectedSizeValue ||
      inStockOnly,
  );

  const resetFilters = () => {
    setSearchText('');
    setDebouncedSearch('');
    setGender(undefined);
    setCategory('');
    setBrand('');
    setSizeSystem(undefined);
    setSelectedSizeValue('');
    setInStockOnly(false);
  };

  const quickSizeValues =
    facets && facets.sizeValues.length > 0
      ? facets.sizeValues
      : ['6', '7', '8', '9', '10', '11', '12'];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Three-Zone Top Bar Contract */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <Link
            to="/"
            onClick={resetFilters}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            SoleCraft Retail
          </Link>

          <nav
            aria-label="Department filter"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {GENDER_NAV_ITEMS.map((item) => {
              const active = gender === item.value;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setGender(item.value)}
                  className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 border-b-2 ${
                    active
                      ? 'text-slate-900 border-slate-900 font-semibold'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <Link
              to="/admin/login"
              className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Owner Portal
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 sm:py-10 space-y-8">
        {/* Storefront Editorial Header */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-slate-200 pb-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              In-Store Footwear Showcase
            </p>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
              Browse live sizes and availability in store.
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Filter by category, brand, sizing standard, or exact shoe size to check pairs currently on our shelves.
            </p>
          </div>

          <div className="text-sm text-slate-600 tabular-nums shrink-0">
            <span className="font-mono font-semibold text-slate-900">{items.length}</span>{' '}
            {items.length === 1 ? 'style shown' : 'styles shown'}
          </div>
        </section>

        {/* Filter Toolbar */}
        <section
          aria-label="Catalog filters"
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-5 relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search model, brand, color, or article code..."
                aria-label="Search footwear catalog"
                className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-900"
              />
            </div>

            <div className="lg:col-span-3">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Filter by category"
                className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              >
                <option value="">All Categories</option>
                {(facets?.categories ?? []).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                aria-label="Filter by brand"
                className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              >
                <option value="">All Brands</option>
                {(facets?.brands ?? []).map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2 flex items-center">
              <button
                type="button"
                onClick={() => setInStockOnly((prev) => !prev)}
                aria-pressed={inStockOnly}
                className={`w-full min-h-[42px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  inStockOnly
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {inStockOnly ? 'In Stock Only' : 'All Availability'}
              </button>
            </div>
          </div>

          {/* Mobile Department Switcher */}
          <div className="flex md:hidden items-center gap-1.5 overflow-x-auto pb-1">
            {GENDER_NAV_ITEMS.map((item) => {
              const active = gender === item.value;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setGender(item.value)}
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Size System & Specific Size Filter Row */}
          <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-medium text-slate-500">Size System:</span>
              <div
                role="group"
                aria-label="Size system filter"
                className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                {SIZE_SYSTEM_TABS.map((tab) => {
                  const active = sizeSystem === tab.value;
                  return (
                    <button
                      key={tab.label}
                      type="button"
                      onClick={() => setSizeSystem(tab.value)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Size Available:</span>
              <button
                type="button"
                onClick={() => setSelectedSizeValue('')}
                className={`min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  selectedSizeValue === ''
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Any
              </button>
              {quickSizeValues.map((val) => {
                const active = selectedSizeValue === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setSelectedSizeValue(active ? '' : val)}
                    className={`min-h-[34px] min-w-[36px] px-2.5 py-1 text-xs font-mono font-medium rounded-md border tabular-nums transition-colors ${
                      active
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-300 text-slate-800 hover:border-slate-500'
                    }`}
                  >
                    {sizeSystem && sizeSystem !== 'CUSTOM' ? `${sizeSystem} ${val}` : val}
                  </button>
                );
              })}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Catalog Grid */}
        {isLoading ? (
          <section
            aria-busy="true"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="aspect-[4/3] bg-slate-100 animate-pulse" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-32 bg-slate-100 rounded animate-pulse" />
                  <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
                  <div className="h-4 w-24 bg-slate-100 rounded animate-pulse" />
                </div>
              </div>
            ))}
          </section>
        ) : isError ? (
          <section className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <AlertCircle className="w-6 h-6 text-red-600 mx-auto" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-semibold text-slate-900">
              Unable to load footwear catalog
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {error instanceof Error ? error.message : 'Please check your connection and retry.'}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-5 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              Retry
            </button>
          </section>
        ) : items.length === 0 ? (
          <section className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              No matching footwear found
            </h2>
            <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
              {hasActiveFilters
                ? 'No articles match your selected size or filter criteria. Try resetting filters to view all in-store styles.'
                : 'No footwear articles are currently listed in the catalog.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-5 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                Clear All Filters
              </button>
            )}
          </section>
        ) : (
          <section
            aria-label="Footwear articles"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {items.map((article) => {
              const hasDiscount = article.mrpPaise > article.sellingPricePaise;
              const outOfStockAll = article.totalStockQty === 0;

              return (
                <article
                  key={article.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="aspect-[4/3] bg-slate-100 border-b border-slate-200 overflow-hidden">
                    <FootwearImage
                      src={article.imageUrl}
                      alt={`${article.brand} ${article.name}`}
                    />
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">{article.brand}</span>
                        <span aria-hidden="true">·</span>
                        <span>{article.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{article.articleCode}</span>
                      </div>

                      <h2 className="mt-1.5 font-display text-base font-semibold text-slate-900 leading-snug">
                        {article.name}
                      </h2>

                      <p className="mt-1 text-xs text-slate-500">
                        {article.color}
                        {article.material ? ` · ${article.material}` : ''}
                      </p>

                      <div className="mt-3 flex items-baseline gap-2.5 tabular-nums">
                        <span className="text-base font-bold text-slate-900">
                          {formatInr(article.sellingPricePaise)}
                        </span>
                        {hasDiscount && (
                          <span className="text-xs text-slate-400 line-through">
                            {formatInr(article.mrpPaise)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Read-only Size Availability Matrix */}
                    <div className="pt-3 border-t border-slate-100">
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className="font-medium text-slate-600">
                          Available Sizes ({article.sizeSystem})
                        </span>
                        <span
                          className={`font-medium tabular-nums ${
                            outOfStockAll ? 'text-slate-400' : 'text-emerald-700'
                          }`}
                        >
                          {outOfStockAll
                            ? 'Out of stock'
                            : `${article.totalStockQty} pairs in store`}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {article.sizes.map((size) => (
                          <span
                            key={size.id}
                            title={
                              size.inStock
                                ? `${size.displayLabel}: ${size.stockQty} available`
                                : `${size.displayLabel}: Out of stock`
                            }
                            className={`inline-flex items-center justify-center min-w-[44px] px-2.5 py-1 rounded-md text-xs font-mono tabular-nums border ${
                              size.inStock
                                ? 'bg-white border-slate-300 text-slate-900 font-semibold'
                                : 'bg-slate-50 border-slate-200 text-slate-400 line-through opacity-60'
                            }`}
                          >
                            {size.displayLabel}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>SoleCraft Retail · Live In-Store Footwear Availability</span>
          <Link to="/admin/login" className="hover:text-slate-900 transition-colors">
            Owner Administration
          </Link>
        </div>
      </footer>
    </div>
  );
}
