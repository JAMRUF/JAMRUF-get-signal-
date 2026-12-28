// JAMRUF GET SIGNAL — Binance Futures Engine (safe starter)
// This function deliberately does NOT place live orders.
// Deploy with Supabase JWT verification enabled. Keep Binance credentials
// in Edge Function secrets only; never expose them to the browser.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !supabaseAnonKey) {
    return json({ ok: false, error: "Supabase function environment is incomplete." }, 500);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return json({ ok: false, error: "Authentication required." }, 401);
  }

  // Forward the caller JWT so Supabase enforces the user's RLS policies.
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return json({ ok: false, error: "Invalid or expired session." }, 401);
  }

  if (req.method === "GET") {
    return json({
      ok: true,
      service: "jamruf-binance-futures-engine",
      authenticated: true,
      user_id: userData.user.id,
      mode: "SAFE_STARTER_NO_ORDERS",
      live_orders_enabled: false,
      message: "Backend is reachable. No Binance order can be placed by this starter.",
    });
  }

  if (req.method !== "POST") {
    return json({ ok: false, error: "Method not allowed." }, 405);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ ok: false, error: "Request body must be valid JSON." }, 400);
  }

  // Accept only a bounded analysis request. This is not an order endpoint.
  const symbol = payload.symbol;
  const interval = payload.interval;
  if (typeof symbol !== "string" || !/^[A-Z0-9]{2,20}USDT$/.test(symbol)) {
    return json({ ok: false, error: "A valid USDT symbol is required." }, 400);
  }
  if (interval !== "5m") {
    return json({ ok: false, error: "Only the configured 5m interval is accepted." }, 400);
  }

  return json({
    ok: true,
    accepted: true,
    symbol,
    interval,
    mode: "ANALYSIS_ONLY",
    live_orders_enabled: false,
    message: "Analysis request accepted. Trading execution is not implemented or enabled.",
  }, 202);
});
