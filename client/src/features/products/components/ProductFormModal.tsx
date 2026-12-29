import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { parseRupeesToPaise } from '../../billing/utils/billingCalculations';
import { GST_RATE_OPTIONS, PRODUCT_UNITS } from '../data/mockProducts';
import { addProductFormSchema, editProductFormSchema } from '../schemas/productSchemas';
import type {
  CreateProductInput,
  Product,
  ProductCategoryRecord,
  UpdateProductInput,
} from '../types';

interface MutationOutcome {
  ok: boolean;
  error?: string;
  code?: string;
}

interface ProductFormModalProps {
  mode: 'add' | 'edit';
  initialProduct?: Product | null;
  categories: readonly ProductCategoryRecord[];
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmitAdd: (input: CreateProductInput) => Promise<MutationOutcome> | MutationOutcome;
  onSubmitEdit: (
    id: string,
    input: UpdateProductInput,
  ) => Promise<MutationOutcome> | MutationOutcome;
}

const paiseToInputString = (paise: number): string => {
  if (paise % 100 === 0) return String(paise / 100);
  return (paise / 100).toFixed(2);
};

export function ProductFormModal({
  mode,
  initialProduct,
  categories,
  isSubmitting = false,
  onClose,
  onSubmitAdd,
  onSubmitEdit,
}: ProductFormModalProps) {
  const isEdit = mode === 'edit' && Boolean(initialProduct);

  const selectableCategories = useMemo(
    () =>
      categories.filter(
        (c) =>
          c.isActive ||
          (isEdit && initialProduct?.categoryId && c.id === initialProduct.categoryId),
      ),
    [categories, isEdit, initialProduct?.categoryId],
  );

  const defaultCategoryId = isEdit
    ? (initialProduct?.categoryId ?? selectableCategories[0]?.id ?? '')
    : (selectableCategories[0]?.id ?? '');

  const [name, setName] = useState(isEdit ? (initialProduct?.name ?? '') : '');
  const [sku, setSku] = useState(isEdit ? (initialProduct?.sku ?? '') : '');
  const [barcode, setBarcode] = useState(isEdit ? (initialProduct?.barcode ?? '') : '');
  const [categoryId, setCategoryId] = useState(defaultCategoryId);
  const [description, setDescription] = useState(isEdit ? (initialProduct?.description ?? '') : '');
  const [purchasePrice, setPurchasePrice] = useState(
    isEdit && initialProduct ? paiseToInputString(initialProduct.purchasePricePaise) : '',
  );
  const [sellingPrice, setSellingPrice] = useState(
    isEdit && initialProduct ? paiseToInputString(initialProduct.sellingPricePaise) : '',
  );
  const [taxRatePercent, setTaxRatePercent] = useState(
    isEdit && initialProduct ? String(initialProduct.taxRatePercent) : '5',
  );
  const [unit, setUnit] = useState(
    isEdit ? (initialProduct?.unit ?? PRODUCT_UNITS[0]) : PRODUCT_UNITS[0],
  );
  const [openingStock, setOpeningStock] = useState('0');
  const [lowStockThreshold, setLowStockThreshold] = useState(
    isEdit && initialProduct ? String(initialProduct.lowStockThreshold) : '5',
  );

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isSubmitting]);

  const applyServerError = (result: MutationOutcome) => {
    const msg = result.error ?? 'Could not save product.';
    setErrorMessage(msg);
    if (result.code === 'DUPLICATE_SKU' || msg.toLowerCase().includes('sku')) {
      setFieldErrors({ sku: msg });
    } else if (result.code === 'DUPLICATE_BARCODE' || msg.toLowerCase().includes('barcode')) {
      setFieldErrors({ barcode: msg });
    } else if (result.code === 'CATEGORY_NOT_FOUND' || result.code === 'CATEGORY_INACTIVE') {
      setFieldErrors({ category: msg });
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const selectedCategory = selectableCategories.find((c) => c.id === categoryId);

    const raw = {
      name,
      sku,
      barcode: barcode.trim() || undefined,
      category: selectedCategory?.name ?? '',
      categoryId: selectedCategory?.id ?? '',
      description: description.trim() || undefined,
      purchasePrice,
      sellingPrice,
      taxRatePercent,
      unit,
      lowStockThreshold,
      ...(isEdit ? {} : { openingStock }),
    };

    if (isEdit && initialProduct) {
      const parsed = editProductFormSchema.safeParse(raw);
      if (!parsed.success) {
        const nextErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] ?? 'form');
          if (!nextErrors[key]) {
            nextErrors[key] = issue.message;
          }
        }
        setFieldErrors(nextErrors);
        setErrorMessage(Object.values(nextErrors)[0] ?? 'Please review the highlighted fields.');
        return;
      }

      const result = await onSubmitEdit(initialProduct.id, {
        name: parsed.data.name,
        sku: parsed.data.sku,
        barcode: parsed.data.barcode,
        categoryId: selectedCategory?.id,
        category: parsed.data.category,
        description: parsed.data.description,
        purchasePricePaise: parseRupeesToPaise(parsed.data.purchasePrice)!,
        sellingPricePaise: parseRupeesToPaise(parsed.data.sellingPrice)!,
        taxRatePercent: Number(parsed.data.taxRatePercent),
        unit: parsed.data.unit,
        lowStockThreshold: Number(parsed.data.lowStockThreshold),
      });

      if (!result.ok) {
        applyServerError(result);
        return;
      }

      onClose();
      return;
    }

    const parsed = addProductFormSchema.safeParse({ ...raw, openingStock });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setErrorMessage(Object.values(nextErrors)[0] ?? 'Please review the highlighted fields.');
      return;
    }

    const result = await onSubmitAdd({
      name: parsed.data.name,
      sku: parsed.data.sku,
      barcode: parsed.data.barcode,
      categoryId: selectedCategory?.id,
      category: parsed.data.category,
      description: parsed.data.description,
      purchasePricePaise: parseRupeesToPaise(parsed.data.purchasePrice)!,
      sellingPricePaise: parseRupeesToPaise(parsed.data.sellingPrice)!,
      taxRatePercent: Number(parsed.data.taxRatePercent),
      unit: parsed.data.unit,
      openingStock: Number(parsed.data.openingStock),
      lowStockThreshold: Number(parsed.data.lowStockThreshold),
    });

    if (!result.ok) {
      applyServerError(result);
      return;
    }

    onClose();
  };

  const inputClass = (field: string) =>
    `w-full px-3 py-2 rounded bg-light-surface border ${
      fieldErrors[field]
        ? 'border-light-error focus:border-light-error focus:ring-light-error'
        : 'border-light-outline-variant focus:border-light-primary-container focus:ring-light-primary-container'
    } font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:ring-1 focus:outline-none disabled:opacity-60`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-form-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div className="flex flex-col gap-0.5">
            <h2
              id="product-form-title"
              className="font-headline text-headline-md text-light-on-surface"
            >
              {isEdit ? 'Edit Item' : 'Add New Item'}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {isEdit
                ? 'Update catalog details and pricing. Stock adjustments are handled separately.'
                : 'Add a new SKU / Item Code to the persistent items catalog.'}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close product form"
            className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {errorMessage && (
          <AlertBanner id="product-form-error" variant="error">
            {errorMessage}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
              <label htmlFor="prod-name" className="font-label text-label-md text-light-on-surface">
                Item Name *
              </label>
              <input
                id="prod-name"
                type="text"
                disabled={isSubmitting}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Gold Drop Refined Oil 15 kg"
                className={inputClass('name')}
              />
              {fieldErrors.name && (
                <span className="font-body text-label-sm text-light-error">{fieldErrors.name}</span>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="prod-sku" className="font-label text-label-md text-light-on-surface">
                SKU / Item Code *
              </label>
              <input
                id="prod-sku"
                type="text"
                disabled={isSubmitting}
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                placeholder="e.g., OIL-GD15"
                className={`${inputClass('sku')} font-mono uppercase`}
              />
              {fieldErrors.sku && (
                <span className="font-body text-label-sm text-light-error">{fieldErrors.sku}</span>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="prod-barcode"
                className="font-label text-label-md text-light-on-surface"
              >
                Barcode (Optional)
              </label>
              <input
                id="prod-barcode"
                type="text"
                disabled={isSubmitting}
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="e.g., 8901234560011"
                className={`${inputClass('barcode')} font-mono`}
              />
              {fieldErrors.barcode && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.barcode}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="prod-category"
                className="font-label text-label-md text-light-on-surface"
              >
                Category *
              </label>
              <select
                id="prod-category"
                disabled={isSubmitting || selectableCategories.length === 0}
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className={inputClass('category')}
              >
                {selectableCategories.length === 0 ? (
                  <option value="">No active categories — create one first</option>
                ) : (
                  selectableCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.isActive ? cat.name : `${cat.name} (Inactive)`}
                    </option>
                  ))
                )}
              </select>
              {fieldErrors.category && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.category}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="prod-unit" className="font-label text-label-md text-light-on-surface">
                Unit *
              </label>
              <select
                id="prod-unit"
                disabled={isSubmitting}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className={inputClass('unit')}
              >
                {PRODUCT_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="prod-purchase-price"
                className="font-label text-label-md text-light-on-surface"
              >
                Purchase Price (₹) *
              </label>
              <input
                id="prod-purchase-price"
                type="text"
                inputMode="decimal"
                disabled={isSubmitting}
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                placeholder="0.00"
                className={`${inputClass('purchasePrice')} tabular-nums`}
              />
              {fieldErrors.purchasePrice && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.purchasePrice}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="prod-selling-price"
                className="font-label text-label-md text-light-on-surface"
              >
                Sale Price (Excl. Tax) (₹) *
              </label>
              <input
                id="prod-selling-price"
                type="text"
                inputMode="decimal"
                disabled={isSubmitting}
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="0.00"
                className={`${inputClass('sellingPrice')} tabular-nums`}
              />
              {fieldErrors.sellingPrice && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.sellingPrice}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="prod-gst" className="font-label text-label-md text-light-on-surface">
                GST Percentage (%) *
              </label>
              <select
                id="prod-gst"
                disabled={isSubmitting}
                value={taxRatePercent}
                onChange={(e) => setTaxRatePercent(e.target.value)}
                className={inputClass('taxRatePercent')}
              >
                {GST_RATE_OPTIONS.map((rate) => (
                  <option key={rate} value={String(rate)}>
                    {rate}%
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="prod-min-threshold"
                className="font-label text-label-md text-light-on-surface"
              >
                Minimum Stock Threshold *
              </label>
              <input
                id="prod-min-threshold"
                type="text"
                inputMode="numeric"
                disabled={isSubmitting}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                placeholder="5"
                className={`${inputClass('lowStockThreshold')} tabular-nums`}
              />
              {fieldErrors.lowStockThreshold && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.lowStockThreshold}
                </span>
              )}
            </div>

            {isEdit && initialProduct ? (
              <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
                <label
                  htmlFor="prod-current-stock"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Available Stock (Read-only)
                </label>
                <input
                  id="prod-current-stock"
                  type="text"
                  readOnly
                  disabled
                  value={`${initialProduct.availableStock} ${initialProduct.unit}(s)`}
                  className="w-full px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface-variant cursor-not-allowed tabular-nums"
                />
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  Direct stock edits are disabled here; stock changes are recorded via dedicated
                  inventory workflows.
                </span>
              </div>
            ) : (
              <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
                <label
                  htmlFor="prod-opening-stock"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Opening Stock *
                </label>
                <input
                  id="prod-opening-stock"
                  type="text"
                  inputMode="numeric"
                  disabled={isSubmitting}
                  value={openingStock}
                  onChange={(e) => setOpeningStock(e.target.value)}
                  placeholder="0"
                  className={`${inputClass('openingStock')} tabular-nums`}
                />
                {fieldErrors.openingStock && (
                  <span className="font-body text-label-sm text-light-error">
                    {fieldErrors.openingStock}
                  </span>
                )}
              </div>
            )}

            <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
              <label
                htmlFor="prod-description"
                className="font-label text-label-md text-light-on-surface"
              >
                Description (Optional)
              </label>
              <textarea
                id="prod-description"
                rows={2}
                disabled={isSubmitting}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Packaging notes or product specifications..."
                className={inputClass('description')}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || selectableCategories.length === 0}
              className="px-gutter-lg py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-60"
            >
              {isSubmitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Add Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
