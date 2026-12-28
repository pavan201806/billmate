import { useEffect, useState, type FormEvent } from 'react';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { parseRupeesToPaise } from '../../billing/utils/billingCalculations';
import { GST_RATE_OPTIONS, PRODUCT_CATEGORIES, PRODUCT_UNITS } from '../data/mockProducts';
import { addProductFormSchema, editProductFormSchema } from '../schemas/productSchemas';
import type { CreateProductInput, Product, ProductCategory, UpdateProductInput } from '../types';

interface ProductFormModalProps {
  mode: 'add' | 'edit';
  initialProduct?: Product | null;
  onClose: () => void;
  onSubmitAdd: (input: CreateProductInput) => { ok: boolean; error?: string };
  onSubmitEdit: (id: string, input: UpdateProductInput) => { ok: boolean; error?: string };
}

const paiseToInputString = (paise: number): string => {
  if (paise % 100 === 0) return String(paise / 100);
  return (paise / 100).toFixed(2);
};

export function ProductFormModal({
  mode,
  initialProduct,
  onClose,
  onSubmitAdd,
  onSubmitEdit,
}: ProductFormModalProps) {
  const isEdit = mode === 'edit' && Boolean(initialProduct);

  const [name, setName] = useState(isEdit ? (initialProduct?.name ?? '') : '');
  const [sku, setSku] = useState(isEdit ? (initialProduct?.sku ?? '') : '');
  const [barcode, setBarcode] = useState(isEdit ? (initialProduct?.barcode ?? '') : '');
  const [category, setCategory] = useState<string>(
    isEdit ? (initialProduct?.category ?? PRODUCT_CATEGORIES[0]) : PRODUCT_CATEGORIES[0],
  );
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
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const raw = {
      name,
      sku,
      barcode: barcode.trim() || undefined,
      category,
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

      const result = onSubmitEdit(initialProduct.id, {
        name: parsed.data.name,
        sku: parsed.data.sku,
        barcode: parsed.data.barcode,
        category: parsed.data.category as ProductCategory,
        description: parsed.data.description,
        purchasePricePaise: parseRupeesToPaise(parsed.data.purchasePrice)!,
        sellingPricePaise: parseRupeesToPaise(parsed.data.sellingPrice)!,
        taxRatePercent: Number(parsed.data.taxRatePercent),
        unit: parsed.data.unit,
        lowStockThreshold: Number(parsed.data.lowStockThreshold),
      });

      if (!result.ok) {
        setErrorMessage(result.error ?? 'Could not save product.');
        if (result.error?.toLowerCase().includes('sku')) {
          setFieldErrors({ sku: result.error });
        }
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

    const result = onSubmitAdd({
      name: parsed.data.name,
      sku: parsed.data.sku,
      barcode: parsed.data.barcode,
      category: parsed.data.category as ProductCategory,
      description: parsed.data.description,
      purchasePricePaise: parseRupeesToPaise(parsed.data.purchasePrice)!,
      sellingPricePaise: parseRupeesToPaise(parsed.data.sellingPrice)!,
      taxRatePercent: Number(parsed.data.taxRatePercent),
      unit: parsed.data.unit,
      openingStock: Number(parsed.data.openingStock),
      lowStockThreshold: Number(parsed.data.lowStockThreshold),
    });

    if (!result.ok) {
      setErrorMessage(result.error ?? 'Could not save product.');
      if (result.error?.toLowerCase().includes('sku')) {
        setFieldErrors({ sku: result.error });
      }
      return;
    }

    onClose();
  };

  const inputClass = (field: string) =>
    `w-full px-3 py-2 rounded bg-light-surface border ${
      fieldErrors[field]
        ? 'border-light-error focus:border-light-error focus:ring-light-error'
        : 'border-light-outline-variant focus:border-light-primary-container focus:ring-light-primary-container'
    } font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:ring-1 focus:outline-none`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50"
      onClick={onClose}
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
              {isEdit ? 'Edit Product' : 'Add New Product'}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {isEdit
                ? 'Update catalog details and pricing. Stock adjustments are handled separately.'
                : 'Add a new SKU to the shared local product catalog.'}
            </p>
          </div>
          <button
            type="button"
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
                Product Name *
              </label>
              <input
                id="prod-name"
                type="text"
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
                SKU *
              </label>
              <input
                id="prod-sku"
                type="text"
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
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="e.g., 8901234560011"
                className={`${inputClass('barcode')} font-mono`}
              />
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
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass('category')}
              >
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="prod-unit" className="font-label text-label-md text-light-on-surface">
                Unit *
              </label>
              <select
                id="prod-unit"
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
                Selling Price (₹) *
              </label>
              <input
                id="prod-selling-price"
                type="text"
                inputMode="decimal"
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
                  Direct stock edits are disabled here; use the dedicated stock adjustment workflow
                  once available.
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
              onClick={onClose}
              className="px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-gutter-lg py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              {isEdit ? 'Save Changes' : 'Add Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
