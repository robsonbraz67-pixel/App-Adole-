import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { getTrackLessons, loadTrackLessons } from './data';
import { gs, ss, calcPos, PROG0, playSound, getRecencyMult, aggregateWeekRanking, aggregateSeasonRanking, mergeLiveWeek, buildPairWeekRanking, buildPairSeasonRanking, hojeLocalISO, agoraLocalHora, getDiaId, codigoDoLink, guardarConvitePendente, lerConvitePendente } from './utils';
import { atualizarMuse } from './acessoMuse';
import { waitForAuthInit, getProgress, getUser, saveUser, saveProgress, saveStudyNote, mergeProgress, logout, getDayOverride, getActivePair, getPairInvite, listenToWeekProgress, listenToPairRoster, getSeasonProgress, getWeeklyRanking, ehContaMuse } from './firebase';
import { Apresentacao } from './Apresentacao';
import { TelaoAoVivo } from './Telao';
import { Splash, Login, Home, Estudo, Quiz, Resultado, Ranking, Admin, Config, BottomNav, Sorteador, Dupla, MuralOracoes, ReportarProblemaModal, SugestaoAvulsa, TEMAS, Tema, VERSOS_ORACAO } from './components';
import { guardarVersosDaLicao } from './versos';
import { BUILD_ID, buscarBuildPublicado, buscarAvisoNovoEndereco, telaPermiteReload, recarregar, podeRecarregarDeNovo, INTERVALO_CHECAGEM_MS } from './version';
import { setErroContexto } from './errorLog';
// Sob demanda: o Modo Ao Vivo pesa ~62 KB (tela do host, do jogador, gerador
// de QR e o sintetizador da trilha) e é usado no sábado, por uma pessoa. Com
// import estático, TODO aluno baixava isso todo dia só para abrir a lição.
const LiveHost = React.lazy(() => import('./live/LiveHost').then(m => ({ default: m.LiveHost })));
const LiveJoin = React.lazy(() => import('./live/LiveJoin').then(m => ({ default: m.LiveJoin })));

const CarregandoAoVivo = () => (
  <div style={{display:'flex',alignItems:'center',justifyContent:'center',height:'100dvh',color:'var(--mut)',fontSize:14}}>
    🎮 Carregando o Modo Ao Vivo...
  </div>
);

const CACHE_VERSION = '3T2026';

const clearStaleCache = () => {
  if (localStorage.getItem('cacheVersion') === CACHE_VERSION) return;
  Object.keys(localStorage)
    .filter(k => k.startsWith('prog_') || k.startsWith('ranking_') || k.startsWith('rankrows_') || k.startsWith('licao_atual'))
    .forEach(k => localStorage.removeItem(k));
  localStorage.setItem('cacheVersion', CACHE_VERSION);
};

// Chave por trilha: sem isto, um admin/professor que troca de trilha teria a
// "lição atual" (Início, Ranking, Painel Admin) presa na trilha ERRADA sempre
// que o cache local do aparelho (jogador.track) ficar para trás do valor real
// no Firestore — por exemplo, ele trocou de trilha noutro aparelho. Pior: uma
// vez que o estado em memória alcança o valor certo, handleSwitchTrack não
// faz mais nada ao clicar na MESMA trilha (é o guard de linha ~694), então
// não haveria como corrigir a tela sem essa chave por trilha.
const licaoKey = (track?: string | null) => `licao_atual_${track || 'teen'}`;

// Trilhas sem conteúdo ainda (youngAdult/adult) caem nesse placeholder em vez
// de quebrar as telas que esperam sempre ter uma lição ativa com .dias/.semana.
const EM_BREVE_LICAO = { semana: '__em_breve__', trimestre: '', titulo: 'Em breve', dias: [], isComingSoon: true };

const getActiveLicao = (track?: string | null) => {
  const hoje = new Date();
  const offset = hoje.getTimezoneOffset() * 60000;
  const h = new Date(hoje.getTime() - offset).toISOString().split('T')[0];
  const visible = (getTrackLessons(track) as any[]).filter(l => !l.isAdminOnly);
  if (visible.length === 0) return EM_BREVE_LICAO;
  const active = visible.find(l => {
    const dates = l.dias.map((d: any) => d.data);
    return h >= dates[0] && h <= dates[dates.length - 1];
  });
  return active || visible[0];
};

// Lição com que o app abre: a salva no aparelho se for desta semana em diante,
// senão a ativa. Sempre devolve o conteúdo VIVO — a cópia gravada no
// aparelho fica velha quando uma lição é corrigida/ampliada no meio da semana
// (perguntas novas, tirinha) e o aluno seguia vendo a versão antiga. Lição que
// não existe mais (temporada retirada do app) volta para a ativa.
const licaoDoAparelho = (track?: string | null) => {
  const ativa = getActiveLicao(track);
  const salva = gs(licaoKey(track), null);
  if (!salva || !(salva.semana >= ativa.semana)) return ativa;
  return (getTrackLessons(track) as any[]).find((x: any) => x.semana === salva.semana) || ativa;
};

