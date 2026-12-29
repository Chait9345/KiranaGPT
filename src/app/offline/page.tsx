import { ReloadWhenOnline } from "./ReloadWhenOnline";

export const metadata = { title: "Offline · इंटरनेट नहीं है" };

// Shown by the service worker without a connection. Both languages, because it
// is stored before we know which one the owner uses. No shop data.
export default function OfflinePage() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-6 px-6 text-center">
      <ReloadWhenOnline />
      <div>
        <h1 className="text-xl font-semibold">You&apos;re offline</h1>
        <p className="mt-2 text-muted-foreground">Nothing was saved while the connection was down. Check your internet, then open the page again.</p>
      </div>
      <div lang="hi">
        <p className="text-xl font-semibold">इंटरनेट नहीं है</p>
        <p className="mt-2 text-muted-foreground">कनेक्शन बंद रहने पर कुछ भी सेव नहीं हुआ। इंटरनेट देखें और पेज फिर खोलें।</p>
      </div>
      {/* A plain link, so it works from the stored page without any scripts. */}
      <a href="/dashboard" className="inline-flex min-h-13 items-center justify-center rounded-xl bg-primary px-4 font-semibold text-primary-foreground">Open again · फिर खोलें</a>
    </main>
  );
}
