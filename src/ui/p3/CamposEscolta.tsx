import { useEffect, useState } from 'react';
import { baixarArquivo } from '../../data/arquivos';
import type { OficioDaPendente } from '../../domain/pendente';
import { dadosDoOficio, nomeCiaEscolta, URL_PLANILHA_ESCOLTA, type CiaEscolta, type DadosEscolta, type ErrosEscolta } from '../../domain/escolta';
import { db } from '../../lib/firebase';
import { textosDoPdf } from '../../lib/textoPdf';
import { Campo } from '../Campo';

type Props = {
  valor: DadosEscolta;
  erros: ErrosEscolta;
  /** undefined = rodízio ainda carregando. */
  cia?: CiaEscolta;
  /** PDF da pendente (SEI) guardado no banco: lido sozinho. */
  arquivoId?: string;
  /** E-mail com mais de um ofício: qual vira esta demanda. */
  oficios?: readonly OficioDaPendente[];
  oficioEscolhido?: number;
  aoEscolherOficio?: (posicao: number) => void;
  aoMudar: (parte: Partial<DadosEscolta>) => void;
  aoEscolherPdf: (pdf: File) => void;
};

// Só na demanda nova da categoria Escoltas: o que a planilha "Escolta de Preso" pede e o Numerador não tem.
export function CamposEscolta({ valor, erros, cia, arquivoId, oficios, oficioEscolhido, aoEscolherOficio, aoMudar, aoEscolherPdf }: Props) {
  const [aviso, setAviso] = useState('');

  async function ler(pdf: Blob, nome: string) {
    aoEscolherPdf(new File([pdf], nome, { type: 'application/pdf' }));
    const lidos = dadosDoOficio(await textosDoPdf(pdf).catch(() => []));
    aoMudar(lidos);
    setAviso(lidos.nome ? 'Dados lidos do ofício: confira antes de salvar.' : 'Não deu para ler o ofício: preencha à mão.');
  }

  useEffect(() => {
    if (arquivoId) baixarArquivo(db, arquivoId).then((a) => ler(a.blob, a.nome), () => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arquivoId]);

  return (
    <fieldset className="cartao grupo grupo-escolta">
      <legend>Escolta</legend>
      {oficios && aoEscolherOficio && (
        <div className="opcoes oficios-escolta" role="radiogroup" aria-label="Ofício desta demanda">
          <p className="ajuda-pendentes">
            Este e-mail trouxe {oficios.length} ofícios. Escolha o desta demanda; os outros ficam na pendente para a próxima demanda (com a próxima Cia).
          </p>
          {oficios.map((o) => (
            <label key={o.posicao} className="opcao">
              <input type="radio" name="oficio" disabled={o.usado} checked={oficioEscolhido === o.posicao} onChange={() => aoEscolherOficio(o.posicao)} />
              {o.nome}
              {o.usado ? ' · já tem demanda' : ''}
            </label>
          ))}
        </div>
      )}
      <Campo rotulo="Ofício (PDF) — preenche sozinho">
        <input type="file" accept="application/pdf,.pdf" onChange={(e) => e.target.files?.[0] && void ler(e.target.files[0], e.target.files[0].name)} />
      </Campo>
      {aviso && <p className="ajuda-pendentes">{aviso}</p>}
      <div className="grade">
        <Campo rotulo="Nome do interno" erro={erros.nome} obrigatorio>
          <input value={valor.nome} onChange={(e) => aoMudar({ nome: e.target.value })} />
        </Campo>
        <Campo rotulo="Nº do ofício" erro={erros.oficio} obrigatorio>
          <input value={valor.oficio} placeholder="820/26" onChange={(e) => aoMudar({ oficio: e.target.value })} />
        </Campo>
        <Campo rotulo="Data da escolta" erro={erros.data} obrigatorio>
          <input type="date" value={valor.data} onChange={(e) => aoMudar({ data: e.target.value })} />
        </Campo>
        <Campo rotulo="Horário" erro={erros.horario} obrigatorio>
          <input value={valor.horario} placeholder="07h30" onChange={(e) => aoMudar({ horario: e.target.value })} />
        </Campo>
      </div>
      <div className="opcoes">
        <label className="opcao">
          <input type="checkbox" checked={valor.ft} onChange={(e) => aoMudar({ ft: e.target.checked })} />
          Escolta especial: vai para a Cia FT?
        </label>
      </div>
      <p className="ajuda-pendentes">
        Vai para: <strong>{cia ? nomeCiaEscolta(cia) : 'carregando o rodízio…'}</strong> {cia && (valor.ft ? '(fora do rodízio)' : '(próxima do rodízio)')}. Controle, destino, data de
        envio e responsável entram sozinhos na planilha ao salvar.{' '}
        <a href={URL_PLANILHA_ESCOLTA} target="_blank" rel="noreferrer">
          Abrir planilha
        </a>
      </p>
    </fieldset>
  );
}
