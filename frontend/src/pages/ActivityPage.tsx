import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { History, Search, X } from "lucide-react";
import { api } from "@/lib/api";
import { Page, type Platform } from "@/lib/types";
import PlatformIcon from "@/components/PlatformIcon";
import { RangePicker, useFilters } from "@/components/FilterPanel";
import PageHeader from "@/components/PageHeader";
import Pagination from "@/components/Pagination";
import { Badge, Button, Card, Dropdown, LoadingSpinner } from "@/components/ui";

const PAGE_SIZE = 20;

interface Activity {
  id: string;
  created_at: string;
  actor_name: string;
  actor_role: string | null;
  category: string;
  summary: string;
  target: string | null;
  post_id: string | null;
  accounts?: { platform: Platform; name: string; ok: boolean }[];
}

const CATEGORIES: Record<string, { label: string; variant: "default" | "info" | "success" | "warning" }> = {
  posts: { label: "Posts", variant: "info" },
  publishing: { label: "Publishing", variant: "success" },
  team: { label: "Team", variant: "warning" },
  accounts: { label: "Accounts", variant: "default" },
};

const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export default function ActivityPage() {
  const [page, setPage] = useState(1);
  const [userId, setUserId] = useState("ALL");
  const [category, setCategory] = useState("ALL");
  const filters = useFilters(() => setPage(1), "status", "all");
  // ?post=<id> narrows the page to the full history of one post.
  const [query, setQuery] = useSearchParams();
  const postId = query.get("post");

  const { data: members = [] } = useQuery({
    queryKey: ["team-members"],
    queryFn: async () => (await api.get<{ id: string; full_name: string }[]>("/team/members")).data,
  });

  const params: Record<string, string> = { ...filters.params };
  if (userId !== "ALL") params.user_id = userId;
  if (category !== "ALL") params.category = category;
  if (postId) params.post_id = postId;

  const { data, isLoading } = useQuery({
    queryKey: ["activity", params, page],
    queryFn: async () => (await api.get<Page<Activity>>("/activity", { params: { ...params, page, page_size: PAGE_SIZE } })).data,
    refetchInterval: 30000,
  });
  const items = data?.items ?? [];
  const showPost = (id: string | null) => {
    setQuery(id ? { post: id } : {});
    setPage(1);
  };

  return (
    <div>
      <PageHeader title="Activity" description="Who did what, and when. Select the history icon to follow one post from start to finish." />

      <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative min-w-[14rem] basis-full 2xl:basis-0 2xl:flex-1">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={filters.state.search}
            onChange={(e) => filters.set({ search: e.target.value })}
            placeholder="Search by post title..."
            className="w-full rounded-full border border-gray-200 bg-gray-50 py-2.5 pl-11 pr-4 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
          />
        </div>
        <Dropdown
          label="Person"
          className="sm:w-52"
          value={userId}
          onChange={(v) => { setUserId(v); setPage(1); }}
          options={[{ value: "ALL", label: "Everyone" }, ...members.map((m) => ({ value: m.id, label: m.full_name }))]}
        />
        <Dropdown
          label="Type of activity"
          className="sm:w-48"
          value={category}
          onChange={(v) => { setCategory(v); setPage(1); }}
          options={[{ value: "ALL", label: "All activity" }, ...Object.entries(CATEGORIES).map(([value, c]) => ({ value, label: c.label }))]}
        />
        <RangePicker filters={filters} />
      </div>

      {postId && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-800">
          <span>Showing the history of one post{items[0]?.target ? `: ${items[0].target}` : ""}</span>
          <Button variant="ghost" size="sm" onClick={() => showPost(null)}>
            <X size={14} /> Show all activity
          </Button>
        </div>
      )}

      <Card padding={false} className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-3 py-3">When</th>
                <th className="px-3 py-3">Who</th>
                <th className="px-3 py-3">What happened</th>
                <th className="px-3 py-3">On</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr><td className="px-4 py-6 text-primary-500" colSpan={4}><LoadingSpinner /></td></tr>
              )}
              {!isLoading && items.length === 0 && (
                <tr><td className="px-4 py-6 text-gray-400" colSpan={4}>No activity matches these filters.</td></tr>
              )}
              {items.map((a) => (
                <tr key={a.id} className="border-b border-gray-50 align-top last:border-0 hover:bg-gray-50">
                  <td className="whitespace-nowrap px-3 py-3 text-gray-500">
                    {new Date(a.created_at).toLocaleDateString([], { dateStyle: "medium" })}
                    <div className="text-xs text-gray-400">{new Date(a.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className="font-medium text-gray-900">{a.actor_name}</span>
                    {a.actor_role && <div className="text-xs text-gray-400">{titleCase(a.actor_role)}</div>}
                  </td>
                  <td className="min-w-[13rem] px-3 py-3 text-gray-700">
                    {a.summary}
                    {!!a.accounts?.length && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {a.accounts.map((x, i) => (
                          <span
                            key={i}
                            title={x.ok ? "Published" : "Not published"}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${x.ok ? "border-gray-200 bg-white text-gray-700" : "border-red-200 bg-red-50 text-red-600"}`}
                          >
                            <PlatformIcon platform={x.platform} size={11} />
                            {x.name}
                            {!x.ok && " (failed)"}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="mt-1">
                      <Badge variant={CATEGORIES[a.category]?.variant ?? "default"}>{CATEGORIES[a.category]?.label ?? a.category}</Badge>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex w-40 items-center gap-1.5 2xl:w-80">
                      {a.post_id ? (
                        <>
                          <Link to={`/compose/${a.post_id}`} className="min-w-0 flex-1 truncate font-medium text-gray-900 hover:text-primary-700">{a.target}</Link>
                          <Button variant="ghost" size="sm" className="shrink-0 !p-1.5" onClick={() => showPost(a.post_id)} aria-label="History of this post" title="History of this post">
                            <History size={15} />
                          </Button>
                        </>
                      ) : (
                        <span className="truncate text-gray-600">{a.target ?? "—"}</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && <Pagination page={data.page} pageSize={data.page_size} total={data.total} onPageChange={setPage} />}
      </Card>
    </div>
  );
}
