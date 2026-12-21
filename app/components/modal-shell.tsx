"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";

type ModalShellProps = {
  title: ReactNode;
  titleId: string;
  eyebrow?: ReactNode;
  description?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  closeDisabled?: boolean;
  dismissOnBackdrop?: boolean;
  className?: string;
  backdropClassName?: string;
  headerClassName?: string;
  bodyClassName?: string;
  footer?: ReactNode;
  footerClassName?: string;
  header?: ReactNode;
  overlay?: ReactNode;
  children: ReactNode;
};

export default function ModalShell({
  title,
  titleId,
  eyebrow,
  description,
  onClose,
  closeLabel = "Close dialog",
  closeDisabled = false,
  dismissOnBackdrop = true,
  className = "",
  backdropClassName = "",
  headerClassName = "",
  bodyClassName = "",
  footer,
  footerClassName = "",
  header,
  overlay,
  children,
}: ModalShellProps) {
  return (
    <div
      className={`modal-backdrop${backdropClassName ? ` ${backdropClassName}` : ""}`}
      onMouseDown={(event) => {
        if (dismissOnBackdrop && !closeDisabled && event.target === event.currentTarget) onClose?.();
      }}
    >
      <section
        className={`modal-card modal-shell flex max-h-[min(92vh,900px)] w-full max-w-[620px] flex-col overflow-hidden rounded-[14px] p-0${className ? ` ${className}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={closeDisabled || undefined}
      >
        {header
          ? <header className={`modal-shell-header flex-none border-b border-app-border bg-white px-6 pb-4 pt-5 max-[560px]:px-[18px] max-[560px]:pb-[14px] max-[560px]:pt-[18px] dark:border-neutral-800 dark:bg-neutral-950 ${headerClassName}`}>{header}</header>
          : <header className={`modal-shell-header flex-none border-b border-app-border bg-white px-6 pb-4 pt-5 max-[560px]:px-[18px] max-[560px]:pb-[14px] max-[560px]:pt-[18px] dark:border-neutral-800 dark:bg-neutral-950 ${headerClassName}`}>
              <div className="modal-heading m-0 flex items-start gap-3.5">
                <div>
                  {eyebrow && <span className="eyebrow">{eyebrow}</span>}
                  <h2 className="text-neutral-800 dark:text-neutral-100" id={titleId}>{title}</h2>
                  {description && <p className="max-w-[600px] leading-6 text-neutral-500 dark:text-neutral-400">{description}</p>}
                </div>
                {onClose && <button className="icon-button" aria-label={closeLabel} disabled={closeDisabled} onClick={onClose} type="button"><X size={19} /></button>}
              </div>
            </header>}
        <div className={`modal-shell-body min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-color:#bec8d3_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:h-[7px] [&::-webkit-scrollbar]:w-[7px] [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-neutral-400 dark:[&::-webkit-scrollbar-thumb]:bg-neutral-700 ${bodyClassName}`}>
          <div className={`modal-shell-content w-full min-w-0 px-6 pb-[22px] pt-[18px] max-[560px]:px-[18px] max-[560px]:pb-[18px] max-[560px]:pt-4 ${bodyClassName}`}>
            {children}
          </div>
        </div>
        {footer && <footer className={`modal-shell-footer flex-none border-t border-app-border bg-white px-6 pb-[18px] pt-3.5 max-[560px]:px-[18px] max-[560px]:pb-4 max-[560px]:pt-3 dark:border-neutral-800 dark:bg-neutral-950 ${footerClassName}`}>{footer}</footer>}
        {overlay}
      </section>
    </div>
  );
}
