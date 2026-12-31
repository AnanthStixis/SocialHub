import { useEffect, useState } from "react";
import { useBusy } from "@/lib/busy";
import { LoadingSpinner } from "@/components/ui";

/** Blurs the page behind a centred spinner while an action is running, which also blocks a second click. */
export default function BusyOverlay() {
  const busy = useBusy((s) => s.count > 0);
  const label = useBusy((s) => s.label);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (busy) return setShown(true);
    // Saving a post is several requests in a row; wait a moment so it doesn't flicker between them.
    const timer = setTimeout(() => setShown(false), 250);
    return () => clearTimeout(timer);
  }, [busy]);

  if (!shown) return null;
  return (
    <div role="status" aria-live="assertive" className="fixed inset-0 z-[100] flex items-center justify-center bg-gray-900/30 backdrop-blur-sm">
      <div className="flex min-w-44 flex-col items-center gap-3 rounded-2xl bg-white px-8 py-6 shadow-2xl">
        <LoadingSpinner size="lg" className="text-primary-600" />
        <p className="text-sm font-semibold text-gray-700">{label}</p>
      </div>
    </div>
  );
}
