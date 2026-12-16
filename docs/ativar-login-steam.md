# Ativar login Steam — InfectadoZ

O login Steam usa OpenID 2.0 validado no servidor. O navegador nunca envia um SteamID como prova de identidade.

## Endereços configurados

- Site: https://infectadoz.lovable.app
- Início/callback Steam: https://zvlqixothdctlzpqpttp.supabase.co/functions/v1/steam-auth
- Retorno do login após autenticação: https://infectadoz.lovable.app/conta

## Configuração obrigatória no Supabase/Lovable

1. Publique a Edge Function `steam-auth` deste repositório.
2. Em Supabase Project Settings → Edge Functions → Secrets (ou Lovable Cloud Secrets), configure:
   - `STEAM_OPENID_STATE_SECRET`: string aleatória forte, com pelo menos 32 bytes. Não reutilize senha.
   - `SUPABASE_SERVICE_ROLE_KEY`: chave service_role do projeto, somente como secret de servidor. Se já existir no ambiente Edge Functions, não duplique.
   - `SUPABASE_URL`: URL do projeto Supabase, se não estiver disponível automaticamente.
3. Em Supabase Authentication → URL Configuration, defina Site URL como `https://infectadoz.lovable.app` e adicione `https://infectadoz.lovable.app/conta` à Redirect URLs.
4. Confirme que a função `steam-auth` está publicada e que a configuração `verify_jwt = false` foi aplicada. O callback Steam é público, mas valida a resposta OpenID no servidor e vincula o state a cookie HttpOnly.
5. Faça teste com um perfil Steam público e depois com perfil privado. O SteamID64 deve ser retornado mesmo quando nome/avatar públicos não puderem ser consultados.

## Como a conta é criada

A conta Supabase recebe um e-mail técnico interno derivado do SteamID64, não um endereço de e-mail do jogador. O jogador não precisa saber esse endereço nem criar senha. O SteamID64 fica no user metadata como `steam_id`, e nome/avatar públicos ficam em `steam_persona` e `steam_avatar`. O nick DayZ é confirmado separadamente na tela Minha conta.

## Importante antes de ativar pagamentos

- Esta etapa habilita identificação/login Steam. Não significa que o pagamento Mercado Pago ou a entrega automática DayZ já estejam integrados.
- O checkout atual ainda está limitado ao fluxo antigo do VIP Black; o carrinho da loja ainda não transmite uma linha de pedido validada para o checkout.
- Antes de liberar compras, adapte a criação de pedidos para associar o `user_id` autenticado ao `steam_id`, validar SKU/preço no servidor e só marcar como pago após confirmação do Mercado Pago.
- A entrega automática exige a documentação/API do mod DayZ e deve ser idempotente.
- Nunca coloque service role, token de pagamento ou segredo Steam no HTML, no navegador ou no Git.
