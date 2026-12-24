import type { TranslationKey } from "@/lib/i18n/dictionary";

// The sign-in service answers with a code. Only these words are ever shown, so a
// link can never put its own message on the sign-in page.
const MESSAGES: Record<string, TranslationKey> = {
  invalid_credentials: "auth.error.wrong",
  user_already_exists: "auth.error.exists",
  email_exists: "auth.error.exists",
  weak_password: "auth.error.weak",
  email_address_invalid: "auth.error.email",
  validation_failed: "auth.error.email",
  over_request_rate_limit: "auth.error.busy",
  over_email_send_rate_limit: "auth.error.busy",
  email_not_confirmed: "auth.error.confirm",
  confirm: "auth.error.confirm",
  expired: "auth.error.expired",
};

export const authMessage = (code: string): TranslationKey => MESSAGES[code] ?? "auth.error.failed";
