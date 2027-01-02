import { describe, it, expect, vi, beforeEach } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { partirEmVersos, buscarVerso } from '../../src/versos';
import { loadTrackLessons } from '../../src/data';

beforeEach(() => {
  vi.stubGlobal('fetch', async (url: string) => {
    const arq = 'public' + url;
    return existsSync(arq) ? new Response(readFileSync(arq)) : new Response('<!doctype html>', { status: 200 });
  });
});

describe('versículos', () => {
  it('toda referência clicável das lições abre um texto', async () => {
    const refs = new Set<string>();
    for (const t of ['teen', 'youngAdult', 'adult']) {
      for (const p of partirEmVersos(JSON.stringify(await loadTrackLessons(t)))) if (p.tipo === 'ref') refs.add(p.ref);
    }
    expect(refs.size).toBeGreaterThan(300);
    const falhas: string[] = [];
    for (const r of refs) await buscarVerso(r).catch(() => falhas.push(r));
    expect(falhas).toEqual([]);
  });
  it('não engole o número do livro seguinte numa lista', () => {
    const refs = partirEmVersos('Leia Mateus 24:30, 1 Tessalonicenses 4:15-17 e Daniel 7:9, 10, 13.')
      .flatMap(p => p.tipo === 'ref' ? [p.ref] : []);
    expect(refs).toEqual(['Mateus 24:30', '1 Tessalonicenses 4:15-17', 'Daniel 7:9,10,13']);
  });
  it('abre verso, intervalo, lista e livro numerado', async () => {
    expect((await buscarVerso('João 3:16')).texto).toMatch(/^Porque Deus amou/);
    expect((await buscarVerso('1 João 4:8')).texto).toContain('Deus é amor');
    const [a, b, c] = await Promise.all(['8', '9', '8-9'].map(v => buscarVerso(`Gênesis 3:${v}`)));
    expect(c.texto).toBe(`${a.texto} ${b.texto}`);
  });
  it('capítulo ou versículo que não existe avisa em vez de mostrar vazio', async () => {
    await expect(buscarVerso('Judas 9:1')).rejects.toThrow('Não encontrei');
  });
});
