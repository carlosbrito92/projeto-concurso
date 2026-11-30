-- Matérias canônicas para simulado por matéria entre concursos (aditiva).
-- Já aplicada no projeto concurso-engine em 29/11/2026 (versão 20261129115756); este arquivo só registra no Git o que está no banco.
-- Fonte da verdade do mapeamento: conteudo/materias.json (pipeline/seed_banco.py carrega e mantém as duas tabelas).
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

insert into public.materia (slug, nome, ordem) values
 ('lingua-portuguesa','Língua Portuguesa',1),
 ('raciocinio-logico-matematico','Raciocínio Lógico-Matemático',2),
 ('informatica','Informática',3),
 ('direito-constitucional','Direito Constitucional',4),
 ('direito-administrativo','Direito Administrativo',5),
 ('direito-penal','Direito Penal',6),
 ('direito-processual-penal','Direito Processual Penal',7),
 ('legislacao-penal-extravagante','Legislação Penal Extravagante',8),
 ('direitos-humanos','Direitos Humanos',9),
 ('medicina-legal','Medicina Legal',10),
 ('criminologia','Criminologia',11),
 ('contabilidade-geral','Contabilidade Geral',12),
 ('contabilidade-publica','Contabilidade Pública',13),
 ('auditoria','Auditoria',14),
 ('controladoria','Controladoria',15),
 ('matematica-financeira','Matemática Financeira',16),
 ('legislacao-etica-administracao-publica','Legislação e Ética na Administração Pública',17),
 ('legislacao-sistema-cfc-crc','Legislação do Sistema CFC/CRC',18),
 ('licitacoes-contratos','Licitações e Contratos',19),
 ('legislacao-tributaria','Legislação Tributária',20),
 ('legislacao-aplicada-contabilidade','Legislação Aplicada à Contabilidade',21),
 ('atualidades','Atualidades',22),
 ('nocoes-administracao','Noções de Administração',23),
 ('nocoes-direito-geral','Noções de Direito (geral)',24),
 ('geografia-historia-amazonas','Geografia e História do Amazonas',25),
 ('legislacao-estadual-maranhao','Legislação Estadual do Maranhão',26),
 ('lei-organica-pcmg','Lei Orgânica da PCMG',27);

insert into public.disciplina_materia (concurso_slug, disciplina_id, materia_slug) values
 ('crc-pr-quadrix-2022','D01','lingua-portuguesa'),
 ('crc-pr-quadrix-2022','D02','informatica'),
 ('crc-pr-quadrix-2022','D03','raciocinio-logico-matematico'),
 ('crc-pr-quadrix-2022','D04','legislacao-etica-administracao-publica'),
 ('crc-pr-quadrix-2022','D05','atualidades'),
 ('crc-pr-quadrix-2022','D06','contabilidade-geral'),
 ('crc-pr-quadrix-2022','D07','contabilidade-publica'),
 ('crc-pr-quadrix-2022','D08','controladoria'),
 ('crc-pr-quadrix-2022','D09','licitacoes-contratos'),
 ('crc-pr-quadrix-2022','D10','legislacao-tributaria'),
 ('crc-pr-quadrix-2022','D11','matematica-financeira'),
 ('crc-pr-quadrix-2022','D12','legislacao-sistema-cfc-crc'),
 ('crc-sp-quadrix-2025','D01','lingua-portuguesa'),
 ('crc-sp-quadrix-2025','D02','raciocinio-logico-matematico'),
 ('crc-sp-quadrix-2025','D03','informatica'),
 ('crc-sp-quadrix-2025','D04','legislacao-etica-administracao-publica'),
 ('crc-sp-quadrix-2025','D05','legislacao-sistema-cfc-crc'),
 ('crc-sp-quadrix-2025','D06','legislacao-aplicada-contabilidade'),
 ('crc-sp-quadrix-2025','D07','contabilidade-publica'),
 ('crc-sp-quadrix-2025','D08','contabilidade-geral'),
 ('crc-sp-quadrix-2025','D09','auditoria'),
 ('pc-am-fgv-2021','D01','lingua-portuguesa'),
 ('pc-am-fgv-2021','D02','geografia-historia-amazonas'),
 ('pc-am-fgv-2021','D03','geografia-historia-amazonas'),
 ('pc-am-fgv-2021','D04','raciocinio-logico-matematico'),
 ('pc-am-fgv-2021','D05','informatica'),
 ('pc-am-fgv-2021','D06','nocoes-administracao'),
 ('pc-am-fgv-2021','D07','contabilidade-geral'),
 ('pc-am-fgv-2021','D08','direito-constitucional'),
 ('pc-am-fgv-2021','D09','direito-penal'),
 ('pc-am-fgv-2021','D09','direito-processual-penal'),
 ('pc-am-fgv-2021','D09','legislacao-penal-extravagante'),
 ('pc-am-fgv-2021','D10','direito-administrativo'),
 ('pc-ma-fgv-2012','D01','lingua-portuguesa'),
 ('pc-ma-fgv-2012','D02','raciocinio-logico-matematico'),
 ('pc-ma-fgv-2012','D03','informatica'),
 ('pc-ma-fgv-2012','D04','legislacao-estadual-maranhao'),
 ('pc-ma-fgv-2012','D05','direito-constitucional'),
 ('pc-ma-fgv-2012','D06','direito-administrativo'),
 ('pc-ma-fgv-2012','D07','direito-penal'),
 ('pc-ma-fgv-2012','D08','direito-processual-penal'),
 ('pc-mg-fgv-2024','D01','lingua-portuguesa'),
 ('pc-mg-fgv-2024','D02','raciocinio-logico-matematico'),
 ('pc-mg-fgv-2024','D03','informatica'),
 ('pc-mg-fgv-2024','D04','lei-organica-pcmg'),
 ('pc-mg-fgv-2024','D05','direito-administrativo'),
 ('pc-mg-fgv-2024','D06','direito-constitucional'),
 ('pc-mg-fgv-2024','D07','direito-penal'),
 ('pc-mg-fgv-2024','D08','direito-processual-penal'),
 ('pc-mg-fgv-2024','D09','legislacao-penal-extravagante'),
 ('pc-mg-fgv-2024','D10','direitos-humanos'),
 ('pc-mg-fgv-2024','D11','medicina-legal'),
 ('pc-mg-fgv-2024','D12','criminologia'),
 ('pc-mg-fumarc-2014','D01','lingua-portuguesa'),
 ('pc-mg-fumarc-2014','D02','nocoes-direito-geral'),
 ('pc-mg-fumarc-2014','D03','direitos-humanos'),
 ('pc-mg-fumarc-2014','D04','medicina-legal'),
 ('pc-mg-fumarc-2014','D05','informatica');
