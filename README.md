# Portal P3

Portal de demandas da P/3 (8º BPM/M): React + Vite + TypeScript, Firebase (Auth + Firestore) e Vercel.

## Pré-requisitos (uma vez só)

- Node.js 22 ou mais novo
- Java 21 (JDK), para os emuladores do Firebase. No Windows: `winget install EclipseAdoptium.Temurin.21.JDK`

## Primeira vez

```bash
npm install
npx playwright install chromium
```

O `npm install` cria o `package-lock.json`. Ele deve ir para o GitHub junto com o resto, porque o CI usa ele.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Abre o portal em http://localhost:5173 ligado ao Firebase real |
| `npm run emuladores` + `npm run dev:emulador` | Portal ligado aos emuladores (dados de teste, nada vai para o banco real) |
| `npm run pastas` | Vigia que cria as pastas das demandas no servidor local (veja "Pasta no servidor") |
| `npm test` | Testes de regra de negócio |
| `npm run test:regras` | Testes das regras de segurança, no emulador |
| `npm run test:e2e` | Testes de ponta a ponta em tela de celular e de computador |
| `npm run test:tudo` | Tudo acima, em sequência |

## Contas e perfis (Fase 1)

São 10 contas: P/3 (`8bpmmp3@gmail.com`), uma por Cia (`8bpmmp3+1cia@gmail.com` … `8bpmmp3+ft@gmail.com`), Sala de Operações (`8bpmmp3+sala@gmail.com`) e CFP (`8bpmmp3+cfp@gmail.com`).
Na tela de login a pessoa só escolhe a unidade e digita a senha. O link de "Esqueci a senha" sempre chega na caixa da P/3.

1. Firebase → Configurações do projeto → **Contas de serviço** → **Gerar nova chave privada**.
2. Salve o arquivo baixado na pasta do projeto com o nome `chave-servico.json` (ele não vai para o GitHub).
3. `npm run usuarios`: cria as contas que faltam, grava o perfil de cada uma e salva as senhas novas em `senhas-iniciais.txt`.
4. Entregue as senhas e **apague** o `senhas-iniciais.txt`.

Trocar a senha de uma Cia: `npm run usuarios -- --nova-senha 1cia`. A Cia é desconectada dos aparelhos.

Publicar as regras de segurança no banco real (depois de `npx firebase login` com a conta 8bpmmp3@gmail.com):
`npm run deploy:regras`.

## Dia de entrar no ar: numeração

Pela aba **🔒 Administrador** (senha própria): em **Numeração**, escolha "Geral" e informe o último número usado no
numerador antigo (2150 → a próxima será a 2151). Pelo terminal também funciona: `npm run contador -- 2150`.

**A partir de 01/01/2027** cada tipo de saída tem a sua sequência, que volta para 001 todo ano sozinha:
`OFÍCIO 8BPMM-001/03/27` (03 = nº da seção, fixo; 27 = ano da data de entrada da demanda). O nº interno continua
único (é o id da demanda) e aparece pequeno na tela de "Demanda registrada". O nº do documento é dado no cadastro e
não muda se a demanda for editada. Vai para as listas, para as Cias e para a coluna "Nº Documento" do backup.

## Numerador das Cias e da Força Tática

Cada Cia/FT tem a aba **Numerador** no menu. É independente: **não distribui** para ninguém, só numera o que a
própria página faz e, se tiver prazo, coloca o evento na **Agenda** da Cia (laranja; fica verde com ✔ ao concluir).

Número no mesmo formato da P/3, com a seção da Cia: `OFÍCIO 8BPMM-001/103/27` (1ª Cia = 103, 2ª = 203 … 6ª = 603,
Força Tática = 703). A sequência é por Cia e por tipo de saída e volta para 001 todo ano (ano da data de entrada).
Contadores em `contadoresCia/{cia}_{ano}_{TIPO}`; demandas em `demandasCia`. Uma Cia não vê o numerador da outra.

- **Ordem Verbal**: com a origem "Ordem Verbal", o campo "Nº da origem" vira **Quem deu a ordem** (obrigatório, até 120
  caracteres; o banco também confere ao criar). Aparece na lista ("Ordem verbal de …"), entra na busca e na descrição
  do evento da Agenda. Demandas antigas sem o campo continuam podendo ser concluídas; ao editar, o campo é pedido.
- **Enviar também para o CGP** (só na demanda nova): marque a caixa, escolha o período (o último dia acompanha o prazo)
  e, se quiser, a ordem de serviço. Ao gerar o número, a missão já vai para o CGP. Se o envio ao CGP falhar, o número
  continua valendo e dá para enviar depois, abrindo a demanda.

### Backup da Cia/FT

Na aba **Numerador** de cada Cia/FT, **⬇️ Baixar backup (Excel)** baixa no computador da Cia um arquivo
`Backup <Cia> <data>.xlsx` com o numerador inteiro (aba Numerador) e toda a produção dos pelotões (abas Produção -
Lançamentos, Por dia e Flagrantes). Cada Cia só baixa o que é dela (as regras do banco conferem). Lê o banco uma vez
(~1 leitura por demanda já aberta na tela + 1 por pelotão por dia lançado). Montagem em `src/domain/backupCia.ts`.

## CGP e Sala de Operações das Cias/FT

Cada Cia/FT tem as abas **CGP** e **Sala de Operações** (esta ainda em construção). A Cia administra o CGP, e uma
Cia não vê o CGP da outra.

