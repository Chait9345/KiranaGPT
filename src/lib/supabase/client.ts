import { createClient } from "@supabase/supabase-js";

import { getSupabaseEnv } from "@/lib/supabase/env";

const { url, anonKey } = getSupabaseEnv();

export const supabase = createClient(url, anonKey);
