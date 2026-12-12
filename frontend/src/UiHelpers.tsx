import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";

/**
 * Accessible Accordion section with clear ChevronDown / ChevronUp state indicator,
 * full-row clickable header (>= 48px touch target), and aria-expanded semantics.
 */
export function AccordionSection({
  title,
  subtitle,
  icon,
  defaultOpen = false,
  className = "eve-subcard",
  onToggle,
  children,
}: {
  title: ReactNode;
  subtitle?: string;
  icon?: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  onToggle?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    onToggle?.(next);
  };
  return (
    <section className={`eve-accordion ${className}${open ? " is-open" : ""}`}>
      <button
        type="button"
        className="eve-accordion-trigger"
        aria-expanded={open}
        onClick={toggle}
      >
        <span className="eve-accordion-title">
          {icon}
          <span>
            <strong>{title}</strong>
            {subtitle && <small className="v2-note">{subtitle}</small>}
          </span>
        </span>
        <span className="eve-accordion-chevron" aria-hidden="true">
          {open ? <ChevronUp /> : <ChevronDown />}
        </span>
      </button>
      {open && <div className="eve-accordion-body">{children}</div>}
    </section>
  );
}

/**
 * Horizontal scroll strip with real interactive ChevronLeft / ChevronRight arrows
 * that automatically appear only when content overflows and hide/disable at scroll bounds.
 */
export function HorizontalScrollStrip({
  ariaLabel,
  className = "",
  role,
  children,
}: {
  ariaLabel: string;
  className?: string;
  role?: string;
  children: ReactNode;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateBounds = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanLeft(el.scrollLeft > 4);
    setCanRight(maxScroll - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    updateBounds();
    const el = trackRef.current;
    if (!el) return;
    el.addEventListener("scroll", updateBounds, { passive: true });
    window.addEventListener("resize", updateBounds);
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(updateBounds);
      observer.observe(el);
    }
    return () => {
      el.removeEventListener("scroll", updateBounds);
      window.removeEventListener("resize", updateBounds);
      observer?.disconnect();
    };
  }, [updateBounds, children]);

  const scrollByAmount = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const delta = Math.max(160, Math.round(el.clientWidth * 0.72)) * direction;
    el.scrollBy({ left: delta, behavior: "smooth" });
  };

  return (
    <div className="eve-hscroll-wrap">
      {canLeft && (
        <button
          type="button"
          className="eve-hscroll-arrow is-left"
          aria-label="Cuộn sang trái"
          onClick={() => scrollByAmount(-1)}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
      )}
      <div
        ref={trackRef}
        className={`eve-hscroll-track ${className}`.trim()}
        aria-label={ariaLabel}
        role={role}
      >
        {children}
      </div>
      {canRight && (
        <button
          type="button"
          className="eve-hscroll-arrow is-right"
          aria-label="Cuộn sang phải"
          onClick={() => scrollByAmount(1)}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
