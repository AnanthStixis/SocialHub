import { useState } from "react";
import PageHeader from "@/components/PageHeader";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Pencil, Send, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { isAdmin, useAuthStore } from "@/store/auth";
import toast from "@/lib/toast";
import PublishConfirmModal from "@/components/PublishConfirmModal";
import PostPopup from "@/components/PostPopup";
import { Page, Post, statusText } from "@/lib/types";
import ErrorModal from "@/components/ErrorModal";
import FilterPanel, { POST_STATUSES, useFilters } from "@/components/FilterPanel";
import PlatformIcon from "@/components/PlatformIcon";
import Pagination from "@/components/Pagination";
import { Badge, Button, Card, LoadingSpinner, Modal } from "@/components/ui";

const PAGE_SIZE = 15;

const STATUS_VARIANT: Record<string, "default" | "info" | "success" | "danger" | "warning"> = {
  DRAFT: "default",
  NEW: "warning",
  READY_TO_REVIEW: "warning",
  READY_TO_PUBLISH: "info",
  SCHEDULED: "info",
  PUBLISHING: "warning",
  PUBLISHED: "success",
  PARTIALLY_PUBLISHED: "danger",
  FAILED: "danger",
  CANCELLED: "default",
};

export default function ContentPage() {
  const [page, setPage] = useState(1);
  const filters = useFilters(() => setPage(1), "status");
  const [deleteTarget, setDeleteTarget] = useState<Post | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [publishTarget, setPublishTarget] = useState<Post | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  // Creators only ever see their own posts, so who created them isn't shown.
  const showCreator = !!user && (user.roles.includes("ADMIN") || user.roles.includes("PUBLISHER"));
  const { data: creators = [] } = useQuery({
    queryKey: ["posts", "creators"],
    queryFn: async () => (await api.get<{ id: string; name: string }[]>("/posts/creators")).data,
    enabled: showCreator,
  });

  const { data, isLoading } = useQuery({
    queryKey: ["posts", filters.params, page],
    queryFn: async () => (await api.get<Page<Post>>("/posts", { params: { ...filters.params, page, page_size: PAGE_SIZE } })).data,
  });
  const posts = data?.items;

  const deleteMutation = useMutation({
    mutationFn: async (postId: string) => api.delete(`/posts/${postId}`),
    onSuccess: () => {
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
    onError: (err: any) => {
      setDeleteTarget(null);
      setModalError(err?.response?.data?.error?.message ?? "Failed to delete post");
    },
  });

  const publishMutation = useMutation({
    mutationFn: async (postId: string) => (await api.post<Post>(`/posts/${postId}/publish`, { platforms: null })).data,
    onSuccess: (post) => {
      if (post.status === "PUBLISHED") toast.success("Your post is now live.");
      else setModalError("Publishing was not fully successful. Review the Publishing page for details.");
    },
    onError: (err: any) => setModalError(err?.response?.data?.error?.message ?? "Failed to publish post"),
    onSettled: () => {
      setPublishTarget(null);
      for (const key of ["posts", "post", "calendar", "dashboard", "dashboard-upcoming"]) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });

  return (
    <div>
      {viewId && <PostPopup postId={viewId} onClose={() => setViewId(null)} />}
      {publishTarget && (
        <PublishConfirmModal
          title={publishTarget.idea}
          platforms={publishTarget.platforms.map((p) => p.platform)}
          scheduled={!!publishTarget.scheduled_at}
          busy={publishMutation.isPending}
          onConfirm={() => publishMutation.mutate(publishTarget.id)}
          onClose={() => setPublishTarget(null)}
        />
      )}
      {modalError && <ErrorModal message={modalError} onClose={() => setModalError(null)} />}
      <PageHeader title="All Posts" />

      <FilterPanel filters={filters} statuses={POST_STATUSES} searchPlaceholder="Search posts by content..." reportEndpoint="/reports/posts" creators={showCreator ? creators : undefined} />

      <Card padding={false} className="overflow-hidden">
        <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm">
          <thead className="border-b border-gray-100 bg-gray-50 text-xs uppercase text-gray-500">
            <tr>
              <th className="px-2.5 py-3">Idea</th>
              <th className="px-2.5 py-3">Platforms</th>
              <th className="px-2.5 py-3">Status</th>
              <th className="px-2.5 py-3">Created</th>
              <th className="px-2.5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className="px-4 py-6 text-primary-500" colSpan={5}>
                  <LoadingSpinner />
                </td>
              </tr>
            )}
            {!isLoading && posts?.length === 0 && (
              <tr>
                <td className="px-4 py-6 text-gray-400" colSpan={5}>
                  No posts yet. Create your first one.
                </td>
              </tr>
            )}
            {posts?.map((post) => (
              <tr key={post.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50">
                <td className="px-2.5 py-3">
                  <Link to={`/compose/${post.id}`} title={post.idea} className="block w-32 truncate xl:w-40 font-medium text-gray-900 hover:text-primary-700 2xl:w-96">
                    {post.idea}
                  </Link>
                </td>
                <td className="px-2.5 py-3 text-gray-500">
                  <div className="flex items-center gap-1.5">
                    {post.platforms.map((p) => (
                      <PlatformIcon key={p.id} platform={p.platform} />
                    ))}
                  </div>
                </td>
                <td className="px-2.5 py-3">
                  <Badge variant={STATUS_VARIANT[post.status] ?? "default"}>{statusText(post.status)}</Badge>
                  {post.published_by_name && (
                    <div className="mt-1 text-xs text-gray-500">
                      Published by <span className="font-medium text-gray-700">{post.published_by_name}</span>
                    </div>
                  )}
                  {post.scheduled_at && (
                    <div className="mt-1 text-xs text-gray-500">Due {new Date(post.scheduled_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</div>
                  )}
                  {post.status === "PARTIALLY_PUBLISHED" && (
                    <div className="mt-1 text-xs text-red-600">
                      Failed: {post.platforms.filter((p) => p.status === "FAILED").map((p) => p.platform).join(", ")}
                    </div>
                  )}
                </td>
                <td className="whitespace-nowrap px-2.5 py-3 text-gray-500">
                  {showCreator && <div className="font-medium text-gray-700">{post.created_by_name}</div>}
                  <div className="text-xs">{new Date(post.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</div>
                </td>
                <td className="px-2.5 py-3">
                  <div className="flex items-center justify-end gap-1">
                    {isAdmin(user) && post.status === "READY_TO_PUBLISH" && (
                      <Button size="sm" className="mr-1 !gap-1 !px-2.5 !py-1 !text-xs" onClick={() => setPublishTarget(post)}>
                        <Send size={12} /> Publish
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" className="!p-1.5" onClick={() => setViewId(post.id)} aria-label="View" title="View">
                      <Eye size={16} />
                    </Button>
                    {post.status !== "PUBLISHED" && (
                      <Button variant="ghost" size="sm" className="!p-1.5" onClick={() => navigate(`/compose/${post.id}`)} aria-label="Edit" title="Edit">
                        <Pencil size={16} />
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" className="!p-1.5 hover:!bg-red-50 hover:!text-red-600" onClick={() => setDeleteTarget(post)} aria-label="Delete" title="Delete">
                      <Trash2 size={16} />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
        {data && <Pagination page={data.page} pageSize={data.page_size} total={data.total} onPageChange={setPage} />}
      </Card>

      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete post?" size="sm">
        <p className="text-sm text-gray-500">
          "{deleteTarget?.idea}" will be permanently removed. This can't be undone.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" loading={deleteMutation.isPending} onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}>
            {deleteMutation.isPending ? "Deleting..." : "Delete"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
