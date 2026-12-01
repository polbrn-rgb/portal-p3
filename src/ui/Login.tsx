import { InputSenha } from './InputSenha';
import { irParaTelaInicial } from '../lib/navegacao';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { type FormEvent, useState } from 'react';
import { emailDeLogin, reBase } from '../domain/acessos';
import { emailDaConta, type ContaId } from '../domain/contas';
import { mensagemErroLogin } from '../domain/mensagens';
import { auth, usarEmulador } from '../lib/firebase';
import { pedirTrocaDeSenha } from '../lib/motor';
import { Topo } from './Topo';
import { Campo } from './Campo';
import { Mensagem } from './Mensagem';

function codigoDoErro(erro: unknown): string {
  return (erro as { code?: string }).code ?? '';
}

/** Login apenas por RE (individual). A entrada antiga, pela conta da unidade, foi retirada. */
export function Login() {
  return (
    <main className="tela">
      <Topo />
      <LoginRE />
    </main>
  );
}

// Só nos testes (emulador): entra numa conta antiga de unidade sem tela, para os testes que ainda usam essas contas.
if (usarEmulador) {
  (window as unknown as { __entrarConta?: (id: ContaId, senha: string) => Promise<unknown> }).__entrarConta = (id, senha) => {
    irParaTelaInicial();
    return signInWithEmailAndPassword(auth, emailDaConta(id), senha);
  };
}

function LoginRE() {
  const [re, setRe] = useState('');
  const [senha, setSenha] = useState('');
  const [erros, setErros] = useState<{ re?: string; senha?: string }>({});
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function entrar(evento: FormEvent) {
    evento.preventDefault();
    setErro('');
    setAviso('');
    const e: { re?: string; senha?: string } = {};
    if (reBase(re).length < 6) e.re = 'Digite o RE (com ou sem dígito).';
    if (!senha) e.senha = 'Digite a senha.';
    setErros(e);
    if (e.re || e.senha) return;
    setEnviando(true);
    try {
      irParaTelaInicial();
      await signInWithEmailAndPassword(auth, emailDeLogin(re), senha);
    } catch (falha) {
      setErro(mensagemErroLogin(codigoDoErro(falha)));
      setEnviando(false);
    }
  }

  function esqueci() {
    setErro('');
    setAviso('');
    if (reBase(re).length < 6) {
      setErros({ re: 'Digite o seu RE para receber o link.' });
      return;
    }
    pedirTrocaDeSenha(re);
    setAviso('Se o RE tiver acesso ao portal, o link para trocar a senha chega no e-mail funcional cadastrado em alguns minutos.');
  }

  return (
    <form className="cartao formulario" onSubmit={entrar} noValidate>
      <h2>Entrar</h2>
      <Campo rotulo="RE" erro={erros.re} obrigatorio>
        <input type="text" inputMode="text" autoComplete="username" placeholder="ex.: 123456-7" value={re} onChange={(e) => setRe(e.target.value)} />
      </Campo>
      <Campo rotulo="Senha" erro={erros.senha} obrigatorio>
        <InputSenha autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
      </Campo>
      <Mensagem tipo="erro">{erro}</Mensagem>
      <Mensagem tipo="aviso">{aviso}</Mensagem>
      <button className="botao destaque" type="submit" disabled={enviando}>
        {enviando ? 'Entrando…' : 'Entrar'}
      </button>
      <button className="botao-link" type="button" onClick={esqueci}>
        Esqueci a senha
      </button>
    </form>
  );
}
