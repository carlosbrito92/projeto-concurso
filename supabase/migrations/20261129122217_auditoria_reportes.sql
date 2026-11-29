-- Auditoria de reportes de questão (aditiva).
--  * questao_versao: versões imutáveis do conteúdo de cada questão (texto, alternativas, gabarito). Toda mudança de
--    conteúdo, por carga ou por correção, vira uma versão nova; simulados e reportes ficam presos à versão vista.
--  * reporte_questao ganha contexto (simulado, posição, versão, ordem exibida, alternativa marcada e reportada),
--    ciclo de vida (aberto, em_analise, procedente, improcedente) e a resposta que o aluno que reportou pode ler.
--  * reporte_evento: histórico somente-inclusão de cada reporte.
--  * Funções do servidor: iniciar_analise, corrigir_questao, resolver_reporte (com resposta ao aluno) e
--    auditoria_reporte_json (documento no formato de schemas/reporte-auditoria.schema.json).
--  * LGPD: apagar a conta passa a anonimizar os reportes (o histórico da correção fica), em vez de apagá-los.

-- Gatilho genérico de tabela somente-inclusão.
create function public.somente_inclusao() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception '% é somente inclusão (nada é alterado nem apagado)', tg_table_name;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Versões da questão
create table public.questao_versao (
  questao_id  text not null references public.questao (id) on delete restrict,
  versao      integer not null check (versao >= 1),
  conteudo    jsonb not null check (jsonb_typeof(conteudo) = 'object'),
  hash_sha256 text not null check (hash_sha256 ~ '^[0-9a-f]{64}$'),
  origem      text not null check (origem in ('carga', 'correcao_reporte', 'correcao_interna')),
  reporte_id  bigint references public.reporte_questao (id),
  criado_em   timestamptz not null default now(),
  criado_por  text not null,
  primary key (questao_id, versao)
);
create index questao_versao_reporte_idx on public.questao_versao (reporte_id) where reporte_id is not null;
alter table public.questao_versao enable row level security;  -- sem política: só o servidor
revoke all on public.questao_versao from anon, authenticated;
create trigger questao_versao_imutavel before update or delete on public.questao_versao
  for each row execute function public.somente_inclusao();
create trigger questao_versao_sem_truncate before truncate on public.questao_versao
  for each statement execute function public.somente_inclusao();

alter table public.questao
  add column versao_atual integer not null default 1 check (versao_atual >= 1),
  add column corrigida_em timestamptz;

-- Conteúdo versionado (o que o aluno lê e o que decide o acerto). Classificação, status e direitos não entram.
create function public.conteudo_questao(p_questao text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
           'tipo', q.tipo, 'enunciado', q.enunciado, 'textoApoio', q.texto_apoio, 'alternativas', q.alternativas,
           'anulada', q.anulada, 'imagens', q.imagens, 'correta', g.correta, 'comentario', g.comentario)
    from public.questao q join public.questao_gabarito g on g.questao_id = q.id
   where q.id = p_questao
$$;
revoke all on function public.conteudo_questao(text) from public, anon, authenticated;

