# CLAUDE.md — Concurso Engine

Plataforma **comercial** em que o concurseiro gera provas de estudo, responde, e recebe um relatório estatístico de acertos e erros com indicação de onde focar. Acesso de qualquer dispositivo (web responsiva).

> Princípio de projeto: **o ativo principal não é a questão, é o conhecimento estruturado e citável.** A questão é uma representação temporária dele. Toda questão aponta para uma fonte verificável.

## Estado atual

Piloto: **Polícia Civil de Minas Gerais × FGV**, Edital nº 04/2024, cargo **Investigador de Polícia I** (slug `pc-mg-fgv-2024`). Prova de 70 questões objetivas A–E, 1 ponto cada, mínimo de 35 acertos (edital item 4.1.5 a 4.1.7).

Feito no piloto:
- `01-md/edital-04-2024.md`: edital completo em Markdown, com `<!-- p.N -->` por página (N = página do PDF).
- `02-json/edital.json`: estrutura do Anexo I (12 disciplinas, 339 itens, pesos pelo nº de questões), validada por `schemas/edital.schema.json`.

- `conteudo/concursos/<slug>/`: edital → `edital.json` (schema v1.2) para 8 concursos: `pc-mg-fgv-2024`, `pc-mg-fumarc-2014`, `pc-ma-fgv-2012`, `pc-am-fgv-2021` (só o cargo de Investigador), `crc-pr-quadrix-2022` (CRC-PR, **Analista Contábil**, banca Quadrix, área `conselhos`), `crc-sp-quadrix-2025` (CRC-SP, Analista Contábil, Quadrix, edital 01/2025; mesma banca do PR: o filtro de banca não os separa, UF/ano sim) e `anpd-iades-2025` (ANPD, PSS 1/2025, Atividade Técnica de Complexidade Gerencial NS, cód. 100; área `administrativa`, `uf = "BR"`; **banca IADES**, 50 questões de 5 alternativas: LP 8, Legislação Administrativa 8, Cidadania 4 de peso 1 e Específicos 30 de **peso 2**, 80 pontos, mínimo 50% e nota zero em Português elimina) e `enem-inep-2026` (Enem 2026, edital nº 64/2026 do Inep, área `educacao`, `uf = "BR"`, banca **Inep**; **sem Anexo de conteúdo por item**: o `edital.json` foi escrito à mão a partir do quadro do item 3.3, com 6 disciplinas D01 Linguagens 40, D02 Inglês 5, D03 Espanhol 5, D04 Ciências Humanas 45, D05 Ciências da Natureza 45, D06 Matemática 45 e os componentes curriculares como itens sintéticos; o participante responde só a D02 ou D03; a nota real usa TRI, aqui 1 ponto por acerto; a redação fica fora). **O autor informa que a próxima edição da ANPD será da CEBRASPE** (sem edital publicado): estes dados são da edição anterior e a banca registrada é a que de fato aplicou a prova. Formatos variam: hierárquico (MG), numeração corrida (MA) e parágrafos sem numeração (AM; itens `sintetica`). O parser é guiado pelo bloco `anexo` do `meta.json` do concurso.
- `conteudo/provas/`: oito provas reais extraídas para `questoes.json` (schema v3), todas com gabarito conferido contra o PDF **e contagem por disciplina conferida contra o edital** (por disciplina e por grupo):
  - `pc-mg-fgv-2024-investigador-t1`: 70 questões, gabarito definitivo, Q59 anulada.
  - `pc-am-fgv-2021-investigador-t1`: 80 questões objetivas (+ 1 discursiva fora do banco), definitivo, Q24 anulada.
  - `pc-ma-fgv-2012-investigador-t1`: 70 questões, **gabarito PRELIMINAR**, prova de 2012.
  - `pc-mg-fumarc-2014-investigador-ca`: 60 questões, 4 alternativas, banca **FUMARC** (não entra no perfil da FGV), "gabarito oficial" não confirmado como definitivo, prova de 2014.
  - `crc-pr-quadrix-2022-analista-contabil`: **120 itens Certo/Errado** (Conhecimentos Básicos 40, Complementares 30, Específicos 50), gabarito **definitivo** lido de imagem (`gabarito_imagem.py`, conferido por duas leituras e pelos itens 1–70 comuns aos cargos de nível superior), prova de 2022. Itens de tabela (86–91), fórmula (34–36), `dam³` (31) e símbolo ausente (24) levam pendência `tabela`/`formatacao`/`imagem`.
  - `crc-sp-quadrix-2025-analista-contabil`: 120 itens C/E (40/30/50), prova de 22/06/2025, gabarito **PRELIMINAR** (em texto, `gabarito_texto.py`; itens 1–70 conferidos com outros 3 cargos de nível superior; o definitivo pode diferir após recursos). Sem tabelas/figuras. O comando só diz "julgue os itens a seguir" (sem A a B), então o agrupamento não se confere por número. Margens da prova em `meta.json` → `margens`. No edital, o item 4.11 de Auditoria traz ".12" colado por erro de digitação do próprio edital.
  - `anpd-iades-2025-gerencial-tipo-a`: 50 questões A–E (Língua Portuguesa e Redação Oficial 8, Legislação Administrativa 8, Cidadania 4, Específicos 30, conferidas contra o edital), prova de 17/08/2025, caderno **Tipo A** (as provas B, C e D do gabarito não têm caderno aqui), gabarito **PRELIMINAR** de 18/08/2025 (o definitivo saiu em 09/09/2025 e **não foi carregado**; pode haver anulações). Peso por questão em `meta.json` → `disciplinas[].pesoQuestao` (Específicos = 2, vai para `questao.peso`). Imagens a revisar: Q5 (charge), Q8 (ofício), Q43 (tabela), Q44 (gráfico), Q42 (matriz de risco citada). **A prova cita decretos com número diferente do edital**: Q14 "Decreto nº 1.024/2019" (edital: 10.024/2019) e Q20 "Decreto nº 12.122/2024" (edital: 11.122/2024); o texto foi mantido como está na prova. Marca-d'água de texto em letras gigantes tratada em `prova_para_md.py` (descarta caracteres ≥ 30 pt).
  - `enem-inep-2026-d1-caderno-4-verde`: 1º dia do Enem (8/11/2026), Caderno 4 Verde: 95 questões extraídas (Linguagens 45 com 1 a 5 em inglês **e** em espanhol, Ciências Humanas 45), 5 alternativas, gabarito lido do PDF (45 + 45, **preliminar** até confirmação). **Primeira carga só com questões em texto: 78 no banco, 17 fora** (têm imagem; listadas em `relatorio.md`). Conferência: os Cadernos 3 (Branco) e 1 (Azul) casam pelo texto com as 95 questões e **0** respostas diferem (`--conferir`, repetível). `pipeline/prova_enem_para_json.py` (id da espanhola = número + 100; id `Q08xxxx`); a redação e a legenda de cadernos da última página são descartadas; textos de apoio com linhas numeradas mantêm os números (as questões citam "l. 4"). Matérias novas: `linguagens-codigos`, `lingua-inglesa`, `lingua-espanhola`, `ciencias-humanas`, `ciencias-natureza`, `matematica` (grupo "Ensino médio (Enem)"). **Carregado no banco real em 07/12/2026** (78 questões `rascunho`/`pendente_juridico`, 6 ligações de matéria). Falta: as questões com imagem, a classificação por componente (História, Geografia...), o 2º dia e os demais cadernos.
  O texto das questões fica **fora do Git** (regra abaixo); o repo versiona só código, `meta.json`, `relatorio.md` e os editais.

