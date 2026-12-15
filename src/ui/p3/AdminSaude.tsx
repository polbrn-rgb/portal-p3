import { useEffect, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import { observarSaude } from '../../data/saude';
import { etapasLentas, medidores, nivelGeral, type Nivel, type SaudeMotor } from '../../domain/saude';
import { useAoVivo } from '../../lib/useAoVivo';
import { Mensagem } from '../Mensagem';

const RESUMO: Record<Nivel, string> = {
  ok: '🟢 Tudo dentro dos limites',
  atencao: '🟡 Atenção: algum item está perto do limite',
  critico: '🔴 Problema: veja os itens em vermelho',
  'sem-dado': '⚪ Sem dados do motor ainda',
};

/**
 * Administrador → Saúde do portal: cotas e espaço da conta Google do motor, ao vivo (atualiza a cada rodada do motor,
 * sem consultar o Google). O relógio da tela anda sozinho para o "há X min".
 */
export function AdminSaude({ db }: { db: Firestore }) {
  const atual = useAoVivo<SaudeMotor | null>((ok, erro) => observarSaude(db, ok, erro), [db], 'Não foi possível carregar a saúde do portal.');
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAgora(Date.now()), 30 * 1000);
    return () => clearInterval(id);
  }, []);

  const s = atual.valor;
  const lista = s ? medidores(s, agora) : [];
  const lentas = s ? etapasLentas(s) : [];

  return (
    <section className="painel" aria-label="Saúde do portal">
      <h2>Saúde do portal</h2>
      <p className="ajuda-pendentes">
        Cotas e espaço da conta Google que roda o motor (agenda, pastas, e-mails, planilhas). Atualiza sozinho a cada rodada do motor
        (ao salvar no portal ou a cada 10 minutos). Até 70% fica verde, até 90% amarelo e acima disso vermelho.
      </p>
      <Mensagem tipo="erro">{atual.erro}</Mensagem>
      {atual.carregando && <p className="item-info">Carregando…</p>}
      {!atual.carregando && !atual.erro && !s && (
        <p className="item-info">
          O motor ainda não enviou dados. Cole de novo o Motor.gs e o Logica.gs no Apps Script (ou deixe o GitHub publicar) e aguarde a
          próxima rodada.
        </p>
      )}
      {s && (
        <>
          <p className={`saude-resumo nivel-${nivelGeral(lista)}`} role="status">
            {RESUMO[nivelGeral(lista)]}
            {s.versao && <span> · motor versão {s.versao}</span>}
          </p>
          <ul className="saude-grade" aria-label="Medidores">
            {lista.map((m) => (
              <li key={m.id} className={`cartao saude-medidor nivel-${m.nivel}`} data-nivel={m.nivel}>
                <h3>{m.rotulo}</h3>
                <p className="saude-valor">{m.valor}</p>
                {m.pct !== null && (
                  <div className="saude-barra" role="meter" aria-label={m.rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={m.pct}>
                    <span style={{ width: `${m.pct}%` }} />
                  </div>
                )}
                {m.detalhe && <p className="saude-detalhe">{m.detalhe}</p>}
              </li>
            ))}
          </ul>
          {lentas.length > 0 && (
            <div className="cartao">
              <h3>Etapas mais lentas da última rodada</h3>
              <ol className="lista-status" aria-label="Etapas mais lentas">
                {lentas.map((e) => (
                  <li key={e.nome}>
                    {e.nome}: {(e.ms / 1000).toFixed(1).replace('.', ',')} s
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      )}
    </section>
  );
}
