/** Click slop while panel deletion is on. Layout dragging stays off. */

export const MOUSE_DELETE_SLOP_PX = 14;
export const TOUCH_DELETE_SLOP_PX = 10;

export function deleteClickSlop(pointerType) {
  return pointerType === 'mouse' ? MOUSE_DELETE_SLOP_PX : TOUCH_DELETE_SLOP_PX;
}

/** A small jitter still counts as a click. A longer move cancels the click and never pans the layout. */
export function shouldToggleDeletedPanel(pointerType, movedPx) {
  return Number.isFinite(movedPx) && movedPx < deleteClickSlop(pointerType);
}
