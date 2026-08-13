"use client";

import * as React from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";

export function EliteWelcomeOverlay() {
  const [visible, setVisible] = React.useState(true);

  React.useEffect(() => {
    const t = window.setTimeout(() => setVisible(false), 900);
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
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="fixed inset-0 z-[100] grid place-items-center bg-background"
          aria-label="Welcome"
        >
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            className="flex flex-col items-center gap-2"
          >
            <Image src="/logo.png" alt="KiranaGPT" width={220} height={58} priority className="h-12 w-auto" />
            <div className="text-sm text-muted-foreground">Ab Kirana Hoga Digital</div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
