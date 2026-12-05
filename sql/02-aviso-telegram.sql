-- ============================================================
-- DS 3D PRINT - AVISO NO TELEGRAM A CADA PEDIDO DE ORCAMENTO
-- JA APLICADO no Supabase a 2026-12-05.
--
-- Como funciona:
--   pedido novo -> trigger -> pg_net chama a Edge Function "avisar-pedido"
--   -> a funcao envia a mensagem pelo bot @ds3dprint_pedidos_bot.
--
-- O token do bot esta em: Supabase > Edge Functions > Secrets > TELEGRAM_BOT_TOKEN
-- (para trocar o token: BotFather > /revoke, e colar o novo nesse segredo).
-- O chat_id e descoberto sozinho e fica em public.config_avisos.
-- Para mudar quem recebe: apaga a linha telegram_chat_id dessa tabela
-- e manda uma mensagem ao bot a partir da conta que deve receber.
-- ============================================================

create extension if not exists pg_net with schema extensions;
alter table public.pedidos_orcamento add column if not exists notificado_em timestamptz;

create table if not exists public.config_avisos (chave text primary key, valor text not null);
alter table public.config_avisos enable row level security;

create or replace function privado.avisar_novo_pedido()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
    perform net.http_post(
        url := 'https://wxwdvixxcrduzneqjfwo.supabase.co/functions/v1/avisar-pedido',
        body := jsonb_build_object('id', new.id),
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            -- chave anon (publica, a mesma do site)
            'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind4d2R2aXh4Y3JkdXpuZXFqZndvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIyMTg0MDEsImV4cCI6MjA4Nzc5NDQwMX0.WKs7b9PMec_AxbU2TThK_TdiyhN8pamiUFN1H2z36aM'),
        timeout_milliseconds := 20000);
    return new;
exception when others then
    return new; -- o aviso nunca impede o pedido de ficar guardado
end $$;
revoke all on function privado.avisar_novo_pedido() from public, anon, authenticated;

create or replace trigger avisar_novo_pedido
    after insert on public.pedidos_orcamento
    for each row execute function privado.avisar_novo_pedido();
