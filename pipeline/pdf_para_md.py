#!/usr/bin/env python3
"""PDF -> Markdown fiel, com marcação de página.

Uso: python3 -I pipeline/pdf_para_md.py <pdf> <saida.md>

Regras (CLAUDE.md): não resume, não reescreve. Preserva a numeração dos itens,
marca cada página com <!-- p.N --> (N = índice da página no PDF, base 1) e
sinaliza páginas com possível tabela para revisão manual.
Limpezas (sem apagar conteúdo do edital):
- cabeçalho/rodapé de impressão (linhas que se repetem nas bordas de quase todas as páginas,
  ex.: data/hora do navegador, título do DOU, URL com "N/21") são descartados;
- URLs quebradas pelo PDF (`<https://...-` numa linha e `educacionais/enem>.` noutra, às vezes com o
  hífen da quebra perdido) são recompostas, e só com o que o próprio documento mostra: a forma
  correta de uma URL é a mais frequente no texto; nada é inventado;
- páginas com tabela são apontadas (pdfplumber acha as bordas; sem ele, uma heurística de colunas).
Tabelas continuam **sem** conversão: o texto sai linearizado e a página vai para revisão manual.
Requer `pdftotext` (poppler-utils); `pdfplumber` é opcional (melhora o aviso de tabelas).
"""
import math
import re
import subprocess
import sys
from collections import Counter

NOVO_PARAGRAFO = re.compile(
    r"^\s*("
    r"\d+(\.\d+)*\.?(\s|$)"   # 1.1.4 / 4.1.5 (número pode vir sozinho na linha)
    r"|[a-z]\)\s"                 # a) b)
    r"|[IVX]+\s*[-–.]\s"          # I - II.
    r"|ANEXO\b"
    r"|Módulo\b"
    r"|CONHECIMENTOS\b"
    r")"
)
TITULO_SECAO = re.compile(r"^(\d{1,2})\s+([A-ZÀ-Ú][A-ZÀ-Ú0-9 ,/\-–ÇÃÕ’'“”\"()]+)$")
SO_NUMERO = re.compile(r"^\s*\d{1,3}\s*$")


def pdftotext(pdf: str, layout: bool) -> list[str]:
    cmd = ["pdftotext"] + (["-layout"] if layout else []) + [pdf, "-"]
    out = subprocess.run(cmd, check=True, capture_output=True, text=True).stdout
    paginas = out.split("\f")
    if paginas and not paginas[-1].strip():
        paginas.pop()
    return paginas


def possivel_tabela(pagina_layout: str) -> bool:
    linhas = [l for l in pagina_layout.splitlines() if re.search(r"\S {3,}\S.* {3,}\S", l)]
    return len(linhas) >= 3


def tabelas_por_bordas(pdf: str) -> dict[int, list[str]] | None:
    """{página: ["5x2", ...]} para tabelas com bordas (≥ 2 linhas e ≥ 2 colunas). None se não há pdfplumber."""
    try:
        import pdfplumber
    except ImportError:
        return None
    achadas: dict[int, list[str]] = {}
    with pdfplumber.open(pdf) as doc:
        for i, pagina in enumerate(doc.pages, 1):
            for t in pagina.find_tables():
                colunas = max((len(r.cells) for r in t.rows), default=0)
                if len(t.rows) >= 2 and colunas >= 2:
                    achadas.setdefault(i, []).append(f"{len(t.rows)}x{colunas}")
    return achadas


# ---- cabeçalho / rodapé repetidos ------------------------------------------------------------

BORDA = 5  # linhas não vazias, no topo e no pé de cada página, onde se procura repetição


def _chave_repeticao(linha: str) -> str:
    return re.sub(r"\d+", "#", re.sub(r"\s+", " ", linha.strip()))


def _linhas_de_borda(linhas: list[str]) -> list[int]:
    idx = [i for i, l in enumerate(linhas) if l.strip()]
    return sorted(set(idx[:BORDA] + idx[-BORDA:]))


