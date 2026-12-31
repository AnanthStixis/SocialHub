import { create } from "zustand";

/** Counts the actions in flight, so one overlay can cover the screen until they finish. */
export const useBusy = create<{ count: number; label: string; start: (label: string) => void; stop: () => void }>((set) => ({
  count: 0,
  label: "",
  start: (label) => set((s) => ({ count: s.count + 1, label })),
  stop: () => set((s) => ({ count: Math.max(0, s.count - 1) })),
}));

// The word shown under the spinner, chosen from the address being called.
const LABELS: [RegExp, string][] = [
  [/\/publish$|\/retry$/, "Publishing..."],
  [/\/schedule$/, "Scheduling..."],
  [/\/(invite|resend)$|\/test$/, "Sending..."],
  [/^\/ai\/|\/generate$|\/regenerate$/, "Generating..."],
  [/\/media(\/url)?$|\/logo$/, "Uploading..."],
  [/\/sync$/, "Syncing..."],
  [/^\/auth\/login$/, "Signing in..."],
];

/** The overlay label for a request, or null when it shouldn't show one (reading data, background upkeep). */
export function busyLabel(method = "get", url = ""): string | null {
  if (method === "get") return null;
  if (url === "/auth/refresh" || /\/read(-all)?$/.test(url)) return null;
  if (method === "delete") return "Deleting...";
  return LABELS.find(([pattern]) => pattern.test(url))?.[1] ?? "Please wait...";
}
