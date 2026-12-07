#!/usr/bin/env python3
"""Caderno do Enem (1º ou 2º dia) em Markdown + gabarito em PDF -> questoes.json (schema v3).

Uso: python3 -I pipeline/prova_enem_para_json.py conteudo/provas/<slug>
         [--conferir <caderno.md> <gabarito.pdf> "<rótulo>"]   (outro caderno da mesma aplicação, só para conferir o gabarito)

O Enem difere das provas de concurso:
- alternativas são "A texto" (sem parênteses), e o marcador da questão é "QUESTÃO 03" em linha própria;
- as questões 1 a 5 de Linguagens existem em duas versões (opção inglês e opção espanhol) com o mesmo número;
  cada versão vira uma questão própria: inglês = D02, espanhol = D03 (id da espanhola = número + 100);
- depois de Linguagens vem a Proposta de Redação (fora do banco), e depois Ciências Humanas;
- textos de apoio compartilhados ("Texto para as Questões de 46 a 50.") vão em `textoApoio` de cada questão da faixa.

Escopo atual: só questões **em texto**. Entra no banco a questão sem imagem raster no enunciado/apoio, sem alternativas em
imagem e sem palavra que indique figura (gráfico, charge, mapa, tabela...). As demais ficam listadas no relatório
("fora do banco") para uma carga posterior; nada é inventado nem adivinhado.
O gabarito é conferido: 45 + 45 respostas, 1 a 5 com inglês e espanhol. Com `--conferir`, outro caderno (mesmas questões em
outra ordem) é casado pelo texto e a resposta de cada questão tem de bater (compara-se o TEXTO da alternativa correta).
"""
import hashlib
import importlib.util
import json
import pathlib
import re
import subprocess
import sys

import jsonschema

RAIZ = pathlib.Path(__file__).resolve().parent.parent
_spec = importlib.util.spec_from_file_location("prova_para_json", pathlib.Path(__file__).parent / "prova_para_json.py")
_ppj = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ppj)
juntar = _ppj.juntar

RE_MARCA = re.compile(r"^<!-- p\.(\d+) col\.([EDU]) -->$")
RE_IMAGEM = re.compile(r"^<!-- IMAGEM p\.(\d+) col\.([EDU]) bbox=([\d,]+) -->$")
RE_QUESTAO = re.compile(r"^QUESTÃO\s+(\d{1,2})$")
RE_TEXTO_PARA = re.compile(r"^Textos?\s+para\s+as\s+Questões\s+de\s+(\d+)\s+a\s+(\d+)\.?$")
RE_OPCAO = re.compile(r"^Questões de \d+ a \d+ \(opção (inglês|espanhol)\)$")
# palavras que indicam figura/gráfico/tabela: a questão fica fora desta carga (só texto)
RE_VISUAL = re.compile(
    r"\b(charge|charges|tirinha|tirinhas|cartum|infográfico|gráfico|gráficos|cartaz|organograma|fluxograma)\b"
    r"|\b(figura|imagem|imagens|mapa|mapas|tabela|quadro|ilustração|fotografia|pintura|esquema|diagrama|cena)s?\s+"
    r"(a seguir|abaixo|acima|anterior|ao lado|reproduzid\w+|apresentad\w+|mostrad\w+|retratad\w+)"
    r"|\b(observe|analise|considere|veja)\s+(a|o|as|os|esta|este)\s+(figura|imagem|imagens|mapa|tabela|quadro|ilustração|fotografia|pintura)\b"
    r"|\b(representad|retratad|ilustrad|mostrad)[oa]s?\s+(na|no|nas|nos)\s+(figura|imagem|ilustração|fotografia|pintura|mapa|quadro|tabela)\b", re.I)
LINHA_TABELA = re.compile(r"^\S+(\s+[\d.,%]+){2,}$")


def sem_espaco(t: str) -> str:
    return re.sub(r"\s+", "", t)


