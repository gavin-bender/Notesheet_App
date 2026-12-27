import { getCardDropPlacement } from '../view/CardPlacement';
import { element } from './dom';
import type { Side } from './sheets';

const cardDragType = 'application/x-notesheet-card';

interface DragCard {
  card: HTMLElement;
  handle: HTMLElement;
  side: Side;
  id: string;
  name: string;
}

interface DropPage {
  paper: HTMLElement;
  columns: HTMLElement[];
  side: Side;
}

interface TouchDrag {
  source: DragCard;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  frameTime?: number;
}

function edgeSpeed(position: number, start: number, end: number, maxZone: number): number {
  const zone = Math.min(maxZone, (end - start) / 3);
  const pressure = (distance: number) => Math.min(1, Math.max(0, 1 - distance / zone));
  return (pressure(end - position) - pressure(position - start)) * 850;
}

export function createCardDrag(
  container: HTMLElement,
  move: (from: Side, id: string, to: Side, column: number, before?: string) => void
) {
  const pages = new Map<HTMLElement, DropPage>();
  const indicator = element('div', 'paper-drop-indicator');
  indicator.setAttribute('aria-hidden', 'true');
  let dragged: DragCard | undefined;
  let touch: TouchDrag | undefined;
  let ghost: HTMLElement | undefined;
  let touchFrame: number | undefined;
  let hover: { page: DropPage; x: number; y: number } | undefined;
  let hoverFrame: number | undefined;

  function clearIndicator(): void {
    if (hoverFrame !== undefined) cancelAnimationFrame(hoverFrame);
    hoverFrame = undefined;
    hover = undefined;
    indicator.remove();
  }

  function startDrag(source: DragCard): void {
    dragged = source;
    source.card.classList.add('dragging');
    container.classList.add('drag-active');
  }

  function cancel(): void {
    const captured = touch;
    touch = undefined;
    if (captured?.source.handle.hasPointerCapture(captured.pointerId)) {
      captured.source.handle.releasePointerCapture(captured.pointerId);
    }
    if (touchFrame !== undefined) cancelAnimationFrame(touchFrame);
    touchFrame = undefined;
    ghost?.remove();
    ghost = undefined;
    dragged?.card.classList.remove('dragging');
    dragged = undefined;
    clearIndicator();
    container.classList.remove('drag-active');
  }

  function showPlacement(page: DropPage, x: number, y: number): void {
    if (!dragged) return;
    const { columnBounds, markerY } = getCardDropPlacement(page.columns, x, y, dragged.card);
    const bounds = page.paper.getBoundingClientRect();
    // Viewport coordinates include the paper zoom and fit-to-page zoom.
    indicator.style.left = `${(columnBounds.left - bounds.left) / bounds.width * 100}%`;
    indicator.style.width = `${columnBounds.width / bounds.width * 100}%`;
    indicator.style.top = `${(markerY - bounds.top) / bounds.height * 100}%`;
    if (indicator.parentElement !== page.paper) page.paper.append(indicator);
  }

  function drop(page: DropPage | undefined, x: number, y: number): void {
    const source = dragged;
    const placement = source && page ? getCardDropPlacement(page.columns, x, y, source.card) : undefined;
    cancel();
    if (source && page && placement) {
      move(source.side, source.id, page.side, placement.column, placement.before?.dataset.cardId);
    }
  }

  function pageAt(x: number, y: number): DropPage | undefined {
    const paper = document.elementFromPoint(x, y)?.closest<HTMLElement>('.sheet-paper');
    return paper ? pages.get(paper) : undefined;
  }

  function trackTouch(time: number): void {
    if (!touch || !ghost) return;
    const { x, y } = touch;
    const seconds = Math.min(time - (touch.frameTime ?? time), 32) / 1000;
    touch.frameTime = time;
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const left = viewport?.offsetLeft ?? 0;
    const width = viewport?.width ?? window.innerWidth;
    const height = viewport?.height ?? window.innerHeight;
    const vertical = edgeSpeed(y, top, top + height, 78) * seconds;
    if (vertical) window.scrollBy(0, vertical);

    const stage = pageAt(x, y)?.paper.parentElement;
    if (stage && stage.scrollWidth > stage.clientWidth) {
      const bounds = stage.getBoundingClientRect();
      stage.scrollLeft += edgeSpeed(x, bounds.left, bounds.right, 48) * seconds;
    }

    const page = pageAt(x, y);
    if (page) showPlacement(page, x, y);
    else clearIndicator();

    const ghostX = Math.max(left + 8, Math.min(x + 12, left + width - ghost.offsetWidth - 8));
    const ghostY = Math.max(top + 8, y - ghost.offsetHeight - 14);
    ghost.style.transform = `translate(${ghostX}px, ${ghostY}px)`;
    touchFrame = requestAnimationFrame(trackTouch);
  }

  function bindPage(paper: HTMLElement, columns: HTMLElement[], side: Side): void {
    const page = { paper, columns, side };
    pages.set(paper, page);
    function acceptDrag(event: DragEvent): void {
      if (!dragged || touch || !event.dataTransfer?.types.includes(cardDragType)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      hover = { page, x: event.clientX, y: event.clientY };
      if (hoverFrame === undefined) {
        hoverFrame = requestAnimationFrame(() => {
          hoverFrame = undefined;
          if (hover) showPlacement(hover.page, hover.x, hover.y);
        });
      }
    }
    paper.addEventListener('dragenter', acceptDrag);
    paper.addEventListener('dragover', acceptDrag);
    paper.addEventListener('dragleave', event => {
      if (hover?.page === page && !(event.relatedTarget instanceof Node && paper.contains(event.relatedTarget))) {
        clearIndicator();
      }
    });
    paper.addEventListener('drop', event => {
      if (!dragged || touch || event.dataTransfer?.getData(cardDragType) !== dragged.id) return;
      event.preventDefault();
      drop(page, event.clientX, event.clientY);
    });
  }

  function bindCard(source: DragCard): void {
    const { card, handle } = source;
    card.addEventListener('dragstart', event => {
      if (touch) {
        event.preventDefault();
        return;
      }
      if (event.target !== card || !event.dataTransfer) return;
      startDrag(source);
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData(cardDragType, source.id);
    });
    card.addEventListener('dragend', () => {
      if (!touch) cancel();
    });

    handle.addEventListener('pointerdown', event => {
      if (!event.isPrimary || (event.pointerType !== 'touch' && event.pointerType !== 'pen')
        || event.button !== 0 || touch || dragged) return;
      event.preventDefault();
      const { clientX: x, clientY: y, pointerId } = event;
      handle.setPointerCapture(pointerId);
      touch = { source, pointerId, startX: x, startY: y, x, y };
    });
    handle.addEventListener('pointermove', event => {
      if (touch?.pointerId !== event.pointerId) return;
      touch.x = event.clientX;
      touch.y = event.clientY;
      if (dragged || Math.hypot(touch.x - touch.startX, touch.y - touch.startY) < 6) return;

      startDrag(source);
      ghost = element('div', 'touch-card-preview', source.name);
      ghost.setAttribute('aria-hidden', 'true');
      const icon = handle.firstElementChild;
      if (icon) ghost.prepend(icon.cloneNode(true));
      container.append(ghost);
      trackTouch(performance.now());
    });
    handle.addEventListener('pointerup', event => {
      if (touch?.pointerId !== event.pointerId) return;
      drop(pageAt(event.clientX, event.clientY), event.clientX, event.clientY);
    });
    function cancelPointer(event: PointerEvent): void {
      if (touch?.pointerId === event.pointerId) cancel();
    }
    handle.addEventListener('pointercancel', cancelPointer);
    handle.addEventListener('lostpointercapture', cancelPointer);
    handle.addEventListener('contextmenu', event => {
      if (touch?.source.handle === handle) event.preventDefault();
    });
  }

  return { bindPage, bindCard, cancel };
}
