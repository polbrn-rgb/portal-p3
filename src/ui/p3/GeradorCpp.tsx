import { useState } from 'react';
import { observarConfigCpp, pedirCpps, type ConfigCpp } from '../../data/cpp';
import {
  analisarPontos,
  concomitancias,
  formCppVazio,
  gerarCpps,
  MAX_CPPS,
  montarPedidoCpp,
  nomePastaCpp,
  validarCpp,
  type FormCpp,
  type PeOsv,
  type PontoBloqueio,
} from '../../domain/cpp';
import { db } from '../../lib/firebase';
import { cutucarMotor } from '../../lib/motor';
import { useAoVivo } from '../../lib/useAoVivo';
import { Campo } from '../Campo';
import { Mensagem } from '../Mensagem';

// Operações → Gerador CPP: preenche a operação, confere a prévia (sem duas viaturas no mesmo PE ao mesmo tempo)
// e o motor salva os PDFs numa pasta nova do Drive ("NOME - dd-mm-aaaa").

export function GeradorCpp() {
  const config = useAoVivo<ConfigCpp>((ok, erro) => observarConfigCpp(db, ok, erro), [], 'Não foi possível carregar os dados salvos.');
  const [f, setF] = useState<FormCpp>(formCppVazio);
  const [ver, setVer] = useState(1);
  const [tentou, setTentou] = useState(false);
  const [erro, setErro] = useState('');
  const mudar = (parte: Partial<FormCpp>) => setF((x) => ({ ...x, ...parte }));

  const erros = validarCpp(f);
  const valido = Object.keys(erros).length === 0;
  const mostrar = (k: keyof typeof erros) => (tentou ? erros[k] : undefined);
  const pontos = analisarPontos(f);
  const cpps = valido ? gerarCpps(f) : [];
  const choques = concomitancias(cpps);
  const atual = cpps.find((c) => c.numero === ver) ?? cpps[0];
  const pedido = config.valor?.pedido;
  const modelos = Object.keys(config.valor?.modelos ?? {}).sort();

  function usarModelo(nome: string) {
    const m = config.valor?.modelos[nome];
    if (m) setF({ ...formCppVazio(), ...m, data: f.data });
  }

  async function gerar() {
    setTentou(true);
    if (!valido) return setErro('Corrija os campos marcados.');
    setErro('');
    try {
      await pedirCpps(db, f, montarPedidoCpp(f, cpps));
      cutucarMotor();
    } catch {
      setErro('Não foi possível enviar. Tente de novo.');
    }
  }

  const lista = <T,>(k: 'pontosBloqueio' | 'peOsv', i: number, parte: Partial<T>) =>
    mudar({ [k]: (f[k] as T[]).map((x, j) => (j === i ? { ...x, ...parte } : x)) } as Partial<FormCpp>);
  const tirar = (k: 'pontosBloqueio' | 'peOsv', i: number) => mudar({ [k]: (f[k] as unknown[]).filter((_, j) => j !== i) } as Partial<FormCpp>);
  let primeiro = 1;

  return (
    <section className="painel gerador-cpp">
      <div className="painel-cabecalho">
        <h2>Gerador CPP</h2>
      </div>
      <p className="ajuda-pendentes">
        Cartão de Prioridade de Patrulhamento: preencha a operação, confira a prévia e gere. Duas viaturas nunca ficam no mesmo ponto de
        estacionamento (PE) ao mesmo tempo.
      </p>

      {modelos.length > 0 && (
        <Campo rotulo="Usar dados salvos de uma operação">
          <select value="" onChange={(e) => usarModelo(e.target.value)}>
            <option value="">Escolha…</option>
            {modelos.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </Campo>
      )}

      <fieldset className="cartao grupo">
        <legend>Operação</legend>
        <div className="grade">
          <Campo rotulo="Nome da operação" erro={mostrar('operacao')} obrigatorio>
            <input value={f.operacao} onChange={(e) => mudar({ operacao: e.target.value })} placeholder="OPERAÇÃO BRAVO 8 BPM/M" />
          </Campo>
          <Campo rotulo="Data" erro={mostrar('data')} obrigatorio>
            <input type="date" value={f.data} onChange={(e) => mudar({ data: e.target.value })} />
          </Campo>
          <Campo rotulo="Início às" erro={mostrar('inicio')} obrigatorio>
            <input type="time" value={f.inicio} onChange={(e) => mudar({ inicio: e.target.value })} />
          </Campo>
          <Campo rotulo="Quantidade de horas" erro={mostrar('horas')} obrigatorio>
            <input inputMode="numeric" value={f.horas} onChange={(e) => mudar({ horas: e.target.value })} />
          </Campo>
          <Campo rotulo="Local da revista" erro={mostrar('revista')} obrigatorio>
            <input value={f.localRevista} onChange={(e) => mudar({ localRevista: e.target.value })} />
          </Campo>
          <Campo rotulo="Local do encerramento">
            <input value={f.localEncerramento} onChange={(e) => mudar({ localEncerramento: e.target.value })} />
          </Campo>
        </div>
      </fieldset>

      <fieldset className="cartao grupo">
        <legend>Tempos (minutos)</legend>
        <div className="grade-postos">
          {(
            [
              ['durRevista', 'Revista'],
              ['durDeslocamento', 'Deslocamento'],
              ['durSaturacao', 'Saturação'],
              ['durPe', 'PE'],
              ['durEncerramento', 'Encerramento'],
            ] as const
          ).map(([k, rotulo]) => (
            <Campo key={k} rotulo={rotulo}>
              <input inputMode="numeric" maxLength={3} value={f[k]} onChange={(e) => mudar({ [k]: e.target.value })} />
            </Campo>
          ))}
        </div>
        <Mensagem tipo="erro">{mostrar('tempos') ?? (f.horas && f.inicio ? erros.tempos : '')}</Mensagem>
      </fieldset>

      <fieldset className="cartao grupo">
        <legend>Bloqueio</legend>
        <label className="campo-check-linha">
          <input type="checkbox" checked={f.bloqueio} onChange={(e) => mudar({ bloqueio: e.target.checked })} /> Haverá bloqueio depois do
          deslocamento
        </label>
        {f.bloqueio && (
          <>
            <Campo rotulo="Duração do bloqueio (min)">
              <input inputMode="numeric" maxLength={3} value={f.durBloqueio} onChange={(e) => mudar({ durBloqueio: e.target.value })} />
            </Campo>
            {f.pontosBloqueio.map((p, i) => {
              const n = Number(p.qtd) || 0;
              const de = primeiro;
              primeiro += n;
              return (
                <div key={i} className="grade" role="group" aria-label={`Ponto de bloqueio ${i + 1}`}>
                  <Campo rotulo={`Ponto ${i + 1}${n ? ` (CPP ${de}${n > 1 ? ` a ${de + n - 1}` : ''})` : ''}`}>
                    <input value={p.local} onChange={(e) => lista<PontoBloqueio>('pontosBloqueio', i, { local: e.target.value })} />
                  </Campo>
                  <Campo rotulo="Quantos CPPs">
                    <input inputMode="numeric" maxLength={2} value={p.qtd} onChange={(e) => lista<PontoBloqueio>('pontosBloqueio', i, { qtd: e.target.value })} />
                  </Campo>
                  {f.pontosBloqueio.length > 1 && (
                    <button className="botao secundario" type="button" onClick={() => tirar('pontosBloqueio', i)}>
                      Tirar ponto {i + 1}
                    </button>
                  )}
                </div>
              );
            })}
            <p className="ajuda-pendentes">Os CPPs que não forem para um bloqueio fazem saturação nesse horário.</p>
            <button className="botao secundario" type="button" onClick={() => mudar({ pontosBloqueio: [...f.pontosBloqueio, { local: '', qtd: '10' }] })}>
              + Ponto de bloqueio
            </button>
            <Mensagem tipo="erro">{erros.bloqueio}</Mensagem>
          </>
        )}
      </fieldset>

      <fieldset className="cartao grupo">
        <legend>Viaturas e locais</legend>
        <Campo rotulo={`Quantidade de CPPs (até ${MAX_CPPS})`} erro={mostrar('qtdCpps')} obrigatorio>
          <input inputMode="numeric" maxLength={2} value={f.qtdCpps} onChange={(e) => mudar({ qtdCpps: e.target.value })} />
        </Campo>
        <Campo rotulo="Locais de saturação (AISP), um por linha" erro={mostrar('aisps')} obrigatorio>
          <textarea rows={4} value={f.aisps} onChange={(e) => mudar({ aisps: e.target.value })} placeholder="Av. Cangaiba; R. São Florêncio; Av. Gov. Carvalho Pinto" />
        </Campo>
        <Campo rotulo="Pontos de estacionamento (PE), um por linha" erro={mostrar('pes')} obrigatorio>
          <textarea rows={4} value={f.pes} onChange={(e) => mudar({ pes: e.target.value })} placeholder="Av. Cangaiba x R. São Florêncio" />
        </Campo>
        {pontos.qtd > 0 && !erros.pes && (
          <div role="group" aria-label="Capacidade dos PEs">
            <p className="ajuda-pendentes">
              {pontos.pes} PE(s) com {f.durSaturacao} min de saturação e {f.durPe} min de PE atendem até {pontos.capacidade} viaturas sem coincidir.
            </p>
            {!pontos.cabe && (
              <>
                <Mensagem tipo="aviso">
                  Faltam pontos para {pontos.qtd} viaturas. Escolha uma opção ou acrescente {pontos.faltamPes} PE(s) na lista.
                </Mensagem>
                <label className="campo-check-linha">
                  <input type="radio" name="faltaPonto" checked={f.seFaltarPonto === 'ajustar'} onChange={() => mudar({ seFaltarPonto: 'ajustar' })} /> Aumentar
                  a saturação para {pontos.satSemChoque} min (nenhuma viatura no mesmo PE ao mesmo tempo)
                </label>
                <label className="campo-check-linha">
                  <input type="radio" name="faltaPonto" checked={f.seFaltarPonto === 'manter'} onChange={() => mudar({ seFaltarPonto: 'manter' })} /> Manter{' '}
                  {f.durSaturacao} min (algumas viaturas coincidem no PE)
                </label>
              </>
            )}
          </div>
        )}
      </fieldset>

      <fieldset className="cartao grupo">
        <legend>PE O.Sv (cumprimento de ordem)</legend>
        <p className="ajuda-pendentes">Todos os CPPs escolhidos vão ao mesmo local no mesmo horário. CPPs em branco = todos; ou, por exemplo, 1-5, 8.</p>
        {f.peOsv.map((o, i) => (
          <div key={i} className="grade" role="group" aria-label={`PE O.Sv ${i + 1}`}>
            <Campo rotulo="Início às">
              <input type="time" value={o.hora} onChange={(e) => lista<PeOsv>('peOsv', i, { hora: e.target.value })} />
            </Campo>
            <Campo rotulo="Duração (min)">
              <input inputMode="numeric" maxLength={3} value={o.dur} onChange={(e) => lista<PeOsv>('peOsv', i, { dur: e.target.value })} />
            </Campo>
            <Campo rotulo="Local">
              <input value={o.local} onChange={(e) => lista<PeOsv>('peOsv', i, { local: e.target.value })} />
            </Campo>
            <Campo rotulo="CPPs">
              <input value={o.cpps} placeholder="Todos" onChange={(e) => lista<PeOsv>('peOsv', i, { cpps: e.target.value })} />
            </Campo>
            <button className="botao secundario" type="button" onClick={() => tirar('peOsv', i)}>
              Tirar PE O.Sv {i + 1}
            </button>
          </div>
        ))}
        <Mensagem tipo="erro">{erros.peOsv}</Mensagem>
        <button className="botao secundario" type="button" onClick={() => mudar({ peOsv: [...f.peOsv, { hora: '', dur: '60', local: '', cpps: '' }] })}>
          + PE O.Sv
        </button>
      </fieldset>

      {atual && (
        <fieldset className="cartao grupo">
          <legend>Prévia</legend>
          {choques.length ? (
            <Mensagem tipo="aviso">
              {choques.length} coincidência(s) no PE, por exemplo CPP {choques[0].cpps[0]} e CPP {choques[0].cpps[1]} em {choques[0].local} às {choques[0].inicio}.
            </Mensagem>
          ) : (
            <p className="ajuda-pendentes">✅ Nenhuma viatura no mesmo PE ao mesmo tempo.</p>
          )}
          <div className="chips-cias" role="group" aria-label="CPPs">
            {cpps.map((c) => (
              <button key={c.numero} type="button" aria-pressed={c === atual} className={`chip-cia ${c === atual ? 'chip-enviado' : ''}`} onClick={() => setVer(c.numero)}>
                CPP {c.numero}
              </button>
            ))}
          </div>
          <div className="tabela-rolagem">
            <table className="tabela-cias" aria-label={`CPP ${atual.numero}`}>
              <thead>
                <tr>
                  <th>Atividade</th>
                  <th>Min</th>
                  <th>Início</th>
                  <th>Término</th>
                  <th>Local</th>
                </tr>
              </thead>
              <tbody>
                {atual.linhas.map((l, i) => (
                  <tr key={i}>
                    <td>{l.atividade}</td>
                    <td>{l.dur}</td>
                    <td>{l.inicio}</td>
                    <td>{l.fim}</td>
                    <td>{l.local}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </fieldset>
      )}

      <Mensagem tipo="erro">{erro || config.erro || (pedido?.status === 'erro' ? pedido.resultado : '')}</Mensagem>
      {pedido && (pedido.status === 'pedido' || pedido.status === 'gerando') && (
        <Mensagem tipo="aviso">⏳ Gerando "{pedido.pasta}". O motor salva os PDFs no Drive em até 10 minutos.</Mensagem>
      )}
      {pedido?.status === 'gerado' && (
        <p className="ajuda-pendentes" role="status">
          ✅ Pasta "{pedido.pastaCriada}": {pedido.resultado}{' '}
          <a className="botao secundario" href={pedido.link} target="_blank" rel="noreferrer">
            📂 Abrir pasta
          </a>
        </p>
      )}
      <div className="barra-acoes">
        <button className="botao destaque" type="button" disabled={pedido?.status === 'pedido'} onClick={gerar}>
          🚓 Gerar {cpps.length || ''} CPP(s) no Drive
        </button>
      </div>
      {valido && <p className="ajuda-pendentes">Pasta nova: "{nomePastaCpp(f)}" dentro de "Portal - Gerador de CPP".</p>}
    </section>
  );
}
