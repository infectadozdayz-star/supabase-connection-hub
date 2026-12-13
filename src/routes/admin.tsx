import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Administração | InfectadoZ" }, { name: "description", content: "Acompanhamento de pagamentos e entregas do InfectadoZ." }, { property: "og:title", content: "Administração | InfectadoZ" }, { property: "og:description", content: "Acompanhamento de pagamentos e entregas do InfectadoZ." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: AdminPage,
});

type Order = {
  id: string; user_id: string; item_name: string; game_nick: string; buyer_email: string; claim_code: string;
  payment_status: string; fulfillment_status: string; created_at: string; delivered_at?: string | null;
};

const demoOrders: Order[] = [
  { id: "demo-pending", user_id: "demo-player-1", item_name: "VIP Black · 70 slots", game_nick: "SobreviventeDemo", buyer_email: "jogador.demo@example.test", claim_code: "IZ-DEMO-7K4P", payment_status: "paid", fulfillment_status: "pending", created_at: "2026-12-12T12:00:00.000Z" },
  { id: "demo-completed", user_id: "demo-player-2", item_name: "VIP Black · 70 slots", game_nick: "WandererDemo", buyer_email: "wanderer.demo@example.test", claim_code: "IZ-DEMO-3M8Q", payment_status: "paid", fulfillment_status: "completed", created_at: "2026-12-11T16:30:00.000Z", delivered_at: "2026-12-11T17:00:00.000Z" },
];