Pendente: páginas com possível tabela (29, 30, 53, 55, 56, 57) ainda precisam de revisão manual no MD. `packages/engine` (TypeScript, 53 testes): seleção por peso do edital e rodízio de assuntos, simulado com snapshot, correção, relatório (disciplina, assunto com agregação hierárquica, foco, caderno de erros, acumulado entre simulados) e avisos de vigência. Ver `packages/engine/README.md`.
- `supabase/migrations`: esquema do banco (conteúdo + dados do aluno) com RLS; `supabase/tests/test_rls.py` (73 testes de segurança; os primeiros 44 e os 12 de `ModelosDeSimulado` validados por mutação); `pipeline/seed_banco.py` (carga idempotente com trava de host). Ver `supabase/README.md`. **Aplicado** num projeto Supabase real (`concurso-engine`, `sa-east-1`, plano gratuito; 12 migrações; advisors sem alerta de risco; esquema idêntico ao do banco de teste, conferido por `supabase/tests/fingerprint.sql`). **Conteúdo carregado** (8 concursos, 648 questões como `rascunho`/`pendente_juridico`, via `seed_banco.py --apply --rest`; o CRC-SP entrou em 26/11/2026 e a ANPD em 01/12/2026 e o Enem em 07/12/2026); o identificador do projeto não fica no repositório (variáveis de ambiente).
- `apps/web` (Next.js 15 + Clerk + Supabase, modo demonstração local): painel, simulado (teclado, chute, tempo, salvamento a cada resposta), correção no servidor, resultado e panorama acumulado, avisos de vigência, landing com relatório de exemplo, Termos e Privacidade (minutas). 100 testes + testes de navegador em `apps/web/e2e` (`progresso-demo`, `planilha-demo`, `fluxo-demo`, `reportes-demo`, `registro-demo`, `certo-errado-demo`, `seletor-demo`, `pausar-demo`, `filtros-demo`, `modelos-demo`; os que usam axe precisam rodar numa pasta com `node_modules/axe-core`) + axe sem violações. Ver `apps/web/README.md`. Nome do produto provisório: `concurso/engine`.
- Perfis de banca gerados (`conteudo/bancas/fgv.json`, `fumarc.json`, `quadrix.json`, `iades.json`). **Não há perfil da Cebraspe** (sem prova dela no repositório). Próximas fontes: texto das leis citadas nos Anexos I (ver `ctresb/leis`, a avaliar), mais provas por banca e classificação de cada questão em um item do edital.

