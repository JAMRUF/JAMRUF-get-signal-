import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "Supabase function secrets are incomplete." }, 500);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Sign in is required." }, 401);
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const adminClient = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  const caller = authData.user;
  if (authError || !caller) return json({ error: "Your session is invalid. Please sign in again." }, 401);

  let payload: Record<string, unknown>;
  try { payload = await req.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
  const action = payload.action;

  if (action === "submit") {
    const txHash = typeof payload.tx_hash === "string" ? payload.tx_hash.trim() : "";
    if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) return json({ error: "Enter a valid BEP20 transaction hash (0x followed by 64 hexadecimal characters)." }, 400);
    const { data, error } = await adminClient.from("payment_submissions").insert({
      user_id: caller.id, network: "BEP20", tx_hash: txHash, status: "pending",
    }).select("id,status,submitted_at").single();
    if (error) return json({ error: "Could not submit payment for review: " + error.message }, 400);
    return json({ ok: true, payment: data, message: "Payment submitted. It will be reviewed by an administrator." }, 201);
  }

  const { data: profile, error: profileError } = await adminClient.from("profiles")
    .select("role").eq("id", caller.id).maybeSingle();
  if (profileError || profile?.role !== "admin") return json({ error: "Administrator access required." }, 403);

  if (action === "list_pending") {
    const { data: rows, error } = await adminClient.from("payment_submissions")
      .select("id,user_id,network,tx_hash,status,submitted_at")
      .eq("status", "pending").order("submitted_at", { ascending: true }).limit(50);
    if (error) return json({ error: error.message }, 500);
    const payments = [];
    for (const row of rows ?? []) {
      const [{ data: customer }, { data: customerProfile }] = await Promise.all([
        adminClient.auth.admin.getUserById(row.user_id),
        adminClient.from("profiles").select("full_name").eq("id", row.user_id).maybeSingle(),
      ]);
      payments.push({ ...row, email: customer?.user?.email ?? null, full_name: customerProfile?.full_name ?? null });
    }
    return json({ ok: true, payments });
  }

  if (action !== "approve") return json({ error: "Unknown action." }, 400);
  const paymentId = Number(payload.payment_id);
  if (!Number.isSafeInteger(paymentId) || paymentId <= 0) return json({ error: "A valid payment ID is required." }, 400);

  const { data: payment, error: paymentError } = await adminClient.from("payment_submissions")
    .select("id,user_id,network,tx_hash,status,submitted_at").eq("id", paymentId).maybeSingle();
  if (paymentError || !payment) return json({ error: "Payment submission not found." }, 404);
  if (payment.status === "rejected") return json({ error: "This payment was rejected and cannot be approved." }, 409);

  const now = new Date();
  let expiresAt: string | null = null;
  if (payment.status !== "approved") {
    const { data: changed, error: approveError } = await adminClient.from("payment_submissions")
      .update({ status: "approved" }).eq("id", paymentId).eq("status", "pending")
      .select("id").maybeSingle();
    if (approveError) return json({ error: "Could not approve payment: " + approveError.message }, 500);
    if (!changed) return json({ error: "This payment was already processed. Refresh the payment list." }, 409);
  }

  const { data: currentSubscription, error: currentSubscriptionError } = await adminClient.from("subscriptions")
    .select("expires_at,status").eq("user_id", payment.user_id).maybeSingle();
  if (currentSubscriptionError) return json({ error: "Could not check the current subscription: " + currentSubscriptionError.message }, 500);
  if (payment.status === "approved" && currentSubscription?.status === "active" && currentSubscription.expires_at) {
    expiresAt = currentSubscription.expires_at;
  } else {
    expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const { error: subscriptionError } = await adminClient.from("subscriptions").upsert({
      user_id: payment.user_id, plan: "monthly", amount: 10, currency: "USD",
      payment_network: "BEP20", status: "active", trial_ends_at: null,
      expires_at: expiresAt, created_at: now.toISOString(),
    }, { onConflict: "user_id" });
    if (subscriptionError) return json({ error: "Payment approved, but subscription activation failed: " + subscriptionError.message }, 500);
  }

  const { data: customerData, error: customerError } = await adminClient.auth.admin.getUserById(payment.user_id);
  const recipient = customerData?.user?.email;
  if (customerError || !recipient) return json({ error: "Subscription activated, but customer email could not be retrieved." }, 502);

  const { data: priorNotice, error: noticeReadError } = await adminClient.from("payment_email_notifications")
    .select("status").eq("payment_submission_id", paymentId).maybeSingle();
  if (noticeReadError) return json({ error: "Subscription activated, but email status could not be checked." }, 500);
  if (priorNotice?.status === "sent") return json({ ok: true, already_sent: true, expires_at: expiresAt });

  await adminClient.from("payment_email_notifications").upsert({
    payment_submission_id: paymentId, user_id: payment.user_id,
    recipient_email: recipient, status: "pending", last_error: null, updated_at: now.toISOString(),
  }, { onConflict: "payment_submission_id" });

  const resendKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail = Deno.env.get("EMAIL_FROM");
  if (!resendKey || !fromEmail) {
    await adminClient.from("payment_email_notifications").update({
      status: "failed", last_error: "RESEND_API_KEY or EMAIL_FROM is not configured.", updated_at: new Date().toISOString(),
    }).eq("payment_submission_id", paymentId);
    return json({ error: "Subscription is active, but email is not configured. Add RESEND_API_KEY and EMAIL_FROM in Supabase Edge Function secrets, then approve this payment again to retry." }, 503);
  }

  const expiryText = new Date(expiresAt).toUTCString();
  const safeEmail = escapeHtml(recipient);
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#172033;line-height:1.6"><h2>JAMRUF GET SIGNAL — Payment confirmed</h2><p>Hello,</p><p>Your subscription payment has been approved. Your monthly access is now active.</p><table cellpadding="8" style="border-collapse:collapse"><tr><td><b>Registered email</b></td><td>${safeEmail}</td></tr><tr><td><b>Amount</b></td><td>USD 10.00</td></tr><tr><td><b>Payment network</b></td><td>USDT BEP20</td></tr><tr><td><b>Transaction hash</b></td><td>${escapeHtml(payment.tx_hash)}</td></tr><tr><td><b>Approval date</b></td><td>${now.toUTCString()}</td></tr><tr><td><b>Access expires</b></td><td>${expiryText}</td></tr></table><p>Thank you for choosing JAMRUF GET SIGNAL.</p></body></html>`;
  const sendResponse = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + resendKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: fromEmail, to: [recipient], subject: "JAMRUF GET SIGNAL — Payment confirmed",
      html, text: `Your USD 10 monthly USDT BEP20 payment has been approved. Your subscription is active until ${expiryText}. Transaction: ${payment.tx_hash}`,
    }),
  });
  const sendBody = await sendResponse.json().catch(() => ({}));
  if (!sendResponse.ok) {
    await adminClient.from("payment_email_notifications").update({
      status: "failed", last_error: String(sendBody.message ?? sendBody.error ?? "Email provider rejected the request").slice(0, 1000),
      updated_at: new Date().toISOString(),
    }).eq("payment_submission_id", paymentId);
    return json({ error: "Subscription is active, but confirmation email failed. Retry approval after checking the Resend settings." }, 502);
  }

  await adminClient.from("payment_email_notifications").update({
    status: "sent", provider_message_id: sendBody.id ?? null,
    last_error: null, sent_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq("payment_submission_id", paymentId);
  return json({ ok: true, email_sent: true, expires_at: expiresAt, recipient });
});