def sha256(p: pathlib.Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


# ---------------------------------------------------------------------------------------------------- gabarito

def ler_gabarito(pdf: pathlib.Path) -> tuple[dict, list[str]]:
    """{('pt'|'inglês'|'espanhol', n): letra}. Linguagens na esquerda (1 a 45), Humanas na direita (46 a 90)."""
    txt = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], check=True, capture_output=True, text=True).stdout
    erros, g = [], {}
    for l in txt.splitlines():
        m = re.match(r"^\s*(\d{1,2})\s+([A-E])(?:\s+([A-E]))?\s{2,}(\d{2})\s+([A-E])\s*$", l)
        if not m:
            continue
        n = int(m.group(1))
        if n <= 5:
            if not m.group(3):
                erros.append(f"gabarito: item {n} sem as duas letras (inglês e espanhol)")
            else:
                g[("inglês", n)], g[("espanhol", n)] = m.group(2), m.group(3)
        else:
            if m.group(3):
                erros.append(f"gabarito: item {n} com duas letras")
            g[("pt", n)] = m.group(2)
        g[("pt", int(m.group(4)))] = m.group(5)
    faltam = [n for n in range(6, 91) if ("pt", n) not in g]
    if faltam:
        erros.append(f"gabarito: sem resposta para {faltam}")
    for idioma in ("inglês", "espanhol"):
        faltam = [n for n in range(1, 6) if (idioma, n) not in g]
        if faltam:
            erros.append(f"gabarito: sem resposta ({idioma}) para {faltam}")
    return g, erros


# ---------------------------------------------------------------------------------------------------- markdown

def blocos_do_md(md: str) -> list[dict]:
    """Cada questão: {n, idioma, linhas, pagina, imagens, apoio}. Redação e cabeçalhos ficam de fora."""
    out, cur, idioma, apoio, zona, pagina = [], None, None, None, "lc", None

    def fechar():
        nonlocal cur
        if cur:
            out.append(cur)
        cur = None

    for bruto in md.splitlines():
        s = bruto.strip()
        if not s:
            continue
        m = RE_MARCA.match(s)
        if m:
            pagina = int(m.group(1))
            continue
        m = RE_IMAGEM.match(s)
        if m:
            alvo = cur["imagens"] if cur else (apoio["imagens"] if apoio else None)
            if alvo is not None and zona != "redacao":
                alvo.append(m.group(3))
            continue
        comp = sem_espaco(s)
        if re.match(r"^[12]º\s*Dia\b", s) and zona == "ch":  # legenda de cadernos da última página: fim da prova
            fechar()
            zona = "fim"
            continue
        if zona == "fim":
            continue
        if comp == "CIÊNCIASHUMANASESUASTECNOLOGIAS":
            fechar()
            zona, apoio, idioma = "ch", None, None
            continue
        if comp in ("LINGUAGENS,CÓDIGOSESUASTECNOLOGIAS", "Questõesde01a45", "Questõesde46a90"):
            continue
        if comp.startswith("PROPOSTADEREDAÇÃO"):  # o título pode vir com letras espaçadas
            fechar()
            zona, apoio = "redacao", None
            continue
        if zona == "redacao":
            continue
        m = RE_OPCAO.match(s)
        if m:
            fechar()
            idioma = m.group(1)
            continue
        m = RE_TEXTO_PARA.match(s)
        if m:
            fechar()
            apoio = {"de": int(m.group(1)), "ate": int(m.group(2)), "linhas": [], "imagens": [], "pagina": pagina}
            continue
        m = RE_QUESTAO.match(s)
        if m:
            fechar()
            n = int(m.group(1))
            if n > 5:
                idioma = None
            if apoio and n > apoio["ate"]:
                apoio = None
            cur = {"n": n, "idioma": idioma, "linhas": [], "pagina": pagina, "imagens": [],
                   "apoio": apoio if apoio and apoio["de"] <= n <= apoio["ate"] else None}
            continue
        if cur:
            cur["linhas"].append(s)
        elif apoio:
            apoio["linhas"].append(s)
    fechar()
    return out


def achar_alternativas(linhas: list[str]):
    """Índices das linhas onde começam A..E (a última cadeia A<B<C<D<E completa). None se não houver."""
    pos = {L: [i for i, l in enumerate(linhas) if re.match(rf"^{L}(\s+\S|$)", l)] for L in "ABCDE"}
    for a in reversed(pos["A"]):
        cadeia, ant = [a], a
        for L in "BCDE":
            prox = next((i for i in pos[L] if i > ant), None)
            if prox is None:
                break
            cadeia.append(prox)
            ant = prox
        if len(cadeia) == 5:
            return cadeia
    return None


