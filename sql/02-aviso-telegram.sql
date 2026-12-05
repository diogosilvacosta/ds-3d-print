-- ============================================================
-- DS 3D PRINT - AVISO NO TELEMOVEL (Telegram) A CADA PEDIDO DE ORCAMENTO
-- Gratuito. Correr DEPOIS do 01-supabase-tudo.sql.
--
-- 1. No Telegram, fala com @BotFather > /newbot > da um nome
--    (ex: DS3D Pedidos). Ele da-te um TOKEN tipo 123456:ABC-xyz...
-- 2. Abre o teu bot novo e carrega em "Start" (envia-lhe qualquer mensagem).
-- 3. Fala com @userinfobot: ele diz-te o teu "Id" (um numero) = CHAT_ID.
-- 4. Substitui COLA_AQUI_O_TOKEN e COLA_AQUI_O_CHAT_ID no fim deste
--    ficheiro e corre tudo no Supabase > SQL Editor.
-- 5. Testa: envia um pedido pelo site. Deve chegar em segundos.
--
-- (Para a Jessica tambem receber: cria um grupo no Telegram com os dois
--  e com o bot, e usa o id do grupo como CHAT_ID - comeca por -100...)
-- ============================================================

create extension if not exists pg_net with schema extensions;

-- tabela privada para guardar o token (sem policies = invisivel pela API)
create table if not exists public.segredos (
    chave text primary key,
    valor text not null
);
alter table public.segredos enable row level security;

create or replace function public.avisar_novo_pedido()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    v_token text;
    v_chat  text;
    v_msg   text;
begin
    select valor into v_token from public.segredos where chave = 'telegram_token';
    select valor into v_chat  from public.segredos where chave = 'telegram_chat_id';
    if v_token is null or v_chat is null then
        return new;
    end if;

    v_msg := '🆕 Novo pedido de orçamento' || chr(10) || chr(10)
          || '👤 ' || new.nome || chr(10)
          || '📱 ' || new.contacto || chr(10)
          || coalesce('✉️ ' || new.email || chr(10), '')
          || '🧵 ' || coalesce(new.material, '-') || ' · Qtd ' || new.quantidade || chr(10)
          || case when new.ficheiro_path is not null then '📎 Com ficheiro 3D' || chr(10) else '' end
          || chr(10) || left(coalesce(new.descricao, ''), 600) || chr(10) || chr(10)
          || 'Responder: https://wa.me/' || regexp_replace(
                 case when regexp_replace(new.contacto, '\D', '', 'g') ~ '^9\d{8}$'
                      then '351' || new.contacto else new.contacto end, '\D', '', 'g');

    perform net.http_post(
        url := 'https://api.telegram.org/bot' || v_token || '/sendMessage',
        body := jsonb_build_object('chat_id', v_chat, 'text', v_msg, 'disable_web_page_preview', true),
        headers := '{"Content-Type": "application/json"}'::jsonb
    );
    return new;
exception when others then
    -- o aviso nunca pode impedir que o pedido fique guardado
    return new;
end $$;

drop trigger if exists avisar_novo_pedido on public.pedidos_orcamento;
create trigger avisar_novo_pedido
    after insert on public.pedidos_orcamento
    for each row execute function public.avisar_novo_pedido();

-- >>> SUBSTITUI AQUI <<<
insert into public.segredos (chave, valor) values
    ('telegram_token',   'COLA_AQUI_O_TOKEN'),
    ('telegram_chat_id', 'COLA_AQUI_O_CHAT_ID')
on conflict (chave) do update set valor = excluded.valor;
