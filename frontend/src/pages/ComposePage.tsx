import { useEffect, useMemo, useRef, useState } from "react";
import PageHeader from "@/components/PageHeader";
import PublishConfirmModal from "@/components/PublishConfirmModal";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "@/lib/toast";
import { Calendar, Clock, Copy, Lock, Send, X } from "lucide-react";
import { format } from "date-fns";
import { api } from "@/lib/api";
import { canPublish, isAdmin, useAuthStore } from "@/store/auth";
import { MediaAsset, Platform, Post } from "@/lib/types";
import { PLATFORM_META, apiErrorMessage } from "@/lib/platforms";
import { htmlToPlain, textToHtml } from "@/lib/richText";
import { Button, Card, LoadingSpinner, Dropdown, Tabs } from "@/components/ui";
import PlatformPreview from "@/components/PlatformPreview";
import PlatformIcon from "@/components/PlatformIcon";
import PlatformSelector from "@/components/compose/PlatformSelector";
import PostEditor from "@/components/compose/PostEditor";
import MediaUploader, { type LinkedMedia } from "@/components/compose/MediaUploader";
import SchedulePicker from "@/components/compose/SchedulePicker";
import AIAssistant from "@/components/compose/AIAssistant";

const RIGHT_TABS = [
  { id: "preview", label: "Preview" },
  { id: "ai", label: "AI Assistant" },
];

// SCHEDULE and PUBLISHED are actions; the other three are saved on the post as they are.
const STATUS_OPTIONS = [
  { value: "NEW", label: "New", creator: true }, // also set automatically by scheduling
  { value: "DRAFT", label: "Draft", creator: true },
  { value: "READY_TO_REVIEW", label: "Ready to Review", creator: true },
  { value: "READY_TO_PUBLISH", label: "Ready to Publish", creator: false },
  { value: "PUBLISHED", label: "Published", creator: false },
  { value: "SCHEDULE", label: "Schedule", creator: true },
];

type Contents = Partial<Record<Platform, string>>;

const deriveIdea = (html: string) => {
  const line = htmlToPlain(html, { styled: false }).trim().split("\n")[0] ?? "";
  return (line.length > 80 ? line.slice(0, 77) + "..." : line) || "New post";
};

