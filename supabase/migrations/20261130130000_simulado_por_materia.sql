-- Simulado por matéria ENTRE concursos. NÃO APLICADA: aplicar no projeto antes de fazer o merge do código que a usa.
-- Compatível com os dados existentes: todo simulado atual tem concurso_slug e modo misto/disciplina.
--   modo 'materia'  -> concurso_slug null, materia_slug preenchido (questões de vários concursos da mesma matéria)
--   demais modos    -> concurso_slug preenchido (como hoje); materia_slug pode ficar null
-- Nenhuma função ou política lê simulado.concurso_slug (conferido em 30/11/2026); RLS continua por usuario_id.

alter table public.simulado alter column concurso_slug drop not null;

alter table public.simulado add column materia_slug text references public.materia(slug);
create index simulado_materia_slug_idx on public.simulado(materia_slug);

alter table public.simulado drop constraint simulado_modo_check;
alter table public.simulado add constraint simulado_modo_check check (modo in ('misto', 'disciplina', 'revisao', 'materia'));

alter table public.simulado add constraint simulado_escopo check (
  case when modo = 'materia' then concurso_slug is null and materia_slug is not null
       else concurso_slug is not null end
);

comment on column public.simulado.materia_slug is 'Matéria do simulado por matéria entre concursos (modo materia); null nos simulados de um concurso.';
