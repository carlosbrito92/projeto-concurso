"""Testes das limpezas de pdf_para_md.py (sintéticos; nenhum texto de edital real).
Rodar da raiz: python3 -m unittest discover -s pipeline/tests -v"""
import importlib.util
import pathlib
import unittest

_spec = importlib.util.spec_from_file_location("pdf_para_md", pathlib.Path(__file__).parent.parent / "pdf_para_md.py")
m = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(m)

CAB = "22/05/26, 12:44\nEDITAL Nº 64 - Imprensa Nacional"
ROD = "https://exemplo.gov.br/web/dou/-/edital-707325396\n{n}/6"


def pagina(n, corpo):
    return f"{CAB}\n{corpo}\n{ROD.format(n=n)}"


class CabecalhoRodape(unittest.TestCase):
    def test_remove_o_que_repete_e_mantem_o_corpo(self):
        nomes = ["alfa", "beta", "gama", "delta", "épsilon", "zeta"]
        pags = [pagina(i, f"1.{i} Texto único da página {i}.\nOutra linha {nomes[i - 1]}.") for i in range(1, 7)]
        limpas, chaves = m.remover_cabecalho_rodape(pags)
        self.assertEqual(len(chaves), 4)  # data, título, URL e "N/6"
        for i, t in enumerate(limpas, 1):
            self.assertNotIn("Imprensa Nacional", t)
            self.assertNotIn("exemplo.gov.br", t)
            self.assertNotIn(f"{i}/6", t)
            self.assertIn(f"Texto único da página {i}.", t)
            self.assertIn(f"Outra linha {nomes[i - 1]}.", t)

    def test_documento_curto_nao_e_tocado(self):
        pags = [pagina(i, "corpo") for i in range(1, 4)]
        limpas, chaves = m.remover_cabecalho_rodape(pags)
        self.assertEqual(limpas, pags)
        self.assertEqual(chaves, [])

    def test_item_numerado_no_topo_nunca_some(self):
        # mesmo que a "forma" (dígitos iguais) se repita, linha que abre item do edital fica
        pags = [f"1.1 Item repetido\nconteúdo {i}\nfim {i}" for i in range(1, 7)]
        limpas, _ = m.remover_cabecalho_rodape(pags)
        for t in limpas:
            self.assertIn("1.1 Item repetido", t)

    def test_repeticao_no_meio_da_pagina_fica(self):
        meio = "\n".join(f"linha {k}" for k in range(12))
        pags = [f"a{i}\nb{i}\n{meio}\nAVISO NO MEIO\n{meio}\nc{i}\nd{i}" for i in range(1, 7)]
        limpas, _ = m.remover_cabecalho_rodape(pags)
        for t in limpas:
            self.assertIn("AVISO NO MEIO", t)


class Urls(unittest.TestCase):
    def test_fim_antes_do_comeco_hifen_na_quebra(self):
        linhas = ["1.8.1 Municípios divulgados no", "endereço", "educacionais/enem>.", "", "<https://x.gov.br/a/exames-", "", "1.9 Próximo."]
        out, n = m.juntar_urls_quebradas(linhas)
        self.assertEqual(n, 1)
        self.assertIn("<https://x.gov.br/a/exames-educacionais/enem>.", out[2])
        self.assertEqual(out[4], "")

    def test_comeco_antes_do_fim(self):
        linhas = ["pelo endereço", "<https://x.gov.br/a/exames", "", "educacionais/enem/outros>.", "14.5 Outro."]
        out, n = m.juntar_urls_quebradas(linhas)
        self.assertEqual(n, 1)
        self.assertEqual(out[3], "<https://x.gov.br/a/exameseducacionais/enem/outros>.")

    def test_url_inteira_nao_e_mexida(self):
        linhas = ["veja <https://x.gov.br/a>, até o dia 10.", "<https://x.gov.br/b>"]
        out, n = m.juntar_urls_quebradas(linhas)
        self.assertEqual((out, n), (linhas, 0))

    def test_restaura_hifen_perdido_pela_forma_mais_frequente(self):
        bom = "https://x.gov.br/pt-br/areas-de-atuacao/avaliacao-e-exames-educacionais/enem"
        ruim = "https://x.gov.br/pt-br/areas-deatuacao/avaliacao-e-exameseducacionais/enem/outros-documentos"
        com_espaco = "https://x.gov.br/pt-br/areas-deatuacao/avaliacao-e-exames educacionais/enem/outros-documentos"
        txt = f"<{bom}> <{bom}> <{bom}> <{ruim}> <{com_espaco}>"
        novo, trocas = m.restaurar_urls(txt, m.url_canonicas(txt))
        self.assertEqual(trocas, 2)
        esperado = bom + "/outros-documentos"
        self.assertEqual(novo, f"<{bom}> <{bom}> <{bom}> <{esperado}> <{esperado}>")

    def test_sem_forma_conhecida_nao_inventa(self):
        txt = "<https://y.gov.br/so-uma-vez-quebr ada>"
        novo, trocas = m.restaurar_urls(txt, m.url_canonicas(txt))
        self.assertEqual((novo, trocas), (txt, 0))


if __name__ == "__main__":
    unittest.main()