def texto_numerado(linhas: list[str]) -> bool:
    """O texto tem numeração de linhas sequencial ("1 Os museus...", "2 ...")? As questões a citam ("l. 4")."""
    nums = [re.match(r"^(\d{1,2})\s+\S", l) for l in linhas]
    vistos = [int(m.group(1)) for m in nums if m]
    return len(linhas) >= 6 and len(vistos) >= 0.6 * len(linhas) and vistos == sorted(vistos) and vistos[:3] == list(range(vistos[0], vistos[0] + 3))


def montar(bloco: dict) -> dict:
    linhas = bloco["linhas"]
    cadeia = achar_alternativas(linhas)
    r = {"n": bloco["n"], "idioma": bloco["idioma"], "pagina": bloco["pagina"], "imagens": list(bloco["imagens"]),
         "alts": None, "enun": "", "apoio": None, "apoio_numerado": False, "apoio_imagens": []}
    if not cadeia:
        return r
    limites = cadeia + [len(linhas)]
    alts = []
    for k, L in enumerate("ABCDE"):
        partes = linhas[limites[k]:limites[k + 1]]
        partes[0] = re.sub(rf"^{L}\s*", "", partes[0])
        alts.append(re.sub(r"\s+", " ", " ".join(p for p in partes if p)).strip())
    r["alts"] = alts
    r["enun"] = juntar(linhas[:cadeia[0]])
    if bloco["apoio"]:
        ap = bloco["apoio"]["linhas"]
        numerado = texto_numerado(ap)
        # texto com linhas numeradas: cada linha fica como no caderno, com o número (as questões remetem a "l. 4")
        r["apoio"], r["apoio_numerado"] = ("\n".join(ap) if numerado else juntar(ap)), numerado
        r["apoio_imagens"] = list(bloco["apoio"]["imagens"])
    return r


def motivo_fora(q: dict) -> str | None:
    """Por que a questão fica fora desta carga (só texto). None = entra."""
    if q["alts"] is None:
        return "alternativas não reconhecidas"
    if q["imagens"] or q["apoio_imagens"]:
        return "imagem no enunciado ou no texto de apoio"
    if any(not a or len(a) <= 1 for a in q["alts"]):
        return "alternativa em imagem"
    corpo = q["enun"] + "\n" + (q["apoio"] or "")
    m = RE_VISUAL.search(corpo)
    if m:
        return f"menciona figura ('{m.group(0).lower()}')"
    if any(LINHA_TABELA.match(l) for l in corpo.splitlines()):
        return "parece ter tabela"
    return None


def chave_texto(q: dict) -> str:
    return re.sub(r"[^0-9a-zA-ZÀ-ÿ]", "", ((q["apoio"] or "") + q["enun"] + "".join(q["alts"] or [])).lower())


def ler_caderno(md_path: pathlib.Path, gab_pdf: pathlib.Path):
    qs = [montar(b) for b in blocos_do_md(md_path.read_text(encoding="utf-8"))]
    g, erros = ler_gabarito(gab_pdf)
    for q in qs:
        q["letra"] = g.get((q["idioma"] or "pt", q["n"]))
    return qs, g, erros


# ---------------------------------------------------------------------------------------------------- principal

