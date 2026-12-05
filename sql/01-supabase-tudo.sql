-- ============================================================
-- DS 3D PRINT - SUPABASE: TUDO NUM SO FICHEIRO
-- Supabase > SQL Editor > New query > colar TUDO > Run
-- Pode ser corrido varias vezes sem estragar nada.
-- Se alguma linha falhar, nada e aplicado (transacao).
--
-- O que faz:
--   A. Tabelas e buckets (pedidos de orcamento, pre-visualizacoes)
--   B. ADMINS: so os emails da tabela public.admins tem acesso total.
--      (Antes, QUALQUER conta com login era tratada como admin.)
--   C. Regras de acesso (RLS) de todas as tabelas e do storage
--   D. Anti-spam no formulario de orcamento
--   E. Funcoes publicas das pre-visualizacoes 3D
--
-- JA APLICADO no Supabase a 2026-12-05. So voltar a correr se precisares.
-- ANTES DE CORRER: confirma os emails de admin na secao B.
-- No fim aparece uma tabela com todas as contas e quais sao admin.
-- ============================================================
begin;

-- A. TABELAS E BUCKETS ----------------------------------------
create table if not exists public.pedidos_orcamento (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    nome text not null,
    contacto text not null,
    email text,
    material text,
    quantidade integer not null default 1,
    descricao text,
    ficheiro_path text,
    estado text not null default 'novo'
);

create table if not exists public.previsualizacoes (
    codigo text primary key check (codigo ~ '^[a-z0-9]{6,16}$'),
    created_at timestamptz not null default now(),
    titulo text not null,
    cliente text,
    telefone_cliente text,
    ficheiro_path text not null,
    ficheiro_original text,
    largura_mm numeric(8,1),
    altura_mm numeric(8,1),
    profundidade_mm numeric(8,1),
    cores jsonb not null default '[]'::jsonb,
    multicor boolean not null default false,
    cor_inicial text,
    expira_em timestamptz,
    ativo boolean not null default true,
    vistas integer not null default 0,
    ultima_vista timestamptz,
    cliques_encomenda integer not null default 0,
    ultimo_clique timestamptz
);

insert into storage.buckets (id, name, public, file_size_limit)
values ('orcamentos', 'orcamentos', false, 52428800) -- 50 MB
on conflict (id) do update set public = false, file_size_limit = 52428800;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('previsualizacoes', 'previsualizacoes', false, 52428800, array['model/gltf-binary','application/octet-stream'])
on conflict (id) do nothing;

-- B. ADMINS ---------------------------------------------------
-- funcoes auxiliares ficam no schema "privado" (nao exposto pela API)
create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to anon, authenticated;

create table if not exists public.admins (
    email text primary key
);
alter table public.admins enable row level security;
-- (sem policies: ninguem le/escreve esta tabela pela API, so pelo SQL Editor)

-- >>> CONFIRMA AQUI OS EMAILS DE ADMIN (os que usas para entrar no painel) <<<
-- (quando criares a conta da Jessica, corre tambem:
--   insert into public.admins values ('jessica@ds3dprint.com');)
insert into public.admins (email) values
    ('diogo@ds3dprint.com')
on conflict (email) do nothing;

create or replace function privado.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.admins
         where email = lower(coalesce(auth.jwt() ->> 'email', ''))
    );
$$;
revoke all on function privado.is_admin() from public;
grant execute on function privado.is_admin() to anon, authenticated;

-- C. RLS DAS TABELAS ------------------------------------------
do $$
declare r record;
begin
    for r in
        select policyname, tablename
        from pg_policies
        where schemaname = 'public'
          and tablename in ('pecas_portfolio', 'filamentos', 'config_site',
                            'pedidos_orcamento', 'previsualizacoes')
    loop
        execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
    end loop;
end $$;

alter table public.pecas_portfolio enable row level security;
alter table public.filamentos enable row level security;
alter table public.config_site enable row level security;
alter table public.pedidos_orcamento enable row level security;
alter table public.previsualizacoes enable row level security;

-- catalogo e filamentos: todos leem, so admins escrevem
create policy "catalogo_leitura_publica" on public.pecas_portfolio
    for select using (true);
create policy "catalogo_escrita_admin" on public.pecas_portfolio
    for all to authenticated using (privado.is_admin()) with check (privado.is_admin());

create policy "filamentos_leitura_publica" on public.filamentos
    for select using (true);
create policy "filamentos_escrita_admin" on public.filamentos
    for all to authenticated using (privado.is_admin()) with check (privado.is_admin());

-- config_site: publico so ve o banner; stock/vendas so admins
create policy "config_banner_publico" on public.config_site
    for select using (chave = 'banner');
create policy "config_admin_total" on public.config_site
    for all to authenticated using (privado.is_admin()) with check (privado.is_admin());

