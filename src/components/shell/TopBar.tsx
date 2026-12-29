import Link from "next/link";

import { LanguageToggle } from "@/components/shell/LanguageToggle";
import { MobileSidebar } from "@/components/shell/MobileSidebar";
import { QuickActions } from "@/components/shell/QuickActions";
import { VoiceCommandButton } from "@/components/shell/VoiceCommandButton";

export function TopBar() {
  return (
    <header className="sticky top-0 z-40 bg-primary pt-[var(--safe-top)] text-white">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-1 px-2 md:gap-3 md:px-4">
        <div className="md:hidden">
          <MobileSidebar />
        </div>
        {/* Next to the four buttons it needs 390 pixels, most of all in Hindi. On a narrower phone only the menu shows it. */}
        <Link href="/dashboard" className="hidden min-h-11 items-center text-base font-semibold min-[390px]:flex md:text-lg">KiranaGPT</Link>
        <div className="ml-auto flex items-center gap-1 md:gap-2">
          <LanguageToggle />
          <QuickActions />
          <VoiceCommandButton />
        </div>
      </div>
    </header>
  );
}
