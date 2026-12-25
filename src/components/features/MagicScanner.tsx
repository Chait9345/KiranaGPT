"use client";

import * as React from "react";
import { Camera, FileImage, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Webcam from "react-webcam";

import { useLocale } from "@/components/providers/LocaleProvider";
import { FormError } from "@/components/ui/field";
import { useDeliveryDraft } from "@/lib/delivery-draft";
import { billPhoto } from "@/lib/handoff";
import { cn } from "@/lib/utils";

const SAMPLE = "/samples/bill-1.jpg";

const button = "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-60";
const primary = `${button} bg-primary text-primary-foreground`;
const secondary = `${button} border border-border bg-muted text-foreground`;

/** Takes the photo of a supplier bill. The Receive screen reads it, and stock only changes after counting. */
export function MagicScanner({ owner }: { owner: string }) {
  const { t } = useLocale();
  const router = useRouter();
  const webcam = React.useRef<Webcam>(null);
  const unfinished = useDeliveryDraft(owner).started;
  const [camera, setCamera] = React.useState<"off" | "starting" | "on" | "failed">("off");
  const [failed, setFailed] = React.useState(false);

  async function send(load: () => Promise<Blob | null | undefined>) {
    setFailed(false);
    const photo = await load().catch(() => null);
    if (!photo) return setFailed(true);
    billPhoto.give(photo);
    router.push("/receive/new");
  }

  function takePhoto() {
    const shot = webcam.current?.getScreenshot();
    if (!shot) return;
    setCamera("off");
    void send(async () => (await fetch(shot)).blob());
  }

  return (
    <section aria-label={t("scan.title")} className="grid gap-3 rounded-2xl border border-border bg-card p-4">
      <div>
        <h2 className="text-sm font-semibold">{t("scan.title")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t(unfinished ? "scan.unfinished" : "scan.hint")}</p>
      </div>

      {unfinished ? (
        // One delivery at a time, so the items of two bills never get mixed.
        <Link href="/receive/new" className={`${primary} justify-self-start`}>{t("scan.continue")}</Link>
      ) : camera === "starting" || camera === "on" ? (
        <div className="grid gap-2">
          <div className="relative overflow-hidden rounded-xl bg-black">
            <Webcam
              ref={webcam}
              audio={false}
              screenshotFormat="image/jpeg"
              screenshotQuality={0.92}
              forceScreenshotSourceSize
              videoConstraints={{ facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }}
              // Only once there is a picture. Before that, taking a photo would do nothing.
              onLoadedData={() => setCamera("on")}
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
          <button type="button" onClick={() => setCamera("starting")} className={primary}>
            <Camera className="h-4 w-4" aria-hidden="true" />{t("scan.openCamera")}
          </button>
          <label className={cn(secondary, "cursor-pointer focus-within:ring-2 focus-within:ring-primary/60")}>
            <Upload className="h-4 w-4" aria-hidden="true" />{t("scan.upload")}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ""; // the same photo can be chosen again
                if (file) void send(async () => file);
              }}
            />
          </label>
          <button type="button" onClick={() => send(async () => { const r = await fetch(SAMPLE); return r.ok ? r.blob() : null; })} className={secondary}>
            <FileImage className="h-4 w-4" aria-hidden="true" />{t("scan.sample")}
          </button>
        </div>
      )}

      <FormError>{failed ? t("error.photo") : camera === "failed" ? t("scan.cameraFailed") : null}</FormError>
    </section>
  );
}
