import { render as rtlRender, type RenderOptions, type RenderResult } from "@testing-library/react";
import { StrictMode, type ReactElement, type ReactNode } from "react";

function StrictModeWrapper({ children }: { children: ReactNode }) {
  return <StrictMode>{children}</StrictMode>;
}

/**
 * Shared component-test render helper that wraps components in `<React.StrictMode>`
 * by default so double-mount / effect-cleanup bugs are caught automatically.
 */
export function render(
  ui: ReactElement,
  options?: Omit<RenderOptions, "wrapper">,
): RenderResult {
  return rtlRender(ui, { wrapper: StrictModeWrapper, ...options });
}

export * from "@testing-library/react";