Comandos (a partir da raiz):
```bash
# prova Certo/Errado (Quadrix/Cebraspe): gabarito em imagem OU em texto, e depois a prova
python3 -I pipeline/gabarito_texto.py <gabarito.pdf> --cargo "ANALISTA CONTÁBIL (CÓDIGO 402)" --situacao preliminar --saida conteudo/provas/<slug>/02-json/gabarito.json [--comparar "OUTRO CARGO" ... --itens-comuns 70]
python3 -I pipeline/gabarito_imagem.py <gabarito.pdf> --pagina N --tabela K --cargo "..." --saida conteudo/provas/<slug>/02-json/gabarito.json [--comparar P:T ... --itens-comuns 70]
python3 -I pipeline/prova_ce_para_json.py conteudo/provas/<slug>   # meta.json com `faixas` (item -> disciplina)
# prova de 2 colunas + gabarito (conteudo/provas/<slug>/, com meta.json: disciplinas, títulos, cabeçalho/página do gabarito)
# opções: --inicio "texto da 1ª pág. de questões" --topo N --rodape N (faixa de cabeçalho/rodapé a descartar)
python3 -I pipeline/prova_para_md.py conteudo/provas/<slug>/00-origem/<prova>.pdf conteudo/provas/<slug>/01-md/<prova>.md
python3 -I pipeline/prova_para_json.py conteudo/provas/<slug>
# prova do Enem (marcadores QUESTÃO NN, alternativas "A texto", gabarito em tabela): meta.json com `enem.faixas`
python3 -I pipeline/prova_para_md.py conteudo/provas/<slug>/00-origem/<prova>.pdf conteudo/provas/<slug>/01-md/<prova>.md --inicio "Questões de 01 a 05 (opção inglês)" --topo 100 --rodape 778
python3 -I pipeline/prova_enem_para_json.py conteudo/provas/<slug> [--conferir <outro-caderno.md> <gabarito.pdf> "Caderno 3 (Branco)"]
# edital
python3 -I pipeline/pdf_para_md.py conteudo/concursos/<slug>/00-origem/<edital>.pdf conteudo/concursos/<slug>/01-md/<edital>.md
# o pdf_para_md.py também descarta cabeçalho/rodapé repetido, recompõe URLs quebradas e aponta páginas com tabela (pdfplumber); testes: python3 -m unittest discover -s pipeline/tests
python3 -I pipeline/edital_para_json.py conteudo/concursos/<slug>
```

## Pendências do autor (fora do alcance do Claude)

- [ ] **CI no GitHub Actions** — a configurar pelo autor, em casa, com acesso às permissões do repositório (o ambiente do Claude não consegue criar workflows). Escopo previsto: `npm ci && npm run typecheck && npm test` em `packages/engine`; `pip install -r pipeline/requirements.txt` e rodar os scripts do pipeline em modo de validação sobre fixtures sintéticas (as provas reais não estão no Git); lint/validação das migrações SQL. Até lá, os testes só rodam localmente.

- [ ] **Termos de uso e Política de privacidade**: as páginas existem como minuta com campos `[ENTRE COLCHETES]` (controlador, CNPJ, contato, foro, planos, provedores). Preencher e passar por advogado antes de qualquer lançamento.
- [ ] **Nome do produto** (hoje provisório, em `components/Marca.tsx`).
- [ ] **Decisão sobre as questões do tester**: com a política padrão nenhuma questão real é servida (todas `pendente_juridico`). Para um tester num deploy privado: `APP_ENV=teste` + `POLITICA_QUESTOES=desenvolvimento` e carregar o conteúdo com `seed_banco.py`. Em produção só com questões liberadas.
- [ ] **Webhook do Clerk `user.deleted` → `apagar_dados_usuario`** (LGPD): a função existe no banco; falta a rota que a chama.
- [x] **Deploy privado na Vercel** (projeto `concurso-engine`, raiz `apps/web`, `APP_ENV=teste` + `POLITICA_QUESTOES=desenvolvimento`, `noindex`). Conteúdo carregado no Supabase com `seed_banco.py --apply --rest` (520 questões como `rascunho`/`pendente_juridico`; deploy de `c2c94ba` com o CRC-SP está `READY`). **Falta:** restringir o cadastro no Clerk (`sign_up_mode: restricted`) quando o email do tester for conhecido; decidir sobre a proteção "Vercel Authentication" (hoje ligada, o tester precisaria de conta Vercel); revogar/rotacionar `SUPABASE_SECRET_KEY` e `CLERK_SECRET_KEY` ao fim dos testes. Deploys só disparam com mudança dentro de `apps/web` (commit vazio é cancelado).
- [ ] **ANPD**: carregar o gabarito DEFINITIVO (09/09/2025) e as provas Tipo B, C e D se quiser; quando a Cebraspe publicar o edital de 2026, criar um concurso novo (`anpd-cebraspe-2026`) com o edital novo (provável formato Certo/Errado e desconto por erro) e **não** reaproveitar o estilo da IADES.
- [ ] **Quando sair o gabarito DEFINITIVO do CRC-SP**: regenerar `gabarito.json` (`gabarito_texto.py --situacao definitivo`), rodar `prova_ce_para_json.py` e recarregar com `seed_banco.py`; itens anulados/alterados viram `anulada`.
- [ ] CI deve incluir também `apps/web`: `npm run typecheck`, `npm test` e `npm run build`.

## Reportes e administração

