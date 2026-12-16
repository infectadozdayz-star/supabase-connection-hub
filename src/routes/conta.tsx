import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { createFileRoute } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/conta")({
  head: () => ({ meta: [{ title: "Minha conta | InfectadoZ" }, { name: "description", content: "Entre, crie sua conta InfectadoZ ou atualize seu nick de jogo." }, { property: "og:title", content: "Minha conta | InfectadoZ" }, { property: "og:description", content: "Entre, crie sua conta InfectadoZ ou atualize seu nick de jogo." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: AccountPage,
});

type Order = {
  id: string; item_name: string; buyer_email?: string; game_nick?: string;
  claim_code?: string | null; payment_status: string; fulfillment_status: string; created_at: string;
};
type Mode = "login" | "register" | "reset";

const NICK_TAKEN_MESSAGE = "Esse nick já está cadastrado. Escolha outro.";

function isNickConflict(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const value = error as { code?: string; message?: string; details?: string; hint?: string };
  const text = [value.message, value.details, value.hint].filter(Boolean).join(" ").toLowerCase();
  return value.code === "23505" || text.includes("game_nick_taken") || text.includes("player_profiles_game_nick") || text.includes("duplicate key") || text.includes("player_profiles_nick_unique") || text.includes("já está cadastrado");
}

function AccountPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [mode, setMode] = useState<Mode>("login");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [nick, setNick] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersNotice, setOrdersNotice] = useState("");

  useEffect(() => {
    let alive = true;
    try {
      const loadGameNick = async (currentSession: Session | null) => {
        if (!currentSession) { if (alive) setNick(""); return; }
        const fallback = String(currentSession.user.user_metadata?.["game_nick"] ?? "");
        try {
          const { data: profile, error } = await (supabase as any).from("player_profiles")
            .select("game_nick").eq("user_id", currentSession.user.id).maybeSingle();
          if (alive) setNick(String(!error && profile?.game_nick ? profile.game_nick : fallback));
        } catch { if (alive) setNick(fallback); }
      };
      supabase.auth.getSession().then(({ data }) => {
        if (alive) setSession(data.session);
        void loadGameNick(data.session);
      }).catch(() => alive && setMessage("Não foi possível conectar ao serviço de conta."));
      const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
        if (!alive) return;
        setSession(next);
        void loadGameNick(next);
      });
      return () => { alive = false; subscription.unsubscribe(); };
    } catch {
      setMessage("Conecte o Supabase Auth no projeto Lovable para ativar as contas.");
      return () => { alive = false; };
    }
  }, []);

  useEffect(() => {
    if (!session) { setOrders([]); setOrdersNotice(""); return; }
    let alive = true;
    (supabase as any).from("purchase_orders")
      .select("id,item_name,claim_code,payment_status,fulfillment_status,created_at")
      .eq("user_id", session.user.id).order("created_at", { ascending: false })
      .then(({ data, error }: { data: Order[] | null; error: { message: string } | null }) => {
        if (!alive) return;
        if (error) { setOrdersNotice("O histórico de compras será ativado quando a tabela segura de pedidos for criada no Supabase."); return; }
        setOrders(data ?? []);
      }).catch(() => alive && setOrdersNotice("O histórico de compras ainda não está disponível."));
    return () => { alive = false; };  }, [session]);

  useEffect(() => {
    if (!session) return;
    let alive = true;
    const refreshOrders = async () => {
      const { data, error } = await (supabase as any).from("purchase_orders")
        .select("id,item_name,claim_code,payment_status,fulfillment_status,created_at")
        .eq("user_id", session.user.id).order("created_at", { ascending: false });
      if (!alive) return;
      if (!error) setOrders(data ?? []);
    };
    const channel = (supabase as any).channel(`player-orders-${session.user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "purchase_orders", filter: `user_id=eq.${session.user.id}` }, () => void refreshOrders())
      .subscribe();
    const refreshTimer = window.setInterval(() => void refreshOrders(), 30000);
    return () => { alive = false; window.clearInterval(refreshTimer); void (supabase as any).removeChannel(channel); };
  }, [session]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setLoading(true);
    try {
      if (mode === "register") {
        if (!nick.trim()) throw new Error("Informe o nick usado no jogo.");
        if (password.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");
        if (password !== confirmPassword) throw new Error("As senhas não coincidem.");
        const cleanNick = nick.trim();
        const { data: available, error: availabilityError } = await (supabase as any).rpc(
          "is_player_nick_available",
          { p_nick: cleanNick },
        );
        if (availabilityError) throw new Error("Não foi possível verificar o nick agora. Tente novamente.");
        if (available !== true) throw new Error(NICK_TAKEN_MESSAGE);

        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { game_nick: cleanNick }, emailRedirectTo: window.location.origin + "/conta" },
        });
        if (error) {
          const { data: stillAvailable, error: recheckError } = await (supabase as any).rpc(
            "is_player_nick_available",
            { p_nick: cleanNick },
          );
          if (!recheckError && stillAvailable === false) throw new Error(NICK_TAKEN_MESSAGE);
          if (isNickConflict(error)) throw new Error(NICK_TAKEN_MESSAGE);
          throw error;
        }
        if (!data.session) setMessage("Cadastro criado. Confira seu e-mail para confirmar a conta e entrar.");
        else setMessage("Conta criada com sucesso.");
      } else if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + "/conta" });
        if (error) throw error;
        setMessage("Enviamos o link de redefinição para seu e-mail.");
      }
    } catch (error) {
      setMessage(isNickConflict(error) ? NICK_TAKEN_MESSAGE : error instanceof Error ? error.message : "Não foi possível concluir. Confira os dados e tente de novo.");
    } finally { setLoading(false); }
  }

  async function saveNick(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true); setMessage("");
    try {
      if (!session) throw new Error("Entre novamente para atualizar o perfil.");
      const { error } = await (supabase as any).rpc("save_player_nick", { p_nick: nick.trim() });
      if (error) {
        if (isNickConflict(error)) throw new Error(NICK_TAKEN_MESSAGE);
        throw new Error(error.message || "Não foi possível salvar o nick.");
      }
      setMessage("Nick do jogo atualizado.");
    } catch (error) {
      setMessage(isNickConflict(error) ? NICK_TAKEN_MESSAGE : error instanceof Error ? error.message : "Não foi possível salvar o nick.");
    }
    finally { setLoading(false); }
  }

  async function logout() { await supabase.auth.signOut(); setMessage("Você saiu da conta."); }
  const isAdmin = session?.user.app_metadata?.["role"] === "admin";

  return <main className="iz-account">
    <style>{styles}</style>
    <div className="iz-account-top"><Link to="/" className="iz-brand">INFECTADO<span>Z</span></Link><Link to="/" className="iz-back">Voltar à loja</Link></div>
    <div className={session ? "iz-account-shell iz-account-dashboard" : "iz-account-shell"}>
      <section className="iz-account-art"><div className="iz-art-glow"/><div className="iz-art-grid"/><div className="iz-symbol">Z</div><div className="iz-art-copy"><span>INFECTADOZ · DAYZ</span><h1>Sobreviva.<br/><em>Apoie.</em></h1><p>Entre para acompanhar seu VIP Black, o código de resgate e o status da entrega.</p></div></section>
      <section className="iz-account-panel">
        {session ? <>
          <div className="iz-eyebrow">CONTA VINCULADA À STEAM</div><h2>Meu perfil</h2><p className="iz-sub">Confira sua identidade Steam e informe seu nick exato no DayZ para vincular suas compras.</p>
          <div className="iz-steam-profile">{session.user.user_metadata?.steam_avatar && <img src={session.user.user_metadata.steam_avatar} alt="" />}<div><strong>{session.user.user_metadata?.steam_persona || "Jogador Steam"}</strong><small>SteamID64: {session.user.user_metadata?.steam_id || "Não identificado"}</small></div></div>
          <form onSubmit={saveNick} className="iz-form"><label>Nick no DayZ<input value={nick} onChange={e=>setNick(e.target.value)} required placeholder="Digite seu nick exato no servidor" /></label><button disabled={loading}>{loading ? "Salvando..." : "Confirmar meu nick"}</button></form>
          {message && <div className="iz-message">{message}</div>}
          <div className="iz-dashboard-stats"><div><small>Pedidos</small><strong>{orders.length}</strong></div><div><small>Pagamentos aprovados</small><strong>{orders.filter(order => order.payment_status === "paid").length}</strong></div><div><small>Entregas pendentes</small><strong>{orders.filter(order => order.payment_status === "paid" && order.fulfillment_status !== "completed").length}</strong></div></div><div className="iz-orders"><div className="iz-orders-title"><h3>Minhas compras</h3><span>{orders.length}</span></div>{ordersNotice ? <p className="iz-muted">{ordersNotice}</p> : orders.length ? orders.map(order=><article className="iz-order" key={order.id}><div><strong>{order.item_name}</strong><small>{new Date(order.created_at).toLocaleDateString("pt-BR")}</small></div><div className="iz-order-statuses"><span className={order.payment_status === "paid" ? "iz-status done" : order.payment_status === "failed" || order.payment_status === "refunded" ? "iz-status failed" : "iz-status"}>{order.payment_status === "paid" ? "Pagamento aprovado" : order.payment_status === "failed" ? "Pagamento não concluído" : order.payment_status === "refunded" ? "Reembolsado" : "Aguardando pagamento"}</span><span className={order.fulfillment_status === "completed" ? "iz-status done" : "iz-status pending"}>{order.fulfillment_status === "completed" ? "Item entregue" : order.payment_status === "paid" ? "Aguardando entrega" : "Entrega após pagamento"}</span></div>{order.claim_code && <div className="iz-code"><p>Código para seu ticket no Discord:</p><code>{order.claim_code}</code><button type="button" onClick={() => navigator.clipboard.writeText(order.claim_code || "")} style={{ display: "block", margin: "10px 0", padding: "9px 12px", border: "1px solid #f2c46d66", background: "#f2c46d14", color: "#f2c46d", cursor: "pointer", fontWeight: 800 }}>Copiar código</button><small>Abra um ticket no Discord do InfectadoZ e envie este código para receber seu item no jogo.</small></div>}</article>) : <p className="iz-muted">Suas compras e códigos aparecerão aqui após a confirmação do pagamento.</p>}</div>
          <div className="iz-account-actions">{isAdmin && <Link to="/admin" className="iz-admin-link">Abrir painel administrador →</Link>}<button className="iz-logout" onClick={logout}>Sair da conta</button></div>
        </> : <>
          <div className="iz-eyebrow">ACESSO SEGURO PELA STEAM</div>
          <h2>Entre para sobreviver</h2>
          <p className="iz-sub">Use sua conta Steam. Não é necessário criar outra senha ou informar e-mail.</p>
          <a className="iz-steam-login" href="https://zvlqixothdctlzpqpttp.supabase.co/functions/v1/steam-auth?action=login"><span>↗</span> ENTRAR COM STEAM</a>
          <div className="iz-steam-info"><strong>Como funciona</strong><p>1. A Steam confirma sua identidade.<br/>2. Identificamos seu SteamID64.<br/>3. Você informa seu nick no DayZ para vincular as compras ao jogador correto.</p></div>
          {typeof window !== "undefined" && new URLSearchParams(window.location.search).get("steam")==="cancelled" && <div className="iz-message">Login cancelado. Você pode tentar novamente.</div>}
          {message && <div className="iz-message">{message}</div>}
        </>}
      </section>
    </div>
  </main>;
}

const styles=`.iz-steam-login{display:flex;align-items:center;justify-content:center;gap:12px;margin:28px 0 18px;padding:17px 20px;background:#f34b35;color:#11130f;font-weight:900;letter-spacing:.1em;text-decoration:none;border:0}.iz-steam-login:hover{filter:brightness(1.08);transform:translateY(-1px)}.iz-steam-login span{font-size:20px}.iz-steam-info{padding:16px;border:1px solid #ffffff20;background:#0f120e;color:#c6cabc;font-size:12px;line-height:1.8}.iz-steam-info strong{color:#f2c46d}.iz-steam-info p{margin:8px 0 0}.iz-steam-profile{display:flex;align-items:center;gap:14px;padding:14px;border:1px solid #ffffff20;background:#0f120e;margin:18px 0}.iz-steam-profile img{width:54px;height:54px;object-fit:cover;border-radius:4px}.iz-steam-profile strong,.iz-steam-profile small{display:block}.iz-steam-profile small{color:#f2c46d;font-size:10px;margin-top:6px;overflow-wrap:anywhere}
.iz-account{min-height:100vh;background:#0e100e;color:#f0f1e9;font-family:"DM Sans",Arial,sans-serif;padding:0 24px 42px}.iz-account *{box-sizing:border-box}.iz-account-top{height:82px;max-width:1160px;margin:auto;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #ffffff17}.iz-brand{font:900 24px Impact,sans-serif;font-style:italic;color:#f0f1e9;text-decoration:none;letter-spacing:-.04em}.iz-brand span{color:#f34b35;text-shadow:0 0 17px #f34b3580}.iz-back{font-size:12px;color:#c5c8bd;text-decoration:none}.iz-account-shell{max-width:1080px;min-height:630px;margin:50px auto;display:grid;grid-template-columns:1fr 1fr;border:1px solid #ffffff16;background:#131612;box-shadow:0 30px 80px #0008}.iz-account-art{position:relative;overflow:hidden;min-height:620px;background:radial-gradient(ellipse at 70% 54%,#792c2528,transparent 45%),linear-gradient(145deg,#1b2019,#10120f);display:flex;align-items:flex-end;padding:52px}.iz-art-grid{position:absolute;inset:0;background-image:linear-gradient(#beca9d0b 1px,transparent 1px),linear-gradient(90deg,#beca9d0b 1px,transparent 1px);background-size:40px 40px;mask-image:linear-gradient(130deg,#000,transparent 90%)}.iz-art-glow{position:absolute;width:280px;aspect-ratio:1;border-radius:50%;background:#b5352720;filter:blur(50px);right:10%;top:20%}.iz-symbol{position:absolute;right:-8%;top:8%;font:italic 900 440px/.8 Impact,sans-serif;color:#c63e2c17;transform:rotate(-16deg);text-shadow:0 0 80px #f34b3510}.iz-art-copy{position:relative;z-index:1}.iz-art-copy>span,.iz-eyebrow{color:#f34b35;font-size:9px;font-weight:800;letter-spacing:.2em}.iz-art-copy h1{font:900 clamp(56px,7vw,82px)/.82 Impact,sans-serif;letter-spacing:-.03em;margin:18px 0;text-transform:uppercase}.iz-art-copy h1 em{color:#f34b35;font-style:normal}.iz-art-copy p{color:#aaaFA3;font-size:12px;line-height:1.8;max-width:350px}.iz-account-panel{padding:56px clamp(28px,5vw,64px);display:flex;flex-direction:column;justify-content:center}.iz-account-panel h2{font:900 42px/.95 Impact,sans-serif;text-transform:uppercase;margin:14px 0 10px}.iz-sub{font-size:12px;line-height:1.7;color:#a4a89d;margin:0 0 26px}.iz-form{display:grid;gap:15px}.iz-form label{font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:#bfc2b8;display:grid;gap:7px}.iz-form input{width:100%;height:45px;background:#0d100d;color:#f0f1e9;border:1px solid #ffffff25;padding:0 12px;font:12px Arial,sans-serif;outline:none}.iz-form input:focus{border-color:#f34b35}.iz-form input:disabled{color:#858a7e}.iz-form button,.iz-account-panel .iz-form>button{height:46px;border:0;background:#f34b35;color:#15150f;font-weight:900;font-size:10px;letter-spacing:.12em;text-transform:uppercase;cursor:pointer;margin-top:5px}.iz-form button:disabled{opacity:.55;cursor:wait}.iz-mode-links{display:flex;justify-content:space-between;gap:12px;margin-top:18px}.iz-mode-links button,.iz-logout{border:0;background:none;color:#b2b7aa;font:11px Arial,sans-serif;text-decoration:underline;cursor:pointer;padding:5px 0}.iz-message{margin-top:14px;background:#f34b3512;border:1px solid #f34b3550;color:#ffd5ca;padding:11px 12px;font-size:11px;line-height:1.5}.iz-dashboard-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:24px 0}.iz-dashboard-stats>div{background:#171a16;border:1px solid #ffffff15;padding:14px}.iz-dashboard-stats small{display:block;color:#a5a99d;font-size:9px}.iz-dashboard-stats strong{display:block;color:#f0f1e9;margin-top:6px;font:800 24px Impact,sans-serif}.iz-order-statuses{display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap}.iz-status.failed{color:#ff7a6b;border-color:#ff7a6b66;background:#ff7a6b12}.iz-orders{border-top:1px solid #ffffff17;margin-top:27px;padding-top:20px}.iz-orders-title{display:flex;align-items:center;justify-content:space-between}.iz-orders-title h3{font:700 22px Impact,sans-serif;text-transform:uppercase;margin:0}.iz-orders-title>span{font-size:10px;color:#f2c46d}.iz-muted{color:#9a9e92;font-size:11px;line-height:1.6}.iz-order{display:grid;grid-template-columns:1fr auto;gap:7px 12px;border-bottom:1px solid #ffffff13;padding:14px 0}.iz-order strong{font-size:11px}.iz-order small{display:block;color:#92978b;font-size:9px;margin-top:5px}.iz-status{font-size:9px;color:#f4c56b;border:1px solid #f4c56b50;padding:5px 7px;height:max-content}.iz-status.done{color:#73d592;border-color:#73d59266;background:#73d59212}.iz-code{grid-column:1/-1;color:#c8cbbb;font-size:10px}.iz-code code{color:#f3cb82;font-weight:800;letter-spacing:.1em}.iz-account-actions{display:flex;justify-content:space-between;align-items:center;margin-top:14px;gap:16px}.iz-admin-link{font-size:10px;color:#f2c46d;text-decoration:none}.iz-logout{color:#999d92}.iz-account-dashboard{width:100%;max-width:1160px;min-height:0;margin:28px auto;display:block}.iz-account-dashboard .iz-account-art{display:none}.iz-account-dashboard .iz-account-panel{width:100%;padding:clamp(22px,4vw,48px)}.iz-account-dashboard .iz-form{grid-template-columns:repeat(2,minmax(0,1fr));align-items:end}.iz-account-dashboard .iz-dashboard-stats{grid-template-columns:repeat(3,minmax(0,1fr))}.iz-account-dashboard .iz-order-statuses{justify-content:flex-start}@media(max-width:760px){.iz-account{padding:0 14px 24px}.iz-account-top{height:68px}.iz-account-shell{grid-template-columns:1fr;margin:24px auto;min-height:0}.iz-account-art{min-height:190px;padding:27px}.iz-symbol{font-size:230px;right:-7%;top:0}.iz-art-copy h1{font-size:48px;margin:10px 0}.iz-art-copy p{margin:0;max-width:270px}.iz-account-panel{padding:32px 24px}.iz-account-panel h2{font-size:36px}.iz-account-dashboard{width:100%;max-width:1160px;min-height:0;margin:28px auto;display:block}.iz-account-dashboard .iz-account-art{display:none}.iz-account-dashboard .iz-account-panel{width:100%;padding:clamp(22px,4vw,48px)}.iz-account-dashboard .iz-form{grid-template-columns:repeat(2,minmax(0,1fr));align-items:end}.iz-account-dashboard .iz-dashboard-stats{grid-template-columns:repeat(3,minmax(0,1fr))}.iz-account-dashboard .iz-order-statuses{justify-content:flex-start}@media(max-width:760px){.iz-account-dashboard{margin:14px auto}.iz-account-dashboard .iz-account-panel{padding:22px 16px}.iz-account-dashboard .iz-form{grid-template-columns:1fr}.iz-account-dashboard .iz-dashboard-stats{grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:18px 0}.iz-account-dashboard .iz-dashboard-stats>div{padding:10px 8px}.iz-account-dashboard .iz-dashboard-stats small{font-size:8px;line-height:1.3}.iz-account-dashboard .iz-dashboard-stats strong{font-size:21px}.iz-account-dashboard .iz-order{grid-template-columns:1fr;gap:10px}}}`;
