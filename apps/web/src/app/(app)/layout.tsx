import { Cabecalho } from "@/components/Cabecalho";
import { Rodape } from "@/components/Rodape";
import { CorpoPlanilha } from "@/components/Planilha";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Cabecalho />
      <CorpoPlanilha>
        <main id="conteudo" className="envoltorio secao">{children}</main>
        <Rodape />
      </CorpoPlanilha>
    </>
  );
}
