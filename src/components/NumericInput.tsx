import { useEffect, useState } from 'react';

export interface NumericInputProps {
  value: number | '' | null | undefined;
  onValueChange: (val: number) => void;
  onRawChange?: (raw: string) => void;
  /** When true (default), numeric 0 displays as empty string "" so only the subtle placeholder shows. */
  emptyWhenZero?: boolean;
  allowNegative?: boolean;
  integerOnly?: boolean;
  placeholder?: string;
  id?: string;
  className?: string;
  'aria-label'?: string;
  disabled?: boolean;
  title?: string;
}

/**
 * Normalizes Arabic-Indic digits (٠-٩) and Arabic decimal separator (٫)
 * into standard ASCII decimal text while preserving intermediate typing states
 * like "", ".", or "12.0".
 */
function sanitizeNumericText(
  raw: string,
  allowNegative: boolean,
  integerOnly: boolean
): string {
  const arabicZero = 0x0660;
  const persianZero = 0x06f0;
  let normalized = '';

  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code >= arabicZero && code <= arabicZero + 9) {
      normalized += String(code - arabicZero);
    } else if (code >= persianZero && code <= persianZero + 9) {
      normalized += String(code - persianZero);
    } else if (raw[i] === '٫' || raw[i] === ',') {
      normalized += '.';
    } else {
      normalized += raw[i];
    }
  }

  let result = '';
  let hasDot = false;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch >= '0' && ch <= '9') {
      result += ch;
    } else if (ch === '.' && !integerOnly && !hasDot) {
      hasDot = true;
      result += '.';
    } else if (ch === '-' && allowNegative && result.length === 0) {
      result += '-';
    }
  }

  return result;
}

function formatExternalValue(
  value: number | '' | null | undefined,
  emptyWhenZero: boolean
): string {
  if (value === '' || value === null || value === undefined) return '';
  if (typeof value !== 'number' || !Number.isFinite(value)) return '';
  if (emptyWhenZero && value === 0) return '';
  return String(value);
}

export function NumericInput({
  value,
  onValueChange,
  onRawChange,
  emptyWhenZero = true,
  allowNegative = false,
  integerOnly = false,
  placeholder,
  id,
  className = '',
  'aria-label': ariaLabel,
  disabled,
  title,
}: NumericInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(() =>
    formatExternalValue(value, emptyWhenZero)
  );

  useEffect(() => {
    if (!focused) {
      setDraft(formatExternalValue(value, emptyWhenZero));
    }
  }, [value, emptyWhenZero, focused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleaned = sanitizeNumericText(
      e.target.value,
      allowNegative,
      integerOnly
    );
    setDraft(cleaned);
    onRawChange?.(cleaned);

    if (
      cleaned === '' ||
      cleaned === '.' ||
      cleaned === '-' ||
      cleaned === '-.'
    ) {
      onValueChange(0);
      return;
    }

    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) {
      onValueChange(parsed);
    }
  };

  const handleBlur = () => {
    setFocused(false);
    if (
      draft === '' ||
      draft === '.' ||
      draft === '-' ||
      draft === '-.'
    ) {
      setDraft(emptyWhenZero ? '' : formatExternalValue(value, false));
      return;
    }
    const parsed = Number(draft);
    if (!Number.isFinite(parsed)) {
      setDraft('');
      onValueChange(0);
    } else if (emptyWhenZero && parsed === 0) {
      setDraft('');
    } else {
      setDraft(String(parsed));
    }
  };

  return (
    <input
      id={id}
      type="text"
      inputMode={integerOnly ? 'numeric' : 'decimal'}
      dir="ltr"
      autoComplete="off"
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      disabled={disabled}
      title={title}
      onFocus={() => setFocused(true)}
      onBlur={handleBlur}
      onChange={handleChange}
      className={`placeholder:text-slate-400 ${className}`}
    />
  );
}
