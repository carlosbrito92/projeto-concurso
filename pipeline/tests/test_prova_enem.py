"""Testes do prova_enem_para_json.py com texto sintético (nenhuma questão real).
Rodar da raiz: python3 -m unittest discover -s pipeline/tests -v"""
import importlib.util
import pathlib
import unittest

_spec = importlib.util.spec_from_file_location("enem", pathlib.Path(__file__).parent.parent / "prova_enem_para_json.py")
m = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(m)

ALTS = ["A primeira alternativa.", "B segunda", "  continua a segunda.", "C terceira", "D quarta", "E quinta"]

MD = """<!-- p.2 col.E -->
Questões de 01 a 05 (opção inglês)
QUESTÃO 01
Some english text.
A estrutura do texto mostra
A um fato.
B outro fato.
C mais um.
D e outro.
E por fim.
Questões de 01 a 05 (opção espanhol)
QUESTÃO 01
Texto en español.
Esa estructura muestra
A uno.
B dos.
C tres.
D cuatro.
E cinco.
QUESTÃO 06
Primeira linha do enunciado.
A repetição enfatiza
A vínculo.
B ruptura.
C humor.
D dúvida.
E ordem.
<!-- p.18 col.U -->
PROPOSTA DE REDAÇÃO
Texto motivador que não é questão.
QUESTÃO 99
isto está na zona da redação e não conta
<!-- p.20 col.E -->
CIÊNCIAS HUMANAS E SUAS TECNOLOGIAS
Questões de 46 a 90
Texto para as Questões de 46 a 47.
1 Linha um do texto
2 linha dois
3 linha três
4 linha quatro
5 linha cinco
6 linha seis
QUESTÃO 46
Segundo o texto, o museu
A nasceu no XIX.
B é antigo.
C é novo.
D não existe.
E sempre foi privado.
<!-- IMAGEM p.21 col.E bbox=1,2,3,4 -->
QUESTÃO 47
Observe a figura a seguir.
A xx.
B yy.
C zz.
D ww.
E vv.
QUESTÃO 48
Sem apoio.
A a.
B b.
C c.
D d.
E e.
1º Dia
Capa Azul 1
"""


class Enem(unittest.TestCase):
    def setUp(self):
        self.blocos = m.blocos_do_md(MD)

    def test_blocos_idioma_redacao_e_fim(self):
        chaves = [(b["idioma"], b["n"]) for b in self.blocos]
        self.assertEqual(chaves, [("inglês", 1), ("espanhol", 1), (None, 6), (None, 46), (None, 47), (None, 48)])
        ultimo = self.blocos[-1]
        self.assertNotIn("Capa Azul 1", " ".join(ultimo["linhas"]))  # legenda da última página fica de fora

    def test_alternativas_ignoram_linha_que_comeca_com_a_do_enunciado(self):
        q = m.montar(self.blocos[2])  # "A repetição enfatiza" no enunciado não é a alternativa A
        self.assertEqual(q["alts"], ["vínculo.", "ruptura.", "humor.", "dúvida.", "ordem."])
        self.assertTrue(q["enun"].endswith("A repetição enfatiza"))

    def test_apoio_numerado_mantem_numeros_e_faixa(self):
        q46, q47, q48 = (m.montar(b) for b in self.blocos[3:6])
        self.assertTrue(q46["apoio_numerado"])
        self.assertTrue(q46["apoio"].startswith("1 Linha um do texto\n2 linha dois"))
        self.assertIsNotNone(q47["apoio"])
        self.assertIsNone(q48["apoio"])  # fora da faixa 46-47

    def test_motivos_para_ficar_fora(self):
        q46, q47, q48 = (m.montar(b) for b in self.blocos[3:6])
        self.assertIsNone(m.motivo_fora(q48))
        self.assertIn("figura", m.motivo_fora(q47))
        self.assertTrue(m.motivo_fora(m.montar({"n": 1, "idioma": None, "linhas": ["sem alternativas"], "pagina": 1, "imagens": [], "apoio": None})))
        com_img = dict(self.blocos[3], imagens=["1,2,3,4"])
        self.assertIn("imagem", m.motivo_fora(m.montar(com_img)))

    def test_palavra_figura_como_verbo_nao_exclui(self):
        b = {"n": 7, "idioma": None, "pagina": 1, "imagens": [], "apoio": None,
             "linhas": ["Esse texto figura na quarta capa e traz a imagem mítica de Eva.", "A a.", "B b.", "C c.", "D d.", "E e."]}
        self.assertIsNone(m.motivo_fora(m.montar(b)))

    def test_titulo_com_letras_espacadas_na_redacao(self):
        md = "QUESTÃO 45\nTexto.\nA a.\nB b.\nC c.\nD d.\nE e.\nP R O P O S T A DE R EDAÇ Ã O\nmotivador\nCIÊNCIAS HUMANAS E SUAS TECNOLOGIAS\nQUESTÃO 46\nx\nA a.\nB b.\nC c.\nD d.\nE e.\n"
        bl = m.blocos_do_md(md)
        self.assertEqual([b["n"] for b in bl], [45, 46])
        self.assertEqual(m.montar(bl[0])["alts"][4], "e.")


if __name__ == "__main__":
    unittest.main()