- O aluno reporta problema numa questão durante a prova (`reporte_questao`), informando só simulado, posição, motivo, texto e (opcional) a letra que viu. O gatilho `reporte_contexto` deriva no banco a questão, a **versão vista**, a ordem exibida, a alternativa marcada e a reportada (em índice original); item de simulado alheio é recusado. Limite de 20 por dia e um reporte aberto por (aluno, questão, motivo).
- Ciclo do reporte: `aberto` → `em_analise` (`iniciar_analise`) → `procedente` (retirada, correção ou anulação) ou `improcedente` (mantida). Cada passo vai para `reporte_evento` (somente inclusão). O aluno lê status e **resposta ao aluno** em `/reportes` ("Meus reportes"); nunca a justificativa interna nem quem revisou.
- `/admin` (só IDs em `ADMIN_USER_IDS`; 404 para os demais; guarda em `exigirAdmin()` em toda página e ação): fila de reportes com o contexto, banco de questões (leitura, com gabarito) e resolvidos. Para cada reporte: **corrigir a questão** (`corrigir_questao`: enunciado, texto de apoio, alternativas, gabarito, anulação, comentário; grava versão nova), **manter** com justificativa ou **retirar** (`status = 'inativa'`, fecha os outros reportes abertos dela). Funções só do `service_role`.
- **Versões da questão** (`questao_versao`, somente inclusão, com SHA-256): toda mudança de conteúdo, por carga ou correção, vira versão nova; `simulado_item.questao_versao` guarda a sorteada (null em simulados anteriores ao versionamento). Simulado já feito não muda (snapshot); quem o abre vê "corrigida depois deste simulado" e, no resultado, a versão atual. Simulado novo com questão corrigida mostra o selo "corrigida e revisada".
- **Auditoria**: `auditoria_reporte_json(id)` devolve um documento no formato `schemas/reporte-auditoria.schema.json` (concurso, questão e versão, alternativa vista/reportada/marcada, decisão, mudanças campo a campo, histórico). Download em `/admin/auditoria/{id}`.
- **Pausar e continuar**: o simulado já é salvo a cada resposta; "Pausar e sair" (na prova) salva a questão atual e o tempo e volta ao painel, onde o cartão **"Continuar de onde parou"** (até 3 simulados em andamento, de qualquer concurso ou matéria, com o progresso real) reabre a prova. O tempo por questão usa `Relogio` (`lib/relogio.ts`, puro e testado): para quando a aba vai ao segundo plano e retoma ao voltar, então tempo parado (ônibus, bloqueio de tela) não entra no relatório. A lista de simulados traz `respondidas` só para os em andamento (`lib/retomar.ts`). Sem mudança de esquema. E2E: `e2e/pausar-demo.cjs`.
- ID de questão nunca é apagado nem renumerado (o banco barra: `questao_versao` segura a questão); para tirar de circulação, `status = 'inativa'`.
- LGPD: apagar a conta **anonimiza** os reportes (`usuario_id = 'apagado-<id>'`, texto livre apagado); o resto continua apagado.
- **Registro de alterações** (`registro_alteracao`, página `/novidades`): somente leitura para o aluno; só o servidor inclui; imutável (gatilho barra UPDATE/DELETE/TRUNCATE). O aluno lê só `id, criado_em, tipo, titulo, resumo, concurso_slug` (nunca autor nem questão). O admin publica em `/admin/registro` (`novidade`, `conteudo`, `correcao`); `questao_retirada` é automático (gerado por `resolver_reporte`, sem a justificativa interna). Texto de aluno: nunca enunciado, gabarito nem justificativa.
- Próximo (combinado): `conhecimento` (`KNOW###`) com fonte e vigência para explicar o gabarito.

## Matérias canônicas (filtro do simulado)

