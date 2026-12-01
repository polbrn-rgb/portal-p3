import { readdirSync, readFileSync } from 'node:fs';

// O motor (Apps Script) é dividido em vários .gs que dividem o mesmo escopo, como no projeto do Google.
export const ARQUIVOS_GS = readdirSync('apps-script')
  .filter((f) => f.endsWith('.gs'))
  .sort();

/** Todo o código do motor, como o Apps Script carrega (cada arquivo com o seu nome, para erro apontar o arquivo). */
export function codigoDoMotor(): string {
  return ARQUIVOS_GS.map((f) => `// ==== ${f} ====\n${readFileSync(`apps-script/${f}`, 'utf8')}`).join('\n');
}
