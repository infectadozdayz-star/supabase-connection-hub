# Ativação segura do painel InfectadoZ

O branch contém as telas de conta, perfil e administração. A conexão com pedidos reais depende das tabelas e funções seguras abaixo. **Não crie essas tabelas manualmente no código/migrations deste repositório**; o projeto está configurado para que a Lovable gerencie o schema do Supabase.

## Pedido para colar no chat da Lovable

```text
Ative o painel de conta e o painel de administração do InfectadoZ com Supabase.

Crie, no Supabase gerenciado pela Lovable, as tabelas e políticas necessárias; não exponha service role ou segredo de pagamento no navegador.

1. player_profiles: user_id (PK e FK para auth.users), game_nick obrigatório, updated_at. Criar automaticamente o perfil no cadastro a partir de auth.users.raw_user_meta_data.game_nick. O dono só pode ler/editar o próprio nick; administradores podem ler os nicks para processar entregas.
2. purchase_orders: id UUID, user_id FK auth.users, buyer_email, item_sku, item_name, price_cents, payment_status (pending/paid/failed/refunded), fulfillment_status (pending/completed), claim_code único e inicialmente vazio, provider_payment_id único, created_at, paid_at e delivered_at.
3. Ative RLS. Usuários autenticados só podem ler os próprios pedidos. Não permita ao cliente criar pedidos pagos, mudar payment_status, gerar claim_code ou concluir entrega. Administradores com role em auth.users.raw_app_meta_data.role = "admin" podem consultar os pedidos e perfis e concluir apenas uma entrega cujo pagamento esteja confirmado. Não permita que o cadastro público escolha sua própria role.
4. O pedido do VIP Black tem preço de 3500 centavos, duração de 30 dias e 70 slots. Crie a preferência de pagamento no servidor. Após o webhook do Mercado Pago ser validado e a API do Mercado Pago confirmar pagamento aprovado, atualize o pedido de modo idempotente e gere um código de resgate aleatório, único e não previsível. Não gere código para pagamento pendente, recusado ou cancelado. Nunca aceite o valor ou o status enviados pelo navegador como prova de pagamento.
5. Leia os segredos MERCADO_PAGO_ACCESS_TOKEN e MERCADO_PAGO_WEBHOOK_SECRET de Lovable Secrets; nunca os grave no Git nem no código do navegador. Valide assinatura do webhook, valor, moeda BRL e referência do pedido antes de marcar como pago.
6. A página /conta deve mostrar só as compras do usuário, o código após pagamento confirmado e os estados Pendente/Concluído. Em /admin, permita buscar por nick, e-mail ou código; só mostre “Confirmar entrega” para pagamento aprovado. Ao confirmar entrega, grave delivered_at e fulfillment_status="completed"; mostre “Concluído” em verde e remova o pedido das pendências. Mantenha auditabilidade da conclusão.
7. Atualize os tipos do Supabase gerados pela Lovable para refletir as tabelas. Confira as rotas /conta e /admin e corrija os campos do cliente para corresponder ao schema.
8. Não crie um administrador por código público. Depois, atribua a role admin ao e-mail informado pelo dono usando um procedimento administrativo seguro do Supabase.
```

O primeiro e-mail de administrador ainda será informado pelo dono do servidor. As telas públicas não oferecem nenhuma opção para virar administrador.