-- pedidos: qualquer visitante submete; so admins veem/alteram/apagam
create policy "pedidos_insert_publico" on public.pedidos_orcamento
    for insert to anon, authenticated
    with check (estado = 'novo');
create policy "pedidos_gestao_admin" on public.pedidos_orcamento
    for select to authenticated using (privado.is_admin());
create policy "pedidos_update_admin" on public.pedidos_orcamento
    for update to authenticated using (privado.is_admin()) with check (privado.is_admin());
create policy "pedidos_delete_admin" on public.pedidos_orcamento
    for delete to authenticated using (privado.is_admin());

-- pre-visualizacoes: so admins (o cliente usa as funcoes da secao E)
create policy "previsualizacoes_admin" on public.previsualizacoes
    for all to authenticated using (privado.is_admin()) with check (privado.is_admin());

-- D. ANTI-SPAM ------------------------------------------------
-- D1. limites de tamanho (so para pedidos novos: NOT VALID)
do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'pedidos_limites') then
        alter table public.pedidos_orcamento add constraint pedidos_limites check (
            char_length(nome) between 1 and 100
            and char_length(contacto) between 6 and 30
            and (email is null or char_length(email) <= 200)
            and (material is null or char_length(material) <= 40)
            and char_length(coalesce(descricao, '')) <= 3000
            and quantidade between 1 and 10000
            and (ficheiro_path is null or ficheiro_path ~ '^pedidos/ped_[0-9]+_[a-z0-9]+\.(stl|obj|3mf|step|stp|zip)$')
        ) not valid;
    end if;
end $$;

-- D2. travao contra inundacoes: max. 30 pedidos por hora no total
--     e o mesmo telemovel so pode enviar 1 pedido por minuto
create or replace function public.pedidos_travao_spam()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if (select count(*) from public.pedidos_orcamento
         where created_at > now() - interval '1 hour') >= 30 then
        raise exception 'Demasiados pedidos. Tenta mais tarde ou usa o WhatsApp.';
    end if;
    if exists (select 1 from public.pedidos_orcamento
                where contacto = new.contacto
                  and created_at > now() - interval '1 minute') then
        raise exception 'Pedido repetido. Aguarda um minuto.';
    end if;
    new.estado := 'novo';
    new.created_at := now();
    return new;
end $$;

revoke all on function public.pedidos_travao_spam() from public, anon, authenticated;

drop trigger if exists pedidos_travao_spam on public.pedidos_orcamento;
create trigger pedidos_travao_spam
    before insert on public.pedidos_orcamento
    for each row execute function public.pedidos_travao_spam();

-- D3. uploads de visitantes: so na pasta pedidos/, so formatos 3D,
--     e no maximo 30 ficheiros por hora
create or replace function privado.orcamentos_upload_permitido(p_nome text)
returns boolean
language sql
stable
security definer
set search_path = public, storage
as $$
    select p_nome ~ '^pedidos/ped_[0-9]+_[a-z0-9]+\.(stl|obj|3mf|step|stp|zip)$'
       and (select count(*) from storage.objects
             where bucket_id = 'orcamentos'
               and created_at > now() - interval '1 hour') < 30;
$$;
revoke all on function privado.orcamentos_upload_permitido(text) from public;
grant execute on function privado.orcamentos_upload_permitido(text) to anon, authenticated;

-- C2. RLS DO STORAGE ------------------------------------------
drop policy if exists "Acesso Total Fotos 1redfg0_0" on storage.objects;
drop policy if exists "Acesso Total Fotos 1redfg0_1" on storage.objects;
drop policy if exists "fotos_pecas_leitura" on storage.objects;
drop policy if exists "fotos_pecas_upload_admin" on storage.objects;
drop policy if exists "fotos_pecas_update_admin" on storage.objects;
drop policy if exists "fotos_pecas_gestao_admin" on storage.objects;
drop policy if exists "orcamentos_upload_publico" on storage.objects;
drop policy if exists "orcamentos_leitura_admin" on storage.objects;
drop policy if exists "orcamentos_gestao_admin" on storage.objects;
drop policy if exists "previsualizacoes_leitura_link_valido" on storage.objects;
drop policy if exists "previsualizacoes_admin_insert" on storage.objects;
drop policy if exists "previsualizacoes_admin_select" on storage.objects;
drop policy if exists "previsualizacoes_admin_update" on storage.objects;
drop policy if exists "previsualizacoes_admin_delete" on storage.objects;

-- fotos do catalogo: leitura publica, escrita so admins
create policy "fotos_pecas_leitura" on storage.objects
    for select using (bucket_id = 'fotos_pecas');
create policy "fotos_pecas_upload_admin" on storage.objects
    for insert to authenticated with check (bucket_id = 'fotos_pecas' and privado.is_admin());
create policy "fotos_pecas_update_admin" on storage.objects
    for update to authenticated using (bucket_id = 'fotos_pecas' and privado.is_admin());
