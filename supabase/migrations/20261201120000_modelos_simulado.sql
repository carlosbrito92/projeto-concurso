-- "Meus modelos": filtros de simulado que o aluno salva para refazer com um toque (banca, matérias, concursos, formato, quantidade, ano).
-- Dado do aluno, só dele: RLS por usuario_id (mesmo padrão de usuario_concurso). Guarda só os filtros, nunca questão, gabarito nem resultado.
-- O aluno lê, cria e apaga os próprios; não edita (para mudar, salva outro e apaga o antigo).

create table public.modelo_simulado (
  id         uuid primary key default gen_random_uuid(),
  usuario_id text not null default public.usuario_atual(),
  nome       text not null check (length(btrim(nome)) between 1 and 60),
  config     jsonb not null check (
    jsonb_typeof(config) = 'object'
    and pg_column_size(config) <= 4096
    -- só estas chaves: o modelo não vira depósito de texto livre
    and (config - array['materias', 'bancas', 'concursos', 'formato', 'n', 'ano']) = '{}'::jsonb
  ),
  criado_em  timestamptz not null default now()
);
-- Nome único por aluno, sem diferenciar maiúsculas nem espaços nas pontas.
create unique index modelo_simulado_nome_idx on public.modelo_simulado (usuario_id, lower(btrim(nome)));

alter table public.modelo_simulado enable row level security;
create policy modelo_simulado_proprio on public.modelo_simulado for all to authenticated
  using (usuario_id = (select public.usuario_atual())) with check (usuario_id = (select public.usuario_atual()));

revoke all on public.modelo_simulado from anon, authenticated;
grant select, insert, delete on public.modelo_simulado to authenticated;

-- No máximo 20 modelos por aluno (roda como o aluno: a RLS só deixa contar os dele).
create function public.modelo_simulado_limite() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.modelo_simulado where usuario_id = new.usuario_id) >= 20 then
    raise exception 'limite de 20 modelos por aluno' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger modelo_simulado_limite before insert on public.modelo_simulado
  for each row execute function public.modelo_simulado_limite();

-- LGPD: apagar a conta também apaga os modelos (mesma função da auditoria de reportes, com mais uma linha; a simulado apaga em cascata
-- itens, gabarito, respostas e relatório). Sem comentário dentro do corpo, para o esquema local ficar idêntico ao aplicado.
create or replace function public.apagar_dados_usuario(p_usuario text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_usuario is null or p_usuario = '' then
    raise exception 'usuario obrigatorio';
  end if;
  update public.reporte_questao set usuario_id = 'apagado-' || id, texto = null where usuario_id = p_usuario;
  delete from public.simulado           where usuario_id = p_usuario;
  delete from public.usuario_concurso   where usuario_id = p_usuario;
  delete from public.modelo_simulado    where usuario_id = p_usuario;
end $$;