**Acesso do CGP**: na aba Administrador → Acessos, cadastre o RE com o acesso **CGP de Cia / FT** e escolha a Cia.
Quem entra com esse RE vê **só a página do CGP daquela Cia**: missões e recados (só leitura) e a importação de fotos.
Não envia nem exclui missões (isso é da Cia). Depois de atualizar, cole de novo o **Motor.gs e o Logica.gs** no Apps
Script (o perfil do CGP é gravado na conta pelo motor).

- **Enviar para o CGP**: botão na demanda que a P/3 mandou para a Cia e na demanda do Numerador da Cia (no Numerador
  também dá para enviar já ao criar a demanda). Pede o
  período (de/até, no calendário) e mostra quantos dias são. A mesma demanda só vai uma vez: depois de enviada,
  aparece "✅ Já enviada para o CGP" no lugar do botão (e "✅ CGP" na lista). Para mudar, exclua na aba CGP.
- **CGP → Missões**: o que foi enviado, por dia e as próximas, com **Excluir do CGP**.
- **Ordem de serviço da missão**: a Cia anexa ao enviar para o CGP (opcional) ou depois, na própria missão
  (**📎 Anexar ordem de serviço**, **Trocar ordem**, **Tirar ordem**). Pode ser **PDF de até 10 MB** ou **link do Google
  Drive** (PDF maior, ou que já está no Drive; o arquivo precisa estar compartilhado com quem vai abrir). O CGP vê
  **📄 Abrir ordem de serviço** / **⬇️ Baixar** (ou **🔗 Abrir** no link), mas não troca nem tira. Só a Cia dona e o CGP
  dela abrem (nem a P/3, nem outra Cia). O PDF fica no banco só enquanto serve: sai do sistema **1 dia depois do último
  dia da missão** (o motor apaga na primeira rodada do dia seguinte), e excluir a missão do CGP tira a ordem junto. Com ~140 ordens por ciclo
  de ~1 MB, ocupa no máximo uns 190 MB (no banco o PDF fica 1/3 maior) dos 1 GB do plano gratuito, e o espaço volta a cada limpeza. O prazo fica em
  `src/domain/cgp.ts` e no `apps-script/Logica.gs` (o teste confere que são iguais).
- **CGP → Importação de fotos**: sem limite de quantidade; descrição (Operação, Intensificação…), local e
  observação (equipe, local, viatura) obrigatórios; grava quem importou (login) e a data. Baixar e apagar.
- **CGP → Recados**: a Cia escreve para o CGP; os recados aparecem no alto da página do CGP.

- **Encaminhar à P/3** (só a Cia, não o acesso do CGP): em cada foto, ou "Encaminhar as N fotos à P/3" para as que
  ainda não foram. Vai uma cópia: a Cia e o CGP podem apagar a deles sem tirar da P/3. A mesma foto vai uma vez só
  ("✅ Encaminhada à P/3").
- **P/3 → Fotos das Cias** (menu, com o número de fotos esperando): filtro por Cia, baixar uma, baixar todas em .zip
  (uma pasta por Cia) e, depois de baixar, apagar as baixadas do sistema. Só a P/3 baixa e apaga.

### Fotos: 15 dias no sistema

As fotos do **CGP**, do **TDS (CFP)** e as **encaminhadas à P/3** ficam 15 dias no sistema e depois o motor apaga
sozinho (confere de hora em hora). Para as do CGP e do TDS o prazo conta da importação; para as encaminhadas, do
encaminhamento. Cada foto mostra "Sai do sistema em dd/mm/aaaa". As fotos que já estavam no sistema em 22/11/2026
contam os 15 dias a partir dessa data (saem a partir de 07/12/2026). O prazo fica em `src/domain/fotos.ts` e no
`apps-script/Logica.gs` (o teste confere que são iguais). Quem precisa apagar antes continua com o botão **Apagar**.

Banco: `cgpMissoes`, `ordensCgp` (+ `ordensCgp/{id}/partes`), `recadosCgp`, `fotosCgp` + `fotosCgpDados`, `fotosEncaminhadas` + `fotosEncaminhadasDados`.

## Gerador CPP (Operações)

**Operações → Gerador CPP** (só a P/3) monta o Cartão de Prioridade de Patrulhamento de cada viatura: Revista →
Deslocamento → (Bloqueio) → Saturação e PE alternados → Encerramento. Regra: **duas viaturas nunca no mesmo PE ao
mesmo tempo** (no patrulhamento pode). As viaturas vão em ondas: com N PEs param N juntas, e a onda seguinte para
quando a anterior sai. Com 40/20 cabem 3 ondas (8 PEs = 24 viaturas). Se faltarem pontos, a tela mostra as opções
(aumentar a saturação, manter e aceitar a coincidência, ou quantos PEs acrescentar).

- **Bloqueio**: cada ponto recebe quantos CPPs o usuário escolher (em ordem); os que sobram patrulham nesse horário.
- **PE O.Sv**: um ou mais, para todos ou alguns CPPs (ex.: `1-5, 8`), no mesmo local e horário (é ordem: não conta
  como coincidência). Não desalinha as ondas dos outros CPPs.
