export const AUTO_SCROLL_THRESHOLD_PX = 80;

export interface ScrollMetrics {
  scrollHeight: number;
  scrollTop: number;
  clientHeight: number;
}

/**
 * Returns true when the scroll container is within `thresholdPx` of the bottom edge.
 * Updated from `onScroll` events so the value reflects whether the user *was*
 * at the bottom before newly streamed content increased `scrollHeight`.
 */
export function isNearBottom(
  metrics: ScrollMetrics,
  thresholdPx: number = AUTO_SCROLL_THRESHOLD_PX,
): boolean {
  const distanceFromBottom = metrics.scrollHeight - metrics.scrollTop - metrics.clientHeight;
  return distanceFromBottom <= thresholdPx;
}

/**
 * Pure decision helper determining whether the chat log should scroll to the bottom.
 */
export function shouldAutoScrollToBottom(options: {
  isVisible: boolean;
  wasAtBottom: boolean;
  forceScroll?: boolean;
}): boolean {
  if (!options.isVisible) return false;
  return Boolean(options.forceScroll) || options.wasAtBottom;
}
