import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv, type Plugin} from 'vite';
import LICOES_TEEN from './src/lessonsTeen';
import LICOES_ADULT from './src/lessonsAdult';
import LICOES_YOUNG from './src/lessonsYoung';

// Identidade do build. No Netlify vem do commit; fora dele, do relógio — o que
// importa é mudar a cada publicação, para o cliente saber que ficou pra trás.
const BUILD_ID = process.env.COMMIT_REF?.slice(0, 12) || `dev-${Date.now()}`;

// Publica dist/version.json com esse mesmo id. O app compara o valor embutido
// no bundle com o do arquivo: se diferirem, existe versão nova no ar.
//
// avisoNovoEndereco: campo opcional, controlado pela env var
// AVISO_NOVO_ENDERECO — fica ausente (null) em todo build normal, então não
// muda nada para quem está no Netlify hoje. Só é preenchido no deploy que
// faz o corte para o Firebase Hosting (ver o plano de migração), como um
// interruptor remoto: liga o aviso sem precisar mudar código de novo.
const versionFile = (): Plugin => ({
  name: 'sabatina-version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'version.json',
      source: JSON.stringify({
        buildId: BUILD_ID,
        publicadoEm: new Date().toISOString(),
        avisoNovoEndereco: process.env.AVISO_NOVO_ENDERECO || null,
      }),
    });
  },
});

// Publica dist/muse/dados.json: o que a página do Muse (public/muse) precisa
// além do resumo — títulos e datas das lições, sem texto nem perguntas, para
// não entregar resposta de quiz. A config do Firebase é a mesma, pública, que
// já vai no bundle.
const dadosDoMuse = (env: Record<string, string>): Plugin => ({
  name: 'sabatina-muse-dados',
  apply: 'build',
  generateBundle() {
    const esqueleto = (licoes: any[]) => licoes.map(l => ({
      semana: l.semana,
      titulo: l.titulo,
      dias: l.dias.map((d: any) => ({ id: d.id, data: d.data, titulo: d.titulo, verso: d.versiculoChave?.referencia || '' })),
    }));
    this.emitFile({
      type: 'asset',
      fileName: 'muse/dados.json',
      source: JSON.stringify({
        firestore: `https://firestore.googleapis.com/v1/projects/${env.VITE_FB_PROJECT_ID}/databases/${env.VITE_FB_FIRESTORE_DB}/documents`,
        apiKey: env.VITE_FB_API_KEY,
        trilhas: { teen: esqueleto(LICOES_TEEN), adult: esqueleto(LICOES_ADULT), youngAdult: esqueleto(LICOES_YOUNG) },
      }),
    });
  },
});

export default defineConfig(({ mode }) => {
  return {
    plugins: [react(), tailwindcss(), versionFile(), dadosDoMuse(loadEnv(mode, process.cwd(), 'VITE_'))],
    build: {
      rollupOptions: {
        output: {
          // React e Firebase não mudam entre deploys, mas iam no mesmo chunk do
          // app: o hash mudava a cada build e quem voltava rebaixava ~170 KB
          // gzip de biblioteca à toa. Separados, o Cache-Control immutable que
          // o netlify.toml já dá a /assets passa a valer de verdade para eles.
          manualChunks: {
            react: ['react', 'react-dom', 'react-dom/client'],
            firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
          },
        },
      },
    },
    define: {
      __BUILD_ID__: JSON.stringify(BUILD_ID),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
