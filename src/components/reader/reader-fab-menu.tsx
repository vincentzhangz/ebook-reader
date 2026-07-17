import { BookmarkIcon, ListIcon, LockIcon, SearchIcon, SunMoonIcon, TypeIcon } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Button } from "@/components/ui/button";

export function ReaderFabMenu({
  visible,
  progressPercent,
  showContents,
  onContents,
  onThemes,
  onComingSoon,
}: {
  visible: boolean;
  progressPercent: number;
  showContents: boolean;
  onContents: () => void;
  onThemes: () => void;
  onComingSoon: (label: string) => void;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="pointer-events-auto absolute right-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex w-[min(16.5rem,calc(100vw-1.5rem))] flex-col gap-2"
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: 8 }}
          transition={{ duration: 0.18, ease: [0.215, 0.61, 0.355, 1] }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex flex-col gap-1 rounded-xl border bg-popover/95 p-1 text-popover-foreground shadow-lg backdrop-blur-sm">
            {showContents && (
              <Button
                variant="secondary"
                className="h-11 w-full justify-between px-3"
                onClick={onContents}
              >
                <span>Contents · {progressPercent}%</span>
                <ListIcon />
              </Button>
            )}
            <Button
              variant="ghost"
              className="h-11 w-full justify-between px-3"
              onClick={() => onComingSoon("Search")}
            >
              <span>Search book</span>
              <SearchIcon />
            </Button>
            <Button variant="ghost" className="h-11 w-full justify-between px-3" onClick={onThemes}>
              <span>Themes & settings</span>
              <TypeIcon />
            </Button>
          </div>

          <div className="flex items-center justify-end gap-1 rounded-xl border bg-popover/95 p-1 shadow-lg backdrop-blur-sm">
            <Button
              variant="ghost"
              size="icon"
              className="min-h-11 min-w-11"
              aria-label="Orientation lock"
              onClick={() => onComingSoon("Orientation lock")}
            >
              <LockIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="min-h-11 min-w-11"
              aria-label="Display"
              onClick={() => onComingSoon("Display")}
            >
              <SunMoonIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="min-h-11 min-w-11"
              aria-label="Bookmark"
              onClick={() => onComingSoon("Bookmark")}
            >
              <BookmarkIcon />
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