def remover_cabecalho_rodape(paginas: list[str]) -> tuple[list[str], list[str]]:
    """Tira das bordas as linhas que se repetem (dígitos tratados como iguais) em ≥ 60% das páginas.
    Nunca toca linha que abre item/seção (1.1, a), ANEXO...). Devolve (páginas, chaves removidas)."""
    if len(paginas) < 4:
        return paginas, []
    contagem: Counter[str] = Counter()
    for texto in paginas:
        linhas = texto.splitlines()
        chaves = set()
        for i in _linhas_de_borda(linhas):
            s = linhas[i].strip()
            k = _chave_repeticao(s)
            if k in ("#", "") or NOVO_PARAGRAFO.match(s):
                continue
            chaves.add(k)
        contagem.update(chaves)
    minimo = max(3, math.ceil(0.6 * len(paginas)))
    repetidas = {k for k, n in contagem.items() if n >= minimo}
    if not repetidas:
        return paginas, []
    limpas = []
    for texto in paginas:
        linhas = texto.splitlines()
        descartar = {i for i in _linhas_de_borda(linhas) if _chave_repeticao(linhas[i]) in repetidas
                     and not NOVO_PARAGRAFO.match(linhas[i].strip())}
        limpas.append("\n".join(l for i, l in enumerate(linhas) if i not in descartar))
    return limpas, sorted(repetidas)


# ---- URLs quebradas ---------------------------------------------------------------------------

URL_ABERTA = re.compile(r"^<https?://[^\s>]*$")              # linha que é só o começo de uma URL
FIM_DE_URL = re.compile(r"(?<![\w<])([^\s<>]*/[^\s<>]*>)")   # pedaço "educacionais/enem>" sem o "<"
URL_COMPLETA = re.compile(r"<(https?://[^\s<>]+)>")
URL_QUALQUER = re.compile(r"<(https?://[^<>]+)>")
JANELA_URL = 8  # quantas linhas, na mesma página, separam o começo e o fim de uma URL quebrada


def _so_letras(u: str) -> str:
    return re.sub(r"[-\s]", "", u)


def url_canonicas(texto: str) -> list[str]:
    """URLs sem espaço que aparecem inteiras no texto. Para cada URL "do mesmo tipo" (iguais sem hífens),
    vale a variante mais frequente; empate, a com mais hífens (o hífen da quebra de linha é o que se perde)."""
    variantes: dict[str, Counter[str]] = {}
    for u in URL_COMPLETA.findall(texto):
        variantes.setdefault(_so_letras(u), Counter())[u] += 1
    return [max(c, key=lambda u: (c[u], u.count("-"))) for c in variantes.values()]


def juntar_urls_quebradas(linhas: list[str]) -> tuple[list[str], int]:
    """Cola o começo "<https://...-" ao fim "educacionais/enem>." da mesma página (o pdftotext põe um
    antes ou depois do outro). A linha do começo some; o fim passa a ter a URL inteira. Não trata hífen:
    quem arruma é `restaurar_urls`."""
    out = list(linhas)
    juntadas = 0
    usados: set[int] = set()
    for h, l in enumerate(linhas):
        if not URL_ABERTA.match(l.strip()):
            continue
        candidatos = [j for j in range(max(0, h - JANELA_URL), min(len(linhas), h + JANELA_URL + 1))
                      if j != h and j not in usados and FIM_DE_URL.search(out[j])
                      and not URL_ABERTA.match(out[j].strip())]
        if not candidatos:
            continue
        j = min(candidatos, key=lambda j: (abs(j - h), j))  # o mais próximo; empate, o de cima
        m = FIM_DE_URL.search(out[j])
        out[j] = out[j][:m.start()] + l.strip() + m.group(1) + out[j][m.end():]
        out[h] = ""
        usados.add(j)
        juntadas += 1
    return out, juntadas


