"use client";

import { fitPrintPages } from "./print-fit";

export function PrintButton() {
  return (
    <button type="button" className="btn no-print" onClick={() => { fitPrintPages(); window.print(); }}>
      Print / save PDF
    </button>
  );
}