- **Prévia** de cada CPP antes de gerar. **Gerar** pede ao motor: ele cria a pasta `NOME - dd-mm-aaaa` dentro de
  "Portal - Gerador de CPP" no Drive (`CONFIG_P3.PASTA_CPP`; se já existir, `(2)`), com um PDF por CPP e um com todos.
- Os locais e horários ficam salvos por operação (**Usar dados salvos de uma operação**).

Regra em `src/domain/cpp.ts` (testes em `tests/unit/cpp.test.ts`); motor em `apps-script/Cpp.gs`; banco em
`config/geradorCpp`. Depois de atualizar, cole de novo o **Motor.gs e o Cpp.gs** no Apps Script (ou deixe o GitHub publicar).

## Acesso à Sala de Operações de cada Cia/FT

O policial da Sala de Operações da Cia entra como os outros: **RE e a senha dele**. Quem libera é o Administrador:
**🔒 Administrador → Acessos**, cadastre o RE com o acesso **Sala de Operações de Cia / FT** e escolha a Cia (ele recebe o
link para criar a senha no e-mail funcional). Quem entra com esse RE vê **só a Sala de Operações daquela Cia** (lançar a
produção dos pelotões e o resumo do mês): não vê numerador, encaminhamentos, CGP nem as outras Cias. No lançamento fica
"Lançado por" com o nome e o RE de quem lançou. Bloquear, reenviar link e excluir funcionam como nos outros acessos.

Por trás: o motor grava na conta o perfil `salaCia` + a Cia. Depois de atualizar, publique as regras
(`npm run deploy:regras`) e cole de novo o **Motor.gs e o Logica.gs** no Apps Script.

## Produção diária dos pelotões (Sala de Operações das Cias)

Na aba **Sala de Operações** de cada Cia/FT, cada pelotão lança no fim do turno o que produziu, e o resultado da BCS
entra no do pelotão.

- **Pelotões** (os mesmos do RAC), em turnos de 12x36:
  - Pel A e Pel C trabalham de dia; Pel B e Pel D, de noite.
  - Na Força Tática, Pel A e Pel B trabalham de dia, em dias alternados (lá não tem turno da noite): os turnos sem
    lançamento cobram um lançamento por dia.
  - A Ronda Escolar e a RPM entram no resultado do pelotão (não têm lançamento à parte).
  - O turno da noite usa a data em que começou.
- **Itens** (26): abordagens, prisões, apreensões (drogas por tipo em kg: maconha, cocaína, crack e outras, com o
  total calculado; veículos recuperados (L01); carros e motos apreendidos pela delegacia), trânsito (AIT, AI e carros,
  motos e ciclomotores removidos ao pátio), atendimentos e registros. Os códigos são os mesmos do RAC. O que fica em
  branco conta como zero.
- **Flagrantes de delito**: preencher só em caso de flagrante, com o nº do talão, o nº do BOPC (pode ser completado
  depois) e o dia da ocorrência, para a P/3 colher os dados oficiais do QMO.
- **Conferências** aparecem na hora, mas não impedem salvar. Exemplos: houve presos e nenhuma ocorrência com prisão;
  mais ocorrências com prisão do que presos.
- **Um lançamento por pelotão por dia**. Ao abrir de novo, ele é corrigido. Ficam gravados quem lançou primeiro e quem
  corrigiu por último.
- **Resumo do mês** (na Cia): turnos sem lançamento, totais por pelotão, lançamentos e flagrantes, e a planilha da Cia.
  Os turnos sem lançamento contam a partir do primeiro lançamento de cada Cia.
- **P/3 → Operações → Produtividade**: totais do mês por Cia e do 8º BPM/M, turnos sem lançamento e a planilha do
  Batalhão, com as abas Lançamentos, Por dia, Totais do mês e Flagrantes.

Banco: coleção `producao`, um documento por pelotão por dia (`{cia}_{AAAA-MM-DD}_{pelotão}`). É a base para montar
as outras planilhas e as rotinas de atualização.

## Aba Administrador

Conta própria `8bpmmp3+admin@gmail.com` (criada pelo `npm run usuarios`; trocar a senha: `npm run usuarios -- --nova-senha admin`).
A senha é pedida dentro da aba, a P/3 continua logada, e o Administrador sai ao trocar de aba. As regras do banco só
deixam essa conta **mudar contador** (a P/3 só avança de 1 em 1 ao cadastrar) e **zerar**.

- **Numeração**: mostra os contadores e define o último número usado de qualquer um (geral ou de um tipo no ano).
  Voltar para um número menor pede confirmação.
- Sub-abas: **Numeração**, **Listas do numerador**, **Destinatários** (opções de um toque do "Ao"), **E-mails cadastrados** (endereços para escolher no Para e no Cc) e **Zerar portal** (trocar de sub-aba não pede a senha de novo).
- **Listas do numerador**: as opções do cadastro de demanda (tipo de saída, categoria, responsável, origem e meio de
  saída), em `config/listas`. Incluir, **retirar** (sai só das demandas novas; as antigas continuam com o item e dá para
  **reativar**) e mudar a ordem (↑ ↓). Itens com 🔒 são usados pelo sistema e não saem (ex.: Operações Policiais,
  ORDEM DE SERVIÇO, SEI). Sem nada gravado, valem as listas de `src/domain/listas.ts`.
