// Vigia das pastas: roda no computador do servidor (C:\ServidorP3) e cria a pasta das demandas
// que pediram ("Criar pasta no servidor" no portal). Também publica para o portal a lista
// das pastas que já existem em OPERAÇÕES e PEDIDOS DE POLICIAMENTO.
//
// Uso:
//   npm run pastas                      usa C:\ServidorP3
//   npm run pastas -- "D:\Outra pasta"  outra pasta base
//
// Precisa da chave da conta de serviço (chave-servico.json), a mesma do "npm run usuarios".
// Deixe aberto: se fechar, as pastas pedidas ficam aguardando e são criadas quando abrir de novo.
import { existsSync, readFileSync } from 'node:fs';
import { cert, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import type { PastaServidor } from '../src/domain/pastaServidor';
import { criarPastaDaDemanda, listarPastasExistentes } from './pastasDisco';

const BASE = process.argv[2] || 'C:\\ServidorP3';
const INTERVALO_LISTA_MS = 60_000;
const caminhoChave = 'chave-servico.json';

if (!existsSync(caminhoChave)) {
  console.error('Chave não encontrada: salve chave-servico.json na pasta do projeto (veja o README).');
  process.exit(1);
}
if (!existsSync(BASE)) {
  console.error(`Pasta base não encontrada: ${BASE}`);
  process.exit(1);
}

const db = getFirestore(initializeApp({ credential: cert(JSON.parse(readFileSync(caminhoChave, 'utf8'))) }));
const hora = () => new Date().toLocaleTimeString('pt-BR');

// 1) Pastas pedidas: o Firestore avisa na hora (e, ao abrir, entrega as que ficaram aguardando).
db.collection('demandas')
  .where('pastaServidor.status', '==', 'pendente')
  .onSnapshot(
    (s) => {
      for (const docu of s.docs) {
        const d = docu.data();
        const p = d.pastaServidor as PastaServidor;
        try {
          const caminho = criarPastaDaDemanda(BASE, { categoria: d.categoria, dataEntrada: d.dataEntrada, numero: d.numero }, p);
          docu.ref.update({ 'pastaServidor.status': 'criada', 'pastaServidor.caminho': caminho, 'pastaServidor.erro': FieldValue.delete() });
          console.log(`${hora()}  ✅ Demanda ${d.numero}: ${caminho}`);
          if (p.modo === 'nova') void publicarListas(); // a pasta nova já aparece na lista do portal
        } catch (e) {
          const erro = e instanceof Error ? e.message : String(e);
          docu.ref.update({ 'pastaServidor.status': 'erro', 'pastaServidor.erro': erro });
          console.error(`${hora()}  ❌ Demanda ${d.numero}: ${erro}`);
        }
      }
    },
    (e) => console.error(`${hora()}  Falha ao escutar as demandas: ${e.message}`),
  );

// 2) Lista das pastas existentes (ano atual e anterior), só grava quando muda.
const ultimas: Record<string, string> = {};
async function publicarListas() {
  const ano = new Date().getFullYear();
  for (const a of [String(ano), String(ano - 1)]) {
    const raizes = listarPastasExistentes(BASE, a);
    const json = JSON.stringify(raizes);
    if (ultimas[a] === json) continue;
    try {
      await db.doc(`pastasServidor/${a}`).set({ raizes, atualizadoEm: FieldValue.serverTimestamp() });
      ultimas[a] = json;
    } catch (e) {
      console.error(`${hora()}  Falha ao publicar a lista de ${a}: ${e instanceof Error ? e.message : e}`);
    }
  }
}
await publicarListas();
setInterval(publicarListas, INTERVALO_LISTA_MS);

console.log(`${hora()}  Vigia das pastas ligado em ${BASE}. Deixe esta janela aberta.`);
