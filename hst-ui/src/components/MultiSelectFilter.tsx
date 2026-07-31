import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import type { FilterCollectionValue } from "@/api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { sortedUnique } from "@/paramDraft";

type Props = {
  label: string;
  values: string[];
  options: FilterCollectionValue[];
  disabled?: boolean;
  loading?: boolean;
  onChange: (next: string[]) => void;
};

function summaryText(values: string[]): string {
  if (values.length === 0) return "Any";
  if (values.length === 1) return values[0]!;
  return `${values.length} selected`;
}

export function MultiSelectFilter({
  label,
  values,
  options,
  disabled,
  loading,
  onChange,
}: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();
  const selected = new Set(values);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = (value: string, checked: boolean) => {
    if (checked) onChange(sortedUnique([...values, value]));
    else onChange(sortedUnique(values.filter((v) => v !== value)));
  };

  return (
    <div ref={rootRef} className="relative min-w-[160px] max-w-[220px] flex-1">
      <Label className="mb-1.5 block">{label}</Label>
      <Button
        type="button"
        variant="outline"
        className="h-9 w-full justify-between font-normal"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="truncate">{summaryText(values)}</span>
        {loading ? (
          <Loader2 className="size-4 shrink-0 animate-spin opacity-70" />
        ) : (
          <ChevronDown className="size-4 shrink-0 opacity-70" />
        )}
      </Button>

      {open ? (
        <div
          id={listId}
          role="listbox"
          aria-multiselectable
          className="absolute left-0 right-0 z-50 mt-1 overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
        >
          <div className="flex items-center gap-2 border-b px-2 py-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={disabled || options.length === 0}
              onClick={() => onChange(sortedUnique(options.map((o) => o.value)))}
            >
              Select all
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={disabled || values.length === 0}
              onClick={() => onChange([])}
            >
              Clear
            </Button>
          </div>
          <div className="max-h-[min(320px,50vh)] overflow-y-auto p-1">
            {options.length === 0 ? (
              <div className="px-2 py-3 text-center text-xs text-muted-foreground">
                {loading ? "Loading…" : "No options"}
              </div>
            ) : (
              options.map((opt) => {
                const id = `${listId}-${opt.value}`;
                const checked = selected.has(opt.value);
                return (
                  <label
                    key={opt.value}
                    htmlFor={id}
                    className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-muted"
                  >
                    <Checkbox
                      id={id}
                      checked={checked}
                      disabled={disabled}
                      onCheckedChange={(state) => toggle(opt.value, state === true)}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {opt.value}{" "}
                      <span className="text-muted-foreground">({opt.count})</span>
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
