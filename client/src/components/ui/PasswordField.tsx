import { useState } from 'react';

interface PasswordFieldProps {
  id: string;
  name?: string;
  label: string;
  labelRight?: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  disabled?: boolean;
  showLeadingIcon?: boolean;
  error?: string;
  showLabel?: string;
  hideLabel?: string;
}

export function PasswordField({
  id,
  name,
  label,
  labelRight,
  value,
  onChange,
  placeholder,
  autoComplete,
  required = false,
  disabled = false,
  showLeadingIcon = false,
  error,
  showLabel = 'Show password',
  hideLabel = 'Hide password',
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const errorId = `${id}-error`;

  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex items-center justify-between gap-gutter-sm">
        <label htmlFor={id} className="font-label text-label-md text-light-on-surface">
          {label}
        </label>
        {labelRight}
      </div>
      <div className="relative flex items-center">
        {showLeadingIcon && (
          <span
            className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 pointer-events-none"
            aria-hidden="true"
          >
            lock
          </span>
        )}
        <input
          id={id}
          name={name ?? id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          className={`w-full ${showLeadingIcon ? 'pl-9' : 'pl-3'} pr-10 py-2.5 rounded bg-light-surface border ${
            error
              ? 'border-light-error focus:border-light-error focus:ring-light-error'
              : 'border-light-outline-variant focus:border-light-primary-container focus:ring-light-primary-container'
          } font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:ring-1 focus:outline-none disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          disabled={disabled}
          aria-label={visible ? hideLabel : showLabel}
          className="absolute right-2.5 p-1 text-light-on-surface-variant hover:text-light-on-surface rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-50"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            {visible ? 'visibility_off' : 'visibility'}
          </span>
        </button>
      </div>
      {error && (
        <p id={errorId} className="font-body text-label-md text-light-error">
          {error}
        </p>
      )}
    </div>
  );
}
