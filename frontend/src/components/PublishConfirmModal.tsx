import { Send } from "lucide-react";
import { Platform } from "@/lib/types";
import { PLATFORM_META } from "@/lib/platforms";
import { Button, Modal } from "@/components/ui";

/** Publishing posts to the live accounts and can't be taken back, so it is confirmed first. */
export default function PublishConfirmModal({
  title,
  platforms,
  scheduled,
  busy,
  onConfirm,
  onClose,
}: {
  title: string;
  platforms: Platform[];
  scheduled: boolean;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal isOpen onClose={() => !busy && onClose()} title="Publish now?" size="sm">
      <p className="text-sm text-gray-500">
        "{title}" will be posted to {[...new Set(platforms)].map((p) => PLATFORM_META[p].name).join(", ")} right away. This can't be undone.
        {scheduled && " Its schedule will be cancelled."}
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button loading={busy} disabled={busy} onClick={onConfirm}>
          {!busy && <Send size={15} />} {busy ? "Publishing..." : "Publish now"}
        </Button>
      </div>
    </Modal>
  );
}