- `conteudo/materias.json` (34 matérias; a ANPD entra em Língua Portuguesa, Direito Administrativo e Legislação e Ética, e as disciplinas Específicas dela formam a matéria `gestao-regulacao-protecao-dados`, que mistura gestão, regulação, segurança e LGPD porque o vínculo é por disciplina, não por questão) é a fonte da verdade das **matérias** (iguais entre concursos, ex.: `direito-penal`) e de quais disciplinas de cada edital contam em cada uma. Uma disciplina pode contar em mais de uma matéria (AM D09 = penal + processual + extravagante); questão agrupada (MA `D07+D08`) entra nas duas. No banco: tabelas `materia` e `disciplina_materia` (migração `20261129115756_materias_unificadas`, só o esquema), carregadas por `seed_banco.py` a partir do JSON.
- Concurso novo: ligar **todas** as disciplinas do edital a uma matéria em `materias.json` (o `seed_banco.py` avisa as soltas; o teste falha).
- O painel oferece "Matéria" no novo simulado (concurso sem matérias ligadas volta ao filtro por disciplina). Dentro de um concurso, por matéria grava `modo = 'disciplina'` com `config.materia`.
- **Simulado por matéria entre concursos** (`modo = 'materia'`, `concurso_slug` null, `materia_slug` preenchido; migração `20261130125532_simulado_por_materia`): questões de todos os concursos ligados à matéria, filtradas por formato, concursos, banca e ano, espalhadas igualmente entre os concursos. Múltipla escolha e Certo/Errado **nunca** se misturam, e só entra uma regra de nota por simulado (gravada em `config.pontuacao`). No snapshot a disciplina vira a matéria e os itens do edital ganham o prefixo do concurso (`pc-mg-fgv-2024/D07:1.2`), para o relatório não misturar editais. Fica fora do panorama de cada concurso. Lógica pura em `apps/web/src/lib/simulado-materia.ts`.
- **Montar por banca e matérias** (painel, `FormMontarSimulado`): o aluno marca **bancas** (vazio = todas), **matérias** agrupadas por **disciplina** (Português, Matemática e raciocínio, Informática, Direito...; "Todas de <grupo>" marca o grupo) e opcionalmente concursos, formato, quantidade e ano. Cada linha mostra quantas questões existem **com os filtros atuais** (números mudam na hora, no navegador). Os grupos ficam em `apps/web/src/lib/grupos-materias.ts` (o teste exige toda matéria de `materias.json` em exatamente um grupo: **matéria nova precisa entrar num grupo**). Os números vêm do **catálogo** (`repo.catalogoQuestoes(politica)`: linhas agregadas por concurso, banca, ano, formato e disciplina, **já com a política de elegibilidade aplicada**, sem texto nem gabarito; cache de 60 s em `lib/catalogo-cache.ts`) e das funções puras de `lib/filtro-simulado.ts`, que usam as mesmas regras do serviço. Questão que conta em duas matérias marcadas conta uma vez no total. Formato sem questão mostra aviso com o total do outro formato e desabilita o botão.
- `criarSimuladoPorMateria` recebe `materias: string[]` (1 a 12) e `bancas: string[]`. Cada questão leva a **sua** matéria no snapshot (1ª marcada que a contém), então o relatório tem **uma linha por matéria**. Sem mudança de esquema: `simulado.materia_slug` guarda a 1ª matéria e `config.materias` a lista completa; `SimuladoResumo.materiasNomes` vem do config.
- **Meus modelos** (`modelo_simulado`, migração `20261201120000_modelos_simulado`, **aplicada** no projeto real em 01/12/2026; fingerprint local = real nas 9 categorias): o aluno salva os filtros do seletor (matérias, bancas, concursos, formato, quantidade, ano) com um nome e refaz com um toque. Cada modelo tem **Começar** (cria o simulado na hora), **Ajustar** (traz os filtros de volta ao seletor) e **Apagar** (com confirmação). Só filtros, nunca questão, gabarito nem resultado. RLS por `usuario_id` (mesmo padrão de `usuario_concurso`), o aluno só lê, cria e apaga (sem UPDATE), a coluna `config` só aceita as chaves `materias, bancas, concursos, formato, n, ano` e até 4 KB, nome de 1 a 60 caracteres e **único por aluno sem diferenciar caixa**, no máximo **20 por aluno** (gatilho), e `apagar_dados_usuario` apaga os modelos (LGPD). O app usa o cliente do aluno (RLS), não a service role. Validação em `lib/modelos.ts`; modelo antigo se ajusta ao catálogo de hoje (matéria ou concurso que sumiu sai do modelo e a linha avisa). E2E: `e2e/modelos-demo.cjs`.
- **Progresso, erros e treino** (objetivo do produto: o aluno vê o que errou, onde melhorar e treina na hora). No painel do concurso, depois do aluno finalizar simulados: **"Meu progresso"** (`gerarProgresso` no motor, `components/Progresso.tsx`: compara os simulados **recentes** com os **anteriores**, por disciplina e por assunto; recentes = últimos min(5, metade arredondada para cima); só compara com **≥ 3 questões nos dois períodos**; melhorou/piorou = **±10 pontos percentuais**, senão estável; frases em português simples e a tabela leva `[+]` `[-]` `[=]` além da cor, com "Treinar" nas que pioraram), **"Meus erros"** (`questoesParaRever`: questões erradas **ou em branco na última vez** em que apareceram; acertar depois tira da lista; só entram as que a política ainda deixa servir) e o botão **"Treinar este ponto (10 questões)"** em cada item de "Onde focar" (painel e resultado) e **"Refazer meus erros"** (painel e resultado). `estudoDoAluno` lê os simulados do aluno **uma vez** e devolve relatório + progresso + erros. `criarSimulado` ganhou `treino: {escopo: "assunto"|"disciplina", id}` e `refazerErros`; a seleção do motor ganhou `assuntos` (item do edital ou qualquer item acima dele na trilha) e `somenteIds`. Treino por assunto grava `modo = 'disciplina'` e refazer erros grava `modo = 'revisao'` (já permitido no banco; **sem migração**), com `config.treino`/`config.revisao`. Ação `treinarAction`, botão `BotaoTreino` (usa `useEnvio`). **Limite conhecido:** o foco por assunto depende da classificação por assunto, que é sugestão da IA (≈65–70% de acerto); com poucas questões por disciplina (simulados curtos misturando tudo) ainda não há foco, só depois de simulados de uma disciplina ou do acúmulo. E2E: `e2e/progresso-demo.cjs`.
- **Tabela e rolagem no celular**: `table { position: relative }` prende o texto `.so-leitor` (absoluto) à tabela; sem isso ele escapava do contêiner com rolagem e alargava a página no celular (isso causava as falhas de rolagem horizontal do `seletor-demo`).
- **Ainda não feito (proposto)**: nível de **tema** (Gramática x Interpretação de texto, Estatística...), que herdaria a classificação por assunto sugerida pela IA (não confirmada).
- **Indicativo de envio**: os três botões "Começar" (concurso, matérias e modelo) usam `useEnvio` (`components/useEnvio.ts`): o estado "Montando o simulado..." fica ligado **do clique até a página mudar** (só um erro devolvido pela ação o desliga) e um segundo envio é barrado. `useFormStatus` sozinho voltava ao botão normal quando a ação respondia e a página seguinte ainda demorava. Há também uma linha `role=status` ao lado do botão. E2E com resposta lenta simulada: `e2e/envio-finalizar-demo.cjs`.
- **Contagens por formato**: quando algo zera só por causa do formato (CRC é Certo ou Errado e o padrão é múltipla escolha), a etiqueta mostra onde estão as questões ("(0 · 143 em certo ou errado)") em bancas, matérias e concursos. Não era falta de dado: conferido no banco (CRC-PR 109 e CRC-SP 120 elegíveis, todas Certo/Errado).
- Na prova, ao chegar na **última questão** o rótulo "Finalizar simulado" decodifica uma vez (`Decodificar`; o nome acessível não muda).
- As ações do servidor reconhecem `ErroDeNegocio` por `ehErroDeNegocio(e)` (pelo nome), não por `instanceof`: no Next as ações e o repositório podem carregar cópias diferentes da classe, e a mensagem clara virava "não foi possível agora".

## Catálogo de concursos (seletor do painel)

