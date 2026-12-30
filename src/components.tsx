import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { getTrackLessons, loadTrackLessons, isTrackLoaded, getTrackLessonsComHistorico, loadTrackLessonsComHistorico } from './data';
import { planejarBackfill, planejarMovimentacao } from './backfillTurmas';
import { gs, ss, uid, embaralhar, xpSpeed, getRecencyMult, getDiaId, getMsgRes, calcPos, PROG0, shareApp, playSound, somLigado, formatDiaSemana, dataCurta, getAudioCtx, computeRealStreak, hojeLocalISO, pairDias, pairSolo, pairSincronia, fmtDias, firstName, pairNome, DatasEstudo, precarregarSorteioTambor, tocarSorteioTambor, isRankingHidden, PREFIXO_TURMA_MISTA, ehCodigoDeTurmaMista, podeEscolherJovemAdulto, ehRankingMisto, lerConvitePendente, limparConvitePendente, linkDoConvite } from './utils';
import { montarResumoTemporada, ResumoTemporada, semanaTodaNoDia, diasEmAtraso, AlunoComAtraso, DiaAtrasado, situacaoSorteioSemanal, SituacaoSorteioSemanal } from './relatorioTemporada';
import { partirEmVersos, ehReferencia, buscarVerso, Verso } from './versos';
import { ehEspecial, prepararEspecial, PerguntaEspecial, duracaoPergunta, ROTULO_TIPO, resumoGabarito } from './perguntasEspeciais';

// Desativado em 2026-07-25: a escola opera com UMA trilha e UM local. As duas
// ferramentas continuam inteiras por baixo (modelo de dados, regras, convites
// por código, atribuição de professor) — só a UI saiu do caminho. Para
// reativar, basta voltar estas duas para `true`: o seletor de trilha volta ao
// Config, o de local volta ao cadastro, o painel de códigos/professores volta
// ao Admin e o Ranking recupera os escopos Minha Trilha / Meu Local.
export const MULTI_TRACK_ENABLED = false;
export const MULTI_LOCATION_ENABLED = false;

// Fase 3b: o professor passa a ver só a PRÓPRIA turma, em vez do sistema
// inteiro. Com ela ligada, o painel do professor entra no lugar do Admin para
// quem é professor e não é admin.
//
// LIGADA em 2026-09-10, e de propósito ANTES de as regras estreitarem: o
// `allow list` do Firestore é tudo-ou-nada contra a consulta, então a tela que
// pede todos os usuários precisa sair de circulação antes de a regra passar a
// recusá-la. Desligar de volta é um deploy, não um deploy de regras.
export const PROFESSOR_ESCOPO_TURMA = true;

export type Track = 'teen' | 'youngAdult' | 'adult';
export const TRACK_LABELS: Record<Track, string> = { teen: '🧑 Adolescente', youngAdult: '🧑‍🎓 Jovem', adult: '👨‍👩‍👧 Adultos' };

// Turma mista (jovens e adultos no mesmo ranking): cada linha ganha a cor da
// trilha. Só essas duas trilhas se misturam; adolescente fica sem cor.
export const COR_TRILHA_MISTA: Partial<Record<Track, { cor: string; rotulo: string }>> = {
  youngAdult: { cor: '#F28C28', rotulo: 'Jovens' },
  adult: { cor: '#3B82F6', rotulo: 'Adultos' },
};

const EscolhaJovemAdulto = ({ valor, onEscolher }: { valor: Track | null; onEscolher: (t: Track) => void }) => (
  <div style={{marginTop:10}}>
    <div style={{fontSize:12, fontWeight:800, color:'var(--txt2)', marginBottom:6}}>Você é da classe de: *</div>
    <div style={{display:'flex', gap:8}}>
      {(['youngAdult', 'adult'] as Track[]).map(t => {
        const { cor, rotulo } = COR_TRILHA_MISTA[t]!;
        const sel = valor === t;
        return (
          <button key={t} type="button" onClick={() => onEscolher(t)}
            style={{flex:1, padding:'12px 8px', borderRadius:10, cursor:'pointer', fontSize:14, fontWeight:900,
              border:`2px solid ${cor}`, background: sel ? cor : 'transparent', color: sel ? '#fff' : cor}}>
            {sel ? '✓ ' : ''}{t === 'youngAdult' ? '🧑‍🎓' : '👨‍👩‍👧'} {rotulo}
          </button>
        );
      })}
    </div>
  </div>
);

export type Tema = 'auto' | 'dark' | 'light' | 'neon' | 'manga' | 'mvp' | 'mvp-light';
export const TEMAS: { id: Tema; label: string }[] = [
  { id: 'auto', label: '🌓 Auto (segue o celular)' },
  { id: 'dark', label: '🌙 Escuro' },
  { id: 'light', label: '☀️ Claro' },
  { id: 'neon', label: '🕸️ Neon' },
  { id: 'manga', label: '📰 Mangá' },
  { id: 'mvp', label: '💥 Pop Escuro' },
  { id: 'mvp-light', label: '💥 Pop Claro' },
];

/* ===== CONFETTI ===== */
const CONFETTI_CORES = ['#F7C600','#E5006D','#1E9E86','#4A90D9','#FFE566','#C50060','#1B3A63'];

export const Confetti = ({ show }: { show: boolean }) => {
  const ps = useMemo(() => Array.from({ length: 60 }, (_, i) => ({
    id: i,
    left: Math.random() * 100,
    color: CONFETTI_CORES[i % CONFETTI_CORES.length],
    dur: 2 + Math.random() * 2,
    delay: Math.random() * .8,
    size: 7 + Math.random() * 9,
    br: Math.random() > .5 ? '50%' : '3px'
  })), []);
  if (!show) return null;
  return (
    <div className="conf-wrap">
      {ps.map(p => (
        <div 
          key={p.id} 
          className="conf-p" 
          style={{
            left: p.left + '%',
            background: p.color,
            width: p.size,
            height: p.size,
            borderRadius: p.br,
            animationDuration: p.dur + 's',
            animationDelay: p.delay + 's'
          }} 
        />
      ))}
    </div>
  );
};

/* ===== SPLASH ===== */
export const Splash = () => {
  const stars = useMemo(() => Array.from({ length: 35 }, (_, i) => ({
    id: i,
    top: Math.random() * 100,
    left: Math.random() * 100,
    sz: Math.random() * 3 + 1,
    op: Math.random() * .6 + .2
  })), []);
  return (
    <div style={{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',minHeight:'100dvh',background:'linear-gradient(160deg,#0D1E35 0%,#1B3A63 50%,#234580 100%)',position:'relative'}}>
      <div style={{position:'absolute',inset:0,overflow:'hidden',pointerEvents:'none'}}>
        {stars.map(s => <div key={s.id} className="star-dot" style={{top:s.top+'%',left:s.left+'%',width:s.sz,height:s.sz,opacity:s.op}}/>)}
      </div>
      <div style={{textAlign:'center',animation:'popIn .7s ease .3s both',position:'relative',zIndex:1}}>
        <div style={{fontSize:88,marginBottom:16,display:'block',animation:'pulse 1.8s infinite'}}>📖</div>
        <div style={{fontSize:40,fontWeight:900,marginBottom:6}}>
          <span style={{color:'var(--gold)'}}>Sabatina</span><span style={{color:'var(--teal)'}}>Quest</span>
        </div>
        <div style={{color:'rgba(125,164,200,.8)',fontSize:12,letterSpacing:3,textTransform:'uppercase',marginBottom:40,fontFamily:'Poppins,sans-serif'}}>Escola Sabatina Games</div>
        <div style={{display:'flex',alignItems:'center',gap:8,justifyContent:'center',color:'rgba(125,164,200,.7)',fontSize:14}}>
          <div style={{width:16,height:16,border:'3px solid rgba(247,198,0,.4)',borderTopColor:'#F7C600',borderRadius:'50%',animation:'spin .8s linear infinite'}}/>
          Carregando...
        </div>
      </div>
    </div>
  );
};

/* ===== LOGIN ===== */
import { temAcessoMuse, ligarMuse, desligarMuse, instrucoesDoMuse } from './acessoMuse';
import { getProgressoDoUsuario, adminZerarDia, adminZerarSemana, adminMesclarContas, signInWithGoogle, signInComSenha, ehContaMuse, getUser, getAllUsers, toggleAdmin, toggleGuest, toggleProfessor, blockUser, deleteUser, saveDayOverride, getWeeklyRanking, getUserAllDone, getAllUsersStreaks, getStudyLocations, createStudyLocation, adminSetUserLocation, adminSetUserTrack, assignTeacherLocation, removeTeacherAssignment, getAllTeacherAssignments, generateInviteCode, getInviteCodes, setInviteCodeActive, deleteInviteCode, getInviteCodeByCode, getInviteCodesByTurma, getTeacherAssignment, normalizeInviteCode, getTurmas, createTurma, updateTurma, arquivarTurma, Turma, getTodosProgressos, adminCarimbarTurma, adminMoverParaTurma, adminRealinharProgresso, resgatarConviteProfessor, ehCodigoDeProfessor, matricularPorCodigoDaTurma, generateTeacherInvite, getTeacherInvitesByTurma, setTeacherInviteActive, getUsersDaTurma, getTurma, getTurmasQueConduzo, getWeeklyRankingDaTurma, createPairInvite, acceptPairInvite, unpair, listenToPair, setPairShare, PairType, getStudyNotes, getErrorLogs, excluirErrorLog, getRelatosUsuarios, marcarRelatoStatus, excluirRelato, listenToPedidosOracao, criarPedidoOracao, reagirAoPedido, CATEGORIAS_ORACAO, CategoriaOracao, categoriaDe, rotuloCategoria, OracaoParticular, listenToOracoesParticulares, criarOracaoParticular, marcarParticularRespondida, excluirOracaoParticular, PARTICULAR_TEXTO_MAX, marcarPedidoRespondido, excluirPedidoOracao, listenToRecados, enviarRecado, marcarRecadoLido, excluirRecado, PEDIDO_TEXTO_MAX, RECADO_TEXTO_MAX, PedidoOracao, ReacaoPedido, RecadoApoio, getSeasonProgress, registrarSorteio, getSorteiosDaTurma, apagarSorteio, RegistroSorteio } from './firebase';
import { participantesDaTemporada, participantesDaSemanaPorDias, ordemPonderada, diasLiberadosPorSemana, REGRA_TEXTO, RegraSorteio, RegraSemana, RegraTemporada, Participante } from './sorteio';
import { reportarProblema, enviarSugestao } from './errorLog';

export const Login = ({ onLogin }: { onLogin: (j: any) => void }) => {
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const convite = useMemo(() => lerConvitePendente(), []);

  // Entrada do assistente: conta criada pelo admin em Perfil > Acesso do Muse.
  const [comSenha, setComSenha] = useState(false);
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');

  const entrar = async (autenticar: () => ReturnType<typeof signInWithGoogle>) => {
    setLoading(true);
    setErr('');
    try {
      const result = await autenticar();
      const user = result.user;
      let j: any;
      const dbUser = await getUser(user.uid);
      if (dbUser) {
        j = { ...dbUser };
      } else {
        j = { id: user.uid, nome: user.displayName || 'Visitante', turma: 'Visitante', avatar: '🦁', email: user.email, criadoEm: new Date().toISOString(), isNew: true };
      }
      ss('jogador', j);
      onLogin(j);
    } catch (e: any) {
      console.error(e);
      if (e.code === 'auth/unauthorized-domain') {
        setErr('Hospedagem não autorizada no Firebase. Acesse o console do Firebase > Authentication > Settings > Authorized domains e adicione este site na lista.');
      } else if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(e.code)) {
        setErr('Usuário ou senha incorretos.');
      } else {
        setErr(e.message || 'Erro ao realizar login');
      }
      setLoading(false);
    }
  };

  return (
    <div style={{padding:'0 24px 40px',animation:'fadeIn .4s ease',minHeight:'100dvh',display:'flex',flexDirection:'column',justifyContent:'center',alignItems:'center',textAlign:'center'}}>
      <div className="sq-seal" style={{marginBottom:22}} aria-hidden="true">
        <span className="sq-mono">SQ</span>
        <span className="sq-gem" />
      </div>

      <div style={{fontSize:32,fontWeight:900,letterSpacing:'-.8px',fontFamily:'Poppins,sans-serif',marginBottom:6}}>
        <span style={{color:'var(--gold)'}}>Sabatina</span><span style={{color:'var(--teal)'}}>Quest</span>
      </div>
      <div style={{fontSize:9.5,fontWeight:800,letterSpacing:3,textTransform:'uppercase',color:'var(--mut)',fontFamily:'Poppins,sans-serif',marginBottom:18}}>
        Escola Sabatina Games
      </div>
      <div style={{fontSize:14.5,lineHeight:1.7,color:'var(--txt2)',maxWidth:290,marginBottom:30}}>
        Estude a lição todo dia, some XP com a turma e acompanhe sua ofensiva.
      </div>

      {/* Contraste invertido por tema: no escuro o botão é branco, no claro é
          tinta. Nos dois casos ele é o elemento de maior contraste da tela —
          é o único caminho daqui. */}
      {convite && (
        <div style={{maxWidth:340, width:'100%', marginBottom:16, padding:'12px 14px', borderRadius:12, background:'rgba(30,158,134,.1)', border:'1px solid rgba(30,158,134,.35)', fontSize:13.5, lineHeight:1.5, color:'var(--txt2)'}}>
          🎟️ Você recebeu um convite para uma turma (<strong style={{fontFamily:'monospace', color:'var(--gold)'}}>{convite}</strong>).<br />
          Entre com Google e o cadastro já vem com a turma.
        </div>
      )}
      <button className={`btn btn-login${loading ? ' btn-dis' : ''}`} onClick={() => entrar(signInWithGoogle)} style={{maxWidth:340}}>
        <span className="g-disc">G</span>
        {loading ? 'Carregando...' : 'Entrar com Google'}
      </button>

      {!comSenha ? (
        <button type="button" onClick={() => setComSenha(true)}
          style={{background:'none', border:'none', color:'var(--mut)', fontSize:13, cursor:'pointer', padding:10, marginTop:6, textDecoration:'underline'}}>
          Entrar com usuário e senha
        </button>
      ) : (
        <form onSubmit={e => { e.preventDefault(); entrar(() => signInComSenha(usuario, senha)); }}
          style={{width:'100%', maxWidth:340, marginTop:18, textAlign:'left', display:'grid', gap:10}}>
          {([['Usuário', usuario, setUsuario, 'text', 'username'], ['Senha', senha, setSenha, 'password', 'current-password']] as const).map(([rotulo, valor, mudar, tipo, auto]) => (
            <label key={rotulo} style={{fontSize:13, fontWeight:800, color:'var(--txt2)'}}>{rotulo}
              <input type={tipo} name={auto} autoComplete={auto} autoCapitalize="none" required value={valor} onChange={e => mudar(e.target.value)}
                style={{display:'block', width:'100%', marginTop:4, padding:12, borderRadius:10, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:15}} />
            </label>
          ))}
          <button className={`btn btn-gold${loading ? ' btn-dis' : ''}`} disabled={loading}>Entrar</button>
        </form>
      )}

      {err && <div style={{color:'var(--magenta)',fontSize:14,fontWeight:800,marginTop:14,maxWidth:340}}>{err}</div>}

      {/* Também aqui, e não só no Perfil: a maior parte das pessoas abre o
          app pelo link do WhatsApp e nunca chega às configurações. */}
      <div style={{maxWidth:340,width:'100%',marginTop:22}}><InstalarApp /></div>

      <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:6,color:'var(--mut)',fontSize:12,marginTop:32}}>
        <span>🔐</span><span>Login seguro via Firebase Authentication</span>
      </div>
    </div>
  );
};

/* ===== SALVAR COMO APP ===== */
// As duas plataformas resolvem isso de formas incompatíveis:
//
//  Android/Chrome dispara `beforeinstallprompt`. Guardamos o evento e
//  chamamos prompt() no clique — o navegador exige que a instalação parta
//  de um gesto, então não dá para disparar sozinho.
//
//  iOS/Safari não expõe API nenhuma: instalar é sempre manual, pelo menu
//  Compartilhar. O melhor que o app pode fazer é ENSINAR o caminho, por
//  isso o botão abre instruções em vez de tentar instalar.
//
// Quem já instalou não vê nada: rodando em standalone o botão some.
export const InstalarApp = () => {
  const [evento, setEvento] = useState<any>(null);
  const [mostrarIOS, setMostrarIOS] = useState(false);
  const [instalado, setInstalado] = useState(false);

  const ehIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    const jaEhApp = window.matchMedia('(display-mode: standalone)').matches
      || (navigator as any).standalone === true;
    setInstalado(jaEhApp);

    const capturar = (e: any) => { e.preventDefault(); setEvento(e); };
    const instalou = () => { setInstalado(true); setEvento(null); };
    window.addEventListener('beforeinstallprompt', capturar);
    window.addEventListener('appinstalled', instalou);
    return () => {
      window.removeEventListener('beforeinstallprompt', capturar);
      window.removeEventListener('appinstalled', instalou);
    };
  }, []);

  if (instalado) return null;
  // Sem evento e fora do iOS: o navegador não oferece instalação (Firefox,
  // aba anônima, desktop sem suporte). Melhor não mostrar um botão que não
  // faz nada.
  if (!ehIOS && !evento) return null;

  const clicar = async () => {
    if (ehIOS) { setMostrarIOS(true); return; }
    evento.prompt();
    const escolha = await evento.userChoice.catch(() => null);
    if (escolha?.outcome === 'accepted') setInstalado(true);
    setEvento(null);   // o evento só pode ser usado uma vez
  };

  return (
    <>
      <button className="btn btn-gold" onClick={clicar} style={{marginTop:8}}>
        📲 Salvar como app
      </button>
      <div style={{fontSize:11.5,color:'var(--mut)',textAlign:'center',marginTop:8,lineHeight:1.5}}>
        Abre direto da tela de início, sem barra do navegador.
      </div>

      {mostrarIOS && (
        <div
          onClick={() => setMostrarIOS(false)}
          style={{position:'fixed',inset:0,background:'rgba(0,0,0,.6)',zIndex:9998,display:'flex',alignItems:'flex-end',justifyContent:'center',padding:16}}
        >
          <div className="glass" onClick={e => e.stopPropagation()} style={{padding:'22px 20px',maxWidth:420,width:'100%',textAlign:'center'}}>
            <div className="sq-seal" style={{width:64,height:64,borderRadius:20,margin:'0 auto 14px',animation:'none'}}>
              <span className="sq-mono" style={{fontSize:26,letterSpacing:-2}}>SQ</span>
              <span className="sq-gem" style={{width:9,height:9,right:8,bottom:8}} />
            </div>
            <div style={{fontWeight:900,fontSize:18,marginBottom:12,fontFamily:'Poppins,sans-serif'}}>Adicionar à Tela de Início</div>
            <div style={{textAlign:'left',fontSize:14,lineHeight:1.7,color:'var(--txt2)'}}>
              {/* Sem o glifo de Compartilhar da Apple: é caractere de uso
                  privado e vira quadrado vazio em qualquer outro sistema.
                  A descrição em palavras funciona em todos. */}
              <div style={{marginBottom:8}}>1. Toque em <b>Compartilhar</b> na barra do Safari — o quadrado com a seta para cima.</div>
              <div style={{marginBottom:8}}>2. Deslize e escolha <b>Adicionar à Tela de Início</b>.</div>
              <div>3. Toque em <b>Adicionar</b>. Pronto — o ícone dourado aparece junto com seus outros apps.</div>
            </div>
            <div style={{fontSize:12,color:'var(--mut)',marginTop:14,lineHeight:1.5}}>
              Precisa ser pelo Safari. Se você abriu por outro navegador ou por um link do Instagram, o menu não tem essa opção.
            </div>
            <button className="btn btn-ghost" onClick={() => setMostrarIOS(false)} style={{marginTop:16}}>Entendi</button>
          </div>
        </div>
      )}
    </>
  );
};

/* ===== SUGESTÃO PELO QR (?relato=sugestao) =====
   Tela própria, fora de login e boot (como o convidado do Ao Vivo): quem
   escaneia o QR do slide da aula pode nem ter conta, e não pode depender do
   login terminar para cair no lugar certo. Grava na mesma caixa da 🐞
   (userReports), marcada com "[Sugestão]". */
export const SugestaoAvulsa = ({ onAbrirApp }: { onAbrirApp: () => void }) => {
  const [nome, setNome] = useState('');
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);

  const enviar = async () => {
    if (!texto.trim()) { alert('Escreva sua sugestão.'); return; }
    setEnviando(true);
    const ok = await enviarSugestao(texto, nome);
    setEnviando(false);
    if (ok) setEnviado(true);
    else alert('Não foi possível enviar agora. Tente de novo em instantes.');
  };

  const campo = {width:'100%',padding:12,borderRadius:12,background:'var(--input-bg)',color:'var(--txt)',border:'1px solid var(--input-border)',fontSize:16,fontFamily:'inherit'} as const;

  return (
    <div style={{minHeight:'100dvh',display:'flex',alignItems:'center',justifyContent:'center',padding:'24px 16px'}}>
      <div className="blobs" aria-hidden="true"><div className="blob b1" /><div className="blob b2" /><div className="blob b3" /></div>
      <div className="glass" style={{padding:'24px 20px',maxWidth:420,width:'100%',position:'relative'}}>
        <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:16}}>
          <img src="/icons/icon-192.png" alt="" width={48} height={48} style={{borderRadius:12}} />
          <div>
            <div style={{fontWeight:900,fontSize:18}}>
              <span style={{color:'var(--gold)'}}>Sabatina</span><span style={{color:'var(--teal)'}}>Quest</span>
            </div>
            <div style={{fontSize:12,color:'var(--mut)'}}>Você está ajudando a construir o app</div>
          </div>
        </div>
        {enviado ? (
          <>
            <div style={{fontSize:40,textAlign:'center',margin:'8px 0'}}>🙌</div>
            <div style={{textAlign:'center',fontWeight:900,fontSize:18,marginBottom:6}}>Sugestão enviada!</div>
            <div style={{textAlign:'center',fontSize:14,color:'var(--txt2)',marginBottom:18,lineHeight:1.5}}>Obrigado por colaborar com o desenvolvimento do SabatinaQuest.</div>
            <button className="btn btn-gold" onClick={() => { setTexto(''); setEnviado(false); }} style={{marginBottom:8}}>Enviar outra</button>
            <button className="btn btn-ghost" onClick={onAbrirApp}>Abrir o SabatinaQuest</button>
          </>
        ) : (
          <>
            <div style={{fontWeight:900,fontSize:20,marginBottom:6}}>💡 Sua sugestão para o app</div>
            <div style={{fontSize:13,color:'var(--txt2)',marginBottom:14,lineHeight:1.5}}>
              Uma ideia, um elogio ou algo que poderia ser melhor? Não precisa entrar na conta.
            </div>
            <input value={nome} onChange={e => setNome(e.target.value)} maxLength={80} placeholder="Seu nome (opcional)" autoComplete="name" style={{...campo,marginBottom:10}} />
            <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={5} maxLength={980} placeholder="Ex: seria legal se o app tivesse..." style={{...campo,resize:'vertical',marginBottom:12}} />
            <button className="btn btn-gold" onClick={enviar} disabled={enviando} style={{marginBottom:8}}>{enviando ? 'Enviando...' : 'Enviar sugestão'}</button>
            <button className="btn btn-ghost" onClick={onAbrirApp}>Ir para o app</button>
          </>
        )}
      </div>
    </div>
  );
};

/* ===== REPORTAR PROBLEMA =====
   Botão em Config (Perfil), disponível a qualquer momento — ao contrário do
   relato direto da tela de erro (ErrorBoundary), este cobre "algo está
   errado mas o app não travou" (som que não toca, ranking estranho etc.). */
export const ReportarProblemaModal = ({ onClose }: { onClose: () => void }) => {
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);

  const enviar = async () => {
    if (!texto.trim()) { alert('Descreva o que aconteceu.'); return; }
    setEnviando(true);
    const ok = await reportarProblema(texto.trim());
    setEnviando(false);
    if (ok) setEnviado(true);
    else alert('Não foi possível enviar agora. Tente de novo em instantes.');
  };

  return (
    <div onClick={onClose} style={{position:'fixed',inset:0,background:'rgba(0,0,0,.6)',zIndex:9998,display:'flex',alignItems:'center',justifyContent:'center',padding:20}}>
      <div className="glass" onClick={e => e.stopPropagation()} style={{padding:'22px 20px',maxWidth:380,width:'100%'}}>
        {enviado ? (
          <>
            <div style={{fontSize:32,textAlign:'center',marginBottom:8}}>✅</div>
            <div style={{textAlign:'center',fontWeight:900,fontSize:16,marginBottom:16}}>Relato enviado. Obrigado!</div>
            <button className="btn btn-gold" onClick={onClose}>Fechar</button>
          </>
        ) : (
          <>
            <div style={{fontWeight:900,fontSize:16,marginBottom:10}}>🐞 Reportar um problema</div>
            <div style={{fontSize:12,color:'var(--mut)',marginBottom:10,lineHeight:1.5}}>
              Descreva o que aconteceu — a liderança recebe junto com informações técnicas do seu aparelho.
            </div>
            <textarea
              value={texto}
              onChange={e => setTexto(e.target.value)}
              rows={4}
              placeholder="Ex: o quiz travou na pergunta 3..."
              style={{width:'100%',padding:10,borderRadius:10,background:'var(--input-bg)',color:'var(--txt)',border:'1px solid var(--input-border)',fontSize:14,resize:'vertical',marginBottom:12,fontFamily:'inherit'}}
            />
            <div style={{display:'flex',gap:8}}>
              <button className="btn btn-ghost" onClick={onClose} style={{flex:1}}>Cancelar</button>
              <button className="btn btn-gold" onClick={enviar} disabled={enviando} style={{flex:1}}>{enviando ? 'Enviando...' : 'Enviar'}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* ===== VERSÍCULOS CLICÁVEIS ===== */
// Toda referência que já aparece escrita na lição ("Leia Romanos 12:5") vira um
// toque que abre a passagem ali mesmo — sem sair do estudo, sem trocar de app.
// Os livros citados na lição ficam guardados no aparelho (ver versos.ts).
const useVerso = (referencia: string) => {
  const [verso, setVerso] = useState<Verso | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    let vivo = true;
    setVerso(null);
    setErro('');
    buscarVerso(referencia)
      .then(v => { if (vivo) setVerso(v); })
      .catch(e => { if (vivo) setErro(e?.message || 'Não deu para carregar agora.'); });
    return () => { vivo = false; };
  }, [referencia]);
  return { verso, erro };
};

const VersoModal = ({ referencia, onClose }: { referencia: string; onClose: () => void }) => {
  const { verso, erro } = useVerso(referencia);
  // Portal no body porque o link mora DENTRO do parágrafo da lição, e
  // `.para-block` carrega um transform da animação de entrada — um ancestral
  // com transform vira o bloco de referência do position:fixed, então o modal
  // ficava preso ao tamanho do parágrafo, sem escurecer o fundo e por cima do
  // texto. No body não há ancestral que o prenda.
  return createPortal(
    <div onClick={onClose} style={{position:'fixed',inset:0,background:'rgba(0,0,0,.6)',zIndex:9998,display:'flex',alignItems:'center',justifyContent:'center',padding:20}}>
      <div className="glass" onClick={e => e.stopPropagation()} style={{padding:'22px 20px',maxWidth:380,width:'100%',maxHeight:'72dvh',overflowY:'auto'}}>
        <div style={{fontSize:11,fontWeight:800,color:'var(--gold)',textTransform:'uppercase',letterSpacing:1,marginBottom:12}}>📖 {verso?.referencia || referencia}</div>
        {!verso && !erro && <div style={{fontSize:14,color:'var(--mut)'}}>Abrindo a passagem…</div>}
        {erro && (
          <div style={{fontSize:14,color:'var(--txt2)',lineHeight:1.6}}>
            {erro}
            <div style={{fontSize:12,color:'var(--mut)',marginTop:8}}>Conecte-se uma vez à internet: os versículos da lição ficam guardados e abrem offline.</div>
          </div>
        )}
        {verso && (
          <>
            <div style={{fontSize:16,fontStyle:'italic',lineHeight:1.7,color:'var(--txt2)',fontFamily:'Lora,Georgia,serif'}}>"{verso.texto}"</div>
            <div style={{fontSize:11,color:'var(--mut)',marginTop:12}}>Bíblia Livre · CC BY 3.0 BR</div>
          </>
        )}
        <button className="btn btn-ghost" onClick={onClose} style={{marginTop:16}}>Fechar</button>
      </div>
    </div>,
    document.body,
  );
};

export const VersoLink = ({ valor, refBiblica }: any) => {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button
        onClick={e => { e.stopPropagation(); setAberto(true); }}
        title={`Ler ${refBiblica}`}
        style={{display:'inline',padding:0,margin:0,border:'none',background:'none',font:'inherit',color:'var(--gold)',fontWeight:700,borderBottom:'1px dashed var(--gold)',cursor:'pointer',lineHeight:'inherit'}}
      >{valor}</button>
      {aberto && <VersoModal referencia={refBiblica} onClose={() => setAberto(false)} />}
    </>
  );
};

/* ===== HOME ===== */
export const Home = ({ jogador, licao, prog, onEstudo, onRanking, onRankingSemana, onConfig, onAdmin, onChangeLicao }: any) => {
  const temConteudo = !licao.isComingSoon && licao.dias?.length > 0;
  const diaId = temConteudo ? getDiaId(licao.dias) : null;
  const diaAtual = temConteudo ? licao.dias.find((d: any) => d.id === diaId) : null;

  const getSt = (dia: any) => {
    if (prog.done.includes(dia.id)) return 'done';
    if (dia.id === diaId) return 'today';
    if (jogador.isAdmin || jogador.isProfessor) return 'missed'; // Admin/Professor podem acessar todos os dias como se tivessem perdido, então não fica bloqueado.
    if (dia.id < diaId) return 'missed';
    return 'locked';
  };
  const concHoje = prog.done.includes(diaId);

  const trackLessons = useMemo(() => getTrackLessons(jogador?.track), [jogador?.track]);
  // Só a temporada (trimestre) da lição atual entra na trilha do ALUNO —
  // senão, ao começar uma temporada nova, a trilha inteira da anterior
  // continuava aparecendo aqui embaixo, misturada com a nova, com "Semana X
  // de Y" somando as duas. Isso vale a partir da meia-noite em que a lição
  // ativa muda de temporada (getActiveLicao já é por data, não precisa de
  // gatilho extra). Temporadas ENCERRADAS não chegam aqui para ninguém: o
  // conteúdo delas saiu do app e só o esqueleto fica em historicoTemporadas.ts
  // (apresentação, relatório e sorteio). Esta trava só separa temporadas que
  // coexistam no conteúdo atual — a liderança vê todas, o aluno a da vez.
  const podeVerTemporadasAnteriores = !!jogador?.isAdmin || !!jogador?.isProfessor;
  const visiveis = useMemo(() => trackLessons.filter((l: any) =>
    (!l.isAdminOnly || podeVerTemporadasAnteriores) &&
    (l.isAdminOnly || podeVerTemporadasAnteriores || l.trimestre === licao?.trimestre)
  ), [trackLessons, podeVerTemporadasAnteriores, licao?.trimestre]);

  // Numeração "Semana N" por TEMPORADA (trimestre), não índice global de `visiveis` —
  // admin/professor veem várias temporadas juntas na trilha (linha acima), então uma
  // semana 1 de uma temporada nova não pode virar "semana 14" só por vir depois das
  // 13 semanas da temporada anterior no array.
  const semanaInfoPorTrimestre = useMemo(() => {
    const porTrimestre = new Map<string, any[]>();
    for (const l of visiveis) {
      if (l.isAdminOnly) continue;
      const arr = porTrimestre.get(l.trimestre) || [];
      arr.push(l);
      porTrimestre.set(l.trimestre, arr);
    }
    const bySemana = new Map<string, { indice: number; total: number }>();
    for (const arr of porTrimestre.values()) {
      arr.forEach((l, idx) => bySemana.set(l.semana, { indice: idx + 1, total: arr.length }));
    }
    return bySemana;
  }, [visiveis]);

  // Dias concluídos de todas as semanas (para marcar semanas anteriores na trilha)
  const [allDone, setAllDone] = useState<Record<string, number[]>>({});
  const [datasEstudo, setDatasEstudo] = useState<DatasEstudo>({});
  useEffect(() => {
    if (!jogador?.id) return;
    getUserAllDone(jogador.id, jogador?.track || 'teen')
      .then(({ done, datas }) => { setAllDone(done); setDatasEstudo(datas); })
      .catch(() => {});
  }, [jogador?.id, jogador?.track]);

  // Remove o prefixo "Lição N -/—" e a data entre parênteses do título bruto
  const tituloCurto = (titulo: string) => (titulo || '')
    .replace(/^Lição\s*\d+\s*[-—]\s*/i, '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim();

  // Ofensiva real da temporada (🔥) — derivada do Firestore (allDone + trackLessons),
  // não do localStorage do aparelho (troca de celular não zera mais)
  // A ofensiva atravessa a virada de temporada: as datas das semanas já
  // encerradas vêm do histórico (esqueleto), senão ela zerava no 1º dia da nova.
  const licoesComHistorico = useMemo(() => getTrackLessonsComHistorico(jogador?.track), [jogador?.track, trackLessons]);
  const seasonStreak = useMemo(() => computeRealStreak(allDone, licoesComHistorico, datasEstudo), [allDone, licoesComHistorico, datasEstudo]);

  // Banner suspenso acompanha a semana visível na rolagem (e a selecionada)
  const [bannerL, setBannerL] = useState<any>(licao);
  const [showTop, setShowTop] = useState(false);
  useEffect(() => { setBannerL(licao); }, [licao.semana]);
  const secRefs = useRef<Record<string, HTMLElement | null>>({});
  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        setShowTop(window.scrollY > 400);
        let cur: any = null;
        for (const l of visiveis) {
          const el = secRefs.current[l.semana];
          if (el && el.getBoundingClientRect().top <= 175) cur = l;
        }
        if (cur) setBannerL((prev: any) => (prev?.semana === cur.semana ? prev : cur));
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [visiveis]);

  return (
    <div className="scr" style={{paddingBottom:100}}>
      {/* Header fixo: avatar+nome · XP (destaque central) · ofensiva */}
      <div className="hdr stats-hdr">
        <button className="stat-user" onClick={onConfig} aria-label="Perfil">
          <span className="stat-avatar">
            {jogador.avatar?.length > 10 ? <img src={jogador.avatar} alt="avatar"/> : <span>{jogador.avatar}</span>}
          </span>
          <span className="stat-name">{jogador.nome?.split(' ')[0]}</span>
        </button>
        <div className="stat-xp" aria-label={`${prog.xp} pontos de experiência`}>⭐ <b>{prog.xp}</b><span className="stat-xp-lbl">XP</span></div>
        <div className="stat-right">
          <div className="stat-fire" aria-label={`Ofensiva de ${seasonStreak} dias`}>🔥<b>{seasonStreak}</b></div>
          {(jogador?.isAdmin || jogador?.isProfessor) && (
            <button className="stat-admin" onClick={onAdmin} aria-label="Admin" title="Painel">🛡️</button>
          )}
        </div>
      </div>

      <div className="sec" style={{paddingTop:10}}>
        {visiveis.length === 0 ? (
          <div style={{textAlign:'center', padding:'60px 24px', color:'var(--mut)'}}>
            <div style={{fontSize:52, marginBottom:16}}>🚧</div>
            <div style={{fontSize:18, fontWeight:900, color:'var(--txt2)', marginBottom:8}}>Em breve</div>
            <div style={{fontSize:14, lineHeight:1.5}}>
              A lição da sua trilha ({TRACK_LABELS[(jogador.track as Track) || 'teen']}) ainda está sendo preparada.<br/>
              Assim que estiver pronta, ela aparece aqui automaticamente.
            </div>
          </div>
        ) : (() => {
          const h = new Date();
          const hojeISO = new Date(h.getTime() - h.getTimezoneOffset() * 60000).toISOString().split('T')[0];
          const bannerInfo = semanaInfoPorTrimestre.get(bannerL?.semana);
          const totalSemanas = bannerInfo?.total ?? 0;
          const numBanner = bannerInfo?.indice ?? 0;
          const pathOff = (gi: number) => Math.round(Math.sin((gi * Math.PI) / 3.5) * 70);
          return (
            <>
              {/* Card da unidade (amarelo, estilo Duolingo): fixo e acompanha a semana visível */}
              <div className="unit-card trail-sticky">
                <div style={{flex:1,minWidth:0,padding:'11px 16px'}}>
                  <div className="unit-eyebrow">
                    {bannerL?.isAdminOnly ? '🧪 Lição de teste' : `Semana ${numBanner} de ${totalSemanas}`}
                    {!bannerL?.isAdminOnly && bannerL?.trimestre && <span className="unit-campanha"> · {bannerL.trimestre}</span>}
                  </div>
                  <div className="unit-title">{tituloCurto(bannerL?.titulo)}</div>
                  {periodoDaLicao(bannerL) && <div style={{fontSize:12,fontWeight:700,opacity:.75,marginTop:2}}>{periodoDaLicao(bannerL)}</div>}
                </div>
                <button
                  className="unit-ic-btn"
                  title="Ranking desta semana"
                  aria-label="Ranking desta semana"
                  onClick={() => (onRankingSemana || onRanking)(bannerL)}
                >📖</button>
              </div>
              <div className="trail">
              {visiveis.map((l: any, wi: number) => {
                const sel = l.semana === licao.semana;
                const liberada = !!l.dias[0]?.data && l.dias[0].data <= hojeISO;
                const acessivel = liberada || !!jogador?.isAdmin || !!jogador?.isProfessor;
                const emCurso = liberada && !!l.dias[l.dias.length - 1]?.data && hojeISO <= l.dias[l.dias.length - 1].data;
                return (
                  <div key={l.semana} ref={(el: any) => { secRefs.current[l.semana] = el; if (sel && el && !el.dataset.scrolled) { el.dataset.scrolled = '1'; setTimeout(() => el.scrollIntoView({ block: 'start', behavior: 'smooth' }), 150); } }} style={{scrollMarginTop:160}}>
                    <div
                      className={`week-divider ${sel ? 'sel' : ''} ${!acessivel ? 'locked' : ''}`}
                      onClick={() => acessivel && !sel && onChangeLicao && onChangeLicao(l)}
                    >
                      <div className="wl"/>
                      <span>
                        {l.isAdminOnly ? '🧪 Teste' : `Semana ${semanaInfoPorTrimestre.get(l.semana)?.indice ?? (wi + 1)}`}{emCurso ? ' ⭐' : ''}{!acessivel ? ' 🔒' : ''} — {tituloCurto(l.titulo)}{periodoDaLicao(l) ? ` · ${periodoDaLicao(l)}` : ''}
                      </span>
                      <div className="wl"/>
                    </div>
                    <div className="path-wrap">
                      {l.dias.map((dia: any, i: number) => {
                        const off = pathOff(wi * 7 + i);
                        const feitoOutraSemana = !sel && (allDone[l.semana] || []).includes(dia.id);
                        const st = sel ? getSt(dia) : feitoOutraSemana ? 'done' : acessivel ? 'missed' : 'locked';
                        const isToday = sel && st === 'today';
                        return (
                          <div key={dia.id} className="path-step" style={{transform:`translateX(${off}px)`}}>
                            {isToday && !concHoje && <div className="path-tip">COMEÇAR</div>}
                            {isToday && (
                              <div className="path-mascote" style={off >= 0 ? {left:-84,top:4} : {right:-84,top:4}}>
                                {jogador.avatar?.length > 10 ? <img src={jogador.avatar} alt="avatar"/> : <span>{jogador.avatar}</span>}
                              </div>
                            )}
                            <button
                              className={`path-node ${st}`}
                              onClick={() => {
                                if (st === 'locked') return;
                                if (sel) onEstudo(dia);
                                else if (onChangeLicao) onChangeLicao(l);
                              }}
                            >
                              {isToday && <div className="path-ring"/>}
                              {st === 'done' ? '⭐' : st === 'locked' ? '🔒' : '📖'}
                            </button>
                            <div className={`path-label ${isToday ? 'hoje' : ''}`}>{formatDiaSemana(dia.diaSemana)}{dataCurta(dia.data) ? ` ${dataCurta(dia.data)}` : ''}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              </div>
            </>
          );
        })()}
      </div>

      {/* Botão flutuante: voltar ao topo da trilha */}
      <button
        className={`fab-top ${showTop ? 'show' : ''}`}
        aria-label="Voltar ao topo"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      >↑</button>
    </div>
  );
};

/* ===== NAVBAR FIXA (global, renderizada pelo App em todas as telas exceto Quiz) ===== */
// O 🎰 Sorteio saiu daqui (nova aba do Mural): ele é ferramenta de quem
// conduz, e ficava na barra de TODO adolescente, que não tem o que fazer com
// ele. Continua inteiro — a porta agora é o painel de quem conduz.
export const BottomNav = ({ active, jogador, diaAtual, onHome, onRanking, onEstudo, onConfig, onDupla, onMural }: any) => {
  // Contadores vêm do resumo que o mural deixa no aparelho — o marcador
  // vermelho não custa UMA leitura do Firestore. Quem nunca abriu o mural não
  // tem resumo e vê só o ícone pulsando, que já é o convite.
  const resumo: ResumoMural | null = gs(muralCacheKey(jogador?.turmaId), null);
  const pendentes = (resumo?.aOrar || 0) + (resumo?.recados || 0);
  return (
    <div className="bot-nav">
      <div className="nav-row">
        <button className={`nav-it ${active === 'home' ? 'active' : ''}`} onClick={onHome} aria-label="Início"><span className="nav-ic">🏠</span>Início</button>
        {/* Segundo lugar, logo ao lado do Início, e o ícone pulsa: orar pelos
            outros é o que a escola quer que se veja primeiro. A pulsação para
            sozinha para quem pediu menos animação no sistema (ver o
            prefers-reduced-motion no index.css). */}
        <button className={`nav-it ${active === 'oracoes' ? 'active' : ''}`} onClick={onMural} aria-label="Mural de orações">
          <span className="nav-ic nav-ic-pulsa">
            🙏
            {pendentes > 0 && <span className="nav-dot" aria-hidden="true" />}
          </span>
          Mural
        </button>
        <button className={`nav-it ${active === 'ranking' ? 'active' : ''}`} onClick={onRanking} aria-label="Ranking"><span className="nav-ic">🏆</span>Ranking</button>
        {diaAtual && <button className={`nav-it ${active === 'estudo' ? 'active' : ''}`} onClick={() => onEstudo(diaAtual)} aria-label="Praticar"><span className="nav-ic">📖</span>Praticar</button>}
        <button className={`nav-it ${active === 'dupla' ? 'active' : ''}`} onClick={onDupla} aria-label="Dupla"><span className="nav-ic">👥</span>Dupla</button>
        <button className={`nav-it ${active === 'config' ? 'active' : ''}`} onClick={onConfig} aria-label="Perfil"><span className="nav-ic">⚙️</span>Perfil</button>
      </div>
    </div>
  );
};

/* ===== ESTUDO ===== */

/* ===== TIRINHA DO SÁBADO (trilha Jovem) =====
 * A abertura de cada lição dos Jovens é uma tirinha de 3–4 quadros. Inteira,
 * ela é larga demais para o celular: com ~340 px de largura os balões ficam
 * ilegíveis. Por isso ela chega em DOIS formatos:
 *  - quadro a quadro (padrão): um quadro por vez, grande, deslizando para o
 *    lado — como se lê uma HQ no celular. As faixas de legenda (`faixa: true`)
 *    ficam fixas acima/abaixo dos quadros, na posição em que aparecem;
 *  - a tirinha inteira, a um toque ("Ver inteira"), com zoom e rolagem lateral.
 * A `descricao` em texto garante que nada se perde quando a imagem não carrega
 * (sem internet) ou para quem usa leitor de tela; cada quadro usa o trecho
 * "Nº quadro: ..." dela como texto alternativo. As perguntas do sábado são
 * escritas em cima da tirinha.
 *  - se uma imagem falhar, a descrição abre sozinha. */
type QuadroTirinha = { src: string; faixa?: boolean };
const urlPublica = (src: string) => `${import.meta.env.BASE_URL || '/'}${String(src || '').replace(/^\/+/, '')}`;
// "1º quadro: ... 2º quadro: ..." → { 1: '...', 2: '...' }
const descricaoPorQuadro = (descricao: string) => {
  const mapa: Record<number, string> = {};
  const re = /(\d+)º quadro:\s*([\s\S]*?)(?=\s*\d+º quadro:|\s*Ideia central:|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(descricao || ''))) mapa[Number(m[1])] = m[2].trim();
  return mapa;
};

export const TirinhaDoDia = ({ imagem }: { imagem: { src: string; alt: string; descricao: string; quadros?: QuadroTirinha[] } }) => {
  const [falhou, setFalhou] = useState(false);
  const [zoom, setZoom] = useState<{ src: string; alt: string; larga: boolean } | null>(null);
  const quadros = (imagem.quadros || []).filter(q => q?.src);
  const temQuadros = quadros.filter(q => !q.faixa).length > 1;
  const nome = temQuadros ? 'tirinha' : 'imagem'; // ilustração única não é tirinha
  const [inteira, setInteira] = useState(!temQuadros);
  const [atual, setAtual] = useState(0);
  const trilhoRef = useRef<HTMLDivElement>(null);

  // Faixas de legenda antes do 1º quadro ficam em cima; as demais, embaixo.
  const iPrimeiro = quadros.findIndex(q => !q.faixa);
  const faixasTopo = quadros.filter((q, i) => q.faixa && i < iPrimeiro);
  const faixasBase = quadros.filter((q, i) => q.faixa && i > iPrimeiro);
  const paineis = quadros.filter(q => !q.faixa);
  const textos = useMemo(() => descricaoPorQuadro(imagem.descricao), [imagem.descricao]);

  const irPara = (i: number) => {
    const el = trilhoRef.current;
    if (!el) return;
    const alvo = Math.max(0, Math.min(paineis.length - 1, i));
    el.scrollTo({ left: alvo * el.clientWidth, behavior: 'smooth' });
  };
  const aoRolar = () => {
    const el = trilhoRef.current;
    if (el && el.clientWidth) setAtual(Math.round(el.scrollLeft / el.clientWidth));
  };

  // Faixa de legenda larga (uma linha de texto) fica miúda no celular: tocar amplia.
  const imgFaixa = (q: QuadroTirinha, k: string) => (
    <button key={k} type="button" onClick={() => setZoom({ src: q.src, alt: '', larga: true })} aria-label="Ampliar a legenda da tirinha"
      style={{display:'block', width:'100%', padding:0, border:'none', background:'#fff', cursor:'zoom-in'}}>
      <img src={urlPublica(q.src)} alt="" onError={() => setFalhou(true)}
        style={{display:'block', maxWidth:'100%', height:'auto', margin:'0 auto'}} />
    </button>
  );
  const botaoSeta = (dir: -1 | 1) => {
    const desab = dir < 0 ? atual <= 0 : atual >= paineis.length - 1;
    return (
      <button type="button" onClick={() => irPara(atual + dir)} disabled={desab} aria-label={dir < 0 ? 'Quadro anterior' : 'Próximo quadro'}
        style={{position:'absolute', top:'50%', [dir < 0 ? 'left' : 'right']:6, transform:'translateY(-50%)', width:34, height:34, borderRadius:'50%',
          border:'none', background:'rgba(10,18,48,.55)', color:'#fff', fontSize:18, fontWeight:900, cursor: desab ? 'default' : 'pointer',
          opacity: desab ? 0 : 1, transition:'opacity .2s', pointerEvents: desab ? 'none' : 'auto'} as any}>{dir < 0 ? '‹' : '›'}</button>
    );
  };

  return (
    <figure style={{margin:'0 0 20px'}}>
      {!falhou && (
        <div style={{border:'1.5px solid var(--panel-border)', borderRadius:14, overflow:'hidden', background:'#fff'}}>
          {!inteira && faixasTopo.length > 0 && <div style={{padding:'8px 8px 0'}}>{faixasTopo.map((q, i) => imgFaixa(q, `t${i}`))}</div>}
          {inteira ? (
            <button type="button" onClick={() => setZoom({ src: imagem.src, alt: imagem.alt, larga: temQuadros })} aria-label={`Ampliar a ${nome}`}
              style={{display:'block', width:'100%', padding:0, border:'none', background:'#fff', cursor:'zoom-in'}}>
              <img src={urlPublica(imagem.src)} alt={imagem.alt} onError={() => setFalhou(true)} style={{display:'block', width:'100%', height:'auto'}} />
            </button>
          ) : (
            <div style={{position:'relative'}}>
              <div ref={trilhoRef} onScroll={aoRolar} className="tirinha-trilho"
                style={{display:'flex', overflowX:'auto', scrollSnapType:'x mandatory', scrollbarWidth:'none'} as any}>
                {paineis.map((q, i) => (
                  <button key={q.src} type="button" aria-label={`Ampliar o quadro ${i + 1}`}
                    onClick={() => setZoom({ src: q.src, alt: textos[i + 1] || `Quadro ${i + 1} da tirinha`, larga: false })}
                    style={{flex:'0 0 100%', scrollSnapAlign:'center', padding:'8px', border:'none', background:'#fff', cursor:'zoom-in', display:'flex', alignItems:'center', justifyContent:'center'}}>
                    <img src={urlPublica(q.src)} alt={textos[i + 1] || `Quadro ${i + 1} da tirinha`} loading={i === 0 ? 'eager' : 'lazy'}
                      onError={() => setFalhou(true)} style={{display:'block', maxWidth:'100%', maxHeight:'58vh', width:'auto', height:'auto'}} />
                  </button>
                ))}
              </div>
              {botaoSeta(-1)}
              {botaoSeta(1)}
            </div>
          )}
          {!inteira && faixasBase.length > 0 && <div style={{padding:'0 8px 8px'}}>{faixasBase.map((q, i) => imgFaixa(q, `b${i}`))}</div>}
        </div>
      )}
      {!falhou && (
        <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, marginTop:8}}>
          {!inteira ? (
            <div style={{display:'flex', alignItems:'center', gap:6}} aria-label={`Quadro ${atual + 1} de ${paineis.length}`}>
              {paineis.map((_, i) => (
                <button key={i} type="button" onClick={() => irPara(i)} aria-label={`Ir ao quadro ${i + 1}`}
                  style={{width: i === atual ? 20 : 8, height:8, borderRadius:4, border:'none', padding:0, cursor:'pointer',
                    background: i === atual ? 'var(--gold)' : 'var(--mut)', opacity: i === atual ? 1 : .45, transition:'width .2s'}} />
              ))}
              <span style={{fontSize:11, color:'var(--mut)', marginLeft:4}}>{atual + 1}/{paineis.length} · deslize ↔</span>
            </div>
          ) : (
            <span style={{fontSize:11, color:'var(--mut)'}}>🔍 Toque na {nome} para ampliar</span>
          )}
          {temQuadros && (
            <button type="button" className="btn btn-ghost btn-sm" style={{width:'auto', fontSize:12, padding:'4px 10px', minHeight:0}}
              onClick={() => { setInteira(v => !v); setAtual(0); }}>
              {inteira ? '🖼️ Quadro a quadro' : '🧩 Ver inteira'}
            </button>
          )}
        </div>
      )}
      <details open={falhou} style={{marginTop:10, background:'var(--panel-bg)', border:'1px solid var(--panel-border)', borderRadius:12, padding:'10px 14px'}}>
        <summary style={{cursor:'pointer', fontWeight:800, fontSize:13, color:'var(--txt2)'}}>📖 {falhou ? (temQuadros ? 'A tirinha (a imagem não carregou)' : 'A imagem não carregou: leia a descrição') : `Ler a descrição da ${nome}`}</summary>
        <div style={{marginTop:10, fontSize:14, lineHeight:1.65, color:'var(--txt2)'}}>
          {/* Um parágrafo por quadro: a descrição vem corrida e fica ilegível num bloco só. */}
          {String(imagem.descricao || '').replace(/\s+(?=(?:\d+º quadro|Ideia central)\b)/g, '\n\n').split('\n\n').filter(Boolean).map((t, i) => <p key={i} style={{margin:'0 0 10px'}}>{t}</p>)}
        </div>
      </details>
      {zoom && createPortal(
        <div role="dialog" aria-label={temQuadros ? 'Tirinha ampliada' : 'Imagem ampliada'} onClick={() => setZoom(null)}
          style={{position:'fixed', inset:0, zIndex:10000, background:'rgba(0,0,0,.92)', display:'flex', flexDirection:'column'}}>
          <div style={{padding:'12px 16px', display:'flex', justifyContent:'space-between', alignItems:'center', color:'#fff', fontSize:13, fontWeight:700}}>
            <span>{zoom.larga ? '↔️ Arraste para o lado' : '🤏 Use dois dedos para aproximar'}</span>
            <button type="button" className="btn btn-ghost btn-sm" style={{width:'auto'}} onClick={() => setZoom(null)}>✕ Fechar</button>
          </div>
          <div style={{flex:1, overflow:'auto', display:'flex', alignItems:'center', justifyContent: zoom.larga ? 'flex-start' : 'center'}} onClick={e => e.stopPropagation()}>
            <img src={urlPublica(zoom.src)} alt={zoom.alt}
              style={zoom.larga ? {width:'max(900px, 100vw)', maxWidth:'none', height:'auto', background:'#fff'} : {maxWidth:'100vw', maxHeight:'88vh', height:'auto', background:'#fff'}} />
          </div>
        </div>,
        document.body
      )}
    </figure>
  );
};

export const Estudo = ({ dia, prog, jogador, semana, activePair, onSaveStudy, onDayUpdated, onQuiz, onBack, onMural }: any) => {
  const initHistory = prog.history?.[dia.id] || {};
  const [notes, setNotes] = useState(initHistory.nota || '');
  const [hl, setHl] = useState<any>(initHistory.hl || {});
  const [pct, setPct] = useState(0);
  const [sel, setSel] = useState<any>(null);
  const [editOpen, setEditOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Notas privadas (Etapa 8): carrega do studyNotes (cross-device). O state local
  // vem do localStorage; só preenche com a nuvem o que estiver vazio aqui (não
  // sobrescreve o que o usuário já tem no aparelho / acabou de digitar).
  useEffect(() => {
    let cancelled = false;
    getStudyNotes(jogador.id, semana, jogador?.track || 'teen').then(map => {
      if (cancelled) return;
      const dn = map[String(dia.id)];
      if (!dn) return;
      setNotes(prev => prev && prev.length ? prev : (dn.nota || ''));
      setHl(prev => (prev && Object.keys(prev).length ? prev : (dn.hl || {})));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [jogador.id, jogador?.track, semana, dia.id]);

  // Compartilhamento com a dupla (Etapa 4): cada item tem toggle próprio
  const pairIsUserA = activePair && activePair.userA === jogador?.id;
  const myShareKey = `${semana}__${dia.id}`;
  const existingShare = activePair ? (pairIsUserA ? activePair.sharesA : activePair.sharesB)?.[myShareKey] : null;
  const [shareNote, setShareNote] = useState(!!existingShare?.note);
  const [shareHl, setShareHl] = useState((existingShare?.highlights?.length || 0) > 0);

  const allHlTexts = (h: any): string[] => Object.values(h || {}).flat().map((x: any) => x?.text).filter(Boolean);

  const applyShare = async (wantNote: boolean, wantHl: boolean, curNotes: string, curHl: any) => {
    if (!activePair?.id) return;
    const data: any = {};
    if (wantNote && curNotes.trim()) data.note = curNotes.trim();
    const texts = wantHl ? allHlTexts(curHl) : [];
    if (texts.length) data.highlights = texts;
    try {
      await setPairShare(activePair.id, !!pairIsUserA, semana, dia.id, Object.keys(data).length ? data : null);
    } catch (e) { console.error('setPairShare', e); }
  };

  // Compartilhamento com grupo(s) (Etapa 5): só destaques, nunca anotação —
  // grupo não expõe anotação individual por padrão.

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    const p = Math.min(100, Math.round(el.scrollTop / (el.scrollHeight - el.clientHeight) * 100));
    setPct(p);
  };
  
  const paras = dia.conteudo.split('\n\n').filter(Boolean);

  const handleSelectionChange = useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return setSel(null);
    const text = selection.toString().trim();
    if (text.length > 2) {
      const anchorEl = selection.anchorNode?.nodeType === 3 ? selection.anchorNode.parentElement : selection.anchorNode as HTMLElement;
      const focusEl  = selection.focusNode?.nodeType  === 3 ? selection.focusNode.parentElement  : selection.focusNode  as HTMLElement;
      const anchorP = anchorEl?.closest('[data-pidx]');
      const focusP  = focusEl?.closest('[data-pidx]');
      if (!anchorP || !focusP || anchorP !== focusP) return setSel(null);
      const pIdx = parseInt(anchorP.getAttribute('data-pidx') as string, 10);
      if (pIdx !== -1) setSel({ pIndex: pIdx, text });
      else setSel(null);
    } else {
      setSel(null);
    }
  }, []);

  useEffect(() => {
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [handleSelectionChange]);

  const addHl = (color: string) => {
    if (!sel) return;
    setHl((prev: any) => {
      const list = [...(prev[sel.pIndex] || [])];
      if (sel.hlIdx !== undefined) {
        list[sel.hlIdx] = { ...list[sel.hlIdx], color };
      } else {
        list.push({ text: sel.text, color });
      }
      return { ...prev, [sel.pIndex]: list };
    });
    setSel(null);
    window.getSelection()?.removeAllRanges();
  };

  const removeHl = (pIdx: number, hlIdx: number) => {
    setHl((prev: any) => {
      const list = [...(prev[pIdx] || [])];
      list.splice(hlIdx, 1);
      return { ...prev, [pIdx]: list };
    });
    setSel(null);
  };

  const renderP = (p: string, pIdx: number) => {
    let res: any[] = [p];
    const myHls = hl[pIdx] || [];

    myHls.forEach((h: any, hlIdx: number) => {
      const newRes: any[] = [];
      res.forEach((chunk: any) => {
        if (typeof chunk !== 'string') { newRes.push(chunk); return; }
        const parts = chunk.split(h.text);
        parts.forEach((pt, i) => {
          newRes.push(pt);
          if (i < parts.length - 1) {
            const txtColor = h.color === '#F7C600' ? '#1A0A00' : '#fff';
            newRes.push(
              <span
                key={`${hlIdx}-${i}`}
                style={{background: h.color, color: txtColor, padding:'0 3px', borderRadius:3, fontWeight: h.color === '#F7C600' ? 700 : 400, cursor:'pointer', outline: sel?.hlIdx === hlIdx && sel?.pIndex === pIdx ? '2px solid white' : 'none'}}
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); setSel({ pIndex: pIdx, text: h.text, hlIdx }); }}
              >
                {h.text}
              </span>
            );
          }
        });
      });
      res = newRes;
    });

    // Última passada: o texto que sobrou sem grifo ganha as referências
    // clicáveis. O que está grifado fica como está — o grifo é do aluno, e um
    // botão por baixo dele atrapalharia tanto a leitura quanto a seleção.
    res = res.flatMap((chunk: any, ci: number) => {
      if (typeof chunk !== 'string') return [chunk];
      return partirEmVersos(chunk).map((pedaco, pi) =>
        pedaco.tipo === 'texto'
          ? pedaco.valor
          : <VersoLink key={`v${ci}-${pi}`} valor={pedaco.valor} refBiblica={pedaco.ref} />
      );
    });

    return (
      <div key={pIdx} data-pidx={pIdx} className="para-block" style={{animation:`fadeIn .4s ease ${pIdx*.07}s both`}}>
        {res}
      </div>
    );
  };

  const wrapLeave = (fn: any) => {
    onSaveStudy(notes, hl);
    // Se a nota/destaques estão compartilhados, atualiza o conteúdo mais recente
    if (activePair?.id && (shareNote || shareHl)) applyShare(shareNote, shareHl, notes, hl);
    fn();
  };

  return (
    <div className="scr-full">
      {sel && (
        <div style={{position:'fixed', bottom: 80, left: '50%', transform: 'translateX(-50%)', background:'var(--notif-bg)', padding: '8px 14px', borderRadius: 30, display:'flex', flexDirection:'column', alignItems:'center', gap: 6, boxShadow:'0 10px 30px rgba(0,0,0,.4)', zIndex: 1000, border:'1px solid var(--notif-border)', animation:'fadeUp .2s ease'}}>
           <div style={{fontSize:10, color:'var(--mut)', fontWeight:700, textTransform:'uppercase', letterSpacing:1}}>
             {sel.hlIdx !== undefined ? '✏️ Trocar cor ou remover' : '🎨 Destacar'}
           </div>
           <div style={{display:'flex', gap:10, alignItems:'center'}}>
             {['#F7C600', '#1E9E86', '#E5006D', '#4A90D9'].map(c => (
               <div key={c} onMouseDown={(e) => { e.preventDefault(); addHl(c); }} style={{width: 30, height: 30, borderRadius: '50%', background: c, border: sel.hlIdx !== undefined && (hl[sel.pIndex]?.[sel.hlIdx]?.color === c) ? '3px solid white' : '2px solid rgba(255,255,255,.5)', cursor:'pointer', boxShadow:'0 2px 5px rgba(0,0,0,.4)', transition:'transform .1s'}} />
             ))}
             <div
               onMouseDown={(e) => {
                 e.preventDefault();
                 if (sel.hlIdx !== undefined) removeHl(sel.pIndex, sel.hlIdx);
                 else { setSel(null); window.getSelection()?.removeAllRanges(); }
               }}
               style={{width: 30, height: 30, borderRadius: '50%', background: sel.hlIdx !== undefined ? 'rgba(227,28,61,.3)' : '#333', border:'2px solid rgba(255,255,255,.2)', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', fontSize: 13}}
             >
               {sel.hlIdx !== undefined ? '🗑️' : '❌'}
             </div>
           </div>
        </div>
      )}
      <div className="hdr">
        <button className="btn btn-ghost btn-sm" onClick={() => wrapLeave(onBack)} style={{width:'auto'}}>← Voltar</button>
        <div style={{fontWeight:800,fontSize:14}}>Dia {dia.id} — {formatDiaSemana(dia.diaSemana)}{dataCurta(dia.data) ? ` · ${dataCurta(dia.data)}` : ''}</div>
        <div style={{display:'flex', alignItems:'center', gap:8}}>
          {(jogador?.isAdmin || jogador?.isProfessor) && (
            <button className="btn btn-ghost btn-sm" onClick={() => setEditOpen(true)} style={{width:'auto', padding:'4px 8px', margin:0, minHeight:0}} title="Editar conteúdo">✏️</button>
          )}
          <div className="xp-badge" style={{fontSize:12}}>~3 min</div>
        </div>
      </div>
      {editOpen && (
        <EditDayModal
          dia={dia}
          semana={semana}
          track={jogador?.track || 'teen'}
          onClose={() => setEditOpen(false)}
          onSaved={(updated: any) => { onDayUpdated?.(updated); setEditOpen(false); }}
        />
      )}
      <LembreteOracao jogador={jogador} onAbrirMural={onMural} />
      <div style={{padding:'10px 20px',background:'var(--hdr-bg)'}}>
        <div style={{display:'flex',justifyContent:'space-between',marginBottom:5}}>
          <span style={{fontSize:12,color:'var(--mut)',fontWeight:700,fontFamily:'Poppins,sans-serif'}}>Progresso de leitura</span>
          <span style={{fontSize:12,color:'var(--gold)',fontWeight:800,fontFamily:'Poppins,sans-serif'}}>{pct}%</span>
        </div>
        <div className="prog-wrap"><div className="prog-bar" style={{width:pct+'%'}}/></div>
      </div>
      <div ref={ref} onScroll={onScroll} style={{flex:1,overflowY:'auto',padding:'20px 16px 120px'}}>
        <div style={{fontWeight:900,fontSize:22,marginBottom:20,lineHeight:1.2,color:'var(--txt2)'}}>{dia.titulo}</div>
        {dia.imagem?.src && <TirinhaDoDia imagem={dia.imagem} />}
        {/* Antes do texto do dia: orar pela turma. Sai pelo resto do dia assim
            que a pessoa abre o mural ou dispensa (ver ConviteMural). */}
        {onMural && <ConviteMural jogador={jogador} onMural={() => wrapLeave(onMural)} />}
        {paras.map((p: string, i: number) => renderP(p, i))}
        <div className="verse-card" style={{marginTop:16,marginBottom:24}}>
          <div style={{fontSize:11,fontWeight:800,color:'var(--gold)',textTransform:'uppercase',letterSpacing:1,marginBottom:8}}>💡 Versículo-chave</div>
          <div style={{fontSize:15,fontStyle:'italic',lineHeight:1.65,color:'var(--txt2)',marginBottom:8,paddingLeft:8}}>"{dia.versiculoChave.texto}"</div>
          {/* A referência do versículo-chave nem sempre é uma passagem: dias de
              reflexão trazem "Reflexão"/"História" aqui, e aí não há o que abrir. */}
          <div style={{fontWeight:800,color:'var(--gold)',fontSize:13}}>
            — {ehReferencia(dia.versiculoChave.referencia)
                 ? <VersoLink valor={dia.versiculoChave.referencia} refBiblica={ehReferencia(dia.versiculoChave.referencia) as string} />
                 : dia.versiculoChave.referencia}
          </div>
        </div>
        
        <div style={{marginBottom: activePair ? 12 : 24, background:'var(--panel-bg)', padding: '16px', borderRadius: 16, border:'1px solid var(--panel-border)'}}>
          <div style={{fontSize:13,fontWeight:800,color:'var(--mut)',textTransform:'uppercase',letterSpacing:1,marginBottom:12,fontFamily:'Poppins,sans-serif'}}>📝 Minhas Anotações</div>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Escreva aqui ideias, lições ou cole trechos da lição..."
            style={{width:'100%', minHeight: 120, background:'var(--input-bg)', border:'1px solid var(--input-border)', color:'var(--txt2)', fontSize: 15, lineHeight: 1.6, padding: '14px', borderRadius: 12, resize:'vertical', outline:'none', fontFamily:'Lora,Georgia,serif', transition:'background .3s,color .3s'}}
          />
        </div>

        {/* Compartilhar com a dupla (só aparece se houver dupla ativa) */}
        {activePair && (
          <div style={{marginBottom:24, background:'rgba(30,158,134,.06)', border:'1px solid rgba(30,158,134,.22)', padding:'14px 16px', borderRadius:16}}>
            <div style={{fontSize:12, fontWeight:800, color:'var(--teal)', marginBottom:10}}>👥 Compartilhar com minha dupla</div>
            <label style={{display:'flex', alignItems:'center', gap:10, marginBottom:10, cursor:'pointer'}}>
              <input type="checkbox" checked={shareNote} onChange={e => { const v = e.target.checked; setShareNote(v); applyShare(v, shareHl, notes, hl); }} style={{accentColor:'var(--teal)', width:18, height:18}} />
              <span style={{fontSize:14, color:'var(--txt2)'}}>Compartilhar minha <strong>anotação</strong> deste dia</span>
            </label>
            <label style={{display:'flex', alignItems:'center', gap:10, cursor:'pointer', opacity: allHlTexts(hl).length ? 1 : 0.5}}>
              <input type="checkbox" checked={shareHl} disabled={!allHlTexts(hl).length} onChange={e => { const v = e.target.checked; setShareHl(v); applyShare(shareNote, v, notes, hl); }} style={{accentColor:'var(--teal)', width:18, height:18}} />
              <span style={{fontSize:14, color:'var(--txt2)'}}>Compartilhar meus <strong>destaques</strong> deste dia {allHlTexts(hl).length ? `(${allHlTexts(hl).length})` : '(nenhum ainda)'}</span>
            </label>
          </div>
        )}

        {prog.done.includes(dia.id) && !jogador?.isAdmin && !jogador?.isProfessor ? (
          <button className="btn btn-gold" style={{fontSize:19, background:'#2ECC71', filter:'brightness(0.8)', cursor:'not-allowed'}} onClick={(e) => e.preventDefault()}>✅ QUIZ CONCLUÍDO</button>
        ) : (
          <button className="btn btn-gold" onClick={() => {
            if (jogador?.isAdmin || jogador?.isProfessor || window.confirm("Atenção! O quiz só pode ser feito UMA VEZ para somar pontos no ranking.\n\nVocê já revisou todo o estudo e está pronto para começar?")) {
              wrapLeave(onQuiz);
            }
          }} style={{fontSize:19}}>
             {prog.done.includes(dia.id) && (jogador?.isAdmin || jogador?.isProfessor) ? '🎯 REFAZER QUIZ (ADM)' : '🎯 FAZER O QUIZ'}
          </button>
        )}
        <p style={{textAlign:'center',color:'rgba(185,172,230,.5)',fontSize:13,marginTop:12}}>Leitura: {pct}% completa</p>
      </div>
    </div>
  );
};

/* ===== EDIT DAY MODAL (ADMIN) ===== */
const EditDayModal = ({ dia, semana, track, onClose, onSaved }: any) => {
  const [titulo, setTitulo] = useState(dia.titulo || '');
  const [conteudo, setConteudo] = useState(dia.conteudo || '');
  const [vTexto, setVTexto] = useState(dia.versiculoChave?.texto || '');
  const [vRef, setVRef] = useState(dia.versiculoChave?.referencia || '');
  // Perguntas especiais (ordenar, pares...) passam intactas: o editor só sabe
  // editar alternativas, e preencher `opcoes` nelas corromperia o formato.
  const [pergs, setPergs] = useState<any[]>(() => (dia.perguntas || []).map((p: any) => ehEspecial(p) ? { ...p } : ({ ...p, opcoes: [...(p.opcoes || ['', '', '', ''])] })));
  const [saving, setSaving] = useState(false);

  const updatePerg = (i: number, field: string, value: any) => {
    setPergs((prev: any[]) => prev.map((p, idx) => idx === i ? { ...p, [field]: value } : p));
  };
  const updateOpcao = (i: number, oi: number, value: string) => {
    setPergs((prev: any[]) => prev.map((p, idx) => idx === i ? { ...p, opcoes: p.opcoes.map((o: string, oidx: number) => oidx === oi ? value : o) } : p));
  };

  const handleSave = async () => {
    setSaving(true);
    const data = { titulo, conteudo, versiculoChave: { texto: vTexto, referencia: vRef }, perguntas: pergs };
    try {
      await saveDayOverride(track || 'teen', semana, dia.id, data);
      onSaved({ ...dia, ...data });
    } catch (e) {
      alert('Erro ao salvar edição. Verifique sua conexão e tente novamente.');
    }
    setSaving(false);
  };

  return (
    <div style={{position:'fixed', inset:0, background:'rgba(0,0,0,.78)', zIndex:9999, display:'flex', alignItems:'center', justifyContent:'center', padding:16}}>
      <div style={{background:'var(--card)', border:'1px solid var(--panel-border)', borderRadius:16, padding:20, maxWidth:520, width:'100%', maxHeight:'85vh', overflowY:'auto', boxShadow:'0 10px 40px rgba(0,0,0,.6)'}}>
        <div style={{fontWeight:900, fontSize:17, marginBottom:16, color:'var(--txt2)', fontFamily:'Poppins,sans-serif'}}>✏️ Editar Conteúdo do Dia</div>

        <div style={{fontSize:13, color:'var(--mut)', fontWeight:800, marginBottom:8}}>Título:</div>
        <input type="text" value={titulo} onChange={e => setTitulo(e.target.value)} style={{width:'100%', padding:'10px', borderRadius:8, background:'var(--input-bg)', border:'1px solid var(--input-border)', color:'var(--txt2)', fontSize:14, marginBottom:12}} />

        <div style={{fontSize:13, color:'var(--mut)', fontWeight:800, marginBottom:8}}>Conteúdo (parágrafos separados por linha em branco):</div>
        <textarea value={conteudo} onChange={e => setConteudo(e.target.value)} style={{width:'100%', minHeight:160, padding:'10px', borderRadius:8, background:'var(--input-bg)', border:'1px solid var(--input-border)', color:'var(--txt2)', fontSize:14, lineHeight:1.5, marginBottom:12, resize:'vertical', fontFamily:'Lora,Georgia,serif'}} />

        <div style={{fontSize:13, color:'var(--mut)', fontWeight:800, marginBottom:8}}>Versículo-chave (texto):</div>
        <textarea value={vTexto} onChange={e => setVTexto(e.target.value)} style={{width:'100%', minHeight:60, padding:'10px', borderRadius:8, background:'var(--input-bg)', border:'1px solid var(--input-border)', color:'var(--txt2)', fontSize:14, marginBottom:8, resize:'vertical'}} />
        <div style={{fontSize:13, color:'var(--mut)', fontWeight:800, marginBottom:8}}>Versículo-chave (referência):</div>
        <input type="text" value={vRef} onChange={e => setVRef(e.target.value)} style={{width:'100%', padding:'10px', borderRadius:8, background:'var(--input-bg)', border:'1px solid var(--input-border)', color:'var(--txt2)', fontSize:14, marginBottom:16}} />

        <div className="sec-title" style={{marginBottom:8}}>Perguntas do Quiz</div>
        {pergs.map((p: any, i: number) => ehEspecial(p) ? (
          <div key={p.id || i} style={{background:'var(--row-bg)', borderRadius:10, padding:12, marginBottom:12}}>
            <div style={{fontSize:12, color:'var(--mut)', fontWeight:800, marginBottom:6}}>Pergunta {i + 1} · {ROTULO_TIPO[p.tipo as keyof typeof ROTULO_TIPO]}</div>
            <input type="text" value={p.pergunta} onChange={e => updatePerg(i, 'pergunta', e.target.value)} style={{width:'100%', padding:'8px', borderRadius:6, background:'var(--input-bg)', border:'1px solid var(--input-border)', color:'var(--txt2)', fontSize:13, marginBottom:8}} />
            <div style={{fontSize:12, color:'var(--txt2)', whiteSpace:'pre-line', lineHeight:1.5, marginBottom:6}}>{resumoGabarito(p)}</div>
            <div style={{fontSize:11, color:'var(--mut)', marginBottom:6}}>O gabarito deste formato não é editável aqui — só o enunciado e a explicação.</div>
            <div style={{fontSize:12, color:'var(--mut)', fontWeight:800, marginTop:4, marginBottom:6}}>Explicação:</div>
            <input type="text" value={p.explicacao || ''} onChange={e => updatePerg(i, 'explicacao', e.target.value)} style={{width:'100%', padding:'8px', borderRadius:6, background:'var(--input-bg)', border:'1px solid var(--input-border)', color:'var(--txt2)', fontSize:13}} />
          </div>
        ) : (
          <div key={p.id || i} style={{background:'var(--row-bg)', borderRadius:10, padding:12, marginBottom:12}}>
            <div style={{fontSize:12, color:'var(--mut)', fontWeight:800, marginBottom:6}}>Pergunta {i + 1}:</div>
            <input type="text" value={p.pergunta} onChange={e => updatePerg(i, 'pergunta', e.target.value)} style={{width:'100%', padding:'8px', borderRadius:6, background:'var(--input-bg)', border:'1px solid var(--input-border)', color:'var(--txt2)', fontSize:13, marginBottom:8}} />
            {p.opcoes.map((o: string, oi: number) => (
              <div key={oi} style={{display:'flex', alignItems:'center', gap:8, marginBottom:6}}>
                <input type="radio" name={`correta-${i}`} checked={p.correta === oi} onChange={() => updatePerg(i, 'correta', oi)} style={{accentColor:'var(--gold)'}} />
                <input type="text" value={o} onChange={e => updateOpcao(i, oi, e.target.value)} style={{flex:1, padding:'6px 8px', borderRadius:6, background:'var(--input-bg)', border:'1px solid var(--input-border)', color:'var(--txt2)', fontSize:13}} />
              </div>
            ))}
            <div style={{fontSize:12, color:'var(--mut)', fontWeight:800, marginTop:4, marginBottom:6}}>Explicação:</div>
            <input type="text" value={p.explicacao || ''} onChange={e => updatePerg(i, 'explicacao', e.target.value)} style={{width:'100%', padding:'8px', borderRadius:6, background:'var(--input-bg)', border:'1px solid var(--input-border)', color:'var(--txt2)', fontSize:13}} />
          </div>
        ))}

        <div style={{display:'flex', gap:10, marginTop:8}}>
          <button onClick={handleSave} disabled={saving} className={`btn btn-gold ${saving ? 'btn-dis' : ''}`} style={{flex:1, padding:'10px', fontSize:14}}>{saving ? 'Salvando...' : 'Salvar'}</button>
          <button onClick={onClose} className="btn btn-ghost" style={{flex:1, padding:'10px', fontSize:14}}>Cancelar</button>
        </div>
      </div>
    </div>
  );
};

/* ===== QUIZ ===== */
export const Quiz = ({ dia, onDone, onBack, liberado }: any) => {
  const [qi, setQi] = useState(0);
  const [ans, setAns] = useState<number | null>(null);
  // Acertou a pergunta corrente? null = ainda respondendo. Separado de `ans`
  // porque as perguntas especiais (perguntasEspeciais.tsx) não têm um índice
  // de alternativa para comparar com `correta`.
  const [acertou, setAcertou] = useState<boolean | null>(null);
  const [resps, setResps] = useState<any[]>([]);
  const [tempo, setTempo] = useState(40);
  const [elapsed, setElapsed] = useState(0);
  const [xpMsg, setXpMsg] = useState<string | null>(null);
  const timerRef = useRef<any>(null);
  const startRef = useRef<number>(0);
  const batidaRef = useRef<number>(0);

  // Anti-fraude: fechar o quiz no meio e reabrir permitia tentar de novo até
  // acertar tudo, com XP cheio. A partir da 2ª abertura do mesmo dia, o XP
  // final é zerado (ver App.tsx:handleDoneQuiz) — a 1ª reabertura é perdoada
  // (bateria, ligação, aba fechada sem querer). Contagem por data real do dia
  // porque dia.id se repete entre semanas.
  const attemptKey = `quizTentativas_${dia.data || dia.id}`;
  const [reiniciado] = useState(() => {
    try { return parseInt(localStorage.getItem(attemptKey) || '0', 10) >= 1; }
    catch { return false; }
  });
  const attemptWrittenRef = useRef(false);
  useEffect(() => {
    if (attemptWrittenRef.current) return;
    attemptWrittenRef.current = true;
    try {
      const anteriores = parseInt(localStorage.getItem(attemptKey) || '0', 10);
      localStorage.setItem(attemptKey, String(anteriores + 1));
    } catch { /* localStorage indisponível: segue sem marcar, sem quebrar o quiz */ }
  }, []);

  // Uma pergunta malformada derrubava a tela inteira no meio do quiz — e o
  // editor de conteúdo do Admin consegue gravar exatamente isso. Aqui a
  // pergunta ruim é descartada em vez de quebrar a rodada de quem responde.
  //
  // Três defeitos que este saneamento passou a cobrir, encontrados apurando
  // relatos de "pergunta corrompida":
  //
  //  - Opção VAZIA passava no filtro, porque '' também é string. O aluno via
  //    botões em branco, e a "certa" virava a primeira vazia.
  //  - Opções DUPLICADAS quebravam o rastreio da resposta certa: o código
  //    procurava a alternativa pelo TEXTO depois de embaralhar, e o texto
  //    repetido devolvia a posição errada — o aluno marcava a certa e era
  //    contado como erro. Agora o embaralhamento é por ÍNDICE, então texto
  //    repetido não confunde mais nada.
  //  - Mais de 4 opções estouravam a tela (a grade só tem 4 estilos, e o
  //    quinto índice era `undefined.cls`). Agora sobra corte em 4.
  const [shuffledPergs] = useState(() =>
    (dia.perguntas || []).flatMap((q: any) => {
      // Ordenar, ligar pares, digitar, relâmpago...: saneamento próprio.
      if (ehEspecial(q)) { const p = prepararEspecial(q); return p ? [p] : []; }
      const brutas = Array.isArray(q?.opcoes) ? q.opcoes : [];
      const validas = brutas.filter((o: any) => typeof o === 'string' && o.trim().length > 0);
      if (validas.length < 2) return [];
      const idxCorretaOriginal = typeof q.correta === 'number' ? q.correta : 0;
      // Índice da certa DEPOIS de tirar as inválidas: descartar uma opção
      // antes dela deslocaria a resposta e marcaria a errada como certa.
      const textoCerto = brutas[idxCorretaOriginal];
      const idxNasValidas = validas.indexOf(textoCerto);
      const corretaSegura = idxNasValidas >= 0 ? idxNasValidas : 0;

      const opcoes = validas.slice(0, 4);
      if (corretaSegura >= opcoes.length) return [];   // a certa foi cortada: pergunta inaproveitável

      const ordem = embaralhar(opcoes.map((_: string, i: number) => i));
      return [{
        ...q,
        opcoes: ordem.map((i: number) => opcoes[i]),
        correta: ordem.indexOf(corretaSegura),
      }];
    })
  );
  const pergs = shuffledPergs;
  const q = pergs[qi];
  const especial = ehEspecial(q);
  // A relâmpago tem relógio próprio (5 s por afirmação): o cronômetro do quiz
  // fica parado nela. Os outros tipos especiais só ganham mais tempo.
  const relampago = q?.tipo === 'relampago';
  const DUR = duracaoPergunta(q);
  const BTNS = [{cls:'qA',sym:'🔺'},{cls:'qB',sym:'🔷'},{cls:'qC',sym:'🔶'},{cls:'qD',sym:'🟢'}];

  const startTimer = useCallback(() => {
    clearInterval(timerRef.current);
    setTempo(DUR);
    setElapsed(0);
    startRef.current = Date.now();
    batidaRef.current = 0;
    if (relampago) return;
    timerRef.current = setInterval(() => {
      const e = (Date.now() - startRef.current) / 1000;
      const r = Math.max(0, DUR - e);
      setTempo(r);
      setElapsed(e);
      // Uma batida de coração por segundo nos 3 últimos. Ao zerar, quem avisa
      // é o som de errada que o respond(-1) já toca.
      const seg = Math.ceil(r);
      if (seg >= 1 && seg <= 3 && seg !== batidaRef.current) {
        batidaRef.current = seg;
        playSound('tempo');
      }
      if (r <= 0) {
        clearInterval(timerRef.current);
        if (ehEspecial(pergs[qi])) registrar(false, e);
        else respond(-1, e);
      }
    }, 80);
  }, [qi]);

  useEffect(() => {
    startTimer();
    return () => clearInterval(timerRef.current);
  }, [qi, startTimer]);

  const avancarRef = useRef<any>(null);
  const avancar = (nr: any[]) => {
    clearTimeout(avancarRef.current);
    avancarRef.current = null;
    if (qi + 1 < pergs.length) {
      setQi(qi + 1);
      setAns(null);
      setAcertou(null);
    } else {
      const ac = nr.filter(r => r.ans === r.correta).length;
      const xpT = nr.reduce((s, r) => s + r.xp, 0);
      const tM = nr.reduce((s, r) => s + r.t, 0) / nr.length;
      onDone({ acertos: ac, total: pergs.length, xpTotal: xpT, tempoMedio: tM, reiniciado });
    }
  };

  // Registro comum a todos os tipos. `ansIdx` só existe na clássica (para
  // pintar os botões); nas especiais o histórico guarda ans/correta = 1/0 —
  // assim `ans === correta` continua sendo "acertou" para a sequência de sons
  // e para a contagem de acertos, sem mudar o formato salvo.
  const registrar = (ok: boolean, elT?: number, ansIdx?: number, extra?: any) => {
    if (acertou !== null || ans !== null) return;
    clearInterval(timerRef.current);
    const t = elT !== undefined ? elT : (Date.now() - startRef.current) / 1000;
    let xp: number;
    if (q?.tipo === 'relampago') {
      // Relâmpago: 4 de 5 vale o piso (75), 5 de 5 vale o teto (100) — mesma
      // faixa da pergunta clássica, só que decidida pela perfeição, não pelo relógio.
      const mult = dia.data ? getRecencyMult(dia.data, !!liberado) : 1;
      xp = ok ? Math.round((extra?.perfeito ? 100 : 75) * mult) : 0;
    } else {
      // Tipos com mais tempo: a velocidade é proporcional ao tempo da pergunta.
      xp = xpSpeed(t * 40 / DUR, ok, dia.data, !!liberado);
    }
    setAns(ansIdx !== undefined ? ansIdx : (ok ? 1 : 0));
    setAcertou(ok);

    if (q?.tipo !== 'relampago') {
      if (ok) {
        let seq = 1;
        for (let i = resps.length - 1; i >= 0 && resps[i].ans === resps[i].correta; i--) seq++;
        playSound('correct', { seq });
      } else {
        playSound('wrong');
      }
    }

    if (xp > 0) {
      setXpMsg(`+${xp} XP ⭐${extra?.perfeito ? ' ⚡ Perfeito!' : ''}`);
      setTimeout(() => setXpMsg(null), 1400);
    }

    const registro = ansIdx !== undefined
      ? { qId: q.id, ans: ansIdx, correta: q.correta, xp, t }
      : { qId: q.id, ans: ok ? 1 : 0, correta: 1, xp, t };
    const nr = [...resps, registro];
    setResps(nr);

    // Especiais têm mais para ler (a solução inteira): botão "Continuar" e
    // avanço automático mais longo; a clássica segue nos 2,5 s de sempre.
    avancarRef.current = setTimeout(() => avancar(nr), ehEspecial(q) ? 9000 : 2500);
  };
  useEffect(() => () => clearTimeout(avancarRef.current), []);

  const respond = (idx: number, elT?: number) => {
    if (ans !== null) return;
    registrar(idx === q.correta, elT !== undefined ? elT : elapsed, idx);
  };

  // A tela do quiz rola: em celular pequeno, o "Confirmar" das especiais, a
  // lista de ordenar e o placar da relâmpago passavam do fim da tela, que era
  // overflow:hidden. O aluno achava que o quiz tinha travado, recarregava e a
  // trava anti-fraude zerava o XP do dia. Pergunta nova volta ao topo; depois
  // de responder, a explicação (e o "Continuar") é trazida para a vista.
  const telaRef = useRef<HTMLDivElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  useEffect(() => { telaRef.current?.scrollTo?.({ top: 0 }); }, [qi]);
  useEffect(() => {
    if (acertou === null) return;
    // Depois do popIn da explicação (.3s), para medir a altura já final.
    const t = setTimeout(() => {
      const tela = telaRef.current;
      if (tela && feedbackRef.current) tela.scrollTo?.({ top: tela.scrollHeight, behavior: 'smooth' });
    }, 350);
    return () => clearTimeout(t);
  }, [acertou]);

  const tPct = tempo / DUR * 100;
  const tColor = tPct > 50 ? '#2ECC71' : tPct > 25 ? '#F5C842' : '#E31C3D';
  const xpSoFar = resps.reduce((s, r) => s + r.xp, 0);

  // Dia sem nenhuma pergunta aproveitável (conteúdo ainda não preenchido ou
  // edição que apagou as opções): tela explicando, em vez de branco.
  if (!q) {
    return (
      <div className="scr">
        <div className="hdr">
          <button className="btn btn-ghost btn-sm" onClick={onBack} style={{width:'auto'}}>← Voltar</button>
          <div style={{fontWeight:900,fontSize:17}}>Quiz</div>
          <div style={{width:64}} />
        </div>
        <div style={{padding:'60px 24px', textAlign:'center', color:'var(--mut)'}}>
          <div style={{fontSize:52, marginBottom:16}}>🛠️</div>
          <div style={{fontSize:18, fontWeight:900, color:'var(--txt2)', marginBottom:8}}>Quiz indisponível</div>
          <div style={{fontSize:14, lineHeight:1.5, marginBottom:24}}>
            As perguntas deste dia ainda não estão prontas. Seu progresso não foi afetado —
            avise a liderança da classe e volte mais tarde.
          </div>
          <button className="btn btn-ghost" onClick={onBack} style={{width:'auto', display:'inline-flex'}}>Voltar ao estudo</button>
        </div>
      </div>
    );
  }

  return (
    <div className="scr-full quiz-scr" ref={telaRef}>
      {xpMsg && <div className="xp-float">{xpMsg}</div>}
      <div style={{padding:'14px 20px',background:'var(--hdr-bg)'}}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10}}>
          <div style={{display:'flex',alignItems:'center',gap:6}}>
            {/* Na relâmpago o relógio é o de cada afirmação, dentro da pergunta. */}
            <span>{relampago ? '⚡' : '⏱️'}</span>
            <span style={{fontWeight:900,fontSize:22,color:relampago ? 'var(--gold)' : tColor}}>{relampago ? 'Relâmpago' : `${Math.ceil(tempo)}s`}</span>
          </div>
          <div style={{fontWeight:800,color:'var(--mut)',fontSize:15}}>{qi + 1}/{pergs.length}</div>
          <div className="xp-badge">⭐ {xpSoFar} XP</div>
        </div>
        {!relampago && <div className="timer-wrap"><div className="timer-bar" style={{width:tPct+'%',background:tColor}}/></div>}
      </div>
      <div style={{padding:'18px 16px 0',flex:'none'}}>
        <div style={{background:'var(--g5)',borderRadius:18,padding:'20px 18px',textAlign:'center',fontWeight:800,fontSize:17,lineHeight:1.4,border:'1.5px solid rgba(247,198,0,.2)',minHeight:100,display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:6,color:'var(--txt)',fontFamily:'Poppins,sans-serif'}}>
          {especial && <span className="esp-rotulo">{ROTULO_TIPO[q.tipo as keyof typeof ROTULO_TIPO]}</span>}
          {q.pergunta}
        </div>
      </div>
      <div style={{padding:'14px 16px',flex:1}}>
        {especial ? (
          <PerguntaEspecial key={qi} q={q} revelado={acertou !== null} onResponder={(ok, extra) => registrar(ok, undefined, undefined, extra)} />
        ) : (
        <div className="quiz-grid">
          {q.opcoes.map((op: string, i: number) => {
            let ex = '';
            if (ans !== null) {
              if (i === q.correta) ex = ' correct';
              else if (i === ans && i !== q.correta) ex = ' wrong';
              else ex = ' locked';
            }
            return (
              <button key={i} className={`qbtn ${BTNS[i]?.cls || 'qA'}${ex}`} onClick={() => respond(i, undefined)} disabled={ans !== null}>
                <span className="sym">{BTNS[i]?.sym}</span>
                <span style={{fontSize:13,lineHeight:1.3}}>{op}</span>
              </button>
            );
          })}
        </div>
        )}
        {acertou !== null && (
          <div ref={feedbackRef} style={{marginTop:14,padding:'12px 16px',borderRadius:14,background:acertou?'rgba(79,184,92,.15)':'rgba(227,28,61,.15)',border:`1.5px solid ${acertou?'var(--success)':'#E31C3D'}`,animation:'popIn .3s ease'}}>
            <div style={{fontWeight:800,fontSize:14,marginBottom:4,color:acertou?'var(--success)':'#E31C3D'}}>{acertou ? '✅ Correto!' : '❌ Incorreto!'}</div>
            <div style={{fontSize:13,color:'var(--txt2)',lineHeight:1.5}}>{q.explicacao}</div>
            {especial && (
              <button className="btn btn-ghost btn-sm" style={{marginTop:10,width:'auto'}} onClick={() => avancar(resps)}>
                {qi + 1 < pergs.length ? 'Continuar ▶' : 'Ver resultado ▶'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* ===== RESULTADO ===== */
// Lembrete de oração no fim do quiz: o estudo termina conversando com Deus, e
// não no placar. A passagem gira por dia para não virar papel de parede, e o
// texto vem da mesma fonte dos versos da lição (nada é escrito à mão aqui).
export const VERSOS_ORACAO = [
  'Filipenses 4:6-7',
  '1 Tessalonicenses 5:17',
  'Mateus 6:6',
  'Tiago 5:16',
  'Salmos 145:18',
  'Jeremias 33:3',
  'Marcos 11:24',
  '1 João 5:14',
];

const CardOracao = ({ dia }: any) => {
  const referencia = VERSOS_ORACAO[Math.abs(Number(dia?.id) || 0) % VERSOS_ORACAO.length];
  const { verso } = useVerso(referencia);
  return (
    <div className="verse-card" style={{animation:'fadeUp .5s ease .75s both',textAlign:'left',padding:'24px 20px 20px',marginBottom:24}}>
      <div style={{fontSize:13,fontWeight:900,color:'var(--gold)',textTransform:'uppercase',letterSpacing:1.5,marginBottom:12,fontFamily:'Poppins,sans-serif'}}>🙏 Antes de sair, ore</div>
      {/* Sem internet e sem cache fica só a referência: melhor o convite à
          oração sem o texto do que um buraco no meio da tela. */}
      {verso
        ? <div style={{fontSize:19,fontStyle:'italic',lineHeight:1.6,color:'var(--txt2)',fontFamily:'Lora,Georgia,serif',marginBottom:12}}>"{verso.texto}"</div>
        : <div style={{fontSize:15,color:'var(--mut)',marginBottom:12}}>Abrindo o versículo de hoje…</div>}
      <div style={{fontWeight:800,color:'var(--gold)',fontSize:14,marginBottom:12}}>
        — <VersoLink valor={referencia} refBiblica={referencia} />
      </div>
      <div style={{fontSize:14,color:'var(--mut)',lineHeight:1.55}}>Um minuto de conversa com Deus fecha o estudo de hoje.</div>
    </div>
  );
};

export const Resultado = ({ res, dia, prog, onRanking, onHome, onMural }: any) => {
  const { acertos, total, xpTotal, tempoMedio, punido } = res;
  const { ic, mg } = getMsgRes(acertos, total);
  useEffect(() => {
    if (total > 0 && acertos === total && !punido) playSound('perfeito', { t: 0.9 });
  }, []);

  const badges = [];
  if (acertos === total) badges.push({ e: '🎯', l: 'Certeiro' });
  if (tempoMedio < 10) badges.push({ e: '⚡', l: 'Relâmpago' });
  if (prog.streak >= 2) badges.push({ e: '🔥', l: 'Em Chamas' });

  return (
    <div style={{minHeight:'100dvh',padding:'20px 16px 100px',textAlign:'center'}}>
      <Confetti show={true}/>
      <div style={{animation:'popIn .5s ease .2s both',fontSize:80,marginTop:20,display:'block',marginBottom:10}}>{ic}</div>
      <div style={{animation:'popIn .5s ease .4s both',fontWeight:900,fontSize:24,marginBottom:4}}>{mg}</div>
      <div style={{animation:'fadeIn .5s ease .6s both',color:'var(--mut)',fontSize:14,marginBottom:22}}>{formatDiaSemana(dia.diaSemana)}{dataCurta(dia.data) ? ` ${dataCurta(dia.data)}` : ''} — {dia.titulo}</div>
      {/* O lembrete de oração vem ANTES do placar: o estudo termina em oração,
          não na pontuação. */}
      <CardOracao dia={dia} />
      {/* O convite continua: orar sozinho e depois orar pelos outros são o
          mesmo movimento — por isso o mural entra aqui, colado no lembrete. */}
      {onMural && (
        <button className="btn btn-ghost" onClick={onMural} style={{animation:'fadeIn .5s ease .85s both', marginBottom:22, fontSize:14}}>
          🙏 ORAR PELOS PEDIDOS DA TURMA
        </button>
      )}
      <div style={{animation:'fadeUp .5s ease .9s both',display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:10,marginBottom:22}}>
        {[{e:'✅',l:'Acertos',v:`${acertos}/${total}`},{e:'⭐',l:'XP Ganho',v:`+${xpTotal}`},{e:'⏱️',l:'Tempo médio',v:`${Math.round(tempoMedio)}s`}].map(s => (
          <div key={s.l} className="purple-card" style={{padding:'12px 6px',textAlign:'center'}}>
            <div style={{fontSize:22,marginBottom:4}}>{s.e}</div>
            <div className={s.l === 'XP Ganho' ? 'res-val res-xp' : 'res-val'} style={{fontWeight:900,fontSize:18,color:'var(--gold)'}}>{s.v}</div>
            <div style={{fontSize:9,color:'var(--mut)',fontWeight:700,textTransform:'uppercase',letterSpacing:.5,marginTop:3}}>{s.l}</div>
          </div>
        ))}
      </div>
      {punido && (
        <div style={{animation:'fadeIn .5s ease 1s both',marginBottom:14,padding:'12px 16px',borderRadius:14,background:'rgba(227,28,61,.15)',border:'1.5px solid #E31C3D',textAlign:'left'}}>
          <div style={{fontWeight:800,fontSize:14,marginBottom:4,color:'#E31C3D'}}>⚠️ XP zerado</div>
          <div style={{fontSize:13,color:'var(--txt2)',lineHeight:1.5}}>Este quiz foi fechado e reaberto antes de terminar — pontos do dia não contam quando isso acontece.</div>
        </div>
      )}
      {prog.streak > 0 && <div style={{animation:'fadeIn .5s ease 1.05s both',marginBottom:14}}><div className="streak-badge" style={{fontSize:16,padding:'8px 20px'}}>🔥 Sequência: {prog.streak} dias!</div></div>}
      {badges.length > 0 && (
        <div style={{animation:'fadeIn .5s ease 1.1s both',marginBottom:22}}>
          <div style={{fontSize:11,fontWeight:800,textTransform:'uppercase',letterSpacing:2,color:'var(--mut)',marginBottom:10}}>Conquistas do dia</div>
          <div style={{display:'flex',gap:8,flexWrap:'wrap',justifyContent:'center'}}>
            {badges.map(b => <div key={b.l} className="conquista">{b.e} {b.l}</div>)}
          </div>
        </div>
      )}
      <div style={{animation:'fadeIn .5s ease 1.2s both',display:'flex',flexDirection:'column',gap:12}}>
        <button className="btn btn-gold" onClick={onRanking} style={{fontSize:17}}>🏆 VER RANKING</button>
        <button className="btn btn-ghost" onClick={onHome}>← VOLTAR AO INÍCIO</button>
      </div>
    </div>
  );
};

/* ===== EXPORTAR RANKING (imagem para WhatsApp) ===== */
const loadAvatarImg = (src: string): Promise<HTMLImageElement | null> => new Promise(res => {
  const img = new Image();
  img.onload = () => res(img);
  img.onerror = () => res(null);
  img.src = src;
});

const rrect = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
};

const truncName = (n: string, max: number) => (n || '').length > max ? (n || '').slice(0, max - 1) + '…' : (n || '');

const drawAvatar = async (c: CanvasRenderingContext2D, avatar: string, cx: number, cy: number, r: number) => {
  c.save();
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fillStyle = 'rgba(255,255,255,.12)';
  c.fill();
  c.clip();
  if (avatar?.startsWith('data:')) {
    const img = await loadAvatarImg(avatar);
    if (img) {
      const s = Math.max((r * 2) / img.width, (r * 2) / img.height);
      c.drawImage(img, cx - (img.width * s) / 2, cy - (img.height * s) / 2, img.width * s, img.height * s);
    }
  } else {
    c.font = `${Math.round(r * 1.15)}px sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(avatar || '⭐', cx, cy + r * 0.06);
  }
  c.restore();
};

const gerarImagemRanking = async (opts: {
  emDia: any[]; atrasados: any[]; regular: any[];
  type: string; licao: any; metaDias: number; zoneOn: boolean;
}): Promise<Blob | null> => {
  const { emDia, atrasados, regular, type, licao, metaDias, zoneOn } = opts;
  const isPair = type === 'duplasSemana' || type === 'duplasCampanha';
  const isSemanal = type === 'week' || type === 'weekGeral' || type === 'duplasSemana';
  // Emoji do par lado a lado; se algum for foto, cai no avatar da 1ª pessoa
  const rowAvatar = (u: any) => !isPair ? u.avatar
    : (u.aAvatar?.startsWith('data:') || u.bAvatar?.startsWith('data:')) ? (u.aAvatar || u.bAvatar)
    : `${u.aAvatar || '👤'}${u.bAvatar || '👤'}`;
  const W = 1080;
  const podio = regular.slice(0, 3);
  const listaRows = [...emDia, ...atrasados].slice(0, 12);
  const nDividers = zoneOn && emDia.length > 0 && atrasados.length > 0 ? 1 : 0;
  const H = 330 + (podio.length >= 3 ? 470 : 120) + listaRows.length * 96 + nDividers * 70 + 300 + 190;

  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  if (!c) return null;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';

  // Fundo com gradiente do app + estrelas
  const bg = c.createLinearGradient(0, 0, W * .4, H);
  bg.addColorStop(0, '#0D1E35');
  bg.addColorStop(1, '#1B3A63');
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    c.fillStyle = `rgba(247,198,0,${.08 + Math.random() * .25})`;
    c.beginPath();
    c.arc(Math.random() * W, Math.random() * H, 1 + Math.random() * 2.5, 0, Math.PI * 2);
    c.fill();
  }

  // Cabeçalho
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.font = '900 74px sans-serif';
  c.fillStyle = '#F7C600';
  const wSab = c.measureText('SABATINA').width;
  c.font = '900 74px sans-serif';
  const wQst = c.measureText('QUEST').width;
  const x0 = W / 2 - (wSab + wQst) / 2;
  c.textAlign = 'left';
  c.fillText('SABATINA', x0, 108);
  c.fillStyle = '#1E9E86';
  c.fillText('QUEST', x0 + wSab, 108);
  c.textAlign = 'center';
  c.font = '700 24px sans-serif';
  c.fillStyle = '#7DA4C8';
  c.fillText('E S C O L A   S A B A T I N A   T E E N', W / 2, 150);

  c.font = '900 52px sans-serif';
  c.fillStyle = '#FFFFFF';
  c.fillText(isPair ? '👥 RANKING DE DUPLAS' : isSemanal ? '🏆 RANKING DA SEMANA' : '🏆 RANKING DA CAMPANHA', W / 2, 235);
  c.font = '700 32px sans-serif';
  c.fillStyle = '#C8D8F0';
  c.fillText(isSemanal ? truncName(licao?.titulo || '', 42) : `Campanha ${licao?.trimestre || ''} · 13 semanas`, W / 2, 285);

  let y = 330;

  // Pódio
  if (podio.length >= 3) {
    const podX = [W / 2, W / 2 - 330, W / 2 + 330];
    const podR = [105, 78, 78];
    const podY = [y + 165, y + 205, y + 205];
    const medY = [y + 330, y + 330, y + 330];
    const medalha = ['🥇', '🥈', '🥉'];
    for (const [ord, pi] of [[1, 1], [2, 2], [0, 0]] as any) {
      const u = podio[pi];
      const cx = podX[pi], r = podR[pi], cy = podY[pi];
      if (pi === 0) {
        c.font = '64px sans-serif';
        c.fillText('👑', cx, cy - r - 24);
        c.strokeStyle = '#F7C600';
        c.lineWidth = 8;
        c.beginPath();
        c.arc(cx, cy, r + 8, 0, Math.PI * 2);
        c.stroke();
        c.shadowColor = 'rgba(247,198,0,.8)';
        c.shadowBlur = 40;
        c.beginPath();
        c.arc(cx, cy, r + 8, 0, Math.PI * 2);
        c.stroke();
        c.shadowBlur = 0;
      }
      await drawAvatar(c, rowAvatar(u), cx, cy, r);
      c.font = `900 ${pi === 0 ? 40 : 30}px sans-serif`;
      c.fillStyle = pi === 0 ? '#F7C600' : '#FFFFFF';
      c.textAlign = 'center';
      c.fillText(truncName(u.nome, isPair ? 18 : 14), cx, medY[pi]);
      c.font = '52px sans-serif';
      c.fillText(medalha[pi], cx, medY[pi] + 62);
      c.font = '900 32px sans-serif';
      c.fillStyle = '#F7C600';
      c.fillText(`${u.xp || 0} XP`, cx, medY[pi] + 112);
    }
    y += 470;
  } else {
    y += 40;
  }

  // Lista com zonas
  const mx = 60, rw = W - mx * 2;
  const drawDivider = (label: string, cor: string) => {
    c.strokeStyle = cor;
    c.lineWidth = 3;
    c.beginPath(); c.moveTo(mx, y + 32); c.lineTo(W / 2 - 290, y + 32); c.stroke();
    c.beginPath(); c.moveTo(W / 2 + 290, y + 32); c.lineTo(W - mx, y + 32); c.stroke();
    c.font = '900 26px sans-serif';
    c.fillStyle = cor;
    c.textAlign = 'center';
    c.fillText(label, W / 2, y + 42);
    y += 70;
  };

  for (let gi = 0; gi < listaRows.length; gi++) {
    const u = listaRows[gi];
    const promo = zoneOn && gi < emDia.length;
    if (nDividers && gi === emDia.length) {
      drawDivider(isPair ? '⬆ ZONA DE PROMOÇÃO — DUPLA EM DIA 🤝 ⬆' : '⬆ ZONA DE PROMOÇÃO — SORTEIO 🎰 ⬆', '#1E9E86');
    }
    const pos = regular.indexOf(u);
    rrect(c, mx, y, rw, 82, 20);
    c.fillStyle = promo ? 'rgba(30,158,134,.14)' : 'rgba(229,0,109,.09)';
    if (!zoneOn) c.fillStyle = 'rgba(255,255,255,.06)';
    c.fill();
    c.strokeStyle = promo ? 'rgba(30,158,134,.55)' : 'rgba(229,0,109,.4)';
    if (!zoneOn) c.strokeStyle = 'rgba(255,255,255,.12)';
    c.lineWidth = 3;
    c.stroke();
    c.textAlign = 'left';
    c.font = '900 34px sans-serif';
    c.fillStyle = pos < 3 ? '#F5C842' : promo ? '#1E9E86' : '#E5006D';
    c.fillText(pos < 3 ? ['🥇', '🥈', '🥉'][pos] : `${pos + 1}º`, mx + 26, y + 54);
    await drawAvatar(c, rowAvatar(u), mx + 150, y + 41, 30);
    c.font = '800 32px sans-serif';
    c.fillStyle = '#FFFFFF';
    c.fillText(truncName(u.nome, 20), mx + 200, y + 43);
    c.font = '700 22px sans-serif';
    c.fillStyle = promo ? '#2BBBA0' : '#7DA4C8';
    c.fillText(
      isPair
        ? `📅 ${fmtDias(u.dias || 0)} dias · 🤝 ${u.juntos || 0} junto${u.juntos !== 1 ? 's' : ''}${promo ? ' · em dia' : ''}`
        : promo ? `📅 ${u.dias || 0} dias · em dia 🎰` : `📅 ${u.dias || 0} dia${u.dias !== 1 ? 's' : ''}`,
      mx + 200, y + 71
    );
    c.textAlign = 'right';
    c.font = '900 34px sans-serif';
    c.fillStyle = '#F7C600';
    c.fillText(`${u.xp || 0} XP`, mx + rw - 26, y + 54);
    y += 96;
  }

  // Cartão CTA
  y += 24;
  const ctaH = 200;
  rrect(c, mx, y, rw, ctaH, 26);
  const gld = c.createLinearGradient(mx, y, mx + rw, y + ctaH);
  gld.addColorStop(0, '#F7C600');
  gld.addColorStop(1, '#C99F00');
  c.fillStyle = gld;
  c.fill();
  c.textAlign = 'center';
  c.fillStyle = '#3A2800';
  if (isPair) {
    c.font = '900 36px sans-serif';
    c.fillText('🤝 ESTUDO EM DUPLA', W / 2, y + 66);
    c.font = '700 27px sans-serif';
    c.fillText('O dia só conta cheio quando os DOIS estudam.', W / 2, y + 114);
    c.fillText('Chame alguém e subam juntos no ranking!', W / 2, y + 154);
  } else if (type === 'week') {
    c.font = '900 36px sans-serif';
    c.fillText('🎰 SORTEIO DA SEMANA!', W / 2, y + 70);
    c.font = '700 28px sans-serif';
    c.fillText('Estude todos os dias, fique na zona de', W / 2, y + 120);
    c.fillText('promoção e concorra ao sorteio!', W / 2, y + 158);
  } else {
    c.font = '900 36px sans-serif';
    c.fillText('👑 GRANDE SORTEIO DA CAMPANHA!', W / 2, y + 66);
    c.font = '700 27px sans-serif';
    c.fillText('Revise as lições e fique em dia para participar.', W / 2, y + 114);
    c.fillText('Quem sabe você é o campeão da campanha?', W / 2, y + 154);
  }
  y += ctaH + 46;

  // Rodapé com o link do app
  c.font = '700 26px sans-serif';
  c.fillStyle = '#C8D8F0';
  c.fillText('📲 Venha estudar com a gente:', W / 2, y + 16);
  c.font = '900 34px sans-serif';
  c.fillStyle = '#F7C600';
  c.fillText(window.location.origin.replace(/^https?:\/\//, ''), W / 2, y + 64);

  return new Promise(res => cv.toBlob(b => res(b), 'image/png'));
};

/* ===== DUPLA: preenchimento pela metade =====
   Peças visuais compartilhadas entre o ranking de duplas e a tela da dupla.
   Regra única: dia cheio = os dois estudaram; meio preenchido = só um estudou. */

// Trilho dia a dia (usado quando temos os dias em si — semana atual)
// Versão compacta da trilha, para as linhas do ranking. Mesma leitura dos nós
// da tela de Dupla: metade esquerda é a 1ª pessoa, direita é a 2ª — o dia só
// fica cheio quando as duas metades acendem.
export const PairStrip = ({ dias, doneA, doneB, nomeA, nomeB }: any) => (
  <div className="pd-strip">
    {(dias || []).map((d: any) => {
      const a = (doneA || []).includes(d.id);
      const b = (doneB || []).includes(d.id);
      const quem = a && b ? 'os dois' : a ? (nomeA || 'só um') : b ? (nomeB || 'só um') : 'ninguém';
      return (
        <div key={d.id} className="pd-cell" title={`${formatDiaSemana(d.diaSemana)}: ${quem}`}>
          <span className={`pd-h${a ? ' on' : ''}`} />
          <span className={`pd-h${b ? ' on' : ''}`} />
        </div>
      );
    })}
  </div>
);

// Barra proporcional (usada na campanha, onde temos só os totais do período)
export const PairBar = ({ juntos, solo, total }: any) => {
  const base = Math.max(total || 0, juntos + solo, 1);
  return (
    <div className="pd-bar">
      <div className="pd-seg full" style={{ width: `${(juntos / base) * 100}%` }} />
      <div className="pd-seg half" style={{ width: `${(solo / base) * 50}%` }} />
    </div>
  );
};

export const PairLegend = () => (
  <div className="pd-legend">
    <span><i className="full" />cheio: os dois estudaram</span>
    <span><i className="half" />metade: só um estudou</span>
    <span><i className="none" />ninguém</span>
  </div>
);

const PairAvatars = ({ a, b }: any) => (
  <div className="pd-avts">
    {[a, b].map((av: string, i: number) => (
      <div key={i} className="pd-av">
        {av?.length > 10 ? <img src={av} alt="avatar" /> : <span>{av || '👤'}</span>}
      </div>
    ))}
  </div>
);

/* ===== AUDITORIA RÁPIDA (atalho do ranking, só equipe) ===== */
// "Não apareço no ranking" / "não entrei no sorteio": em vez de abrir o painel
// e garimpar documento por documento, busca a pessoa e lista, em ordem, cada
// motivo possível — conta, turma, progresso da semana, posição e o sorteio
// semanal dia a dia (mesma régua do Sorteador: situacaoSorteioSemanal). Só
// leitura; as correções continuam no painel (Auditoria de pontuação e
// "Inserir ou mover aluno").
type ItemDiag = { nivel: 'ok' | 'aviso' | 'erro' | 'info'; texto: string };
const ICONE_DIAG: Record<ItemDiag['nivel'], string> = { ok: '✅', aviso: '⚠️', erro: '❌', info: 'ℹ️' };
const ROTULO_DIA_SORTEIO: Record<string, string> = {
  'no-dia': '✅ no dia', atrasado: '❌ fora do dia', faltou: '❌ faltou', hoje: '⏳ hoje', liberado: '🔓 liberado, falta refazer', futuro: '· ainda não abriu',
};

const AuditoriaRapida = ({ jogador, licao, ranking, isSemanaTurma }: { jogador: any; licao: any; ranking: any[]; isSemanaTurma: boolean }) => {
  const [users, setUsers] = useState<any[]>([]);
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [busca, setBusca] = useState('');
  const [alvo, setAlvo] = useState<any>(null);
  const [docs, setDocs] = useState<any[] | null>(null);
  const [erro, setErro] = useState('');

  // Admin enxerga todo mundo; professor, as turmas que conduz.
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const ts = jogador?.isAdmin ? await getTurmas() : await getTurmasQueConduzo(jogador);
        if (!vivo) return;
        setTurmas(ts);
        const us = jogador?.isAdmin
          ? await getAllUsers()
          : (await Promise.all(ts.map(t => getUsersDaTurma(t.id)))).flat();
        if (vivo) setUsers(us);
      } catch (e: any) {
        if (vivo) setErro(e?.message || 'Não foi possível carregar a lista de pessoas.');
      }
    })();
    return () => { vivo = false; };
  }, [jogador?.id, jogador?.isAdmin]);

  const encontrados = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (t.length < 2) return [];
    // Quem está no ranking mas não na lista (ex.: professor sem a turma da
    // pessoa) ainda dá para auditar pelo id do progresso.
    const vistos = new Set(users.map(u => u.id));
    const extras = (ranking || []).filter((r: any) => r.id && !vistos.has(r.id)).map((r: any) => ({ id: r.id, nome: r.nome, avatar: r.avatar, turmaId: r.turmaId, track: r.track }));
    return [...users, ...extras]
      .filter(u => (u.nome || '').toLowerCase().includes(t) || (u.email || '').toLowerCase().includes(t))
      .slice(0, 8);
  }, [busca, users, ranking]);

  const escolher = async (u: any) => {
    setAlvo(u); setBusca(''); setDocs(null); setErro('');
    try { setDocs(await getProgressoDoUsuario(u.id)); }
    catch { setErro('Não foi possível ler o progresso desta pessoa.'); setDocs([]); }
  };

  const nomeTurma = (id?: string) => (id && turmas.find(t => t.id === id)?.nome) || (id ? 'outra turma' : '');

  const diag = useMemo(() => {
    if (!alvo || !docs) return null;
    const itens: ItemDiag[] = [];
    const track = alvo.track || 'teen';
    const licaoDaTrilha = (() => {
      try { return (getTrackLessonsComHistorico(track as Track) as any[]).find(l => l.semana === licao?.semana) || licao; }
      catch { return licao; }
    })();

    // 1) Conta
    if (alvo.bloqueado) itens.push({ nivel: 'erro', texto: 'Conta bloqueada (às vezes é a conta duplicada que foi mesclada — confira se a pessoa não usa outro e-mail).' });
    if (alvo.isGuest) itens.push({ nivel: 'erro', texto: 'Está como convidado: convidado não aparece no ranking nem entra no sorteio.' });
    if (isRankingHidden(alvo.nome || '')) itens.push({ nivel: 'erro', texto: `O nome "${alvo.nome}" está na lista de nomes ocultos do ranking.` });
    if (alvo.isAdmin || alvo.isProfessor) itens.push({ nivel: 'info', texto: 'É da equipe (admin/professor): aparece em EQUIPE e não concorre ao sorteio.' });
    if (!alvo.turmaId) itens.push({ nivel: 'erro', texto: 'Sem turma no perfil: não aparece em "Minha turma" e não entra no sorteio de nenhuma turma. Use "Inserir ou mover aluno" no painel.' });
    else itens.push({ nivel: 'ok', texto: `Turma do perfil: ${nomeTurma(alvo.turmaId)}.` });

    // 2) Progresso desta semana no servidor
    const daSemana = docs.filter(d => d.week === licao?.semana);
    const daTrilha = daSemana.filter(d => (d.track || 'teen') === track);
    const doc = [...(daTrilha.length ? daTrilha : daSemana)].sort((a, b) => (b.done?.length || 0) - (a.done?.length || 0) || (b.xp || 0) - (a.xp || 0))[0];
    if (!doc) {
      itens.push({ nivel: 'erro', texto: 'Nenhum dia desta semana chegou ao servidor. Ou não estudou, ou estudou sem internet — peça para abrir o app com internet para sincronizar.' });
    } else {
      itens.push({ nivel: 'ok', texto: `Progresso da semana no servidor: ${doc.done?.length || 0} dia(s), ${doc.xp || 0} XP${(doc.track || 'teen') !== (jogador?.track || 'teen') ? ` (trilha ${doc.track})` : ''}.` });
      if (daTrilha.length > 1) itens.push({ nivel: 'aviso', texto: `Há ${daTrilha.length} registros desta semana na mesma trilha — o ranking fica com o maior.` });
      if (!doc.turmaId) itens.push({ nivel: 'erro', texto: 'O progresso da semana está SEM turma: fica fora do ranking da turma e do sorteio. O backfill de hora em hora costuma corrigir; para resolver já, use "Inserir ou mover aluno".' });
      else if (alvo.turmaId && doc.turmaId !== alvo.turmaId) itens.push({ nivel: 'erro', texto: `O progresso da semana está carimbado em "${nomeTurma(doc.turmaId)}", não na turma do perfil — conta no ranking e no sorteio da outra turma. Use "Inserir ou mover aluno" para realinhar.` });
    }

    // 3) Posição na aba aberta do ranking
    const lista = (ranking || []).filter((r: any) => !r.isAdmin && !r.isProfessor).sort((a: any, b: any) => (b.xp || 0) - (a.xp || 0));
    const pos = lista.findIndex((r: any) => r.id === alvo.id);
    if (pos >= 0) {
      itens.push(pos < 10
        ? { nivel: 'ok', texto: `Aparece no ranking desta aba em ${pos + 1}º de ${lista.length}.` }
        : { nivel: 'aviso', texto: `Está em ${pos + 1}º de ${lista.length}: a lista mostra só os 10 primeiros (fora da zona do sorteio, não aparece na tela).` });
    } else if (doc && !alvo.isAdmin && !alvo.isProfessor) {
      itens.push({ nivel: 'aviso', texto: isSemanaTurma && doc.turmaId !== jogador?.turmaId
        ? 'Não está nesta aba porque ela mostra só a SUA turma — veja em "Toda a escola".'
        : 'Não está na lista desta aba (confira os itens acima).' });
    }

    // 4) Sorteio semanal, dia a dia
    const sit = licaoDaTrilha?.dias?.length ? situacaoSorteioSemanal(doc, licaoDaTrilha) : null;
    if (sit && !alvo.isAdmin && !alvo.isProfessor) {
      itens.push(sit.status === 'dentro'
        ? { nivel: 'ok', texto: 'Sorteio da semana: DENTRO — todos os dias liberados feitos no dia certo.' }
        : sit.status === 'falta-hoje'
          ? { nivel: 'aviso', texto: 'Sorteio da semana: ainda dá — tudo certo até agora, falta fazer o dia de hoje (ou refazer o dia liberado).' }
          : { nivel: 'erro', texto: 'Sorteio da semana: FORA — algum dia passou sem ser feito ou foi feito fora da data. Se foi erro do app, doença etc., use "Refazer/Liberar 100%" na Auditoria de pontuação: refeito, o dia volta a contar.' });
    }
    return { itens, sit, doc };
  }, [alvo, docs, licao, ranking, isSemanaTurma, jogador?.turmaId, jogador?.track, turmas]);

  return (
    <div style={{ background: 'var(--panel-bg)', padding: 12, borderRadius: 12 }}>
      {!alvo ? (
        <>
          <div style={{ fontSize: 12, color: 'var(--mut)', marginBottom: 8, lineHeight: 1.5 }}>
            Alguém reclamou que não aparece no ranking ou não entrou no sorteio? Busque a pessoa — semana: <strong>{licao?.titulo || licao?.semana}</strong>.
          </div>
          <input className="inp" style={{ fontSize: 14, padding: 11 }} placeholder="Nome ou e-mail" value={busca} onChange={e => setBusca(e.target.value)} autoFocus />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
            {encontrados.map(u => (
              <div key={u.id} onClick={() => escolher(u)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', background: 'var(--row-bg)', borderRadius: 10, cursor: 'pointer' }}>
                <span style={{ fontSize: 20 }}>{(u.avatar || '').length > 10 ? '🙂' : (u.avatar || '🙂')}</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--txt2)' }}>{u.nome}</div>
                  <div style={{ fontSize: 11, color: 'var(--mut)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.email || nomeTurma(u.turmaId)}</div>
                </div>
              </div>
            ))}
            {busca.trim().length >= 2 && encontrados.length === 0 && (
              <div style={{ fontSize: 12.5, color: 'var(--mut)', padding: '6px 2px' }}>{users.length ? 'Ninguém com esse nome.' : 'Carregando a lista...'}</div>
            )}
          </div>
          {erro && <div style={{ fontSize: 12, color: 'var(--danger)', marginTop: 6 }}>{erro}</div>}
        </>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--txt)' }}>{alvo.nome}</div>
              <div style={{ fontSize: 11, color: 'var(--mut)' }}>{alvo.email || ''}</div>
            </div>
            <button onClick={() => { setAlvo(null); setDocs(null); }} style={{ background: 'none', border: '1.5px solid var(--b3)', color: 'var(--mut)', borderRadius: 8, padding: '6px 10px', fontSize: 11.5, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}>← Outra pessoa</button>
          </div>
          {!diag ? <div style={{ fontSize: 13, color: 'var(--mut)' }}>Conferindo...</div> : (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {diag.itens.map((it, k) => (
                  <div key={k} style={{ fontSize: 12.5, lineHeight: 1.45, color: it.nivel === 'erro' ? 'var(--danger)' : it.nivel === 'aviso' ? 'var(--gold)' : 'var(--txt2)' }}>
                    {ICONE_DIAG[it.nivel]} {it.texto}
                  </div>
                ))}
              </div>
              {diag.sit && !alvo.isAdmin && !alvo.isProfessor && (
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {diag.sit.dias.map(d => (
                    <div key={d.id} className="num" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11.5, padding: '5px 8px', background: 'var(--row-bg)', borderRadius: 6, color: d.situacao === 'atrasado' || d.situacao === 'faltou' ? 'var(--danger)' : 'var(--txt2)' }}>
                      <span>Dia {d.id}{d.data ? ` · ${dataCurta(d.data)}` : ''}</span>
                      <span>{ROTULO_DIA_SORTEIO[d.situacao]}{d.situacao === 'atrasado' && d.estudadoEm ? ` (feito ${dataCurta(d.estudadoEm)})` : ''}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};

/* ===== RANKING ===== */
// Abas: [Semana] [Campanha] [Duplas]. Campanha e Duplas têm um segundo nível de
// escopo (a campanha por trilha/local/geral; as duplas por semana/campanha).
const RANK_TABS = [
  { k: 'week', label: '📅 Semana' },
  { k: 'campanha', label: '👑 Campanha' },
  { k: 'duplas', label: '👥 Duplas' },
];
// Com uma trilha e um local só, "Minha Trilha", "Meu Local" e "Geral" dariam
// exatamente a mesma lista — a Campanha fica sem escopos até religar as
// ferramentas (MULTI_TRACK_ENABLED / MULTI_LOCATION_ENABLED).
const CAMPANHA_SCOPES = [
  ...(MULTI_TRACK_ENABLED ? [{ k: 'trilha', label: 'Minha Trilha' }] : []),
  ...(MULTI_LOCATION_ENABLED ? [{ k: 'geral', label: 'Meu Local' }] : []),
  { k: 'season', label: MULTI_TRACK_ENABLED || MULTI_LOCATION_ENABLED ? 'Geral' : 'Campanha' },
];
const DUPLA_SCOPES = [
  { k: 'duplasSemana', label: 'Semana' },
  { k: 'duplasCampanha', label: 'Campanha' },
];
// A semana ganha escopo quando o aluno tem turma (Fase 4): a assinatura ao vivo
// passou a ler só a turma dele — é ali que está a economia de leitura — e a
// escola inteira vira uma foto sob demanda, em vez de assinatura permanente.
// Sem turma, não há o que escolher: a assinatura já é a semana inteira.
const SEMANA_SCOPES = [
  { k: 'week', label: 'Minha turma' },
  { k: 'weekGeral', label: 'Toda a escola' },
];

export const Ranking = ({ jogador, ranking: rankingAtual, prog, type, onChangeType, onBack, licao: licaoAtual, rankingLoading: carregandoAtual, onRefresh, onSorteador, onTelao }: any) => {
  // Seletor de semana (o mesmo do sorteio) nas abas da SEMANA individual. A
  // semana atual continua vindo da assinatura ao vivo do App; uma semana
  // passada é uma foto lida uma vez (getWeeklyRankingDaTurma / getWeeklyRanking
  // — as mesmas consultas do Sorteador). Daqui para baixo, `licao` e
  // `ranking` são os da semana ESCOLHIDA: zona do sorteio, auditoria rápida e
  // compartilhamento passam a falar dela.
  const comSeletorSemana = type === 'week' || type === 'weekGeral';
  const [licaoSel, setLicaoSel] = useState<any>(null);
  const [linhasPassadas, setLinhasPassadas] = useState<any[] | null>(null);
  const semanaPassada = comSeletorSemana && !!licaoSel && licaoSel.semana !== licaoAtual?.semana;
  useEffect(() => {
    if (!semanaPassada) { setLinhasPassadas(null); return; }
    let vivo = true;
    setLinhasPassadas(null);
    (type === 'week' && jogador?.turmaId ? getWeeklyRankingDaTurma(licaoSel.semana, jogador.turmaId) : getWeeklyRanking(licaoSel.semana))
      .then(rows => { if (vivo) setLinhasPassadas(rows || []); })
      .catch(() => { if (vivo) setLinhasPassadas([]); });
    return () => { vivo = false; };
  }, [semanaPassada, licaoSel?.semana, type, jogador?.turmaId]);
  const licao = semanaPassada ? licaoSel : licaoAtual;
  const ranking = semanaPassada ? (linhasPassadas || []) : rankingAtual;
  const rankingLoading = semanaPassada ? linhasPassadas === null : carregandoAtual;

  // Rankings por local (trilha/geral) vêm pré-calculados e são ordenados por
  // DIAS no período (métrica justa entre trilhas); a semana continua por XP.
  // O de duplas segue a mesma lógica de dias, mas com a métrica da dupla
  // (dia cheio = os dois; meio dia = só um), que é o próprio critério do rank.
  const isPair = type === 'duplasSemana' || type === 'duplasCampanha';
  // 'weekGeral' É semanal: é a mesma semana da turma, só que com a escola
  // inteira. Ficar de fora daqui fazia a meta da zona de rebaixamento ser
  // calculada sobre as 13 semanas da campanha (e o título/texto do
  // compartilhamento virar "campanha"): todo mundo aparecia atrasado na aba
  // "Toda a escola" com números de semana contra uma meta de temporada.
  const isSemanal = type === 'week' || type === 'weekGeral' || type === 'duplasSemana';
  // Só o ranking de DUPLAS ordena por dias — ali "dias" é a métrica da dupla
  // (dia cheio = os dois; meio dia = só um), que é o próprio critério.
  // Semana e campanha ordenam por PONTOS: a campanha é a soma do XP de todas
  // as lições até hoje.
  const porDias = isPair;
  const mainTab = (type === 'week' || type === 'weekGeral') ? 'week' : isPair ? 'duplas' : 'campanha';

  const { todosRegular, regular, staff } = useMemo(() => {
    const all = isPair
      ? [...ranking].map((r: any) => ({
          ...r,
          nome: pairNome(r.aNome, r.bNome),
          dias: r.dias ?? pairDias(r.diasA || 0, r.diasB || 0),
          xp: r.xp || 0,
          eu: r.aId === jogador.id || r.bId === jogador.id,
        }))
      : [...ranking].map((r: any) => {
          const isMe = r.id === jogador.id;
          const nome = isMe ? jogador.nome : r.nome;
          const avatar = isMe ? jogador.avatar : r.avatar;
          const ehSemanaAtual = (type === 'week' || type === 'weekGeral') && !semanaPassada;
          const dias = isMe && ehSemanaAtual ? (prog.done?.length || 0) : (r.dias ?? (r.done?.length || 0));
          const xp = isMe && ehSemanaAtual ? (prog.xp || 0) : (r.xp || 0);
          // A situação no sorteio sai do history: o meu vem do aparelho (mais
          // novo que a assinatura logo depois do quiz), igual a dias e XP.
          const meuHist = isMe && ehSemanaAtual ? { done: prog.done || [], history: prog.history || {}, liberados: prog.liberados || [] } : {};
          const isAdmin = r.isAdmin || (isMe && !!jogador.isAdmin);
          const isProfessor = !isAdmin && (r.isProfessor || (isMe && !!jogador.isProfessor));
          return { ...r, ...meuHist, nome, avatar, dias, xp, isAdmin, isProfessor, eu: isMe };
        });
    const bySort = porDias
      ? (a: any, b: any) => (b.dias - a.dias) || (b.xp - a.xp)
      : (a: any, b: any) => b.xp - a.xp;
    const todos = all.filter((r: any) => !r.isAdmin && !r.isProfessor).sort(bySort);
    return {
      // `todosRegular`: a lista inteira, para a zona do sorteio semanal (todo
      // mundo que está concorrendo aparece, não só o top 10) e para a minha
      // posição real quando eu fico abaixo do 10º.
      todosRegular: todos,
      regular: todos.slice(0, 10),
      staff: all.filter((r: any) => r.isAdmin || r.isProfessor).sort(bySort),
    };
  }, [ranking, jogador, type, prog, porDias, isPair, semanaPassada]);

  // Turma mista: só na semana da MINHA turma (regra em ehRankingMisto).
  const turmaMista = type === 'week' && !!jogador?.turmaId && ehRankingMisto(todosRegular);

  const faixaTrilha = (r: any) => {
    const cor = turmaMista ? COR_TRILHA_MISTA[(r.track || 'teen') as Track]?.cor : undefined;
    return cor ? <div style={{height:4,width:36,borderRadius:2,background:cor,margin:'3px auto 0'}}/> : null;
  };

  const myIsStaff = !!jogador.isAdmin || !!jogador.isProfessor;
  const myIdx = myIsStaff
    ? staff.findIndex((r: any) => r.eu)
    : todosRegular.findIndex((r: any) => r.eu);
  const meds = ['🥇','🥈','🥉'];

  // Nº de semanas da campanha ATUAL — não fixo em 13: no primeiro dia de uma
  // temporada nova só existe 1 lição publicada, e o texto de carregamento não
  // pode prometer "13 semanas" antes delas existirem.
  const semanasCampanha = useMemo(() => getTrackLessons(jogador?.track)
    .filter((l: any) => !l.isAdminOnly && l.trimestre === licao?.trimestre).length
  , [jogador?.track, licao?.trimestre]);

  // Zonas estilo divisão: em dia com os dias liberados → zona do sorteio;
  // 1+ dia liberado sem fazer → zona de rebaixamento.
  //
  // Na SEMANA individual a zona é a do sorteio de verdade (situacaoSorteioSemanal,
  // a mesma régua do Sorteador): cada dia liberado feito NO DIA dele. Antes era
  // só "tem dias suficientes", e quem atrasou um dia aparecia na zona do
  // sorteio sem estar no sorteio — era a origem do "eu estava na zona e não
  // entrei". A zona lista TODOS os que estão concorrendo (não só o top 10).
  const sorteioSemanal = isSemanal && !isPair;
  const situacaoPorId = useMemo(() => {
    const m = new Map<string, SituacaoSorteioSemanal>();
    if (!sorteioSemanal || !licao?.dias?.length) return m;
    for (const r of todosRegular) m.set(r.id, situacaoSorteioSemanal(r, licao));
    return m;
  }, [sorteioSemanal, todosRegular, licao]);

  const { zoneOn, metaDias, emDia, atrasados } = useMemo(() => {
    const h = new Date();
    const hojeISO = new Date(h.getTime() - h.getTimezoneOffset() * 60000).toISOString().split('T')[0];
    let meta = 0;
    if (isSemanal) {
      meta = (licao?.dias || []).filter((d: any) => d.data && d.data <= hojeISO).length;
    } else {
      meta = getTrackLessons(jogador?.track)
        .filter((l: any) => !l.isAdminOnly && l.trimestre === licao?.trimestre)
        .reduce((acc: number, l: any) => acc + l.dias.filter((d: any) => d.data && d.data <= hojeISO).length, 0);
    }
    const on = meta > 0;
    if (on && sorteioSemanal) {
      const dentro = todosRegular.filter((r: any) => situacaoPorId.get(r.id)?.status === 'dentro');
      const resto = todosRegular.filter((r: any) => situacaoPorId.get(r.id)?.status !== 'dentro');
      return { zoneOn: true, metaDias: meta, emDia: dentro, atrasados: resto.slice(0, Math.max(0, 10 - dentro.length)) };
    }
    return {
      zoneOn: on,
      metaDias: meta,
      emDia: on ? regular.filter((r: any) => (r.dias || 0) >= meta) : regular,
      atrasados: on ? regular.filter((r: any) => (r.dias || 0) < meta) : [],
    };
  }, [regular, todosRegular, type, licao, isSemanal, sorteioSemanal, situacaoPorId]);

  // Som da posição: toca uma vez por ranking aberto, depois do "revelar" do
  // rufar (App.loadLatestRanking). A posição anterior fica no aparelho —
  // comparar com a última vez que ESTA pessoa viu, sem leitura a mais.
  const somPosRef = useRef<string | null>(null);
  useEffect(() => {
    if (myIsStaff || semanaPassada || rankingLoading || !ranking?.length) return;
    const chave = `rankPos_${type}_${isSemanal ? licao?.semana : licao?.trimestre}`;
    if (somPosRef.current === chave) return;
    somPosRef.current = chave;
    const pos = myIdx;
    const promo = zoneOn && emDia.some((r: any) => r.eu);
    const antes = gs(chave, null);
    ss(chave, { pos, promo });
    const t = 1.4;
    if (pos >= 0 && pos < 3) playSound(pos === 0 ? 'ouro' : pos === 1 ? 'prata' : 'bronze', { t });
    else if (antes && antes.pos !== pos) playSound(pos >= 0 && (antes.pos < 0 || pos < antes.pos) ? 'subiu' : 'caiu', { t });
    if (promo && antes && !antes.promo) playSound('promocao', { t: t + 1.2 });
  }, [ranking, rankingLoading, type, myIdx, zoneOn, emDia, myIsStaff, isSemanal, licao?.semana, licao?.trimestre]);

  const [auditoriaAberta, setAuditoriaAberta] = useState(false);
  const [sharing, setSharing] = useState(false);
  const handleExport = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const blob = await gerarImagemRanking({ emDia, atrasados, regular, type, licao, metaDias, zoneOn });
      if (!blob) throw new Error('Falha ao gerar imagem');
      const url = window.location.origin;
      const texto = isPair
        ? `👥 Ranking de duplas — ${isSemanal ? (licao?.titulo || 'esta semana') : `campanha ${licao?.trimestre || ''}`}\n🤝 O dia só conta cheio quando os DOIS estudam. Chame alguém e venha para o topo!\n📲 ${url}`
        : isSemanal
          ? `🏆 Ranking da semana — ${licao?.titulo || ''}\n🎰 Estude todos os dias e concorra ao sorteio!\n📲 Venha estudar com a gente: ${url}`
          : `🏆 Ranking da campanha ${licao?.trimestre || ''}\n👑 Revise as lições, fique em dia e participe do GRANDE SORTEIO da campanha! Quem sabe você é o campeão!\n📲 Venha estudar com a gente: ${url}`;
      const file = new File([blob], 'ranking-sabatinaquest.png', { type: 'image/png' });
      if ((navigator as any).canShare?.({ files: [file] })) {
        await (navigator as any).share({ files: [file], text: texto });
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'ranking-sabatinaquest.png';
        a.click();
        URL.revokeObjectURL(a.href);
        try { await navigator.clipboard.writeText(texto); } catch {}
        alert('Imagem baixada! O texto com o link foi copiado — cole no WhatsApp junto com a imagem. 📲');
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') console.error('Erro ao exportar ranking:', e);
    }
    setSharing(false);
  };

  const renderRow = (r: any, zone: 'promo' | 'down' | '') => {
    const eu = !!r.eu;
    const corTrilha = turmaMista ? COR_TRILHA_MISTA[(r.track || 'teen') as Track]?.cor : undefined;
    const i = todosRegular.indexOf(r);
    const atraso = metaDias - (r.dias || 0);
    const sit = situacaoPorId.get(r.id);
    const nAtrasados = sit ? sit.dias.filter(d => d.situacao === 'atrasado').length : 0;
    const nFaltou = sit ? sit.dias.filter(d => d.situacao === 'faltou').length : 0;
    const bg = eu ? 'linear-gradient(135deg,rgba(247,198,0,.1),rgba(247,198,0,.04))'
      : zone === 'promo' ? 'linear-gradient(135deg,rgba(30,158,134,.1),rgba(30,158,134,.03))'
      : zone === 'down' ? 'linear-gradient(135deg,rgba(229,0,109,.08),rgba(229,0,109,.02))'
      : 'var(--g2)';
    const bd = eu ? 'rgba(247,198,0,.4)' : zone === 'promo' ? 'rgba(30,158,134,.4)' : zone === 'down' ? 'rgba(229,0,109,.3)' : 'var(--b2)';
    return (
      <div key={r.id} style={{background:bg,border:`2px solid ${bd}`,...(corTrilha ? {borderLeft:`8px solid ${corTrilha}`} : {}),borderRadius:14,padding:'12px 16px',display:'flex',alignItems:'center',gap:12,animation:`popIn .3s ease ${i*.05}s both`,color:'var(--txt)'}}>
        <div style={{fontWeight:900,fontSize:16,width:26,textAlign:'center',color:i<3?'#F5C842':zone==='promo'?'var(--teal)':zone==='down'?'var(--magenta)':'var(--mut)'}}>{i < 3 ? meds[i] : `${i + 1}º`}</div>
        {isPair
          ? <PairAvatars a={r.aAvatar} b={r.bAvatar} />
          : (
            <div style={{width: 40, height: 40, borderRadius: '50%', background:'rgba(255,255,255,.1)', display:'flex', alignItems:'center', justifyContent:'center', fontSize: 22, overflow:'hidden', flexShrink:0}}>
              {r.avatar?.length > 10 ? <img src={r.avatar} style={{width:'100%', height:'100%', objectFit:'cover'}} alt="avatar"/> : <span>{r.avatar}</span>}
            </div>
          )}
        <div style={{flex:1, minWidth:0}}>
          <div style={{fontWeight:800,fontSize:15,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',color:'var(--txt)'}}>{r.nome}{eu ? ' 👈' : ''}</div>
          <div style={{fontSize:12,color:zone==='promo'?'var(--teal)':zone==='down'?'var(--magenta)':'var(--mut)',marginTop:2,fontWeight:zone?700:400}}>
            {isPair
              ? <>📅 {fmtDias(r.dias || 0)} de {metaDias || (licao?.dias?.length || 0)} · 🤝 {r.juntos || 0} junto{r.juntos!==1?'s':''} · ½ {pairSolo(r.diasA || 0, r.diasB || 0, r.juntos || 0)} sozinho{pairSolo(r.diasA || 0, r.diasB || 0, r.juntos || 0)!==1?'s':''}</>
              : zone === 'promo'
                ? <>📅 {r.dias || 0} dia{r.dias!==1?'s':''} · {isSemanal ? '🎰 no sorteio' : '✅ em dia'}</>
                : zone === 'down' && sit
                  ? (sit.status === 'falta-hoje'
                    ? <>📅 {r.dias || 0} dia{r.dias!==1?'s':''} · ⏳ estude hoje para seguir no sorteio</>
                    : <>📅 {r.dias || 0} dia{r.dias!==1?'s':''} · ❌ fora do sorteio{nAtrasados ? ` · ${nAtrasados} feito${nAtrasados!==1?'s':''} fora do dia` : ''}{nFaltou ? ` · ${nFaltou} faltando` : ''}</>)
                : zone === 'down'
                  ? <>📅 {r.dias || 0} dia{r.dias!==1?'s':''} · ⚠️ {atraso} dia{atraso!==1?'s':''} atrasado{atraso!==1?'s':''}</>
                  : <>📅 {r.dias || 0} dia{r.dias!==1?'s':''} estudado{r.dias!==1?'s':''}</>}
          </div>
          {isPair && (type === 'duplasSemana'
            ? <PairStrip dias={licao?.dias} doneA={r.doneA} doneB={r.doneB} nomeA={firstName(r.aNome)} nomeB={firstName(r.bNome)} />
            : <PairBar juntos={r.juntos || 0} solo={pairSolo(r.diasA || 0, r.diasB || 0, r.juntos || 0)} total={metaDias} />)}
        </div>
        <div style={{fontWeight:900,color:'var(--gold)',fontSize:15,flexShrink:0}}>{r.xp || 0} XP</div>
      </div>
    );
  };

  return (
    <div className="scr" style={{paddingBottom:100}}>
      <div className="hdr">
        <button className="btn btn-ghost btn-sm" onClick={onBack} style={{width:'auto'}}>← Voltar</button>
        <div style={{fontWeight:900,fontSize:17}}>🏆 Ranking</div>
        <button className="btn btn-ghost btn-sm" onClick={shareApp} style={{width:'auto',padding:'8px',fontSize:14}}>🔗</button>
      </div>
      
      <div style={{padding:'4px 16px 12px'}}>
        <div style={{display:'flex',background:'var(--g3)',borderRadius:12,padding:4,gap:2}}>
          {RANK_TABS.map(t => {
            return (
              <div
                key={t.k}
                onClick={() => onChangeType(t.k === 'campanha' ? CAMPANHA_SCOPES[0].k : t.k === 'duplas' ? 'duplasSemana' : 'week')}
                style={{flex:1,textAlign:'center',padding:'8px 4px',borderRadius:8,fontWeight:800,fontSize:13,cursor:'pointer',transition:'background .2s',background:mainTab===t.k?'rgba(247,198,0,.15)':'transparent',color:mainTab===t.k?'var(--gold)':'var(--mut)',fontFamily:'Poppins,sans-serif'}}
              >{t.label}</div>
            );
          })}
        </div>
        {mainTab === 'week' && !!jogador?.turmaId && (
          <div style={{display:'flex',gap:6,marginTop:8,justifyContent:'center',flexWrap:'wrap'}}>
            {SEMANA_SCOPES.map(s => (
              <div
                key={s.k}
                onClick={() => onChangeType(s.k)}
                style={{padding:'6px 14px',borderRadius:20,fontSize:12,fontWeight:800,cursor:'pointer',fontFamily:'Poppins,sans-serif',border:`1.5px solid ${type===s.k?'rgba(247,198,0,.5)':'var(--b2)'}`,background:type===s.k?'rgba(247,198,0,.12)':'transparent',color:type===s.k?'var(--gold)':'var(--mut)'}}
              >{s.label}</div>
            ))}
            {type === 'weekGeral' && rankingLoading && (
              <div style={{padding:'6px 10px',fontSize:12,color:'var(--mut)'}}>⏳</div>
            )}
          </div>
        )}
        {mainTab !== 'week' && (mainTab === 'duplas' || CAMPANHA_SCOPES.length > 1) && (
          <div style={{display:'flex',gap:6,marginTop:8,justifyContent:'center',flexWrap:'wrap'}}>
            {(mainTab === 'campanha' ? CAMPANHA_SCOPES : DUPLA_SCOPES).map(s => {
              return (
                <div
                  key={s.k}
                  onClick={() => onChangeType(s.k)}
                  style={{padding:'6px 14px',borderRadius:20,fontSize:12,fontWeight:800,cursor:'pointer',fontFamily:'Poppins,sans-serif',border:`1.5px solid ${type===s.k?'rgba(247,198,0,.5)':'var(--b2)'}`,background:type===s.k?'rgba(247,198,0,.12)':'transparent',color:type===s.k?'var(--gold)':'var(--mut)'}}
                >{s.label}</div>
              );
            })}
            {/* A semana chega por assinatura; as semanas antigas da campanha são
                lidas uma vez e ficam em memória — daí o atualizar manual. */}
            {!isSemanal && onRefresh && (
              <div
                onClick={() => !rankingLoading && onRefresh()}
                style={{padding:'6px 12px',borderRadius:20,fontSize:12,fontWeight:800,cursor:rankingLoading?'default':'pointer',fontFamily:'Poppins,sans-serif',border:'1.5px solid var(--b2)',background:'transparent',color:'var(--mut)',opacity:rankingLoading?.5:1}}
                title="Recarregar as semanas anteriores"
              >{rankingLoading ? '⏳' : '🔄'}</div>
            )}
          </div>
        )}
      </div>

      {comSeletorSemana && (
        <div style={{padding:'0 16px'}}>
          <SeletorLicao
            track={jogador?.track || 'teen'}
            licao={licao}
            incluirHistorico
            titulo="📅 Semana do ranking"
            onChange={(l) => setLicaoSel(l?.semana === licaoAtual?.semana ? null : l)}
            nota={semanaPassada ? 'Semana encerrada: a zona mostra quem entrou no sorteio dela.' : undefined}
          />
        </div>
      )}

      {myIsStaff && onTelao && (
        <div style={{padding:'0 16px 8px'}}>
          <button className="btn btn-gold btn-sm" onClick={() => onTelao(comSeletorSemana ? licao : licaoAtual)} style={{width:'100%', margin:0}}>📺 Telão: ranking, campeões e sorteio</button>
        </div>
      )}
      {myIsStaff && (
        <div style={{display:'flex', gap:8, padding:'0 16px 12px'}}>
          {onSorteador && (
            <button className="btn btn-ghost btn-sm" onClick={() => onSorteador(comSeletorSemana ? licao : licaoAtual)} style={{flex:1, margin:0}}>🎰 Ir para o sorteio</button>
          )}
          <button className="btn btn-ghost btn-sm" onClick={() => setAuditoriaAberta(a => !a)} style={{flex:1, margin:0}}>
            {auditoriaAberta ? '✕ Fechar auditoria' : '🔎 Não apareço / não entrei'}
          </button>
        </div>
      )}
      {myIsStaff && auditoriaAberta && (
        <div style={{padding:'0 16px 12px'}}>
          <AuditoriaRapida jogador={jogador} licao={licao} ranking={ranking} isSemanaTurma={type === 'week'} />
        </div>
      )}

      {rankingLoading && (
        <div style={{margin:'0 16px 12px', padding:'14px 16px', borderRadius:12, background:'rgba(30,158,134,.08)', border:'1px solid rgba(30,158,134,.25)', fontSize:13, color:'var(--txt2)', lineHeight:1.5}}>
          ⏳ Somando as {semanasCampanha} semana{semanasCampanha !== 1 ? 's' : ''} da campanha...
        </div>
      )}

      {isPair && <div style={{padding:'0 16px 10px'}}><PairLegend /></div>}

      {regular.length > 0 && (
        <div style={{padding:'0 16px 4px'}}>
          <button className="btn btn-gold" onClick={handleExport} disabled={sharing} style={{fontSize:14,padding:'12px 20px',opacity:sharing?.7:1}}>
            {sharing ? '⏳ GERANDO IMAGEM...' : '📤 COMPARTILHAR NO WHATSAPP'}
          </button>
        </div>
      )}
      
      {regular.length >= 3 && (
        <div style={{padding:'8px 16px 0'}}>
          <div className="podium">
            <div className="pod-col">
              {isPair ? <PairAvatars a={regular[1].aAvatar} b={regular[1].bAvatar} /> : (
                <div style={{width: 44, height: 44, borderRadius: '50%', background:'rgba(255,255,255,.1)', display:'flex', alignItems:'center', justifyContent:'center', fontSize: 24, overflow:'hidden', margin:'0 auto 4px', flexShrink:0}}>
                  {regular[1].avatar?.length > 10 ? <img src={regular[1].avatar} style={{width:'100%', height:'100%', objectFit:'cover'}} alt="avatar"/> : <span>{regular[1].avatar}</span>}
                </div>
              )}
              <div style={{fontWeight:800,fontSize:12,maxWidth:74,textAlign:'center',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{regular[1].nome}</div>
              {faixaTrilha(regular[1])}
              <div className="pod-base p2">🥈</div>
              <div style={{fontWeight:900,color:'var(--gold)',fontSize:12,lineHeight:1.1}}>{regular[1].xp} XP</div>
              <div style={{fontSize:10,color:'var(--mut)',marginTop:1}}>📅 {fmtDias(regular[1].dias || 0)} d</div>
            </div>
            <div className="pod-col">
              <div style={{fontSize:20,animation:'bounce 2s ease-in-out infinite'}}>👑</div>
              {isPair ? <PairAvatars a={regular[0].aAvatar} b={regular[0].bAvatar} /> : (
                <div style={{width: 62, height: 62, borderRadius: '50%', background:'rgba(255,255,255,.1)', display:'flex', alignItems:'center', justifyContent:'center', fontSize: 34, overflow:'hidden', margin:'0 auto 4px', flexShrink:0, border:'2.5px solid #F5C842', animation:'goldGlow 2.2s infinite'}}>
                  {regular[0].avatar?.length > 10 ? <img src={regular[0].avatar} style={{width:'100%', height:'100%', objectFit:'cover'}} alt="avatar"/> : <span>{regular[0].avatar}</span>}
                </div>
              )}
              <div style={{fontWeight:900,fontSize:14,maxWidth:86,textAlign:'center',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',color:'var(--gold)'}}>{regular[0].nome}</div>
              {faixaTrilha(regular[0])}
              <div className="pod-base p1">🥇</div>
              <div style={{fontWeight:900,color:'var(--gold)',fontSize:14,lineHeight:1.1}}>{regular[0].xp} XP</div>
              <div style={{fontSize:11,color:'var(--gold)',fontWeight:800,marginTop:1}}>📅 {fmtDias(regular[0].dias || 0)} d</div>
            </div>
            <div className="pod-col">
              {isPair ? <PairAvatars a={regular[2].aAvatar} b={regular[2].bAvatar} /> : (
                <div style={{width: 44, height: 44, borderRadius: '50%', background:'rgba(255,255,255,.1)', display:'flex', alignItems:'center', justifyContent:'center', fontSize: 24, overflow:'hidden', margin:'0 auto 4px', flexShrink:0}}>
                  {regular[2].avatar?.length > 10 ? <img src={regular[2].avatar} style={{width:'100%', height:'100%', objectFit:'cover'}} alt="avatar"/> : <span>{regular[2].avatar}</span>}
                </div>
              )}
              <div style={{fontWeight:800,fontSize:11,maxWidth:70,textAlign:'center',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{regular[2].nome}</div>
              {faixaTrilha(regular[2])}
              <div className="pod-base p3">🥉</div>
              <div style={{fontWeight:900,color:'var(--gold)',fontSize:12,lineHeight:1.1}}>{regular[2].xp} XP</div>
              <div style={{fontSize:10,color:'var(--mut)',marginTop:1}}>📅 {fmtDias(regular[2].dias || 0)} d</div>
            </div>
          </div>
        </div>
      )}
      <div className="sec" style={{marginTop:4}}>
        <div className="sec-title" style={{textTransform:'none', letterSpacing:'normal'}}>
          {type === 'week'
            ? `📖 Lição: ${licao?.titulo || 'Carregando...'}`
            : type === 'trilha'
              ? `🎯 Minha trilha · ${licao?.trimestre || ''}`
              : type === 'geral'
                ? `🏠 Meu local · ${licao?.trimestre || ''}`
                : type === 'duplasSemana'
                  ? `👥 Duplas da semana · ${licao?.titulo || ''}`
                  : type === 'duplasCampanha'
                    ? `👥 Duplas da campanha · ${licao?.trimestre || ''}`
                    : `👑 Campanha: ${licao?.trimestre || 'Carregando...'}`}
        </div>
        {zoneOn && (
          <div className="zone-hint">
            {isPair
              ? <>🤝 A dupla precisa somar {metaDias} dia{metaDias!==1?'s':''} para ficar em dia — e o dia só conta cheio quando os DOIS estudam</>
              : sorteioSemanal
                ? <>🎰 Sorteio da semana: cada dia feito <strong>no dia dele</strong>. Um dia atrasado ou faltando tira do sorteio desta semana (mas a semana ainda conta na campanha)</>
                : <>🎰 Fique em dia com os {metaDias} dia{metaDias!==1?'s':''} já liberado{metaDias!==1?'s':''} para participar do sorteio</>}
          </div>
        )}
        {turmaMista && (
          <div style={{display:'flex',justifyContent:'center',gap:16,fontSize:12,fontWeight:800,marginBottom:8}}>
            {(['youngAdult', 'adult'] as Track[]).map(t => (
              <span key={t} style={{display:'flex',alignItems:'center',gap:6,color:'var(--txt2)'}}>
                <span style={{width:12,height:12,borderRadius:3,background:COR_TRILHA_MISTA[t]!.cor}}/>{COR_TRILHA_MISTA[t]!.rotulo}
              </span>
            ))}
          </div>
        )}
        <div style={{display:'flex',flexDirection:'column',gap:8}}>
          {emDia.map((r: any) => renderRow(r, zoneOn ? 'promo' : ''))}
          {zoneOn && emDia.length > 0 && (
            <div className="zone-divider promo">
              <div className="zl"/>
              <div className="zt">⬆ ZONA DE PROMOÇÃO — {isPair ? 'DUPLA EM DIA 🤝' : sorteioSemanal ? `SORTEIO 🎰 ${emDia.length} concorrendo` : 'EM DIA 📖'} ⬆</div>
              <div className="zl"/>
            </div>
          )}
          {zoneOn && atrasados.length > 0 && (
            <div className="zone-divider down">
              <div className="zl"/>
              <div className="zt">⬇ ZONA DE REBAIXAMENTO ⬇</div>
              <div className="zl"/>
            </div>
          )}
          {atrasados.map((r: any) => renderRow(r, 'down'))}
          {regular.length === 0 && !rankingLoading && (
            <div style={{textAlign:'center',padding:'20px',color:'var(--mut)'}}>
              {isPair ? 'Nenhuma dupla pontuou ainda. Convide alguém e sejam os primeiros! 👥' : 'Ninguém pontuou ainda. Seja o primeiro!'}
            </div>
          )}

          {staff.length > 0 && (
            <>
              <div style={{display:'flex',alignItems:'center',gap:8,margin:'4px 0'}}>
                <div style={{flex:1,height:1,background:'rgba(155,109,255,.3)'}}/>
                <div style={{fontSize:11,color:'var(--admin)',fontWeight:800,letterSpacing:1,fontFamily:'Poppins,sans-serif'}}>🛡️🎓 EQUIPE</div>
                <div style={{flex:1,height:1,background:'rgba(155,109,255,.3)'}}/>
              </div>
              {staff.map((r: any, i: number) => {
                const eu = !!r.eu;
                const cor = r.isAdmin ? 'var(--admin)' : 'var(--blu)';
                const rgb = r.isAdmin ? '155,109,255' : '74,144,217';
                const ic = r.isAdmin ? '🛡️' : '🎓';
                return (
                  <div key={r.id} style={{background:eu?`linear-gradient(135deg,rgba(${rgb},.16),rgba(${rgb},.06))`:`rgba(${rgb},.08)`,border:`2px solid ${eu?`rgba(${rgb},.55)`:`rgba(${rgb},.25)`}`,borderRadius:14,padding:'12px 16px',display:'flex',alignItems:'center',gap:12,animation:`popIn .3s ease ${i*.05}s both`,color:'var(--txt)'}}>
                    <div style={{fontWeight:900,fontSize:14,width:26,textAlign:'center',color:cor}}>{ic}</div>
                    {isPair ? <PairAvatars a={r.aAvatar} b={r.bAvatar} /> : (
                      <div style={{width: 40, height: 40, borderRadius: '50%', background:`rgba(${rgb},.18)`, display:'flex', alignItems:'center', justifyContent:'center', fontSize: 22, overflow:'hidden', flexShrink:0, border:`1.5px solid rgba(${rgb},.35)`}}>
                        {r.avatar?.length > 10 ? <img src={r.avatar} style={{width:'100%', height:'100%', objectFit:'cover'}} alt="avatar"/> : <span>{r.avatar}</span>}
                      </div>
                    )}
                    <div style={{flex:1, minWidth:0}}>
                      <div style={{fontWeight:800,fontSize:15,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',color:cor}}>{r.nome}{eu ? ' 👈' : ''}</div>
                      <div style={{fontSize:12,color:'var(--mut)',marginTop:2}}>📅 {fmtDias(r.dias || 0)} dia{r.dias!==1?'s':''} estudado{r.dias!==1?'s':''}</div>
                      {isPair && (type === 'duplasSemana'
                        ? <PairStrip dias={licao?.dias} doneA={r.doneA} doneB={r.doneB} nomeA={firstName(r.aNome)} nomeB={firstName(r.bNome)} />
                        : <PairBar juntos={r.juntos || 0} solo={pairSolo(r.diasA || 0, r.diasB || 0, r.juntos || 0)} total={metaDias} />)}
                    </div>
                    <div style={{fontWeight:900,color:cor,fontSize:15,flexShrink:0,opacity:.85}}>{r.xp || 0} XP</div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
      <div className="sec">
        <div style={{textAlign:'center', fontSize:11, color:'var(--mut)', marginBottom:10, fontFamily:'Poppins,sans-serif', fontWeight:700}}>
          {semanaPassada ? '📅 semana encerrada — resultado final' : isSemanal ? '🟢 ao vivo — atualiza sozinho enquanto a tela estiver aberta' : '🔄 somado agora, com a semana atual ao vivo'}
        </div>
        <div className="purple-card" style={{textAlign:'center'}}>
          <div style={{fontSize:13,color:'var(--mut)',marginBottom:4}}>{isPair ? 'Sua dupla' : 'Sua posição'}</div>
          {isPair && myIdx === -1
            ? <div style={{fontSize:14,color:'var(--txt2)',lineHeight:1.5,fontWeight:700}}>Você ainda não está em uma dupla — ou ela ainda não pontuou. Abra <strong>👥 Dupla</strong> na barra de baixo e convide alguém. 🤝</div>
            : myIsStaff
              ? <div style={{fontWeight:900,fontSize:22,color:jogador.isAdmin?'var(--admin)':'var(--blu)'}}>{jogador.isAdmin ? '🛡️ Admin' : '🎓 Professor'}</div>
              : <div style={{fontWeight:900,fontSize:32,color:'var(--gold)'}}>#{myIdx >= 0 ? myIdx + 1 : '?'}</div>
          }
          {myIdx !== -1 && (
            <div style={{fontSize:13,color:'var(--mut)'}}>
              📅 {fmtDias((myIsStaff ? staff : regular)[myIdx]?.dias || 0)} dia{(myIsStaff ? staff : regular)[myIdx]?.dias!==1?'s':''} • ⭐ {(myIsStaff ? staff : regular)[myIdx]?.xp} XP {isSemanal ? 'esta semana' : 'nesta campanha'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ===== ADMIN ===== */
const SUPER_ADMIN_EMAIL = 'robsonbraz67@gmail.com';

const avt = (avatar: string) => avatar?.startsWith('data:') ? '📸' : (avatar || '👤');

/* ===== SELETOR DE LIÇÃO (trilha + semana) =====
 * O Sorteador e o Modo Ao Vivo nem sempre trabalham sobre a semana corrente:
 * repor um sorteio atrasado, rodar uma partida com a lição do próximo sábado
 * ou puxar as perguntas da trilha de adultos são coisas de todo mês. Antes
 * disto, as duas telas ficavam presas na lição ativa do próprio perfil.
 *
 * A troca NÃO mexe no perfil nem no progresso de ninguém: é só o recorte
 * daquela tela. O conteúdo da trilha é carregado sob demanda (ver data.ts),
 * então trocar de trilha é assíncrono — daí o estado de carregando.
 */
export const acharLicaoDaSemana = (licoes: any[], semana?: string) => {
  const visiveis = (licoes || []).filter((l: any) => !l.isAdminOnly && l.dias?.length);
  if (!visiveis.length) return null;
  const igual = semana && visiveis.find((l: any) => l.semana === semana);
  if (igual) return igual;
  const h = hojeLocalISO();
  return visiveis.find((l: any) => h >= l.dias[0].data && h <= l.dias[l.dias.length - 1].data) || visiveis[0];
};

// "Lição 3 - Título (data)" → "Lição 3" para caber no botão de navegação.
const periodoDaLicao = (l: any) => /\(([^)]*)\)\s*$/.exec(l?.titulo || '')?.[1] || '';
const rotuloCurto = (l: any) => (l?.titulo || '').split(' - ')[0] || l?.semana || '—';

export const SeletorLicao = ({ track, licao, onChange, podeTrocarTrilha = false, nota, titulo = '📖 Lição', incluirHistorico = false }: {
  track: string;
  licao: any;
  onChange: (licao: any, track: string) => void;
  podeTrocarTrilha?: boolean;
  nota?: string;
  titulo?: string;
  // Telas de histórico (apresentação, sorteio) enxergam também as temporadas
  // encerradas — só o esqueleto delas. Estudo, quiz e Ao Vivo não: sem texto
  // nem perguntas não há o que abrir.
  incluirHistorico?: boolean;
}) => {
  const listar = incluirHistorico ? getTrackLessonsComHistorico : getTrackLessons;
  const carregar = incluirHistorico ? loadTrackLessonsComHistorico : loadTrackLessons;
  const [licoes, setLicoes] = useState<any[]>(() => (listar(track) || []).filter((l: any) => !l.isAdminOnly));
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    let vivo = true;
    if (!isTrackLoaded(track)) setCarregando(true);
    carregar(track)
      .then(ls => { if (vivo) setLicoes((ls || []).filter((l: any) => !l.isAdminOnly)); })
      .catch(() => {})
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [track]);

  const trocarTrilha = async (t: Track) => {
    if (t === track || carregando) return;
    setCarregando(true);
    let ls: any[] = [];
    try { ls = await carregar(t); } catch { /* fica vazio, cai no aviso */ }
    setCarregando(false);
    // Mesma semana na trilha nova quando ela existe; senão, a lição de hoje.
    const nova = acharLicaoDaSemana(ls, licao?.semana);
    if (!nova) { alert('Essa trilha ainda não tem lições publicadas.'); return; }
    onChange(nova, t);
  };

  const idx = licoes.findIndex((l: any) => l.semana === licao?.semana);
  const irPara = (i: number) => {
    const alvo = licoes[i];
    if (alvo) onChange(alvo, track);
  };

  const trilhas: Track[] = ['teen', 'youngAdult', 'adult'];

  return (
    <div style={{background:'var(--panel-bg)', border:'1px solid var(--panel-border)', borderRadius:14, padding:'12px 14px', marginBottom:16}}>
      <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, marginBottom:8}}>
        <div style={{fontSize:12, fontWeight:800, color:'var(--mut)', textTransform:'uppercase', letterSpacing:1}}>{titulo}</div>
        {carregando && <div style={{fontSize:12, color:'var(--mut)'}}>⏳</div>}
      </div>

      {podeTrocarTrilha && (
        <div style={{display:'flex', gap:6, marginBottom:10, flexWrap:'wrap'}}>
          {trilhas.map(t => (
            <button
              key={t}
              type="button"
              onClick={() => trocarTrilha(t)}
              disabled={carregando}
              style={{
                flex:'1 1 44%', padding:'8px 6px', borderRadius:10, fontSize:12, fontWeight:800,
                fontFamily:'Poppins,sans-serif', cursor: carregando ? 'wait' : 'pointer',
                border: track === t ? '2px solid var(--gold)' : '1px solid var(--input-border)',
                background: track === t ? 'rgba(247,198,0,.12)' : 'var(--input-bg)',
                color: track === t ? 'var(--gold)' : 'var(--txt2)',
              }}
            >{TRACK_LABELS[t]}</button>
          ))}
        </div>
      )}

      <div style={{display:'flex', alignItems:'center', gap:8}}>
        <button
          type="button"
          onClick={() => irPara(idx - 1)}
          disabled={idx <= 0}
          aria-label="Semana anterior"
          style={{width:38, height:38, flexShrink:0, borderRadius:10, border:'1px solid var(--input-border)', background:'var(--input-bg)', color:'var(--txt2)', fontSize:16, fontWeight:900, cursor: idx <= 0 ? 'default' : 'pointer', opacity: idx <= 0 ? .4 : 1}}
        >‹</button>
        <select
          value={licao?.semana || ''}
          onChange={e => irPara(licoes.findIndex((l: any) => l.semana === e.target.value))}
          style={{flex:1, minWidth:0, padding:'10px', borderRadius:10, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:13, fontWeight:700, outline:'none'}}
        >
          {idx < 0 && <option value={licao?.semana || ''}>{rotuloCurto(licao)}</option>}
          {(() => {
            const trimestres = Array.from(new Set(licoes.map((l: any) => l.trimestre)));
            const opcao = (l: any) => <option key={l.semana} value={l.semana}>{rotuloCurto(l)}{periodoDaLicao(l) ? ` · ${periodoDaLicao(l)}` : ` · ${l.semana}`}</option>;
            // Com mais de uma temporada na lista (histórico), agrupa por nome.
            return trimestres.length > 1
              ? trimestres.map((t: any) => <optgroup key={t} label={t}>{licoes.filter((l: any) => l.trimestre === t).map(opcao)}</optgroup>)
              : licoes.map(opcao);
          })()}
        </select>
        <button
          type="button"
          onClick={() => irPara(idx + 1)}
          disabled={idx < 0 || idx >= licoes.length - 1}
          aria-label="Próxima semana"
          style={{width:38, height:38, flexShrink:0, borderRadius:10, border:'1px solid var(--input-border)', background:'var(--input-bg)', color:'var(--txt2)', fontSize:16, fontWeight:900, cursor: (idx < 0 || idx >= licoes.length - 1) ? 'default' : 'pointer', opacity: (idx < 0 || idx >= licoes.length - 1) ? .4 : 1}}
        >›</button>
      </div>

      <div style={{fontSize:12, color:'var(--txt2)', marginTop:8, lineHeight:1.45}}>{licao?.titulo || '—'}</div>
      {nota && <div style={{fontSize:11, color:'var(--mut)', marginTop:6, lineHeight:1.45}}>{nota}</div>}
    </div>
  );
};

/* ===== A TURMA QUE ESTOU CONDUZINDO (Fase 6) =====
 * `jogador.turmaId` responde "de que turma eu faço parte" — é matrícula, e é
 * uma só. Conduzir é outra pergunta: um professor pode conduzir mais de uma
 * turma, e pode conduzir uma turma de que não faz parte. A autoridade disso é
 * `turmas/{id}.professores`, não o perfil (ver conduzoATurma nas regras).
 *
 * A turma conduzida é estado de TELA, e nunca vai para o perfil — de propósito.
 * Gravá-la em users/{uid} traria de volta exatamente o nó que a Fase 6 desfaz:
 * um campo significando duas coisas. Ela vive no aparelho; sumir dali não
 * perde nada, só volta para a primeira da lista.
 *
 * O mesmo hook serve o admin (conduz todas as turmas ativas) e o professor
 * (conduz as suas). Quem não é nem um nem outro recebe lista vazia, e as telas
 * caem no caminho de sempre — o da turma do perfil.
 */
const CHAVE_TURMA_CONDUZIDA = 'turma_conduzida';

export const useTurmaAtiva = (jogador: any) => {
  // Quem não é professor nem admin não conduz nada, e isso se sabe sem ler o
  // banco: começar em `[]` (e não em `null`) tira o aluno do estado de
  // carregando, que existe só para quem conduz.
  const conduzAlgo = !!jogador?.isAdmin || !!jogador?.isProfessor;
  const [turmas, setTurmas] = useState<Turma[] | null>(() => (conduzAlgo ? null : []));
  const [turmaId, setTurmaId] = useState<string>(() => gs(CHAVE_TURMA_CONDUZIDA, '') || '');

  useEffect(() => {
    if (!conduzAlgo) { setTurmas([]); return; }
    let vivo = true;
    getTurmasQueConduzo(jogador)
      .then(ts => {
        if (!vivo) return;
        setTurmas(ts);
        // A escolha guardada no aparelho só vale enquanto ainda estiver na
        // lista: professor tirado de uma turma não pode continuar preso a ela
        // na tela. Caindo fora, o padrão é a turma do próprio perfil.
        setTurmaId(atual => {
          if (atual && ts.some(t => t.id === atual)) return atual;
          return ts.find(t => t.id === jogador?.turmaId)?.id || ts[0]?.id || '';
        });
      })
      .catch(e => { if (vivo) { console.error('turmas que conduzo', e); setTurmas([]); } });
    return () => { vivo = false; };
  }, [conduzAlgo, jogador?.id, jogador?.isAdmin, jogador?.isProfessor, jogador?.turmaId]);

  const escolher = useCallback((id: string) => {
    setTurmaId(id);
    ss(CHAVE_TURMA_CONDUZIDA, id);
  }, []);

  const lista = turmas || [];
  return {
    turmas: lista,
    turma: lista.find(t => t.id === turmaId) || null,
    turmaId,
    escolher,
    carregando: turmas === null,
    conduz: lista.length > 0,
  };
};

// Uma turma só (o caso de quase todo professor) não vira `<select>`: virava um
// menu de uma opção, que só faz a pessoa perguntar o que mais tem ali dentro.
export const SeletorTurmaAtiva = ({ turmas, turmaId, onEscolher, nota }: {
  turmas: Turma[];
  turmaId: string;
  onEscolher: (id: string) => void;
  nota?: string;
}) => {
  if (!turmas.length) return null;
  const atual = turmas.find(t => t.id === turmaId);
  const rotuloTrilha = (t: Turma) => TRACK_LABELS[t.track as Track] || t.track;

  return (
    <div style={{background:'var(--panel-bg)', border:'1px solid var(--panel-border)', borderRadius:14, padding:'12px 14px', marginBottom:16}}>
      <div style={{fontSize:12, fontWeight:800, color:'var(--mut)', textTransform:'uppercase', letterSpacing:1, marginBottom:8}}>🎓 Conduzindo</div>
      {turmas.length === 1 ? (
        <div style={{fontSize:14, fontWeight:800, color:'var(--txt2)'}}>
          {atual?.nome || turmas[0].nome}
          <span style={{fontSize:12, fontWeight:600, color:'var(--mut)'}}> · {rotuloTrilha(atual || turmas[0])}</span>
        </div>
      ) : (
        <select
          value={turmaId}
          onChange={e => onEscolher(e.target.value)}
          aria-label="Turma que estou conduzindo"
          style={{width:'100%', padding:'10px', borderRadius:10, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:13, fontWeight:700, outline:'none'}}
        >
          {turmas.map(t => (
            <option key={t.id} value={t.id}>{t.nome} · {rotuloTrilha(t)}</option>
          ))}
        </select>
      )}
      {nota && <div style={{fontSize:11, color:'var(--mut)', marginTop:8, lineHeight:1.45}}>{nota}</div>}
    </div>
  );
};

// Hook compartilhado do Sorteador — usado pela tela Sorteador (menu) e, antes,
// duplicado dentro do Admin/TVMode. Fila sem repetição: sorteia todos os
// elegíveis antes de repetir alguém.
//
// `turmaId` recorta os elegíveis (Fase 6). Sem ele, o sorteio pescava na
// semana INTEIRA do sistema: com duas igrejas no ar, a turma de uma via o
// prêmio sair para um nome que ninguém daquela sala conhecia.
// Semana: quem fez os 7 dias, 1 bilhete cada. Temporada: as 13 semanas
// somadas, pela regra escolhida (ver src/sorteio.ts).
export const useSorteador = (licao: any, turmaId: string | undefined, track: string, regra: RegraSorteio) => {
  const [users, setUsers] = useState<Participante[]>([]);
  const [ganhador, setGanhador] = useState<any | null>(null);
  const [idx, setIdx] = useState(0);
  const [animando, setAnimando] = useState(false);
  const [loading, setLoading] = useState(false);
  // Ordem dos próximos ganhadores, por ID (não por posição na lista): assim
  // recarregar os participantes no meio da rodada não embaralha quem é quem.
  const [queue, setQueue] = useState<string[]>([]);
  // Quem já saiu sorteado NESTA sessão (mais de um prêmio seguido, sem sair
  // da tela) — some do giro e da fila de cima, e vai pra lista de baixo. É
  // diferente do `historico` da tela normal (RegistroSorteio[] do Firestore):
  // aquele é o que já foi REGISTRADO como prêmio em qualquer dia; este é só
  // "quem girou e ganhou agora há pouco", mesmo que ninguém tenha clicado em
  // Registrar ainda.
  const [sorteados, setSorteados] = useState<Participante[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Trava contra dois giros ao mesmo tempo (clique + tecla do passador no
  // mesmo instante): o segundo pegava a mesma fila, os dois laços trocavam o
  // nome da tela um por cima do outro e o ganhador entrava duas vezes na lista.
  const girando = useRef(false);
  // Só a última carga vale: trocar a regra com uma carga no ar deixava a
  // resposta antiga chegar por último e sortear com a lista da outra regra.
  const pedido = useRef(0);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // Pré-carrega o rufar de tambor assim que a tela abre — sem isso, o
  // primeiro clique em SORTEAR ficaria esperando o download do arquivo (só
  // então tocaria), e a animação começaria fora de sincronia com o áudio.
  useEffect(() => { precarregarSorteioTambor(); }, []);

  // Trocou a semana (ou a trilha): a lista carregada é de outro sorteio. Zerar
  // aqui evita o pior caso — sortear entre os elegíveis da semana anterior
  // achando que é a nova, sem nada na tela denunciando.
  useEffect(() => {
    pedido.current++;
    setUsers([]); setGanhador(null); setQueue([]); setIdx(0); setSorteados([]); setLoading(false);
  }, [licao?.semana, licao?.trimestre, turmaId, track, regra]);

  const buscar = async (): Promise<Participante[]> => {
    if (regra === 'semana-completa') {
      const rank = await getWeeklyRankingDaTurma(licao.semana, turmaId);
      return rank
          // Semanal só vale no dia certo: fez a lição atrasada, fica de fora
          // deste sorteio (mas a semana ainda conta no da temporada).
          .filter((u: any) => !u.isAdmin && !u.isProfessor && u.dias === 7 && semanaTodaNoDia(u, licao))
          .map((u: any) => ({ id: u.id, nome: u.nome, avatar: u.avatar, xp: u.xp || 0, dias: u.dias, bilhetes: 1, semanasCompletas: 1 }));
    }
    if (regra === 'semana-por-dias') return participantesDaSemanaPorDias(await getWeeklyRankingDaTurma(licao.semana, turmaId));
    const licoes = (await loadTrackLessonsComHistorico(track as Track))
      .filter((l: any) => !l.isAdminOnly && l.trimestre === licao?.trimestre);
    const meta = diasLiberadosPorSemana(licoes, hojeLocalISO());
    const rows = await getSeasonProgress(Object.keys(meta));
    return participantesDaTemporada(rows, meta, regra, { turmaId, track });
  };

  // `manterSorteados`: recarregar no meio da rodada (alguém acabou de
  // terminar a lição) traz os novos para a fila sem devolver quem já ganhou.
  const carregarLista = async (manterSorteados: boolean) => {
    if (girando.current) return;
    const meu = ++pedido.current;
    setLoading(true);
    if (!manterSorteados) { setGanhador(null); setSorteados([]); }
    try {
      const lista = await buscar();
      if (meu !== pedido.current) return;
      setUsers(lista);
      setQueue([]);
      setIdx(0);
    } catch { /* silent */ }
    if (meu === pedido.current) setLoading(false);
  };
  const carregar = () => carregarLista(false);
  const recarregar = () => carregarLista(true);

  const playTick = (fast: boolean) => {
    if (!somLigado()) return;
    try {
      const ctx = getAudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.type = 'square';
      osc.frequency.value = fast ? 880 : 550;
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
      osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.04);
    } catch {}
  };

  const playWin = () => {
    if (!somLigado()) return;
    try {
      const ctx = getAudioCtx();
      [523, 659, 784, 1047, 1319].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.value = freq;
        const t = ctx.currentTime + i * 0.11;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.2, t + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
        osc.start(t); osc.stop(t + 0.5);
      });
    } catch {}
  };

  const iniciar = async () => {
    if (users.length === 0 || girando.current || loading) return;
    // Era `.sort(() => Math.random() - 0.5)` — o mesmo shuffle enviesado que
    // o embaralhar() de utils.ts já corrigiu pras alternativas do quiz (ver o
    // comentário lá: a posição original tende a "grudar" perto do início).
    // `users` vem de getWeeklyRankingDaTurma, uma ordem que se repete semana
    // a semana pra quem sempre fecha os 7 dias — sem Fisher-Yates de verdade,
    // quem começa perto do topo da lista ganha o sorteio desproporcionalmente
    // mais, toda semana.
    // Com 1 bilhete para todos, a ordem ponderada é um Fisher-Yates comum.
    //
    // A fila é refeita só com quem ainda não ganhou: refazê-la com a lista
    // inteira (como era) trazia de volta quem já tinha saído, o giro rodava
    // numa lista vazia (nome em branco na tela) e o nome se repetia em
    // "Já sorteados".
    const jaSaiu = new Set(sorteados.map(s => s.id));
    const presentes = new Set(users.map(u => u.id));
    let fila = queue.filter(id => presentes.has(id) && !jaSaiu.has(id));
    if (fila.length === 0) {
      const restantes = users.filter(u => !jaSaiu.has(u.id));
      fila = ordemPonderada(restantes).map(i => restantes[i].id);
    }
    if (fila.length === 0) return; // todo mundo desta lista já foi sorteado
    const winner = users.findIndex(u => u.id === fila[0]);
    girando.current = true;
    setQueue(fila.slice(1));

    // O giro só passa por quem ainda não ganhou nesta sessão — quem já saiu
    // sorteado não deveria "concorrer de novo" na tela, mesmo a fila (acima)
    // já garantindo que ele não seria escolhido de novo. `winner` nunca está
    // em `sorteados` ainda (só entra em revelar(), abaixo), então a lista
    // de elegíveis sempre tem pelo menos ele.
    const elegiveis = users.map((_, i) => i).filter(i => !jaSaiu.has(users[i].id));
    let pos = Math.floor(Math.random() * elegiveis.length); // posição inicial aleatória
    // O giro já começa num nome que concorre — sem isso, enquanto o tambor
    // carrega, a tela mostrava o ganhador anterior girando de novo.
    setIdx(elegiveis[pos]);
    setGanhador(null); setAnimando(true);

    let revelado = false;
    const revelar = () => {
      if (revelado) return;
      revelado = true;
      girando.current = false;
      const g = users[winner];
      setIdx(winner); setGanhador(g); setAnimando(false);
      setSorteados(prev => prev.some(p => p.id === g.id) ? prev : [...prev, g]);
      setTimeout(playWin, 150);
    };

    // O rufar de tambor tem uma BATIDA marcada no arquivo (ver
    // SORTEIO_BATIDA_S em utils.ts) — o nome sorteado precisa aparecer bem
    // nesse instante, não num tempo fixo de JavaScript que desalinha do som.
    const tambor = somLigado() ? await tocarSorteioTambor() : null;

    if (!tambor) {
      // Sem som (desligado, ou o arquivo não carregou): volta pro tempo fixo
      // de sempre, com os ticks sintetizados marcando o ritmo.
      let step = 0;
      const TOTAL = 30;
      const tick = () => {
        pos = (pos + 1) % elegiveis.length;
        setIdx(elegiveis[pos]); step++;
        const fast = step < TOTAL * .5;
        const delay = fast ? 55 : step < TOTAL * .8 ? 110 : 200;
        playTick(fast);
        if (step >= TOTAL) { revelar(); return; }
        timer.current = setTimeout(tick, delay);
      };
      timer.current = setTimeout(tick, 55);
      return;
    }

    // Com o áudio real: cada passo relê o relógio do AudioContext (não conta
    // no setTimeout) e decide o próximo intervalo pela distância até a
    // batida — acelera conforme se aproxima, do jeito que um rufar de
    // verdade cresce, e corrige sozinho qualquer atraso da thread principal
    // em vez de acumular deriva.
    const { ctx, batidaEm } = tambor;
    // Trava de segurança: se o relógio de áudio parar (aba em segundo plano,
    // áudio suspenso no meio), revela mesmo assim um pouco depois da batida.
    const limite = setTimeout(() => { if (timer.current) clearTimeout(timer.current); revelar(); },
      (batidaEm - ctx.currentTime + 1.5) * 1000);
    const tick = () => {
      const restante = batidaEm - ctx.currentTime;
      if (restante <= 0.05) { clearTimeout(limite); revelar(); return; }
      pos = (pos + 1) % elegiveis.length;
      setIdx(elegiveis[pos]);
      const proximo = Math.min(0.26, Math.max(0.055, restante * 0.16), restante);
      timer.current = setTimeout(tick, proximo * 1000);
    };
    tick();
  };

  return { users, ganhador, idx, animando, loading, carregar, recarregar, iniciar, sorteados };
};

export const AvatarSorteio = ({ u, className }: { u: any; className: string }) =>
  u?.avatar?.startsWith('data:')
    ? <img src={u.avatar} className={`${className} img`} alt="" />
    : <span className={className}>{u?.avatar || '👤'}</span>;

const tituloDaLicao = (l: any) => (l?.titulo || '').replace(/^Lição\s*\d+\s*[-—]\s*/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim();

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// Regra do sorteio da SEMANA, lembrada no aparelho de quem conduz — a mesma
// na tela do Sorteador e no Telão, para os dois nunca sortearem diferente.
const CHAVE_REGRA_SEMANA = 'sorteioRegraSemana';
export const useRegraSemana = () => {
  const [r, setR] = useState<RegraSemana>(() => {
    const salva = gs(CHAVE_REGRA_SEMANA, 'semana-completa');
    return salva === 'semana-por-dias' ? 'semana-por-dias' : 'semana-completa';
  });
  const escolher = useCallback((x: RegraSemana) => { ss(CHAVE_REGRA_SEMANA, x); setR(x); }, []);
  return [r, escolher] as const;
};

export const AlternarRegraSemana = ({ regra, onTrocar, className = '' }: { regra: RegraSemana; onTrocar: (r: RegraSemana) => void; className?: string }) => (
  <div className={`theme-toggle sorteio-modo ${className}`} role="group" aria-label="Regra do sorteio da semana">
    <button className={`theme-btn${regra === 'semana-completa' ? ' active' : ''}`} onClick={() => onTrocar('semana-completa')}>✅ Semana completa no dia</button>
    <button className={`theme-btn${regra === 'semana-por-dias' ? ' active' : ''}`} onClick={() => onTrocar('semana-por-dias')}>📅 Por dias estudados</button>
  </div>
);

export const detalheDoGanhador = (g: Participante, regra: RegraSorteio) =>
  regra === 'semana-completa' ? `${g.xp} XP · ${g.dias} dias`
  : regra === 'semana-por-dias' ? `${plural(g.dias, 'dia estudado', 'dias estudados')} · ${plural(g.bilhetes, 'bilhete', 'bilhetes')}`
  : regra === 'temporada-tudo' ? `${g.dias} dias estudados na temporada`
  : `${plural(g.bilhetes, 'bilhete', 'bilhetes')} · ${plural(g.semanasCompletas, 'semana completa', 'semanas completas')}`;

const rotuloDoChip = (u: Participante, regra: RegraSorteio) =>
  (u.nome?.split(' ')[0] || '') + (regra === 'temporada-bilhete-por-semana' || regra === 'semana-por-dias' ? ` ×${u.bilhetes}` : '');

export type EstadoRegistro = 'livre' | 'salvando' | 'salvo' | 'erro';

export const BotaoRegistrar = ({ estado, onRegistrar, className = '' }: { estado: EstadoRegistro; onRegistrar: () => void; className?: string }) => (
  <button
    className={`btn ${estado === 'salvo' ? 'btn-teal' : 'btn-ghost'} ${className}${estado === 'salvando' || estado === 'salvo' ? ' btn-dis' : ''}`}
    onClick={onRegistrar}
    disabled={estado === 'salvando' || estado === 'salvo'}
  >
    {estado === 'salvando' ? 'Registrando…' : estado === 'salvo' ? '✅ Ganhador registrado' : estado === 'erro' ? '⚠️ Não registrou — tentar de novo' : '✅ Registrar ganhador'}
  </button>
);

// Traz quem terminou a lição depois que a lista foi carregada, sem devolver
// para a fila quem já foi sorteado nesta rodada.
export const BotaoRecarregar = ({ loading, onClick, className = '' }: { loading: boolean; onClick: () => void; className?: string }) => (
  <button className={`btn btn-ghost st-btn st-btn-reg ${className}${loading ? ' btn-dis' : ''}`} onClick={onClick} disabled={loading}>
    {loading ? 'Recarregando…' : '🔄 Recarregar participantes'}
  </button>
);

/* ===== SORTEADOR — MODO TELÃO (16:9) ===== */
const SorteadorTelao = ({ eyebrow, titulo, regra, turmaNome, users, totalBilhetes, ganhador, idx, animando, loading, sorteados = [], registro, podeRegistrar, onRegistrar, onCarregar, onRecarregar, onSortear, onSair }: any) => {
  const atual = users[idx];
  const sorteadosIds = new Set(sorteados.map((u: Participante) => u.id));
  const naFila = users.filter((u: Participante) => !sorteadosIds.has(u.id));
  return createPortal(
    <div className="st-palco" role="dialog" aria-modal="true" aria-label="Sorteio em tela cheia">
      {ganhador && !animando && <Confetti show={true} />}
      <div className="st-tela">
        <div className="st-topo">
          <div>
            <div className="st-eyebrow">{eyebrow}</div>
            <div className="st-titulo">{titulo}</div>
            <div className="st-regra">{REGRA_TEXTO[regra as RegraSorteio]}</div>
          </div>
          <div className="st-info">
            {turmaNome && <span>{turmaNome}</span>}
            {users.length > 0 && <span><b>{users.length}</b> participante{users.length !== 1 ? 's' : ''}</span>}
            {users.length > 0 && (regra === 'temporada-bilhete-por-semana' || regra === 'semana-por-dias') && <span><b>{totalBilhetes}</b> bilhetes</span>}
          </div>
        </div>

        <div className="st-centro">
          {users.length === 0 ? (
            <div className="st-vazio">
              <div className="st-emoji-grande">🎰</div>
              <div className="st-legenda">{loading ? 'Carregando participantes…' : 'Carregue os participantes para começar'}</div>
              {!loading && <button className="btn btn-ghost st-btn-sec" onClick={onCarregar}>🔄 Carregar participantes</button>}
            </div>
          ) : ganhador && !animando ? (
            <div className="st-vencedor" key={ganhador.id}>
              <div className="st-eyebrow ouro">🏆 Vencedor</div>
              <AvatarSorteio u={ganhador} className="st-av-win" />
              <div className="st-nome-win">{ganhador.nome}</div>
              <div className="st-detalhe">{detalheDoGanhador(ganhador, regra)}</div>
            </div>
          ) : animando ? (
            <div className="st-girando">
              <AvatarSorteio u={atual} className="st-av" />
              <div className="st-nome">{atual?.nome?.split(' ')[0]}</div>
            </div>
          ) : (
            <div className="st-vazio">
              <div className="st-emoji-grande">🎰</div>
              <div className="st-legenda">Pronto para sortear</div>
            </div>
          )}
        </div>

        {naFila.length > 0 && (
          <div className="st-fila" aria-hidden="true">
            {naFila.map((u: Participante, i: number) => (
              <span key={u.id} className={`st-chip${animando && u.id === atual?.id ? ' on' : ''}`}>
                <AvatarSorteio u={u} className="st-chip-av" />
                {rotuloDoChip(u, regra)}
              </span>
            ))}
          </div>
        )}

        <div className="st-base">
          {users.length > 0 && (
            <div className="st-acoes">
              <button className={`btn btn-gold st-btn${animando || loading || !naFila.length ? ' btn-dis' : ''}`} onClick={onSortear} disabled={animando || loading || !naFila.length}>
                {animando ? '🎰 Sorteando…' : !naFila.length ? 'Todos já sorteados' : ganhador ? '🔁 Sortear de novo' : '🎰 Sortear!'}
              </button>
              {ganhador && !animando && podeRegistrar && <BotaoRegistrar estado={registro} onRegistrar={onRegistrar} className="st-btn st-btn-reg" />}
              {!animando && <BotaoRecarregar loading={loading} onClick={onRecarregar} />}
            </div>
          )}
          {sorteados.length > 0 && (
            <div className="st-sorteados" aria-label="Já sorteados nesta rodada">
              {sorteados.map((u: Participante, i: number) => (
                <span key={u.id} className="st-chip done">
                  <span className="st-chip-pos">{i + 1}º</span>
                  <AvatarSorteio u={u} className="st-chip-av" />
                  {u.nome?.split(' ')[0]}
                </span>
              ))}
            </div>
          )}
          <div className="st-dica">Espaço ou Enter sorteia · Esc sai</div>
        </div>
      </div>
      <button className="st-sair" onClick={onSair} aria-label="Sair da tela cheia">✕</button>
    </div>,
    document.body
  );
};

/* ===== SORTEADOR (tela própria, acessível pelo menu) ===== */
export const Sorteador = ({ licao, jogador, onBack }: any) => {
  // Lição do SORTEIO, não a do perfil: dá para repor o sorteio de uma semana
  // que passou sem mexer no progresso de ninguém. Começa na lição ativa.
  const [sel, setSel] = useState<{ licao: any; track: string }>({ licao, track: jogador?.track || 'teen' });
  const podeTrocarTrilha = !!jogador?.isAdmin || !!jogador?.isProfessor;
  const conducao = useTurmaAtiva(jogador);

  // Quem conduz sorteia na turma que está conduzindo; quem não conduz sorteia
  // na turma de que faz parte. O aluno cai no mesmo caminho de sempre.
  const turmaDoSorteio = conducao.conduz ? conducao.turmaId : jogador?.turmaId;

  // Semana ou temporada. Na temporada, a lição escolhida só serve para dizer
  // QUAL temporada; a regra fica lembrada no aparelho de quem conduz.
  const [tipo, setTipo] = useState<'semana' | 'temporada'>('semana');
  const [regraTemporada, setRegraTemporadaState] = useState<RegraTemporada>(
    () => gs('sorteioRegraTemporada', 'temporada-bilhete-por-semana'));
  const setRegraTemporada = (r: RegraTemporada) => { ss('sorteioRegraTemporada', r); setRegraTemporadaState(r); };
  const [regraSemana, setRegraSemana] = useRegraSemana();
  const regra: RegraSorteio = tipo === 'semana' ? regraSemana : regraTemporada;

  const { users, ganhador, idx, animando, loading, carregar, recarregar, iniciar, sorteados } = useSorteador(sel.licao, turmaDoSorteio, sel.track, regra);
  const totalBilhetes = users.reduce((s, u) => s + u.bilhetes, 0);
  // Quem já ganhou nesta rodada some da lista de elegíveis e vai pro rodapé
  // "Já sorteados" — ver o comentário em `sorteados`, dentro de useSorteador.
  const sorteadosIds = new Set(sorteados.map(u => u.id));
  const naFila = users.filter(u => !sorteadosIds.has(u.id));

  const licoesDaTemporada = getTrackLessonsComHistorico(sel.track as Track).filter((l: any) => !l.isAdminOnly && l.trimestre === sel.licao?.trimestre);
  const diasLiberados = Object.values(diasLiberadosPorSemana(licoesDaTemporada, hojeLocalISO())).reduce((s, n) => s + n, 0);

  // Trocar a turma troca a trilha do sorteio junto: a turma É de uma trilha
  // (turmas/{id}.track), e sortear a turma de adolescentes entre quem estudou
  // a lição de adultos não é um caso de uso, é um engano. A trilha continua
  // trocável à mão logo abaixo — a turma só escolhe o ponto de partida.
  const trilhaDaTurma = conducao.turma?.track;
  useEffect(() => {
    if (!trilhaDaTurma || trilhaDaTurma === sel.track) return;
    let vivo = true;
    loadTrackLessonsComHistorico(trilhaDaTurma)
      .then(ls => {
        if (!vivo) return;
        const nova = acharLicaoDaSemana(ls, sel.licao?.semana);
        if (nova) setSel({ licao: nova, track: trilhaDaTurma });
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [trilhaDaTurma]);

  // ===== Registro dos ganhadores =====
  const [registro, setRegistro] = useState<EstadoRegistro>('livre');
  useEffect(() => { setRegistro('livre'); }, [ganhador]);
  const [historico, setHistorico] = useState<RegistroSorteio[] | null>(null);
  const carregarHistorico = useCallback(() => {
    if (!turmaDoSorteio) { setHistorico([]); return; }
    getSorteiosDaTurma(turmaDoSorteio).then(setHistorico).catch(e => { console.error('getSorteiosDaTurma', e); setHistorico([]); });
  }, [turmaDoSorteio]);
  useEffect(() => { carregarHistorico(); }, [carregarHistorico]);

  const registrar = async () => {
    if (!ganhador || !turmaDoSorteio || registro === 'salvando' || registro === 'salvo') return;
    setRegistro('salvando');
    try {
      await registrarSorteio({
        turmaId: turmaDoSorteio,
        track: sel.track,
        tipo,
        periodo: tipo === 'semana' ? sel.licao.semana : sel.licao.trimestre,
        regra,
        ganhadorId: ganhador.id,
        ganhadorNome: (ganhador.nome || 'Sem nome').slice(0, 80),
        ganhadorAvatar: ganhador.avatar?.startsWith('data:') ? '' : (ganhador.avatar || '').slice(0, 64),
        participantes: users.length,
        bilhetes: Math.max(totalBilhetes, users.length),
        sorteadoPor: jogador.id,
        sorteadoPorNome: (jogador.nome || 'Liderança').slice(0, 80),
      });
      setRegistro('salvo');
      carregarHistorico();
    } catch (e) {
      console.error('registrarSorteio', e);
      setRegistro('erro');
    }
  };

  const apagar = async (r: RegistroSorteio) => {
    if (!window.confirm(`Apagar o registro de ${r.ganhadorNome}? Isso não pode ser desfeito.`)) return;
    try { await apagarSorteio(r.id); carregarHistorico(); }
    catch (e) { console.error('apagarSorteio', e); alert('Não foi possível apagar este registro.'); }
  };

  const rotuloDoPeriodo = (r: RegistroSorteio) => {
    if (r.tipo === 'temporada') return `Temporada ${r.periodo}`;
    const l = getTrackLessonsComHistorico(r.track as Track).find((x: any) => x.semana === r.periodo);
    return l ? tituloDaLicao(l) : r.periodo;
  };

  // Modo telão: a página inteira vai para tela cheia (tem que ser no próprio
  // clique — fora do gesto o navegador recusa) e uma camada 16:9 cobre tudo.
  // No iPhone não existe tela cheia de página: a camada cobre a tela igual.
  const [telao, setTelao] = useState(false);
  const entrarTelao = () => {
    setTelao(true);
    const el = document.documentElement as any;
    const pedir = el.requestFullscreen || el.webkitRequestFullscreen;
    try { const p = pedir?.call(el); p?.catch?.(() => {}); } catch {}
  };
  const sairTelao = () => {
    const d = document as any;
    if (d.fullscreenElement || d.webkitFullscreenElement) {
      try { (d.exitFullscreen || d.webkitExitFullscreen).call(d)?.catch?.(() => {}); } catch {}
    }
    setTelao(false);
  };
  useEffect(() => {
    const aoMudar = () => {
      const d = document as any;
      if (!d.fullscreenElement && !d.webkitFullscreenElement) setTelao(false);
    };
    document.addEventListener('fullscreenchange', aoMudar);
    document.addEventListener('webkitfullscreenchange', aoMudar);
    return () => {
      document.removeEventListener('fullscreenchange', aoMudar);
      document.removeEventListener('webkitfullscreenchange', aoMudar);
    };
  }, []);
  // Espaço/Enter sorteia, Esc sai — quem conduz fica de pé longe do teclado,
  // muitas vezes com um passador de slides (que manda essas teclas).
  useEffect(() => {
    if (!telao) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { sairTelao(); return; }
      if ((e.key === ' ' || e.key === 'Enter' || e.key === 'PageDown' || e.key === 'ArrowRight') && !animando && naFila.length > 0) {
        e.preventDefault();
        iniciar();
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [telao, animando, naFila.length, iniciar]);

  const eyebrow = tipo === 'semana' ? '🎰 Sorteio da semana' : '🏆 Sorteio da temporada';
  const tituloDoSorteio = tipo === 'semana' ? (tituloDaLicao(sel.licao) || sel.licao?.semana) : sel.licao?.trimestre;
  const naTurma = conducao.turma
    ? <> na turma <strong style={{color:'var(--txt2)'}}>{conducao.turma.nome}</strong>.</>
    : turmaDoSorteio ? ' na sua turma.' : '.';

  return (
    <div className="scr" style={{paddingBottom:100}}>
      <div className="hdr">
        <button className="btn btn-ghost btn-sm" onClick={onBack} style={{width:'auto'}}>← Voltar</button>
        <div style={{fontWeight:900,fontSize:17}}>🎰 Sorteador</div>
        <button className="btn btn-ghost btn-sm" onClick={entrarTelao} style={{width:'auto'}} aria-label="Abrir em tela cheia para o telão">📺 Telão</button>
      </div>
      {telao && (
        <SorteadorTelao
          eyebrow={eyebrow}
          titulo={tituloDoSorteio}
          regra={regra}
          turmaNome={conducao.turma?.nome}
          users={users}
          totalBilhetes={totalBilhetes}
          ganhador={ganhador}
          idx={idx}
          animando={animando}
          loading={loading}
          sorteados={sorteados}
          registro={registro}
          podeRegistrar={!!turmaDoSorteio}
          onRegistrar={registrar}
          onCarregar={carregar}
          onRecarregar={recarregar}
          onSortear={iniciar}
          onSair={sairTelao}
        />
      )}
      <div className="sorteador-wrap">
        {conducao.conduz && (
          <SeletorTurmaAtiva
            turmas={conducao.turmas}
            turmaId={conducao.turmaId}
            onEscolher={conducao.escolher}
            nota="O sorteio é entre os alunos desta turma. Trocar de turma aqui não mexe no seu perfil."
          />
        )}

        <div className="theme-toggle sorteio-modo" role="group" aria-label="O que sortear">
          <button className={`theme-btn${tipo === 'semana' ? ' active' : ''}`} onClick={() => setTipo('semana')}>📅 Semana</button>
          <button className={`theme-btn${tipo === 'temporada' ? ' active' : ''}`} onClick={() => setTipo('temporada')}>🏆 Temporada</button>
        </div>

        <SeletorLicao
          track={sel.track}
          licao={sel.licao}
          incluirHistorico
          podeTrocarTrilha={podeTrocarTrilha}
          onChange={(l, t) => setSel({ licao: l, track: t })}
          nota={tipo === 'semana'
            ? 'Trocar aqui muda só o sorteio — seu perfil e seu progresso ficam como estão.'
            : 'Na temporada, qualquer lição dela serve: é ela que diz qual temporada sortear.'}
        />

        {tipo === 'semana' && <AlternarRegraSemana regra={regraSemana} onTrocar={setRegraSemana} />}

        {tipo === 'temporada' && (
          <div className="theme-toggle sorteio-modo" role="group" aria-label="Regra da temporada">
            <button className={`theme-btn${regraTemporada === 'temporada-tudo' ? ' active' : ''}`} onClick={() => setRegraTemporada('temporada-tudo')}>✅ Estudou tudo</button>
            <button className={`theme-btn${regraTemporada === 'temporada-bilhete-por-semana' ? ' active' : ''}`} onClick={() => setRegraTemporada('temporada-bilhete-por-semana')}>🎟️ Bilhete por semana</button>
          </div>
        )}

        <div style={{fontSize:13, color:'var(--mut)', marginBottom:12, textAlign:'center', lineHeight:1.5}}>
          {tipo === 'semana' && regraSemana === 'semana-por-dias' ? (
            <>Cada <strong style={{color:'var(--txt2)'}}>dia estudado</strong> na semana <strong style={{color:'var(--gold)'}}>{sel.licao?.semana}</strong> vale 1 bilhete{naTurma}<br />Quem estudou mais tem mais chance — mas quem fez um dia só também concorre. Atraso vale.</>
          ) : tipo === 'semana' ? (
            <>Sorteia entre os que fizeram os <strong style={{color:'var(--txt2)'}}>7 dias no dia certo</strong> da semana <strong style={{color:'var(--gold)'}}>{sel.licao?.semana}</strong>{naTurma}<br />Quem estudou algum dia atrasado fica fora do semanal, mas a semana ainda conta no sorteio da temporada.</>
          ) : (
            <>
              Temporada <strong style={{color:'var(--gold)'}}>{sel.licao?.trimestre}</strong> · {plural(licoesDaTemporada.length, 'semana', 'semanas')} · {plural(diasLiberados, 'dia liberado', 'dias liberados')} até hoje{naTurma}
              <br />
              {regraTemporada === 'temporada-tudo'
                ? <>Participa quem estudou <strong style={{color:'var(--txt2)'}}>todos os {diasLiberados} dias</strong>, com 1 bilhete cada.</>
                : <>Cada <strong style={{color:'var(--txt2)'}}>semana completa</strong> vale 1 bilhete: quem foi mais constante tem mais chance.</>}
            </>
          )}
        </div>

        <div style={{textAlign:'center'}}>
          <button onClick={users.length ? recarregar : carregar} disabled={loading || animando} className={`btn btn-ghost ${loading || animando ? 'btn-dis' : ''}`} style={{fontSize:13, padding:'8px 16px', marginBottom:16, width:'auto', display:'inline-flex'}}>
            {loading ? 'Carregando...' : users.length ? '🔄 Recarregar participantes' : '🔄 Carregar Participantes'}
          </button>
        </div>

        {users.length === 0 && !loading && (
          <div style={{fontSize:13, color:'var(--mut)', textAlign:'center'}}>Clique acima para ver os participantes elegíveis.</div>
        )}

        {users.length > 0 && (
          <>
            <div style={{fontSize:13, color:'var(--mut)', marginBottom:10, textAlign:'center'}}>
              {naFila.length} participante{naFila.length !== 1 ? 's elegíveis' : ' elegível'}
              {regra === 'temporada-bilhete-por-semana' || regra === 'semana-por-dias' ? ` · ${totalBilhetes} bilhetes na urna` : ''}:
            </div>
            <div className="sorteador-chips">
              {naFila.map(u => (
                <div key={u.id} style={{display:'flex', alignItems:'center', gap:5, background:'var(--g3)', borderRadius:8, padding:'5px 10px'}}>
                  {u.avatar?.startsWith('data:')
                    ? <img src={u.avatar} style={{width:22, height:22, borderRadius:'50%', objectFit:'cover'}} alt="" />
                    : <span style={{fontSize:18}}>{u.avatar || '👤'}</span>}
                  <span style={{fontSize:13, color:'var(--txt2)', fontWeight:700}}>{rotuloDoChip(u, regra)}</span>
                </div>
              ))}
            </div>

            {sorteados.length > 0 && (
              <>
                <div style={{fontSize:12, color:'var(--mut)', margin:'4px 0 8px', textAlign:'center'}}>Já sorteados nesta rodada:</div>
                <div className="sorteador-chips" style={{marginBottom:20}}>
                  {sorteados.map((u, i) => (
                    <div key={u.id} style={{display:'flex', alignItems:'center', gap:5, background:'var(--g1)', borderRadius:8, padding:'5px 10px', opacity:.6}}>
                      <span style={{fontSize:12, fontWeight:900, color:'var(--gold)'}}>{i + 1}º</span>
                      {u.avatar?.startsWith('data:')
                        ? <img src={u.avatar} style={{width:20, height:20, borderRadius:'50%', objectFit:'cover'}} alt="" />
                        : <span style={{fontSize:16}}>{u.avatar || '👤'}</span>}
                      <span style={{fontSize:12, color:'var(--txt2)', fontWeight:700}}>{u.nome?.split(' ')[0]}</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {(animando || ganhador) && (
              <div className="sorteador-slot">
                {animando && (
                  <div style={{animation:'pulse .3s infinite'}}>
                    {users[idx]?.avatar?.startsWith('data:')
                      ? <img src={users[idx].avatar} className="sorteador-avatar" alt="" />
                      : <div className="sorteador-emoji">{users[idx]?.avatar || '👤'}</div>}
                    <div className="sorteador-nome">{users[idx]?.nome}</div>
                  </div>
                )}
                {ganhador && !animando && (
                  <div className="sorteador-vencedor">
                    <div style={{fontSize:13, fontWeight:800, color:'var(--gold)', letterSpacing:1, textTransform:'uppercase', marginBottom:10}}>🏆 Vencedor!</div>
                    {ganhador.avatar?.startsWith('data:')
                      ? <img src={ganhador.avatar} className="sorteador-avatar-win" alt="" />
                      : <div className="sorteador-emoji-win">{ganhador.avatar || '👤'}</div>}
                    <div className="sorteador-nome-win">{ganhador.nome}</div>
                    <div style={{fontSize:15, color:'var(--gold)', fontWeight:700}}>{detalheDoGanhador(ganhador, regra)}</div>
                  </div>
                )}
              </div>
            )}

            <div style={{display:'flex', flexWrap:'wrap', gap:10, justifyContent:'center'}}>
              <button onClick={iniciar} disabled={animando} className={`btn btn-gold ${animando ? 'btn-dis' : ''}`} style={{fontSize:16, padding:'12px 28px', width:'auto', display:'inline-flex'}}>
                {animando ? '🎰 Sorteando...' : ganhador ? '🔁 Sortear Novamente' : '🎰 Sortear!'}
              </button>
              {ganhador && !animando && turmaDoSorteio && (
                <BotaoRegistrar estado={registro} onRegistrar={registrar} className="sorteio-btn-reg" />
              )}
            </div>
            {ganhador && !animando && !turmaDoSorteio && (
              <div style={{fontSize:12, color:'var(--mut)', textAlign:'center', marginTop:8}}>Sem turma, o ganhador não pode ser registrado.</div>
            )}
          </>
        )}

        {turmaDoSorteio && (
          <div className="sorteio-historico">
            <div className="sec-title">🏅 Ganhadores registrados{conducao.turma ? ` · ${conducao.turma.nome}` : ''}</div>
            {historico === null ? (
              <div className="sorteio-hist-vazio">Carregando…</div>
            ) : historico.length === 0 ? (
              <div className="sorteio-hist-vazio">Nenhum ganhador registrado ainda nesta turma.</div>
            ) : historico.map(r => (
              <div key={r.id} className="sorteio-hist-linha">
                <span className="sorteio-hist-av">{r.ganhadorAvatar || '👤'}</span>
                <div className="sorteio-hist-quem">
                  <div className="sorteio-hist-nome">{r.ganhadorNome}</div>
                  <div className="sorteio-hist-meta">
                    {rotuloDoPeriodo(r)} · {REGRA_TEXTO[r.regra]} · entre {plural(r.participantes, 'pessoa', 'pessoas')}
                    {r.regra === 'temporada-bilhete-por-semana' || r.regra === 'semana-por-dias' ? ` (${r.bilhetes} bilhetes)` : ''}
                  </div>
                  <div className="sorteio-hist-meta">
                    {r.criadoEm?.toDate ? r.criadoEm.toDate().toLocaleDateString('pt-BR') : 'agora'} · sorteado por {r.sorteadoPorNome}
                  </div>
                </div>
                <button className="sorteio-hist-apagar" onClick={() => apagar(r)} aria-label={`Apagar o registro de ${r.ganhadorNome}`} title="Apagar registro">🗑️</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* ===== MURAL DE ORAÇÕES ===== */
// Pedidos de oração da TURMA. Escopo, anonimato e quem pode apagar estão
// explicados na regra de `pedidosOracao` (firestore.rules) — a tela aqui só
// honra o que ela permite, inclusive dizendo em voz alta que "anônimo"
// esconde o nome dos COLEGAS, não o da liderança.

const muralCacheKey = (turmaId?: string) => 'mural_' + (turmaId || 'sem-turma');

// Resumo do mural guardado no aparelho por quem o abre. É o que deixa a tela
// de Estudo convidar à oração com um número real sem gastar UMA leitura
// sequer — quem nunca abriu o mural recebe o convite genérico.
export type ResumoMural = { total: number; aOrar: number; recados: number; em: number };

const quandoFoi = (criadoEm: any) => {
  // Timestamp do Firestore vivo (toMillis) ou o mesmo depois de passar pelo
  // localStorage, onde vira { seconds, nanoseconds } puro.
  const ms = criadoEm?.toMillis ? criadoEm.toMillis() : (criadoEm?.seconds ? criadoEm.seconds * 1000 : 0);
  if (!ms) return 'agora';
  const seg = Math.max(0, Date.now() - ms) / 1000;
  if (seg < 90) return 'agora';
  if (seg < 3600) return `há ${Math.floor(seg / 60)} min`;
  if (seg < 86400) return `há ${Math.floor(seg / 3600)} h`;
  const dias = Math.floor(seg / 86400);
  return dias === 1 ? 'ontem' : `há ${dias} dias`;
};

// Convite que aparece ao abrir o estudo do dia: orar pelos outros antes de
// estudar. Some pelo resto do dia assim que a pessoa vai ao mural ou dispensa
// — lembrete que insiste vira paisagem.
export const ConviteMural = ({ jogador, onMural }: any) => {
  const chaveDoDia = 'muralConviteVisto_' + hojeLocalISO();
  const [visivel, setVisivel] = useState(() => !!jogador?.turmaId && !gs(chaveDoDia, false));
  const resumo: ResumoMural | null = gs(muralCacheKey(jogador?.turmaId), null);
  if (!visivel) return null;
  const dispensar = () => { ss(chaveDoDia, true); setVisivel(false); };
  const aOrar = resumo?.aOrar || 0;
  return (
    <div style={{marginBottom:20, background:'rgba(30,158,134,.08)', border:'1px solid rgba(30,158,134,.28)', borderRadius:16, padding:'14px 16px'}}>
      <div style={{fontSize:12, fontWeight:800, color:'var(--teal)', marginBottom:6, textTransform:'uppercase', letterSpacing:1, fontFamily:'Poppins,sans-serif'}}>🙏 Antes de estudar</div>
      <div style={{fontSize:14, color:'var(--txt2)', lineHeight:1.5, marginBottom:12}}>
        {aOrar > 0
          ? <>A turma deixou <strong>{aOrar} pedido{aOrar !== 1 ? 's' : ''}</strong> que você ainda não orou. Comece o dia orando por alguém.</>
          : <>Passe no mural e veja pelo que a turma está pedindo oração hoje.</>}
      </div>
      <div style={{display:'flex', gap:8}}>
        <button className="btn btn-gold btn-sm" onClick={() => { ss(chaveDoDia, true); onMural(); }} style={{width:'auto', fontSize:13, padding:'8px 14px', margin:0}}>Abrir o mural</button>
        <button className="btn btn-ghost btn-sm" onClick={dispensar} style={{width:'auto', fontSize:13, padding:'8px 14px', margin:0}}>Agora não</button>
      </div>
    </div>
  );
};

const REACOES: { campo: ReacaoPedido; emoji: string; rotulo: string }[] = [
  { campo: 'oraram',   emoji: '🙏', rotulo: 'Orei por você' },
  { campo: 'coracoes', emoji: '❤️', rotulo: 'Estou com você' },
  { campo: 'curtidas', emoji: '👍', rotulo: 'Curti' },
];

// Recado de apoio. Não é conversa: uma caixa, um envio, sem resposta
// encadeada — e assinado. O porquê está na regra de `recadosApoio`.
const RecadoModal = ({ jogador, pedido, onClose }: any) => {
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [enviado, setEnviado] = useState(false);

  const mandar = async () => {
    const limpo = texto.trim();
    if (!limpo || enviando) return;
    setEnviando(true);
    setErro('');
    try {
      await enviarRecado(jogador, { id: pedido.id, autorId: pedido.autorId, turmaId: pedido.turmaId }, limpo);
      setEnviado(true);
      setTimeout(onClose, 1200);
    } catch (e) {
      console.error('enviar recado', e);
      setErro('Não deu para enviar agora. Confira sua conexão e tente de novo.');
      setEnviando(false);
    }
  };

  const paraQuem = pedido.anonimo ? 'quem publicou este pedido' : firstName(pedido.autorNome || '');

  return createPortal(
    <div onClick={onClose} style={{position:'fixed',inset:0,background:'rgba(0,0,0,.6)',zIndex:9998,display:'flex',alignItems:'center',justifyContent:'center',padding:20}}>
      <div className="glass" onClick={e => e.stopPropagation()} style={{padding:'22px 20px',maxWidth:380,width:'100%',maxHeight:'80dvh',overflowY:'auto'}}>
        {enviado ? (
          <div style={{textAlign:'center', padding:'22px 8px'}}>
            <div style={{fontSize:44, marginBottom:10}}>💌</div>
            <div style={{fontSize:16, fontWeight:900, color:'var(--gold)'}}>Recado enviado!</div>
          </div>
        ) : (
          <>
            <div style={{fontSize:12, fontWeight:800, color:'var(--gold)', textTransform:'uppercase', letterSpacing:1, marginBottom:8, fontFamily:'Poppins,sans-serif'}}>💌 Mandar uma força</div>
            <div style={{fontSize:14, color:'var(--txt2)', lineHeight:1.5, marginBottom:4}}>
              Para <strong>{paraQuem}</strong>, sobre o pedido:
            </div>
            <div style={{fontSize:13, color:'var(--mut)', fontStyle:'italic', lineHeight:1.5, marginBottom:12, borderLeft:'2px solid var(--b4)', paddingLeft:10}}>
              "{pedido.texto.length > 120 ? pedido.texto.slice(0, 120) + '…' : pedido.texto}"
            </div>
            <textarea
              value={texto}
              onChange={e => setTexto(e.target.value.slice(0, RECADO_TEXTO_MAX))}
              placeholder="Escreva algo que levante essa pessoa hoje..."
              autoFocus
              style={{width:'100%', minHeight:96, background:'var(--input-bg)', border:'1px solid var(--input-border)', color:'var(--txt2)', fontSize:15, lineHeight:1.55, padding:'12px 14px', borderRadius:12, resize:'vertical', outline:'none', fontFamily:'Lora,Georgia,serif'}}
            />
            <div style={{display:'flex', justifyContent:'flex-end', fontSize:11, color:'var(--mut)', marginTop:4, marginBottom:8}}>{texto.length}/{RECADO_TEXTO_MAX}</div>
            {/* Dito antes de escrever, não depois: o recado só chega a quem
                pediu, vai assinado com o seu nome, e a liderança pode ler. */}
            <div style={{fontSize:12, color:'var(--mut)', lineHeight:1.5, marginBottom:12}}>
              Só essa pessoa recebe — os colegas não veem. Vai <strong>assinado com o seu nome</strong>, e o professor da turma pode ler.
            </div>
            {erro && <div style={{fontSize:13, color:'#E31C3D', marginBottom:10}}>{erro}</div>}
            <div style={{display:'flex', gap:10}}>
              <button className="btn btn-ghost" onClick={onClose} style={{fontSize:14}}>Cancelar</button>
              <button
                className={`btn btn-gold ${!texto.trim() || enviando ? 'btn-dis' : ''}`}
                disabled={!texto.trim() || enviando}
                onClick={mandar}
                style={{fontSize:14}}
              >
                {enviando ? 'Enviando...' : 'Enviar'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
};

/* ===== LEMBRETE DOS MOTIVOS PARTICULARES =====
 * Aparece no alto da lição, antes do texto: "quero ser lembrado dos meus
 * motivos antes de fazer os estudos". Some sozinho quando não há motivo em
 * aberto, e fecha com um toque — lembrete que insiste vira paisagem.
 *
 * Só lê a coleção do próprio dono, então não custa nada a quem não usa: sem
 * motivo, a consulta volta vazia e o componente não renderiza.
 */
export const LembreteOracao = ({ jogador, onAbrirMural }: any) => {
  const [motivos, setMotivos] = useState<OracaoParticular[]>([]);
  const [fechado, setFechado] = useState(false);

  useEffect(() => {
    if (!jogador?.id) return;
    const unsub = listenToOracoesParticulares(jogador.id, lista =>
      setMotivos(lista.filter(m => !m.respondida)));
    return () => unsub();
  }, [jogador?.id]);

  if (fechado || motivos.length === 0) return null;

  return (
    <div style={{margin:'12px 20px 0', background:'var(--panel-bg)', border:'1px solid var(--gold)', borderRadius:14, padding:'12px 14px'}}>
      <div style={{display:'flex', alignItems:'center', gap:8, marginBottom:8}}>
        <span style={{fontSize:16}}>🔒</span>
        <div style={{flex:1, fontSize:12, fontWeight:800, color:'var(--gold)', textTransform:'uppercase', letterSpacing:1, fontFamily:'Poppins,sans-serif'}}>
          Antes de estudar, ore por
        </div>
        <button
          onClick={() => setFechado(true)}
          aria-label="Fechar lembrete"
          style={{background:'none', border:'none', color:'var(--mut)', fontSize:16, cursor:'pointer', lineHeight:1, padding:0}}
        >×</button>
      </div>
      <div style={{display:'flex', flexDirection:'column', gap:6}}>
        {motivos.slice(0, 3).map(m => (
          <div key={m.id} style={{display:'flex', gap:8, alignItems:'flex-start', fontSize:14, color:'var(--txt2)', lineHeight:1.5, fontFamily:'Lora,Georgia,serif'}}>
            <span style={{flexShrink:0}}>{rotuloCategoria(m.categoria).emoji}</span>
            <span>{m.texto}</span>
          </div>
        ))}
      </div>
      {motivos.length > 3 && (
        <div style={{fontSize:12, color:'var(--mut)', marginTop:6}}>e mais {motivos.length - 3} motivo(s)</div>
      )}
      {onAbrirMural && (
        <button
          onClick={onAbrirMural}
          className="btn btn-ghost btn-sm"
          style={{width:'auto', marginTop:10, fontSize:12, padding:'6px 12px'}}
        >🙏 Abrir meus motivos</button>
      )}
    </div>
  );
};

export const MuralOracoes = ({ jogador, onBack }: any) => {
  const conducao = useTurmaAtiva(jogador);
  // Quem conduz lê o mural da turma que está conduzindo; todo o resto lê o da
  // turma de que faz parte. Para o professor de uma turma só, os dois são o
  // mesmo — e a tela fica idêntica à de antes.
  // Enquanto a lista não chega, NADA é assinado. Sem esta espera, o professor
  // abriria o mural da turma do perfil e, um tique depois, o da turma
  // conduzida — duas assinaturas e uma piscada, para ver a segunda.
  const turmaId = conducao.carregando ? '' : (conducao.conduz ? conducao.turmaId : jogador?.turmaId);
  const souDaTurma = !turmaId || turmaId === jogador?.turmaId;
  const [pedidos, setPedidos] = useState<PedidoOracao[]>([]);
  const [soAOrar, setSoAOrar] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [texto, setTexto] = useState('');
  const [anonimo, setAnonimo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [recados, setRecados] = useState<RecadoApoio[]>([]);
  const [recadoPara, setRecadoPara] = useState<PedidoOracao | null>(null);
  const [aba, setAba] = useState<'turma' | 'particular'>('turma');
  const [categoria, setCategoria] = useState<CategoriaOracao>('outro');
  const [filtro, setFiltro] = useState<CategoriaOracao | 'tudo'>('tudo');
  // "Guardar só pra mim" não é um pedido do mural com um campo a menos: é
  // outra coleção, que ninguém além do dono lê (ver oracoesParticulares).
  const [soParaMim, setSoParaMim] = useState(false);
  const [particulares, setParticulares] = useState<OracaoParticular[]>([]);
  // Escrever virou modal: a página é a LISTA. O editor aberto no topo empurrava
  // os pedidos para baixo da dobra, e quem chega no mural chega para ler o que
  // a turma pediu — pedir é o segundo movimento, não o primeiro.
  const [compondo, setCompondo] = useState(false);
  // Controles de quem conduz: uma linha, fechada. Eram dois painéis grandes
  // acima da lista, e os dois falavam com uma pessoa da sala inteira.
  const [liderancaAberta, setLiderancaAberta] = useState(false);

  const podeModerar = !!jogador?.isAdmin || !!jogador?.isProfessor;

  // As duas assinaturas escrevem no MESMO resumo (o que alimenta o marcador da
  // barra de baixo e o convite no estudo), então cada uma guarda a sua metade
  // em ref para não apagar a da outra ao gravar.
  const contagem = useRef({ total: 0, aOrar: 0, recados: 0 });
  // Gravado sob a turma que está sendo lida. Quem conduz visitando OUTRA turma
  // grava sob a chave dela, e o marcador da barra de baixo — que lê a chave da
  // turma do perfil — não se mexe. É o certo: o marcador é o do mural dele.
  const gravarResumo = () => ss(muralCacheKey(turmaId), { ...contagem.current, em: Date.now() } as ResumoMural);

  useEffect(() => {
    if (!turmaId) { setCarregando(false); return; }
    // O filtro é de uma turma só: levá-lo para a turma seguinte faz a pessoa
    // olhar uma lista recortada achando que é o mural inteiro.
    setSoAOrar(false);
    const unsub = listenToPedidosOracao(turmaId, lista => {
      setPedidos(lista);
      setCarregando(false);
      contagem.current.total = lista.length;
      contagem.current.aOrar = lista.filter(p => !p.respondido && !(p.oraram || []).includes(jogador.id)).length;
      gravarResumo();
    });
    return () => unsub();
  }, [turmaId, jogador?.id]);

  // Motivos particulares. Consulta pelo próprio uid — a regra não conhece
  // outro leitor, então esta é a única forma que existe de ler isto.
  useEffect(() => {
    if (!jogador?.id) return;
    const unsub = listenToOracoesParticulares(jogador.id, setParticulares);
    return () => unsub();
  }, [jogador?.id]);

  // Recados que chegaram para mim. Marcar como lido acontece aqui, ao abrir o
  // mural: uma gravação por recado novo, uma única vez.
  useEffect(() => {
    if (!jogador?.id) return;
    const unsub = listenToRecados(jogador.id, lista => {
      setRecados(lista);
      contagem.current.recados = lista.filter(r => !r.lida).length;
      gravarResumo();
      lista.filter(r => !r.lida).forEach(r => marcarRecadoLido(r.id).catch(() => {}));
    });
    return () => unsub();
  }, [jogador?.id]);

  const publicar = async () => {
    const limpo = texto.trim();
    if (!limpo || enviando) return;
    setEnviando(true);
    setErro('');
    try {
      if (soParaMim || aba === 'particular') await criarOracaoParticular(jogador, limpo, categoria);
      else await criarPedidoOracao(jogador, limpo, anonimo, turmaId, categoria);
      setTexto('');
      setAnonimo(false);
      setCategoria('outro');
      setCompondo(false);
      // O "só pra mim" NÃO se desmarca sozinho: quem está escrevendo uma
      // sequência de motivos particulares não pode ver o próximo escapar para
      // o mural da turma por causa de um reset silencioso.
    } catch (e) {
      console.error('publicar pedido de oração', e);
      setErro(soParaMim || aba === 'particular'
        ? 'Não deu para guardar agora. Confira sua conexão e tente de novo.'
        : 'Não deu para publicar agora. Confira sua conexão e tente de novo.');
    }
    setEnviando(false);
  };

  // Otimista: o toque responde na hora e a assinatura confirma logo atrás.
  // Se a gravação falhar, o próximo snapshot desfaz sozinho — nada some.
  const alternarReacao = async (p: PedidoOracao, campo: ReacaoPedido) => {
    const atualLista = (p[campo] as string[]) || [];
    const jaReagi = atualLista.includes(jogador.id);
    setPedidos(atual => atual.map(x => x.id !== p.id ? x : {
      ...x,
      [campo]: jaReagi
        ? (((x[campo] as string[]) || []).filter(u => u !== jogador.id))
        : [...(((x[campo] as string[]) || [])), jogador.id],
    }));
    try {
      await reagirAoPedido(p.id, campo, jogador.id, !jaReagi);
    } catch (e) {
      console.error('reagir ao pedido', e);
    }
  };

  const alternarRespondido = async (p: PedidoOracao) => {
    try {
      await marcarPedidoRespondido(p.id, !p.respondido);
    } catch (e) {
      console.error('marcar respondido', e);
    }
  };

  const apagar = async (p: PedidoOracao) => {
    if (!window.confirm('Apagar este pedido do mural? Isso não dá para desfazer.')) return;
    try {
      await excluirPedidoOracao(p.id);
    } catch (e) {
      console.error('apagar pedido', e);
      alert('Não foi possível apagar agora. Tente de novo.');
    }
  };

  const abertos = pedidos.filter(p => !p.respondido);
  const respondidos = pedidos.filter(p => p.respondido);
  // Sem NINGUÉM que orou — não "sem mim". É o número que a liderança precisa:
  // o pedido que passou a semana inteira sozinho no mural.
  const semNinguem = abertos.filter(p => ((p.oraram || []).length) === 0);
  const porFiltro = (lista: PedidoOracao[]) =>
    filtro === 'tudo' ? lista : lista.filter(p => categoriaDe(p.categoria) === filtro);
  const visiveis = porFiltro(soAOrar ? semNinguem : abertos);

  const totalOracoes = pedidos.reduce((n, p) => n + ((p.oraram || []).length), 0);

  // A aba manda; o toggle só serve para desviar de dentro do mural.
  const privado = soParaMim || aba === 'particular';

  const particularesAbertos = particulares.filter(m => !m.respondida);
  const particularesRespondidos = particulares.filter(m => m.respondida);

  // Um estilo só para os dois usos do chip (escolher e filtrar): se o de
  // filtrar parecesse diferente do de escolher, viraria outro controle na
  // cabeça de quem usa.
  const chipSt = (ativo: boolean): React.CSSProperties => ({
    padding: '6px 12px',
    borderRadius: 20,
    fontSize: 12,
    fontWeight: 800,
    fontFamily: 'Poppins,sans-serif',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    border: ativo ? '1px solid var(--gold)' : '1px solid var(--input-border)',
    background: ativo ? 'rgba(247,198,0,.14)' : 'var(--input-bg)',
    color: ativo ? 'var(--gold)' : 'var(--txt2)',
  });

  // Card no formato scrap: avatar numa coluna à esquerda, recado à direita.
  // É o desenho do Orkut, e ele funciona aqui pelo mesmo motivo de lá — a
  // conversa fica visualmente de alguém, não de um formulário.
  const cartao = (p: PedidoOracao) => {
    const meu = p.autorId === jogador.id;
    const cat = rotuloCategoria(p.categoria);
    const oraram = p.oraram || [];
    const euOrei = oraram.includes(jogador.id);
    return (
      <div key={p.id} className="oracao-card" style={p.respondido ? {borderColor:'rgba(46,204,113,.35)'} : undefined}>
        <div style={{display:'flex', gap:12, alignItems:'flex-start'}}>
          <span className="oracao-avatar" style={{flexShrink:0}}>
            {p.anonimo
              ? <span>🕊️</span>
              : (p.autorAvatar?.length ?? 0) > 10
                ? <img src={p.autorAvatar} alt="" />
                : <span>{p.autorAvatar || '👤'}</span>}
          </span>

          <div style={{flex:1, minWidth:0}}>
            <div style={{display:'flex', alignItems:'center', gap:8, flexWrap:'wrap'}}>
              <span className="oracao-nome">
                {p.anonimo ? 'Anônimo' : firstName(p.autorNome || '')}
                {meu && <span style={{color:'var(--mut)', fontWeight:700}}> · você</span>}
              </span>
              <span style={{fontSize:10, fontWeight:800, letterSpacing:.5, textTransform:'uppercase', color:'var(--mut)', background:'var(--row-bg)', borderRadius:20, padding:'2px 8px', fontFamily:'Poppins,sans-serif'}}>
                {cat.emoji} {cat.rotulo}
              </span>
              {(meu || podeModerar) && (
                <button className="oracao-apagar" onClick={() => apagar(p)} title="Apagar pedido" aria-label="Apagar pedido" style={{marginLeft:'auto'}}>🗑️</button>
              )}
            </div>

            <div className="oracao-texto" style={{marginTop:6}}>{p.texto}</div>
            <div className="oracao-quando" style={{marginTop:4}}>{quandoFoi(p.criadoEm)}</div>
            {p.respondido && <div className="oracao-resp">🙌 Deus respondeu</div>}

            <div className="oracao-acoes">
              {/* Contador só aparece quando alguém já reagiu: pedido zerado não
                  precisa anunciar que está zerado. */}
              {REACOES.map(r => {
                const lista = (p[r.campo] as string[]) || [];
                const ativo = lista.includes(jogador.id);
                return (
                  <button
                    key={r.campo}
                    className={`oracao-reacao ${ativo ? 'ativo' : ''}`}
                    onClick={() => alternarReacao(p, r.campo)}
                    aria-pressed={ativo}
                    aria-label={r.rotulo}
                    title={r.rotulo}
                  >
                    <span className="oracao-reacao-ic">{r.emoji}</span>
                    {r.campo === 'oraram' && <span className="oracao-reacao-txt">{ativo ? 'Você orou' : 'Orei por você'}</span>}
                    {lista.length > 0 && <span className="oracao-reacao-n">{lista.length}</span>}
                  </button>
                );
              })}
            </div>

            {/* O desenho pedia "Pedro, Ana e mais 9 oraram". Os nomes ficam de
                fora porque `oraram` guarda uid, e um aluno NÃO pode ler o
                perfil de outro (a regra de users fecha isso desde a Fase 3b).
                Buscar os nomes exigiria abrir aquela regra ou duplicar nome
                dentro do pedido — caro e arriscado para uma linha de texto.
                A contagem, com o "você" na frente, diz a mesma coisa. */}
            {oraram.length > 0 && (
              <div style={{fontSize:12, color:'var(--mut)', marginTop:6}}>
                {euOrei
                  ? (oraram.length === 1 ? 'Você orou por isso' : `Você e mais ${oraram.length - 1} oraram`)
                  : `${oraram.length} ${oraram.length === 1 ? 'pessoa orou' : 'pessoas oraram'}`}
              </div>
            )}

            <div className="oracao-acoes">
              {!meu && (
                <button className="oracao-recado-btn" onClick={() => setRecadoPara(p)}>
                  💌 Mandar uma força
                </button>
              )}
              {meu && (
                <button className="oracao-resp-btn" onClick={() => alternarRespondido(p)}>
                  {p.respondido ? 'Reabrir' : '🙌 Deus respondeu'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Chips de categoria, usados nos dois lugares: escolher ao escrever e
  // filtrar a lista. Mesma forma, para não parecerem dois controles diferentes.
  const chipsCategoria = (
    valor: string,
    escolher: (c: any) => void,
    comTudo = false,
  ) => (
    <div style={{display:'flex', gap:6, flexWrap:'wrap'}}>
      {comTudo && (
        <button
          type="button"
          onClick={() => escolher('tudo')}
          style={chipSt(valor === 'tudo')}
        >Tudo</button>
      )}
      {CATEGORIAS_ORACAO.map(c => (
        <button
          key={c.id}
          type="button"
          onClick={() => escolher(c.id)}
          style={chipSt(valor === c.id)}
        >{c.emoji} {c.rotulo}</button>
      ))}
    </div>
  );

  // Um editor só para os dois destinos. A aba escolhe para onde vai; o toggle
  // existe para quem começou a escrever no mural e mudou de ideia no meio.
  const editor = (
    <div className="oracao-novo" style={{marginBottom:0, background:'transparent', border:'none', padding:'0 2px'}}>
      <div style={{fontSize:12, fontWeight:800, color:'var(--gold)', textTransform:'uppercase', letterSpacing:1, marginBottom:10, fontFamily:'Poppins,sans-serif'}}>
        {privado ? '🔒 Guarde um motivo seu' : '✍️ Peça oração'}
      </div>
      <textarea
        value={texto}
        onChange={e => setTexto(e.target.value.slice(0, privado ? PARTICULAR_TEXTO_MAX : PEDIDO_TEXTO_MAX))}
        placeholder={privado
          ? 'O que você quer lembrar de orar antes de estudar? Ninguém além de você vê isto.'
          : 'Pelo que você quer que a turma ore? (família, saúde, escola, uma decisão...)'}
        style={{width:'100%', minHeight:92, background:'var(--input-bg)', border:'1px solid var(--input-border)', color:'var(--txt2)', fontSize:15, lineHeight:1.55, padding:'12px 14px', borderRadius:12, resize:'vertical', outline:'none', fontFamily:'Lora,Georgia,serif'}}
      />
      <div style={{display:'flex', justifyContent:'flex-end', fontSize:11, color:'var(--mut)', marginTop:4}}>
        {texto.length}/{privado ? PARTICULAR_TEXTO_MAX : PEDIDO_TEXTO_MAX}
      </div>

      <div style={{margin:'10px 0 4px'}}>
        <div style={{fontSize:11, color:'var(--mut)', fontWeight:700, textTransform:'uppercase', letterSpacing:1, marginBottom:6}}>Sobre o quê?</div>
        {chipsCategoria(categoria, (c: CategoriaOracao) => setCategoria(c))}
      </div>

      {/* Só na aba da turma: na aba particular o destino já está decidido, e
          repetir a pergunta convida ao engano. */}
      {aba === 'turma' && (
        <label style={{display:'flex', alignItems:'center', gap:10, margin:'10px 0 4px', cursor:'pointer'}}>
          <input type="checkbox" checked={soParaMim} onChange={e => setSoParaMim(e.target.checked)} style={{accentColor:'var(--gold)', width:18, height:18}} />
          <span style={{fontSize:14, color:'var(--txt2)'}}>🔒 Guardar <strong>só pra mim</strong></span>
        </label>
      )}

      {!privado && (
        <label style={{display:'flex', alignItems:'center', gap:10, margin:'6px 0 4px', cursor:'pointer'}}>
          <input type="checkbox" checked={anonimo} onChange={e => setAnonimo(e.target.checked)} style={{accentColor:'var(--gold)', width:18, height:18}} />
          <span style={{fontSize:14, color:'var(--txt2)'}}>Publicar como <strong>anônimo</strong></span>
        </label>
      )}

      {/* Promessa que dá para cumprir, dita inteira. No mural, o professor lê
          mesmo o anônimo — e a tela diz isso. No particular NÃO existe leitor
          além do dono, e é a regra que garante, não esta frase. */}
      <div style={{fontSize:12, color:'var(--mut)', lineHeight:1.5, marginBottom:12}}>
        {privado
          ? 'Fica só no seu perfil: a turma não vê, o professor não vê, o administrador não vê. Ele volta a aparecer para você antes de abrir a lição.'
          : anonimo
            ? 'Seu nome não aparece para a turma. O professor e o administrador continuam sabendo quem escreveu — é assim que eles conseguem ajudar.'
            : 'Seu nome e seu avatar aparecem no pedido para a turma.'}
        {/* Quem conduz pode estar no mural de uma turma que não é a dele.
            Publicar sem dizer onde é o jeito mais fácil de mandar um pedido
            pessoal para a sala errada. */}
        {!privado && !souDaTurma && conducao.turma && (
          <div style={{marginTop:6, color:'var(--gold)', fontWeight:700}}>
            Este pedido vai para o mural de <strong>{conducao.turma.nome}</strong>.
          </div>
        )}
      </div>
      {erro && <div style={{fontSize:13, color:'#E31C3D', marginBottom:10}}>{erro}</div>}
      <button
        className={`btn btn-gold ${!texto.trim() || enviando ? 'btn-dis' : ''}`}
        disabled={!texto.trim() || enviando}
        onClick={publicar}
      >
        {enviando ? 'Guardando...' : privado ? '🔒 GUARDAR MOTIVO' : '🙏 PUBLICAR PEDIDO'}
      </button>
    </div>
  );

  // Sem reação, sem autor, sem recado: aqui não há ninguém para reagir. Só o
  // texto, a categoria e as duas ações que fazem sentido sozinho.
  const cartaoParticular = (m: OracaoParticular) => {
    const cat = rotuloCategoria(m.categoria);
    return (
      <div key={m.id} className="oracao-card" style={m.respondida ? {borderColor:'rgba(46,204,113,.35)'} : undefined}>
        <div style={{display:'flex', gap:10, alignItems:'flex-start'}}>
          <span style={{fontSize:20, flexShrink:0}}>{cat.emoji}</span>
          <div style={{flex:1, minWidth:0}}>
            <div style={{display:'flex', alignItems:'center', gap:8, flexWrap:'wrap'}}>
              <span style={{fontSize:10, fontWeight:800, letterSpacing:.5, textTransform:'uppercase', color:'var(--mut)', background:'var(--row-bg)', borderRadius:20, padding:'2px 8px', fontFamily:'Poppins,sans-serif'}}>
                {cat.rotulo}
              </span>
              <button
                className="oracao-apagar"
                onClick={() => { if (window.confirm('Apagar este motivo? Isso não dá para desfazer.')) excluirOracaoParticular(m.id).catch(() => {}); }}
                title="Apagar motivo"
                aria-label="Apagar motivo"
                style={{marginLeft:'auto'}}
              >🗑️</button>
            </div>
            <div className="oracao-texto" style={{marginTop:6}}>{m.texto}</div>
            <div className="oracao-quando" style={{marginTop:4}}>{quandoFoi(m.criadoEm)}</div>
            {m.respondida && <div className="oracao-resp">🙌 Deus respondeu</div>}
            <div className="oracao-acoes">
              <button
                className="oracao-resp-btn"
                onClick={() => marcarParticularRespondida(m.id, !m.respondida).catch(() => {})}
              >
                {m.respondida ? 'Reabrir' : '🙌 Deus respondeu'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Folha de escrever. Portal no body pelo mesmo motivo do modal do versículo:
  // dentro do fluxo ela herda `overflow` e `transform` dos pais e fica presa.
  const folhaDeEscrever = !compondo ? null : createPortal(
    <div
      onClick={() => setCompondo(false)}
      style={{position:'fixed', inset:0, background:'rgba(0,0,0,.6)', zIndex:9998, display:'flex', alignItems:'flex-end', justifyContent:'center', padding:0}}
    >
      {/* `.glass` e não `--panel-bg`: aquela variável é rgba(...,.04) — 4% de
          opacidade — e existe para um painel DENTRO da página, sobre um fundo
          já opaco. Numa folha flutuante ela deixava o texto ilegível por cima
          do escurecedor. É a mesma classe que o modal do recado usa. */}
      <div
        className="glass"
        onClick={e => e.stopPropagation()}
        style={{width:'100%', maxWidth:448, maxHeight:'88dvh', overflowY:'auto', borderRadius:'20px 20px 0 0', borderBottom:'none', padding:'8px 14px calc(18px + env(safe-area-inset-bottom))', animation:'fadeUp .18s ease'}}
      >
        {/* Puxador: diz que a folha sobe e desce antes de alguém tentar. */}
        <div style={{display:'flex', justifyContent:'center', padding:'6px 0 10px'}}>
          <div style={{width:38, height:4, borderRadius:4, background:'var(--b4)'}} />
        </div>
        {editor}
        <button
          onClick={() => setCompondo(false)}
          className="btn btn-ghost btn-sm"
          style={{width:'100%', marginTop:10, fontSize:13}}
        >Cancelar</button>
      </div>
    </div>,
    document.body,
  );

  // Sem turma a aba da turma não tem destino, e um botão que abre uma folha
  // para dar erro é pior que botão nenhum. A aba particular sempre tem — ela
  // não depende de turma nenhuma.
  const podeEscrever = aba === 'particular' || (!conducao.carregando && !!turmaId);

  const abaSt = (ativo: boolean): React.CSSProperties => ({
    flex: 1,
    padding: '10px 8px',
    borderRadius: 12,
    fontSize: 13,
    fontWeight: 800,
    fontFamily: 'Poppins,sans-serif',
    cursor: 'pointer',
    border: ativo ? '2px solid var(--gold)' : '1px solid var(--input-border)',
    background: ativo ? 'rgba(247,198,0,.12)' : 'var(--input-bg)',
    color: ativo ? 'var(--gold)' : 'var(--txt2)',
  });

  return (
    <div className="scr" style={{paddingBottom:100}}>
      <div className="hdr">
        <button className="btn btn-ghost btn-sm" onClick={onBack} style={{width:'auto'}}>← Voltar</button>
        <div style={{fontWeight:900, fontSize:17}}>🙏 Mural</div>
        {/* A ação mora no cabeçalho, e não num botão flutuante no canto.
            O canto inferior direito já é do 🐞 (App.tsx: fixed, right:14,
            bottom:96, z-index 300) — no celular, onde a coluna do app tem a
            largura da tela, os dois caíam no MESMO lugar e o de reportar bug,
            por estar acima, engolia o de pedir oração. Aqui não há com o que
            colidir: o cabeçalho é sticky, então a ação acompanha a rolagem
            sem tirar uma linha sequer da lista. */}
        {podeEscrever ? (
          <button
            onClick={() => setCompondo(true)}
            aria-label={aba === 'particular' ? 'Guardar um motivo seu' : 'Escrever um pedido no mural'}
            style={{display:'flex', alignItems:'center', gap:5, padding:'7px 12px', borderRadius:20, border:'none', cursor:'pointer', background:'linear-gradient(135deg,#FFE08A,#F0B400)', color:'#5A3E16', fontSize:13, fontWeight:900, fontFamily:'Poppins,sans-serif', whiteSpace:'nowrap', boxShadow:'0 4px 12px rgba(16,24,56,.16)'}}
          >
            {aba === 'particular' ? '🔒' : '✍️'}
            <span>{aba === 'particular' ? 'Guardar' : 'Pedir'}</span>
          </button>
        ) : <div/>}
      </div>

      <div className="sec" style={{paddingTop:14}}>
        {/* As duas metades do mural. A particular vem primeiro no código
            porque ela funciona mesmo para quem ainda não tem turma: motivo
            guardado no próprio perfil não depende de sala nenhuma. */}
        <div style={{display:'flex', gap:6, marginBottom:14}}>
          <button onClick={() => setAba('turma')} style={abaSt(aba === 'turma')} aria-pressed={aba === 'turma'}>
            Da turma
          </button>
          <button onClick={() => setAba('particular')} style={abaSt(aba === 'particular')} aria-pressed={aba === 'particular'}>
            🔒 Meus particulares{particularesAbertos.length > 0 ? ` (${particularesAbertos.length})` : ''}
          </button>
        </div>

        {aba === 'particular' ? (
          <>
            {particulares.length === 0 && (
              <div style={{textAlign:'center', padding:'36px 20px', color:'var(--mut)'}}>
                <div style={{fontSize:44, marginBottom:12}}>🔒</div>
                <div style={{fontSize:15, fontWeight:800, color:'var(--txt2)', marginBottom:6}}>Nada guardado ainda</div>
                <div style={{fontSize:14, lineHeight:1.5}}>
                  Toque em <strong>🔒 Guardar</strong>, lá em cima. O que você escrever volta a aparecer para você antes de abrir a lição — e só para você.
                </div>
              </div>
            )}

            {particularesAbertos.length > 0 && (
              <>
                <div className="oracao-sec-titulo">Em oração ({particularesAbertos.length})</div>
                {particularesAbertos.map(cartaoParticular)}
              </>
            )}

            {particularesRespondidos.length > 0 && (
              <>
                <div className="oracao-sec-titulo">🙌 Deus respondeu ({particularesRespondidos.length})</div>
                {particularesRespondidos.map(cartaoParticular)}
              </>
            )}
          </>
        ) : conducao.carregando ? (
          <div style={{textAlign:'center', color:'var(--mut)', fontSize:14, padding:'40px 0'}}>Abrindo o mural…</div>
        ) : !turmaId ? (
          <div style={{textAlign:'center', padding:'50px 24px', color:'var(--mut)'}}>
            <div style={{fontSize:52, marginBottom:16}}>🙏</div>
            <div style={{fontSize:18, fontWeight:900, color:'var(--txt2)', marginBottom:8}}>O mural é da sua turma</div>
            <div style={{fontSize:14, lineHeight:1.55}}>
              {podeModerar
                ? <>Você ainda não faz parte de uma turma nem conduz nenhuma.<br/>Peça a um administrador para te ligar a uma turma.</>
                : <>Você ainda não está em uma turma, então não há mural para abrir.<br/>Peça ao seu professor o código da turma e cadastre-o no Perfil.</>}
            </div>
          </div>
        ) : (
          <>
            {/* Tudo o que é de quem CONDUZ cabe nesta linha, fechada. Antes
                eram dois painéis grandes entre o topo e o primeiro pedido —
                e os dois falavam com uma pessoa de uma sala inteira. O número
                vermelho é o único que insiste, porque é o que pede ação. */}
            {conducao.conduz && (
              <div style={{marginBottom:12}}>
                <button
                  onClick={() => setLiderancaAberta(v => !v)}
                  aria-expanded={liderancaAberta}
                  style={{width:'100%', display:'flex', alignItems:'center', gap:8, padding:'8px 10px', borderRadius:10, cursor:'pointer', background:'transparent', border:'1px solid var(--b4)', color:'var(--mut)', fontSize:12, fontWeight:700, fontFamily:'Poppins,sans-serif'}}
                >
                  <span style={{fontSize:13}}>🎓</span>
                  <span style={{flex:1, textAlign:'left', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                    {conducao.turma?.nome || 'Turma'}
                  </span>
                  {semNinguem.length > 0 && (
                    <span style={{background:'rgba(227,28,61,.16)', color:'#E31C3D', borderRadius:20, padding:'1px 7px', fontWeight:900}}>
                      {semNinguem.length} sem oração
                    </span>
                  )}
                  <span aria-hidden="true">{liderancaAberta ? '▴' : '▾'}</span>
                </button>

                {liderancaAberta && (
                  <div style={{border:'1px solid var(--b4)', borderTop:'none', borderRadius:'0 0 10px 10px', padding:'10px', display:'flex', flexDirection:'column', gap:10}}>
                    {conducao.turmas.length > 1 && (
                      <select
                        value={conducao.turmaId}
                        onChange={e => conducao.escolher(e.target.value)}
                        aria-label="Turma que estou conduzindo"
                        style={{width:'100%', padding:'8px', borderRadius:8, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:12, fontWeight:700, outline:'none'}}
                      >
                        {conducao.turmas.map(t => (
                          <option key={t.id} value={t.id}>{t.nome} · {TRACK_LABELS[t.track as Track] || t.track}</option>
                        ))}
                      </select>
                    )}
                    <div style={{display:'flex', gap:12, flexWrap:'wrap', fontSize:12, color:'var(--mut)'}}>
                      <span><strong style={{color:'var(--txt2)'}}>{abertos.length}</strong> em aberto</span>
                      <span><strong style={{color: semNinguem.length ? '#E31C3D' : 'var(--txt2)'}}>{semNinguem.length}</strong> sem ninguém orando</span>
                      <span><strong style={{color:'var(--txt2)'}}>{respondidos.length}</strong> respondido{respondidos.length !== 1 ? 's' : ''}</span>
                      {totalOracoes > 0 && <span style={{color:'var(--gold)'}}>🙏 {totalOracoes}</span>}
                    </div>
                    <button
                      onClick={() => setSoAOrar(v => !v)}
                      aria-pressed={soAOrar}
                      style={{...chipSt(soAOrar), alignSelf:'flex-start'}}
                    >
                      {soAOrar ? '↩︎ Ver todos' : '🔎 Só os que ninguém orou'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Filtro só aparece quando há o que filtrar: numa turma com três
                pedidos, sete chips são mais barulho que ajuda. */}
            {pedidos.length > 3 && (
              <div style={{margin:'0 0 14px', overflowX:'auto', paddingBottom:4}}>
                {chipsCategoria(filtro, (c: any) => setFiltro(c), true)}
              </div>
            )}

            {carregando && pedidos.length === 0 && (
              <div style={{textAlign:'center', color:'var(--mut)', fontSize:14, padding:'30px 0'}}>Abrindo o mural da turma…</div>
            )}

            {!carregando && pedidos.length > 0 && visiveis.length === 0 && !soAOrar && (
              <div style={{textAlign:'center', padding:'28px 20px', color:'var(--mut)', fontSize:14}}>
                Nenhum pedido nesta categoria.
              </div>
            )}

            {!carregando && pedidos.length === 0 && (
              <div style={{textAlign:'center', padding:'36px 20px', color:'var(--mut)'}}>
                <div style={{fontSize:44, marginBottom:12}}>🕊️</div>
                <div style={{fontSize:15, fontWeight:800, color:'var(--txt2)', marginBottom:6}}>O mural ainda está vazio</div>
                <div style={{fontSize:14, lineHeight:1.5}}>Toque em <strong>✍️ Pedir</strong>, lá em cima, para ser o primeiro — ou volte amanhã para orar por quem pedir.</div>
              </div>
            )}

            {recados.length > 0 && (
              <>
                <div className="oracao-sec-titulo">💌 Recados para você ({recados.length})</div>
                {recados.map(r => (
                  <div key={r.id} className="recado-card">
                    <div className="oracao-top">
                      <span className="oracao-avatar">
                        {(r.deAvatar?.length ?? 0) > 10 ? <img src={r.deAvatar} alt="" /> : <span>{r.deAvatar || '👤'}</span>}
                      </span>
                      <div style={{flex:1, minWidth:0}}>
                        <div className="oracao-nome">{firstName(r.deNome)}</div>
                        <div className="oracao-quando">{quandoFoi(r.criadoEm)}</div>
                      </div>
                      <button
                        className="oracao-apagar"
                        onClick={() => { if (window.confirm('Apagar este recado?')) excluirRecado(r.id).catch(() => {}); }}
                        title="Apagar recado"
                        aria-label="Apagar recado"
                      >🗑️</button>
                    </div>
                    <div className="oracao-texto">{r.texto}</div>
                  </div>
                ))}
              </>
            )}

            {visiveis.length > 0 && (
              <>
                <div className="oracao-sec-titulo">
                  {soAOrar ? `Ninguém orou ainda (${visiveis.length})` : `Pedidos da turma (${visiveis.length})`}
                </div>
                {visiveis.map(cartao)}
              </>
            )}

            {/* Só quando existe mural: com zero pedidos, o estado vazio acima
                já explica tudo, e este aviso soaria como se houvesse algo. */}
            {soAOrar && pedidos.length > 0 && visiveis.length === 0 && (
              <div style={{textAlign:'center', padding:'28px 20px', color:'var(--mut)', fontSize:14}}>
                🙌 Todo pedido em aberto já tem alguém orando.
              </div>
            )}

            {respondidos.length > 0 && (
              <>
                <div className="oracao-sec-titulo">🙌 Orações respondidas ({respondidos.length})</div>
                {respondidos.map(cartao)}
              </>
            )}
          </>
        )}
      </div>

      {folhaDeEscrever}

      {recadoPara && (
        <RecadoModal
          jogador={jogador}
          pedido={recadoPara}
          onClose={() => setRecadoPara(null)}
        />
      )}
    </div>
  );
};

/* ===== ESTUDO EM DUPLA (Etapa 4) ===== */
const PAIR_TYPE_LABELS: Record<PairType, string> = { family: '👨‍👧 Família', couple: '💑 Casal', friend: '🤝 Amigo(a)' };

export const Dupla = ({ jogador, licao, prog, weekRows, activePair, pendingInvite, onPairChange, onClearPending, onBack, onRankingDuplas }: any) => {
  const [pair, setPair] = useState<any>(activePair || null);
  const [tipo, setTipo] = useState<PairType>('friend');
  const [linkGerado, setLinkGerado] = useState('');
  const [gerando, setGerando] = useState(false);
  const [aceitando, setAceitando] = useState(false);

  // Feed em tempo real da dupla ativa
  useEffect(() => {
    if (!pair?.id) return;
    const unsub = listenToPair(pair.id, p => { if (p && p.active) { setPair(p); onPairChange?.(p); } else { setPair(null); onPairChange?.(null); } });
    return () => unsub();
  }, [pair?.id]);

  const isUserA = pair && pair.userA === jogador.id;
  const partnerId = pair ? (isUserA ? pair.userB : pair.userA) : null;
  const partnerName = pair ? (isUserA ? pair.userBName : pair.userAName) : '';
  const partnerAvatar = pair ? (isUserA ? pair.userBAvatar : pair.userAAvatar) : '';
  const partnerShares = pair ? (isUserA ? pair.sharesB : pair.sharesA) : {};

  // Dias concluídos pelo parceiro na semana atual — vem da MESMA assinatura ao
  // vivo (weekRows) que já alimenta o Ranking de Duplas. Antes era uma leitura
  // única (getProgress) que só rodava ao entrar na tela: o parceiro terminar o
  // quiz enquanto a tela já estava aberta não atualizava nada aqui, mesmo o
  // Ranking já mostrando o dado novo (esse vinha da assinatura, este não).
  const partnerDone: number[] = useMemo(() => {
    if (!partnerId) return [];
    return (weekRows || []).find((r: any) => r.userId === partnerId)?.done || [];
  }, [weekRows, partnerId]);

  const shareUrl = (id: string) => `${window.location.origin}${window.location.pathname}?dupla=${id}`;

  const handleGerar = async () => {
    setGerando(true);
    try {
      const inviteId = await createPairInvite(jogador, tipo);
      setLinkGerado(shareUrl(inviteId));
    } catch (e: any) {
      alert(e?.message || 'Erro ao gerar o convite.');
    }
    setGerando(false);
  };

  const compartilharLink = async () => {
    const texto = `Bora estudar a lição em dupla no SabatinaQuest? 📖🔥\n${linkGerado}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Convite de dupla — SabatinaQuest', text: texto, url: linkGerado });
      else { await navigator.clipboard.writeText(linkGerado); alert('Link copiado! Cole no WhatsApp para convidar.'); }
    } catch (e) { /* usuário cancelou */ }
  };

  const handleAceitar = async () => {
    if (!pendingInvite) return;
    setAceitando(true);
    const res = await acceptPairInvite(pendingInvite.id, jogador);
    setAceitando(false);
    if (res.ok) {
      onClearPending?.();
      const np = { id: res.pairId };
      setPair(np as any);
      onPairChange?.(np);
    } else {
      const msgs: Record<string, string> = {
        not_found: 'Convite não encontrado ou já usado.',
        expired: 'Este convite expirou (validade de 7 dias).',
        self: 'Você não pode formar dupla consigo mesmo.',
        mismatch: 'Este convite é de outro local ou trilha. Vocês precisam estar no mesmo grupo.',
        already_paired: 'Um de vocês já está em uma dupla ativa. Desfaça a atual antes de formar outra.',
        error: 'Não foi possível aceitar o convite. Tente novamente.',
      };
      alert(msgs[(res as any).reason] || 'Não foi possível aceitar o convite.');
      onClearPending?.();
    }
  };

  const handleDesfazer = async () => {
    if (!pair || !window.confirm('Desfazer a dupla? Vocês deixam de ver o progresso um do outro.')) return;
    try {
      await unpair(pair.id);
      setPair(null);
      onPairChange?.(null);
    } catch (e) { alert('Erro ao desfazer a dupla.'); }
  };

  const dias = licao?.dias || [];
  const myDone: number[] = prog?.done || [];

  // Placar da dupla na semana, com a mesma métrica do ranking de duplas:
  // dia cheio quando os dois estudaram, meio dia quando só um estudou.
  const placar = useMemo(() => {
    const setP = new Set(partnerDone);
    const juntos = myDone.filter(d => setP.has(d)).length;
    const hojeISO = hojeLocalISO();
    const liberados = dias.filter((d: any) => d.data && d.data <= hojeISO).length;
    return {
      juntos,
      solo: pairSolo(myDone.length, partnerDone.length, juntos),
      total: pairDias(myDone.length, partnerDone.length),
      sincronia: pairSincronia(myDone.length, partnerDone.length, juntos),
      liberados,
      emDia: liberados > 0 && pairDias(myDone.length, partnerDone.length) >= liberados,
    };
  }, [myDone, partnerDone, dias]);

  return (
    <div className="scr" style={{paddingBottom:100}}>
      <div className="hdr">
        <button className="btn btn-ghost btn-sm" onClick={onBack} style={{width:'auto'}}>← Voltar</button>
        <div style={{fontWeight:900,fontSize:17}}>👥 Estudo em Dupla</div>
        <div style={{width:52}} />
      </div>

      <div style={{padding:'20px 16px', display:'flex', flexDirection:'column', gap:18}}>
        {/* Convite pendente (chegou por link) */}
        {pendingInvite && !pair && (
          <div style={{background:'rgba(247,198,0,.1)', border:'1px solid rgba(247,198,0,.35)', borderRadius:16, padding:18}}>
            <div style={{fontSize:15, fontWeight:800, color:'var(--gold)', marginBottom:8}}>🎟️ Você recebeu um convite de dupla!</div>
            <div style={{fontSize:14, color:'var(--txt2)', marginBottom:6}}>
              {pendingInvite.createdByName ? <><strong>{pendingInvite.createdByName}</strong> quer estudar a lição em dupla com você.</> : 'Alguém quer estudar a lição em dupla com você.'}
            </div>
            <div style={{fontSize:12, color:'var(--mut)', marginBottom:14}}>Tipo: {PAIR_TYPE_LABELS[(pendingInvite.type as PairType)] || pendingInvite.type}</div>
            <div style={{display:'flex', gap:10}}>
              <button onClick={handleAceitar} disabled={aceitando} className={`btn btn-gold ${aceitando ? 'btn-dis' : ''}`} style={{flex:1, fontSize:15}}>{aceitando ? 'Aceitando...' : '✅ Aceitar'}</button>
              <button onClick={() => onClearPending?.()} className="btn btn-ghost" style={{flex:1, fontSize:15, color:'var(--mut)'}}>Agora não</button>
            </div>
          </div>
        )}

        {pair ? (
          /* ===== Dupla ativa: feed do parceiro ===== */
          <>
            <div style={{background:'var(--panel-bg)', border:'1px solid var(--panel-border)', borderRadius:16, padding:18, display:'flex', alignItems:'center', gap:14}}>
              <div style={{width:56, height:56, borderRadius:'50%', overflow:'hidden', display:'flex', alignItems:'center', justifyContent:'center', fontSize:30, background:'var(--row-bg)', flexShrink:0}}>
                {partnerAvatar?.startsWith('data:') ? <img src={partnerAvatar} style={{width:'100%',height:'100%',objectFit:'cover'}} alt=""/> : <span>{partnerAvatar || '👤'}</span>}
              </div>
              <div style={{flex:1, minWidth:0}}>
                <div style={{fontSize:12, color:'var(--mut)', fontWeight:700}}>Sua dupla {PAIR_TYPE_LABELS[(pair.type as PairType)] || ''}</div>
                <div style={{fontSize:18, fontWeight:900, color:'var(--txt2)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{partnerName || 'Parceiro(a)'}</div>
              </div>
              <button onClick={handleDesfazer} style={{background:'rgba(227,28,61,.15)', color:'var(--danger)', border:'none', borderRadius:8, padding:'8px 12px', fontSize:12, fontWeight:800, cursor:'pointer'}}>Desfazer</button>
            </div>

            {/* Placar da dupla: mesma métrica do ranking de duplas */}
            <div style={{background:'var(--panel-bg)', border:'1px solid var(--panel-border)', borderRadius:16, padding:'16px 18px'}}>
              <div style={{display:'flex', justifyContent:'space-between', alignItems:'baseline', marginBottom:2}}>
                <div style={{fontSize:12, color:'var(--mut)', fontWeight:800, textTransform:'uppercase', letterSpacing:1}}>Placar da dupla · semana</div>
                <div style={{fontSize:12, fontWeight:800, color: placar.emDia ? 'var(--teal)' : 'var(--magenta)'}}>
                  {placar.emDia ? '✅ em dia' : `⚠️ faltam ${fmtDias(Math.max(placar.liberados - placar.total, 0))}`}
                </div>
              </div>
              <div style={{display:'flex', alignItems:'baseline', gap:6, marginBottom:2}}>
                <div style={{fontSize:32, fontWeight:900, color:'var(--gold)', lineHeight:1}}>{fmtDias(placar.total)}</div>
                <div style={{fontSize:14, color:'var(--mut)', fontWeight:700}}>de {dias.length} dias</div>
              </div>
              <div style={{display:'flex', gap:16, marginTop:12, fontSize:12, color:'var(--txt2)', fontWeight:700, flexWrap:'wrap'}}>
                <span>🤝 {placar.juntos} junto{placar.juntos!==1?'s':''}</span>
                <span>½ {placar.solo} pela metade</span>
                <span>🔗 {placar.sincronia}% de sincronia</span>
              </div>
              <div style={{fontSize:11, color:'var(--mut)', marginTop:10, lineHeight:1.5}}>
                O dia só conta cheio quando os dois estudam. Enquanto só um fizer, ele fica preenchido pela metade — e a dupla soma meio ponto.
              </div>
              {onRankingDuplas && (
                <button onClick={onRankingDuplas} className="btn btn-gold" style={{fontSize:14, padding:'12px 18px', marginTop:14}}>🏆 VER RANKING DE DUPLAS</button>
              )}
            </div>

            {/* Trilha da dupla: mesmo caminho da tela de Início, com o nó
                dividido ao meio — só quem estudou pinta a sua metade. */}
            <div>
              <div className="sec-title" style={{marginBottom:8}}>Trilha da dupla · {licao?.semana}</div>
              <div className="pair-quem">
                <span><i className="eu"/>você</span>
                <span><i className="ele"/>{firstName(partnerName) || 'sua dupla'}</span>
                <span><i className="dois"/>os dois</span>
              </div>
              <div className="path-wrap">
                {dias.map((d: any, i: number) => {
                  const eu = myDone.includes(d.id);
                  const ele = partnerDone.includes(d.id);
                  const liberado = !!d.data && d.data <= hojeLocalISO();
                  const st = eu && ele ? 'pair-both' : eu ? 'pair-me' : ele ? 'pair-partner' : liberado ? 'pair-none' : 'locked';
                  const legenda = eu && ele ? 'os dois'
                    : eu ? `falta ${firstName(partnerName) || 'a dupla'}`
                    : ele ? 'falta você'
                    : '';
                  return (
                    <div key={d.id} className="path-step" style={{transform:`translateX(${Math.round(Math.sin((i * Math.PI) / 3.5) * 70)}px)`}}>
                      <div className={`path-node ${st}`} title={`${formatDiaSemana(d.diaSemana)} — ${legenda || 'ninguém fez ainda'}`}>
                        {eu && ele ? '⭐' : st === 'locked' ? '🔒' : '📖'}
                      </div>
                      <div className={`path-label${eu && ele ? ' hoje' : ''}`}>{formatDiaSemana(d.diaSemana)}</div>
                      {legenda && <div className="pair-falta">{legenda}</div>}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Só os dias em que a outra pessoa compartilhou algo */}
            {dias.some((d: any) => partnerShares?.[`${licao.semana}__${d.id}`]) && (
              <div>
                <div className="sec-title" style={{marginBottom:8}}>O que {firstName(partnerName) || 'sua dupla'} compartilhou</div>
                <div style={{display:'flex', flexDirection:'column', gap:8}}>
                  {dias.map((d: any) => {
                    const shared = partnerShares?.[`${licao.semana}__${d.id}`];
                    if (!shared?.note && !shared?.highlights?.length) return null;
                    return (
                      <div key={d.id} style={{background:'var(--panel-bg)', border:'1px solid var(--panel-border)', borderRadius:12, padding:'12px 14px'}}>
                        <div style={{fontSize:13, fontWeight:800, color:'var(--txt2)', marginBottom:6}}>{formatDiaSemana(d.diaSemana)} — {d.titulo || `Dia ${d.id}`}</div>
                        {shared?.note && (
                          <div style={{padding:'10px 12px', background:'rgba(30,158,134,.08)', borderRadius:10, borderLeft:'3px solid var(--teal)'}}>
                            <div style={{fontSize:10, color:'var(--teal)', fontWeight:800, textTransform:'uppercase', letterSpacing:1, marginBottom:4}}>📝 Anotação compartilhada</div>
                            <div style={{fontSize:14, color:'var(--txt2)', lineHeight:1.5, whiteSpace:'pre-wrap', fontFamily:'Lora,Georgia,serif'}}>{shared.note}</div>
                          </div>
                        )}
                        {shared?.highlights?.length > 0 && (
                          <div style={{marginTop:10, display:'flex', flexDirection:'column', gap:6}}>
                            <div style={{fontSize:10, color:'var(--gold)', fontWeight:800, textTransform:'uppercase', letterSpacing:1}}>🖍️ Destaques compartilhados</div>
                            {shared.highlights.map((t: string, i: number) => (
                              <div key={i} style={{fontSize:13, color:'var(--txt2)', fontStyle:'italic', paddingLeft:8, borderLeft:'2px solid var(--gold)'}}>"{t}"</div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div style={{fontSize:11, color:'var(--mut)', textAlign:'center', lineHeight:1.5}}>
              Para compartilhar suas anotações ou destaques de um dia, abra o estudo daquele dia e use os botões de compartilhar com a dupla.
            </div>
          </>
        ) : !pendingInvite && (
          /* ===== Sem dupla: convidar ===== */
          <>
            <div style={{background:'var(--panel-bg)', border:'1px solid var(--panel-border)', borderRadius:16, padding:18}}>
              <div style={{fontSize:15, fontWeight:800, color:'var(--txt2)', marginBottom:6}}>Convide alguém para estudar em dupla</div>
              <div style={{fontSize:13, color:'var(--mut)', marginBottom:16, lineHeight:1.5}}>
                Pai, mãe, namorado(a) ou um amigo do mesmo grupo. Vocês veem o progresso um do outro, podem compartilhar anotações e entram juntos no <strong>ranking de duplas</strong> — onde o dia só conta cheio quando os dois estudam. (Uma dupla ativa por vez.)
              </div>
              {onRankingDuplas && (
                <button onClick={onRankingDuplas} className="btn btn-ghost btn-sm" style={{width:'100%', fontSize:12, marginBottom:16}}>🏆 Ver o ranking de duplas do meu local</button>
              )}

              <div style={{fontSize:11, color:'var(--mut)', fontWeight:800, textTransform:'uppercase', letterSpacing:1, marginBottom:8}}>Tipo de vínculo</div>
              <div style={{display:'flex', gap:8, marginBottom:16}}>
                {(['friend','family','couple'] as PairType[]).map(t => (
                  <button key={t} type="button" onClick={() => setTipo(t)} style={{flex:1, padding:'10px 6px', borderRadius:10, fontSize:12, fontWeight:800, border: tipo===t ? '2px solid var(--gold)':'1px solid var(--input-border)', background: tipo===t ? 'rgba(247,198,0,.12)':'var(--input-bg)', color:'var(--txt)', cursor:'pointer'}}>
                    {PAIR_TYPE_LABELS[t]}
                  </button>
                ))}
              </div>

              {!linkGerado ? (
                <button onClick={handleGerar} disabled={gerando} className={`btn btn-gold ${gerando ? 'btn-dis':''}`} style={{fontSize:15}}>{gerando ? 'Gerando...' : '🔗 Gerar link de convite'}</button>
              ) : (
                <div>
                  <div style={{fontSize:12, color:'var(--mut)', marginBottom:8}}>Convite válido por 7 dias e de uso único. Envie para a pessoa:</div>
                  <div style={{display:'flex', gap:8, marginBottom:10}}>
                    <input readOnly value={linkGerado} style={{flex:1, padding:'10px', borderRadius:8, background:'var(--input-bg)', color:'var(--txt2)', border:'1px solid var(--input-border)', fontSize:12, outline:'none'}} />
                    <button onClick={() => navigator.clipboard.writeText(linkGerado).then(() => alert('Link copiado!'))} className="btn btn-ghost btn-sm" style={{width:'auto', fontSize:12}}>Copiar</button>
                  </div>
                  <button onClick={compartilharLink} className="btn btn-gold" style={{fontSize:15}}>📲 Compartilhar convite</button>
                  <button onClick={() => setLinkGerado('')} className="btn btn-ghost btn-sm" style={{width:'100%', fontSize:12, marginTop:8, color:'var(--mut)'}}>Gerar outro</button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* ===== CÓDIGOS DE CONVITE (Etapa 3) ===== */
/* ===== TURMAS (admin) ===== */
// A turma é o escopo primário da expansão (ver docs/PLANO-EXPANSAO.md): ela
// pertence a uma igreja, define a trilha, e o aluno herda as duas ao se
// matricular. Este painel é a Fase 2 — cria e edita turmas nos bastidores,
// antes de qualquer aluno ver diferença.
//
// Só admin: a regra publicada na Fase 1 recusa escrita de professor em
// `turmas`, e mostrar botão que dá permission-denied é pior do que não mostrar.
//
// Custo: uma leitura da coleção `turmas` (pequena por natureza) ao abrir. A
// contagem de alunos e os nomes dos professores saem da lista de usuários que
// o Admin já carregou — nenhuma consulta a mais.
const TurmasPanel = ({ jogador, locations, users, onLocationCreated, onUsuariosCarimbados, onIgrejaPreenchida, onUsuarioMovido }: {
  jogador: any;
  locations: { id: string; name: string }[];
  users: any[];
  onLocationCreated: (loc: { id: string; name: string }) => void;
  onUsuariosCarimbados: (ids: string[], turmaId: string) => void;
  onIgrejaPreenchida: (ids: string[], locationId: string) => void;
  onUsuarioMovido: (id: string, patch: { turmaId: string; locationId?: string; track?: string }) => void;
}) => {
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  const [formAberto, setFormAberto] = useState(false);
  const [fNome, setFNome] = useState('');
  const [fLocation, setFLocation] = useState('');
  const [fTrack, setFTrack] = useState<Track>('teen');
  const [fProfessores, setFProfessores] = useState<string[]>([]);
  const [novaIgreja, setNovaIgreja] = useState('');
  const [salvando, setSalvando] = useState(false);

  const [aberta, setAberta] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [codigos, setCodigos] = useState<Record<string, any[]>>({});
  const [convitesProf, setConvitesProf] = useState<Record<string, any[]>>({});
  const [ocupado, setOcupado] = useState(false);
  const [verArquivadas, setVerArquivadas] = useState(false);

  // Backfill (Fase 2). O progresso inteiro é caro de ler — uma leitura por
  // documento — então carrega uma vez e serve a todos os ensaios da sessão.
  const [progressos, setProgressos] = useState<any[] | null>(null);
  const [ensaio, setEnsaio] = useState<{ turmaId: string; plano: any } | null>(null);
  const [incluirSemIgreja, setIncluirSemIgreja] = useState(false);
  const [andamento, setAndamento] = useState('');
  const [resultado, setResultado] = useState<{ turmaId: string; texto: string } | null>(null);
  // Inserir/mover UM aluno: a turma de destino é a que está aberta.
  const [moverPara, setMoverPara] = useState<string | null>(null);

  const TRACKS = Object.keys(TRACK_LABELS) as Track[];
  const locName = (id: string) => locations.find(l => l.id === id)?.name || '—';
  const nomeDe = (uid: string) => users.find(u => u.id === uid)?.nome || uid.slice(0, 6);

  // Quem pode ser professor de turma. Admin entra na lista porque quase sempre
  // também dá aula — e sem isso ele não conseguiria se atribuir.
  const candidatos = useMemo(
    () => users.filter(u => u.isProfessor || u.isAdmin).sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR')),
    [users]
  );

  // Alunos por turma, da lista que o Admin já tem em memória.
  const alunosPorTurma = useMemo(() => {
    const m: Record<string, number> = {};
    users.forEach(u => { if (u.turmaId) m[u.turmaId] = (m[u.turmaId] || 0) + 1; });
    return m;
  }, [users]);

  const semTurma = useMemo(() => users.filter(u => !u.turmaId && !u.isGuest).length, [users]);

  // Quantas turmas precisam existir: agrupa quem ainda está sem turma por
  // igreja + trilha. Sai da lista que o Admin já carregou — custo zero — e é a
  // pergunta que vem antes de criar a primeira turma (o `?mapa=1` da função
  // Netlify responde a mesma coisa, para quem prefere curl).
  const distribuicao = useMemo(() => {
    const m: Record<string, { locationId: string; track: string; n: number }> = {};
    users.forEach(u => {
      if (u.turmaId || u.isGuest) return;
      const track = u.track || 'teen';
      const chave = `${u.locationId || ''}|${track}`;
      m[chave] ??= { locationId: u.locationId || '', track, n: 0 };
      m[chave].n++;
    });
    return Object.values(m).sort((a, b) => b.n - a.n);
  }, [users]);

  const carregar = () => {
    setCarregando(true);
    getTurmas()
      .then(t => { setTurmas(t); setErro(''); })
      .catch(e => setErro(e?.message || 'Não foi possível carregar as turmas.'))
      .finally(() => setCarregando(false));
  };
  useEffect(carregar, []);

  const limparForm = () => { setFNome(''); setFLocation(''); setFTrack('teen'); setFProfessores([]); setNovaIgreja(''); };

  const handleCriar = async () => {
    setSalvando(true);
    try {
      let locationId = fLocation;
      // "Nova igreja" resolve um beco sem saída: fora do cadastro não existe
      // outro lugar no app para criar uma igreja, e sem igreja não há turma.
      if (fLocation === '__nova__') {
        const nome = novaIgreja.trim();
        if (!nome) throw new Error('Dê um nome à nova igreja.');
        locationId = await createStudyLocation(nome, jogador.id);
        onLocationCreated({ id: locationId, name: nome });
      }
      const id = await createTurma({ locationId, track: fTrack, nome: fNome, professores: fProfessores }, jogador.id);
      setTurmas(prev => [...prev, {
        id, locationId, track: fTrack, nome: fNome.trim(),
        professores: fProfessores, active: true, createdBy: jogador.id,
      }].sort((a, b) => (a.active === b.active) ? (a.nome || '').localeCompare(b.nome || '', 'pt-BR') : (a.active ? -1 : 1)));
      limparForm();
      setFormAberto(false);
    } catch (e: any) {
      alert(e?.message || 'Erro ao criar a turma.');
    }
    setSalvando(false);
  };

  const handleSalvarEdicao = async (t: Turma, patch: Partial<Turma>) => {
    setOcupado(true);
    try {
      await updateTurma(t.id, patch as any);
      setTurmas(prev => prev.map(x => x.id === t.id ? { ...x, ...patch, nome: (patch.nome ?? x.nome).trim() } : x));
      setEditando(null);
    } catch (e: any) {
      alert(e?.message || 'Erro ao salvar a turma.');
    }
    setOcupado(false);
  };

  const handleArquivar = async (t: Turma) => {
    const alunos = alunosPorTurma[t.id] || 0;
    if (t.active && !window.confirm(
      `Arquivar "${t.nome}"?\n\nA turma some das listas ativas, mas nada é apagado: ${alunos} aluno(s) e todo o histórico continuam ligados a ela. Dá para reativar depois.`
    )) return;
    setOcupado(true);
    try {
      await arquivarTurma(t.id, !t.active);
      setTurmas(prev => prev.map(x => x.id === t.id ? { ...x, active: !t.active } : x));
      // A turma arquivada sai da lista visível, mas continuaria marcada como
      // aberta: o próximo clique nela (já em "ver arquivadas") fecharia em vez
      // de abrir. Fechar aqui deixa o estado igual ao que a tela mostra.
      if (t.active && !verArquivadas) setAberta(null);
    } catch (e: any) {
      alert(e?.message || 'Erro ao arquivar a turma.');
    }
    setOcupado(false);
  };

  const carregarCodigos = (turmaId: string) => {
    getInviteCodesByTurma(turmaId)
      .then(cs => setCodigos(prev => ({ ...prev, [turmaId]: cs })))
      .catch(() => setCodigos(prev => ({ ...prev, [turmaId]: [] })));
  };

  const carregarConvitesProf = (turmaId: string) => {
    getTeacherInvitesByTurma(turmaId)
      .then(cs => setConvitesProf(prev => ({ ...prev, [turmaId]: cs })))
      .catch(() => setConvitesProf(prev => ({ ...prev, [turmaId]: [] })));
  };

  const handleAbrir = (t: Turma) => {
    const abrindo = aberta !== t.id;
    setAberta(abrindo ? t.id : null);
    setEditando(null);
    if (abrindo && !codigos[t.id]) carregarCodigos(t.id);
    if (abrindo && !convitesProf[t.id]) carregarConvitesProf(t.id);
  };

  const handleGerarConviteProf = async (t: Turma) => {
    setOcupado(true);
    try {
      const code = await generateTeacherInvite({ id: t.id, locationId: t.locationId }, jogador.id);
      carregarConvitesProf(t.id);
      alert(`Convite de professor: ${code}\n\nVale 7 dias e serve UMA vez. Quem resgatar vira professor de "${t.nome}" — mande por mensagem direta, não em grupo.`);
    } catch (e: any) {
      alert(e?.message || 'Erro ao gerar o convite de professor.');
    }
    setOcupado(false);
  };

  const handleToggleConviteProf = async (turmaId: string, code: string, active: boolean) => {
    try {
      await setTeacherInviteActive(code, !active);
      setConvitesProf(prev => ({ ...prev, [turmaId]: (prev[turmaId] || []).map(c => c.id === code ? { ...c, active: !active } : c) }));
    } catch { alert('Erro ao atualizar o convite.'); }
  };

  // Turma mista (`mista`): código MISTA-, e quem entra com ele escolhe Jovens
  // ou Adultos no cadastro. O ranking da semana consulta por turmaId + semana
  // (ISO, igual em todas as trilhas), então os dois disputam juntos.
  const handleGerarConvite = async (t: Turma, mista = false) => {
    setOcupado(true);
    try {
      const code = await generateInviteCode(t.locationId, t.track, jogador.id, t.id, mista ? PREFIXO_TURMA_MISTA : undefined);
      carregarCodigos(t.id);
      alert(mista
        ? `Código gerado: ${code}\n\nQuem entrar com ele cai nesta turma e escolhe, no cadastro, se é da classe de Jovens ou de Adultos.`
        : `Código gerado: ${code}\n\nQuem entrar com ele já cai nesta turma, nesta igreja e nesta trilha.`);
    } catch (e: any) {
      alert(e?.message || 'Erro ao gerar o convite.');
    }
    setOcupado(false);
  };

  // Link que já abre o cadastro com este código aplicado (…/?convite=CODIGO).
  // No celular abre o menu de compartilhar (WhatsApp); no computador, copia.
  const compartilharLink = async (t: Turma, code: string) => {
    const url = linkDoConvite(window.location.origin, code);
    const texto = `Entre na turma "${t.nome}" no SabatinaQuest: abra o link, entre com Google e o cadastro já vem com a turma.`;
    try {
      if (navigator.share) { await navigator.share({ title: 'Convite SabatinaQuest', text: texto, url }); return; }
    } catch (e: any) { if (e?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${texto}\n${url}`); alert(`Link copiado!\n\n${url}\n\nCole no WhatsApp para convidar.`); }
    catch { window.prompt('Copie o link do convite:', url); }
  };

  const handleToggleCodigo = async (turmaId: string, code: string, active: boolean) => {
    try {
      await setInviteCodeActive(code, !active);
      setCodigos(prev => ({ ...prev, [turmaId]: (prev[turmaId] || []).map(c => c.id === code ? { ...c, active: !active } : c) }));
    } catch { alert('Erro ao atualizar o código.'); }
  };

  const planoDe = (t: Turma, progs: any[], comSemIgreja: boolean) => planejarBackfill({
    usuarios: users.map(u => ({ id: u.id, nome: u.nome, email: u.email, isGuest: u.isGuest, turmaId: u.turmaId, track: u.track, locationId: u.locationId })),
    progressos: progs.map(p => ({ id: p.id, userId: p.userId, turmaId: p.turmaId, track: p.track })),
    turma: { id: t.id, nome: t.nome, locationId: t.locationId, track: t.track },
    incluirSemIgreja: comSemIgreja,
  });

  const handleEnsaio = async (t: Turma, comSemIgreja = incluirSemIgreja) => {
    setOcupado(true);
    setResultado(null);
    setAndamento('Lendo o progresso de todo mundo...');
    try {
      const progs = progressos ?? await getTodosProgressos();
      setProgressos(progs);
      setEnsaio({ turmaId: t.id, plano: planoDe(t, progs, comSemIgreja) });
    } catch (e: any) {
      alert(e?.message || 'Erro ao montar o ensaio.');
    }
    setAndamento('');
    setOcupado(false);
  };

  const handleCarimbar = async (t: Turma) => {
    if (!ensaio || ensaio.turmaId !== t.id) return;
    const { contagem, elegiveis, progElegiveis, igrejaFaltando } = ensaio.plano;
    if (!contagem.elegiveis && !progElegiveis.length && !igrejaFaltando.length) return alert('Não há nada a carimbar.');
    if (!window.confirm(
      `Carimbar a turma "${t.nome}" em ${contagem.elegiveis} perfil(is) e ${progElegiveis.length} documento(s) de progresso?\n\n` +
      (igrejaFaltando.length ? `Também preenche a igreja da turma em ${igrejaFaltando.length} perfil(is) que estão sem.\n\n` : '') +
      'Isto escreve nos dados reais. Ninguém é tirado de outra turma e nada é apagado — o campo só é acrescentado a quem está sem ele.'
    )) return;

    setOcupado(true);
    setResultado(null);
    try {
      const r = await adminCarimbarTurma(
        t.id,
        elegiveis.map((e: any) => e.id),
        progElegiveis,
        (etapa, feitos, total) => setAndamento(
          `${etapa === 'perfis' ? 'Perfis' : etapa === 'igreja' ? 'Igreja no perfil' : 'Progresso'}: ${feitos}/${total}`,
        ),
        { locationId: t.locationId, usuarios: (ensaio.plano.igrejaFaltando || []).map((u: any) => u.id) },
      );

      // O painel (contagem de alunos) e o ensaio seguinte precisam enxergar o
      // que acabou de ser escrito, senão o segundo ensaio repetiria a lista.
      const idsOk = elegiveis.map((e: any) => e.id).filter((id: string) => !r.perfis.falhas.some(f => f.id === id));
      onUsuariosCarimbados(idsOk, t.id);
      // A igreja também: sem isto o ensaio seguinte repetiria a mesma lista,
      // porque leria o estado velho em vez do que acabou de ser gravado.
      const igrejaOk = (ensaio.plano.igrejaFaltando || [])
        .map((u: any) => u.id)
        .filter((id: string) => !r.igreja.falhas.some(f => f.id === id));
      if (igrejaOk.length) onIgrejaPreenchida(igrejaOk, t.locationId);
      setProgressos(prev => (prev || []).map(p => (
        progElegiveis.some((q: any) => q.id === p.id) && !r.progresso.falhas.some(f => f.id === p.id)
          ? { ...p, turmaId: t.id } : p
      )));

      const falhas = r.perfis.falhas.length + r.progresso.falhas.length + r.igreja.falhas.length;
      setResultado({
        turmaId: t.id,
        texto: `Carimbados ${r.perfis.feitos} perfil(is) e ${r.progresso.feitos} documento(s) de progresso.`
          + (r.igreja.feitos ? ` A igreja da turma entrou em ${r.igreja.feitos} perfil(is) que estavam sem.` : '')
          + (falhas ? ` ${falhas} recusado(s) pela regra — ver o console para os ids.` : '')
          + (r.progressoAdiadoPorFalhaNoPerfil ? ` ${r.progressoAdiadoPorFalhaNoPerfil} progresso(s) ficaram de fora porque o perfil do dono falhou.` : ''),
      });
      if (falhas) console.warn('Backfill de turmas — recusados:', [...r.perfis.falhas, ...r.progresso.falhas, ...r.igreja.falhas]);
      setEnsaio(null);
    } catch (e: any) {
      alert(e?.message || 'Erro ao carimbar.');
    }
    setAndamento('');
    setOcupado(false);
  };

  const handleRealinhar = async (t: Turma) => {
    if (!ensaio || ensaio.turmaId !== t.id) return;
    const lista = ensaio.plano.progDesalinhados || [];
    if (!lista.length) return;
    if (!window.confirm(
      `Trazer ${lista.length} documento(s) de progresso para "${t.nome}"?\n\n` +
      'São semanas de alunos que JÁ são desta turma, mas que ficaram gravadas na turma anterior. ' +
      'Elas saem do ranking da turma antiga e passam a contar aqui.'
    )) return;
    setOcupado(true);
    try {
      const r = await adminRealinharProgresso(t.id, lista.map((p: any) => p.id),
        (f, tot) => setAndamento(`Progresso: ${f}/${tot}`));
      const ok = new Set(lista.map((p: any) => p.id).filter((id: string) => !r.falhas.some(f => f.id === id)));
      setProgressos(prev => (prev || []).map(p => ok.has(p.id) ? { ...p, turmaId: t.id } : p));
      setResultado({ turmaId: t.id, texto: `Realinhados ${r.feitos} documento(s) de progresso.` + (r.falhas.length ? ` ${r.falhas.length} recusado(s) — ver o console.` : '') });
      if (r.falhas.length) console.warn('Realinhar progresso — recusados:', r.falhas);
      setEnsaio(null);
    } catch (e: any) {
      alert(e?.message || 'Erro ao realinhar.');
    }
    setAndamento('');
    setOcupado(false);
  };

  const ensaioOuCarimboDe = (id: string) => ensaio?.turmaId === id || resultado?.turmaId === id || aberta === id;

  const copiar = (texto: string, msg = 'Código copiado!') =>
    navigator.clipboard.writeText(texto).then(() => alert(msg)).catch(() => {});

  const visiveis = verArquivadas ? turmas : turmas.filter(t => t.active);
  const arquivadas = turmas.filter(t => !t.active).length;

  const inputSt: React.CSSProperties = { width:'100%', padding:'8px', borderRadius:8, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:13 };
  const rotuloSt: React.CSSProperties = { fontSize:11, color:'var(--mut)', fontWeight:800, marginBottom:4 };
  const btnMini = (cor: string, bg: string): React.CSSProperties => ({ background:bg, color:cor, border:'none', borderRadius:6, padding:'6px 8px', fontSize:11, fontWeight:800, cursor:'pointer' });

  const seletorProfessores = (sel: string[], set: (v: string[]) => void) => (
    <div style={{display:'flex', flexWrap:'wrap', gap:6}}>
      {candidatos.length === 0 ? (
        <span style={{fontSize:12, color:'var(--mut)'}}>Ninguém marcado como professor ainda.</span>
      ) : candidatos.map(p => {
        const on = sel.includes(p.id);
        return (
          <button key={p.id} type="button"
            onClick={() => set(on ? sel.filter(x => x !== p.id) : [...sel, p.id])}
            style={{...btnMini(on ? 'var(--admin)' : 'var(--mut)', on ? 'rgba(124,79,224,.2)' : 'var(--row-bg)'), border: on ? '1px solid var(--admin)' : '1px solid transparent'}}>
            {on ? '✓ ' : ''}{p.nome || p.email}
          </button>
        );
      })}
    </div>
  );

  return (
    <div style={{background:'var(--panel-bg)', padding:12, borderRadius:12, marginBottom:24}}>
      {!formAberto ? (
        <button onClick={() => setFormAberto(true)} className="btn btn-gold" style={{fontSize:14, padding:'10px', marginBottom:12}}>
          ➕ Nova turma
        </button>
      ) : (
        <div style={{background:'var(--row-bg)', padding:10, borderRadius:10, marginBottom:12}}>
          <div style={{marginBottom:8}}>
            <div style={rotuloSt}>Nome da turma</div>
            <input value={fNome} onChange={e => setFNome(e.target.value)} maxLength={80} placeholder="Ex.: Adolescentes — Profa. Ana" style={inputSt} />
          </div>
          <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginBottom:8}}>
            <div>
              <div style={rotuloSt}>Igreja</div>
              <select value={fLocation} onChange={e => setFLocation(e.target.value)} style={inputSt}>
                <option value="">Selecione...</option>
                {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                <option value="__nova__">➕ Nova igreja...</option>
              </select>
            </div>
            <div>
              <div style={rotuloSt}>Trilha</div>
              <select value={fTrack} onChange={e => setFTrack(e.target.value as Track)} style={inputSt}>
                {TRACKS.map(t => <option key={t} value={t}>{TRACK_LABELS[t]}</option>)}
              </select>
            </div>
          </div>
          {fLocation === '__nova__' && (
            <div style={{marginBottom:8}}>
              <div style={rotuloSt}>Nome da nova igreja</div>
              <input value={novaIgreja} onChange={e => setNovaIgreja(e.target.value)} maxLength={60} placeholder="Ex.: Central de Campinas" style={inputSt} />
            </div>
          )}
          <div style={{marginBottom:10}}>
            <div style={rotuloSt}>Professores</div>
            {seletorProfessores(fProfessores, setFProfessores)}
          </div>
          <div style={{display:'flex', gap:8}}>
            <button onClick={handleCriar} disabled={salvando} className={`btn btn-gold ${salvando ? 'btn-dis' : ''}`} style={{fontSize:13, padding:'9px'}}>
              {salvando ? 'Criando...' : 'Criar turma'}
            </button>
            <button onClick={() => { setFormAberto(false); limparForm(); }} style={{...btnMini('var(--mut)', 'var(--row-bg-strong)'), padding:'9px 14px', fontSize:13}}>Cancelar</button>
          </div>
        </div>
      )}

      {distribuicao.length > 0 && (
        <div style={{background:'var(--row-bg)', padding:'8px 10px', borderRadius:8, marginBottom:12}}>
          <div style={{fontSize:11, fontWeight:800, color:'var(--mut)', marginBottom:4}}>Quem ainda está sem turma, por igreja e trilha</div>
          {distribuicao.map(g => (
            <div key={`${g.locationId}|${g.track}`} style={{fontSize:12, color:'var(--txt2)'}}>
              🏛️ {g.locationId ? locName(g.locationId) : <em style={{color:'var(--mut)'}}>sem igreja</em>} · {TRACK_LABELS[g.track as Track] || g.track} — <strong>{g.n}</strong>
            </div>
          ))}
          <div style={{fontSize:11, color:'var(--mut)', marginTop:5, lineHeight:1.5}}>
            Uma turma por linha desta lista cobre todo mundo. Depois de criar, use o ensaio dentro da turma.
          </div>
        </div>
      )}

      {carregando ? <div style={{color:'var(--mut)', fontSize:13}}>Carregando turmas...</div>
       : erro ? <div style={{color:'var(--danger)', fontSize:13}}>{erro}</div>
       : turmas.length === 0 ? (
        <div style={{color:'var(--mut)', fontSize:13, textAlign:'center', padding:'8px 0', lineHeight:1.5}}>
          Nenhuma turma ainda.<br/>
          Crie a turma que a escola já usa hoje — os {semTurma} aluno(s) atuais entram nela no próximo passo.
        </div>
      ) : (
        <>
          <div style={{display:'flex', flexDirection:'column', gap:8}}>
            {visiveis.map(t => (
              <div key={t.id} style={{background:'var(--row-bg)', borderRadius:8, opacity: t.active ? 1 : 0.6}}>
                <div onClick={() => handleAbrir(t)} style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, padding:'8px 10px', cursor:'pointer'}}>
                  <div style={{minWidth:0}}>
                    <div style={{fontSize:14, fontWeight:800, color:'var(--txt2)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                      {t.nome} {!t.active && <span style={{fontSize:10, color:'var(--mut)', fontWeight:800}}>ARQUIVADA</span>}
                    </div>
                    <div style={{fontSize:11, color:'var(--mut)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                      🏛️ {locName(t.locationId)} · {TRACK_LABELS[t.track as Track] || t.track}
                    </div>
                    <div style={{fontSize:11, color:'var(--mut)'}}>
                      👥 {alunosPorTurma[t.id] || 0} aluno(s) · 🎓 {t.professores?.length ? t.professores.map(nomeDe).join(', ') : 'sem professor'}
                    </div>
                  </div>
                  <span style={{fontSize:12, color:'var(--mut)', flexShrink:0}}>{aberta === t.id ? '▲' : '▼'}</span>
                </div>

                {aberta === t.id && (
                  <div style={{padding:'0 10px 10px'}}>
                    {editando === t.id ? (
                      <EdicaoTurma t={t} locations={locations} tracks={TRACKS} inputSt={inputSt} rotuloSt={rotuloSt}
                        seletorProfessores={seletorProfessores} ocupado={ocupado}
                        onCancelar={() => setEditando(null)}
                        onSalvar={patch => handleSalvarEdicao(t, patch)} />
                    ) : (
                      <div style={{display:'flex', flexWrap:'wrap', gap:6, marginBottom:10}}>
                        <button onClick={() => setEditando(t.id)} style={btnMini('var(--teal)', 'rgba(30,158,134,.2)')}>✏️ Editar</button>
                        <button onClick={() => handleGerarConvite(t)} disabled={ocupado} style={btnMini('#F7C600', 'rgba(247,198,0,.15)')}>🎟️ Gerar convite de aluno</button>
                        {(t.track === 'adult' || t.track === 'youngAdult') && (
                          <button onClick={() => handleGerarConvite(t, true)} disabled={ocupado} title="Quem entrar com este código escolhe Jovens ou Adultos no cadastro e disputa o ranking desta turma"
                            style={btnMini('var(--mut)', 'var(--row-bg-strong)')}>🎟️ Convite turma mista (Jovens + Adultos)</button>
                        )}
                        <button onClick={() => handleGerarConviteProf(t)} disabled={ocupado} style={btnMini('var(--admin)', 'rgba(124,79,224,.2)')}>🎓 Convite de professor</button>
                        <button onClick={() => setMoverPara(moverPara === t.id ? null : t.id)} disabled={ocupado} style={btnMini('var(--success)', 'rgba(79,184,92,.2)')}>👤 Inserir ou mover aluno</button>
                        <button onClick={() => handleEnsaio(t)} disabled={ocupado} style={btnMini('var(--admin)', 'rgba(124,79,224,.2)')}>🧪 Ensaio do carimbo</button>
                        <button onClick={() => handleArquivar(t)} disabled={ocupado} style={btnMini(t.active ? 'var(--danger)' : 'var(--success)', t.active ? 'rgba(227,28,61,.15)' : 'rgba(79,184,92,.2)')}>
                          {t.active ? '📦 Arquivar' : '↩️ Reativar'}
                        </button>
                      </div>
                    )}

                    {/* Backfill da Fase 2: matricular nesta turma quem já está
                        no app sem turma nenhuma. Ensaio primeiro, sempre — o
                        carimbo só aparece depois de os números estarem à vista. */}
                    {andamento && ensaioOuCarimboDe(t.id) && (
                      <div style={{fontSize:12, color:'var(--mut)', marginBottom:8}}>{andamento}</div>
                    )}
                    {resultado?.turmaId === t.id && (
                      <div style={{fontSize:12, color:'var(--success)', background:'rgba(79,184,92,.12)', padding:'8px 10px', borderRadius:8, marginBottom:10, lineHeight:1.5}}>
                        ✅ {resultado.texto}
                      </div>
                    )}
                    {moverPara === t.id && editando !== t.id && (
                      <MoverAluno
                        turma={t}
                        turmas={turmas}
                        users={users}
                        locName={locName}
                        onFechar={() => setMoverPara(null)}
                        onMovido={(id, patch, progIds) => {
                          onUsuarioMovido(id, patch);
                          const movidos = new Set(progIds);
                          setProgressos(prev => prev && prev.map(p => movidos.has(p.id) ? { ...p, turmaId: patch.turmaId } : p));
                          setEnsaio(null);
                        }}
                      />
                    )}
                    {ensaio?.turmaId === t.id && (
                      <div style={{background:'var(--row-bg-strong)', padding:10, borderRadius:8, marginBottom:10}}>
                        <div style={{fontSize:12, fontWeight:800, color:'var(--txt2)', marginBottom:6}}>Ensaio — nada foi escrito</div>
                        <div style={{fontSize:12, color:'var(--txt2)', lineHeight:1.6}}>
                          Entram nesta turma: <strong style={{color:'var(--gold)'}}>{ensaio.plano.contagem.elegiveis} aluno(s)</strong>
                          {' '}e <strong style={{color:'var(--gold)'}}>{ensaio.plano.progElegiveis.length} documento(s)</strong> de progresso.
                        </div>
                        <div style={{fontSize:11, color:'var(--mut)', marginTop:6, lineHeight:1.6}}>
                          Ficam de fora: {ensaio.plano.contagem.outraTrilha} de outra trilha · {ensaio.plano.contagem.outraIgreja} de outra igreja
                          {' '}· {ensaio.plano.contagem.emOutraTurma} já em outra turma · {ensaio.plano.contagem.jaNestaTurma} já nesta
                          {' '}· {ensaio.plano.contagem.convidados} convidado(s) do Ao Vivo
                          {ensaio.plano.progContagem.outraTrilha > 0 && ` · ${ensaio.plano.progContagem.outraTrilha} progresso(s) de outra trilha`}
                        </div>
                        {(ensaio.plano.igrejaFaltando?.length > 0 || ensaio.plano.igrejaDivergente > 0) && (
                          <div style={{fontSize:11, color:'var(--txt2)', marginTop:8, lineHeight:1.6}}>
                            {ensaio.plano.igrejaFaltando.length > 0 && (
                              <>🏛️ <strong>{ensaio.plano.igrejaFaltando.length}</strong> perfil(is) desta turma estão <strong>sem igreja</strong> e vão receber a da turma: {ensaio.plano.igrejaFaltando.slice(0, 6).map((u: any) => u.nome).join(', ')}{ensaio.plano.igrejaFaltando.length > 6 ? '…' : ''}<br/></>
                            )}
                            {ensaio.plano.igrejaDivergente > 0 && (
                              <>⚠️ {ensaio.plano.igrejaDivergente} perfil(is) apontam para uma igreja <strong>diferente</strong> da turma. Não são tocados — é conflito de dado, e sobrescrever esconderia o problema.</>
                            )}
                          </div>
                        )}
                        {ensaio.plano.contagem.semIgreja > 0 && (
                          <label style={{display:'flex', alignItems:'center', gap:6, fontSize:11, color:'var(--mut)', marginTop:8, cursor:'pointer'}}>
                            <input type="checkbox" checked={incluirSemIgreja} onChange={e => { setIncluirSemIgreja(e.target.checked); handleEnsaio(t, e.target.checked); }} />
                            incluir {ensaio.plano.contagem.semIgreja} aluno(s) sem igreja nenhuma
                          </label>
                        )}
                        {ensaio.plano.elegiveis.length > 0 && (
                          <div style={{fontSize:11, color:'var(--mut)', marginTop:8}}>
                            Ex.: {ensaio.plano.elegiveis.slice(0, 6).map((e: any) => e.nome).join(', ')}{ensaio.plano.elegiveis.length > 6 ? '…' : ''}
                          </div>
                        )}
                        {ensaio.plano.donosDoProgresso?.length > 0 && (
                          <div style={{fontSize:11, color:'var(--mut)', marginTop:6, lineHeight:1.5}}>
                            Progresso a acertar de: {ensaio.plano.donosDoProgresso.slice(0, 12).join(', ')}{ensaio.plano.donosDoProgresso.length > 12 ? '…' : ''}
                          </div>
                        )}
                        {ensaio.plano.progDesalinhados?.length > 0 && (
                          <div style={{fontSize:11, color:'var(--txt2)', marginTop:8, lineHeight:1.6, background:'rgba(247,198,0,.1)', padding:'6px 8px', borderRadius:6}}>
                            🔁 <strong>{ensaio.plano.progDesalinhados.length}</strong> semana(s) de alunos desta turma ainda estão gravadas na turma anterior — por isso não aparecem no ranking daqui.
                            <button onClick={() => handleRealinhar(t)} disabled={ocupado} style={{...btnMini('#F7C600', 'rgba(247,198,0,.18)'), display:'block', marginTop:6}}>🔁 Trazer para esta turma</button>
                          </div>
                        )}
                        <div style={{display:'flex', gap:6, marginTop:10}}>
                          <button onClick={() => handleCarimbar(t)} disabled={ocupado || (!ensaio.plano.contagem.elegiveis && !ensaio.plano.progElegiveis.length && !ensaio.plano.igrejaFaltando.length)}
                            className={`btn btn-gold ${ocupado ? 'btn-dis' : ''}`} style={{fontSize:13, padding:'8px'}}>
                            {ocupado ? 'Carimbando...' : '✅ Aplicar o carimbo'}
                          </button>
                          <button onClick={() => setEnsaio(null)} style={{...btnMini('var(--mut)', 'var(--row-bg)'), padding:'8px 14px', fontSize:13}}>Fechar</button>
                        </div>
                      </div>
                    )}

                    {/* O id é o que o backfill (netlify/functions/backfill-turmas.mts)
                        pede para carimbar turmaId nos dados atuais. Sem ele à
                        mão, só o console do Firebase responderia. */}
                    <div style={{display:'flex', alignItems:'center', gap:6, marginBottom:8}}>
                      <span style={{fontSize:10, color:'var(--mut)', fontWeight:800}}>id</span>
                      <code style={{fontSize:11, color:'var(--txt2)', fontFamily:'ui-monospace,Menlo,monospace', background:'var(--row-bg-strong)', padding:'2px 6px', borderRadius:4, overflow:'hidden', textOverflow:'ellipsis'}}>{t.id}</code>
                      <button onClick={() => copiar(t.id, 'Id da turma copiado.')} style={btnMini('var(--mut)', 'var(--row-bg-strong)')}>Copiar</button>
                    </div>

                    <div style={{fontSize:11, color:'var(--mut)', fontWeight:800, marginBottom:4}}>Convites desta turma</div>
                    {!codigos[t.id] ? <div style={{fontSize:12, color:'var(--mut)'}}>Carregando...</div>
                     : codigos[t.id].length === 0 ? <div style={{fontSize:12, color:'var(--mut)'}}>Nenhum convite ainda.</div>
                     : (
                      <div style={{display:'flex', flexDirection:'column', gap:6}}>
                        {codigos[t.id].map(c => (
                          <div key={c.id} style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, padding:'6px 8px', background:'var(--row-bg-strong)', borderRadius:6, opacity: c.active ? 1 : 0.55}}>
                            <span style={{fontFamily:'monospace', fontWeight:900, fontSize:14, color:'var(--gold)', letterSpacing:1}}>
                              {c.code} <span style={{fontSize:10, color:'var(--mut)', letterSpacing:0}}>{ehCodigoDeTurmaMista(c.code) ? 'Jovens + Adultos' : TRACK_LABELS[c.track as Track] || c.track}</span> {!c.active && <span style={{fontSize:10, color:'var(--danger)', letterSpacing:0}}>REVOGADO</span>}
                            </span>
                            <div style={{display:'flex', gap:6, flexShrink:0}}>
                              <button onClick={() => copiar(c.code)} style={btnMini('var(--teal)', 'rgba(30,158,134,.2)')}>Copiar</button>
                              {c.active && <button onClick={() => compartilharLink(t, c.code)} style={btnMini('#F7C600', 'rgba(247,198,0,.15)')}>🔗 Link</button>}
                              <button onClick={() => handleToggleCodigo(t.id, c.code, c.active)} style={btnMini(c.active ? '#F7C600' : 'var(--success)', c.active ? 'rgba(247,198,0,.15)' : 'rgba(79,184,92,.2)')}>
                                {c.active ? 'Revogar' : 'Reativar'}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {(convitesProf[t.id]?.length ?? 0) > 0 && (
                      <>
                        <div style={{fontSize:11, color:'var(--mut)', fontWeight:800, margin:'10px 0 4px'}}>Convites de professor</div>
                        <div style={{display:'flex', flexDirection:'column', gap:6}}>
                          {convitesProf[t.id].map(c => {
                            const vencido = c.expiresAt?.toMillis ? c.expiresAt.toMillis() < Date.now() : false;
                            const usado = !!c.usedBy;
                            return (
                              <div key={c.id} style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, padding:'6px 8px', background:'var(--row-bg-strong)', borderRadius:6, opacity: (c.active && !vencido) ? 1 : 0.55}}>
                                <div style={{minWidth:0}}>
                                  <span style={{fontFamily:'monospace', fontWeight:900, fontSize:14, color:'var(--admin)', letterSpacing:1}}>{c.code}</span>
                                  <div style={{fontSize:10, color:'var(--mut)'}}>
                                    {usado ? `usado por ${nomeDe(c.usedBy)}` : vencido ? 'vencido' : !c.active ? 'revogado' : 'aguardando resgate'}
                                  </div>
                                </div>
                                <div style={{display:'flex', gap:6, flexShrink:0}}>
                                  <button onClick={() => copiar(c.code, 'Convite copiado. Mande por mensagem direta.')} style={btnMini('var(--teal)', 'rgba(30,158,134,.2)')}>Copiar</button>
                                  {!usado && (
                                    <button onClick={() => handleToggleConviteProf(t.id, c.code, c.active)} style={btnMini(c.active ? '#F7C600' : 'var(--success)', c.active ? 'rgba(247,198,0,.15)' : 'rgba(79,184,92,.2)')}>
                                      {c.active ? 'Revogar' : 'Reativar'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {arquivadas > 0 && (
            <button onClick={() => setVerArquivadas(v => !v)} style={{...btnMini('var(--mut)', 'transparent'), marginTop:8, padding:0}}>
              {verArquivadas ? 'ocultar arquivadas' : `ver ${arquivadas} arquivada(s)`}
            </button>
          )}
          {semTurma > 0 && (
            <div style={{fontSize:11, color:'var(--mut)', marginTop:10, lineHeight:1.5}}>
              {semTurma} aluno(s) ainda sem turma. Eles continuam funcionando normalmente — o app trata "sem turma" como a turma padrão até o carimbo em massa acontecer.
            </div>
          )}
        </>
      )}
    </div>
  );
};

// Inserir ou mover UM aluno para a turma aberta. Busca por nome/e-mail na
// lista que o Admin já tem, lê só o progresso daquela pessoa e mostra o que
// vai mudar ANTES de escrever: turma de origem, igreja, trilha e quantas
// semanas acompanham.
const MoverAluno = ({ turma, turmas, users, locName, onFechar, onMovido }: {
  turma: Turma;
  turmas: Turma[];
  users: any[];
  locName: (id: string) => string;
  onFechar: () => void;
  onMovido: (id: string, patch: { turmaId: string; locationId?: string; track?: string }, progIds: string[]) => void;
}) => {
  const [busca, setBusca] = useState('');
  const [alvo, setAlvo] = useState<any>(null);
  const [progsAlvo, setProgsAlvo] = useState<any[] | null>(null);
  // Turma mista: o aluno entra no ranking desta turma sem trocar de lição.
  const [manterTrilha, setManterTrilha] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [feito, setFeito] = useState('');
  const plano = useMemo(() => !alvo || !progsAlvo ? null : planejarMovimentacao({
    usuario: { id: alvo.id, nome: alvo.nome, turmaId: alvo.turmaId, track: alvo.track, locationId: alvo.locationId },
    progressos: progsAlvo.map((p: any) => ({ id: p.id, userId: p.userId, turmaId: p.turmaId, track: p.track })),
    turma: { id: turma.id, nome: turma.nome, locationId: turma.locationId, track: turma.track },
    manterTrilha,
  }), [alvo, progsAlvo, turma, manterTrilha]);
  const trilhaDiferente = !!alvo && (alvo.track || 'teen') !== (turma.track || 'teen');

  const norm = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const nomeTurma = (id?: string | null) => (id && turmas.find(x => x.id === id)?.nome) || (id ? 'turma desconhecida' : 'sem turma');
  const trilha = (tr?: string) => TRACK_LABELS[((tr || 'teen') as Track)] || tr;

  const resultados = useMemo(() => {
    const q = norm(busca.trim());
    if (q.length < 2) return [];
    return users
      .filter(u => !u.isGuest && (norm(u.nome).includes(q) || norm(u.email).includes(q)))
      .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR'))
      .slice(0, 8);
  }, [busca, users]);

  const escolher = async (u: any) => {
    setAlvo(u); setProgsAlvo(null); setFeito(''); setManterTrilha(false); setOcupado(true);
    try {
      setProgsAlvo(await getProgressoDoUsuario(u.id));
    } catch (e: any) {
      alert(e?.message || 'Não foi possível ler o progresso desse aluno.');
      setAlvo(null);
    }
    setOcupado(false);
  };

  const confirmar = async () => {
    if (!alvo || !plano) return;
    setOcupado(true);
    try {
      const r = await adminMoverParaTurma(alvo.id, plano.perfil, plano.progresso);
      const ok = plano.progresso.filter(id => !r.progresso.falhas.some(f => f.id === id));
      onMovido(alvo.id, plano.perfil, ok);
      setFeito(`${alvo.nome} agora é de "${turma.nome}". ${r.progresso.feitos} semana(s) de progresso vieram junto.`
        + (r.progresso.falhas.length ? ` ${r.progresso.falhas.length} recusada(s) — ver o console.` : '')
        + ' Se o app dele estiver aberto, o próximo quiz já grava na turma nova.');
      if (r.progresso.falhas.length) console.warn('Mover aluno — progresso recusado:', r.progresso.falhas);
      setAlvo(null); setProgsAlvo(null); setBusca('');
    } catch (e: any) {
      alert(e?.message || 'Erro ao mover o aluno. Nada foi alterado no progresso.');
    }
    setOcupado(false);
  };

  const caixa: React.CSSProperties = { background:'var(--row-bg-strong)', padding:10, borderRadius:8, marginBottom:10 };
  const inputSt: React.CSSProperties = { width:'100%', padding:'8px', borderRadius:8, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:13, boxSizing:'border-box' };

  return (
    <div style={caixa}>
      <div style={{fontSize:12, fontWeight:800, color:'var(--txt2)', marginBottom:6}}>👤 Inserir ou mover aluno para "{turma.nome}"</div>
      {feito && <div style={{fontSize:12, color:'var(--success)', background:'rgba(79,184,92,.12)', padding:'8px 10px', borderRadius:8, marginBottom:8, lineHeight:1.5}}>✅ {feito}</div>}

      {!alvo && (
        <>
          <input autoFocus value={busca} onChange={e => setBusca(e.target.value)} placeholder="Nome ou e-mail do aluno" style={inputSt} />
          {busca.trim().length >= 2 && resultados.length === 0 && (
            <div style={{fontSize:12, color:'var(--mut)', marginTop:6}}>Ninguém encontrado.</div>
          )}
          <div style={{display:'flex', flexDirection:'column', gap:4, marginTop:6}}>
            {resultados.map(u => (
              <button key={u.id} onClick={() => escolher(u)} disabled={ocupado}
                style={{textAlign:'left', background:'var(--row-bg)', border:'1px solid var(--input-border)', borderRadius:8, padding:'6px 8px', cursor:'pointer', color:'var(--txt)'}}>
                <div style={{fontSize:13, fontWeight:800}}>{u.avatar} {u.nome || u.email}</div>
                <div style={{fontSize:11, color:'var(--mut)'}}>
                  {u.turmaId === turma.id ? '✔ já é desta turma' : `🏫 ${nomeTurma(u.turmaId)}`} · {trilha(u.track)}
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      {alvo && !plano && <div style={{fontSize:12, color:'var(--mut)'}}>Lendo o progresso de {alvo.nome}...</div>}

      {alvo && plano && (
        <div style={{fontSize:12, color:'var(--txt2)', lineHeight:1.6}}>
          <div style={{fontWeight:800, marginBottom:4}}>{alvo.avatar} {alvo.nome}</div>
          <div>🏫 {plano.jaEstava ? <>já é de <strong>{turma.nome}</strong></> : <>{nomeTurma(plano.deTurma)} → <strong style={{color:'var(--gold)'}}>{turma.nome}</strong></>}</div>
          {trilhaDiferente && (
            <label style={{display:'flex', alignItems:'center', gap:6, margin:'4px 0', cursor:'pointer'}}>
              <input type="checkbox" checked={manterTrilha} onChange={e => setManterTrilha(e.target.checked)} disabled={ocupado} />
              <span>Manter a trilha dele ({trilha(alvo.track)}) — turma mista</span>
            </label>
          )}
          {plano.mudaIgreja && <div>🏛️ Igreja: {locName(alvo.locationId) } → <strong>{locName(turma.locationId)}</strong></div>}
          {plano.mudaTrilha && <div>📚 Trilha: {trilha(alvo.track)} → <strong>{trilha(turma.track)}</strong> <span style={{color:'var(--mut)'}}>(a lição dele passa a ser a da turma)</span></div>}
          <div>📈 {plano.progresso.length} semana(s) de progresso vêm para esta turma{plano.outraTrilha ? ` · ${plano.outraTrilha} de outra trilha ficam onde estão` : ''}</div>
          {plano.nadaAFazer && <div style={{color:'var(--mut)', marginTop:4}}>Está tudo certo com esse aluno: nada a mudar.</div>}
          <div style={{display:'flex', gap:6, marginTop:10}}>
            {!plano.nadaAFazer && (
              <button onClick={confirmar} disabled={ocupado} className={`btn btn-gold ${ocupado ? 'btn-dis' : ''}`} style={{fontSize:13, padding:'8px'}}>
                {ocupado ? 'Gravando...' : plano.jaEstava ? '✅ Acertar progresso' : plano.deTurma ? '✅ Mover para esta turma' : '✅ Inserir nesta turma'}
              </button>
            )}
            <button onClick={() => { setAlvo(null); setProgsAlvo(null); }} disabled={ocupado}
              style={{background:'var(--row-bg)', color:'var(--mut)', border:'none', borderRadius:6, padding:'8px 14px', fontSize:13, fontWeight:800, cursor:'pointer'}}>Voltar</button>
          </div>
        </div>
      )}

      {!alvo && (
        <button onClick={onFechar} style={{background:'transparent', color:'var(--mut)', border:'none', fontSize:11, fontWeight:800, cursor:'pointer', marginTop:8, padding:0}}>fechar</button>
      )}
    </div>
  );
};

// Formulário de edição em componente próprio: assim os campos nascem do valor
// atual da turma toda vez que abre, sem precisar sincronizar estado do pai.
const EdicaoTurma = ({ t, locations, tracks, inputSt, rotuloSt, seletorProfessores, ocupado, onCancelar, onSalvar }: any) => {
  const [nome, setNome] = useState(t.nome);
  const [locationId, setLocationId] = useState(t.locationId);
  const [track, setTrack] = useState<Track>(t.track);
  const [professores, setProfessores] = useState<string[]>(t.professores || []);

  return (
    <div style={{background:'var(--row-bg-strong)', padding:10, borderRadius:8, marginBottom:10}}>
      <div style={{marginBottom:8}}>
        <div style={rotuloSt}>Nome</div>
        <input value={nome} onChange={e => setNome(e.target.value)} maxLength={80} style={inputSt} />
      </div>
      <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginBottom:8}}>
        <div>
          <div style={rotuloSt}>Igreja</div>
          <select value={locationId} onChange={e => setLocationId(e.target.value)} style={inputSt}>
            {locations.map((l: any) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>
        <div>
          <div style={rotuloSt}>Trilha</div>
          <select value={track} onChange={e => setTrack(e.target.value as Track)} style={inputSt}>
            {tracks.map((tr: Track) => <option key={tr} value={tr}>{TRACK_LABELS[tr]}</option>)}
          </select>
        </div>
      </div>
      <div style={{marginBottom:10}}>
        <div style={rotuloSt}>Professores</div>
        {seletorProfessores(professores, setProfessores)}
        {/* Esta lista deixou de ser enfeite na Fase 6: é ela que diz quem
            CONDUZ a turma (painel, sorteio, mural). A mesma pessoa pode estar
            em várias — é assim que um professor acompanha duas turmas sem
            trocar de turma no próprio perfil. */}
        <div style={{fontSize:11, color:'var(--mut)', marginTop:6, lineHeight:1.5}}>
          Quem está aqui conduz esta turma: vê o painel, o mural e o sorteio dela.
          A mesma pessoa pode conduzir mais de uma turma.
        </div>
      </div>
      <div style={{display:'flex', gap:8}}>
        <button onClick={() => onSalvar({ nome, locationId, track, professores })} disabled={ocupado} className={`btn btn-gold ${ocupado ? 'btn-dis' : ''}`} style={{fontSize:13, padding:'8px'}}>
          {ocupado ? 'Salvando...' : 'Salvar'}
        </button>
        <button onClick={onCancelar} style={{background:'var(--row-bg)', color:'var(--mut)', border:'none', borderRadius:6, padding:'8px 14px', fontSize:13, fontWeight:800, cursor:'pointer'}}>Cancelar</button>
      </div>
    </div>
  );
};

const InviteCodesPanel = ({ jogador, locations }: { jogador: any; locations: { id: string; name: string }[] }) => {
  const isAdmin = !!jogador?.isAdmin;
  const [teacherLocationId, setTeacherLocationId] = useState<string | null>(null);
  const [loadingAssign, setLoadingAssign] = useState(!isAdmin);
  const [codes, setCodes] = useState<any[]>([]);
  const [loadingCodes, setLoadingCodes] = useState(true);
  const [selLocation, setSelLocation] = useState('');
  const [selTrack, setSelTrack] = useState<Track>('teen');
  const [gerando, setGerando] = useState(false);

  const locName = (id: string) => locations.find(l => l.id === id)?.name || id;

  // Professor: descobre o local atribuído (só pode gerar para ele)
  useEffect(() => {
    if (isAdmin) return;
    getTeacherAssignment(jogador.id)
      .then(a => { setTeacherLocationId(a?.locationId || null); if (a?.locationId) setSelLocation(a.locationId); })
      .catch(() => {})
      .finally(() => setLoadingAssign(false));
  }, [isAdmin, jogador.id]);

  const carregarCodes = () => {
    setLoadingCodes(true);
    // Admin vê todos; professor filtra pelo próprio local
    getInviteCodes(isAdmin ? undefined : (teacherLocationId || '__none__'))
      .then(setCodes)
      .catch(() => {})
      .finally(() => setLoadingCodes(false));
  };
  useEffect(() => {
    if (isAdmin || teacherLocationId !== null) carregarCodes();
    else if (!loadingAssign) setLoadingCodes(false);
  }, [isAdmin, teacherLocationId, loadingAssign]);

  const handleGerar = async () => {
    const loc = isAdmin ? selLocation : teacherLocationId;
    if (!loc) return alert(isAdmin ? 'Selecione um local.' : 'Você ainda não tem um local atribuído. Peça ao administrador.');
    setGerando(true);
    try {
      await generateInviteCode(loc, selTrack, jogador.id);
      carregarCodes();
    } catch (e: any) {
      alert(e?.message || 'Erro ao gerar código.');
    }
    setGerando(false);
  };

  const handleToggle = async (code: string, active: boolean) => {
    try {
      await setInviteCodeActive(code, !active);
      setCodes(prev => prev.map(c => c.id === code ? { ...c, active: !active } : c));
    } catch (e) { alert('Erro ao atualizar o código.'); }
  };

  const handleDelete = async (code: string) => {
    if (!window.confirm(`Excluir o código ${code}? Quem já entrou continua no local; o código só deixa de existir.`)) return;
    try {
      await deleteInviteCode(code);
      setCodes(prev => prev.filter(c => c.id !== code));
    } catch (e) { alert('Erro ao excluir o código.'); }
  };

  const copiar = (code: string) => navigator.clipboard.writeText(code).then(() => alert('Código copiado!')).catch(() => {});

  if (!isAdmin && loadingAssign) {
    return <div style={{background:'var(--panel-bg)', padding:12, borderRadius:12, marginBottom:24, color:'var(--mut)', fontSize:14}}>Carregando...</div>;
  }
  if (!isAdmin && !teacherLocationId) {
    return (
      <div style={{background:'var(--panel-bg)', padding:14, borderRadius:12, marginBottom:24, fontSize:13, color:'var(--mut)'}}>
        Você ainda não está atribuído a um local de estudo. Peça ao administrador para atribuir seu local antes de gerar códigos de convite.
      </div>
    );
  }

  return (
    <div style={{background:'var(--panel-bg)', padding:12, borderRadius:12, marginBottom:24}}>
      <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginBottom:10}}>
        <div>
          <div style={{fontSize:11, color:'var(--mut)', fontWeight:800, marginBottom:4}}>Local</div>
          {isAdmin ? (
            <select value={selLocation} onChange={e => setSelLocation(e.target.value)} style={{width:'100%', padding:'8px', borderRadius:8, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:13}}>
              <option value="">Selecione...</option>
              {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          ) : (
            <div style={{padding:'8px', borderRadius:8, background:'var(--row-bg)', color:'var(--txt2)', fontSize:13, fontWeight:700}}>{locName(teacherLocationId!)}</div>
          )}
        </div>
        <div>
          <div style={{fontSize:11, color:'var(--mut)', fontWeight:800, marginBottom:4}}>Trilha</div>
          <select value={selTrack} onChange={e => setSelTrack(e.target.value as Track)} style={{width:'100%', padding:'8px', borderRadius:8, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:13}}>
            <option value="teen">Adolescente</option>
            <option value="youngAdult">Jovem</option>
            <option value="adult">Adultos</option>
          </select>
        </div>
      </div>
      <button onClick={handleGerar} disabled={gerando} className={`btn btn-gold ${gerando ? 'btn-dis' : ''}`} style={{fontSize:14, padding:'10px', marginBottom:14}}>
        {gerando ? 'Gerando...' : '➕ Gerar código de convite'}
      </button>

      {loadingCodes ? <div style={{color:'var(--mut)', fontSize:13}}>Carregando códigos...</div> : codes.length === 0 ? (
        <div style={{color:'var(--mut)', fontSize:13, textAlign:'center', padding:'8px 0'}}>Nenhum código gerado ainda.</div>
      ) : (
        <div style={{display:'flex', flexDirection:'column', gap:8, maxHeight:280, overflowY:'auto'}}>
          {codes.map(c => (
            <div key={c.id} style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, padding:'8px 10px', background:'var(--row-bg)', borderRadius:8, opacity: c.active ? 1 : 0.55}}>
              <div style={{minWidth:0}}>
                <div style={{display:'flex', alignItems:'center', gap:8}}>
                  <span style={{fontFamily:'monospace', fontWeight:900, fontSize:15, color:'var(--gold)', letterSpacing:1}}>{c.code}</span>
                  {!c.active && <span style={{fontSize:10, color:'var(--danger)', fontWeight:800}}>REVOGADO</span>}
                </div>
                <div style={{fontSize:11, color:'var(--mut)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                  {locName(c.locationId)} · {TRACK_LABELS[(c.track as Track)] || c.track}
                </div>
              </div>
              <div style={{display:'flex', gap:6, flexShrink:0}}>
                <button onClick={() => copiar(c.code)} title="Copiar" style={{background:'rgba(30,158,134,.2)', color:'var(--teal)', border:'none', borderRadius:6, padding:'6px 8px', fontSize:11, fontWeight:800, cursor:'pointer'}}>Copiar</button>
                <button onClick={() => handleToggle(c.code, c.active)} style={{background: c.active ? 'rgba(247,198,0,.15)' : 'rgba(79,184,92,.2)', color: c.active ? '#F7C600' : 'var(--success)', border:'none', borderRadius:6, padding:'6px 8px', fontSize:11, fontWeight:800, cursor:'pointer'}}>
                  {c.active ? 'Revogar' : 'Reativar'}
                </button>
                <button onClick={() => handleDelete(c.code)} style={{background:'rgba(227,28,61,.15)', color:'var(--danger)', border:'none', borderRadius:6, padding:'6px 8px', fontSize:11, fontWeight:800, cursor:'pointer'}}>🗑️</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ===== AUDITORIA DE PONTUAÇÃO (admin) ===== */
// Responde três perguntas que antes só o console do Firestore respondia:
// de onde veio o XP de um aluno (semana a semana e dia a dia), como tirar um
// ponto lançado errado, e como deixar alguém refazer um dia sem levar a
// punição de data — os 75% de quem faz fora da semana (ver getRecencyMult).
//
// Leitura: UMA consulta por aluno auditado. A coleção progress já é pública
// para o ranking, então auditar não acrescenta permissão nenhuma; só as
// correções é que exigem admin (a regra confere, não esta tela).
// `somenteLeitura` existe para o painel do professor: auditar é leitura de
// progress, que é público — mas CORRIGIR é ato de admin, e a regra recusa.
// Mostrar botões que voltariam "permissão negada" seria pior que não mostrar.
const AuditoriaPontuacao = ({ users, somenteLeitura = false }: { users: any[]; somenteLeitura?: boolean }) => {
  const [busca, setBusca] = useState('');
  const [alvo, setAlvo] = useState<any>(null);
  const [linhas, setLinhas] = useState<any[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [semanaAberta, setSemanaAberta] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');

  // Mesclar conta duplicada: o mesmo aluno logou com dois e-mails e ficou com
  // progresso partido em dois uids. `alvo` (acima) é sempre a conta PRINCIPAL
  // aqui — a que fica.
  const [mesclarAberto, setMesclarAberto] = useState(false);
  const [mesclarBusca, setMesclarBusca] = useState('');
  const [mesclarAlvo, setMesclarAlvo] = useState<any>(null);
  const [mesclarLinhas, setMesclarLinhas] = useState<any[] | null>(null);
  const [mesclarOcupado, setMesclarOcupado] = useState(false);

  const encontrados = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (t.length < 2) return [];
    return users
      .filter(u => (u.nome || '').toLowerCase().includes(t) || (u.email || '').toLowerCase().includes(t))
      .slice(0, 8);
  }, [busca, users]);

  const carregar = async (u: any) => {
    setAlvo(u); setBusca(''); setCarregando(true); setLinhas(null); setAviso('');
    setMesclarAberto(false); setMesclarBusca(''); setMesclarAlvo(null); setMesclarLinhas(null);
    try {
      const docs = await getProgressoDoUsuario(u.id);
      // Mais recente primeiro: a semana que o professor quer conferir é quase
      // sempre a de agora. `week` é '2026-W26', então ordem alfabética serve.
      docs.sort((a: any, b: any) => String(b.week).localeCompare(String(a.week)));
      setLinhas(docs);
    } catch {
      setAviso('Não foi possível ler o progresso deste aluno.');
    }
    setCarregando(false);
  };

  // Metadados da lição para dar nome e data a cada dia. Se a trilha do aluno
  // não estiver carregada neste aparelho, cai para "Dia N" em vez de sumir.
  const licaoDe = (semana: string, track?: string) => {
    try { return (getTrackLessonsComHistorico((track as any) || 'teen') as any[]).find(l => l.semana === semana) || null; }
    catch { return null; }
  };

  const executar = async (rotulo: string, fn: () => Promise<'completo' | 'parcial'>) => {
    if (ocupado || !window.confirm(rotulo)) return;
    setOcupado(true); setAviso('');
    try {
      const r = await fn();
      if (r === 'parcial') {
        setAviso('Correção gravada, MAS as regras publicadas ainda não aceitam os campos novos: '
          + 'o aparelho do aluno pode desfazer isso no próximo login. Publique o firestore.rules.');
      }
      if (alvo) await carregar(alvo);
    } catch {
      setAviso('A gravação foi recusada. Isso acontece enquanto o firestore.rules novo não estiver publicado.');
    }
    setOcupado(false);
  };

  const totalXp = (linhas || []).reduce((t, l: any) => t + (Number(l.xp) || 0), 0);
  const totalDias = (linhas || []).reduce((t, l: any) => t + ((l.done || []).length), 0);

  const mesclarEncontrados = useMemo(() => {
    const t = mesclarBusca.trim().toLowerCase();
    if (t.length < 2 || !alvo) return [];
    return users
      .filter(u => u.id !== alvo.id && ((u.nome || '').toLowerCase().includes(t) || (u.email || '').toLowerCase().includes(t)))
      .slice(0, 8);
  }, [mesclarBusca, users, alvo]);

  const carregarMesclarAlvo = async (u: any) => {
    setMesclarAlvo(u); setMesclarBusca(''); setMesclarLinhas(null);
    try {
      const docs = await getProgressoDoUsuario(u.id);
      docs.sort((a: any, b: any) => String(b.week).localeCompare(String(a.week)));
      setMesclarLinhas(docs);
    } catch {
      setAviso('Não foi possível ler o progresso desta conta.');
    }
  };

  // Ensaio da mescla: por semana, mostra se a principal já tem dado ali (vai
  // se somar dia a dia) ou se é semana nova (só existe na secundária).
  const planoMescla = useMemo(() => {
    if (!mesclarLinhas || !linhas) return null;
    const chavePrincipal = new Set(linhas.map((l: any) => `${l.track || 'teen'}|${l.week}`));
    return mesclarLinhas.map((l: any) => ({
      week: l.week, track: l.track, dias: (l.done || []).length, xp: l.xp || 0,
      colide: chavePrincipal.has(`${l.track || 'teen'}|${l.week}`),
    })).sort((a, b) => String(b.week).localeCompare(String(a.week)));
  }, [mesclarLinhas, linhas]);

  const handleMesclar = async () => {
    if (mesclarOcupado || !mesclarAlvo || !alvo || !planoMescla) return;
    const semanas = planoMescla.length;
    if (!window.confirm(
      `Mesclar "${mesclarAlvo.nome}" (${mesclarAlvo.email}) dentro de "${alvo.nome}"?\n\n` +
      `${semanas} semana(s) de progresso são somadas na conta de ${alvo.nome} (sem duplicar dia — as que colidem são unidas dia a dia). ` +
      `Em seguida a conta "${mesclarAlvo.email}" é BLOQUEADA (não excluída) para não confundir mais ninguém.\n\n` +
      'Isto escreve nos dados reais.'
    )) return;
    setMesclarOcupado(true); setAviso('');
    try {
      await adminMesclarContas(mesclarAlvo.id, alvo.id);
      await blockUser(mesclarAlvo.id, true);
      setMesclarAberto(false); setMesclarBusca(''); setMesclarAlvo(null); setMesclarLinhas(null);
      await carregar(alvo);
    } catch (e: any) {
      console.error('Mesclagem de contas recusada:', e);
      setAviso(`Mesclagem recusada: ${e?.message || e?.code || 'erro desconhecido'}`);
    }
    setMesclarOcupado(false);
  };

  return (
    <div style={{ background: 'var(--panel-bg)', padding: 12, borderRadius: 12, marginBottom: 24 }}>
      {!alvo ? (
        <>
          <input
            className="inp"
            style={{ fontSize: 14, padding: 11 }}
            placeholder="Nome ou e-mail do aluno"
            value={busca}
            onChange={e => setBusca(e.target.value)}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
            {encontrados.map(u => (
              <div
                key={u.id}
                onClick={() => carregar(u)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', background: 'var(--row-bg)', borderRadius: 10, cursor: 'pointer' }}
              >
                <span style={{ fontSize: 20 }}>{(u.avatar || '').length > 10 ? '🙂' : (u.avatar || '🙂')}</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--txt2)' }}>{u.nome}</div>
                  <div style={{ fontSize: 11, color: 'var(--mut)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.email}</div>
                </div>
              </div>
            ))}
            {busca.trim().length >= 2 && encontrados.length === 0 && (
              <div style={{ fontSize: 12.5, color: 'var(--mut)', padding: '6px 2px' }}>Ninguém com esse nome.</div>
            )}
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--txt)' }}>{alvo.nome}</div>
              <div className="num" style={{ fontSize: 11.5, color: 'var(--mut)' }}>
                {totalXp} XP · {totalDias} dia{totalDias !== 1 ? 's' : ''} · {(linhas || []).length} semana{(linhas || []).length !== 1 ? 's' : ''}
              </div>
            </div>
            <button
              onClick={() => { setAlvo(null); setLinhas(null); setSemanaAberta(null); setAviso(''); }}
              style={{ background: 'none', border: '1.5px solid var(--b3)', color: 'var(--mut)', borderRadius: 8, padding: '6px 10px', fontSize: 11.5, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}
            >← Trocar aluno</button>
          </div>

          {aviso && (
            <div style={{ padding: '9px 11px', borderRadius: 10, border: '1.5px solid var(--gold)', background: 'rgba(247,198,0,.1)', color: 'var(--gold)', fontSize: 12, lineHeight: 1.45, marginBottom: 10 }}>
              ⚠️ {aviso}
            </div>
          )}

          {/* Conta duplicada (mesmo aluno com dois e-mails): funde o progresso
              da secundária aqui dentro e bloqueia a secundária. Só o admin
              (nunca a tela só-leitura do professor) mexe nisso. */}
          {!somenteLeitura && (
            <div style={{ marginBottom: 10 }}>
              {!mesclarAberto ? (
                <button
                  onClick={() => setMesclarAberto(true)}
                  style={{ background: 'none', border: '1.5px dashed var(--b3)', color: 'var(--mut)', borderRadius: 8, padding: '7px 10px', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}
                >🔗 Mesclar outra conta duplicada nesta</button>
              ) : (
                <div style={{ background: 'var(--row-bg-strong)', padding: 10, borderRadius: 10 }}>
                  {!mesclarAlvo ? (
                    <>
                      <div style={{ fontSize: 11.5, color: 'var(--mut)', marginBottom: 6 }}>
                        Nome ou e-mail da conta que vai ENTRAR em {alvo.nome} (e depois ser bloqueada):
                      </div>
                      <input
                        className="inp"
                        style={{ fontSize: 13, padding: 9 }}
                        placeholder="Nome ou e-mail da conta duplicada"
                        value={mesclarBusca}
                        onChange={e => setMesclarBusca(e.target.value)}
                      />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                        {mesclarEncontrados.map(u => (
                          <div key={u.id} onClick={() => carregarMesclarAlvo(u)}
                            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 9px', background: 'var(--row-bg)', borderRadius: 8, cursor: 'pointer' }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--txt2)' }}>{u.nome}</div>
                              <div style={{ fontSize: 11, color: 'var(--mut)' }}>{u.email}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                      <button onClick={() => setMesclarAberto(false)} style={{ background: 'none', border: 'none', color: 'var(--mut)', fontSize: 11, marginTop: 6, cursor: 'pointer' }}>Cancelar</button>
                    </>
                  ) : !planoMescla ? (
                    <div style={{ fontSize: 12, color: 'var(--mut)' }}>Carregando progresso de {mesclarAlvo.nome}...</div>
                  ) : (
                    <>
                      <div style={{ fontSize: 12, color: 'var(--txt2)', lineHeight: 1.6, marginBottom: 8 }}>
                        <strong>{mesclarAlvo.nome}</strong> ({mesclarAlvo.email}) tem <strong>{planoMescla.length}</strong> semana(s).
                        {' '}{planoMescla.filter(p => p.colide).length} colide(m) com semana que {alvo.nome} já tem — são unidas dia a dia, sem duplicar.
                      </div>
                      {planoMescla.length > 0 && (
                        <div style={{ fontSize: 11, color: 'var(--mut)', marginBottom: 8 }}>
                          {planoMescla.slice(0, 8).map(p => `${p.week} (${p.dias}d${p.colide ? ', une' : ', nova'})`).join(' · ')}
                          {planoMescla.length > 8 ? '…' : ''}
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          disabled={mesclarOcupado}
                          onClick={handleMesclar}
                          className={`btn btn-gold ${mesclarOcupado ? 'btn-dis' : ''}`}
                          style={{ fontSize: 12.5, padding: '8px' }}
                        >{mesclarOcupado ? 'Mesclando...' : '✅ Mesclar e bloquear esta conta'}</button>
                        <button onClick={() => { setMesclarAlvo(null); setMesclarLinhas(null); }} style={{ background: 'none', border: '1.5px solid var(--b3)', color: 'var(--mut)', borderRadius: 8, padding: '8px 12px', fontSize: 12, cursor: 'pointer' }}>Voltar</button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {carregando ? <div style={{ color: 'var(--mut)', fontSize: 13 }}>Carregando...</div>
           : !linhas?.length ? <div style={{ color: 'var(--mut)', fontSize: 13, textAlign: 'center', padding: '8px 0' }}>Este aluno ainda não pontuou em nenhuma semana.</div>
           : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {linhas.map((linha: any) => {
                const licaoSem = licaoDe(linha.week, linha.track);
                const aberta = semanaAberta === linha.id;
                const done: number[] = linha.done || [];
                const liberados: number[] = linha.liberados || [];
                // Os dias mostrados vêm da lição quando ela é conhecida; senão,
                // do próprio histórico — auditoria não pode depender de a
                // trilha do aluno estar carregada neste aparelho.
                const dias: any[] = licaoSem?.dias?.length
                  ? licaoSem.dias
                  : Object.keys(linha.history || {}).map(k => ({ id: Number(k), titulo: `Dia ${k}` }));
                return (
                  <div key={linha.id} style={{ background: 'var(--row-bg)', borderRadius: 10, overflow: 'hidden' }}>
                    <div
                      onClick={() => setSemanaAberta(aberta ? null : linha.id)}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 11px', cursor: 'pointer' }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--txt2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {licaoSem?.titulo || linha.week}
                        </div>
                        <div className="num" style={{ fontSize: 11, color: 'var(--mut)', marginTop: 2 }}>
                          {linha.week}{linha.track && linha.track !== 'teen' ? ` · ${linha.track}` : ''} · {done.length} dia{done.length !== 1 ? 's' : ''}
                          {liberados.length ? ` · ${liberados.length} liberado${liberados.length !== 1 ? 's' : ''}` : ''}
                          {linha.zeradoEm ? ' · corrigido' : ''}
                        </div>
                      </div>
                      <div className="num" style={{ fontSize: 15, fontWeight: 900, color: 'var(--gold)' }}>{linha.xp || 0}</div>
                      <span style={{ fontSize: 11, color: 'var(--mut)' }}>{aberta ? '▲' : '▼'}</span>
                    </div>

                    {aberta && (
                      <div style={{ padding: '0 11px 11px' }}>
                        {dias.map((d: any) => {
                          const h = (linha.history || {})[d.id] || (linha.history || {})[String(d.id)];
                          const feito = done.includes(d.id);
                          const liberado = liberados.includes(d.id);
                          return (
                            <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0', borderTop: '1px solid var(--b1)' }}>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 12, lineHeight: 1.35, color: feito ? 'var(--txt2)' : 'var(--mut)' }}>
                                  {feito ? '✅' : '⬜'} {d.titulo || `Dia ${d.id}`}
                                  {liberado && <span style={{ color: 'var(--teal)', fontWeight: 800 }}> · liberado</span>}
                                </div>
                                <div className="num" style={{ fontSize: 10.5, color: 'var(--mut)', marginTop: 1 }}>
                                  {d.data ? `${d.data} · ` : ''}
                                  {h ? `${h.xp || 0} XP${typeof h.acertos === 'number' ? ` · ${h.acertos} acertos` : ''}${h.reiniciado ? ' · reiniciou o quiz' : ''}` : 'sem registro'}
                                </div>
                              </div>
                              {feito && !somenteLeitura && (
                                <button
                                  disabled={ocupado}
                                  onClick={() => executar(
                                    `Zerar "${d.titulo || `Dia ${d.id}`}" de ${alvo.nome}?\n\nO XP desse dia sai do ranking e o dia volta a valer ponto se ele refizer — com a punição de data normal.`,
                                    () => adminZerarDia(linha.id, linha, d.id, false)
                                  )}
                                  style={{ background: 'rgba(227,28,61,.15)', color: 'var(--danger)', border: 'none', borderRadius: 6, padding: '5px 8px', fontSize: 10.5, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}
                                >Zerar</button>
                              )}
                              {!somenteLeitura && <button
                                disabled={ocupado}
                                onClick={() => executar(
                                  feito
                                    ? `Liberar "${d.titulo || `Dia ${d.id}`}" para ${alvo.nome} refazer?\n\nO XP desse dia é zerado e, ao refazer, ele vale 100% — sem o desconto de quem faz fora da data.`
                                    : `Liberar "${d.titulo || `Dia ${d.id}`}" para ${alvo.nome} sem punição de data?\n\nAo fazer, vale 100%.`,
                                  () => adminZerarDia(linha.id, linha, d.id, true)
                                )}
                                style={{ background: 'rgba(30,158,134,.15)', color: 'var(--teal)', border: 'none', borderRadius: 6, padding: '5px 8px', fontSize: 10.5, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}
                              >{feito ? 'Refazer 100%' : 'Liberar 100%'}</button>}
                            </div>
                          );
                        })}
                        {!somenteLeitura && <button
                          disabled={ocupado}
                          onClick={() => executar(
                            `Zerar a SEMANA inteira de ${alvo.nome}?\n\n${licaoSem?.titulo || linha.week}\nTodos os ${done.length} dia(s) e ${linha.xp || 0} XP saem do ranking.`,
                            () => adminZerarSemana(linha.id)
                          )}
                          style={{ width: '100%', marginTop: 10, background: 'rgba(227,28,61,.12)', color: 'var(--danger)', border: '1.5px solid rgba(227,28,61,.35)', borderRadius: 8, padding: '8px', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}
                        >🗑️ Zerar a semana inteira</button>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

/* ===== DIAS EM ATRASO ===== */
// Quem fez lição fora da data, dia a dia, na temporada da lição atual. A regra
// é a de diasEmAtraso (relatorioTemporada.ts): data real quando existe,
// estimativa pelo XP quando não, e "sem dados" separado. Só leitura — para
// perdoar um dia, use "Refazer 100%" na Auditoria de pontuação.
//
// Carrega só no botão: é a mesma leitura da temporada inteira que o relatório
// e o sorteio fazem (~13 semanas de progresso).
const ROTULO_PROVA: Record<DiaAtrasado['prova'], string> = {
  data: 'data real', xp: 'estimado pelo XP', 'sem-dados': 'sem dados para provar',
};
const diaSemanaCurto = (iso: string) => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(iso + 'T00:00:00').getDay()] || '';

const DiasEmAtrasoPainel = ({ trimestre, trackFixo, turmaFixa }: { trimestre?: string; trackFixo?: Track; turmaFixa?: Turma }) => {
  const [track, setTrack] = useState<Track>(trackFixo || (turmaFixa?.track as Track) || 'teen');
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [turmaId, setTurmaId] = useState<string>(turmaFixa?.id || '');
  const [resultado, setResultado] = useState<{ alunos: AlunoComAtraso[]; licoes: any[] } | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);
  const [incluirSemDados, setIncluirSemDados] = useState(false);

  useEffect(() => {
    if (turmaFixa) return;
    getTurmas().then(setTurmas).catch(() => {});
  }, [turmaFixa]);

  // Resultado é de outro recorte: zera para não mostrar a turma errada.
  useEffect(() => { setResultado(null); setAberto(null); }, [track, turmaId, trimestre]);

  const buscar = async () => {
    if (!trimestre) { setErro('Sem lição atual para saber qual é a temporada.'); return; }
    setCarregando(true); setErro('');
    try {
      const licoes = (await loadTrackLessonsComHistorico(track))
        .filter((l: any) => !l.isAdminOnly && l.trimestre === trimestre);
      if (!licoes.length) throw new Error('Não achei as lições desta temporada nesta trilha.');
      const rows = await getSeasonProgress(licoes.map((l: any) => l.semana));
      const daTrilha = rows.filter((r: any) => (r.track || 'teen') === track && (!turmaId || r.turmaId === turmaId));
      setResultado({ alunos: diasEmAtraso(daTrilha as any, licoes), licoes });
    } catch (e: any) {
      setErro(e?.message || 'Não foi possível buscar os dias em atraso.');
    }
    setCarregando(false);
  };

  const filtrar = (a: AlunoComAtraso) => incluirSemDados ? a.atrasados : a.atrasados.filter(d => d.prova !== 'sem-dados');
  const lista = (resultado?.alunos || []).filter(a => filtrar(a).length > 0);
  const totalDias = lista.reduce((s, a) => s + filtrar(a).length, 0);
  const tituloDe = (week: string) => resultado?.licoes.find((l: any) => l.semana === week)?.titulo || week;

  const baixarCsv = () => {
    if (!resultado) return;
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const linhas = [['aluno', 'turma', 'semana', 'licao', 'dia', 'data_da_licao', 'estudado_em', 'dias_de_atraso', 'prova'].join(',')];
    for (const a of lista) for (const d of filtrar(a)) {
      const turmaNome = turmaFixa?.nome || turmas.find(t => t.id === a.turmaId)?.nome || '';
      linhas.push([a.nome, turmaNome, d.week, tituloDe(d.week), d.dia, d.data, d.estudadoEm || '', d.atrasoDias ?? '', ROTULO_PROVA[d.prova]].map(esc).join(','));
    }
    const blob = new Blob(['﻿' + linhas.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const el = document.createElement('a');
    el.href = url;
    el.download = `dias-em-atraso-${track}-${trimestre || ''}.csv`;
    el.click();
    URL.revokeObjectURL(url);
  };

  const sel: React.CSSProperties = { flex: 1, minWidth: 0, padding: 9, borderRadius: 8, fontSize: 13, background: 'var(--input-bg)', color: 'var(--txt)', border: '1px solid var(--input-border)' };

  return (
    <div style={{ background: 'var(--panel-bg)', padding: 12, borderRadius: 12, marginBottom: 24 }}>
      <div style={{ fontSize: 12, color: 'var(--mut)', marginBottom: 10, lineHeight: 1.5 }}>
        Dias feitos <strong>depois</strong> da data da lição, na temporada atual{trimestre ? ` (${trimestre})` : ''}. Dias liberados pelo admin não entram.
      </div>

      {!turmaFixa && (
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          <select value={track} onChange={e => { setTrack(e.target.value as Track); setTurmaId(''); }} style={sel} disabled={!!trackFixo}>
            {(Object.keys(TRACK_LABELS) as Track[]).map(t => <option key={t} value={t}>{TRACK_LABELS[t]}</option>)}
          </select>
          <select value={turmaId} onChange={e => setTurmaId(e.target.value)} style={sel}>
            <option value="">Todas as turmas</option>
            {turmas.filter(t => (t.track || 'teen') === track).map(t => <option key={t.id} value={t.id}>{t.nome}{t.active === false ? ' (arquivada)' : ''}</option>)}
          </select>
        </div>
      )}

      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--txt2)', marginBottom: 10, cursor: 'pointer' }}>
        <input type="checkbox" checked={incluirSemDados} onChange={e => setIncluirSemDados(e.target.checked)} />
        Incluir dias sem dados para provar (antes de 13/09/2026, sem acertos)
      </label>

      <button className={`btn btn-gold ${carregando ? 'btn-dis' : ''}`} disabled={carregando} onClick={buscar} style={{ width: '100%', marginBottom: 10 }}>
        {carregando ? 'Buscando...' : resultado ? '🔄 Buscar de novo' : '⏰ Buscar dias em atraso'}
      </button>

      {erro && <div style={{ fontSize: 12.5, color: 'var(--danger)', marginBottom: 8 }}>{erro}</div>}

      {resultado && (
        lista.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--mut)', textAlign: 'center', padding: '8px 0' }}>
            Ninguém com dia em atraso neste recorte. 🎉 ({resultado.alunos.length} aluno(s) com estudo na temporada)
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
              <div className="num" style={{ fontSize: 12, color: 'var(--txt2)' }}>
                <strong>{lista.length}</strong> de {resultado.alunos.length} aluno(s) · <strong>{totalDias}</strong> dia(s) em atraso
              </div>
              <button onClick={baixarCsv} style={{ background: 'none', border: '1.5px solid var(--b3)', color: 'var(--mut)', borderRadius: 8, padding: '5px 9px', fontSize: 11, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}>⬇️ CSV</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {lista.map(a => {
                const dias = filtrar(a);
                const ab = aberto === a.userId;
                return (
                  <div key={a.userId} style={{ background: 'var(--row-bg)', borderRadius: 10, overflow: 'hidden' }}>
                    <div onClick={() => setAberto(ab ? null : a.userId)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', cursor: 'pointer' }}>
                      <span style={{ fontSize: 18 }}>{(a.avatar || '').length > 10 ? '🙂' : (a.avatar || '🙂')}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--txt2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.nome}</div>
                        <div className="num" style={{ fontSize: 11, color: 'var(--mut)' }}>
                          {a.feitos} feito(s) · {a.noDia} no dia{!turmaFixa && !turmaId && a.turmaId ? ` · ${turmas.find(t => t.id === a.turmaId)?.nome || 'turma ?'}` : ''}
                        </div>
                      </div>
                      <span className="num" style={{ fontSize: 14, fontWeight: 900, color: 'var(--flame)' }}>{dias.length}</span>
                      <span style={{ fontSize: 11, color: 'var(--mut)' }}>{ab ? '▲' : '▼'}</span>
                    </div>
                    {ab && (
                      <div style={{ padding: '0 10px 10px' }}>
                        {dias.map(d => (
                          <div key={`${d.week}-${d.dia}`} style={{ padding: '6px 0', borderTop: '1px solid var(--b1)' }}>
                            <div style={{ fontSize: 12, color: 'var(--txt2)', lineHeight: 1.35 }}>
                              {tituloDe(d.week)} · Dia {d.dia} <span style={{ color: 'var(--mut)' }}>({diaSemanaCurto(d.data)} {dataCurta(d.data)})</span>
                            </div>
                            <div className="num" style={{ fontSize: 10.5, color: 'var(--mut)', marginTop: 1 }}>
                              {d.estudadoEm
                                ? `feito em ${dataCurta(d.estudadoEm)} · +${d.atrasoDias} dia${d.atrasoDias !== 1 ? 's' : ''}`
                                : ROTULO_PROVA[d.prova]}
                              {d.estudadoEm ? ` · ${ROTULO_PROVA[d.prova]}` : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )
      )}
    </div>
  );
};

/* ===== PAINEL DO PROFESSOR (Fase 3b) ===== */
// O professor com escopo de turma: vê a própria turma inteira e nada além
// dela. É o que permite a regra estreitar depois — hoje `isProfessor` enxerga
// todos os alunos do sistema, e o plano prevê fechar isso.
//
// Tudo aqui já pede os dados COM o filtro de turma. `allow list` do Firestore é
// tudo-ou-nada contra a consulta: no dia em que a regra exigir
// `turmaId == o meu`, uma tela que pedisse "todos os usuários" pararia de
// funcionar inteira. Escrita assim, ela atravessa a mudança sem perceber.
//
// Atrás de PROFESSOR_ESCOPO_TURMA, que começa em false.
// Aba "📊 Temporada" do painel do professor — mostra o resumo de
// src/relatorioTemporada.ts e deixa baixar o JSON cru. O JSON é o que
// docs/relatorio-temporada.md ensina a colar num prompt (Claude Code ou
// outro assistente) para montar o PPT de encerramento; a tela aqui é só uma
// prévia rápida, não substitui o roteiro completo do documento.
const RelatorioTemporadaAba = ({ relatorio, carregando, erro, onBaixar }: {
  relatorio: ResumoTemporada | null; carregando: boolean; erro: string; onBaixar: () => void;
}) => {
  if (erro) return <div style={{background:'var(--panel-bg)', padding:16, borderRadius:12, color:'var(--mut)', fontSize:13}}>{erro}</div>;
  if (carregando || !relatorio) return <div style={{background:'var(--panel-bg)', padding:16, borderRadius:12, color:'var(--mut)', fontSize:13}}>Montando o relatório da temporada...</div>;

  const linha = (rotulo: string, valor: string | number) => (
    <div style={{display:'flex', justifyContent:'space-between', padding:'6px 0', borderBottom:'1px solid var(--input-border)', fontSize:13}}>
      <span style={{color:'var(--mut)'}}>{rotulo}</span>
      <span style={{fontWeight:800, color:'var(--txt2)'}}>{valor}</span>
    </div>
  );

  return (
    <div style={{background:'var(--panel-bg)', padding:12, borderRadius:12, marginBottom:20}}>
      <div style={{fontSize:12, color:'var(--mut)', marginBottom:10, lineHeight:1.5}}>
        Resumo de <strong>{relatorio.trimestre}</strong>, {relatorio.totais.alunos} aluno(s). Baixe o JSON e
        siga o manual em <code>docs/relatorio-temporada.md</code> para transformar em apresentação de encerramento.
      </div>

      {linha('Dias estudados (turma toda)', relatorio.totais.dias)}
      {linha('XP conquistado', relatorio.totais.xp)}
      {linha('Semanas completas', relatorio.totais.semanasCompletas)}
      {linha('No Clube da Temporada (tudo, mesmo atrasado)', relatorio.clubeDaTemporada.length)}

      {relatorio.ofensivaReal[0] && (
        <div style={{marginTop:14}}>
          <div style={{fontSize:11, color:'var(--gold)', fontWeight:900, textTransform:'uppercase', letterSpacing:'.06em'}}>Maior ofensiva real</div>
          {relatorio.ofensivaReal.slice(0, 3).map(o => (
            <div key={o.userId} style={{fontSize:13, color:'var(--txt2)', padding:'4px 0'}}>{o.nome}: <strong>{o.dias} dias seguidos</strong></div>
          ))}
        </div>
      )}

      {relatorio.melhorSemana[0] && (
        <div style={{marginTop:14}}>
          <div style={{fontSize:11, color:'var(--gold)', fontWeight:900, textTransform:'uppercase', letterSpacing:'.06em'}}>Melhor semana</div>
          <div style={{fontSize:13, color:'var(--txt2)', padding:'4px 0'}}>
            {relatorio.melhorSemana[0].week} — {relatorio.melhorSemana[0].estudosNoDia} estudos no dia certo, {relatorio.melhorSemana[0].alunos} alunos
          </div>
        </div>
      )}

      {relatorio.liderancaPeloExemplo[0] && (
        <div style={{marginTop:14}}>
          <div style={{fontSize:11, color:'var(--gold)', fontWeight:900, textTransform:'uppercase', letterSpacing:'.06em'}}>Liderança pelo exemplo</div>
          {relatorio.liderancaPeloExemplo.slice(0, 3).map(l => (
            <div key={l.nome} style={{fontSize:13, color:'var(--txt2)', padding:'4px 0'}}>{l.nome}: <strong>{l.dias} dias</strong></div>
          ))}
        </div>
      )}

      <button className="btn btn-gold" onClick={onBaixar} style={{width:'100%', marginTop:16}}>⬇️ Baixar relatório (.json)</button>
    </div>
  );
};

const PainelProfessor = ({ jogador, licao, onBack, onModoAoVivo, onSorteador, onApresentacao, onTelao }: any) => {
  // A turma do painel é a que ele está CONDUZINDO (Fase 6), não mais a do
  // perfil dele: um professor pode conduzir mais de uma, e pode conduzir uma
  // de que não faz parte.
  const conducao = useTurmaAtiva(jogador);
  const [alunos, setAlunos] = useState<any[]>([]);
  const [ranking, setRanking] = useState<any[] | null>(null);
  const [streaks, setStreaks] = useState<Record<string, any>>({});
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [aba, setAba] = useState<'alunos' | 'ranking' | 'auditoria' | 'atraso' | 'relatorio'>('alunos');
  const [relatorio, setRelatorio] = useState<ResumoTemporada | null>(null);
  const [carregandoRelatorio, setCarregandoRelatorio] = useState(false);
  const [erroRelatorio, setErroRelatorio] = useState('');

  const turmaId = conducao.turmaId;
  // Vem da lista que o hook já leu — nada de um getTurma() por turma aberta.
  const turma = conducao.turma;

  useEffect(() => {
    if (conducao.carregando) return;
    if (!turmaId) { setCarregando(false); return; }
    let vivo = true;
    setCarregando(true);
    setErro('');
    // Trocou de turma: o ranking em tela é o da anterior. Zerar aqui é o que
    // impede a aba Ranking de mostrar a turma errada com o nome da nova.
    setRanking(null);
    setRelatorio(null);
    setAlunos([]);
    getUsersDaTurma(turmaId)
      .then(us => { if (vivo) setAlunos(us); })
      .catch(e => { if (vivo) setErro(e?.message || 'Não foi possível carregar a turma.'); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [turmaId, conducao.carregando]);

  // As ofensivas saem das lições da trilha DA TURMA, não da trilha em que o
  // professor está: ele pode ter alternado para acompanhar outra (o app deixa).
  // Por isso este efeito espera a turma chegar.
  useEffect(() => {
    if (!turma?.track) return;
    let vivo = true;
    getAllUsersStreaks(getTrackLessonsComHistorico(turma.track)).then(s => { if (vivo) setStreaks(s || {}); }).catch(() => {});
    return () => { vivo = false; };
  }, [turma?.track]);

  // Ranking da semana filtrado para a turma. Reusa a consulta por semana que o
  // app já faz (barata e sem índice novo) e recorta pelos alunos da turma; o
  // recorte no servidor, com índice composto, é a Fase 4.
  // Ranking da semana recortado no SERVIDOR pela turma (índice turmaId+week da
  // Fase 4). O filtro por aluno continua depois de propósito: quando a consulta
  // recortada não está disponível, getWeeklyRankingDaTurma degrada para a
  // semana inteira — e sem este segundo passo o painel mostraria a escola toda.
  useEffect(() => {
    if (aba !== 'ranking' || ranking || !licao?.semana || alunos.length === 0) return;
    const daTurma = new Set(alunos.map(a => a.id));
    getWeeklyRankingDaTurma(licao.semana, turmaId)
      .then(rows => setRanking((rows || []).filter((r: any) => daTurma.has(r.userId || r.id))))
      .catch(() => setRanking([]));
  }, [aba, ranking, licao?.semana, alunos, turmaId]);

  // Relatório da temporada (regras em src/relatorioTemporada.ts e no manual
  // docs/relatorio-temporada.md). Só carrega quando a aba é aberta — é ~13x
  // mais leitura que o ranking da semana, então nada disso roda de graça.
  //
  // As semanas da temporada saem do MESMO jeito que o Sorteador já usa: as
  // lições da trilha da turma cujo `trimestre` bate com a lição atual (ver
  // useSorteador). getSeasonProgress busca por semana, sem filtro de turma —
  // por isso pega de brinde o progresso da liderança em OUTRAS trilhas (ex.:
  // um admin que também estuda na trilha adulto), que a liderancaPeloExemplo
  // usa; o recorte por turma/trilha para os alunos é feito aqui, no cliente.
  useEffect(() => {
    if (aba !== 'relatorio' || relatorio || carregandoRelatorio) return;
    if (!turma?.track || !licao?.trimestre || alunos.length === 0) return;
    let vivo = true;
    setCarregandoRelatorio(true);
    setErroRelatorio('');
    (async () => {
      try {
        const licoes = (await loadTrackLessonsComHistorico(turma.track)).filter((l: any) => !l.isAdminOnly && l.trimestre === licao.trimestre);
        if (!licoes.length) throw new Error('Não achei as lições desta temporada.');
        const semanas = licoes.map((l: any) => l.semana);
        const rows = await getSeasonProgress(semanas);
        const linhasDaTurma = rows.filter((r: any) => r.turmaId === turmaId && (r.track || 'teen') === turma.track);
        const conduzem = new Set(turma.professores || []);
        const linhasLideranca = rows.filter((r: any) => r.isAdmin || conduzem.has(r.userId));
        const criadoEmPorAluno: Record<string, string> = {};
        for (const a of alunos) if (a.criadoEm) criadoEmPorAluno[a.id] = String(a.criadoEm).slice(0, 10);
        const resumo = montarResumoTemporada({
          linhasDaTurma, linhasLiderancaTodasTrilhas: linhasLideranca, licoes, criadoEmPorAluno,
          turmaNome: turma.nome, trimestre: licao.trimestre,
        });
        if (vivo) setRelatorio(resumo);
      } catch (e: any) {
        if (vivo) setErroRelatorio(e?.message || 'Não foi possível montar o relatório.');
      } finally {
        if (vivo) setCarregandoRelatorio(false);
      }
    })();
    return () => { vivo = false; };
  }, [aba, relatorio, carregandoRelatorio, turma, licao?.trimestre, alunos, turmaId]);

  const baixarRelatorio = () => {
    if (!relatorio) return;
    const blob = new Blob([JSON.stringify(relatorio, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-temporada-${(turma?.nome || 'turma').replace(/\s+/g, '-').toLowerCase()}-${licao?.trimestre || ''}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (carregando || conducao.carregando) {
    return <div className="scr"><div className="hdr"><button className="btn-back" onClick={onBack}>← Voltar</button><h2>🎓 Minha Turma</h2></div><div style={{padding:20, color:'var(--mut)'}}>Carregando...</div></div>;
  }

  if (!turmaId || !turma) {
    return (
      <div className="scr">
        <div className="hdr"><button className="btn-back" onClick={onBack}>← Voltar</button><h2>🎓 Minha Turma</h2></div>
        <div style={{padding:20}}>
          <div style={{background:'var(--panel-bg)', padding:16, borderRadius:14, fontSize:14, color:'var(--txt2)', lineHeight:1.6}}>
            {erro ? erro : 'Você ainda não conduz nenhuma turma.'}
            <div style={{fontSize:12, color:'var(--mut)', marginTop:8}}>
              Peça à liderança um <strong>convite de professor</strong> (o código começa com PROF-) e resgate no Perfil, ou peça para um admin te colocar na lista de professores da turma.
            </div>
          </div>
        </div>
      </div>
    );
  }

  const abas: { k: typeof aba; label: string }[] = [
    { k: 'alunos', label: `Alunos (${alunos.length})` },
    { k: 'ranking', label: 'Ranking' },
    { k: 'auditoria', label: 'Auditoria' },
    { k: 'atraso', label: '⏰ Atrasos' },
    { k: 'relatorio', label: '📊 Temporada' },
  ];

  return (
    <div className="scr" style={{paddingBottom:100}}>
      <div className="hdr">
        <button className="btn-back" onClick={onBack}>← Voltar</button>
        <h2>🎓 Minha Turma</h2>
      </div>

      <div className="sec" style={{paddingTop:12}}>
        {conducao.turmas.length > 1 ? (
          <SeletorTurmaAtiva
            turmas={conducao.turmas}
            turmaId={turmaId}
            onEscolher={conducao.escolher}
            nota={`${alunos.length} pessoa(s) nesta turma. Trocar de turma aqui não mexe no seu perfil nem no seu estudo.`}
          />
        ) : (
          <div style={{background:'var(--panel-bg)', padding:'12px 14px', borderRadius:14, marginBottom:14}}>
            <div style={{fontSize:16, fontWeight:900, color:'var(--txt2)'}}>{turma.nome}</div>
            <div style={{fontSize:12, color:'var(--mut)', marginTop:2}}>
              {TRACK_LABELS[turma.track as Track] || turma.track} · {alunos.length} pessoa(s)
            </div>
          </div>
        )}

        {/* Atalhos para os manuais estáticos (public/manuais/*.pdf, gerados por
            scripts/gerar-manuais-pdf.mjs a partir de docs/*.md) — sem dado de
            aluno, então servem para qualquer professor de qualquer turma. */}
        <div style={{display:'flex', gap:8, marginBottom:14, fontSize:12}}>
          <a href="/manuais/relatorio-temporada.pdf" target="_blank" rel="noopener noreferrer" download
            style={{flex:1, textAlign:'center', padding:'8px 6px', borderRadius:10, border:'1px solid var(--input-border)', background:'var(--input-bg)', color:'var(--txt2)', textDecoration:'none', fontWeight:700}}>
            📄 Manual de dados (PDF)
          </a>
          <a href="/manuais/manual-apresentacao-encerramento.pdf" target="_blank" rel="noopener noreferrer" download
            style={{flex:1, textAlign:'center', padding:'8px 6px', borderRadius:10, border:'1px solid var(--input-border)', background:'var(--input-bg)', color:'var(--txt2)', textDecoration:'none', fontWeight:700}}>
            🎤 Manual de apresentação (PDF)
          </a>
        </div>

        <div style={{display:'flex', gap:6, marginBottom:14}}>
          {abas.map(a => (
            <button key={a.k} onClick={() => setAba(a.k)}
              style={{flex:1, padding:'9px 6px', borderRadius:10, fontSize:12, fontWeight:800, cursor:'pointer',
                border: aba === a.k ? '2px solid var(--gold)' : '1px solid var(--input-border)',
                background: aba === a.k ? 'rgba(247,198,0,.12)' : 'var(--input-bg)', color:'var(--txt)'}}>
              {a.label}
            </button>
          ))}
        </div>

        {aba === 'alunos' && (
          <div style={{background:'var(--panel-bg)', padding:12, borderRadius:12, marginBottom:20}}>
            {alunos.length === 0 ? (
              <div style={{color:'var(--mut)', fontSize:13, textAlign:'center', padding:'8px 0'}}>Nenhum aluno nesta turma ainda.</div>
            ) : (
              <div style={{display:'flex', flexDirection:'column', gap:8}}>
                {alunos.map(u => (
                  <div key={u.id} style={{display:'flex', alignItems:'center', gap:10, padding:'8px 10px', background:'var(--row-bg)', borderRadius:8}}>
                    <div style={{fontSize:20, width:28, height:28, borderRadius:'50%', overflow:'hidden', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0}}>
                      {u.avatar?.length > 10 ? <img src={u.avatar} style={{width:'100%', height:'100%', objectFit:'cover'}} alt=""/> : <span>{u.avatar}</span>}
                    </div>
                    <div style={{minWidth:0, flex:1}}>
                      <div style={{fontSize:14, fontWeight:800, color:'var(--txt2)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                        {u.nome}
                        {u.isProfessor && <span style={{color:'var(--admin)', fontSize:11, marginLeft:4}}>🎓</span>}
                        {streaks[u.id]?.streak > 0 && <span style={{color:'var(--flame)', fontSize:12, marginLeft:6}}>🔥 {streaks[u.id].streak}</span>}
                      </div>
                      <div style={{fontSize:11, color:'var(--mut)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{u.email}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {aba === 'ranking' && (
          <div style={{background:'var(--panel-bg)', padding:12, borderRadius:12, marginBottom:20}}>
            {!ranking ? <div style={{color:'var(--mut)', fontSize:13}}>Carregando o ranking da semana...</div>
             : ranking.length === 0 ? <div style={{color:'var(--mut)', fontSize:13, textAlign:'center', padding:'8px 0'}}>Ninguém pontuou nesta semana ainda.</div>
             : (
              <div style={{display:'flex', flexDirection:'column', gap:6}}>
                {ranking.map((r: any, i: number) => (
                  <div key={r.userId || r.id} style={{display:'flex', alignItems:'center', gap:10, padding:'8px 10px', background:'var(--row-bg)', borderRadius:8}}>
                    <span style={{fontSize:13, fontWeight:900, color:'var(--gold)', width:24, textAlign:'center'}}>{i + 1}</span>
                    <span style={{fontSize:18}}>{r.avatar?.length > 10 ? '🦁' : r.avatar}</span>
                    <span style={{flex:1, fontSize:13, fontWeight:700, color:'var(--txt2)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{r.nome}</span>
                    <span className="num" style={{fontSize:13, fontWeight:900, color:'var(--txt)'}}>{r.xp} XP</span>
                  </div>
                ))}
              </div>
            )}
            <div style={{fontSize:11, color:'var(--mut)', marginTop:8}}>Semana {licao?.semana} · só a sua turma</div>
          </div>
        )}

        {aba === 'auditoria' && (
          <>
            <div style={{fontSize:12, color:'var(--mut)', marginBottom:8, lineHeight:1.5}}>
              De onde veio o XP de cada aluno, semana a semana e dia a dia. <strong>Corrigir pontuação é ato de admin</strong> — peça a um administrador se encontrar algo errado.
            </div>
            <AuditoriaPontuacao users={alunos} somenteLeitura />
          </>
        )}

        {aba === 'atraso' && (
          <DiasEmAtrasoPainel key={turmaId} trimestre={licao?.trimestre} turmaFixa={turma} />
        )}

        {aba === 'relatorio' && (
          <RelatorioTemporadaAba
            relatorio={relatorio}
            carregando={carregandoRelatorio}
            erro={erroRelatorio}
            onBaixar={baixarRelatorio}
          />
        )}

        <div style={{display:'flex', gap:8, marginTop:6}}>
          <button className="btn btn-gold" onClick={onModoAoVivo} style={{flex:1}}>🎮 MODO AO VIVO</button>
          {onSorteador && <button className="btn btn-ghost" onClick={onSorteador} style={{flex:1}}>🎰 SORTEIO</button>}
          {onApresentacao && <button className="btn btn-ghost" onClick={onApresentacao} style={{flex:1}}>🎬 APRESENTAÇÃO</button>}
        </div>
        {onTelao && <button className="btn btn-gold" onClick={onTelao} style={{marginTop:8}}>📺 TELÃO: RANKING, CAMPEÕES E SORTEIO</button>}
      </div>
    </div>
  );
};

export const Admin = ({ licao, jogador, onBack, onModoAoVivo, onSorteador, onApresentacao, onTelao }: any) => {
  // Professor com escopo de turma não vê o painel do sistema: vê o dele.
  // Admin continua vendo tudo, inclusive quando também é professor.
  if (PROFESSOR_ESCOPO_TURMA && jogador?.isProfessor && !jogador?.isAdmin) {
    return <PainelProfessor jogador={jogador} licao={licao} onBack={onBack} onModoAoVivo={onModoAoVivo} onSorteador={onSorteador} onApresentacao={onApresentacao} onTelao={onTelao} />;
  }

  // O Muse gerencia usuários como o super admin que o criou.
  const isSuperAdmin = jogador?.email?.toLowerCase() === SUPER_ADMIN_EMAIL || ehContaMuse(jogador?.email);
  const [users, setUsers] = useState<any[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [buscaUsuario, setBuscaUsuario] = useState('');
  // Filtros da lista de usuários: igreja e lição (trilha). É a tela de
  // correção — achar quem caiu na lição errada sem rolar a escola inteira.
  const [filtroIgreja, setFiltroIgreja] = useState('');
  const [filtroLicao, setFiltroLicao] = useState<'' | Track>('');
  const [turmasAdm, setTurmasAdm] = useState<Turma[]>([]);
  // Rede de segurança para a ordem errada de publicação: se as regras já
  // estreitaram (Fase 3b) e a flag ainda está desligada, getAllUsers volta
  // permission-denied e o professor ficaria olhando um painel quebrado. Neste
  // caso o painel da turma dele assume — que é o destino de qualquer forma.
  const [semAcessoGlobal, setSemAcessoGlobal] = useState(false);

  // Locais de estudo + atribuição de professor por local
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([]);
  const [teacherAssignments, setTeacherAssignments] = useState<Record<string, { locationId: string }>>({});
  const [showTurmas, setShowTurmas] = useState(false);

  useEffect(() => {
    let unmounted = false;
    const loadUsers = async () => {
      try {
        const usrs = await getAllUsers();
        if (!unmounted) {
           setUsers(usrs);
           setLoadingUsers(false);
        }
      } catch (e: any) {
        if (unmounted) return;
        setLoadingUsers(false);
        if (e?.code === 'permission-denied' && jogador?.isProfessor && !jogador?.isAdmin) setSemAcessoGlobal(true);
      }
    };
    loadUsers();
    getStudyLocations().then(l => { if (!unmounted) setLocations(l); }).catch(() => {});
    getAllTeacherAssignments().then(a => { if (!unmounted) setTeacherAssignments(a); }).catch(() => {});
    return () => { unmounted = true; };
  }, []);

  useEffect(() => { getTurmas().then(setTurmasAdm).catch(() => {}); }, []);
  const nomeDaTurma = (id?: string) => (id && turmasAdm.find(t => t.id === id)?.nome) || '';

  // Usuários agrupados por igreja, com os filtros aplicados. "Sem igreja" por
  // último; dentro de cada igreja, a liderança primeiro e depois por nome.
  const gruposDeUsuarios = useMemo(() => {
    const q = buscaUsuario.trim().toLowerCase();
    const nomeIgreja = (id?: string) => (id && locations.find(l => l.id === id)?.name) || 'Sem igreja';
    const grupos: Record<string, { id: string; nome: string; usuarios: any[] }> = {};
    for (const u of users) {
      if (q && !(u.nome || '').toLowerCase().includes(q) && !(u.email || '').toLowerCase().includes(q)) continue;
      const igreja = u.locationId || '__sem__';
      if (filtroIgreja && igreja !== filtroIgreja) continue;
      if (filtroLicao && (u.track || 'teen') !== filtroLicao) continue;
      (grupos[igreja] ||= { id: igreja, nome: nomeIgreja(u.locationId), usuarios: [] }).usuarios.push(u);
    }
    const papel = (u: any) => (u.isAdmin ? 0 : u.isProfessor ? 1 : 2);
    Object.values(grupos).forEach(g => g.usuarios.sort((a, b) => (papel(a) - papel(b)) || (a.nome || '').localeCompare(b.nome || '', 'pt-BR')));
    return Object.values(grupos).sort((a, b) =>
      (a.id === '__sem__' ? 1 : 0) - (b.id === '__sem__' ? 1 : 0) || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [users, locations, buscaUsuario, filtroIgreja, filtroLicao]);
  const totalFiltrado = gruposDeUsuarios.reduce((n, g) => n + g.usuarios.length, 0);

  const handleSetUserLocation = async (userId: string, locationId: string) => {
    try {
      await adminSetUserLocation(userId, locationId);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, locationId } : u));
    } catch (e) {
      alert('Erro ao alterar local do usuário');
    }
  };

  // Trocar a lição (trilha) de um aluno — ex.: entrou como Adolescente, mas é
  // da classe de Jovens. Confirma antes: os dias já feitos ficam na lição antiga.
  const handleSetUserTrack = async (u: any, track: Track) => {
    if ((u.track || 'teen') === track) return;
    if (!window.confirm(
      `Trocar a lição de "${u.nome}" para ${TRACK_LABELS[track]}?\n\n`
      + `Os dias já feitos na lição de ${TRACK_LABELS[(u.track || 'teen') as Track]} continuam lá, mas não contam na lição nova. `
      + 'Se o app dele estiver aberto, a troca aparece quando ele abrir o app de novo.'
    )) return;
    try {
      await adminSetUserTrack(u.id, track);
      setUsers(prev => prev.map(x => x.id === u.id ? { ...x, track } : x));
    } catch (e) {
      alert('Erro ao trocar a lição do aluno. Verifique sua conexão e tente novamente.');
    }
  };

  const handleAssignTeacher = async (teacherId: string, locationId: string) => {
    if (!locationId) return;
    try {
      await assignTeacherLocation(teacherId, locationId, jogador.id);
      setTeacherAssignments(prev => ({ ...prev, [teacherId]: { locationId } }));
    } catch (e) {
      alert('Erro ao atribuir local ao professor');
    }
  };

  const handleRemoveTeacherAssignment = async (teacherId: string) => {
    try {
      await removeTeacherAssignment(teacherId);
      setTeacherAssignments(prev => { const n = { ...prev }; delete n[teacherId]; return n; });
    } catch (e) {
      alert('Erro ao remover atribuição do professor');
    }
  };

  const handleToggleAdmin = async (userId: string, currentStatus: boolean) => {
     try {
        await toggleAdmin(userId, !currentStatus);
        setUsers(prev => prev.map(u => u.id === userId ? { ...u, isAdmin: !currentStatus } : u));
     } catch(e) {
        alert('Erro ao atualizar usuário');
     }
  };

  const handleToggleProfessor = async (userId: string, currentStatus: boolean) => {
     try {
        await toggleProfessor(userId, !currentStatus);
        setUsers(prev => prev.map(u => u.id === userId ? { ...u, isProfessor: !currentStatus } : u));
     } catch(e) {
        alert('Erro ao atualizar usuário');
     }
  };

  const [showAudit, setShowAudit] = useState(false);
  const [showAtraso, setShowAtraso] = useState(false);

  // Ofensiva real de todos (Firestore, independente de aparelho)
  const [streaks, setStreaks] = useState<Record<string, { streak: number }>>({});
  useEffect(() => {
    if (!licao?.trimestre) return;
    getAllUsersStreaks(getTrackLessonsComHistorico(jogador?.track)).then(setStreaks).catch(() => {});
  }, [licao?.trimestre]);

  // Relatos manuais (botão "Reportar um problema" / tela de erro) + log
  // automático de erro (ErrorBoundary + window.onerror/unhandledrejection).
  const [relatos, setRelatos] = useState<any[]>([]);
  const [loadingRelatos, setLoadingRelatos] = useState(true);
  const [errorLogs, setErrorLogs] = useState<any[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [showLogs, setShowLogs] = useState(false);

  useEffect(() => {
    getRelatosUsuarios().then(setRelatos).catch(() => {}).finally(() => setLoadingRelatos(false));
    getErrorLogs(50).then(setErrorLogs).catch(() => {}).finally(() => setLoadingLogs(false));
  }, []);

  const formatarData = (ts: any) => ts?.toDate ? ts.toDate().toLocaleString('pt-BR') : '';

  const handleMarcarRelato = async (id: string, status: 'lido' | 'resolvido') => {
    try {
      await marcarRelatoStatus(id, status);
      setRelatos(prev => prev.map(r => r.id === id ? { ...r, status } : r));
    } catch { alert('Erro ao atualizar relato'); }
  };
  const handleExcluirRelato = async (id: string) => {
    if (!window.confirm('Excluir este relato?')) return;
    try {
      await excluirRelato(id);
      setRelatos(prev => prev.filter(r => r.id !== id));
    } catch { alert('Erro ao excluir relato'); }
  };
  const handleLimparLogs = async () => {
    if (!window.confirm(`Excluir os ${errorLogs.length} logs carregados?`)) return;
    try {
      await Promise.all(errorLogs.map(l => excluirErrorLog(l.id)));
      setErrorLogs([]);
    } catch { alert('Erro ao limpar logs'); }
  };

  const handleToggleGuest = async (userId: string, currentStatus: boolean) => {
     try {
        await toggleGuest(userId, !currentStatus);
        setUsers(prev => prev.map(u => u.id === userId ? { ...u, isGuest: !currentStatus } : u));
     } catch(e) {
        alert('Erro ao atualizar usuário');
     }
  };

  const handleBlockUser = async (userId: string, currentBlocked: boolean) => {
     try {
        await blockUser(userId, !currentBlocked);
        setUsers(prev => prev.map(u => u.id === userId ? { ...u, bloqueado: !currentBlocked } : u));
     } catch(e) {
        alert('Erro ao bloquear/desbloquear usuário');
     }
  };

  const handleDeleteUser = async (userId: string, nome: string) => {
     if (!window.confirm(`Excluir "${nome}"? Esta ação não pode ser desfeita.`)) return;
     try {
        await deleteUser(userId);
        setUsers(prev => prev.filter(u => u.id !== userId));
     } catch(e) {
        alert('Erro ao excluir usuário');
     }
  };

  // Depois de TODOS os hooks: a condição muda em tempo de execução, e um
  // retorno antecipado lá em cima puliria os hooks seguintes.
  if (semAcessoGlobal) {
    return <PainelProfessor jogador={jogador} licao={licao} onBack={onBack} onModoAoVivo={onModoAoVivo} onSorteador={onSorteador} onApresentacao={onApresentacao} onTelao={onTelao} />;
  }

  return (
    <div className="scr" style={{paddingBottom:100}}>
      <div className="hdr">
        <button className="btn btn-ghost btn-sm" onClick={onBack} style={{width:'auto'}}>← Voltar</button>
        <div style={{fontWeight:900,fontSize:17}}>⚙️ Painel Admin</div>
        <div/>
      </div>
      <div style={{padding:'20px 16px'}}>
        <div className="sec-title" style={{marginBottom:8}}>Gerenciar Usuários (Admins)</div>
        <div style={{background:'var(--panel-bg)', padding: 12, borderRadius: 12, marginBottom: 24}}>
           {!loadingUsers && (
              <input value={buscaUsuario} onChange={e => setBuscaUsuario(e.target.value)} placeholder="🔎 Buscar por nome ou e-mail"
                style={{width:'100%', padding:'8px 10px', borderRadius:8, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:13, marginBottom:8, boxSizing:'border-box'}} />
           )}
           {!loadingUsers && (
              <div style={{display:'flex', gap:8, marginBottom:6}}>
                <select value={filtroIgreja} onChange={e => setFiltroIgreja(e.target.value)} aria-label="Filtrar por igreja" style={{flex:1, minWidth:0, padding:'8px 10px', borderRadius:8, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:13}}>
                  <option value="">🏛️ Todas as igrejas</option>
                  {[...locations].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map(l => <option key={l.id} value={l.id}>🏛️ {l.name}</option>)}
                  <option value="__sem__">🏛️ Sem igreja</option>
                </select>
                <select value={filtroLicao} onChange={e => setFiltroLicao(e.target.value as '' | Track)} aria-label="Filtrar por lição" style={{flex:1, minWidth:0, padding:'8px 10px', borderRadius:8, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:13}}>
                  <option value="">📖 Todas as lições</option>
                  {(Object.keys(TRACK_LABELS) as Track[]).map(t => <option key={t} value={t}>📖 {TRACK_LABELS[t]}</option>)}
                </select>
              </div>
           )}
           {!loadingUsers && <div style={{fontSize:11, color:'var(--mut)', marginBottom:10}}>{totalFiltrado} de {users.length} usuário(s)</div>}
           {loadingUsers ? <div style={{color:'var(--mut)', fontSize:14}}>Carregando...</div> : (
              <div style={{display:'flex', flexDirection:'column', gap: 14, maxHeight: 480, overflowY:'auto'}}>
                {gruposDeUsuarios.length === 0 && <div style={{color:'var(--mut)', fontSize:13, textAlign:'center', padding:10}}>Ninguém com esses filtros.</div>}
                {gruposDeUsuarios.map(g => (
                <div key={g.id} style={{display:'flex', flexDirection:'column', gap: 8}}>
                  <div style={{position:'sticky', top:0, zIndex:1, display:'flex', justifyContent:'space-between', alignItems:'center', padding:'6px 8px', borderRadius:8, background:'var(--panel-bg)', borderBottom:'1px solid var(--panel-border)', fontSize:12, fontWeight:900, color:'var(--txt2)'}}>
                    <span>🏛️ {g.nome}</span>
                    <span style={{color:'var(--mut)', fontWeight:700}}>{g.usuarios.length}</span>
                  </div>
                {g.usuarios.map((u: any) => (
                  <div key={u.id} style={{display:'flex', alignItems:'center', justifyContent:'space-between', padding:'8px', background:'var(--row-bg)', borderRadius:8}}>
                     <div style={{display:'flex', alignItems:'center', gap: 10}}>
                        <div style={{fontSize:20, width:28, height:28, borderRadius:'50%', overflow:'hidden', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0}}>
                           {u.avatar?.length > 10 ? <img src={u.avatar} style={{width:'100%', height:'100%', objectFit:'cover'}} alt="avatar"/> : <span>{u.avatar}</span>}
                        </div>
                        <div>
                           <div style={{fontSize:14, fontWeight:800, color:'var(--txt2)'}}>
                             {u.nome} {u.isAdmin && <span style={{color:'var(--gold)', fontSize:12}}>🛡️ Adm</span>} {u.isProfessor && <span style={{color:'var(--admin)', fontSize:12}}>🎓 Professor</span>} {u.isGuest && <span style={{color:'var(--mut)', fontSize:12}}>👁️ Convidado</span>}
                             {streaks[u.id]?.streak > 0 && <span style={{color:'var(--flame)', fontSize:12, marginLeft:4}}>🔥 {streaks[u.id].streak}</span>}
                           </div>
                           <div style={{fontSize:11, color:'var(--mut)'}}>{u.email}</div>
                           <div style={{fontSize:11, color:'var(--mut)'}}>📖 {TRACK_LABELS[(u.track || 'teen') as Track]} · {nomeDaTurma(u.turmaId) ? `🏫 ${nomeDaTurma(u.turmaId)}` : '🏫 sem turma'}</div>
                        </div>
                     </div>
                     {isSuperAdmin && u.email?.toLowerCase() !== SUPER_ADMIN_EMAIL && (
                       <div style={{display:'flex', flexDirection:'column', alignItems:'flex-end', gap: 6}}>
                       <select
                         value={(u.track || 'teen') as Track}
                         onChange={e => handleSetUserTrack(u, e.target.value as Track)}
                         aria-label={`Lição de ${u.nome}`}
                         title="Trocar a lição (trilha) deste aluno"
                         style={{fontSize:11, padding:'4px 6px', borderRadius:6, background:'var(--input-bg)', color:'var(--txt2)', border:'1px solid var(--input-border)', maxWidth:150}}
                       >
                         {(Object.keys(TRACK_LABELS) as Track[]).map(t => <option key={t} value={t}>📖 {TRACK_LABELS[t]}</option>)}
                       </select>
                       {MULTI_LOCATION_ENABLED && (
                       <div style={{display:'flex', alignItems:'center', gap:6}}>
                         <select
                           value={u.locationId || ''}
                           onChange={e => handleSetUserLocation(u.id, e.target.value)}
                           style={{fontSize:11, padding:'4px 6px', borderRadius:6, background:'var(--input-bg)', color:'var(--txt2)', border:'1px solid var(--input-border)', maxWidth:130}}
                         >
                           <option value="">Sem local</option>
                           {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                         </select>
                         {u.isProfessor && (
                           <select
                             value={teacherAssignments[u.id]?.locationId || ''}
                             onChange={e => e.target.value ? handleAssignTeacher(u.id, e.target.value) : handleRemoveTeacherAssignment(u.id)}
                             title="Local onde este professor pode gerar convite"
                             style={{fontSize:11, padding:'4px 6px', borderRadius:6, background:'rgba(124,79,224,.15)', color:'var(--admin)', border:'1px solid var(--input-border)', maxWidth:130}}
                           >
                             <option value="">🎓 sem atribuição</option>
                             {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                           </select>
                         )}
                       </div>
                       )}
                       <div style={{display:'flex', flexWrap:'wrap', gap: 6, justifyContent:'flex-end'}}>
                         {u.isAdmin ? (
                           <button onClick={() => handleToggleAdmin(u.id, true)} style={{background:'rgba(227,28,61,.2)', color:'var(--danger)', border:'none', borderRadius:6, padding:'6px 10px', fontSize:11, fontWeight:800, cursor:'pointer'}}>
                              Remover Adm
                           </button>
                         ) : (
                           <button onClick={() => handleToggleProfessor(u.id, !!u.isProfessor)} style={{background: u.isProfessor ? 'rgba(227,28,61,.2)' : 'rgba(124,79,224,.2)', color: u.isProfessor ? 'var(--danger)' : 'var(--admin)', border:'none', borderRadius:6, padding:'6px 10px', fontSize:11, fontWeight:800, cursor:'pointer'}}>
                              {u.isProfessor ? 'Remover Professor' : '🎓 Tornar Professor'}
                           </button>
                         )}
                         <button onClick={() => handleToggleGuest(u.id, !!u.isGuest)} style={{background: u.isGuest ? 'rgba(79,184,92,.2)' : 'rgba(136,136,136,.2)', color: u.isGuest ? 'var(--success)' : 'var(--mut)', border:'none', borderRadius:6, padding:'6px 10px', fontSize:11, fontWeight:800, cursor:'pointer'}}>
                            {u.isGuest ? '✅ Remover Convidado' : '👁️ Convidado'}
                         </button>
                         <button onClick={() => handleBlockUser(u.id, !!u.bloqueado)} style={{background: u.bloqueado ? 'rgba(79,184,92,.2)' : 'rgba(247,198,0,.15)', color: u.bloqueado ? 'var(--success)' : '#F7C600', border:'none', borderRadius:6, padding:'6px 10px', fontSize:11, fontWeight:800, cursor:'pointer'}}>
                            {u.bloqueado ? '✅ Desbloquear' : '🚫 Bloquear'}
                         </button>
                         <button onClick={() => handleDeleteUser(u.id, u.nome)} style={{background:'rgba(227,28,61,.15)', color:'var(--danger)', border:'none', borderRadius:6, padding:'6px 10px', fontSize:11, fontWeight:800, cursor:'pointer'}}>
                            🗑️ Excluir
                         </button>
                       </div>
                       </div>
                     )}
                  </div>
                ))}
                </div>
                ))}
              </div>
           )}
        </div>

        {/* Turmas (Fase 2). Fora das flags MULTI_*: a turma é o que o admin
            precisa arrumar ANTES de os alunos verem qualquer coisa — quando as
            flags virarem (Fase 4), as turmas já existem e estão povoadas. */}
        {!!jogador?.isAdmin && (
          <>
            <div className="sec-title" style={{marginBottom:8, display:'flex', alignItems:'center', justifyContent:'space-between', cursor:'pointer'}} onClick={() => setShowTurmas(s => !s)}>
              <span>🏫 Turmas</span>
              <span style={{fontSize:12, color:'var(--mut)'}}>{showTurmas ? '▲ ocultar' : '▼ ver'}</span>
            </div>
            {showTurmas && (
              <TurmasPanel
                jogador={jogador}
                locations={locations}
                users={users}
                onLocationCreated={loc => setLocations(prev => [...prev, loc].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR')))}
                onUsuariosCarimbados={(ids, turmaId) => setUsers(prev => prev.map(u => ids.includes(u.id) ? { ...u, turmaId } : u))}
                onIgrejaPreenchida={(ids, locationId) => setUsers(prev => prev.map(u => ids.includes(u.id) ? { ...u, locationId } : u))}
                onUsuarioMovido={(id, patch) => setUsers(prev => prev.map(u => u.id === id ? { ...u, ...patch } : u))}
              />
            )}
          </>
        )}

        {(MULTI_LOCATION_ENABLED || MULTI_TRACK_ENABLED) && (
          <>
            <div className="sec-title" style={{marginBottom:8}}>Códigos de Convite 🎟️</div>
            <div style={{fontSize:12, color:'var(--mut)', marginBottom:8, lineHeight:1.5}}>
              Gere um código por local + trilha e compartilhe (ex: WhatsApp). Quem entra com o código já fica vinculado ao local e à trilha certos.
            </div>
            <InviteCodesPanel jogador={jogador} locations={locations} />
          </>
        )}


        <div className="sec-title" style={{marginBottom:8}}>
          🐞 Relatos dos usuários {relatos.filter(r => r.status === 'novo').length > 0 && (
            <span style={{color:'var(--gold)'}}>({relatos.filter(r => r.status === 'novo').length} novo{relatos.filter(r => r.status === 'novo').length > 1 ? 's' : ''})</span>
          )}
        </div>
        <div style={{background:'var(--panel-bg)', padding: 12, borderRadius: 12, marginBottom: 24}}>
          {loadingRelatos ? <div style={{color:'var(--mut)', fontSize:14}}>Carregando...</div>
           : relatos.length === 0 ? <div style={{color:'var(--mut)', fontSize:13, textAlign:'center', padding:'8px 0'}}>Nenhum relato ainda.</div>
           : (
            <div style={{display:'flex', flexDirection:'column', gap:8, maxHeight:320, overflowY:'auto'}}>
              {relatos.map((r: any) => (
                <div key={r.id} style={{padding:'10px', background:'var(--row-bg)', borderRadius:8, opacity: r.status === 'resolvido' ? 0.55 : 1}}>
                  <div style={{display:'flex', justifyContent:'space-between', gap:8, marginBottom:4}}>
                    <div style={{fontSize:13, fontWeight:800, color:'var(--txt2)'}}>{r.nome || 'Anônimo'} <span style={{fontWeight:400, color:'var(--mut)'}}>· {r.email || '—'}</span></div>
                    <div style={{fontSize:10, color:'var(--mut)', whiteSpace:'nowrap'}}>{formatarData(r.criadoEm)}</div>
                  </div>
                  <div style={{fontSize:13, color:'var(--txt)', marginBottom:6, whiteSpace:'pre-wrap'}}>{r.mensagem}</div>
                  {r.ultimoErro && (
                    <pre style={{fontSize:10, color:'var(--txt2)', fontFamily:'ui-monospace,Menlo,monospace', background:'var(--row-bg-strong)', padding:'6px 8px', borderRadius:6, marginBottom:6, whiteSpace:'pre-wrap', maxHeight:80, overflow:'auto'}}>{r.ultimoErro}</pre>
                  )}
                  <div style={{fontSize:10, color:'var(--mut)', marginBottom:6}}>{r.tela ? `tela: ${r.tela} · ` : ''}v{r.buildId}</div>
                  <div style={{display:'flex', gap:6, flexWrap:'wrap'}}>
                    {r.status !== 'resolvido' && (
                      <button onClick={() => handleMarcarRelato(r.id, 'resolvido')} style={{background:'rgba(79,184,92,.2)', color:'var(--success)', border:'none', borderRadius:6, padding:'5px 9px', fontSize:11, fontWeight:800, cursor:'pointer'}}>✅ Resolver</button>
                    )}
                    {r.status === 'novo' && (
                      <button onClick={() => handleMarcarRelato(r.id, 'lido')} style={{background:'rgba(255,255,255,.08)', color:'var(--txt2)', border:'none', borderRadius:6, padding:'5px 9px', fontSize:11, fontWeight:800, cursor:'pointer'}}>👁️ Marcar lido</button>
                    )}
                    <button onClick={() => handleExcluirRelato(r.id)} style={{background:'rgba(227,28,61,.15)', color:'var(--danger)', border:'none', borderRadius:6, padding:'5px 9px', fontSize:11, fontWeight:800, cursor:'pointer'}}>🗑️ Excluir</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="sec-title" style={{marginBottom:8, display:'flex', alignItems:'center', justifyContent:'space-between', cursor:'pointer'}} onClick={() => setShowAudit(s => !s)}>
          <span>🔎 Auditoria de pontuação</span>
          <span style={{fontSize:12, color:'var(--mut)'}}>{showAudit ? '▲ ocultar' : '▼ ver'}</span>
        </div>
        {showAudit && <AuditoriaPontuacao users={users} />}

        <div className="sec-title" style={{marginBottom:8, display:'flex', alignItems:'center', justifyContent:'space-between', cursor:'pointer'}} onClick={() => setShowAtraso(s => !s)}>
          <span>⏰ Dias estudados em atraso</span>
          <span style={{fontSize:12, color:'var(--mut)'}}>{showAtraso ? '▲ ocultar' : '▼ ver'}</span>
        </div>
        {showAtraso && <DiasEmAtrasoPainel trimestre={licao?.trimestre} />}

        <div className="sec-title" style={{marginBottom:8, display:'flex', alignItems:'center', justifyContent:'space-between', cursor:'pointer'}} onClick={() => setShowLogs(s => !s)}>
          <span>🛠️ Logs técnicos de erro {errorLogs.length > 0 && `(${errorLogs.length})`}</span>
          <span style={{fontSize:12, color:'var(--mut)'}}>{showLogs ? '▲ ocultar' : '▼ ver'}</span>
        </div>
        {showLogs && (
          <div style={{background:'var(--panel-bg)', padding: 12, borderRadius: 12, marginBottom: 24}}>
            {loadingLogs ? <div style={{color:'var(--mut)', fontSize:14}}>Carregando...</div>
             : errorLogs.length === 0 ? <div style={{color:'var(--mut)', fontSize:13, textAlign:'center', padding:'8px 0'}}>Nenhum erro registrado.</div>
             : (
              <>
                <div style={{display:'flex', justifyContent:'flex-end', marginBottom:8}}>
                  <button onClick={handleLimparLogs} style={{background:'rgba(227,28,61,.15)', color:'var(--danger)', border:'none', borderRadius:6, padding:'6px 10px', fontSize:11, fontWeight:800, cursor:'pointer'}}>🗑️ Limpar {errorLogs.length}</button>
                </div>
                <div style={{display:'flex', flexDirection:'column', gap:8, maxHeight:320, overflowY:'auto'}}>
                  {errorLogs.map((l: any) => (
                    <div key={l.id} style={{padding:'8px 10px', background:'var(--row-bg)', borderRadius:8}}>
                      <div style={{display:'flex', justifyContent:'space-between', gap:8}}>
                        <div style={{fontSize:11, fontWeight:800, color:'var(--mut)'}}>{l.origem} · {l.tela || '—'} · v{l.buildId}</div>
                        <div style={{fontSize:10, color:'var(--mut)', whiteSpace:'nowrap'}}>{formatarData(l.criadoEm)}</div>
                      </div>
                      <div style={{fontSize:12, color:'var(--txt2)', marginTop:4}}>{l.mensagem}</div>
                      {l.detalhe && (
                        <pre style={{fontSize:10, color:'var(--txt2)', background:'var(--row-bg-strong)', padding:'6px 8px', borderRadius:6, marginTop:4, whiteSpace:'pre-wrap', maxHeight:80, overflow:'auto', fontFamily:'ui-monospace,Menlo,monospace'}}>{l.detalhe}</pre>
                      )}
                      <div style={{fontSize:10, color:'var(--mut)', marginTop:4}}>{l.nome || 'anônimo'} {l.email ? `· ${l.email}` : ''}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        <div style={{marginTop:8,padding:16,background:'rgba(255,255,255,.03)',borderRadius:12}}>
          <div style={{fontWeight:800,color:'var(--mut)',fontSize:11,marginBottom:8,textTransform:'uppercase',letterSpacing:1}}>Lição Atual</div>
          <div style={{fontSize:14,color:'var(--txt2)'}}>📖 {licao.titulo}</div>
          <div style={{fontSize:13,color:'var(--mut)'}}>📅 {licao.dias.length} dias | {licao.trimestre}</div>
        </div>

        {onModoAoVivo && (
          <div style={{display:'flex', gap:8, marginTop:16}}>
            <button className="btn btn-gold" onClick={onModoAoVivo} style={{flex:1}}>🎮 MODO AO VIVO</button>
            {onSorteador && <button className="btn btn-ghost" onClick={onSorteador} style={{flex:1}}>🎰 SORTEIO</button>}
          {onApresentacao && <button className="btn btn-ghost" onClick={onApresentacao} style={{flex:1}}>🎬 APRESENTAÇÃO</button>}
          </div>
        )}
        {onTelao && <button className="btn btn-gold" onClick={onTelao} style={{marginTop:8}}>📺 TELÃO: RANKING, CAMPEÕES E SORTEIO</button>}
      </div>
    </div>
  );
};

/* ===== CONFIG ===== */
// Desativado em 2026-07-20: usuários antigos (cadastrados antes da Etapa 1,
// sem locationId ainda) ficavam travados no cadastro porque só sobrava o
// campo de código, sem dropdown nem forma de prosseguir. A ferramenta de
// código continua pronta (geração/validação/painel Admin intactos) — só a
// exigência de usá-la para entrar foi desligada. Reativar: trocar por `true`
// e também reverter ownerLocationAllowedOnCreate/OnUpdate no firestore.rules
// (ver comentário lá) para exigir de novo no servidor, não só na UI.
const REQUIRE_INVITE_CODE_FOR_STUDENTS = false;

// Perfil do admin: usuário e senha próprios para o Muse lembrar da lição.
const AcessoMuse = ({ jogador }: { jogador: any }) => {
  const [ligado, setLigado] = useState<boolean | null>(null);
  const [acesso, setAcesso] = useState<{ usuario: string; senha: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { temAcessoMuse(jogador.id).then(setLigado).catch(() => setMsg('Não consegui conferir o acesso agora.')); }, [jogador.id]);

  const fazer = async (tarefa: () => Promise<void>) => {
    setOcupado(true); setMsg('');
    try { await tarefa(); } catch (e: any) {
      console.error(e);
      setMsg(e?.code === 'auth/operation-not-allowed'
        ? 'Falta ativar "E-mail/senha" no Firebase: Authentication > Sign-in method.'
        : 'Não deu certo. Confira a internet e tente de novo.');
      temAcessoMuse(jogador.id).then(setLigado).catch(() => {});
    } finally { setOcupado(false); }
  };
  const ligar = () => {
    if (!confirm((ligado ? 'Criar outra senha? A atual deixa de valer.\n\n' : '')
      + 'O Muse vai entrar como ADMINISTRADOR: vê e altera alunos, contatos, turmas, pontos, conteúdo e o mural de orações. O que ele abrir passa pelos servidores da Meta. Continuar?')) return;
    fazer(async () => { setAcesso(null); setAcesso(await ligarMuse(jogador)); setLigado(true); });
  };
  const desligar = () => {
    if (!confirm('Desligar o acesso do Muse?')) return;
    fazer(async () => { await desligarMuse(jogador.id); setAcesso(null); setLigado(false); });
  };
  const copiar = (texto: string, ok: string) => fazer(async () => { await navigator.clipboard.writeText(texto); setMsg(ok); });
  const botao = { fontSize: 13, padding: '10px', marginTop: 8, width: '100%' };

  return (
    <div style={{marginTop: 28}}>
      <div className="sec-title" style={{marginBottom:8}}>Acesso do Muse 🤖</div>
      <div style={{background:'var(--panel-bg)', padding:'14px 16px', borderRadius:14, border:'1px solid var(--panel-border)', fontSize:13, color:'var(--mut)', lineHeight:1.5}}>
        O Muse entra com uma conta de administrador só dele: vê e altera o sistema como você, e te lembra da lição. Ele não responde quiz nem dá pontos. Você desliga quando quiser.
        {acesso && (
          <div style={{marginTop:10, color:'var(--txt)'}}>
            Usuário: <strong>{acesso.usuario}</strong>. A senha aparece só agora. Entregue no campo seguro do Muse, nunca na conversa.
            <div style={{fontFamily:'monospace', fontSize:12, wordBreak:'break-all', userSelect:'all', marginTop:6}}>{acesso.senha}</div>
            <button className="btn btn-gold" style={botao} disabled={ocupado} onClick={() => copiar(acesso.senha, 'Senha copiada.')}>Copiar senha</button>
          </div>
        )}
        {ligado && <button className="btn btn-ghost" style={botao} disabled={ocupado} onClick={() => copiar(instrucoesDoMuse(location.origin), 'Instruções copiadas.')}>Copiar instruções para o Muse</button>}
        <button className="btn btn-ghost" style={botao} disabled={ocupado || ligado === null} onClick={ligar}>{ligado ? 'Criar outra senha' : 'Criar senha do Muse'}</button>
        {ligado && <button className="btn btn-ghost" style={botao} disabled={ocupado} onClick={desligar}>Desligar acesso</button>}
        {msg && <div role="status" style={{marginTop:8, color:'var(--txt)'}}>{msg}</div>}
      </div>
    </div>
  );
};

export const Config = ({ jogador, onSave, onSwitchTrack, onBack, onLogout, theme, onThemeChange }: any) => {
  const [nome, setNome] = useState(jogador.nome || '');
  const [avatar, setAvatar] = useState(jogador.avatar || '🦁');
  const fileRef = useRef<HTMLInputElement>(null);
  const [som, setSom] = useState(somLigado);
  const mudarSom = (ligar: boolean) => {
    try { if (ligar) localStorage.removeItem('som'); else localStorage.setItem('som', 'off'); } catch {}
    setSom(ligar);
    if (ligar) playSound('correct');
  };

  // Local de estudo + trilha: obrigatórios no cadastro, só admin altera depois.
  // Só admin/professor cadastra local novo (regra do Firestore); aluno só escolhe.
  const canManageLocations = !!jogador.isAdmin || !!jogador.isProfessor;
  const locationLocked = !!jogador.locationId;
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(!locationLocked);
  useEffect(() => {
    getStudyLocations().then(setLocations).catch(() => {}).finally(() => setLoadingLocations(false));
  }, []);
  const [locationId, setLocationId] = useState(jogador.locationId || '');
  const [showNewLocation, setShowNewLocation] = useState(false);
  const [newLocationName, setNewLocationName] = useState('');
  const [track, setTrack] = useState<Track>(jogador.track || 'teen');
  const [savingSetup, setSavingSetup] = useState(false);
  const currentLocationName = locations.find(l => l.id === jogador.locationId)?.name;

  // Convite de professor (Fase 3): quem já tem conta resgata aqui. Fica
  // recolhido atrás de um link porque, para o aluno, isto nunca serve.
  const [mostrarConviteProf, setMostrarConviteProf] = useState(false);
  const [codigoProf, setCodigoProf] = useState('');
  const caixaConvite = useRef<HTMLDivElement>(null);
  const [resgatando, setResgatando] = useState(false);

  // Um campo, dois caminhos: PROF- torna a pessoa professora da turma; o resto
  // é código de aluno, que matricula. Quem recebe um código no WhatsApp não
  // sabe (nem precisa saber) de qual tipo ele é.
  const handleResgatar = async () => {
    const code = codigoProf.trim();
    if (!code) return;
    setResgatando(true);
    try {
      const { turmaNome } = ehCodigoDeProfessor(code)
        ? await resgatarConviteProfessor(code, jogador)
        : await matricularPorCodigoDaTurma(code, jogador);
      // O perfil mudou no servidor. Recarregar é o jeito honesto de o app
      // inteiro enxergar o papel (ou a turma) novo de uma vez.
      alert(ehCodigoDeProfessor(code)
        ? `Pronto! Você agora é professor(a) de "${turmaNome}".\n\nO app vai recarregar para aplicar.`
        : `Pronto! Você entrou na turma "${turmaNome}".\n\nO app vai recarregar para aplicar.`);
      window.location.reload();
    } catch (e: any) {
      alert(e?.message || 'Não foi possível usar este código.');
      setResgatando(false);
    }
  };

  // Admin/professor: alternar a própria trilha livremente, uso próprio
  // (testar/acompanhar outras trilhas), sem precisar de outro admin.
  const [switchingTrack, setSwitchingTrack] = useState(false);
  const handleSwitchTrackClick = async (t: Track) => {
    if (t === jogador.track || switchingTrack) return;
    setSwitchingTrack(true);
    try {
      await onSwitchTrack?.(t);
    } catch (e) {
      alert('Erro ao trocar de trilha. Verifique sua conexão e tente novamente.');
    }
    setSwitchingTrack(false);
  };

  // Resgate de código de convite (autopreenche local + trilha)
  const [inviteInput, setInviteInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemed, setRedeemed] = useState<{ code: string; locationId: string; track: Track; turmaId?: string } | null>(null);
  const [trilhaEscolhida, setTrilhaEscolhida] = useState<Track | null>(null);
  // Cadastro que veio pelo link de convite: igreja e turma ficam travadas no
  // convite — some o "usar outro código / escolher manualmente" e a escolha de
  // local/trilha avulsa. Só sobra o que o convite permite (Jovens/Adultos no
  // MISTA-). Código inválido destrava e o cadastro segue o caminho normal.
  const [conviteTravado, setConviteTravado] = useState(false);

  const handleRedeem = async (codeDoLink?: string) => {
    const code = normalizeInviteCode(codeDoLink ?? inviteInput);
    if (!code) return;
    setRedeeming(true);
    try {
      const inv = await getInviteCodeByCode(code);
      if (!inv || !inv.active) {
        if (codeDoLink) { limparConvitePendente(); setConviteTravado(false); }
        alert('Código inválido ou desativado. Confira com quem te enviou.');
      } else {
        setRedeemed({ code, locationId: inv.locationId, track: inv.track as Track, turmaId: inv.turmaId });
        setTrilhaEscolhida(null);
        setLocationId(inv.locationId);
        setTrack(inv.track as Track);
        setShowNewLocation(false);
      }
    } catch (e) {
      if (codeDoLink) setConviteTravado(false);
      alert('Não foi possível validar o código. Verifique sua conexão.');
    }
    setRedeeming(false);
  };

  // Convite por link (…/?convite=CODIGO, guardado pelo App antes do login).
  // Cadastro novo: aplica o código sozinho. Quem já tem conta: abre a caixa
  // do código já preenchida, no fim do Perfil, e rola até ela.
  useEffect(() => {
    const code = lerConvitePendente();
    if (!code) return;
    if (!locationLocked) {
      setConviteTravado(true);
      setInviteInput(code);
      handleRedeem(code);
      return;
    }
    limparConvitePendente();
    if (jogador.turmaId) return;
    setCodigoProf(code);
    setMostrarConviteProf(true);
    setTimeout(() => caixaConvite.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
  }, []);

  // Phone number helpers — store as E164 (5511999999999), display as (11) 99999-9999
  const e164ToDisplay = (v: string) => {
    const d = (v || '').replace(/\D/g, '').replace(/^55/, '');
    if (d.length <= 2) return d;
    if (d.length <= 7) return `(${d.slice(0,2)}) ${d.slice(2)}`;
    return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7,11)}`;
  };
  const [telefone, setTelefone] = useState(e164ToDisplay(jogador.telefone || ''));
  const [whatsappOptIn, setWhatsappOptIn] = useState(!!jogador.whatsappOptIn);

  const formatPhone = (v: string) => {
    const d = v.replace(/\D/g, '').slice(0, 11);
    if (d.length <= 2) return d;
    if (d.length <= 7) return `(${d.slice(0,2)}) ${d.slice(2)}`;
    return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
  };
  const phoneDigits = telefone.replace(/\D/g, '');
  const telefoneE164 = phoneDigits.length >= 10 ? '55' + phoneDigits : '';
  const businessNumber = (import.meta.env.VITE_WHATSAPP_BUSINESS_NUMBER as string) || '';

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const img = new Image();
    const r = new FileReader();
    r.onload = ev => {
      img.onload = () => {
        const cvs = document.createElement('canvas');
        const MAX = 192;
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (!w || !h) return;
        if (w > h) { if (w > MAX) { h = Math.round(h * MAX / w); w = MAX; } }
        else { if (h > MAX) { w = Math.round(w * MAX / h); h = MAX; } }
        cvs.width = w; cvs.height = h;
        const ctx = cvs.getContext('2d');
        if (!ctx) return;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = cvs.toDataURL('image/jpeg', 0.82);
        if (dataUrl && dataUrl.length > 100) setAvatar(dataUrl);
      };
      img.onerror = () => alert('Não foi possível ler a imagem. Tente outro arquivo.');
      img.src = ev.target?.result as string;
    };
    r.onerror = () => alert('Erro ao carregar a foto. Tente novamente.');
    r.readAsDataURL(f);
  };

  return (
    <div className="scr" style={{paddingBottom:100}}>
      <div className="hdr">
        {locationLocked ? <button className="btn btn-ghost btn-sm" onClick={onBack} style={{width:'auto'}}>← Voltar</button> : <div/>}
        <div style={{fontWeight:900,fontSize:17}}>⚙️ Configurações</div>
        <div/>
      </div>
      {!locationLocked && (
        <div style={{margin:'0 16px 8px', padding:'10px 14px', borderRadius:10, background:'rgba(247,198,0,.1)', border:'1px solid rgba(247,198,0,.3)', fontSize:12, color:'var(--gold)', fontWeight:700}}>
          Complete seu cadastro escolhendo trilha e local de estudo para continuar.
        </div>
      )}
      <div style={{padding:'20px 16px', display:'flex', flexDirection:'column', gap:20, flex: 1}}>

        {(MULTI_TRACK_ENABLED || MULTI_LOCATION_ENABLED || !locationLocked || canManageLocations) && (
        <div style={{background:'var(--panel-bg)', padding: '20px 16px', borderRadius: 16, border:'1px solid var(--panel-border)'}}>
          <div style={{fontWeight:800, marginBottom:16, color:'var(--txt2)'}}>🏠 Local de Estudo e Trilha</div>
          {locationLocked && canManageLocations ? (
            /* Admin/professor: local trava normal, mas a trilha fica livre pra
               alternar sempre (uso próprio: testar/acompanhar outras trilhas).
               NÃO depende de MULTI_TRACK_ENABLED: aquela flag esconde a trilha
               do ALUNO, que precisa ficar na trilha da turma dele. Quem conduz
               a escola precisa abrir as duas trilhas a qualquer momento. */
            <div style={{fontSize:14, color:'var(--txt2)', lineHeight:1.6}}>
              Local: <strong>{currentLocationName || '...'}</strong>
              <div style={{fontSize:11, color:'var(--mut)', margin:'10px 0 8px'}}>Sua trilha (admin/professor pode alternar a qualquer momento):</div>
              <div style={{display:'flex', gap:8, flexWrap:'wrap'}}>
                {(['teen', 'youngAdult', 'adult'] as Track[]).map(t => (
                  <button
                    key={t}
                    type="button"
                    disabled={switchingTrack}
                    onClick={() => handleSwitchTrackClick(t)}
                    style={{
                      flex: '1 1 30%', padding: '10px 6px', borderRadius: 10, fontSize: 12, fontWeight: 800,
                      border: jogador.track === t ? '2px solid var(--gold)' : '1px solid var(--input-border)',
                      background: jogador.track === t ? 'rgba(247,198,0,.12)' : 'var(--input-bg)',
                      color: 'var(--txt)',
                      opacity: switchingTrack ? 0.6 : 1,
                      cursor: switchingTrack ? 'wait' : 'pointer'
                    }}
                  >
                    {TRACK_LABELS[t]}
                  </button>
                ))}
              </div>
            </div>
          ) : locationLocked ? (
            <div style={{fontSize:14, color:'var(--txt2)', lineHeight:1.6}}>
              Local: <strong>{currentLocationName || '...'}</strong><br/>
              Trilha: <strong>{TRACK_LABELS[(jogador.track as Track) || 'teen']}</strong>
              <div style={{fontSize:11, color:'var(--mut)', marginTop:8}}>Só um admin pode alterar seu local ou trilha depois do cadastro.</div>
            </div>
          ) : canManageLocations ? (
            /* Admin/professor: setup manual (escolhem trilha + local sem código) */
            <>
              <div style={{fontSize:12, fontWeight:700, color:'var(--mut)', marginBottom:8, textTransform:'uppercase', letterSpacing:1}}>Trilha *</div>
              <div style={{display:'flex', gap:8, marginBottom:16, flexWrap:'wrap'}}>
                {(['teen', 'youngAdult', 'adult'] as Track[]).map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTrack(t)}
                    style={{
                      flex: '1 1 30%', padding: '10px 6px', borderRadius: 10, fontSize: 12, fontWeight: 800,
                      border: track === t ? '2px solid var(--gold)' : '1px solid var(--input-border)',
                      background: track === t ? 'rgba(247,198,0,.12)' : 'var(--input-bg)',
                      color: 'var(--txt)'
                    }}
                  >
                    {TRACK_LABELS[t]}
                  </button>
                ))}
              </div>

              <div style={{fontSize:12, fontWeight:700, color:'var(--mut)', marginBottom:8, textTransform:'uppercase', letterSpacing:1}}>Local de Estudo *</div>
              {!showNewLocation ? (
                <>
                  <select
                    value={locationId}
                    onChange={e => setLocationId(e.target.value)}
                    disabled={loadingLocations}
                    style={{width:'100%', padding:'12px', borderRadius:10, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:14, marginBottom:8, outline:'none'}}
                  >
                    <option value="">{loadingLocations ? 'Carregando...' : 'Selecione seu local...'}</option>
                    {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                  <button type="button" onClick={() => setShowNewLocation(true)} className="btn btn-ghost btn-sm" style={{width:'100%', fontSize:12}}>+ Cadastrar novo local</button>
                </>
              ) : (
                <>
                  <input
                    type="text"
                    value={newLocationName}
                    onChange={e => setNewLocationName(e.target.value)}
                    placeholder="Ex: Igreja Central"
                    maxLength={80}
                    style={{width:'100%', padding:'12px', borderRadius:10, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:14, marginBottom:8, outline:'none'}}
                  />
                  <button type="button" onClick={() => { setShowNewLocation(false); setNewLocationName(''); }} className="btn btn-ghost btn-sm" style={{width:'100%', fontSize:12}}>← Escolher da lista</button>
                </>
              )}
            </>
          ) : REQUIRE_INVITE_CODE_FOR_STUDENTS ? (
            /* Aluno com exigência de código LIGADA: só o código (ver flag no topo do arquivo) */
            <>
              <div style={{marginBottom:14, padding:'12px 14px', borderRadius:12, background:'rgba(30,158,134,.08)', border:'1px solid rgba(30,158,134,.25)'}}>
                <div style={{fontSize:13, fontWeight:800, color:'var(--teal)', marginBottom:8}}>🎟️ Digite seu código de convite</div>
                <div style={{fontSize:12, color:'var(--mut)', marginBottom:10, lineHeight:1.5}}>
                  Peça o código ao seu professor ou administrador. Ele define seu local e sua trilha automaticamente.
                </div>
                {redeemed ? (
                  <div style={{fontSize:13, color:'var(--txt2)', background:'var(--row-bg)', borderRadius:10, padding:'12px'}}>
                    ✅ Código <strong style={{fontFamily:'monospace', color:'var(--gold)'}}>{redeemed.code}</strong> aplicado.<br/>
                    <span style={{display:'block', marginTop:6}}>📍 <strong>{locations.find(l => l.id === redeemed.locationId)?.name || 'Local do convite'}</strong></span>
                    {podeEscolherJovemAdulto(redeemed)
                      ? <EscolhaJovemAdulto valor={trilhaEscolhida} onEscolher={setTrilhaEscolhida} />
                      : <span style={{display:'block'}}>🛤️ <strong>{TRACK_LABELS[redeemed.track]}</strong></span>}
                    <span style={{fontSize:12, color:'var(--mut)', display:'block', marginTop:6}}>Toque em salvar para confirmar sua entrada.</span>
                    {!conviteTravado && <button type="button" onClick={() => { setRedeemed(null); setInviteInput(''); setLocationId(''); }} style={{marginTop:6, background:'none', border:'none', color:'var(--mut)', fontSize:11, cursor:'pointer', padding:0, textDecoration:'underline'}}>Usar outro código</button>}
                  </div>
                ) : (
                  <div style={{display:'flex', gap:8}}>
                    <input
                      type="text"
                      value={inviteInput}
                      onChange={e => setInviteInput(e.target.value.toUpperCase())}
                      placeholder="Ex: TEEN-AB3K9"
                      style={{flex:1, padding:'10px', borderRadius:8, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:14, fontFamily:'monospace', letterSpacing:1, outline:'none'}}
                    />
                    <button type="button" onClick={() => handleRedeem()} disabled={redeeming || !inviteInput.trim()} className={`btn btn-gold btn-sm ${redeeming || !inviteInput.trim() ? 'btn-dis' : ''}`} style={{width:'auto', fontSize:13, whiteSpace:'nowrap'}}>
                      {redeeming ? '...' : 'Aplicar'}
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Aluno com exigência DESLIGADA: código é um atalho opcional; sem
               código, escolhe da lista (não pode cadastrar local novo — isso
               continua só para admin/professor). */
            <>
              <div style={{marginBottom:14, padding:'12px 14px', borderRadius:12, background:'rgba(30,158,134,.08)', border:'1px solid rgba(30,158,134,.25)'}}>
                <div style={{fontSize:13, fontWeight:800, color:'var(--teal)', marginBottom:8}}>{conviteTravado ? '🔒 Convite da sua turma' : '🎟️ Tem um código de convite? (opcional)'}</div>
                {conviteTravado && !redeemed ? (
                  <div style={{fontSize:13, color:'var(--mut)', padding:'8px 0'}}>Abrindo seu convite…</div>
                ) : redeemed ? (
                  <div style={{fontSize:13, color:'var(--txt2)', background:'var(--row-bg)', borderRadius:10, padding:'12px'}}>
                    ✅ Código <strong style={{fontFamily:'monospace', color:'var(--gold)'}}>{redeemed.code}</strong> aplicado.<br/>
                    <span style={{display:'block', marginTop:6}}>📍 <strong>{locations.find(l => l.id === redeemed.locationId)?.name || 'Local do convite'}</strong></span>
                    {podeEscolherJovemAdulto(redeemed)
                      ? <EscolhaJovemAdulto valor={trilhaEscolhida} onEscolher={setTrilhaEscolhida} />
                      : <span style={{display:'block'}}>🛤️ <strong>{TRACK_LABELS[redeemed.track]}</strong></span>}
                    {conviteTravado
                      ? <span style={{display:'block', marginTop:8, fontSize:11, color:'var(--mut)'}}>🔒 Igreja e turma definidas pelo convite.</span>
                      : <button type="button" onClick={() => { setRedeemed(null); setInviteInput(''); setLocationId(''); }} style={{marginTop:6, background:'none', border:'none', color:'var(--mut)', fontSize:11, cursor:'pointer', padding:0, textDecoration:'underline'}}>Usar outro código / escolher manualmente</button>}
                  </div>
                ) : (
                  <div style={{display:'flex', gap:8}}>
                    <input
                      type="text"
                      value={inviteInput}
                      onChange={e => setInviteInput(e.target.value.toUpperCase())}
                      placeholder="Ex: TEEN-AB3K9"
                      style={{flex:1, padding:'10px', borderRadius:8, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:14, fontFamily:'monospace', letterSpacing:1, outline:'none'}}
                    />
                    <button type="button" onClick={() => handleRedeem()} disabled={redeeming || !inviteInput.trim()} className={`btn btn-ghost btn-sm ${redeeming || !inviteInput.trim() ? 'btn-dis' : ''}`} style={{width:'auto', fontSize:13, whiteSpace:'nowrap'}}>
                      {redeeming ? '...' : 'Aplicar'}
                    </button>
                  </div>
                )}
              </div>

              {!redeemed && !conviteTravado && (
                <>
                  <div style={{fontSize:12, fontWeight:700, color:'var(--mut)', marginBottom:8, textTransform:'uppercase', letterSpacing:1}}>Trilha *</div>
                  <div style={{display:'flex', gap:8, marginBottom:16, flexWrap:'wrap'}}>
                    {(['teen', 'youngAdult', 'adult'] as Track[]).map(t => (
                      <button
                        key={t}
                        type="button"
                            onClick={() => setTrack(t)}
                        style={{
                          flex: '1 1 30%', padding: '10px 6px', borderRadius: 10, fontSize: 12, fontWeight: 800,
                          border: track === t ? '2px solid var(--gold)' : '1px solid var(--input-border)',
                          background: track === t ? 'rgba(247,198,0,.12)' : 'var(--input-bg)',
                          color: 'var(--txt)'
                        }}
                      >
                        {TRACK_LABELS[t]}
                      </button>
                    ))}
                  </div>

                  <div style={{fontSize:12, fontWeight:700, color:'var(--mut)', marginBottom:8, textTransform:'uppercase', letterSpacing:1}}>Local de Estudo *</div>
                  <select
                    value={locationId}
                    onChange={e => setLocationId(e.target.value)}
                    disabled={loadingLocations}
                    style={{width:'100%', padding:'12px', borderRadius:10, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:14, marginBottom:8, outline:'none'}}
                  >
                    <option value="">{loadingLocations ? 'Carregando...' : 'Selecione seu local...'}</option>
                    {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                  {!loadingLocations && locations.length === 0 ? (
                    <div style={{fontSize:11, color:'var(--mut)', textAlign:'center', padding:'4px 0'}}>Nenhum local cadastrado ainda. Peça ao seu professor ou administrador para cadastrar o seu.</div>
                  ) : (
                    <div style={{fontSize:11, color:'var(--mut)', textAlign:'center', padding:'4px 0'}}>Não achou seu local? Peça ao seu professor ou administrador para cadastrá-lo.</div>
                  )}
                </>
              )}
            </>
          )}
        </div>
        )}

        <div style={{background:'var(--panel-bg)', padding: '20px 16px', borderRadius: 16, border:'1px solid var(--panel-border)'}}>
          <div style={{fontWeight:800, marginBottom:20, color:'var(--txt2)'}}>Seu Perfil</div>
          
          <div style={{display:'flex', alignItems:'center', gap:16, marginBottom: 24}}>
            <div style={{width: 72, height: 72, borderRadius: 16, background:'rgba(255,255,255,.1)', display:'flex', alignItems:'center', justifyContent:'center', fontSize: 36, overflow:'hidden', flexShrink: 0, boxShadow:'0 4px 10px rgba(0,0,0,.2)'}}>
              {avatar.length > 10 ? <img src={avatar} style={{width:'100%', height:'100%', objectFit:'cover'}} alt="avatar"/> : <span>{avatar}</span>}
            </div>
            <div style={{flex: 1}}>
              <button className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()} style={{width:'100%', background:'rgba(245,200,66,.1)', color:'var(--gold)', padding:'8px', marginBottom: 8}}>📸 Enviar Imagem</button>
              <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} style={{display:'none'}}/>
              <div style={{fontSize: 11, color: 'var(--mut)', textAlign:'center', marginBottom: 4}}>OU DIGITE UM EMOJI</div>
              <input type="text" value={avatar.length < 10 ? avatar : ''} onChange={e => setAvatar(e.target.value)} placeholder="Ex: 👾" style={{width: '100%', padding: '8px', borderRadius: 8, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', textAlign:'center', outline:'none', transition:'background .3s'}} maxLength={2}/>
            </div>
          </div>

          <div style={{marginBottom: 20}}>
            <div style={{fontSize: 12, fontWeight: 700, color:'var(--mut)', marginBottom: 8, textTransform:'uppercase', letterSpacing:1}}>Sugestões de Emojis</div>
            <div style={{display:'grid', gridTemplateColumns:'repeat(7, 1fr)', gap: 8, background:'var(--row-bg)', padding: 12, borderRadius: 12, border: '1px solid var(--b3)', maxHeight: 180, overflowY: 'auto'}}>
              {['🦁', '🐯', '🦊', '🐺', '🐨', '🐼', '🦅', '🦉', '🐬', '🐙', '🦖', '👾', '🤖', '👑', '🌟', '⚡', '🔥', '🎯', '🚀', '🎮', '⚽', '🏆', '🎨', '🎸', '🎒', '📚', '🍕', '🍿', '🐶', '🐱', '🐭', '🐹', '🐰', '🐻', '🐻‍❄️', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧', '🐦', '🐤', '🦆', '🦇', '🐗', '🐴', '🦄', '🐝', '🐛', '🦋', '🐌', '🐞', '🐜', '🐢', '🐍', '🦕', '🦂', '🐠', '🐟', '🍔', '🍟', '🍩', '🍪', '🍫', '🍬'].map(emo => (
                <button
                  key={emo}
                  type="button"
                  onClick={() => setAvatar(emo)}
                  style={{
                    fontSize: 24,
                    height: 40,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: avatar === emo ? 'rgba(245,200,66,.2)' : 'transparent',
                    border: avatar === emo ? '2px solid #F5C842' : '1px solid transparent',
                    borderRadius: 8,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {emo}
                </button>
              ))}
            </div>
          </div>

          <div>
             <div style={{fontSize: 12, fontWeight: 700, color:'var(--mut)', marginBottom: 8, textTransform:'uppercase', letterSpacing:1}}>Nome de Exibição</div>
             <input type="text" value={nome} onChange={e => setNome(e.target.value)} style={{width:'100%', padding:'14px 16px', borderRadius: 12, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize: 16, outline:'none', transition:'background .3s,color .3s', fontFamily:'Poppins,sans-serif'}} />
          </div>

          <div style={{marginTop: 20}}>
            <div style={{fontSize: 12, fontWeight: 700, color:'var(--mut)', marginBottom: 8, textTransform:'uppercase', letterSpacing:1}}>WhatsApp para Lembretes</div>
            <input
              type="tel"
              value={telefone}
              onChange={e => setTelefone(formatPhone(e.target.value))}
              placeholder="(61) 99999-9999"
              style={{width:'100%', padding:'14px 16px', borderRadius: 12, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize: 16, outline:'none', transition:'background .3s,color .3s'}}
              maxLength={15}
            />
            {phoneDigits.length >= 10 && (
              whatsappOptIn ? (
                <div style={{marginTop:8, padding:'10px 14px', borderRadius:10, background:'rgba(79,184,92,.12)', border:'1px solid rgba(79,184,92,.3)', display:'flex', alignItems:'center', gap:8}}>
                  <span>✅</span>
                  <div style={{flex:1}}>
                    <div style={{fontSize:12, fontWeight:700, color:'var(--success)'}}>WhatsApp ativo</div>
                    <div style={{fontSize:11, color:'var(--mut)'}}>Você receberá lembretes diários de estudo às 8h.</div>
                  </div>
                  <button onMouseDown={e => { e.preventDefault(); setWhatsappOptIn(false); }} style={{background:'none', border:'none', color:'var(--mut)', fontSize:11, cursor:'pointer', padding:'4px 6px'}}>Desativar</button>
                </div>
              ) : businessNumber ? (
                <a
                  href={`https://wa.me/${businessNumber}?text=ESTUDO+ON`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setWhatsappOptIn(true)}
                  style={{display:'block', marginTop:8, padding:'12px', borderRadius:10, background:'rgba(79,184,92,.12)', border:'1px solid rgba(79,184,92,.25)', textAlign:'center', textDecoration:'none', color:'var(--success)', fontSize:13, fontWeight:700}}
                >
                  📱 Ativar lembretes WhatsApp
                  <div style={{fontSize:11, color:'var(--mut)', fontWeight:400, marginTop:3}}>Toque para confirmar no WhatsApp</div>
                </a>
              ) : (
                <div style={{marginTop:8, padding:'10px 14px', borderRadius:10, background:'rgba(247,198,0,.08)', border:'1px solid rgba(247,198,0,.2)', fontSize:11, color:'var(--mut)'}}>
                  ⚙️ Configure <code>VITE_WHATSAPP_BUSINESS_NUMBER</code> no Netlify para ativar lembretes automáticos.
                </div>
              )
            )}
          </div>

          <div style={{marginTop: 24}}>
             <div style={{fontSize: 12, fontWeight: 700, color:'var(--mut)', marginBottom: 8, textTransform:'uppercase', letterSpacing:1}}>Notificações do Sistema</div>
             <button 
               onClick={async () => {
                 if (!('Notification' in window) || !('serviceWorker' in navigator)) {
                   alert("Notificações Push não são suportadas diretamente no Safari antigo.\n\nNo iPhone/iPad (iOS 16.4+):\n1. Toque em 'Compartilhar' no menu do Safari.\n2. Escolha 'Adicionar à Tela de Início'.\n3. Abra o app pela Tela de Início e ative as notificações!");
                   return;
                 }
                 const perm = await Notification.requestPermission();
                 if (perm === 'granted') {
                   alert("Notificações ativadas com sucesso! Você receberá lembretes e mensagens do professor no celular/PC.");
                 } else {
                   alert("As notificações foram bloqueadas/negadas. Você pode precisar ir nas configurações do navegador/site para permitir o recebimento.");
                 }
               }} 
               className="btn btn-ghost" 
               style={{width:'100%', borderColor:'rgba(255,255,255,.1)', color:'var(--gold)', padding:'12px'}}
             >
               🔔 HABILITAR NOTIFICAÇÕES
             </button>
             <div style={{fontSize: 11, color: 'var(--mut)', marginTop: 8, textAlign:'center'}}>
                Para iOS/iPhone: É necessário "Adicionar à Tela de Início" primeiro. Quando o app estiver fechado, os avisos chegarão pelo sistema do seu celular! Mas não se preocupe: novos avisos também aparecerão na tela quando você abrir o app.
             </div>
          </div>
        </div>

        <div style={{background:'var(--panel-bg)', padding: '14px 16px', borderRadius: 14, border:'1px solid var(--panel-border)'}}>
          <div style={{fontSize: 11, fontWeight: 700, color:'var(--mut)', marginBottom: 10, textTransform:'uppercase', letterSpacing:1, fontFamily:'Poppins,sans-serif'}}>Aparência</div>
          <div className="theme-toggle theme-grid">
            {TEMAS.map(t => (
              <button key={t.id} className={`theme-btn${theme === t.id ? ' active' : ''}`} onClick={() => onThemeChange(t.id)}>{t.label}</button>
            ))}
          </div>
          <div style={{fontSize: 11, fontWeight: 700, color:'var(--mut)', margin: '16px 0 10px', textTransform:'uppercase', letterSpacing:1, fontFamily:'Poppins,sans-serif'}}>Sons</div>
          <div className="theme-toggle">
            <button className={`theme-btn${som ? ' active' : ''}`} onClick={() => mudarSom(true)}>🔊 Ligados</button>
            <button className={`theme-btn${!som ? ' active' : ''}`} onClick={() => mudarSom(false)}>🔇 Desligados</button>
          </div>
        </div>

        <button
          className={`btn btn-gold${savingSetup ? ' btn-dis' : ''}`}
          disabled={savingSetup}
          onClick={async () => {
            // Ferramentas desligadas: assume a trilha padrão e o único local
            // cadastrado, em vez de pedir uma escolha que não existe.
            let finalLocationId = jogador.locationId || (!MULTI_LOCATION_ENABLED ? (locations[0]?.id || '') : '');
            let finalTrack: Track = jogador.track || track;
            let finalInviteCode: string | undefined = jogador.inviteCode;
            // A turma vem do convite. Sem isto, quem se cadastra amanhã entra
            // SEM turma mesmo usando um código que aponta para uma — e some do
            // ranking por turma até alguém carimbar na mão.
            let finalTurmaId: string | undefined = jogador.turmaId;
            if (conviteTravado && !redeemed) { alert('Aguarde: seu convite ainda está sendo aberto.'); return; }
            if (podeEscolherJovemAdulto(redeemed) && !trilhaEscolhida) {
              alert('Escolha se você é da classe de Jovens ou de Adultos.');
              return;
            }
            const trilhaDoConvite: Track = (podeEscolherJovemAdulto(redeemed) && trilhaEscolhida) || redeemed?.track || track;
            if (!locationLocked) {
              if (canManageLocations) {
                // Admin/professor: setup manual
                if (showNewLocation) {
                  if (!newLocationName.trim()) { alert('Digite o nome do seu local de estudo.'); return; }
                  setSavingSetup(true);
                  try {
                    finalLocationId = await createStudyLocation(newLocationName.trim(), jogador.id);
                  } catch (e) {
                    alert('Erro ao criar local de estudo. Tente novamente.');
                    setSavingSetup(false);
                    return;
                  }
                } else {
                  const escolhido = locationId || (!MULTI_LOCATION_ENABLED ? locations[0]?.id : '');
                  if (!escolhido) { alert('Selecione seu local de estudo.'); return; }
                  finalLocationId = escolhido;
                }
                finalTrack = track;
              } else if (REQUIRE_INVITE_CODE_FOR_STUDENTS) {
                // Aluno com exigência de código LIGADA
                if (!redeemed) { alert('Digite e aplique um código de convite para entrar.'); return; }
                finalLocationId = redeemed.locationId;
                finalTrack = trilhaDoConvite;
                finalInviteCode = redeemed.code;
                finalTurmaId = redeemed.turmaId || finalTurmaId;
              } else if (redeemed) {
                // Aluno usou o código (atalho opcional)
                finalLocationId = redeemed.locationId;
                finalTrack = trilhaDoConvite;
                finalInviteCode = redeemed.code;
                finalTurmaId = redeemed.turmaId || finalTurmaId;
              } else {
                // Aluno escolheu da lista — ou, com a ferramenta desligada,
                // entra direto no único local cadastrado
                const escolhido = locationId || (!MULTI_LOCATION_ENABLED ? locations[0]?.id : '');
                if (!escolhido) { alert('Selecione seu local de estudo.'); return; }
                finalLocationId = escolhido;
                finalTrack = MULTI_TRACK_ENABLED ? track : (jogador.track || 'teen');
              }
            }
            const payload: any = { ...jogador, nome, avatar, telefone: telefoneE164, whatsappOptIn, track: finalTrack, locationId: finalLocationId };
            if (finalInviteCode) payload.inviteCode = finalInviteCode;
            // Só quando existe: a regra exige turmaId não-vazio quando a chave
            // está presente, e string vazia derrubaria o cadastro inteiro.
            if (finalTurmaId) payload.turmaId = finalTurmaId;
            if (finalInviteCode) limparConvitePendente();
            onSave(payload);
          }}
          style={{fontSize: 18, marginTop: 10}}
        >
          {savingSetup ? 'Salvando...' : '✅ SALVAR ALTERAÇÕES'}
        </button>
        
        <div style={{marginTop: 28}}>
          <div className="sec-title" style={{marginBottom:8}}>Instalar 📲</div>
          <InstalarApp />
        </div>

        {!!jogador.isAdmin && <AcessoMuse jogador={jogador} />}

        {!jogador.isGuest && (
          <div style={{marginTop: 20}}>
            {!mostrarConviteProf ? (
              <button type="button" onClick={() => setMostrarConviteProf(true)}
                style={{background:'none', border:'none', color:'var(--mut)', fontSize:12, cursor:'pointer', padding:0, textDecoration:'underline'}}>
                🎟️ Tenho um código de convite
              </button>
            ) : (
              <div ref={caixaConvite} style={{background:'var(--panel-bg)', padding:'14px 16px', borderRadius:14, border:'1px solid var(--panel-border)'}}>
                <div style={{fontWeight:800, color:'var(--txt2)', marginBottom:6}}>🎟️ Código de convite</div>
                <div style={{fontSize:12, color:'var(--mut)', marginBottom:10, lineHeight:1.5}}>
                  Cole o código que te mandaram. Ele te liga à turma certa — e, se for um convite de professor (começa com <strong>PROF-</strong>), também te torna professor(a) dela.
                </div>
                <input
                  value={codigoProf}
                  onChange={e => setCodigoProf(e.target.value.toUpperCase())}
                  placeholder="Ex.: TEEN-K7M2P"
                  style={{width:'100%', padding:'10px', borderRadius:10, background:'var(--input-bg)', color:'var(--txt)', border:'1px solid var(--input-border)', fontSize:14, fontFamily:'monospace', letterSpacing:1, marginBottom:10}}
                />
                <div style={{display:'flex', gap:8}}>
                  <button onClick={handleResgatar} disabled={resgatando || !codigoProf.trim()}
                    className={`btn btn-gold ${resgatando || !codigoProf.trim() ? 'btn-dis' : ''}`} style={{fontSize:13, padding:'9px'}}>
                    {resgatando ? 'Aplicando...' : 'Usar código'}
                  </button>
                  <button onClick={() => { setMostrarConviteProf(false); setCodigoProf(''); }}
                    style={{background:'var(--row-bg)', color:'var(--mut)', border:'none', borderRadius:8, padding:'9px 14px', fontSize:13, fontWeight:800, cursor:'pointer'}}>
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div style={{marginTop: 'auto', paddingTop: 40}}>
           <button className="btn btn-ghost" onClick={onLogout} style={{color:'var(--magenta)', borderColor:'rgba(255,92,122,.35)', width:'100%'}}>🚪 Sair da conta (Logout)</button>
        </div>
      </div>
    </div>
  );
};

