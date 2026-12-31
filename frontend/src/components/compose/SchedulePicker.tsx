import { format } from "date-fns";
import { Input } from "@/components/ui";

// datetime-local wants "yyyy-MM-ddTHH:mm" in local time.
const toInputValue = (d: Date | null) => (d ? format(d, "yyyy-MM-dd'T'HH:mm") : "");

export default function SchedulePicker({
  scheduledAt,
  onChange,
}: {
  scheduledAt: Date | null;
  onChange: (d: Date | null) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5 sm:flex-1">
      <span className="text-sm font-semibold text-gray-900">Date and time</span>
      <Input
        type="datetime-local"
        aria-label="Schedule date and time"
        min={toInputValue(new Date())}
        value={toInputValue(scheduledAt)}
        onChange={(e) => onChange(e.target.value ? new Date(e.target.value) : null)}
      />
    </div>
  );
}
