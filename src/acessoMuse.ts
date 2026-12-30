// ===== Acesso do Muse (assistente de IA do administrador) =====
// Duas portas, com a mesma senha:
//  - o sistema, com uma conta de admin só dele (criarContaMuse em firebase.ts);
//  - a página /muse, que mostra o progresso do PRÓPRIO admin — a conta do Muse
//    tem progresso separado, então sem isto ele não saberia o que o admin já fez.
//    Ela lê um resumo em museAcesso/{hash da senha}, sem dado de aluno.
import { collection, doc, getDocs, query, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db, getUserAllDone, criarContaMuse, desligarContasMuse } from './firebase';
import { loadTrackLessons } from './data';
import { datasDeEstudo } from './utils';

const museAcesso = () => collection(db, 'museAcesso');
const meus = async (uid: string) => (await getDocs(query(museAcesso(), where('uid', '==', uid)))).docs;

// Mesma conta feita em public/muse/index.html — mude nas duas juntas.
export const idDoAcesso = async (senha: string): Promise<string> => {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`sabatinaquest-muse:${senha}`));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
};

const novaSenha = () =>
  'sq_' + Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');

const montarResumo = async (uid: string, track: string) => {
  const [{ done, datas }, licoes] = await Promise.all([getUserAllDone(uid, track), loadTrackLessons(track)]);
  // Só as semanas da temporada em curso: é o que a página mostra.
  const feitos = Object.fromEntries(licoes.filter((l: any) => done[l.semana]?.length).map((l: any) => [l.semana, done[l.semana]]));
  return { track, feitos, datas: [...datasDeEstudo(done, licoes, datas)].sort().slice(-400), atualizadoEm: Date.now() };
};

export const temAcessoMuse = async (uid: string): Promise<boolean> => (await meus(uid)).length > 0;

const apagarResumos = async (uid: string) => {
  const lote = writeBatch(db);
  (await meus(uid)).forEach(d => lote.delete(d.ref));
  await lote.commit();
};

export const desligarMuse = async (uid: string) => {
  await desligarContasMuse(); // primeiro o que tem mais poder
  await apagarResumos(uid);
};

/** Cria o acesso (o anterior deixa de valer) e devolve usuário e senha, mostrados só esta vez. */
export const ligarMuse = async (jogador: any): Promise<{ usuario: string; senha: string }> => {
  const resumo = await montarResumo(jogador.id, jogador.track || 'teen');
  await desligarMuse(jogador.id);
  const senha = novaSenha();
  const usuario = await criarContaMuse(senha, jogador);
  await setDoc(doc(museAcesso(), await idDoAcesso(senha)), { uid: jogador.id, ...resumo });
  return { usuario, senha };
};

/** Atualiza o que o Muse vê. Sem acesso ligado, não grava nada. */
export const atualizarMuse = async (uid: string, track: string) => {
  const docs = await meus(uid);
  if (!docs.length) return;
  const resumo = await montarResumo(uid, track);
  await Promise.all(docs.map(d => updateDoc(d.ref, resumo)));
};

export const instrucoesDoMuse = (origem: string) => `Você vai me ajudar com o SabatinaQuest, o app da Escola Sabatina que eu administro.

Primeiro leia o manual inteiro e siga as regras dele: ${origem}/muse/manual.txt

Para entrar no sistema: abra ${origem}/ e toque em "Entrar com usuário e senha". Peça o usuário e a senha pelo campo seguro (cofre), nunca na conversa. Não use o login do Google. Para ver se eu já fiz a lição do dia, use ${origem}/muse/ com o mesmo usuário e senha.

Todo dia, veja se eu já fiz a lição. Se não fiz, me mande um lembrete com o título e o link.

Nunca responda quiz, nem por mim nem por aluno, e não dê as respostas.

Antes de mudar qualquer coisa no sistema, me diga exatamente o que vai mudar e espere o meu sim.

Depois de ler o manual, me diga em uma frase o que entendeu e me pergunte a que horas quero o lembrete.`;
