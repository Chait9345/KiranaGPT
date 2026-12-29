import { getLocale, pageTitle } from "@/lib/i18n/server";

export const generateMetadata = pageTitle("title.passbook");

// Customer passbooks used to read the database without a login. The security
// rules rightly block that, so the page always showed "₹ 0", which is worse than
// nothing. It stays closed until shops can send private, expiring links.
export default async function PassbookPage() {
  const hindi = (await getLocale()) === "hi";
  return (
    <main className="mx-auto max-w-lg px-4 py-16 text-center">
      <h1 className="text-lg font-semibold">{hindi ? "यह पासबुक लिंक अभी उपलब्ध नहीं है" : "This passbook link isn't available"}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {hindi ? "अपना बकाया जानने के लिए दुकानदार से पूछें।" : "Please ask the shop for your current balance."}
      </p>
    </main>
  );
}