create policy "fotos_pecas_gestao_admin" on storage.objects
    for delete to authenticated using (bucket_id = 'fotos_pecas' and privado.is_admin());

-- ficheiros 3D dos orcamentos: visitantes enviam (com limites), so admins leem/apagam
create policy "orcamentos_upload_publico" on storage.objects
    for insert to anon, authenticated
    with check (bucket_id = 'orcamentos' and privado.orcamentos_upload_permitido(name));
create policy "orcamentos_leitura_admin" on storage.objects
    for select to authenticated using (bucket_id = 'orcamentos' and privado.is_admin());
create policy "orcamentos_gestao_admin" on storage.objects
    for delete to authenticated using (bucket_id = 'orcamentos' and privado.is_admin());

-- E. PRE-VISUALIZACOES 3D (link do cliente) --------------------
create or replace function public.ver_previsualizacao(p_codigo text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare r public.previsualizacoes;
begin
    select * into r from public.previsualizacoes where codigo = lower(p_codigo);
    if not found or not r.ativo then
        return json_build_object('estado', 'inexistente');
    end if;
    if r.expira_em is not null and r.expira_em < now() then
        return json_build_object('estado', 'expirado');
    end if;
    update public.previsualizacoes
       set vistas = vistas + 1, ultima_vista = now()
     where codigo = r.codigo;
    return json_build_object(
        'estado', 'ok',
        'titulo', r.titulo,
        'ficheiro_path', r.ficheiro_path,
        'largura_mm', r.largura_mm,
        'altura_mm', r.altura_mm,
        'profundidade_mm', r.profundidade_mm,
        'cores', r.cores,
        'multicor', r.multicor,
        'cor_inicial', r.cor_inicial
    );
end $$;

create or replace function public.registar_encomenda(p_codigo text)
returns void
language sql
security definer
set search_path = public
as $$
    update public.previsualizacoes
       set cliques_encomenda = cliques_encomenda + 1, ultimo_clique = now()
     where codigo = lower(p_codigo) and ativo;
$$;

create or replace function privado.previsualizacao_ficheiro_valido(p_path text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.previsualizacoes
         where ficheiro_path = p_path
           and ativo
           and (expira_em is null or expira_em > now())
    );
$$;

revoke all on function public.ver_previsualizacao(text) from public;
revoke all on function public.registar_encomenda(text) from public;
revoke all on function privado.previsualizacao_ficheiro_valido(text) from public;
grant execute on function public.ver_previsualizacao(text) to anon, authenticated;
grant execute on function public.registar_encomenda(text) to anon, authenticated;
grant execute on function privado.previsualizacao_ficheiro_valido(text) to anon, authenticated;

create policy "previsualizacoes_leitura_link_valido" on storage.objects
    for select to anon
    using (bucket_id = 'previsualizacoes' and privado.previsualizacao_ficheiro_valido(name));
create policy "previsualizacoes_admin_select" on storage.objects
    for select to authenticated using (bucket_id = 'previsualizacoes' and privado.is_admin());
create policy "previsualizacoes_admin_insert" on storage.objects
    for insert to authenticated with check (bucket_id = 'previsualizacoes' and privado.is_admin());
create policy "previsualizacoes_admin_update" on storage.objects
    for update to authenticated using (bucket_id = 'previsualizacoes' and privado.is_admin());
create policy "previsualizacoes_admin_delete" on storage.objects
    for delete to authenticated using (bucket_id = 'previsualizacoes' and privado.is_admin());

commit;

-- VERIFICACAO: todas as contas que existem e se sao admin.
-- Se aparecer alguma conta que nao conheces, apaga-a em
-- Authentication > Users. Se o teu email nao aparecer como admin,
-- corre:  insert into public.admins values ('o-teu-email@...');
select u.email,
       u.created_at,
       exists (select 1 from public.admins a where a.email = lower(u.email)) as e_admin
  from auth.users u
 order by u.created_at;

-- F. NOTAS INTERNAS DOS ARTIGOS (aplicado a 2026-12-05) ---------
-- link do STL, escala e notas: so admins leem/escrevem, nunca o publico
create table if not exists public.pecas_notas_internas (
    peca_id uuid primary key references public.pecas_portfolio(id) on delete cascade,
    link_stl text check (link_stl is null or char_length(link_stl) <= 1000),
    escala text check (escala is null or char_length(escala) <= 50),
    notas text check (notas is null or char_length(notas) <= 2000),
    atualizado_em timestamptz not null default now()
);
alter table public.pecas_notas_internas enable row level security;
drop policy if exists "notas_internas_admin" on public.pecas_notas_internas;
create policy "notas_internas_admin" on public.pecas_notas_internas
    for all to authenticated using (privado.is_admin()) with check (privado.is_admin());
