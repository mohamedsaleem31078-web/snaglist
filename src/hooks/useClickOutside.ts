import { useEffect, RefObject } from 'react';

const CLOSE_EVENT = 'gem:close-dropdowns';

/**
 * Broadcast a global signal so any other open dropdown menu closes
 * immediately when a new menu is opened.
 */
export function broadcastCloseOtherDropdowns(exceptId?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CLOSE_EVENT, { detail: { exceptId } }));
}

/**
 * Hook that closes a dropdown/popover when:
 * 1) Clicking/touching outside the ref container
 * 2) Pressing Escape
 * 3) Another dropdown broadcasts gem:close-dropdowns
 */
export function useClickOutside(
  ref: RefObject<HTMLElement | null>,
  isOpen: boolean,
  onClose: () => void,
  menuId?: string
): void {
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (ref.current && target && !ref.current.contains(target)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    const handleBroadcastClose = (e: Event) => {
      const custom = e as CustomEvent<{ exceptId?: string }>;
      if (!menuId || custom.detail?.exceptId !== menuId) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('touchstart', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener(CLOSE_EVENT, handleBroadcastClose);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('touchstart', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener(CLOSE_EVENT, handleBroadcastClose);
    };
  }, [ref, isOpen, onClose, menuId]);
}
