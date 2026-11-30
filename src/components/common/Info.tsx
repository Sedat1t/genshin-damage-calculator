import { useEffect, useRef, useState } from "react";

/**
 * Round "i" button that opens a small explanation box on click/tap (and on hover with a mouse).
 * Used instead of printing long explanations on the page.
 */
export function Info({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  // close when clicking anywhere else
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
    };
  }, [open]);

  return (
    <span className={`info ${open ? "open" : ""}`} ref={ref}>
      <button
        type="button"
        className="info-btn"
        aria-label="More information"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
      >
        i
      </button>
      <span className="info-pop" role="tooltip">
        {text}
      </span>
    </span>
  );
}
