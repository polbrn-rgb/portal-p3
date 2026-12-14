// Favorito "Lançar Mapa Força": roda DENTRO do SICOORDOP (mf/insere.php, logado), com o login de quem está lá.
// Recebe o lançamento copiado no portal e, dia por dia, faz o mesmo caminho da tela: grava o mapa (inserir.php),
// grava cada local (inserir_local.php) e finaliza (mapa_inserido.php). Para no primeiro erro.
// Precisa ser autocontida (sem imports nem nada de fora): o texto dela vira o link do favorito.
export function favoritoMapaForca() {
  const d = document;
  const acao = d.forms.namedItem('frm')?.getAttribute('action') ?? '';
  const usuario = /usuario=([^&]+)/.exec(acao)?.[1];
  const caixa = d.createElement('div');
  caixa.setAttribute('role', 'dialog');
  caixa.setAttribute('aria-label', 'Lançar Mapa Força');
  caixa.style.cssText = 'position:fixed;z-index:99999;top:10px;right:10px;width:min(460px,95vw);max-height:90vh;overflow:auto;background:#fff;color:#222;border:2px solid #1d4f86;border-radius:8px;padding:12px;font:14px sans-serif;box-shadow:0 4px 16px #0006';
  caixa.innerHTML =
    '<b>🚓 Lançar Mapa Força</b><p>Cole aqui o lançamento copiado no portal (Operações → Mapa Força):</p>' +
    '<textarea aria-label="Lançamento" rows="5" style="width:100%;box-sizing:border-box"></textarea>' +
    '<p><button type="button">Lançar</button> <button type="button">Fechar</button></p><pre role="log" style="white-space:pre-wrap;margin:0"></pre>';
  d.body.appendChild(caixa);
  const [texto] = caixa.getElementsByTagName('textarea');
  const [lancar, fechar] = caixa.getElementsByTagName('button');
  const [registro] = caixa.getElementsByTagName('pre');
  const log = (t: string) => (registro.textContent += t + '\n');
  fechar.onclick = () => caixa.remove();
  if (!usuario) {
    lancar.disabled = true;
    return log('Abra o SICOORDOP em Mapa Força → Inserção (logado) e clique no favorito de novo.');
  }
  const post = async (url: string, campos: Record<string, string>) => {
    const r = await fetch(url, { method: 'POST', body: new URLSearchParams(campos), credentials: 'same-origin' });
    if (!r.ok) throw new Error(`o SICOORDOP respondeu ${r.status}`);
    return { url: r.url, texto: await r.text() };
  };
  lancar.onclick = async () => {
    let dias: { data: string; campos: Record<string, string>; locais: Record<string, string>[] }[];
    try {
      const l = JSON.parse(texto.value);
      if (l.mapaForca !== 1 || !Array.isArray(l.dias)) throw 0;
      dias = l.dias;
    } catch {
      return log('Isto não é um lançamento do portal. Copie de novo em Operações → Mapa Força.');
    }
    lancar.disabled = true;
    texto.disabled = true;
    await lancarDias(dias);
    // O resultado fica selecionado na caixa: Ctrl+C e cola no portal (Números na planilha de resultado).
    texto.disabled = false;
    texto.value = registro.textContent ?? '';
    texto.select();
  };
  const lancarDias = async (dias: { data: string; campos: Record<string, string>; locais: Record<string, string>[] }[]) => {
    for (let i = 0; i < dias.length; i++) {
      const dia = dias[i];
      const nome = dia.data.split('-').reverse().join('/');
      let id = '';
      try {
        const r = await post(`inserir.php?usuario=${usuario}`, dia.campos);
        id = /id_mapa=(\d+)/.exec(r.url + r.texto)?.[1] ?? '';
        if (!id) throw new Error('o SICOORDOP não devolveu o nº do mapa');
        for (const l of dia.locais) await post(`inserir_local.php?id_mapa=${id}&usuario=${usuario}&d1=${l.d1}&d2=${l.d2}`, { ...l, avancar: 'GRAVAR LOCAL' });
        const fim = await post(`mapa_inserido.php?id_mapa=${id}`, { finalizar: 'FINALIZAR' });
        if (!/INSERIDO COM SUCESSO/i.test(fim.texto)) throw new Error(`o mapa nº ${id} não foi confirmado: confira no SICOORDOP`);
        log(`✅ ${nome}: mapa nº ${id}`);
      } catch (e) {
        log(`❌ ${nome}: ${(e as Error).message}. Parou aqui: ${dias.length - i - 1} dia(s) seguinte(s) não foram lançados.`);
        return;
      }
      if (i === 0 && dias.length > 1 && !confirm(`Primeiro dia lançado (mapa nº ${id}). Pode conferir no SICOORDOP. Lançar os outros ${dias.length - 1} dias?`)) {
        return log('Parado a pedido: só o primeiro dia foi lançado.');
      }
    }
    log(`Pronto: ${dias.length} dia(s) lançado(s).`);
  };
}

/** Link do favorito (arrastar para a barra de favoritos). */
export const linkFavoritoMapaForca = () => `javascript:${encodeURIComponent(`(${favoritoMapaForca.toString()})()`)}`;
