import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

const EVERY_MS = 3000;

/** Reloads what is on screen as soon as anyone changes something, without a page refresh. */
export function useLiveUpdates() {
  const queryClient = useQueryClient();
  const seen = useRef<string | undefined>(undefined);
  const { data } = useQuery({
    queryKey: ["changes"],
    queryFn: async () => (await api.get<{ stamp: string }>("/dashboard/changes")).data.stamp,
    refetchInterval: EVERY_MS,
  });

  useEffect(() => {
    if (data === undefined) return;
    if (seen.current !== undefined && seen.current !== data) {
      queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "changes" });
    }
    seen.current = data;
  }, [data, queryClient]);
}