- Cada concurso tem uma **área** (`concurso.area`, slug; vem de `meta.json` → `edital.json` v1.1 → `seed_banco.py`). Concurso novo **precisa** de `"area"` no `meta.json` (ex.: `seguranca-publica`, `justica`, `fiscal`, `administrativa`, `saude`...). O rótulo e a ordem das áreas ficam em `apps/web/src/lib/areas.ts`; área sem rótulo aparece com o nome derivado do slug (nova área não exige migração).
- O painel mostra o concurso escolhido (com a área) e, em "Trocar concurso", o catálogo **agrupado por área** (mais recentes primeiro). Acima de 8 concursos entram busca (sem acento) e filtros por área, UF e banca. Federal usa `uf = "BR"`. Lógica pura e testada em `lib/catalogo.ts`.
- A demonstração local carrega os 7 editais reais e 5 entradas **rotuladas "(demonstração)"** em outras áreas só para exercitar o seletor; elas não existem fora do modo demonstração.
- `seed_banco.py` **nunca reverte** uma questão retirada pelo admin (`status = 'inativa'`): recarregar conteúdo preserva a retirada.
- `seed_banco.py` **pula por inteiro** as questões corrigidas pelo admin (`corrigida_em` preenchido) e avisa quais foram. Para a correção não se perder numa futura edição da questão, leve-a também para o `questoes.json` do pipeline.

## Stack

| Camada | Escolha | Observação |
|---|---|---|
| Web | Next.js (App Router) + TypeScript | `apps/web` |
| Auth | **Clerk** | IDs de usuário são **texto** (`user_...`), nunca `uuid` |
| Banco | Supabase (Postgres + RLS) | `supabase/migrations` |
| Deploy | Vercel | |
| Motor | TypeScript puro, sem DOM | `packages/engine`; roda no servidor e no cliente |
| Pipeline de conteúdo | Python ≥ 3.10 + `jsonschema` | `pipeline/`, roda na máquina do autor/CI |

**Clerk + Supabase:** usar a integração de *third-party auth* (JWT do Clerk validado pelo Supabase). As políticas RLS comparam `auth.jwt()->>'sub'` com a coluna `usuario_id text`. Não usar a service role no cliente, nunca.

## Fluxo de conteúdo (o coração do projeto)

```
PDF (edital / prova / lei)  ──►  .md  ──►  .json (schema)  ──►  Postgres
   00-origem/                  01-md/        02-json/            seed
```

Cada concurso vive em `conteudo/concursos/<slug>/` (ex.: `pc-<uf>-fgv-<ano>`), copiando `_modelo/`.

1. **PDF → MD.** Limpeza fiel, sem resumir. Preservar numeração de itens do edital, tabelas e páginas (`<!-- p.12 -->`). Registrar o que não foi legível; nunca preencher o que não leu.
2. **MD → JSON.** Extrair (a) a **estrutura do edital** (disciplina → assunto → item) e (b) **conhecimentos atômicos** e **questões**, sempre contra `schemas/*.schema.json`.
3. **JSON → banco.** Script de `seed` idempotente. O JSON no Git é a fonte da verdade auditável; o banco é cópia servida.

Regras do pipeline:
- **PDFs não vão para o Git** (`00-origem/` é ignorado). Fica registrado só o `sha256`, o nome e a página em `manifest.json`.
- Todo JSON tem `schemaVersion`. Mudou o schema, sobe a versão e migra.
- Cada script de build **valida e sai com código ≠ 0** se algo estiver inconsistente (ids únicos, referências existentes, gabarito coerente com as afirmações).
- Rastreabilidade ponta a ponta: `questão → conhecimento → fonte (arquivo, página, trecho literal)`.
- **Nunca inventar** lei, artigo, súmula, prazo ou data. Sem fonte, o campo é `null` e o item fica `status: "rascunho"`.
- Trecho literal de fonte: curto (≤ 25 palavras). Lei e jurisprudência são fonte preferencial (texto público).

## Classificação por assunto (item do edital)

Cada questão aponta para um item do edital do seu concurso (`classificacao.editalItemId`, ex.: `D09:5.5.2`; `editalItemTrilha` traz a cadeia até a raiz). Fonte da verdade: `conteudo/provas/<slug>/02-json/classificacao.json` (só ids, versionado) e `classificacao-manual.json` (decisões por revisão assistida, só ids, versionado, tem prioridade). Comando: `python3 -I pipeline/classificar_questoes.py conteudo/provas/<slug>` e depois `prova_para_json.py`.
- **Estados:** `sugerida` (IA), `indeterminada` (assunto `null`, candidatos registrados) e `confirmada` (**só humano define; o script nunca sobrescreve**). Nenhuma classificação feita por IA conta como confirmada.
- **Métodos:** `tfidf-lexical-v1` (TF-IDF por disciplina) e `manual-ia-v1` (leitura da questão contra os itens do edital). A pendência `confirmar_assunto` some só com a confirmação humana.
- **Precisão medida por amostragem manual** (não por gabarito oficial, que não existe): o léxico acerta cerca de 65–70% das que consigo julgar; erra mais em Português, em casos narrativos e em itens genéricos. Por isso as de Português, Raciocínio e as indeterminadas foram revisadas à mão, mas isso também é sugestão.
- **Granularidade:** depende do edital. Amazonas (itens por frase) e Maranhão (Informática com 3 itens) classificam grosso; MG-2024 e MG-2014 (hierárquicos) classificam fino.
- O `revisao-classificacao.csv` (ignorado pelo Git, contém texto) existe só para a revisão humana.

## Formato Certo/Errado e nota com desconto

