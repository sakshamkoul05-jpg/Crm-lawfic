"use client";

import { useEffect } from "react";

/**
 * Print auto-fit: the print stylesheet lays each .crest-page out at
 * zoom 0.87 with width/height = A4 / 0.87, so a normal invoice + T&C
 * is exactly 2 printed pages. A long document (many line items /
 * deliverables) whose content is taller than that box would clip, so
 * on beforeprint we shrink that page's zoom further until its content
 * fits the A4 box, and restore afterwards. No-op on screen.
 */
const BASE_ZOOM = 0.87;

export function fitPrintPages() {
      document.querySelectorAll<HTMLElement>(".crest-page").forEach((el) => {
        // Measure natural content height at the print layout width
        // (210mm / 0.87) — beforeprint may fire before print media
        // applies, so set the geometry explicitly, then decide zoom.
        el.style.setProperty("zoom", String(BASE_ZOOM), "important");
        el.style.setProperty("width", `calc(210mm / ${BASE_ZOOM})`, "important");
        el.style.setProperty("height", "auto", "important");
        el.style.setProperty("max-height", "none", "important");
        el.style.setProperty("min-height", "0", "important");
        const content = el.scrollHeight;
        const box = (296.6 / 25.4) * 96 / BASE_ZOOM; // A4 height in px at base zoom
        const zoom = content > box
          ? Math.max(0.55, (BASE_ZOOM * box) / content)
          : BASE_ZOOM;
        el.style.setProperty("zoom", String(zoom), "important");
        el.style.setProperty("width", `calc(210mm / ${zoom})`, "important");
        el.style.setProperty("height", `calc(296.6mm / ${zoom})`, "important");
        el.style.setProperty("max-height", `calc(296.6mm / ${zoom})`, "important");
      });
}
export function restorePrintPages() {
      document.querySelectorAll<HTMLElement>(".crest-page").forEach((el) => {
        el.style.removeProperty("zoom");
        el.style.removeProperty("width");
        el.style.removeProperty("height");
        el.style.removeProperty("max-height");
        el.style.removeProperty("min-height");
      });
}
export function PrintFit() {
  useEffect(() => {
    window.addEventListener("beforeprint", fitPrintPages);
    window.addEventListener("afterprint", restorePrintPages);
    return () => {
      window.removeEventListener("beforeprint", fitPrintPages);
      window.removeEventListener("afterprint", restorePrintPages);
    };
  }, []);
  return null;
}
