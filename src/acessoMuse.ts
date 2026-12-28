// ===== Acesso do Muse (assistente de IA do administrador) =====
// O Muse NÃO entra no sistema: a conta do admin enxerga perfis, orações e
// progresso de menores, e nada disso pode chegar a um assistente. Em vez de
// login, o app grava um RESUMO só do próprio admin (dias feitos e datas de
// estudo) em museAcesso/{hash da senha}; a página /muse lê esse documento e
// mais nada. Quem tem a senha vê o resumo; não há sessão nem token para vazar.
import { collection, doc, getDocs, query, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db, getUserAllDone } from './firebase';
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

export const desligarMuse = async (uid: string) => {
  const lote = writeBatch(db);
  (await meus(uid)).forEach(d => lote.delete(d.ref));
  await lote.commit();
};

/** Cria o acesso (o anterior deixa de valer) e devolve a senha, mostrada só esta vez. */
export const ligarMuse = async (uid: string, track: string): Promise<string> => {
  const resumo = await montarResumo(uid, track);
  await desligarMuse(uid);
  const senha = novaSenha();
  await setDoc(doc(museAcesso(), await idDoAcesso(senha)), { uid, ...resumo });
  return senha;
};

/** Atualiza o que o Muse vê. Sem acesso ligado, não grava nada. */
export const atualizarMuse = async (uid: string, track: string) => {
  const docs = await meus(uid);
  if (!docs.length) return;
  const resumo = await montarResumo(uid, track);
  await Promise.all(docs.map(d => updateDoc(d.ref, resumo)));
};

export const instrucoesDoMuse = (origem: string) => `Você vai me lembrar de estudar a lição da Escola Sabatina no SabatinaQuest.

Primeiro leia o manual inteiro e siga as regras dele: ${origem}/muse/manual.txt

Para entrar: abra ${origem}/muse/ e use o usuário "muse". Peça a senha pelo campo seguro (cofre), nunca na conversa. Não use o login do Google.

Todo dia, veja se eu já fiz a lição. Se não fiz, me mande um lembrete com o título e o link que aparecem na página.

Depois de ler o manual, me diga em uma frase o que entendeu e me pergunte a que horas quero o lembrete.`;