function AdminPage() {
  const [preview, setPreview] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState("");

  useEffect(() => { setPreview(new URLSearchParams(window.location.search).get("preview") === "1"); }, []);
  useEffect(() => {
    let alive = true;
    try {
      supabase.auth.getSession().then(({data}) => { if(alive){setSession(data.session);setAuthReady(true);} }).catch(()=>{if(alive){setNotice("Não foi possível conectar ao Supabase Auth.");setAuthReady(true);}});
      const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{if(alive){setSession(next);setAuthReady(true);}});
      return ()=>{alive=false;subscription.unsubscribe();};
    } catch { setNotice("Conecte o Supabase Auth no projeto Lovable.");setAuthReady(true);return ()=>{alive=false;}; }
  }, []);

  const isAdmin = session?.user.app_metadata?.["role"] === "admin";
  const loadOrders = useCallback(async () => {
    if (!session || !isAdmin) return;
    setLoading(true); setNotice("");
    try {
      const [orderResult, profileResult] = await Promise.all([
        (supabase as any).from("purchase_orders")
          .select("id,user_id,item_name,game_nick,buyer_email,claim_code,payment_status,fulfillment_status,created_at,delivered_at")
          .order("created_at",{ascending:false}),
        (supabase as any).from("player_profiles").select("user_id,game_nick"),
      ]);
      if(orderResult.error)throw orderResult.error;
      if(profileResult.error)throw profileResult.error;
      const currentNicks = new Map<string,string>((profileResult.data ?? []).map((profile:any)=>[profile.user_id,profile.game_nick]));
      setOrders((orderResult.data ?? []).map((order:Order)=>({...order,game_nick:currentNicks.get(order.user_id)||order.game_nick})));
    } catch {
      setNotice("A lista só aparece depois que as tabelas e políticas seguras de pedidos forem criadas no Supabase pela Lovable.");
    } finally { setLoading(false); }
  }, [session,isAdmin]);

  useEffect(()=>{void loadOrders();},[loadOrders]);

  useEffect(() => {
    if (preview || !session || !isAdmin) return;
    let active = true;
    const refresh = () => { if (active) void loadOrders(); };
    const channel = (supabase as any).channel("admin-purchase-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "purchase_orders" }, refresh)
      .subscribe();
    const interval = window.setInterval(refresh, 30000);
    return () => { active = false; window.clearInterval(interval); void (supabase as any).removeChannel(channel); };
  }, [preview, session, isAdmin, loadOrders]);

  const displayedOrders = preview ? demoOrders : orders;
  const visible=useMemo(()=>{
    const term=query.trim().toLocaleLowerCase("pt-BR");
    return displayedOrders.filter(order=>!term||[order.game_nick,order.buyer_email,order.item_name,order.claim_code].some(value=>String(value??"").toLocaleLowerCase("pt-BR").includes(term)));
  },[displayedOrders,query]);
  const paid=displayedOrders.filter(o=>o.payment_status==="paid").length;
  const awaitingPayment=displayedOrders.filter(o=>o.payment_status==="pending").length;
  const pending=displayedOrders.filter(o=>o.payment_status==="paid"&&o.fulfillment_status!=="completed").length;
  const completed=displayedOrders.filter(o=>o.fulfillment_status==="completed").length;

  async function completeDelivery(order: Order) {
    if(preview||order.payment_status!=="paid"||order.fulfillment_status==="completed")return;
    setBusyId(order.id);setNotice("");
    try {
      const {error}=await (supabase as any).from("purchase_orders").update({fulfillment_status:"completed",delivered_at:new Date().toISOString()}).eq("id",order.id).eq("payment_status","paid").eq("fulfillment_status","pending");
      if(error)throw error;
      await loadOrders();
    } catch { setNotice("Não foi possível concluir a entrega. Verifique o acesso de administrador e as políticas do Supabase."); }
    finally { setBusyId(""); }
  }

  return <main className="iz-admin">
    <style>{adminStyles}</style>
    <header className="iz-admin-top"><Link to="/" className="iz-admin-brand">INFECTADO<span>Z</span></Link><div><Link to="/conta">Minha conta</Link><Link to="/">Loja</Link></div></header>
    <section className="iz-admin-main">
      <div className="iz-admin-kicker">CONTROLE DO SERVIDOR</div><h1>Painel <em>admin</em></h1><p className="iz-admin-intro">Confirme o pagamento, confira o nick e o código enviado no Discord, e marque a entrega após entregar o item no jogo.</p>
      {preview && <div className="iz-preview-banner"><strong>PRÉVIA DO PAINEL</strong><span>Dados fictícios · nenhuma ação altera pedidos reais</span></div>}
      {!preview && !authReady ? <div className="iz-admin-card">Verificando acesso...</div> : !preview && !session ? <div className="iz-admin-card"><h2>Entre para continuar</h2><p>O painel exige uma conta com função administrativa.</p><Link className="iz-admin-primary" to="/conta">Entrar</Link></div> : !preview && !isAdmin ? <div className="iz-admin-card"><h2>Acesso restrito</h2><p>Esta conta não possui a função de administrador. A função é atribuída pelo Supabase e não pode ser escolhida no cadastro.</p><Link to="/conta">Voltar à conta</Link></div> : <>
        <div className="iz-admin-stats"><div><small>Aguardando pagamento</small><strong className="amber">{awaitingPayment}</strong></div><div><small>Pagamentos confirmados</small><strong className="green">{paid}</strong></div><div><small>Entregas pendentes</small><strong className="amber">{pending}</strong></div><div><small>Concluídas</small><strong className="green">{completed}</strong></div></div>
        {notice&&<div className="iz-admin-notice">{notice}</div>}
        <div className="iz-admin-toolbar"><div><h2>Pedidos</h2><span>{visible.length} registros</span></div><div className="iz-admin-search"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar nick, e-mail ou código"/><button onClick={()=>void loadOrders()} disabled={loading||preview}>{preview?"Exemplo":loading?"Atualizando...":"Atualizar"}</button></div></div>
        <div className="iz-admin-table-wrap"><table><thead><tr><th>Jogador</th><th>Item</th><th>Compra</th><th>Pagamento</th><th>Entrega</th><th>Ação</th></tr></thead><tbody>
          {visible.map(order=><tr key={order.id}><td><strong>{order.game_nick||"Nick não informado"}</strong><small>{order.buyer_email}</small></td><td>{order.item_name}</td><td><code>{order.claim_code||"—"}</code><small>{new Date(order.created_at).toLocaleString("pt-BR")}</small></td><td><span className={order.payment_status==="paid"?"iz-admin-badge paid":order.payment_status==="failed"||order.payment_status==="refunded"?"iz-admin-badge failed":"iz-admin-badge"}>{order.payment_status==="paid"?"Pago":order.payment_status==="failed"?"Falhou":order.payment_status==="refunded"?"Reembolsado":"Aguardando"}</span></td><td><span className={order.fulfillment_status==="completed"?"iz-admin-badge complete":"iz-admin-badge pending"}>{order.fulfillment_status==="completed"?"Concluído":"Pendente"}</span></td><td>{order.fulfillment_status==="completed"?<span className="iz-admin-done">Entregue ✓</span>:preview?<span className="iz-admin-preview-action">Prévia</span>:<button className="iz-admin-complete" disabled={order.payment_status!=="paid"||busyId===order.id} onClick={()=>void completeDelivery(order)}>{busyId===order.id?"Salvando...":"Confirmar entrega"}</button>}</td></tr>)}
          {!visible.length&&<tr><td className="iz-admin-empty" colSpan={6}>{loading?"Carregando pedidos...":notice?"Aguardando configuração segura do banco de dados.":"Nenhum pedido encontrado."}</td></tr>}
        </tbody></table></div>
        <p className="iz-admin-foot">Um pedido só pode ser concluído após o pagamento confirmado. Ao concluir, o status fica verde e deixa de aparecer como pendente.</p>
      </>}
    </section>
  </main>;
}

