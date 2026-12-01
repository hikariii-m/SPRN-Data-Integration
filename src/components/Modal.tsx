"use client";

import { useEffect, useRef } from "react";

/** Native <dialog> as a modal: focus trapping, Esc to close and a backdrop come built in. */
export function Modal({
  open,
  onClose,
  labelledBy,
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onClose={onClose}
      className="m-auto w-[min(640px,calc(100vw-32px))] rounded-2xl bg-white p-0 text-ink shadow-xl"
    >
      {open && children}
    </dialog>
  );
}
