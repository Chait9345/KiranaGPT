// The app's usual buttons, for screens that are built from plain elements.
const button = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-center text-sm font-semibold transition-opacity disabled:opacity-60";
export const primaryButton = `${button} bg-primary text-primary-foreground`;
/** Only for what saves or takes money. */
export const saveButton = `${button} min-h-13 bg-save text-base text-white`;
export const dangerButton = `${button} bg-missing text-white`;
export const secondaryButton = `${button} border border-primary bg-card text-primary`;
export const textButton = "min-h-11 text-left text-sm font-semibold text-primary underline underline-offset-4 decoration-border";
export const bigInput = "h-12 text-base";
export const panel = "grid gap-3 rounded-2xl bg-card p-4";
