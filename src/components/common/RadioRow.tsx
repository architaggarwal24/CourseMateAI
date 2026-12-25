import { useRef, type ReactNode } from "react";
import { arrowStep } from "@/lib/keys";

/** A radio group of buttons: one tab stop, the arrow keys move the choice, and a pick applies at once. */
export default function RadioRow<T extends string>({ label, value, options, onChoose, className, optionClass }: {
  label: string; value: NoInfer<T>; options: readonly { value: T; face: ReactNode }[]; onChoose(value: NoInfer<T>): void; className: string; optionClass: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div role="radiogroup" aria-label={label} className={className}>
      {options.map((o, i) => (
        <button key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={value === o.value} tabIndex={value === o.value ? 0 : -1}
          className={optionClass} data-value={o.value} onClick={() => onChoose(o.value)}
          onKeyDown={(e) => {
            const step = arrowStep(e.key);
            if (!step) return;
            e.preventDefault();
            const next = (i + step + options.length) % options.length;
            onChoose(options[next].value);
            refs.current[next]?.focus();
          }}>
          {o.face}
        </button>
      ))}
    </div>
  );
}
