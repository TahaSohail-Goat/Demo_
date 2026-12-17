import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';

interface Gesture {
  id: string;
  name: string;
  stage: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  element: HTMLElement;
  active: boolean;
}

/** Travel before a press counts as a drag, so clicks stay clicks. */
const SLOP = 6;
/** How near the board's edge the pointer must be to scroll it, and how fast it goes. */
const EDGE = 90;
const MAX_SPEED = 22;

/**
 * Pointer-driven drag between columns. The live gesture stays in a ref and the ghost is moved
 * directly, so React re-renders only when a drag starts, changes column, or ends.
 */
export function useTileDrag(onDrop: (id: string, stage: number) => void) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<number | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const columns = useRef<(HTMLElement | null)[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);

  /** The column under the pointer. Anywhere down the column counts, with slack above it. */
  const stageAt = (x: number, y: number): number | null => {
    const index = columns.current.findIndex((column) => {
      const box = column?.getBoundingClientRect();
      return box && x >= box.left && x <= box.right && y >= box.top - 90;
    });
    return index === -1 ? null : index;
  };

  const track = useCallback((current: Gesture) => {
    if (ghost.current) {
      ghost.current.style.transform = `translate(${current.x + 14}px, ${current.y + 14}px)`;
      ghost.current.textContent = current.name;
    }
    setOverStage(stageAt(current.x, current.y));
  }, []);

  const end = useCallback(() => {
    gesture.current = null;
    setDragId(null);
    setOverStage(null);
  }, []);

  // While a tile is in the air: scroll near the edges, and let Escape put it back.
  useEffect(() => {
    if (!dragId) return;
    let frame = requestAnimationFrame(function step() {
      const board = scroller.current;
      const current = gesture.current;
      if (board && current) {
        const box = board.getBoundingClientRect();
        const left = Math.max(0, EDGE - (current.x - box.left));
        const right = Math.max(0, EDGE - (box.right - current.x));
        const speed = (Math.min(EDGE, right) - Math.min(EDGE, left)) / EDGE;
        if (speed) board.scrollLeft += speed * MAX_SPEED;
        track(current);
      }
      frame = requestAnimationFrame(step);
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') end();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey);
    };
  }, [dragId, end, track]);

  const tileHandlers = (tile: { id: string; name: string; stage: number }) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      // Touch scrolls the board instead; the panel's stage menu moves a clinic there.
      if (event.button !== 0 || event.pointerType === 'touch') return;
      gesture.current = {
        ...tile,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        element: event.currentTarget,
        active: false,
      };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const current = gesture.current;
      if (!current) return;
      current.x = event.clientX;
      current.y = event.clientY;
      if (current.active) return;
      if (Math.hypot(current.x - current.startX, current.y - current.startY) < SLOP) return;
      current.active = true;
      current.element.setPointerCapture(event.pointerId);
      setDragId(current.id);
    },
    onPointerUp: () => {
      const current = gesture.current;
      end();
      if (!current?.active) return;
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      });
      const target = stageAt(current.x, current.y);
      if (target !== null && target !== current.stage) onDrop(current.id, target);
    },
    onPointerCancel: end,
    onClickCapture: (event: { preventDefault: () => void; stopPropagation: () => void }) => {
      if (!suppressClick.current) return;
      event.preventDefault();
      event.stopPropagation();
    },
  });

  const columnRef = (stage: number) => (element: HTMLElement | null) => {
    columns.current[stage] = element;
  };

  return { dragId, overStage, scroller, ghost, columnRef, tileHandlers };
}
