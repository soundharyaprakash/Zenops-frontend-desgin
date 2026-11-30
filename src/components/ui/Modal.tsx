"use client";

import React, { useEffect, useState, useRef, useId } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";

export interface ModalHeaderProps {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  description?: React.ReactNode;
  onClose?: () => void;
  showCloseButton?: boolean;
  dismissible?: boolean;
  titleId?: string;
  descriptionId?: string;
  children?: React.ReactNode;
  className?: string;
}

export function ModalHeader({
  title,
  subtitle,
  description,
  onClose,
  showCloseButton = true,
  dismissible = true,
  titleId,
  descriptionId,
  children,
  className,
}: ModalHeaderProps) {
  const sub = subtitle || description;
  return (
    <div
      className={cn(
        "flex items-center justify-between px-6 py-4 border-b border-border bg-elevated/40 shrink-0 rounded-t-xl sm:rounded-t-2xl",
        className
      )}
    >
      <div className="min-w-0 flex-1 pr-3">
        {title && (
          <h3
            id={titleId}
            className="text-base sm:text-lg font-bold text-foreground tracking-tight truncate"
          >
            {title}
          </h3>
        )}
        {sub && (
          <p id={descriptionId} className="text-xs sm:text-sm text-secondary mt-0.5 truncate">
            {sub}
          </p>
        )}
        {children}
      </div>
      {showCloseButton && dismissible && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-elevated transition-colors shrink-0"
          aria-label="Close dialog"
        >
          <X className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}
ModalHeader.displayName = "ModalHeader";

export interface ModalBodyProps {
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}

export function ModalBody({ children, className, noPadding = false }: ModalBodyProps) {
  return (
    <div
      className={cn(
        "flex-1 overflow-y-auto overscroll-contain min-h-0 flex flex-col",
        !noPadding && "px-6 py-5 space-y-4",
        className
      )}
    >
      {children}
    </div>
  );
}
ModalBody.displayName = "ModalBody";

export interface ModalFooterProps {
  children?: React.ReactNode;
  link?: React.ReactNode;
  className?: string;
}

export function ModalFooter({ children, link, className }: ModalFooterProps) {
  return (
    <div
      className={cn(
        "px-6 py-3.5 sm:py-4 border-t border-border bg-elevated/20 shrink-0 flex flex-col-reverse sm:flex-row sm:items-center gap-3 rounded-b-xl sm:rounded-b-2xl",
        link ? "sm:justify-between" : "sm:justify-end",
        className
      )}
    >
      {link && <div className="text-xs text-text-muted flex items-center">{link}</div>}
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
        {children}
      </div>
    </div>
  );
}
ModalFooter.displayName = "ModalFooter";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl" | "4xl" | "5xl";
  size?: "sm" | "md" | "lg" | "xl" | "2xl" | "4xl" | "5xl";
  showCloseButton?: boolean;
  dismissible?: boolean;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  noBodyPadding?: boolean;
}

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  description,
  children,
  maxWidth,
  size,
  showCloseButton,
  dismissible = true,
  header,
  footer,
  className,
  bodyClassName,
  noBodyPadding = false,
}: ModalProps) {
  const [mounted, setMounted] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);

  const rawId = useId();
  const titleId = `modal-title-${rawId}`;
  const descId = `modal-desc-${rawId}`;

  const effectiveSize = size || maxWidth || "lg";
  const subText = subtitle || description;
  const effectiveShowCloseButton =
    showCloseButton !== undefined ? showCloseButton : dismissible;

  useEffect(() => {
    setMounted(true);
  }, []);

  // Scroll lock on body
  useEffect(() => {
    if (isOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [isOpen]);

  // Focus trap & Escape listener
  useEffect(() => {
    if (!isOpen) return;

    previousActiveElementRef.current = document.activeElement as HTMLElement;

    // Focus first focusable element
    const timer = setTimeout(() => {
      if (!dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length > 0) {
        focusable[0].focus();
      } else {
        dialogRef.current.focus();
      }
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (dismissible) {
          e.preventDefault();
          onClose();
        }
        return;
      }

      if (e.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);

        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first) {
            last.focus();
            e.preventDefault();
          }
        } else {
          if (document.activeElement === last) {
            first.focus();
            e.preventDefault();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown);
      if (
        previousActiveElementRef.current &&
        typeof previousActiveElementRef.current.focus === "function"
      ) {
        previousActiveElementRef.current.focus();
      }
    };
  }, [isOpen, dismissible, onClose]);

  if (!mounted || !isOpen || typeof document === "undefined") return null;

  const maxWidthStyles: Record<string, string> = {
    sm: "max-w-sm sm:max-w-sm",
    md: "max-w-md sm:max-w-md",
    lg: "max-w-lg sm:max-w-lg",
    xl: "max-w-xl sm:max-w-xl",
    "2xl": "max-w-2xl sm:max-w-2xl",
    "4xl": "max-w-4xl sm:max-w-4xl",
    "5xl": "max-w-5xl sm:max-w-5xl",
  };

  // Detect if children already contains ModalBody or ModalHeader
  const childrenArray = React.Children.toArray(children);
  const hasExplicitHeader = childrenArray.some(
    (c) =>
      React.isValidElement(c) &&
      (c.type === ModalHeader || (c.type as any)?.displayName === "ModalHeader")
  );
  const hasExplicitBody = childrenArray.some(
    (c) =>
      React.isValidElement(c) &&
      (c.type === ModalBody || (c.type as any)?.displayName === "ModalBody")
  );
  const hasExplicitFooter = childrenArray.some(
    (c) =>
      React.isValidElement(c) &&
      (c.type === ModalFooter || (c.type as any)?.displayName === "ModalFooter")
  );

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] overflow-y-auto overscroll-contain flex items-center justify-center p-3 sm:p-5 md:p-8 animate-in fade-in duration-150"
      style={{ margin: 0 }}
    >
      {/* Backdrop overlay */}
      <div
        className={cn(
          "fixed inset-0 bg-black/70 backdrop-blur-xs transition-opacity",
          dismissible ? "cursor-pointer" : "cursor-default"
        )}
        onClick={() => {
          if (dismissible) onClose();
        }}
        aria-hidden="true"
      />

      {/* Modal Dialog Card */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={subText ? descId : undefined}
        tabIndex={-1}
        className={cn(
          "relative w-full bg-surface text-foreground rounded-xl sm:rounded-2xl border border-border-strong shadow-2xl z-10 transition-all pointer-events-auto flex flex-col text-left my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3.5rem)] max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-3.5rem)] overflow-hidden outline-none",
          maxWidthStyles[effectiveSize] || maxWidthStyles.lg,
          className
        )}
      >
        {/* Header: either custom header prop, explicit subcomponent, or auto-rendered title */}
        {header ? (
          <div className="shrink-0">{header}</div>
        ) : !hasExplicitHeader && (title || effectiveShowCloseButton) ? (
          <ModalHeader
            title={title}
            description={subText}
            onClose={onClose}
            showCloseButton={effectiveShowCloseButton}
            dismissible={dismissible}
            titleId={titleId}
            descriptionId={subText ? descId : undefined}
          />
        ) : null}

        {/* Dialog Body */}
        {hasExplicitBody ? (
          <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 flex flex-col">
            {children}
          </div>
        ) : (
          <ModalBody className={bodyClassName} noPadding={noBodyPadding}>
            {children}
          </ModalBody>
        )}

        {/* Footer */}
        {footer ? (
          typeof footer === "object" &&
          React.isValidElement(footer) &&
          (footer.type === ModalFooter ||
            (footer.type as any)?.displayName === "ModalFooter") ? (
            footer
          ) : (
            <ModalFooter>{footer}</ModalFooter>
          )
        ) : null}
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}

// Attach subcomponents for compound syntax: <Modal.Header>, <Modal.Body>, <Modal.Footer>
Modal.Header = ModalHeader;
Modal.Body = ModalBody;
Modal.Footer = ModalFooter;

// Aliases for Dialog terminology: Dialog, DialogHeader, DialogBody, DialogFooter
export const Dialog = Modal;
export const DialogHeader = ModalHeader;
export const DialogBody = ModalBody;
export const DialogFooter = ModalFooter;
