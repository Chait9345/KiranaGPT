"use client";

import * as React from "react";
import { Camera, FileImage, Plus, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import Webcam from "react-webcam";

import { useLocale } from "@/components/providers/LocaleProvider";
import { FormError, inputClass } from "@/components/ui/field";
import { confirmInventoryItems, processImage, type ConfirmInventoryResult, type ProcessImageResult } from "@/lib/actions/process-image";
import { shrinkPhoto } from "@/lib/photo";
import { cn } from "@/lib/utils";

const SAMPLE = "/samples/supplier-bill.jpg";

// Numbers stay text while they are being edited. Empty means "not clear in the
// photo", and has to be filled in before anything is saved.
type Draft = { key: number; name: string; quantity: string; unit: string; price: string };
type Problem = Extract<ProcessImageResult, { ok: false }>["error"] | Extract<ConfirmInventoryResult, { ok: false }>["error"];

const wholeNumber = /^\d+$/;
const amount = /^\d+(\.\d{1,2})?$/;
const button = "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-60";
const primary = `${button} bg-primary text-primary-foreground`;
const secondary = `${button} border border-border bg-muted text-foreground`;

export function MagicScanner() {
  const { t } = useLocale();
  const router = useRouter();
  const webcam = React.useRef<Webcam>(null);
  const nextKey = React.useRef(1);
  const [camera, setCamera] = React.useState<"off" | "starting" | "on" | "failed">("off");
  const [photo, setPhoto] = React.useState<string | null>(null);
  const [drafts, setDrafts] = React.useState<Draft[] | null>(null);
  const [busy, setBusy] = React.useState<"reading" | "saving" | null>(null);
  const [problem, setProblem] = React.useState<Problem | null>(null);
  const [saved, setSaved] = React.useState(0);

  const blank = (): Draft => ({ key: nextKey.current++, name: "", quantity: "", unit: "", price: "" });
  const change = (key: number, patch: Partial<Draft>) =>
    setDrafts((rows) => rows?.map((row) => (row.key === key ? { ...row, ...patch } : row)) ?? null);

  async function read(load: () => Promise<Blob | null>) {
    setBusy("reading");
    setProblem(null);
    setDrafts(null);
    setSaved(0);
    try {
      const file = await load();
      const image = file && (await shrinkPhoto(file).catch(() => null));
      if (!image) return setProblem("photo");
      setPhoto(image);
      const result = await processImage(image);
      if (!result.ok) return setProblem(result.error);
      setDrafts(result.items.map((item) => ({
        key: nextKey.current++, name: item.item_name, unit: item.unit_type,
        quantity: item.stock_level == null ? "" : String(item.stock_level),
        price: item.price_per_unit == null ? "" : String(item.price_per_unit),
      })));
    } catch {
      setProblem("aiFailed");
    } finally {
      setBusy(null);
    }
  }

  function takePhoto() {
    const shot = webcam.current?.getScreenshot();
    if (!shot) return;
    setCamera("off");
    void read(async () => (await fetch(shot)).blob());
  }

  async function save() {
    if (!drafts?.length) return;
    if (drafts.some((d) => !d.name.trim() || !wholeNumber.test(d.quantity.trim()) || !amount.test(d.price.trim()))) {
      return setProblem("incomplete");
    }
    setBusy("saving");
    setProblem(null);
    const result = await confirmInventoryItems(drafts.map((d) => ({
      item_name: d.name, stock_level: Number(d.quantity), price_per_unit: Number(d.price), unit_type: d.unit,
    }))).catch(() => ({ ok: false as const, error: "notSaved" as const }));
    setBusy(null);
    if (!result.ok) return setProblem(result.error);
    setSaved(result.added);
    setDrafts(null);
    setPhoto(null);
    router.refresh();
  }

  const box = (value: string, valid: RegExp) => cn(inputClass, !valid.test(value.trim()) && "border-amber-600 bg-amber-50");

  return (
    <section aria-label={t("scan.title")} className="grid gap-3 rounded-2xl border border-border bg-card p-4">
      <div>
        <h2 className="text-sm font-semibold">{t("scan.title")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("scan.hint")}</p>
      </div>

      {camera === "starting" || camera === "on" ? (
        <div className="grid gap-2">
          <div className="relative overflow-hidden rounded-xl bg-black">
            <Webcam
              ref={webcam}
              audio={false}
              screenshotFormat="image/jpeg"
              screenshotQuality={0.92}
              forceScreenshotSourceSize
              videoConstraints={{ facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }}
              onUserMedia={() => setCamera("on")}
              onUserMediaError={() => setCamera("failed")}
              className="max-h-[70dvh] w-full object-contain"
            />
            {camera === "starting" ? <p role="status" className="absolute inset-0 grid place-items-center text-sm text-white">{t("scan.cameraStarting")}</p> : null}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={takePhoto} disabled={camera !== "on"} className={primary}>{t("scan.takePhoto")}</button>
            <button type="button" onClick={() => setCamera("off")} className={secondary}>{t("scan.closeCamera")}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy != null} onClick={() => setCamera("starting")} className={primary}>
            <Camera className="h-4 w-4" aria-hidden="true" />{t("scan.openCamera")}
          </button>
          <label className={cn(secondary, "cursor-pointer focus-within:ring-2 focus-within:ring-primary/60", busy && "pointer-events-none opacity-60")}>
            <Upload className="h-4 w-4" aria-hidden="true" />{t("scan.upload")}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy != null}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ""; // the same photo can be chosen again
                if (file) void read(async () => file);
              }}
            />
          </label>
          <button type="button" disabled={busy != null} onClick={() => read(async () => { const r = await fetch(SAMPLE); return r.ok ? r.blob() : null; })} className={secondary}>
            <FileImage className="h-4 w-4" aria-hidden="true" />{t("scan.sample")}
          </button>
        </div>
      )}

      <div role="status" className="text-sm text-muted-foreground">
        {busy === "reading" ? t("scan.reading") : saved ? t("scan.saved", { n: saved }) : null}
      </div>
      <FormError>{problem ? t(`error.${problem}`) : camera === "failed" ? t("scan.cameraFailed") : null}</FormError>

      {drafts ? (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {/* The photo is a data URL made in this browser, so next/image has nothing to optimise. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photo ? <img src={photo} alt={t("scan.photoAlt")} className="max-h-[60dvh] w-full rounded-xl border border-border object-contain" /> : null}
          <div className="grid content-start gap-3">
            <div>
              <h3 className="text-sm font-semibold">{t("scan.review")}</h3>
              <p className="mt-1 text-xs text-muted-foreground">{drafts.length ? t("scan.reviewHint") : t("scan.nothing")}</p>
            </div>
            {drafts.map((d) => (
              <div key={d.key} className="grid grid-cols-6 gap-2 rounded-xl border border-border p-3">
                <input aria-label={t("item.name")} placeholder={t("item.name")} value={d.name} onChange={(e) => change(d.key, { name: e.target.value })} className={cn("col-span-5", box(d.name, /\S/))} />
                <button type="button" onClick={() => setDrafts((rows) => rows?.filter((row) => row.key !== d.key) ?? null)} aria-label={t("scan.removeRow", { name: d.name })} className="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-muted">
                  <Trash2 className="h-4 w-4" />
                </button>
                <input aria-label={t("item.stock")} placeholder={t("item.stock")} inputMode="numeric" value={d.quantity} onChange={(e) => change(d.key, { quantity: e.target.value })} className={cn("col-span-2", box(d.quantity, wholeNumber))} />
                <input aria-label={t("item.unit")} placeholder={t("item.unit")} value={d.unit} onChange={(e) => change(d.key, { unit: e.target.value })} className={cn("col-span-2", inputClass)} />
                <input aria-label={t("item.price")} placeholder={t("item.price")} inputMode="decimal" value={d.price} onChange={(e) => change(d.key, { price: e.target.value })} className={cn("col-span-2", box(d.price, amount))} />
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setDrafts((rows) => [...(rows ?? []), blank()])} className={secondary}>
                <Plus className="h-4 w-4" aria-hidden="true" />{t("scan.addRow")}
              </button>
              <button type="button" onClick={save} disabled={busy != null || !drafts.length} className={primary}>
                {busy === "saving" ? t("common.saving") : t("scan.save")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
