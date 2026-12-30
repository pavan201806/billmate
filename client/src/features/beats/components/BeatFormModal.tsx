import { useEffect, useState, type FormEvent } from 'react';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { beatsApi } from '../api/beatsApi';
import { createBeatFormSchema, editBeatFormSchema } from '../schemas/beatSchemas';
import type { Beat, BeatSalespersonOption } from '../types';

interface BeatFormModalProps {
  mode: 'add' | 'edit';
  initialBeat?: Beat | null;
  onClose: () => void;
  onSaved: (beat: Beat) => void;
  /** Higher z-index when stacked inside another modal (e.g., Add Customer). */
  stacked?: boolean;
}

export function BeatFormModal({
  mode,
  initialBeat,
  onClose,
  onSaved,
  stacked = false,
}: BeatFormModalProps) {
  const isEdit = mode === 'edit' && Boolean(initialBeat);

  const [beatCode, setBeatCode] = useState(isEdit ? (initialBeat?.beatCode ?? '') : '');
  const [name, setName] = useState(isEdit ? (initialBeat?.name ?? '') : '');
  const [area, setArea] = useState(isEdit ? (initialBeat?.area ?? '') : '');
  const [description, setDescription] = useState(isEdit ? (initialBeat?.description ?? '') : '');
  const [assignedSalespersonId, setAssignedSalespersonId] = useState(
    isEdit ? (initialBeat?.assignedSalespersonId ?? '') : '',
  );
  const [salespersons, setSalespersons] = useState<BeatSalespersonOption[]>([]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    beatsApi
      .listSalespersonOptions()
      .then((list) => {
        if (active) setSalespersons(list);
      })
      .catch(() => {
        // Non-blocking: salesperson dropdown remains optional
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isSubmitting]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setErrorMessage(null);
    setFieldErrors({});

    const schema = isEdit ? editBeatFormSchema : createBeatFormSchema;
    const parsed = schema.safeParse({
      beatCode,
      name,
      area,
      description,
      assignedSalespersonId,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      setErrorMessage(Object.values(nextErrors)[0] ?? 'Please review the highlighted fields.');
      return;
    }

    setIsSubmitting(true);
    try {
      const saved =
        isEdit && initialBeat
          ? await beatsApi.updateBeat(initialBeat.id, {
              beatCode: parsed.data.beatCode as string,
              name: parsed.data.name,
              area: parsed.data.area,
              description: parsed.data.description,
              assignedSalespersonId: parsed.data.assignedSalespersonId,
            })
          : await beatsApi.createBeat({
              beatCode: parsed.data.beatCode,
              name: parsed.data.name,
              area: parsed.data.area,
              description: parsed.data.description,
              assignedSalespersonId: parsed.data.assignedSalespersonId,
            });
      onSaved(saved);
      onClose();
    } catch (err) {
      const apiErr = extractApiError(err);
      setErrorMessage(apiErr.message);
      if (apiErr.code === 'DUPLICATE_BEAT_CODE') {
        setFieldErrors({ beatCode: apiErr.message });
      } else if (apiErr.code === 'DUPLICATE_BEAT_NAME') {
        setFieldErrors({ name: apiErr.message });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputClass = (field: string) =>
    `w-full px-3 py-2 rounded bg-light-surface border font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:outline-none focus:ring-1 ${
      fieldErrors[field]
        ? 'border-light-error focus:border-light-error focus:ring-light-error'
        : 'border-light-outline-variant focus:border-light-primary-container focus:ring-light-primary-container'
    }`;

  return (
    <div
      className={`fixed inset-0 ${stacked ? 'z-[60]' : 'z-50'} flex items-center justify-center p-gutter-md bg-light-on-surface/50`}
      onClick={(e) => {
        e.stopPropagation();
        if (!isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="beat-form-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div>
            <h2
              id="beat-form-title"
              className="font-headline text-headline-md text-light-on-surface"
            >
              {isEdit ? 'Edit Beat' : 'Add New Beat'}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {isEdit
                ? 'Update route details, area, or assigned salesperson.'
                : 'Leave Beat Code blank to auto-generate a unique code (e.g., BEAT-0001).'}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close beat form"
            className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {errorMessage && (
          <AlertBanner id="beat-form-error" variant="error">
            {errorMessage}
          </AlertBanner>
        )}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="flex flex-col gap-gutter-md"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="beat-name" className="font-label text-label-md text-light-on-surface">
              Beat Name *
            </label>
            <input
              id="beat-name"
              type="text"
              disabled={isSubmitting}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Old Town Route"
              className={inputClass('name')}
            />
            {fieldErrors.name && (
              <span className="font-label text-label-sm text-light-error">{fieldErrors.name}</span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-1">
              <label htmlFor="beat-code" className="font-label text-label-md text-light-on-surface">
                {isEdit ? 'Beat Code *' : 'Beat Code (Optional)'}
              </label>
              <input
                id="beat-code"
                type="text"
                disabled={isSubmitting}
                value={beatCode}
                onChange={(e) => setBeatCode(e.target.value.toUpperCase())}
                placeholder={isEdit ? 'BEAT-0001' : 'Auto-generated if blank'}
                className={`${inputClass('beatCode')} font-mono uppercase`}
              />
              {fieldErrors.beatCode && (
                <span className="font-label text-label-sm text-light-error">
                  {fieldErrors.beatCode}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="beat-salesperson"
                className="font-label text-label-md text-light-on-surface"
              >
                Assigned Salesperson
              </label>
              <select
                id="beat-salesperson"
                disabled={isSubmitting}
                value={assignedSalespersonId}
                onChange={(e) => setAssignedSalespersonId(e.target.value)}
                className={inputClass('assignedSalespersonId')}
              >
                <option value="">Unassigned</option>
                {salespersons.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.fullName} (@{sp.username})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="beat-area" className="font-label text-label-md text-light-on-surface">
              Area / Location
            </label>
            <input
              id="beat-area"
              type="text"
              disabled={isSubmitting}
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="e.g., Main Bazaar, Market Road"
              className={inputClass('area')}
            />
            {fieldErrors.area && (
              <span className="font-label text-label-sm text-light-error">{fieldErrors.area}</span>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="beat-description"
              className="font-label text-label-md text-light-on-surface"
            >
              Description (Optional)
            </label>
            <textarea
              id="beat-description"
              rows={2}
              disabled={isSubmitting}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Route schedule or notes (e.g., Tuesday & Friday visits)"
              className={inputClass('description')}
            />
            {fieldErrors.description && (
              <span className="font-label text-label-sm text-light-error">
                {fieldErrors.description}
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-gutter-sm border-t border-light-outline-variant pt-gutter-md">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-gutter-lg py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md disabled:opacity-60"
            >
              {isSubmitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Beat'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