- Item `CertoErrado` = `alternativas ["Certo","Errado"]`, `correta` 0 (Certo) ou 1 (Errado), sempre sem embaralhar. A tela mostra C/E (teclas C e E) e **"Deixar em branco"**.
- O edital pode descontar o erro: `prova.pontosPorErro` (ex.: −1 na Quadrix); `concurso.pontos_por_erro` no banco. Com desconto o relatório mostra **Nota** (acertos − erros), o ponto de equilíbrio do chute (50% para ±1) e a prova avisa o desconto. Em branco vale 0.
- `notaMinimaObjetiva` e `notaMinimaPorModulo` (básicos/complementares/específicos) estão no edital e no banco, mas **ainda não** são exibidos ao aluno.
- O peso de um módulo cujo edital só informa o total (ex.: 40/30/50 de 120) é dividido entre as disciplinas **que têm questão no banco** (`pesosDoEdital(edital, disponiveis)`).

## Dois tipos de questão

| `origem.tipo` | O que é | Cuidado |
|---|---|---|
| `prova_real` | Questão de prova anterior (FGV etc.) | Direito autoral. Nasce com `direitos.status = "pendente_juridico"` e **não é publicada** até virar `liberada`. |
| `autoral_ia` | Gerada por IA a partir de conhecimentos do edital | Nasce `revisao.status = "automatico"`. Só vai ao aluno após validação (abaixo). |

Questão de IA só é publicada se: tem `fundamentacao` com fonte real e vigente; o gabarito foi conferido contra a fonte; um humano revisou (`revisao.status = "revisado"`). **A IA não pode ser a única verificadora do gabarito.**

**Repositório e direito autoral:** enquanto o repositório for **público**, nenhum texto de questão de prova real (`01-md/` e `questoes.json` de `conteudo/provas/`) vai para o Git (está no `.gitignore`). Só passa a ser versionado com o repo privado, e continua sem ir ao aluno até `direitos.status = "liberada"`.

Questão anulada ou com gabarito alterado: `anulada: true`, fora da geração de provas e fora das estatísticas.

## Vigência da legislação (requisito de produto)

Lei muda; prova antiga pode cobrar texto já alterado ou revogado. O **aluno deve ver isso na tela**, não só o pipeline. Regras:
- Toda questão carrega a data da prova e, quando houver, a pendência `verificar_vigencia` (prova antiga) ou `gabarito_preliminar` (gabarito não confirmado como definitivo).
- A interface mostra, junto à questão e no relatório, um aviso claro: "Esta questão é de uma prova de <ano>; a legislação pode ter mudado. Confira a fonte vigente." Nunca esconder o aviso nem dar a resposta como certa sem ele.
- O aviso só some quando um humano revisa a questão contra a fonte vigente (`revisao.status = "revisado"` e `fundamentacao.vigenteEm` preenchido).
- Questões geradas por IA citam a norma e a data de vigência conferida (`fundamentacao.vigenteEm`).

## Direção visual (interface)

