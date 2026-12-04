"use client";

import { useEffect, useState } from "react";

import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

/**
 * Every IANA zone the browser knows. Computed after mount so server and
 * client markup match (zone lists differ between runtimes).
 */
function useTimeZones(current: string): string[] {
  const [zones, setZones] = useState<string[]>([current]);
  useEffect(() => {
    const all = Intl.supportedValuesOf("timeZone");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only data
    setZones(all.includes(current) ? all : [current, ...all]);
  }, [current]);
  return zones;
}

export function TimeZoneSelect({
  value,
  ...props
}: Omit<React.ComponentProps<typeof NativeSelect>, "children"> & {
  value: string;
}) {
  const zones = useTimeZones(value);
  return (
    <NativeSelect value={value} className="w-full" {...props}>
      {zones.map((zone) => (
        <NativeSelectOption key={zone} value={zone}>
          {zone.replaceAll("_", " ")}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
