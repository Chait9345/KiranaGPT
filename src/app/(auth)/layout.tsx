import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-background px-4 py-10">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-6">
          <div className="text-lg font-semibold tracking-tight">KiranaGPT</div>
          <div className="mt-1 text-sm text-muted-foreground">
            Sign in to manage inventory, ledger, and AI insights.
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
