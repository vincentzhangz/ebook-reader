import { MinusIcon, PlusIcon, SettingsIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { fontFamilyCss, READER_THEMES, type ReaderSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ReaderSettingsSheet({
  open,
  onOpenChange,
  settings,
  onChange,
  onCustomise,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: ReaderSettings;
  onChange: (next: ReaderSettings) => void;
  onCustomise: () => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[85dvh] gap-0 rounded-t-xl pb-[max(1rem,env(safe-area-inset-bottom))] sm:mx-auto sm:max-w-lg"
      >
        <SheetHeader className="px-6 pb-2">
          <SheetTitle>Themes & settings</SheetTitle>
        </SheetHeader>

        <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-2">
          <section className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">Text size</p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="min-h-11 min-w-11"
                aria-label="Decrease text size"
                disabled={settings.fontSize <= 14}
                onClick={() =>
                  onChange({
                    ...settings,
                    fontSize: Math.max(14, settings.fontSize - 1),
                  })
                }
              >
                <MinusIcon />
              </Button>
              <div className="flex flex-1 flex-col items-center">
                <span className="text-2xl font-medium tabular-nums">{settings.fontSize}</span>
                <span className="text-xs text-muted-foreground">px</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="min-h-11 min-w-11"
                aria-label="Increase text size"
                disabled={settings.fontSize >= 24}
                onClick={() =>
                  onChange({
                    ...settings,
                    fontSize: Math.min(24, settings.fontSize + 1),
                  })
                }
              >
                <PlusIcon />
              </Button>
            </div>
          </section>

          <Separator />

          <section className="flex flex-col gap-3">
            <p className="text-xs font-medium text-muted-foreground">Theme</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {READER_THEMES.map((t) => {
                const selected = settings.themeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...settings,
                        themeId: t.id,
                        boldText: t.forceBold ? true : settings.boldText,
                      })
                    }
                    className={cn(
                      "flex flex-col items-center justify-center gap-1.5 rounded-lg border px-2 py-4 transition-colors",
                      "hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected && "border-primary ring-2 ring-ring/40",
                    )}
                    style={{
                      background: t.background,
                      color: t.foreground,
                      fontFamily: fontFamilyCss(settings.fontFamily),
                      fontWeight: t.forceBold || settings.boldText ? 700 : 400,
                    }}
                  >
                    <span className="text-2xl tracking-tight">Aa</span>
                    <span className="text-xs opacity-80">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <Button type="button" variant="secondary" className="h-11 w-full" onClick={onCustomise}>
            <SettingsIcon />
            Customise theme
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
