import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { errorMessage } from "../lib/api";
import { CloseIcon } from "./Icons";

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}

/**
 * A dialog built on the native <dialog> element: focus is trapped inside,
 * Escape closes it, and so does clicking the dim backdrop. Content only
 * mounts while open, so every form starts fresh.
 */
export function Modal({ open, title, onClose, children, wide }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Start on the main field (marked data-autofocus), else the first field, instead of the close button.
      dialog.querySelector<HTMLElement>("[data-autofocus], input, select, textarea")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`modal${wide ? " wide" : ""}`}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="modal-body">
          <header className="modal-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon size={18} />
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Runs an async action with a busy flag and a friendly error message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (fn: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setError("");
    try {
      await fn();
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { busy, error, setError, run };
}

export function FormError({ message }: { message: string }) {
  return (
    <p className="form-message" role="alert">
      {message}
    </p>
  );
}
