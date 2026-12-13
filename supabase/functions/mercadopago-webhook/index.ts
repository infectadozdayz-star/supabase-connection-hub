import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, x-signature, x-request-id", "Access-Control-Allow-Methods": "POST, OPTIONS, GET" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const hex = (bytes: Uint8Array) => Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
const claimCode = () => "IZ-" + crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
async function validSignature(req: Request, paymentId: string, secret: string) {
  const signature = req.headers.get("x-signature") || ""; const requestId = req.headers.get("x-request-id") || "";
  const parts = Object.fromEntries(signature.split(",").map((part) => { const [key, ...value] = part.trim().split("="); return [key, value.join("=")]; }));
  if (!parts.ts || !parts.v1 || !requestId) return false;
  const manifest = "id:" + paymentId.toLowerCase() + ";request-id:" + requestId + ";ts:" + parts.ts + ";";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest))));
  return digest.length === parts.v1.length && [...digest].reduce((same, char, i) => same | (char.charCodeAt(0) ^ parts.v1.charCodeAt(i)), 0) === 0;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "GET") return json({ ok: true });
  if (req.method !== "POST") return json({ error: "Método inválido" }, 405);
  try {
    const secret = Deno.env.get("MP_WEBHOOK_SECRET"); const token = Deno.env.get("MP_ACCESS_TOKEN"); const url = Deno.env.get("SUPABASE_URL"); const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!secret || !token || !url || !serviceKey) return json({ error: "Webhook não configurado" }, 500);
    const body = await req.json(); const paymentId = String(new URL(req.url).searchParams.get("data.id") || body?.data?.id || "");
    if (!paymentId || !await validSignature(req, paymentId, secret)) return json({ error: "Assinatura inválida" }, 401);
    const response = await fetch("https://api.mercadopago.com/v1/payments/" + encodeURIComponent(paymentId), { headers: { Authorization: "Bearer " + token } });
    if (!response.ok) return json({ error: "Não foi possível consultar o pagamento" }, 502);
    const payment = await response.json(); const orderId = payment.external_reference; const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    if (!orderId || Math.round(Number(payment.transaction_amount) * 100) !== 3500 || payment.currency_id !== "BRL") return json({ error: "Dados do pagamento não correspondem ao pedido" }, 400);
    const { data: order, error: orderError } = await admin.from("purchase_orders").select("id,provider_payment_id,claim_code,payment_status").eq("id", orderId).maybeSingle();
    if (orderError || !order) return json({ error: "Pedido não encontrado" }, 404);
    if (order.provider_payment_id && String(order.provider_payment_id) !== paymentId) return json({ error: "Pagamento não corresponde ao pedido" }, 409);
    if (payment.status === "approved") {
      const update: Record<string, unknown> = { payment_status: "paid", provider_payment_id: paymentId, paid_at: new Date().toISOString() };
      if (!order.claim_code) update.claim_code = claimCode();
      const { error } = await admin.from("purchase_orders").update(update).eq("id", orderId).eq("payment_status", "pending").is("claim_code", null);
      if (error && !order.claim_code) { const { error: retryError } = await admin.from("purchase_orders").update({ payment_status: "paid", provider_payment_id: paymentId, paid_at: new Date().toISOString() }).eq("id", orderId).eq("payment_status", "pending"); if (retryError) throw retryError; }
      if (order.payment_status === "pending" && order.claim_code) { const { error: paidError } = await admin.from("purchase_orders").update({ payment_status: "paid", provider_payment_id: paymentId, paid_at: new Date().toISOString() }).eq("id", orderId); if (paidError) throw paidError; }
    } else if (payment.status === "refunded" || payment.status === "charged_back") {
      const { error } = await admin.from("purchase_orders").update({ payment_status: "refunded" }).eq("id", orderId); if (error) throw error;
    } else if (["rejected", "cancelled"].includes(payment.status)) {
      const { error } = await admin.from("purchase_orders").update({ payment_status: "failed", provider_payment_id: paymentId }).eq("id", orderId).eq("payment_status", "pending"); if (error) throw error;
    }
    return json({ ok: true });
  } catch (error) { console.error("mercadopago-webhook:", error); return json({ error: "Falha ao processar notificação" }, 500); }
});
