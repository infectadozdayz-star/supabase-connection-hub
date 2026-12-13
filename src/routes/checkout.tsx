import { useEffect, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

declare global { interface Window { MercadoPago?: any; } }
type CheckoutResult = { order_id: string; payment_id: number; status: string; status_detail?: string; qr_code?: string; qr_code_base64?: string; ticket_url?: string; claim_code?: string | null; };
let mercadoPagoScript: Promise<void> | undefined;
function loadMercadoPago() {
  if (window.MercadoPago) return Promise.resolve();
  if (!mercadoPagoScript) mercadoPagoScript = new Promise((resolve, reject) => {
    const script = document.createElement("script"); script.src = "https://sdk.mercadopago.com/js/v2";
    script.onload = () => resolve(); script.onerror = () => reject(new Error("Não foi possível carregar o checkout do Mercado Pago.")); document.head.appendChild(script);
  });
  return mercadoPagoScript;
}
export const Route = createFileRoute("/checkout")({ head: () => ({ meta: [{ title: "Checkout | InfectadoZ" }, { name: "description", content: "Pague o VIP Black com Pix ou cartão no checkout seguro do Mercado Pago." }] }), component: CheckoutPage });
function CheckoutPage() {
  const [session, setSession] = useState<Session | null>(null); const [authReady, setAuthReady] = useState(false);
  const [result, setResult] = useState<CheckoutResult | null>(null); const [message, setMessage] = useState(""); const [loading, setLoading] = useState(false);
  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => { if (active) { setSession(data.session); setAuthReady(true); } }).catch(() => active && setAuthReady(true));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => { if (active) { setSession(next); setAuthReady(true); } });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    if (!session || result) return; let active = true; let controller: any;
    (async () => {
      try {
        setLoading(true);
        const { data: config, error: configError } = await supabase.functions.invoke("create-payment", { body: { action: "config" } });
        if (configError) throw configError;
        if (!config?.publicKey) throw new Error("Checkout ainda não configurado no Supabase.");
        await loadMercadoPago(); if (!active || !window.MercadoPago) return;
        const mp = new window.MercadoPago(config.publicKey, { locale: "pt-BR" });
        controller = await mp.bricks().create("payment", "iz-payment-brick", {
          initialization: { amount: 35, payer: { email: session.user.email } },
          customization: { paymentMethods: { creditCard: "all", debitCard: "all", bankTransfer: ["pix"], ticket: [] } },
          callbacks: {
            onReady: () => { if (active) setLoading(false); },
            onError: () => { if (active) setMessage("O Mercado Pago não conseguiu carregar. Atualize a página e tente novamente."); },
            onSubmit: async ({ formData }: { formData: Record<string, unknown> }) => {
              setLoading(true); setMessage("");
              const { data, error } = await supabase.functions.invoke("create-payment", { body: { action: "pay", formData } });
              if (error) { setLoading(false); throw new Error("Não foi possível iniciar o pagamento. Confira os dados e tente novamente."); }
              if (active) { setResult(data as CheckoutResult); setLoading(false); }
              return data;
            },
          },
        });
      } catch (error) { if (active) { setMessage(error instanceof Error ? error.message : "Não foi possível iniciar o checkout."); setLoading(false); } }
    })();
    return () => { active = false; if (controller?.unmount) controller.unmount(); };
  }, [session, result]);
  useEffect(() => {
    if (!result?.order_id || result.status === "approved") return; let active = true;
    const refresh = async () => {
      const { data } = await (supabase as any).from("purchase_orders").select("payment_status,claim_code").eq("id", result.order_id).maybeSingle();
      if (active && data?.payment_status === "paid") setResult((current) => current ? { ...current, status: "approved", claim_code: data.claim_code } : current);
    };
    void refresh(); const timer = window.setInterval(() => void refresh(), 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [result?.order_id, result?.status]);
  const shell: React.CSSProperties = { minHeight: "100vh", background: "#0e100e", color: "#f0f1e9", fontFamily: "Arial,sans-serif", padding: "28px 16px" };
  const card: React.CSSProperties = { maxWidth: 760, margin: "24px auto", padding: "clamp(22px,5vw,46px)", border: "1px solid #ffffff20", background: "#151813", boxShadow: "0 24px 70px #0008" };
  const button: React.CSSProperties = { display: "inline-block", background: "#f34b35", color: "#11130f", padding: "13px 18px", fontWeight: 800, border: 0, textDecoration: "none", cursor: "pointer", marginTop: 16 };
  return <main style={shell}>
    <header style={{ maxWidth: 760, margin: "0 auto", display: "flex", justifyContent: "space-between", borderBottom: "1px solid #ffffff20", paddingBottom: 16 }}><Link to="/" style={{ color: "#f0f1e9", fontWeight: 900, fontStyle: "italic", textDecoration: "none" }}>INFECTADO<span style={{ color: "#f34b35" }}>Z</span></Link><Link to="/" style={{ color: "#c4c8bb", fontSize: 13 }}>Voltar à loja</Link></header>
    <section style={card}>
      <div style={{ color: "#f34b35", fontSize: 11, fontWeight: 800, letterSpacing: ".2em" }}>CHECKOUT SEGURO · MERCADO PAGO</div>
      <h1 style={{ fontSize: "clamp(34px,7vw,54px)", lineHeight: 1, margin: "14px 0", textTransform: "uppercase" }}>VIP Black</h1>
      <p style={{ color: "#b9beb0", lineHeight: 1.7, margin: 0 }}>70 slots VIP · pagamento por Pix ou cartão</p>
      <div style={{ display: "flex", justifyContent: "space-between", borderBlock: "1px solid #ffffff1a", padding: "18px 0", margin: "22px 0", fontWeight: 800 }}><span>Total</span><span>R$ 35,00</span></div>
      {!authReady ? <p>Verificando sua conta...</p> : !session ? <div><p style={{ color: "#c3c6bb", lineHeight: 1.7 }}>Entre na sua conta para associar o pagamento ao seu nick e acompanhar o código de resgate.</p><Link to="/conta" style={button}>Entrar para continuar</Link></div> : result ? <div style={{ border: "1px solid #ffffff1a", padding: 18, background: "#0f120e" }}>
        {result.status === "approved" ? <><strong style={{ color: "#75d994" }}>Pagamento aprovado</strong><p>Seu código de resgate:</p><code style={{ color: "#f4cc7b", fontSize: 20, letterSpacing: ".12em" }}>{result.claim_code || "Atualizando código..."}</code><p style={{ color: "#c0c4b8", lineHeight: 1.7 }}>Copie o código e abra um ticket no Discord do InfectadoZ para receber o item no jogo.</p><Link to="/conta" style={button}>Ir às minhas compras</Link></> : <><strong style={{ color: "#f2c46d" }}>Aguardando confirmação do pagamento</strong><p style={{ color: "#bcc0b4", lineHeight: 1.6 }}>Esta página atualizará automaticamente quando o Mercado Pago confirmar o pagamento.</p>{result.qr_code_base64 && <img alt="QR Code Pix" src={"data:image/png;base64," + result.qr_code_base64} style={{ display: "block", width: 220, maxWidth: "100%", margin: "18px auto", background: "white", padding: 10 }} />}{result.qr_code && <><p style={{ fontSize: 12 }}>Pix copia e cola</p><textarea readOnly value={result.qr_code} style={{ width: "100%", minHeight: 90, background: "#0a0c09", color: "#eee", border: "1px solid #444", padding: 10 }} /><button style={button} onClick={() => navigator.clipboard.writeText(result.qr_code || "")}>Copiar Pix</button></>}{result.ticket_url && <p><a href={result.ticket_url} target="_blank" rel="noreferrer" style={{ color: "#f2c46d" }}>Abrir pagamento no Mercado Pago</a></p>}</>}
      </div> : <><div id="iz-payment-brick" />{loading && <p style={{ color: "#b9beb0" }}>Carregando opções de pagamento…</p>}{message && <p role="alert" style={{ color: "#ff8f79", background: "#f34b3515", border: "1px solid #f34b3550", padding: 12 }}>{message}</p>}<p style={{ color: "#858b7e", fontSize: 11, lineHeight: 1.6 }}>O código de resgate só aparece após a confirmação do pagamento.</p></>}
    </section>
  </main>;
}