def restaurar_urls(texto: str, canonicas: list[str]) -> tuple[str, int]:
    """Troca por uma URL canônica a que a repete com hífen/espaço perdido na quebra de linha. Só o prefixo que
    bate com uma forma conhecida é corrigido; o resto da URL fica como veio."""
    chaves = sorted(((_so_letras(k), k) for k in canonicas), key=lambda x: len(x[0]))  # a mais curta primeiro: a forma longa pode ser a quebrada
    trocas = 0

    def corrigir(m: re.Match) -> str:
        nonlocal trocas
        u = m.group(1)
        ku = _so_letras(u)
        for kk, k in chaves:
            if ku.startswith(kk):
                n = 0
                pos = 0
                while n < len(kk):
                    if not re.match(r"[-\s]", u[pos]):
                        n += 1
                    pos += 1
                novo = k + u[pos:]
                if novo != u:
                    trocas += 1
                return f"<{novo}>"
        return m.group(0)

    return URL_QUALQUER.sub(corrigir, texto), trocas


def pagina_para_md(texto: str) -> str:
    linhas = [l.rstrip() for l in texto.splitlines()]
    while linhas and not linhas[-1].strip():
        linhas.pop()
    if linhas and SO_NUMERO.match(linhas[-1]):  # rodapé com nº de página
        linhas.pop()
    paragrafos: list[str] = []
    atual = ""
    for l in linhas:
        s = l.strip()
        if not s:
            if atual:
                paragrafos.append(atual)
                atual = ""
            continue
        titulo_caixa_alta = s.isupper() and len(s) < 80 and len(s) > 3
        if atual and (NOVO_PARAGRAFO.match(s) or titulo_caixa_alta or (atual.isupper() and len(atual) < 80)):
            paragrafos.append(atual)
            atual = s
        elif atual:
            atual += " " + s
        else:
            atual = s
    if atual:
        paragrafos.append(atual)
    saida = []
    for p in paragrafos:
        if p.startswith("ANEXO"):
            saida.append(f"# {p}")
        elif TITULO_SECAO.match(p):
            saida.append(f"## {p}")
        else:
            saida.append(p)
    return "\n\n".join(saida)


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    pdf, saida = sys.argv[1], sys.argv[2]
    plano = pdftotext(pdf, layout=False)
    layout = pdftotext(pdf, layout=True)
    plano, repetidas = remover_cabecalho_rodape(plano)
    partes, tabelas, vazias, urls_juntadas = [], [], [], 0
    for i, texto in enumerate(plano, 1):
        linhas, n = juntar_urls_quebradas(texto.splitlines())
        urls_juntadas += n
        corpo = pagina_para_md("\n".join(linhas))
        if not corpo.strip():
            vazias.append(i)
        partes.append(f"<!-- p.{i} -->\n\n{corpo}")
    md = "\n\n".join(partes) + "\n"
    md, urls_restauradas = restaurar_urls(md, url_canonicas(md))
    abertas = [u for u in re.findall(r"<https?://[^\s<>]*(?=\s|$)", md)]
    with open(saida, "w", encoding="utf-8") as f:
        f.write(md)

    por_bordas = tabelas_por_bordas(pdf)
    if por_bordas is None:
        tabelas = [i for i in range(1, len(plano) + 1) if i - 1 < len(layout) and possivel_tabela(layout[i - 1])]
        rotulo_tabelas = f"{tabelas or 'nenhuma'} (heurística de colunas; instale pdfplumber para achar pelas bordas)"
    else:
        extras = [i for i in range(1, len(plano) + 1)
                  if i not in por_bordas and i - 1 < len(layout) and possivel_tabela(layout[i - 1])]
        partes_t = [f"p.{i} ({', '.join(v)})" for i, v in sorted(por_bordas.items())]
        partes_t += [f"p.{i} (colunas sem borda)" for i in extras]
        rotulo_tabelas = ", ".join(partes_t) or "nenhuma"

    print(f"{len(plano)} páginas -> {saida}")
    print(f"páginas sem texto (possível imagem/escaneada): {vazias or 'nenhuma'}")
    print(f"cabeçalho/rodapé repetido descartado: {len(repetidas)} padrão(ões)" + "".join(f"\n  - {k}" for k in repetidas))
    print(f"URLs quebradas recompostas: {urls_juntadas}; hífen/espaço restaurado em {urls_restauradas}")
    if abertas:
        print(f"ATENÇÃO: URL ainda incompleta no MD (sem '>'): {abertas}")
    print(f"tabelas (texto linearizado; revisar manualmente): {rotulo_tabelas}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