-- Grava uma versão nova se o conteúdo mudou desde a última. Devolve a versão atual (null se ainda não há gabarito).
create function public.registrar_versao_questao(p_questao text, p_origem text, p_autor text, p_reporte bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_conteudo jsonb := public.conteudo_questao(p_questao);
  v_hash     text;
  v_ultima   record;
begin
  if v_conteudo is null then
    return null;
  end if;
  v_hash := encode(sha256(convert_to(v_conteudo::text, 'UTF8')), 'hex');
  select versao, hash_sha256 into v_ultima from public.questao_versao where questao_id = p_questao order by versao desc limit 1;
  if found and v_ultima.hash_sha256 = v_hash then
    return v_ultima.versao;
  end if;
  insert into public.questao_versao (questao_id, versao, conteudo, hash_sha256, origem, reporte_id, criado_por)
  values (p_questao, coalesce(v_ultima.versao, 0) + 1, v_conteudo, v_hash, p_origem, p_reporte, coalesce(nullif(p_autor, ''), 'sistema'));
  update public.questao
     set versao_atual = coalesce(v_ultima.versao, 0) + 1,
         corrigida_em = case when p_origem = 'correcao_reporte' then now() else corrigida_em end
   where id = p_questao;
  return coalesce(v_ultima.versao, 0) + 1;
end $$;
revoke all on function public.registrar_versao_questao(text, text, text, bigint) from public, anon, authenticated;

-- Carga de conteúdo (seed) e qualquer edição direta também versionam; corrigir_questao desliga o gatilho e versiona uma vez só.
create function public.versionar_questao_gatilho() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('app.versao_manual', true), '') = 'on' then
    return null;
  end if;
  perform public.registrar_versao_questao(coalesce(to_jsonb(new) ->> 'questao_id', to_jsonb(new) ->> 'id'), 'carga', 'sistema', null);
  return null;
end $$;
revoke all on function public.versionar_questao_gatilho() from public, anon, authenticated;
create trigger questao_versiona after update of tipo, enunciado, texto_apoio, alternativas, anulada, imagens on public.questao
  for each row execute function public.versionar_questao_gatilho();
create trigger questao_gabarito_versiona after insert or update of correta, comentario on public.questao_gabarito
  for each row execute function public.versionar_questao_gatilho();

-- Versão 1 de todas as questões que já existem.
select public.registrar_versao_questao(id, 'carga', 'sistema', null) from public.questao order by id;

-- O item do simulado guarda a versão sorteada (null = simulado anterior ao versionamento; o snapshot continua sendo a cópia fiel).
alter table public.simulado_item add column questao_versao integer;
create function public.simulado_item_versao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.questao_versao is null then
    select versao_atual into new.questao_versao from public.questao where id = new.questao_id;
  end if;
  return new;
end $$;
revoke all on function public.simulado_item_versao() from public, anon, authenticated;
create trigger simulado_item_versao before insert on public.simulado_item
  for each row execute function public.simulado_item_versao();

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Reporte com contexto e ciclo de vida
alter table public.reporte_questao
  add column status           text not null default 'aberto' check (status in ('aberto', 'em_analise', 'procedente', 'improcedente')),
  add column simulado_id      uuid references public.simulado (id) on delete set null,
  add column posicao          smallint check (posicao > 0),
  add column questao_versao   integer,
  add column ordem_exibida    smallint[],
  add column letra_reportada  character(1) check (letra_reportada in ('A', 'B', 'C', 'D', 'E')),
  add column indice_reportado smallint check (indice_reportado between 0 and 4),
  add column indice_marcado   smallint check (indice_marcado between 0 and 4),
  add column analise_em       timestamptz,
  add column analise_por      text,
  add column resposta_aluno   text check (length(resposta_aluno) <= 2000),
  add column versao_corrigida integer,
  add constraint reporte_versao_vista_fk foreign key (questao_id, questao_versao) references public.questao_versao (questao_id, versao),
  add constraint reporte_versao_corrigida_fk foreign key (questao_id, versao_corrigida) references public.questao_versao (questao_id, versao);
create index reporte_simulado_idx on public.reporte_questao (simulado_id) where simulado_id is not null;

alter table public.reporte_questao drop constraint reporte_questao_resolucao_check;
alter table public.reporte_questao add constraint reporte_questao_resolucao_check
  check (resolucao in ('justificado', 'questao_retirada', 'questao_corrigida', 'questao_anulada'));

-- Reportes já existentes: justificado = improcedente; retirada = procedente.
update public.reporte_questao
   set status = case when resolucao is null then 'aberto' when resolucao = 'justificado' then 'improcedente' else 'procedente' end;

