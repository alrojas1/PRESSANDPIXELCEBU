import React, { useState } from 'react';

interface NumericCostInputProps {
  value: number;
  fallbackValue?: number;
  allowZero?: boolean;
  min?: number;
  step?: string | number;
  ariaLabel: string;
  className?: string;
  onCommit: (nextValue: number) => void;
}

export const NumericCostInput: React.FC<NumericCostInputProps> = ({
  value,
  fallbackValue,
  allowZero = false,
  min = 0,
  step = 'any',
  ariaLabel,
  className = '',
  onCommit,
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  const displayValue = draft !== null ? draft : String(value);

  const commitIfValid = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (trimmed === '') return false;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return false;
    const clamped = Math.max(min, parsed);
    if (!allowZero && clamped <= 0) return false;
    onCommit(clamped);
    return true;
  };

  return (
    <input
      type="number"
      min={min}
      step={step}
      aria-label={ariaLabel}
      value={displayValue}
      onFocus={() => setDraft(String(value))}
      onChange={(e) => {
        const nextRaw = e.target.value;
        setDraft(nextRaw);
        commitIfValid(nextRaw);
      }}
      onBlur={() => {
        if (draft !== null && !commitIfValid(draft)) {
          if (!allowZero && value <= 0 && typeof fallbackValue === 'number' && fallbackValue > 0) {
            onCommit(fallbackValue);
          }
        }
        setDraft(null);
      }}
      className={className}
    />
  );
};