- **Zerar portal** (digite ZERAR): etapa 1 apaga os lançamentos e marca as demandas como excluídas, para o motor apagar
  os eventos nas agendas e mandar as pastas do CFP para a lixeira; quando o contador "faltam X" chega a zero, a etapa 2
  apaga as demandas e define o número inicial. Ficam efetivo, contas, configurações e agenda do CFP. O que já foi
  gravado em planilhas do Drive e os relatórios em Word não são desfeitos.
- **Saúde do portal**: medidores ao vivo da conta Google do motor: última rodada (motor parado?), tempo dos gatilhos
  no dia (cota de ~90 min), duração da última rodada (limite de 6 min) e etapas mais lentas, pedidos do portal na hora
  (limite de 120), e-mails que ainda dá para enviar no dia, espaço do Drive (lido 1 vez por hora) e erros da última
  rodada. Verde até 70%, amarelo até 90%, vermelho acima. O motor grava `saude/motor` no fim de cada rodada (1 gravação;
  só o Administrador lê). Depois de atualizar, cole de novo o **Motor.gs e o Logica.gs** no Apps Script.

## Pasta no servidor (C:\ServidorP3)

Em **Operações Policiais** e **Pedidos de Policiamento**, o formulário da demanda tem **"Criar pasta no servidor"** (opcional).
O portal só grava o pedido; quem cria a pasta é o **vigia**, um programa aberto no computador do servidor. Nada vai para a nuvem.

| Escolha | Caminho criado |
|---|---|
| Pasta nova (Operações / Pedidos) | `{ano}\{OPERAÇÕES ou PEDIDOS DE POLICIAMENTO}\{NOME}\{mês}\{nº} - {subpasta}` |
| Pasta que já existe (lista vinda do servidor) | igual, usando a pasta escolhida |
| Só no mês (Pedidos) | `{ano}\PEDIDOS DE POLICIAMENTO\{mês}\{nº} - {subpasta}` |

- Ano e mês saem da **data de entrada**: na virada do ano a pasta `2027` é criada sozinha.
- A pasta do mês que já existe é reaproveitada pelo número (`1-JANEIRO`, `10 - OUTUBRO`, `11- NOVEMBRO`…); se não existir, é criada como `12 - DEZEMBRO`.
- Os nomes vêm sugeridos do campo "Demanda" e podem ser editados. O nº entra sozinho na frente da subpasta.
- O vigia **só cria**: nunca apaga, move ou renomeia.

**Instalar no computador do servidor (uma vez só):** Node.js 22, a pasta do projeto com `npm install` e o `chave-servico.json` (o mesmo do `npm run usuarios`; não vai para o GitHub). Depois:

```bash
npm run pastas
```

Deixe a janela aberta. Para outra pasta base: `npm run pastas -- "D:\Outra pasta"`.
Para abrir junto com o Windows: Agendador de Tarefas → Criar tarefa → "Ao fazer logon" → programa `cmd`, argumentos `/k cd /d C:\caminho\do\portal-p3 && npm run pastas`.
Com o vigia fechado, os pedidos ficam "aguardando" e são criados quando ele abrir. A cada minuto ele manda ao portal a lista das pastas que já existem.

## Agenda e pasta CFP (Apps Script)

Os eventos de Prazo CPA/Cia e a pasta + agenda do CFP + aba Operações são criados por um Apps Script
na conta da P/3, a cada 10 minutos. Instalação em `apps-script/LEIAME.md`.

O motor também roda na hora quando o portal salva algo; várias gravações seguidas viram uma rodada só. A agenda do
CFP e a aba Operações são relidas a cada ~20 minutos (ou na hora, quando o portal pede ou uma demanda mexeu nelas).
Uma vez por dia ele tira da tela das Cias os encaminhamentos cuja demanda foi apagada ou excluída. O **diagnostico**
mostra quantos minutos o motor usou no dia (a conta Gmail tem cota diária).

**Depois de atualizar este repositório, cole de novo o `Motor.gs` e o `Logica.gs` no Apps Script** (os dois têm a
mesma versão; o diagnóstico avisa se só um foi colado) e faça **Implantar → Gerenciar implantações → Nova versão**.

O site carrega as telas sob demanda: cada perfil baixa só o código dele, e as telas pesadas da P/3 só ao abrir.

A página do **CFP** mostra o que está na agenda do CFP (o mesmo script copia a agenda para o portal), não o
histórico das demandas.

## Abas da P/3

- **Demandas Pendentes**: o que chegou e ainda não tem número. Os e-mails encaminhados pela caixa funcional
  (`8bpmmp3@policiamilitar.sp.gov.br`) para o Gmail da P/3 entram sozinhos (Apps Script). SEI (texto colado) e
  Ordem Verbal são lançados pelos botões **+ SEI** e **+ Ordem Verbal**. **Dar destino** abre a demanda nova já
  preenchida; ao salvar, ela ganha número e sai das pendentes.
- **Numerador**: as demandas com número (abertas e concluídas).
- **Ordem Verbal no Numerador** (igual ao das Cias): com a origem "Ordem Verbal", o campo "Nº da origem" vira **Quem
  deu a ordem** (obrigatório). Aparece na lista ("Ordem verbal de …") e entra na busca. A pendente de Ordem Verbal já
  leva o nome para esse campo ao dar destino. Na aba Operações do CFP, vai na coluna do nº da origem.
