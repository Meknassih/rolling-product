"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/inputs";

interface Props {
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  /** false hides the cancel button (information only). */
  showCancel?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Modal confirmation built on the native <dialog>. Esc or backdrop click cancels. */
export default function ConfirmDialog({ open, title, message, confirmLabel = "Confirm", danger = true, showCancel = true, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="m-auto w-[min(28rem,90vw)] rounded-lg border border-border bg-surface p-0 text-text backdrop:bg-black/60"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="flex flex-col gap-4 p-5">
        <h2 id={titleId} className="text-base font-semibold">
          {title}
        </h2>
        <div className="text-sm text-muted">{message}</div>
        <div className="flex justify-end gap-2">
          {showCancel && (
            <Button onClick={onCancel} autoFocus>
              Cancel
            </Button>
          )}
          <Button variant={danger ? "danger" : "default"} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
