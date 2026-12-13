import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const code = () => "IZ-" + crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método inválido" }, 405);
  const url = Deno.env.get("SUPABASE_URL"); const anon = Deno.env.get("SUPABASE_ANON_KEY"); const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const accessToken = Deno.env.get("MP_ACCESS_TOKEN"); const publicKey = Deno.env.get("MP_PUBLIC_KEY");
  if (!url || !anon || !serviceKey) return json({ error: "Supabase não configurado" }, 500);
  try {
    const auth = req.headers.get("Authorization") || "";
    const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return json({ error: "Faça login para continuar" }, 401);
    const body = await req.json();
    if (body.action === "config") return publicKey ? json({ publicKey }) : json({ error: "Chave pública do Mercado Pago não configurada" }, 503);
    if (body.action !== "pay" || !accessToken) return json({ error: "Checkout ainda não configurado" }, 503);
    const form = body.formData ?? {}; const payer = form.payer ?? {};
    if (!form.payment_method_id) return json({ error: "Método de pagamento inválido" }, 400);
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: profile, error: profileError } = await admin.from("player_profiles").select("game_nick").eq("user_id", user.id).maybeSingle();
    if (profileError || !profile?.game_nick) return json({ error: "Complete seu nick no jogo no perfil antes de pagar" }, 400);
    const orderId = crypto.randomUUID();
    const { error: insertError } = await admin.from("purchase_orders").insert({ id: orderId, user_id: user.id, buyer_email: user.email, item_sku: "vip-black-30-days", item_name: "VIP Black · 70 slots", game_nick: profile.game_nick, price_cents: 3500, payment_status: "pending", fulfillment_status: "pending" });
    if (insertError) throw insertError;
    const paymentBody: Record<string, unknown> = { transaction_amount: 35, description: "VIP Black · InfectadoZ · 70 slots", payment_method_id: form.payment_method_id, payer: { email: user.email, ...(payer.identification ? { identification: payer.identification } : {}) }, external_reference: orderId, notification_url: url + "/functions/v1/mercadopago-webhook", metadata: { order_id: orderId, user_id: user.id, item_sku: "vip-black-30-days" } };
    for (const field of ["token", "installments", "issuer_id"]) if (form[field] !== undefined) paymentBody[field] = form[field];
    const response = await fetch("https://api.mercadopago.com/v1/payments", { method: "POST", headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json", "X-Idempotency-Key": orderId }, body: JSON.stringify(paymentBody) });
    const payment = await response.json();
    if (!response.ok) { await admin.from("purchase_orders").update({ payment_status: "failed" }).eq("id", orderId); return json({ error: payment.message || "Mercado Pago recusou a cobrança" }, 400); }
    const status = payment.status === "approved" ? "paid" : payment.status === "rejected" || payment.status === "cancelled" ? "failed" : "pending";
    const update: Record<string, unknown> = { provider_payment_id: String(payment.id), payment_status: status };
    if (status === "paid") { update.paid_at = new Date().toISOString(); update.claim_code = code(); }
    const { error: updateError } = await admin.from("purchase_orders").update(update).eq("id", orderId);
    if (updateError) throw updateError;
    const tx = payment.point_of_interaction?.transaction_data ?? {};
    return json({ order_id: orderId, payment_id: payment.id, status: payment.status, status_detail: payment.status_detail, qr_code: tx.qr_code, qr_code_base64: tx.qr_code_base64, ticket_url: tx.ticket_url, claim_code: status === "paid" ? update.claim_code : null });
  } catch (error) { console.error("create-payment:", error); return json({ error: "Não foi possível criar o pagamento. Tente novamente." }, 500); }
});