// Compose doubles as the editor: /compose creates a post, /compose/:postId edits one.
// Inside a popup it is given the post and `onClose`, and closes instead of changing page.
export default function ComposePage({ embeddedPostId, onClose }: { embeddedPostId?: string; onClose?: () => void }) {
  const params = useParams<{ postId?: string }>();
  const postId = embeddedPostId ?? params.postId;
  const navigate = useNavigate();
  const leave = (to: string) => (onClose ? onClose() : navigate(to));
  const queryClient = useQueryClient();

  // Each platform keeps its own text (HTML); `editing` is the platform whose text is in the editor.
  const [contents, setContents] = useState<Contents>({});
  const [editingPick, setEditingPick] = useState<Platform | null>(null);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [linkedMedia, setLinkedMedia] = useState<LinkedMedia[]>([]);
  const [existingMedia, setExistingMedia] = useState<MediaAsset[]>([]);
  const [removedMediaIds, setRemovedMediaIds] = useState<string[]>([]);
  const [scheduledAt, setScheduledAt] = useState<Date | null>(null);
  const [usedAI, setUsedAI] = useState(false);
  const [status, setStatus] = useState(""); // nothing is chosen for the user
  const [storyBoard, setStoryBoard] = useState("");
  const user = useAuthStore((s) => s.user);
  const publisher = canPublish(user);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [rightTab, setRightTab] = useState("preview");
  const [busy, setBusy] = useState<boolean>(false);

  const { data: post, isLoading: loadingPost, error: loadError } = useQuery({
    queryKey: ["post", postId],
    queryFn: async () => (await api.get<Post>(`/posts/${postId}`)).data,
    enabled: !!postId,
  });

  // Fill the form once per loaded post (not on every background refetch).
  const hydratedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!post || hydratedFor.current === post.id) return;
    hydratedFor.current = post.id;
    const rows = post.platforms;
    setPlatforms([...new Set(rows.map((r) => r.platform))]);
    const loaded: Contents = {};
    for (const r of rows) if (!(r.platform in loaded)) loaded[r.platform] = r.content ?? "";
    setContents(loaded);
    setEditingPick(null);
    setStatus(post.status === "SCHEDULED" ? "SCHEDULE" : post.status);
    setExistingMedia(post.media);
    setRemovedMediaIds([]);
    if (post.scheduled_at) {
      setScheduledAt(new Date(post.scheduled_at));
    }
    setUsedAI(post.creation_mode === "AI");
    setStoryBoard(post.story_board ?? "");
  }, [post, navigate]);

  // Published posts can be viewed but not changed.
  const readOnly = post?.status === "PUBLISHED";
  const lock = readOnly ? ({ inert: "" } as Record<string, string>) : {};

  const failedPlatforms = post?.platforms.filter((p) => p.status === "FAILED").map((p) => p.platform) ?? [];
  // Once some platforms are live, only the failed ones can still be changed.
  const partiallyPublished = post?.status === "PARTIALLY_PUBLISHED" && failedPlatforms.length > 0;

  // A partly published post can only be published again; a published one not at all.
  const options = readOnly
    ? STATUS_OPTIONS.filter((o) => o.value === "PUBLISHED")
    : STATUS_OPTIONS.filter((o) => (publisher || o.creator) && (!partiallyPublished || o.value === "PUBLISHED"));
  const choice = options.some((o) => o.value === status) ? status : "";

  const firstNewImage = useMemo(() => files.find((f) => f.type.startsWith("image/")), [files]);
  const [newImageUrl, setNewImageUrl] = useState<string>();
  useEffect(() => {
    if (!firstNewImage) return setNewImageUrl(undefined);
    const url = URL.createObjectURL(firstNewImage);
    setNewImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [firstNewImage]);
  const existingImage = existingMedia.find((m) => m.media_type === "image")?.file_url;
  const linkedImage = linkedMedia.find((m) => m.media_type === "image")?.url;
  const previewImage = newImageUrl ?? linkedImage ?? existingImage;

  const editing = editingPick && platforms.includes(editingPick) ? editingPick : platforms[0];
  const content = (editing && contents[editing]) || "";
  const plainOf = (p: Platform) => htmlToPlain(contents[p] ?? "");
  const setContent = (html: string) => {
    if (editing) setContents((prev) => ({ ...prev, [editing]: html }));
  };

  // A newly selected platform starts from the text currently in the editor; edit it independently afterwards.
  function handlePlatformsChange(next: Platform[]) {
    const added = next.filter((p) => !platforms.includes(p));
    if (added.length && content) {
      setContents((prev) => {
        const copy = { ...prev };
        for (const p of added) if (!htmlToPlain(copy[p] ?? "").trim()) copy[p] = content;
        return copy;
      });
    }
    setPlatforms(next);
  }

  function copyToAll() {
    setContents((prev) => ({ ...prev, ...Object.fromEntries(platforms.map((p) => [p, content])) }));
    toast.success("Your text has been applied to all selected platforms.");
  }

  function invalidateAll(id?: string) {
    for (const key of ["posts", "calendar", "dashboard", "dashboard-upcoming"]) queryClient.invalidateQueries({ queryKey: [key] });
    if (id) queryClient.invalidateQueries({ queryKey: ["post", id] });
  }

  async function uploadFiles(id: string) {
    for (const file of files) {
      const form = new FormData();
      form.append("file", file);
      await api.post(`/posts/${id}/media`, form, { headers: { "Content-Type": "multipart/form-data" } });
    }
    for (const link of linkedMedia) await api.post(`/posts/${id}/media/url`, link);
  }

  // Targets every connected Page/account of each platform (null = "all connected").
  async function bindAllAccounts(id: string, list: Platform[]) {
    for (const p of list) await api.put(`/posts/${id}/platforms/${p}/accounts`, { social_account_ids: null });
  }

  // Create or update the post so the server matches the form. Returns the post id.
  async function persist(newStatus?: string, forSchedule = false): Promise<string> {
    if (!postId || !post) {
      const { data: created } = await api.post<Post>("/posts", {
        idea: deriveIdea(contents[platforms[0]] ?? ""),
        creation_mode: usedAI ? "AI" : "MANUAL",
        platforms,
        status: newStatus,
        for_schedule: forSchedule,
        story_board: storyBoard,
        manual_content: Object.fromEntries(platforms.map((p) => [p, contents[p] ?? ""])),
      });
      await bindAllAccounts(created.id, platforms);
      await uploadFiles(created.id);
      return created.id;
    }

    const existing = [...new Set(post.platforms.map((r) => r.platform))];
    if (!partiallyPublished) {
      for (const p of platforms.filter((p) => !existing.includes(p))) await api.post(`/posts/${postId}/platforms/${p}`);
      for (const p of existing.filter((p) => !platforms.includes(p))) await api.delete(`/posts/${postId}/platforms/${p}`);
    }
    const editable = partiallyPublished ? failedPlatforms : platforms;
    for (const p of editable) {
      const hashtags = post.platforms.find((r) => r.platform === p)?.hashtags ?? [];
      await api.put(`/posts/${postId}/platforms/${p}`, { content: contents[p] ?? "", hashtags });
    }
    // Rows not yet tied to a specific Page/account (new or legacy) publish to every connected account.
    const unbound = platforms.filter((p) => !existing.includes(p) || post.platforms.some((r) => r.platform === p && !r.social_account_id));
    await bindAllAccounts(postId, unbound);
    for (const id of removedMediaIds) await api.delete(`/posts/${postId}/media/${id}`);
    await uploadFiles(postId);
    // Last, because changing the status can move the post out of a Publisher's view.
    await api.put(`/posts/${postId}`, { idea: deriveIdea(contents[platforms[0]] ?? ""), status: newStatus, story_board: storyBoard });
    return postId;
  }

  // `publishNow` is the header button: it publishes whatever status is selected and stays on the post.
  async function handleSubmit(publishNow = false) {
    const action = publishNow ? "PUBLISHED" : choice;
    if (platforms.length === 0) return toast.error("Please select at least one platform to continue.");
    // A draft may be unfinished; everything else needs content that fits.
    if (action !== "DRAFT") {
      const empty = platforms.find((p) => !plainOf(p).trim());
      if (empty) {
        setEditingPick(empty);
        return toast.error(`Please add content for ${PLATFORM_META[empty].name} before continuing.`);
      }
      const over = platforms.find((p) => plainOf(p).length > PLATFORM_META[p].maxChars);
      if (over) return toast.error(`Your ${PLATFORM_META[over].name} post exceeds the platform's character limit.`);
    }
    if (action === "SCHEDULE") {
      if (!scheduledAt) return toast.error("Please choose a date and time to schedule this post.");
      if (scheduledAt.getTime() <= Date.now()) return toast.error("The scheduled time must be in the future.");
    }

    setBusy(true);
    let id: string | null = null;
    try {
      const saved = ["SCHEDULE", "PUBLISHED"].includes(action) ? undefined : action;
      id = await persist(saved, action === "SCHEDULE");
      if (action === "SCHEDULE" && scheduledAt) {
        await api.post(`/posts/${id}/schedule`, {
          scheduled_at: scheduledAt.toISOString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
        invalidateAll(id);
        toast.success("Scheduled as New. It publishes once marked Ready to Publish.");
        leave("/calendar");
      } else if (action === "PUBLISHED") {
        const { data } = await api.post<Post>(`/posts/${id}/publish`, { platforms: partiallyPublished ? failedPlatforms : null });
        if (publishNow) {
          // Reload the form from the server so the new status shows.
          setFiles([]);
          setLinkedMedia([]);
          hydratedFor.current = null;
        }
        invalidateAll(id);
        if (data.status === "PUBLISHED") {
          toast.success("Your post is now live.");
          if (!publishNow) leave("/calendar");
          else if (!postId) navigate(`/compose/${id}`, { replace: true });
        } else {
          toast.error("Publishing was not fully successful. Review the Publishing page for details.");
          if (!onClose) navigate(`/compose/${id}`, { replace: true });
          hydratedFor.current = null;
        }
      } else {
        invalidateAll(id);
        toast.success("Your post has been saved.");
        leave("/posts");
      }
    } catch (err) {
      toast.error(apiErrorMessage(err, "We couldn't submit your post. Please try again."));
      // The post now exists server-side; move to its edit URL so a retry updates it instead of duplicating it.
      if (id && !postId) navigate(`/compose/${id}`, { replace: true });
    } finally {
      setBusy(false);
      setConfirmPublish(false);
    }
  }

  // Apply AI text only to the platform it was written for (or the one being edited).
  function handleUseAI(text: string, platform?: Platform) {
    const target = platform ?? editing;
    if (!target) return toast.error("Please select a platform first.");
    setContents((prev) => ({ ...prev, [target]: textToHtml(text) }));
    if (!platforms.includes(target)) setPlatforms((prev) => [...prev, target]);
    setEditingPick(target);
    setUsedAI(true);
    toast.success(`AI content applied to ${PLATFORM_META[target].name}.`);
  }

  const publishNowButton = isAdmin(user) && !readOnly && (
    <Button variant="publish" onClick={() => setConfirmPublish(true)} disabled={busy || platforms.length === 0} className="h-[42px] shrink-0 justify-center">
      <Send size={16} /> Publish Now
    </Button>
  );

  if (postId && loadingPost) return <LoadingSpinner size="lg" className="text-primary-500" />;
  if (postId && loadError) return <p className="text-sm text-red-600">Could not load this post.</p>;

  return (
    <div className="mx-auto max-w-7xl">
      {!onClose && (
        <PageHeader
          title={readOnly ? "View Post" : postId ? "Edit Post" : "Create Post"}
          description={readOnly ? "This post has been published, so it is read-only." : postId ? "Update your post, choose its status and submit" : "Create and schedule posts across your connected platforms"}
        />
      )}
      {confirmPublish && (
        <PublishConfirmModal
          title={post?.idea ?? deriveIdea(contents[platforms[0]] ?? "")}
          platforms={partiallyPublished ? failedPlatforms : platforms}
          scheduled={!!post?.scheduled_at}
          busy={busy}
          onConfirm={() => handleSubmit(true)}
          onClose={() => setConfirmPublish(false)}
        />
      )}

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <div className="w-full min-w-0 space-y-5 lg:flex-[65]">
          {readOnly && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <Lock size={16} /> Published — editing and publishing are disabled.
            </div>
          )}
          {post?.scheduled_at && !readOnly && (
            <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
              <Clock size={16} className="mt-0.5 shrink-0" />
              Scheduled for {format(new Date(post.scheduled_at), "EEE, MMM d, yyyy 'at' h:mm a")}. It publishes only if it is Ready to Publish by then; otherwise it fails.
            </div>
          )}
          <div className={readOnly ? "space-y-5 opacity-70" : "space-y-5"} {...lock}>
          <Card>
            <Card.Header>
              <h2 className="text-sm font-semibold text-gray-900">Select Platforms</h2>
            </Card.Header>
            <div className={partiallyPublished ? "pointer-events-none opacity-60" : undefined}>
              <PlatformSelector selected={platforms} onChange={handlePlatformsChange} />
            </div>
            {partiallyPublished && (
              <p className="mt-2 text-xs text-gray-500">
                Already published to some platforms. Only the failed ones ({failedPlatforms.map((p) => PLATFORM_META[p].name).join(", ")}) can be changed.
              </p>
            )}
          </Card>

          <Card>
            <Card.Header>
              <h2 className="text-sm font-semibold text-gray-900">Post Content</h2>
            </Card.Header>
            {platforms.length > 0 ? (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1 rounded-lg bg-gray-100 p-1">
                    {platforms.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setEditingPick(p)}
                        className={`flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                          editing === p ? "bg-white text-primary-700 shadow-sm" : "text-gray-500 hover:text-gray-700"
                        }`}
                      >
                        <PlatformIcon platform={p} size={12} />
                        {PLATFORM_META[p].name}
                        {!plainOf(p).trim() && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" title="No content yet" />}
                      </button>
                    ))}
                  </div>
                  {platforms.length > 1 && (
                    <Button variant="ghost" size="sm" onClick={copyToAll} title="Copy this text to every selected platform">
                      <Copy size={14} /> Apply to all
                    </Button>
                  )}
                </div>
                <PostEditor content={content} onChange={setContent} />
              </>
            ) : (
              <p className="py-6 text-center text-sm text-gray-400">Select a platform to start writing</p>
            )}
          </Card>

          <Card>
            <Card.Header>
              <h2 className="text-sm font-semibold text-gray-900">Media</h2>
            </Card.Header>
            {existingMedia.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {existingMedia.map((m) => (
                  <div key={m.id} className="group relative h-16 w-16 overflow-hidden rounded-lg border border-gray-200">
                    {m.media_type === "image" ? (
                      <img src={m.file_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <video src={m.file_url} className="h-full w-full object-cover" />
                    )}
                    <button
                      type="button"
                      aria-label="Remove media"
                      onClick={() => {
                        setExistingMedia((prev) => prev.filter((x) => x.id !== m.id));
                        setRemovedMediaIds((prev) => [...prev, m.id]);
                      }}
                      className="absolute right-0.5 top-0.5 cursor-pointer rounded-full bg-black/60 p-0.5 text-white opacity-0 group-hover:opacity-100"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <MediaUploader files={files} onChange={setFiles} links={linkedMedia} onLinksChange={setLinkedMedia} onReject={(m) => toast.error(m)} />
          </Card>

          <Card>
            <Card.Header>
              <h2 className="text-sm font-semibold text-gray-900">Story Board</h2>
              <p className="mt-0.5 text-xs text-gray-500">Internal reference for your team. It is never published.</p>
            </Card.Header>
            <textarea
              aria-label="Story Board"
              value={storyBoard}
              onChange={(e) => setStoryBoard(e.target.value)}
              rows={5}
              maxLength={5000}
              placeholder="Notes about the image, video or idea: scenes, references, links..."
              className="w-full resize-y rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
            />
          </Card>

          </div>

          {/* Status on its own shares a row with the button; scheduling adds a date and moves the button to a footer. */}
          <Card className="!p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
              <div className="flex flex-col gap-1.5 sm:min-w-52 sm:flex-1">
                <span className="text-sm font-semibold text-gray-900">Status</span>
                <Dropdown label="Status" placeholder="Select status" options={options} value={choice} disabled={readOnly} onChange={setStatus} />
              </div>
              {choice === "SCHEDULE" && <SchedulePicker scheduledAt={scheduledAt} onChange={setScheduledAt} />}
              {(choice || isAdmin(user)) && choice !== "SCHEDULE" && !readOnly && (
                <div className="flex gap-3 [&>button]:flex-1 sm:[&>button]:min-w-36">
                  <Button onClick={() => handleSubmit()} loading={busy} disabled={busy || !choice} className="h-[42px] justify-center">
                    <Send size={16} /> Submit
                  </Button>
                  {publishNowButton}
                </div>
              )}
            </div>
            {choice === "SCHEDULE" && (
              <div className="mt-4 flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-2 text-sm text-gray-500">
                  <Clock size={15} className="shrink-0 text-primary-600" />
                  {scheduledAt ? format(scheduledAt, "EEE, MMM d, yyyy 'at' h:mm a") : "It starts as New and needs review"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {publishNowButton}
                  <Button onClick={() => handleSubmit()} loading={busy} disabled={busy} className="h-[42px] shrink-0 justify-center">
                    <Calendar size={16} /> {post?.scheduled_at ? "Reschedule Post" : "Schedule Post"}
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>

        <div className="w-full min-w-0 lg:sticky lg:top-0 lg:flex-[35]">
          <Card>
            <Tabs tabs={readOnly ? RIGHT_TABS.filter((t) => t.id === "preview") : RIGHT_TABS} activeTab={readOnly ? "preview" : rightTab} onChange={setRightTab} />
            <div className="mt-4">
              {rightTab === "preview" &&
                (editing ? (
                  <div className="space-y-4">
                    {platforms.length > 1 && (
                      <div className="flex gap-1 rounded-lg bg-gray-100 p-1">
                        {platforms.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setEditingPick(p)}
                            className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                              editing === p ? "bg-white text-primary-700 shadow-sm" : "text-gray-500"
                            }`}
                          >
                            <PlatformIcon platform={p} size={12} />
                            {PLATFORM_META[p].name}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex justify-center">
                      <PlatformPreview
                        platform={editing}
                        content={htmlToPlain(content) || "Your content will appear here..."}
                        hashtags={[]}
                        mediaUrl={previewImage}
                      />
                    </div>
                  </div>
                ) : (
                  <p className="py-8 text-center text-sm text-gray-400">Select a platform to see a live preview</p>
                ))}
              {/* Stay mounted while hidden so generated results survive switching to Preview and back. */}
              <div hidden={rightTab !== "ai"}>
                <AIAssistant
                  content={htmlToPlain(content, { styled: false })}
                  activePlatform={editing}
                  selectedPlatforms={platforms}
                  onUseContent={handleUseAI}
                />
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
