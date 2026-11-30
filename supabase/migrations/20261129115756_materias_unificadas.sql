-- Matérias canônicas para simulado por matéria entre concursos (aditiva).
-- Já aplicada no projeto concurso-engine em 29/11/2026 (versão 20261129115756).
-- Os dados (27 matérias e 58 ligações) NÃO ficam aqui: as ligações dependem das disciplinas, que só existem depois da
-- carga de conteúdo, e a migração falharia num banco vazio (ex.: supabase/tests/test_rls.py). A versão aplicada no
-- projeto incluiu os mesmos dados de conteudo/materias.json (conferido em 30/11/2026); daqui em diante quem carrega e
-- mantém as duas tabelas é pipeline/seed_banco.py, a partir do JSON.
create table public.materia (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  nome text not null unique,
  ordem integer not null
);

create table public.disciplina_materia (
  concurso_slug text not null,
  disciplina_id text not null,
  materia_slug text not null references public.materia(slug),
  primary key (concurso_slug, disciplina_id, materia_slug),
  foreign key (concurso_slug, disciplina_id) references public.disciplina(concurso_slug, id)
);
create index disciplina_materia_materia_slug_idx on public.disciplina_materia(materia_slug);

alter table public.materia enable row level security;
alter table public.disciplina_materia enable row level security;
create policy materia_leitura on public.materia for select to authenticated using (true);
create policy disciplina_materia_leitura on public.disciplina_materia for select to authenticated using (true);
