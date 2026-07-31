import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Loader2, Minus, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = {
  src: string | null;
  alt: string;
  onBroken: (url: string) => void;
  emptyMessage?: string;
  /** Extra classes for the image stage (e.g. min-height). */
  stageClassName?: string;
};

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 6;
const ZOOM_STEP = 0.25;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100));
}

function isImageReady(img: HTMLImageElement | null): boolean {
  return Boolean(img?.complete && img.naturalWidth > 0);
}

export function ObservationImageViewer({
  src,
  alt,
  onBroken,
  emptyMessage = "No images",
  stageClassName,
}: Props) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [imgLoaded, setImgLoaded] = useState(false);
  const [finePointer, setFinePointer] = useState(true);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  useEffect(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setImgLoaded(false);
  }, [src]);

  useEffect(() => {
    const mq = window.matchMedia("(pointer: fine)");
    const sync = () => setFinePointer(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Cached images may complete before onLoad attaches — sync from img.complete.
  useEffect(() => {
    if (!src) return;
    const el = imgRef.current;
    if (isImageReady(el)) {
      setImgLoaded(true);
    }
  }, [src]);

  const setImgRef = useCallback((el: HTMLImageElement | null) => {
    imgRef.current = el;
    if (isImageReady(el)) {
      setImgLoaded(true);
    }
  }, []);

  const setZoomClamped = useCallback((next: number) => {
    const z = clampZoom(next);
    setZoom(z);
    if (z <= 1) setOffset({ x: 0, y: 0 });
  }, []);

  // Wheel zoom only for fine pointers (desktop). On touch, use buttons / pinch.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !finePointer) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const direction = event.deltaY > 0 ? -1 : 1;
      setZoomClamped(zoomRef.current + direction * ZOOM_STEP);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setZoomClamped, finePointer]);

  const resetView = useCallback(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (zoom <= 1) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = {
        x: event.clientX,
        y: event.clientY,
        ox: offset.x,
        oy: offset.y,
      };
    },
    [offset.x, offset.y, zoom]
  );

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setOffset({
      x: drag.ox + (event.clientX - drag.x),
      y: drag.oy + (event.clientY - drag.y),
    });
  }, []);

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      event.currentTarget.releasePointerCapture(event.pointerId);
      dragRef.current = null;
    }
  }, []);

  // Pinch zoom via non-passive touch listeners (React touch handlers are passive).
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length === 2) {
        dragRef.current = null;
        const a = event.touches[0]!;
        const b = event.touches[1]!;
        const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        pinchRef.current = { distance, zoom: zoomRef.current };
      }
    };

    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !pinchRef.current) return;
      event.preventDefault();
      const a = event.touches[0]!;
      const b = event.touches[1]!;
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const ratio = distance / Math.max(1, pinchRef.current.distance);
      setZoomClamped(pinchRef.current.zoom * ratio);
    };

    const onTouchEnd = () => {
      pinchRef.current = null;
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd);
    el.addEventListener("touchcancel", onTouchEnd);
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [setZoomClamped]);

  const controls = (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      <p className="text-center text-[11px] leading-snug text-muted-foreground">
        {finePointer
          ? "Scroll to zoom · drag when zoomed"
          : "Pinch or use buttons · drag when zoomed"}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-10"
          aria-label="Zoom out"
          onClick={() => setZoomClamped(zoom - ZOOM_STEP)}
          disabled={zoom <= MIN_ZOOM || !imgLoaded}
        >
          <Minus />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-10"
          aria-label="Zoom in"
          onClick={() => setZoomClamped(zoom + ZOOM_STEP)}
          disabled={zoom >= MAX_ZOOM || !imgLoaded}
        >
          <Plus />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-10"
          onClick={resetView}
          disabled={!imgLoaded || (zoom === 1 && offset.x === 0 && offset.y === 0)}
        >
          <RotateCcw />
          Reset
        </Button>
        <span className="ml-1 text-xs font-semibold tabular-nums text-muted-foreground">
          {Math.round(zoom * 100)}%
        </span>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div
        ref={viewportRef}
        className={cn(
          "relative min-h-0 flex-1 overflow-hidden rounded-xl bg-image-stage touch-none",
          stageClassName
        )}
      >
        {src ? (
          <>
            {!imgLoaded ? (
              <div className="absolute inset-0 z-[1] grid place-items-center">
                <Loader2
                  className="size-8 animate-spin text-image-stage-foreground"
                  aria-label="Loading preview"
                />
              </div>
            ) : null}
            <div
              className="absolute inset-0 flex cursor-grab items-center justify-center active:cursor-grabbing"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              <img
                ref={setImgRef}
                src={src}
                alt={alt}
                draggable={false}
                className={
                  imgLoaded
                    ? "max-h-full max-w-full select-none object-contain"
                    : "max-h-full max-w-full select-none object-contain opacity-0"
                }
                style={{
                  transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
                  transformOrigin: "center center",
                }}
                onLoad={() => setImgLoaded(true)}
                onError={() => onBroken(src)}
              />
            </div>
          </>
        ) : (
          <div className="grid h-full place-items-center px-4 text-center text-sm font-semibold text-image-stage-foreground">
            {emptyMessage}
          </div>
        )}
      </div>
      {controls}
    </div>
  );
}