def main() -> int:
    args = sys.argv[1:]
    extras = []  # --conferir pode se repetir: um por caderno extra
    while "--conferir" in args:
        k = args.index("--conferir")
        extras.append(args[k + 1:k + 4])
        del args[k:k + 4]
    if len(args) != 1:
        print(__doc__)
        return 2
    pasta = pathlib.Path(args[0])
    meta = json.loads((pasta / "meta.json").read_text(encoding="utf-8"))
    ed = json.loads((RAIZ / "conteudo" / "concursos" / meta["concursoSlug"] / "02-json" / "edital.json").read_text(encoding="utf-8"))
    por_id = {d["id"]: d for d in ed["disciplinas"]}
    cfg = meta["enem"]
    gcfg = meta["fonte"]["gabarito"]
    pdfs = {"prova": pasta / "00-origem" / meta["fonte"]["prova"]["pdf"], "gabarito": pasta / "00-origem" / gcfg["pdf"]}
    erros, avisos, sha = [], [], {}
    for k, arq in pdfs.items():
        sha[k] = sha256(arq)
        esperado = meta["fonte"][k]["sha256"] if k == "prova" else gcfg["sha256"]
        if sha[k] != esperado:
            erros.append(f"sha256 de {arq.name} difere do meta.json")
    qs, g, e = ler_caderno(pasta / "01-md" / meta["fonte"]["md"], pdfs["gabarito"])
    erros += e
    definitivo = gcfg.get("situacao", "preliminar") == "definitivo"

    # faixa -> disciplina
    def disc_de(q):
        for f in cfg["faixas"]:
            if f.get("idioma") == q["idioma"] and f["de"] <= q["n"] <= f["ate"]:
                return f["disciplinaId"]
        return None

    esperadas = {(f.get("idioma"), n) for f in cfg["faixas"] for n in range(f["de"], f["ate"] + 1)}
    achadas = [(q["idioma"], q["n"]) for q in qs]
    if sorted(achadas, key=str) != sorted(esperadas, key=str):
        erros.append(f"questões achadas != esperadas: faltam {sorted(esperadas - set(achadas), key=str)}; sobram {sorted(set(achadas) - esperadas, key=str)}")
    if len(achadas) != len(set(achadas)):
        erros.append("questão repetida na extração")

    out, fora = [], []
    for q in qs:
        d = disc_de(q)
        if d is None:
            erros.append(f"Q{q['n']}: sem disciplina para a faixa")
            continue
        motivo = motivo_fora(q)
        if motivo:
            fora.append((q, d, motivo))
            continue
        pend = []
        if not definitivo:
            pend.append("gabarito_preliminar")
        pend.append("classificar_assunto")
        n_id = q["n"] + (100 if q["idioma"] == "espanhol" else 0)
        reg = {
            "id": f"Q{meta['codigoProva']:02d}{n_id:04d}",
            "schemaVersion": "3.0",
            "tipo": "MultiplaEscolha",
            "enunciado": q["enun"],
            "alternativas": q["alts"],
            "classificacao": {"disciplina": por_id[d]["nome"], "disciplinaId": d, "assunto": None},
            "concurso": meta["concurso"],
            "origem": {"tipo": "prova_real", "pdfSha256": sha["prova"], "pagina": q["pagina"], "questaoNumero": q["n"],
                       "provaSlug": meta["slug"], "caderno": meta["caderno"]["rotulo"]},
            "direitos": {"status": "pendente_juridico", "nota": f"Questão de prova real do {meta['concurso']['banca']}; não publicar sem liberação jurídica."},
            "revisao": {"status": "automatico", "por": None, "em": None},
            "gabaritoOficial": definitivo,
            "anulada": False,
            "status": "rascunho",
            "pendencias": pend,
        }
        if q["letra"]:
            reg["correta"] = "ABCDE".index(q["letra"])
        else:
            erros.append(f"Q{q['n']} ({q['idioma'] or 'pt'}): sem gabarito")
        if q["apoio"]:
            reg["textoApoio"] = q["apoio"]
        out.append(reg)

    ids = [r["id"] for r in out]
    if len(ids) != len(set(ids)):
        erros.append("ids repetidos")
    # contagem por disciplina contra o edital (só o que a prova cobre; fora = ainda não carregadas)
    por_disc = {}
    for q in qs:
        d = disc_de(q)
        por_disc[d] = por_disc.get(d, 0) + 1
    for d, n in sorted(por_disc.items(), key=str):
        if d in por_id and por_id[d]["questoes"] != n:
            erros.append(f"{d} {por_id[d]['nome']}: prova tem {n} questões, edital prevê {por_id[d]['questoes']}")

    schema = json.loads((RAIZ / "schemas" / "questao.schema.json").read_text(encoding="utf-8"))
    try:
        jsonschema.validate(out, schema)
    except jsonschema.ValidationError as exc:
        erros.append(f"schema: {exc.message} em {list(exc.absolute_path)}")

    conferencia = []
    for extra in extras:
        inicio_caderno = len(conferencia)
        md2, pdf2, rotulo = pathlib.Path(extra[0]), pathlib.Path(extra[1]), extra[2]
        qs2, _, e2 = ler_caderno(md2, pdf2)
        erros += [f"{rotulo}: {x}" for x in e2]
        base = {chave_texto(q): q for q in qs if q["alts"]}
        casadas = diverge = sem_par = 0
        usados = set()
        for q2 in qs2:
            if not q2["alts"]:
                continue
            q1 = base.get(chave_texto(q2))
            if q1 is None:
                sem_par += 1
                conferencia.append(f"- {rotulo} Q{q2['n']} ({q2['idioma'] or 'pt'}): sem questão igual no caderno-base")
                continue
            usados.add(chave_texto(q2))
            casadas += 1
            t1 = q1["alts"]["ABCDE".index(q1["letra"])] if q1["letra"] else None
            t2 = q2["alts"]["ABCDE".index(q2["letra"])] if q2["letra"] else None
            if t1 != t2:
                diverge += 1
                erros.append(f"gabarito diverge: base Q{q1['n']}={q1['letra']} ({t1!r}) x {rotulo} Q{q2['n']}={q2['letra']} ({t2!r})")
        nao_casadas_base = [q["n"] for q in qs if q["alts"] and chave_texto(q) not in usados]
        conferencia.insert(inicio_caderno, f"- {rotulo}: {casadas} questões casadas pelo texto; {diverge} com resposta diferente; "
                              f"{sem_par} sem par; no caderno-base ficaram sem par: {nao_casadas_base or 'nenhuma'}")
        if sem_par or nao_casadas_base:
            avisos.append(f"conferência com {rotulo}: {sem_par} sem par / {len(nao_casadas_base)} do caderno-base sem par (texto extraído diferente; conferir)")

    if erros:
        print("ERROS:\n - " + "\n - ".join(erros))
        return 1

    dj = pasta / "02-json"
    (dj / "questoes.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (dj / "gabarito.json").write_text(json.dumps({
        "schemaVersion": "1.0", "situacao": gcfg.get("situacao", "preliminar"),
        "fonte": {"arquivo": gcfg["pdf"], "sha256": sha["gabarito"]},
        "respostas": {(f"{n}" if i == "pt" else f"{n}-{i}"): v for (i, n), v in sorted(g.items(), key=lambda kv: (kv[0][1], kv[0][0]))}},
        ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    dist = {l: sum(1 for r in out if "ABCDE"[r["correta"]] == l) for l in "ABCDE"}
    rel = [f"# Relatório de extração — {meta['slug']}", "",
           f"- Questões no banco (só texto): {len(out)} de {len(qs)} extraídas | fora desta carga: {len(fora)}",
           f"- Distribuição do gabarito (as que entraram): " + ", ".join(f"{k}={v}" for k, v in dist.items()),
           f"- Gabarito: {gcfg.get('situacao', 'preliminar')} ({gcfg['pdf']}): 45 de Linguagens (1 a 5 com inglês e espanhol) + 45 de Humanas, conferido contra o PDF",
           f"- Redação: fora do banco (Proposta de Redação do caderno)"]
    if not definitivo:
        rel.append("- AVISO: gabarito não confirmado como DEFINITIVO; respostas e anulações podem mudar")
    rel += [f"- AVISO: {a}" for a in avisos]
    rel += ["", "## Por disciplina (extraídas / no banco)", ""]
    for d, n in sorted(por_disc.items(), key=str):
        no_banco = sum(1 for r in out if r["classificacao"]["disciplinaId"] == d)
        rel.append(f"- {d} {por_id[d]['nome']}: {n} / {no_banco}")
    rel += ["", "## Fora desta carga (precisam de figura/tabela ou têm formatação a revisar)", ""]
    for q, d, motivo in sorted(fora, key=lambda x: (x[1], x[0]["n"])):
        rel.append(f"- Q{q['n']}{' (' + q['idioma'] + ')' if q['idioma'] else ''} [{d}] p.{q['pagina']}: {motivo}")
    if conferencia:
        rel += ["", "## Conferência do gabarito com outro caderno", ""] + conferencia
    (dj / "relatorio.md").write_text("\n".join(rel) + "\n", encoding="utf-8")
    print(f"OK: {len(out)} questões no banco, {len(fora)} fora (figura/tabela) | gabarito: {dist}")
    for a in avisos:
        print("AVISO:", a)
    if extras:
        print("\n".join(conferencia))
    return 0


if __name__ == "__main__":
    sys.exit(main())