Baseada no índice de design do autor (arquivo `design-skill.md`, fora do repositório). Sem identidade de marca definida, vale o **default ASCII**: tipografia monoespaçada, caracteres como elemento visual (`[####----]`, `( )`/`(x)`, `[!]`, `##`), **sem** ícones de biblioteca, emojis, gradientes, sombras, glassmorphism, cantos arredondados, faixa lateral colorida, "3 cards em fileira", depoimentos ou planos inventados.
- **Paleta 1** (Alabaster `#E5E4E2`, Onyx `#0A0A0A`, Blue Slate `#536878`) em tokens semânticos (`--fundo`, `--texto`, `--primario`...). Erro = Inferno `#AA0003` (no escuro `#FF7B72`), atenção = Gold `#FFD700` com texto Onyx. Escuro **reconstruído**, não invertido. Todo par de texto conferido em WCAG AA; nunca depender só de cor (usar texto e símbolo).
- **Tipografia:** 2 famílias (mono do sistema na interface, serifa do sistema no enunciado), escala modular 1.25 sobre 16px, medida 65ch. Espaçamento em múltiplos de 4. Grade de 4 colunas (celular) e 12 (painel/relatório).
- **Movimento:** só com propósito (feedback de estado), 100 a 250ms, `cubic-bezier(0.2,0.8,0.2,1)` na entrada, respeitar `prefers-reduced-motion`. Sem hover de escala/elevação: hover é vídeo inverso.
- **Estados:** todo controle tem padrão, hover, ativo, foco, desabilitado e carregando. Carregamento de página = esqueleto ASCII; botão = spinner ASCII. Erro de formulário inline, erro transitório em toast, nada de "Algo deu errado" sem dizer o quê, por quê e o que fazer. Estado vazio sempre com ação.
- **ASCII v2 (CRT)** (na `main` desde o PR #3; feedback muito bom do tester): fósforo azul dessaturado (`.crt` em `globals.css`: brilho estático, scanlines ≤ .08, vinheta, flicker 2%), `Crt.tsx` ("ligar" uma vez por sessão), `Decodificar.tsx` (título decodifica; versão final em `.so-leitor`, animada em `aria-hidden`; `repetirACada` repete a passada, hoje **a cada 30 s** no título da landing, só com aba visível e título na tela; cada passada dura < 1 s; movimento reduzido nunca anima) e `Esqueleto.tsx` com varredura `░▒▓▒░`. Aplicado só na entrada (faixa da landing) e no carregamento; telas de uso diário e leitura longa seguem no v1. Login/cadastro (Clerk) **não** foram testados em CRT. axe 0 violações e e2e ok em demo. `.pular` só aparece com `:focus-visible` (o Next foca o 1º elemento ao navegar).
- **Modo planilha ("NSFW")** (`lib/visual.ts`, `components/Planilha.tsx`, bloco final de `globals.css`): visual alternativo que imita uma planilha (verde de título, barra de fórmulas, letras de coluna, números de linha, linhas de grade, navegação vira as abas no rodapé, Calibri/Carlito, sempre claro) para praticar sem chamar atenção no trabalho. **Só desktop (≥ 1024px)**: abaixo disso o botão some e o CSS ignora o atributo. O botão de troca (`role="switch"`, rótulo "NSFW") fica no topo; a escolha vai num cookie `visual=planilha` (1 ano) e um script no `<head>` põe `data-visual` no `<html>` antes do primeiro paint (sem flash, páginas seguem estáticas). Enquanto ativo o título da aba vira "Pasta1 - Planilha" (observa o `<head>`, porque o Next troca o nó `<title>` ao navegar) e volta ao sair. Tudo de enfeite é `aria-hidden`; só CSS e tokens, sem mudança de esquema ou de lógica. Vale para o app todo, inclusive a prova, a landing, login/cadastro, termos e 404 (toda página com `Cabecalho` embrulha o corpo em `CorpoPlanilha`, que desenha a calha de linhas e a grade; página nova faça o mesmo). Na landing o `.crt` fica sem fundo/brilho e o título usa 32px em linhas de 48px. E2E: `e2e/planilha-demo.cjs`.
- Um botão primário por tela. Landing com demonstração real do produto (relatório gerado pelo motor), nunca mock inventado.
- Verificação obrigatória em mudança de interface: `e2e/fluxo-demo.cjs` e auditoria axe (0 violações).

## Estilo da banca

Cada banca tem um **perfil medido** em `conteudo/bancas/<banca>.json`, gerado por `python3 -I pipeline/perfil_banca.py` a partir das provas reais extraídas (só estatísticas; nenhum trecho de questão). Bancas **não se misturam** (FGV e FUMARC têm arquivos próprios). Não descreva o estilo de uma banca de memória: leia o perfil, e regenere-o quando entrar prova nova.

Resumo do que foi medido (amostras pequenas; `amostra.confianca` diz o quanto confiar):
- **FGV** (220 questões, 3 provas policiais, A–E): enunciado mediano ~335 caracteres (p10 87, p90 729); ~47% terminam sem pontuação (completar frase) e ~39% em ponto; ~9% usam assertivas numeradas "I, II, III" com alternativas de combinação; ~8% pedem a incorreta/EXCETO; ~30% citam norma/artigo; gabarito sem posição dominante.
- **FUMARC** (60 questões, 1 prova, A–D): enunciado mediano ~117 caracteres, bem mais curto; ~38% pedem incorreta/EXCETO (contra ~8% da FGV); ~57% terminam em dois pontos. Amostra de uma prova só: confiança baixa.

- **IADES** (50 questões, 1 prova, A–E): perfil em `conteudo/bancas/iades.json`; amostra de uma prova, confiança baixa. Estilo da edição anterior da ANPD; a próxima será Cebraspe, então não use como estilo-alvo.
- **QUADRIX** (240 itens C/E, 2 provas: CRC-PR 2022 e CRC-SP 2025, mesmo cargo): perfil em `conteudo/bancas/quadrix.json`; amostra pequena, confiança baixa. Estilo Certo/Errado: não comparar com FGV/FUMARC.

A geração por IA deve imitar o **estilo medido** da banca-alvo, jamais copiar enunciados reais, e **sortear a posição do gabarito de forma uniforme** (não replicar os desvios da amostra).

## Modelo de dados (resumo)

`Carreira → Concurso → Disciplina → Assunto → Conhecimento → Questão`

- **Conhecimento:** regra atômica citável (artigo, súmula, conceito). Tem `vigenteEm` e status (`vigente`, `superado`, `revogado`).
- **Simulado:** snapshot imutável (copia as questões, ordem e alternativas embaralhadas). Editar a questão depois não altera o histórico do aluno.
- **Resposta:** `usuario_id`, `simulado_id`, `questao_id`, `resposta`, `acertou`, `tempo_ms`, `marcou_chute`, `em`.
- **Relatório:** acerto por disciplina/assunto/banca, tempo, evolução, caderno de erros, revisão espaçada, prioridades ponderadas pelo peso do assunto no edital.

## Regras de código

- **Correção no servidor.** O gabarito nunca vai ao navegador antes de a resposta ser enviada (`paraCliente` do motor usa lista branca; não montar payload à mão).
- Motor (`packages/engine`) sem DOM e sem I/O. Seleção determinística por semente; testes obrigatórios.
- `questao`, `questao_gabarito`, `prova` e `simulado_gabarito` **não têm política para o navegador**: o aluno só enxerga questões dentro dos próprios simulados. Não criar política de leitura nelas.
- RLS ligada em toda tabela com dado de usuário. Toda migração nova é revisada com os advisors do Supabase.
- Segredos só em variáveis de ambiente (Vercel/Supabase/Clerk). Nunca em Git.
- Dados pessoais de aluno: coletar o mínimo (LGPD). Estatísticas só do próprio usuário.
- IDs de conteúdo são estáveis: **não renumerar**; só acrescentar.
- Ao mexer em schema, atualizar validador, `seed`, migração e testes na mesma mudança.

## Idioma

Código, nomes de campo e commits: o que o autor já usa (campos em português no JSON, identificadores de código em inglês quando for lib/infra). Textos de interface e conteúdo: **português do Brasil**.

## Origem

Arquitetura inspirada em um projeto anterior do autor, de outro contexto. **Nenhum conteúdo, dado ou arquivo de outros projetos ou empregadores entra neste repositório.**