alter table public.reporte_questao
  add constraint reporte_status_coerente check (
    (status in ('aberto', 'em_analise')) = (resolvido_em is null)
    and (status <> 'em_analise' or (analise_em is not null and analise_por is not null))
    and (status <> 'improcedente' or resolucao = 'justificado')
    and (status <> 'procedente' or resolucao in ('questao_retirada', 'questao_corrigida', 'questao_anulada'))
    and ((versao_corrigida is not null) = coalesce(resolucao in ('questao_corrigida', 'questao_anulada'), false))
  );

-- O aluno passa a ler o status e a resposta dele; continua sem ver justificativa interna, revisor e análise.
grant select (status, resposta_aluno, questao_versao, versao_corrigida, letra_reportada) on public.reporte_questao to authenticated;
-- O aluno informa só simulado, posição e (opcional) a letra que viu; o resto é derivado no banco.
grant insert (simulado_id, posicao, letra_reportada) on public.reporte_questao to authenticated;

-- Deriva o contexto do item do simulado do próprio aluno. Sem simulado, nenhum campo de contexto é aceito do cliente.
create function public.reporte_contexto() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_item  record;
  v_letra text;
begin
  new.questao_versao := null; new.ordem_exibida := null; new.indice_marcado := null; new.indice_reportado := null;
  if new.simulado_id is null then
    new.posicao := null; new.letra_reportada := null;
    return new;
  end if;
  select si.questao_id, si.questao_versao, si.ordem into v_item
    from public.simulado_item si join public.simulado s on s.id = si.simulado_id
   where si.simulado_id = new.simulado_id and si.posicao = new.posicao and s.usuario_id = new.usuario_id;
  if not found then
    raise exception 'item de simulado inválido para este usuário' using errcode = '42501';
  end if;
  new.questao_id := v_item.questao_id;
  new.questao_versao := v_item.questao_versao;
  new.ordem_exibida := v_item.ordem;
  select r.letra into v_letra from public.resposta r where r.simulado_id = new.simulado_id and r.posicao = new.posicao;
  if v_letra is not null and ascii(v_letra) - 64 <= coalesce(array_length(v_item.ordem, 1), 0) then
    new.indice_marcado := v_item.ordem[ascii(v_letra) - 64];
  end if;
  if new.letra_reportada is not null then
    if ascii(new.letra_reportada) - 64 > coalesce(array_length(v_item.ordem, 1), 0) then
      raise exception 'alternativa reportada não existe nesta questão' using errcode = '22023';
    end if;
    new.indice_reportado := v_item.ordem[ascii(new.letra_reportada) - 64];
  end if;
  return new;
end $$;
revoke all on function public.reporte_contexto() from public, anon, authenticated;
create trigger reporte_contexto before insert on public.reporte_questao
  for each row execute function public.reporte_contexto();

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Histórico do reporte
create table public.reporte_evento (
  id         bigint generated always as identity primary key,
  reporte_id bigint not null references public.reporte_questao (id),
  tipo       text not null check (tipo in ('aberto', 'em_analise', 'procedente', 'improcedente',
                                           'questao_corrigida', 'questao_retirada', 'questao_anulada', 'reaberto')),
  em         timestamptz not null default now(),
  autor      text not null,        -- ID do Clerk do revisor, 'aluno' ou 'sistema' (nunca o ID do aluno: o histórico é imutável)
  nota       text check (length(nota) <= 2000)
);
create index reporte_evento_reporte_idx on public.reporte_evento (reporte_id, id);
alter table public.reporte_evento enable row level security;  -- sem política: só o servidor
revoke all on public.reporte_evento from anon, authenticated;
create trigger reporte_evento_imutavel before update or delete on public.reporte_evento
  for each row execute function public.somente_inclusao();
create trigger reporte_evento_sem_truncate before truncate on public.reporte_evento
  for each statement execute function public.somente_inclusao();

create function public.reporte_evento_aberto() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.reporte_evento (reporte_id, tipo, em, autor) values (new.id, 'aberto', new.criado_em, 'aluno');
  return null;
end $$;
revoke all on function public.reporte_evento_aberto() from public, anon, authenticated;
create trigger reporte_evento_aberto after insert on public.reporte_questao
  for each row execute function public.reporte_evento_aberto();

