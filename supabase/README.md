# Banco (Supabase / Postgres)

Migrações aplicadas em ordem (os números de versão são os que o Supabase gravou no projeto, para a CLI não tentar reaplicá-las):

| Arquivo | O que cria |
|---|---|
| `20261125145251_conteudo.sql` | `concurso`, `disciplina`, `grupo_edital`, `item_edital`, `banca_perfil`, `prova`, `questao`, `questao_gabarito` |
| `20261125145326_aluno.sql` | `usuario_concurso`, `simulado`, `simulado_item`, `simulado_gabarito`, `resposta`, `relatorio_simulado`, `reporte_questao`, `usuario_atual()`, `apagar_dados_usuario()` |
| `20261129115756_materias_unificadas.sql` | `materia`, `disciplina_materia` (só esquema; os dados vêm de `conteudo/materias.json` pelo `seed_banco.py`) |
| `20261130125532_simulado_por_materia.sql` | `simulado.materia_slug`, `concurso_slug` opcional no modo `materia` (simulado entre concursos) |


## Modelo de acesso (o que o navegador pode e não pode)

| Tabela | Aluno (`authenticated`) | Servidor (`service_role`) |
|---|---|---|
| `concurso`, `disciplina`, `item_edital`, `grupo_edital`, `banca_perfil` | lê | tudo |
| `questao`, `questao_gabarito`, `prova` | **nada** (banco de questões é ativo comercial e o gabarito é segredo) | tudo |
| `simulado`, `simulado_item`, `relatorio_simulado` | lê **só os seus** | cria, corrige, gera relatório |
| `simulado_gabarito` | **nada** | tudo |
| `resposta` | lê as suas; grava só `letra`, `tempo_ms`, `chute`, e só em simulado `em_andamento` | grava `acertou`/`pontos` ao finalizar |
| `reporte_questao` | lê os seus (sem justificativa nem revisor); cria com contexto derivado | tudo |
| `usuario_concurso` | lê/grava os seus | tudo |
| `questao_versao`, `reporte_evento` | **nada** | inclui (nunca altera nem apaga) |

- O aluno só vê uma questão dentro de um simulado dele (`simulado_item.payload` = saída de `paraCliente` do motor, sem gabarito).
- Invariante no banco: questão `ativa` exige `direitos_status` ≠ `pendente_juridico`, `revisao_status = revisado` e gabarito (se não anulada).
- LGPD: `apagar_dados_usuario(text)` apaga simulados e perfil do usuário e **anonimiza** os reportes dele (`usuario_id = 'apagado-<id>'`, texto livre apagado), para o histórico de correção continuar auditável; só o servidor executa (chamar ao receber `user.deleted` do Clerk).
- Reportes e auditoria (`20261129122217_auditoria_reportes.sql`, `20261129123910_auditoria_json_sem_correcao.sql`): o aluno grava em `reporte_questao` só `simulado_id`, `posicao`, `letra_reportada`, `motivo` e `texto`; o gatilho `reporte_contexto` deriva questão, versão vista, ordem exibida e alternativas (item alheio → erro 42501). O aluno lê `status` e `resposta_aluno`, nunca `justificativa`, revisor ou `reporte_evento`. `questao_versao` e `reporte_evento` são somente inclusão. `iniciar_analise`, `resolver_reporte`, `corrigir_questao` e `auditoria_reporte_json` só o `service_role` executa. Questão com versão não pode ser apagada (só `status = 'inativa'`).
- Nunca usar a chave `service_role` no navegador.

## Clerk + Supabase (third-party auth)
1. Clerk → *Integrations / Supabase* → ativar. Isso inclui `"role": "authenticated"` no token de sessão.
2. Supabase → *Authentication → Sign In / Up → Third-Party Auth → Add provider → Clerk* (domínio do Clerk).
3. O `sub` do JWT é o id do Clerk (`user_...`, **texto**). As políticas comparam `usuario_id` com `usuario_atual()` (= `auth.jwt()->>'sub'`).
4. O cliente do navegador usa a chave `anon`/publicável mais o token do Clerk; o servidor (rotas do Next.js) usa a `service_role` só no servidor.

## Carregar o conteúdo
```bash
pip install -r pipeline/requirements-banco.txt
python3 -I pipeline/seed_banco.py                                   # simulação: valida e mostra contagens
DATABASE_URL=postgresql://... python3 -I pipeline/seed_banco.py --apply --confirmar-host <host>
```
Idempotente (`ON CONFLICT DO UPDATE`), em transação única, com trava de host. Só funciona onde os `questoes.json` existem (não vão ao Git).

## Testar a segurança
```bash
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/postgres python3 supabase/tests/test_rls.py
```
Cria e apaga um banco temporário (**nunca aponte para um banco real**), reproduz os papéis e o `auth.jwt()` do Supabase, aplica as migrações e tenta ataques de aluno (ler gabarito, ler dado de outro, escrever `acertou`, responder após finalizar, forjar reporte ou contexto de reporte, ler o histórico de auditoria, chamar as funções de admin e de LGPD, alterar versão de questão...). 61 testes. Foi validado também por **mutação**: sabotar a migração (abrir `questao_gabarito`, tirar a checagem de status, liberar `acertou`, abrir a função de LGPD, remover o filtro de usuário) faz o teste falhar.

## Projeto Supabase
Criado em `sa-east-1` (São Paulo), plano gratuito, nome `concurso-engine`. As três migrações foram aplicadas e os *advisors* rodados:
- **Segurança:** 4 avisos informativos "RLS sem política" em `prova`, `questao`, `questao_gabarito` e `simulado_gabarito` — **intencionais** (tabelas só do servidor). Nada além disso.
- **Performance:** 6 chaves estrangeiras sem índice, corrigidas na 3ª migração. "Índices não usados" é efeito do banco vazio.
- **Conferência de deriva:** `supabase/tests/fingerprint.sql` gera uma impressão digital do esquema (colunas, restrições, índices, políticas, funções, gatilhos, RLS, privilégios). Rode no banco local (onde os 27 testes passam) e no projeto: os nove hashes devem ser iguais. Estavam.
- **Tamanho do banco:** `supabase/tamanho.sql` (só leitura) mostra o total, a % do limite do plano gratuito (500 MB, a confirmar no painel), as maiores tabelas e as contagens que explicam o crescimento (questões, simulados, respostas). Rode uma vez por mês. Em 07/12/2026: 16 MB no total (3%), das quais ~4,4 MB são das tabelas do app (570 questões, 7 simulados); estimativa de ~100 a 150 KB por simulado de 20 questões e ~5 KB por questão (com versões).
- Variáveis de ambiente do app (nunca commitar): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (só servidor; pegar no painel), e as do Clerk. O identificador do projeto não fica no repositório.

## Pendente
- Integrar o Clerk (third-party auth) no painel do Supabase e do Clerk (passos acima).
- Carregar o conteúdo (`seed_banco.py`): **decisão do autor**, pois leva texto de prova real (`pendente_juridico`) para um banco hospedado.
- CI para rodar estes testes (ver "Pendências do autor" no `CLAUDE.md`).
- CI para rodar estes testes (ver "Pendências do autor" no `CLAUDE.md`).
