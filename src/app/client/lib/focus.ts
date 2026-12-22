/** Stable ref callback: focus moves here when the element appears. */
export const focusOnMount = (el: HTMLElement | null): void => el?.focus();

/** True when the focused control was removed or disabled, so the browser dropped the focus. */
export const isFocusLost = (): boolean => !document.activeElement || document.activeElement === document.body;
