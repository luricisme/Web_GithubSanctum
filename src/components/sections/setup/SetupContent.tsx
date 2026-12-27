"use client";

import type { ReactNode } from "react";

// Marks the Setup content once the page is interactive, so tests wait for it before they click
// (the inbox does the same with data-hydrated). A ref callback costs no second render.
export function SetupContent({ children }: { children?: ReactNode }) {
  return (
    <div
      ref={(element) => {
        if (element) element.dataset.hydrated = "true";
      }}
    >
      {children}
    </div>
  );
}
