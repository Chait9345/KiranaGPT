"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Camera, Images, Keyboard, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { DeliveryLineCard } from "@/components/features/DeliveryLineCard";
import { ProductPicker } from "@/components/features/ProductPicker";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/field";
import { matchBill, readBillPhoto, saveDelivery, type DeliveryError, type ReadResult, type SaveResult } from "@/lib/actions/receive";
import type { Page, Product } from "@/lib/catalog";
import { readDeliveryDraft, startNextDelivery, updateDeliveryDraft, useDeliveryDraft, type DeliveryDraft } from "@/lib/delivery-draft";
import { emptyLine, freshFrom, lineFromReading, lineNumbers, lineReady, returnedMoney, sharesByDefault, totals, withProduct, type DraftLine } from "@/lib/delivery-form";
import type { ReadBill } from "@/lib/bill-reading";
import { billPhoto } from "@/lib/handoff";
import { rupees } from "@/lib/money";
import { shrinkPhoto } from "@/lib/photo";
import { formatIst } from "@/lib/time";
import { cn } from "@/lib/utils";

/** Made-up bills, marked SAMPLE, for trying this without a delivery. */
const samples = [1, 2, 3, 4] as const;

const button = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-center text-sm font-semibold disabled:opacity-60";
const primary = `${button} bg-primary text-primary-foreground`;
const secondary = `${button} border border-border bg-card text-foreground`;
const field = "h-12 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-base font-normal text-foreground";

type Problem = Extract<ReadResult, { ok: false }>["error"] | "nothing";

const rupeesIn = (text: string) => (/^\d{1,8}(\.\d{1,2})?$/.test(text.trim()) ? Number(text) : null);

/** Everything that decides which delivery this is and which names are known. */
const matchKey = (draft: DeliveryDraft) => JSON.stringify([draft.supplier, draft.billNo, draft.billDate, draft.total, draft.lines.map((line) => line.text)]);

