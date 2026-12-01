// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Acessos individuais (login por RE) ----------
// A aba Administrador grava acessos/{RE sem dígito} com sincronizar = true; aqui a conta do Firebase é criada
// ou atualizada (perfil, bloqueio) pela API de contas (Identity Toolkit) com a chave da conta de serviço,
// e o link de criar/trocar a senha vai pelo Gmail da P/3 para o e-mail funcional cadastrado.

function contas_(caminho, corpo) {
  var projeto = JSON.parse(PropertiesService.getScriptProperties().getProperty('CHAVE_SERVICO')).project_id;
  var resp = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/projects/' + projeto + '/' + caminho, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token_() },
    payload: JSON.stringify(corpo || {}),
    muteHttpExceptions: true
  });
  var json = {};
  try { json = JSON.parse(resp.getContentText() || '{}'); } catch (err) { json = {}; }
  if (resp.getResponseCode() !== 200) {
    throw new Error('Contas ' + resp.getResponseCode() + ': ' + ((json.error && json.error.message) || resp.getContentText()));
  }
  return json;
}

function contaDoAcesso_(re) {
  var r = contas_('accounts:lookup', { email: [emailDeLoginAcesso(re)] });
  return r.users && r.users.length ? r.users[0] : null;
}

function enviarLinkSenha_(a, primeiro) {
  var r = contas_('accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email: emailDeLoginAcesso(a.re), returnOobLink: true });
  if (!r.oobLink) throw new Error('o Firebase não devolveu o link de senha');
  GmailApp.sendEmail(a.email, primeiro ? 'Portal P3 - crie sua senha' : 'Portal P3 - troca de senha',
    'Abra este link para ' + (primeiro ? 'criar' : 'trocar') + ' sua senha do Portal P3: ' + r.oobLink, {
      htmlBody: htmlLinkSenha(a, r.oobLink, primeiro),
      name: 'P/3 - 8º BPM/M'
    });
}

function processarAcessos_() {
  consultar_('acessos', 'sincronizar', true, 20).forEach(function (x) {
    var a = x.dados;
    try {
      var conta = contaDoAcesso_(a.re);
      if (a.excluir) {
        if (conta) contas_('accounts:delete', { localId: conta.localId });
        firestore_('delete', caminhoDocs_() + '/acessos/' + x.id);
        return;
      }
      if (!conta) {
        conta = contas_('accounts', {
          email: emailDeLoginAcesso(a.re),
          password: Utilities.getUuid() + Utilities.getUuid(),
          displayName: (String(a.posto || '') + ' ' + String(a.nomeGuerra || a.nomeCompleto || '')).trim()
        });
      }
      contas_('accounts:update', {
        localId: conta.localId,
        customAttributes: JSON.stringify(claimsDoAcesso(a)),
        disableUser: a.ativo === false,
        displayName: (String(a.posto || '') + ' ' + String(a.nomeGuerra || a.nomeCompleto || '')).trim()
      });
      var campos = { sincronizar: false, enviarLink: false, status: 'ok', erro: '', uid: conta.localId };
      if (a.enviarLink && a.ativo !== false) {
        enviarLinkSenha_(a, true);
        campos.linkEnviadoEm = new Date().toISOString();
      }
      gravarCampos_('acessos/' + x.id, campos);
    } catch (err) {
      gravarCampos_('acessos/' + x.id, { sincronizar: false, status: 'erro', erro: err.message });
    }
  });
}

/** "Esqueci minha senha": no máximo um link a cada 5 minutos por RE; só para acesso ativo. */
function pedirTrocaDeSenha_(re) {
  var chave = normalizarRE(re);
  if (chave.length < 6) return;
  var cache = CacheService.getScriptCache();
  if (cache.get('senha_' + chave)) return;
  cache.put('senha_' + chave, '1', 300);
  var a = obterDoc_('acessos/' + chave);
  if (!a || a.ativo === false || a.status !== 'ok' || !a.email) return;
  enviarLinkSenha_(a, false);
}