- **Formatação do texto do e-mail** (Responder, Encaminhar, Novo e-mail e o atalho do EAP): acima do campo
  **Texto** ficam os botões de **negrito**, *itálico*, sublinhado e 6 cores básicas (funcionam por toque no celular).
  Selecione o trecho e toque no botão (sem selecionar, vale para o que for digitado a seguir). Colar traz só texto
  simples. Sem formatação o texto continua puro; com formatação ele guarda só essas marcas
  (`src/domain/textoRico.ts` filtra tudo). Os modelos do Administrador seguem em texto puro.
- **Escoltas no Numerador**: na demanda nova com a categoria **Escoltas** aparece o campo **Escolta** (planilha
  "Escolta de Preso"): nome do interno, nº do ofício, data e horário. Escolhendo o **PDF do ofício** (ou vindo de uma
  pendente SEI com o PDF), o portal lê sozinho o(s) adolescente(s), o nº, a data e a hora (confira antes de salvar).
  A Cia segue o **rodízio** 1ª, 2ª, 3ª, 4ª e 6ª Cia PM (guardado em `config/escolta`); **Escolta especial: vai para
  a Cia FT?** manda para a FT sem mexer na vez das Cias. A Cia entra sozinha nos destinos. Ao salvar, o motor
  (`apps-script/Escolta.gs`) grava a linha na primeira linha livre da planilha (controle, assunto, nome, ofício, data,
  horário, destino, data de envio e "responsável - nº"). O botão **🚓 E-mail de Escolta** monta a mensagem
  ("Do Ch Seç P/3", "Ao Sr. Cmt Xª Cia.", "Assunto: Solicitação de Escolta.", "Anexo: Ofício nº.") com o ofício
  anexo: vai **só o PDF do ofício desta demanda** (e-mail com vários ofícios não leva os outros; trocar o ofício troca o
  anexo). Só se o PDF não puder ser lido o e-mail que chegou é encaminhado com os anexos dele. Planilha de outro ano: troque
  `PLANILHA_ESCOLTA` no `Motor.gs`.
- **Excluir demanda**: lixeira 🗑️ ao lado de cada demanda do Numerador, com confirmação. Some do Numerador, das
  Cias e do Checklist Operações; o motor apaga os eventos dela nas agendas (inclusive a do CFP) e manda a pasta do CFP
  para a lixeira do Drive (recuperável por 30 dias). O número não é
  reaproveitado e aparece como "Excluída" no backup.
- **Menu da P/3**: no computador fica fixo na lateral esquerda; no celular é o botão ☰ no canto superior esquerdo,
  que abre a gaveta com as seções (fecha ao escolher, ao tocar fora ou no Esc).
- **Painel**: prazos no topo e, descendo, o **Painel estatístico** (o Dashboard do numerador antigo): total, entraram no
  mês, em aberto, vencem hoje, atrasadas e gráficos por status, mês, responsável, categoria, dia da semana e tipo de saída
  (filtro por ano; lê as demandas do ano uma vez e guarda 10 minutos no aparelho).
- **Campos obrigatórios (todas as páginas)**: têm \* vermelho. Se faltar algum ao salvar/enviar, a página rola até o
  primeiro que falta, põe o cursor nele e o deixa em vermelho com o aviso (`src/ui/Campo.tsx` e `src/lib/levarAoErro.ts`).
- **Checklist Operações / Solicitação de efetivo**: depois de enviada, **✏️ Editar solicitação** (prazo, dados, Cias e
  quantidades) e **⬇️ Baixar efetivo (Excel)** com o que as Cias mandaram (abas Efetivo e Resumo).
- **Demanda enviada não espera a Cia**: a P/3 não aguarda resposta nem aceita nada; a Cia vê a demanda só para cumprir
  até o prazo. Ela sai da tela da Cia um dia depois do prazo (sem prazo: no dia seguinte à finalização pela P/3).
  Nada some do Numerador.
- **Aperfeiçoamento → EAP**: a P/3 abre o EAP (mês do EAD e do presencial, período EAD, 3 turmas de Cb/Sd e 2 de
  Subten/Sgt, prazo e vagas por Cia). O motor faz uma cópia zerada da planilha modelo na pasta do EAP, escreve o
  cabeçalho (linhas 4 a 6, títulos e apresentações) e deixa cada turma com as linhas das vagas da Cia. Cada Cia indica o
  efetivo pelo portal (RE puxa graduação, nome completo, e-mail e celular do banco) ou marca "Sem efetivo pendente de
  EAP"; o motor grava na aba da Cia com "Validado por" em H3. A P/3 acompanha, gera o compilado e encerra.
- **Operações → RAC**: a P/3 abre o RAC do **mês de referência** (o de setembro é feito em outubro) com o prazo das
  Cias, muda o prazo, encerra/reabre e acompanha quem enviou. Na página da Cia/FT, aba **RAC**: as mesmas tabelas da
  apresentação, na mesma ordem (comparativo anual, com inconsistências, trimestral, produtividade mensal por pelotão e
  os comparativos de produtividade mensal e anual); cada número é digitado uma vez só. **Real, TOTAL e Var %
  são calculados** (Var % com base zero mostra "—"); mês anterior/trimestral/ano anterior vêm dos RAC já enviados.
  Erro (vazio, inválido, inconsistência maior que o total) impede o envio; aviso (coluna copiada, número diferente do
  RAC já enviado) pede justificativa. Regras em `src/domain/rac.ts`.
  **Prints (7 por Cia)**: 4 painéis "Indicadores Criminais" + 2 mapas de veículo + Painel de Roubos, enviados na
  própria tela (reduzidos no aparelho, ficam em `racPrints`/`racPrintsDados`) e obrigatórios para enviar. Entram **só como
  imagem** nos slides: os números são sempre digitados (a leitura automática dos prints foi retirada por não ser confiável).
