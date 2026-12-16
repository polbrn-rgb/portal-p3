import { useEffect } from 'react';
import { observarDemanda } from '../../data/demandas';
import { observarPastasExistentes } from '../../data/pastasServidor';
import type { Demanda } from '../../domain/demanda';
import {
  modosDaCategoria,
  previaDoCaminho,
  RAIZ_DA_CATEGORIA,
  sugerirPedido,
  type ErrosPasta,
  type ModoPasta,
  type PastasExistentes,
  type PedidoPasta,
} from '../../domain/pastaServidor';
import { db } from '../../lib/firebase';
import { useAoVivo } from '../../lib/useAoVivo';
import { Campo } from '../Campo';

/** O que o formulário guarda: se quer a pasta, o pedido e se a pessoa já mexeu nos nomes sugeridos. */
export type EstadoPasta = { quer: boolean; pedido: PedidoPasta; editouPasta: boolean; editouSubpasta: boolean };

export function estadoPastaInicial(categoria: string, saida: string): EstadoPasta {
  return { quer: false, pedido: sugerirPedido(categoria, saida), editouPasta: false, editouSubpasta: false };
}

const ROTULO_MODO: Record<ModoPasta, string> = {
  mes: 'Só no mês',
  nova: 'Pasta nova',
  existente: 'Pasta que já existe',
};

type Props = {
  categoria: string;
  saida: string;
  dataEntrada: string;
  /** Só na edição: acompanha ao vivo o que o vigia fez. */
  demandaId?: string;
  numero?: number;
  valor: EstadoPasta;
  aoMudar: (v: EstadoPasta) => void;
  erros: ErrosPasta;
  /** Lista das pastas que já existem (sobe para o formulário validar). */
  aoCarregarExistentes: (lista: string[]) => void;
};

/** "Criar pasta no servidor" (Operações e Pedidos de Policiamento), com nomes sugeridos e editáveis. */
export function CampoPastaServidor(props: Props) {
  const { categoria, saida, dataEntrada, demandaId, numero, valor, aoMudar, erros, aoCarregarExistentes } = props;
  const raiz = RAIZ_DA_CATEGORIA[categoria];
  const ano = dataEntrada.slice(0, 4);
  const atual = useAoVivo<Demanda | null>((ok, erro) => (demandaId ? observarDemanda(db, demandaId, ok, erro) : () => undefined), [demandaId]).valor;
  const feita = atual?.pastaServidor;
  const precisaLista = !!raiz && valor.quer && valor.pedido.modo === 'existente';
  const listas = useAoVivo<PastasExistentes | null>((ok, erro) => (precisaLista ? observarPastasExistentes(db, ano, ok, erro) : () => undefined), [precisaLista, ano]);
  const existentes = (raiz && listas.valor?.[raiz]) || [];

  useEffect(() => aoCarregarExistentes(existentes), [existentes.join('\n')]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nomes acompanham o assunto até a pessoa editar.
  useEffect(() => {
    if (valor.editouPasta && valor.editouSubpasta) return;
    const s = sugerirPedido(categoria, saida);
    const modos = modosDaCategoria(categoria);
    const pedido = {
      modo: modos.includes(valor.pedido.modo) ? valor.pedido.modo : s.modo,
      pasta: valor.editouPasta || valor.pedido.modo === 'existente' ? valor.pedido.pasta : s.pasta,
      subpasta: valor.editouSubpasta ? valor.pedido.subpasta : s.subpasta,
    };
    if (pedido.modo !== valor.pedido.modo || pedido.pasta !== valor.pedido.pasta || pedido.subpasta !== valor.pedido.subpasta) {
      aoMudar({ ...valor, pedido });
    }
  }, [categoria, saida]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!raiz) return null;

  // Já pedida: mostra a situação (com erro, deixa pedir de novo logo abaixo).
  if (feita && feita.status !== 'erro') {
    return (
      <fieldset className="cartao grupo bloco-largo" aria-label="Pasta no servidor">
        <legend>Pasta no servidor</legend>
        {feita.status === 'criada' ? (
          <>
            <p>✅ Pasta criada:</p>
            <code className="caminho-pasta">{feita.caminho}</code>
            <button className="botao secundario" type="button" onClick={() => void navigator.clipboard?.writeText(feita.caminho ?? '')}>
              Copiar caminho
            </button>
          </>
        ) : (
          <p className="item-info">⏳ Aguardando o computador do servidor criar a pasta (ele precisa estar ligado com o vigia aberto).</p>
        )}
      </fieldset>
    );
  }

  const mudarPedido = (parte: Partial<PedidoPasta>, flags: Partial<EstadoPasta> = {}) =>
    aoMudar({ ...valor, ...flags, pedido: { ...valor.pedido, ...parte } });
  const p = valor.pedido;

  return (
    <fieldset className="cartao grupo bloco-largo" aria-label="Pasta no servidor">
      <legend>Pasta no servidor</legend>
      {feita?.status === 'erro' && (
        <p className="mensagem erro" role="alert">
          Não deu para criar a pasta: {feita.erro}. Confira e salve de novo para tentar outra vez.
        </p>
      )}
      <label className="opcao">
        <input type="checkbox" checked={valor.quer} onChange={(e) => aoMudar({ ...valor, quer: e.target.checked })} />
        Criar pasta no servidor
      </label>

      {valor.quer && (
        <>
          <div className="opcoes" role="radiogroup" aria-label="Onde criar">
            {modosDaCategoria(categoria).map((m) => (
              <label key={m} className="opcao">
                <input
                  type="radio"
                  name="modo-pasta"
                  checked={p.modo === m}
                  onChange={() => mudarPedido({ modo: m, pasta: m === 'existente' ? '' : sugerirPedido(categoria, saida).pasta }, { editouPasta: false })}
                />
                {ROTULO_MODO[m]}
              </label>
            ))}
          </div>

          {p.modo === 'nova' && (
            <Campo rotulo="Nome da pasta" erro={erros.pasta} obrigatorio>
              <input value={p.pasta} onChange={(e) => mudarPedido({ pasta: e.target.value }, { editouPasta: true })} />
            </Campo>
          )}
          {p.modo === 'existente' && (
            <Campo rotulo={`Pasta em ${raiz}`} erro={erros.pasta} obrigatorio>
              <input
                list="pastas-existentes"
                value={p.pasta}
                placeholder={listas.carregando ? 'Carregando…' : 'Digite para buscar'}
                onChange={(e) => mudarPedido({ pasta: e.target.value }, { editouPasta: true })}
              />
              <datalist id="pastas-existentes">
                {existentes.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
              {!listas.carregando && existentes.length === 0 && (
                <span className="dica">O servidor ainda não mandou a lista de {ano}. Confira se o vigia está aberto.</span>
              )}
            </Campo>
          )}

          <Campo rotulo="Nome da subpasta (o nº entra na frente sozinho)" erro={erros.subpasta} obrigatorio>
            <input value={p.subpasta} onChange={(e) => mudarPedido({ subpasta: e.target.value }, { editouSubpasta: true })} />
          </Campo>

          <p className="dica">
            Vai ser criada em: <code className="caminho-pasta">{previaDoCaminho({ categoria, dataEntrada, numero }, p) || '(preencha a data de entrada)'}</code>
          </p>
        </>
      )}
    </fieldset>
  );
}