-- Histórico dos reportes que já existiam.
insert into public.reporte_evento (reporte_id, tipo, em, autor)
select id, 'aberto', criado_em, 'aluno' from public.reporte_questao order by id;
insert into public.reporte_evento (reporte_id, tipo, em, autor)
select id, status, resolvido_em, resolvido_por from public.reporte_questao where resolvido_em is not null order by id;
insert into public.reporte_evento (reporte_id, tipo, em, autor)
select id, 'questao_retirada', resolvido_em, resolvido_por from public.reporte_questao where resolucao = 'questao_retirada' order by id;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Funções do servidor (só service_role executa)

create function public.iniciar_analise(p_id bigint, p_admin text) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if p_admin is null or p_admin = '' then raise exception 'administrador obrigatorio'; end if;
  update public.reporte_questao set status = 'em_analise', analise_em = now(), analise_por = p_admin
   where id = p_id and status = 'aberto';
  get diagnostics v_n = row_count;
  if v_n > 0 then
    insert into public.reporte_evento (reporte_id, tipo, autor) values (p_id, 'em_analise', p_admin);
  end if;
  return v_n;
end $$;
revoke all on function public.iniciar_analise(bigint, text) from public, anon, authenticated;
grant execute on function public.iniciar_analise(bigint, text) to service_role;

