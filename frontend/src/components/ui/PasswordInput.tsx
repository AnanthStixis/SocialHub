import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import clsx from "clsx";
import { fieldClass } from "./fieldStyles";

/** A password field with a button that shows or hides what was typed. */
export function PasswordInput({ label, helperText, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: string; helperText?: string }) {
  const [visible, setVisible] = useState(false);
  const id = rest.id || rest.name || label.toLowerCase().replace(/\s+/g, "-");
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className={clsx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-gray-700">{label}</label>
      <div className="relative">
        <input {...rest} id={id} type={visible ? "text" : "password"} className={clsx(fieldClass(false, rest.disabled), "w-full pr-11")} />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-gray-400 hover:text-gray-700"
        >
          <Icon size={17} />
        </button>
      </div>
      {helperText && <p className="text-sm text-gray-500">{helperText}</p>}
    </div>
  );
}
