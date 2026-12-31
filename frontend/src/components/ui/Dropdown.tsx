import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";
import clsx from "clsx";
import { fieldClass } from "./fieldStyles";

export interface DropdownOption {
  value: string;
  label: string;
  dot?: string; // Tailwind background class for the coloured marker
}

/** A select whose open list follows the app's styling, which a native <select> can't. */
export function Dropdown({
  label,
  options,
  value,
  onChange,
  placeholder = "Select",
  disabled,
  className,
}: {
  label: string;
  options: DropdownOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  // Bring the list into view when it opens near the bottom of the page.
  useEffect(() => {
    if (open) list.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  function show() {
    setHighlight(Math.max(options.findIndex((o) => o.value === value), 0));
    setOpen(true);
  }

  function pick(next: string) {
    onChange(next);
    setOpen(false);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape" || e.key === "Tab") return setOpen(false);
    if (!["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) return;
    e.preventDefault();
    if (!open) return show();
    if (e.key === "ArrowDown") setHighlight((h) => (h + 1) % options.length);
    else if (e.key === "ArrowUp") setHighlight((h) => (h - 1 + options.length) % options.length);
    else if (options[highlight]) pick(options[highlight].value);
  }

  return (
    <div ref={box} className={clsx("relative", className)}>
      <button
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={clsx(fieldClass(false, disabled), "flex items-center justify-between gap-3 text-left", !disabled && "cursor-pointer")}
      >
        <span className={clsx("flex items-center gap-2 truncate font-medium", !selected && "text-gray-400")}>
          {selected?.dot && <span className={clsx("h-2 w-2 shrink-0 rounded-full", selected.dot)} />}
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown size={16} className={clsx("shrink-0 text-gray-400 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul ref={list} role="listbox" aria-label={label} className="absolute left-0 right-0 z-30 mt-2 max-h-72 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-xl">
          {options.map((o, i) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              onMouseEnter={() => setHighlight(i)}
              onClick={() => pick(o.value)}
              className={clsx(
                "flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium",
                o.value === value ? "text-primary-700" : "text-gray-700",
                i === highlight && "bg-primary-50",
              )}
            >
              {o.dot && <span className={clsx("h-2 w-2 shrink-0 rounded-full", o.dot)} />}
              <span className="flex-1 truncate">{o.label}</span>
              {o.value === value && <Check size={15} className="shrink-0 text-primary-600" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
