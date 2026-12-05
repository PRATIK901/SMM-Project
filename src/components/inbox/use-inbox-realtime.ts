"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";

import { createClient } from "@/lib/supabase/client";

export type RealtimeStatus = "connecting" | "live" | "offline";

export interface InboxChange {
  event: "INSERT" | "UPDATE";
  count: number;
  messageIds: string[];
  parentIds: string[];
}

function readChange(
  event: InboxChange["event"],
  payload: unknown,
): InboxChange {
  const p = (payload ?? {}) as Record<string, unknown>;
  const ids = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  return {
    event,
    count: typeof p.count === "number" ? p.count : 0,
    messageIds: ids(p.messageIds),
    parentIds: ids(p.parentIds),
  };
}

/**
 * Live inbox updates over Supabase Realtime Broadcast, following Supabase's
 * docs: a private channel for the topic 'inbox:<workspaceId>', joined after
 * `realtime.setAuth()` so the user's session token is checked by the RLS
 * policy on realtime.messages (members of the workspace only). The database
 * sends the broadcasts (see the inbox_realtime migration); payloads carry
 * only message ids.
 */
export function useInboxRealtime(
  workspaceId: string,
  onChange: (change: InboxChange) => void,
): RealtimeStatus {
  const [status, setStatus] = useState<RealtimeStatus>("connecting");
  const callback = useRef(onChange);
  useEffect(() => {
    callback.current = onChange;
  });

  useEffect(() => {
    const supabase = createClient();
    let channel: RealtimeChannel | null = null;
    let cancelled = false;

    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel(`inbox:${workspaceId}`, { config: { private: true } })
        .on("broadcast", { event: "INSERT" }, ({ payload }) =>
          callback.current(readChange("INSERT", payload)),
        )
        .on("broadcast", { event: "UPDATE" }, ({ payload }) =>
          callback.current(readChange("UPDATE", payload)),
        )
        .subscribe((state) => {
          if (cancelled) return;
          setStatus(
            state === "SUBSCRIBED"
              ? "live"
              : state === "CHANNEL_ERROR" ||
                  state === "TIMED_OUT" ||
                  state === "CLOSED"
                ? "offline"
                : "connecting",
          );
        });
    })();

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [workspaceId]);

  return status;
}