-- resolver_reporte ganha a resposta ao aluno (opcional; sem ela vai um texto padrão) e passa a gravar status e histórico.
drop function public.resolver_reporte(bigint, text, text, text);
create function public.resolver_reporte(p_id bigint, p_resolucao text, p_justificativa text, p_admin text, p_resposta_aluno text default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_questao  text;
  v_texto    text := btrim(coalesce(p_justificativa, ''));
  v_resposta text := nullif(btrim(coalesce(p_resposta_aluno, '')), '');
  v_n        integer;
  v_q        record;
begin
  if p_resolucao is null or p_resolucao not in ('justificado', 'questao_retirada') then
    raise exception 'resolucao invalida';
  end if;
  if p_admin is null or p_admin = '' then
    raise exception 'administrador obrigatorio';
  end if;
  if length(v_texto) < 3 or length(v_texto) > 2000 then
    raise exception 'justificativa deve ter de 3 a 2000 caracteres';
  end if;
  if v_resposta is not null and (length(v_resposta) < 3 or length(v_resposta) > 2000) then
    raise exception 'resposta ao aluno deve ter de 3 a 2000 caracteres';
  end if;

  select questao_id into v_questao from public.reporte_questao where id = p_id and resolvido_em is null for update;
  if v_questao is null then
    return 0;
  end if;

  if p_resolucao = 'questao_retirada' then
    update public.questao set status = 'inativa' where id = v_questao;
    with f as (
      update public.reporte_questao
         set resolvido_em = now(), resolucao = p_resolucao, justificativa = v_texto, resolvido_por = p_admin, status = 'procedente',
             resposta_aluno = coalesce(v_resposta, 'Seu reporte foi aceito e a questão foi retirada dos novos simulados.')
       where questao_id = v_questao and resolvido_em is null
      returning id
    ), e as (
      insert into public.reporte_evento (reporte_id, tipo, autor) select id, 'procedente', p_admin from f returning reporte_id
    )
    insert into public.reporte_evento (reporte_id, tipo, autor) select reporte_id, 'questao_retirada', p_admin from e;
    get diagnostics v_n = row_count;
    select concurso_slug, banca, ano, numero_na_prova into v_q from public.questao where id = v_questao;
    insert into public.registro_alteracao (tipo, titulo, resumo, concurso_slug, questao_id, autor)
    values ('questao_retirada', 'Questão retirada após revisão',
            'Uma questão ' || coalesce('da prova ' || nullif(btrim(concat_ws(' ', v_q.banca, v_q.ano::text)), ''), 'de prova anterior')
              || coalesce(' (nº ' || v_q.numero_na_prova::text || ')', '')
              || ' foi retirada dos novos simulados depois de um reporte. Simulados já feitos não mudam.',
            v_q.concurso_slug, v_questao, p_admin);
  else
    update public.reporte_questao
       set resolvido_em = now(), resolucao = p_resolucao, justificativa = v_texto, resolvido_por = p_admin, status = 'improcedente',
           resposta_aluno = coalesce(v_resposta, 'Analisamos seu reporte e a questão foi mantida.')
     where id = p_id and resolvido_em is null;
    get diagnostics v_n = row_count;
    insert into public.reporte_evento (reporte_id, tipo, autor) values (p_id, 'improcedente', p_admin);
  end if;
  return v_n;
end $$;
revoke all on function public.resolver_reporte(bigint, text, text, text, text) from public, anon, authenticated;
grant execute on function public.resolver_reporte(bigint, text, text, text, text) to service_role;

-- Corrige a questão a partir de um reporte procedente: grava a versão nova, atualiza questão e gabarito, fecha o reporte
-- e publica uma entrada genérica no registro de alterações. Devolve o número da versão nova.
-- p_conteudo: {"enunciado": text, "textoApoio": text|null, "alternativas": [text], "correta": int|null, "anulada": bool, "comentario": text|null}
create function public.corrigir_questao(p_id bigint, p_conteudo jsonb, p_resposta_aluno text, p_nota text, p_admin text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_rep      record;
  v_q        record;
  v_alt      jsonb := p_conteudo -> 'alternativas';
  v_enun     text  := btrim(coalesce(p_conteudo ->> 'enunciado', ''));
  v_anulada  boolean := coalesce((p_conteudo ->> 'anulada')::boolean, false);
  v_correta  smallint := (p_conteudo ->> 'correta')::smallint;
  v_resposta text := btrim(coalesce(p_resposta_aluno, ''));
  v_nota     text := nullif(btrim(coalesce(p_nota, '')), '');
  v_versao   integer;
  v_nova     integer;
begin
  if p_admin is null or p_admin = '' then raise exception 'administrador obrigatorio'; end if;
  if length(v_resposta) < 3 or length(v_resposta) > 2000 then raise exception 'resposta ao aluno deve ter de 3 a 2000 caracteres'; end if;
  if v_nota is not null and length(v_nota) > 2000 then raise exception 'nota interna deve ter até 2000 caracteres'; end if;
  if jsonb_typeof(p_conteudo) is distinct from 'object' then raise exception 'conteudo invalido'; end if;
  if v_enun = '' then raise exception 'enunciado obrigatorio'; end if;

  select id, questao_id into v_rep from public.reporte_questao where id = p_id and resolvido_em is null for update;
  if not found then return 0; end if;
  select q.id, q.tipo, q.alternativas, q.versao_atual, q.concurso_slug, q.banca, q.ano, q.numero_na_prova into v_q
    from public.questao q where q.id = v_rep.questao_id for update;

  if jsonb_typeof(v_alt) is distinct from 'array' or jsonb_array_length(v_alt) <> jsonb_array_length(v_q.alternativas)
     or exists (select 1 from jsonb_array_elements(v_alt) x where jsonb_typeof(x) <> 'string' or btrim(x #>> '{}') = '') then
    raise exception 'alternativas devem ser % textos não vazios', jsonb_array_length(v_q.alternativas);
  end if;
  if v_q.tipo = 'CertoErrado' and v_alt <> v_q.alternativas then
    raise exception 'item Certo/Errado mantém as alternativas Certo e Errado';
  end if;
  if not v_anulada and (v_correta is null or v_correta < 0 or v_correta >= jsonb_array_length(v_alt)) then
    raise exception 'gabarito obrigatorio e dentro das alternativas';
  end if;
  if v_correta is not null and (v_correta < 0 or v_correta >= jsonb_array_length(v_alt)) then
    raise exception 'gabarito fora das alternativas';
  end if;

  perform set_config('app.versao_manual', 'on', true);
  update public.questao
     set enunciado = v_enun, texto_apoio = nullif(btrim(coalesce(p_conteudo ->> 'textoApoio', '')), ''),
         alternativas = v_alt, anulada = v_anulada, atualizado_em = now()
   where id = v_q.id;
  update public.questao_gabarito
     set correta = v_correta, comentario = nullif(btrim(coalesce(p_conteudo ->> 'comentario', '')), '')
   where questao_id = v_q.id;
  perform set_config('app.versao_manual', 'off', true);

  v_versao := v_q.versao_atual;
  v_nova := public.registrar_versao_questao(v_q.id, 'correcao_reporte', p_admin, p_id);
  if v_nova is null or v_nova = v_versao then
    raise exception 'nada mudou na questão: use "manter com justificativa"';
  end if;

  update public.reporte_questao
     set status = 'procedente', resolvido_em = now(), resolvido_por = p_admin, versao_corrigida = v_nova,
         resolucao = case when v_anulada then 'questao_anulada' else 'questao_corrigida' end,
         justificativa = coalesce(v_nota, 'Questão ' || case when v_anulada then 'anulada' else 'corrigida' end || ' (versão ' || v_nova || ').'), resposta_aluno = v_resposta
   where id = p_id;
  insert into public.reporte_evento (reporte_id, tipo, autor, nota) values
    (p_id, 'procedente', p_admin, null),
    (p_id, case when v_anulada then 'questao_anulada' else 'questao_corrigida' end, p_admin, 'versão ' || v_versao || ' -> ' || v_nova);

  insert into public.registro_alteracao (tipo, titulo, resumo, concurso_slug, questao_id, autor)
  values ('correcao', case when v_anulada then 'Questão anulada após revisão' else 'Questão corrigida e revisada' end,
          'Uma questão ' || coalesce('da prova ' || nullif(btrim(concat_ws(' ', v_q.banca, v_q.ano::text)), ''), 'de prova anterior')
            || coalesce(' (nº ' || v_q.numero_na_prova::text || ')', '')
            || case when v_anulada then ' foi anulada' else ' foi corrigida e revisada' end
            || ' depois de um reporte. Simulados já feitos não mudam.',
          v_q.concurso_slug, v_q.id, p_admin);
  return v_nova;
end $$;
revoke all on function public.corrigir_questao(bigint, jsonb, text, text, text) from public, anon, authenticated;
grant execute on function public.corrigir_questao(bigint, jsonb, text, text, text) to service_role;

-- Documento de auditoria de um reporte (schemas/reporte-auditoria.schema.json). Null se o reporte não existe.
create function public.auditoria_reporte_json(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r     record;
  q     record;
  c     record;
  v_ant jsonb;
  v_nov record;
  v_mud jsonb := '[]'::jsonb;
  v_campo text;
  i     integer;
  v_letras text := 'ABCDE';
begin
  select * into r from public.reporte_questao where id = p_id;
  if not found then return null; end if;
  select * into q from public.questao where id = r.questao_id;
  select * into c from public.concurso where slug = q.concurso_slug;

  if r.versao_corrigida is not null then
    select conteudo into v_ant from public.questao_versao where questao_id = r.questao_id and versao = r.versao_corrigida - 1;
    select * into v_nov from public.questao_versao where questao_id = r.questao_id and versao = r.versao_corrigida;
    foreach v_campo in array array['enunciado', 'textoApoio', 'comentario', 'anulada', 'imagens'] loop
      if (v_ant -> v_campo) is distinct from (v_nov.conteudo -> v_campo) then
        v_mud := v_mud || jsonb_build_array(jsonb_build_object('campo', v_campo, 'antes', v_ant -> v_campo, 'depois', v_nov.conteudo -> v_campo));
      end if;
    end loop;
    if (v_ant -> 'correta') is distinct from (v_nov.conteudo -> 'correta') then
      v_mud := v_mud || jsonb_build_array(jsonb_build_object('campo', 'gabarito', 'antes', v_ant -> 'correta', 'depois', v_nov.conteudo -> 'correta'));
    end if;
    for i in 0 .. greatest(jsonb_array_length(v_ant -> 'alternativas'), jsonb_array_length(v_nov.conteudo -> 'alternativas')) - 1 loop
      if (v_ant -> 'alternativas' -> i) is distinct from (v_nov.conteudo -> 'alternativas' -> i) then
        v_mud := v_mud || jsonb_build_array(jsonb_build_object('campo', 'alternativa', 'indice', i, 'antes', v_ant -> 'alternativas' -> i, 'depois', v_nov.conteudo -> 'alternativas' -> i));
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'schemaVersion', '1',
    'reporteId', r.id,
    'status', r.status,
    'criadoEm', r.criado_em,
    'reportante', jsonb_build_object('usuarioId', r.usuario_id),
    'concurso', jsonb_build_object('slug', c.slug, 'orgao', c.orgao, 'banca', c.banca, 'cargo', c.cargo, 'ano', c.ano,
                                   'provaSlug', q.prova_slug, 'numeroNaProva', q.numero_na_prova),
    'questao', jsonb_build_object('id', q.id, 'versaoVista', r.questao_versao,
                                  'hashVersao', (select hash_sha256 from public.questao_versao where questao_id = q.id and versao = r.questao_versao),
                                  'tipo', q.tipo, 'origemTipo', q.origem_tipo),
    'contextoSimulado', case when r.ordem_exibida is null then null else jsonb_build_object(
        'simuladoId', r.simulado_id, 'posicao', r.posicao, 'ordemExibida', to_jsonb(r.ordem_exibida),
        'marcada', case when r.indice_marcado is null then null else jsonb_build_object(
            'letraExibida', substr(v_letras, array_position(r.ordem_exibida, r.indice_marcado), 1), 'indiceOriginal', r.indice_marcado) end) end,
    'alternativaReportada', case when r.indice_reportado is null then null else jsonb_build_object(
        'letraExibida', r.letra_reportada, 'indiceOriginal', r.indice_reportado) end,
    'motivo', r.motivo,
    'texto', r.texto,
    'analise', case when r.analise_em is null then null else jsonb_build_object('iniciadaEm', r.analise_em, 'revisorId', r.analise_por) end,
    'decisao', case when r.resolvido_em is null then null else jsonb_strip_nulls(jsonb_build_object(
        'resultado', r.status,
        'acao', case when r.resolucao = 'justificado' then null else r.resolucao end,
        'decididaEm', r.resolvido_em, 'revisorId', r.resolvido_por)) || jsonb_build_object(
        'respostaAoAluno', r.resposta_aluno, 'notaInterna', r.justificativa) end,
    'correcao', case when r.versao_corrigida is null then null else jsonb_build_object(
        'versaoAnterior', r.versao_corrigida - 1, 'versaoNova', r.versao_corrigida, 'hashNovo', v_nov.hash_sha256,
        'corrigidaEm', v_nov.criado_em, 'revisorId', v_nov.criado_por, 'mudancas', v_mud) end,
    'eventos', coalesce((select jsonb_agg(jsonb_build_object('tipo', e.tipo, 'em', e.em, 'autor', e.autor, 'nota', e.nota) order by e.id)
                           from public.reporte_evento e where e.reporte_id = r.id), '[]'::jsonb)
  );
end $$;
revoke all on function public.auditoria_reporte_json(bigint) from public, anon, authenticated;
grant execute on function public.auditoria_reporte_json(bigint) to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. LGPD: os reportes são anonimizados (o histórico de correção fica); o resto continua apagado.
create or replace function public.apagar_dados_usuario(p_usuario text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_usuario is null or p_usuario = '' then
    raise exception 'usuario obrigatorio';
  end if;
  update public.reporte_questao set usuario_id = 'apagado-' || id, texto = null where usuario_id = p_usuario;
  delete from public.simulado           where usuario_id = p_usuario;  -- cascata: itens, gabarito, respostas, relatório
  delete from public.usuario_concurso   where usuario_id = p_usuario;
end $$;
