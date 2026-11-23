"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MoveHorizontal } from "lucide-react";

export function PageHeader({ title, description, children }: { title: string; description: ReactNode; children?: ReactNode }) {
  return <section className="admin-page-heading">
    <div><h1>{title}</h1><p>{description}</p></div>
    {children && <div className="admin-heading-actions">{children}</div>}
  </section>;
}

export function TableRegion({ label, children, busy = false }: { label: string; children: ReactNode; busy?: boolean }) {
  return <div className="admin-table-container">
    <p className="admin-scroll-hint"><MoveHorizontal size={16} aria-hidden="true" />Cuộn ngang để xem đầy đủ bảng</p>
    <div className="admin-table-scroll" role="region" aria-label={label} aria-busy={busy} tabIndex={0}>
      <fieldset disabled={busy} className="admin-table-fields">{children}</fieldset>
    </div>
  </div>;
}

export function Dialog({ label, onClose, children, className = "", busy = false, feedback }: {
  label: string; onClose: () => void; children: ReactNode; className?: string; busy?: boolean; feedback?: string | null;
}) {
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const pending = useRef(busy);
  useEffect(() => { close.current = onClose; pending.current = busy; }, [onClose, busy]);
  useEffect(() => {
    const root = document.createElement("div");
    root.className = "admin-dialog-root";
    document.body.appendChild(root);
    setPortal(root);
    return () => root.remove();
  }, []);
  useEffect(() => {
    if (!portal) return;
    const previous = document.activeElement as HTMLElement | null;
    const shell = document.getElementById("admin-shell");
    const priorInert = shell?.inert ?? false;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (shell) shell.inert = true;
    const focusable = () => Array.from(panel.current?.querySelectorAll<HTMLElement>(
      'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]',
    ) ?? []).filter(element => element.getClientRects().length > 0);
    (focusable()[0] ?? panel.current)?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault(); event.stopPropagation();
        if (!pending.current) close.current();
      }
      if (event.key === "Tab") {
        const items = focusable();
        if (!items.length) { event.preventDefault(); panel.current?.focus(); return; }
        if (event.shiftKey && (document.activeElement === items[0] || document.activeElement === panel.current)) {
          event.preventDefault(); items[items.length - 1].focus();
        } else if (!event.shiftKey && (document.activeElement === items[items.length - 1] || document.activeElement === panel.current)) {
          event.preventDefault(); items[0].focus();
        }
      }
    };
    document.addEventListener("keydown", keyboard, true);
    return () => {
      document.removeEventListener("keydown", keyboard, true);
      document.body.style.overflow = overflow;
      if (shell) shell.inert = priorInert;
      if (previous?.isConnected) previous.focus();
    };
  }, [portal]);
  if (!portal) return null;
  return createPortal(<div className={`admin-dialog-overlay ${className.includes("admin-drawer") ? "admin-drawer-overlay" : ""}`}>
    <div ref={panel} className={`admin-dialog ${className}`} role="dialog" aria-modal="true" aria-label={label} aria-busy={busy} tabIndex={-1}>
      {feedback && <p role="alert" className="admin-form-error">{feedback}</p>}
      {children}
    </div>
  </div>, portal);
}
