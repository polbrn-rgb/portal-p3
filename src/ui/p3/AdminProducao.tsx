import { useEffect, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import { observarInicioProducao, salvarInicioProducao } from '../../data/producaoDocs';
import { rotuloMes } from '../../domain/controle';
import { useAoVivo } from '../../lib/useAoVivo';
import { Campo } from '../Campo';
import { Mensagem } from '../Mensagem';

/**
 * Administrador → Pré-preenchimento: a partir de que mês os documentos mensais 🔗 vêm somados da produção dos
 * pelotões (Sala de Operações das Cias). Desligado: as Cias preenchem tudo à mão, sem aviso de produção.
 */
export function AdminProducao({ db }: { db: Firestore }) {
  const atual = useAoVivo<string | null>((ok, erro) => observarInicioProducao(db, ok, erro), [db], 'Não foi possível carregar a configuração.');
  const [ligado, setLigado] = useState(false);
  const [inicio, setInicio] = useState('');
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (atual.carregando) return;
    setLigado(!!atual.valor);
    setInicio(atual.valor ?? '');
  }, [atual.carregando, atual.valor]);

  async function salvar() {
    setAviso('');
    setErro('');
    if (ligado && !inicio) {
      setErro('Escolha o primeiro mês com a produção completa.');
      return;
    }
    try {
      await salvarInicioProducao(db, ligado ? inicio : null);
      setAviso(ligado ? `Ligado a partir dos dados de ${rotuloMes(inicio)}.` : 'Desligado: as Cias preenchem tudo à mão.');
    } catch {
      setErro('Não foi possível salvar. Verifique a conexão e tente de novo.');
    }
  }

  return (
    <section className="painel" aria-label="Pré-preenchimento pela produção">
      <h2>Pré-preenchimento pela produção</h2>
      <p className="ajuda-pendentes">
        Com a chave ligada, os documentos mensais com 🔗 vêm somados da produção dos pelotões (Sala de Operações das Cias) e a Cia só
        confere e envia. Ligue quando as Cias começarem a lançar a produção, escolhendo o <strong>primeiro mês completo</strong> com
        lançamentos (ex.: começaram em 15/02 → março). Os meses anteriores continuam à mão, sem cobrança de produção.
      </p>
      <p className="item-info">
        Agora: {atual.carregando ? '…' : atual.valor ? `ligado a partir dos dados de ${rotuloMes(atual.valor)}` : 'desligado'}
      </p>
      <div className="cartao formulario">
        <label className="campo-check-linha">
          <input type="checkbox" checked={ligado} onChange={(e) => setLigado(e.target.checked)} /> Pré-preencher pela produção
        </label>
        {ligado && (
          <Campo rotulo="A partir dos dados de" className="campo-mes-lista">
            <input type="month" value={inicio} onChange={(e) => setInicio(e.target.value)} />
          </Campo>
        )}
        <Mensagem tipo="erro">{erro || atual.erro}</Mensagem>
        <Mensagem tipo="aviso">{aviso}</Mensagem>
        <button className="botao destaque" type="button" onClick={salvar} disabled={atual.carregando}>
          Salvar
        </button>
      </div>
    </section>
  );
}