- **RAC — apresentação**: a Cia (na tela do RAC) e a P/3 (Operações → RAC, em cada unidade) têm **👁️ Pré-visualizar**
  (os slides na tela) e **⬇️ Baixar apresentação (.pptx)**, gerada no aparelho a partir do modelo da P/3
  (`public/rac/modelo-rac.pptx`, o "Modelo RAC - MES26"): título, tabelas com as cores de Var %, prints encaixados sem
  deformar ("Print não enviado" quando falta). A FT sai com capa e os 4 slides de produtividade. **Excluir**: a P/3
  exclui o RAC de uma unidade (🗑️ na linha) ou do mês inteiro, com confirmação; números e prints saem do banco.
- **RAC — Batalhão e RAC GERAL** (Operações → RAC, em cada mês): o Batalhão é a **soma** dos RAC enviados (crimes das 6
  Cias; produtividade das Cias + FT) — no formato do RAC BTL oficial (sem inconsistências, 4 painéis, Produtividade RPM).
  A P/3 envia os 4 painéis do Batalhão (só imagem) e digita a **Produtividade RPM** (mês
  anterior vem do RAC do Batalhão anterior; TOTAL GERAL em branco = TOTAL anterior + mês). **⬇️ Compilar RAC GERAL**
  gera um .pptx só: 1ª a 6ª Cia, FT (as que enviaram) e o Batalhão; avisa quem ainda não enviou.
- **RAC — fechar o mês** (Operações → RAC → Batalhão e RAC GERAL): **📦 Fechar mês e arquivar no Drive** encerra o mês,
  gera o RAC GERAL e manda em partes para `racArquivo/{mês}`; o motor cria o .pptx na pasta de arquivo
  (`PASTA_RAC_ARQUIVO`), grava o link no mês (✅ com o link, ⏳ enquanto espera, ❌ com o motivo) e apaga do banco o
  arquivo e os prints do mês. Os números ficam como histórico (mês anterior, trimestral e ano anterior dos próximos RAC).
