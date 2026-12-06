"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

/** Sort and page size of the messages list (in the URL). */
export function MessageListControls({
  params,
  sort,
  limit,
  sorts,
}: {
  params: Record<string, string>;
  sort: string;
  limit: number;
  sorts: { value: string; label: string }[];
}) {
  const router = useRouter();
  const uid = "listening-messages";
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    next.set(key, value);
    startTransition(() =>
      router.replace(`${pathname}?${next.toString()}`, { scroll: false }),
    );
  };
  return (
    <div className="flex flex-wrap items-end gap-3" aria-busy={pending}>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-sort`}>Sort</Label>
        <NativeSelect
          id={`${uid}-sort`}
          value={sort}
          onChange={(e) => set("sort", e.target.value)}
        >
          {sorts.map((s) => (
            <NativeSelectOption key={s.value} value={s.value}>
              {s.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-limit`}>Per page</Label>
        <NativeSelect
          id={`${uid}-limit`}
          value={String(limit)}
          onChange={(e) => set("limit", e.target.value)}
        >
          {[25, 50, 100].map((n) => (
            <NativeSelectOption key={n} value={String(n)}>
              {n}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    </div>
  );
}
