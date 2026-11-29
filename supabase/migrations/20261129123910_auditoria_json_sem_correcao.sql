-- Correção de auditoria_reporte_json: o documento falhava ("record v_nov is not assigned yet") para todo reporte
-- sem correção (aberto, em análise, mantido ou retirado), porque o registro da versão nova só é lido quando há correção.
-- Agora os campos da versão nova ficam em variáveis simples, que valem null quando não há correção. Mesma saída.
create or replace function public.auditoria_reporte_json(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r     record;
  q     record;
  c     record;
  v_ant jsonb;
  v_nov jsonb;
  v_hash_novo text;
  v_corrigida_em timestamptz;
  v_corrigida_por text;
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
    select conteudo, hash_sha256, criado_em, criado_por into v_nov, v_hash_novo, v_corrigida_em, v_corrigida_por
      from public.questao_versao where questao_id = r.questao_id and versao = r.versao_corrigida;
    foreach v_campo in array array['enunciado', 'textoApoio', 'comentario', 'anulada', 'imagens'] loop
      if (v_ant -> v_campo) is distinct from (v_nov -> v_campo) then
        v_mud := v_mud || jsonb_build_array(jsonb_build_object('campo', v_campo, 'antes', v_ant -> v_campo, 'depois', v_nov -> v_campo));
      end if;
    end loop;
    if (v_ant -> 'correta') is distinct from (v_nov -> 'correta') then
      v_mud := v_mud || jsonb_build_array(jsonb_build_object('campo', 'gabarito', 'antes', v_ant -> 'correta', 'depois', v_nov -> 'correta'));
    end if;
    for i in 0 .. greatest(jsonb_array_length(v_ant -> 'alternativas'), jsonb_array_length(v_nov -> 'alternativas')) - 1 loop
      if (v_ant -> 'alternativas' -> i) is distinct from (v_nov -> 'alternativas' -> i) then
        v_mud := v_mud || jsonb_build_array(jsonb_build_object('campo', 'alternativa', 'indice', i, 'antes', v_ant -> 'alternativas' -> i, 'depois', v_nov -> 'alternativas' -> i));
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
        'versaoAnterior', r.versao_corrigida - 1, 'versaoNova', r.versao_corrigida, 'hashNovo', v_hash_novo,
        'corrigidaEm', v_corrigida_em, 'revisorId', v_corrigida_por, 'mudancas', v_mud) end,
    'eventos', coalesce((select jsonb_agg(jsonb_build_object('tipo', e.tipo, 'em', e.em, 'autor', e.autor, 'nota', e.nota) order by e.id)
                           from public.reporte_evento e where e.reporte_id = r.id), '[]'::jsonb)
  );
end $$;
