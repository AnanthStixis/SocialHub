import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { Card } from "@/components/ui";

interface Item {
  id: string;
  created_at: string;
  actor_name: string;
  summary: string;
  target: string | null;
  post_id: string | null;
}

const FRESH_MS = 5 * 60 * 1000; // highlighted while this recent, as the newest entry always is

function ago(iso: string) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)} h ago`;
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
}

/** Scrolling feed of what is happening to posts, for Admins and Publishers. */
export default function LiveActivity() {
  const { data } = useQuery({
    queryKey: ["dashboard-live"],
    queryFn: async () => (await api.get<Item[]>("/dashboard/live")).data,
    refetchInterval: 30000, // keeps "x min ago" current
  });

  return (
    <Card>
      <div className="mb-3 flex items-center gap-2.5 border-b border-gray-100 pb-4">
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
        </span>
        <h2 className="text-lg font-semibold text-gray-900">Live activity</h2>
      </div>
      {!data?.length ? (
        <p className="py-4 text-center text-sm text-gray-400">Nothing has happened yet.</p>
      ) : (
        <ul className="max-h-64 space-y-1 overflow-y-auto" aria-live="polite">
          {data.map((item, index) => {
            const fresh = index === 0 || Date.now() - new Date(item.created_at).getTime() < FRESH_MS;
            const line = (
              <>
                <span className="min-w-0 flex-1 truncate text-sm text-gray-700">
                  <b className="font-semibold text-gray-900">{item.actor_name}</b> · {item.summary}
                  {item.target && <span className="text-gray-500"> · {item.target}</span>}
                </span>
                {fresh && <span className="shrink-0 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold uppercase text-white">Latest</span>}
                <span className="shrink-0 text-xs text-gray-400">{ago(item.created_at)}</span>
              </>
            );
            const cls = `flex items-center gap-3 rounded-lg px-3 py-2 ${fresh ? "bg-amber-50 ring-1 ring-inset ring-amber-200" : "hover:bg-gray-50"}`;
            return (
              <li key={item.id}>
                {item.post_id ? (
                  <Link to={`/compose/${item.post_id}`} className={cls}>{line}</Link>
                ) : (
                  <div className={cls}>{line}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
