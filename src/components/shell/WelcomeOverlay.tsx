import Image from "next/image";

/**
 * The logo that greets you while a page opens. Its timing lives in globals.css,
 * so it always fades out by itself, also when the page's scripts are slow.
 * It never catches a tap: an iPhone once left it lying unseen over the sign-in form.
 */
export function WelcomeOverlay() {
  return (
    <div aria-hidden="true" className="welcome pointer-events-none fixed inset-0 z-[100] grid place-items-center bg-background">
      <div className="welcome-logo flex flex-col items-center gap-2">
        <Image src="/logo.png" alt="" width={220} height={58} priority className="h-12 w-auto" />
        <div className="text-sm text-muted-foreground">Ab Kirana Hoga Digital</div>
      </div>
    </div>
  );
}
