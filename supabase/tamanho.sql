-- Tamanho do banco: total, uso do limite do plano e as maiores tabelas. SÓ LEITURA (nenhuma escrita, nenhum dado de aluno).
-- Rode no SQL Editor do Supabase, com `psql -f supabase/tamanho.sql` ou pelo MCP; uma vez por mês é suficiente.
--
-- O limite do plano gratuito do Supabase é 500 MB de banco (conferido em dezembro/2026; confirme no painel, em Settings >
-- Usage, porque planos mudam). Ajuste `limite_mb` abaixo se o plano mudar.
-- O total inclui ~12 MB de base do próprio Supabase (autenticação, sistema) que não cresce com o uso do app.

with parametros as (select 500::numeric as limite_mb),
total as (select pg_database_size(current_database()) as bytes)
select 'total do banco' as item,
       pg_size_pretty(t.bytes) as tamanho,
       round(100 * t.bytes / (p.limite_mb * 1024 * 1024), 1) || '% do limite de ' || p.limite_mb || ' MB' as detalhe
from total t, parametros p

union all
select 'tabelas do app (schema public)',
       pg_size_pretty(coalesce(sum(pg_total_relation_size(c.oid)), 0)),
       count(*) || ' tabelas'
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'

union all
-- maiores tabelas (dados + índices + TOAST); linhas aproximadas (reltuples; -1 = ainda sem estatística)
select '  ' || t.relname,
       pg_size_pretty(t.bytes),
       coalesce(nullif(t.linhas, -1)::text, 'n/d') || ' linhas aprox.'
from (
  select c.relname, pg_total_relation_size(c.oid) as bytes, c.reltuples::bigint as linhas
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
  order by pg_total_relation_size(c.oid) desc
  limit 8
) t;

-- Contagens que mais explicam o crescimento (conteúdo e uso dos alunos).
select 'questões' as o_que, count(*) as total from public.questao
union all select 'versões de questão', count(*) from public.questao_versao
union all select 'simulados', count(*) from public.simulado
union all select 'respostas', count(*) from public.resposta
union all select 'modelos salvos', count(*) from public.modelo_simulado;
