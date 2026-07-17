import { CheckIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  fontFamilyCss,
  READER_FONT_OPTIONS,
  type ReaderFontFamily,
  type ReaderSettings,
  themeTokens,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export function CustomiseThemeSheet({
  open,
  onOpenChange,
  settings,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: ReaderSettings;
  onChange: (next: ReaderSettings) => void;
}) {
  const [fontPickerOpen, setFontPickerOpen] = useState(false);
  const theme = themeTokens(settings.themeId);
  const fontLabel = READER_FONT_OPTIONS.find((f) => f.id === settings.fontFamily)?.label ?? "Font";
  const bold = settings.boldText || Boolean(theme.forceBold);

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          className="max-h-[92dvh] gap-0 rounded-t-xl pb-[max(1rem,env(safe-area-inset-bottom))] sm:mx-auto sm:max-w-lg"
        >
          <SheetHeader className="px-6 pb-2">
            <SheetTitle>Customise theme</SheetTitle>
          </SheetHeader>

          <div className="flex flex-col gap-4 overflow-y-auto px-6 pb-2">
            <div
              className="flex flex-col items-center gap-3 rounded-lg border px-4 py-6 text-center"
              style={{
                background: theme.background,
                color: theme.foreground,
                fontFamily: fontFamilyCss(settings.fontFamily),
                fontSize: settings.fontSize,
                lineHeight: settings.lineHeight,
                fontWeight: bold ? 700 : 400,
                letterSpacing: `${settings.letterSpacing}em`,
                wordSpacing: `${settings.wordSpacing}em`,
              }}
            >
              <span className="text-4xl tracking-tight">Aa</span>
              <p className="max-w-sm text-pretty text-sm">
                The coffee was still warm in the cup when she decided to go back—just once more.
              </p>
            </div>

            <section className="rounded-lg border bg-card">
              <button
                type="button"
                className={cn(
                  "flex min-h-12 w-full items-center justify-between px-3 text-left text-sm",
                  "hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none",
                )}
                onClick={() => setFontPickerOpen(true)}
              >
                <span>Font</span>
                <span className="flex items-center gap-1 text-muted-foreground">
                  {fontLabel}
                  <ChevronRightIcon className="size-4" />
                </span>
              </button>
              <Separator />
              <div className="flex min-h-12 items-center justify-between px-3">
                <span className="text-sm">Bold text</span>
                <Switch
                  checked={bold}
                  onCheckedChange={(checked) => onChange({ ...settings, boldText: checked })}
                />
              </div>
            </section>

            <section className="flex flex-col gap-4 rounded-lg border bg-card px-3 py-4">
              <SpacingRow
                label="Line spacing"
                valueLabel={settings.lineHeight.toFixed(2)}
                min={1.4}
                max={1.9}
                step={0.05}
                value={settings.lineHeight}
                onValueChange={(v) =>
                  onChange({
                    ...settings,
                    lineHeight: Math.round(v * 100) / 100,
                  })
                }
              />
              <SpacingRow
                label="Character spacing"
                valueLabel={`${Math.round(settings.letterSpacing * 100)}%`}
                min={-0.05}
                max={0.15}
                step={0.01}
                value={settings.letterSpacing}
                onValueChange={(v) =>
                  onChange({
                    ...settings,
                    letterSpacing: Math.round(v * 100) / 100,
                  })
                }
              />
              <SpacingRow
                label="Word spacing"
                valueLabel={`${Math.round(settings.wordSpacing * 100)}%`}
                min={0}
                max={0.5}
                step={0.01}
                value={settings.wordSpacing}
                onValueChange={(v) =>
                  onChange({
                    ...settings,
                    wordSpacing: Math.round(v * 100) / 100,
                  })
                }
              />
            </section>

            <Button type="button" className="h-11 w-full" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <FontPickerSheet
        open={fontPickerOpen}
        onOpenChange={setFontPickerOpen}
        value={settings.fontFamily}
        onSelect={(fontFamily) => {
          onChange({ ...settings, fontFamily });
          setFontPickerOpen(false);
        }}
      />
    </>
  );
}

function SpacingRow({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onValueChange,
}: {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onValueChange: (v: number) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <span className="text-sm tabular-nums text-muted-foreground">{valueLabel}</span>
      </div>
      <Slider
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={(v) => {
          const next = Array.isArray(v) ? v[0]! : v;
          onValueChange(next);
        }}
        aria-label={label}
      />
    </div>
  );
}

function FontPickerSheet({
  open,
  onOpenChange,
  value,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: ReaderFontFamily;
  onSelect: (id: ReaderFontFamily) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="gap-0 rounded-t-xl pb-[max(1rem,env(safe-area-inset-bottom))] sm:mx-auto sm:max-w-lg"
      >
        <SheetHeader className="px-1 pb-2">
          <SheetTitle>Font</SheetTitle>
        </SheetHeader>
        <div className="flex flex-col gap-1 px-1 pb-2">
          {READER_FONT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={cn(
                "flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-base transition-colors",
                "hover:bg-muted focus-visible:bg-muted focus-visible:outline-none",
                value === opt.id && "bg-muted",
              )}
              style={{ fontFamily: opt.css }}
              onClick={() => onSelect(opt.id)}
            >
              <span>{opt.label}</span>
              {value === opt.id && <CheckIcon className="size-4 text-foreground" />}
            </button>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
