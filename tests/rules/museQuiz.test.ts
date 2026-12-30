import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { serverTimestamp } from 'firebase/firestore';
import { setup, teardown, limpar, comoUsuario, semearAluno, semearAdmin, semearDoc } from './helpers';

// O Muse é admin, mas não responde quiz: nem na conta dele, nem na de aluno.
const EMAIL = 'muse-1@muse.sabatinaquest.app';
const SEMANA = '2026-W53';
const DOC = `progress/aluno1_${SEMANA}`;
const progresso = (uid: string, extra: Record<string, unknown> = {}) => ({
  userId: uid, week: SEMANA, track: 'teen', trimestre: 'Antes e Depois', xp: 200, streak: 2, done: [1, 2],
  history: { '1': { xp: 100, acertos: 3 }, '2': { xp: 100, acertos: 3 } },
  nome: 'Fulano', avatar: '🦁', isAdmin: false, ...extra,
});
const agora = () => ({ updatedAt: serverTimestamp() });

describe('Muse não responde quiz', () => {
  beforeAll(() => setup('musequiz'));
  afterAll(teardown);
  beforeEach(async () => {
    await limpar();
    await semearAdmin('muse1', { email: EMAIL });
    await semearAdmin('chefe');
    await semearAluno('aluno1');
    await semearDoc(DOC, progresso('aluno1'));
  });
  const muse = () => comoUsuario('muse1', EMAIL);

  it('não cria progresso, nem o dele nem o de aluno', async () => {
    await semearAluno('aluno2');
    await assertFails(muse().doc(`progress/muse1_${SEMANA}`).set(progresso('muse1', agora())));
    await assertFails(muse().doc(`progress/aluno2_${SEMANA}`).set(progresso('aluno2', agora())));
    await assertSucceeds(comoUsuario('chefe').doc(`progress/aluno2_${SEMANA}`).set(progresso('aluno2', agora())));
  });

  it('não soma pontos, não conclui dia e não troca resultado', async () => {
    const d = muse().doc(DOC);
    await assertFails(d.update({ xp: 300, ...agora() }));
    await assertFails(d.update({ done: [1, 2, 3], ...agora() }));
    await assertFails(d.update({ 'history.3': { xp: 0 }, ...agora() }));
    await assertFails(d.update({ 'history.2': { xp: 100, acertos: 4 }, ...agora() }));
    await assertSucceeds(comoUsuario('chefe').doc(DOC).update({ xp: 300, done: [1, 2, 3], ...agora() }));
  });

  it('continua podendo zerar um dia, liberar para refazer e zerar a semana', async () => {
    const d = muse().doc(DOC);
    await assertSucceeds(d.update({ done: [1], history: { '1': { xp: 100, acertos: 3 } }, xp: 100, streak: 1, liberados: [2], zeradoEm: 1, ...agora() }));
    await assertSucceeds(d.update({ done: [], history: {}, xp: 0, streak: 0, liberados: [], zeradoEm: 2, ...agora() }));
  });

  it('não entra no Ao Vivo nem responde pergunta; o aluno sim', async () => {
    await semearDoc('liveGames/ABCD12', { code: 'ABCD12', hostId: 'chefe', phase: 'question', currentIndex: 0 });
    const tentar = (uid: string, email?: string) => {
      const db = comoUsuario(uid, email);
      return [
        () => db.doc(`livePlayers/ABCD12_${uid}`).set({ code: 'ABCD12', uid, nome: 'X', avatar: '🦁', score: 0, joinedAt: serverTimestamp() }),
        () => db.doc(`liveAnswers/ABCD12_${uid}_0`).set({ code: 'ABCD12', uid, idx: 0, opcaoEscolhida: 1, tempoRespostaMs: 900, answeredAt: serverTimestamp(), graded: false }),
      ];
    };
    for (const f of tentar('muse1', EMAIL)) await assertFails(f());
    for (const f of tentar('aluno1')) await assertSucceeds(f());
  });
});