- **Agenda** (abaixo de Aperfeiçoamento): agenda da P/3 dentro do portal, com visões **Dia**, **Semana** e **Mês**
  (‹ › andam um dia/semana/mês; **Hoje** volta; a visão escolhida fica lembrada no aparelho). **+ Novo evento**: título,
  dia inteiro (pode ter vários dias) ou com horário, repetição (todo dia/semana/mês/ano, com "até" opcional), local,
  descrição, cor e o **nº da demanda do Numerador** (opcional; liga o evento à demanda). No Mês, clicar num dia o
  seleciona (no celular os eventos do dia aparecem embaixo da grade) e o duplo clique cria evento de dia inteiro; no
  Dia/Semana cada dia é uma lista: primeiro o que não tem horário (prazos do Numerador e dia inteiro), depois os eventos
  por ordem de horário (das … até …); o **+** do dia cria evento com horário nele. Excluir pede confirmação (evento que se repete: "só este
  dia" ou "toda a série"). Fica gravado quem lançou/alterou (login individual). Eventos em `agenda` (só a P/3).
  **Integração com o Numerador** (só leitura, muda-se pela demanda): **Prazo CPA**, **Prazo Cia** e **Início/Término
  Btl** das demandas aparecem sozinhos, com link para abrir a demanda (concluída aparece riscada; excluída some). Na
  tela da demanda, o quadro **📅 Agenda** mostra os eventos ligados a ela e **+ Agendar evento** abre a agenda com o
  evento já ligado. A camada **Agenda do CFP** (desligada no início) mostra a cópia da agenda do CFP. Os botões
  **Mostrar** ligam/desligam cada camada. A agenda do Google (prazos e CFP, pelo motor) continua funcionando igual.
- **CFP**: as mesmas missões que o CFP vê na página dele (da agenda do CFP) e o botão **Recado para o CFP**: o texto
  aparece no alto da página do CFP como **Recado do Cmt do P3** (ficam os 10 mais novos; a P/3 pode apagar).
- **CFP → TDS** (fotos de instrução durante o serviço): na página do CFP, aba **TDS**, cada CFP digita o RE (o banco de
  efetivo completa posto e nome de guerra; se o RE não estiver lá, ele preenche posto/graduação, nome de guerra, nome
  completo e telefone, que ficam salvos no banco e o motor leva para a aba BD Efetivo), a data e o assunto da instrução e
  escolhe até **5 fotos por mês** no álbum do celular. As fotos são reduzidas no próprio celular (JPEG, maior lado 1600 px)
  e ficam no banco (`fotosTds` + `fotosTdsDados`); o limite de 5 é garantido pelas regras de segurança. Na aba **CFP → TDS**
  da P/3: escolhe o mês, vê as miniaturas por CFP, **⬇️ Baixar fotos (.zip)** (uma pasta por CFP) e, depois de baixar,
  **🗑️ Apagar do sistema** (com confirmação).
- **Sala Op.**: o botão **Recado para a Sala**, que funciona igual: aparece no alto da página da Sala de Operações.

## Sala de Operações do batalhão → Resultados das Cias

A página da Sala de Operações (conta da Sala; quem entra pelo CFP não vê esta sub-aba) tem três sub-abas:
**Resultados das operações** (o lançamento que já existia), **QAP do dia** (ver abaixo) e **Resultados das Cias**: o que as Salas de Operações das Cias e
da FT lançaram, por dia de serviço. Escolha o período (até 31 dias) e a unidade (ou todas): totais por unidade e do 8º BPM/M,
só com os itens que tiveram valor, os flagrantes (talão, BOPC e natureza) e cada lançamento com quem lançou. A Sala só lê
(as regras não deixam gravar nem apagar). Para poupar a cota do Firebase, a tela **não fica ouvindo o banco**: lê só quando a
sub-aba é aberta (hoje, todas as unidades) e quando se clica em **Consultar** (~1 leitura por pelotão que lançou no período).
Depois de atualizar, publique as regras: `npm run deploy:regras`.
## QAP do dia (Quadro de Atividades do Policiamento)

O QAP diário do CPA/M-11 (planilha "QAP MODELO CPC CORRETA": uma aba por dia, `01` a `31`, e a aba `Total`) sai do banco.

- **Cia/FT (Sala de Operações)**: no mesmo lançamento do pelotão, o bloco **Quadro de Atividades (QAP)** traz o que a
  produção não tinha (44 itens: telefonemas, efetivo empregado, condução a DP/hospital, partos, acidentes, condutores
  fiscalizados/autuados, bafômetro, CNH, incêndio/salvamento/resgate, lesão, embriaguez, desinteligência, crimes por
  natureza e disparos por arma). Quando há parto, disparo de revólver/pistola/taser ou tráfico, aparece o **relato** (o
  texto que o QAP pede por extenso). No flagrante, DP, nº do BOPM e hora (QTR) são opcionais e vão para a tabela
  "Ocorrências/Indiciado/Sindicado".
- **Sala de Operações do batalhão → QAP do dia**: escolhe o dia de serviço (até ontem) e vê **quem lançou** (Cia: turno do
  dia e da noite; FT: um lançamento). O quadro vem compilado (a origem de cada linha aparece ao passar o mouse no nome) e
  pode ser ajustado. A Sala escreve o assunto e a **mensagem** e clica em **Compilar planilha e enviar por e-mail**. Com
  lançamento faltando, pede "Enviar mesmo assim". O status (⏳ enviando, ✅ enviado com link da planilha, ❌ erro) aparece
  na tela; dá para reenviar o mesmo dia.
- **Motor**: copia o modelo uma vez por mês para a pasta "Portal P3 - QAP" (ou `PASTA_QAP`), zera as abas dos dias, liga a
  aba `Total` às abas dos dias (a fórmula `'01:31'` do modelo não funciona no Google), escreve a aba do dia (coluna 8M,
  data, relatos, ocorrências e "ELABORADO") e envia a planilha do mês em .xlsx pelo Gmail da P/3 para
  `8bpmmp3@policiamilitar.sp.gov.br` e `cpam11secop@policiamilitar.sp.gov.br` (fixos no motor e nas regras do banco).
  A conta da P/3 precisa abrir o modelo (`PLANILHA_QAP_MODELO` no Motor.gs).
- **Linhas que saem da produção** (sem lançar de novo): ocorrências atendidas, busca pessoal (pessoas abordadas), veículos
  recolhidos (todos os removidos), flagrantes do art. 306 (flagrantes de embriaguez ao volante), AIT urbano (AIT + AI),
  atos infracionais, flagrantes (nº de talões), presos em flagrante, procurados, armas, veículos recuperados e drogas.
  AIT rodoviário vai 0 (área urbana). Total de disparos de arma de fogo = revólver a metralhadora (sem elastômero e taser).
- Banco: `producaoQap` (mesmo id do lançamento; fica num documento à parte porque o lançamento está perto do limite de
  1000 expressões das regras; gravado e apagado junto com ele) e `qapEnvios/{dia}`. Mapeamento das linhas em
  `src/domain/qap.ts`; motor em `apps-script/Qap.gs`. Depois de atualizar: `npm run deploy:regras` e publicar o site;
  o Apps Script é publicado pelo GitHub no merge (veja `apps-script/LEIAME.md`).

## Mapa Força (Operações → Mapa Força)

Lançamento do Mapa Força no SICOORDOP (Mapa Força → Inserção) para vários dias de uma vez. Só a P/3.

- Escolha o período (**De** / **Até**, no máximo 31 dias) e preencha o **padrão**: operação, Cia e GP/Pel (as mesmas
  listas do SICOORDOP), município, horário, efetivo, meios, COP e locais (um por linha). Acento, Ç e ponto saem
  sozinhos dos locais e textos, porque o SICOORDOP não grava.
- Conferências do SICOORDOP já no portal: COP **NÃO** pede o motivo; **menos COP que o efetivo** (oficiais + praças)
  pede a observação.
- **Dia diferente**: toque no dia (aparece ✏️) e mude só o que for diferente; **Voltar ao padrão** desfaz.
- **📋 Copiar lançamento** confere todos os dias e copia. O padrão fica salvo por operação (`config/mapaForca`).
- **Favorito "🚓 Lançar Mapa Força"** (em "Como lançar no SICOORDOP"; arraste uma vez para a barra de favoritos):
  no SICOORDOP logado, em Mapa Força → Inserção, clique, cole o lançamento e **Lançar**. Ele faz, dia por dia, o
  caminho da tela (grava o mapa, grava os locais, FINALIZAR), pergunta depois do 1º dia se continua, mostra o nº de
  cada mapa e para no primeiro erro, dizendo quantos dias ficaram sem lançar (não lance de novo os que deram ✅).
- **Números na planilha de resultado**: no fim o favorito deixa o resultado selecionado na caixa (Ctrl+C). No portal,
  em **Números na planilha de resultado**, cole o link da planilha (fica salvo por operação) e o resultado, e toque
  em **📊 Enviar para a planilha**. Na rodada seguinte o motor (`apps-script/MapaForca.gs`) procura cada data na
  linha 1 de todas as abas e põe o nº do mapa na **linha 2**, embaixo dela. Célula já preenchida com outro nº não
  muda, só avisa, e data que não está na planilha também só avisa; a resposta aparece no portal. Linha com ❌ não
  vai. Só **Planilhas Google** (um .xlsx precisa antes de Arquivo → Salvar como Planilhas Google), e a conta do motor
  precisa poder editar. O pedido fica em `config/mapaForca` (`envios`, um por operação).
- Regras e campos do formulário do SICOORDOP em `src/domain/mapaForca.ts` (lista de operações copiada em 14/12/2026:
  operação nova lá, acrescente em `OPERACOES_SICOORDOP`); o favorito em `src/lib/favoritoMapaForca.ts`. Se o
  SICOORDOP mudar o formulário, o favorito para com erro no 1º dia: é preciso atualizar os nomes dos campos.

## Backup

Na lista de demandas, **Baixar planilha** gera um `.csv` com todas as demandas (colunas do numerador
+ respostas das Cias). Abre no Excel e no Google Planilhas.

## Regra do projeto

Nenhuma parte é dada como pronta sem `npm run test:tudo` passando.

- **Código sempre o menor possível**: reaproveite o que já existe, não duplique e prefira a mudança mais curta que resolve.
- **Erro achado vira teste**: todo erro corrigido ganha um teste que impede que ele volte.
- Tudo funciona também no celular (os testes de ponta a ponta rodam em tela de celular e de computador).

## Banco de dados (Operações → Banco de dados)

Tudo o que o portal guarda, **separado por Cia e por mês**, com um código fixo para cada número (o "indicador"):

| Origem | O que entra | Detalhe guardado |
|---|---|---|
| Produção dos pelotões (Sala de Operações) | todos os itens, somados no mês | por dia, turno e pelotão (coleção `producao`) |
| Flagrantes da produção | total e por natureza da ocorrência, sem BOPC | talão, BOPC, dia e natureza |
| Documentos Mensais | todos os campos (números, textos e listas) | por documento, mês e Cia (`docsMensais`) |
| RAC | crimes do mês e inconsistências (RAC enviado) | por mês e Cia (`racs`) |

- O banco é montado na hora a partir dessas coleções (nada é gravado em dobro). O catálogo fica em
  `src/domain/banco.ts` (`INDICADORES`): planilha nova pedida por escalão superior se adequa a partir dos códigos dele.
- **Histórico que não se apaga**: cada lançamento, correção e exclusão da produção (`producaoHistorico`) e cada envio
  de Documento Mensal (`docsMensaisHistorico`) vira um registro que ninguém altera nem apaga (só a P/3 lê).
- **Baixar banco completo (Excel)**: o banco em linhas (Mês × Cia × indicador), a cobertura de cada mês, o catálogo e
  todos os lançamentos da produção. Serve também de cópia de segurança: baixe todo mês e guarde no Drive.
- **Cópia de segurança no Drive**: todo mês, depois do prazo do último Documento Mensal do mês de referência, a primeira
  vez que a P/3 abre o portal ele monta a planilha completa do mês (banco, lançamentos e histórico) e o motor grava na
  pasta "Portal P3 - Banco de dados" do Drive (criada sozinha; ou informe `PASTA_BANCO` no Motor.gs). Outro período:
  Operações → Banco de dados → "Guardar cópia no Drive". A lista de cópias, com o link, fica na mesma tela.
- A série diária por Cia (`serieDiaria`) alimenta o Painel → Estatístico do Batalhão.

### O que vem pré-preenchido (a Cia sempre confere, corrige e envia)

| Onde | Campo | De onde vem |
|---|---|---|
| Documentos Mensais | Veículos Apreendidos, Vistoria de Ciclomotores, Escoltas, Atividades de Trânsito, Avaliação Periódica (ano atual) | produção do mês (completa) |
| Avaliação Periódica | colunas do ano anterior | produção do mesmo mês do ano anterior (completa) |
| Plano Diretor | policiais na ICC no mês | respostas da Cia às ICC com prazo no mês |
| RAC | Produtividade Mensal por pelotão e itens à parte | produção do mês (completa) |
| RAC | colunas do mês anterior e do ano anterior | produção desses meses (completa), se ainda vazias |

Ao publicar mudanças na produção ou nos documentos: **primeiro as regras** (`npm run deploy:regras`), depois o site.
As regras do lançamento da produção estão perto do limite de 1000 expressões do Firestore: cabem menos de 20 itens novos (item novo grande vai num documento à parte, como o `producaoQap`).
