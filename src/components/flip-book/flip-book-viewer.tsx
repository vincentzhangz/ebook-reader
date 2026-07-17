import {
  animate,
  type MotionValue,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { PageSource } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Full-bleed page size — edge to edge, no floating card inset. */
export function flipBookPageDimensions(isSpread: boolean): {
  width: number;
  height: number;
} {
  return computePageSize(window.innerWidth, window.innerHeight, isSpread);
}

function computePageSize(
  availableW: number,
  availableH: number,
  isSpread: boolean,
): { width: number; height: number } {
  const height = Math.floor(Math.max(260, availableH));
  const width = isSpread
    ? Math.floor(Math.max(160, availableW / 2))
    : Math.floor(Math.max(180, availableW));
  return { width, height };
}

export interface FlipBookHandle {
  flipNext: () => void;
  flipPrev: () => void;
  turnToPage: (index: number) => void;
  getPageIndex: () => number;
}

interface FlipBookViewerProps {
  source: PageSource;
  initialPage?: number;
  className?: string;
  onPageChange?: (pageIndex: number) => void;
  pageBackground?: string;
  stageBackground?: string;
  contentRevision?: number;
}

function useIsSpread() {
  const [spread, setSpread] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(orientation: landscape) and (min-width: 768px)").matches
      : true,
  );

  useEffect(() => {
    const mq = window.matchMedia("(orientation: landscape) and (min-width: 768px)");
    const onChange = () => setSpread(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return spread;
}

export const FlipBookViewer = forwardRef<FlipBookHandle, FlipBookViewerProps>(
  function FlipBookViewer(
    {
      source,
      initialPage = 0,
      className,
      onPageChange,
      pageBackground = "#faf9f6",
      stageBackground,
      contentRevision = 0,
    },
    ref,
  ) {
    const fillBackground = stageBackground ?? pageBackground;
    const reduceMotion = useReducedMotion();
    const isSpread = useIsSpread();
    const containerRef = useRef<HTMLDivElement>(null);
    const [pageIndex, setPageIndex] = useState(initialPage);
    const [pageSize, setPageSize] = useState(() => flipBookPageDimensions(isSpread));
    const [tick, setTick] = useState(0);
    const [flipping, setFlipping] = useState(false);
    const [flipDir, setFlipDir] = useState<1 | -1>(1);
    const [leftEl, setLeftEl] = useState<HTMLElement | null>(null);
    const [rightEl, setRightEl] = useState<HTMLElement | null>(null);
    const [leafFront, setLeafFront] = useState<HTMLElement | null>(null);
    const [leafBack, setLeafBack] = useState<HTMLElement | null>(null);

    const dragging = useRef(false);
    const startX = useRef(0);
    const settleStopRef = useRef<(() => void) | null>(null);
    const flippingRef = useRef(false);
    const pageIndexRef = useRef(pageIndex);
    pageIndexRef.current = pageIndex;

    // Simple door-hinge flip: 0 = closed, -180 = fully turned (next)
    const rotation = useMotionValue(0);
    const springRotation = useSpring(rotation, {
      stiffness: 220,
      damping: 28,
      mass: 0.55,
    });

    const pageCount = source.pageCount;
    const maxIndex = Math.max(0, pageCount - 1);
    const step = isSpread ? 2 : 1;

    const markFlipping = useCallback((value: boolean) => {
      flippingRef.current = value;
      setFlipping(value);
    }, []);

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;

      const update = () => {
        const rect = el.getBoundingClientRect();
        setPageSize(computePageSize(rect.width, rect.height, isSpread));
      };

      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }, [isSpread]);

    const didResizeRef = useRef(false);
    useEffect(() => {
      let cancelled = false;
      void (async () => {
        if (source.resize) {
          const restored = await source.resize(
            pageSize.width,
            pageSize.height,
            source.getProgress(pageIndexRef.current),
          );
          // On the first run the initial page is already correct (set from the
          // restored progress), so don't overwrite it — only re-paginate on
          // genuine subsequent size changes.
          if (didResizeRef.current && !cancelled && restored !== pageIndexRef.current) {
            setPageIndex(restored);
          }
        }
        didResizeRef.current = true;
        await source.prepare(pageIndexRef.current);
        if (!cancelled) setTick((t) => t + 1);
      })();
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [source, pageSize.width, pageSize.height]);

    useEffect(() => {
      void source.prepare(pageIndex).then(() => setTick((t) => t + 1));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pageIndex, source]);

    useEffect(() => {
      if (contentRevision === 0) return;
      void source.prepare(pageIndex).then(() => setTick((t) => t + 1));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [contentRevision]);

    const underLeft =
      flipping && flipDir === -1
        ? Math.max(0, pageIndex - step)
        : flipping && flipDir === 1 && !isSpread
          ? Math.min(maxIndex, pageIndex + step)
          : pageIndex;
    const underRight = isSpread
      ? flipping && flipDir === 1
        ? Math.min(maxIndex, pageIndex + 2)
        : pageIndex + 1
      : -1;

    useEffect(() => {
      let cancelled = false;
      void (async () => {
        await source.prepare(underLeft);
        if (cancelled) return;
        setLeftEl(source.getPageElement(underLeft));
        if (isSpread && underRight >= 0 && underRight <= maxIndex) {
          await source.prepare(underRight);
          if (cancelled) return;
          setRightEl(source.getPageElement(underRight));
        } else {
          setRightEl(null);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [source, underLeft, underRight, isSpread, maxIndex, tick]);

    useEffect(() => {
      return () => {
        settleStopRef.current?.();
      };
    }, []);

    const captureLeaf = useCallback(
      (dir: 1 | -1, from: number) => {
        const frontIndex = dir === 1 ? (isSpread ? Math.min(maxIndex, from + 1) : from) : from;
        const backIndex = dir === 1 ? Math.min(maxIndex, from + step) : Math.max(0, from - 1);
        setLeafFront(source.getPageElement(frontIndex));
        setLeafBack(source.getPageElement(backIndex));
      },
      [isSpread, maxIndex, source, step],
    );

    const resetFlip = useCallback(() => {
      rotation.set(0);
      setLeafFront(null);
      setLeafBack(null);
      markFlipping(false);
    }, [markFlipping, rotation]);

    const finishFlip = useCallback(
      (nextIndex: number) => {
        const clamped = Math.max(0, Math.min(maxIndex, nextIndex));
        setPageIndex(clamped);
        onPageChange?.(clamped);
        rotation.set(0);
        setLeafFront(null);
        setLeafBack(null);
        markFlipping(false);
      },
      [markFlipping, maxIndex, onPageChange, rotation],
    );

    const settleRotation = useCallback(
      async (to: number, onDone: () => void) => {
        settleStopRef.current?.();
        let stopped = false;
        const controls = animate(rotation, to, {
          type: "spring",
          stiffness: 220,
          damping: 28,
          mass: 0.55,
        });
        settleStopRef.current = () => {
          stopped = true;
          controls.stop();
        };
        await controls;
        settleStopRef.current = null;
        if (!stopped) onDone();
      },
      [rotation],
    );

    const animateFlip = useCallback(
      (dir: 1 | -1) => {
        const from = pageIndexRef.current;
        const target = from + dir * step;
        if (target < 0 || target > maxIndex) return;
        if (flippingRef.current) return;

        if (reduceMotion) {
          finishFlip(target);
          return;
        }

        captureLeaf(dir, from);
        setFlipDir(dir);
        markFlipping(true);
        rotation.set(dir === 1 ? 0 : -180);

        void settleRotation(dir === 1 ? -180 : 0, () => finishFlip(target));
      },
      [
        captureLeaf,
        finishFlip,
        markFlipping,
        maxIndex,
        reduceMotion,
        rotation,
        settleRotation,
        step,
      ],
    );

    const flipNext = useCallback(() => animateFlip(1), [animateFlip]);
    const flipPrev = useCallback(() => animateFlip(-1), [animateFlip]);

    const turnToPage = useCallback(
      (index: number) => {
        const clamped = Math.max(0, Math.min(maxIndex, index));
        settleStopRef.current?.();
        settleStopRef.current = null;
        rotation.set(0);
        setLeafFront(null);
        setLeafBack(null);
        markFlipping(false);
        setPageIndex(clamped);
        onPageChange?.(clamped);
      },
      [markFlipping, maxIndex, onPageChange, rotation],
    );

    useImperativeHandle(
      ref,
      () => ({
        flipNext,
        flipPrev,
        turnToPage,
        getPageIndex: () => pageIndex,
      }),
      [flipNext, flipPrev, pageIndex, turnToPage],
    );

    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          if (reduceMotion) turnToPage(pageIndex + step);
          else flipNext();
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          if (reduceMotion) turnToPage(pageIndex - step);
          else flipPrev();
        }
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, [flipNext, flipPrev, pageIndex, reduceMotion, step, turnToPage]);

    const onPointerDown = (e: React.PointerEvent) => {
      if (reduceMotion || flippingRef.current) return;
      settleStopRef.current?.();
      dragging.current = true;
      startX.current = e.clientX;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: React.PointerEvent) => {
      if (!dragging.current) return;
      const dx = e.clientX - startX.current;
      const width = Math.max(1, pageSize.width);
      const from = pageIndexRef.current;

      if (dx < -8 && from < maxIndex) {
        if (!flippingRef.current || flipDir !== 1) {
          captureLeaf(1, from);
          setFlipDir(1);
          markFlipping(true);
        }
        rotation.set(Math.max(-180, (dx / width) * 180));
      } else if (dx > 8 && from > 0) {
        if (!flippingRef.current || flipDir !== -1) {
          captureLeaf(-1, from);
          setFlipDir(-1);
          markFlipping(true);
          rotation.set(-180);
        }
        rotation.set(Math.min(0, -180 + (dx / width) * 180));
      }
    };

    const onPointerUp = (e: React.PointerEvent) => {
      if (!dragging.current) return;
      dragging.current = false;
      if (!flippingRef.current) return;

      const dx = e.clientX - startX.current;
      const threshold = pageSize.width * 0.22;
      const from = pageIndexRef.current;

      if (flipDir === 1 && dx < -threshold && from < maxIndex) {
        void settleRotation(-180, () => finishFlip(from + step));
      } else if (flipDir === -1 && dx > threshold && from > 0) {
        void settleRotation(0, () => finishFlip(from - step));
      } else {
        void settleRotation(flipDir === 1 ? 0 : -180, () => resetFlip());
      }
    };

    const stageWidth = isSpread ? pageSize.width * 2 : pageSize.width;

    return (
      <div
        ref={containerRef}
        className={cn(
          "relative flex size-full touch-none items-center justify-center select-none",
          className,
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <button
          type="button"
          aria-label="Previous page"
          className="absolute inset-y-0 left-0 z-40 w-11 bg-transparent"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            if (reduceMotion) turnToPage(pageIndex - step);
            else flipPrev();
          }}
        />
        <button
          type="button"
          aria-label="Next page"
          className="absolute inset-y-0 right-0 z-40 w-11 bg-transparent"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            if (reduceMotion) turnToPage(pageIndex + step);
            else flipNext();
          }}
        />

        <div
          className="relative"
          style={{
            width: stageWidth,
            height: pageSize.height,
            perspective: 1800,
          }}
        >
          <div
            className="absolute inset-0 flex overflow-hidden"
            style={{ background: fillBackground }}
          >
            <StaticPage
              width={pageSize.width}
              height={pageSize.height}
              element={leftEl}
              side="left"
              pageBackground={pageBackground}
            />
            {isSpread ? (
              rightEl ? (
                <StaticPage
                  width={pageSize.width}
                  height={pageSize.height}
                  element={rightEl}
                  side="right"
                  pageBackground={pageBackground}
                />
              ) : (
                <div
                  style={{
                    width: pageSize.width,
                    height: pageSize.height,
                    background: fillBackground,
                  }}
                />
              )
            ) : null}
          </div>

          {!reduceMotion && flipping && leafFront && leafBack && (
            <TurningLeaf
              width={pageSize.width}
              height={pageSize.height}
              isSpread={isSpread}
              rotation={springRotation}
              direction={flipDir}
              front={leafFront}
              back={leafBack}
              pageBackground={pageBackground}
            />
          )}

          {isSpread && (
            <div
              className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-8 -translate-x-1/2"
              style={{
                background: "linear-gradient(90deg, transparent, rgba(0,0,0,0.06), transparent)",
              }}
            />
          )}
        </div>

        <span className="sr-only" aria-live="polite">
          Page {pageIndex + 1} of {pageCount}
        </span>
      </div>
    );
  },
);

function StaticPage({
  width,
  height,
  element,
  side,
  pageBackground,
}: {
  width: number;
  height: number;
  element: HTMLElement | null;
  side: "left" | "right";
  pageBackground: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || !element) return;
    node.replaceChildren(element);
  }, [element]);

  return (
    <div
      ref={ref}
      className="overflow-hidden"
      style={{ width, height, background: pageBackground }}
      data-side={side}
    />
  );
}

function TurningLeaf({
  width,
  height,
  isSpread,
  rotation,
  direction,
  front,
  back,
  pageBackground,
}: {
  width: number;
  height: number;
  isSpread: boolean;
  rotation: MotionValue<number>;
  direction: 1 | -1;
  front: HTMLElement;
  back: HTMLElement;
  pageBackground: string;
}) {
  const shadowOpacity = useTransform(rotation, [-180, -90, 0], [0, 0.35, 0]);
  const castOpacity = useTransform(rotation, [-180, -90, 0], [0, 0.2, 0]);
  const [active, setActive] = useState(true);

  useMotionValueEvent(rotation, "change", (v) => {
    setActive(Math.abs(v) > 0.5 && Math.abs(v + 180) > 0.5);
  });

  const origin = direction === 1 ? "left center" : "right center";
  const left = !isSpread ? 0 : direction === 1 ? width : 0;

  const frontRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    frontRef.current?.replaceChildren(front);
    backRef.current?.replaceChildren(back);
  }, [front, back]);

  return (
    <motion.div
      className="absolute top-0 z-30"
      style={{
        width,
        height,
        left,
        transformOrigin: origin,
        transformStyle: "preserve-3d",
        rotateY: rotation,
        willChange: active ? "transform" : "auto",
        pointerEvents: "none",
      }}
    >
      <div
        className="absolute inset-0 overflow-hidden"
        style={{ backfaceVisibility: "hidden", background: pageBackground }}
      >
        <div ref={frontRef} className="size-full" />
        <motion.div
          className="pointer-events-none absolute inset-0"
          style={{
            opacity: shadowOpacity,
            background:
              direction === 1
                ? "linear-gradient(90deg, rgba(0,0,0,0.25), transparent 40%)"
                : "linear-gradient(270deg, rgba(0,0,0,0.25), transparent 40%)",
          }}
        />
      </div>

      <div
        className="absolute inset-0 overflow-hidden"
        style={{
          backfaceVisibility: "hidden",
          transform: "rotateY(180deg)",
          background: pageBackground,
        }}
      >
        <div ref={backRef} className="size-full" />
        <motion.div
          className="pointer-events-none absolute inset-0"
          style={{
            opacity: castOpacity,
            background: "rgba(0,0,0,0.12)",
          }}
        />
      </div>
    </motion.div>
  );
}
