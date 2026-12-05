"use client";

import { ChevronDownIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface FilterOption {
  value: string;
  label: string;
  /** Options with the same group are listed under that heading. */
  group?: string;
}

/** A multi-select filter: a button that opens a list of checkboxes. */
export function FilterMenu({
  label,
  options,
  selected,
  onChange,
  emptyText = "Nothing to choose from.",
}: {
  label: string;
  options: FilterOption[];
  selected: string[];
  onChange: (values: string[]) => void;
  emptyText?: string;
}) {
  const groups = new Map<string, FilterOption[]>();
  for (const option of options) {
    const key = option.group ?? "";
    groups.set(key, [...(groups.get(key) ?? []), option]);
  }
  const toggle = (value: string, checked: boolean) =>
    onChange(
      checked ? [...selected, value] : selected.filter((v) => v !== value),
    );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant={selected.length > 0 ? "secondary" : "outline"}
            size="sm"
          />
        }
      >
        {label}
        {selected.length > 0 ? ` (${selected.length})` : ""}
        <ChevronDownIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-80 w-72">
        {options.length === 0 ? (
          <p className="p-2 text-sm text-muted-foreground">{emptyText}</p>
        ) : null}
        {[...groups.entries()].map(([group, items]) => (
          <DropdownMenuGroup key={group || "all"}>
            {group ? <DropdownMenuLabel>{group}</DropdownMenuLabel> : null}
            {items.map((option) => (
              <DropdownMenuCheckboxItem
                key={option.value}
                checked={selected.includes(option.value)}
                onCheckedChange={(checked) => toggle(option.value, checked)}
              >
                {option.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuGroup>
        ))}
        {selected.length > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 w-full"
            onClick={() => onChange([])}
          >
            Clear {label.toLowerCase()}
          </Button>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
