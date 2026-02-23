import { MobileSidebar } from "@/components/shell/MobileSidebar";
import { VoiceCommandButton } from "@/components/shell/VoiceCommandButton";

export function TopBar({ title }: { title: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 pt-[env(safe-area-inset-top)]">
        <div className="md:hidden">
          <MobileSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold tracking-tight">{title}</h1>
        </div>
        <div className="flex items-center gap-2">
          <VoiceCommandButton />
          <div className="hidden text-xs text-muted-foreground sm:block">India-first retail ops</div>
          <div className="h-8 w-8 rounded-xl bg-primary/15 ring-1 ring-primary/25" />
        </div>
      </div>
    </header>
  );
}