export default function App() {
  const [tela, setTela] = useState('splash');
  // O sorteio abre do painel ou do atalho do ranking; "Voltar" devolve à origem.
  const [voltarDoSorteio, setVoltarDoSorteio] = useState<'home' | 'ranking'>('home');
  // Telão ao vivo (campeões → ranking → sorteio): abre por cima da tela atual,
  // em tela cheia, na semana escolhida. Fechar volta exatamente para onde estava.
  const [licaoDoTelao, setLicaoDoTelao] = useState<any>(null);
  const abrirTelao = (l: any) => {
    setLicaoDoTelao(l || licao);
    const el: any = document.documentElement;
    (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.catch?.(() => {});
  };
  const fecharTelao = useCallback(() => {
    setLicaoDoTelao(null);
    const d: any = document;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen)?.call(d)?.catch?.(() => {});
  }, []);
  // Semana escolhida no seletor do ranking: o atalho abre o sorteio nela.
  const [licaoDoSorteio, setLicaoDoSorteio] = useState<any>(null);
  const [jogador, setJogador] = useState<any>(null);
  const [licao, setLicao] = useState<any>(null);
  // Deixa os versículos da lição prontos no aparelho, para abrir sem internet.
  useEffect(() => {
    if (!licao?.dias?.length) return;
    const t = setTimeout(() => { guardarVersosDaLicao(licao, VERSOS_ORACAO); }, 4000);
    return () => clearTimeout(t);
  }, [licao]);
  const [prog, setProg] = useState<any>(PROG0);
  // Rankings ao vivo: weekRows chega por assinatura do Firestore e pairRoster
  // idem; seasonRows é lido sob demanda ao abrir a Campanha (13× mais docs).
  // A lista exibida é DERIVADA disso — não há estado de ranking para desatualizar.
  const [weekRows, setWeekRows] = useState<any[]>([]);
  const [pairRoster, setPairRoster] = useState<any[]>([]);
  const [seasonRows, setSeasonRows] = useState<any[]>([]);
  const [seasonTrimestre, setSeasonTrimestre] = useState('');
  const [seasonLoading, setSeasonLoading] = useState(false);
  const [diaAtual, setDiaAtual] = useState<any>(null);
  const [resultado, setResultado] = useState<any>(null);
  const [logoTaps, setLogoTaps] = useState(0);
  const [inAppNotif, setInAppNotif] = useState<{title: string, body: string, id: number} | null>(null);
  const [theme, setTheme] = useState<Tema>(() => {
    const salvo = localStorage.getItem('theme');
    return TEMAS.some(t => t.id === salvo) ? salvo as Tema : 'auto';
  });
  const [activePair, setActivePair] = useState<any>(null);
  const [pendingInvite, setPendingInvite] = useState<any>(null);
  const [temVersaoNova, setTemVersaoNova] = useState(false);
  const [enderecoAntigo, setEnderecoAntigo] = useState<string | null>(null);
  // Modo Ao Vivo: liveJoinCode renderiza LiveJoin FORA de toda a máquina de
  // telas abaixo (convidado sem conta não pode esperar o boot/login). Já
  // liveGameActive existe pra impedir o auto-update de recarregar no meio
  // de uma pergunta — o convidado nunca passa por uma tela de TELAS_SEGURAS.
  const [liveJoinCode, setLiveJoinCode] = useState<string | null>(null);
  const [liveGameActive, setLiveGameActive] = useState(false);
  const [showReportFAB, setShowReportFAB] = useState(false);
  // ?relato=sugestao (QR do slide das aulas) abre a tela de sugestão antes de
  // qualquer gate de login/boot — lido já no primeiro render, não num efeito.
  const [sugestaoAvulsa, setSugestaoAvulsa] = useState(() => new URLSearchParams(window.location.search).get('relato') === 'sugestao');
  // O mural é alcançado de três lugares (barra de baixo, estudo do dia e
  // resultado do quiz). Guardar a origem é o que evita jogar a pessoa na
  // Home no meio de um estudo só porque ela foi orar por alguém.
  const [voltarDoMural, setVoltarDoMural] = useState('home');
  const abrirMural = (origem: string) => { setVoltarDoMural(origem); setTela('oracoes'); };

  // Log de erro e relato do usuário rodam fora da árvore React (ver
  // errorLog.ts) e não têm como ler jogador/tela — empurra o contexto atual
  // a cada mudança para os dois saberem quem/onde estava quando algo quebrou.
  // O convidado do Ao Vivo renderiza fora da máquina de telas (ver o
  // early-return de liveJoinCode), então `tela` fica parada no que era antes —
  // e o log saía como 'splash'/'login' para erro que aconteceu no jogo.
  useEffect(() => {
    setErroContexto({ userId: jogador?.id || null, nome: jogador?.nome || null, email: jogador?.email || null, tela: liveJoinCode ? 'liveJoin' : tela });
  }, [jogador?.id, jogador?.nome, jogador?.email, tela, liveJoinCode]);

  // ===== Atualização automática =====
  // Checa se saiu versão nova ao abrir, ao voltar para o app e a cada 15 min.
  // Só marca a flag aqui; quem decide QUANDO aplicar é o efeito abaixo.
  useEffect(() => {
    let cancelado = false;
    const checar = async () => {
      if (document.visibilityState === 'hidden' || cancelado) return;
      const publicado = await buscarBuildPublicado();
      if (!cancelado && publicado && publicado !== BUILD_ID) setTemVersaoNova(true);
    };
    checar();
    document.addEventListener('visibilitychange', checar);
    window.addEventListener('focus', checar);
    const iv = setInterval(checar, INTERVALO_CHECAGEM_MS);
    return () => {
      cancelado = true;
      document.removeEventListener('visibilitychange', checar);
      window.removeEventListener('focus', checar);
      clearInterval(iv);
    };
  }, []);

  // Corte para o Firebase Hosting: busca o endereço novo (se o interruptor em
  // version.json estiver ligado) e mostra o aviso uma vez — a flag em
  // localStorage evita repetir a cada checagem de versão (a cada 15 min).
  useEffect(() => {
    let cancelado = false;
    buscarAvisoNovoEndereco().then(link => {
      if (cancelado || !link) return;
      setEnderecoAntigo(link);
      if (localStorage.getItem('avisoNovoEnderecoVisto')) return;
      localStorage.setItem('avisoNovoEnderecoVisto', '1');
      setInAppNotif({
        title: '📍 O endereço do app mudou',
        body: `Este link está sendo desativado. Você será levado para ${link} automaticamente.`,
        id: Date.now(),
      });
    });
    return () => { cancelado = true; };
  }, []);

  // Aplica só em tela segura, igual ao auto-update abaixo: no quiz (ou no
  // estudo/resultado) esperar evita jogar fora as respostas da rodada. Assim
  // que a pessoa chega numa tela sem trabalho em andamento — o que inclui a
  // Home, ou seja, todo mundo que abre o app do zero — ela é redirecionada
  // pro endereço novo em vez de continuar usando este.
  useEffect(() => {
    if (!enderecoAntigo || !telaPermiteReload(tela) || liveGameActive) return;
    const t = setTimeout(() => window.location.replace(enderecoAntigo), 1500);
    return () => clearTimeout(t);
  }, [enderecoAntigo, tela, liveGameActive]);

  // Aplica só em tela segura. No quiz (ou no estudo/resultado) espera: um reload
  // ali jogaria fora as respostas da rodada. Assim que a pessoa volta para uma
  // tela sem trabalho em andamento, a atualização entra sozinha.
  //
  // podeRecarregarDeNovo() é a trava do loop (ver version.ts): sem ela, um
  // cache teimoso do navegador (mais comum no Safari/iOS logo depois de um
  // deploy) faz o app recarregar pra sempre sem nunca abrir de verdade.
  useEffect(() => {
    // sugestaoAvulsa: não recarregar com a pessoa no meio de uma sugestão.
    if (!temVersaoNova || !telaPermiteReload(tela) || liveGameActive || sugestaoAvulsa || !podeRecarregarDeNovo()) return;
    const t = setTimeout(recarregar, 400);
    return () => clearTimeout(t);
  }, [temVersaoNova, tela, liveGameActive, sugestaoAvulsa]);

  // Deep link ?convite=<código da turma>: guarda no aparelho (sobrevive ao
  // login com Google) e limpa da URL. O cadastro (Config) aplica sozinho.
  useEffect(() => {
    const code = codigoDoLink(window.location.search);
    if (!code) return;
    guardarConvitePendente(code);
    window.history.replaceState({}, '', window.location.pathname);
  }, []);

  // Deep link ?dupla=<id>: guarda e limpa da URL (sobrevive ao login)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pairParam = params.get('dupla');
    if (pairParam) localStorage.setItem('pendingPairInvite', pairParam);
    if (pairParam) window.history.replaceState({}, '', window.location.pathname);
  }, []);

  // Deep link ?joinGame=<código>: guarda com timestamp (descarta após 6h —
  // sem validade, quem escaneou o QR uma vez cairia na tela de entrada toda
  // vez que abrisse o app depois) e limpa da URL. Ativa liveJoinCode direto
  // (não só localStorage): é o que faz o próximo render pular a tela toda.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinParam = params.get('joinGame');
    if (joinParam) {
      const codigo = joinParam.toUpperCase();
      localStorage.setItem('pendingLiveJoin', JSON.stringify({ code: codigo, ts: Date.now() }));
      window.history.replaceState({}, '', window.location.pathname);
      setLiveJoinCode(codigo);
      return;
    }
    try {
      const raw = localStorage.getItem('pendingLiveJoin');
      if (!raw) return;
      const { code, ts } = JSON.parse(raw);
      if (Date.now() - ts > 6 * 60 * 60 * 1000) { localStorage.removeItem('pendingLiveJoin'); return; }
      setLiveJoinCode(code);
    } catch {}
  }, []);

  const sairDoJogoAoVivo = () => {
    localStorage.removeItem('pendingLiveJoin');
    setLiveJoinCode(null);
  };

  // Carrega a dupla ativa quando há usuário matriculado
  useEffect(() => {
    if (!jogador?.id || !jogador?.locationId) { setActivePair(null); return; }
    getActivePair(jogador.id).then(setActivePair).catch(() => {});
  }, [jogador?.id, jogador?.locationId]);

  // ===== Assinatura ao vivo do progresso da semana =====
  // Base do ranking da semana e do de duplas. Enquanto a tela estiver aberta,
  // qualquer quiz concluído por qualquer pessoa aparece sem precisar recarregar.
  useEffect(() => {
    if (!jogador?.id || !licao?.semana || licao.isComingSoon) return;
    setWeekRows(gs('rankrows_' + licao.semana, []));
    let cancelado = false;
    let unsub: (() => void) | null = null;
    waitForAuthInit().then(user => {
      if (!user || cancelado) return;
      unsub = listenToWeekProgress(licao.semana, rows => {
        const linhas = aggregateWeekRanking(rows);
        setWeekRows(linhas);
        ss('rankrows_' + licao.semana, linhas);
      }, jogador?.turmaId);
    }).catch(e => console.error('assinatura da semana', e));
    return () => { cancelado = true; unsub?.(); };
  }, [jogador?.id, licao?.semana, jogador?.turmaId]);

  // Escalação das duplas do meu local, também ao vivo: dupla formada agora
  // entra no ranking na mesma hora (pairsPublic é escrito junto com pairs).
  useEffect(() => {
    if (!jogador?.id || !jogador?.locationId) { setPairRoster([]); return; }
    let cancelado = false;
    let unsub: (() => void) | null = null;
    waitForAuthInit().then(user => {
      if (!user || cancelado) return;
      unsub = listenToPairRoster(jogador.locationId, jogador.track || 'teen', setPairRoster);
    }).catch(e => console.error('assinatura das duplas', e));
    return () => { cancelado = true; unsub?.(); };
  }, [jogador?.id, jogador?.locationId, jogador?.track]);

  // Minha posição na semana acompanha a assinatura.
  // Devolve o MESMO objeto quando a posição não mudou: cada snapshot criava um
  // `prog` novo, e como ele é prop de quase toda tela, um sábado com 20 alunos
  // no quiz virava 40-80 renders da árvore inteira em vez de 20-40.
  useEffect(() => {
    if (!jogador?.id) return;
    setProg((prev: any) => {
      const pos = calcPos(weekRows, jogador.id, prev.xp || 0);
      return prev.pos === pos ? prev : { ...prev, pos };
    });
  }, [weekRows, jogador?.id]);

  // Resgata convite de dupla pendente (chegou por link) após login + matrícula
  useEffect(() => {
    const pid = localStorage.getItem('pendingPairInvite');
    if (!pid || !jogador?.id || !jogador?.locationId) return;
    getPairInvite(pid).then(inv => {
      if (inv && inv.status === 'pending') { setPendingInvite(inv); setTela('dupla'); }
      else localStorage.removeItem('pendingPairInvite');
    }).catch(() => {});
  }, [jogador?.id, jogador?.locationId]);

  const clearPendingInvite = () => { localStorage.removeItem('pendingPairInvite'); setPendingInvite(null); };

  // PWA fica dias em memória sem recarregar: quando uma nova semana começa,
  // avança a lição automaticamente para não salvar progresso na semana errada
  // A troca substitui `licao` e `prog`: feita no meio de um quiz, leva junto a
  // rodada em andamento (até ~700 XP) e ainda grava um diaAtual da semana velha
  // no doc da semana nova — que o mergeProgress depois PRESERVA, porque ele une
  // os dias. Mesma regra do auto-update: marca a pendência e espera tela segura.
  const activeSemanaRef = useRef<string>('');
  const [licaoPendente, setLicaoPendente] = useState<any>(null);
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'hidden') return;
      const active = getActiveLicao(jogador?.track);
      if (active.isComingSoon) return;                       // trilha ainda carregando
      if (!activeSemanaRef.current) { activeSemanaRef.current = active.semana; return; }
      if (active.semana === activeSemanaRef.current) return; // semana não virou
      activeSemanaRef.current = active.semana;
      if (jogador && licao && licao.semana < active.semana) setLicaoPendente(active);
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    const iv = setInterval(check, 60 * 60 * 1000);
    return () => { document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check); clearInterval(iv); };
  }, [licao, jogador]);

  // Aplica a virada assim que a pessoa sai da tela com trabalho em andamento.
  useEffect(() => {
    if (!licaoPendente || !telaPermiteReload(tela)) return;
    const nova = licaoPendente;
    setLicaoPendente(null);
    handleChangeLicao(nova);
  }, [licaoPendente, tela]);

  useEffect(() => {
    if (theme === 'auto') {
      document.documentElement.removeAttribute('data-theme');
      localStorage.removeItem('theme');
    } else {
      document.documentElement.setAttribute('data-theme', theme);
      localStorage.setItem('theme', theme);
    }
    // Bangers + Work Sans só existem nos temas Pop: quem nunca escolhe um
    // deles não baixa nem um byte dessas fontes.
    if (theme.startsWith('mvp') && !document.getElementById('fontes-pop')) {
      const link = document.createElement('link');
      link.id = 'fontes-pop';
      link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=Bangers&family=Work+Sans:wght@400;700;800&display=swap';
      document.head.appendChild(link);
    }
  }, [theme]);

  // Som de navegação num lugar só. O Ranking fica de fora porque o rufar já
  // toca em loadLatestRanking; voltar ao Início sem ser pelo menu é "voltar".
  const telaAnterior = useRef(tela);
  const viaMenu = useRef(false);
  useEffect(() => {
    const antes = telaAnterior.current;
    telaAnterior.current = tela;
    const menu = viaMenu.current;
    viaMenu.current = false;
    if (antes === tela || antes === 'splash' || antes === 'login' || tela === 'ranking') return;
    if (tela === 'estudo') playSound('praticar');
    else if (menu) playSound('aba');
    else if (tela === 'home') playSound('voltar');
  }, [tela]);
  const peloMenu = (fn: () => void) => () => { viaMenu.current = true; fn(); };

  // Compatível com o cache antigo: teen (histórico de todos) mantém a chave
  // legada `prog_${semana}`; trilhas novas ganham a trilha na chave.
  const semKey = (l: any, track?: string) => 'prog_' + (track && track !== 'teen' ? track + '_' : '') + (l?.semana || 'w');
  // Último carimbo de correção de admin que ESTE aparelho já honrou.
  const zeraKey = (l: any, track?: string) => 'zerado_' + (track && track !== 'teen' ? track + '_' : '') + (l?.semana || 'w');

  // Junta o progresso local com o do servidor. Normalmente MESCLA (ver
  // mergeProgress): progresso que nunca sincronizou não pode ser apagado por
  // um login. A exceção é a correção de admin — quando o doc do servidor traz
  // um `zeradoEm` que este aparelho ainda não viu, o local é DESCARTADO. Sem
  // isso a mescla pegaria o maior XP e a união dos dias, e o próximo login do
  // aluno desfaria a correção em silêncio, sem ninguém entender por quê.
  const conciliarProgresso = (local: any, dbProg: any, l: any, track?: string) => {
    const carimbo = dbProg?.zeradoEm;
    if (carimbo && gs(zeraKey(l, track), null) !== carimbo) {
      ss(zeraKey(l, track), carimbo);
      return {
        corrigido: true,
        base: {
          xp: dbProg.xp || 0, streak: dbProg.streak || 0,
          done: dbProg.done || [], history: dbProg.history || {},
          liberados: dbProg.liberados || [],
        },
      };
    }
    const merged = mergeProgress(local, dbProg);
    return {
      corrigido: false,
      base: merged
        ? { xp: merged.xp, streak: merged.streak, done: merged.done || [], history: merged.history || {}, liberados: dbProg?.liberados || [] }
        : null,
    };
  };

  useEffect(() => {
    if (inAppNotif) {
      const timer = setTimeout(() => setInAppNotif(null), 8000);
      return () => clearTimeout(timer);
    }
  }, [inAppNotif]);

  useEffect(() => {
    let unmounted = false;
    const initApp = async () => {
      clearStaleCache();
      const j = gs('jogador');
      // O auth não depende do conteúdo da trilha (a trilha sai do cache local),
      // então as duas viagens de rede saem juntas em vez de uma esperar a outra.
      // O .catch vazio só marca a promessa como tratada para o caso de o fluxo
      // abaixo nunca chegar a aguardá-la; o erro real continua sendo tratado
      // pelo try/catch que a aguarda.
      const authInit = waitForAuthInit();
      authInit.catch(() => {});
      // O conteúdo da trilha é carregado sob demanda: sem esperar por ele aqui,
      // getActiveLicao veria uma lista vazia e cairia no placeholder "Em breve".
      await loadTrackLessons(j?.track);
      if (unmounted) return;
      // Auto-switch to current week's lesson; keep saved only if it's the same week or a future week
      let l = licaoDoAparelho(j?.track);
      ss(licaoKey(j?.track), l);
      setLicao(l);

      if (unmounted) return;

      let hasLocation = !!j?.locationId;
      let temTurma = !!j?.turmaId;

      if (j) {
        setJogador(j);

        const initialTrack = j?.track || 'teen';
        let p = gs(semKey(l, initialTrack), PROG0);
        try {
          const user = await authInit;
          if (user) {
            if (user.uid !== j.id) {
               localStorage.removeItem('jogador');
               window.location.reload();
               return;
            }
            const dbUser = await getUser(j.id);
            if (dbUser) {
               if (dbUser.bloqueado) {
                 await logout();
                 localStorage.removeItem('jogador');
                 if (!unmounted) {
                   setTela('login');
                   setInAppNotif({ title: '🚫 Conta bloqueada', body: 'Sua conta foi bloqueada. Entre em contato com o administrador.', id: Date.now() });
                 }
                 return;
               }
               const updatedJ = { ...j, ...dbUser };
               if (j.avatar?.startsWith('data:') && !dbUser.avatar?.startsWith('data:')) {
                 updatedJ.avatar = j.avatar;
                 saveUser(updatedJ).catch(console.error);
               }
               setJogador(updatedJ);
               ss('jogador', updatedJ);
               hasLocation = !!updatedJ.locationId;
               temTurma = !!updatedJ.turmaId;
            }
            const track = dbUser?.track || initialTrack;
            // O cache local do aparelho (jogador.track, lido acima como
            // initialTrack) pode estar para trás do Firestore — ex.: o
            // professor trocou de trilha noutro aparelho. Sem recalcular
            // aqui, `licao` fica presa na trilha velha (lição, Ranking e
            // Painel Admin errados) e sem jeito de corrigir na tela: uma vez
            // que o estado alcança a trilha certa, handleSwitchTrack não faz
            // nada ao clicar de novo na mesma trilha.
            if (track !== initialTrack) {
              await loadTrackLessons(track);
              l = licaoDoAparelho(track);
              ss(licaoKey(track), l);
              if (!unmounted) setLicao(l);
            }
            const dbProg = await getProgress(j.id, l.semana, track);
            // Mescla com o local em vez de SOBRESCREVER: sem isso, um quiz que
            // terminou mas não chegou à nuvem (falha de rede, ou o bug de regra
            // que apagava toda gravação com locationId) seria APAGADO aqui no
            // próximo login, porque o servidor tinha a versão mais velha.
            const { base, corrigido } = conciliarProgresso(p, dbProg, l, track);
            if (base) {
              p = base;
              ss(semKey(l, track), p);
              // Servidor ficou pra trás do que o merge revelou? Sobe a versão
              // completa — é o que efetivamente RECUPERA o quiz perdido.
              // Depois de uma correção de admin, não: subir aqui devolveria
              // exatamente o que o admin acabou de tirar.
              if (!corrigido && dbUser && (p.done.length > (dbProg?.done?.length || 0) || p.xp > (dbProg?.xp || 0))) {
                saveProgress(p, l.semana, j.id, dbUser.nome || j.nome, dbUser.avatar || j.avatar, l.trimestre, track, !!dbUser.isAdmin, !!dbUser.isGuest, !!dbUser.isProfessor, dbUser.locationId, dbUser.turmaId).catch(console.error);
              }
            }

            // Also sync previous lesson's local progress if it never reached Firestore
            if (dbUser) {
              const allVisible = (getTrackLessons(track) as any[]).filter((x: any) => !x.isAdminOnly);
              const curIdx = allVisible.findIndex((x: any) => x.semana === l.semana);
              if (curIdx > 0) {
                const prevL = allVisible[curIdx - 1];
                const prevLocal = gs(semKey(prevL, track), null);
                if (prevLocal && (prevLocal.xp > 0 || (prevLocal.done?.length ?? 0) > 0)) {
                  getProgress(j.id, prevL.semana, track).then(prevDb => {
                    if (!prevDb) saveProgress(prevLocal, prevL.semana, j.id, dbUser.nome || j.nome, dbUser.avatar || j.avatar, prevL.trimestre, track, !!dbUser.isAdmin, !!dbUser.isGuest, !!dbUser.isProfessor, dbUser.locationId, dbUser.turmaId).catch(console.error);
                  }).catch(console.error);
                }
              }
            }
          } else {
             localStorage.removeItem('jogador');
             window.location.reload();
             return;
          }
        } catch(e) {
          console.error("Error loading progress:", e);
        }

        if (unmounted) return;
        // pos é recalculada pela assinatura da semana assim que ela chega
        setProg({ ...p, pos: calcPos(weekRows, j.id, p.xp || 0) });
        // Dia feito offline, em outro aparelho ou troca de trilha: ao abrir, o
        // Muse volta a ver o que está no servidor.
        if (j.isAdmin) atualizarMuse(j.id, j.track || 'teen').catch(console.error);
      }

      if (!unmounted) {
        // Convite pendente de quem já tem conta e ainda não tem turma: vai
        // direto ao Perfil, onde o código aparece pronto para usar.
        const conviteParaQuemJaTemConta = !!lerConvitePendente() && hasLocation && !temTurma;
        setTela(j ? (hasLocation && !conviteParaQuemJaTemConta ? 'home' : 'config') : 'login');
      }
    };

    initApp();
    return () => { unmounted = true; };
  }, []);

  const handleLogin = async (j: any) => {
    await loadTrackLessons(j?.track);
    const l = licaoDoAparelho(j?.track);
    ss(licaoKey(j?.track), l);
    setLicao(l);

    let p = gs(semKey(l, j?.track), PROG0);

    try {
      const dbUser = await getUser(j.id);
      if (dbUser?.bloqueado) {
        await logout();
        localStorage.removeItem('jogador');
        setTela('login');
        setInAppNotif({ title: '🚫 Conta bloqueada', body: 'Sua conta foi bloqueada. Entre em contato com o administrador.', id: Date.now() });
        return;
      }
      // Puxa papéis/config definidos no servidor (isProfessor, isAdmin, isGuest…)
      // que o perfil vindo do login do Google não conhece — senão o professor
      // fica sem poderes logo após logar (só voltavam ao recarregar a página).
      if (dbUser) {
        j = { ...j, ...dbUser };
        ss('jogador', j);
      }
      await saveUser(j);

      const dbProg = await getProgress(j.id, l.semana, j?.track || 'teen');
      // Mescla em vez de sobrescrever — mesmo motivo do boot: progresso local
      // não sincronizado (falha de rede, ou o bug de regra que travava toda
      // gravação com locationId) não pode ser apagado por login.
      const { base, corrigido } = conciliarProgresso(p, dbProg, l, j?.track);
      if (base) {
        p = base;
        ss(semKey(l, j?.track), p);
        if (!corrigido && (p.done.length > (dbProg?.done?.length || 0) || p.xp > (dbProg?.xp || 0))) {
          saveProgress(p, l.semana, j.id, j.nome, j.avatar, l.trimestre, j?.track || 'teen', !!j.isAdmin, !!j.isGuest, !!j.isProfessor, j.locationId, j.turmaId).catch(console.error);
        }
      }
    } catch(e) {
      console.error("Error saving user profile or loading progress:", e);
    }
    setJogador(j);

    setProg({ ...p, pos: calcPos(weekRows, j.id, p.xp || 0) });
    if (j.isNew) delete j.isNew;
    ss('jogador', j);
    setTela(j.locationId && !(lerConvitePendente() && !j.turmaId) ? 'home' : 'config');
  };

  const handleDoneQuiz = async (res: any) => {
    setResultado(res);
    const l = licao || getActiveLicao(jogador?.track);

    let dbLicaoData = null;
    try {
      const selectedLicaoData = getTrackLessons(jogador?.track).find((x:any) => x.semana === l.semana);
      if (selectedLicaoData) {
        dbLicaoData = selectedLicaoData.dias.find((d: any) => d.id === diaAtual.id)?.data;
      }
    } catch(e) {}

    let readingXP = 0;
    // Dia liberado pelo admin: refazer vale 100%, não os 75% de quem atrasou.
    // A liberação é CONSUMIDA aqui — vale para uma volta, não para sempre.
    const liberado = (prog.liberados || []).includes(diaAtual.id);
    const isRepeat = prog.done.includes(diaAtual.id);
    // Anti-fraude: reabrir o quiz do dia sem terminar (2ª tentativa em diante)
    // zera o XP daquele dia ao concluir — ver Quiz em components.tsx. A 1ª
    // reabertura é perdoada (bateria, ligação, aba fechada sem querer), e a
    // punição não vale para dia já concluído (isRepeat): ali não há XP novo.
    // Nem para dia liberado pelo admin: o contador de tentativas é local e
    // por data, então quem já tinha aberto o quiz daquele dia chegava ao
    // "refazer 100%" já contado como reinício e terminava com 0 XP.
    const punido = !isRepeat && !liberado && !!res.reiniciado;
    if (punido) {
      res.xpTotal = 0;
    } else if (!isRepeat) {
      readingXP = Math.round(100 * (dbLicaoData || diaAtual.data ? getRecencyMult(dbLicaoData || diaAtual.data, liberado) : 1.0));
      res.xpTotal += readingXP;
    }

    const novaDone = isRepeat ? prog.done : [...prog.done, diaAtual.id];
    const novoXP = isRepeat ? prog.xp : prog.xp + res.xpTotal;
    const novoStreak = isRepeat ? prog.streak : prog.streak + 1;

    const np = {
      ...prog,
      xp: novoXP,
      streak: novoStreak,
      done: novaDone,
      liberados: (prog.liberados || []).filter((d: number) => d !== diaAtual.id),
      history: { ...prog.history, [diaAtual.id]: {
         ...prog.history[diaAtual.id],
         xp: isRepeat ? (prog.history[diaAtual.id]?.xp || 0) : res.xpTotal,
         acertos: isRepeat ? (prog.history[diaAtual.id]?.acertos || 0) : res.acertos,
         // Data em que a pessoa REALMENTE estudou — é o que a ofensiva conta.
         // Sem isto, quem põe três dias atrasados em dia numa tarde só ganhava
         // a sequência das datas da lição, e quem estuda todo dia adiantado
         // aparecia sem ofensiva nenhuma. Só na primeira conclusão: refazer um
         // dia não inventa um dia de estudo novo.
         //
         // emHora: o horário (HH:mm) do mesmo instante — não decide nada hoje
         // (a régua de "dia certo" continua sendo só a data), mas é o que os
         // relatórios de temporada futuros vão precisar para responder "que
         // horas a turma estuda" sem depender de outro backfill depois.
         ...(isRepeat ? {} : { emISO: hojeLocalISO(), emHora: agoraLocalHora() }),
         // Refeito depois da liberação do admin: o atraso foi perdoado. Sem
         // esta marca, a liberação (consumida logo abaixo) sumia e o sorteio
         // semanal via só um emISO fora da data — o aluno perdia o sorteio
         // justamente no dia que o admin quis devolver.
         ...(liberado && !isRepeat ? { liberado: true } : {}),
         ...(punido ? { reiniciado: true } : {})
      } }
    };
    res.punido = punido;

    // Sem remendo otimista na lista: o save dispara a assinatura e o ranking
    // de todo mundo (inclusive o meu) chega atualizado em seguida.
    ss(semKey(l, jogador?.track), np);
    setProg({ ...np, pos: calcPos(weekRows, jogador.id, novoXP) });

    // Mostra o resultado imediatamente; sync com a nuvem roda em segundo plano
    setTela('resultado');

    (async () => {
      try {
         const user = await waitForAuthInit();
         if (user) {
            await saveProgress(np, l.semana, jogador.id, jogador.nome, jogador.avatar, l.trimestre, jogador?.track || 'teen', !!jogador.isAdmin, !!jogador.isGuest, !!jogador.isProfessor, jogador.locationId, jogador.turmaId);
            if (jogador.isAdmin) atualizarMuse(jogador.id, jogador.track || 'teen').catch(console.error);
         }
      } catch(e) {
         console.error("Error updating online progress:", e);
         setInAppNotif({ title: '⚠️ Progresso não sincronizado', body: 'Seu progresso foi salvo localmente, mas não chegou à nuvem. Verifique sua conexão.', id: Date.now() });
      }
    })();
  };

  const handleLogout = async () => {
    localStorage.removeItem('jogador');
    try {
      await logout();
    } catch(e) {
      console.error("Logout error", e);
    }
    setJogador(null);
    setTela('login');
  };

  const [rankingType, setRankingType] = useState('week');

  // Campanha: leitura sob demanda, memorizada por temporada. Trocar entre
  // Minha Trilha / Meu Local / Geral / Duplas não custa leitura nenhuma —
  // os quatro saem do mesmo conjunto de linhas.
  // Semanas que compõem a campanha. A busca é por elas (e não pelo trimestre)
  // porque 'week' existe em todo doc de progresso — 'trimestre' é opcional e
  // falta nos docs mais antigos, que sumiriam do acumulado sem dar erro.
  const semanasDaCampanha = (trimestre: string) =>
    (getTrackLessons(jogador?.track) as any[])
      .filter(l => !l.isAdminOnly && l.trimestre === trimestre)
      .map(l => l.semana);

  const loadSeason = async (trimestre: string, forcar = false) => {
    if (!trimestre) return;
    if (!forcar && seasonTrimestre === trimestre) return;
    const semanas = semanasDaCampanha(trimestre);
    if (!semanas.length) return;
    setSeasonLoading(true);
    try {
      const user = await waitForAuthInit();
      if (user) {
        setSeasonRows(await getSeasonProgress(semanas));
        setSeasonTrimestre(trimestre);
      }
    } catch (e) {
      console.error('carregar campanha', e);
    }
    setSeasonLoading(false);
  };

  // A semana inteira (todas as turmas), lida SOB DEMANDA — só quando alguém
  // abre a aba Geral ou o ranking de duplas. A assinatura ao vivo é a da
  // turma; esta é a foto do resto, e não fica pendurada custando leitura.
  //
  // As duplas precisam dela porque um par é formado por local+trilha, não por
  // turma: com duas turmas de adolescentes na mesma igreja, um par pode
  // atravessar turmas, e as linhas da turma deixariam metade do par de fora.
  const [weekGeralRows, setWeekGeralRows] = useState<any[]>([]);
  const [weekGeralSemana, setWeekGeralSemana] = useState('');
  const [weekGeralLoading, setWeekGeralLoading] = useState(false);

  const loadWeekGeral = async (semana: string, forcar = false) => {
    if (!semana) return;
    if (!forcar && weekGeralSemana === semana) return;
    setWeekGeralLoading(true);
    try {
      const user = await waitForAuthInit();
      if (user) {
        setWeekGeralRows(await getWeeklyRanking(semana));
        setWeekGeralSemana(semana);
      }
    } catch (e) {
      console.error('carregar semana geral', e);
    }
    setWeekGeralLoading(false);
  };

  const loadLatestRanking = (type: string = 'week', licaoArg?: any) => {
    setRankingType(type);
    const l = licaoArg || licao || getActiveLicao(jogador?.track);
    playSound('ranking');
    setTela('ranking');
    // A semana da própria turma já está assinada; o resto busca.
    if (type === 'weekGeral' || type === 'duplasSemana') loadWeekGeral(l.semana);
    else if (type !== 'week') loadSeason(l.trimestre);
  };

  // Minha dupla entra na escalação mesmo antes do backfill espelhar duplas
  // antigas em pairsPublic — quem formou a dupla nunca fica de fora.
  const rosterComMinha = useMemo(() => {
    if (!activePair?.userA || !activePair?.userB) return pairRoster;
    if (pairRoster.some((p: any) => p.id === activePair.id)) return pairRoster;
    return [...pairRoster, {
      id: activePair.id,
      aId: activePair.userA, aNome: activePair.userAName, aAvatar: activePair.userAAvatar,
      bId: activePair.userB, bNome: activePair.userBName, bAvatar: activePair.userBAvatar,
    }];
  }, [pairRoster, activePair]);

  // A lista exibida é sempre derivada das linhas ao vivo — nada de estado
  // paralelo que possa ficar velho. A semana corrente é sobreposta às linhas da
  // campanha, então o total acumulado também reflete o quiz de agora há pouco.
  const ranking = useMemo(() => {
    const semana = licao?.semana;
    const meuLocal = jogador?.locationId;
    const minhaTrilha = jogador?.track || 'teen';
    if (rankingType === 'week') return weekRows;
    // Enquanto a foto da semana inteira não chega, as linhas da turma servem:
    // lista parcial é melhor que lista vazia, e ela se completa sozinha.
    const geral = weekGeralSemana === semana && weekGeralRows.length ? weekGeralRows : weekRows;
    if (rankingType === 'weekGeral') return geral;
    if (rankingType === 'duplasSemana') return buildPairWeekRanking(rosterComMinha, geral);
    const campanha = mergeLiveWeek(seasonRows, weekRows, semana);
    switch (rankingType) {
      case 'trilha': return aggregateSeasonRanking(campanha, { locationId: meuLocal, track: minhaTrilha });
      case 'geral': return aggregateSeasonRanking(campanha, { locationId: meuLocal });
      // 'season' cai no default: sem recorte (um local, uma trilha)
      case 'duplasCampanha': return buildPairSeasonRanking(rosterComMinha, campanha);
      default: return aggregateSeasonRanking(campanha);
    }
  }, [rankingType, weekRows, weekGeralRows, weekGeralSemana, seasonRows, rosterComMinha, licao?.semana, jogador?.locationId, jogador?.track]);

  const handleChangeLicao = async (newLicao: any, trackOverride?: string) => {
    const track = trackOverride || jogador?.track || 'teen';
    ss(licaoKey(track), newLicao);
    setLicao(newLicao);

    let p = gs(semKey(newLicao, track), PROG0);

    setProg({ ...p, pos: calcPos(weekRows, jogador.id, p.xp || 0) });

    try {
      const user = await waitForAuthInit();
      if (user) {
        const dbProg = await getProgress(jogador.id, newLicao.semana, track);
        // Mesma conciliação do boot. Antes era um mergeProgress puro: o dia
        // que o admin zerou e liberou numa semana anterior voltava do cache
        // do aparelho como concluído (e era reenviado ao servidor, desfazendo
        // a correção), e `liberados` ficava de fora, sem os 100% no refazer.
        const { base, corrigido } = conciliarProgresso(p, dbProg, newLicao, track);
        if (base) {
          p = base;
          ss(semKey(newLicao, track), p);
          if (!corrigido && (p.done.length > (dbProg?.done?.length || 0) || p.xp > (dbProg?.xp || 0))) {
            saveProgress(p, newLicao.semana, jogador.id, jogador.nome, jogador.avatar, newLicao.trimestre, track, !!jogador.isAdmin, !!jogador.isGuest, !!jogador.isProfessor, jogador.locationId, jogador.turmaId).catch(console.error);
          }
        }

        setProg({ ...p, pos: calcPos(weekRows, jogador.id, p.xp || 0) });
      }
    } catch(e) {
      console.error(e);
    }
  };

  // Admin/professor podem alternar a própria trilha livremente (uso próprio:
  // testar/acompanhar outras trilhas). Diferente de handleUpdateConfig — aqui
  // o progresso/ranking em tela são recarregados para a trilha nova, em vez
  // de salvar o progresso da trilha antiga sob a chave da trilha nova.
  const handleSwitchTrack = async (newTrack: string) => {
    if (!jogador || (!jogador.isAdmin && !jogador.isProfessor) || newTrack === jogador.track) return;
    const novoJ = { ...jogador, track: newTrack };
    try {
      const user = await waitForAuthInit();
      if (user) await saveUser(novoJ);
    } catch (e) {
      console.error(e);
      alert('Erro ao trocar de trilha. Verifique sua conexão e tente novamente.');
      return;
    }
    setJogador(novoJ);
    ss('jogador', novoJ);
    await loadTrackLessons(newTrack);
    await handleChangeLicao(getActiveLicao(newTrack), newTrack);
  };

  const handleLogoTap = () => {
    const n = logoTaps + 1;
    setLogoTaps(n);
    if (n >= 7) {
      setLogoTaps(0);
      setTela('admin');
    }
  };

  const handleSaveStudy = async (nota: string, hl: any) => {
    const l = licao || getActiveLicao(jogador?.track);
    const diaHist = prog.history[diaAtual.id] || {};
    // nota/hl ficam no state/localStorage (device-local, ok); no Firestore vão
    // para studyNotes (privado). saveProgress já remove nota/hl do progress público.
    const np = {
      ...prog,
      history: { ...prog.history, [diaAtual.id]: { ...diaHist, nota, hl } }
    };
    ss(semKey(l, jogador?.track), np);
    setProg(np);
    try {
      const user = await waitForAuthInit();
      if (user) {
        await saveProgress(np, l.semana, jogador.id, jogador.nome, jogador.avatar, l.trimestre, jogador?.track || 'teen', !!jogador.isAdmin, !!jogador.isGuest, !!jogador.isProfessor, jogador.locationId, jogador.turmaId);
        await saveStudyNote(jogador.id, l.semana, jogador?.track || 'teen', diaAtual.id, nota, hl);
      }
    } catch(e) {
      console.error(e);
      setInAppNotif({ title: '⚠️ Progresso não sincronizado', body: 'Seu progresso foi salvo localmente, mas não chegou à nuvem. Verifique sua conexão.', id: Date.now() });
    }
  };

  const handleUpdateConfig = async (novoJ: any) => {
    setJogador(novoJ);
    ss('jogador', novoJ);

    try {
      const user = await waitForAuthInit();
      if (user) await saveUser(novoJ);
    } catch(e) {
      console.error(e);
      alert('Erro ao salvar perfil. Verifique sua conexão e tente novamente.');
      return;
    }

    try {
      const user = await waitForAuthInit();
      if (user) {
        // Recalcula a lição ativa se a trilha mudou nesse save (ex: 1º cadastro
        // escolhendo a trilha) — senão `licao` ficaria com a trilha antiga/placeholder.
        const trackChanged = (jogador?.track || 'teen') !== (novoJ.track || 'teen');
        if (trackChanged) await loadTrackLessons(novoJ.track);
        const l = (!trackChanged && licao) || getActiveLicao(novoJ.track);
        await saveProgress(prog, l.semana, novoJ.id, novoJ.nome, novoJ.avatar, l.trimestre, novoJ.track || 'teen', !!novoJ.isAdmin, !!novoJ.isGuest, !!novoJ.isProfessor, novoJ.locationId, novoJ.turmaId);
      }
    } catch(e) { console.error(e); }

    setTela('home');
  };

  // Convidado do Modo Ao Vivo: renderiza aqui, antes de qualquer gate de
  // login/boot. Não toca em nada abaixo (perfil, lição, progresso).
  if (liveJoinCode) return (
    <React.Suspense fallback={<CarregandoAoVivo />}>
      <LiveJoin code={liveJoinCode} onExit={sairDoJogoAoVivo} onActiveChange={setLiveGameActive} />
    </React.Suspense>
  );

  if (sugestaoAvulsa) return (
    <SugestaoAvulsa onAbrirApp={() => { window.history.replaceState({}, '', window.location.pathname); setSugestaoAvulsa(false); }} />
  );

  if (tela === 'splash') return <Splash />;
  if (tela === 'login') return <Login onLogin={handleLogin} />;
  if (!jogador || !licao) return <div style={{display:'flex',alignItems:'center',justifyContent:'center',height:'100dvh',color:'var(--mut)'}}>Carregando...</div>;

  const abrirDia = (d: any) => {
    setDiaAtual(d);
    setTela('estudo');
    getDayOverride(jogador?.track || 'teen', licao.semana, d.id).then(ov => { if (ov) setDiaAtual((cur: any) => (cur && cur.id === d.id) ? { ...cur, ...ov } : cur); }).catch(() => {});
  };
  // Sem isto o Praticar (botão central do menu) só aparecia depois de abrir
  // um dia pela trilha — ao abrir o app, o destaque da barra sumia.
  const diaDeHoje = licao.dias?.length ? licao.dias.find((d: any) => d.id === getDiaId(licao.dias)) : null;

  return (
    <>
      {/* Luz de fundo da identidade. Fica fora da máquina de telas para não
          remontar (e reiniciar a animação) a cada troca de tela. */}
      <div className="blobs" aria-hidden="true"><div className="blob b1" /><div className="blob b2" /><div className="blob b3" /></div>

      {/* Botão flutuante de "reportar problema" — fica fora da máquina de
          telas (como os blobs) para aparecer em todo módulo já logado, sem
          remontar a cada troca de tela. Sobe acima da bot-nav quando ela
          existe; nas telas sem nav (quiz/liveHost) fica na mesma altura. */}
      <button
        onClick={() => setShowReportFAB(true)}
        aria-label="Reportar um problema"
        title="Reportar um problema"
        style={{
          position:'fixed', right:14, bottom:'calc(96px + env(safe-area-inset-bottom))',
          width:48, height:48, borderRadius:'50%', border:'1px solid var(--b3)',
          background:'var(--panel-bg)', backdropFilter:'blur(12px)', WebkitBackdropFilter:'blur(12px)',
          display:'flex', alignItems:'center', justifyContent:'center', fontSize:22,
          boxShadow:'0 8px 22px rgba(0,0,0,.35)', zIndex:300, cursor:'pointer', padding:0,
        }}
      >🐞</button>
      {showReportFAB && <ReportarProblemaModal onClose={() => setShowReportFAB(false)} />}

      {tela === 'home' && <Home jogador={jogador} licao={licao} prog={prog} onEstudo={abrirDia} onRanking={() => loadLatestRanking('week')} onRankingSemana={async (l: any) => { if (l.semana !== licao.semana) await handleChangeLicao(l); loadLatestRanking('week', l); }} onConfig={() => setTela('config')} onAdmin={() => setTela('admin')} onChangeLicao={handleChangeLicao} />}
      {tela === 'estudo' && diaAtual && <Estudo dia={diaAtual} prog={prog} jogador={jogador} semana={licao.semana} activePair={activePair} onSaveStudy={handleSaveStudy} onDayUpdated={(d: any) => setDiaAtual(d)} onQuiz={() => ehContaMuse(jogador?.email) ? setInAppNotif({ title: '🔒 Quiz bloqueado para o Muse', body: 'Quem responde o quiz é a própria pessoa, na conta dela.', id: Date.now() }) : setTela('quiz')} onBack={() => setTela('home')} onMural={() => abrirMural('estudo')} />}
      {tela === 'quiz' && diaAtual && <Quiz dia={diaAtual} liberado={(prog.liberados || []).includes(diaAtual.id)} onDone={handleDoneQuiz} onBack={() => setTela('estudo')} />}
      {tela === 'resultado' && resultado && <Resultado res={resultado} dia={diaAtual} prog={prog} onRanking={() => loadLatestRanking('week')} onHome={() => setTela('home')} onMural={() => abrirMural('resultado')} />}
      {tela === 'ranking' && <Ranking jogador={jogador} ranking={ranking} prog={prog} type={rankingType} onChangeType={loadLatestRanking} onBack={() => setTela('home')} licao={licao} rankingLoading={seasonLoading || weekGeralLoading} onRefresh={() => loadSeason(licao.trimestre, true)} onSorteador={(jogador?.isAdmin || jogador?.isProfessor) ? (l: any) => { setLicaoDoSorteio(l || null); setVoltarDoSorteio('ranking'); setTela('sorteador'); } : undefined} onTelao={(jogador?.isAdmin || jogador?.isProfessor) ? abrirTelao : undefined} />}
      {tela === 'admin' && <Admin licao={licao} jogador={jogador} onBack={() => setTela('home')} onModoAoVivo={() => setTela('liveHost')} onSorteador={() => { setLicaoDoSorteio(null); setVoltarDoSorteio('home'); setTela('sorteador'); }} onApresentacao={() => setTela('apresentacao')} onTelao={() => abrirTelao(licao)} />}
      {tela === 'liveHost' && (
        <React.Suspense fallback={<CarregandoAoVivo />}>
          <LiveHost licao={licao} jogador={jogador} onBack={() => setTela('admin')} onActiveChange={setLiveGameActive} />
        </React.Suspense>
      )}
      {tela === 'config' && <Config jogador={jogador} onSave={handleUpdateConfig} onSwitchTrack={handleSwitchTrack} onBack={() => setTela('home')} onLogout={handleLogout} theme={theme} onThemeChange={setTheme} />}
      {tela === 'sorteador' && <Sorteador licao={licaoDoSorteio || licao} jogador={jogador} onBack={() => { setTela(voltarDoSorteio); setVoltarDoSorteio('home'); }} />}
      {tela === 'apresentacao' && <Apresentacao licao={licao} jogador={jogador} onBack={() => setTela('admin')} />}
      {licaoDoTelao && jogador && <TelaoAoVivo licao={licaoDoTelao} jogador={jogador} onSair={fecharTelao} />}
      {tela === 'oracoes' && <MuralOracoes jogador={jogador} onBack={() => setTela(voltarDoMural)} />}
      {tela === 'dupla' && <Dupla jogador={jogador} licao={licao} prog={prog} weekRows={weekRows} activePair={activePair} pendingInvite={pendingInvite} onPairChange={setActivePair} onClearPending={clearPendingInvite} onBack={() => setTela('home')} onRankingDuplas={() => loadLatestRanking('duplasSemana')} />}
      {tela === 'home' && <div onClick={handleLogoTap} style={{position:'fixed',top:0,left:0,width:55,height:55,zIndex:500,opacity:0,cursor:'default'}} />}

      {!['splash', 'login', 'quiz', 'liveHost'].includes(tela) && !(tela === 'config' && !jogador.locationId) && (
        <BottomNav
          active={tela}
          jogador={jogador}
          diaAtual={diaAtual || diaDeHoje}
          onHome={peloMenu(() => setTela('home'))}
          onRanking={() => loadLatestRanking('week')}
          onEstudo={() => (diaAtual ? setTela('estudo') : diaDeHoje && abrirDia(diaDeHoje))}
          onConfig={peloMenu(() => setTela('config'))}
          onDupla={peloMenu(() => setTela('dupla'))}
          onMural={peloMenu(() => abrirMural('home'))}
        />
      )}

      {temVersaoNova && !telaPermiteReload(tela) && (
        <div style={{position:'fixed', bottom:16, left:'50%', transform:'translateX(-50%)', zIndex:9997,
                     background:'var(--notif-bg)', border:'1px solid var(--notif-border)', borderRadius:14,
                     padding:'10px 16px', fontSize:12, color:'var(--txt2)', fontFamily:'Poppins,sans-serif',
                     fontWeight:700, boxShadow:'0 8px 24px rgba(0,0,0,.3)', maxWidth:'90%', textAlign:'center'}}>
          ⬆️ Versão nova pronta — atualiza sozinho quando você terminar
        </div>
      )}

      {inAppNotif && (
        <div style={{
           position: 'fixed',
           top: 20,
           left: '50%',
           transform: 'translateX(-50%)',
           background: 'var(--notif-bg)',
           border: '1px solid var(--notif-border)',
           padding: '16px 20px',
           borderRadius: 16,
           zIndex: 9999,
           boxShadow: '0 8px 30px rgba(0,0,0,0.35)',
           display: 'flex',
           flexDirection: 'column',
           minWidth: 300,
           maxWidth: '90%',
           animation: 'fadeInDown 0.4s ease-out forwards'
        }}>
           <div style={{display:'flex', justifyContent:'space-between', alignItems:'flex-start'}}>
              <div>
                 <div style={{fontSize: 14, fontWeight: 800, color: 'var(--gold)', marginBottom: 4, fontFamily:'Poppins,sans-serif'}}>{inAppNotif.title}</div>
                 <div style={{fontSize: 13, color: 'var(--txt2)', lineHeight: 1.4}}>{inAppNotif.body}</div>
              </div>
              <button
                onClick={() => setInAppNotif(null)}
                style={{background:'none', border:'none', color:'var(--mut)', fontSize: 18, cursor:'pointer', padding: '0 0 0 12px'}}
              >
                ✕
              </button>
           </div>
        </div>
      )}
    </>
  );
}