export function ReceiveClient({ owner, products, suppliers }: { owner: string; products: Page; suppliers: string[] }) {
  const { t } = useLocale();
  const router = useRouter();
  const draft = useDeliveryDraft(owner);
  const [photos, setPhotos] = React.useState<string[]>([]);
  /** The photo the AI is reading right now. */
  const [scanning, setScanning] = React.useState<string | null>(null);
  /** A photo that could not be read, kept so it does not have to be taken again. */
  const [unread, setUnread] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<"reading" | "matching" | "saving" | null>(null);
  const [problem, setProblem] = React.useState<Problem | null>(null);
  const [failed, setFailed] = React.useState<DeliveryError | "noAnswer" | "matchFailed" | null>(null);
  const [strict, setStrict] = React.useState(false);
  const [searching, setSearching] = React.useState<string | null>(null);
  const [viewing, setViewing] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const matched = React.useRef("");
  // Cleared only once the saved delivery is on screen, so nothing is lost on the way there.
  const saved = React.useRef(false);
  React.useEffect(() => () => { if (saved.current) startNextDelivery(owner); }, [owner]);

  const update = (change: (now: DeliveryDraft) => Partial<DeliveryDraft>) => updateDeliveryDraft(owner, change);
  const changeLine = (key: string, change: (line: DraftLine) => DraftLine) =>
    update(({ lines }) => ({ lines: lines.map((line) => (line.key === key ? change(line) : line)) }));

  /** Fills in names this supplier used before, and suggests products for the rest. Never touches a line the owner decided. */
  async function match() {
    const now = readDeliveryDraft(owner);
    const key = matchKey(now);
    if (key === matched.current) return;
    matched.current = key;
    setBusy("matching");
    const result = await matchBill({
      supplier: now.supplier, billNo: now.billNo, billDate: now.billDate, total: rupeesIn(now.total), texts: now.lines.map((line) => line.text),
    }).catch(() => ({ ok: false as const }));
    setBusy((was) => (was === "matching" ? null : was));
    if (readDeliveryDraft(owner).requestId !== now.requestId || matched.current !== key) return;
    if (!result.ok) {
      matched.current = "";
      return setFailed("matchFailed");
    }
    setFailed((was) => (was === "matchFailed" ? null : was));
    const found = new Map(now.lines.map((line, i) => [line.key, result.matches[i]]));
    update(({ lines, again }) => ({
      earlier: result.earlier, again: again && result.earlier !== null,
      lines: lines.map((line) => {
        const match = found.get(line.key);
        if (!match || line.decided || !line.text) return line;
        if (match.item) return withProduct(line, match.item, { perCase: match.perCase, remembered: true });
        const bare = { ...line, product: null, remembered: false, suggestions: match.suggestions };
        return match.suggestions.length ? { ...bare, fresh: null } : { ...bare, fresh: line.fresh ?? freshFrom(line) };
      }),
    }));
  }

  function addPage(bill: ReadBill, image: string) {
    setPhotos((all) => [...all, image]);
    update((now) => {
      const lines = [...now.lines, ...bill.lines.map((line) => lineFromReading(line, crypto.randomUUID()))];
      const total = bill.total === null ? now.total : String(bill.total);
      const returned = [...now.returned, ...bill.returned];
      return {
        started: true, fromPhoto: true, lines, returned, total,
        supplier: now.supplier || bill.supplier, billNo: now.billNo || bill.billNo, billDate: now.billDate || (bill.billDate ?? ""),
        share: sharesByDefault({ ...bill, total: rupeesIn(total), returned, lines: lines.flatMap((line) => line.read ?? []) }),
      };
    });
  }

  async function read(load: () => Promise<Blob | null>) {
    const { requestId } = readDeliveryDraft(owner);
    setBusy("reading");
    setProblem(null);
    setUnread(null);
    const file = await load().catch(() => null);
    const image = file && (await shrinkPhoto(file).catch(() => null));
    setScanning(image);
    const result: ReadResult = image ? await readBillPhoto(image).catch(() => ({ ok: false as const, error: "aiFailed" as const })) : { ok: false, error: "photo" };
    setBusy(null);
    setScanning(null);
    // Cleared, or signed out, while the photo was being read.
    if (readDeliveryDraft(owner).requestId !== requestId) return;
    if (!result.ok || !result.bill.lines.length) {
      setUnread(image);
      return setProblem(result.ok ? "nothing" : result.error);
    }
    addPage(result.bill, image!);
    await match();
  }

  // A photo taken with Smart Scan on the Inventory screen.
  const readHandedOver = React.useEffectEvent(() => {
    const photo = billPhoto.take();
    if (photo) void read(async () => photo);
  });
  React.useEffect(() => {
    const timer = window.setTimeout(() => readHandedOver());
    return () => window.clearTimeout(timer);
  }, []);

  function pick(product: Product) {
    changeLine(searching!, (line) => ({ ...withProduct(line, product), decided: true }));
    setSearching(null);
  }
  const makeNew = (key: string) => {
    changeLine(key, (line) => ({ ...line, product: null, remembered: false, fresh: line.fresh ?? freshFrom(line), decided: true }));
    setSearching(null);
  };

  const numbers = draft.lines.map(lineNumbers);
  const takenBack = returnedMoney(draft.returned);
  const sum = totals(numbers.map((n) => n.amount), rupeesIn(draft.total), draft.share, takenBack);
  const ready = draft.lines.filter(lineReady).length;
  const waiting = ready < draft.lines.length || (draft.earlier !== null && !draft.again);

  async function save() {
    setFailed(null);
    if (waiting) {
      setStrict(true);
      // Goes to the first thing that still needs the owner, once it is marked.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const first = document.querySelector<HTMLElement>('[data-receive] [data-needs], [data-receive] [aria-invalid="true"]');
        first?.scrollIntoView({ block: "center", behavior: "smooth" });
        first?.focus({ preventScroll: true });
      }));
      return setFailed("incomplete");
    }
    setBusy("saving");
    const result: SaveResult | null = await saveDelivery({
      requestId: draft.requestId, fromPhoto: draft.fromPhoto, supplier: draft.supplier, billNo: draft.billNo, billDate: draft.billDate,
      total: rupeesIn(draft.total), share: draft.share, returned: takenBack, again: draft.again,
      lines: draft.lines.map((line, i) => ({
        itemId: line.product?.id ?? null,
        fresh: line.product || !line.fresh ? null : { ...line.fresh, price: Number(line.fresh.price) },
        text: line.text, read: line.read, perCase: numbers[i].perCase, amount: numbers[i].amount,
        paid: numbers[i].paid, free: numbers[i].free, counted: numbers[i].counted, damaged: numbers[i].damaged, expiry: line.expiry || null,
      })),
    }).catch(() => null);
    if (result?.ok || result?.error === "used") {
      saved.current = true;
      return router.push(`/receive/${result.id}?saved=${result.ok ? "now" : "earlier"}`);
    }
    setBusy(null);
    if (!result) return setFailed("noAnswer");
    if (result.error === "again") return update(() => ({ earlier: { id: result.id, savedAt: "" } }));
    setFailed(result.error);
  }

  const choose = (camera: boolean, label: string, look: string, icon: React.ReactNode) => (
    <label className={cn(look, "cursor-pointer focus-within:ring-2 focus-within:ring-primary/60 focus-within:ring-offset-2", busy && "pointer-events-none opacity-60")}>
      {icon}{label}
      <input
        type="file" accept="image/jpeg,image/png,image/webp" {...(camera ? { capture: "environment" as const } : {})} disabled={busy != null} className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // the same photo can be chosen again
          if (file) void read(async () => file);
        }}
      />
    </label>
  );
  const byHand = () => {
    setProblem(null);
    setUnread(null);
    update(({ lines }) => ({ started: true, lines: lines.length ? lines : [emptyLine(crypto.randomUUID())] }));
  };
  const reading = (
    <>
      {busy === "reading" && scanning ? <ScanningPhoto photo={scanning} /> : null}
      <div role="status" className="text-sm text-muted-foreground empty:hidden">{busy === "reading" ? <Reading /> : busy === "matching" ? t("receive.matching") : null}</div>
      <FormError>{problem ? t(problem === "nothing" ? "receive.nothing" : `error.${problem}`) : null}</FormError>
      {unread && !busy ? <button type="button" onClick={() => read(async () => (await fetch(unread)).blob())} className={secondary}>{t("receive.retry")}</button> : null}
    </>
  );

  if (!draft.started) {
    return (
      <section className="mx-auto grid w-full max-w-lg gap-3 rounded-2xl border border-border bg-card p-5">
        <h1 className="text-lg font-semibold tracking-tight">{t("receive.new")}</h1>
        <p className="text-sm text-muted-foreground">{t("receive.intro")}</p>
        {choose(true, t("receive.photo"), `${primary} min-h-14 text-base`, <Camera className="h-5 w-5" aria-hidden="true" />)}
        <div className="grid grid-cols-2 gap-2">
          {choose(false, t("receive.choose"), secondary, <Images className="h-4 w-4 shrink-0" aria-hidden="true" />)}
          <button type="button" disabled={busy != null} onClick={byHand} className={secondary}><Keyboard className="h-4 w-4 shrink-0" aria-hidden="true" />{t("receive.byHand")}</button>
        </div>
        {reading}
        <p className="text-xs text-muted-foreground">{t("receive.photoTip")} {t("receive.photoNote")}</p>
        <details className="border-t border-border pt-2">
          <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-primary">{t("receive.sample")}</summary>
          <p className="mb-2 text-xs text-muted-foreground">{t("receive.sampleHint")}</p>
          <div className="grid grid-cols-2 gap-2">
            {samples.map((n) => (
              <button key={n} type="button" disabled={busy != null} onClick={() => read(async () => { const r = await fetch(`/samples/bill-${n}.jpg`); return r.ok ? r.blob() : null; })} className="overflow-hidden rounded-xl border border-border bg-background text-left text-xs font-semibold disabled:opacity-60">
                {/* Small, already compressed, and only loaded when this part is opened. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/samples/bill-${n}.jpg`} alt="" loading="lazy" className="h-24 w-full object-cover object-top" />
                <span className="block px-2 py-2">{t(`receive.sample${n}`)}</span>
              </button>
            ))}
          </div>
        </details>
      </section>
    );
  }

  const searched = draft.lines.find((line) => line.key === searching);
  const header = (id: "supplier" | "billNo" | "billDate", label: string, more: React.ComponentProps<"input"> = {}) => (
    <label className="grid gap-1 text-sm font-medium">{label}
      <input value={draft[id]} autoComplete="off" onChange={(e) => update(() => ({ [id]: e.target.value }))} onBlur={() => void match()} className={field} {...more} />
    </label>
  );

  return (
    <div data-receive className="mx-auto grid w-full max-w-2xl gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight">{t("receive.new")}</h1>
        <button type="button" onClick={() => setClearing(true)} className="min-h-11 text-sm font-semibold text-muted-foreground underline underline-offset-2">{t("receive.startOver")}</button>
      </div>

      <section className="grid gap-3 rounded-2xl border border-border bg-card p-4">
        {header("supplier", t("receive.supplier"), { list: "known-suppliers" })}
        <datalist id="known-suppliers">{suppliers.map((name) => <option key={name} value={name} />)}</datalist>
        <div className="grid gap-3 min-[350px]:grid-cols-2">
          {header("billNo", t("receive.billNo"))}
          {header("billDate", t("receive.billDate"), { type: "date" })}
        </div>
        {draft.earlier && !draft.again ? (
          <div role="alert" data-needs className="grid gap-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-semibold">{draft.earlier.savedAt ? t("receive.earlier", { when: formatIst(draft.earlier.savedAt, t("lang")) }) : t("receive.earlierPlain")}</p>
            <div className="grid grid-cols-2 gap-2">
              <Link href={`/receive/${draft.earlier.id}`} className={secondary}>{t("receive.openEarlier")}</Link>
              <button type="button" onClick={() => update(() => ({ again: true }))} className={secondary}>{t("receive.different")}</button>
            </div>
          </div>
        ) : null}
        {photos.length ? <button type="button" onClick={() => setViewing(true)} className="min-h-11 justify-self-start text-sm font-semibold text-primary underline underline-offset-2">{t("receive.seePhoto")}</button> : null}
      </section>

      <ul aria-label={t("receive.items")} className="grid gap-3">
        {draft.lines.map((line, i) => (
          <DeliveryLineCard
            key={line.key} line={line} cost={sum.costs[i]} strict={strict}
            onChange={(change) => changeLine(line.key, (now) => ({ ...now, ...change, decided: now.decided || "fresh" in change }))}
            onPick={(product) => changeLine(line.key, (now) => ({ ...withProduct(now, product), decided: true }))}
            onSearch={() => setSearching(line.key)} onNew={() => makeNew(line.key)}
            onRemove={() => update(({ lines }) => ({ lines: lines.filter((other) => other.key !== line.key) }))}
          />
        ))}
      </ul>
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={() => update(({ lines }) => ({ lines: [...lines, emptyLine(crypto.randomUUID())] }))} className={secondary}><Plus className="h-4 w-4" aria-hidden="true" />{t("receive.addItem")}</button>
        {choose(true, t("receive.addPage"), secondary, <Camera className="h-4 w-4" aria-hidden="true" />)}
      </div>
      {reading}

      <section className="grid gap-3 rounded-2xl border border-border bg-card p-4 text-sm">
        <Row label={t("receive.sum")} value={sum.sum === null ? "–" : rupees(sum.sum)} />
        {sum.sum === null ? <p className="text-muted-foreground">{t("receive.noSum")}</p> : null}
        {draft.returned.length ? (
          <div>
            <Row label={t("receive.returned")} value={takenBack ? `-${rupees(takenBack)}` : "–"} />
            <p className="text-muted-foreground">{t("receive.returnedHint", { items: draft.returned.map((item) => item.text || t("receive.typed")).join(", ") })}</p>
          </div>
        ) : null}
        {sum.other !== 0 ? (
          <>
            <Row label={t("receive.other")} value={`${sum.other > 0 ? "+" : ""}${rupees(sum.other)}`} />
            {sum.suspicious ? <p className="font-medium text-amber-900">{t("receive.suspicious")}</p> : null}
            <label className="flex min-h-11 items-center gap-3 font-medium">
              <input type="checkbox" checked={draft.share} onChange={(e) => update(() => ({ share: e.target.checked }))} className="h-5 w-5 accent-primary" />{t("receive.share")}
            </label>
          </>
        ) : null}
        <label className="flex items-center justify-between gap-3 font-semibold">{t("receive.total")} (₹)
          <input value={draft.total} inputMode="decimal" autoComplete="off" onChange={(e) => update(() => ({ total: e.target.value }))} onBlur={() => void match()} className={`${field} max-w-36 text-right font-semibold tabular-nums`} />
        </label>
      </section>

      <div className="grid gap-2">
        <FormError>{failed && (failed !== "incomplete" || waiting) ? t(failed === "noAnswer" ? "receive.noAnswer" : failed === "matchFailed" ? "receive.matchFailed" : `receive.error.${failed}`) : null}</FormError>
        <p className="text-center text-sm text-muted-foreground">{t("receive.ready", { done: ready, all: draft.lines.length })}</p>
        <button type="button" disabled={busy != null || !draft.lines.length} onClick={save} className={`${primary} min-h-14 text-base`}>{busy === "saving" ? t("common.saving") : t("receive.save")}</button>
      </div>

      {searched ? (
        <ProductPicker title={t("receive.which")} hint={searched.text || t("receive.typed")} products={products} onPick={pick} onNew={() => makeNew(searched.key)} onClose={() => setSearching(null)} />
      ) : null}
      <Dialog open={viewing} onOpenChange={setViewing}>
        <DialogContent className="max-h-[92dvh] max-w-3xl overflow-auto">
          <DialogHeader><DialogTitle>{t("receive.photoAlt")}</DialogTitle><DialogDescription className="sr-only">{t("receive.photoAlt")}</DialogDescription></DialogHeader>
          {/* Made in this browser, so next/image has nothing to optimise. Wide enough to read on a phone. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div className="mt-3 grid gap-3 overflow-x-auto">{photos.map((photo, i) => <img key={i} src={photo} alt={t("receive.photoAlt")} className="w-[200%] max-w-none rounded-xl sm:w-full" />)}</div>
        </DialogContent>
      </Dialog>
      <Dialog open={clearing} onOpenChange={setClearing}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t("receive.startOver")}</DialogTitle><DialogDescription>{t("receive.startOverAsk")}</DialogDescription></DialogHeader>
          <div className="mt-4 grid gap-2">
            <button type="button" className={`${button} bg-red-700 text-white`} onClick={() => { startNextDelivery(owner); setPhotos([]); setProblem(null); setFailed(null); setStrict(false); setClearing(false); matched.current = ""; }}>{t("receive.startOverYes")}</button>
            <button type="button" className={secondary} onClick={() => setClearing(false)}>{t("receive.keep")}</button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ScanningPhoto({ photo }: { photo: string }) {
  const { t } = useLocale();
  return (
    <div className="relative h-64 overflow-hidden rounded-2xl border border-border bg-card">
      {/* Made in this browser, so next/image has nothing to optimise. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo} alt={t("receive.photoAlt")} className="h-full w-full object-cover object-top" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-black/35" />
        <motion.div
          className="absolute left-0 right-0 top-0 h-16 bg-gradient-to-b from-primary/40 to-transparent"
          animate={{ y: [0, 192, 0] }}
          transition={{ duration: 1.4, ease: "easeInOut", repeat: Infinity }}
        />
        <div className="absolute inset-x-0 bottom-4 grid place-items-center">
          <div className="rounded-full border border-border bg-card/70 px-4 py-2 text-sm font-medium backdrop-blur">
            <span className="mr-2 text-primary">{t("receive.scanning")}</span>
            <motion.span className="inline-block text-muted-foreground" animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1, repeat: Infinity }}>...</motion.span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Most bills take a few seconds. When the AI is busy it can take most of a minute, and saying so keeps people from giving up. */
function Reading() {
  const { t } = useLocale();
  const [long, setLong] = React.useState(false);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setLong(true), 9000);
    return () => window.clearTimeout(timer);
  }, []);
  return <p>{t(long ? "receive.readingLong" : "receive.reading")}</p>;
}

function Row({ label, value }: { label: string; value: string }) {
  return <p className="flex justify-between gap-3"><span className="text-muted-foreground">{label}</span><span className="font-medium tabular-nums">{value}</span></p>;
}