const adminStyles=`
.iz-admin{min-height:100vh;background:#0e100e;color:#f0f1e9;font-family:"DM Sans",Arial,sans-serif;padding:0 24px 54px}.iz-admin *{box-sizing:border-box}.iz-admin-top{height:76px;max-width:1200px;margin:auto;border-bottom:1px solid #ffffff17;display:flex;align-items:center;justify-content:space-between}.iz-admin-brand{font:900 24px Impact,sans-serif;font-style:italic;color:#f1f1e9;text-decoration:none}.iz-admin-brand span{color:#f34b35}.iz-admin-top>div{display:flex;gap:22px}.iz-admin-top>div a{color:#bfc2b8;font-size:11px;text-decoration:none}.iz-admin-main{max-width:1200px;margin:62px auto}.iz-admin-kicker{font-weight:800;color:#f34b35;font-size:9px;letter-spacing:.23em}.iz-admin h1{font:900 clamp(48px,8vw,82px)/.9 Impact,sans-serif;text-transform:uppercase;margin:15px 0}.iz-admin h1 em{font-style:normal;color:#f34b35}.iz-admin-intro{max-width:610px;color:#a8aca0;font-size:12px;line-height:1.75}.iz-admin-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:30px 0}.iz-admin-stats>div,.iz-admin-card{background:#171a16;border:1px solid #ffffff15;padding:20px}.iz-admin-stats small{display:block;color:#a5a99d;font-size:10px}.iz-admin-stats strong{display:block;margin-top:8px;font:800 32px Impact,sans-serif}.iz-admin-stats .amber{color:#f0c267}.iz-admin-stats .green{color:#72d38e}.iz-admin-badge.failed{color:#ff7a6b;border-color:#ff7a6b66;background:#ff7a6b12}.iz-preview-banner{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:24px 0;padding:13px 16px;border:1px solid #f2c46d66;background:#f2c46d12;color:#f4d692;font-size:10px;letter-spacing:.06em}.iz-preview-banner strong{font-size:9px;letter-spacing:.16em}.iz-admin-preview-action{display:inline-block;border:1px solid #ffffff2b;color:#aaa;padding:8px 10px;font-size:9px}.iz-admin-notice{margin:18px 0;padding:13px 15px;border:1px solid #e9bb5d55;background:#e9bb5d0e;color:#f0d596;font-size:11px;line-height:1.6}.iz-admin-toolbar{display:flex;justify-content:space-between;align-items:end;gap:18px;margin:36px 0 14px}.iz-admin-toolbar h2,.iz-admin-card h2{font:800 29px Impact,sans-serif;text-transform:uppercase;margin:0}.iz-admin-toolbar>div:first-child span{font-size:10px;color:#92978a}.iz-admin-search{display:flex;gap:8px}.iz-admin-search input{width:min(320px,45vw);height:40px;background:#161914;border:1px solid #ffffff25;color:#f0f1e9;padding:0 11px;font-size:11px}.iz-admin-search button,.iz-admin-primary{height:40px;padding:0 14px;border:1px solid #d2fa6255;background:#22271e;color:#d2fa62;font-size:10px;font-weight:800;text-transform:uppercase;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none}.iz-admin-search button:disabled{opacity:.5}.iz-admin-table-wrap{overflow:auto;border:1px solid #ffffff18;background:#141712}.iz-admin table{width:100%;border-collapse:collapse;min-width:820px}.iz-admin th,.iz-admin td{text-align:left;padding:14px 12px;border-bottom:1px solid #ffffff12;vertical-align:middle;font-size:10px}.iz-admin th{background:#ffffff07;color:#9da294;text-transform:uppercase;letter-spacing:.1em;font-size:8px}.iz-admin td strong,.iz-admin td small{display:block}.iz-admin td small{color:#92978b;margin-top:5px;font-size:9px}.iz-admin td code{color:#efc879;font-size:10px;letter-spacing:.08em}.iz-admin-badge{display:inline-block;padding:6px 8px;border:1px solid #ffffff22;color:#b6baae;font-size:9px}.iz-admin-badge.paid,.iz-admin-badge.complete{color:#70d48d;border-color:#70d48d55;background:#70d48d0d}.iz-admin-badge.pending{color:#f1c46c;border-color:#f1c46c55;background:#f1c46c0b}.iz-admin-complete{border:1px solid #71d79066;background:#71d79015;color:#82e49f;padding:9px 10px;font-size:9px;font-weight:800;white-space:nowrap;cursor:pointer}.iz-admin-complete:disabled{opacity:.45;cursor:not-allowed}.iz-admin-done{color:#7cdb98;font-size:10px;font-weight:800;white-space:nowrap}.iz-admin-empty{text-align:center!important;color:#a6aa9f;padding:36px!important}.iz-admin-foot{color:#8f9489;font-size:10px;line-height:1.6;margin-top:15px}.iz-admin-card{max-width:600px;margin-top:30px}.iz-admin-card p{color:#a6aa9f;font-size:12px;line-height:1.7}.iz-admin-card>a:not(.iz-admin-primary){color:#f2c46d;font-size:11px}.@media(max-width:700px){.iz-admin{padding:0 14px 35px}.iz-admin-main{margin:38px auto}.iz-admin-stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.iz-admin-stats>div{padding:14px}.iz-admin-toolbar{display:block}.iz-admin-search{margin-top:13px}.iz-admin-search input{width:100%;flex:1;min-width:0}.iz-admin-top>div{gap:12px}}`;
