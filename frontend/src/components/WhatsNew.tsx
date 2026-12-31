import { useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Megaphone } from "lucide-react";
import { api } from "@/lib/api";
import { statusText } from "@/lib/types";
import { Card } from "@/components/ui";

interface Item {
  id: string;
  title: string;
  status: string;
  updated_at: string;
  by: string;
  can_open: boolean;
}

const SECONDS_PER_ITEM = 4;
const CHIP: Record<string, string> = {
  NEW: "bg-amber-100 text-amber-700",
  DRAFT: "bg-gray-100 text-gray-600",
  READY_TO_REVIEW: "bg-violet-100 text-violet-700",
  READY_TO_PUBLISH: "bg-teal-100 text-teal-700",
};

function Row({ item }: { item: Item }) {
  const date = new Date(item.updated_at);
  const body = (
    <>
      <span className="w-11 shrink-0 self-start overflow-hidden rounded-md text-center">
        <span className="block bg-primary-700 py-0.5 text-[9px] font-bold uppercase text-white">{date.toLocaleDateString([], { month: "short" })}</span>
        <span className="block bg-gray-100 py-1 text-sm font-semibold leading-none text-gray-700">{date.getDate()}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm font-medium leading-snug text-gray-800">{item.title}</span>
        <span className="mt-1 flex items-center gap-1.5">
          <span className={`shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold uppercase ${CHIP[item.status] ?? CHIP.DRAFT}`}>{statusText(item.status)}</span>
          <span className="truncate text-[10px] text-gray-400">{item.by}</span>
        </span>
      </span>
    </>
  );
  const cls = "flex gap-3 border-b border-gray-100 px-1 py-3";
  return item.can_open ? (
    <Link to={`/compose/${item.id}`} className={`${cls} hover:bg-primary-50`}>{body}</Link>
  ) : (
    <div className={cls} title="You can open this once it is Ready to Review">{body}</div>
  );
}

/** Dashboard notice board of posts in progress. It scrolls upward and pauses under the pointer. */
export default function WhatsNew() {
  const { data: items = [] } = useQuery({
    queryKey: ["whats-new"],
    queryFn: async () => (await api.get<Item[]>("/dashboard/whats-new")).data,
  });
  const view = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);

  // Only scroll when the list doesn't fit.
  useLayoutEffect(() => {
    const check = () => setScrolls((list.current?.offsetHeight ?? 0) > (view.current?.clientHeight ?? 0));
    check();
    const observer = new ResizeObserver(check);
    if (view.current) observer.observe(view.current);
    return () => observer.disconnect();
  }, [items]);

  return (
    <Card>
      <h2 className="flex items-center gap-2 border-b border-gray-100 pb-4 text-lg font-semibold text-gray-900">
        <Megaphone size={18} className="text-primary" /> What's new
      </h2>
      <div ref={view} className="whats-new h-80 overflow-hidden">
        {items.length === 0 && <p className="px-3 py-4 text-center text-xs text-gray-400">No posts in progress.</p>}
        <div className={scrolls ? "whats-new-track" : undefined} style={{ animationDuration: `${items.length * SECONDS_PER_ITEM}s` }}>
          <div ref={list}>
            {items.map((item) => (
              <Row key={item.id} item={item} />
            ))}
          </div>
          {/* A second copy makes the loop seamless. */}
          {scrolls && (
            <div aria-hidden {...({ inert: "" } as Record<string, string>)}>
              {items.map((item) => (
                <Row key={item.id} item={item} />
              ))}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
