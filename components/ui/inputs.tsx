"use client";

import { useId, useState, type Ref } from "react";
import { isValidIso } from "@/lib/engine/dates";
import { formatNumber, parseNumber } from "@/lib/format";
import { checkNumber, type NumberRule } from "@/lib/inputRules";

const inputClass =
  "w-full min-w-0 rounded border bg-background px-2 py-1 text-right tabular-nums text-text outline-none placeholder:text-muted/60 focus:border-marker-order";

interface FieldShellProps {
  label?: string;
  htmlFor: string;
  error: string | null;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}

function FieldShell({ label, htmlFor, error, hint, children, className }: FieldShellProps) {
  return (
    <div className={`flex flex-col gap-1 ${className ?? ""}`}>
      {label && (
        <label htmlFor={htmlFor} className="text-xs text-muted">
          {label}
        </label>
      )}
      {children}
      {error ? (
        <span role="alert" className="text-xs text-negative">
          {error}
        </span>
      ) : hint ? (
        <span className="text-xs text-muted">{hint}</span>
      ) : null}
    </div>
  );
}

export interface NumberFieldProps {
  label?: string;
  /** Stored value. `undefined` = empty (only for optional fields). */
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  rule: NumberRule;
  /** Shown after the input: "€", "US$", "%", "days"… */
  unit?: string;
  /** Empty input allowed: it means "use the default" and reports `undefined`. */
  optional?: boolean;
  placeholder?: string;
  /** Display = stored × scale (100 for percentages stored as fractions). */
  scale?: number;
  /** Fraction digits shown when not editing. */
  digits?: number;
  hint?: string;
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
  "aria-label"?: string;
}

/**
 * Text input for numbers in fr-FR format. Valid edits apply live; invalid ones are refused (the
 * stored value is kept, an error is shown) and the display reverts on blur.
 */
export function NumberField({
  label,
  value,
  onChange,
  rule,
  unit,
  optional = false,
  placeholder,
  scale = 1,
  digits = 2,
  hint,
  className,
  inputRef,
  ...rest
}: NumberFieldProps) {
  const id = useId();
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const display = value === undefined || !Number.isFinite(value) ? "" : formatNumber(value * scale, digits);
  const shown = editing ?? display;

  function handleChange(text: string) {
    setEditing(text);
    if (text.trim() === "") {
      if (optional) {
        setError(null);
        onChange(undefined);
      } else setError("Required");
      return;
    }
    const parsed = parseNumber(text);
    if (parsed === null) {
      setError("Not a number");
      return;
    }
    const err = checkNumber(parsed, rule);
    setError(err);
    if (!err) onChange(scale === 1 ? parsed : parsed / scale);
  }

  return (
    <FieldShell label={label} htmlFor={id} error={error} hint={hint} className={className}>
      <div className="flex items-center gap-1">
        <input
          id={id}
          ref={inputRef}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className={`${inputClass} ${error ? "border-negative" : "border-border"}`}
          value={shown}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-label={rest["aria-label"]}
          onFocus={() => setEditing(display)}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={() => {
            setEditing(null);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              setEditing(display);
              setError(null);
            }
          }}
        />
        {unit && <span className="w-8 shrink-0 text-xs text-muted">{unit}</span>}
      </div>
    </FieldShell>
  );
}

export interface DateFieldProps {
  label?: string;
  value: string;
  onChange: (iso: string) => void;
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
}

/** Native date picker. Only valid ISO dates are reported. */
export function DateField({ label, value, onChange, className, inputRef }: DateFieldProps) {
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  return (
    <FieldShell label={label} htmlFor={id} error={error} className={className}>
      <input
        id={id}
        ref={inputRef}
        type="date"
        className={`${inputClass} text-left ${error ? "border-negative" : "border-border"}`}
        value={value}
        onChange={(e) => {
          if (isValidIso(e.target.value)) {
            setError(null);
            onChange(e.target.value);
          } else setError("Invalid date");
        }}
        onBlur={() => setError(null)}
      />
    </FieldShell>
  );
}

export interface TextFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

export function TextField({ label, value, onChange, placeholder, className }: TextFieldProps) {
  const id = useId();
  return (
    <FieldShell label={label} htmlFor={id} error={null} className={className}>
      <input
        id={id}
        type="text"
        className={`${inputClass} border-border text-left`}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </FieldShell>
  );
}

export function Button({
  variant = "default",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "danger" | "ghost" }) {
  const styles = {
    default: "border-border bg-surface-raised hover:border-muted",
    danger: "border-negative/50 bg-negative/10 text-negative hover:border-negative",
    ghost: "border-transparent bg-transparent text-muted hover:text-text",
  }[variant];
  return (
    <button
      type="button"
      className={`rounded border px-2.5 py-1 text-sm transition-colors disabled:opacity-40 ${styles} ${className ?? ""}`}
      {...props}
    />
  );
}
