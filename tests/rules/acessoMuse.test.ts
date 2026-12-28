import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { setup, teardown, limpar, comoUsuario, comoAnonimo, semearAluno, semearAdmin, semearProfessor, semearDoc } from './helpers';

// O documento é lido por quem tem a senha, sem login. O que estes testes
// protegem: ninguém descobre documentos, e nada além do resumo do próprio
// admin cabe nele.
const ID = 'a'.repeat(64);
const resumo = (uid: string, extra: Record<string, unknown> = {}) =>
  ({ uid, track: 'adult', feitos: { '2026-W52': [1, 2] }, datas: ['2026-12-20'], atualizadoEm: 1, ...extra });

describe('acesso do Muse', () => {
  beforeAll(() => setup('acesso-muse'));
  afterAll(teardown);
  beforeEach(async () => {
    await limpar();
    await semearAdmin('admin1');
    await semearAdmin('admin2');
    await semearAluno('aluno1');
    await semearProfessor('prof');
  });

  it('o admin cria, lista, atualiza e apaga o próprio', async () => {
    const db = comoUsuario('admin1');
    await assertSucceeds(db.doc(`museAcesso/${ID}`).set(resumo('admin1')));
    await assertSucceeds(db.collection('museAcesso').where('uid', '==', 'admin1').get());
    await assertSucceeds(db.doc(`museAcesso/${ID}`).update({ datas: ['2026-12-21'], atualizadoEm: 2 }));
    await assertSucceeds(db.doc(`museAcesso/${ID}`).delete());
  });

  it('sem login: lê só pelo id exato, não lista nem escreve', async () => {
    await semearDoc(`museAcesso/${ID}`, resumo('admin1'));
    await assertSucceeds(comoAnonimo().doc(`museAcesso/${ID}`).get());
    await assertFails(comoAnonimo().collection('museAcesso').get());
    await assertFails(comoAnonimo().doc(`museAcesso/${ID}`).set(resumo('admin1')));
    await assertFails(comoAnonimo().doc(`museAcesso/${ID}`).delete());
    await assertFails(comoAnonimo().doc('users/aluno1').get());
  });

  it('aluno e professor não criam; outro admin não mexe', async () => {
    await assertFails(comoUsuario('aluno1').doc(`museAcesso/${ID}`).set(resumo('aluno1')));
    await assertFails(comoUsuario('prof').doc(`museAcesso/${ID}`).set(resumo('prof')));
    await semearDoc(`museAcesso/${ID}`, resumo('admin1'));
    await assertFails(comoUsuario('admin2').doc(`museAcesso/${ID}`).update({ atualizadoEm: 9 }));
    await assertFails(comoUsuario('admin2').doc(`museAcesso/${ID}`).delete());
    await assertFails(comoUsuario('admin2').collection('museAcesso').get());
  });

  it('recusa campo a mais, dono trocado e id que não é hash', async () => {
    const db = comoUsuario('admin1');
    await assertFails(db.doc(`museAcesso/${ID}`).set(resumo('admin1', { nome: 'Fulano' })));
    await assertFails(db.doc(`museAcesso/${ID}`).set(resumo('aluno1')));
    await assertFails(db.doc('museAcesso/facil').set(resumo('admin1')));
  });
});
