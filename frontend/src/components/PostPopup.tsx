import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { api } from "@/lib/api";
import { Post, statusText } from "@/lib/types";
import { PLATFORM_META } from "@/lib/platforms";
import { htmlToPlain } from "@/lib/richText";
import PlatformIcon from "@/components/PlatformIcon";
import ComposePage from "@/pages/ComposePage";
import { Button, LoadingSpinner, Modal } from "@/components/ui";

const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-widest text-gray-400">{label}</dt>
      <dd className="mt-1 text-sm font-medium text-gray-900">{value}</dd>
    </div>
  );
}

/** A post's details in a popup, with Edit switching to the full editor in the same popup. */
export default function PostPopup({ postId, onClose }: { postId: string; onClose: () => void }) {
  const [editing, setEditing] = useState(false);
  const { data: post, error } = useQuery({
    queryKey: ["post", postId],
    queryFn: async () => (await api.get<Post>(`/posts/${postId}`)).data,
  });
  // One entry per platform, even when it goes to several accounts.
  const platforms = post ? [...new Map(post.platforms.map((p) => [p.platform, p])).values()] : [];

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={editing ? "Edit Post" : "Post details"}
      size={editing ? "full" : "lg"}
      closeButtonOnly={editing}
      bodyClassName={editing ? "rounded-b-xl bg-gray-50" : undefined}
    >
      {editing ? (
        <ComposePage embeddedPostId={postId} onClose={onClose} />
      ) : !post ? (
        error ? <p className="text-sm text-red-600">Could not load this post.</p> : <LoadingSpinner size="lg" className="text-primary-500" />
      ) : (
        <div className="space-y-5">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Detail label="Status" value={statusText(post.status).replace(/_/g, " ")} />
            <Detail label="Created by" value={post.created_by_name || "—"} />
            <Detail label="Created" value={when(post.created_at)} />
            {post.published_by_name && <Detail label="Published by" value={post.published_by_name} />}
            {post.scheduled_at && <Detail label="Scheduled for" value={when(post.scheduled_at)} />}
          </dl>

          {platforms.map((p) => (
            <div key={p.platform} className="rounded-xl border border-gray-200 p-4">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-900">
                <PlatformIcon platform={p.platform} size={14} /> {PLATFORM_META[p.platform].name}
              </p>
              <p className="whitespace-pre-wrap break-words text-sm text-gray-700">{htmlToPlain(p.content ?? "") || "No content yet"}</p>
              {p.error_message && <p className="mt-2 text-xs text-red-600">{p.error_message}</p>}
            </div>
          ))}

          {post.story_board && (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-gray-400">Story Board (internal)</p>
              <p className="whitespace-pre-wrap break-words rounded-xl bg-gray-50 p-4 text-sm text-gray-700">{post.story_board}</p>
            </div>
          )}

          {post.media.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-gray-400">Media</p>
              <div className="flex flex-wrap gap-2">
                {post.media.map((m) => (
                  <a key={m.id} href={m.file_url} target="_blank" rel="noreferrer" className="block h-24 w-24 overflow-hidden rounded-lg border border-gray-200">
                    {m.media_type === "image" ? (
                      <img src={m.file_url} alt={m.file_name} className="h-full w-full object-cover" />
                    ) : (
                      <video src={m.file_url} className="h-full w-full object-cover" />
                    )}
                  </a>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            {post.status !== "PUBLISHED" && (
              <Button onClick={() => setEditing(true)}>
                <Pencil size={15} /> Edit
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
