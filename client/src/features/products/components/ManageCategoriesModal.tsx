import { useEffect, useState, type FormEvent } from 'react';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { categoryFormSchema } from '../schemas/productSchemas';
import type { ProductCategoryRecord } from '../types';

interface ManageCategoriesModalProps {
  isOpen: boolean;
  categories: readonly ProductCategoryRecord[];
  isLoading: boolean;
  isMutating: boolean;
  onClose: () => void;
  onCreate: (name: string) => Promise<{ ok: boolean; error?: string }>;
  onUpdate: (id: string, name: string) => Promise<{ ok: boolean; error?: string }>;
  onToggleStatus: (id: string, isActive: boolean) => Promise<{ ok: boolean; error?: string }>;
  onDelete: (id: string) => Promise<{ ok: boolean; error?: string }>;
}

export function ManageCategoriesModal({
  isOpen,
  categories,
  isLoading,
  isMutating,
  onClose,
  onCreate,
  onUpdate,
  onToggleStatus,
  onDelete,
}: ManageCategoriesModalProps) {
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAdd = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const parsed = categoryFormSchema.safeParse({ name: newName });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Enter a valid category name.');
      return;
    }

    const res = await onCreate(parsed.data.name);
    if (!res.ok) {
      setErrorMessage(res.error ?? 'Could not create category.');
      return;
    }
    setNewName('');
    setSuccessMessage(`Added category "${parsed.data.name}".`);
  };

  const handleSaveEdit = async (id: string) => {
    setErrorMessage(null);
    setSuccessMessage(null);

    const parsed = categoryFormSchema.safeParse({ name: editingName });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Enter a valid category name.');
      return;
    }

    const res = await onUpdate(id, parsed.data.name);
    if (!res.ok) {
      setErrorMessage(res.error ?? 'Could not update category.');
      return;
    }
    setEditingId(null);
    setEditingName('');
    setSuccessMessage(`Renamed category to "${parsed.data.name}".`);
  };

  const handleToggle = async (category: ProductCategoryRecord) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    const res = await onToggleStatus(category.id, !category.isActive);
    if (!res.ok) {
      setErrorMessage(res.error ?? 'Could not update category status.');
      return;
    }
    setSuccessMessage(
      !category.isActive
        ? `Activated category "${category.name}".`
        : `Deactivated category "${category.name}".`,
    );
  };

  const handleDelete = async (category: ProductCategoryRecord) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    const res = await onDelete(category.id);
    if (!res.ok) {
      setErrorMessage(res.error ?? 'Could not delete category.');
      return;
    }
    setSuccessMessage(`Deleted category "${category.name}".`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="manage-categories-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div>
            <h2
              id="manage-categories-title"
              className="font-headline text-headline-md text-light-on-surface"
            >
              Manage Categories
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Create, rename, deactivate, or delete empty product categories
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close categories manager"
            className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {errorMessage && (
          <AlertBanner id="category-modal-error" variant="error">
            {errorMessage}
          </AlertBanner>
        )}
        {successMessage && (
          <AlertBanner id="category-modal-success" variant="success">
            {successMessage}
          </AlertBanner>
        )}

        <form onSubmit={handleAdd} noValidate className="flex flex-col sm:flex-row gap-gutter-xs">
          <input
            type="text"
            aria-label="New category name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New category name (e.g., Beverages)"
            disabled={isMutating}
            className="flex-1 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
          />
          <button
            type="submit"
            disabled={isMutating}
            className="inline-flex items-center justify-center gap-1 px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md disabled:opacity-60 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              add
            </span>
            <span>Add Category</span>
          </button>
        </form>

        {isLoading ? (
          <div className="p-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant">
            Loading categories...
          </div>
        ) : categories.length === 0 ? (
          <div className="p-gutter-lg rounded border border-dashed border-light-outline-variant text-center font-body text-body-sm text-light-on-surface-variant">
            No categories yet. Add your first category above before creating products.
          </div>
        ) : (
          <ul className="divide-y divide-light-outline-variant border border-light-outline-variant rounded-md overflow-hidden">
            {categories.map((category) => {
              const isEditing = editingId === category.id;
              return (
                <li
                  key={category.id}
                  className="px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm bg-light-surface"
                >
                  {isEditing ? (
                    <div className="flex-1 flex items-center gap-gutter-xs min-w-[200px]">
                      <input
                        type="text"
                        aria-label={`Rename ${category.name}`}
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        disabled={isMutating}
                        className="flex-1 px-2.5 py-1.5 rounded bg-light-surface border border-light-primary-container font-body text-body-sm text-light-on-surface focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => handleSaveEdit(category.id)}
                        className="px-2.5 py-1.5 rounded bg-light-primary-container text-light-on-primary-container font-label text-label-sm disabled:opacity-60"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setEditingName('');
                        }}
                        className="px-2 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-gutter-xs">
                          <span className="font-label text-label-md text-light-on-surface">
                            {category.name}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                              category.isActive
                                ? 'bg-success-container text-on-success-container'
                                : 'bg-light-secondary-container text-light-on-surface-variant'
                            }`}
                          >
                            {category.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        <span className="font-body text-label-sm text-light-on-surface-variant tabular-nums">
                          {category.productCount} assigned product
                          {category.productCount === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isMutating}
                          aria-label={`Edit ${category.name}`}
                          onClick={() => {
                            setEditingId(category.id);
                            setEditingName(category.name);
                            setErrorMessage(null);
                            setSuccessMessage(null);
                          }}
                          className="px-2 py-1 rounded text-light-primary hover:bg-light-primary-tint font-label text-label-sm disabled:opacity-50"
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          disabled={isMutating}
                          aria-label={`${category.isActive ? 'Deactivate' : 'Activate'} ${category.name}`}
                          onClick={() => handleToggle(category)}
                          className="px-2 py-1 rounded text-light-on-surface-variant hover:bg-light-secondary-container font-label text-label-sm disabled:opacity-50"
                        >
                          {category.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          disabled={isMutating}
                          aria-label={`Delete ${category.name}`}
                          onClick={() => handleDelete(category)}
                          className="px-2 py-1 rounded text-light-error hover:bg-light-error-container font-label text-label-sm disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex justify-end pt-gutter-xs border-t border-light-outline-variant">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
