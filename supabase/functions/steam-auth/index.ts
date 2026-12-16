// Steam OpenID 2.0 sign-in for InfectadoZ.
// Required Supabase secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, STEAM_OPENID_STATE_SECRET.
// The callback URL is this function's public URL; Steam realm is the public store domain.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SITE = "https://infectadoz.lovable.app";
const FUNCTION_URL = "https://zvlqixothdctlzpqpttp.supabase.co/functions/v1/steam-auth";
const OPENID_ENDPOINT = "https://steamcommunity.com/openid/login";
const cors = { "Access-Control-Allow-Origin": SITE, "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "GET, OPTIONS" };

function base64url(bytes: Uint8Array) {
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sign(value: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}
async function validState(value: string, signature: string, secret: string) {
  const expected = await sign(value, secret);
  return expected.length === signature.length && [...expected].reduce((n, c, i) => n | (c.charCodeAt(0) ^ signature.charCodeAt(i)), 0) === 0;
}
function redirect(path: string) { return Response.redirect(new URL(path, SITE), 302); }
function htmlError(message: string) {
  return new Response(`<!doctype html><meta charset="utf-8"><title>Steam | InfectadoZ</title><main style="font:16px Arial;background:#10120f;color:#eee;min-height:100vh;padding:48px"><h1>Não foi possível entrar pela Steam</h1><p>${message}</p><a style="color:#f34b35" href="${SITE}/conta">Voltar para InfectadoZ</a></main>`, { status: 400, headers: { ...cors, "Content-Type": "text/html; charset=utf-8" } });
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);
  const action = url.searchParams.get("action");
  const stateSecret = Deno.env.get("STEAM_OPENID_STATE_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!stateSecret || !supabaseUrl || !serviceKey) return htmlError("A autenticação Steam ainda precisa ser configurada nos secrets do Supabase.");
  if (action === "login") {
    const state = base64url(crypto.getRandomValues(new Uint8Array(24)));
    const signature = await sign(state, stateSecret);
    const returnTo = new URL(FUNCTION_URL);
    returnTo.searchParams.set("action", "callback");
    returnTo.searchParams.set("state", state);
    returnTo.searchParams.set("sig", signature);
    const params = new URLSearchParams({
      "openid.ns": "http://specs.openid.net/auth/2.0",
      "openid.mode": "checkid_setup",
      "openid.return_to": returnTo.toString(),
      "openid.realm": "https://zvlqixothdctlzpqpttp.supabase.co/",
      "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
      "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
    });
    const response = Response.redirect(OPENID_ENDPOINT + "?" + params.toString(), 302);
    response.headers.append("Set-Cookie", `iz_steam_state=${state}; Max-Age=600; Path=/functions/v1/steam-auth; Secure; HttpOnly; SameSite=Lax`);
    return response;
  }
  if (action !== "callback") return htmlError("Ação de autenticação inválida.");
  const state = url.searchParams.get("state") ?? "";
  const sig = url.searchParams.get("sig") ?? "";
  const stateCookie = req.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith("iz_steam_state="))?.slice("iz_steam_state=".length);
  if (!state || !sig || stateCookie !== state || !(await validState(state, sig, stateSecret))) return htmlError("Sessão expirada ou inválida. Inicie o login novamente.");
  if (url.searchParams.get("openid.mode") !== "id_res") return redirect("/conta?steam=cancelled");

  const claimedId = url.searchParams.get("openid.claimed_id") ?? "";
  const match = claimedId.match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
  if (!match) return htmlError("A Steam não retornou um SteamID64 válido.");
  const steamId = match[1];
  const params = new URLSearchParams();
  for (const [key, value] of url.searchParams.entries()) if (key.startsWith("openid.")) params.set(key, value);
  params.set("openid.mode", "check_authentication");
  const verification = await fetch(OPENID_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: params });
  const verificationText = await verification.text();
  if (!verification.ok || !/^is_valid:true\s*$/m.test(verificationText)) return htmlError("Não foi possível validar a resposta da Steam.");

  let persona = "Sobrevivente Steam";
  let avatar = "";
  try {
    const profileResponse = await fetch(`https://steamcommunity.com/profiles/${steamId}?xml=1`);
    const xml = await profileResponse.text();
    const name = xml.match(/<steamID><!\[CDATA\[(.*?)\]\]><\/steamID>/);
    const image = xml.match(/<avatarFull><!\[CDATA\[(.*?)\]\]><\/avatarFull>/);
    if (name?.[1]) persona = name[1].slice(0, 100);
    if (image?.[1] && image[1].startsWith("https://")) avatar = image[1];
  } catch { /* Public profile data is optional; SteamID remains authoritative. */ }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const email = `steam_${steamId}@users.infectadoz.app`;
  let userId: string | undefined;
  const created = await admin.auth.admin.createUser({
    email, password: base64url(crypto.getRandomValues(new Uint8Array(36))) + "aA9!",
    email_confirm: true,
    user_metadata: { provider: "steam", steam_id: steamId, steam_persona: persona, steam_avatar: avatar, game_nick: persona },
    app_metadata: { provider: "steam", providers: ["steam"] },
  });
  if (created.error) {
    const existing = await admin.auth.admin.getUserById((created.error as any).user?.id ?? "");
    if (existing.data?.user) userId = existing.data.user.id;
    else {
      // Resolve an existing Steam account by its deterministic private email.
      const listed = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      userId = listed.data.users.find((u) => u.email === email)?.id;
    }
    if (!userId) return htmlError("Não foi possível criar ou localizar sua conta Steam. Tente novamente.");
    await admin.auth.admin.updateUserById(userId, { user_metadata: { provider: "steam", steam_id: steamId, steam_persona: persona, steam_avatar: avatar } });
  } else {
    userId = created.data.user.id;
  }
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo: SITE + "/conta" } });
  if (link.error || !link.data.properties?.action_link) return htmlError("Sua conta Steam foi identificada, mas não foi possível abrir a sessão. Verifique a configuração de autenticação do Supabase.");
  const response = Response.redirect(link.data.properties.action_link, 302);
  response.headers.append("Set-Cookie", "iz_steam_state=; Max-Age=0; Path=/functions/v1/steam-auth; Secure; HttpOnly; SameSite=Lax");
  return response;
});
