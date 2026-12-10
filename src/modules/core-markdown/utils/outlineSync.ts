import type { HeadingItem } from '../../../types';

/** Reading line offset below the top edge of the scroll container (in px). */
export const OUTLINE_READING_OFFSET = 96;

export interface MeasuredHeadingPosition {
  id: string;
  top: number;
}

/**
 * Resolve which heading is currently being read from heading positions
 * measured relative to the top of the scroll container.
 */
export function resolveActiveHeadingId(
  items: MeasuredHeadingPosition[],
  viewportHeight: number,
  scrollTop: number,
  maxScroll: number
): string | null {
  if (items.length === 0) return null;

  const readingLine = Math.min(
    OUTLINE_READING_OFFSET,
    Math.max(48, viewportHeight * 0.2)
  );

  // When genuinely scrollable and scrolled all the way to the bottom,
  // highlight the last heading visible in the viewport so short trailing sections activate.
  if (maxScroll > 20 && scrollTop >= maxScroll - 6) {
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].top < viewportHeight - 8) {
        return items[i].id;
      }
    }
  }

  let activeId: string | null = null;
  for (let i = 0; i < items.length; i++) {
    if (items[i].top <= readingLine) {
      activeId = items[i].id;
    }
  }

  if (activeId !== null) {
    return activeId;
  }

  // Above the first heading: highlight the first heading once it is visible in the viewport
  // or when positioned at the very top of the document.
  if (items[0].top < viewportHeight || scrollTop <= 8) {
    return items[0].id;
  }

  return null;
}

/**
 * Find the active heading corresponding to a 1-based source line number (e.g. cursor position).
 */
export function resolveHeadingIdForLine(
  headings: HeadingItem[],
  line: number
): string | null {
  if (headings.length === 0) return null;
  let matched: string | null = null;
  for (const h of headings) {
    if (h.line <= line) {
      matched = h.id;
    } else {
      break;
    }
  }
  return matched ?? headings[0].id;
}
