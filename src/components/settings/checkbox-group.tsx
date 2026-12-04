"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field";

export interface CheckboxOption {
  value: string;
  label: string;
  hint?: string;
}

/** A labelled list of checkboxes for picking several items. */
export function CheckboxGroup({
  id,
  legend,
  options,
  value,
  onChange,
  error,
  emptyText,
  disabled,
}: {
  id: string;
  legend: string;
  options: CheckboxOption[];
  value: string[];
  onChange: (value: string[]) => void;
  error?: string;
  emptyText: string;
  disabled?: boolean;
}) {
  const errorId = `${id}-error`;
  return (
    <fieldset
      className="flex flex-col gap-2"
      aria-describedby={error ? errorId : undefined}
      aria-invalid={error ? true : undefined}
      disabled={disabled}
    >
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <div className="flex max-h-56 flex-col gap-2 overflow-y-auto rounded-lg border p-3">
          {options.map((option) => {
            const optionId = `${id}-${option.value}`;
            const checked = value.includes(option.value);
            return (
              <label
                key={option.value}
                htmlFor={optionId}
                className="flex items-center gap-2 text-sm"
              >
                <Checkbox
                  id={optionId}
                  checked={checked}
                  disabled={disabled}
                  onCheckedChange={(next) =>
                    onChange(
                      next
                        ? [...value, option.value]
                        : value.filter((v) => v !== option.value),
                    )
                  }
                />
                <span>{option.label}</span>
                {option.hint ? (
                  <span className="text-muted-foreground">{option.hint}</span>
                ) : null}
              </label>
            );
          })}
        </div>
      )}
      <FieldError id={errorId}>{error}</FieldError>
    </fieldset>
  );
}
