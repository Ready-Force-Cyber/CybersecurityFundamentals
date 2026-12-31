import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A button for something that can't be undone. The first press asks; only
 * the "yes" that then appears does it. Moving away or waiting cancels.
 */
export function ConfirmButton({
  children,
  question,
  confirmLabel,
  cancelLabel = "Keep going",
  onConfirm,
  className,
  testId,
}: {
  children: ReactNode;
  /** What is about to happen, in plain words. */
  question: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  className?: string;
  testId?: string;
}) {
  const [asking, setAsking] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!asking) return;
    // Focus the safe choice, so Enter or Space can't confirm by accident.
    keepRef.current?.focus();
    const timer = window.setTimeout(() => setAsking(false), 8000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAsking(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [asking]);

  if (!asking) {
    return (
      <button onClick={() => setAsking(true)} className={className} data-testid={testId}>
        {children}
      </button>
    );
  }
  return (
    <div
      role="alertdialog"
      aria-label={question}
      data-testid={testId ? `${testId}-confirm` : undefined}
      className="w-full rounded-2xl border border-rose-200 bg-rose-50 p-4 flex flex-col sm:flex-row sm:items-center gap-3"
    >
      <p className="flex-1 text-sm font-semibold text-rose-900">{question}</p>
      <div className="flex gap-2 shrink-0">
        <button
          ref={keepRef}
          onClick={() => setAsking(false)}
          className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-300"
        >
          {cancelLabel}
        </button>
        <button
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
          className="px-4 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold hover:bg-rose-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-rose-300"
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
