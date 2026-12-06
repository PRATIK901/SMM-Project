"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

/** A labelled select that writes its value to one URL parameter. */
export function UrlSelect({
  id,
  label,
  name,
  value,
  options,
  params,
}: {
  id: string;
  label: string;
  name: string;
  value: string;
  options: { value: string; label: string }[];
  params: Record<string, string>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  return (
    <div className="grid gap-1.5" aria-busy={pending}>
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect
        id={id}
        value={value}
        onChange={(e) => {
          const next = new URLSearchParams(params);
          next.set(name, e.target.value);
          startTransition(() =>
            router.replace(`${pathname}?${next.toString()}`, { scroll: false }),
          );
        }}
      >
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}
