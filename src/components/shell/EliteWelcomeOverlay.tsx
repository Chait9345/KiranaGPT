"use client";

import * as React from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";

export function EliteWelcomeOverlay() {
  const [visible, setVisible] = React.useState(true);

  React.useEffect(() => {
    const t = window.setTimeout(() => setVisible(false), 2500);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          key="elite-welcome"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="fixed inset-0 z-[100] grid place-items-center overflow-hidden"
          style={{ background: "linear-gradient(180deg, #020617 0%, #0f172a 100%)" }}
          aria-label="Welcome"
        >
          <div className="pointer-events-none absolute inset-0">
            <motion.div
              initial={{ y: "-120%" }}
              animate={{ y: "120%" }}
              transition={{ duration: 1.15, ease: "easeInOut", repeat: Infinity, repeatDelay: 0.15 }}
              className="absolute left-0 right-0 h-40"
              style={{
                background:
                  "linear-gradient(180deg, transparent 0%, rgba(34, 211, 238, 0.22) 50%, transparent 100%)",
                filter: "blur(2px)",
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(600px 420px at 50% 30%, rgba(34, 211, 238, 0.12), transparent 60%)",
              }}
            />
          </div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            className="relative flex flex-col items-center gap-3"
          >
            <motion.div
              animate={{ scale: [1, 1.04, 1], opacity: [0.92, 1, 0.92] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
              className="rounded-2xl border border-cyan-400/10 bg-white/5 px-5 py-4 backdrop-blur-md shadow-[0_0_30px_rgba(34,211,238,0.30)]"
            >
              <Image
                src="/logo.png"
                alt="KiranaGPT"
                width={260}
                height={70}
                priority
                className="h-14 w-auto mix-blend-screen [filter:drop-shadow(0_0_16px_rgba(34,211,238,0.65))]"
              />
            </motion.div>

            <div
              className="text-center text-base text-white/80"
              style={{ fontFamily: 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif' }}
            >
              Ab Kirana Hoga Digital
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
