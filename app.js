/* ===================== regras.js ===================== */
/* Regras da produção numa injetora.
   Uma injetora pode ter mais de uma produção aberta (uma por pessoa), mas só UMA rodando de cada vez.
   Quem sai para o almoço fecha a própria contagem; o que a outra pessoa produzir nunca entra na dele.
   Tudo aqui é conta pura: roda igual no navegador e nos testes. */
(function (raiz) {
  'use strict';
  const MIN = 60000, HORA = 3600000, DIA = 86400000;
  const TABELAS = ['producoes_ativas', 'apontamentos_hora', 'historico_caixas', 'historico_turnos', 'pausas_jantar', 'manutencoes_maquina', 'manutencoes_maquina_notas', 'paradas_maquina', 'trocas_borracha', 'chamados', 'parametros'];
  /* ---------- turnos ----------
     Minutos contados a partir da meia-noite do dia em que o turno entra; o que passa da meia-noite fica acima de 1440.
     Pausa com 'fica' é a do café: a pessoa continua na injetora e a meta não para. Sem 'fica' é a refeição: a pessoa passa ou para a máquina.
     Estes três são os horários de 21/12/2026. O Admin pode mudar, tirar e incluir; o que vale chega junto com os cadastros (ver poeTurnos). */
  const LETRAS = 'ABCDEF', ORIGINAIS = [
    { id: 1, entra: 360, sai: 891, dias: 5, pausas: [{ nome: 'Café', de: 540, ate: 555, fica: true }, { nome: 'Almoço', de: 740, ate: 800, fica: false }], planilha: '1° Turno - 06:00 às 12:15' },
    { id: 2, entra: 720, sai: 1299, dias: 5, pausas: [{ nome: 'Almoço', de: 810, ate: 870, fica: false }, { nome: 'Café', de: 1140, ate: 1155, fica: true }], planilha: '2° Turno 12:00 às 21:48' },
    { id: 3, entra: 1290, sai: 1802, dias: 5, pausas: [{ nome: 'Refeição', de: 1439, ate: 1499, fica: false }], planilha: '3° Turno - 21:30 às 06:18' }
  ];
  const doisD = n => String(n).padStart(2, '0'), relogio = m => `${doisD(Math.floor(m / 60) % 24)}:${doisD(m % 60)}`, hNoMeio = m => `${Math.floor(m / 60)}h${doisD(m % 60)}`;
  /* horas de trabalho por dia: do entrar ao sair, sem nenhuma pausa */
  const trabalho = t => t.sai - t.entra - t.pausas.reduce((n, p) => n + p.ate - p.de, 0);
  function monta(t) {
    const letra = LETRAS[t.id - 1] || '?', pausas = t.pausas.slice().sort((a, b) => a.de - b.de), horario = `${relogio(t.entra)} às ${relogio(t.sai)}`;
    return Object.assign({}, t, { letra, nome: 'Turno ' + letra, horario, pausas, cafes: pausas.filter(p => p.fica), refeicoes: pausas.filter(p => !p.fica), carga: hNoMeio(trabalho(t) * (t.dias || 5)), planilha: t.planilha || `${t.id}° Turno - ${horario}` });
  }
  /* o mesmo vetor a vida toda: quem já pegou R.TURNOS enxerga a mudança */
  const TURNOS = ORIGINAIS.map(monta), saidos = {};
  function poeTurnos(l) { TURNOS.splice(0, TURNOS.length, ...(l && l.length ? l : ORIGINAIS).slice().sort((a, b) => a.id - b.id).map(monta)); }
  /* turno que o Admin tirou continua tendo nome e letra, para o histórico e para quem ainda está com ele aberto */
  const turnoPorId = id => { const n = Number(id); return TURNOS.find(t => t.id === n) || (n >= 1 && n <= LETRAS.length ? (saidos[n] = saidos[n] || Object.assign(monta(ORIGINAIS[n - 1] || { id: n, entra: 0, sai: 1440, dias: 5, pausas: [] }), { fora: true })) : null); };
  /* horas digitadas viram minutos corridos: saída menor que a entrada é do dia seguinte, e pausa antes da entrada também */
  function arrumaTurno(t) {
    const entra = t.entra, sai = t.sai == null || entra == null ? t.sai : t.sai % 1440 <= entra ? t.sai % 1440 + 1440 : t.sai % 1440, vira = m => (m == null || entra == null ? m : m % 1440 < entra ? m % 1440 + 1440 : m % 1440);
    return Object.assign({}, t, { sai, pausas: t.pausas.map(p => { const de = vira(p.de); let ate = p.ate == null ? null : p.ate % 1440; if (ate != null && de != null) while (ate <= de) ate += 1440; return Object.assign({}, p, { nome: String(p.nome || '').trim().replace(/\s+/g, ' '), de, ate, fica: !!p.fica }); }) });
  }
  /* devolve o que está errado, ou nada. Só barra o que quebraria a conta */
  function confereTurno(t) {
    if (t.entra == null || t.sai == null) return 'Informe a entrada e a saída.'; const n = t.sai - t.entra; if (n >= 1440) return 'A saída está igual à entrada.'; if (n > 840) return `O turno ficou com ${hNoMeio(n)}. Confira a entrada e a saída.`;
    for (const p of t.pausas) { if (!p.nome) return 'Dê um nome para cada pausa.'; if (p.de == null || p.ate == null) return `Informe o começo e o fim: ${p.nome}.`; if (p.de < t.entra || p.ate > t.sai) return `${p.nome}, das ${relogio(p.de)} às ${relogio(p.ate)}, está fora do turno.`; }
    const l = t.pausas.slice().sort((a, b) => a.de - b.de); for (let i = 1; i < l.length; i++) if (l[i].de < l[i - 1].ate) return `${l[i - 1].nome} e ${l[i].nome} estão no mesmo horário.`;
    return trabalho(t) < 30 ? 'As pausas tomam o turno inteiro.' : '';
  }
  /* quem fica com a injetora em cada pedaço do dia, seguindo a combinação da fábrica: cada um cobre a refeição do outro, e quem chega
     assume de quem está para sair. Serve para o desenho e para as horas de máquina na tela Turnos */
  function naMaquina(ts) {
    const l = [], ps = [...new Set(ts.flatMap(t => [t.entra, t.sai].concat(t.refeicoes.flatMap(p => [p.de, p.ate]))))].sort((a, b) => a - b), foi = []; let quem = null;
    const na = (t, m) => m >= t.entra && m < t.sai && !t.refeicoes.some(p => m >= p.de && m < p.ate), para = (t, m) => Math.min(t.sai, ...t.refeicoes.filter(p => p.de > m).map(p => p.de));
    for (let i = 0; i + 1 < ps.length; i++) {
      /* quem saiu para a refeição pega a injetora de volta; senão, assume quem fica mais tempo sem parar */
      const m = ps[i], on = ts.filter(t => na(t, m)).sort((a, b) => foi.indexOf(b) - foi.indexOf(a) || para(b, m) - para(a, m)); if (quem && !on.includes(quem) && m < quem.sai) foi.push(quem); if (!on.length) { quem = null; continue; }
      if (!quem || !on.includes(quem)) quem = on[0]; else { const pq = para(quem, m), o = on.find(t => t !== quem && para(t, m) > pq); if (o && pq - m <= (pq === quem.sai ? 60 : 10)) quem = o; }
      const u = l[l.length - 1]; if (u && u[0] === quem.id && u[2] === m) u[2] = ps[i + 1]; else l.push([quem.id, m, ps[i + 1]]);
    }
    return l;
  }
  /* minutos que cada turno fica com a injetora num dia cheio, com o café, que não desconta da meta. É a régua da eficiência: quanto a máquina podia render
     naquele turno. Turno que só cobre os outros fica com as próprias horas, sem a refeição */
  function doTurnoNaMaquina(id) {
    const t = turnoPorId(id); if (!t) return 0; const n = t.fora ? 0 : naMaquina(TURNOS).filter(x => x[0] === t.id).reduce((s, [, a, b]) => s + b - a, 0); return n || t.sai - t.entra - t.refeicoes.reduce((m, p) => m + p.ate - p.de, 0);
  }
  const iso = t => new Date(t).toISOString();
  const ms = v => (v == null ? null : typeof v === 'number' ? v : Date.parse(v));
  const arred = (n, casas = 1) => Math.round((Number(n) + Number.EPSILON) * 10 ** casas) / 10 ** casas;
  const meiaNoite = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  /* data das linhas gravadas antes de o registro levar o dia do turno junto: virava às 06:30, como na planilha de vocês */
  const diaProducao = t => meiaNoite(t - 390 * MIN);
  /* dia a que pertence um turno: quem entra à noite continua no dia em que entrou, mesmo depois da meia-noite */
  function diaDoTurno(turnoId, t) {
    const m = meiaNoite(t), x = (t - m) / MIN, tu = turnoPorId(turnoId); if (!tu || tu.fora && !ORIGINAIS[tu.id - 1]) return m;
    if (tu.sai > 1440 && x < (tu.sai - 1440 + tu.entra) / 2) return meiaNoite(m - 1);
    return tu.entra < 120 && x >= 1320 + tu.entra ? meiaNoite(m + 36 * HORA) : m; /* entra à meia-noite e chegou um pouco antes */
  }
  /* o dia fica gravado na produção: mudar o horário depois não muda a data do que já foi feito */
  const diaDe = s => s.dia || diaDoTurno(s.turno_id, s.trechos[0].i), diaDoH = h => h.dia || (h.trechos && h.trechos.length ? diaDoTurno(h.turno_id, h.trechos[0][0]) : diaProducao(ms(h.finalizado_em)));
  /* dia da injetora: começa quando entra o primeiro turno da manhã (06h, no horário de 21/12) */
  const virada = () => { const m = Math.min(...TURNOS.map(t => t.entra)); return m <= 600 ? m : 360; }, diaDaMaquina = t => meiaNoite(t - virada() * MIN), comecoDoDia = t => diaDaMaquina(t) + virada() * MIN;
  /* quanto passou do horário do turno (antes de entrar ou depois de sair), em minutos */
  function foraDoHorario(turnoId, de, ate, dia) { const t = turnoPorId(turnoId), d = dia || diaDoTurno(turnoId, de); return { antes: Math.max(0, Math.round((d + t.entra * MIN - de) / MIN)), depois: Math.max(0, Math.round((ate - Math.max(de, d + t.sai * MIN)) / MIN)) }; }
  /* hora em que o turno desta pessoa acaba, no dia em que ela começou */
  const fimDoTurno = s => diaDe(s) + turnoPorId(s.turno_id).sai * MIN;
  const inteiro = n => Number.isFinite(Number(n)) ? Math.round(Number(n)) : 0;

  /* 'antes', 'resto' e 'ult_caixa' resumem o que já saiu do estado (ver enxuga): peças boas por ordem, o que ficou fora de caixa e o número da última caixa.
     'formato' muda só quando uma versão nova do app guarda o estado de um jeito que a antiga não entende */
  const FORMATO = 1;
  const vazio = maquina => ({ maquina, formato: FORMATO, situacao_manual: null, feitos: {}, antes: {}, resto: {}, ult_caixa: 0, producoes_ativas: [], apontamentos_hora: [], historico_caixas: [], historico_turnos: [], pausas_jantar: [], manutencoes_maquina: [], manutencoes_maquina_notas: [], paradas_maquina: [], trocas_borracha: [], chamados: [], parametros: [], pesos: [], livro: [] });
  const rodando = e => e.producoes_ativas.find(s => s.situacao === 'rodando') || null;
  const pausadas = e => e.producoes_ativas.filter(s => s.situacao === 'pausada');
  const sessao = (e, id) => e.producoes_ativas.find(s => s.id === id) || null;

  /* ---------- tempo ---------- */
  function semIntervalos(a, b, fora) {
    if (b <= a) return 0;
    const cortes = fora.map(([i, f]) => [Math.max(a, i), Math.min(b, f)]).filter(([i, f]) => f > i).sort((x, y) => x[0] - y[0]);
    let n = b - a, ate = a;
    for (const [i, f] of cortes) { const ini = Math.max(i, ate); if (f > ini) { n -= f - ini; ate = f; } }
    return Math.max(0, n);
  }
  function cafes(turnoId, a, b) {
    const t = turnoPorId(turnoId), l = []; if (!t || !t.cafes.length) return l;
    /* começa um dia antes: a pausa das 2h da manhã é do turno que entrou na noite anterior */
    for (let d = meiaNoite(meiaNoite(a) - 1), k = 0; d <= b && k < 12; d = meiaNoite(d + 36 * HORA), k++) for (const p of t.cafes) l.push([d + p.de * MIN, d + p.ate * MIN]); return l;
  }
  const consertos = (e, b) => e.manutencoes_maquina.map(m => [ms(m.iniciado_em), m.finalizado_em ? ms(m.finalizado_em) : b]);
  /* ---------- café ----------
     É parada de refeição, como o almoço: quem saiu para o café não está produzindo. A meta e o relógio da hora param, e na volta a hora segue de onde estava.
     A pausa comum, de troca de molde ou falta de borracha, não para a meta */
  const ehCafe = p => /^caf[eé]$/i.test(String((p && p.motivo) || '').trim()), doTempo = (l, ate) => l.map(p => [ms(p.iniciado_em), p.finalizado_em ? ms(p.finalizado_em) : ate]);
  const cafesDe = (e, s, ate) => doTempo(e.paradas_maquina.filter(p => p.sessao_id === s.id && ehCafe(p)), ate), cafesNela = (e, ate) => doTempo(e.paradas_maquina.filter(ehCafe), ate);
  /* tudo o que para a meta: manutenção e café */
  const paraMeta = (e, b) => consertos(e, b).concat(cafesNela(e, b));
  /* o café que vale é o que a pessoa marcou. Quem não marcou nenhum fica com o do horário do turno */
  const cafeMarcado = (e, id, ate) => cafesDe(e, { id }, ate).some(([i, f]) => f - i >= MIN) || e.pausas_jantar.some(p => p.sessao_id === id && p.para === 'café');
  const cafesDela = (e, s, a, b) => (cafeMarcado(e, s.id, b) ? cafesDe(e, s, b) : cafes(s.turno_id, a, b));
  /* tempo trabalhando: fora café e manutenção. Não é o da meta, que é fixa (ver tempoDaMeta). Com 'maquina', só tira o café: é a hora que a injetora esteve com a pessoa */
  const tempoUtil = (e, s, a, b, modo) => semIntervalos(a, b, cafesDela(e, s, a, b).concat(modo === 'maquina' ? [] : consertos(e, b)));
  const somaTrechos = (e, s, ate, modo) => s.trechos.reduce((n, x) => n + tempoUtil(e, s, x.i, x.f == null ? ate : x.f, modo), 0);
  /* o cronômetro da tela: para no café, no almoço e na manutenção */
  const cronometro = (e, s, ate) => s.trechos.reduce((n, x) => n + semIntervalos(x.i, x.f == null ? ate : x.f, paraMeta(e, x.f == null ? ate : x.f)), 0);
  /* quanto a injetora ficou em manutenção enquanto esteve com esta pessoa. Manutenção na vez do colega fica com o colega */
  const tempoConserto = (e, s, ate) => s.trechos.reduce((n, x) => { const f = x.f == null ? ate : x.f; return n + Math.max(0, f - x.i) - semIntervalos(x.i, f, consertos(e, f)); }, 0);
  /* ---------- pausa ----------
     Na tela o nome é outro: o botão é 'Ausente' e o estado é 'Operador ausente'.
     A máquina parou e a pessoa continua com ela: troca de molde, falta de borracha. A meta não para, então a pausa fica fora dos intervalos de cima e derruba a
     porcentagem sozinha. O café mora na mesma tabela, mas não é pausa: ele não entra em nenhuma destas contas. O que virou manutenção no meio é contado como manutenção, e não entra duas vezes. */
  const paradaAberta = (e, s) => (s && s.situacao === 'rodando' && e.paradas_maquina.find(p => !p.finalizado_em && p.sessao_id === s.id)) || null;
  const paradasDe = (e, s, ate) => doTempo(e.paradas_maquina.filter(p => p.sessao_id === s.id && !ehCafe(p)), ate);
  const tempoParada = (e, s, ate) => { const l = paradasDe(e, s, ate); return l.length ? semIntervalos(0, ate, consertos(e, ate)) - semIntervalos(0, ate, consertos(e, ate).concat(l)) : 0; };
  /* as pausas somadas por motivo, a que mais segurou a máquina primeiro: [motivo, tempo, quantas] */
  const motivoDe = p => (p.motivo === 'Outro' && p.detalhe) || p.motivo;
  function porMotivo(l, ate) { const m = new Map(); for (const p of l) { const k = motivoDe(p), x = m.get(k) || [k, 0, 0]; x[1] += Math.max(0, (p.finalizado_em ? ms(p.finalizado_em) : ate) - ms(p.iniciado_em)); x[2]++; m.set(k, x); } return [...m.values()].sort((a, b) => b[1] - a[1]); }
  /* as pausas desta pessoa, já somadas. Menos de um minuto foi toque sem querer */
  const pausasDe = (e, s, ate) => porMotivo(e.paradas_maquina.filter(p => p.sessao_id === s.id && !ehCafe(p) && Math.min(ate, p.finalizado_em ? ms(p.finalizado_em) : ate) - ms(p.iniciado_em) >= MIN), ate);
  /* a pausa acaba, no mais tardar, quando a pessoa sai da máquina */
  const cortaParadas = (e, s, t) => { for (const p of e.paradas_maquina) if (p.sessao_id === s.id && !(p.finalizado_em && ms(p.finalizado_em) <= t)) p.finalizado_em = iso(Math.max(ms(p.iniciado_em), t)); };
  /* com a máquina parada não sai injetada nem gasta borracha: é por este tempo que se mede o ritmo */
  const tempoRodando = (e, s, a, b) => semIntervalos(a, b, cafesDela(e, s, a, b).concat(paraMeta(e, b), paradasDe(e, s, b)));
  /* de quando vale a próxima contagem desta pessoa: o último apontamento, ou a hora em que ela pegou a máquina */
  function contaDesde(e, s) {
    const k = emenda(s.trechos).pop(), meus = e.apontamentos_hora.filter(a => a.sessao_id === s.id);
    return Math.max(k.i, meus.length ? ms(meus[meus.length - 1].registrado_em) : 0);
  }
  /* saiu e voltou em menos de cinco minutos: foi toque sem querer, ou mudou de ideia. Para o hora a hora a pessoa não parou, e a hora dela continua correndo */
  const VOLTOU = 5 * MIN, emenda = l => l.reduce((r, x) => { const u = r[r.length - 1]; if (u && u.f != null && x.i - u.f < VOLTOU) u.f = x.f; else r.push({ i: x.i, f: x.f }); return r; }, []);
  /* a contagem de quem parou mesmo: almoço, troca ou fim do turno. l: os trechos já emendados */
  const PARA = ['pausa', 'fim'], parouAli = (l, a) => PARA.includes(a.tipo) && !l.some(x => ms(a.registrado_em) >= x.i && ms(a.registrado_em) < (x.f == null ? Infinity : x.f));

  /* ---------- a meta de cada hora ----------
     A meta por hora que o Admin põe é fixa: cada quadradinho é uma hora e vale a meta inteira. Contar até 15 minutos antes não desconta. Só café, almoço e manutenção param o
     relógio: a hora que teve um deles vale a meta sem o tempo dele. O pedaço de quem parou, trocou ou encerrou fica num quadradinho só dele e vale pelos minutos dele: nunca soma na hora anterior.
     Quem passou muito da hora sem contar também vale pelo tempo: senão bastaria contar de duas em duas horas para dobrar o desempenho. 'cada' é de quantos em quantos minutos a contagem é cobrada.
     Devolve quanto tempo de meta vale cada contagem desta pessoa */
  const semParar = (e, a, b) => semIntervalos(a, b, paraMeta(e, b)), FECHA = 0.75, PASSA = 1.25;
  /* a contagem fecha o quadradinho no último quarto da hora, e o relógio dela não anda no café. Passou uma hora no relógio da parede, fecha de qualquer jeito: duas horas nunca viram um quadradinho só */
  const fechaAli = (e, a, b, hora) => b - a >= hora || semIntervalos(a, b, cafesNela(e, b)) >= hora * FECHA;
  /* mf 1: contada já com a meta fixa. As de antes fechavam o quadradinho sempre, a qualquer minuto, e o relógio começava de novo nelas */
  const noMeio = a => a.tipo === 'caixa' || (a.tipo === 'hora' && a.mf === 1);
  const metaAte = (e, s, t) => s.meta_hora * semParar(e, contaDesde(e, s), t) / HORA; /* o que cabe da última contagem até este instante: é com isso que a tela desconfia do número digitado */
  function tempoDaMeta(e, id) {
    const r = new Map(), s = sessao(e, id), h = s ? null : encerrado(e, id), tr = emenda(s ? s.trechos : ((h && h.trechos) || []).map(([i, f]) => ({ i, f }))), /* uma contagem só para o turno todo, lançada depois: o almoço no meio dela não conta */ vaos = tr.slice(1).map((x, k) => [tr[k].f, x.i]); let base = null, fim = null, ja = 0;
    for (const a of e.apontamentos_hora) if (a.sessao_id === id) {
      const hora = (a.cada || 60) * MIN, i = ms(a.desde_em), f = ms(a.registrado_em), p = Math.max(0, semIntervalos(i, f, paraMeta(e, f).concat(vaos))), segue = base != null && i >= fim && i - fim < VOLTOU; if (!segue) { base = i; ja = 0; } fim = f;
      /* contou no meio da hora: soma nela, e o quadradinho continua aberto. Parou e voltou logo em seguida é a mesma coisa */
      const parou = parouAli(tr, a), conta = a.tipo === 'hora' || (PARA.includes(a.tipo) && !parou); if ((noMeio(a) || (conta && !parou && a.tipo !== 'hora')) && !fechaAli(e, base, f, hora)) { r.set(a, p); ja += p; continue; }
      /* parou logo depois de contar, sem nada novo: esses minutos não são hora de ninguém */
      const real = ja + p; if (parou && !ja && !a.injetadas && !a.refugo && real < VOLTOU) { r.set(a, 0); base = null; continue; }
      /* contou antes de a hora fechar: o que falta no relógio entra na meta, o que a máquina ficou em conserto não */
      const cheia = real <= hora * PASSA && (parou ? real >= hora - 5 * MIN : conta && real >= hora), adiantou = conta && fechaAli(e, base, f, hora) ? Math.max(0, hora - (f - base)) : 0, v = cheia ? hora : real + adiantou;
      r.set(a, Math.max(0, v - ja)); base = null;
    }
    return r;
  }

  /* hora a hora como a pessoa enxerga: uma casa por hora. O que ela contou no meio da hora soma na casa daquela hora, sem criar outra e sem adiar o aviso.
     No último quarto da hora a contagem fecha a casa, porque ali já vale como o apontamento.
     O que a pessoa contou ao parar para o almoço, passar a máquina ou encerrar é uma casa só dela, marcada em 'parou': o hora a hora não soma com ela. */
  function casas(e, id, trechos, min) {
    const tr = emenda(trechos), feitas = []; let c = null, k = -1, base = tr.length ? tr[0].i : 0; const fecha = () => { if (c) { feitas.push(c); base = ms(c.registrado_em); } c = null; };
    for (const a of e.apontamentos_hora) if (a.sessao_id === id) {
      const t = ms(a.registrado_em), n = tr.findIndex(x => t <= (x.f == null ? Infinity : x.f)), parou = parouAli(tr, a); if (n > k && n >= 0) { fecha(); k = n; base = Math.max(base, tr[n].i); }
      /* parou logo depois de contar, sem nada novo: não vira casa. A anterior vai até a hora em que ela saiu */
      const u = !c && feitas[feitas.length - 1], colada = u && ms(u.registrado_em) === base; if (parou && !c && !a.injetadas && !a.refugo && t - base < VOLTOU) { if (colada) { u.ate_em = a.registrado_em; u.duracao_ms += a.duracao_ms; } base = t; continue; }
      /* acerto feito na conferência do fim do turno, com a pessoa já parada: é da última contagem dela */
      if (parou && colada && t === base) { u.injetadas += a.injetadas; u.refugo += a.refugo; u.qtd_pecas += a.qtd_pecas; u.duracao_ms += a.duracao_ms; if (a.motivo) u.motivos.push(a.motivo); continue; }
      if (!c) c = { desde_em: a.desde_em, injetadas: 0, refugo: 0, qtd_pecas: 0, duracao_ms: 0, meta_hora: a.meta_hora, motivos: [], caixas: 0 }; if (parou) { c.parou = a.tipo; if (a.para) c.para = a.para; }
      c.registrado_em = a.registrado_em; c.injetadas += a.injetadas; c.refugo += a.refugo; c.qtd_pecas += a.qtd_pecas; c.duracao_ms += a.duracao_ms; if (a.motivo) c.motivos.push(a.motivo); if (a.tipo === 'caixa') c.caixas++;
      if (!(noMeio(a) || (PARA.includes(a.tipo) && !parou)) || fechaAli(e, base, t, min * MIN)) fecha();
    }
    const u = tr[tr.length - 1]; if (u && k < tr.length - 1) { fecha(); base = Math.max(base, u.i); } return { feitas, aberta: c, base };
  }
  const relogioHora = (e, s, min) => casas(e, s.id, s.trechos, min).base;
  /* quem esqueceu de fechar diz até que horas produziu: a conta para ali, nunca antes do último apontamento */
  const corta = (e, s, t, fim) => (fim ? Math.max(contaDesde(e, s), Math.min(t, ms(fim))) : t);

  /* ---------- totais ---------- */
  function totais(e, id) {
    const t = { injetadas: 0, refugo: 0, pecas: 0, boas: 0, esperado: 0, duracao: 0, n: 0, ultimo: null, caixas: 0 };
    for (const a of e.apontamentos_hora) if (a.sessao_id === id) { t.injetadas += a.injetadas; t.refugo += a.refugo; t.pecas += a.qtd_pecas; t.esperado += (a.meta_hora || 0) * a.duracao_ms / HORA; t.duracao += a.duracao_ms; t.n++; t.ultimo = a; }
    t.boas = Math.max(0, t.pecas - t.refugo);
    for (const c of e.historico_caixas) if (c.sessao_id === id) t.caixas++;
    return t;
  }
  /* ---------- contador único ----------
     Cada injetada é contada uma vez só. A caixa leva tudo o que foi apontado desde a última caixa mais o que a pessoa conta na hora de fechar,
     e a contagem recomeça do zero: o próximo hora a hora conta dali para a frente.
     O que ainda está fora de caixa passa de uma pessoa para a outra, porque a caixa é da injetora. */
  function caixaAberta(e, op, sid) {
    /* produção lançada depois não mexe na caixa que está aberta agora */ const l = e.apontamentos_hora.filter(a => a.op === op && !a.lancado).map(a => [ms(a.registrado_em), 0, a]).concat(e.historico_caixas.filter(c => c.op === op).map(c => [ms(c.fechado_em), 1, c])).sort((x, y) => x[0] - y[0] || x[1] - y[1]), r = (e.resto && e.resto[op]) || { inj: 0, ref: 0 }; let inj = r.inj, ref = r.ref, minhas = 0, minhasRef = 0;
    /* quem fecha a caixa no meio da hora põe nela o que ainda vai apontar: a conta fica devendo até a próxima contagem, e nunca além dela */
    for (const [, caixa, x] of l) { if (caixa) { inj -= x.injetadas; ref -= x.refugo; minhas = Math.min(0, inj); minhasRef = 0; } else { inj = Math.max(0, inj + x.injetadas); ref = Math.max(0, ref + x.refugo); if (x.sessao_id === sid) { minhas += x.injetadas; minhasRef += x.refugo; } } }
    return { inj, ref, minhas, minhasRef };
  }
  /* Contagem de quando a caixa ainda entrava na produção. Se ela não cabe no tempo que levou, e o número digitado na caixa menos o que o turno já tinha contado cabe, quem fechou digitou o
     total do turno: o que foi feito é só essa diferença, e a caixa tem o que estava aberto nela mais isso */
  function caixaErrada(e, a) {
    if (a.tipo !== 'caixa' || !(a.injetadas > 0)) return null; const c = e.historico_caixas.find(x => x.sessao_id === a.sessao_id && x.fechado_em === a.registrado_em); if (!c) return null;
    const antes = e.apontamentos_hora.filter(x => x.sessao_id === a.sessao_id && ms(x.registrado_em) < ms(a.registrado_em)), ja = antes.reduce((n, x) => n + x.injetadas, 0), jaRef = antes.reduce((n, x) => n + x.refugo, 0), certo = c.injetadas - ja, meta = (a.meta_hora || 0) * a.duracao_ms / HORA, cabe = n => n - meta < 10 || n < meta * 1.5;
    if (!(meta > 0) || certo < 0 || certo >= a.injetadas || cabe(a.injetadas) || !cabe(certo) || c.injetadas - (a.injetadas - certo) <= 0) return null; const ref = a.refugo > 0 && c.refugo >= jaRef ? Math.min(a.refugo, c.refugo - jaRef) : a.refugo;
    return { caixa: c, ja, certo, ref, naCaixa: c.injetadas - (a.injetadas - certo), refCaixa: c.refugo - (a.refugo - ref) };
  }
  /* Nº da caixa, que é o da etiqueta: 01, 02, 03… corrido, uma conta por injetora. A que veio de outra injetora traz o número de lá, e não entra na conta */
  const proximaCaixa = e => String(Math.max(e.ult_caixa || 0, 0, ...e.historico_caixas.filter(c => !c.veio).map(c => parseInt(c.caixa_num, 10) || 0)) + 1).padStart(2, '0');
  /* peças boas de cada ordem feitas nesta injetora, contando o que já saiu do estado */
  function feitasPorOrdem(e) { const f = Object.assign({}, e.antes); for (const a of e.apontamentos_hora) f[a.op] = (f[a.op] || 0) + a.qtd_pecas - a.refugo; return f; }
  /* borracha: o que entrou nesta passagem pela máquina e o que a pessoa gastou no total */
  const kgTrecho = s => { let n = 0; for (const b of s.borracha) { if (b.tipo === 'recebeu') n = b.kg; else if (b.tipo === 'colocou') n += b.kg; else n = 0; } return arred(n, 2); };
  function kgUsado(s, sobraAgora) {
    let usado = 0, dentro = 0;
    for (const b of s.borracha) { if (b.tipo === 'recebeu') dentro = b.kg; else if (b.tipo === 'colocou') dentro += b.kg; else { usado += dentro - b.kg; dentro = 0; } }
    if (sobraAgora != null) usado += dentro - sobraAgora;
    return Math.max(0, arred(usado, 2));
  }
  /* ---------- trocar a borracha no meio ----------
     A que estava dando defeito sai ('tirou') e entra outra, sem parar a produção nem a conta da pessoa. Dali em diante a conta da borracha recomeça com a nova. tirouEm: desde quando vale a que está na
     máquina. parteDepois: de uma contagem que atravessa a troca, o pedaço feito com a de agora */
  const entrouB = b => b.tipo === 'recebeu' || b.tipo === 'colocou', tirouEm = s => { const k = s.trechos[s.trechos.length - 1].i; return s.borracha.reduce((u, b) => (b.tipo === 'tirou' && b.t > u ? b.t : u), k); };
  const parteDepois = (i, f, de) => (i >= de || f <= i ? 1 : Math.max(0, f - de) / (f - i));
  /* ---------- lote ----------
     Cada borracha que entra diz o lote dela. O que foi feito entre duas horas leva os lotes que estavam na máquina nesse tempo, na ordem em que entraram: "N-605 / N-610" */
  const SEPARA = ' / ';
  function lotesDe(s, a, b) {
    const l = (s.borracha || []).filter(entrouB), lt = x => x.lote || s.lote_mp, antes = l.filter(x => x.t <= a).pop(), no = l.filter(x => x.t > a && x.t < b);
    return [...new Set((antes ? [antes] : no.length ? [] : l.slice(0, 1)).concat(no).map(lt).concat(l.length ? [] : s.lote_mp).filter(Boolean))];
  }
  /* as entradas de antes desta versão não diziam o lote: até aqui era um só */
  const marcaLotes = s => { for (const b of s.borracha) if (entrouB(b) && !b.lote && s.lote_mp) b.lote = s.lote_mp; };
  /* o lote em uso estava escrito errado: muda o da borracha que está na máquina, e não cria outro */
  const fixaLote = (s, v) => { const n = String(v || '').trim(); if (!n || n === s.lote_mp) return; marcaLotes(s); const u = s.borracha.filter(entrouB).pop(); if (u) u.lote = n; s.lote_mp = n; };
  /* desde quando esta caixa estava sendo enchida: a última que fechou desta ordem, ou o começo da pessoa */
  const desdeCaixa = (e, s, t) => Math.max(s.trechos[0].i, ...e.historico_caixas.filter(c => c.op === s.op && ms(c.fechado_em) < t).map(c => ms(c.fechado_em)));
  const lotesDaCaixa = (e, s, t) => lotesDe(s, desdeCaixa(e, s, t), t).join(SEPARA);
  /* livro da borracha da injetora: só o que foi pesado e o que foi colocado. O máximo que pode sobrar é o que havia na última pesagem mais o que entrou depois */
  const desdeAPesagem = e => { const i = e.livro.map(x => x.tipo).lastIndexOf('pesou'); return i < 0 ? [] : e.livro.slice(i); }, tetoBorracha = (e, s) => arred(Math.max(kgTrecho(s), desdeAPesagem(e).reduce((n, x) => n + x.kg, 0)), 2);
  /* ---------- peso da peça ----------
     Começa no cadastro da ordem e muda de dois jeitos: alguém ajusta a máquina e pesa uma injetada, ou a balança da troca mostra que o gasto
     de verdade é outro. Cada peso vale dali para a frente; o que já foi injetado fica com o que valia na hora. */
  const doProduto = (e, s) => e.pesos.filter(p => p.peca === s.peca && p.material === s.material), pesosDe = (e, s) => doProduto(e, s).filter(p => p.vale);
  function pesoEm(e, s, t, base) { const l = pesosDe(e, s); let kg = base > 0 ? base : l.length ? l[0].kg : null; for (const p of l) if (p.t <= t) kg = p.kg; return kg; }
  function pesoMedio(e, s, a, b, base) {
    const meio = pesosDe(e, s).filter(p => p.t > a && p.t < b); if (!meio.length) return pesoEm(e, s, a, base);
    let n = 0, i = a; for (const p of meio) { n += (p.t - i) * pesoEm(e, s, i, base); i = p.t; } return (n + (b - i) * pesoEm(e, s, i, base)) / (b - a);
  }
  /* na troca ninguém precisa pesar: sobra o que entrou menos o que foi injetado. 'inj' é o que a pessoa acabou de contar e ainda não foi gravado */
  function sobraPelaConta(e, s, t, inj, base) {
    if (!(pesoEm(e, s, t, base) > 0)) return null; const de = tirouEm(s), meus = e.apontamentos_hora.filter(a => a.sessao_id === s.id && ms(a.registrado_em) > de), gasto = (pecas, i, f) => pecas * parteDepois(i, f, de) * pesoMedio(e, s, Math.max(i, de), f, base);
    return Math.max(0, arred(kgTrecho(s) - meus.reduce((n, a) => n + gasto(a.qtd_pecas, ms(a.desde_em), ms(a.registrado_em)), 0) - gasto(inj * s.cavidades, contaDesde(e, s), t), 1));
  }
  /* no fim do turno a balança diz quanto a máquina gastou desde a última pesagem, somando todos que passaram por ela. Até 3% de diferença é folga da pesagem e nada muda; até 20%, o gasto real passa a valer dali para a frente.
     Mais que isso pode ser peso digitado errado ou borracha que ninguém lançou: só vale se a pesagem seguinte disser a mesma coisa. */
  function aprende(e, s, t, sobra, base) {
    const l = desdeAPesagem(e); if (!l.length) return; const de = l[0].t, meus = e.apontamentos_hora.filter(a => ms(a.registrado_em) > de), parte = a => parteDepois(ms(a.desde_em), ms(a.registrado_em), de), inj = Math.round(meus.reduce((n, a) => n + a.injetadas * parte(a), 0)), pecas = meus.reduce((n, a) => n + a.qtd_pecas * parte(a), 0), real = l.reduce((n, x) => n + x.kg, 0) - sobra;
    if (inj < 15 || pecas <= 0 || !(real >= 2) || meus.some(a => a.peca !== s.peca || a.material !== s.material)) return;
    const conta = meus.reduce((n, a) => n + a.qtd_pecas * parte(a) * (pesoMedio(e, s, Math.max(ms(a.desde_em), de), ms(a.registrado_em), base) || 0), 0), f = conta > 0 ? real / conta : 0, kg = arred(!f ? real / pecas : pesoEm(e, s, t, base) * (Math.abs(f - 1) <= 0.03 ? 1 : f), 6), ult = doProduto(e, s).pop();
    const vale = !f || Math.abs(f - 1) <= 0.2 || !!(ult && !ult.vale && Math.abs(kg / ult.kg - 1) <= 0.08);
    e.pesos.push({ t, peca: s.peca, material: s.material, kg, por: 'balanca', vale, operador: s.operador, turno: s.turno, inj, real: arred(real, 2), conta: arred(conta, 2) });
  }
  /* borracha que deve ter na máquina agora: do que entrou nesta passagem sai o gasto das peças apontadas.
     Depois do último apontamento a conta segue no ritmo da pessoa; o próximo apontamento ou a próxima pesagem corrige. */
  function borrachaAgora(e, s, t, kgPeca) {
    const de = tirouEm(s), daqui = s.borracha.filter(b => b.t >= de && entrouB(b)), entrou = kgTrecho(s), semNada = s.borracha.length > 0 && s.borracha[s.borracha.length - 1].tipo === 'tirou';
    if (s.situacao !== 'rodando' || !(pesoEm(e, s, t, kgPeca) > 0)) return { entrou, kg: null, de, semNada };
    const meus = e.apontamentos_hora.filter(a => a.sessao_id === s.id && ms(a.registrado_em) > de), tt = totais(e, s.id), ult = Math.max(contaDesde(e, s), de), rodou = e.apontamentos_hora.reduce((n, a) => (a.sessao_id === s.id ? n + tempoRodando(e, s, ms(a.desde_em), ms(a.registrado_em)) : n), 0), ritmo = tt.injetadas > 0 && rodou > MIN ? tt.injetadas / rodou : (s.meta_hora || 0) / HORA;
    const resta = ate => {
      let n = 0; for (const b of daqui) if (b.t <= ate) n += b.kg;
      for (const a of meus) { const i0 = ms(a.desde_em), i = Math.max(i0, de), f = ms(a.registrado_em); if (ate > i || ate >= f) n -= a.qtd_pecas * parteDepois(i0, f, de) * (ate >= f ? pesoMedio(e, s, i, f, kgPeca) : pesoMedio(e, s, i, ate, kgPeca) * (ate - i) / (f - i)); }
      return ate > ult ? n - ritmo * tempoRodando(e, s, ult, ate) * s.cavidades * pesoMedio(e, s, ult, ate, kgPeca) : n;
    };
    const cheia = daqui[daqui.length - 1], kg = Math.max(0, resta(t)), porInj = pesoEm(e, s, t, kgPeca) * s.cavidades;
    return { entrou, kg, topo: Math.max(kg, cheia ? Math.max(cheia.kg, resta(cheia.t)) : 0, 0.1), injetadas: Math.floor(kg / porInj + 1e-6), acaba: ritmo > 0 ? t + kg / porInj / ritmo : null, porInj, feitas: Math.round(meus.reduce((n, a) => n + a.injetadas * parteDepois(ms(a.desde_em), ms(a.registrado_em), de), 0)), depois: t > ult ? ritmo * tempoRodando(e, s, ult, t) : 0, ult, de, semNada };
  }
  /* o que foi pesado por último nesta injetora, por quem parou ou encerrou */
  function sobraNaMaquina(e) {
    const l = e.producoes_ativas.flatMap(p => p.borracha).concat(e.historico_turnos.concat(...(e.mexidas || []).map(m => (m.linhas && m.linhas.historico_turnos) || [])).map(h => ({ t: ms(h.finalizado_em), tipo: 'sobrou', kg: h.peso_sobra_mp }))).filter(b => b.tipo === 'sobrou' && b.kg != null).sort((a, b) => a.t - b.t); return l.length ? l[l.length - 1].kg : null;
  }

  /* ---------- como a injetora passou o dia ----------
     Pedaço por pedaço, de 'de' até agora, um estado por vez: rodando, em pausa, em almoço, em manutenção ou sem operador. É o mesmo estado que o Máquinas ao vivo
     mostra. Almoço só conta quando ninguém assumiu: se o colega pegou a máquina, ela estava rodando. Turno que acabou e ninguém encerrou para de contar no fim dele. */
  /* comDono: diz também de que turno é cada pedaço (o) e de qual produção (p). É de quem estava com a injetora; parada para a refeição, de quem parou; sem ninguém, do turno que estava no horário. Assim cada minuto é de um
     turno só, mesmo no cruzamento do almoço, e a soma dos turnos dá o dia */
  const noHorario = m => { const x = (m - meiaNoite(m)) / MIN; return TURNOS.filter(u => (x >= u.entra && x < u.sai) || (x + 1440 >= u.entra && x + 1440 < u.sai)).map(u => u.id); };
  function estadosDoDia(e, de, t, comDono) {
    const roda = [], fora = [], fim = s => (t - fimDoTurno(s) > 30 * MIN ? Math.max(fimDoTurno(s), s.trechos[s.trechos.length - 1].i) : t), cobre = (l, m) => l.some(([a, b]) => m >= a && m < b), dono = (l, m) => { let r = null; for (const x of l) if (m >= x[0] && m < x[1] && (!r || x[0] > r[0])) r = x; return r; };
    for (const s of e.producoes_ativas) { s.trechos.forEach((x, k) => { roda.push([x.i, x.f == null ? fim(s) : x.f, s.turno_id, s.id]); if (k) fora.push([s.trechos[k - 1].f, x.i, s.turno_id, s.id]); }); if (s.situacao === 'pausada') fora.push([ms(s.pausada_em), Math.min(t, Math.max(ms(s.pausada_em), fimDoTurno(s))), s.turno_id, s.id]); }
    for (const h of e.historico_turnos) (h.trechos || []).forEach(([i, f], k, l) => { roda.push([i, f, h.turno_id, h.id]); if (k) fora.push([l[k - 1][1], i, h.turno_id, h.id]); });
    const mnt = consertos(e, t), par = doTempo(e.paradas_maquina.filter(p => !ehCafe(p)), t), caf = cafesNela(e, t), pts = [...new Set([de, t].concat(...roda.concat(fora).map(x => x.slice(0, 2)), ...mnt, ...par, ...caf, comDono ? TURNOS.flatMap(u => [-1, 0, 1].flatMap(d => [u.entra, u.sai].map(m => meiaNoite(de + d * DIA) + m * MIN))) : []))].filter(x => x >= de && x <= t).sort((a, b) => a - b), l = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const m = (pts[i] + pts[i + 1]) / 2, noCafe = !cobre(mnt, m) && cobre(roda, m) && cobre(caf, m), k = cobre(mnt, m) ? 'manutencao' : noCafe ? 'almoco' : cobre(roda, m) ? (cobre(par, m) ? 'pausa' : 'roda') : cobre(fora, m) ? 'almoco' : 'vazia', u = l[l.length - 1]; let o, p; if (comDono) { const w = dono(roda, m) || dono(fora, m); if (w) [, , o, p] = w; else { const h = noHorario(m); p = null; o = u && (h.includes(u.o) || !h.length) ? u.o : h[0] || (TURNOS[0] || {}).id; } }
      if (u && u.k === k && u.o === o && u.p === p) { u.f = pts[i + 1]; if (noCafe) u.cafe = 1; } else l.push(Object.assign({ k, i: pts[i], f: pts[i + 1] }, comDono ? { o, p } : {}, noCafe ? { cafe: 1 } : {}));
    }
    /* os minutos entre um sair e o outro assumir são da troca, não de almoço nem de máquina sem ninguém */
    const r = []; l.forEach((x, i) => { const u = r[r.length - 1], troca = (x.k === 'almoco' || x.k === 'vazia') && !x.cafe && x.f - x.i < 5 * MIN && i + 1 < l.length; if (troca && !u) { l[i + 1].i = x.i; return; } if (u && (troca || (u.k === x.k && u.o === x.o && u.p === x.p))) u.f = x.f; else r.push(x); });
    return r;
  }
  const somaEstados = l => l.reduce((s, x) => { s[x.k] += x.f - x.i; return s; }, { roda: 0, pausa: 0, almoco: 0, manutencao: 0, vazia: 0 });

  /* quem esteve na injetora entre duas horas. Menos de um minuto é só o arredondamento da troca. A que foi lançada depois, num dia que já saiu daqui, segue ocupando o horário dela por três dias:
     é o que não deixa a mesma produção entrar duas vezes, por dois tablets */
  const lancadas = e => (e.mexidas || []).filter(m => m.q === 'lancou' && m.tr && !encerrado(e, m.turno)).map(m => ({ id: m.turno, operador: m.dono, l: m.tr })), soltaHora = (e, id) => { for (const m of e.mexidas || []) if (m.turno === id) delete m.tr; };
  const ocupadaEntre = (e, a, b, menos) => e.producoes_ativas.map(s => ({ id: s.id, operador: s.operador, l: s.trechos.map(x => [x.i, x.f == null ? Infinity : x.f]) })).concat(e.historico_turnos.map(h => ({ id: h.id, operador: h.operador, l: h.trechos || [] })), lancadas(e)).filter(x => x.id !== menos).flatMap(x => x.l.filter(([i, f]) => Math.min(f, b) - Math.max(i, a) >= MIN).map(([i, f]) => ({ id: x.id, operador: x.operador, i, f }))).sort((p, q) => p.i - q.i);
  /* ---------- desfazer o último passo ----------
     Tocou errado ou mudou de ideia: a injetora volta a ser como era antes do último passo, como se ele não tivesse acontecido. Só vale para o último, e por pouco tempo: se já fizeram outra
     coisa depois, quem acerta é o Corrigir. Fica guardado só o que o passo mudou, do jeito que estava. Chamado e coleta de parâmetros não mexem na produção, então não fecham a porta */
  const PASSOS = { iniciar_producao: 15, apontar: 15, pausar_producao: 10, retomar_producao: 10, fechar_caixa: 15, colocar_borracha: 15, trocar_borracha: 15, encerrar_producao: 30 }, GUARDA = ['producoes_ativas', 'apontamentos_hora', 'historico_caixas', 'historico_turnos', 'pausas_jantar', 'paradas_maquina', 'trocas_borracha'], SOLTOS = ['chamados', 'parametros', 'manutencoes_maquina_notas'], clone = x => JSON.parse(JSON.stringify(x));
  const foto = e => { const f = { n: { livro: e.livro.length, pesos: e.pesos.length } }; for (const tb of GUARDA) f[tb] = new Map((e[tb] || []).map(x => [x.id, JSON.stringify(x)])); return f; }, neutro = o => o.k === 'nada' || SOLTOS.includes(o.tb) || o.fn === 'desfazer_passo' || o.fn === 'guardar_no_app';
  function guardaPasso(e, o, f) {
    const p = { id: o.id, fn: o.fn, t: o.t, sid: o.fn === 'iniciar_producao' ? o.v.id : o.v.sessao, era: {}, veio: {} }, mais = {}; for (const tb of GUARDA) { const j = new Map((e[tb] || []).map(x => [x.id, JSON.stringify(x)])), era = [...f[tb]].filter(([id, x]) => j.get(id) !== x).map(x => JSON.parse(x[1])), veio = [...j.keys()].filter(id => !f[tb].has(id)); if (era.length) p.era[tb] = era; if (veio.length) p.veio[tb] = veio; /* a linha que saiu volta para o lugar em que estava */ const saiu = [...f[tb].keys()].map((id, i) => [id, i]).filter(([id]) => !j.has(id)); if (saiu.length) (p.saiu = p.saiu || {})[tb] = saiu; }
    for (const k of ['livro', 'pesos']) if (e[k].length > f.n[k]) mais[k] = e[k].length - f.n[k]; if (Object.keys(mais).length) p.mais = mais; if (o.v.recebeu_de) p.de = o.v.recebeu_de; e.passos = (e.passos || []).concat(p).slice(-3);
  }
  /* um aparelho com a versão de antes não sabe do desfazer: se ele fez alguma coisa depois, aparece aqui */
  const mexeuDepois = (e, p) => { const dele = tb => p.veio[tb] || []; return e.apontamentos_hora.some(a => ms(a.registrado_em) > p.t && !dele('apontamentos_hora').includes(a.id)) || e.historico_caixas.some(c => ms(c.fechado_em) > p.t && !dele('historico_caixas').includes(c.id)) || e.historico_turnos.some(h => ms(h.finalizado_em) > p.t && !dele('historico_turnos').includes(h.id)) || e.paradas_maquina.some(x => ms(x.iniciado_em) > p.t) || e.producoes_ativas.some(s => s.trechos.some(x => x.i > p.t || (x.f != null && x.f > p.t))); };
  /* o passo que ainda dá para desfazer agora, ou nada */
  const ultimoPasso = (e, t) => { const l = e.passos || [], p = l[l.length - 1]; return p && t - p.t <= PASSOS[p.fn] * MIN && !mexeuDepois(e, p) ? p : null; };
  /* ---------- o que pode ser feito ---------- */
  const nega = (codigo, erro) => ({ codigo, erro });
  function aponta(e, s, t, v, tipo) {
    const desde = contaDesde(e, s), inj = inteiro(v.injetadas), ref = inteiro(v.refugo);
    const a = { id: v.apontamento_id || v.id, sessao_id: s.id, tipo, op: s.op, peca: s.peca, turno: s.turno, operador: s.operador, maquina: s.maquina, material: s.material, cavidades: s.cavidades, qtd_pecas: inj * s.cavidades, injetadas: inj, refugo: ref, meta_hora: s.meta_hora, motivo: v.motivo || '', duracao_ms: 0, desde_em: iso(desde), registrado_em: iso(t), dia: diaDe(s), mf: 1, lote_mp: lotesDe(s, desde, t).join(SEPARA) }; if (v.cada > 0 && v.cada !== 60) a.cada = v.cada; if (tipo === 'pausa' && v.para) a.para = v.para;
    e.apontamentos_hora.push(a); refazMeta(e, s.id); return a;
  }
  /* folga: peças boas de antes. No total do turno, o refugo achado agora pode ser delas */
  function conta(s, v, folga) {
    const inj = Number(v.injetadas), ref = Number(v.refugo);
    if (!Number.isInteger(inj) || inj < 0) return nega('conta', 'Informe o número de injetadas.');
    if (!Number.isInteger(ref) || ref < 0) return nega('conta', 'Informe o refugo.');
    if (ref > inj * s.cavidades + (folga || 0)) return nega('conta', folga ? `Refugo maior que a produção: são ${inj * s.cavidades + folga} peças boas até agora.` : `Refugo maior que a produção: ${inj} injetadas dão ${inj * s.cavidades} peças.`);
    return null;
  }
  /* ---------- correção ----------
     Quem fez, o turno, a meta ou a ordem estavam errados. A produção muda junto com tudo o que foi lançado nela: hora a hora, caixas, pausas, manutenção e chamados.
     O tempo que valeu não muda. */
  const filhos = (e, id) => [].concat(...['apontamentos_hora', 'historico_caixas', 'pausas_jantar', 'manutencoes_maquina', 'paradas_maquina', 'trocas_borracha', 'chamados'].map(tb => (e[tb] || []).filter(x => x.sessao_id === id)));
  function corrige(x, l, v) {
    const i = x.trechos && x.trechos[0], tu = v.turno_id && v.turno_id !== x.turno_id ? turnoPorId(v.turno_id) : null, dia = tu && i ? diaDoTurno(tu.id, Array.isArray(i) ? i[0] : i.i) : null;
    if (v.operador) x.operador_id = v.operador_id; if (tu) { x.turno_id = tu.id; if (x.finalizado_em) { x.turno_planilha = tu.planilha; x.turno_min = doTurnoNaMaquina(tu.id); } } if (v.meta_hora > 0) x.meta_hora = v.meta_hora; if (v.ordem && x.op_id) x.op_id = v.ordem.op_id;
    for (const f of [x].concat(l)) { if (v.maquina && 'maquina' in f) f.maquina = v.maquina; if (v.ordem) for (const k of ['op', 'peca', 'material']) if (k in f) f[k] = v.ordem[k]; if (v.operador) f.operador = v.operador; if (tu) { f.turno = tu.nome; if (dia && f.dia) f.dia = dia; } if (v.meta_hora > 0 && (f.desde_em || f.fechado_em)) f.meta_hora = v.meta_hora; }
    return x;
  }
  /* o que a máquina parou no turno: manutenção e pausas. Café não é parada de máquina, como o almoço não é. As duas vão juntas nas colunas de parada, do primeiro momento parado até a última volta */
  function resumoParado(e, s, fim) {
    const cons = e.manutencoes_maquina.filter(m => s.trechos.some(x => ms(m.iniciado_em) < x.f && (m.finalizado_em ? ms(m.finalizado_em) : fim) > x.i)), minhas = e.paradas_maquina.filter(p => p.sessao_id === s.id && !ehCafe(p) && ms(p.finalizado_em) - ms(p.iniciado_em) >= MIN), parou = cons.concat(minhas), volta = parou.map(p => p.finalizado_em);
    return { manutencao_ms: tempoConserto(e, s, fim), parada_ms: tempoParada(e, s, fim), paradas: porMotivo(minhas, fim), parada_inicio: parou.length ? iso(Math.min(...parou.map(p => ms(p.iniciado_em)))) : null, parada_fim: parou.length && volta.every(Boolean) ? iso(Math.max(...volta.map(ms))) : null };
  }

  /* ---------- mudar e apagar o que já foi lançado ----------
     Quem pede é o Admin, ou alguém que mexeu direto na linha da planilha. O turno encerrado guarda a soma do que foi lançado nele, então acompanha pela
     diferença: assim funciona até quando o hora a hora dele não está mais aqui. */
  const encerrado = (e, id) => e.historico_turnos.find(h => h.id === id) || null, comoSessao = h => ({ id: h.id, turno_id: h.turno_id, situacao: 'encerrada', trechos: (h.trechos || []).map(([i, f]) => ({ i, f })) });
  function acertaTurno(h, motivo) {
    h.total_produzido = Math.max(0, h.qtd_pecas - h.refugo); if (!h.refugo) { h.motivo_refugo = 'Sem Refugo'; h.motivo_refugo_detalhe = ''; } else if (!h.motivo_refugo || h.motivo_refugo === 'Sem Refugo') { h.motivo_refugo = 'Outro'; h.motivo_refugo_detalhe = motivo || 'Não informado'; }
  }
  function somaNoTurno(e, id, d, motivo) { const h = encerrado(e, id); if (!h) return; h.injetadas += d.inj || 0; h.refugo += d.ref || 0; h.qtd_pecas += d.pecas || 0; h.duracao_ms = Math.max(0, (h.duracao_ms || 0) + (d.ms || 0)); acertaTurno(h, motivo); }
  /* manutenção para o relógio da meta: mudou a hora dela, o tempo de cada contagem por cima dela é refeito, e o das outras da mesma hora também */
  /* até a regra 2 o quadradinho fechava pelo relógio da parede, mesmo com café no meio. O que já estava fechado continua fechado, com a meta do tempo que ele teve */
  function seguraFechadas(e, id) {
    let base = null, fim = null; for (const a of e.apontamentos_hora) if (a.sessao_id === id) {
      const hora = (a.cada || 60) * MIN, i = ms(a.desde_em), f = ms(a.registrado_em); if (base == null || i < fim || i - fim >= VOLTOU) base = i; fim = f; if (f - base < hora * FECHA) continue; if (a.tipo === 'hora' && a.mf === 1 && !fechaAli(e, base, f, hora)) a.mf = 2; base = null;
    }
  }
  function refazMeta(e, id) { const h = encerrado(e, id); if (!h && !sessao(e, id)) return; for (const [x, novo] of tempoDaMeta(e, id)) { if (h) h.duracao_ms = Math.max(0, (h.duracao_ms || 0) + novo - x.duracao_ms); x.duracao_ms = novo; if (!x.mf) x.mf = 2; } }
  function refazTempos(e, a, b) {
    for (const id of new Set(e.apontamentos_hora.filter(x => ms(x.registrado_em) > a && ms(x.desde_em) < b).map(x => x.sessao_id))) refazMeta(e, id);
    for (const h of e.historico_turnos) if ((h.trechos || []).some(([i, f]) => i < b && f > a)) refazParadas(e, h);
  }
  const refazParadas = (e, h) => { if (h) Object.assign(h, resumoParado(e, comoSessao(h), ms(h.finalizado_em))); };
  /* a diferença do turno entra no último apontamento. Para tirar, vai do último para trás, sem deixar nenhum abaixo de zero */
  function espalha(l, dif, tem, poe) { if (dif > 0) { if (l.length) poe(l[l.length - 1], dif); return; } for (let i = l.length - 1; i >= 0 && dif < 0; i--) { const n = Math.min(Math.max(0, tem(l[i])), -dif); if (n) poe(l[i], -n); dif += n; } }
  const inteiroBom = (n, era) => Number.isInteger(n) && (n >= 0 || n === era);
  const MUDA = {
    apontamentos_hora(e, a, n) {
      const inj = n.injetadas == null ? a.injetadas : n.injetadas, ref = n.refugo == null ? a.refugo : n.refugo, cav = n.cavidades == null ? a.cavidades : n.cavidades; if (!inteiroBom(inj, a.injetadas) || !inteiroBom(ref, a.refugo) || !(cav > 0)) return nega('conta', 'Injetadas, refugo e cavidades precisam ser números inteiros.');
      const pecas = n.qtd_pecas != null ? n.qtd_pecas : cav !== a.cavidades ? inj * cav : a.qtd_pecas + (inj - a.injetadas) * cav; if (!inteiroBom(pecas, a.qtd_pecas)) return nega('conta', 'As peças precisam ser um número inteiro.'); if (ref > Math.max(0, pecas) && (ref !== a.refugo || pecas !== a.qtd_pecas)) return nega('conta', `Refugo maior que a produção: são ${Math.max(0, pecas)} peças.`);
      if (n.motivo != null) a.motivo = n.motivo; somaNoTurno(e, a.sessao_id, { inj: inj - a.injetadas, ref: ref - a.refugo, pecas: pecas - a.qtd_pecas }, a.motivo); Object.assign(a, { injetadas: inj, refugo: ref, cavidades: cav, qtd_pecas: pecas });
    },
    historico_turnos(e, h, n) {
      const inj = n.injetadas == null ? h.injetadas : n.injetadas, ref = n.refugo == null ? h.refugo : n.refugo, cav = n.cavidades == null ? h.cavidades : n.cavidades, meus = e.apontamentos_hora.filter(a => a.sessao_id === h.id); if (!inteiroBom(inj, h.injetadas) || !inteiroBom(ref, h.refugo) || !(cav > 0)) return nega('conta', 'Injetadas, refugo e cavidades precisam ser números inteiros.');
      const cavDe = a => (a.cavidades === h.cavidades ? cav : a.cavidades), novas = meus.map(a => ({ a, inj: a.injetadas, ref: a.refugo, cav: cavDe(a), pecas: cavDe(a) === a.cavidades ? a.qtd_pecas : a.injetadas * cavDe(a) }));
      espalha(novas, inj - h.injetadas, x => x.inj, (x, d) => { x.inj += d; x.pecas += d * x.cav; }); let pecas = novas.length ? h.qtd_pecas + novas.reduce((s, x) => s + x.pecas - x.a.qtd_pecas, 0) : cav !== h.cavidades ? inj * cav : h.qtd_pecas + (inj - h.injetadas) * cav;
      if (n.qtd_pecas != null) { if (!inteiroBom(n.qtd_pecas, h.qtd_pecas)) return nega('conta', 'As peças precisam ser um número inteiro.'); if (novas.length) novas[novas.length - 1].pecas += n.qtd_pecas - pecas; pecas = n.qtd_pecas; }
      if (ref > Math.max(0, pecas) && (ref !== h.refugo || pecas !== h.qtd_pecas)) return nega('conta', `Refugo maior que a produção: são ${Math.max(0, pecas)} peças.`);
      let falta = ref - h.refugo; if (falta > 0) { for (let i = novas.length - 1; i >= 0 && falta > 0; i--) { const cabe = Math.min(falta, Math.max(0, novas[i].pecas - novas[i].ref)); novas[i].ref += cabe; falta -= cabe; } } else espalha(novas, falta, x => x.ref, (x, d) => { x.ref += d; });
      for (const x of novas) Object.assign(x.a, { injetadas: x.inj, refugo: x.ref, cavidades: x.cav, qtd_pecas: x.pecas }); Object.assign(h, { injetadas: inj, refugo: ref, cavidades: cav, qtd_pecas: pecas });
      for (const k of ['motivo_refugo', 'motivo_refugo_detalhe', 'peso_mp', 'peso_sobra_mp', 'lote_mp', 'lote_arame', 'refugo_arame', 'motivo_parada', 'parada_detalhe', 'hora_extra', 'hora_extra_detalhe']) if (n[k] != null) h[k] = n[k]; /* mudaram a hora extra na planilha: vale o que está escrito lá */ if (n.hora_extra != null || n.hora_extra_detalhe != null) delete h.extra; acertaTurno(h);
    },
    historico_caixas(e, c, n) {
      const inj = n.injetadas == null ? c.injetadas : n.injetadas, ref = n.refugo == null ? c.refugo : n.refugo; if (!Number.isInteger(inj) || !(inj > 0) || !Number.isInteger(ref) || ref < 0) return nega('conta', 'A caixa precisa de um número inteiro de injetadas.'); if (ref > inj * c.cavidades) return nega('conta', `Refugo maior que a caixa: são ${inj * c.cavidades} peças.`);
      Object.assign(c, { injetadas: inj, refugo: ref, qtd_pecas: inj * c.cavidades }); for (const k of ['caixa_num', 'lote_mp', 'lote_arame']) if (n[k] != null) c[k] = n[k];
    },
    paradas_maquina(e, p, n, t) {
      const i = n.iniciado_em || p.iniciado_em, f = n.finalizado_em || p.finalizado_em, s = sessao(e, p.sessao_id), h = encerrado(e, p.sessao_id), er = horaRuim(i, f, t); if (er) return er;
      const de = s ? s.trechos[0].i : h && h.trechos && h.trechos.length ? h.trechos[0][0] : null, ate = h ? ms(h.finalizado_em) : null; if ((de != null && ms(i) < de - MIN) || (ate != null && f && ms(f) > ate + MIN)) return nega('hora', `O horário precisa ficar dentro do turno, das ${hm(de)} às ${ate ? hm(ate) : 'agora'}.`);
      Object.assign(p, { iniciado_em: i, finalizado_em: f }); if (n.motivo) p.motivo = n.motivo; if (n.detalhe != null) p.detalhe = n.detalhe; refazParadas(e, h); refazMeta(e, p.sessao_id);
    },
    manutencoes_maquina(e, m, n, t) {
      const i = n.iniciado_em || m.iniciado_em, f = n.finalizado_em || m.finalizado_em, er = horaRuim(i, f, t); if (er) return er; const de = Math.min(ms(i), ms(m.iniciado_em)), ate = Math.max(f ? ms(f) : t, m.finalizado_em ? ms(m.finalizado_em) : t);
      if (!m.finalizado_em && f && e.situacao_manual === 'manutencao') e.situacao_manual = null; const mudou = i !== m.iniciado_em || f !== m.finalizado_em; Object.assign(m, { iniciado_em: i, finalizado_em: f }); if (n.motivo) m.motivo = n.motivo; if (mudou) refazTempos(e, de, ate);
    },
    /* a troca de borracha: com o turno aberto, a conta da borracha e o lote das caixas mudam junto */
    trocas_borracha(e, x, n) {
      const s = sessao(e, x.sessao_id), kg = k => (n[k] == null ? x[k] : n[k]); if (!(kg('kg_saiu') >= 0) || !(kg('kg_entrou') >= 0)) return nega('borracha', 'Confira os quilos da troca.'); if (n.motivo === '') return nega('dados', 'Diga por que a borracha saiu.');
      if (s) { const er = corrigeBorracha(e, s, { b: ms(x.trocado_em), kg_tirou: n.kg_saiu, kg: n.kg_entrou, lote: n.lote_entrou, lote_saiu: n.lote_saiu, motivo: n.motivo, detalhe: n.detalhe }); if (er) return er; }
      for (const k of ['kg_saiu', 'kg_entrou', 'lote_saiu', 'lote_entrou', 'motivo', 'detalhe']) if (n[k] != null) x[k] = n[k];
    },
    chamados(e, c, n) { for (const k of ['motivo', 'detalhe', 'responsavel_resolveu', 'observacao_responsavel']) if (n[k] != null) c[k] = n[k]; }
  };
  /* ---------- a borracha foi lançada errada ----------
     Quilo ou lote errado, ou borracha que não entrou. 'b' é a hora do lançamento. A conta da borracha recomeça dali, e as contagens e caixas feitas com ela levam o lote certo. O que saiu ou sobrou depois
     não pode passar do que tinha entrado */
  function corrigeBorracha(e, s, v) {
    const l = s.borracha.filter(b => b.t === v.b && b.tipo !== 'sobrou'), saiu = l.find(b => b.tipo === 'tirou'), entra = l.find(entrouB); if (!l.length) return nega('sumiu', 'Este lançamento de borracha não está mais aqui. Abra de novo.');
    if (v.apagar && !saiu && entra.tipo === 'recebeu') return nega('dados', 'É a borracha que já estava na máquina no começo. Corrija o peso, ela não dá para apagar.'); if ([v.kg, v.kg_tirou].some(n => n != null && !(n >= 0)) || (!saiu && entra && entra.tipo === 'colocou' && v.kg === 0)) return nega('borracha', 'Informe quantos quilos.');
    marcaLotes(s); const era = clone(s.borracha), cx = e.historico_caixas.filter(c => c.sessao_id === s.id).map(c => [c, lotesDaCaixa(e, s, ms(c.fechado_em))]), txt = k => (v[k] == null ? null : String(v[k]).trim()); let nova = clone(s.borracha);
    /* voltou do café ou do almoço com a mesma borracha: o lote dela acompanha */ const segue = (de, x, y) => { if (x && y && x !== y) for (const b of nova.slice(de)) { if (b.tipo === 'colocou') break; if (b.tipo === 'recebeu' && b.lote === x) b.lote = y; } };
    if (v.apagar) { const k = nova.findIndex(b => b.t === v.b && b.tipo !== 'sobrou'), ant = nova.slice(0, k).filter(entrouB).pop(); nova = nova.filter(b => !(b.t === v.b && b.tipo !== 'sobrou')); if (entra && ant) segue(k, entra.lote, ant.lote); }
    else {
      const a = nova.find(b => b.t === v.b && b.tipo === 'tirou'); let c = nova.find(b => b.t === v.b && entrouB(b)); if (a) { if (v.kg_tirou != null) a.kg = arred(v.kg_tirou, 2); if (txt('motivo')) a.motivo = txt('motivo'); if (txt('detalhe') != null) { if (txt('detalhe')) a.detalhe = txt('detalhe'); else delete a.detalhe; } if (txt('lote_saiu')) a.lote = txt('lote_saiu'); }
      if (a && !c && v.kg > 0) { c = { t: v.b, tipo: 'colocou', kg: 0, lote: txt('lote') || s.lote_mp }; nova.splice(nova.indexOf(a) + 1, 0, c); } if (c) { if (v.kg != null) c.kg = arred(v.kg, 2); if (txt('lote')) { segue(nova.indexOf(c) + 1, c.lote, txt('lote')); c.lote = txt('lote'); } if (a && !(c.kg > 0)) nova.splice(nova.indexOf(c), 1); }
    }
    const passa = l2 => { let d = 0; const r = new Map(); for (const b of l2) { if (b.tipo === 'recebeu') d = b.kg; else if (b.tipo === 'colocou') d += b.kg; else { r.set(b.t + b.tipo, [b, b.kg - d]); d = 0; } } return r; }, antes = passa(era); for (const [k, [b, x]] of passa(nova)) if (x > 0.05 && !(antes.has(k) && antes.get(k)[1] > 0.05)) return nega('borracha', `Às ${hm(b.t)} ${b.tipo === 'sobrou' ? 'sobraram' : 'saíram'} ${fmtKg(b.kg)} da máquina. Com essa correção não teria entrado tudo isso.`);
    s.borracha = nova; if (v.apagar) e.livro = e.livro.filter(x => x.t !== v.b); else if (v.kg != null) for (const x of e.livro) if (x.t === v.b) x.kg = arred(v.kg, 2); const u = nova.filter(entrouB).pop(); if (u && u.lote) s.lote_mp = u.lote;
    for (const [c, lt] of cx) if (c.lote_mp === lt) c.lote_mp = lotesDaCaixa(e, s, ms(c.fechado_em)) || c.lote_mp; for (const a of e.apontamentos_hora) if (a.sessao_id === s.id && a.lote_mp) a.lote_mp = lotesDe(s, ms(a.desde_em), ms(a.registrado_em)).join(SEPARA); return null;
  }
  /* ---------- a hora em que saiu, voltou ou começou ----------
     O café e o almoço são o vão entre dois trechos da pessoa. Mudou a hora, muda junto o que foi lançado naquele instante: a contagem de quem saiu, a borracha que sobrou e a que recebeu. Vale para o turno
     aberto e para o que encerrou hoje */
  const doTurno = (e, id) => { const x = sessao(e, id) || encerrado(e, id); return x && !x.magro && x.trechos && x.trechos.length ? x : null; }, fechou = x => 'finalizado_em' in x;
  const trechosDe = x => x.trechos.map(k => (Array.isArray(k) ? { i: k[0], f: k[1] } : { i: k.i, f: k.f })), poeTrechos = (x, l) => { x.trechos = fechou(x) ? l.map(k => [k.i, k.f]) : l; }, horasDele = (e, id) => e.apontamentos_hora.filter(a => a.sessao_id === id).map(a => ms(a.registrado_em));
  function puxa(e, x, l) { const m = new Map(l.filter(([a, b]) => a !== b)); if (!m.size) return; for (const a of e.apontamentos_hora) if (a.sessao_id === x.id) for (const k of ['desde_em', 'registrado_em']) if (m.has(ms(a[k]))) a[k] = iso(m.get(ms(a[k]))); for (const b of (x.borracha || []).concat(e.livro)) if (m.has(b.t)) b.t = m.get(b.t); }
  function refazTurno(e, x) { e.apontamentos_hora.sort((a, b) => ms(a.registrado_em) - ms(b.registrado_em)); refazMeta(e, x.id); if (!fechou(x)) return; const c = comoSessao(x); x.maquina_ms = somaTrechos(e, c, ms(x.finalizado_em), 'maquina'); x.inicio_em = iso(c.trechos[0].i); refazParadas(e, x); }
  /* quanto de borracha havia na máquina naquela hora, pela conta */
  function restaEm(e, s, m, base) {
    const k = s.trechos.filter(z => z.i <= m).pop().i, de = s.borracha.reduce((u, b) => (b.tipo === 'tirou' && b.t > u && b.t <= m ? b.t : u), k); let n = 0; for (const b of s.borracha) if (entrouB(b) && b.t >= de && b.t <= m) n += b.kg; if (!(pesoEm(e, s, m, base) > 0)) return arred(n, 2);
    for (const a of e.apontamentos_hora) if (a.sessao_id === s.id) { const i0 = ms(a.desde_em), f = ms(a.registrado_em), i = Math.max(i0, de), g = Math.min(f, m); if (g > i) n -= a.qtd_pecas * (g - i) / (f - i0) * pesoMedio(e, s, i, g, base); } return Math.max(0, arred(n, 2));
  }
  const horaRuim = (i, f, t) => (f && ms(f) <= ms(i) ? nega('hora', 'A volta precisa ser depois da parada.') : ms(i) > t + MIN || (f && ms(f) > t + MIN) ? nega('hora', 'Essa hora ainda não chegou.') : null);
  /* o que saiu fica guardado três dias na injetora, para dar para desfazer. O resto da lista conta o que mudou depois de lançado, e por onde */
  const TIRA = ['apontamentos_hora', 'historico_caixas', 'pausas_jantar', 'paradas_maquina', 'trocas_borracha'], quando = { apontamentos_hora: 'registrado_em', historico_caixas: 'fechado_em', historico_turnos: 'finalizado_em', trocas_borracha: 'trocado_em' };
  function anota(e, v, t, q, linhas) { const m = { id: v.id, t, q, quem: v.quem || 'admin', tx: v.tx || '' }; if (linhas) m.linhas = linhas; e.mexidas = (e.mexidas || []).concat(m).slice(-40); }
  function sai(e, tb, x, t) {
    e[tb] = e[tb].filter(k => k !== x); const h = x.sessao_id && encerrado(e, x.sessao_id);
    if (tb === 'apontamentos_hora') { somaNoTurno(e, x.sessao_id, { inj: -x.injetadas, ref: -x.refugo, pecas: -x.qtd_pecas, ms: -x.duracao_ms }); refazMeta(e, x.sessao_id); } if (tb === 'historico_caixas' && h) h.caixas_fechadas = Math.max(0, (h.caixas_fechadas || 0) - 1); if (tb === 'paradas_maquina') { refazParadas(e, h); refazMeta(e, x.sessao_id); }
    if (tb === 'manutencoes_maquina') { if (!x.finalizado_em && e.situacao_manual === 'manutencao') e.situacao_manual = null; refazTempos(e, ms(x.iniciado_em), x.finalizado_em ? ms(x.finalizado_em) : t); }
  }
  function poeTroca(e, x) {
    const s = sessao(e, x.sessao_id), t = ms(x.trocado_em); if (!s || s.borracha.some(b => b.t === t && b.tipo === 'tirou')) return; marcaLotes(s); s.borracha = s.borracha.concat(Object.assign({ t, tipo: 'tirou', kg: x.kg_saiu, lote: x.lote_saiu, motivo: x.motivo }, x.detalhe ? { detalhe: x.detalhe } : {}), x.kg_entrou > 0 ? { t, tipo: 'colocou', kg: x.kg_entrou, lote: x.lote_entrou } : []).sort((a, b) => a.t - b.t);
    e.livro = e.livro.concat({ t, tipo: 'pesou', kg: x.kg_entrou }).sort((a, b) => a.t - b.t); const u = s.borracha.filter(entrouB).pop(); if (u && u.lote) s.lote_mp = u.lote;
  }
  function volta(e, tb, x, t) {
    if (e[tb].some(k => k.id === x.id)) return; e[tb].push(x); if (tb === 'trocas_borracha') poeTroca(e, x); const c = quando[tb] || 'iniciado_em', h = x.sessao_id && encerrado(e, x.sessao_id); e[tb].sort((a, b) => ms(a[c] || a.criado_em) - ms(b[c] || b.criado_em));
    if (tb === 'apontamentos_hora') { somaNoTurno(e, x.sessao_id, { inj: x.injetadas, ref: x.refugo, pecas: x.qtd_pecas, ms: x.duracao_ms }, x.motivo); refazMeta(e, x.sessao_id); } if (tb === 'historico_caixas' && h) h.caixas_fechadas = (h.caixas_fechadas || 0) + 1; if (tb === 'paradas_maquina') { refazParadas(e, h); refazMeta(e, x.sessao_id); } if (tb === 'manutencoes_maquina') refazTempos(e, ms(x.iniciado_em), x.finalizado_em ? ms(x.finalizado_em) : t);
  }

  /* turnos com o hora a hora aqui e alguma contagem da regra de antes. O que já está sem as horas dele fica como a planilha guardou. 2: a meta é fixa. 3: o café para a meta */
  const REGRA = 3, semMetaFixa = e => [...new Set(e.apontamentos_hora.filter(a => !a.mf || (e.regra || 1) < REGRA).map(a => a.sessao_id))].filter(id => sessao(e, id) || (encerrado(e, id) && !encerrado(e, id).magro));

  const FN = {
    iniciar_producao(e, v, t) {
      const r = rodando(e);
      if (r) return nega('ocupada', `${e.maquina} está com ${r.operador} (${r.turno}). Precisa pausar ou encerrar antes.`);
      if (e.producoes_ativas.some(s => s.operador_id === v.operador_id)) return nega('aberta', `${v.operador} já tem uma produção aberta na ${e.maquina}.`);
      if (!(v.cavidades > 0)) return nega('dados', 'Nº de cavidades inválido.');
      if (!(v.kg >= 0)) return nega('dados', 'Informe quantos quilos de borracha estão na máquina.');
      /* já estava produzindo e só agora abriu no app: a produção vale desde a hora em que começou, com o que a pessoa já fez contado de uma vez */
      const ja = v.ja || null, de = v.inicio == null ? t : ms(v.inicio), erro = ja && conta({ cavidades: v.cavidades }, ja); if (erro) return erro;
      if (de !== t) { if (!(de < t) || t - de > 14 * HORA) return nega('hora', 'Confira a hora em que começou.'); const u = ocupadaEntre(e, de, t)[0]; if (u) return nega('ocupada', `${e.maquina} estava com ${u.operador} até as ${hm(u.f)}. Coloque uma hora depois disso.`); }
      if (!e.apontamentos_hora.length) e.regra = REGRA; const peso = ja ? pesoEm(e, v, t, v.kg_peca) : null, gastou = peso > 0 ? ja.injetadas * v.cavidades * peso : 0;
      e.producoes_ativas.push({
        id: v.id, op_id: v.op_id, op: v.op, peca: v.peca, material: v.material, cavidades: v.cavidades, meta_hora: v.meta_hora || 0, operador_id: v.operador_id, operador: v.operador, turno_id: v.turno_id, turno: v.turno, dia: diaDoTurno(v.turno_id, de),
        maquina: e.maquina, lote_mp: v.lote_mp, lote_arame: v.lote_arame, inicio_em: iso(de), situacao: 'rodando', pausada_em: null, trechos: [{ i: de, f: null }], borracha: [{ t: de, tipo: 'recebeu', kg: arred(v.kg + gastou, 2), de: v.recebeu_de || null, lote: v.lote_mp || '' }]
      });
      if (v.pesou !== false) e.livro.push({ t, tipo: 'pesou', kg: arred(v.kg, 2) }); if (ja) aponta(e, sessao(e, v.id), t, ja, 'hora');
    },
    apontar(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      if (s.situacao !== 'rodando') return nega('pausada', 'Esta produção está pausada. Retome antes de apontar.');
      const erro = conta(s, v); if (erro) return erro;
      aponta(e, s, t, v, 'hora');
    },
    /* a contagem da pausa começa aqui e só termina com 'voltar_maquina', na troca de operador, na refeição ou no fim do turno */
    parar_maquina(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      if (s.situacao !== 'rodando') return nega('pausada', 'Só quem está na máquina pode pausar.');
      if (paradaAberta(e, s)) return nega('parada', 'Já está marcado como ausente. Toque em Voltei antes.');
      if (!v.motivo || (v.motivo === 'Outro' && !v.detalhe)) return nega('dados', 'Diga por que a máquina parou.');
      e.paradas_maquina.push({ id: v.id, sessao_id: s.id, maquina: e.maquina, motivo: v.motivo, detalhe: v.detalhe || '', operador: s.operador, turno: s.turno, op: s.op, peca: s.peca, dia: diaDe(s), iniciado_em: iso(t), finalizado_em: null });
    },
    voltar_maquina(e, v, t) { const p = e.paradas_maquina.find(x => x.id === v.parada); if (p && !p.finalizado_em) p.finalizado_em = iso(Math.max(t, ms(p.iniciado_em))); },
    pausar_producao(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      if (s.situacao !== 'rodando') return nega('pausada', 'Esta produção já está pausada.');
      /* 'tirar': o total que a pessoa contou é menor que o que ela tinha lançado, e ela confirmou que lançou a mais */
      const ja = totais(e, s.id), tira = !!v.tirar && Number.isInteger(v.injetadas) && v.injetadas < 0 && -v.injetadas <= ja.injetadas && Number.isInteger(v.refugo) && v.refugo >= 0, erro = tira ? null : conta(s, v, Math.max(0, ja.pecas - ja.refugo)); if (erro) return erro;
      const dentro = tetoBorracha(e, s);
      if (!(v.kg_sobra >= 0)) return nega('borracha', 'Informe quantos quilos de borracha sobraram.');
      if (v.kg_sobra > dentro + 0.05) return nega('borracha', `Sobrou mais do que entrou: você recebeu e colocou ${fmtKg(dentro)}. Confira o peso, ou registre a borracha que colocou.`);
      t = corta(e, s, t, v.fim_em);
      /* a saída fecha antes de contar: é por ela que a conta sabe que a pessoa parou mesmo */
      const conta_ = t - contaDesde(e, s) >= MIN || v.injetadas || v.refugo > 0; s.trechos[s.trechos.length - 1].f = t; if (conta_) aponta(e, s, t, v, 'pausa');
      if (v.pesou !== false) { if (v.kg_peca !== undefined) aprende(e, s, t, v.kg_sobra, v.kg_peca); e.livro.push({ t, tipo: 'pesou', kg: arred(v.kg_sobra, 2) }); }
      cortaParadas(e, s, t); s.situacao = 'pausada'; s.pausada_em = iso(t); /* para onde a pessoa foi: café, almoço. Sem dizer, a tela vê pelo horário */ if (v.para) s.para = String(v.para).slice(0, 24); else delete s.para;
      s.borracha.push({ t, tipo: 'sobrou', kg: arred(v.kg_sobra, 2) });
      e.pausas_jantar.push({ id: v.pausa_id, sessao_id: s.id, maquina: e.maquina, operador: s.operador, turno: s.turno, iniciado_em: iso(t), finalizado_em: null, ...(v.para ? { para: String(v.para).slice(0, 24) } : {}) });
    },
    retomar_producao(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      if (s.situacao === 'rodando') return nega('rodando', 'Esta produção já está rodando.');
      const r = rodando(e); if (r) return nega('ocupada', `${e.maquina} está com ${r.operador} (${r.turno}). Precisa pausar ou encerrar antes.`);
      if (!(v.kg >= 0)) return nega('borracha', 'Informe quantos quilos de borracha estão na máquina.');
      marcaLotes(s); if (v.lote_mp) s.lote_mp = v.lote_mp; if (v.lote_arame) s.lote_arame = v.lote_arame;
      s.situacao = 'rodando'; s.pausada_em = null; delete s.para; s.trechos.push({ i: t, f: null }); s.borracha.push({ t, tipo: 'recebeu', kg: arred(v.kg, 2), de: v.recebeu_de || null, lote: s.lote_mp }); if (v.pesou !== false) e.livro.push({ t, tipo: 'pesou', kg: arred(v.kg, 2) });
      const p = e.pausas_jantar.filter(x => x.sessao_id === s.id && !x.finalizado_em).pop(); if (p) p.finalizado_em = iso(t); /* voltou logo: o que contou ao sair volta a ser da hora que está correndo */ refazMeta(e, s.id);
    },
    colocar_borracha(e, v, t) {
      const s = sessao(e, v.sessao); if (!s || s.situacao !== 'rodando') return nega('pausada', 'Só quem está produzindo registra borracha.');
      if (!(v.kg > 0)) return nega('borracha', 'Informe quantos quilos colocou.');
      marcaLotes(s); if (v.lote_mp) s.lote_mp = v.lote_mp; s.borracha.push({ t, tipo: 'colocou', kg: arred(v.kg, 2), lote: s.lote_mp }); e.livro.push({ t, tipo: 'colocou', kg: arred(v.kg, 2) });
    },
    /* a borracha está dando defeito: sai a que está na máquina e entra outra. A produção não para. kg 0: tirou, e ainda não colocou a outra */
    trocar_borracha(e, v, t) {
      const s = sessao(e, v.sessao); if (!s || s.situacao !== 'rodando') return nega('pausada', 'Só quem está produzindo troca a borracha.');
      if (!v.motivo || (v.motivo === 'Outro' && !v.detalhe)) return nega('dados', 'Diga por que a borracha saiu.'); if (!(v.kg_tirou >= 0)) return nega('borracha', 'Informe quantos quilos tirou.');
      const teto = tetoBorracha(e, s), lote = String(v.lote_mp || '').trim(); if (v.kg_tirou > teto + 0.05) return nega('borracha', `Tirou mais do que entrou: você recebeu e colocou ${fmtKg(teto)}. Confira o peso.`);
      if (!(v.kg >= 0)) return nega('borracha', 'Informe quantos quilos colocou.'); if (v.kg > 0 && !lote) return nega('dados', 'Digite o lote da borracha nova.');
      marcaLotes(s); s.borracha.push(Object.assign({ t, tipo: 'tirou', kg: arred(v.kg_tirou, 2), lote: s.lote_mp, motivo: v.motivo }, v.detalhe ? { detalhe: v.detalhe } : {}));
      const era = s.lote_mp; if (v.kg > 0) { s.lote_mp = lote; s.borracha.push({ t, tipo: 'colocou', kg: arred(v.kg, 2), lote }); } e.livro.push({ t, tipo: 'pesou', kg: arred(v.kg, 2) });
      e.trocas_borracha = (e.trocas_borracha || []).concat({ id: v.id, sessao_id: s.id, maquina: e.maquina, operador: s.operador, turno: s.turno, op: s.op, peca: s.peca, material: s.material, dia: diaDe(s), trocado_em: iso(t), motivo: v.motivo, detalhe: v.detalhe || '', lote_saiu: era || '', kg_saiu: arred(v.kg_tirou, 2), lote_entrou: v.kg > 0 ? lote : '', kg_entrou: arred(v.kg, 2) });
    },
    /* a pessoa lançou a borracha errada: muda o quilo, o lote, ou tira o que não entrou */
    corrigir_borracha(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Este turno já foi encerrado. Agora só o Admin corrige.'); const er = corrigeBorracha(e, s, v); if (er) return er;
      const x = (e.trocas_borracha || []).find(k => k.sessao_id === s.id && ms(k.trocado_em) === v.b); if (x) { const a = s.borracha.find(b => b.t === v.b && b.tipo === 'tirou'), c = s.borracha.find(b => b.t === v.b && b.tipo === 'colocou'); if (!a) e.trocas_borracha = e.trocas_borracha.filter(k => k !== x); else Object.assign(x, { kg_saiu: a.kg, lote_saiu: a.lote || '', motivo: a.motivo, detalhe: a.detalhe || '', kg_entrou: c ? c.kg : 0, lote_entrou: c ? c.lote : '' }); }
      if (v.tx) anota(e, Object.assign({}, v, { quem: v.quem || 'operador' }), t, 'mudou');
    },
    fechar_caixa(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      if (s.situacao !== 'rodando') return nega('pausada', 'Esta produção está pausada. Retome antes de fechar a caixa.');
      const inj = inteiro(v.injetadas), ref = inteiro(v.refugo); if (!(inj > 0)) return nega('conta', 'Informe as injetadas da caixa.');
      if (ref < 0 || ref > inj * s.cavidades) return nega('conta', 'Refugo maior que a produção da caixa.');
      /* lote_caixa: a etiqueta sai com todos os lotes que entraram nela, e o que está em uso continua o mesmo */
      if (v.lote_mp) fixaLote(s, v.lote_mp); if (v.lote_arame) s.lote_arame = v.lote_arame;
      /* so: a caixa é só a caixa. O que tem nela vai para a etiqueta, e a produção do turno é a do hora a hora. Sem ele é um fechamento de antes desta regra, que ficou na fila do aparelho:
         ali a diferença entrava como contagem, e 'tirar' era quando a pessoa confirmava que apontou a mais */
      let novas = 0; if (!v.so) {
        const ab = caixaAberta(e, s.op, s.id), ja = Math.max(0, ab.inj), sobra = Math.max(0, ja - inj), refs = Math.max(0, ref - Math.max(0, ab.ref)); novas = v.tirar && sobra <= ab.minhas ? -sobra : Math.max(0, inj - ja);
        if (novas || refs || t - contaDesde(e, s) >= MIN) aponta(e, s, t, { id: v.apontamento_id, cada: v.cada, injetadas: novas, refugo: refs, motivo: v.motivo }, 'caixa');
      }
      const num = v.caixa_num || proximaCaixa(e);
      e.historico_caixas.push({ id: v.id, sessao_id: s.id, op: s.op, maquina: s.maquina, operador: s.operador, peca: s.peca, material: s.material, cavidades: s.cavidades, refugo: ref, qtd_pecas: inj * s.cavidades, injetadas: inj, meta_hora: s.meta_hora, duracao_ms: 0, caixa_num: num, turno: s.turno, lote_mp: v.lote_caixa || s.lote_mp, lote_arame: s.lote_arame, fechado_em: iso(t), dia: diaDe(s), novas });
    },
    ajustar_producao(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      if (v.cavidades != null) { if (!(v.cavidades > 0)) return nega('dados', 'Nº de cavidades inválido.'); s.cavidades = v.cavidades; }
      if (v.kg_injetada != null) {
        const antes = pesoEm(e, s, t, v.kg_peca), novo = v.kg_injetada / s.cavidades; if (!(novo > 0)) return nega('peso', 'Informe o peso da injetada.');
        if (antes > 0 && (novo < antes * 0.4 || novo > antes * 2.5)) return nega('peso', `Longe demais do peso de antes, ${Math.round(antes * s.cavidades * 1000)} g. Pese uma injetada completa, com a rebarba.`);
        e.pesos.push({ t, peca: s.peca, material: s.material, kg: arred(novo, 6), por: 'ajuste', vale: true, operador: s.operador, turno: s.turno, antes });
      }
      if (v.lote_mp) fixaLote(s, v.lote_mp); if (v.lote_arame) s.lote_arame = v.lote_arame;
      /* a meta da ordem mudou: a produção aberta inteira passa para a nova, senão a porcentagem ficaria metade de uma e metade da outra. Turno já encerrado só muda se o Admin pedir (corrigir_turno) */
      if (v.meta_hora != null) { if (!(v.meta_hora > 0)) return nega('dados', 'Meta por hora inválida.'); corrige(s, filhos(e, s.id), { meta_hora: v.meta_hora }); }
    },
    /* o Admin corrige uma produção, aberta ou já encerrada hoje. O comando fica guardado na aba _comandos, com o que era pedido e a hora */
    corrigir_turno(e, v, t) {
      const s = sessao(e, v.turno), x = s || e.historico_turnos.find(h => h.id === v.turno); if (!x) return nega('sumiu', 'Este turno não está mais nesta injetora.');
      if (v.operador && s && e.producoes_ativas.some(p => p !== s && p.operador_id === v.operador_id)) return nega('aberta', `${v.operador} já tem uma produção aberta na ${e.maquina}.`);
      if (v.meta_hora != null && !(v.meta_hora > 0)) return nega('dados', 'Meta por hora inválida.'); if (v.ordem && !(v.ordem.op && v.ordem.peca)) return nega('dados', 'Ordem inválida.'); if (v.maquina && v.maquina !== e.maquina && !e.avulso) return nega('maquina', 'A injetora muda nas duas ao mesmo tempo.');
      /* a ordem certa tem outro número de cavidades: as peças de cada contagem e de cada caixa são refeitas com ele. Quem já tinha mudado as cavidades na mão fica como está */
      const od = v.ordem, cav = od && od.cavidades > 0 && od.cavidades !== x.cavidades && x.cavidades === od.cav_era ? od.cavidades : 0, dela = (tb, c) => (cav ? e[tb].filter(k => k.sessao_id === x.id && k.cavidades === x.cavidades) : []), hs = dela('apontamentos_hora'), cx = dela('historico_caixas'), ruim = hs.concat(cx).find(k => k.refugo > Math.max(0, k.injetadas) * cav); if (ruim) return nega('conta', `A OP ${od.op} tem ${cav} cavidades, e às ${hm(ms(ruim.registrado_em || ruim.fechado_em))} o refugo passa das peças. Corrija esse refugo primeiro.`);
      if (cav && !s) { const er = MUDA.historico_turnos(e, x, { cavidades: cav }); if (er) return er; } else if (cav) { for (const a of hs) MUDA.apontamentos_hora(e, a, { cavidades: cav }); x.cavidades = cav; } for (const c of cx) Object.assign(c, { cavidades: cav, qtd_pecas: c.injetadas * cav });
      corrige(x, filhos(e, x.id), v); if (v.tx) anota(e, v, t, 'mudou');
    },
    /* tb: a tabela; lid: a linha; v: só os campos que mudam */
    mudar_linha(e, v, t) {
      const x = (e[v.tb] || []).find(k => k.id === v.lid); if (!MUDA[v.tb]) return nega('tabela', 'Esta linha não muda por aqui.'); if (!x) return nega('sumiu', 'Este lançamento não está mais no app.');
      const era = JSON.stringify(x), er = MUDA[v.tb](e, x, v.v || {}, t); if (er) return er; if (v.tx && JSON.stringify(x) !== era) anota(e, v, t, 'mudou');
    },
    /* a pessoa errou a contagem de uma hora dela: ela diz o total certo daquele quadradinho, e a diferença entra na contagem daquela hora. Só com a produção aberta: depois de encerrar é com
       o Admin. O que era fica guardado junto, para ele ver e poder desfazer */
    corrigir_hora(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Este turno já foi encerrado. Agora só o Admin corrige.'); const quais = Array.isArray(v.linhas) ? v.linhas : [], l = e.apontamentos_hora.filter(a => a.sessao_id === s.id && quais.includes(a.id)); if (!l.length || l.length !== quais.length) return nega('sumiu', 'Esta contagem mudou em outra tela. Abra de novo.');
      if (![v.injetadas, v.refugo].every(n => Number.isInteger(n) && n >= 0)) return nega('conta', 'Injetadas e refugo precisam ser números inteiros.'); const soma = k => l.reduce((n, a) => n + a[k], 0), era = l.map(a => [a.id, a.injetadas, a.refugo, a.qtd_pecas]);
      /* a contagem da hora fica por último: é nela que a diferença entra primeiro. O pedaço de quem parou logo depois só muda se faltar */
      const novas = l.slice().sort((a, b) => (a.tipo === 'hora') - (b.tipo === 'hora') || a.injetadas - b.injetadas).map(a => ({ a, inj: a.injetadas, ref: a.refugo, pecas: a.qtd_pecas })), cabe = x => Math.max(0, Math.max(0, x.pecas) - x.ref);
      espalha(novas, v.injetadas - soma('injetadas'), x => x.inj, (x, d) => { x.inj += d; x.pecas += d * x.a.cavidades; }); const tot = novas.reduce((n, x) => n + Math.max(0, x.pecas), 0); if (v.refugo > tot) return nega('conta', `Refugo maior que a produção: são ${tot} peças nessa hora.`);
      let falta = v.refugo - novas.reduce((n, x) => n + x.ref, 0); if (falta < 0) { espalha(novas, falta, x => x.ref, (x, d) => { x.ref += d; }); falta = 0; } for (const x of novas) { const passa = x.ref - Math.max(0, x.pecas); if (passa > 0) { x.ref -= passa; falta += passa; } } for (let i = novas.length - 1; i >= 0 && falta > 0; i--) { const n = Math.min(falta, cabe(novas[i])); novas[i].ref += n; falta -= n; }
      const mudou = novas.some(x => x.inj !== x.a.injetadas || x.ref !== x.a.refugo); for (const x of novas) Object.assign(x.a, { injetadas: x.inj, refugo: x.ref, qtd_pecas: x.pecas }); if (!mudou) return; anota(e, Object.assign({}, v, { quem: v.quem === 'admin' ? 'admin' : 'operador' }), t, 'mudou'); Object.assign(e.mexidas[e.mexidas.length - 1], { era, foi: l.map(a => [a.id, a.injetadas, a.refugo]) });
    },
    apagar_linha(e, v, t) {
      if (v.tb === 'historico_turnos') return FN.apagar_turno(e, Object.assign({}, v, { turno: v.lid }), t); if (!MUDA[v.tb]) return nega('tabela', 'Esta linha não se apaga por aqui.');
      const x = (e[v.tb] || []).find(k => k.id === v.lid); if (!x) return nega('sumiu', 'Este lançamento não está mais no app.'); /* a troca de borracha sai também da conta de quem ainda está com o turno aberto */ if (v.tb === 'trocas_borracha' && sessao(e, x.sessao_id)) { const er = corrigeBorracha(e, sessao(e, x.sessao_id), { b: ms(x.trocado_em), apagar: true }); if (er && er.codigo !== 'sumiu') return er; } sai(e, v.tb, x, t); anota(e, v, t, 'apagou', { [v.tb]: [x] });
    },
    /* o café ou o almoço foi em outra hora. nao: ela nem saiu da máquina, tocou sem querer */
    mudar_pausa(e, v, t) {
      const x = doTurno(e, v.turno), p = x && e.pausas_jantar.find(k => k.id === v.pausa && k.sessao_id === x.id); if (!p) return nega('sumiu', 'Esta parada não está mais aqui. Abra de novo.');
      const tr = trechosDe(x), i0 = ms(p.iniciado_em), f0 = p.finalizado_em ? ms(p.finalizado_em) : null, k = tr.findIndex(z => z.f === i0), z = tr[k], d = f0 == null ? null : tr[k + 1]; if (k < 0 || (f0 != null && (!d || d.i !== f0))) return nega('mudou', 'Esta parada mudou em outra tela. Abra de novo.');
      const i = v.i == null ? i0 : v.i, f = f0 == null ? null : v.nao ? i : v.f == null ? f0 : v.f; if (v.nao && f0 == null) return nega('hora', 'Ela ainda está fora. Toque em voltar a produzir.'); if (i > t + MIN || (f != null && f > t + MIN)) return nega('hora', 'Essa hora ainda não chegou.'); if (f != null && !v.nao && f - i < MIN) return nega('hora', 'A volta precisa ser depois da saída.');
      const hs = horasDele(e, x.id), ant = Math.max(z.i, ...hs.filter(m => m < i0)), dep = d ? Math.min(d.f == null ? Infinity : d.f, ...hs.filter(m => m > f0)) : Infinity; if (i < ant) return nega('hora', ant === z.i ? `${x.operador} pegou a máquina às ${hm(ant)}. A saída precisa ser depois.` : `Às ${hm(ant)} tem uma contagem. A saída precisa ser depois dela.`); if (f != null && f >= dep) return nega('hora', `Às ${hm(dep)} tem uma contagem. A volta precisa ser antes dela.`);
      const o = (i > i0 ? ocupadaEntre(e, i0, i, x.id) : []).concat(f != null && f < f0 ? ocupadaEntre(e, f, f0, x.id) : [])[0]; if (o) return nega('ocupada', `${e.maquina} estava com ${o.operador} das ${hm(o.i)} às ${o.f === Infinity ? 'agora' : hm(o.f)}.`);
      if (i < i0) for (const q of e.paradas_maquina) if (q.sessao_id === x.id && ms(q.iniciado_em) >= i && ms(q.iniciado_em) < i0) return nega('hora', `Às ${hm(ms(q.iniciado_em))} já estava ausente. A saída precisa ser depois.`);
      for (const q of e.paradas_maquina) if (q.sessao_id === x.id && ms(q.iniciado_em) < i && q.finalizado_em && ms(q.finalizado_em) > i && ms(q.finalizado_em) <= i0) q.finalizado_em = iso(i);
      puxa(e, x, [[i0, i]].concat(f0 == null ? [] : [[f0, f]])); z.f = i; if (d) d.i = f; p.iniciado_em = iso(i); if (f != null) p.finalizado_em = iso(f); else x.pausada_em = iso(i);
      /* não saiu: os dois pedaços viram um só, e a borracha segue a conta como se ninguém tivesse pesado. Pesou a mais na volta: foi borracha que entrou */
      if (v.nao) { e.pausas_jantar = e.pausas_jantar.filter(q => q !== p); tr.splice(k, 2, { i: z.i, f: d.f }); const la = (x.borracha || []).filter(b => b.t === i), so = la.filter(b => b.tipo === 'sobrou').pop(), re = la.filter(b => b.tipo === 'recebeu').pop(), mais = so && re ? arred(re.kg - so.kg, 2) : 0; if (so && re) x.borracha = x.borracha.flatMap(b => (b === so ? [] : b !== re ? [b] : mais > 0.05 ? [{ t: i, tipo: 'colocou', kg: mais, lote: re.lote }] : [])); }
      poeTrechos(x, tr); refazTurno(e, x); if (v.tx) anota(e, v, t, 'mudou');
    },
    /* foi para o café ou para o almoço e não marcou: o tempo sai da conta dela agora, com a hora certa */
    lancar_pausa(e, v, t) {
      const x = doTurno(e, v.turno); if (!x) return nega('sumiu', 'Esta produção não está mais aqui. Abra de novo.'); if (!(v.f - v.i >= MIN)) return nega('hora', 'A volta precisa ser depois da saída.'); if (v.f > t + MIN) return nega('hora', 'Essa hora ainda não chegou.');
      const tr = trechosDe(x), k = tr.findIndex(z => v.i > z.i && v.f < (z.f == null ? Infinity : z.f)); if (k < 0) return nega('hora', `${x.operador} não estava produzindo na ${e.maquina} nesse horário inteiro.`);
      const c = horasDele(e, x.id).find(m => m > v.i && m < v.f), b = (x.borracha || []).find(q => q.t > v.i && q.t < v.f); if (c) return nega('hora', `Às ${hm(c)} tem uma contagem, no meio desse horário. Acerte a hora.`); if (b) return nega('hora', `Às ${hm(b.t)} entrou borracha na máquina, no meio desse horário. Acerte a hora.`);
      /* marcou Pausa no lugar de Almoço: o pedaço que é do almoço deixa de ser pausa */
      const par = []; for (const q of e.paradas_maquina) { const a = ms(q.iniciado_em), g = q.finalizado_em ? ms(q.finalizado_em) : Math.max(t, v.f); if (q.sessao_id !== x.id || a >= v.f || g <= v.i) { par.push(q); continue; } if (a < v.i) par.push(Object.assign({}, q, { finalizado_em: iso(v.i) })); if (g > v.f) par.push(Object.assign({}, q, a < v.i ? { id: q.id + 'b' } : {}, { iniciado_em: iso(v.f) })); } e.paradas_maquina = par;
      if (!fechou(x)) { marcaLotes(x); const kg = restaEm(e, x, v.i, v.kg_peca), lote = lotesDe(x, v.i, v.i).pop() || x.lote_mp; x.borracha = x.borracha.concat({ t: v.i, tipo: 'sobrou', kg }, { t: v.f, tipo: 'recebeu', kg, de: null, lote }).sort((p, q) => p.t - q.t); }
      tr.splice(k, 1, { i: tr[k].i, f: v.i }, { i: v.f, f: tr[k].f }); poeTrechos(x, tr); e.pausas_jantar = e.pausas_jantar.concat({ id: v.id, sessao_id: x.id, maquina: e.maquina, operador: x.operador, turno: x.turno, iniciado_em: iso(v.i), finalizado_em: iso(v.f), para: v.para || 'almoço', lancado: 1 }).sort((p, q) => ms(p.iniciado_em) - ms(q.iniciado_em)); refazTurno(e, x); if (v.tx) anota(e, v, t, 'mudou');
    },
    /* a máquina parou e ninguém marcou a pausa: entra com a hora em que foi */
    lancar_parada(e, v, t) {
      const x = doTurno(e, v.turno); if (!x) return nega('sumiu', 'Esta produção não está mais aqui. Abra de novo.'); if (!v.motivo || (v.motivo === 'Outro' && !v.detalhe)) return nega('dados', 'Diga por que a máquina parou.'); const er = horaRuim(iso(v.i), iso(v.f), t); if (er) return er;
      if (!trechosDe(x).some(z => v.i >= z.i - MIN && v.f <= (z.f == null ? Infinity : z.f + MIN))) return nega('hora', `${x.operador} não estava na ${e.maquina} nesse horário inteiro.`); const o = e.paradas_maquina.find(q => q.sessao_id === x.id && ms(q.iniciado_em) < v.f && (q.finalizado_em ? ms(q.finalizado_em) : Infinity) > v.i); if (o) return nega('hora', `Já tem uma saída às ${hm(ms(o.iniciado_em))}: ${motivoDe(o).toLowerCase()}.`);
      e.paradas_maquina = e.paradas_maquina.concat({ id: v.id, sessao_id: x.id, maquina: e.maquina, motivo: v.motivo, detalhe: v.detalhe || '', operador: x.operador, turno: x.turno, op: x.op, peca: x.peca, dia: fechou(x) ? diaDoH(x) : diaDe(x), iniciado_em: iso(v.i), finalizado_em: iso(v.f) }).sort((p, q) => ms(p.iniciado_em) - ms(q.iniciado_em)); if (fechou(x)) refazParadas(e, x); refazMeta(e, x.id); if (v.tx) anota(e, v, t, 'mudou');
    },
    /* começou antes, ou depois, da hora que ficou marcada */
    mudar_inicio(e, v, t) {
      const x = doTurno(e, v.turno); if (!x) return nega('sumiu', 'Esta produção não está mais aqui. Abra de novo.'); const tr = trechosDe(x), i0 = tr[0].i, i = v.i, c = Math.min(tr[0].f == null ? Infinity : tr[0].f, ...horasDele(e, x.id)); if (!(i <= t)) return nega('hora', 'Essa hora ainda não chegou.'); if (i >= c) return nega('hora', `Às ${hm(c)} já tem uma contagem. O começo precisa ser antes dela.`);
      if (diaDoTurno(x.turno_id, i) !== diaDoTurno(x.turno_id, i0)) return nega('hora', 'Essa hora é de outro dia. Confira.'); const o = i < i0 && ocupadaEntre(e, i, i0, x.id)[0]; if (o) return nega('ocupada', `${e.maquina} estava com ${o.operador} até as ${hm(o.f)}. Coloque uma hora depois disso.`);
      const b = (x.borracha || []).find(q => q.t > i0 && q.t < i), p = e.paradas_maquina.find(q => q.sessao_id === x.id && ms(q.iniciado_em) < i); if (b || (p && i > i0)) return nega('hora', `Às ${hm(b ? b.t : ms(p.iniciado_em))} já tem ${b ? 'borracha' : 'uma saída'} lançada. O começo precisa ser antes.`);
      puxa(e, x, [[i0, i]]); tr[0].i = i; poeTrechos(x, tr); x.inicio_em = iso(i); refazTurno(e, x); if (v.tx) anota(e, v, t, 'mudou');
    },
    /* o turno sai com tudo o que foi lançado nele. Manutenção e chamado ficam: são da injetora, e aconteceram de qualquer jeito */
    apagar_turno(e, v, t) {
      const s = sessao(e, v.turno), h = encerrado(e, v.turno); if (!s && !h) return nega('sumiu', 'Este turno não está mais no app.'); const l = {}; if (s) l.producoes_ativas = [s]; if (h) l.historico_turnos = [h];
      for (const tb of TIRA) { const meus = (e[tb] || []).filter(x => x.sessao_id === v.turno); if (meus.length) l[tb] = meus; e[tb] = (e[tb] || []).filter(x => x.sessao_id !== v.turno); } e.producoes_ativas = e.producoes_ativas.filter(x => x !== s); e.historico_turnos = e.historico_turnos.filter(x => x !== h); soltaHora(e, v.turno); anota(e, v, t, 'apagou', l);
    },
    /* turno de outro dia, que já saiu daqui: a linha dele muda na planilha, e aqui só o saldo da ordem e a lista do que foi mexido */
    acertar_antigo(e, v) {
      for (const op in v.dif || {}) e.antes[op] = (e.antes[op] || 0) + v.dif[op];
      /* o que ainda estava aqui dele muda junto */ if (v.turno) { const q = v.turno; if (q.mudou) e.ult_caixa = parseInt(proximaCaixa(e), 10) - 1; const m = new Map(q.muda.map(x => [x.id, x])), tira = new Set(q.tira); e.historico_turnos = e.historico_turnos.map(h => (h.id !== q.id ? h : q.h ? Object.assign({}, q.h, h.magro ? { magro: 1 } : {}) : null)).filter(Boolean); for (const tb of ['apontamentos_hora', 'historico_caixas', 'paradas_maquina', 'trocas_borracha', 'manutencoes_maquina']) e[tb] = (e[tb] || []).filter(x => !tira.has(x.id)).map(x => m.get(x.id) || x); if (e.etq) e.etq = e.etq.filter(x => !tira.has(x.id)).map(x => (m.has(x.id) ? etiquetaDe(m.get(x.id)) : x)); }
      if (v.desfeito) for (const m of e.mexidas || []) if (m.id === v.desfeito) { delete m.linhas; m.desfeito = v.em; } if (v.mexidas && v.mexidas.length) { for (const m of v.mexidas) if (m.q === 'apagou' && m.antigo && m.linhas && m.linhas.historico_turnos) soltaHora(e, m.antigo); e.mexidas = (e.mexidas || []).concat(v.mexidas).slice(-40); } },
    /* a regra da meta mudou: as horas que ainda estão aqui são contadas de novo, uma vez só, e o turno encerrado delas acompanha. 'regra' diz por qual elas já passaram: 1, a meta fixa;
       2, o almoço, a troca e o fim num quadradinho só deles */
    fixar_meta(e) { for (const id of semMetaFixa(e)) { seguraFechadas(e, id); refazMeta(e, id); const h = encerrado(e, id); if (h) { h.mf = 1; /* o café de hoje cedo, de turno já encerrado, também deixa de contar como parada de máquina */ if (e.paradas_maquina.some(p => p.sessao_id === id && ehCafe(p))) refazParadas(e, h); } } e.regra = REGRA; },
    /* arquivaram as linhas velhas da planilha de propósito: os turnos até esse dia ficam só no app, e ele para de perguntar */
    guardar_no_app(e, v) { e.so_app = Math.max(e.so_app || 0, v.ate); },
    desfazer(e, v, t) {
      const m = (e.mexidas || []).find(x => x.id === v.mexida);
      /* correção que o operador fez numa hora dele: cada contagem volta ao que era, se ninguém mexeu nela de novo depois */
      if (m && m.era) {
        const l = m.era.map(([id, inj, ref, pecas], i) => ({ a: e.apontamentos_hora.find(a => a.id === id), inj, ref, pecas, foi: m.foi[i] })); if (l.some(x => !x.a)) return nega('sumiu', 'Este turno não está mais no app.'); if (l.some(x => x.a.injetadas !== x.foi[1] || x.a.refugo !== x.foi[2])) return nega('mudou', 'Esta hora mudou de novo depois. Desfaça a última primeiro.');
        for (const x of l) { const er = MUDA.apontamentos_hora(e, x.a, { injetadas: x.inj, refugo: x.ref, qtd_pecas: x.pecas }); if (er) return er; } delete m.era; delete m.foi; m.desfeito = t; return;
      }
      if (!m || !m.linhas) return nega('sumiu', 'Isto não dá mais para desfazer.'); const l = m.linhas, s = l.producoes_ativas && l.producoes_ativas[0], inteiro = !!(s || l.historico_turnos); for (const tb of ['paradas_maquina', 'manutencoes_maquina', 'pausas_jantar']) for (const x of l[tb] || []) if (!x.finalizado_em) x.finalizado_em = iso(m.t);
      if (!inteiro && ['apontamentos_hora', 'historico_caixas', 'paradas_maquina'].some(tb => (l[tb] || []).some(x => !sessao(e, x.sessao_id) && !encerrado(e, x.sessao_id)))) return nega('semturno', 'O turno desta linha não está no app. Se ele foi apagado, desfaça o turno primeiro.');
      if (s && e.producoes_ativas.some(p => p.operador_id === s.operador_id)) return nega('aberta', `${s.operador} já tem outra produção aberta na ${e.maquina}.`);
      if (inteiro) { for (const tb in l) if (tb !== 'producoes_ativas') { const ja = new Set((e[tb] || []).map(x => x.id)), c = quando[tb] || 'iniciado_em'; e[tb] = (e[tb] || []).concat(l[tb].filter(x => !ja.has(x.id))).sort((a, b) => ms(a[c]) - ms(b[c])); } } else for (const tb in l) for (const x of l[tb]) volta(e, tb, x, t);
      /* a produção aberta volta parada na hora da última contagem: o tempo em que ela não existiu não é de ninguém */
      if (s) { if (s.situacao === 'rodando') { const f = contaDesde(e, s); s.situacao = 'pausada'; s.pausada_em = iso(f); s.trechos[s.trechos.length - 1].f = f; cortaParadas(e, s, f); } e.producoes_ativas.push(s); }
      delete m.linhas; m.desfeito = t;
    },
    /* produção que alguém esqueceu de apontar, ou que o app não pegou: entra inteira e já encerrada, no nome de quem fez, com o horário em que foi feita. 'contas' são as contagens dela, cada uma
       com a hora em que acabou. Fica marcada como lançada depois, com quem lançou e por qual aparelho, para o Admin conferir */
    lancar_turno(e, v, t) {
      const id = v.turno || v.id, tr = (v.trechos || []).map(([i, f]) => ({ i, f })), tu = turnoPorId(v.turno_id), l = (v.contas || []).slice().sort((a, b) => a.f - b.f), no = c => tr.find(x => c.f > x.i && c.f <= x.f); if (encerrado(e, id) || sessao(e, id)) return nega('repetido', 'Esta produção já foi lançada.');
      if (!v.operador || !v.op || !v.peca) return nega('dados', 'Falta dizer quem fez e qual ordem.'); if (!(v.cavidades > 0)) return nega('dados', 'Nº de cavidades inválido.'); if (!tu) return nega('dados', 'Escolha o turno.'); if (!tr.length || tr.some((x, k) => !(x.f > x.i) || (k && x.i < tr[k - 1].f))) return nega('hora', 'A hora em que terminou precisa ser depois da que começou.');
      const de = tr[0].i, ate = tr[tr.length - 1].f; if (ate > t + MIN) return nega('hora', 'Essa hora ainda não chegou.'); if (ate - de > 16 * HORA) return nega('hora', 'Passou de 16 horas. Confira o horário.'); if (!l.length || l.some((c, i) => !(c.f > (i ? l[i - 1].f : de)) || !no(c)) || l[l.length - 1].f !== ate) return nega('hora', 'As contagens precisam ir até a hora em que terminou.');
      for (const x of tr) { const o = ocupadaEntre(e, x.i, x.f)[0]; if (o) return nega('ocupada', `${e.maquina} já tem produção de ${o.operador} das ${hm(o.i)} às ${o.f === Infinity ? 'agora' : hm(o.f)}.`); } for (const c of l) { const er = conta(v, c); if (er) return er; }
      const s = { id, op: v.op, peca: v.peca, material: v.material, cavidades: v.cavidades, meta_hora: v.meta_hora || 0, operador: v.operador, turno_id: tu.id, turno: tu.nome, maquina: e.maquina, situacao: 'encerrada', dia: v.dia || diaDoTurno(tu.id, de), trechos: tr }, desde = (c, i) => { const u = i ? l[i - 1].f : de, x = no(c).i; return i && u <= x ? x : u; };
      e.apontamentos_hora = e.apontamentos_hora.concat(l.map((c, i) => ({ id: c.id || `${id}-${i + 1}`, sessao_id: id, tipo: i === l.length - 1 ? 'fim' : c.f === no(c).f ? 'pausa' : 'hora', op: s.op, peca: s.peca, turno: s.turno, operador: s.operador, maquina: s.maquina, material: s.material, cavidades: s.cavidades, qtd_pecas: c.injetadas * s.cavidades, injetadas: c.injetadas, refugo: c.refugo, meta_hora: s.meta_hora, motivo: '', duracao_ms: 0, desde_em: iso(desde(c, i)), registrado_em: iso(c.f), dia: s.dia, mf: 1, lancado: 1 }))).sort((a, b) => ms(a.registrado_em) - ms(b.registrado_em));
      const soma = k => l.reduce((n, c) => n + c[k], 0), inj = soma('injetadas'), ref = soma('refugo'), pecas = inj * s.cavidades, he = v.hora_extra === 'sim';
      const h = Object.assign({ id, op: s.op, peca: s.peca, material: s.material, turno_id: tu.id, turno: tu.nome, dia: s.dia, turno_planilha: tu.planilha, turno_min: doTurnoNaMaquina(tu.id), operador: s.operador, maquina: s.maquina, lote_mp: v.lote_mp || '', lote_arame: v.lote_arame || '', meta_hora: s.meta_hora, cavidades: s.cavidades, injetadas: inj, refugo: ref, qtd_pecas: pecas, total_produzido: pecas - ref,
        motivo_refugo: ref ? v.motivo_refugo || 'Outro' : 'Sem Refugo', motivo_refugo_detalhe: ref ? v.motivo_refugo_detalhe || (v.motivo_refugo && v.motivo_refugo !== 'Outro' ? '' : 'Não informado') : '', refugo_arame: 0, hora_extra: he ? 'sim' : 'nao', hora_extra_detalhe: he ? v.hora_extra_detalhe || '' : '', ...(he && v.extra ? { extra: v.extra } : {}), motivo_parada: 'Não houve parada', parada_detalhe: '', caixas_fechadas: 0, duracao_ms: 0, mf: 1,
        maquina_ms: somaTrechos(e, s, ate, 'maquina'), inicio_em: iso(de), finalizado_em: iso(ate), trechos: tr.map(x => [x.i, x.f]), lancado: { t, quem: v.quem || 'operador', por: v.por || '' } }, resumoParado(e, s, ate));
      e.historico_turnos = e.historico_turnos.concat(h).sort((a, b) => ms(a.finalizado_em) - ms(b.finalizado_em)); refazMeta(e, id); anota(e, v, t, 'lancou'); Object.assign(e.mexidas[e.mexidas.length - 1], { turno: id, dono: s.operador, tr: h.trechos });
    },
    /* volta a injetora para como ela estava antes do último passo. passo: qual a pessoa viu na tela dela; se já não é o último, alguém fez outra coisa depois */
    desfazer_passo(e, v, t) {
      const l = e.passos || [], p = l[l.length - 1]; if (!p || p.id !== v.passo || mexeuDepois(e, p)) return nega('mudou', 'Já fizeram outra coisa nesta injetora depois. Agora é pelo Corrigir.'); if (t - p.t > (PASSOS[p.fn] + 2) * MIN) return nega('tarde', 'Já passou do tempo de desfazer. Agora é pelo Corrigir.');
      for (const tb of GUARDA) { const era = new Map(clone(p.era[tb] || []).map(x => [x.id, x])), veio = p.veio[tb] || []; if (!era.size && !veio.length) continue; const l2 = e[tb].filter(x => !veio.includes(x.id)).map(x => era.get(x.id) || x); for (const [id, i] of (p.saiu && p.saiu[tb]) || []) l2.splice(i, 0, era.get(id)); e[tb] = l2; }
      for (const k of ['livro', 'pesos']) if (p.mais && p.mais[k]) e[k] = e[k].slice(0, -p.mais[k]); if (l.length > 1) e.passos = l.slice(0, -1); else delete e.passos; if (sessao(e, p.sid) || encerrado(e, p.sid)) refazMeta(e, p.sid); if (v.tx) anota(e, { id: v.id, quem: v.quem || 'operador', tx: v.tx }, t, 'mudou');
    },
    encerrar_producao(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      const viva = s.situacao === 'rodando', ja = totais(e, s.id); let h = v.fechamento;
      /* a tela de encerrar mostra o total do turno. Se alguém corrigiu ou apagou uma hora com ela aberta, vale a correção: o que a pessoa digitou entra por cima do total de agora, e não do de antes.
         Sem isto, as injetadas corrigidas voltavam todas na última contagem */
      if (v.base && (ja.injetadas !== v.base.injetadas || ja.refugo !== v.base.refugo || ja.pecas !== v.base.pecas)) { const mais = (k, b) => Math.max(0, h[k] + ja[b] - v.base[b]); h = Object.assign({}, h, { injetadas: mais('injetadas', 'injetadas'), refugo: mais('refugo', 'refugo'), qtd_pecas: mais('qtd_pecas', 'pecas') }); if (!h.refugo) Object.assign(h, { motivo_refugo: 'Sem Refugo', motivo_refugo_detalhe: '' }); else if (!h.motivo_refugo || h.motivo_refugo === 'Sem Refugo') Object.assign(h, { motivo_refugo: 'Outro', motivo_refugo_detalhe: 'Não informado' }); }
      if (!(h.injetadas >= 0) || !(h.refugo >= 0) || !(h.cavidades > 0)) return nega('conta', 'Confira injetadas, refugo e cavidades.');
      if (viva) t = corta(e, s, t, v.fim_em);
      /* a soma dos apontamentos fica sempre igual à linha da planilha: o último leva o que faltava. Se na conferência o total baixou, sai das últimas horas dele, e nenhuma fica negativa */
      const meus = e.apontamentos_hora.filter(a => a.sessao_id === s.id); espalha(meus, Math.min(0, h.injetadas - ja.injetadas), x => x.injetadas, (x, d) => { x.injetadas += d; x.qtd_pecas += d * x.cavidades; }); espalha(meus, Math.min(0, h.refugo - ja.refugo), x => x.refugo, (x, d) => { x.refugo += d; });
      const ficou = totais(e, s.id), dif = { cada: v.cada, apontamento_id: v.apontamento_id, injetadas: h.injetadas - ficou.injetadas, refugo: h.refugo - ficou.refugo, motivo: h.motivo_refugo_detalhe || '' }; if (viva) s.trechos[s.trechos.length - 1].f = t;
      if (viva || dif.injetadas || dif.refugo) { const a = aponta(e, s, viva ? t : ms(s.pausada_em), dif, 'fim'); a.qtd_pecas = h.qtd_pecas - ficou.pecas; }
      if (viva && v.pesou !== false) { if (v.kg_peca !== undefined) aprende(e, s, t, h.peso_sobra_mp, v.kg_peca); e.livro.push({ t, tipo: 'pesou', kg: arred(h.peso_sobra_mp, 2) }); }
      if (viva) s.borracha.push({ t, tipo: 'sobrou', kg: arred(h.peso_sobra_mp, 2) });
      const pausa = e.pausas_jantar.filter(x => x.sessao_id === s.id && !x.finalizado_em).pop(); if (pausa) pausa.finalizado_em = iso(t);
      const fim = viva ? t : ms(s.pausada_em); cortaParadas(e, s, fim);
      e.historico_turnos.push(Object.assign({}, h, {
        id: s.id, op: s.op, peca: s.peca, turno_id: s.turno_id, turno: s.turno, dia: diaDe(s), turno_planilha: (turnoPorId(s.turno_id) || {}).planilha, turno_min: doTurnoNaMaquina(s.turno_id), operador: s.operador, maquina: s.maquina, lote_mp: lotesDe(s, 0, Infinity).join(SEPARA) || s.lote_mp, lote_fim: s.lote_mp, borracha: s.borracha, lote_arame: s.lote_arame, meta_hora: s.meta_hora, total_produzido: Math.max(0, h.qtd_pecas - h.refugo),
        caixas_fechadas: ja.caixas, duracao_ms: totais(e, s.id).duracao, mf: 1, maquina_ms: somaTrechos(e, s, fim, 'maquina'), inicio_em: s.inicio_em, finalizado_em: iso(fim), trechos: s.trechos.map(x => [x.i, x.f])
      }, resumoParado(e, s, fim)));
      e.producoes_ativas = e.producoes_ativas.filter(x => x.id !== s.id);
    }
  };
  /* ---------- a produção estava na injetora errada ----------
     Ela passa inteira de uma para a outra, aberta ou encerrada, com tudo o que foi lançado nela. O que é de uma injetora só se refaz nas duas: a caixa aberta, o
     tempo que valeu e a conta da balança. O número da caixa já está na etiqueta, então não muda, e cada injetora continua na conta dela. */
  const DELE = ['apontamentos_hora', 'historico_caixas', 'pausas_jantar', 'paradas_maquina', 'trocas_borracha', 'manutencoes_maquina', 'chamados'], DATA = { producoes_ativas: 'inicio_em', trocas_borracha: 'trocado_em', apontamentos_hora: 'registrado_em', historico_caixas: 'fechado_em', historico_turnos: 'finalizado_em', chamados: 'criado_em', manutencoes_maquina_notas: 'criado_em' };
  function separa(e, id) {
    const dele = {}, resto = Object.assign({}, e), parte = (tb, meu) => { dele[tb] = (e[tb] || []).filter(meu); resto[tb] = (e[tb] || []).filter(x => !meu(x)); }; for (const tb of ['producoes_ativas', 'historico_turnos']) parte(tb, x => x.id === id); for (const tb of DELE) parte(tb, x => x.sessao_id === id);
    const m = new Set(dele.manutencoes_maquina.map(x => x.id)); parte('manutencoes_maquina_notas', n => m.has(n.manutencao_id)); return { dele, resto };
  }
  function junta(e, dele) { const n = Object.assign({}, e); for (const tb in dele) if (dele[tb].length) { const c = DATA[tb] || 'iniciado_em'; n[tb] = (e[tb] || []).concat(dele[tb]).sort((x, y) => ms(x[c]) - ms(y[c])); } return n; }
  function passaTurno(a, b, v, t) {
    const s = sessao(a, v.turno), h = s ? null : encerrado(a, v.turno), x = s || h, para = b.maquina; if (!x) return nega('sumiu', 'Este turno não está mais nesta injetora.');
    if (s) { const r = rodando(b); if (r && s.situacao === 'rodando') return nega('ocupada', `A ${para} está com ${r.operador}. Mude ou encerre a dele primeiro.`); if (b.producoes_ativas.some(p => p.operador_id === s.operador_id)) return nega('aberta', `${s.operador} já tem uma produção aberta na ${para}.`); }
    const { dele, resto } = separa(a, x.id), mnt = dele.manutencoes_maquina, tr = s ? s.trechos.map(k => [k.i, k.f == null ? t : k.f]) : h.trechos || [], toca = l => l.some(m => tr.some(([i, f]) => ms(m.iniciado_em) < f && (m.finalizado_em ? ms(m.finalizado_em) : t) > i));
    /* manutenção que era só de uma das injetoras, no meio do turno dele: o tempo que valeu muda por essa diferença, e só por ela */
    const sc = s || comoSessao(h), outra = toca(resto.manutencoes_maquina) || toca(b.manutencoes_maquina), util = e => { const m = tempoDaMeta(Object.assign({}, e, { apontamentos_hora: dele.apontamentos_hora }), sc.id); return dele.apontamentos_hora.map(k => m.get(k) || 0); }, era = outra ? util(a) : null; a.ult_caixa = parseInt(proximaCaixa(a), 10) - 1; for (const c of dele.historico_caixas) if (c.veio === para) delete c.veio; else if (!c.veio) c.veio = a.maquina;
    for (const tb in dele) for (const k of dele[tb]) if ('maquina' in k) k.maquina = para; const novo = junta(b, dele); for (const tb in dele) { a[tb] = resto[tb]; b[tb] = novo[tb]; }
    if (mnt.some(m => !m.finalizado_em)) { b.situacao_manual = 'manutencao'; if (a.situacao_manual === 'manutencao' && !a.manutencoes_maquina.some(m => !m.finalizado_em)) a.situacao_manual = null; }
    /* o peso da peça que ele acertou vale na outra também. A conta da balança recomeça na próxima pesagem, porque a borracha era de outra máquina */
    const tem = new Set(b.pesos.map(p => p.t)); b.pesos = b.pesos.concat(a.pesos.filter(p => !tem.has(p.t) && p.operador === x.operador && p.peca === x.peca && tr.some(([i, f]) => p.t >= i && p.t <= f)).map(p => Object.assign({}, p))).sort((p, q) => p.t - q.t); a.livro = []; b.livro = [];
    if (outra) { util(b).forEach((n, k) => { const l = dele.apontamentos_hora[k], d = Math.max(-l.duracao_ms, n - era[k]); l.duracao_ms += d; if (h) h.duracao_ms = Math.max(0, (h.duracao_ms || 0) + d); }); if (h) refazParadas(b, h); }
    /* a que ele abriu vai com ele: quem mais estava numa injetora ou na outra nessas horas tem o tempo contado de novo */
    for (const m of mnt) { const i = ms(m.iniciado_em), f = m.finalizado_em ? ms(m.finalizado_em) : t; refazTempos(a, i, f); refazTempos(b, i, f); }
    /* o que tinha sido apagado dele também vai, para o desfazer continuar valendo */
    const doTurno = m => m.linhas && !m.antigo && Object.values(m.linhas).some(l => l.some(k => k.sessao_id === x.id)), vao = (a.mexidas || []).filter(doTurno); if (vao.length) { a.mexidas = a.mexidas.filter(m => !doTurno(m)); for (const m of vao) for (const l of Object.values(m.linhas)) for (const k of l) if (k.sessao_id === x.id && 'maquina' in k) k.maquina = para; b.mexidas = (b.mexidas || []).concat(vao).sort((p, q) => p.t - q.t); }
    soltaHora(a, x.id); if (v.tx) anota(b, v, t, 'mudou'); return null;
  }
  /* o mesmo comando nas duas injetoras. As duas ficam sabendo que ele já foi feito */
  function passar(a, b, o) { if (jaFez(b, o.id)) return { ok: true, repetido: true }; const r = passaTurno(a, b, o.v, o.t); if (r) return { ok: false, erro: r.erro, codigo: r.codigo }; delete a.passos; delete b.passos; marcaFeito(a, o); marcaFeito(b, o); return { ok: true }; }
  /* linhas simples: chamados, caixas, manutenção e observações entram e mudam direto, sem disputar a máquina */
  function linha(e, o) {
    if (o.k === 'nada') return null;
    if (o.k === 'set') { Object.assign(e, o.v); return null; }
    const tab = e[o.tb]; if (!Array.isArray(tab)) return nega('tabela', 'Tabela desconhecida: ' + o.tb);
    if (o.k === 'ins') { if (!tab.some(x => x.id === o.v.id)) tab.push(Object.assign({}, o.v)); return null; }
    const i = tab.findIndex(x => x.id === o.lid);
    if (o.k === 'upd') { if (i < 0) return nega('sumiu', 'Este registro não existe mais.'); /* resolvido nos dois lados quase ao mesmo tempo: vale quem resolveu primeiro */ if ((tab[i].finalizado_em && o.v.finalizado_em) || (tab[i].resolvido_em && o.v.resolvido_em)) return null; tab[i] = Object.assign({}, tab[i], o.v); return null; }
    if (o.k === 'del') { if (i >= 0) tab.splice(i, 1); return null; }
    return nega('comando', 'Comando desconhecido.');
  }
  /* aplica um comando no estado. Repetir o mesmo comando não faz nada: por isso reenviar depois de uma queda de rede é seguro */
  const jaFez = (e, id) => { for (const d in e.feitos) if ((' ' + e.feitos[d] + ' ').includes(' ' + id + ' ')) return true; return false; };
  const marcaFeito = (e, o) => { const d = Math.floor((o.t || 0) / DIA); e.feitos[d] = e.feitos[d] ? e.feitos[d] + ' ' + o.id : String(o.id); };
  function aplicar(e, o) {
    if (jaFez(e, o.id)) return { ok: true, repetido: true };
    const f = o.k === 'rpc' && PASSOS[o.fn] && !e.avulso ? foto(e) : null, r = o.k === 'rpc' ? (FN[o.fn] ? FN[o.fn](e, o.v, o.t) : nega('comando', 'Comando desconhecido: ' + o.fn)) : linha(e, o);
    if (r && r.erro) return { ok: false, erro: r.erro, codigo: r.codigo }; if (f) guardaPasso(e, o, f); else if (e.passos && !neutro(o)) delete e.passos;
    marcaFeito(e, o); return { ok: true };
  }
  /* o estado de cada injetora viaja inteiro a cada gravação, então não pode crescer para sempre. Fica o dia de hoje (das 06h em diante) e tudo desde que
     começou quem ainda está com o turno aberto. O resto já está nas abas da planilha; aqui só sobra o resumo que as contas usam. */
  const etiquetaDe = c => { const r = {}; for (const k of ['id', 'op', 'maquina', 'operador', 'peca', 'material', 'caixa_num', 'injetadas', 'qtd_pecas', 'refugo', 'lote_mp', 'lote_arame', 'fechado_em', 'dia']) if (c[k] !== undefined) r[k] = c[k]; return r; };
  /* de que dia de trabalho é a caixa: a do turno da noite é do dia em que ele entrou, mesmo fechada de madrugada */
  const diaCaixa = c => (c.dia > 0 ? Number(c.dia) : diaDaMaquina(ms(c.fechado_em)));
  /* as caixas desta injetora que ainda dá para imprimir de novo no tablet, a mais nova primeiro */
  const etiquetas = e => (e.etq || []).filter(c => !e.historico_caixas.some(x => x.id === c.id)).concat(e.historico_caixas).sort((a, b) => ms(b.fechado_em) - ms(a.fechado_em));
  function enxuga(e, t) {
    /* antes de jogar fora o que já está na planilha, a régua das peças aprende com as coletas e com o refugo dos turnos que fecharam */
    const P = raiz.Parametros || (typeof module !== 'undefined' && module.exports ? require('./parametros.js') : null); if (P && P.aprende) P.aprende(e);
    const abertas = e.producoes_ativas.map(s => s.trechos[0].i), corte = Math.min(comecoDoDia(t), ...abertas), velho = v => v != null && ms(v) < corte;
    const saiA = e.apontamentos_hora.filter(a => velho(a.registrado_em)), saiC = e.historico_caixas.filter(c => velho(c.fechado_em));
    /* o que o desfazer guarda vale por pouco tempo, e não atravessa a virada do dia: as linhas de ontem já saíram daqui */
    if (e.passos) { e.passos = saiA.length || saiC.length ? [] : e.passos.filter(p => p.t > t - HORA); if (!e.passos.length) delete e.passos; }
    if (saiA.length || saiC.length) {
      const so = { apontamentos_hora: saiA, historico_caixas: saiC, resto: e.resto }, resto = {}, ops = new Set(Object.keys(e.resto).concat(saiA.map(a => a.op), saiC.map(c => c.op)));
      for (const op of ops) { const x = caixaAberta(so, op); if (x.inj || x.ref) resto[op] = { inj: x.inj, ref: x.ref }; }
      /* o turno encerrado que fica aqui sem o hora a hora dele: para mudar, vale o que está guardado na planilha */ const sem = new Set(saiA.concat(saiC).map(x => x.sessao_id)); for (const h of e.historico_turnos) if (sem.has(h.id)) h.magro = 1;
      /* a caixa sai da conta, e a etiqueta dela continua à mão no tablet por um dia e meio: quem fechou às 5h55 ainda pode precisar de outra às 6h10 */
      const etq = (e.etq || []).concat(saiC.map(etiquetaDe)).filter(c => ms(c.fechado_em) > t - 36 * HORA).slice(-24); if (etq.length) e.etq = etq; else delete e.etq;
      e.antes = feitasPorOrdem({ antes: e.antes, apontamentos_hora: saiA }); e.resto = resto; e.ult_caixa = parseInt(proximaCaixa(e), 10) - 1;
      e.apontamentos_hora = e.apontamentos_hora.filter(a => !velho(a.registrado_em)); e.historico_caixas = e.historico_caixas.filter(c => !velho(c.fechado_em));
    }
    /* o último turno encerrado fica sempre: é dele que saem a sobra de borracha e os lotes para quem começa depois */
    const ult = e.historico_turnos.reduce((u, h) => (!u || ms(h.finalizado_em) >= ms(u.finalizado_em) ? h : u), null); e.historico_turnos = e.historico_turnos.filter(h => h === ult || !velho(h.finalizado_em));
    e.pausas_jantar = e.pausas_jantar.filter(p => !velho(p.finalizado_em)); e.manutencoes_maquina = e.manutencoes_maquina.filter(m => !velho(m.finalizado_em)); e.paradas_maquina = e.paradas_maquina.filter(p => (p.finalizado_em ? !velho(p.finalizado_em) : sessao(e, p.sessao_id))); e.trocas_borracha = (e.trocas_borracha || []).filter(x => !velho(x.trocado_em));
    e.manutencoes_maquina_notas = e.manutencoes_maquina_notas.filter(n => e.manutencoes_maquina.some(m => m.id === n.manutencao_id)); e.chamados = e.chamados.filter(c => c.status === 'pendente' || !(ms(c.resolvido_em) < t - 8 * DIA));
    /* das coletas de parâmetros ficam as de hoje e a última de cada ferramenta, que serve de comparação na próxima */
    const ja = new Set(); e.parametros = (e.parametros || []).slice().sort((a, b) => ms(b.coletado_em) - ms(a.coletado_em)).filter(p => { const k = p.ferramenta + '|' + p.material, nova = !ja.has(k); ja.add(k); return nova || !velho(p.coletado_em); }).slice(0, 40).reverse();
    const u = e.livro.map(x => x.tipo).lastIndexOf('pesou'); e.livro = e.livro.filter((x, i) => i >= u || x.t >= corte);
    /* dos pesos ficam os novos e, de cada peça, o último que valeu e o último que a balança disse */
    const fica = new Set(); e.pesos.forEach((p, i) => { if (p.t >= corte) fica.add(i); }); const vistos = {}; for (let i = e.pesos.length - 1; i >= 0; i--) { const p = e.pesos[i], k = p.peca + '|' + p.material, v = (vistos[k] = vistos[k] || {}); if (!v.ult) { v.ult = 1; fica.add(i); } if (p.vale && !v.vale) { v.vale = 1; fica.add(i); } } e.pesos = e.pesos.filter((_, i) => fica.has(i));
    for (const d in e.feitos) if (Number(d) < Math.floor(t / DIA) - 10) delete e.feitos[d];
    /* o que foi mexido fica três dias; o que foi apagado pesa mais, então os mais velhos perdem o desfazer antes de o estado crescer demais */
    if (e.mexidas) { e.mexidas = e.mexidas.filter(m => m.t > t - 3 * DIA); let peso = 0; for (let i = e.mexidas.length - 1; i >= 0; i--) if (e.mexidas[i].linhas) { peso += JSON.stringify(e.mexidas[i].linhas).length; if (peso > 60000) delete e.mexidas[i].linhas; } if (!e.mexidas.length) delete e.mexidas; }
    return e;
  }
  /* manutenção e "parada" marcadas à mão valem mais; sem ninguém rodando e com alguém no almoço, a máquina está em pausa */
  const situacao = e => e.situacao_manual || (!rodando(e) && pausadas(e).length ? 'pausa_jantar' : null);

  /* ---------- linha da planilha "Controle de produção" ---------- */
  const COLUNAS = ['Carimbo de data/hora', 'Data', 'CÓDIGO DO PRODUTO', 'Material', 'Quantidade de Peças', 'Refugo', 'Operador', 'Motivo Refugo', 'Nº de Injetadas', 'Ordem de Produção', 'Nº de cavidades', 'Turno', 'Maquina', 'Nº do lote M.P', 'Peso da Matéria Prima utilizada', 'Peso da Sobra de Matéria Prima', 'OCORREU TROCA DE FERRAMENTA?', 'Houve Parada de Máquina?', 'Início Parada', 'Máquina voltou', 'Motivo parada', 'Você fez Hora Extra?', 'Refugo Arame', 'Nº do lote Arame', 'Liberação 1 - Início de Turno', 'Liberação 2 - Fim de Turno', 'Horas na máquina', 'Tempo em manutenção', 'ID do apontamento', 'Desempenho', '% de refugo', 'Tempo de parada'];
  /* o motivo da pausa é o Admin que escreve: qualquer um que fale em trocar o molde ou a ferramenta marca a coluna */
  const TROCOU = /troca\S*\s+(?:d[eoa]s?\s+|[oa]s?\s+)?(?:molde|ferrament|matriz)/i;
  const LIBERACAO = { ok: 'Realizada - defeito Não encontrado', defeito: 'Realizada - Defeito Encontrado' };
  const p2 = doisD;
  const hm = t => { const d = new Date(t); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
  const dma = t => { const d = new Date(t); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`; };
  const horas = m => { const n = Math.round(m / MIN); return `${Math.floor(n / 60)}:${p2(n % 60)}`; };
  const fmtKg = n => String(arred(n, 1)).replace('.', ',') + ' kg';
  /* desempenho e refugo de um turno encerrado, como fração. É a mesma conta da tela: injetadas sobre a meta do tempo que valeu */
  const desempenho = h => { const m = (h.meta_hora || 0) * (h.duracao_ms || 0) / HORA; return m > 0 ? h.injetadas / m : null; }, refugoDe = h => (h.qtd_pecas > 0 ? (h.refugo || 0) / h.qtd_pecas : null);
  /* na planilha de vocês, "utilizada" é o que entrou na máquina, com a sobra na coluna ao lado: a linha segue esse costume */
  function linhaPlanilha(h) {
    const fim = ms(h.finalizado_em), t = turnoPorId(h.turno_id), num = n => String(n == null ? '' : n).replace('.', ','), parou = h.motivo_parada && h.motivo_parada !== 'Não houve parada';
    return [`${dma(fim)} ${hm(fim)}:${p2(new Date(fim).getSeconds())}`, dma(h.dia || diaProducao(fim)), h.peca, h.material, h.qtd_pecas, h.refugo, h.operador, h.refugo > 0 ? (h.motivo_refugo_detalhe || h.motivo_refugo) : 'Sem Refugo', h.injetadas, h.op, h.cavidades, h.turno_planilha || (t ? t.planilha : h.turno), h.maquina, h.lote_mp, num(arred((h.peso_mp || 0) + (h.peso_sobra_mp || 0), 2)), num(h.peso_sobra_mp), [h.motivo_parada, h.parada_detalhe, ...(h.paradas || []).map(p => p[0])].some(x => TROCOU.test(x || '')) ? 'Sim' : 'Não',
      parou || h.parada_inicio ? 'Sim' : 'Não', h.parada_inicio ? hm(ms(h.parada_inicio)) : '', h.parada_fim ? hm(ms(h.parada_fim)) : '', parou ? (h.parada_detalhe || h.motivo_parada) : h.paradas && h.paradas.length ? h.paradas[0][0] : (h.parada_inicio ? 'Manutenção' : ''), h.hora_extra === 'sim' ? (h.hora_extra_detalhe || 'Sim') : 'Não', h.refugo_arame || 0, h.lote_arame, LIBERACAO[h.liberacao1] || '', LIBERACAO[h.liberacao2] || '', horas(h.maquina_ms == null ? h.duracao_ms : h.maquina_ms), horas(h.manutencao_ms || 0), h.id, desempenho(h) == null ? '' : Math.round(arred(desempenho(h) * 100, 6)) + '%', refugoDe(h) == null ? '' : num(arred(refugoDe(h) * 100, 1)) + '%', h.parada_ms == null ? '' : horas(h.parada_ms)];
  }

  const R = { diaCaixa, ehCafe, cafesDe, cafeMarcado, paraMeta, MIN, HORA, DIA, FORMATO, TABELAS, LETRAS, ORIGINAIS, TURNOS, TROCOU, turnoPorId, poeTurnos, arrumaTurno, confereTurno, monta, trabalho, naMaquina, doTurnoNaMaquina, relogio, hNoMeio, diaDe, diaDoH, virada, comecoDoDia, vazio, aplicar, passar, separa, junta, rodando, pausadas, sessao, situacao, tempoUtil, somaTrechos, cronometro, tempoConserto, paradaAberta, tempoParada, paradasDe, motivoDe, porMotivo, pausasDe, estadosDoDia, somaEstados, filhos, corrige, tempoRodando, contaDesde, totais, kgTrecho, kgUsado, borrachaAgora, doProduto, pesosDe, pesoEm, caixaAberta, caixaErrada, ocupadaEntre, PASSOS, ultimoPasso, proximaCaixa, feitasPorOrdem, enxuga, etiquetas, jaFez, casas, emenda, relogioHora, tempoDaMeta, semMetaFixa, metaAte, tetoBorracha, sobraPelaConta, sobraNaMaquina, SEPARA, lotesDe, lotesDaCaixa, tirouEm, restaEm, trechosDe, fimDoTurno, corta, diaDoTurno, diaDaMaquina, foraDoHorario, semIntervalos, cafes, consertos, COLUNAS, linhaPlanilha, desempenho, refugoDe, iso, ms, arred, meiaNoite, diaProducao, hm, dma, horas, fmtKg, nomes: Object.keys(FN) };
  if (typeof module !== 'undefined' && module.exports) module.exports = R; else raiz.Regras = R;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===================== parametros.js ===================== */
/* Coleta de parâmetros da injetora: os mesmos campos, na mesma ordem e com os mesmos títulos da planilha "Controle de parâmetros (respostas)".
   As faixas não barram ninguém: servem para perguntar "está certo?" quando o número parece erro de digitação. Saíram das coletas que já existem. */
(function (raiz) {
  'use strict';
  const SN = ['SIM', 'NÃO'];
  /* k: nome curto; n: número da pergunta; col: título na planilha; f: faixa comum; dec: casas depois da vírgula; op: escolha em vez de número */
  const CAMPOS = [
    { k: 'vel_inj', n: 3, t: 'Velocidade de injeção', col: '3. Velocidade de injeção?', f: [4, 130], dec: 2 },
    { k: 'pres_inj', n: 4, t: 'Pressão de injeção', col: '4. Pressão de injeção?', f: [50, 250], dec: 1 },
    { k: 'pres_rec', n: 5, t: 'Pressão de recalque', col: '5. Pressão de recalque?', f: [20, 250], dec: 1 },
    { k: 'tempo_rec', n: 6, t: 'Tempo de recalque', col: '6. Tempo de recalque?', f: [1, 30], dec: 1, un: 's' },
    { k: 'vulc', n: 7, t: 'Tempo de vulcanização', col: '7. Tempo de Vulcanização?', f: [25, 200], un: 's' },
    { k: 'dosagem', n: 8, t: 'Dosagem', col: '8. Dosagem?', f: [5, 230], dec: 1 },
    { k: 'vel_dos', n: 9, t: 'Velocidade de dosagem', col: '9. Velocidade de Dosagem?', f: [40, 150], dec: 1 },
    { k: 'ctrl_dos', n: 10, t: 'Controle de dosagem', col: '10. Controle de Dosagem?', op: SN },
    { k: 'tempo_dos', n: 11, t: 'Tempo de controle de dosagem', col: '11. Tempo de controle de dosagem:', f: [0, 120], dec: 2, un: 's' },
    { k: 'temp_sup', n: 12, t: 'Temperatura da placa superior', col: '12. Temperatura da placa superior:', f: [140, 230], un: '°C' },
    { k: 'temp_inf', n: 13, t: 'Temperatura da placa inferior', col: '13. Temperatura da placa inferior:', f: [140, 230], un: '°C' },
    { k: 'cunhagem', n: 14, t: 'Cunhagem', col: '14. Cunhagem?', op: SN },
    { k: 'ventila', n: 15, t: 'Ventilação / degasagem', col: '15. Ventilação / Degasagem?', f: [0, 6] },
    { k: 'comuta', n: 16, t: 'Comutação', col: '16. Comutação?', f: [1, 30], dec: 1 },
    { k: 'tempo_inj', n: 17, t: 'Tempo de injeção', col: '17. Tempo de injeção:', f: [0.5, 60], dec: 2, un: 's' },
    { k: 'ciclo', n: 18, t: 'Tempo de ciclo da máquina', col: '18. Tempo de ciclo de Maquina :', f: [40, 250], dec: 2, un: 's' },
    { k: 'peso', n: null, t: 'Peso da peça total', col: 'Peso da peça total:', f: [20, 1000], dec: 1, un: 'g' }
  ];
  const FOTO = 'Foto de liberação de peças', LIBERADO = ['Liberado', 'Liberado Condicional', 'Não Liberado'], PLACAS = ['1 Placa', '2 Placas'], SEM_DEFEITO = 'Sem defeito';
  /* por que o parâmetro mudou. O último é para quem não sabe, e tira os outros */
  const MUDOU = ['Peça com defeito', 'Troca de molde', 'Outro lote de borracha', 'Temperatura da máquina', 'Baixar o ciclo', 'Não sei'];
  /* pela hora em que o turno entra: vale para qualquer turno que o Admin criar */
  const periodo = t => (t.entra >= 240 && t.entra < 720 ? 'DIA' : t.entra >= 720 && t.entra < 1080 ? 'TARDE' : 'NOITE'), molde = protecao => (protecao === '2 Placas' ? '03' : '02');
  const nBr = v => String(v).replace('.', ',');

  /* devolve a dúvida, ou nada quando o número é comum. 'v' são os valores já coletados; 'antes', os da última coleta da mesma ferramenta */
  function duvida(c, n, v, antes) {
    if (c.op) return ''; const [a, b] = c.f;
    if (n < a || n > b) return `${nBr(n)} é fora do comum aqui. O normal fica entre ${nBr(a)} e ${nBr(b)}.`;
    if (c.k === 'ciclo' && v && v.vulc != null && n < v.vulc) return `O ciclo ficou menor que a vulcanização, que é ${nBr(v.vulc)} s.`;
    const u = antes && antes[c.k]; if (typeof u === 'number' && u > 0 && n > 0 && Math.abs(n - u) > 2 && (n > u * 2 || n < u / 2)) return `Na última coleta era ${nBr(u)}. Mudou tanto assim?`;
    return '';
  }
  /* ---------- o ideal de cada peça sai das coletas ----------
     Cada injetora leva no estado uma régua: de cada peça, as últimas coletas que podem ensinar, isto é, liberada, sem defeito, com ciclo e peso. Quando o
     turno fecha entra o refugo dele, e na hora da conta só vale quem ficou dentro da meta: a média de tudo seria o costume, não o ideal.
       Ciclo e peso: juntam a régua de todas as injetoras. Qualquer aparelho chega no mesmo número, com ou sem internet.
       Os outros ajustes: só a régua da própria injetora, porque a mesma peça pede números bem diferentes em máquinas de marcas diferentes.
     Uma linha da régua: [coleta, minuto, cavidades, turno ainda aberto ou 0, refugo do turno em % ou nada, e os campos na ordem de CAMPOS] */
  const IDEAL = { janela: 60, guarda: 20, pecas: 14, cav: [0.7, 1.4] }, POS = Object.fromEntries(CAMPOS.map((c, i) => [c.k, 5 + i])), CI = POS.ciclo, PE = POS.peso, RESULTADO = ['ciclo', 'peso'];
  /* o Admin escolhe o percentil, quantas coletas boas bastam e quais campos entram, cada um com a sua folga em %. Os de fábrica são os dez que mais mudam
     de uma coleta para outra; as folgas saíram de quanto cada um costuma variar. Em SIM ou NÃO não há folga: ou é igual, ou não é */
  const FOLGA = { vel_inj: 10, pres_inj: 15, pres_rec: 25, tempo_rec: 25, vulc: 10, dosagem: 10, vel_dos: 10, ctrl_dos: 0, tempo_dos: 20, temp_sup: 3, temp_inf: 3, cunhagem: 0, ventila: 10, comuta: 20, tempo_inj: 25, ciclo: 10, peso: 7 };
  const DE_FABRICA = ['pres_inj', 'pres_rec', 'vulc', 'dosagem', 'tempo_dos', 'temp_sup', 'temp_inf', 'tempo_inj', 'ciclo', 'peso'], escolhe = ks => Object.fromEntries(CAMPOS.filter(c => ks.includes(c.k)).map(c => [c.k, FOLGA[c.k]])), CFG = { pct: 20, min: 5, campos: escolhe(DE_FABRICA) };
  const liso = v => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), chave = (peca, material) => `${liso(peca)}|${liso(material)}`, campo = k => CAMPOS[POS[k] - 5];
  const ar = (n, c) => { const k = 10 ** (c || 0); return Math.round(n * k + 1e-9) / k; }, noMeio = (l, p) => { const s = l.slice().sort((a, b) => a - b), i = p / 100 * (s.length - 1), a = Math.floor(i), b = Math.ceil(i); return s[a] + (s[b] - s[a]) * (i - a); };
  const defeitosDe = c => (c.analise || []).filter(x => x && x !== SEM_DEFEITO), ensina = c => !!(c && c.v && c.v.ciclo > 0 && c.v.peso > 0 && c.cavidades > 0 && c.ferramenta && c.liberado === LIBERADO[0] && !defeitosDe(c).length);
  const cru = (c, v) => (v == null || v === '' ? null : c.op ? (v === c.op[0] ? 1 : 0) : typeof v === 'number' ? v : null);
  function aprende(e) {
    const r = Object.assign({}, e.regua), fim = new Map((e.historico_turnos || []).map(h => [h.id, h])), abertas = new Set((e.producoes_ativas || []).map(s => s.id));
    for (const c of e.parametros || []) { if (!ensina(c)) continue; const k = chave(c.ferramenta, c.material), l = r[k] || []; if (!l.some(x => x[0] === c.id)) r[k] = l.concat([[c.id, Math.round(new Date(c.coletado_em).getTime() / 60000), c.cavidades, c.sessao_id || 0, null].concat(CAMPOS.map(f => cru(f, c.v[f.k])))]); }
    const fecha = (x, ref) => { const y = x.slice(); y[3] = 0; y[4] = ref; return y; };
    for (const k in r) r[k] = r[k].map(x => { if (!x[3]) return x; const h = fim.get(x[3]); return h ? fecha(x, h.qtd_pecas > 0 ? ar((h.refugo || 0) / h.qtd_pecas * 100, 2) : null) : abertas.has(x[3]) ? x : fecha(x, x[4]); }).sort((a, b) => a[1] - b[1]).slice(-IDEAL.guarda);
    const ks = Object.keys(r), ult = k => r[k][r[k].length - 1][1]; if (ks.length > IDEAL.pecas) for (const k of ks.sort((a, b) => ult(b) - ult(a)).slice(IDEAL.pecas)) delete r[k];
    if (Object.keys(r).length) e.regua = r; else delete e.regua; return e;
  }
  /* as linhas que servem para esta peça, a mais nova primeiro. Cavidade travada não separa: vale quem tinha um número parecido, e o peso é comparado por cavidade */
  function linhasDe(reguas, c, fora) { const k = chave(c.ferramenta, c.material), cav = c.cavidades || 1, m = new Map(); for (const r of reguas) for (const x of (r && r[k]) || []) if (x[0] !== fora && x[2] / cav >= IDEAL.cav[0] && x[2] / cav <= IDEAL.cav[1]) m.set(x[0], x); return [...m.values()].sort((a, b) => b[1] - a[1]); }
  /* refugo que ainda ensina: o da meta ou, na peça que costuma dar mais que isso, o do meio dela. Sem isso a peça difícil nunca teria ideal */
  const limite = (l, cfg) => { const q = l.map(x => x[4]).filter(v => v != null); return q.length ? Math.max(cfg.ref, ar(noMeio(q, 50), 2)) : cfg.ref; }, vale = lim => x => !x[3] && !(x[4] > lim);
  /* como a injetora estava ajustada quando rodou melhor: o meio dos valores nas coletas mais rápidas dela */
  function ajustes(minha, c, cfg, fora) {
    const todas = linhasDe([minha], c, fora), l = todas.filter(vale(limite(todas, cfg))), v = {}; if (l.length < cfg.min) return { n: l.length, v };
    const m = l.slice().sort((a, b) => a[CI] - b[CI]).slice(0, Math.max(3, Math.round(l.length * cfg.pct / 100)));
    for (const f of CAMPOS) { if (RESULTADO.includes(f.k)) continue; const q = m.map(x => x[POS[f.k]]).filter(x => x != null); if (q.length >= Math.min(2, m.length)) v[f.k] = f.op ? f.op[noMeio(q, 50) >= 0.5 ? 0 : 1] : ar(noMeio(q, 50), f.dec || 0); }
    return { n: l.length, v };
  }
  /* c: { maquina, ferramenta, material, cavidades }. cfg: { pct, min, campos, ref (refugo da meta) }. Sem coletas boas que cheguem não há ideal: a peça está
     aprendendo. Da ordem vem o peso da injetada, que é da peça. A meta por hora não vira ciclo ideal, porque conta também o tempo de tirar a peça e montar o
     arame: só serve de teto, já que ciclo mais demorado que ele não dá a meta de jeito nenhum */
  function referencia(reguas, minha, c, ordem, cfg, fora) {
    const l = linhasDe(reguas, c, fora), cav = c.cavidades || 1, lim = limite(l, cfg), boas = l.filter(vale(lim)).slice(0, IDEAL.janela), aj = ajustes(minha, c, cfg, fora), r = { n: boas.length, nm: aj.n, total: l.length, lim, refugo: l.filter(x => !x[3] && x[4] > lim).length, abertas: l.filter(x => x[3]).length, v: aj.v };
    if (boas.length >= cfg.min) { r.de = 'historico'; r.v.ciclo = ar(noMeio(boas.map(x => x[CI]), cfg.pct), 1); r.v.peso = ar(noMeio(boas.map(x => x[PE] / x[2]), 50) * cav, 1); return r; }
    const o = ordem && liso(ordem.peca) === liso(c.ferramenta) ? ordem : null; r.de = o ? 'ordem' : ''; if (o && o.meta_hora > 0) { r.teto = ar(3600 / o.meta_hora, 1); r.meta = o.meta_hora; } if (o && o.kg_injetada > 0) r.v.peso = ar(o.kg_injetada * 1000 / (o.cavidades || cav) * cav, 1); return r;
  }
  /* a coleta guarda o ideal da hora dela. Até 28/12 a meta da ordem era guardada como se fosse o ciclo ideal: aqui ela volta a ser só o teto */
  const limpo = ref => { if (!ref || ref.de !== 'ordem' || !ref.v || ref.v.ciclo == null) return ref; const v = Object.assign({}, ref.v), teto = v.ciclo; delete v.ciclo; return Object.assign({}, ref, { v, teto, meta: Math.round(3600 / teto) }); };
  const NOTA = { boa: 'Boa', atencao: 'Atenção', ruim: 'Ruim' }, PESA = { boa: 0, atencao: 1, ruim: 2 }, nivel = (d, f) => (d <= f + 1e-9 ? 'boa' : d <= 2 * f + 1e-9 ? 'atencao' : 'ruim'), MIN_VAR = 1e-9;
  /* boa até a folga, atenção até o dobro dela, ruim daí em diante. Ciclo rápido nunca é problema; o resto é, para os dois lados.
     O resultado manda: ciclo, peso e peça não liberada é que fazem a nota ruim. Ajuste fora do ideal acende atenção quando passa de 1 em cada 4: se o ciclo e o
     peso estão bons, a máquina só está diferente. Sem ciclo nem peso na conta, mais da metade dos ajustes fora também é ruim */
  function julga(c, ref, cfg) {
    ref = limpo(ref); const v = c.v || {}, i = (ref && ref.v) || {}, r = { geral: null, campos: {}, fora: 0, ajustes: 0, porque: [] }, poe = (n, tx) => { if (r.geral == null || PESA[n] > PESA[r.geral]) r.geral = n; if (tx) r.porque.push(tx); }, qual = ref && ref.de === 'ordem' ? 'do que a ordem pede' : 'do ideal', aj = [];
    for (const f of CAMPOS) {
      const folga = cfg.campos[f.k], a = v[f.k], b = i[f.k]; if (folga == null || a == null || b == null) continue;
      if (f.op) { r.campos[f.k] = a === b ? 'boa' : 'atencao'; if (a !== b) aj.push(`${f.t}: ${a}, nas melhores é ${b}`); r.ajustes++; continue; }
      const d = a - b, n = f.k === 'ciclo' && d <= 0 ? 'boa' : Math.abs(d) < MIN_VAR ? 'boa' : b > 0 ? nivel(Math.abs(d) / b * 100, folga) : 'ruim', tx = n === 'boa' ? '' : `${f.k === 'ciclo' ? 'Ciclo' : f.k === 'peso' ? 'Peso' : f.t} ${nBr(ar(Math.abs(d), RESULTADO.includes(f.k) ? 0 : f.dec || 0))}${f.un ? ' ' + f.un : ''} ${d > 0 ? 'acima' : 'abaixo'} ${RESULTADO.includes(f.k) ? qual : `do ideal, que é ${nBr(b)}`}`; r.campos[f.k] = n;
      if (RESULTADO.includes(f.k)) poe(n, tx && f.k === 'peso' ? `${tx}: confira ${d > 0 ? 'a rebarba' : 'se tem falha na peça'}` : tx); else { r.ajustes++; if (tx) aj.push(tx); }
    }
    r.fora = aj.length; const temResultado = r.geral != null;
    if (r.ajustes) { const p = r.fora / r.ajustes; poe(p <= 0.25 + 1e-9 ? 'boa' : p <= 0.5 + 1e-9 || temResultado ? 'atencao' : 'ruim'); r.porque.push(...aj); }
    if (c.liberado === LIBERADO[2]) poe('ruim', 'Não foi liberada'); else if (/condic/i.test(c.liberado || '')) poe('atencao', 'Liberada com condição'); const q = defeitosDe(c); if (q.length) poe('atencao', `Defeito: ${q.join(', ')}`);
    /* ainda aprendendo: dá para dizer o que está errado, mas não que ela está boa */
    if (!ref || ref.de !== 'historico') { if (ref && ref.teto && cfg.campos.ciclo != null && v.ciclo > ref.teto) { r.campos.ciclo = 'ruim'; poe('ruim', `Com ciclo de ${nBr(v.ciclo)} s não dá a meta da ordem, de ${nBr(ref.meta)} por hora`); } if (r.geral === 'boa') r.geral = null; }
    return r;
  }
  /* a escolha do Admin numa linha que se lê: "Percentil 20%; Mínimo 5 coletas; Tempo de vulcanização 10%; ...; Cunhagem" */
  const textoCfg = c => [`Percentil ${nBr(c.pct)}%`, `Mínimo ${c.min} coletas`].concat(CAMPOS.filter(f => c.campos[f.k] != null).map(f => (f.op ? f.t : `${f.t} ${nBr(c.campos[f.k])}%`))).join('; ');
  function leCfg(tx) {
    const r = { pct: CFG.pct, min: CFG.min, campos: {} }, num = s => Number(String(s).replace(',', '.')); for (const p of String(tx || '').split(';')) { const m = /^(.*?)\s*(\d+(?:[.,]\d+)?)?\s*(?:%|coletas?)?\s*$/i.exec(p.trim()), nome = liso(m && m[1]), n = m && m[2] != null ? num(m[2]) : null; if (!nome) continue; if (nome === 'percentil') { if (n >= 1 && n <= 90) r.pct = n; } else if (nome === 'minimo') { if (n >= 1 && n <= 50) r.min = Math.round(n); } else { const f = CAMPOS.find(x => liso(x.t) === nome); if (f) r.campos[f.k] = f.op ? 0 : n > 0 && n <= 100 ? n : FOLGA[f.k]; } }
    if (!Object.keys(r.campos).length) r.campos = Object.assign({}, CFG.campos); return r;
  }
  const P = { CAMPOS, FOTO, LIBERADO, PLACAS, SEM_DEFEITO, MUDOU, IDEAL, CFG, FOLGA, DE_FABRICA, RESULTADO, NOTA, periodo, molde, duvida, nBr, chave, campo, ensina, defeitosDe, aprende, linhasDe, ajustes, referencia, limpo, julga, noMeio, escolhe, textoCfg, leCfg };
  if (typeof module !== 'undefined' && module.exports) module.exports = P; else raiz.Parametros = P;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===================== abas.js ===================== */
/* Como a planilha é organizada: que abas existem, que colunas cada uma tem e como cada registro do terminal vira uma linha.
   O script da planilha não conhece nada disto: ele só cria a aba que o app pede e grava as linhas que o app manda. Por isso mudar uma
   coluna, uma regra ou uma tela é só subir o app de novo no GitHub, sem mexer no script. */
(function (raiz) {
  'use strict';
  const R = raiz.Regras || require('./regras.js'), P = raiz.Parametros || require('./parametros.js'), DIA = 86400000;
  /* sobe quando entra aba ou coluna nova: o app pede para o script criar o que falta */
  /* os motivos com que uma lista começa quando a planilha ainda não tem nenhum dela */
  const DE_FABRICA = { borracha: ['Dando refugo', 'Peça com defeito', 'Borracha queimada', 'Borracha vencida', 'Material errado'] };
  const ESQUEMA = 7;

  /* ---------- datas e horas do jeito que a planilha guarda: dias desde 30/12/1899, na hora do relógio daqui ---------- */
  const serie = t => { if (t == null) return ''; const d = new Date(R.ms(t)); return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) / DIA) + 25569; };
  const soDia = t => (t == null ? '' : Math.floor(serie(t))), /* a hora sai direto do relógio, e não da data menos o dia: assim é o mesmo número que o Google guarda quando alguém digita 07:20 */ soHora = t => { if (t == null) return ''; const d = new Date(R.ms(t)); return (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; }, dura = m => (m == null ? '' : m / DIA);
  const diaNum = t => { const d = new Date(t); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  /* número de ordem, lote e matrícula entram como número quando são só algarismos, para casar com as contas que já existem na planilha */
  const num = v => (/^[1-9]\d{0,14}$/.test(String(v)) ? Number(v) : v == null ? '' : String(v)), pct = a => { const m = (a.meta_hora || 0) * a.duracao_ms / R.HORA; return m > 0 ? a.injetadas / m : ''; };

  /* o lote aceita letras, e o Google transforma em data ou hora o que se parece com uma: 12-MAR, SET26, 10PM. Um caractere que não aparece, na frente, deixa como foi escrito; na leitura ele sai */
  const QUASE_DATA = /^(\d.*)?(jan|fev|feb|mar|abr|apr|mai|may|jun|jul|ago|aug|set|sep|out|oct|nov|dez|dec)|^\d{1,2}([ap]m?|h\d{0,2})$/i, lote = v => { const n = num(v); return typeof n === 'string' && QUASE_DATA.test(n) ? '\u2060' + n : n; };

  /* tipo de cada coluna: t texto, x texto que nunca vira número, n número, k quilos, d dia, h hora, dh dia e hora, du duração, p porcentagem */
  const FORMATO = { t: '', x: '@', n: '#,##0', k: '0.0#', d: 'dd/mm/yyyy', h: 'hh:mm', dh: 'dd/mm/yyyy hh:mm:ss', du: '[h]:mm', p: '0%', p1: '0.0%' };
  /* cor de fundo pelo número: a primeira faixa em que ele cabe. As mesmas faixas das telas */
  const VERDE = '#BFEBD2', AMARELO = '#FFE7A3', VERMELHO = '#FFC4C7';
  const ID = ['ID', 'x', 90];

  const ABAS = {
    controle: {
      nome: 'Controle de produção', chave: 'ID do apontamento', col: R.COLUNAS.map((c, i) => [c, { 0: 'dh', 1: 'd', 4: 'n', 5: 'n', 8: 'n', 10: 'n', 14: 'k', 15: 'k', 18: 'h', 19: 'h', 22: 'n', 26: 'du', 27: 'du', 28: 'x', 29: 'p', 30: 'p1', 31: 'du' }[i] || 't', { 0: 150, 2: 150, 6: 160, 7: 150, 11: 210, 12: 150, 20: 170, 21: 130, 24: 210, 25: 210 }[i] || 110]),
      linha: h => { const l = R.linhaPlanilha(h), f = R.ms(h.finalizado_em); l[0] = serie(f); l[1] = soDia(h.dia || R.diaProducao(f)); l[9] = num(h.op); l[13] = lote(h.lote_mp); l[14] = h.lancado && h.peso_mp == null ? '' : R.arred((h.peso_mp || 0) + (h.peso_sobra_mp || 0), 2); l[15] = h.peso_sobra_mp == null ? '' : h.peso_sobra_mp; l[18] = h.parada_inicio ? soHora(h.parada_inicio) : ''; l[19] = h.parada_fim ? soHora(h.parada_fim) : ''; l[23] = lote(h.lote_arame); l[26] = dura(h.maquina_ms == null ? h.duracao_ms : h.maquina_ms); l[27] = dura(h.manutencao_ms || 0); const d = R.desempenho(h), r = R.refugoDe(h); l[29] = d == null ? '' : R.arred(d, 4); l[30] = r == null ? '' : R.arred(r, 4); l[31] = h.parada_ms == null ? '' : dura(h.parada_ms); return l; },
      cores: { Desempenho: [[0.945, VERDE], [0.695, AMARELO], [0, VERMELHO]], '% de refugo': [[0.05, VERMELHO], [0.02, AMARELO], [0, VERDE]] }
    },
    hora: {
      nome: 'Hora a hora', chave: 'ID', col: [['Data', 'd', 90], ['Hora', 'h', 60], ['Injetora', 't', 160], ['Turno', 't', 80], ['Operador', 't', 170], ['OP', 't', 70], ['Peça', 't', 130], ['Matéria-prima', 't', 110], ['Cavidades', 'n', 80], ['Injetadas', 'n', 80], ['Peças', 'n', 70], ['Refugo', 'n', 70], ['Peças boas', 'n', 85], ['Motivo ou observação', 't', 200], ['Meta por hora', 'n', 95], ['Minutos valendo', 'n', 110], ['Da meta', 'p', 75], ['Lançado em', 't', 130], ['Conta desde', 'h', 90], ['Lote da borracha', 't', 130], ID],
      linha: a => [soDia(a.dia || R.diaProducao(R.ms(a.registrado_em))), soHora(a.registrado_em), a.maquina, a.turno, a.operador, num(a.op), a.peca, a.material, a.cavidades, a.injetadas, a.qtd_pecas, a.refugo, a.qtd_pecas - a.refugo, a.motivo || '', a.meta_hora || '', Math.round(a.duracao_ms / R.MIN), pct(a), a.lancado ? 'Lançado depois' : { hora: 'Hora a hora', caixa: 'Fechamento de caixa', pausa: 'Troca de operador', fim: 'Fim do turno' }[a.tipo] || a.tipo, soHora(a.desde_em), lote(a.lote_mp), a.id]
    },
    caixas: {
      nome: 'Caixas', chave: 'ID', col: [['Data', 'd', 90], ['Hora', 'h', 60], ['Nº da caixa', 'x', 85], ['Injetora', 't', 160], ['Turno', 't', 80], ['Operador', 't', 170], ['OP', 't', 70], ['Peça', 't', 130], ['Matéria-prima', 't', 110], ['Injetadas', 'n', 80], ['Refugo', 'n', 70], ['Peças na caixa', 'n', 100], ['Lote da borracha', 't', 120], ['Lote do arame', 't', 110], ID],
      linha: c => [soDia(c.dia || R.diaProducao(R.ms(c.fechado_em))), soHora(c.fechado_em), String(c.caixa_num), c.maquina, c.turno, c.operador, num(c.op), c.peca, c.material, c.injetadas, c.refugo, c.qtd_pecas - c.refugo, lote(c.lote_mp), lote(c.lote_arame), c.id]
    },
    manutencao: {
      nome: 'Manutenção', chave: 'ID', col: [['Injetora', 't', 160], ['O que aconteceu', 't', 260], ['Começou', 'dh', 150], ['Voltou', 'dh', 150], ['Minutos parada', 'n', 110], ['Operador', 't', 170], ['Turno', 't', 80], ID],
      linha: m => [m.maquina, m.motivo, serie(m.iniciado_em), m.finalizado_em ? serie(m.finalizado_em) : '', m.finalizado_em ? Math.round((R.ms(m.finalizado_em) - R.ms(m.iniciado_em)) / R.MIN) : '', m.operador || '', m.turno || '', m.id]
    },
    /* a pausa que o operador marca: a máquina parou e o tempo conta contra a produção dele. Manutenção tem a aba dela, porque não conta */
    paradas: {
      nome: 'Paradas', chave: 'ID', col: [['Data', 'd', 90], ['Injetora', 't', 160], ['Motivo', 't', 180], ['Detalhe', 't', 220], ['Parou', 'h', 80], ['Voltou', 'h', 80], ['Minutos parada', 'n', 110], ['Operador', 't', 170], ['Turno', 't', 80], ['OP', 't', 70], ['Peça', 't', 130], ID],
      linha: p => [soDia(p.dia || R.diaProducao(R.ms(p.iniciado_em))), p.maquina, p.motivo, p.detalhe || '', soHora(p.iniciado_em), p.finalizado_em ? soHora(p.finalizado_em) : '', p.finalizado_em ? Math.round((R.ms(p.finalizado_em) - R.ms(p.iniciado_em)) / R.MIN) : '', p.operador || '', p.turno || '', num(p.op), p.peca || '', p.id]
    },
    /* a borracha que saiu da máquina antes de acabar, porque estava dando defeito, e a que entrou no lugar */
    trocas: {
      nome: 'Trocas de borracha', chave: 'ID', col: [['Data', 'd', 90], ['Hora', 'h', 60], ['Injetora', 't', 160], ['Turno', 't', 80], ['Operador', 't', 170], ['OP', 't', 70], ['Peça', 't', 130], ['Matéria-prima', 't', 110], ['Motivo', 't', 180], ['Detalhe', 't', 220], ['Lote que saiu', 't', 120], ['Kg que saíram', 'k', 105], ['Lote que entrou', 't', 120], ['Kg que entraram', 'k', 115], ID],
      linha: x => [soDia(x.dia || R.diaProducao(R.ms(x.trocado_em))), soHora(x.trocado_em), x.maquina, x.turno, x.operador, num(x.op), x.peca, x.material, x.motivo, x.detalhe || '', lote(x.lote_saiu), x.kg_saiu, lote(x.lote_entrou), x.kg_entrou, x.id]
    },
    chamados: {
      nome: 'Chamados', chave: 'ID', col: [['Injetora', 't', 160], ['Motivo', 't', 180], ['Detalhe', 't', 240], ['Operador', 't', 170], ['Turno', 't', 80], ['Aberto', 'dh', 150], ['Resolvido', 'dh', 150], ['Minutos até resolver', 'n', 130], ['Quem resolveu', 't', 160], ['O que foi feito', 't', 240], ID],
      linha: c => [c.maquina, c.motivo, c.detalhe || '', c.operador || '', c.turno || '', serie(c.criado_em), c.resolvido_em ? serie(c.resolvido_em) : '', c.resolvido_em ? Math.round((R.ms(c.resolvido_em) - R.ms(c.criado_em)) / R.MIN) : '', c.responsavel_resolveu || '', c.observacao_responsavel || '', c.id]
    },
    /* igual à planilha "Controle de parâmetros (respostas)", coluna por coluna. O que é só do terminal entra depois. A foto quem põe é o script, na célula */
    parametros: {
      nome: 'Controle de parâmetros', chave: 'ID', foto: P.FOTO,
      col: [['Carimbo de data/hora', 'dh', 150], ['Selecione o periodo', 't', 90], ['Selecione a maquina:', 't', 160], ['Selecione a Ferramenta', 'x', 170], ['Matéria Prima utilizada?', 'x', 110], ['2. Nº de cavidades ?', 'n', 90]].concat(P.CAMPOS.map(c => [c.col, 't', 110]), [['Analise de peças', 't', 140], ['Observação', 't', 200], [P.FOTO, 't', 130], ['Liberado para produção?', 't', 140], ['Proteção de molde', 't', 100], ['Realize as devidas alterações volte para continuar o processo', 't', 170], ['19. Parametros correspondem a imagem do molde 03?', 't', 150], ['19. Parametros correspondem a imagem do molde 02?', 't', 150], ['Quem coletou', 't', 180], ['Operador na injetora', 't', 180], ['OP', 't', 70], ['tempo ideal de ciclo', 'n', 110], ['Peso ideal em (g)', 'n', 110], ['Como está', 't', 100], ['Por quê', 't', 280], ['O que mudou', 't', 300], ['Por que mudou', 't', 220], ID]),
      linha: c => { const duas = c.protecao === '2 Placas'; return [serie(c.coletado_em), c.periodo, c.maquina, c.ferramenta, c.material, c.cavidades].concat(P.CAMPOS.map(k => (c.v[k.k] == null ? '' : c.v[k.k])), [c.analise.join(', '), c.obs || '', c.liberado, c.protecao, c.alterado ? 'Alterado' : '', duas ? 'Sim' : '', duas ? '' : 'Sim', c.quem || '', c.operador || '', num(c.op), (c.ideal && c.ideal.v.ciclo) || '', (c.ideal && c.ideal.v.peso) || '', c.nota || '', c.porque || '', (c.mudou || []).map(([k, a, b]) => { const f = P.campo(k), u = f && f.un ? ' ' + f.un : ''; return `${f ? f.t : k} de ${P.nBr(a)} para ${P.nBr(b)}${u}`; }).join('; '), c.mudou_pq || '', c.id]); }
    },
    ordens: {
      nome: 'Ordens', chave: 'OP', cadastro: true, col: [['OP', 'x', 80], ['Peça', 'x', 150], ['Matéria-prima', 'x', 120], ['Cavidades', 'n', 85], ['Meta de injetadas por hora', 'n', 170], ['Peso da peça com rebarba (g)', 'k', 185], ['Quantidade total (peças)', 'n', 165], ['Feitas antes do terminal', 'n', 165], ['Situação', 't', 100], ['Feitas no terminal', 'n', 130], ['Faltam', 'n', 90]],
      opcoes: { 'Situação': ['Aberta', 'Fechada', 'Finalizada'] },
      /* a fórmula mora no cabeçalho: apagar uma ordem não leva a conta junto */
      formulas: { 'Feitas no terminal': [';', ','].map(s => `={"Feitas no terminal";ARRAYFORMULA(IF(A2:A=""${s}${s}SUMIF('Hora a hora'!F2:F${s}A2:A${s}'Hora a hora'!M2:M)))}`), Faltam: [';', ','].map(s => `={"Faltam";ARRAYFORMULA(IF(A2:A=""${s}${s}G2:G-H2:H-J2:J))}`) }
    },
    /* com o RH ligado, aqui só ficam as escolhas de quem entra ou não (coluna Do RH) e quem não está no RH */
    equipe: { nome: 'Equipe', chave: 'Nome', cadastro: true, col: [['Nome', 'x', 240], ['Função', 't', 120], ['Turno', 't', 80], ['Matrícula', 'x', 100], ['Do RH', 't', 110]], opcoes: { 'Função': ['Operador', 'Encarregado'], Turno: [...R.LETRAS], 'Do RH': ['Entra', 'Não entra'] } },
    listas: {
      nome: 'Listas', chave: ['Lista', 'Item'], cadastro: true, col: [['Lista', 't', 180], ['Item', 'x', 260]], opcoes: { Lista: ['Injetora', 'Matéria-prima', 'Motivo de chamado', 'Motivo de refugo', 'Motivo de parada', 'Motivo de troca de borracha', 'Turno', 'Metas', 'Parâmetros', 'Impressão'] },
      inicio: [].concat(['INJETORA-01', 'INJETORA-02', 'INJETORA-03', 'INJETORA-04', 'INJETORA-05', 'INJETORA - HORIZONTAL'].map(x => ['Injetora', x]), ['Troca de molde', 'Borracha fora do padrão', 'Falta de arame', 'Problema na máquina', 'Dúvida de qualidade'].map(x => ['Motivo de chamado', x]),
        ['Peça rasgada', 'Bolha', 'Falta na peça', 'Arame visível', 'Peça rachada', 'Sem padrão'].map(x => ['Motivo de refugo', x]), ['Troca de molde', 'Falta de borracha', 'Falta de arame', 'Ajuste de temperatura', 'Limpeza do molde'].map(x => ['Motivo de parada', x]), DE_FABRICA.borracha.map(x => ['Motivo de troca de borracha', x]))
    },
    marcacoes: { nome: 'Marcações', chave: ['Data', 'Injetora', 'Turno'], cadastro: true, col: [['Data', 'x', 100], ['Injetora', 'x', 170], ['Turno', 't', 70], ['Tipo', 't', 110], ['Observação', 't', 280]] },
    /* daqui para baixo é só do app. O nome começa com _ e a aba fica escondida */
    registros: { nome: '_registros', chave: 'ID', escondida: true, soma: true, col: [['ID', 'x', 90], ['Tabela', 't', 120], ['Dia', 'n', 90], ['Dados', 'x', 300], ['Detalhe', 'x', 300]] },
    comandos: { nome: '_comandos', chave: 'ID', escondida: true, soma: true, col: [['Quando', 'dh', 150], ['Injetora', 't', 160], ['Comando', 't', 160], ['Dados', 'x', 400], ['Aparelho', 't', 100], ['ID', 'x', 90]] }
  };
  /* o que o script precisa para criar a aba quando ela não existe */
  const definicao = a => ({ nome: a.nome, cab: a.col.map(c => c[0]), fmt: a.col.map(c => FORMATO[c[1]]), larg: a.col.map(c => c[2]), escondida: !!a.escondida, opcoes: a.opcoes || null, inicio: a.inicio || null, formulas: a.formulas || null, cores: a.cores || null });
  const definicoes = () => Object.values(ABAS).map(definicao);
  /* a aba RH quem cria e escreve é o script, com a lista que o banco do RH manda. O app só lê */
  const RH = { nome: 'RH', col: [['Nome'], ['Cargo'], ['Setor'], ['Turno'], ['Matrícula'], ['Recebida em']] };

  /* ---------- o que mudou na injetora vira linha nas abas ---------- */
  const TAB = { apontamentos_hora: 'hora', historico_caixas: 'caixas', historico_turnos: 'controle', manutencoes_maquina: 'manutencao', paradas_maquina: 'paradas', trocas_borracha: 'trocas', chamados: 'chamados', parametros: 'parametros' }, cabDe = a => a.col.map(c => c[0]).filter(c => c !== a.foto);
  /* detalhe do turno encerrado: hora a hora, caixas, pausas e manutenção, para o Admin abrir depois sem vasculhar as abas */
  function detalhe(e, h) {
    const meu = x => x.sessao_id === h.id, dentro = m => (h.trechos || []).some(([i, f]) => R.ms(m.iniciado_em) < f && (m.finalizado_em ? R.ms(m.finalizado_em) : f) > i);
    return { apontamentos_hora: e.apontamentos_hora.filter(meu), historico_caixas: e.historico_caixas.filter(meu), manutencoes_maquina: e.manutencoes_maquina.filter(dentro), paradas_maquina: e.paradas_maquina.filter(meu), trocas_borracha: (e.trocas_borracha || []).filter(meu) };
  }
  /* uma célula guarda 50 mil letras; turno esquecido por dias pode passar disso, e aí o detalhe fica só com o hora a hora mais novo */
  const cabe = d => { let j = JSON.stringify(d); while (j.length > 48000 && (d.historico_caixas.length || d.apontamentos_hora.length)) { d.historico_caixas = d.historico_caixas.slice(Math.ceil(d.historico_caixas.length / 2)); if (!d.historico_caixas.length) d.apontamentos_hora = d.apontamentos_hora.slice(Math.ceil(d.apontamentos_hora.length / 4)); j = JSON.stringify(d); } return j; };
  function mudancas(antes, depois, op) {
    const fora = [], reg = [], suja = new Set(); for (const tb of ['apontamentos_hora', 'historico_caixas', 'paradas_maquina', 'trocas_borracha']) { const d = new Map((depois[tb] || []).map(x => [x.id, x])); for (const x of antes[tb] || []) { const y = d.get(x.id); if (!y || JSON.stringify(y) !== JSON.stringify(x)) suja.add(x.sessao_id); } }
    for (const h of depois.historico_turnos || []) for (const m of antes.manutencoes_maquina || []) { const y = (depois.manutencoes_maquina || []).find(x => x.id === m.id); if ((!y || JSON.stringify(y) !== JSON.stringify(m)) && (h.trechos || []).some(([i, f]) => R.ms(m.iniciado_em) < f && (m.finalizado_em ? R.ms(m.finalizado_em) : f) > i)) suja.add(h.id); }
    for (const tb in TAB) {
      const velhas = new Map((antes[tb] || []).map(x => [x.id, x])), novas = [], muda = [];
      for (const x of depois[tb] || []) { const v = velhas.get(x.id), igual = v && JSON.stringify(v) === JSON.stringify(x); if (!v) novas.push(x); else if (!igual) muda.push(x); else if (tb !== 'historico_turnos' || !suja.has(x.id)) continue; if (tb === 'historico_turnos') reg.push([x.id, tb, diaNum(R.diaDoH(x)), JSON.stringify(x), cabe(detalhe(depois, x))]); else if (tb === 'chamados') reg.push([x.id, tb, diaNum(R.ms(x.criado_em)), JSON.stringify(x), '']); else if (tb === 'parametros') reg.push([x.id, tb, diaNum(R.diaDoTurno(x.turno_id, R.ms(x.coletado_em))), JSON.stringify(x), '']); }
      const a = ABAS[TAB[tb]]; if (novas.length) fora.push(Object.assign({ aba: a.nome, chave: a.chave, cab: cabDe(a), linhas: novas.map(a.linha) }, op && op.volta ? { muda: true } : {})); if (muda.length) { /* 'so' são as colunas que mudaram: a célula que alguém está ajustando à mão ao lado não é pisada */ const l = muda.map(a.linha), so = muda.map((x, i) => { const v = a.linha(velhas.get(x.id)); return l[i].map((c, k) => (c === v[k] ? -1 : k)).filter(k => k >= 0); }); fora.push(Object.assign({ aba: a.nome, chave: a.chave, cab: cabDe(a), linhas: l, muda: true, so }, op && op.manda ? { existe: true } : {})); }
    }
    if (reg.length) fora.push({ aba: ABAS.registros.nome, chave: null, cab: ABAS.registros.col.map(c => c[0]), linhas: reg });
    return fora;
  }
  /* o que saiu do app sai da planilha também. Do turno, o registro escondido fica guardado, só deixa de valer */
  function saidas(antes, depois) {
    const tirar = [], esconde = []; for (const tb in TAB) { const fica = new Set((depois[tb] || []).map(x => x.id)), ids = (antes[tb] || []).filter(x => !fica.has(x.id)).map(x => x.id), a = ABAS[TAB[tb]]; if (ids.length) tirar.push({ aba: a.nome, chave: a.chave, ids }); if (tb === 'historico_turnos') esconde.push(...ids); } return { tirar, esconde };
  }

  /* ---------- alguém mexeu na linha à mão ----------
     O script devolve a linha como está na planilha. Aqui ela é comparada com a do app, e a diferença vira pedido de mudança. Só valem as colunas em que alguém lança
     alguma coisa; as que são conta (da meta, desempenho, tempos) o app refaz. Coluna que não existe mais, ou com outro nome, não conta como vazia. */
  const VIGIA = ['historico_turnos', 'apontamentos_hora', 'historico_caixas', 'paradas_maquina', 'trocas_borracha', 'manutencoes_maquina', 'chamados'], vigiadas = () => VIGIA.map(tb => ({ aba: ABAS[TAB[tb]].nome, chave: ABAS[TAB[tb]].chave }));
  const liso = c => txt(c).replace(/^\u2060/, '').replace(/\s+/g, ' ').trim(), numero = c => { if (typeof c === 'number') return c; const s = liso(c).replace(/\s/g, ''); return s === '' ? null : /^-?[\d.,]+$/.test(s) ? nro(s) : NaN; }, perto = (a, b) => !Number.isNaN(a) && Math.abs((a || 0) - (b || 0)) < 0.005;
  const PEDE = {
    apontamentos_hora: { n: { Injetadas: 'injetadas', Refugo: 'refugo', Cavidades: 'cavidades', 'Peças': 'qtd_pecas' }, t: { 'Motivo ou observação': 'motivo' }, preso: { Injetora: 'maquina', 'Peça': 'peca', 'Matéria-prima': 'material' }, nome: ['Data', 'Hora', 'Injetora', 'Operador', 'Injetadas'], quando: 'registrado_em' },
    historico_turnos: { n: { 'Nº de Injetadas': 'injetadas', Refugo: 'refugo', 'Nº de cavidades': 'cavidades', 'Quantidade de Peças': 'qtd_pecas', 'Refugo Arame': 'refugo_arame' }, t: { 'Nº do lote M.P': 'lote_mp', 'Nº do lote Arame': 'lote_arame' }, preso: { Maquina: 'maquina', 'CÓDIGO DO PRODUTO': 'peca', Material: 'material' }, nome: ['Carimbo de data/hora', 'Data', 'CÓDIGO DO PRODUTO', 'Operador', 'Nº de Injetadas'], quando: 'finalizado_em', op: 'Ordem de Produção' },
    historico_caixas: { n: { Injetadas: 'injetadas', Refugo: 'refugo' }, t: { 'Nº da caixa': 'caixa_num', 'Lote da borracha': 'lote_mp', 'Lote do arame': 'lote_arame' }, preso: { Injetora: 'maquina', 'Peça': 'peca', 'Matéria-prima': 'material' }, nome: ['Data', 'Hora', 'Injetora', 'Operador', 'Injetadas'], quando: 'fechado_em' },
    paradas_maquina: { t: { Motivo: 'motivo', Detalhe: 'detalhe' }, preso: { Injetora: 'maquina', 'Peça': 'peca' }, h: ['Parou', 'Voltou'], nome: ['Data', 'Injetora', 'Motivo', 'Parou', 'Operador'], quando: 'iniciado_em' },
    trocas_borracha: { t: { Motivo: 'motivo', Detalhe: 'detalhe', 'Lote que saiu': 'lote_saiu', 'Lote que entrou': 'lote_entrou' }, k: { 'Kg que saíram': 'kg_saiu', 'Kg que entraram': 'kg_entrou' }, preso: { Injetora: 'maquina', 'Peça': 'peca', 'Matéria-prima': 'material' }, nome: ['Data', 'Hora', 'Injetora', 'Operador', 'Motivo'], quando: 'trocado_em' },
    manutencoes_maquina: { t: { 'O que aconteceu': 'motivo' }, preso: { Injetora: 'maquina' }, h: ['Começou', 'Voltou'], dia: true, nome: ['Injetora', 'O que aconteceu', 'Começou', 'Operador'], quando: 'iniciado_em' },
    chamados: { t: { Motivo: 'motivo', Detalhe: 'detalhe', 'Quem resolveu': 'responsavel_resolveu', 'O que foi feito': 'observacao_responsavel' }, solto: true, nome: ['Injetora', 'Motivo', 'Operador', 'Aberto'], quando: 'criado_em' }
  };
  const letras = (a, b) => { const m = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) m[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return m[a.length][b.length]; };
  /* o nome digitado pode vir sem acento ou só o primeiro. Se não der para saber quem é, o nome volta e a célula explica: melhor que inventar um operador novo */
  function achaPessoa(nome, l) {
    const q = semAcento(nome), igual = l.find(p => semAcento(p.nome) === q); if (igual) return { p: igual }; const c = l.filter(p => semAcento(p.nome).startsWith(q + ' ')); if (q && c.length === 1) return { p: c[0] }; if (c.length) return { nao: `Há mais de uma pessoa com esse nome: ${c.map(p => p.nome).join(', ')}. Escreva o nome todo.` };
    const pt = l.map(p => { const s = semAcento(p.nome); return { p, d: Math.min(letras(q, s), letras(q, s.split(' ')[0])) }; }).sort((a, b) => a.d - b.d)[0]; return { nao: `Não achei ${nome || 'ninguém'} entre os operadores e encarregados.${q && pt && pt.d <= 2 ? ` Quis dizer ${pt.p.nome}?` : ''}` };
  }
  /* a hora digitada vira hora de verdade, no dia mais perto do que estava. Só a hora serve; na coluna com data, vale a data digitada */
  function horaDe(c, era, depois) {
    let m, dia = null, min, seg = 0; if (typeof c === 'number') { const s = Math.round((c - Math.floor(c)) * 86400); min = Math.floor(s / 60); seg = s % 60; if (c >= 2) { const d = new Date(Math.floor(c - 25569) * DIA); dia = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); } }
    else { const s = liso(c); if (!(m = /(\d{1,2})[:h](\d{2})(?::(\d{2}))?/.exec(s)) || Number(m[1]) > 23 || Number(m[2]) > 59) return null; min = Number(m[1]) * 60 + Number(m[2]); seg = Number(m[3] || 0); if ((m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s)) && Number(m[3]) > 1900) dia = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])); }
    const em = d => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, min, seg).getTime(); if (dia) return em(dia); const ref = era || depois, op = [-1, 0, 1].map(k => { const d = new Date(ref); d.setDate(d.getDate() + k); return em(d); }).filter(x => !depois || x > depois); return op.sort((a, b) => Math.abs(a - ref) - Math.abs(b - ref))[0];
  }
  function conferida(tb, x, cel, ctx) {
    const P = PEDE[tb], a = ABAS[TAB[tb]], cab = a.col.map(c => c[0]), minha = a.linha(x), app = k => minha[cab.indexOf(k)], tem = k => cel[k] !== undefined, r = { linha: {}, turno: {}, dif: [], nao: [] }, arruma = k => { if (tem(k) && liso(cel[k]) !== liso(app(k))) r.nao.push([k, '', liso(cel[k])]); }, muda = (k, era, ficou) => r.dif.push([k, liso(era) || 'vazio', liso(ficou) || 'vazio']), nega = (k, tx) => r.nao.push([k, tx, liso(cel[k])]);
    const nomes = P.nome.filter(tem); if (nomes.length > 2 && nomes.every(k => liso(cel[k]) === '')) return { vazia: true };
    for (const k in P.n) if (tem(k)) { const v = numero(cel[k]) == null ? 0 : numero(cel[k]), era = x[P.n[k]] || 0; if (perto(v, era)) continue; if (Number.isNaN(v) || v < 0 || (v !== Math.round(v) && k !== 'Refugo Arame') || (!v && P.n[k] === 'cavidades')) { nega(k, `${k} precisa ser um número inteiro.`); continue; } r.linha[P.n[k]] = v; muda(k, era, v); }
    /* quilos aceitam vírgula */ for (const k in P.k) if (tem(k)) { const v = numero(cel[k]) == null ? 0 : numero(cel[k]), era = x[P.k[k]] || 0; if (perto(v, era)) continue; if (Number.isNaN(v) || v < 0) { nega(k, `${k} precisa ser um número.`); continue; } r.linha[P.k[k]] = R.arred(v, 2); muda(k, era, v); }
    if (tb === 'apontamentos_hora' && tem('Peças boas') && r.linha.qtd_pecas == null && r.linha.refugo == null && r.linha.injetadas == null && r.linha.cavidades == null) { const v = numero(cel['Peças boas']), era = x.qtd_pecas - x.refugo; if (!perto(v, era)) { if (v >= 0 && v <= x.qtd_pecas && v === Math.round(v)) { r.linha.refugo = x.qtd_pecas - (v || 0); muda('Peças boas', era, v || 0); } else nega('Peças boas', `São ${x.qtd_pecas} peças ao todo. Mude as injetadas, ou o refugo.`); } }
    for (const k in P.t) if (tem(k) && liso(cel[k]) !== liso(app(k))) { if ((k === 'Motivo' || k === 'O que aconteceu' || k === 'Nº da caixa') && !liso(cel[k])) { nega(k, `${k} não pode ficar vazio.`); continue; } r.linha[P.t[k]] = liso(cel[k]); muda(k, app(k), cel[k]); }
    for (const k in P.preso) if (tem(k) && liso(cel[k]) !== liso(app(k))) {
      if (P.preso[k] !== 'maquina') { nega(k, 'A peça e a matéria-prima vêm da ordem. Mude a OP.'); continue; } if (P.solto || !(x.sessao_id || tb === 'historico_turnos')) { nega(k, 'A injetora não muda por aqui.'); continue; }
      /* a injetora é da produção inteira: mudou numa linha, muda em todas as dela. Vale o nome todo ou só o número */
      const s = chaveDe(cel[k]), l = ctx.maquinas || [], m = l.find(z => z.id === s) || (/^(injetora-?)?0*\d+$/.test(s) && l.find(z => Number((/(\d+)$/.exec(z.id) || [])[1]) === Number(/(\d+)$/.exec(s)[1]))) || null; if (!liso(cel[k]) || !m) nega(k, `Não achei a injetora ${liso(cel[k]) || 'em branco'}.`); else if (m.nome === x.maquina) arruma(k); else { r.turno.maquina = m.nome; muda(k, x.maquina, m.nome); }
    }
    if (P.h) {
      /* a coluna com data mostra os segundos, e um segundo a menos é arredondamento do Google, não gente mexendo */ const [ki, kf] = P.h, i0 = R.ms(x.iniciado_em), f0 = x.finalizado_em ? R.ms(x.finalizado_em) : null, outra = (v, t) => (P.dia ? Math.abs(v - Math.floor(t / 1000) * 1000) >= 2000 : Math.floor(v / R.MIN) !== Math.floor(t / R.MIN)); let i = i0, mexeu = false;
      if (tem(ki)) { const v = horaDe(cel[ki], i0); if (v == null) nega(ki, 'Escreva a hora assim: 13:10.'); else if (outra(v, i0)) { i = v; mexeu = true; r.linha.iniciado_em = R.iso(v); muda(ki, R.hm(i0), R.hm(v)); } }
      if (tem(kf)) { const s = liso(cel[kf]); if (!s) { if (f0) nega(kf, 'Escreva a hora em que a máquina voltou.'); } else { const v = horaDe(cel[kf], f0, P.dia && /\d{4}/.test(s) ? null : i); if (v == null) nega(kf, 'Escreva a hora assim: 13:10.'); else if (f0 == null || outra(v, f0)) { mexeu = true; r.linha.finalizado_em = R.iso(v); muda(kf, f0 ? R.hm(f0) : '', R.hm(v)); } } }
      if (!mexeu && tem('Minutos parada')) { const v = numero(cel['Minutos parada']), era = app('Minutos parada'); if (v !== (era === '' ? null : era)) { if (v > 0) { r.linha.finalizado_em = R.iso(i0 + v * R.MIN); muda('Minutos parada', era, v); } else nega('Minutos parada', 'Os minutos saem da hora em que parou e da hora em que voltou.'); } }
    }
    if (tb === 'historico_turnos') {
      const de = (cat, v) => (ctx.motivos || []).find(m => m.categoria === cat && semAcento(m.texto) === semAcento(v)), ref = r.linha.refugo == null ? x.refugo : r.linha.refugo, troca = (k, f) => { if (tem(k) && semAcento(liso(cel[k])) !== semAcento(liso(app(k)))) { f(liso(cel[k])); muda(k, app(k), cel[k]); } };
      if (ref > 0) troca('Motivo Refugo', v => { const m = de('refugo', v); if (v) Object.assign(r.linha, m ? { motivo_refugo: m.texto, motivo_refugo_detalhe: '' } : { motivo_refugo: 'Outro', motivo_refugo_detalhe: v }); }); else if (tem('Motivo Refugo') && semAcento(liso(cel['Motivo Refugo'])) !== semAcento(app('Motivo Refugo'))) nega('Motivo Refugo', 'Este turno não teve refugo.');
      troca('Motivo parada', v => { const m = v && de('parada', v); Object.assign(r.linha, !v ? { motivo_parada: 'Não houve parada', parada_detalhe: '' } : m ? { motivo_parada: m.texto, parada_detalhe: '' } : { motivo_parada: 'Outro', parada_detalhe: v }); });
      troca('Você fez Hora Extra?', v => Object.assign(r.linha, !v || /^n/.test(semAcento(v)) ? { hora_extra: 'nao', hora_extra_detalhe: '' } : { hora_extra: 'sim', hora_extra_detalhe: /^sim$/i.test(v) ? '' : v }));
      const ku = 'Peso da Matéria Prima utilizada', ks = 'Peso da Sobra de Matéria Prima', u = tem(ku) ? numero(cel[ku]) : app(ku), s = tem(ks) ? numero(cel[ks]) : app(ks), u0 = app(ku), s0 = app(ks) || 0; if (!perto(u, u0) || !perto(s, s0)) { if (Number.isNaN(u) || Number.isNaN(s) || (s || 0) > (u || 0) + 0.005) nega(perto(u, u0) ? ks : ku, 'Confira os pesos: a sobra não pode passar do que entrou.'); else { r.linha.peso_sobra_mp = s || 0; r.linha.peso_mp = R.arred((u || 0) - (s || 0), 2); if (!perto(u, u0)) muda(ku, u0, u || 0); if (!perto(s, s0)) muda(ks, s0, s || 0); } }
    }
    if (P.solto) return r;
    /* quem fez, o turno, a ordem e a meta são da produção inteira: mudou numa linha, muda em todas as dela */
    if (tem('Operador') && semAcento(liso(cel.Operador)) !== semAcento(x.operador || '')) { const q = achaPessoa(liso(cel.Operador), ctx.pessoas || []); if (q.nao) nega('Operador', q.nao); else if (q.p.nome !== x.operador) { r.turno.operador = q.p.nome; r.turno.operador_id = q.p.id; muda('Operador', x.operador, q.p.nome); } } else if (x.operador) arruma('Operador');
    if (tem('Turno') && semAcento(liso(cel.Turno)) !== semAcento(liso(app('Turno')))) { const id = turnoDe(liso(cel.Turno)), t = id && R.turnoPorId(id); if (id && id === (x.turno_id || turnoDe(x.turno))) arruma('Turno'); else if (!t || t.fora) nega('Turno', `Não existe o turno ${liso(cel.Turno) || 'em branco'}.`); else { r.turno.turno_id = id; muda('Turno', app('Turno'), t.nome); } }
    const kop = P.op || 'OP'; if (tem(kop) && x.op !== undefined && liso(cel[kop]) !== liso(app(kop))) { const o = (ctx.ordens || []).find(k => k.op === liso(cel[kop])); if (!o) nega(kop, `Não achei a ordem ${liso(cel[kop]) || 'em branco'} na aba Ordens.`); else { r.turno.ordem = { op_id: o.id, op: o.op, peca: o.peca, material: o.materia_prima }; if (o.meta_hora > 0) r.turno.meta_hora = o.meta_hora; muda(kop, app(kop), o.op); } }
    if (tb === 'apontamentos_hora' && tem('Meta por hora') && !r.turno.ordem) { const v = numero(cel['Meta por hora']), o = ctx.aberta && (ctx.ordens || []).find(k => k.op === x.op); if (!perto(v, x.meta_hora)) { if (o && o.meta_hora > 0) nega('Meta por hora', `A produção ainda está aberta e segue a meta da ordem ${x.op}. Mude lá, na aba Ordens.`); else if (!(v > 0)) nega('Meta por hora', 'A meta precisa ser um número maior que zero.'); else { r.turno.meta_hora = v; muda('Meta por hora', x.meta_hora || '', v); } } else if (!x.meta_hora) arruma('Meta por hora'); }
    return r;
  }
  const rotulo = (tb, x) => { const q = x.operador ? `, ${x.operador}` : ''; return { apontamentos_hora: `Hora a hora das ${R.hm(R.ms(x.registrado_em))}`, historico_caixas: `Caixa ${x.caixa_num}`, historico_turnos: `Turno da OP ${x.op}`, paradas_maquina: `${R.ehCafe(x) ? 'Café' : 'Ausência'} das ${R.hm(R.ms(x.iniciado_em))}`, trocas_borracha: `Troca de borracha das ${R.hm(R.ms(x.trocado_em))}`, manutencoes_maquina: `Manutenção das ${R.hm(R.ms(x.iniciado_em))}`, chamados: `Chamado: ${x.motivo}` }[tb] + q; };
  const horaDaLinha = (tb, x) => R.ms(x[PEDE[tb].quando]), diaDaLinha = (tb, x) => (tb === 'historico_turnos' ? R.diaDoH(x) : x.dia || R.diaProducao(R.ms(x[PEDE[tb].quando])));
  /* junta tudo o que mudou à mão. 'itens' é o que o app tem; 'abas', o que o script leu */
  function confronta(itens, abas, ctx) {
    const mudar = [], apagar = [], nao = [], prod = new Map(), mexidas = new Set(), some = new Set();
    for (const { tb, x, maq, aberta, dono } of itens) {
      const a = ABAS[TAB[tb]], q = abas[a.nome]; if (!q || q.sem) continue; const P = PEDE[tb], sid = dono || (tb === 'historico_turnos' ? x.id : x.sessao_id), l = q.l[x.id];
      if (!l) { /* aba que o script criou de novo não tem as linhas de antes: não foi ninguém que apagou */ if (!q.faltam.includes(x.id) || (q.criada && R.ms(x[P.quando]) < q.criada)) continue; apagar.push({ tb, x, maq, sid }); if (tb === 'historico_turnos') some.add(x.id); mexidas.add(sid || x.id); continue; }
      const cel = {}; q.cab.forEach((c, i) => { const k = a.col.find(z => semAcento(z[0]) === semAcento(c)); if (k && cel[k[0]] === undefined) cel[k[0]] = l[i]; }); const r = conferida(tb, x, cel, Object.assign({ aberta }, ctx));
      if (r.vazia) { apagar.push({ tb, x, maq, sid }); if (tb === 'historico_turnos') some.add(x.id); mexidas.add(sid || x.id); continue; } for (const [col, tx, dig] of r.nao) nao.push({ tb, x, maq, sid, col, tx, dig });
      const conta = ks => r.dif.filter(d => ks(d[0])).map(([k, era, ficou]) => `${k === 'Maquina' ? 'Injetora' : k} de ${era} para ${ficou}`).join('; '), daProd = k => ['Operador', 'Turno', P.op || 'OP', 'Meta por hora', 'Injetora', 'Maquina'].includes(k) && !P.solto;
      if (Object.keys(r.linha).length) { mudar.push({ maq, sid, tb, x, cols: r.dif.map(d => d[0]).filter(k => !daProd(k)), fn: 'mudar_linha', v: { tb, lid: x.id, v: r.linha, tx: `${rotulo(tb, x)}: ${conta(k => !daProd(k))}` } }); mexidas.add(sid || x.id); }
      if (Object.keys(r.turno).length && sid) { const p = prod.get(sid) || { maq, sid, tb, x, cols: [], fn: 'corrigir_turno', v: { turno: sid, tx: '' } }; Object.assign(p, { tb, x, cols: r.dif.map(d => d[0]).filter(daProd) }); Object.assign(p.v, r.turno); p.v.tx = `Turno${x.operador ? ` de ${x.operador}` : ''}, OP ${x.op}: ${conta(daProd)}`; prod.set(sid, p); mexidas.add(sid); }
    }
    const vive = z => !some.has(z.sid) || z.tb === 'historico_turnos'; return { mudar: mudar.concat([...prod.values()]).filter(vive), apagar: apagar.filter(vive).map(z => ({ maq: z.maq, sid: z.sid, tb: z.tb, x: z.x, fn: 'apagar_linha', v: { tb: z.tb, lid: z.x.id, tx: rotulo(z.tb, z.x) } })), nao: nao.filter(vive), producoes: mexidas.size, donos: mexidas };
  }
  /* desempenho e refugo para as linhas que entraram antes de essas colunas existirem. Só completa: linha que alguém apagou não volta */
  const completa = hs => ({ aba: ABAS.controle.nome, chave: ABAS.controle.chave, cab: [ABAS.controle.chave, 'Desempenho', '% de refugo'], linhas: hs.map(h => { const l = ABAS.controle.linha(h); return [l[28], l[29], l[30]]; }), muda: true, existe: true });
  /* turno de outro dia corrigido: só as células do que mudou, para não passar por cima do que alguém ajustou à mão na linha. O registro novo vale mais que o velho */
  function correcao(h, d, v) {
    const so = (a, l, nome, tu, meta) => { const cs = [a.chave].concat(v.operador ? nome : [], v.turno_id ? tu : [], v.meta_hora ? meta : []); return cs.length > 1 && l.length ? [{ aba: a.nome, chave: a.chave, cab: cs, linhas: l.map(x => { const y = a.linha(x), c = a.col.map(k => k[0]); return cs.map(k => y[c.indexOf(k)]); }), muda: true, existe: true }] : []; }, op = ['Operador'], dt = ['Data', 'Turno'], meus = tb => ((d && d[tb]) || []).filter(x => x.sessao_id === h.id);
    return so(ABAS.controle, [h], op, dt, ['Desempenho']).concat(so(ABAS.hora, meus('apontamentos_hora'), op, dt, ['Meta por hora', 'Da meta']), so(ABAS.caixas, meus('historico_caixas'), op, dt, []), so(ABAS.paradas, meus('paradas_maquina'), op, dt, []), so(ABAS.trocas, meus('trocas_borracha'), op, dt, []), so(ABAS.manutencao, meus('manutencoes_maquina'), op, ['Turno'], []), { aba: ABAS.registros.nome, chave: null, cab: ABAS.registros.col.map(c => c[0]), linhas: [[h.id, 'historico_turnos', diaNum(R.diaDoH(h)), JSON.stringify(h), d ? cabe(d) : '']] });
  }
  const comandos = (maq, ops, aparelho) => ({ aba: ABAS.comandos.nome, chave: null, cab: ABAS.comandos.col.map(c => c[0]), linhas: ops.map(o => [serie(o.t), maq, o.fn || o.k + (o.tb ? ' ' + o.tb : ''), JSON.stringify(o).slice(0, 45000), aparelho, o.id]) });

  /* ---------- cadastros: da planilha para o app. Quem digita na planilha escreve de vários jeitos, então aqui se aceita quase tudo ---------- */
  const semAcento = v => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' '), chaveDe = v => semAcento(v).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sem-nome';
  /* a célula chega como texto, ou como { n: número, s: como aparece } */
  const txt = c => String(c == null ? '' : typeof c === 'object' ? c.s : c).trim(), nro = c => { if (c == null || c === '') return 0; if (typeof c === 'object') return Number(c.n) || 0; const s = String(c).trim().replace(/\s/g, ''), v = /,/.test(s) ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s; return Number(v) || 0; };
  /* a letra do turno solta no texto (A, Turno A) ou o número (1, 1º). 'Manhã', 'Tarde' e 'Noite' também servem */
  const turnoDe = v => { const s = semAcento(v), m = /(?:^|[^a-z])([a-f])(?![a-z])/.exec(s); return m ? R.LETRAS.indexOf(m[1].toUpperCase()) + 1 : turnoRh(s) || Number((/[1-6]/.exec(s) || [])[0]) || null; };
  function tabela(bruto, aba) {
    const m = (bruto || {})[aba.nome]; if (!m || !m.length) return []; const cab = m[0].map(c => semAcento(txt(c))), idx = aba.col.map(c => { const k = semAcento(c[0]), i = cab.indexOf(k); return i >= 0 ? i : cab.findIndex(x => x.startsWith(k + ' ')); });
    return m.slice(1).map(l => { const o = {}; aba.col.forEach((c, i) => { o[c[0]] = idx[i] < 0 ? '' : l[idx[i]]; }); return o; });
  }
  const dataBr = iso => String(iso).split('-').reverse().join('/'), dataIso = c => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(txt(c)); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : txt(c); };
  /* ---------- pessoas ----------
     Quem manda é o RH: cargo e turno saem dele, e quem entra, sai ou muda de turno lá muda aqui sozinho. Operador de injetora e encarregado entram
     sem ninguém marcar; os outros aparecem na lista do Admin desmarcados. A aba Equipe guarda só as escolhas do Admin e quem não está no RH. */
  const turnoRh = v => { const s = semAcento(v), m = /(?:^|\bturno )([a-f])$/.exec(s); return /noite|noturn/.test(s) ? 3 : /tarde/.test(s) ? 2 : /manha/.test(s) ? 1 : m ? 'abcdef'.indexOf(m[1]) + 1 : null; };
  const funcaoRh = v => { const s = semAcento(v); return /encarreg/.test(s) ? 'responsaveis' : /operador.*injet/.test(s) ? 'operadores' : null; }, funcaoDe = v => (/^(encarreg|respons|lider|supervis)/.test(semAcento(v)) ? 'responsaveis' : 'operadores');
  /* o RH pode mandar o nome todo em maiúsculas */
  const bonito = n => { const s = String(n).trim().replace(/\s+/g, ' '); return /[a-zà-ÿ]/.test(s) ? s : s.toLowerCase().replace(/(^|[\s'’-])([a-zà-ÿ])/g, (_, a, b) => a + b.toUpperCase()).replace(/ (Da|De|Do|Das|Dos|E)(?= )/g, m => m.toLowerCase()); };
  function lePessoas(bruto, c, unico) {
    const vale = new Set(c.turnos.filter(x => !x.fora).map(x => x.id)), ha = id => (vale.has(id) ? id : null), eq = tabela(bruto, ABAS.equipe).map(p => ({ nome: txt(p.Nome), funcao: txt(p['Função']), turno_id: ha(turnoDe(txt(p.Turno))), matricula: txt(p['Matrícula']), do_rh: semAcento(txt(p['Do RH'])) })).filter(p => p.nome).map(p => Object.assign(p, { id: chaveDe(p.nome), do_rh: /^n/.test(p.do_rh) ? 'nao' : p.do_rh ? 'sim' : '' }));
    const bRh = tabela(bruto, RH).filter(p => txt(p.Nome)), usadas = new Set(), ids = new Set(), poe = (tb, x) => c[tb].push(x); c.rh = []; c.marcas = []; c.sem_turno = []; c.fora_rh = []; c.rh_em = bRh.length ? txt(bRh[0]['Recebida em']) : '';
    for (const p of bRh) {
      const nome = bonito(txt(p.Nome)), matricula = txt(p['Matrícula']), cargo = txt(p.Cargo), setor = txt(p.Setor), turno = txt(p.Turno); let id = chaveDe(nome); if (ids.has(id)) id = chaveDe(`${nome} ${matricula || ids.size}`); ids.add(id);
      /* a escolha do Admin segue a matrícula, para não se perder quando o RH corrige um nome */
      const mk = eq.find(e => !usadas.has(e) && e.do_rh && matricula && e.matricula === matricula) || eq.find(e => !usadas.has(e) && e.id === id && (!e.do_rh || !e.matricula || !matricula || e.matricula === matricula)); if (mk) { usadas.add(mk); c.marcas.push(mk); }
      const f0 = funcaoRh(cargo), t0 = ha(turnoRh(turno)), padrao = !!f0 && !!t0, digitada = mk && !mk.do_rh, tb = (mk && mk.funcao && !(digitada && f0) && funcaoDe(mk.funcao)) || f0 || 'operadores', turno_id = t0 || (mk && mk.turno_id) || null, quer = mk && mk.do_rh ? mk.do_rh === 'sim' : padrao || !!(digitada && mk.turno_id), entra = quer && !!turno_id;
      const x = { id, nome, turno_id, matricula, funcao: tb === 'responsaveis' ? 'Encarregado' : 'Operador', rh: true }; if (entra) poe(tb, x); else if (quer) c.sem_turno.push(nome);
      c.rh.push(Object.assign({}, x, { cargo, setor, turno_rh: turno, turno_fixo: !!t0, funcao_rh: f0, padrao, entra, tb, marca: mk ? mk.id : null }));
    }
    for (const p of eq) { if (usadas.has(p) || p.do_rh) continue; /* escolha de quem já saiu do RH não vale mais */ if (!p.turno_id) { c.sem_turno.push(p.nome); c.fora_rh.push(p.nome); continue; } const tb = funcaoDe(p.funcao); poe(tb, { id: p.id, nome: p.nome, turno_id: p.turno_id, matricula: p.matricula, funcao: p.funcao || 'Operador', rh: false }); }
    c.operadores = unico(c.operadores); c.responsaveis = unico(c.responsaveis);
  }
  /* ---------- turnos ----------
     Cada turno é uma linha da aba Listas, escrita para gente ler: "A; 06:00 às 14:51; Almoço 12:20 às 13:20; Café 09:00 às 09:15 na máquina".
     Sem linha, valem os horários de 21/12/2026. Turno de fábrica que o Admin tirou fica como "C; excluído", senão ele voltaria sozinho. */
  const HORAS = '(\\d{1,2})[:h](\\d{2})\\s*(?:as|a|ate|-|–)\\s*(\\d{1,2})[:h](\\d{2})', reTurno = new RegExp(`^${HORAS}$`), rePausa = new RegExp(`^(.+?)[,:]?\\s+(?:das\\s+)?${HORAS}\\s*(.*)$`);
  const textoTurno = t => { const l = R.LETRAS[t.id - 1], de = R.ORIGINAIS.find(x => x.id === t.id); if (t.fora) return `${l}; excluído`; return [l, `${R.relogio(t.entra)} às ${R.relogio(t.sai)}`].concat(t.pausas.slice().sort((a, b) => a.de - b.de).map(p => `${p.nome} ${R.relogio(p.de)} às ${R.relogio(p.ate)}${p.fica ? ' na máquina' : ''}`), t.dias !== 5 ? [`${t.dias} ${t.dias === 1 ? 'dia' : 'dias'}`] : [], !de || t.planilha !== de.planilha ? [`planilha: ${t.planilha}`] : []).join('; '); };
  function leTurno(tx) {
    const ps = tx.split(';').map(x => x.trim()).filter(Boolean), id = ps.length ? turnoDe(ps[0]) : null; if (!id) return null; const de = R.ORIGINAIS.find(x => x.id === id), t = { id, entra: null, sai: null, dias: 5, pausas: [], planilha: de ? de.planilha : '', linha: tx }, m = (h, x) => Number(h) * 60 + Number(x);
    for (const cru of ps.slice(1)) {
      const p = semAcento(cru); let r; if (/^(excluid|tirad|nao existe)/.test(p)) return { id, fora: true, linha: tx }; if ((r = /^planilha:?\s*(.+)$/i.exec(cru))) t.planilha = r[1].trim(); else if ((r = /^([1-7]) dias?/.exec(p))) t.dias = Number(r[1]);
      else if ((r = reTurno.exec(p))) { t.entra = m(r[1], r[2]); t.sai = m(r[3], r[4]); } else if ((r = rePausa.exec(p))) t.pausas.push({ nome: cru.trim().slice(0, r[1].length).replace(/[,:]$/, ''), de: m(r[2], r[3]), ate: m(r[4], r[5]), fica: /fica|na maquina|na injetora/.test(r[6]) });
    }
    return Object.assign(R.arrumaTurno(t), { linha: tx });
  }
  /* o que vale: os três de fábrica, trocados pelo que estiver na aba. Linha que não dá para entender não derruba o turno: vale o anterior e o Admin avisa */
  function leTurnos(li, c) {
    const m = new Map(R.ORIGINAIS.map(t => [t.id, t])); c.turno_ruim = [];
    for (const l of li) if (/^turno/.test(l.lista)) { const t = leTurno(l.item), er = !t ? 'falta a letra' : t.fora ? '' : R.confereTurno(t); if (er) c.turno_ruim.push(`Turno na aba Listas, "${l.item}": ${er}`); else m.set(t.id, t); }
    const l = [...m.values()].sort((a, b) => a.id - b.id); return l.some(t => !t.fora) ? l : R.ORIGINAIS.slice();
  }
  /* o motivo de um turno sem produção, marcado no mapa. "até voltar" vale para a injetora inteira, até alguém produzir nela de novo */
  const TIPOS = { manutencao: 'Manutenção', parada: 'Parada não planejada', sem_operador: 'Sem operador', outro: 'Outro' }, tipoDe = v => { const s = semAcento(v); return /^manut/.test(s) ? 'manutencao' : /operador/.test(s) ? 'sem_operador' : /^outr/.test(s) ? 'outro' : 'parada'; };
  /* metas da dashboard: uma linha só da aba Listas, "Desempenho 80%; Eficiência 70%; Refugo 2%; Melhores 20%" */
  const METAS = { des: 80, efi: 70, ref: 2, mel: 20, inj: 1 }, nBr = n => String(n).replace('.', ','), textoMetas = m => `Desempenho ${nBr(m.des)}%; Eficiência ${nBr(m.efi)}%; Refugo ${nBr(m.ref)}%; Melhores ${nBr(m.mel)}%${m.inj > 1 ? `; Injetoras por pessoa ${m.inj}` : ''}`;
  function leMetas(li) { const l = li.find(x => /^metas?$/.test(x.lista)), s = l ? semAcento(l.item) : '', pega = (re, d, max) => { const m = re.exec(s), n = m ? Number(m[1].replace(',', '.')) : NaN; return n > 0 && n <= max ? n : d; }, N = '\\D{0,12}?(\\d+(?:[.,]\\d+)?)'; return { id: 1, des: pega(new RegExp('desempenho' + N), METAS.des, 150), efi: pega(new RegExp('eficiencia' + N), METAS.efi, 150), ref: pega(new RegExp('refugo' + N), METAS.ref, 50), mel: pega(new RegExp('melhores' + N), METAS.mel, 50), /* em quantas injetoras a mesma pessoa pode estar ao mesmo tempo: uma ou duas */ inj: pega(/injetoras? por pessoa\D{0,4}([12])\b/, METAS.inj, 2), linha: l ? l.item : '' }; }
  /* etiqueta pela Central de Impressão: uma linha só, "Ligada; Chave esp_...; Impressora 1234; 100 x 70 mm". Ela fica na aba Ajustes e também na Listas: se alguém apagar uma, vale a outra */
  const IMPRESSAO = { larg: 100, alt: 70, ajuste: 'Impressora da etiqueta', diz: 'Onde a etiqueta sai. Quem muda é o app, em Admin, Ajustes, Impressão.' }, textoImpressao = x => [x.liga ? 'Ligada' : 'Desligada'].concat(x.chave ? `Chave ${x.chave}` : [], x.impressora ? `Impressora ${x.impressora}` : [], `${nBr(x.larg || IMPRESSAO.larg)} x ${nBr(x.alt || IMPRESSAO.alt)} mm`).join('; ');
  function leImpressao(li, aj) {
    const l = li.find(x => /^impress(ao|ora)$/.test(x.lista)), as = (aj || []).filter(x => /^impress/.test(semAcento(txt(x[0]))) && txt(x[1])), j = as.find(x => semAcento(txt(x[0])) === semAcento(IMPRESSAO.ajuste)) || as[0], tem = [j && txt(j[1]), l && l.item].filter(Boolean), s = tem.find(x => /\besp_\w/i.test(x)) || tem[0] || '';
    const ch = /\besp_\w+/i.exec(s), im = /impressora\s+([^;]+)/i.exec(s), t = /(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)/i.exec(s.replace(/\besp_\w+/i, '')), n = v => Number(String(v).replace(',', '.'));
    return { id: 1, salvo: !!s, copias: tem.length, liga: !!s && !/^\s*deslig/i.test(s), chave: ch ? ch[0] : '', impressora: im ? im[1].trim() : '', larg: (t && n(t[1])) || IMPRESSAO.larg, alt: (t && n(t[2])) || IMPRESSAO.alt, linha: l ? l.item : '' };
  }
  const FIXOS = { chamado: [[], ['Outro']], refugo: [['Sem Refugo'], ['Outro']], parada: [['Não houve parada'], ['Manutenção', 'Outro']], borracha: [[], ['Outro']] }, DA_LISTA = { borracha: 'troca de borracha' }, daLista = k => new RegExp('^motivos? de ' + (DA_LISTA[k] || k));
  /* a ordem que o Admin deu aos motivos fica numa linha da aba Listas, com os nomes separados por ponto e vírgula. Sem ela, vale a ordem da aba; motivo novo vem depois dos que estão nela */
  const ORDEM = k => 'Ordem dos motivos de ' + k;
  function leCadastros(bruto) {
    const c = { maquinas: [], materiais: [], motivos: [], ordem_motivos: [], operadores: [], responsaveis: [], ordens_producao: [], anotacoes_calendario: [], config_impressao: [{ id: 1, intervalo_apontamento_min: 60 }] }, unico = l => { const vistos = new Set(); return l.filter(x => !vistos.has(x.id) && vistos.add(x.id)); };
    const li = tabela(bruto, ABAS.listas).map(l => ({ lista: semAcento(txt(l.Lista)), cru: txt(l.Lista), item: txt(l.Item) })).filter(l => l.item), da = f => li.filter(l => f.test(l.lista)).map(l => l.item);
    c.maquinas = unico(da(/^injetora|^maquina/).map(nome => ({ id: chaveDe(nome), nome }))); c.materiais = unico(da(/^materia/).map(nome => ({ id: chaveDe(nome), nome })));
    for (const k in FIXOS) { const [ini, fim] = FIXOS[k], fixos = new Set(ini.concat(fim).map(semAcento)), lo = li.find(x => x.lista.trim() === semAcento(ORDEM(k))), ord = lo ? lo.item.split(';').map(x => semAcento(x).trim()) : [], pos = x => { const i = ord.indexOf(semAcento(x).trim()); return i < 0 ? ord.length : i; }, la = da(daLista(k)).filter(x => !fixos.has(semAcento(x))), /* planilha montada antes de existir esta lista: valem os de fábrica até alguém mexer neles */ fabrica = !la.length && !!DE_FABRICA[k], meio = (fabrica ? DE_FABRICA[k] : la).map((x, i) => [x, i]).sort((a, b) => pos(a[0]) - pos(b[0]) || a[1] - b[1]).map(x => x[0]); c.ordem_motivos.push({ id: k, linha: lo ? lo.item : '' }); /* o nome da lista como está na planilha: é por ele que a linha é achada para mudar ou tirar */ const cru = new Map(li.filter(l => daLista(k).test(l.lista)).map(l => [semAcento(l.item), l.cru])); unico(ini.concat(meio, fim).map(texto => ({ id: `${k}-${chaveDe(texto)}`, texto }))).forEach((x, i) => c.motivos.push({ id: x.id, categoria: k, texto: x.texto, ordem: i, fixo: fixos.has(semAcento(x.texto)), lista: cru.get(semAcento(x.texto)) || '', ...(fabrica && !fixos.has(semAcento(x.texto)) ? { fabrica: true } : {}) })); }
    c.metas = [leMetas(li)]; const pc = li.find(x => /^parametros?$/.test(x.lista)); c.par_cfg = [Object.assign({ id: 1, linha: pc ? pc.item : '' }, P.leCfg(pc ? pc.item : ''))];
    /* quem tem senha de responsável: só o nome de quem, nunca a senha */ c.acessos = ((bruto || {}).acessos || []).map(String);
    c.impressao = [leImpressao(li, (bruto || {}).ajustes)]; c.turnos = leTurnos(li, c); lePessoas(bruto, c, unico);
    for (const o of tabela(bruto, ABAS.ordens)) {
      const op = txt(o.OP), peca = txt(o['Peça']), cav = Math.round(nro(o.Cavidades)); if (!op || !peca || !(cav > 0)) continue; const g = nro(o['Peso da peça com rebarba (g)']), total = Math.round(nro(o['Quantidade total (peças)'])), sit = semAcento(txt(o['Situação']));
      c.ordens_producao.push({ id: 'op-' + chaveDe(op), op, codigo: `${peca} (${cav} cavidades)`, peca, materia_prima: txt(o['Matéria-prima']), cavidades: cav, meta_hora: nro(o['Meta de injetadas por hora']), kg_injetada: g > 0 ? g / 1000 * cav : 0, qtd_total: total, feitas_antes: Math.round(nro(o['Feitas antes do terminal'])), status: /^fin/.test(sit) ? 'finalizada' : /^fech/.test(sit) ? 'fechada' : 'aberta' });
    }
    c.ordens_producao = unico(c.ordens_producao);
    for (const a of tabela(bruto, ABAS.marcacoes)) { const turno_id = turnoDe(txt(a.Turno)); const data = dataIso(a.Data); if (data && turno_id) c.anotacoes_calendario.push({ id: `${data}|${txt(a.Injetora)}|${turno_id}`, data, maquina: txt(a.Injetora), turno_id, tipo: tipoDe(txt(a.Tipo)), segue: /ate voltar/.test(semAcento(txt(a.Tipo))), nota: txt(a['Observação']) || null }); }
    const min = ((bruto || {}).ajustes || []).find(l => /apontamento/.test(semAcento(txt(l[0])))); if (min && nro(min[1]) >= 5) c.config_impressao[0].intervalo_apontamento_min = nro(min[1]);
    /* quem está na planilha pela metade: aparece no Admin para alguém completar, em vez de sumir sem explicação */
    c.pela_metade = c.sem_turno.map(n => `${n}, sem turno`).concat(c.turno_ruim, tabela(bruto, ABAS.ordens).filter(o => (txt(o.OP) || txt(o['Peça'])) && !(txt(o.OP) && txt(o['Peça']) && nro(o.Cavidades) > 0)).map(o => `Ordem ${txt(o.OP) || txt(o['Peça'])}, falta ${!txt(o.OP) ? 'o número' : !txt(o['Peça']) ? 'a peça' : 'as cavidades'}`));
    return c;
  }
  /* do app para a planilha: que aba, que linha e o que escrever nela */
  const TURNO = id => R.LETRAS[id - 1] || '', LISTA = { maquinas: 'Injetora', materiais: 'Matéria-prima', chamado: 'Motivo de chamado', refugo: 'Motivo de refugo', parada: 'Motivo de parada', borracha: 'Motivo de troca de borracha' };
  function paraPlanilha(tb, x) {
    if (tb === 'ordens_producao') return { aba: ABAS.ordens.nome, chave: { OP: x.op }, linha: { OP: x.op, 'Peça': x.peca, 'Matéria-prima': x.materia_prima, Cavidades: x.cavidades, 'Meta de injetadas por hora': x.meta_hora, 'Peso da peça com rebarba (g)': x.kg_injetada > 0 ? R.arred(x.kg_injetada / x.cavidades * 1000, 2) : '', 'Quantidade total (peças)': x.qtd_total, 'Feitas antes do terminal': x.feitas_antes || 0, 'Situação': { aberta: 'Aberta', fechada: 'Fechada', finalizada: 'Finalizada' }[x.status] || 'Aberta' } };
    if (tb === 'operadores' || tb === 'responsaveis') return { aba: ABAS.equipe.nome, chave: { Nome: x.nome }, linha: { Nome: x.nome, 'Função': tb === 'responsaveis' ? 'Encarregado' : 'Operador', Turno: TURNO(x.turno_id), 'Matrícula': x.matricula || '', 'Do RH': '' } };
    if (tb === 'marcas') return { aba: ABAS.equipe.nome, chave: { Nome: x.nome }, linha: { Nome: x.nome, 'Função': x.funcao || '', Turno: TURNO(x.turno_id), 'Matrícula': x.matricula || '', 'Do RH': x.do_rh === 'nao' ? 'Não entra' : 'Entra' } };
    if (tb === 'maquinas' || tb === 'materiais' || tb === 'motivos') { const l = { Lista: (tb === 'motivos' && x.lista) || LISTA[tb === 'motivos' ? x.categoria : tb], Item: x.nome || x.texto }; return { aba: ABAS.listas.nome, chave: l, linha: l }; }
    if (tb === 'ordem_motivos') return { aba: ABAS.listas.nome, chave: { Lista: ORDEM(x.id), Item: x.linha || '-' }, linha: { Lista: ORDEM(x.id), Item: (x.itens || []).join('; ') } };
    if (tb === 'anotacoes_calendario') { const k = { Data: dataBr(x.data), Injetora: x.maquina, Turno: TURNO(x.turno_id) }; return { aba: ABAS.marcacoes.nome, chave: k, linha: Object.assign({ Tipo: `${TIPOS[x.tipo] || TIPOS.parada}${x.segue ? ' até voltar' : ''}`, 'Observação': x.nota || '' }, k) }; }
    if (tb === 'par_cfg') return { aba: ABAS.listas.nome, chave: { Lista: 'Parâmetros', Item: x.linha || '-' }, linha: { Lista: 'Parâmetros', Item: P.textoCfg(x) } };
    if (tb === 'impressao') return { aba: ABAS.listas.nome, chave: { Lista: 'Impressão', Item: x.linha || '-' }, linha: { Lista: 'Impressão', Item: textoImpressao(x) }, tambem: { ajuste: IMPRESSAO.ajuste, valor: textoImpressao(x), diz: IMPRESSAO.diz } };
    if (tb === 'metas') return { aba: ABAS.listas.nome, chave: { Lista: 'Metas', Item: x.linha || '-' }, linha: { Lista: 'Metas', Item: textoMetas(x) } };
    /* a linha de antes serve de chave: é ela que o script procura para trocar. Turno que ainda não tem linha entra como linha nova */
    if (tb === 'turnos') return { aba: ABAS.listas.nome, chave: { Lista: 'Turno', Item: x.linha || R.LETRAS[x.id - 1] }, linha: { Lista: 'Turno', Item: textoTurno(x) } };
    if (tb === 'config_impressao') return { ajuste: 'apontamento', valor: x.intervalo_apontamento_min };
    return null;
  }

  const A = { ESQUEMA, DE_FABRICA, ABAS, FORMATO, TIPOS, METAS, textoMetas, textoImpressao, definicoes, mudancas, saidas, vigiadas, VIGIA, TAB, conferida, confronta, diaDaLinha, horaDaLinha, rotulo, detalhe, completa, correcao, comandos, textoTurno, leTurno, turnoRh, bonito, leCadastros, paraPlanilha, serie, soDia, soHora, diaNum, semAcento, chaveDe, turnoDe, nro, txt };
  if (typeof module !== 'undefined' && module.exports) module.exports = A; else raiz.Abas = A;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===================== guarda.js ===================== */
/* Memória do aparelho: o endereço da planilha, a última cópia de cada injetora, os lançamentos que ainda não foram gravados
   e as fotos que ainda não subiram.
   Fica num banco só do terminal: outro sistema aberto no mesmo endereço do GitHub não apaga. Sem ele, o app vive só na memória. */
(function (raiz) {
  'use strict';
  const NOME = 'vitalbor-terminal', LOJAS = ['cfg', 'docs', 'fila', 'fotos'], mem = {}; for (const l of LOJAS) mem[l] = new Map(); let db = null;
  const abre = () => new Promise(ok => {
    try { const p = indexedDB.open(NOME, 2); p.onupgradeneeded = () => { for (const l of LOJAS) if (!p.result.objectStoreNames.contains(l)) p.result.createObjectStore(l); }; p.onsuccess = () => { db = p.result; db.onversionchange = () => { db.close(); db = null; }; ok(true); }; p.onerror = p.onblocked = () => ok(false); } catch (e) { ok(false); }
  });
  /* 'strict': só responde depois que o lançamento está mesmo no disco do tablet */
  const faz = (loja, f) => new Promise((ok, erro) => { try { const t = db.transaction(loja, 'readwrite', { durability: 'strict' }); f(t.objectStore(loja)); t.oncomplete = () => ok(true); t.onerror = t.onabort = () => erro(t.error); } catch (e) { erro(e); } });
  const quieto = p => p.catch(e => { console.error('memória do aparelho', e); return false; });
  raiz.Guarda = {
    abre, temDisco: () => !!db,
    le: (loja, k) => (!db ? Promise.resolve(mem[loja].get(k)) : new Promise(ok => { const q = db.transaction(loja).objectStore(loja).get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(undefined); })),
    todos: loja => (!db ? Promise.resolve([...mem[loja].values()]) : new Promise(ok => { const q = db.transaction(loja).objectStore(loja).getAll(); q.onsuccess = () => ok(q.result || []); q.onerror = () => ok([]); })),
    poe: (loja, k, v) => { mem[loja].set(k, v); return db ? quieto(faz(loja, s => s.put(v, k))) : Promise.resolve(false); },
    tira: (loja, ks) => { const l = [].concat(ks); for (const k of l) mem[loja].delete(k); return db ? quieto(faz(loja, s => { for (const k of l) s.delete(k); })) : Promise.resolve(false); },
    limpa: loja => { mem[loja].clear(); return db ? quieto(faz(loja, s => s.clear())) : Promise.resolve(false); }
  };
})(window);

/* ===================== banco.js ===================== */
/* Banco do terminal: a planilha do Google, por meio do script dela.
   Cada tablet tem a cópia de todas as injetoras e aplica na hora o que a pessoa faz. Depois manda para a planilha, uma injetora de cada vez:
   o script só aceita se ninguém gravou antes; se gravou, o app recebe a versão nova, confere a regra de novo e só então manda outra vez.
   Sem internet, o lançamento fica guardado no aparelho e vai sozinho quando ela volta. Cada um tem um número único, então mandar duas vezes não grava duas. */
(function (raiz) {
  'use strict';
  const R = raiz.Regras, A = raiz.Abas, G = raiz.Guarda, clona = o => JSON.parse(JSON.stringify(o)), espera = ms => new Promise(r => setTimeout(r, ms));
  const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), b => (b % 36).toString(36)).join('');
  /* ligado: null enquanto não se sabe, false quando falta o endereço ou o código, true depois da primeira resposta da planilha */
  const B = { pronto: false, demora: false, ligado: null, motivo: '', semRede: false, gravando: false, erro: '', ocupado: false, fila: [], senha: '', planilha: '', script: 0, fotos: [], fotoErro: '' };
  const docs = {}, guardado = {}, vazios = {}, ouvintes = new Set(), recusas = new Set(), conferiu = new Set(), ultT = {};
  let cfg = null, base = 0, desvio = 0, cad = { v: '', d: A.leCadastros({}) }, regServidor = 0, ger = 0, avisado = false, drenando = false, falhas = 0, aparelho = '', eu = null, site = '';

  /* ---------- conversa com o script ---------- */
  async function pede(acao, x, seg, onde) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), (seg || 45) * 1000), ini = Date.now(), alvo = onde || cfg;
    try {
      /* texto puro e sem cookies: é o jeito que o Google aceita de outro endereço */
      const r = await fetch(alvo.url, { method: 'POST', body: JSON.stringify(Object.assign({ codigo: alvo.codigo, acao }, x)), redirect: 'follow', credentials: 'omit', signal: c.signal }), tx = await r.text(); let j; try { j = JSON.parse(tx); } catch (e) { const er = new Error('O link não respondeu como a planilha do terminal.'); er.estranho = true; throw er; }
      relogio(ini, Date.now(), j); return j;
    } finally { clearTimeout(t); }
  }
  /* a hora que vale é a do Google: tablet com relógio errado não estraga o apontamento */
  function relogio(ini, fim, j) { if (!j.agora) return; const novo = Math.round(j.agora - (fim - Math.max(0, fim - ini - (j.ms || 0)) / 2)); if (Math.abs(novo - desvio) > 2500) { desvio = novo; G.poe('cfg', 'desvio', desvio); emite(); } }
  const agora = () => Date.now() + desvio;

  /* ---------- texto digitado por alguém nunca vira marcação na tela de outra pessoa nem fórmula na planilha ---------- */
  const limpa = v => (typeof v === 'string' ? v.replace(/</g, '‹').replace(/>/g, '›').replace(/["`]/g, '”').replace(/'/g, '’').replace(/^\s*-/, '–') : Array.isArray(v) ? v.map(limpa) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, limpa(x)])) : v);

  /* ---------- estado de cada injetora = o que está na planilha + o que este aparelho ainda não gravou ---------- */
  const nomeDe = id => { const m = cad.d.maquinas.find(x => x.id === id); return m ? m.nome : docs[id] ? docs[id].e.maquina : id; };
  const doBanco = id => (docs[id] ? docs[id].e : vazios[id] || (vazios[id] = R.vazio(nomeDe(id))));
  function visao(id) {
    const meus = B.fila.filter(x => x.maq === id), chave = (docs[id] ? docs[id].v : 0) + '|' + meus.map(x => x.op.id).join(), g = guardado[id]; if (g && g.chave === chave) return g.e;
    let e = doBanco(id); if (meus.length) { e = clona(e); for (const x of meus) R.aplicar(e, x.op); } guardado[id] = { chave, e }; return e;
  }
  /* injetora tirada da lista com produção aberta continua aparecendo até alguém encerrar */
  function maquinas() { return linhas('maquinas'); }
  const idDe = nome => { const id = A.chaveDe(nome); return maquinas().some(m => m.id === id) ? id : null; };

  /* ---------- tabelas ---------- */
  const prontas = new Map();
  function linhas(tb) { const p = prontas.get(tb); if (p && p.ger === ger) return p.l; const l = calcula(tb); prontas.set(tb, { ger, l }); return l; }
  function calcula(tb) {
    if (tb === 'maquinas') return cad.d.maquinas.concat(Object.keys(docs).filter(id => !cad.d.maquinas.some(m => m.id === id) && docs[id].e.producoes_ativas.length).map(id => ({ id, nome: docs[id].e.maquina, fora: true })));
    if (tb === 'ordens_producao') { /* o saldo desce com os apontamentos de todas as injetoras, sem ninguém regravar o número do outro */
      const f = {}; for (const id of new Set(Object.keys(docs).concat(B.fila.map(x => x.maq)))) { const m = R.feitasPorOrdem(visao(id)); for (const op in m) f[op] = (f[op] || 0) + m[op]; }
      return cad.d.ordens_producao.map(o => Object.assign({}, o, { qtd_restante: o.qtd_total - (o.feitas_antes || 0) - (f[o.op] || 0) }));
    }
    if (R.TABELAS.includes(tb)) { const m = new Map(); if (hist[tb]) for (const [id, x] of hist[tb].l) m.set(id, x); for (const d of Object.values(detalhes)) if (d.j) for (const x of d.j[tb] || []) m.set(x.id, x); for (const id of new Set(Object.keys(docs).concat(B.fila.map(x => x.maq)))) for (const x of visao(id)[tb]) m.set(x.id, x); return [...m.values()]; }
    return cad.d[tb] || [];
  }
  /* o mínimo de consulta que as telas usam: incluir, mudar e tirar */
  class Consulta {
    constructor(tb) { this.tb = tb; this.f = []; }
    insert(v) { this.acao = 'insert'; this.v = v; return this; } update(v) { this.acao = 'update'; this.v = v; return this; } delete() { this.acao = 'delete'; return this; } upsert(v, o) { this.acao = 'upsert'; this.v = v; this.chaves = o.onConflict.split(','); return this; }
    /* a pessoa troca de função: a linha é a mesma, só muda a lista em que ela aparece */
    trocaPara(tb) { this.tb2 = tb; return this; }
    eq(c, v) { this.f.push(x => String(x[c]) === String(v)); return this; }
    then(ok, erro) { return this.faz().then(ok, erro); }
    async faz() {
      const tb = this.tb, daInjetora = R.TABELAS.includes(tb) || (tb === 'maquinas' && this.v && 'situacao_manual' in this.v), alvo = this.acao === 'insert' ? [] : linhas(tb).filter(x => (this.acao === 'upsert' ? this.chaves.every(k => String(x[k]) === String(this.v[k])) : this.f.every(t => t(x))));
      if (!daInjetora) { if (this.acao === 'insert' || (this.acao === 'upsert' && !alvo.length)) return cadastra(tb, null, this.v); for (const x of alvo) { const r = await cadastra(tb, x, this.acao === 'delete' ? null : this.v, this.tb2); if (r.error) return r; } return { data: alvo, error: null }; }
      if (tb === 'maquinas') { for (const m of alvo) { const r = grava(m.id, { k: 'set', v: { situacao_manual: this.v.situacao_manual } }); if (r.error) return r; } return { data: alvo, error: null }; }
      if (this.acao === 'insert') { const novo = Object.assign(padrao(tb), this.v), r = grava(donoDe(tb, novo), { k: 'ins', tb, v: novo }); return r.error ? r : { data: novo, error: null }; }
      for (const x of alvo) { const r = grava(donoDe(tb, x), this.acao === 'delete' ? { k: 'del', tb, lid: x.id } : { k: 'upd', tb, lid: x.id, v: this.v }); if (r.error) return r; } return { data: alvo, error: null };
    }
  }
  const QUANDO = { chamados: { criado_em: 1, status: 'pendente', resolvido_em: null }, manutencoes_maquina: { iniciado_em: 1, finalizado_em: null }, manutencoes_maquina_notas: { criado_em: 1 } };
  const padrao = tb => { const p = { id: uid() }, q = QUANDO[tb] || {}; for (const k in q) p[k] = q[k] === 1 ? R.iso(agora()) : q[k]; return p; };
  function donoDe(tb, x) { for (const m of maquinas()) if (visao(m.id)[tb].some(q => q.id === x.id)) return m.id; return idDe(x.maquina); }

  /* ---------- uma pessoa, uma injetora (ou duas, se o Admin deixar) ----------
     Para começar, voltar a produzir ou desfazer o fim numa injetora, a conta da mesma pessoa em qualquer outra tem de estar fechada. Quem está no almoço também está com a conta aberta */
  const DONO = { iniciar_producao: v => v.operador_id, retomar_producao: (v, e) => (R.sessao(e, v.sessao) || {}).operador_id, desfazer_passo: (v, e) => { const p = (e.passos || []).find(x => x.id === v.passo), s = p && p.fn === 'encerrar_producao' && (p.era.producoes_ativas || [])[0]; return s ? s.operador_id : null; } };
  const porPessoa = () => (((cad.d.metas || [])[0] || {}).inj > 1 ? 2 : 1), emOutra = (id, op) => { const l = maquinas().filter(m => m.id !== id).map(m => ({ m, s: visao(m.id).producoes_ativas.find(x => x.operador_id === op) })).filter(x => x.s); return l.length >= porPessoa() ? Object.assign(l[0], { todas: l.map(x => x.m.nome) }) : null; }, dizEmOutra = z => (z.todas.length > 1 ? `${prim(z.s.operador)} já está em ${z.todas.length} injetoras: ${z.todas.join(' e ')}. Feche uma primeiro.` : `${prim(z.s.operador)} está com a conta aberta na ${z.m.nome}. Feche a de lá primeiro.`);
  /* o que se lança depois segue a mesma regra: nesse horário a pessoa não pode estar contada em outra injetora */
  const tempoDe = (id, nome, menos) => maquinas().filter(m => m.nome !== menos).flatMap(m => visao(m.id).producoes_ativas.filter(s => s.operador_id === id).flatMap(s => s.trechos.map(x => ({ maquina: m.nome, i: x.i, f: x.f == null ? Infinity : x.f }))).concat(linhas('historico_turnos').filter(h => h.maquina === m.nome && h.operador === nome).flatMap(h => (h.trechos || []).map(([i, f]) => ({ maquina: m.nome, i, f })))));
  const noutra = v => { const l = tempoDe(v.operador_id, v.operador, v.maquina), junto = t => new Set(l.filter(x => x.i <= t && x.f > t).map(x => x.maquina)).size; /* podendo duas, só não cabe onde ela já está nas duas ao mesmo tempo */ return l.find(x => (v.trechos || []).some(([a, b]) => Math.min(x.f, b) - Math.max(x.i, a) >= R.MIN && junto(Math.max(x.i, a) + R.MIN / 2) >= porPessoa())) || null; }, dizNoutra = (v, x) => `${prim(v.operador)} já tem produção na ${x.maquina} das ${R.hm(x.i)} às ${x.f === Infinity ? 'agora' : R.hm(x.f)}.`;
  /* ---------- gravar: vale na tela na hora e vai para a planilha em seguida ---------- */
  function grava(maq, op, extra) {
    if (!maq) return { data: null, error: { code: 'maquina', message: 'Esta injetora não está mais na lista.' } }; if (velho()) return { data: null, error: { code: 'versao', message: 'Este app está desatualizado. Atualize para continuar.' } }; if (op.v) op.v = limpa(op.v);
    Object.assign(op, { id: op.id || uid(), t: Math.max(agora(), ultT[maq] || 0) }); const r = R.aplicar(clona(visao(maq)), op); if (!r.ok) return { data: null, error: { code: r.codigo || 'recusado', message: r.erro } }; if (r.repetido) return { data: null, error: null };
    ultT[maq] = op.t; const item = Object.assign({ maq, op }, extra ? { extra } : {}); B.fila.push(item); G.poe('fila', op.id, item); mudou(); drena(); return { data: null, error: null };
  }
  /* o Admin pode ter passado a produção para outra injetora com o lançamento ainda na fila deste aparelho: ele vai atrás dela */
  const MORA = ['producoes_ativas', 'historico_turnos', 'apontamentos_hora', 'historico_caixas', 'paradas_maquina', 'pausas_jantar', 'trocas_borracha', 'manutencoes_maquina', 'manutencoes_maquina_notas', 'chamados', 'parametros'], mora = (e, id) => MORA.some(tb => e[tb].some(x => x.id === id));
  const alvo = o => { const v = o.v || {}, id = o.k === 'rpc' ? v.sessao || v.parada || v.lid || (/_turno$|^(mudar|lancar)_(pausa|parada|inicio)$/.test(o.fn) ? v.turno : null) : o.k === 'ins' ? v.sessao_id || v.manutencao_id : o.lid; return typeof id === 'string' ? id : null; };
  function vaiAtras() {
    const ult = {}; let n = 0; for (const x of B.fila.slice()) {
      const era = x.maq, id = alvo(x.op), k = docs[era] && R.jaFez(docs[era].e, x.op.id) ? null : x.op.k === 'set' ? ult[era] : id && !mora(visao(era), id) ? Object.keys(docs).find(d => d !== era && mora(docs[d].e, id)) : null; ult[era] = k || null; if (!k) continue;
      x.maq = k; ultT[k] = Math.max(ultT[k] || 0, x.op.t); if (x.op.v && x.op.v.maquina) x.op.v.maquina = nomeDe(k); G.poe('fila', x.op.id, x); n++;
    } if (n) mudou();
  }
  const olhei = new Set();
  function tira(lote) { B.fila = B.fila.filter(x => !lote.includes(x)); G.tira('fila', lote.map(x => x.op.id)); }
  const recusa = (x, erro) => { for (const f of recusas) f(x, erro); };
  async function drena() {
    if (drenando || !cfg || B.ligado === false) return; drenando = true;
    try {
      while (B.fila.length && B.ligado !== false) {
        vaiAtras(); const id = B.fila[0].maq, lote = B.fila.filter(x => x.maq === id).slice(0, 40), v = docs[id] ? docs[id].v : 0, antes = doBanco(id), novo = clona(antes), res = lote.map(x => R.aplicar(novo, x.op)), certos = lote.filter((x, k) => res[k].ok && !res[k].repetido);
        /* não achou a produção aqui: antes de desistir do lançamento, pergunta à planilha se ela está em outra injetora */
        const soltos = lote.filter((x, k) => { const q = alvo(x.op); return q && !res[k].repetido && !olhei.has(x.op.id) && !mora(antes, q) && !mora(novo, q); }); if (soltos.length) { const vs = {}; for (const k in docs) vs[k] = docs[k].v; let q; try { q = await pede('novo', { base, cv: cad.v, vs }, 30); } catch (e) { q = { rede: 1, msg: e.estranho ? e.message : '' }; } if (q.erro === 'codigo') { desliga('codigo'); break; } if (q.rede || q.erro) { mal(q); await dorme(Math.min(30000, 800 * 2 ** Math.min(falhas, 6)) * (0.7 + Math.random() * 0.6)); } else { soltos.forEach(x => olhei.add(x.op.id)); recebeTudo(q); } continue; }
        const fim = () => { tira(lote); lote.forEach((x, k) => { /* o que veio da planilha se resolve por lá: a linha volta ao que era e a célula diz por quê */ if (!res[k].ok && !(x.op.v && x.op.v.quem === 'planilha')) recusa(x, res[k].erro); }); mudou(); }; if (!certos.length) { fim(); continue; }
        /* as linhas saem do estado inteiro; só depois ele é enxugado para guardar */
        const manda = B.script >= 4, sai = A.saidas(antes, novo), foi = new Set(certos.flatMap(x => (x.op.fn === 'acertar_antigo' && x.op.v.turno && x.op.v.turno.mudou ? x.op.v.turno.tira.concat(x.op.v.turno.id) : []))); /* turno que só mudou de injetora sai daqui, mas a linha dele fica na planilha */ if (foi.size) { sai.tirar.forEach(q => { q.ids = q.ids.filter(i => !foi.has(i)); }); sai.tirar = sai.tirar.filter(q => q.ids.length); sai.esconde = sai.esconde.filter(i => !foi.has(i)); } const mais = certos.map(x => x.extra).filter(Boolean), saem = A.mudancas(antes, novo, { manda, volta: certos.some(x => x.op.fn === 'desfazer' || x.op.fn === 'desfazer_passo') }).concat(...mais.map(x => x.linhas || []), A.comandos(novo.maquina, certos.map(x => x.op), aparelho)), j = JSON.stringify(R.enxuga(novo, agora())); let r; const av = B.script >= 5 ? avisosDe(antes, novo) : []; B.gravando = true; emite();
        try { r = await pede('gravar', Object.assign({ base, docs: [{ id, v, j }], linhas: saem }, av.length ? { avisos: av.map(x => ({ m: x.m, t: x.t, c: x.c })) } : {}, manda ? { tirar: sai.tirar.concat(...mais.map(x => x.tirar || [])), esconde: sai.esconde.concat(...mais.map(x => x.esconde || [])) } : {})); } catch (e) { r = { rede: 1, msg: e.estranho ? e.message : '' }; }
        if (r.ok) { bem(); regServidor = Math.max(regServidor, r.reg || 0); recebe(id, { v: r.v[id], j }); fim(); if (av.length) for (const f of avisados) f(av, r.avisou || {}); continue; }
        if (r.conflito) { bem(); for (const k in r.docs) recebe(k, r.docs[k], true); mudou(); continue; }
        if (r.erro === 'codigo') { desliga('codigo'); break; } if (r.erro === 'base') { await abreNaPlanilha(); continue; }
        mal(r); await dorme(Math.min(r.erro === 'ocupado' ? 3000 : 30000, 800 * 2 ** Math.min(falhas, 6)) * (0.7 + Math.random() * 0.6));
      }
    } finally { drenando = false; B.gravando = false; emite(); } mandaFotos();
  }
  /* chamado e manutenção que acabaram de abrir: a planilha avisa o celular de quem atende. O que ficou guardado muito tempo sem internet não avisa, porque já não é novidade */
  const avisados = new Set(), prim = n => { const p = String(n || '').split(' '); return p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : p[0]; };
  function avisosDe(antes, novo) {
    const t = agora(), abriu = (tb, quando, aberto) => novo[tb].filter(x => aberto(x) && !antes[tb].some(y => y.id === x.id) && t - R.ms(x[quando]) < 30 * R.MIN);
    return abriu('chamados', 'criado_em', x => x.status === 'pendente').map(c => ({ id: c.id, m: novo.maquina, t: `${novo.maquina}: ${c.motivo}`, c: `${c.operador ? `${prim(c.operador)} chamou` : 'Chamado aberto'} às ${R.hm(R.ms(c.criado_em))}.${c.detalhe ? ' ' + c.detalhe : ''}` }))
      .concat(abriu('manutencoes_maquina', 'iniciado_em', x => !x.finalizado_em).map(c => ({ id: c.id, m: novo.maquina, t: `${novo.maquina} em manutenção`, c: `${c.motivo}. ${c.operador ? `${prim(c.operador)} parou` : 'Parou'} às ${R.hm(R.ms(c.iniciado_em))}.` })));
  }
  /* ---------- fotos das coletas ----------
     A foto é pesada, então vai depois da linha dela, uma de cada vez, e fica guardada no aparelho até a planilha confirmar */
  let mandando = false, fotoRuim = 0, fotoDepois = 0;
  function guardaFoto(f) { B.fotos.push(f); G.poe('fotos', f.id, f); fotoDepois = 0; emite(); mandaFotos(); }
  function tiraFoto(f) { B.fotos = B.fotos.filter(x => x !== f); G.tira('fotos', f.id); }
  async function mandaFotos() {
    if (mandando || !B.fotos.length || !cfg || B.ligado !== true || Date.now() < fotoDepois) return; mandando = true;
    try {
      for (const f of B.fotos.slice()) {
        if (B.fila.some(x => x.op.v && x.op.v.id === f.id)) continue; let r; try { r = await pede('foto', { aba: f.aba, id: f.id, coluna: f.coluna, nome: f.nome, dados: f.dados }, 120); } catch (e) { r = { rede: 1 }; }
        if (r.ok || r.erro === 'linha') { tiraFoto(f); fotoRuim = 0; B.fotoErro = ''; if (r.erro) recusa(null, 'A foto não entrou: a linha da coleta não está mais na planilha.'); continue; }
        B.fotoErro = r.rede || r.erro === 'ocupado' ? '' : r.erro === 'acao' || B.script < 3 ? 'Falta colar o script novo (Codigo.txt) na planilha.' : `A planilha não aceitou a foto: ${r.msg || r.erro}`; fotoDepois = Date.now() + Math.min(10 * 60000, 15000 * 2 ** fotoRuim++); break;
      }
    } finally { mandando = false; emite(); }
  }
  /* espera que pode ser interrompida: a internet voltou, alguém tocou em tentar de novo */
  const sonos = new Set(), dorme = ms => new Promise(ok => { const s = () => { clearTimeout(t); sonos.delete(s); ok(); }, t = setTimeout(s, ms); sonos.add(s); }), acorda = () => { for (const s of [...sonos]) s(); fotoDepois = 0; drena(); consulta(); if (!cfg && !site) doSite().then(u => { if (u) { site = u; emite(); } }); };
  function bem() { falhas = 0; if (B.semRede || B.erro) { B.semRede = false; B.erro = ''; emite(); } }
  function mal(r) { falhas++; const rede = !!r.rede, er = r.erro === 'ocupado' ? (falhas > 6 ? 'A planilha está muito ocupada.' : '') : r.erro ? 'A planilha não aceitou gravar: ' + (r.msg || r.erro) : r.msg || ''; const s = rede && (falhas > 1 || navigator.onLine === false); if (s !== B.semRede || er !== B.erro) { B.semRede = s; B.erro = er; emite(); } }

  /* ---------- receber ---------- */
  function recebe(id, d, forca) {
    const a = docs[id]; if (!forca && a && a.v >= d.v) return false; ger++;
    if (d.j == null) { delete docs[id]; G.tira('docs', id); return true; }
    let e; try { e = JSON.parse(d.j); } catch (x) { return false; } docs[id] = { v: d.v, e: Object.assign(R.vazio(e.maquina), e) }; G.poe('docs', id, { id, v: d.v, j: d.j });
    /* quem encerrou vai para o histórico deste aparelho antes de sair do estado da injetora */
    for (const m of e.mexidas || []) for (const h of (m.linhas && m.linhas.historico_turnos) || []) { hist.historico_turnos.l.delete(h.id); delete detalhes[h.id]; } for (const h of e.historico_turnos) hist.historico_turnos.l.set(h.id, h); return true;
  }
  function recebeCad(c) { cad = { v: c.v, d: A.leCadastros(c.t) }; R.poeTurnos(cad.d.turnos.filter(t => !t.fora)); for (const k in vazios) delete vazios[k]; G.poe('cfg', 'cad', c); ger++; }
  function recebeTudo(r) {
    if (r.base && base && r.base !== base) { for (const id in docs) delete docs[id]; for (const id in guardado) delete guardado[id]; G.limpa('docs'); esqueceHistorico(); }
    if (r.base && r.base !== base) { base = r.base; G.poe('cfg', 'base', base); } for (const id in r.docs) recebe(id, r.docs[id]); if (r.cad) recebeCad(r.cad); if (r.reg) regServidor = r.reg; const era = B.script; B.script = r.s || 1; mudou(); confere(); if (r.mx) mexeram(r.mx);
    /* colaram o script novo com o app aberto: abre de novo, para ele saber que abas vigiar */ if (era && era < 4 && B.script >= 4) abreNaPlanilha();
  }
  /* a planilha acabou de responder: estado e cadastros deste aparelho são os de agora. É a hora de acertar o que depende dos dois */
  const confere = () => { for (const f of conferiu) try { f(); } catch (x) { console.error(x); } fixaMeta(); };
  /* contagens de antes de a meta ser fixa: são contadas de novo uma vez, por quem vir primeiro. O número do comando sai da versão do estado, então dois aparelhos ao mesmo tempo fazem um só.
     Com o script de antes, corrigir uma linha que alguém apagou na planilha traria a linha de volta: aí espera o novo */
  function fixaMeta() { if (B.script >= 4) for (const id in docs) if (!B.fila.some(x => x.maq === id) && R.semMetaFixa(docs[id].e).length) grava(id, { id: `mf${docs[id].v}`, k: 'rpc', fn: 'fixar_meta', v: {} }); }
  /* o formato do que está guardado é de uma versão mais nova do app: gravar com esta estragaria */
  const velho = () => Object.values(docs).some(d => (d.e.formato || 1) > R.FORMATO);

  /* ---------- consulta de tempos em tempos ---------- */
  let relogioC = null, consultando = false, ruins = 0; B.ritmo = () => 20000;
  async function consulta() {
    if (consultando || !cfg || B.ligado === false || !B.pronto) return; consultando = true;
    try { const vs = {}; for (const id in docs) vs[id] = docs[id].v; const r = await pede('novo', { base, cv: cad.v, vs, mx: 1 }, 30); if (r.erro === 'codigo') desliga('codigo'); else if (r.erro) { ruins++; if (!B.fila.length && ruins > 2 && r.erro !== 'ocupado') mal(r); } else { ruins = 0; if (!B.fila.length) bem(); recebeTudo(r); if (B.ligado !== true) { B.ligado = true; emite(); } mandaFotos(); } }
    catch (e) { ruins++; if (ruins > 1 && !B.fila.length) mal({ rede: 1, msg: e.estranho ? e.message : '' }); } finally { consultando = false; agenda(); }
  }
  const agenda = () => { clearTimeout(relogioC); relogioC = setTimeout(consulta, document.hidden ? 90000 : Math.min(60000, B.ritmo() * 1.6 ** Math.min(ruins, 4))); };

  /* ---------- a planilha também manda ----------
     Alguém mudou ou apagou uma linha direto na planilha. O script avisa, e um aparelho de cada vez pega as linhas, compara com o que o app tem e lança a diferença como um
     comando qualquer: vale para todos e fica na lista do que foi mexido. O que é de hoje qualquer aparelho faz; turno de outro dia só existe na planilha, então espera um Admin
     aberto. A planilha manda: ninguém pergunta nada na tela. O que saiu dá para trazer de volta por três dias, pela lista ou voltando a linha na própria planilha (Ctrl+Z). */
  const DIAS = 35, PERTO = 3, voltou = new Map(), abaDe = tb => A.ABAS[A.TAB[tb]]; let conferindo = false, vistoU = -1; B.semId = [];
  function mexeram(mx) { if (mx.vez) conferePlanilha({ vez: mx.vez, u: mx.u }); else if (B.senha && mx.u !== vistoU) conferePlanilha({ u: mx.u }); }
  /* turno encerrado que ainda está na injetora, mas já sem o hora a hora: o que é de antes das 06h sai do estado para ele não crescer. Esse vale como turno de outro dia */
  const magro = (e, h) => { if (h.magro) return true; let i = 0, r = 0; for (const a of e.apontamentos_hora) if (a.sessao_id === h.id) { i += a.injetadas; r += a.refugo; } return i !== h.injetadas || r !== h.refugo; };
  /* em que injetora está o turno inteiro, aberto ou encerrado. Nulo: só na planilha */
  const ondeInteiro = id => Object.keys(docs).concat(B.fila.map(x => x.maq)).find(k => { const e = visao(k), h = e.historico_turnos.find(x => x.id === id); return h ? !magro(e, h) : e.producoes_ativas.some(s => s.id === id); }) || null;
  const contexto = () => { const v = new Set(); return { pessoas: cad.d.operadores.concat(cad.d.responsaveis).filter(p => !v.has(p.id) && v.add(p.id)), ordens: cad.d.ordens_producao, motivos: cad.d.motivos, maquinas: maquinas() }; };
  function deHoje(pula) { const l = []; for (const id in docs) { if (B.fila.some(x => x.maq === id)) { pula.add(id); continue; } const e = docs[id].e, abertas = new Set(e.producoes_ativas.map(s => s.id)), magros = new Set(e.historico_turnos.filter(h => magro(e, h)).map(h => h.id)); for (const tb of A.VIGIA) for (const x of e[tb] || []) if (!magros.has(tb === 'historico_turnos' ? x.id : x.sessao_id) && !(e.so_app && A.diaDaLinha(tb, x) <= e.so_app)) l.push({ tb, x, maq: id, aberta: abertas.has(x.sessao_id) }); } return l; }
  /* o que é de um turno e tem linha própria na planilha */
  const DELE = ['apontamentos_hora', 'historico_caixas', 'paradas_maquina', 'trocas_borracha', 'manutencoes_maquina'];
  /* os turnos que já saíram do estado: a linha de cada um nas últimas semanas, e o hora a hora dos últimos dias */
  async function deAntes(velhos) {
    const hoje = R.diaDaMaquina(agora()), de = hoje - DIAS * R.DIA; if (precisa('historico_turnos', de) !== 'pronto') return null; const aqui = new Set(); for (const id in docs) for (const h of docs[id].e.historico_turnos) if (!magro(docs[id].e, h)) aqui.add(h.id);
    const l = [...hist.historico_turnos.l.values()].filter(h => h && h.id && !aqui.has(h.id) && R.diaDoH(h) >= de - 3 * R.HORA && !(R.diaDoH(h) <= ((docs[idDe(h.maquina)] || { e: {} }).e.so_app || 0))), novos = l.filter(h => R.diaDoH(h) >= hoje - PERTO * R.DIA - 3 * R.HORA); await buscaDetalhes(novos.map(h => h.id));
    const r = []; for (const h of l) { const maq = idDe(h.maquina) || A.chaveDe(h.maquina); velhos.set(h.id, { h, maq }); r.push({ tb: 'historico_turnos', x: h, maq, dono: h.id }); } for (const h of novos) { const d = detalhes[h.id] && detalhes[h.id].j; if (d) for (const tb of DELE) for (const x of d[tb] || []) r.push({ tb, x, maq: velhos.get(h.id).maq, dono: h.id }); } return r;
  }
  async function buscaDetalhes(ids) { const faltam = ids.filter(id => !(detalhes[id] && detalhes[id].j)); for (let i = 0; i < faltam.length; i += 40) { const r = await pede('detalhes', { senha: B.senha, ids: faltam.slice(i, i + 40) }, 90); if (r.erro) throw new Error(r.erro); for (const id in r.d) if (r.d[id]) detalhes[id] = { j: JSON.parse(r.d[id]), erro: false }; } }
  /* o turno antigo vira uma injetora de mentira, só com ele: a regra é a mesma de hoje, e o que muda nela é o que vai para a planilha */
  function noAntigo(maq, nome, h, ops) {
    const d = (h && detalhes[h.id] && detalhes[h.id].j) || {}, e1 = R.vazio(nome); if (h) e1.historico_turnos = [clona(h)]; for (const tb of DELE) e1[tb] = clona(d[tb] || []); const e2 = Object.assign(clona(e1), { avulso: true }), feitos = [], ruins = []; for (const o of ops) { if (o.mexida) { const mx = clona(o.mexida); /* o turno pode ter mudado de injetora depois */ if (h) for (const l of Object.values(mx.linhas || {})) for (const x of l) if ('maquina' in x) x.maquina = nome; e2.mexidas = (e2.mexidas || []).concat(mx); } const r = R.aplicar(e2, clona(o.op)); (r.ok ? feitos : ruins).push(Object.assign({ erro: r.erro }, o)); }
    /* o pouco dele que ainda está na injetora muda lá também, e não conta duas vezes no saldo da ordem */ const TB = DELE, doc = doBanco(maq), la = !!h && doc.historico_turnos.some(x => x.id === h.id), noDoc = new Set(TB.flatMap(tb => doc[tb].map(x => x.id))), h2 = la ? e2.historico_turnos.find(x => x.id === h.id) : null, passou = !!h2 && h2.maquina !== nome, feitas = (e, sai) => R.feitasPorOrdem({ antes: {}, apontamentos_hora: e.apontamentos_hora.filter(a => sai || !noDoc.has(a.id)) });
    const turno = la ? { id: h.id, mudou: passou, h: h2 && !passou ? h2 : null, muda: TB.flatMap(tb => e2[tb].filter(x => noDoc.has(x.id))), tira: TB.flatMap(tb => e1[tb].filter(x => noDoc.has(x.id) && (!h2 || passou || !e2[tb].some(y => y.id === x.id))).map(x => x.id)) } : undefined;
    if (!feitos.length) return { ruins }; const f1 = feitas(e1), f2 = feitas(e2, passou), dif = {}; for (const op of new Set(Object.keys(f1).concat(Object.keys(f2)))) { const n = (f2[op] || 0) - (f1[op] || 0); if (n) dif[op] = n; } const volta = feitos.find(o => o.mexida), s = A.saidas(e1, e2);
    const g = grava(maq, { k: 'rpc', fn: 'acertar_antigo', v: Object.assign({ id: uid(), quem: ops[0].op.v.quem, dif, turno }, volta ? { desfeito: volta.mexida.id, em: agora() } : { mexidas: (e2.mexidas || []).map(m => Object.assign(m, { dia: h ? R.diaDoH(h) : null, antigo: h ? h.id : null })) }) }, { linhas: A.mudancas(e1, e2, { manda: true, volta: !!volta }), tirar: s.tirar, esconde: s.esconde }); if (g.error) return { ruins: ops.map(o => Object.assign({ erro: g.error.message }, o)) };
    for (const id of s.esconde) { hist.historico_turnos.l.delete(id); delete detalhes[id]; } for (const n of e2.historico_turnos) { hist.historico_turnos.l.set(n.id, n); detalhes[n.id] = { j: A.detalhe(e2, n), erro: false }; } mudou(); return { ruins };
  }
  const linhasDe = (l, cols) => { const m = new Map(); for (const { tb, x, col } of l) { const a = A.ABAS[A.TAB[tb]], cab = a.col.map(c => c[0]), cs = cols ? [a.chave, col] : cab, k = a.nome + (cols ? '|' + col : ''), v = a.linha(x), g = m.get(k) || { aba: a.nome, chave: a.chave, cab: cs, linhas: [], muda: true }; if (cols) g.existe = true; g.linhas.push(cs.map(c => v[cab.indexOf(c)])); m.set(k, g); } return [...m.values()]; };
  const saiuDaFila = async (ids, ms) => { const ate = Date.now() + ms; while (B.fila.some(x => ids.includes(x.op.id))) { if (Date.now() > ate) return false; await espera(250); } return true; };
  async function conferePlanilha(o) {
    if (conferindo || B.script < 4 || B.ligado !== true || !B.pronto || velho()) return; conferindo = true; let certo = false;
    try { for (let k = 0; k < 3 && !certo; k++) { if (k) { await espera(2000); await consulta(); } certo = await umaConferida(o); } if (certo && B.senha) vistoU = o.u; } catch (x) { /* sem internet ou planilha ocupada: a vez passa para outro aparelho, e este tenta de novo na próxima */ } finally { conferindo = false; }
  }
  /* linhas que saíram pela planilha: se a linha voltar lá, volta aqui. Do turno inteiro, quem diz é a linha dele no Controle de produção */
  const sairamLa = () => mexidas().filter(m => m.q === 'apagou' && m.quem === 'planilha' && m.linhas && !m.desfeito && (!m.antigo || B.senha) && docs[m.maq] && !B.fila.some(x => x.maq === m.maq)), pistas = m => (m.linhas.historico_turnos ? m.linhas.historico_turnos.map(x => ['historico_turnos', x]) : A.VIGIA.flatMap(tb => (m.linhas[tb] || []).map(x => [tb, x])));
  async function umaConferida(o) {
    const pula = new Set(), velhos = new Map(); let itens = deHoje(pula), antes = null; if (B.senha) { antes = await deAntes(velhos); if (antes) itens = itens.concat(antes); else if (!o.vez) return false; } const foram = sairamLa().map(m => ({ m, p: pistas(m) })).filter(x => x.p.length);
    const abas = A.VIGIA.map(tb => ({ aba: abaDe(tb).nome, chave: abaDe(tb).chave, ids: [...new Set(itens.filter(x => x.tb === tb).map(x => x.x.id).concat(...foram.map(f => f.p.filter(([t]) => t === tb).map(([, x]) => x.id))))] })).filter(q => q.ids.length); if (!abas.length) { if (o.vez && !pula.size) await pede('gravar', { base, docs: [], linhas: [], visto: o.vez }); return !pula.size; }
    const r = await pede('linhas', { abas }, 60); if (r.erro) throw new Error(r.erro); if (r.base !== base) return false;
    /* alguém gravou no meio: essa injetora fica para a próxima volta, com o estado novo */ for (const id in docs) if (r.v[id] !== docs[id].v) pula.add(id); const cheia = l => !!l && l.filter(v => String(v == null ? '' : v).trim() !== '').length > 2;
    /* o que voltou primeiro; o resto dessa injetora fica para a volta seguinte, já com ele */
    const voltaram = foram.filter(f => !pula.has(f.m.maq) && f.p.every(([tb, x]) => { const q = r.abas[abaDe(tb).nome]; return q && q.l && cheia(q.l[x.id]); })); for (const f of voltaram) if (!(await desfaz(f.m, true)).error) pula.add(f.m.maq);
    const c = A.confronta(itens.filter(x => !pula.has(x.maq)), r.abas, contexto());
    /* antes de apagar, olha de novo. E se a coluna ID foi limpa, a linha continua lá, só que sem o número: o app não apaga nada dessa aba, e o Admin avisa */
    if (c.apagar.length) {
      const nomes = [...new Set(c.apagar.map(q => abaDe(q.tb).nome))], r2 = await pede('linhas', { abas: nomes.map(n => ({ aba: n, chave: abaDe(c.apagar.find(q => abaDe(q.tb).nome === n).tb).chave, ids: c.apagar.filter(q => abaDe(q.tb).nome === n).map(q => q.x.id).concat('') })) }, 60); if (r2.erro) throw new Error(r2.erro); if (r2.base !== base) return false;
      const cegas = nomes.filter(n => cheia(((r2.abas[n] || {}).l || {})[''])), faltava = (rr, q) => { const a = rr.abas[abaDe(q.tb).nome]; return !!a && !a.sem && a.faltam.includes(q.x.id); }; if (cegas.join() !== B.semId.join()) { B.semId = cegas; mudou(); } c.apagar = c.apagar.filter(q => !cegas.includes(abaDe(q.tb).nome) && faltava(r, q) === faltava(r2, q));
    } else if (B.semId.length) { B.semId = []; mudou(); }
    { const ids = [], nao = c.nao.slice(), limpa = [], passa = [], porVelho = new Map(), falhou = (q, erro) => { for (const col of q.cols || []) nao.push({ tb: q.tb, x: q.x, sid: q.sid, col, tx: erro, dig: 'recusado' }); };
      for (const q of c.mudar.concat(c.apagar)) { const v = Object.assign({ quem: 'planilha' }, q.v), w = velhos.get(q.sid); if (w) { const l = porVelho.get(q.sid) || []; l.push({ q, op: { id: uid(), t: agora(), k: 'rpc', fn: q.fn, v: Object.assign({ id: uid() }, v) } }); porVelho.set(q.sid, l); continue; } if (q.v.maquina) { passa.push(q); continue; } const id = `pl${docs[q.maq].v}.${q.fn.slice(0, 2)}.${q.v.lid || q.v.turno}`, g = grava(q.maq, { id, k: 'rpc', fn: q.fn, v: Object.assign({ id }, v) }); if (g.error) falhou(q, g.error.message); else { ids.push(id); if (q.fn === 'mudar_linha') for (const col of q.cols) limpa.push({ tb: q.tb, x: q.x, col }); } }
      if (porVelho.size) { await buscaDetalhes([...porVelho.keys()]); for (const [sid, l] of porVelho) { const w = velhos.get(sid); for (const z of noAntigo(w.maq, w.h.maquina, w.h, l).ruins) falhou(z.q, z.erro); } }
      /* trocou a injetora na planilha: a produção inteira muda de injetora, com o que mais tiver mudado nela */
      for (const q of passa) { await saiuDaFila(ids, 40000); const { maquina, tx, ...v } = q.v, g = await passaInjetora(q.sid, idDe(maquina), Object.keys(v).length > 1 ? [{ fn: 'corrigir_turno', v }] : [], { quem: 'planilha', tx }); if (g.error) { if (!g.error.code) throw new Error(g.error.message); falhou(q, g.error.message); } }
      /* o que não deu: a célula volta ao que era, com a explicação na nota. O mesmo valor na mesma célula, no máximo uma vez por minuto */
      const ch = z => [z.tb, z.x.id, z.col, z.dig].join('|'), novos = nao.filter(z => !(agora() - (voltou.get(ch(z)) || 0) < 60000) && voltou.set(ch(z), agora())), nota = (z, tx) => ({ aba: A.ABAS[A.TAB[z.tb]].nome, chave: A.ABAS[A.TAB[z.tb]].chave, id: z.x.id, coluna: z.col, nota: tx }); const foi = await saiuDaFila(ids, 40000);
      if (o.vez || novos.length) { const g = await pede('gravar', Object.assign({ base, docs: [], linhas: linhasDe(novos, true), notas: novos.filter(z => z.tx).slice(0, 60).map(z => nota(z, `O app não mudou: ${z.tx}${z.dig && z.dig !== 'recusado' ? ` Estava escrito ${z.dig}.` : ''}`)).concat(limpa.slice(0, 20).map(z => nota(z, ''))) }, o.vez && foi && !pula.size ? { visto: o.vez } : {}), 60); if (g.erro) throw new Error(g.erro); } }
    return !pula.size && (!B.senha || !!antes);
  }
  /* ---------- a produção muda de injetora ----------
     Mexe em duas injetoras, e as duas gravam juntas ou nenhuma grava. Por isso não entra na fila: precisa da planilha respondendo. 'ops' são as outras correções do
     mesmo turno, que vão no mesmo pacote. Se alguém gravou no meio, refaz a conta em cima do que ficou. */
  async function passaInjetora(id, para, ops, v) {
    /* com código, foi a regra que não deixou; sem código, é só tentar de novo */ const nega = (t, c) => ({ data: null, error: { message: t, code: c || '' } }), pid = 'ps' + uid(), certo = { data: id, error: null }; let fora = 0;
    for (let k = 0; k < 10; k++) {
      const de = ondeInteiro(id); if (docs[para] && R.jaFez(docs[para].e, pid)) return certo; if (!de) return nega('Este turno não está mais no app.', 'sumiu'); if (de === para) return ops.length ? nega('Alguém acabou de mudar a injetora deste turno. Abra de novo.') : certo; if (velho()) return nega('Este app está desatualizado. Atualize para continuar.');
      /* o que este aparelho já lançou nas duas vai na frente */ for (const ate = Date.now() + 25000; B.fila.some(x => x.maq === de || x.maq === para);) { if (Date.now() > ate) return nega('Ainda há lançamento deste aparelho indo para a planilha. Tente de novo em um minuto.'); await espera(250); } if (ondeInteiro(id) !== de) continue;
      const a0 = doBanco(de), b0 = doBanco(para), va = docs[de] ? docs[de].v : 0, vb = docs[para] ? docs[para].v : 0, a = clona(a0), b = clona(b0), t = Math.max(agora(), ultT[de] || 0, ultT[para] || 0), lista = [];
      for (const o of ops) { const op = { id: uid(), t, k: 'rpc', fn: o.fn, v: limpa(Object.assign({ id: uid(), quem: v.quem }, clona(o.v))) }, r = R.aplicar(a, op); if (!r.ok) return nega(r.erro, r.codigo || 'regra'); lista.push(op); }
      const op = { id: pid, t, k: 'rpc', fn: 'passar_turno', v: limpa(Object.assign({ id: pid, turno: id, de: a0.maquina, para: b0.maquina }, v)) }, p = R.passar(a, b, op); if (!p.ok) return nega(p.erro, p.codigo || 'regra');
      /* na planilha a linha é a mesma: troca a coluna da injetora, no lugar em que está */
      const { dele, resto } = R.separa(a0, id), b1 = R.junta(b0, dele), manda = B.script >= 4, sa = A.saidas(resto, a), sb = A.saidas(b1, b), linhas = A.mudancas(resto, a, { manda }).concat(A.mudancas(b1, b, { manda }), A.comandos(b0.maquina, lista.concat(op), aparelho)), ja = JSON.stringify(R.enxuga(a, agora())), jb = JSON.stringify(R.enxuga(b, agora())); let r; B.ocupado = true; emite();
      try { r = await pede('gravar', Object.assign({ base, docs: [{ id: de, v: va, j: ja }, { id: para, v: vb, j: jb }], linhas }, manda ? { tirar: sa.tirar.concat(sb.tirar), esconde: sa.esconde.concat(sb.esconde) } : {}), 90); } catch (e) { r = { rede: 1 }; } finally { B.ocupado = false; emite(); }
      if (r.ok) { bem(); regServidor = Math.max(regServidor, r.reg || 0); ultT[de] = ultT[para] = t; recebe(de, { v: r.v[de], j: ja }); recebe(para, { v: r.v[para], j: jb }); mudou(); return certo; }
      if (r.conflito) { for (const q in r.docs) recebe(q, r.docs[q], true); mudou(); continue; } if (r.erro === 'codigo') { desliga('codigo'); return nega(DIZ.codigo); } if (r.erro === 'base') { await abreNaPlanilha(); continue; } if (r.erro && r.erro !== 'ocupado') return nega(DIZ[r.erro] || r.msg || 'A planilha recusou.');
      if (r.rede && ++fora > 2) return nega('Sem internet. A injetora só muda com a planilha respondendo.'); await espera(r.rede ? 2500 : 1500); if (r.rede) await consulta();
    }
    return nega('A planilha está ocupada. Tente de novo.');
  }
  /* tudo o que mudou depois de lançado, nos últimos três dias: o mais novo primeiro */
  const mexidas = () => Object.keys(docs).flatMap(id => (visao(id).mexidas || []).map(m => Object.assign({ maq: id, maquina: nomeDe(id) }, m))).sort((a, b) => b.t - a.t);
  async function desfaz(m, laVoltou) {
    const nega = t => ({ data: null, error: { message: t } }), l = m.linhas || {}, linha = l.historico_turnos || l.producoes_ativas ? null : DELE.flatMap(tb => l[tb] || [])[0], sid = m.antigo || (linha && linha.sessao_id) || null, turno = () => hist.historico_turnos.l.get(sid) || null;
    /* a linha volta para dentro do turno dela, então ele tem de estar inteiro aqui. Se já saiu, volta direto na planilha. Manutenção é da injetora: volta mesmo sem o turno */
    if (!m.antigo && (!sid || ondeInteiro(sid) || (l.manutencoes_maquina && !turno()))) return grava(m.maq, Object.assign(laVoltou ? { id: 'dz' + m.id } : {}, { k: 'rpc', fn: 'desfazer', v: { id: uid(), mexida: m.id } })); if (!B.senha) return nega('Entre no Admin de novo.');
    for (let k = 0; k < 60 && !turno() && precisa('historico_turnos', R.diaDaMaquina(agora()) - DIAS * R.DIA) === 'carregando'; k++) await espera(250); const h = turno();
    try { if (h) await buscaDetalhes([h.id]); } catch (x) { return nega('Sem internet. O turno é de outro dia e está na planilha.'); } const era = (visao(m.maq).mexidas || []).find(x => x.id === m.id); if (!era || !era.linhas) return nega('Isto não dá mais para desfazer.'); if (!h && !era.linhas.historico_turnos) return nega('O turno desta linha não está no app. Se ele foi apagado, desfaça o turno primeiro.');
    const r = noAntigo(m.maq, h ? h.maquina : m.maquina, h, [{ mexida: era, op: { id: uid(), t: agora(), k: 'rpc', fn: 'desfazer', v: { id: uid(), mexida: m.id } } }]); return r.ruins.length ? nega(r.ruins[0].erro) : { data: m, error: null };
  }

  /* ---------- ligar o aparelho na planilha ---------- */
  const EXEC = /^https:\/\/script\.google\.com\/(?:a\/(?:macros\/)?[^/]+\/)?macros\/s\/([\w-]+)\/exec$|^https:\/\/script\.google\.com\/a\/macros\/[^/]+\/s\/([\w-]+)\/exec$|^http:\/\/localhost:\d+\/[\w/-]*exec$/;
  const arrumaLink = l => { const u = String(l || '').trim().replace(/[?#].*$/, '').replace(/\/$/, ''); return EXEC.test(u) ? u : null; }, arrumaCodigo = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  /* o endereço que o QR do Admin leva para outro tablet: só o número da implantação e o código */
  const convite = () => { const m = /^https:\/\/script\.google\.com\/macros\/s\/([\w-]+)\/exec$/.exec(cfg.url); return `${location.origin}${location.pathname}#ligar=${m ? m[1] : 'u' + encodeURIComponent(cfg.url)}.${arrumaCodigo(cfg.codigo)}`; };
  function leConvite() { const m = /^#ligar=(.+)\.([A-Z0-9]+)$/.exec(location.hash); if (!m) return null; history.replaceState(null, '', location.pathname + location.search); const url = /^uhttp/.test(m[1]) ? arrumaLink(decodeURIComponent(m[1].slice(1))) : `https://script.google.com/macros/s/${m[1]}/exec`; return url ? { url, codigo: m[2] } : null; }
  /* o endereço da planilha pode ficar num arquivo do lado do app no GitHub (link.txt). Com ele, quem abre o app digita só o código */
  async function doSite() { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000); try { const r = await fetch('link.txt?t=' + Date.now(), { cache: 'no-store', signal: c.signal }); return r.ok ? arrumaLink((await r.text()).trim().split(/\s+/)[0]) || '' : ''; } catch (e) { return null; } finally { clearTimeout(t); } }
  const DIZ = { codigo: 'O código não confere. Ele está na aba Ajustes da planilha.', ocupado: 'A planilha está ocupada. Tente de novo.', senha: 'A senha do Admin não confere.', existe: 'Já existe na planilha.', acao: 'A planilha não aceitou. Falta colar o script novo (Codigo.txt) nela.', link: 'A planilha ainda não sabe o próprio endereço. Feche e abra o terminal e tente de novo.', pin: 'A senha não confere.', espera: 'Senha errada muitas vezes. Espere 10 minutos ou peça uma senha nova no Admin.', passe: 'A sua senha mudou. Entre de novo.', curta: 'A senha tem de 4 a 8 números.', desligada: 'O aviso ainda não está ligado neste aparelho.', autoriza: 'Falta autorizar o envio na planilha: Extensões, Apps Script, escolha autorizar e toque em Executar.', rede: 'Sem internet. A senha é conferida na planilha.' };
  function desliga(motivo) { B.ligado = false; B.motivo = motivo; emite(); }
  async function ligar(link, codigo) {
    const url = arrumaLink(link), c = arrumaCodigo(codigo); if (!url) return 'Esse não é o link do App da Web. Ele começa com https://script.google.com e termina em /exec.'; if (c.length < 4) return 'Digite o código dos tablets.'; const novo = { url, codigo: c }, outra = cfg && cfg.url !== url;
    if (outra && B.fila.length + B.fotos.length) return `Ainda há ${B.fila.length ? `${B.fila.length} lançamentos` : `${B.fotos.length} fotos`} deste aparelho para gravar na planilha de antes. Espere irem.`; let r; try { r = await pede('abrir', { esquema: A.ESQUEMA, abas: A.definicoes(), vigia: A.vigiadas(), vs: {}, link: url }, 90, novo); } catch (e) { return e.estranho ? 'Esse link não respondeu como a planilha do terminal. Confira se o acesso está como Qualquer pessoa.' : 'Não consegui falar com a planilha. Confira a internet e o link.'; }
    if (r.erro) return DIZ[r.erro] || r.msg || 'A planilha recusou.'; if (outra) { B.senha = ''; B.planilha = ''; } cfg = novo; await G.poe('cfg', 'planilha', cfg); B.ligado = true; B.motivo = ''; recebeTudo(r); B.pronto = true; mudou(); confere(); drena(); agenda(); return '';
  }
  async function abreNaPlanilha() {
    const vs = {}; for (const id in docs) vs[id] = docs[id].v; let r; try { r = await pede('abrir', { esquema: A.ESQUEMA, abas: A.definicoes(), vigia: A.vigiadas(), base, cv: cad.v, vs, link: cfg.url }, 90); } catch (e) { mal({ rede: 1, msg: e.estranho ? e.message : '' }); return false; }
    if (r.erro === 'codigo') { desliga('codigo'); return false; } if (r.erro) { mal(r); return false; } bem(); B.ligado = true; recebeTudo(r); if (!B.pronto) { B.pronto = true; mudou(); confere(); } return true;
  }
  async function abrir() {
    await G.abre(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); const veio = leConvite(); cfg = (await G.le('cfg', 'planilha')) || null; eu = (cfg && (await G.le('cfg', 'resp'))) || null; if (eu) B.resp = { id: eu.id, nome: eu.nome, fica: true }; aparelho = (await G.le('cfg', 'aparelho')) || 'T' + uid().slice(0, 3).toUpperCase(); /* começa com letra: "5H22" a planilha pode ler como hora */ G.poe('cfg', 'aparelho', aparelho); desvio = (await G.le('cfg', 'desvio')) || 0; base = (await G.le('cfg', 'base')) || 0;
    B.fila = (await G.todos('fila')).sort((a, b) => a.op.t - b.op.t); for (const x of B.fila) ultT[x.maq] = Math.max(ultT[x.maq] || 0, x.op.t); B.fotos = await G.todos('fotos'); completou = await G.le('cfg', 'completou'); for (const d of await G.todos('docs')) recebe(d.id, d); const c = await G.le('cfg', 'cad'); if (c) recebeCad(c);
    if (veio && !(cfg && cfg.url === veio.url && cfg.codigo === veio.codigo)) { const er = await ligar(veio.url, veio.codigo); if (!er) return mudou(); /* o QR trouxe o endereço, mas a planilha não respondeu: deixa tudo preenchido para tentar de novo com um toque */ B.convidado = { link: veio.url, cod: veio.codigo, erro: er }; if (!cfg) { B.ligado = false; return mudou(); } }
    if (!cfg) { site = (await doSite()) || ''; B.ligado = false; return mudou(); } if (c) { B.pronto = true; mudou(); drena(); }
    const t = setTimeout(() => { if (!B.pronto) { B.demora = true; emite(); } }, 9000); while (!(await abreNaPlanilha())) { if (B.ligado === false) break; if (!B.pronto) { B.demora = true; emite(); } await dorme(Math.min(30000, 1500 * 2 ** Math.min(falhas, 5))); } clearTimeout(t); drena(); agenda();
  }
  addEventListener('hashchange', async () => { const c = leConvite(); if (!c || (cfg && cfg.url === c.url && cfg.codigo === c.codigo)) return; const er = await ligar(c.url, c.codigo); if (er) recusa(null, er); });
  addEventListener('online', acorda); addEventListener('offline', () => mal({ rede: 1 })); document.addEventListener('visibilitychange', () => { if (!document.hidden) acorda(); });

  /* ---------- cadastros: gravam direto na planilha e esperam a resposta, porque precisam da senha ---------- */
  async function cadastra(tb, antes, v, tb2) {
    const depois = v && Object.assign({}, antes, v), nega = m => ({ data: null, error: { message: m } }), era = A.paraPlanilha(tb, antes || depois), vai = depois && A.paraPlanilha(tb2 || tb, depois); if (!era) return nega('Este cadastro não vai para a planilha.'); if (!B.senha) return nega('Entre no Admin de novo.');
    B.ocupado = true; emite(); let r; try { for (let k = 0; k < 4; k++) { r = await pede('cadastro', era.ajuste ? { senha: B.senha, ajuste: era.ajuste, valor: vai.valor } : { senha: B.senha, aba: era.aba, chave: era.chave, linha: vai ? vai.linha : null, tambem: (vai && vai.tambem) || undefined, novo: !antes && tb !== 'marcas' }); if (r.erro !== 'ocupado') break; await espera(1500); } } catch (e) { r = { erro: 'rede' }; } finally { B.ocupado = false; }
    if (r.erro === 'rede') { emite(); return nega('Sem internet. O cadastro só grava com a planilha respondendo.'); } if (r.erro) { if (r.erro === 'senha') B.senha = ''; emite(); return nega(DIZ[r.erro] || r.msg || 'A planilha recusou.'); } recebeCad(r.cad); mudou(); confere(); return { data: depois, error: null };
  }
  /* o comando que liga o banco do RH nesta planilha. Vem do script porque leva a chave junto, e a chave não pode ficar no GitHub */
  async function comandoRh() { let r; try { r = await pede('ligar_rh', { senha: B.senha, link: cfg.url }); } catch (e) { return { erro: 'Sem internet. O comando vem da planilha.' }; } if (r.erro) { if (r.erro === 'senha') B.senha = ''; return { erro: DIZ[r.erro] || r.msg || 'A planilha recusou.' }; } return r; }
  async function verFoto(id) { const f = B.fotos.find(x => x.id === id); if (f) return { url: 'data:image/jpeg;base64,' + f.dados }; try { const r = await pede('ver_foto', { aba: A.ABAS.parametros.nome, coluna: A.ABAS.parametros.foto, id }); return r.url ? r : { erro: r.erro === 'acao' ? DIZ.acao : 'Esta coleta está sem foto na planilha.' }; } catch (e) { return { erro: 'Sem internet. A foto está na planilha.' }; } }
  /* o app trocou de versão com o Admin aberto: a senha que valia um segundo atrás continua valendo, e a planilha confere de novo por trás */
  async function voltaAdmin(senha) { B.senha = senha; let r; try { r = await pede('entrar', { senha }); } catch (e) { return; } if (r.erro === 'senha') B.senha = ''; else if (!r.erro) B.planilha = r.planilha || ''; emite(); }
  async function entrarAdmin(senha) { let r; try { r = await pede('entrar', { senha }); } catch (e) { return 'Sem internet. A senha é conferida na planilha.'; } if (r.erro) return DIZ[r.erro] || r.msg || 'A planilha recusou.'; B.senha = senha; B.planilha = r.planilha || ''; emite(); return ''; }

  /* ---------- quem atende os chamados ----------
     Cada responsável entra com a senha dele. A planilha confere e devolve um passe, que fica só neste aparelho: a senha não é guardada em lugar nenhum daqui. Abrir o app no dia é o que diz
     à planilha que ele está por aí e até que horas pode ser avisado */
  function poeEu(v, fica) { eu = v; B.resp = v ? { id: v.id, nome: v.nome, fica: !!fica } : null; if (v && fica) G.poe('cfg', 'resp', v); else G.tira('cfg', 'resp'); emite(); }
  async function comResp(x, seg) { let r; try { r = await pede('resp', Object.assign({ app: B.endereco() }, x), seg || 30); } catch (e) { return { erro: 'rede' }; } if (r.erro === 'passe') poeEu(null); return r; }
  const comPasse = x => (eu ? comResp(Object.assign({ id: eu.id, passe: eu.passe }, x)) : Promise.resolve({ erro: 'passe' }));
  async function entrarResp(id, pin, fica, nomeAp) { const r = await comResp({ fazer: 'entrar', id, pin, aparelho: nomeAp }); if (r.ok) poeEu({ id, nome: (linhas('responsaveis').find(x => String(x.id) === id) || {}).nome || r.nome, passe: r.passe, chave: r.chave }, fica); return r; }
  /* sub: a inscrição deste celular no serviço de aviso, ou nada quando está desligado. A resposta traz a chave com que ele se inscreve */
  async function oiResp(sub, ate) { const r = await comPasse({ fazer: 'oi', sub: sub || undefined, ate }); if (r.ok && eu && r.chave && r.chave !== eu.chave) { eu.chave = r.chave; if (B.resp.fica) G.poe('cfg', 'resp', eu); } return r; }
  async function sairResp() { const p = comPasse({ fazer: 'sair' }); poeEu(null); await p; }
  const trocaSenha = (pin, novo) => comPasse({ fazer: 'trocar', pin, novo }), testaAviso = () => comPasse({ fazer: 'teste' }); B.chaveAviso = () => (eu ? eu.chave : '');
  /* só o Admin: lista, cria, troca e tira a senha de cada um */
  async function adminAcessos(x) { let r; try { r = await pede('acessos', Object.assign({ senha: B.senha }, x), 40); } catch (e) { return { erro: 'rede' }; } if (r.erro === 'senha') B.senha = ''; if (r.cad) { recebeCad(r.cad); mudou(); confere(); } return r; }

  /* ---------- histórico: vem da planilha só quando alguém abre o Admin ---------- */
  const novoHist = () => ({ l: new Map(), de: null, linha: 0, indo: false, erro: 0 }), hist = { historico_turnos: novoHist(), chamados: novoHist(), parametros: novoHist() }; let detalhes = {};
  function esqueceHistorico() { for (const k in hist) hist[k] = novoHist(); detalhes = {}; }
  /* devolve 'pronto', 'carregando' ou 'erro'. Se já tem o período e só faltam linhas novas, busca sem travar a tela */
  function precisa(tb, de) {
    const h = hist[tb], dn = de > 0 ? A.diaNum(de) : 0, tem = h.de != null && dn >= h.de; if (tem && h.linha >= regServidor) return 'pronto';
    if (!h.indo && B.ligado && !(h.erro && Date.now() - h.erro < 12000)) { h.indo = true; busca(tb, h, dn, tem).then(() => { h.erro = 0; if (tb === 'historico_turnos') completa(); }, () => { h.erro = Date.now(); setTimeout(emite, 12500); }).then(() => { h.indo = false; mudou(); }); }
    return tem ? 'pronto' : h.indo ? 'carregando' : 'erro';
  }
  async function busca(tb, h, dn, tem) {
    let linha = tem ? h.linha : 0; for (;;) { const r = await pede('historico', { senha: B.senha, tabela: tb, de: tem ? h.de : dn, linha: linha || undefined }, 90); if (r.erro) { if (r.erro === 'senha') B.senha = ''; throw new Error(r.erro); } for (const [id, , j] of r.regs) try { h.l.set(id, JSON.parse(j)); } catch (e) { /* linha mexida à mão: fica de fora */ } linha = Math.max(linha, r.linha); if (!r.mais) break; ger++; emite(); }
    h.linha = linha; h.de = tem ? h.de : dn;
  }
  /* linhas de antes da versão com desempenho e refugo: o Admin completa uma vez, quando abre o histórico */
  let completou = null; async function completa() {
    if (completou === base || B.script < 3) return; const era = completou, alvo = base, hs = [...hist.historico_turnos.l.values()]; completou = base;
    try { for (let i = 0; i < hs.length; i += 100) { const r = await pede('gravar', { base, docs: [], linhas: [A.completa(hs.slice(i, i + 100))] }, 90); if (!r.ok) throw new Error(r.erro); } if (alvo === base) G.poe('cfg', 'completou', base); } catch (e) { completou = era; }
  }
  /* corrigir quem fez, o turno ou a meta. O que é de hoje ainda está no estado da injetora e segue a regra de sempre; o de outro dia só existe na planilha */
  async function corrigeLinhas(h, ops) {
    const nega = m => ({ data: null, error: { message: m } }), id = idDe(h.maquina), e = id && visao(id); if (!B.senha) return nega('Entre no Admin de novo.'); const ps = ops.find(o => o.fn === 'passar_turno');
    if (ps) { ops = ops.filter(o => o !== ps); if (ondeInteiro(h.id)) return passaInjetora(h.id, ps.v.para, ops, { quem: 'admin', tx: ps.v.tx }); /* turno de outro dia: só a planilha tem, e a injetora é uma coluna como as outras */ ops = ops.concat({ fn: 'corrigir_turno', v: { turno: h.id, maquina: nomeDe(ps.v.para), tx: ps.v.tx } }); }
    if (e && ondeInteiro(h.id) === id) { /* confere todos antes de lançar o primeiro */ const c = clona(e); for (const o of ops) { const r = R.aplicar(c, { id: uid(), t: agora(), k: 'rpc', fn: o.fn, v: Object.assign({ id: uid() }, clona(o.v)) }); if (!r.ok) return nega(r.erro); } for (const o of ops) { const r = grava(id, { k: 'rpc', fn: o.fn, v: Object.assign({ id: uid(), quem: 'admin' }, o.v) }); if (r.error) return r; } return { data: h, error: null }; }
    if (B.script < 4) return nega('Turno de outro dia só muda com o script novo colado na planilha.'); B.ocupado = true; emite();
    try { await buscaDetalhes([h.id]); const w = hist.historico_turnos.l.get(h.id); if (!w) return nega('Este turno não está mais no app.'); const r = noAntigo(id || A.chaveDe(h.maquina), h.maquina, w, ops.map(o => ({ op: { id: uid(), t: agora(), k: 'rpc', fn: o.fn, v: Object.assign({ id: uid(), quem: 'admin' }, o.v) } }))); return r.ruins.length ? nega(r.ruins[0].erro) : { data: h, error: null }; } catch (x) { return nega(DIZ[x.message] || 'Sem internet. A correção só grava com a planilha respondendo.'); } finally { B.ocupado = false; mudou(); }
  }
  async function corrigeTurno(h, v) {
    const nega = m => ({ data: null, error: { message: m } }), id = idDe(h.maquina), e = id && visao(id); if (!B.senha) return nega('Entre no Admin de novo.');
    if (e && ondeInteiro(h.id) === id) return B.rpc('corrigir_turno', Object.assign({ maquina: h.maquina, turno: h.id }, v));
    B.ocupado = true; emite(); try {
      const r = await pede('detalhe', { senha: B.senha, id: h.id }); if (r.erro) return nega(DIZ[r.erro] || r.msg || 'A planilha recusou.'); const d = r.j ? JSON.parse(r.j) : null, n = R.corrige(clona(h), d ? R.filhos(d, h.id) : [], v); let g; for (let k = 0; k < 4; k++) { g = await pede('gravar', { base, docs: [], linhas: A.correcao(n, d, v) }, 90); if (g.erro !== 'ocupado') break; await espera(1500); } if (!g.ok) return nega(DIZ[g.erro] || g.msg || 'A planilha recusou.');
      hist.historico_turnos.l.set(n.id, n); if (d) detalhes[h.id] = { j: d, erro: false }; return { data: n, error: null };
    } catch (e) { return nega('Sem internet. A correção só grava com a planilha respondendo.'); } finally { B.ocupado = false; mudou(); }
  }
  function detalhe(id) { const d = detalhes[id]; if (d) return d.j ? 'pronto' : d.erro ? 'erro' : 'carregando'; const n = (detalhes[id] = { j: null, erro: false }); pede('detalhe', { senha: B.senha, id }).then(r => { n.j = r.j ? JSON.parse(r.j) : { apontamentos_hora: [], historico_caixas: [], manutencoes_maquina: [] }; }).catch(() => { n.erro = true; setTimeout(() => { if (detalhes[id] === n) delete detalhes[id]; }, 8000); }).then(mudou); return 'carregando'; }

  /* ---------- avisos: a tela é redesenhada quando algo muda ---------- */
  function emite() { if (avisado) return; avisado = true; queueMicrotask(() => { avisado = false; for (const f of ouvintes) f(); }); }
  function mudou() { ger++; emite(); }

  Object.assign(B, {
    abrir, ligar, agora, visao, maquinas, porPessoa, idDe, tabela: linhas, from: tb => new Consulta(tb), precisa, detalhe, corrigeTurno, corrigeLinhas, mexidas, desfaz, noutra: v => { const x = noutra(v); return x ? Object.assign({ tx: dizNoutra(v, x) }, x) : null; }, tempoDe, inteiro: ondeInteiro, conferir: () => conferePlanilha({ u: vistoU }), entrarAdmin, voltaAdmin, sairAdmin: () => { B.senha = ''; }, convite, tentar: acorda, velho, link: () => (cfg ? cfg.url : site), doSite, codigo: () => (cfg ? arrumaCodigo(cfg.codigo).replace(/^(.{4})(?=.)/, '$1-') : ''), endereco: () => location.origin + location.pathname, acessos: () => cad.d.acessos || [], entrarResp, sairResp, oiResp, trocaSenha, testaAviso, adminAcessos, diz: r => DIZ[r.erro] || r.msg || 'A planilha recusou.', aoAvisar: f => avisados.add(f), aparelho: () => aparelho, relogioErrado: () => Math.abs(desvio) > 5 * R.MIN, pelaMetade: () => cad.d.pela_metade || [], guardaFoto, verFoto, comandoRh, rhEm: () => cad.d.rh_em || '', novoId: uid, /* muda a cada dado novo: serve para não refazer conta grande à toa */ vez: () => ger,
    /* o que mexe na produção passa por aqui: uma regra só, conferida de novo sobre o que estiver na planilha */
    rpc: async (fn, v) => { const id = idDe(v.maquina); if (!id) return { data: null, error: { code: 'maquina', message: 'Máquina não encontrada.' } }; const dona = DONO[fn] && DONO[fn](v, visao(id)), z = dona && emOutra(id, dona); if (z) return { data: null, error: { code: 'outra', maq: z.m.id, message: dizEmOutra(z) } }; const y = fn === 'lancar_turno' ? noutra(v) : null; if (y) return { data: null, error: { code: 'outra', message: dizNoutra(v, y) } }; const cada = (linhas('config_impressao')[0] || {}).intervalo_apontamento_min, val = Object.assign({ id: uid(), apontamento_id: uid(), pausa_id: uid() }, cada > 0 && cada !== 60 ? { cada } : {}, v), r = grava(id, { k: 'rpc', fn, v: val }); return r.error ? r : { data: val, error: null }; },
    ouvir: f => ouvintes.add(f), aoConferir: f => conferiu.add(f), aoRecusar: f => recusas.add(f)
  });
  raiz.Banco = B;
})(window);

/* ===================== desenhos.js ===================== */
/* Desenhos do terminal: o anel do turno e o anel do dia.
   Cada turno tem a sua cor, em qualquer desenho: assim dá para ver de longe de quem é cada pedaço do dia. */
(function (raiz) {
  'use strict';
  const R = raiz.Regras, MIN = R.MIN;
  const pol = (cx, cy, r, g) => { const a = (g - 90) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  function arco(cx, cy, r, g1, g2) {
    if (g2 - g1 < 0.4) g2 = g1 + 0.4; if (g2 - g1 > 359.8) g2 = g1 + 359.8;
    const [a, b] = pol(cx, cy, r, g1), [c, d] = pol(cx, cy, r, g2); return `M${a.toFixed(1)} ${b.toFixed(1)}A${r} ${r} 0 ${g2 - g1 > 180 ? 1 : 0} 1 ${c.toFixed(1)} ${d.toFixed(1)}`;
  }
  const zona = p => (p == null ? 'calc' : p < 70 ? 'baixo' : p < 95 ? 'medio' : 'bom');
  const pctDe = a => { if (a.tipo === 'caixa' && !a.injetadas) return null; const m = (a.meta_hora || 0) * a.duracao_ms / R.HORA; return m > 0 ? a.injetadas * 100 / m : null; };
  /* todas as produções nesta injetora: abertas e já encerradas, na ordem em que começaram. Com 'dia', só as dos turnos daquele dia. O turno da noite acaba de manhã, mas é do dia em que
     entrou: por causa de dois minutos depois das 6h a noite inteira não conta de novo no dia seguinte. Quem está na máquina agora aparece sempre */
  function producoes(e, dia) {
    const abertas = e.producoes_ativas.map(s => ({ id: s.id, turno: s.turno_id, operador: s.operador, trechos: s.trechos.map(x => [x.i, x.f]), situacao: s.situacao, dia: R.diaDe(s) }));
    const fechadas = e.historico_turnos.map(h => ({ id: h.id, turno: h.turno_id, operador: h.operador, trechos: h.trechos || [], situacao: 'encerrada', dia: R.diaDoH(h) }));
    return fechadas.concat(abertas).filter(x => x.trechos.length && (dia == null || x.dia === dia || x.situacao === 'rodando')).sort((a, b) => a.trechos[0][0] - b.trechos[0][0]);
  }

  /* anel do turno de quem está na tela: cada hora apontada vira um gomo, colorido pelo desempenho dela */
  function anelTurno(e, s, t, min) {
    const C = 170, r = 132, dia = R.diaDe(s), tu = R.turnoPorId(s.turno_id), d0 = Math.min(dia + tu.entra * MIN, s.trechos[0].i), d1 = Math.max(dia + tu.sai * MIN, t), g = x => 8 + (Math.min(d1, Math.max(d0, x)) - d0) / (d1 - d0) * 344;
    let v = `<path class="an-fundo" d="${arco(C, C, r, 8, 352)}"/>`;
    for (const p of tu.refeicoes) v += `<path class="an-prev" d="${arco(C, C, r, g(dia + p.de * MIN), g(dia + p.ate * MIN))}"/>`;
    const hh = R.casas(e, s.id, s.trechos, min || 60); for (const a of hh.feitas) if (a.duracao_ms > 0) v += `<path class="an-gomo z-${zona(pctDe(a))}" d="${arco(C, C, r, g(R.ms(a.desde_em)) + 0.9, g(R.ms(a.registrado_em)) - 0.9)}"/>`;
    /* manutenção: listrada, no lugar em que aconteceu */
    for (const m of e.manutencoes_maquina) for (const x of s.trechos) { const i = Math.max(x.i, R.ms(m.iniciado_em)), f = Math.min(x.f || t, m.finalizado_em ? R.ms(m.finalizado_em) : t); if (f > i) v += `<path class="an-conserto-f" d="${arco(C, C, r, g(i), g(f))}"/><path class="an-conserto" d="${arco(C, C, r, g(i), g(f))}"/>`; }
    /* pausa: um risco âmbar por cima da hora, porque ela continua valendo na conta */
    for (const [i, f] of R.paradasDe(e, s, t)) if (f - i >= MIN) v += `<path class="an-parada" d="${arco(C, C, r, g(i), g(f))}"/>`;
    /* café: o mesmo risco azul do almoço, porque a meta também para */
    for (const [i, f] of R.cafesDe(e, s, t)) if (f - i >= MIN) v += `<path class="an-pausa" d="${arco(C, C, r, g(i), g(f))}"/>`;
    for (let i = 1; i < s.trechos.length; i++) v += `<path class="an-pausa" d="${arco(C, C, r, g(s.trechos[i - 1].f), g(s.trechos[i].i))}"/>`;
    if (s.situacao === 'pausada') v += `<path class="an-pausa viva" d="${arco(C, C, r, g(R.ms(s.pausada_em)), g(t))}"/>`;
    else v += `<path class="an-agora" d="${arco(C, C, r, g(hh.base) + 0.6, g(t))}"/>`;
    for (const p of producoes(e)) if (p.id !== s.id) for (const [i, f] of p.trechos) if ((f || t) > d0 && i < d1) v += `<path class="an-par t${p.turno}" d="${arco(C, C, r - 24, g(i), g(f || t))}"/>`;
    const passo = Math.max(1, Math.ceil((d1 - d0) / 3600000 / 15)); for (let h = Math.ceil((d0 - dia) / 3600000 / passo) * passo; h * 3600000 <= d1 - dia; h += passo) { const [x, y] = pol(C, C, r + 25, g(dia + h * 3600000)); v += `<text class="an-hora" x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}">${h % 24}</text>`; }
    const [px, py] = pol(C, C, r, g(t)); v += `<circle class="an-ponto" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="9"/>`;
    return `<svg class="anel" viewBox="0 0 340 340" aria-hidden="true"><defs><pattern id="listra" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="an-listra" width="4.5" height="9"/></pattern></defs>${v}</svg>`;
  }
  /* medidor do resultado de cada apontamento */
  function medidor(p) {
    const C = 100, r = 80, g = v => -90 + Math.min(150, Math.max(0, v)) / 150 * 180, faixa = (a, b, z) => `<path class="md-faixa z-${z}" d="${arco(C, C, r, g(a) + 1, g(b) - 1)}"/>`, [x, y] = pol(C, C, r - 22, g(p));
    return `<svg class="medidor" viewBox="0 0 200 118" aria-hidden="true">${faixa(0, 70, 'baixo')}${faixa(70, 95, 'medio')}${faixa(95, 150, 'bom')}<line class="md-ponteiro" x1="100" y1="100" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/><circle class="md-eixo" cx="100" cy="100" r="7"/></svg>`;
  }
  raiz.Desenhos = { anelTurno, medidor, zona, pctDe, producoes };
})(window);

/* ===================== qrcode.js ===================== */
var qrcode=function(){var t=function(t,r){var e=t,n=g[r],o=null,i=0,a=null,u=[],f={},c=function(t,r){o=function(t){for(var r=new Array(t),e=0;e<t;e+=1){r[e]=new Array(t);for(var n=0;n<t;n+=1)r[e][n]=null}return r}(i=4*e+17),l(0,0),l(i-7,0),l(0,i-7),s(),h(),d(t,r),e>=7&&v(t),null==a&&(a=p(e,n,u)),w(a,r)},l=function(t,r){for(var e=-1;e<=7;e+=1)if(!(t+e<=-1||i<=t+e))for(var n=-1;n<=7;n+=1)r+n<=-1||i<=r+n||(o[t+e][r+n]=0<=e&&e<=6&&(0==n||6==n)||0<=n&&n<=6&&(0==e||6==e)||2<=e&&e<=4&&2<=n&&n<=4)},h=function(){for(var t=8;t<i-8;t+=1)null==o[t][6]&&(o[t][6]=t%2==0);for(var r=8;r<i-8;r+=1)null==o[6][r]&&(o[6][r]=r%2==0)},s=function(){for(var t=B.getPatternPosition(e),r=0;r<t.length;r+=1)for(var n=0;n<t.length;n+=1){var i=t[r],a=t[n];if(null==o[i][a])for(var u=-2;u<=2;u+=1)for(var f=-2;f<=2;f+=1)o[i+u][a+f]=-2==u||2==u||-2==f||2==f||0==u&&0==f}},v=function(t){for(var r=B.getBCHTypeNumber(e),n=0;n<18;n+=1){var a=!t&&1==(r>>n&1);o[Math.floor(n/3)][n%3+i-8-3]=a}for(n=0;n<18;n+=1){a=!t&&1==(r>>n&1);o[n%3+i-8-3][Math.floor(n/3)]=a}},d=function(t,r){for(var e=n<<3|r,a=B.getBCHTypeInfo(e),u=0;u<15;u+=1){var f=!t&&1==(a>>u&1);u<6?o[u][8]=f:u<8?o[u+1][8]=f:o[i-15+u][8]=f}for(u=0;u<15;u+=1){f=!t&&1==(a>>u&1);u<8?o[8][i-u-1]=f:u<9?o[8][15-u-1+1]=f:o[8][15-u-1]=f}o[i-8][8]=!t},w=function(t,r){for(var e=-1,n=i-1,a=7,u=0,f=B.getMaskFunction(r),c=i-1;c>0;c-=2)for(6==c&&(c-=1);;){for(var g=0;g<2;g+=1)if(null==o[n][c-g]){var l=!1;u<t.length&&(l=1==(t[u]>>>a&1)),f(n,c-g)&&(l=!l),o[n][c-g]=l,-1==(a-=1)&&(u+=1,a=7)}if((n+=e)<0||i<=n){n-=e,e=-e;break}}},p=function(t,r,e){for(var n=A.getRSBlocks(t,r),o=b(),i=0;i<e.length;i+=1){var a=e[i];o.put(a.getMode(),4),o.put(a.getLength(),B.getLengthInBits(a.getMode(),t)),a.write(o)}var u=0;for(i=0;i<n.length;i+=1)u+=n[i].dataCount;if(o.getLengthInBits()>8*u)throw"code length overflow. ("+o.getLengthInBits()+">"+8*u+")";for(o.getLengthInBits()+4<=8*u&&o.put(0,4);o.getLengthInBits()%8!=0;)o.putBit(!1);for(;!(o.getLengthInBits()>=8*u||(o.put(236,8),o.getLengthInBits()>=8*u));)o.put(17,8);return function(t,r){for(var e=0,n=0,o=0,i=new Array(r.length),a=new Array(r.length),u=0;u<r.length;u+=1){var f=r[u].dataCount,c=r[u].totalCount-f;n=Math.max(n,f),o=Math.max(o,c),i[u]=new Array(f);for(var g=0;g<i[u].length;g+=1)i[u][g]=255&t.getBuffer()[g+e];e+=f;var l=B.getErrorCorrectPolynomial(c),h=k(i[u],l.getLength()-1).mod(l);for(a[u]=new Array(l.getLength()-1),g=0;g<a[u].length;g+=1){var s=g+h.getLength()-a[u].length;a[u][g]=s>=0?h.getAt(s):0}}var v=0;for(g=0;g<r.length;g+=1)v+=r[g].totalCount;var d=new Array(v),w=0;for(g=0;g<n;g+=1)for(u=0;u<r.length;u+=1)g<i[u].length&&(d[w]=i[u][g],w+=1);for(g=0;g<o;g+=1)for(u=0;u<r.length;u+=1)g<a[u].length&&(d[w]=a[u][g],w+=1);return d}(o,n)};f.addData=function(t,r){var e=null;switch(r=r||"Byte"){case"Numeric":e=M(t);break;case"Alphanumeric":e=x(t);break;case"Byte":e=m(t);break;case"Kanji":e=L(t);break;default:throw"mode:"+r}u.push(e),a=null},f.isDark=function(t,r){if(t<0||i<=t||r<0||i<=r)throw t+","+r;return o[t][r]},f.getModuleCount=function(){return i},f.make=function(){if(e<1){for(var t=1;t<40;t++){for(var r=A.getRSBlocks(t,n),o=b(),i=0;i<u.length;i++){var a=u[i];o.put(a.getMode(),4),o.put(a.getLength(),B.getLengthInBits(a.getMode(),t)),a.write(o)}var g=0;for(i=0;i<r.length;i++)g+=r[i].dataCount;if(o.getLengthInBits()<=8*g)break}e=t}c(!1,function(){for(var t=0,r=0,e=0;e<8;e+=1){c(!0,e);var n=B.getLostPoint(f);(0==e||t>n)&&(t=n,r=e)}return r}())},f.createTableTag=function(t,r){t=t||2;var e="";e+='<table style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: "+(r=void 0===r?4*t:r)+"px;",e+='">',e+="<tbody>";for(var n=0;n<f.getModuleCount();n+=1){e+="<tr>";for(var o=0;o<f.getModuleCount();o+=1)e+='<td style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: 0px;",e+=" width: "+t+"px;",e+=" height: "+t+"px;",e+=" background-color: ",e+=f.isDark(n,o)?"#000000":"#ffffff",e+=";",e+='"/>';e+="</tr>"}return e+="</tbody>",e+="</table>"},f.createSvgTag=function(t,r,e,n){var o={};"object"==typeof arguments[0]&&(t=(o=arguments[0]).cellSize,r=o.margin,e=o.alt,n=o.title),t=t||2,r=void 0===r?4*t:r,(e="string"==typeof e?{text:e}:e||{}).text=e.text||null,e.id=e.text?e.id||"qrcode-description":null,(n="string"==typeof n?{text:n}:n||{}).text=n.text||null,n.id=n.text?n.id||"qrcode-title":null;var i,a,u,c,g=f.getModuleCount()*t+2*r,l="";for(c="l"+t+",0 0,"+t+" -"+t+",0 0,-"+t+"z ",l+='<svg version="1.1" xmlns="http://www.w3.org/2000/svg"',l+=o.scalable?"":' width="'+g+'px" height="'+g+'px"',l+=' viewBox="0 0 '+g+" "+g+'" ',l+=' preserveAspectRatio="xMinYMin meet"',l+=n.text||e.text?' role="img" aria-labelledby="'+y([n.id,e.id].join(" ").trim())+'"':"",l+=">",l+=n.text?'<title id="'+y(n.id)+'">'+y(n.text)+"</title>":"",l+=e.text?'<description id="'+y(e.id)+'">'+y(e.text)+"</description>":"",l+='<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>',l+='<path d="',a=0;a<f.getModuleCount();a+=1)for(u=a*t+r,i=0;i<f.getModuleCount();i+=1)f.isDark(a,i)&&(l+="M"+(i*t+r)+","+u+c);return l+='" stroke="transparent" fill="black"/>',l+="</svg>"},f.createDataURL=function(t,r){t=t||2,r=void 0===r?4*t:r;var e=f.getModuleCount()*t+2*r,n=r,o=e-r;return I(e,e,function(r,e){if(n<=r&&r<o&&n<=e&&e<o){var i=Math.floor((r-n)/t),a=Math.floor((e-n)/t);return f.isDark(a,i)?0:1}return 1})},f.createImgTag=function(t,r,e){t=t||2,r=void 0===r?4*t:r;var n=f.getModuleCount()*t+2*r,o="";return o+="<img",o+=' src="',o+=f.createDataURL(t,r),o+='"',o+=' width="',o+=n,o+='"',o+=' height="',o+=n,o+='"',e&&(o+=' alt="',o+=y(e),o+='"'),o+="/>"};var y=function(t){for(var r="",e=0;e<t.length;e+=1){var n=t.charAt(e);switch(n){case"<":r+="&lt;";break;case">":r+="&gt;";break;case"&":r+="&amp;";break;case'"':r+="&quot;";break;default:r+=n}}return r};return f.createASCII=function(t,r){if((t=t||1)<2)return function(t){t=void 0===t?2:t;var r,e,n,o,i,a=1*f.getModuleCount()+2*t,u=t,c=a-t,g={"██":"█","█ ":"▀"," █":"▄","  ":" "},l={"██":"▀","█ ":"▀"," █":" ","  ":" "},h="";for(r=0;r<a;r+=2){for(n=Math.floor((r-u)/1),o=Math.floor((r+1-u)/1),e=0;e<a;e+=1)i="█",u<=e&&e<c&&u<=r&&r<c&&f.isDark(n,Math.floor((e-u)/1))&&(i=" "),u<=e&&e<c&&u<=r+1&&r+1<c&&f.isDark(o,Math.floor((e-u)/1))?i+=" ":i+="█",h+=t<1&&r+1>=c?l[i]:g[i];h+="\n"}return a%2&&t>0?h.substring(0,h.length-a-1)+Array(a+1).join("▀"):h.substring(0,h.length-1)}(r);t-=1,r=void 0===r?2*t:r;var e,n,o,i,a=f.getModuleCount()*t+2*r,u=r,c=a-r,g=Array(t+1).join("██"),l=Array(t+1).join("  "),h="",s="";for(e=0;e<a;e+=1){for(o=Math.floor((e-u)/t),s="",n=0;n<a;n+=1)i=1,u<=n&&n<c&&u<=e&&e<c&&f.isDark(o,Math.floor((n-u)/t))&&(i=0),s+=i?g:l;for(o=0;o<t;o+=1)h+=s+"\n"}return h.substring(0,h.length-1)},f.renderTo2dContext=function(t,r){r=r||2;for(var e=f.getModuleCount(),n=0;n<e;n++)for(var o=0;o<e;o++)t.fillStyle=f.isDark(n,o)?"black":"white",t.fillRect(n*r,o*r,r,r)},f};t.stringToBytes=(t.stringToBytesFuncs={default:function(t){for(var r=[],e=0;e<t.length;e+=1){var n=t.charCodeAt(e);r.push(255&n)}return r}}).default,t.createStringToBytes=function(t,r){var e=function(){for(var e=S(t),n=function(){var t=e.read();if(-1==t)throw"eof";return t},o=0,i={};;){var a=e.read();if(-1==a)break;var u=n(),f=n()<<8|n();i[String.fromCharCode(a<<8|u)]=f,o+=1}if(o!=r)throw o+" != "+r;return i}(),n="?".charCodeAt(0);return function(t){for(var r=[],o=0;o<t.length;o+=1){var i=t.charCodeAt(o);if(i<128)r.push(i);else{var a=e[t.charAt(o)];"number"==typeof a?(255&a)==a?r.push(a):(r.push(a>>>8),r.push(255&a)):r.push(n)}}return r}};var r,e,n,o,i,a=1,u=2,f=4,c=8,g={L:1,M:0,Q:3,H:2},l=0,h=1,s=2,v=3,d=4,w=5,p=6,y=7,B=(r=[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]],e=1335,n=7973,i=function(t){for(var r=0;0!=t;)r+=1,t>>>=1;return r},(o={}).getBCHTypeInfo=function(t){for(var r=t<<10;i(r)-i(e)>=0;)r^=e<<i(r)-i(e);return 21522^(t<<10|r)},o.getBCHTypeNumber=function(t){for(var r=t<<12;i(r)-i(n)>=0;)r^=n<<i(r)-i(n);return t<<12|r},o.getPatternPosition=function(t){return r[t-1]},o.getMaskFunction=function(t){switch(t){case l:return function(t,r){return(t+r)%2==0};case h:return function(t,r){return t%2==0};case s:return function(t,r){return r%3==0};case v:return function(t,r){return(t+r)%3==0};case d:return function(t,r){return(Math.floor(t/2)+Math.floor(r/3))%2==0};case w:return function(t,r){return t*r%2+t*r%3==0};case p:return function(t,r){return(t*r%2+t*r%3)%2==0};case y:return function(t,r){return(t*r%3+(t+r)%2)%2==0};default:throw"bad maskPattern:"+t}},o.getErrorCorrectPolynomial=function(t){for(var r=k([1],0),e=0;e<t;e+=1)r=r.multiply(k([1,C.gexp(e)],0));return r},o.getLengthInBits=function(t,r){if(1<=r&&r<10)switch(t){case a:return 10;case u:return 9;case f:case c:return 8;default:throw"mode:"+t}else if(r<27)switch(t){case a:return 12;case u:return 11;case f:return 16;case c:return 10;default:throw"mode:"+t}else{if(!(r<41))throw"type:"+r;switch(t){case a:return 14;case u:return 13;case f:return 16;case c:return 12;default:throw"mode:"+t}}},o.getLostPoint=function(t){for(var r=t.getModuleCount(),e=0,n=0;n<r;n+=1)for(var o=0;o<r;o+=1){for(var i=0,a=t.isDark(n,o),u=-1;u<=1;u+=1)if(!(n+u<0||r<=n+u))for(var f=-1;f<=1;f+=1)o+f<0||r<=o+f||0==u&&0==f||a==t.isDark(n+u,o+f)&&(i+=1);i>5&&(e+=3+i-5)}for(n=0;n<r-1;n+=1)for(o=0;o<r-1;o+=1){var c=0;t.isDark(n,o)&&(c+=1),t.isDark(n+1,o)&&(c+=1),t.isDark(n,o+1)&&(c+=1),t.isDark(n+1,o+1)&&(c+=1),0!=c&&4!=c||(e+=3)}for(n=0;n<r;n+=1)for(o=0;o<r-6;o+=1)t.isDark(n,o)&&!t.isDark(n,o+1)&&t.isDark(n,o+2)&&t.isDark(n,o+3)&&t.isDark(n,o+4)&&!t.isDark(n,o+5)&&t.isDark(n,o+6)&&(e+=40);for(o=0;o<r;o+=1)for(n=0;n<r-6;n+=1)t.isDark(n,o)&&!t.isDark(n+1,o)&&t.isDark(n+2,o)&&t.isDark(n+3,o)&&t.isDark(n+4,o)&&!t.isDark(n+5,o)&&t.isDark(n+6,o)&&(e+=40);var g=0;for(o=0;o<r;o+=1)for(n=0;n<r;n+=1)t.isDark(n,o)&&(g+=1);return e+=Math.abs(100*g/r/r-50)/5*10},o),C=function(){for(var t=new Array(256),r=new Array(256),e=0;e<8;e+=1)t[e]=1<<e;for(e=8;e<256;e+=1)t[e]=t[e-4]^t[e-5]^t[e-6]^t[e-8];for(e=0;e<255;e+=1)r[t[e]]=e;var n={glog:function(t){if(t<1)throw"glog("+t+")";return r[t]},gexp:function(r){for(;r<0;)r+=255;for(;r>=256;)r-=255;return t[r]}};return n}();function k(t,r){if(void 0===t.length)throw t.length+"/"+r;var e=function(){for(var e=0;e<t.length&&0==t[e];)e+=1;for(var n=new Array(t.length-e+r),o=0;o<t.length-e;o+=1)n[o]=t[o+e];return n}(),n={getAt:function(t){return e[t]},getLength:function(){return e.length},multiply:function(t){for(var r=new Array(n.getLength()+t.getLength()-1),e=0;e<n.getLength();e+=1)for(var o=0;o<t.getLength();o+=1)r[e+o]^=C.gexp(C.glog(n.getAt(e))+C.glog(t.getAt(o)));return k(r,0)},mod:function(t){if(n.getLength()-t.getLength()<0)return n;for(var r=C.glog(n.getAt(0))-C.glog(t.getAt(0)),e=new Array(n.getLength()),o=0;o<n.getLength();o+=1)e[o]=n.getAt(o);for(o=0;o<t.getLength();o+=1)e[o]^=C.gexp(C.glog(t.getAt(o))+r);return k(e,0).mod(t)}};return n}var A=function(){var t=[[1,26,19],[1,26,16],[1,26,13],[1,26,9],[1,44,34],[1,44,28],[1,44,22],[1,44,16],[1,70,55],[1,70,44],[2,35,17],[2,35,13],[1,100,80],[2,50,32],[2,50,24],[4,25,9],[1,134,108],[2,67,43],[2,33,15,2,34,16],[2,33,11,2,34,12],[2,86,68],[4,43,27],[4,43,19],[4,43,15],[2,98,78],[4,49,31],[2,32,14,4,33,15],[4,39,13,1,40,14],[2,121,97],[2,60,38,2,61,39],[4,40,18,2,41,19],[4,40,14,2,41,15],[2,146,116],[3,58,36,2,59,37],[4,36,16,4,37,17],[4,36,12,4,37,13],[2,86,68,2,87,69],[4,69,43,1,70,44],[6,43,19,2,44,20],[6,43,15,2,44,16],[4,101,81],[1,80,50,4,81,51],[4,50,22,4,51,23],[3,36,12,8,37,13],[2,116,92,2,117,93],[6,58,36,2,59,37],[4,46,20,6,47,21],[7,42,14,4,43,15],[4,133,107],[8,59,37,1,60,38],[8,44,20,4,45,21],[12,33,11,4,34,12],[3,145,115,1,146,116],[4,64,40,5,65,41],[11,36,16,5,37,17],[11,36,12,5,37,13],[5,109,87,1,110,88],[5,65,41,5,66,42],[5,54,24,7,55,25],[11,36,12,7,37,13],[5,122,98,1,123,99],[7,73,45,3,74,46],[15,43,19,2,44,20],[3,45,15,13,46,16],[1,135,107,5,136,108],[10,74,46,1,75,47],[1,50,22,15,51,23],[2,42,14,17,43,15],[5,150,120,1,151,121],[9,69,43,4,70,44],[17,50,22,1,51,23],[2,42,14,19,43,15],[3,141,113,4,142,114],[3,70,44,11,71,45],[17,47,21,4,48,22],[9,39,13,16,40,14],[3,135,107,5,136,108],[3,67,41,13,68,42],[15,54,24,5,55,25],[15,43,15,10,44,16],[4,144,116,4,145,117],[17,68,42],[17,50,22,6,51,23],[19,46,16,6,47,17],[2,139,111,7,140,112],[17,74,46],[7,54,24,16,55,25],[34,37,13],[4,151,121,5,152,122],[4,75,47,14,76,48],[11,54,24,14,55,25],[16,45,15,14,46,16],[6,147,117,4,148,118],[6,73,45,14,74,46],[11,54,24,16,55,25],[30,46,16,2,47,17],[8,132,106,4,133,107],[8,75,47,13,76,48],[7,54,24,22,55,25],[22,45,15,13,46,16],[10,142,114,2,143,115],[19,74,46,4,75,47],[28,50,22,6,51,23],[33,46,16,4,47,17],[8,152,122,4,153,123],[22,73,45,3,74,46],[8,53,23,26,54,24],[12,45,15,28,46,16],[3,147,117,10,148,118],[3,73,45,23,74,46],[4,54,24,31,55,25],[11,45,15,31,46,16],[7,146,116,7,147,117],[21,73,45,7,74,46],[1,53,23,37,54,24],[19,45,15,26,46,16],[5,145,115,10,146,116],[19,75,47,10,76,48],[15,54,24,25,55,25],[23,45,15,25,46,16],[13,145,115,3,146,116],[2,74,46,29,75,47],[42,54,24,1,55,25],[23,45,15,28,46,16],[17,145,115],[10,74,46,23,75,47],[10,54,24,35,55,25],[19,45,15,35,46,16],[17,145,115,1,146,116],[14,74,46,21,75,47],[29,54,24,19,55,25],[11,45,15,46,46,16],[13,145,115,6,146,116],[14,74,46,23,75,47],[44,54,24,7,55,25],[59,46,16,1,47,17],[12,151,121,7,152,122],[12,75,47,26,76,48],[39,54,24,14,55,25],[22,45,15,41,46,16],[6,151,121,14,152,122],[6,75,47,34,76,48],[46,54,24,10,55,25],[2,45,15,64,46,16],[17,152,122,4,153,123],[29,74,46,14,75,47],[49,54,24,10,55,25],[24,45,15,46,46,16],[4,152,122,18,153,123],[13,74,46,32,75,47],[48,54,24,14,55,25],[42,45,15,32,46,16],[20,147,117,4,148,118],[40,75,47,7,76,48],[43,54,24,22,55,25],[10,45,15,67,46,16],[19,148,118,6,149,119],[18,75,47,31,76,48],[34,54,24,34,55,25],[20,45,15,61,46,16]],r=function(t,r){var e={};return e.totalCount=t,e.dataCount=r,e},e={};return e.getRSBlocks=function(e,n){var o=function(r,e){switch(e){case g.L:return t[4*(r-1)+0];case g.M:return t[4*(r-1)+1];case g.Q:return t[4*(r-1)+2];case g.H:return t[4*(r-1)+3];default:return}}(e,n);if(void 0===o)throw"bad rs block @ typeNumber:"+e+"/errorCorrectionLevel:"+n;for(var i=o.length/3,a=[],u=0;u<i;u+=1)for(var f=o[3*u+0],c=o[3*u+1],l=o[3*u+2],h=0;h<f;h+=1)a.push(r(c,l));return a},e}(),b=function(){var t=[],r=0,e={getBuffer:function(){return t},getAt:function(r){var e=Math.floor(r/8);return 1==(t[e]>>>7-r%8&1)},put:function(t,r){for(var n=0;n<r;n+=1)e.putBit(1==(t>>>r-n-1&1))},getLengthInBits:function(){return r},putBit:function(e){var n=Math.floor(r/8);t.length<=n&&t.push(0),e&&(t[n]|=128>>>r%8),r+=1}};return e},M=function(t){var r=a,e=t,n={getMode:function(){return r},getLength:function(t){return e.length},write:function(t){for(var r=e,n=0;n+2<r.length;)t.put(o(r.substring(n,n+3)),10),n+=3;n<r.length&&(r.length-n==1?t.put(o(r.substring(n,n+1)),4):r.length-n==2&&t.put(o(r.substring(n,n+2)),7))}},o=function(t){for(var r=0,e=0;e<t.length;e+=1)r=10*r+i(t.charAt(e));return r},i=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-"0".charCodeAt(0);throw"illegal char :"+t};return n},x=function(t){var r=u,e=t,n={getMode:function(){return r},getLength:function(t){return e.length},write:function(t){for(var r=e,n=0;n+1<r.length;)t.put(45*o(r.charAt(n))+o(r.charAt(n+1)),11),n+=2;n<r.length&&t.put(o(r.charAt(n)),6)}},o=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-"0".charCodeAt(0);if("A"<=t&&t<="Z")return t.charCodeAt(0)-"A".charCodeAt(0)+10;switch(t){case" ":return 36;case"$":return 37;case"%":return 38;case"*":return 39;case"+":return 40;case"-":return 41;case".":return 42;case"/":return 43;case":":return 44;default:throw"illegal char :"+t}};return n},m=function(r){var e=f,n=t.stringToBytes(r),o={getMode:function(){return e},getLength:function(t){return n.length},write:function(t){for(var r=0;r<n.length;r+=1)t.put(n[r],8)}};return o},L=function(r){var e=c,n=t.stringToBytesFuncs.SJIS;if(!n)throw"sjis not supported.";!function(){var t=n("友");if(2!=t.length||38726!=(t[0]<<8|t[1]))throw"sjis not supported."}();var o=n(r),i={getMode:function(){return e},getLength:function(t){return~~(o.length/2)},write:function(t){for(var r=o,e=0;e+1<r.length;){var n=(255&r[e])<<8|255&r[e+1];if(33088<=n&&n<=40956)n-=33088;else{if(!(57408<=n&&n<=60351))throw"illegal char at "+(e+1)+"/"+n;n-=49472}n=192*(n>>>8&255)+(255&n),t.put(n,13),e+=2}if(e<r.length)throw"illegal char at "+(e+1)}};return i},D=function(){var t=[],r={writeByte:function(r){t.push(255&r)},writeShort:function(t){r.writeByte(t),r.writeByte(t>>>8)},writeBytes:function(t,e,n){e=e||0,n=n||t.length;for(var o=0;o<n;o+=1)r.writeByte(t[o+e])},writeString:function(t){for(var e=0;e<t.length;e+=1)r.writeByte(t.charCodeAt(e))},toByteArray:function(){return t},toString:function(){var r="";r+="[";for(var e=0;e<t.length;e+=1)e>0&&(r+=","),r+=t[e];return r+="]"}};return r},S=function(t){var r=t,e=0,n=0,o=0,i={read:function(){for(;o<8;){if(e>=r.length){if(0==o)return-1;throw"unexpected end of file./"+o}var t=r.charAt(e);if(e+=1,"="==t)return o=0,-1;t.match(/^\s$/)||(n=n<<6|a(t.charCodeAt(0)),o+=6)}var i=n>>>o-8&255;return o-=8,i}},a=function(t){if(65<=t&&t<=90)return t-65;if(97<=t&&t<=122)return t-97+26;if(48<=t&&t<=57)return t-48+52;if(43==t)return 62;if(47==t)return 63;throw"c:"+t};return i},I=function(t,r,e){for(var n=function(t,r){var e=t,n=r,o=new Array(t*r),i={setPixel:function(t,r,n){o[r*e+t]=n},write:function(t){t.writeString("GIF87a"),t.writeShort(e),t.writeShort(n),t.writeByte(128),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(255),t.writeByte(255),t.writeByte(255),t.writeString(","),t.writeShort(0),t.writeShort(0),t.writeShort(e),t.writeShort(n),t.writeByte(0);var r=a(2);t.writeByte(2);for(var o=0;r.length-o>255;)t.writeByte(255),t.writeBytes(r,o,255),o+=255;t.writeByte(r.length-o),t.writeBytes(r,o,r.length-o),t.writeByte(0),t.writeString(";")}},a=function(t){for(var r=1<<t,e=1+(1<<t),n=t+1,i=u(),a=0;a<r;a+=1)i.add(String.fromCharCode(a));i.add(String.fromCharCode(r)),i.add(String.fromCharCode(e));var f,c,g,l=D(),h=(f=l,c=0,g=0,{write:function(t,r){if(t>>>r!=0)throw"length over";for(;c+r>=8;)f.writeByte(255&(t<<c|g)),r-=8-c,t>>>=8-c,g=0,c=0;g|=t<<c,c+=r},flush:function(){c>0&&f.writeByte(g)}});h.write(r,n);var s=0,v=String.fromCharCode(o[s]);for(s+=1;s<o.length;){var d=String.fromCharCode(o[s]);s+=1,i.contains(v+d)?v+=d:(h.write(i.indexOf(v),n),i.size()<4095&&(i.size()==1<<n&&(n+=1),i.add(v+d)),v=d)}return h.write(i.indexOf(v),n),h.write(e,n),h.flush(),l.toByteArray()},u=function(){var t={},r=0,e={add:function(n){if(e.contains(n))throw"dup key:"+n;t[n]=r,r+=1},size:function(){return r},indexOf:function(r){return t[r]},contains:function(r){return void 0!==t[r]}};return e};return i}(t,r),o=0;o<r;o+=1)for(var i=0;i<t;i+=1)n.setPixel(i,o,e(i,o));var a=D();n.write(a);for(var u=function(){var t=0,r=0,e=0,n="",o={},i=function(t){n+=String.fromCharCode(a(63&t))},a=function(t){if(t<0);else{if(t<26)return 65+t;if(t<52)return t-26+97;if(t<62)return t-52+48;if(62==t)return 43;if(63==t)return 47}throw"n:"+t};return o.writeByte=function(n){for(t=t<<8|255&n,r+=8,e+=1;r>=6;)i(t>>>r-6),r-=6},o.flush=function(){if(r>0&&(i(t<<6-r),t=0,r=0),e%3!=0)for(var o=3-e%3,a=0;a<o;a+=1)n+="="},o.toString=function(){return n},o}(),f=a.toByteArray(),c=0;c<f.length;c+=1)u.writeByte(f[c]);return u.flush(),"data:image/gif;base64,"+u};return t}();qrcode.stringToBytesFuncs["UTF-8"]=function(t){return function(t){for(var r=[],e=0;e<t.length;e++){var n=t.charCodeAt(e);n<128?r.push(n):n<2048?r.push(192|n>>6,128|63&n):n<55296||n>=57344?r.push(224|n>>12,128|n>>6&63,128|63&n):(e++,n=65536+((1023&n)<<10|1023&t.charCodeAt(e)),r.push(240|n>>18,128|n>>12&63,128|n>>6&63,128|63&n))}return r}(t)},function(t){"function"==typeof define&&define.amd?define([],t):"object"==typeof exports&&(module.exports=t())}(function(){return qrcode});

/* ===================== atualiza.js ===================== */
/* Versão do app e atualização. O app inteiro fica guardado no aparelho, então ele abre sem internet. De 2 em 2 minutos pergunta ao GitHub se mudou:
   se mudou, baixa por trás, confere arquivo por arquivo e só então a versão nova está pronta. A troca é sozinha, sem botão: quem escolhe o momento é a tela.js,
   que sabe se alguém está digitando. Antes de recarregar fica anotado onde a pessoa estava, e o app abre de novo no mesmo lugar. */
(function (raiz) {
  'use strict';
  const MIN = 60000, ouvintes = new Set(), avisa = () => { for (const f of ouvintes) f(); }, V = { atual: '2026-12-30 11:00' }; let nova = false, vem = '', desde = 0, falha = '', reg = null, pedido = null, aplicando = null, virou = false, ruins = 0, depois = 0;
  addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); pedido = ev; avisa(); }); addEventListener('appinstalled', () => { pedido = null; avisa(); });
  const pergunta = (w, q) => new Promise(ok => { const c = new MessageChannel(), t = setTimeout(() => ok(null), 1500); c.port1.onmessage = ev => { clearTimeout(t); ok(ev.data); }; try { w.postMessage(q, [c.port2]); } catch (e) { clearTimeout(t); ok(null); } });
  /* w é a versão que está esperando. Sem w: outra janela deste aparelho já trocou, e esta só precisa recarregar */
  async function achou(w) {
    const v = w ? (await pergunta(w, { versao: 1 })) || '' : 'já'; if (v === V.atual) { if (nova && vem !== 'já') { nova = false; avisa(); } return false; }
    if (!nova || vem !== v) { vem = v; desde = Date.now(); } nova = true; falha = ''; ruins = depois = 0; avisa(); return true;
  }
  /* não veio inteira: tenta de novo cada vez mais espaçado, para não gastar a internet do celular baixando a mesma coisa */
  const ruim = () => { ruins++; depois = Date.now() + Math.min(30, 2 ** ruins) * MIN; };
  function olha(w) { if (!w) return; const v = () => { if (w.state === 'installed' && navigator.serviceWorker.controller) achou(w); else if (w.state === 'redundant' && !w._foi) ruim(); if (w.state === 'installed') w._foi = true; }; w.addEventListener('statechange', v); v(); }
  async function liga() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.addEventListener('message', ev => { if (ev.data && ev.data.falha) { falha = ev.data.falha; avisa(); } });
    const tinha = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (aplicando) vira(); else if (tinha) achou(); });
    try { reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); } catch (e) { return; }
    if (reg.waiting) achou(reg.waiting); olha(reg.installing); reg.addEventListener('updatefound', () => olha(reg.installing));
    setInterval(V.confere, 2 * MIN); addEventListener('online', V.confere); document.addEventListener('visibilitychange', () => { if (!document.hidden) V.confere(); });
  }
  /* ---------- a troca ----------
     Onde a pessoa estava vai no sessionStorage, que é só desta janela, e é lido uma vez. A senha do Admin não é gravada: passa pela memória do sw.js, por meio minuto, e sai uma vez só */
  const VOLTA = 'vb-term-volta', TROCAS = 'vb-term-trocas', conta = () => { try { const x = JSON.parse(localStorage.getItem(TROCAS) || 'null'); return x && x.de === V.atual ? x : { de: V.atual, n: 0, t: 0 }; } catch (e) { return { de: V.atual, n: 9, t: 0 }; } };
  function vira() {
    if (virou) return; virou = true; const o = aplicando || {}, k = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
    try { sessionStorage.setItem(VOLTA, JSON.stringify({ t: Date.now(), k: o.segredo ? k : '', v: o.volta || null })); } catch (e) { /* sem onde anotar, abre no começo */ }
    const c = navigator.serviceWorker && navigator.serviceWorker.controller; if (o.segredo && c) c.postMessage({ guarda: k, v: o.segredo }); location.reload();
  }
  let volta = null; try { volta = JSON.parse(sessionStorage.getItem(VOLTA) || 'null'); sessionStorage.removeItem(VOLTA); if (volta && !(Date.now() - volta.t < MIN)) volta = null; } catch (e) { volta = null; }
  Object.assign(V, {
    nova: () => nova, falha: () => falha, ouvir: f => ouvintes.add(f), desde: () => desde, aplicando: () => !!aplicando,
    /* versão mais velha que a daqui pode ser só o GitHub atrasado: espera para ver se é de propósito */
    velha: () => nova && vem !== 'já' && vem < V.atual,
    /* trocou, recarregou e continuou na mesma: na terceira vez para de insistir e a tela mostra o botão */
    tentou: () => conta(), anota: () => { const x = conta(); x.n++; x.t = Date.now(); try { localStorage.setItem(TROCAS, JSON.stringify(x)); } catch (e) { /* sem onde contar, conta() já diz que é para parar */ } },
    async aplica(o) { if (aplicando) return; aplicando = o || {}; if (!nova) await V.procura(); if (reg && reg.waiting) { reg.waiting.postMessage('assume'); setTimeout(vira, 4000); } else vira(); },
    confere: () => { if (!reg || navigator.onLine === false || Date.now() < depois) return; reg.update().catch(() => {}); },
    async procura() {
      if (!reg) return 'erro'; falha = ''; const r0 = ruins; try { await reg.update(); } catch (e) { return falha ? 'falha' : 'erro'; }
      for (let k = 0; k < 240; k++) { if (reg.waiting && (await achou(reg.waiting))) return 'nova'; if (nova) return 'nova'; if (falha) return 'falha'; if (ruins > r0) return 'erro'; if (!reg.installing) return 'igual'; await new Promise(r => setTimeout(r, 250)); } return 'baixando';
    },
    volta: () => { const v = volta && volta.v; if (volta) volta.v = null; return v; },
    async segredo() { const k = volta && volta.k, c = navigator.serviceWorker && navigator.serviceWorker.controller; if (!k || !c) return null; volta.k = ''; return pergunta(c, { pega: k }); },
    instalavel: () => !!pedido, async instala() { if (!pedido) return; const p = pedido; pedido = null; p.prompt(); try { await p.userChoice; } catch (e) { /* a pessoa fechou */ } }
  });
  raiz.Versao = V; liga();
})(window);

/* ===================== tela.js ===================== */
/* Terminal de Produção · telas do operador e máquinas ao vivo.
   A tela segue a injetora, não a pessoa: quem está rodando fica no centro e quem saiu para o almoço fica na aba ao lado,
   com a produção dela parada e separada. */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, X = window.Desenhos, V = window.Versao, MIN = R.MIN;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const int = n => Math.round(n || 0).toLocaleString('pt-BR'), dec = (n, c) => R.arred(n, c == null ? 1 : c).toLocaleString('pt-BR'), p2 = n => String(n).padStart(2, '0'), kg = R.fmtKg, hm = R.hm;
  const hms = m => { const s = Math.max(0, Math.floor(m / 1000)); return `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`; };
  const dur = m => { const n = Math.max(1, Math.round(m / MIN)); return n < 60 ? `${n} min` : `${Math.floor(n / 60)}h${p2(n % 60)}`; };
  const hmin = m => `${p2(Math.floor(m / 60) % 24)}:${p2(m % 60)}`, primeiro = n => String(n || '').split(' ')[0], iniciais = n => { const p = String(n || '?').trim().split(/\s+/); return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); };
  /* hora com o dia, quando não é de hoje: turno esquecido na sexta não pode aparecer na segunda só como 21:39 */
  const hmd = t => { const a = B.agora(); if (R.meiaNoite(t) === R.meiaNoite(a) || Math.abs(a - t) < 12 * 3600000) return hm(t); const d = new Date(t); return `${hm(t)} de ${a - t < 6 * 86400000 ? d.toLocaleDateString('pt-BR', { weekday: 'long' }).split('-')[0] : `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`}`; };
  const plural = (n, um, varios) => `${int(n)} ${n === 1 ? um : varios}`;

  const T = {
    trocaPessoa: '<circle cx="8.8" cy="7.4" r="3.7"/><path d="M2.2 20.4c.2-4.2 2.9-6.9 6.6-6.9 1.1 0 2.1.2 3 .7"/><path d="M13.8 16h7.6l-2.4-2.5"/><path d="M21.4 19.6h-7.6l2.4 2.5"/>',
    balanca: '<rect x="3.5" y="9.5" width="17" height="11" rx="2.5"/><path d="M7 5.5h10M12 5.5v4"/><path d="M8.5 16a3.6 3.6 0 017 0M12 15.6l1.4-1.7"/>',
    casa: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/>', volta: '<path d="M15 18l-6-6 6-6"/>', troca: '<path d="M4 8h13l-3.5-3.5"/><path d="M20 16H7l3.5 3.5"/>', pausa: '<path d="M9 5v14M15 5v14"/>', roda: '<path d="M8 5.5v13l10-6.5z"/>', caixa: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
    sino: '<path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 01-3.4 0"/>', chave: '<path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94z"/>', fim: '<path d="M12 3v9"/><path d="M18.4 6.6a9 9 0 11-12.8 0"/>', gota: '<path d="M12 3s6 6.4 6 11a6 6 0 01-12 0c0-4.6 6-11 6-11z"/>',
    lapis: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>', certo: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', alerta: '<path d="M12 4L2.5 20h19z"/><path d="M12 10v4.5"/><path d="M12 17.3v.1"/>', relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>', pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>', ausente: '<circle cx="10" cy="8" r="4"/><path d="M2.5 20.5c.3-4.2 3.3-7.2 7.5-7.2 1.2 0 2.3.2 3.2.7"/><path d="M16 15.5l5.5 5.5M21.5 15.5L16 21"/>', cadeado: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>', pulso: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    xicara: '<path d="M5 9h11.5v5a4.5 4.5 0 01-4.5 4.5H9.5A4.5 4.5 0 015 14z"/><path d="M16.5 10.5h1a2.4 2.4 0 010 4.8h-1.2"/><path d="M8.7 3.2v2.6M12.8 3.2v2.6"/>',
    ajuda: '<circle cx="12" cy="12" r="9.2"/><path d="M9.2 9.3a2.8 2.8 0 015.5.7c0 1.9-2.7 2.2-2.7 4"/><path d="M12 17.1v.1"/>', mais: '<path d="M12 5v14M5 12h14"/>', fecha: '<path d="M6 6l12 12M18 6L6 18"/>', lupa: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', seta: '<path d="M9 6l6 6-6 6"/>', apaga: '<path d="M21 5H9l-6 7 6 7h12z"/><path d="M17 9.5l-5 5M12 9.5l5 5"/>', prato: '<path d="M7 3v7a3 3 0 006 0V3M10 13v8M10 3v5"/><path d="M18 3c-1.7 1.5-2.5 4-2.5 7H18v11"/>', desliga: '<path d="M12 3v7"/><path d="M6.3 6.3a9 9 0 1011.4 0"/>',
    nuvem: '<path d="M7 18.5h10.2a4 4 0 00.6-7.95A6 6 0 006.4 9.6 4.5 4.5 0 007 18.5z"/><path d="M4 4l16 16"/>', novo: '<path d="M20 12a8 8 0 11-2.5-5.8L20 8.5"/><path d="M20 3.5v5h-5"/>', elo: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1.2-1.2"/>'
  };
  const ic = (n, c) => `<svg class="ic ${c || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${T[n]}</svg>`;
  const logo = c => `<svg class="logo ${c || ''}" viewBox="0 0 898.8 102.1" role="img" aria-label="Vitalbor"><use href="#vb-logo"/></svg>`;
  const letra = id => { const t = R.turnoPorId(id); return `<i class="letra t${id}">${t ? t.letra : '?'}</i>`; };
  const turnoDe = s => R.turnoPorId(s.turno_id), nomeCurto = n => { const p = String(n || '').split(' '); return p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : p[0]; };

  /* o que o fluxo.js põe nestas telas: desfazer, trocas, e lançar o que faltou */
  const nada = () => '', FL = { emDuas: () => null, chip: nada, semQuerer: nada, encerrou: nada, jaEstava: nada, jaFalta: nada, jaVai: () => ({}), errei: nada, erreiCaixa: nada, depois: nada, saiuAs: nada, foraDoTurno: () => [], passouDoTurno: () => false, extra: nada, extraFalta: nada, extraVai: () => ({ hora_extra: 'nao', hora_extra_detalhe: '' }), segue: () => false, outra: () => false, volta: () => false, lanca: () => {}, voltou: () => {}, trocar: nada, abas: nada, tec: {} }, LANCA = ['turno', 'operador', 'op', 'lancar'];
  /* ---------- estado da tela ---------- */
  const U = { tela: 'inicial', turno: null, operador: null, busca: '', ordem: null, c: null, maq: null, enc: null, m: null, tec: null, filtro: null, veioDe: 'modo', lg: { link: '', cod: '', erro: '', indo: false } };
  const memo = { le: k => { try { return localStorage.getItem('vb-term-tela:' + k); } catch (e) { return null; } }, grava: (k, v) => { try { v == null ? localStorage.removeItem('vb-term-tela:' + k) : localStorage.setItem('vb-term-tela:' + k, v); } catch (e) { /* segue sem lembrar */ } } };
  /* no computador (tela larga e mouse) o app veste o visual do Sistema de RH; no tablet e no celular, o do terminal */
  const PC = matchMedia('(min-width:1024px) and (hover:hover) and (pointer:fine)'), pc = () => PC.matches, vestePc = () => document.documentElement.toggleAttribute('data-pc', PC.matches); vestePc();
  /* computador, mesmo com a janela estreita: tem mouse e não tem tela de toque */ const MOUSE = matchMedia('(hover:hover) and (pointer:fine)'), mesa = () => pc() || (MOUSE.matches && !navigator.maxTouchPoints);
  PC.addEventListener('change', () => { vestePc(); if (B.pronto) desenha(true); });
  const INTERVALO = () => (B.tabela('config_impressao')[0] || {}).intervalo_apontamento_min || 60;
  const ordem = num => B.tabela('ordens_producao').find(o => o.op === num), 
    /* quem pode produzir: os operadores e os encarregados, que cobrem a injetora quando precisa. Os operadores vêm primeiro nas listas */
    operadores = () => { const l = B.tabela('operadores'), ja = new Set(l.map(o => o.id)); return l.concat(B.tabela('responsaveis').filter(r => !ja.has(r.id)).map(r => Object.assign({}, r, { enc: true }))); }, naOrdem = (a, b) => !!a.enc - !!b.enc || a.nome.localeCompare(b.nome);

  /* ---------- leitura de uma injetora ---------- */
  const ROTULO = { bom: 'Produzindo bem', medio: 'Produção média', baixo: 'Produção baixa', calc: 'Começou agora', almoco: 'Em almoço', pausa: 'Operador ausente', aguardando: 'Chamou o responsável', manutencao: 'Em manutenção', parada: 'Sem operador' };
  const ICONE = { bom: 'certo', medio: 'alerta', baixo: 'alerta', calc: 'relogio', almoco: 'prato', pausa: 'ausente', aguardando: 'sino', manutencao: 'chave', parada: 'desliga' };
  function le(id) {
    const e = B.visao(id), t = B.agora(), s = R.rodando(e), pausadas = R.pausadas(e), chamados = e.chamados.filter(c => c.status === 'pendente'), conserto = e.manutencoes_maquina.find(m => !m.finalizado_em) || null;
    const q = { id, nome: e.maquina, e, t, s, pausadas, chamado: chamados[chamados.length - 1] || null, conserto, parada: conserto ? null : R.paradaAberta(e, s), tot: null, pct: null, desde: null };
    /* sem ninguém produzindo, a tela é de quem parou por último, e não de quem começou por último */ const quem = s || pausadas.slice().sort((a, b) => R.ms(a.pausada_em) - R.ms(b.pausada_em)).pop(); if (quem) { q.tot = R.totais(e, quem.id); q.pct = q.tot.esperado > 0 ? Math.round(q.tot.injetadas * 100 / q.tot.esperado) : null; } q.quem = quem || null;
    if (conserto || e.situacao_manual === 'manutencao') { q.st = 'manutencao'; q.desde = conserto ? R.ms(conserto.iniciado_em) : null; }
    else if (!s && pausadas.length && pausadas.every(p => faltaEncerrar(p, t))) { q.st = 'parada'; q.desde = Math.max(...pausadas.map(p => R.ms(p.pausada_em))); q.rotulo = 'Falta encerrar o turno'; return q; }
    else if (!s && pausadas.length) { q.st = 'almoco'; q.desde = Math.max(...pausadas.map(p => R.ms(p.pausada_em))); }
    else if (!s) q.st = 'parada';
    /* café é refeição, como o almoço: a meta está parada. Pausa é a máquina que parou com a meta correndo */
    else if (q.parada) { q.cafe = R.ehCafe(q.parada); q.st = q.cafe ? 'almoco' : 'pausa'; q.desde = R.ms(q.parada.iniciado_em); }
    else if (q.chamado) { q.st = 'aguardando'; q.desde = R.ms(q.chamado.criado_em); }
    else { q.st = X.zona(q.pct); q.desde = s.trechos[s.trechos.length - 1].i; }
    q.rotulo = q.cafe ? 'No café' : q.st === 'almoco' ? 'Em ' + nomeRef(quem) : q.st === 'calc' && !(s.meta_hora > 0) ? 'Produzindo, sem meta' : q.st === 'calc' && t - q.desde > 70 * MIN ? 'Sem contagem ainda' : ROTULO[q.st]; return q;
  }
  /* ---------- refeição ----------
     É a pausa em que a pessoa sai da injetora. Está feita quando ela voltou a produzir depois. O nome é o que o Admin deu: almoço, refeição, janta */
  const minutoDe = (s, t) => Math.floor((t - R.diaDe(s)) / MIN), fez = (s, p) => s.trechos.some((x, i) => i && minutoDe(s, x.i) >= p.de - 30), proxRefeicao = (s, m) => turnoDe(s).refeicoes.find(p => m < p.ate && !fez(s, p)) || null;
  /* a refeição de quem está parado, ou a próxima de quem está produzindo. Depois da última, continua sendo ela */
  const refeicaoDe = (s, t) => { const l = turnoDe(s).refeicoes; if (!t && s.situacao === 'pausada' && s.para === 'café') return cafeDe(s); return proxRefeicao(s, minutoDe(s, t || R.ms(s.pausada_em) || B.agora())) || l[l.length - 1] || null; }, /* longe do horário da refeição, quem saiu da injetora sem dizer para onde só está fora */ nomeRef = (s, t) => { const fora = !t && s.situacao === 'pausada'; if (fora && s.para) return s.para; const p = refeicaoDe(s, t); if (!p) return 'pausa'; const m = fora ? minutoDe(s, R.ms(s.pausada_em)) : p.de; return m < p.de - 75 || m > p.ate + 75 ? 'pausa' : p.nome.toLowerCase(); };
  /* o café mais perto da hora em que a pessoa parou, ou quinze minutos dali para a frente */
  const cafeDe = s => { const m = minutoDe(s, R.ms(s.pausada_em)), p = turnoDe(s).cafes.find(x => m >= x.de - 20 && m < x.ate); return { nome: 'Café', de: p ? Math.min(p.de, m) : m, ate: p ? p.ate : m + 15 }; };
  /* até que horas ia o café que está aberto: o tempo que o Admin deu para ele, contado da hora em que a pessoa saiu. Passou disso, ou ela demorou, ou esqueceu de dizer que voltou */
  const cafeAte = q => { const i = R.ms(q.parada.iniciado_em), m = minutoDe(q.s, i), c = turnoDe(q.s).cafes.slice().sort((a, b) => Math.abs(a.de - m) - Math.abs(b.de - m))[0]; return i + (c ? Math.max(5, c.ate - c.de) : 15) * MIN; }, cafeTarde = q => q.cafe && q.t - cafeAte(q) >= 5 * MIN;
  /* vai parar agora: é café ou é a refeição? O que estiver mais perto no horário do turno vem marcado */
  const qualParada = (s, t) => { const m = minutoDe(s, t), longe = p => Math.max(p.de - m, m - p.ate, 0), r = proxRefeicao(s, m), c = turnoDe(s).cafes.slice().sort((a, b) => longe(a) - longe(b))[0]; return r && (!c || longe(r) <= longe(c)) ? r.nome.toLowerCase() : c || !r ? 'café' : r.nome.toLowerCase(); }, refDe = s => ((turnoDe(s).refeicoes[0] || {}).nome || 'Almoço').toLowerCase();
  const fem = n => /(ção|são|dade|gem|a)$/i.test(String(n).trim().split(/\s+/)[0]), oA = (n, masc, femi) => `${fem(n) ? femi : masc} ${n.toLowerCase()}`;
  /* quem parou e não volta mais: o turno acabou, ou já fez a refeição e está na última hora. Só falta encerrar */
  const passou = (s, t) => Math.round((t - R.fimDoTurno(s)) / MIN), jaComeu = s => turnoDe(s).refeicoes.every(p => fez(s, p));
  /* passou do horário e parou de apontar: foi embora sem encerrar. Quem segue apontando depois do fim do turno está trabalhando */
  const largou = (s, t, e, folga) => passou(s, t) >= (folga || 15) && t - R.contaDesde(e, s) >= (INTERVALO() + 15) * MIN;
  const faltaEncerrar = (s, t) => s.situacao === 'pausada' && (passou(s, t) >= 0 || (passou(s, t) >= -45 && jaComeu(s)));
  const abertasDe = opId => B.maquinas().flatMap(m => { const e = B.visao(m.id); return e.producoes_ativas.filter(s => s.operador_id === opId).map(s => ({ maq: m.id, nome: m.nome, s, livre: !R.rodando(e) })); });
  const outraNaMaquina = (e, s) => e.producoes_ativas.filter(p => p.id !== s.id);
  /* ---------- em que injetora a peça está ----------
     O molde fica na máquina: é a peça de quem está nela ou, com ela vazia, a do último turno encerrado. Se a peça está em mais de uma, vem na frente a última injetora deste tablet, depois a que tem gente */
  const pecaDaVez = id => { const e = B.visao(id); return e.producoes_ativas.map(s => ({ peca: s.peca, op: s.op, t: s.trechos[s.trechos.length - 1].f || Infinity, viva: 1 })).concat(e.historico_turnos.map(h => ({ peca: h.peca, op: h.op, t: R.ms(h.finalizado_em), viva: 0 }))).sort((a, b) => a.t - b.t).pop() || null; };
  const moldes = () => B.maquinas().map(m => ({ id: m.id, nome: m.nome, u: pecaDaVez(m.id) })).filter(x => x.u), mesma = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  /* a injetora deste tablet: a que ele está mostrando, ou a última que mostrou */ const daqui = () => memo.le('maq') || memo.le('casa');
  /* o aparelho só mostra sozinho a produção que é dele: a que alguém começou ou continuou aqui. 'minhas' guarda quais são. Quem está na mesma injetora por outro aparelho não aparece.
     No computador, abrir a de alguém é visita, e não fica guardada */
  const minhas = () => { try { return JSON.parse(memo.le('minhas') || '[]'); } catch (e) { return []; } }, adota = l => memo.grava('minhas', JSON.stringify([...new Set(l.concat(minhas()))].slice(0, 20)));
  const dono = () => { const m = memo.le('maq'), q = m && B.maquinas().some(x => x.id === m) ? le(m).quem : null; return q && minhas().includes(q.id) ? m : null; };
  const ondeEsta = (o, l) => { const meu = daqui(); return (l || moldes()).filter(x => mesma(x.u.peca, o.peca)).sort((a, b) => (b.id === meu) - (a.id === meu) || b.u.viva - a.u.viva || (b.u.op === o.op) - (a.u.op === o.op) || b.u.t - a.u.t); }, dizOnde = l => (l.length > 2 ? `em ${l.length} injetoras` : l.map(x => `na\u00a0${esc(x.nome)}`).join(' e '));

  /* ---------- horários: saem dos turnos do Admin ---------- */
  function turnosDeAgora(t) { const m = Math.floor((t - R.meiaNoite(t)) / MIN); return R.TURNOS.filter(x => (m >= x.entra && m < x.sai) || (m + 1440 >= x.entra && m + 1440 < x.sai)); }
  function turnoSugerido(t, menos) { const l = turnosDeAgora(t).filter(x => x.id !== menos); return (l[l.length - 1] || R.TURNOS.find(x => x.id !== menos) || R.TURNOS[0]).id; }
  /* tem outro turno trabalhando na hora desta refeição, e que ainda não parou para a dele? É ele quem cobre */
  const temQuemCubra = (tu, r) => R.TURNOS.some(x => x.id !== tu.id && [-1440, 0, 1440].some(k => x.entra + k <= r.de && x.sai + k >= r.ate && !x.refeicoes.some(p => p.de + k < r.ate)));
  function aviso(q) {
    const s = q.s; if (!s) return null; const duas = FL.emDuas(q); if (duas) return duas; if (q.cafe) return cafeTarde(q) ? { tom: 'forte', txt: `O café ia até as ${hm(cafeAte(q))}. Já voltou?` } : { tom: 'leve', txt: `Café até as ${hm(cafeAte(q))}.` }; const tu = turnoDe(s), m = minutoDe(s, q.t), fim = R.fimDoTurno(s), r = proxRefeicao(s, m), pend = q.pausadas.find(p => faltaEncerrar(p, q.t)), das = p => `das ${hmin(p.de)} às ${hmin(p.ate)}`;
    /* quem está em pausa nesta injetora e a hora em que volta */
    const volta = q.pausadas.filter(p => !faltaEncerrar(p, q.t)).map(p => { const x = refeicaoDe(p); return x && { p, x, t: R.diaDe(p) + x.ate * MIN }; }).filter(Boolean);
    /* o turno acabou e a pessoa continua: a tela não fala de hora extra. Quem diz se foi é ela, ao encerrar */
    const rende = m < tu.sai && !r && volta.find(v => R.fimDoTurno(v.p) > fim && q.t >= v.t - 5 * MIN && fim - v.t <= 60 * MIN);
    if (rende) return { tom: 'forte', txt: `${primeiro(rende.p.operador)} volta ${oA(rende.x.nome, 'do', 'da')} às ${hm(rende.t)}. Encerre a sua até ${hmin(tu.sai)}.`, bt: 'Encerrar turno', ac: 'encerrar' };
    const v = r && m >= r.de - 10 && volta.find(x => q.t >= x.t); if (v) return { tom: 'forte', txt: `${primeiro(v.p.operador)} já voltou ${oA(v.x.nome, 'do', 'da')}. ${v.x.nome === r.nome ? (fem(r.nome) ? 'A sua' : 'O seu') : oA(r.nome, 'Seu', 'Sua')} é ${das(r)}: passe a máquina.`, bt: `Parar para ${oA(r.nome, 'o', 'a')}`, ac: 'trocar', para: v.p.id };
    if (r && m >= r.de - 5) return temQuemCubra(tu, r) ? { tom: 'forte', txt: `${oA(r.nome, 'Seu', 'Sua')} é ${das(r)}. Passe a máquina para outra pessoa.`, ac: 'trocar' } : { tom: 'forte', txt: `${oA(r.nome, 'Seu', 'Sua')} é ${das(r)}.`, bt: `Parar para ${oA(r.nome, 'o', 'a')}`, ac: 'pausar' };
    if (pend) return { tom: 'forte cobra', txt: `Falta encerrar o turno de ${primeiro(pend.operador)}, que parou às ${hmd(R.ms(pend.pausada_em))}.`, bt: 'Encerrar', ac: 'falta-enc', id: pend.id };
    /* só para quem marca o café a meta para */ const cafe = tu.cafes.find(p => m >= p.de && m < p.ate); if (cafe && !R.cafeMarcado(q.e, s.id, q.t)) return { tom: 'leve', txt: `${cafe.nome} até ${hmin(cafe.ate)}. Para a meta parar, toque em Café / ${refDe(s).replace(/^./, c => c.toUpperCase())}.` };
    if (r && r.de - m <= 90) return { tom: 'leve', txt: `${oA(r.nome, 'Seu', 'Sua')} é ${das(r)}.` };
    return { tom: 'leve', txt: `${tu.nome} até ${hmin(tu.sai)}.` };
  }

  /* ---------- telas ---------- */
  const cab = (tit, sobre, volta, extra) => `<header class="cab"><button class="volta" data-ac="${volta || 'voltar'}" aria-label="Voltar">${ic('volta')}</button><div class="cab-tx">${sobre ? `<span class="passo">${sobre}</span>` : ''}<h1>${tit}</h1></div>${extra || ''}</header>`;
  const pausasTx = l => l.map(p => `${esc(p.nome)} das ${hmin(p.de)} às ${hmin(p.ate)}`).join(', ');
  /* a produção que está aberta neste aparelho: aparece no começo e na escolha de como entrar, para voltar a ela num toque */
  const retoma = t => {
    const meu = dono(), q = meu ? le(meu) : null; if (!q || !q.quem) return ''; const deve = venceu(q) || cafeTarde(q), diz = !q.s ? (faltaEncerrar(q.quem, t) ? 'falta encerrar o turno' : `em ${esc(nomeRef(q.quem))}`) : q.conserto ? 'em manutenção' : q.cafe ? (deve ? 'já voltou do café?' : 'no café') : !deve ? (q.parada ? 'ausente' : 'produzindo') : passou(q.s, t) > 10 ? 'falta encerrar o turno' : 'falta apontar a hora';
    return `<button class="retoma t${q.quem.turno_id}${deve ? ' deve' : ''}" data-ac="abre-maq" data-id="${q.id}">${letra(q.quem.turno_id)}<span><b>${esc(q.nome)}</b>${esc(q.quem.operador)}, <em>${diz}</em></span>${ic('seta')}</button>`;
  };
  const TELAS = {
    inicial() {
      const t = B.agora(), d = new Date(t), dia = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }), tn = turnosDeAgora(t);
      return `<section class="tela inicial"><div class="ini-centro"><div class="arte" aria-hidden="true"><i></i><i></i><i></i></div>${logo('grande')}<h1>Terminal de Produção</h1><button class="bt primario enorme" data-ac="iniciar">Iniciar</button>${V.instalavel() ? `<button class="bt instalar" data-ac="instalar">${ic('baixar')}Instalar neste aparelho</button>` : ''}</div>${retoma(t) || FL.encerrou()}
      <footer class="ini-pe"><span>${esc(dia)}, <b data-v="hora">${hm(t)}</b></span><span class="ini-turnos">${tn.map(x => `${letra(x.id)} ${x.nome} até ${hmin(x.sai)}`).join('<em></em>')}</span></footer></section>`;
    },
    /* a porta de entrada: cada um com a sua figura. O operador na frente e grande, com as duas coisas que ele também faz por aqui; embaixo, os outros três */
    modo() {
      const t = B.agora(), h = new Date(t).getHours(), qs = B.maquinas().map(m => le(m.id)), ch = qs.filter(q => q.chamado).length, fe = esquecidos().length, fig = n => `<i class="fig f-${n}" aria-hidden="true"></i>`, de = ch ? plural(ch, 'chamado aberto', 'chamados abertos') : fe ? plural(fe, 'turno sem encerrar', 'turnos sem encerrar') : 'Nenhum chamado';
      return `<section class="tela porta"><header class="pt-cab"><button class="volta" data-ac="inicio" aria-label="Voltar">${ic('volta')}</button><div><h1>${h < 5 || h >= 18 ? 'Boa noite!' : h < 12 ? 'Bom dia!' : 'Boa tarde!'}</h1><p>Como você quer entrar?</p></div><b data-v="hora">${hm(t)}</b></header>${retoma(t)}<div class="pt">
        <button class="pt-op" data-ac="modo-operador"><span class="pt-tx"><b>Operador</b><span>Apontar a produção na injetora</span><em>Começar${ic('seta')}</em></span>${fig('capacete')}</button>
        <div class="pt-mais"><button data-ac="lancar">${ic('lapis')}<span>Lançar produção que faltou</span></button><button data-ac="etiquetas">${ic('impressora')}<span>Reimprimir etiqueta</span></button></div>
        <div class="pt-g"><button data-ac="modo-aovivo">${fig('painel')}<b>Máquinas ao vivo</b><span>${qs.filter(q => q.s).length} de ${qs.length} em uso</span></button><button class="${ch ? 'chama' : fe ? 'deve' : ''}" data-ac="modo-resp">${fig('chave')}<b>Responsável</b><span>${de}</span></button><button data-ac="modo-admin">${fig('cadeado')}<b>Admin</b><span>Com senha</span></button></div></div></section>`;
    },
    turno() {
      const ag = turnosDeAgora(B.agora()).map(x => x.id);
      return `<section class="tela">${U.lanca ? cab('Foi em qual turno?', 'Lançar produção, passo 1 de 4') : cab('Qual é o seu turno?', 'Passo 1 de 3')}<div class="turnos" data-n="${R.TURNOS.length}">${R.TURNOS.map(t => `<button class="turno t${t.id}${ag.includes(t.id) ? ' agora' : ''}" data-ac="turno" data-id="${t.id}"><i class="tu-letra">${t.letra}</i><span class="tu-tx"><b>${t.horario}</b><span>${pausasTx(t.refeicoes) || 'Sem parada para refeição'}</span><span>${pausasTx(t.cafes) || 'Sem café'}, ${t.carga} por semana</span></span>${ag.includes(t.id) ? '<em>agora</em>' : ''}</button>`).join('')}</div></section>`;
    },
    operador() {
      const t = R.turnoPorId(U.turno);
      return `<section class="tela">${U.lanca ? cab('Quem fez?', `Lançar produção, passo 2 de 4, ${t.nome}`) : cab('Quem vai operar?', `Passo 2 de 3, ${t.nome}`)}<div class="lista" data-rola="op">${operadores().filter(o => o.turno_id === U.turno).sort(naOrdem).map(o => itemOperador(o, 'operador')).join('') || semCadastro(`Nenhum operador do ${t.nome} no cadastro.`, 'Operadores', 'Equipe')}</div></section>`;
    },
    op() {
      const mo = moldes(), f = U.busca.trim().toLowerCase(), l = B.tabela('ordens_producao').filter(o => (o.status === 'aberta' || (U.lanca && f)) && (!f || o.op.toLowerCase().includes(f) || o.peca.toLowerCase().includes(f))).sort((a, b) => (b.status === 'aberta') - (a.status === 'aberta') || a.op.localeCompare(b.op));
      return `<section class="tela">${cab('Qual ordem de produção?', `${U.lanca ? 'Lançar produção, passo 3 de 4' : 'Passo 3 de 3'}, ${esc(U.operador.nome)}`)}<label class="busca">${ic('lupa')}<input id="busca-op" type="search" placeholder="Número da OP ou peça" autocomplete="off" value="${esc(U.busca)}"></label><div class="lista" data-rola="ops">${l.map(o => { const na = ondeEsta(o, mo); return `<button class="item" data-ac="op" data-id="${esc(o.op)}"><span class="op-num">${esc(o.op)}</span><span class="it-tx"><b>${esc(o.peca)}</b><span>${esc(o.materia_prima)}, ${o.cavidades} cavidades${na.length ? `, <em class="onde">${dizOnde(na)}</em>` : ''}</span></span><span class="it-fim"><b>${int(Math.max(0, o.qtd_restante))}</b><span>faltam</span></span>${ic('seta')}</button>`; }).join('') || (f ? '<p class="vazio">Nenhuma OP aberta com esse número.</p>' : semCadastro('Nenhuma ordem de produção aberta.', 'Ordens', 'Ordens'))}</div></section>`;
    },
    confirmar() {
      const o = U.ordem, c = U.c, tu = R.turnoPorId(U.operador.turno_id), t = B.agora(), fora = R.foraDoHorario(tu.id, t, t), fixo = !!(c.de || c.peca), q = c.maq ? le(c.maq) : null, ocup = q && q.s, na = fixo ? [] : ondeEsta(o);
      return `<section class="tela conf t${tu.id}">${cab('Confira antes de começar', c.peca ? `${esc(q.nome)}, peça nova` : fixo ? `${esc(q.nome)}, no lugar de ${esc(primeiro(c.de))}` : `OP ${esc(o.op)}`)}<div class="rolagem" data-rola="conf">
        <div class="conf-quem">${letra(tu.id)}<span><b>${esc(U.operador.nome)}</b>${tu.nome}, ${tu.horario}</span></div>
        <div class="conf-peca"><span class="op-num">${esc(o.op)}</span><b>${esc(o.peca)}</b><dl><div><dt>Matéria-prima</dt><dd>${esc(o.materia_prima)}</dd></div><div><dt>Cavidades</dt><dd>${c.cav}</dd></div><div><dt>Meta por hora</dt><dd>${int(o.meta_hora)} injetadas</dd></div><div><dt>Falta produzir</dt><dd>${int(Math.max(0, o.qtd_restante))} peças</dd></div></dl></div>
        ${fora.antes > 10 || fora.depois > 10 ? `<p class="nota atencao">${ic('relogio')}<span>O ${tu.nome} é das ${tu.horario}. Confira se o turno é esse mesmo.</span></p>` : ''}
        ${c.peca ? `<p class="nota">${ic('certo')}<span>A conta da OP ${esc(c.peca)} está fechada. Esta começa do zero, com ${esc(primeiro(U.operador.nome))} na mesma injetora.</span></p>` : fixo ? `<p class="nota">${ic('troca')}<span>A produção de ${esc(primeiro(c.de))} ficou guardada. Esta começa do zero, no nome de ${esc(primeiro(U.operador.nome))}.</span></p>` : `<h2>Em qual injetora?</h2>${na.length ? `<p class="nota onde-n">${ic('certo')}<span>A peça ${esc(o.peca)} já está ${dizOnde(na)}.</span></p>` : ''}<div class="escolhas">${B.maquinas().map(m => { const z = le(m.id); return `<button class="escolha${c.maq === m.id ? ' sel' : ''}${z.s ? ' ocupada' : ''}" data-ac="maq" data-id="${m.id}">${esc(m.nome)}${z.s ? `<span>${esc(primeiro(z.s.operador))}</span>` : ''}</button>`; }).join('')}</div>`}
        ${ocup ? `<p class="nota atencao">${ic('alerta')}<span>${esc(q.nome)} está com ${esc(q.s.operador)}. Para assumir, abra essa produção e toque em Trocar.</span><button class="bt" data-ac="abre-maq" data-id="${q.id}">Abrir</button></p>` : ''}
        ${FL.jaEstava(c, q)}<h2>O que está na máquina?</h2><div class="campos">
          <button class="campo" data-ac="tec" data-campo="kg"><span>Borracha</span><b>${c.kg == null ? '<em>pesar</em>' : kg(c.kg)}</b></button>
          <button class="campo" data-ac="tec" data-campo="lote"><span>Lote da borracha</span><b${longo(c.lote)}>${c.lote ? esc(c.lote) : '<em>informar</em>'}</b></button>
          <button class="campo" data-ac="tec" data-campo="arame"><span>Lote do arame</span><b>${c.arame ? esc(c.arame) : '<em>informar</em>'}</b></button></div>
        ${c.de ? `<p class="dica">${esc(primeiro(c.de))} deixou ${kg(c.deixou)} e os mesmos lotes. Só mude se estiver diferente na máquina.</p>` : ''}</div>
        <div class="pe"><button class="bt primario grande" data-ac="comecar" ${ocup ? 'disabled' : ''}>${ic('roda')}Começar produção</button></div></section>`;
    },
    producao() {
      const q = le(U.maq), e = q.e, s = q.quem; if (!s) { U.tela = 'inicial'; memo.grava('maq', null); return TELAS.inicial(); }
      const o = ordem(s.op) || {}, viva = !!q.s, tot = q.tot, z = X.zona(q.pct), av = aviso(q), hh = R.casas(e, s.id, s.trechos, INTERVALO()), pct = o.qtd_total ? Math.min(100, Math.max(0, Math.round((1 - o.qtd_restante / o.qtd_total) * 100))) : 0;
      const ultCx = e.historico_caixas.filter(c => c.op === s.op).pop(), muitos = e.producoes_ativas.length > 1, mnt = R.tempoConserto(e, s, q.t), par = q.parada, emPausa = R.tempoParada(e, s, q.t), passar = av && av.ac === 'trocar', dele = caixasDe(s.operador, R.diaDe(s)).length;
      const abas = e.producoes_ativas.slice().sort((a, b) => a.trechos[0].i - b.trechos[0].i).map(p => { const v = p.situacao === 'rodando', tp = R.totais(e, p.id), fe = faltaEncerrar(p, q.t); return `<button class="aba t${p.turno_id}${v ? ' viva' : fe ? ' falta' : passar && av.para === p.id ? ' chama' : ''}" ${v ? 'aria-current="true"' : fe ? `data-ac="falta" data-id="${p.id}"` : `data-ac="trocar" data-para="${p.id}"`}>${letra(p.turno_id)}<span class="aba-tx"><b>${esc(muitos ? primeiro(p.operador) : nomeCurto(p.operador))}</b><span>${v ? (q.cafe ? 'no café' : par ? 'ausente' : 'produzindo') : fe ? '<em>falta</em> encerrar' : `${esc(nomeRef(p))} <em>há</em> <i data-v="ha" data-de="${R.ms(p.pausada_em)}">${dur(q.t - R.ms(p.pausada_em))}</i>`}</span></span><span class="aba-n">${int(tp.injetadas)}<small>inj</small></span></button>`; }).join('');
      return `<section class="tela prod t${s.turno_id}${viva ? '' : ' em-pausa'}${q.conserto ? ' em-conserto' : ''}${par ? (q.cafe ? ' parou no-cafe' : ' parou') : ''}${q.chamado && viva ? ' chamando' : ''}" data-zona="${viva ? z : 'almoco'}">
        <header class="prod-cab"><button class="volta" data-ac="inicio" aria-label="${U.visita ? 'Voltar' : 'Início'}">${ic(U.visita ? 'volta' : 'casa')}</button><div class="prod-maq"><b>${esc(q.nome)}</b><span>${esc(s.peca)}, OP ${esc(s.op)}, ${esc(s.material)}</span></div><button class="chip" data-ac="tec" data-campo="cav" ${viva ? '' : 'disabled'}><span>Cavidades</span><b>${s.cavidades}${ic('lapis')}</b></button><div class="chip fixo"><span>Meta/h</span><b>${int(s.meta_hora)}</b></div></header>
        <nav class="abas${muitos ? ' duas' : ''}${e.producoes_ativas.length > 2 ? ' tres' : ''}" aria-label="Produções nesta injetora">${abas}<button class="aba nova${passar && !av.para ? ' chama' : ''}" data-ac="trocar" title="Trocar operador, injetora ou peça" aria-label="Trocar operador, injetora ou peça"><i class="bola">${ic('trocaPessoa')}</i><span class="aba-tx"><b>${muitos || q.s ? 'Trocar' : 'Trocar operador'}</b>${muitos ? '' : `<span>${q.s ? 'pessoa, injetora, peça' : 'abre outra produção'}</span>`}</span></button></nav>
        ${viva && (av || FL.chip(q)) ? `<div class="av-l">${av ? `<div class="aviso ${av.tom}">${ic('relogio')}<span>${esc(av.txt)}</span>${av.bt && !passar ? `<button data-ac="${av.ac}"${av.id ? ` data-id="${av.id}"` : ''}>${esc(av.bt)}</button>` : ''}</div>` : ''}${FL.chip(q)}</div>` : ''}
        ${viva ? `<div class="palco"><div class="desenho" data-d="palco"></div>
          <div class="miolo"><span class="estado">${q.conserto ? 'Em manutenção' : q.cafe ? 'No café' : par ? 'Ausente' : 'Em produção'}</span>${par ? `<b class="crono" data-v="ha-s" data-de="${R.ms(par.iniciado_em)}">${hms(q.t - R.ms(par.iniciado_em))}</b>` : `<b class="crono" data-v="crono">${hms(R.cronometro(e, s, q.t))}</b>`}
            <div class="perf"><b>${q.pct == null ? '–' : q.pct + '%'}</b><span>${q.pct == null ? 'sai no 1º apontamento' : 'da meta'}</span></div>
            <div class="mnt${mnt ? ' teve' : ''}"><i></i><b>${mnt ? dur(mnt) : '0 min'}</b><span>em manutenção</span></div>${emPausa >= MIN || (par && !q.cafe) ? `<div class="mnt pau teve"><i></i><b>${emPausa >= MIN ? dur(emPausa) : '0 min'}</b><span>ausente</span></div>` : ''}</div>
          <div class="num n1"><span>Produzido</span><b>${int(tot.boas)}</b><small>peças boas</small></div>
          <div class="num n2 r-${tot.pecas ? (tot.refugo / tot.pecas >= 0.05 ? 'baixo' : tot.refugo / tot.pecas >= 0.02 ? 'medio' : 'bom') : 'calc'}"><span>Refugo</span><b>${int(tot.refugo)}</b><small>${tot.pecas ? dec(tot.refugo / tot.pecas * 100) + '% das peças' : 'nenhum ainda'}</small></div>
          <button class="num n3 cxs${dele ? ' tem' : ''}" data-ac="etiquetas" aria-label="Caixas fechadas: ${int(tot.caixas)}. Tocar para reimprimir uma etiqueta"><span>Caixas</span><b>${int(tot.caixas)}</b><small>${dele ? `${ic('impressora')}Reimprimir` : 'fechadas'}</small></button>
          <div class="num n4"><span>Falta da OP</span><b>${int(Math.max(0, o.qtd_restante || 0))}</b><small>${pct}% pronta</small></div></div>
        <div class="horas"><h2>Hora a hora${somTravado() ? `<em class="som-nao">${ic('mudo')}toque na tela para ligar o som</em>` : ''}</h2><ol data-rola="horas" data-fim="1">${horasDe(q, producaoDe(s)).filter(x => !x.prox).map(x => quadrinho(q, x)).join('')}${q.cafe ? `<li class="hora prox cafe"><button data-ac="parada-abre"><span>${ic('xicara')}No café</span><b>parado</b><small>faltam ${proximo(q)}</small></button></li>` : `<li class="hora prox"><button data-ac="hora"><span>Próximo em</span><b data-v="prox">${proximo(q)}</b><small>${hh.aberta && hh.aberta.injetadas ? `${int(hh.aberta.injetadas)} já ${hh.aberta.injetadas === 1 ? 'contada' : 'contadas'}` : 'apontar já'}</small></button></li>`}</ol></div>
 ${par ? fitaPausa(q) : fitaBorracha(q, o)}
        <div class="acoes oito">
          <button class="acao a-caixa" data-ac="caixa">${ic('caixa')}<b>Fechar caixa</b><span>${ultCx ? `a última às ${hmd(R.ms(ultCx.fechado_em))}` : 'faz a etiqueta'}</span></button>
          <button class="acao a-gota" data-ac="borracha">${ic('gota')}<b>Borracha</b><span>pôr ou trocar</span></button>
          <button class="acao a-sino${q.chamado ? ' aberto' : ''}" data-ac="chamar">${ic('sino')}<b>Chamar responsável</b>${q.chamado ? `<span>aberto há ${dur(q.t - R.ms(q.chamado.criado_em))}</span>` : ''}</button>
          <button class="acao a-parar${par && !q.cafe ? ' aberto' : ''}" data-ac="parar">${ic('ausente')}<b>Ausente</b><span>${par && !q.cafe ? 'toque ao voltar' : 'a hora continua'}</span></button>
          <button class="acao a-chave" data-ac="conserto">${ic('chave')}<b>Manutenção</b><span>a meta para</span></button>
          ${q.cafe ? `<button class="acao a-pausa aberto" data-ac="parada-abre">${ic('xicara')}<b>No café</b><span>toque ao voltar</span></button>` : `<button class="acao a-pausa" data-ac="pausar">${ic('prato')}<b>Café / ${esc(refDe(s).replace(/^./, c => c.toUpperCase()))}</b></button>`}
          <button class="acao a-certo" data-ac="acertos">${ic('lapis')}<b>Corrigir</b><span>o que lançou</span></button>
          <button class="acao a-fim" data-ac="encerrar">${ic('fim')}<b>Encerrar turno</b></button></div>` : pausada(q)}</section>`;
    },
    encerrar() {
      const f = U.enc, s = R.sessao(B.visao(U.maq), f.id); if (!s) { U.tela = 'producao'; return TELAS.producao(); } segueTotal(f, R.totais(B.visao(U.maq), f.id));
      const marca = (ac, v, sel, tx) => `<button class="escolha${sel ? ' sel' : ''}" data-ac="enc-${ac}" data-id="${esc(v)}">${esc(tx || v)}</button>`, campo = (c, tx, v) => `<button class="campo" data-ac="tec" data-campo="enc-${c}"><span>${tx}</span><b>${v}</b></button>`, m = cat => B.tabela('motivos').filter(x => x.categoria === cat).sort((a, b) => a.ordem - b.ordem).map(x => x.texto);
      const dp = f.depois; return `<section class="tela enc t${s.turno_id}">${cab(dp ? (dp.tipo === 'peca' ? `Fechar a OP ${esc(s.op)}` : `Fechar a conta de ${esc(primeiro(s.operador))}`) : `Encerrar o turno de ${esc(primeiro(s.operador))}`, `${esc(s.maquina)}, OP ${esc(s.op)}`)}<div class="rolagem colunas" data-rola="enc">
        <div><h2>Produção</h2><div class="campos">${campo('inj', 'Injetadas no turno', int(f.inj))}${campo('ref', 'Refugo no turno', int(f.ref))}${campo('cav', 'Cavidades', f.cav)}<div class="campo fixo"><span>Peças</span><b>${int(f.pecas)}</b></div></div>${foraDeCaixa(f)}
          ${f.ref > 0 ? `<h3>Motivo do refugo</h3><div class="escolhas">${m('refugo').filter(x => x !== 'Sem Refugo').map(x => marca('motref', x, f.motref === x)).join('')}</div>${f.motref === 'Outro' ? `<textarea id="enc-motref-txt" placeholder="Qual foi o motivo?">${esc(f.motrefTxt)}</textarea>` : ''}` : ''}
          <h2>Borracha e arame</h2><div class="campos">${campo('usado', 'Borracha usada', kg(f.usado))}${campo('sobra', 'Sobrou na máquina', kg(f.sobra))}${campo('arame', 'Refugo de arame', int(f.arame))}<div class="campo fixo"><span>Lote</span><b>${esc(s.lote_mp)}</b></div></div></div>
        <div><h2>Horário</h2><p class="nota">${ic('relogio')}<span>${f.ate ? `Produziu até ${hm(f.ate)}. ` : ''}<b>${R.horas(f.maquinaMs)}</b> na máquina, já sem café e sem ${esc(turnoDe(s).refeicoes.length ? turnoDe(s).refeicoes[0].nome.toLowerCase() : 'refeição')}.${f.mntMs || f.pausas.length ? ` Dessas, ${[f.mntMs && `<b>${dur(f.mntMs)}</b> em manutenção`, f.pausas.length && `<b>${dur(f.parMs)}</b> ausente`].filter(Boolean).join(' e ')}.` : ''}</span></p>${FL.extra(f, turnoDe(s))}
          <h3>${f.pausas.length ? 'O que mais parou a máquina?' : 'Teve parada de máquina?'}</h3>${f.pausas.length ? `<p class="nota">${ic('pausa')}<span>Já registrado: ${f.pausas.map(([n, t]) => `<b>${esc(n)}</b>, ${dur(t)}`).join('; ')}.</span></p>` : ''}<div class="escolhas">${m('parada').filter(x => !f.pausas.length || x !== 'Não houve parada').map(x => marca('parada', x, f.parada === x)).join('')}</div>${f.parada === 'Outro' ? `<textarea id="enc-parada-txt" placeholder="O que aconteceu?">${esc(f.paradaTxt)}</textarea>` : ''}
          <h2>Liberações</h2><h3>No início do turno</h3><div class="escolhas">${marca('lib1', 'ok', f.lib1 === 'ok', 'Sem defeito')}${marca('lib1', 'defeito', f.lib1 === 'defeito', 'Defeito encontrado')}</div><h3>No fim do turno</h3><div class="escolhas">${marca('lib2', 'ok', f.lib2 === 'ok', 'Sem defeito')}${marca('lib2', 'defeito', f.lib2 === 'defeito', 'Defeito encontrado')}</div></div></div>
        <div class="pe"><button class="bt grande" data-ac="voltar">Voltar</button><button class="bt primario grande" data-ac="enc-ok">${ic(dp ? 'certo' : 'fim')}${dp ? 'Fechar e continuar' : 'Encerrar turno'}</button></div></section>`;
    },
    aovivo() {
      const V = window.Terminal.vivo, j = V.junta(); return `<section class="tela vivo">${cab('Máquinas ao vivo', '', 'sai-vivo', `${V.topo(j)}<div class="vivo-hora"><b data-v="hora">${hm(B.agora())}</b></div>`)}${V.quadro(j)}</section>`;
    }
  };
  const GRUPOS = [['produzindo', 'Produzindo', q => ['bom', 'medio', 'baixo', 'calc'].includes(q.st)], ['pausa', 'Ausente', q => q.st === 'pausa'], ['almoco', 'Café / almoço', q => q.st === 'almoco'], ['aguardando', 'Chamando', q => q.st === 'aguardando'], ['manutencao', 'Manutenção', q => q.st === 'manutencao'], ['parada', 'Sem operador', q => q.st === 'parada']];
  function mediaChamados() { const hoje = R.diaDaMaquina(B.agora()), res = B.tabela('chamados').filter(c => c.resolvido_em && R.ms(c.criado_em) >= hoje); return res.length ? res.reduce((n, c) => n + R.ms(c.resolvido_em) - R.ms(c.criado_em), 0) / res.length : null; }
  const vivoMiolo = () => window.Terminal.vivo.miolo();
  const semCadastro = (tx, sec, aba) => `<div class="sem-cad">${ic('pessoa', 'g')}<b>${tx}</b><span>${sec === 'Operadores' && B.rhEm() ? 'A lista vem do RH. Confira no Admin, em Operadores, quem está marcado para entrar.' : `Cadastre no Admin, em ${sec}, ou direto na aba ${aba} da planilha. Aparece aqui em seguida.`}</span></div>`;
  function itemOperador(o, ac) {
    const ab = abertasDe(o.id), viva = ab.find(x => x.s.situacao === 'rodando'), t = B.agora();
    const est = ab.length ? ab.map(x => (x.s.situacao === 'rodando' ? `<span class="tag viva">${esc(x.nome)}</span>` : faltaEncerrar(x.s, t) ? `<span class="tag falta">Falta encerrar, ${esc(x.nome)}</span>` : `<span class="tag pausa">Em ${esc(nomeRef(x.s))}, ${esc(x.nome)}</span>`)).join('') : '<span>Livre</span>';
    return `<button class="item${viva ? ' com' : ''}" data-ac="${ac}" data-id="${esc(o.id)}"><span class="avatar t${o.turno_id}">${esc(iniciais(o.nome))}</span><span class="it-tx"><b>${esc(o.nome)}</b><span class="it-est">${o.enc ? '<span class="tag">Encarregado</span>' : ''}${est}</span></span>${ic('seta')}</button>`;
  }
  /* quanto de borracha ainda tem na injetora. A conta desce sozinha com as injetadas; tocar na fita abre a conta e o ajuste do peso */
  /* a ordem certa, do jeito que a correção leva: com as cavidades dela e as da ordem de antes, para saber se alguém tinha mudado na mão */
  const daOrdem = (o, era) => ({ op_id: o.id, op: o.op, peca: o.peca, material: o.materia_prima, cavidades: o.cavidades, cav_era: (ordem(era) || {}).cavidades });
  const pesoPeca = o => (o && o.kg_injetada > 0 && o.cavidades > 0 ? o.kg_injetada / o.cavidades : null);
  function fitaBorracha(q, o) {
    const s = q.s, b = R.borrachaAgora(q.e, s, q.t, pesoPeca(o)), fim = R.fimDoTurno(s), em5 = t => Math.round(t / (5 * MIN)) * 5 * MIN;
    const tag = (cl, n, f, a, c) => `<button class="borr${cl}" data-ac="borracha" aria-label="Borracha na máquina: ${n}. ${a}. Tocar para ver a conta">${ic('gota')}<span class="borr-n"><span>Borracha na máquina</span><b>${n}</b></span><span class="borr-fita" style="--f:${f}%"><i></i></span><span class="borr-ate"><b>${a}</b><span>${c}</span></span></button>`;
    if (b.semNada) return tag(' acabou', 'Sem borracha', 0, 'Tirou e não pôs outra', 'toque para pôr');
    if (b.kg == null) return tag(' sem', kg(b.entrou), 100, 'Falta o peso da injetada', 'toque para pesar');
    const f = Math.round(b.kg / b.topo * 100), falta = b.acaba == null ? null : Math.round((b.acaba - q.t) / MIN);
    if (b.injetadas < 1) return tag(' acabou', kg(b.kg), f, 'Já deve ter acabado', 'coloque mais');
    if (falta != null && falta < 30) return tag(' pouca', kg(b.kg), f, `Acaba em uns ${Math.max(5, Math.round(falta / 5) * 5)} min`, 'coloque mais');
    return tag('', kg(b.kg), f, b.acaba >= fim && q.t < fim ? 'Dá até o fim do turno' : `Dá até umas ${hm(em5(b.acaba))}`, `mais ${int(b.injetadas)} injetadas`);
  }
  /* com a máquina em pausa, no lugar da borracha fica o motivo e o botão de voltar. O relógio da pausa corre no centro do anel */
  const fitaPausa = q => `<div class="parou-f"><button class="parou-i" data-ac="parada-abre" aria-label="Ver há quanto tempo">${ic(q.cafe ? 'xicara' : 'ausente')}<span><b>${esc(R.motivoDe(q.parada))}</b><span>${q.cafe ? `Saiu às ${hm(R.ms(q.parada.iniciado_em))}. A meta e a hora estão paradas.` : `Ausente desde as ${hm(R.ms(q.parada.iniciado_em))}. A hora continua contando.`}</span></span></button><button class="bt" data-ac="volta-maq">${ic('roda')}Voltar a produzir</button></div>`;
  const borrachaDe = q => { const o = q.s && ordem(q.s.op), b = q.s && R.borrachaAgora(q.e, q.s, q.t, pesoPeca(o)); return b && b.kg != null ? Object.assign(b, { falta: b.acaba == null ? null : Math.round((b.acaba - q.t) / MIN) }) : null; };
  const borrachaEm = (q, o) => { const b = q.s ? R.borrachaAgora(q.e, q.s, q.t, pesoPeca(o)).kg : R.sobraNaMaquina(q.e); return b == null ? '–' : kg(b); };
  /* quanto da hora já correu: para no café e na manutenção */
  function decorrido(q) { const d = R.relogioHora(q.e, q.s, INTERVALO()); return R.semIntervalos(d, q.t, R.paraMeta(q.e, q.t)); }
  const proximo = q => { const f = INTERVALO() * MIN - decorrido(q); return f > 0 ? `${p2(Math.floor(f / MIN))}:${p2(Math.floor(f / 1000) % 60)}` : 'agora'; };
  /* ---------- hora a hora: um quadradinho por hora ----------
     É o mesmo na tela do operador e na janela da injetora. O que a pessoa contou ao parar para o almoço, passar a máquina ou encerrar fica num quadradinho só dele, com o desenho do
     motivo: o hora a hora não soma com ele. O último é a hora que está correndo. Tocou, aparece o que aconteceu naquele tempo. */
  const faltaHora = q => INTERVALO() * MIN - decorrido(q), atrasoHora = q => { if (!q.s || q.conserto || q.cafe) return 0; const a = Math.floor(-faltaHora(q) / MIN); return a >= 5 ? a : 0; };
  const proxTx = q => { const f = faltaHora(q), a = atrasoHora(q); return a ? dur(a * MIN) : f > 0 ? `${Math.ceil(f / MIN)} min` : 'agora'; };
  const producaoDe = s => ({ id: s.id, turno: s.turno_id, operador: s.operador, situacao: s.situacao, trechos: s.trechos.map(x => [x.i, x.f]) }), NADA = { injetadas: 0, refugo: 0, motivos: [] };
  /* so: só as horas desta produção. Sem ela, as de todo mundo que passou pela injetora hoje */
  function horasDe(q, so) {
    const dia = R.comecoDoDia(q.t), l = [];
    for (const p of so ? [so] : X.producoes(q.e, R.diaDaMaquina(q.t))) {
      const s = R.sessao(q.e, p.id), c = R.casas(q.e, p.id, s ? s.trechos : p.trechos.map(([i, f]) => ({ i, f })), INTERVALO()), viva = p.situacao === 'rodando';
      for (const a of c.feitas.concat(!viva && c.aberta ? [c.aberta] : [])) if (so || s || R.ms(a.registrado_em) > dia) l.push({ p, a, de: R.ms(a.desde_em), t: R.ms(a.registrado_em), ate: R.ms(a.ate_em || a.registrado_em) });
      if (viva) l.push({ p, prox: true, a: c.aberta || NADA, de: c.base, t: Infinity });
    }
    return l.sort((a, b) => a.t - b.t);
  }
  const chaveHora = x => `${x.p.id}|${x.prox ? 'agora' : x.a.desde_em}`, achaHora = (q, k, so) => (k && horasDe(q, so).find(x => chaveHora(x) === k)) || null, tempoHora = x => (x.prox ? `desde ${hm(x.de)}` : `${hm(x.de)} às ${hm(x.t)}`);
  /* o quadradinho aberto na janela do operador, e as contagens que formam ele. Nada quando não dá para corrigir: a hora que está correndo, ou um turno já encerrado */
  const horaDa = (q, m) => { const s = R.sessao(q.e, String(m.casa).split('|')[0]); return s && achaHora(q, m.casa, producaoDe(s)); }, metaDa = a => Math.round((a.meta_hora || 0) * a.duracao_ms / R.HORA);
  const contagensDe = (q, x) => { if (x.prox || !R.sessao(q.e, x.p.id)) return null; const l = q.e.apontamentos_hora.filter(a => a.sessao_id === x.p.id && R.ms(a.registrado_em) > x.de && R.ms(a.registrado_em) <= x.t), soma = k => l.reduce((n, a) => n + a[k], 0); return l.length && soma('injetadas') === x.a.injetadas && soma('refugo') === x.a.refugo ? l : null; };
  /* o quadradinho em que esta contagem está */
  const casaDa = (q, a) => { const t = R.ms(a.registrado_em), x = horasDe(q).find(y => y.p.id === a.sessao_id && t > y.de && (y.prox || t <= y.t)); return x ? chaveHora(x) : null; };
  /* a refeição daquela hora, pelo nome que o Admin deu. Longe do horário dela a pessoa só saiu da máquina */
  const refPerto = (tu, dia, t) => { const m = Math.round((t - dia) / MIN), longe = r => Math.max(r.de - m, m - r.ate, 0), r = ((tu && tu.refeicoes) || []).slice().sort((a, b) => longe(a) - longe(b))[0]; return r && longe(r) <= 75 ? r.nome : ''; };
  const diaDaProd = (q, p) => { const s = R.sessao(q.e, p.id), h = s ? null : q.e.historico_turnos.find(k => k.id === p.id); return s ? R.diaDe(s) : h ? R.diaDoH(h) : R.diaDaMaquina(p.trechos.length ? p.trechos[0][0] : q.t); };
  /* a contagem que não é de uma hora cheia: por que ela foi feita ali. [desenho, como se diz] */
  /* o nome da parada em que a pessoa saiu da injetora. As de antes de o app perguntar para onde ela ia não têm o nome guardado: vale o que a contagem diz, ou a refeição mais perto daquela hora */
  const nomeSaida = (e, s, p) => { if (p.para) return p.para; const a = e.apontamentos_hora.find(x => x.sessao_id === p.sessao_id && x.para && Math.abs(R.ms(x.registrado_em) - R.ms(p.iniciado_em)) < MIN), dia = 'finalizado_em' in s ? R.diaDoH(s) : R.diaDe(s), tu = R.turnoPorId(s.turno_id), t = R.ms(p.iniciado_em), longe = c => Math.max(dia + (c.de - 45) * MIN - t, t - dia - (c.ate + 45) * MIN, 0), cafe = ((tu && tu.cafes) || []).some(c => !longe(c)); return a ? a.para : (refPerto(tu, dia, t) || (cafe ? 'café' : '')).toLowerCase(); };
  const parouPor = (q, x) => { if (!x.a.parou) return null; if (x.a.parou === 'fim') return ['fim', 'até encerrar']; if (x.a.para === 'café') return ['xicara', 'até o café']; const r = refPerto(R.turnoPorId(x.p.turno), diaDaProd(q, x.p), x.t); return r ? ['prato', `até ${oA(r, 'o', 'a')}`] : ['trocaPessoa', 'até sair da máquina']; };
  /* na tela do operador */
  const quadrinho = (q, x) => { const a = x.a, p = X.pctDe(a), pq = parouPor(q, x); return `<li class="hora z-${X.zona(p)}${pq ? ' parte' : ''}" style="--p:${Math.min(120, Math.round(p || 0))}"><button data-ac="hora-ver" data-maq="${q.id}" data-id="${esc(chaveHora(x))}"><span>${pq ? ic(pq[0]) : ''}${hm(x.t)}</span><b>${int(a.injetadas)}</b><i class="nivel"></i><small>${a.refugo ? int(a.refugo) + ' ref' : ''}</small></button></li>`; };
  /* no ao vivo, no cartão do Responsável e no turno do histórico: a casa enche até onde a pessoa chegou da meta, e o tracejado é a meta. m: numa janela, em que uma fica marcada porque está aberta */
  function casaHora(q, x, m) {
    const a = x.a, k = chaveHora(x), on = !!m && m.casa === k, tag = m ? 'button' : 'li', at = `data-ac="hora-ver" data-maq="${q.id}" data-id="${esc(k)}"${m ? ` aria-expanded="${on}"` : ''}`, o = on ? ' on' : '';
    if (x.prox) { const tarde = atrasoHora(q), f = faltaHora(q); return q.conserto ? `<${tag} class="hq corre conserto${o} t${x.p.turno}" ${at}><span class="hq-c">${ic('chave')}</span><span>parada</span></${tag}>` : q.cafe ? `<${tag} class="hq corre cafe${o} t${x.p.turno}" ${at}><span class="hq-c">${ic('xicara')}</span><span>no café</span>${a.injetadas ? `<small class="ja">${int(a.injetadas)} já</small>` : ''}</${tag}>` : `<${tag} class="hq corre${tarde ? ' tarde' : ''}${o} t${x.p.turno}" ${at}><span class="hq-c"><b data-v="prox-m" data-id="${q.id}">${proxTx(q)}</b></span><span>${tarde ? 'atrasado' : f > 0 ? `às ${hm(q.t + f)}` : 'apontar'}</span>${a.injetadas ? `<small class="ja">${int(a.injetadas)} já</small>` : ''}</${tag}>`; }
    const p = X.pctDe(a), pq = parouPor(q, x), diz = `${plural(a.injetadas, 'injetada', 'injetadas')}${p == null ? '' : `, ${Math.round(p)}% da meta`}${a.refugo ? `, ${int(a.refugo)} de refugo` : ''}`;
    return `<${tag} class="hq z-${X.zona(p)}${pq ? ' parte' : ''}${o}" ${at} style="--p:${Math.min(120, Math.round(p || 0))}" data-dica="${esc(primeiro(x.p.operador))}, ${hm(x.de)} às ${hm(x.t)}${pq ? `, ${esc(pq[1])}` : ''}|${diz}"><span class="hq-c"><i></i><b>${int(a.injetadas)}</b></span><span>${pq ? ic(pq[0]) : ''}${hm(x.t)}</span>${m && p != null ? `<small class="pc">${Math.round(p)}%</small>` : ''}${a.refugo ? `<small>${int(a.refugo)} ref</small>` : ''}</${tag}>`;
  }
  /* o que a pessoa já apontou neste turno, em cima da pergunta do hora a hora: um quadradinho por hora, na ordem, só para olhar. O que ela contou no meio da hora que está correndo entra no fim */
  const jaApontou = q => horasDe(q, producaoDe(q.s)).filter(x => !x.prox || x.a.injetadas || x.a.refugo);
  /* no teclado, que cobre a janela: as quatro últimas horas cheias, para comparar enquanto digita */
  const ultimasHoras = q => { const l = jaApontou(q).filter(x => !x.prox && !x.a.parou).slice(-4).map(x => int(x.a.injetadas)); return l.length > 1 ? `Últimas horas: ${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}.` : l.length ? `Na última hora: ${l[0]}.` : ''; };
  function historico(q) {
    const l = jaApontou(q); if (!l.length) return ''; const linhas = a => (a.refugo ? `<small>${int(a.refugo)} ref</small>` : '');
    return `<section class="hist"><h3>O que você já apontou</h3><ol class="hqs">${l.map(x => { const a = x.a, p = X.pctDe(a), pq = parouPor(q, x); return x.prox ? `<li class="hq agora"><span class="hq-c"><b>${int(a.injetadas)}</b></span><span>agora</span>${linhas(a)}</li>` : `<li class="hq z-${X.zona(p)}${pq ? ' parte' : ''}" style="--p:${Math.min(120, Math.round(p || 0))}"><span class="hq-c"><i></i><b>${int(a.injetadas)}</b></span><span>${pq ? ic(pq[0]) : ''}${hm(x.t)}</span>${p == null ? '' : `<small class="pc">${Math.round(p)}%</small>`}${linhas(a)}</li>`; }).join('')}</ol></section>`;
  }
  function tiraHoras(q) {
    const l = horasDe(q), g = []; if (!l.length) return ''; for (const x of l) { const u = g[g.length - 1]; if (u && u.p.id === x.p.id) u.l.push(x); else g.push({ p: x.p, l: [x] }); }
    return `<div class="tira" data-rola="tira-${q.id}" data-fim="1">${g.map(x => `<div class="tg t${x.p.turno}${x.l.length < 3 ? ' curto' : ''}">${g.length < 2 ? '' : `<span class="tg-n"><span>${letra(x.p.turno)}<b>${esc(primeiro(x.p.operador))}</b></span></span>`}<ol>${x.l.map(y => casaHora(q, y)).join('')}</ol></div>`).join('')}</div>`;
  }
  /* no cartão do ao vivo: as horas de quem está nele, numa fileira só. c: uma linha do ao vivo, com a pessoa ou, sem ninguém, só o turno */
  const daLinha = (c, x) => (c.ps.length ? c.ps.some(p => p.id === x.p.id) : x.p.turno === c.id), horasDoTurno = (q, c) => horasDe(q).filter(x => daLinha(c, x)).map(x => casaHora(q, x)).join('');
  /* ---------- o que aconteceu naquela hora ----------
     Tudo o que o app registrou de uma contagem até a outra, na ordem: quem pegou a máquina, o que contou, borracha, pausa, manutenção, chamado e coleta. A caixa não entra: aqui é só o hora a hora */
  function fatosDaHora(q, x) {
    const e = q.e, de = x.de, ate = x.prox ? q.t : x.ate || x.t, id = x.p.id, tr = x.p.trechos, l = [], cabe = v => { const t = typeof v === 'number' ? v : R.ms(v); return t > de && t <= ate; }, poe = (t, i, tx, ...d) => l.push({ t, i, tx, d: d.filter(Boolean).join('. ') });
    const s = R.sessao(e, id), h = s ? null : e.historico_turnos.find(k => k.id === id), dia = s ? R.diaDe(s) : h ? R.diaDoH(h) : R.diaDaMaquina(de), tu = R.turnoPorId(x.p.turno), meus = e.apontamentos_hora.filter(a => a.sessao_id === id && cabe(a.registrado_em)), junto = new Set();
    const ref = t => refPerto(tu, dia, t);
    const conta = as => { const n = as.reduce((k, a) => k + a.injetadas, 0), r = as.reduce((k, a) => k + a.refugo, 0); return [n > 0 ? `Contou ${meus.some(b => !as.includes(b) && b.injetadas > 0 && b.registrado_em < as[0].registrado_em) ? 'mais ' : ''}${plural(n, 'injetada', 'injetadas')}` : n < 0 ? `Tirou ${plural(-n, 'injetada contada', 'injetadas contadas')} a mais` : '', r > 0 ? `${int(r)} de refugo` : r < 0 ? `${int(-r)} de refugo a menos` : '', ...as.map(a => esc(a.motivo))]; }, durou = (i, f) => (f ? `${dur(f - i)}, das ${hm(i)} às ${hm(f)}` : `Desde as ${hm(i)}, há ${dur(q.t - i)}`);
    tr.forEach(([i], k) => { if (i < de || i >= ate) return; if (!k) return poe(i, 'pessoa', 'Pegou a máquina'); const f = tr[k - 1][1], r = ref(f); poe(i, 'roda', r ? `Voltou ${oA(r, 'do', 'da')}` : 'Voltou para a máquina', `Ficou ${dur(i - f)} fora`); });
    /* o café do horário só aparece para quem não marcou nenhum */ if (!R.cafeMarcado(e, id, q.t)) for (const [i, f] of R.cafes(x.p.turno, de, ate)) if (i < ate && f > de) poe(i, 'xicara', 'Café do horário', dur(f - i), 'Não foi marcado, então a meta não parou');
    for (const p of e.paradas_maquina) { const i = R.ms(p.iniciado_em), f = p.finalizado_em ? R.ms(p.finalizado_em) : null; if (p.sessao_id === id && i < ate && (!f || (f > de && f - i >= MIN))) R.ehCafe(p) ? poe(i, 'xicara', 'Café', durou(i, f), 'Não conta na meta') : poe(i, 'ausente', `Ausente: ${esc(R.motivoDe(p))}`, durou(i, f)); }
    for (const p of e.manutencoes_maquina) { const i = R.ms(p.iniciado_em), f = p.finalizado_em ? R.ms(p.finalizado_em) : null; if (i < ate && (!f || f > de)) poe(i, 'chave', `Manutenção: ${esc(p.motivo)}`, durou(i, f), 'Não conta na meta'); }
    for (const c of e.chamados) if (cabe(c.criado_em)) poe(R.ms(c.criado_em), 'sino', `Chamou o responsável: ${esc(c.motivo)}`, esc(c.detalhe), c.status === 'pendente' ? 'Ainda aberto' : `Resolvido em ${dur(R.ms(c.resolvido_em) - R.ms(c.criado_em))}${c.responsavel_resolveu ? `, por ${esc(nomeCurto(c.responsavel_resolveu))}` : ''}`, esc(c.observacao_responsavel));
    for (const [t, n] of new Map(((s && s.borracha) || []).concat(e.livro || []).filter(b => b.tipo === 'colocou').map(b => [b.t, b.kg]))) if (cabe(t) && !(e.trocas_borracha || []).some(b => b.sessao_id === id && R.ms(b.trocado_em) === t)) poe(t, 'gota', `Pôs ${kg(n)} de borracha`);
    for (const b of e.trocas_borracha || []) if (b.sessao_id === id && cabe(b.trocado_em)) poe(R.ms(b.trocado_em), 'troca', `Trocou a borracha: ${esc(R.motivoDe(b).toLowerCase())}`, `Saíram ${kg(b.kg_saiu)}${b.lote_saiu ? ` do lote ${esc(b.lote_saiu)}` : ''}`, b.kg_entrou > 0 ? `Entraram ${kg(b.kg_entrou)} do lote ${esc(b.lote_entrou)}` : 'Não entrou outra na hora');
    for (const p of e.pesos || []) if (p.por === 'ajuste' && cabe(p.t)) { const g = v => `${int(Math.round(v * ((meus[0] || s || h || {}).cavidades || 1) * 1000))} g`; poe(p.t, 'balanca', 'Ajustou a máquina', p.antes > 0 ? `A injetada passou de ${g(p.antes)} para ${g(p.kg)}` : `A injetada pesou ${g(p.kg)}`); }
    for (const p of e.parametros || []) if (cabe(p.coletado_em)) poe(R.ms(p.coletado_em), 'painelMaq', 'Coleta de parâmetros', p.quem ? `Por ${esc(nomeCurto(p.quem))}` : '', p.mudou_pq ? `Mudou porque: ${esc(p.mudou_pq)}` : '');
    for (const a of meus) if (a.tipo === 'hora') { junto.add(a); poe(R.ms(a.registrado_em), 'relogio', a.injetadas ? `Contou ${plural(a.injetadas, 'injetada', 'injetadas')}` : 'Contou, sem nenhuma injetada', ...conta([a]).slice(1)); }
    /* quem para logo depois de contar sai um instante depois da hora fechada: isso ainda é dela */
    tr.forEach(([, f], k) => {
      if (f == null || f <= de || f > ate + MIN) return; const as = meus.filter(a => ['pausa', 'fim'].includes(a.tipo) && Math.abs(R.ms(a.registrado_em) - f) < 1000), fim = k === tr.length - 1 && x.p.situacao === 'encerrada', r = ref(f), o = X.producoes(e).filter(p => p.id !== id).flatMap(p => p.trechos.map(([i]) => ({ i, n: p.operador }))).filter(y => y.i >= f && y.i - f <= 30 * MIN).sort((a, b) => a.i - b.i)[0];
      const cf = as.some(a => a.para === 'café'); as.forEach(a => junto.add(a)); poe(f, fim ? 'fim' : cf ? 'xicara' : r ? 'prato' : 'trocaPessoa', fim ? 'Encerrou o turno' : cf ? 'Parou para o café' : r ? `Parou para ${oA(r, 'o', 'a')}` : 'Saiu da máquina', ...conta(as), o ? `${esc(primeiro(o.n))} assumiu às ${hm(o.i)}` : '');
    });
    for (const m of e.mexidas || []) if (m.era && m.era.some(k => meus.some(a => a.id === k[0]))) poe(m.t, 'lapis', m.quem === 'admin' ? 'O Admin corrigiu esta contagem' : 'Corrigiu esta contagem', `Era ${plural(m.era.reduce((k, a) => k + a[1], 0), 'injetada', 'injetadas')} e ${int(m.era.reduce((k, a) => k + a[2], 0))} de refugo`);
    for (const a of meus) if (!junto.has(a) && (a.injetadas || a.refugo || a.motivo)) { const c = conta([a]).filter(Boolean); poe(R.ms(a.registrado_em), 'relogio', c[0], ...c.slice(1)); }
    return l.sort((a, b) => a.t - b.t);
  }
  function horaAberta(q, x) {
    const e = q.e, a = x.a, ate = x.prox ? q.t : x.t, s = R.sessao(e, x.p.id), vaos = l => l.map(p => [R.ms(p.iniciado_em), p.finalizado_em ? R.ms(p.finalizado_em) : q.t]), parou = ate - x.de - R.semIntervalos(x.de, ate, vaos(e.manutencoes_maquina.concat(e.paradas_maquina.filter(p => p.sessao_id === x.p.id && !R.ehCafe(p))))), cafe = ate - x.de - R.semIntervalos(x.de, ate, R.cafesDe(e, { id: x.p.id }, q.t)), meta = x.prox ? (s ? s.meta_hora : 0) : Math.round((a.meta_hora || 0) * a.duracao_ms / R.HORA);
    const n = (v, tx, cl) => `<div class="${cl || ''}"><b>${v}</b><span>${tx}</span></div>`, l = fatosDaHora(q, x);
    return `<div class="qh-n">${n(x.prox && !a.injetadas ? '–' : int(a.injetadas), x.prox ? 'já contadas' : a.injetadas === 1 ? 'injetada' : 'injetadas', `z-${x.prox ? 'calc' : X.zona(X.pctDe(a))}`)}${n(meta > 0 ? int(meta) : '–', x.prox ? 'é a meta da hora' : !meta || Math.abs(a.duracao_ms - INTERVALO() * MIN) < MIN ? 'era a meta' : `era a meta de ${dur(a.duracao_ms)}`)}${n(int(a.refugo), 'de refugo')}${parou < MIN && cafe >= MIN ? n(dur(cafe), 'de café', 'cafe') : n(parou >= MIN ? dur(parou) : '0 min', 'máquina parada', parou >= MIN ? 'parou' : '')}</div>
      ${l.length ? `<ul class="qh-l">${l.map(f => `<li>${ic(f.i)}<b>${hm(f.t)}</b><span>${f.tx}${f.d ? `<small>${f.d}.</small>` : ''}</span></li>`).join('')}</ul>` : `<p class="sub">Nada registrado desde as ${hm(x.de)}.</p>`}`;
  }
  /* os quadradinhos da janela da injetora. O que foi tocado abre logo embaixo da fileira dele: a grade preenche o resto da fileira antes */
  /* c: só as horas de uma linha do ao vivo. curto: na lista de todos os turnos, sem a linha que explica, que se repetiria em cada um */
  function quadradinhos(q, m, so, c, curto) {
    const tu = c && !c.so ? c : null, l = horasDe(q, so).filter(x => !tu || daLinha(tu, x)), t = l.reduce((n, x) => n + x.a.injetadas, 0); if (!l.length) return `<p class="vazio">Ainda sem contagem ${tu ? `no ${tu.nome}` : 'hoje'}.</p>`;
    return `<div class="hqs">${l.map(x => casaHora(q, x, m) + (m.casa !== chaveHora(x) ? '' : `<section class="qh t${x.p.turno}"><header>${so ? `<h4>${x.prox ? 'Agora,' : 'Das'} ${tempoHora(x)}</h4>` : `${letra(x.p.turno)}<h4>${esc(x.p.operador)}<small>${x.prox ? 'Agora,' : 'Das'} ${tempoHora(x)}</small></h4>`}${U.tela === 'admin' && !so ? `<button class="bt" data-ac="corrige" data-id="${esc(x.p.id)}">${ic('lapis')}Corrigir</button>` : ''}</header>${U.tela === 'admin' ? window.Terminal.kit.caixaNaHora(q, x, m) : ''}${horaAberta(q, x)}</section>`)).join('')}</div>${curto ? '' : `<p class="hqs-p">${so ? '' : `<b>${int(t)}</b> ${t === 1 ? 'injetada' : 'injetadas'} ${tu && tu.ps.length ? `de ${esc(primeiro(tu.ps[0].operador))} no ${tu.nome}` : tu ? `no ${tu.nome}` : 'hoje'}. `}Toque num quadradinho para ver o que aconteceu naquela hora.</p>`}`;
  }
  function pausada(q) {
    const ps = q.pausadas.slice().sort((a, b) => a.trechos[0].i - b.trechos[0].i), u = q.quem, r = refeicaoDe(u), mp = minutoDe(u, R.ms(u.pausada_em)), falta = r ? Math.round((R.diaDe(u) + r.ate * MIN - q.t) / MIN) : 0, dentro = r && mp >= r.de - 30 && mp < r.ate;
    const sob = R.sobraNaMaquina(q.e), fe = faltaEncerrar(u, q.t), nome = esc(primeiro(u.operador)); return `<div class="parado${fe ? ' falta' : ''}"><div class="parado-ic">${ic(fe ? 'fim' : u.para === 'café' ? 'xicara' : 'prato', 'g')}</div><h2>${fe ? `Falta encerrar o turno de ${nome}` : `Injetora parada para ${esc(nomeRef(u))}`}</h2><b class="parado-t" data-v="ha-s" data-de="${R.ms(u.pausada_em)}">${hms(q.t - R.ms(u.pausada_em))}</b>
      <p>${fe ? `${nome} parou às ${hmd(R.ms(u.pausada_em))}. A linha só vai para a planilha depois de encerrar.` : !dentro ? 'Esse tempo não entra na produção de ninguém.' : falta > 0 ? `${esc(primeiro(u.operador))} volta às ${hmin(r.ate)}, ${falta === 1 ? 'falta 1' : `faltam ${falta}`} min. Esse tempo não entra na produção.` : `${esc(oA(r.nome, 'O', 'A'))} de ${esc(primeiro(u.operador))} acabou às ${hmin(r.ate)}${falta < 0 ? `, há ${-falta} min` : ''}.`}</p>
      ${sob == null ? '' : `<p class="parado-borr">${ic('gota')}<b>${kg(sob)}</b> de borracha na máquina</p>`}<div class="parado-bts">${ps.map(p => faltaEncerrar(p, q.t) ? `<button class="bt primario grande volta-prod t${p.turno_id}" data-ac="falta-enc" data-id="${p.id}">${letra(p.turno_id)}Encerrar o turno de ${esc(primeiro(p.operador))}</button>` : `<button class="bt primario grande volta-prod t${p.turno_id}" data-ac="retomar" data-para="${p.id}">${letra(p.turno_id)}${esc(primeiro(p.operador))} volta a produzir</button>`).join('')}${fe ? `<button class="bt grande" data-ac="retomar" data-para="${u.id}">${nome} volta a produzir</button>` : ''}<button class="bt grande" data-ac="trocar">${ic('trocaPessoa')}Outra pessoa assume</button><button class="bt grande" data-ac="acertos">${ic('lapis')}Corrigir o que lançou</button>${FL.semQuerer(q)}</div></div>`;
  }
  /* ---------- janelas ---------- */
  const janela = (tit, corpo, op) => `<div class="veu" data-ac="${op && op.trava ? '' : 'fecha'}"></div><div class="janela ${(op && op.classe) || ''}"${/gaveta|alta/.test((op && op.classe) || '') ? ` data-rola="j-${U.m ? U.m.tipo : ''}"` : ''} role="dialog" aria-modal="true" aria-label="${esc(tit)}">${op && op.semTit ? '' : `<header><h2>${tit}</h2>${op && op.trava ? '' : `<button class="x" data-ac="fecha" aria-label="Fechar">${ic('fecha')}</button>`}</header>`}${corpo}</div>`;
  /* janela que cobra uma resposta segura a tela, mas nunca prende a pessoa: quem só abriu para olhar, ou abriu a máquina errada, tem por onde sair */
  const sai = tx => `<button class="bt grande sai" data-ac="inicio">${ic(U.visita ? 'volta' : 'casa')}${tx}</button>`;
  const longo = v => (String(v || '').length > 8 ? ' class="longo"' : ''), campoG = (c, tx, v, cl) => `<button class="campo-g ${cl || ''}" data-ac="tec" data-campo="${c}"><span>${tx}</span><b${/lote$/.test(c) ? longo(v) : ''}>${v == null ? '–' : v}</b></button>`;
  const JAN = {
    hora(m) { const q = le(U.maq); if (m.conf) return confirma(q, m, soma(q, m), 'Confirma esta contagem?', 'hora-ok', 'Confirmar'); return janela('Apontamento de produção', `${historico(q)}${desdeQuando(q, m)}<div class="par">${campoG('inj', 'Injetadas', m.n, 'verde')}${campoG('ref', 'Refugo', int(m.r || 0), 'vermelho')}</div>${q.parada ? `<h3>${q.cafe ? `Está no café desde ${hm(R.ms(q.parada.iniciado_em))}. Já voltou?` : `Está ausente desde as ${hm(R.ms(q.parada.iniciado_em))}. Já voltou?`}</h3><div class="escolhas">${(!q.cafe ? [['nao', 'Ainda ausente'], ['sim', 'Já voltei']] : [['nao', 'Ainda no café'], ['sim', 'Já voltei']]).map(([k, tx]) => `<button class="escolha${m.voltou === k ? ' sel' : ''}" data-ac="hora-voltou" data-id="${k}">${tx}</button>`).join('')}</div>` : ''}<textarea id="obs" placeholder="Aconteceu alguma coisa? (opcional)">${esc(m.obs)}</textarea>${erro(m)}<button class="bt primario grande" data-ac="hora-ok">Enviar apontamento</button>${/* uma hora depois do fim do turno, quem está na frente do tablet pode ser outra pessoa */ m.cobrado && passou(q.s, q.t) >= 60 ? `<button class="bt grande" data-ac="foi-embora">${ic('fim')}${esc(primeiro(q.s.operador))} já foi embora: encerrar</button>` : ''}${m.cobrado ? sai('Sair e apontar depois') : ''}`, { trava: m.cobrado, classe: 'alerta com-hist t' + q.s.turno_id }); },
    resultado(m) { const z = X.zona(m.p), q = le(U.maq); return janela('Resultado', `<div class="res z-${z}">${m.p == null ? '' : X.medidor(m.p)}<b>${m.p == null ? 'Registrado' : Math.round(m.p) + '%'}</b><h2>${m.p == null ? 'Sem meta nesta OP' : { bom: 'Hora boa', medio: 'Hora média', baixo: 'Hora fraca' }[z]}</h2><p>${m.novas < m.inj ? `${int(m.inj - m.novas)} antes + ${int(m.novas)} agora: ` : ''}${int(m.inj)} injetadas${m.p == null ? '' : `, a meta ${Math.abs(m.ms - R.HORA) < MIN ? 'da hora' : `de ${dur(m.ms)}`} é ${int(m.meta)}`}.${q.pct != null ? ` No turno você está em <b>${q.pct}%</b>.` : ''}</p></div><button class="bt primario grande" data-ac="fecha">Continuar produção</button>${FL.errei(q, 'apontar', 'errei-hora', 'Errei o número')}`, { semTit: true }); },
    trocar(m) {
      const q = le(U.maq), s = q.s, ps = q.pausadas;
      if (m.passo === 'quem') return FL.trocar(m, q) || janela(s && !m.vai ? `Trocar na ${esc(q.nome)}` : `Quem assume a ${esc(q.nome)}?`, `${m.vai ? '' : FL.abas(m, q)}<p class="sub">${s && m.vai ? `${esc(primeiro(s.operador))} vai para ${esc(oA(m.vai, 'o', 'a'))}. A produção fica guardada até a volta.` : s ? `A produção de ${esc(primeiro(s.operador))} fica guardada. A outra pessoa faz a dela, separada.` : 'Cada pessoa tem a própria produção, separada.'}</p>${ps.length ? `<h3>Volta a produzir</h3><div class="lista curta">${ps.map(p => `<button class="item" data-ac="troca-volta" data-id="${p.id}"><span class="avatar t${p.turno_id}">${esc(iniciais(p.operador))}</span><span class="it-tx"><b>${esc(p.operador)}</b><span>Parou às ${hm(R.ms(p.pausada_em))}, com ${int(R.totais(q.e, p.id).injetadas)} injetadas</span></span>${ic('seta')}</button>`).join('')}</div>` : ''}<h3>Começa uma produção nova</h3><div class="seg">${R.TURNOS.map(t => `<button class="t${t.id}${m.turno === t.id ? ' sel' : ''}" data-ac="troca-turno" data-id="${t.id}">${t.nome}</button>`).join('')}</div><div class="lista curta" data-rola="troca">${operadores().filter(o => o.turno_id === m.turno && !q.e.producoes_ativas.some(p => p.operador_id === o.id)).sort(naOrdem).map(o => itemOperador(o, 'troca-novo')).join('') || '<p class="vazio">Ninguém livre neste turno.</p>'}</div>`, { classe: 'alta' });
      const quem = m.para ? ps.find(p => p.id === m.para) : null, novo = m.novo ? operadores().find(o => o.id === m.novo) : null, dest = quem ? quem.operador : novo ? novo.nome : ''; if (m.conf) return confirma(q, m, soma(q, m), `Contagem de ${esc(primeiro(s.operador))}`, 'troca-ok', `Confirmar e passar para ${esc(primeiro(dest))}`); return contagem(m, q, `Contagem de ${esc(primeiro(s.operador))}`, `Depois da troca, o que a máquina fizer é de ${esc(primeiro(dest))}.`, `<button class="bt primario grande" data-ac="troca-ok">${ic('trocaPessoa')}Passar para ${esc(primeiro(dest))}</button>`);
    },
    falta(m) {
      const q = le(U.maq), p = R.sessao(q.e, m.id); if (!p) return janela('Turno encerrado', '<p class="sub">Esse turno já foi encerrado em outra tela.</p><button class="bt grande" data-ac="fecha">Fechar</button>'); const n = R.totais(q.e, p.id), nome = esc(primeiro(p.operador));
      return janela(`Falta encerrar o turno de ${nome}`, `<p class="sub">A contagem já está feita: ${plural(n.injetadas, 'injetada', 'injetadas')} e ${int(n.refugo)} de refugo, até as ${hmd(R.ms(p.pausada_em))}. Sem encerrar, a linha não vai para a planilha.</p><div class="col"><button class="bt primario grande" data-ac="falta-enc" data-id="${p.id}">${ic('fim')}Encerrar o turno de ${nome}</button>${m.auto ? '<button class="bt grande" data-ac="fecha">Depois</button>' : `<button class="bt grande" data-ac="trocar" data-para="${p.id}">${nome} vai voltar a produzir</button>`}</div>`, { classe: 't' + p.turno_id });
    },
    /* café ou almoço, e quem fica. Nos dois a meta e o hora a hora param até a volta. No café ninguém conta nada ao sair: a hora fica parada e segue de onde estava */
    pausar(m) {
      const q = le(U.maq), r = esc(m.vai || nomeRef(q.s, q.t)), nm = esc(primeiro(q.s.operador)), rf = refDe(q.s); if (m.passo === 'quem') return janela(`${nm} vai parar`, `<h3>Para quê?</h3><div class="escolhas vai">${[['café', 'xicara'], [rf, 'prato']].map(([k, i]) => `<button class="escolha${m.vai === k ? ' sel' : ''}" data-ac="pausar-vai" data-id="${esc(k)}">${ic(i)}${esc(k.replace(/^./, c => c.toUpperCase()))}</button>`).join('')}</div><h3>Quem fica na ${esc(q.nome)}?</h3><div class="lista fica">${[['trocar', 'trocaPessoa', 'Outra pessoa assume', `a conta de ${nm} fica guardada até a volta`], ['pausar-so', 'pausa', 'Ninguém, a injetora fica parada', 'a meta e o hora a hora param até a volta']].map(([a, i, b, c]) => `<button class="item" data-ac="${a}"><i class="fica-i">${ic(i)}</i><span class="it-tx"><b>${b}</b><span>${c}</span></span>${ic('seta')}</button>`).join('')}</div>`, { classe: 't' + q.s.turno_id }); if (m.conf) return confirma(q, m, soma(q, m), `Parada para ${r}`, 'pausar-ok', `Confirmar e parar para ${r}`); return contagem(m, q, `Parada para ${r}`, 'A injetora fica parada até alguém voltar.', `<button class="bt primario grande" data-ac="pausar-ok">${ic('pausa')}Parar para ${r}</button>`);
    },
    fim(m) { const q = le(U.maq); if (!m.caixaOk) return janela('A última caixa já foi fechada, com etiqueta?', `<div class="col"><button class="bt primario grande" data-ac="fim-caixa" data-id="sim">Sim, já fechei</button><button class="bt grande" data-ac="fim-caixa" data-id="nao">Não, falta fechar</button>${q.pausadas.length ? `<button class="bt grande" data-ac="fim-caixa" data-id="aberta">Fica aberta para ${esc(primeiro(q.pausadas[0].operador))} continuar</button>` : ''}</div>`); if (m.conf) return confirma(q, m, soma(q, m), `Última contagem de ${esc(primeiro(q.s.operador))}`, 'fim-ok', 'Confirmar e continuar'); return contagem(m, q, `Última contagem de ${esc(primeiro(q.s.operador))}`, '', `<button class="bt primario grande" data-ac="fim-ok">Continuar</button>`); },
    /* só o que está na caixa. A produção é a do hora a hora, e fechar a caixa não mexe nela nem no relógio da próxima hora */
    caixa(m) {
      const q = le(U.maq), s = q.s, x = somaCaixa(q, m), tit = `Fechar caixa ${numCaixa(q.e)}`, ult = q.e.historico_caixas.filter(c => c.op === s.op).pop(); if (m.conf) return confirma(q, m, x, tit, 'caixa-ok', 'Confirmar e fechar');
      return janela(tit, `<h3 class="perg">Quantas injetadas contém na caixa?</h3><p class="nota desde">${ic('caixa')}<span>Só o que está <b>nesta caixa</b>${ult ? `, desde as <b>${hmd(R.ms(ult.fechado_em))}</b>` : ''}. É para a etiqueta: não soma no hora a hora.</span></p><div class="par">${campoG('inj', 'Injetadas na caixa', m.n, 'verde')}${campoG('ref', 'Refugo na caixa', int(m.r || 0), 'vermelho')}</div>${m.n == null || !x.como ? '' : `<dl class="soma"><div class="tot"><dt>Peças boas<small>é o que vai na etiqueta</small></dt><dd>${int(x.boas)}</dd></div></dl>`}<div class="par">${campoG('lote', 'Lote da borracha', esc(m.lote))}${campoG('arame', 'Lote do arame', esc(m.arame))}</div>${erro(m)}<button class="bt primario grande" data-ac="caixa-ok">Fechar caixa</button>${!m.fim && caixasDe(s.operador, R.diaDe(s)).length ? `<button class="bt grande" data-ac="etiquetas">${ic('impressora')}Reimprimir etiqueta</button>` : ''}`);
    },
    /* reimprimir. O operador vê só as caixas que ele fechou no dia. Da tela de entrada, primeiro diz quem é. O Responsável e o Admin abrem pela injetora e veem as de todos */
    etiquetas(m) {
      const t = B.agora(), hoje = R.meiaNoite(t), linha = (c, tx) => `<button class="item" data-ac="etq" data-id="${esc(c.id)}"><span class="op-num">${esc(c.caixa_num)}</span><span class="it-tx"><b>${plural(c.qtd_pecas - c.refugo, 'peça', 'peças')}, ${esc(c.peca)}</b><span>${R.ms(c.fechado_em) < hoje ? 'ontem, ' : ''}${hm(R.ms(c.fechado_em))}, ${tx}</span></span><span class="etq-bt">${ic('impressora')}<em>Reimprimir</em></span></button>`, lista = (k, l) => `<div class="lista curta etqs" data-rola="etqs-${esc(k)}">${l}</div>`;
      if (m.todas) { const q = le(m.maq), l = R.etiquetas(q.e); return janela(`Etiquetas da ${esc(q.nome)}`, `${l.length ? lista(m.maq, l.map(c => linha(c, esc(nomeCurto(c.operador)))).join('')) : `<p class="vazio">Nenhuma caixa fechada na ${esc(q.nome)} de ontem para cá.</p>`}<button class="bt grande" data-ac="etq-maq" data-id="${esc(m.maq)}">Voltar</button>`, { classe: 'alta' }); }
      if (!m.nome) { const g = quemFechou(t); return janela('Quem fechou a caixa?', g.length ? lista('quem', g.map(x => `<button class="item" data-ac="etq-quem" data-id="${esc(x.nome)}" data-dia="${x.dia}"><span class="avatar t${(operadores().find(o => o.nome === x.nome) || {}).turno_id || 1}">${esc(iniciais(x.nome))}</span><span class="it-tx"><b>${esc(x.nome)}</b><span>${plural(x.n, 'caixa', 'caixas')}, a última às ${hm(R.ms(x.ult.fechado_em))}</span></span>${ic('seta')}</button>`).join('')) : '<p class="vazio">Ninguém fechou caixa hoje.</p><button class="bt grande" data-ac="fecha">Fechar</button>', { classe: g.length ? 'alta' : '' }); }
      const l = caixasDe(m.nome, m.dia), q = m.entrou ? null : le(U.maq); return janela('Reimprimir etiqueta', `${l.length ? `<h3>${m.entrou ? `Caixas de ${esc(nomeCurto(m.nome))}` : 'Suas caixas de hoje'}</h3>${lista('eu', l.map(c => linha(c, esc(c.maquina))).join(''))}` : `<p class="vazio">Você ainda não fechou caixa hoje. Quando fechar a primeira, ela aparece aqui para reimprimir.</p>${q && q.s ? `<button class="bt primario grande" data-ac="caixa">${ic('caixa')}Fechar caixa</button>` : ''}`}${m.entrou ? '<button class="bt grande" data-ac="etiquetas">Outra pessoa</button>' : ''}`, { classe: l.length ? 'alta' : '' });
    },
    /* na tela aparece a mesma etiqueta que sai no papel. Se outro aparelho fechou caixa nesta injetora no mesmo instante, o número muda, e a que já saiu não vale */
    etiqueta(m) { const c = B.tabela('historico_caixas').find(x => x.id === m.cx), d = m.d = c ? daCaixa(c) : m.d, ce = daCentral(), bi = ce ? ce.botao(m) : { tx: 'Imprimir por este aparelho' }; return janela(m.lista ? `Etiqueta da caixa ${esc(d.num)}` : 'Caixa fechada', `${m.inj == null ? '' : `<p class="nota">${ic('certo')}<span><b>Caixa com ${plural(m.inj, 'injetada', 'injetadas')}.</b> A próxima caixa começa do zero.</span></p>`}${m.saiu && m.saiu !== d.num ? `<p class="nota atencao">${ic('alerta')}<span><b>O número mudou de ${esc(m.saiu)} para ${esc(d.num)}.</b> Rasgue a que saiu e imprima de novo.</span></p>` : ''}${m.mudou ? `<p class="nota atencao">${ic('alerta')}<span><b>A etiqueta mudou.</b> Rasgue a que está na caixa e cole esta no lugar.</span></p>` : ''}${ce ? ce.recado(m) : ''}<div class="etiqueta">${papel(d)}</div><div class="par"><button class="bt grande" data-ac="${m.lista ? 'etq-volta' : m.fim ? 'fim-depois' : 'fecha'}">${m.lista ? 'Voltar' : m.fim ? 'Continuar encerrando' : 'Fechar'}</button><button class="bt primario grande" data-ac="imprimir" ${bi.off ? 'disabled' : ''}>${bi.tx}</button></div>${bi.aqui ? '<button class="bt grande" data-ac="imprimir-aqui">Imprimir por este aparelho</button>' : ''}${m.lista ? '' : FL.erreiCaixa(m)}`); },
    chamar(m) { const q = le(U.maq); if (q.chamado) return janela('Chamado aberto', `<p class="sub">${esc(q.chamado.motivo)}${q.chamado.detalhe ? ': ' + esc(q.chamado.detalhe) : ''}. Aberto há ${dur(q.t - R.ms(q.chamado.criado_em))}, o responsável já vê no painel.</p><div class="par"><button class="bt grande" data-ac="fecha">Fechar</button><button class="bt primario grande" data-ac="resolve" data-id="${q.chamado.id}" data-maq="${q.id}">Já foi resolvido</button></div>`); return janela('Chamar responsável', `<div class="escolhas uma">${B.tabela('motivos').filter(x => x.categoria === 'chamado').sort((a, b) => a.ordem - b.ordem).map(x => `<button class="escolha${m.mot === x.texto ? ' sel' : ''}" data-ac="chamar-mot" data-id="${esc(x.texto)}">${esc(x.texto)}</button>`).join('')}</div>${m.mot ? `<textarea id="obs" placeholder="${m.mot === 'Outro' ? 'Descreva o problema' : 'Quer explicar? (opcional)'}">${esc(m.obs)}</textarea>` : ''}${erro(m)}<button class="bt primario grande" data-ac="chamar-ok" ${m.mot ? '' : 'disabled'}>${ic('sino')}Chamar</button>`); },
    parar(m) {
      const l = B.tabela('motivos').filter(x => x.categoria === 'parada' && !['Não houve parada', 'Manutenção'].includes(x.texto)).sort((a, b) => a.ordem - b.ordem);
      return janela('Ausente', `<p class="sub">${m.de ? 'Toque no motivo. O café termina agora, e o hora a hora volta a contar.' : 'Toque no motivo. O hora a hora continua contando até você voltar.'}</p><div class="escolhas motivos">${l.map(x => `<button class="escolha${m.mot === x.texto ? ' sel' : ''}" data-ac="parar-mot" data-id="${esc(x.texto)}">${esc(x.texto)}</button>`).join('')}</div>${m.mot === 'Outro' ? `<textarea id="obs" placeholder="Qual é o motivo?">${esc(m.obs)}</textarea>` : ''}${erro(m)}${m.mot === 'Outro' ? `<button class="bt primario grande" data-ac="parar-ok">${ic('ausente')}Marcar ausente</button>` : ''}`);
    },
    conserto(m) { const q = le(U.maq); if (!q.conserto) return janela('Iniciar manutenção', `<p class="sub">O cronômetro para até a máquina voltar.</p><textarea id="obs" placeholder="O que aconteceu com a máquina?">${esc(m.obs)}</textarea>${erro(m)}<button class="bt primario grande" data-ac="conserto-ok">${ic('chave')}Iniciar manutenção</button>`); const c = q.conserto; return janela('Em manutenção', `<div class="parado"><div class="parado-ic">${ic('chave', 'g')}</div><h2>${esc(c.motivo)}</h2><b class="parado-t" data-v="ha-s" data-de="${R.ms(c.iniciado_em)}">${hms(q.t - R.ms(c.iniciado_em))}</b><p>Começou às ${hm(R.ms(c.iniciado_em))}. Esse tempo não conta no desempenho.</p></div><button class="bt primario grande" data-ac="conserto-fim">${ic('certo')}Máquina voltou</button>${sai('Sair desta tela')}`, { trava: true, classe: 'conserto', semTit: true }); },
    /* a máquina parou com a pessoa nela: a mesma janela da manutenção, com o relógio grande. A diferença é que a meta continua correndo */
    parada() {
      const q = le(U.maq), p = q.parada, de = R.ms(p.iniciado_em), tudo = R.tempoParada(q.e, q.s, q.t);
      if (q.cafe) return janela('No café', `<div class="parado"><div class="parado-ic">${ic('xicara', 'g')}</div><h2>No café</h2><b class="parado-t" data-v="ha-s" data-de="${de}">${hms(q.t - de)}</b><p>Saiu às ${hm(de)}. A meta e o hora a hora estão parados até a volta.</p>${cafeTarde(q) ? `<p class="passou">O café ia até as ${hm(cafeAte(q))}. Já voltou? Toque no botão.</p>` : ''}</div><button class="bt primario grande" data-ac="volta-maq">${ic('roda')}Voltei, produzir</button><div class="par"><button class="bt grande sai" data-ac="parada-ver">Ver a produção</button>${sai('Sair')}</div>`, { trava: true, classe: 'cafezinho', semTit: true });
      return janela('Operador ausente', `<div class="parado"><div class="parado-ic">${ic('ausente', 'g')}</div><h2>${esc(R.motivoDe(p))}</h2><b class="parado-t" data-v="ha-s" data-de="${de}">${hms(q.t - de)}</b><p>Ausente da máquina desde as ${hm(de)}. O hora a hora continua contando.</p>${tudo - (q.t - de) >= MIN ? `<p>Com as outras saídas, <b>${dur(tudo)}</b> ausente neste turno.</p>` : ''}</div><button class="bt primario grande" data-ac="volta-maq">${ic('roda')}Voltei, produzir</button><div class="par"><button class="bt grande sai" data-ac="parada-ver">Ver a produção</button>${sai('Sair')}</div>`, { trava: true, classe: 'pausada', semTit: true });
    },
    resumo(m) { const vai = FL.depois(m), h = m.h, p = h.meta_hora * h.duracao_ms > 0 ? Math.round(h.injetadas * 100 / (h.meta_hora * h.duracao_ms / R.HORA)) : null, l = R.linhaPlanilha(h), q = le(U.maq); return janela(m.depois ? 'Conta fechada' : 'Turno encerrado', `${vai}<div class="res z-${X.zona(p)}">${p == null ? '' : X.medidor(p)}<b>${p == null ? '–' : p + '%'}</b><h2>${esc(h.operador)}</h2><p>${int(h.injetadas)} injetadas, ${int(h.total_produzido)} peças boas e ${int(h.refugo)} de refugo em <b>${R.horas(h.maquina_ms)}</b> de máquina${h.manutencao_ms ? `, com ${dur(h.manutencao_ms)} em manutenção` : ''}${h.paradas && h.paradas.length ? `${h.manutencao_ms ? ' e' : ', com'} ${dur(h.parada_ms)} ausente` : ''}.</p></div><details class="linha"><summary>Ver a linha que vai para a planilha</summary><dl>${R.COLUNAS.map((c, i) => `<div><dt>${esc(c)}</dt><dd>${l[i] === '' ? '–' : esc(l[i])}</dd></div>`).join('')}</dl></details><div class="col">${PAINEL.includes(U.tela) ? `<button class="bt primario grande" data-ac="inicio">${U.tela === 'responsavel' ? 'Voltar aos chamados' : 'Voltar'}</button>` : `${q.pausadas.map(x => faltaEncerrar(x, q.t) ? `<button class="bt grande" data-ac="falta-enc" data-id="${x.id}">${letra(x.turno_id)}Encerrar o turno de ${esc(primeiro(x.operador))}</button>` : q.s ? '' : `<button class="bt primario grande t${x.turno_id}" data-ac="retomar" data-para="${x.id}">${letra(x.turno_id)}${esc(primeiro(x.operador))} volta a produzir</button>`).join('')}${q.s ? `<button class="bt primario grande t${q.s.turno_id}" data-ac="fecha">${letra(q.s.turno_id)}Continuar com ${esc(primeiro(q.s.operador))}</button>` : '<button class="bt grande" data-ac="inicio">Voltar ao início</button>'}`}${FL.errei(q, 'encerrar_producao', 'desfaz', 'Encerrei sem querer', h.id)}</div>`, { trava: true }); },
    maquina(m) {
      /* duas páginas: a do turno de agora e a de todos os turnos de hoje, um embaixo do outro. pg: qual está à vista */
      const V = window.Terminal.vivo, q = le(m.id), d = V.dia(q), ts = V.turnos(q, d), c = V.deAgora(q, d, ts), duas = !c.so && ts.length > 1; /* a hora aberta é de outra pessoa (veio do aviso, do Corrigir, ou trocou quem está nela): ela está na página de todos */ if (duas && !m.pg && m.casa) { const x = achaHora(q, m.casa); if (x && !daLinha(c, x)) m.pg = 1; }
      const todos = duas && !!m.pg, dele = f => todos || c.so || (c.m || c.l).some(x => f.t < x.f && (f.t >= x.i || f.f > x.i)), s = todos ? null : q.quem, o = s && ordem(s.op);
      const resp = U.tela === 'responsavel', hoje = R.comecoDoDia(q.t), fatos = q.e.chamados.filter(c => c.status !== 'pendente' && c.resolvido_em && R.ms(c.criado_em) >= hoje).map(c => ({ t: R.ms(c.criado_em), i: 'sino', tx: c.motivo, d: `resolvido em ${dur(R.ms(c.resolvido_em) - R.ms(c.criado_em))}${c.responsavel_resolveu ? `, por ${nomeCurto(c.responsavel_resolveu)}` : ''}` })).concat(q.e.manutencoes_maquina.filter(m => m.finalizado_em && R.ms(m.iniciado_em) >= hoje).map(m => ({ t: R.ms(m.iniciado_em), f: R.ms(m.finalizado_em), i: 'chave', tx: m.motivo, d: `${dur(R.ms(m.finalizado_em) - R.ms(m.iniciado_em))} em manutenção` }))).concat(q.e.paradas_maquina.filter(p => p.finalizado_em && R.ms(p.iniciado_em) >= hoje && R.ms(p.finalizado_em) - R.ms(p.iniciado_em) >= MIN).map(p => ({ t: R.ms(p.iniciado_em), f: R.ms(p.finalizado_em), i: R.ehCafe(p) ? 'xicara' : 'ausente', tx: R.motivoDe(p), d: `${dur(R.ms(p.finalizado_em) - R.ms(p.iniciado_em))} ${R.ehCafe(p) ? `de café, com ${primeiro(p.operador)}` : `${primeiro(p.operador)} ausente`}` }))).filter(dele).sort((a, b) => a.t - b.t);
      const recado = (q.chamado ? `<p class="nota atencao">${ic('sino')}<span><b>${esc(q.chamado.motivo)}</b>${q.chamado.detalhe ? '. ' + esc(q.chamado.detalhe) : ''}. Aberto às ${hm(R.ms(q.chamado.criado_em))}.</span><button class="bt" data-ac="${resp ? 'resolver' : 'resolve'}" data-id="${q.chamado.id}" data-maq="${q.id}">${resp ? 'Resolver' : 'Resolvido'}</button></p>` : '') + (q.conserto ? `<p class="nota atencao">${ic('chave')}<span><b>${esc(q.conserto.motivo)}</b>. Parada desde ${hm(R.ms(q.conserto.iniciado_em))}.</span>${resp ? `<button class="bt" data-ac="mnt-fim" data-id="${q.id}">Máquina voltou</button>` : ''}</p>` : '') + (q.parada && resp ? `<p class="nota atencao">${ic(q.cafe ? 'xicara' : 'ausente')}<span><b>${esc(R.motivoDe(q.parada))}</b>. ${q.cafe ? 'Desde as' : 'Ausente desde as'} ${hm(R.ms(q.parada.iniciado_em))}.</span><button class="bt" data-ac="pausa-fim" data-id="${q.id}">Já voltou</button></p>` : '');
      const mapa = U.tela === 'admin' ? `<button class="bt grande" data-ac="ver-mapa" data-id="${esc(q.nome)}">${ic('quadros')}Ver no mapa de calor</button>` : '';
      return janela(esc(q.nome), `${V.faixa(q)}${recado}<div class="bl" data-bl="${q.id}" data-p="${todos ? 1 : 0}" data-n="${duas ? 2 : 1}"><div class="bl-c">${todos ? V.todos(q, m, ts) + mapa : `${V.alto(q, c, ts)}${V.numeros(q, m, c)}${mapa}${c.ps.length ? `<h3>Hora a hora</h3>${quadradinhos(q, m, null, c)}` : c.so ? '<p class="vazio">Ninguém produziu nesta injetora hoje.</p>' : ''}`}
        ${s ? `<h3>Agora na máquina</h3><dl class="fatos"><div><dt>Operador</dt><dd>${esc(nomeCurto(s.operador))}</dd></div><div><dt>Peça</dt><dd>${esc(s.peca)}</dd></div><div><dt>OP</dt><dd>${esc(s.op)}</dd></div><div><dt>Matéria-prima</dt><dd>${esc(s.material)}</dd></div><div><dt>Cavidades</dt><dd>${s.cavidades}</dd></div><div><dt>Borracha na máquina</dt><dd>${esc(borrachaEm(q, o))}</dd></div><div><dt>Lote da borracha</dt><dd>${esc(s.lote_mp)}</dd></div><div><dt>Lote do arame</dt><dd>${esc(s.lote_arame)}</dd></div><div><dt>Total da OP</dt><dd>${o ? int(o.qtd_total) : '–'}</dd></div><div><dt>Já produzido</dt><dd>${o ? int(o.qtd_total - o.qtd_restante) : '–'}</dd></div></dl>` : ''}
        ${fatos.length ? `<h3>Chamados, saídas e manutenção ${todos || c.so ? 'de hoje' : `do ${c.nome}`}</h3><ul class="fatos-l">${fatos.map(f => `<li>${ic(f.i)}<b>${hm(f.t)}</b><span>${esc(f.tx)}<small>${esc(f.d)}</small></span></li>`).join('')}</ul>` : ''}</div></div>
        ${['responsavel', 'admin'].includes(U.tela) && R.etiquetas(q.e).length ? `<button class="bt grande" data-ac="etq-todas" data-id="${q.id}">${ic('impressora')}Reimprimir etiqueta</button>` : ''}<div class="par">${q.quem && U.tela === 'admin' ? `<button class="bt primario grande" data-ac="abre-maq" data-id="${q.id}">Abrir a tela do operador</button>` : ''}<button class="bt grande" data-ac="fecha">Fechar</button></div>`, { classe: 'larga alta' });
    },
    casa(m) {
      const q = le(m.id), x = horaDa(q, m), fecha = '<button class="bt grande" data-ac="fecha">Fechar</button>'; if (!x) return janela('Hora a hora', `<p class="sub">Esta contagem não está mais nesta injetora.</p>${fecha}`);
      if (!m.ed || !contagensDe(q, x)) return janela(x.prox ? 'A hora de agora' : `Das ${tempoHora(x)}`, `${horaAberta(q, x)}${contagensDe(q, x) ? `<div class="par"><button class="bt grande" data-ac="casa-corrige">${ic('lapis')}Corrigir</button>${fecha}</div>` : fecha}`);
      const a = x.a, muito = m.conf === `${m.inj}|${m.ref}`; return janela(`Corrigir das ${tempoHora(x)}`, `<p class="nota desde">${ic('relogio')}<span>Está com <b>${plural(a.injetadas, 'injetada', 'injetadas')}</b> e <b>${int(a.refugo)}</b> de refugo. Coloque o total certo desta hora.</span></p><div class="par">${campoG('inj', 'Injetadas', int(m.inj), 'verde')}${campoG('ref', 'Refugo, em peças', int(m.ref), 'vermelho')}</div>${muito ? `<p class="nota atencao" role="alert">${ic('alerta')}<span>São ${plural(m.inj, 'injetada', 'injetadas')} e a meta desta hora era ${int(metaDa(a))}. Está certo?</span></p>` : ''}${erro(m)}<p class="dica">A mudança fica anotada para o Admin.</p><div class="par"><button class="bt grande" data-ac="casa-volta">Voltar</button><button class="bt primario grande" data-ac="casa-ok">${muito ? 'Está certo, salvar' : 'Salvar'}</button></div>`);
    },
    senha(m) { return janela('Entrar no Admin', `<form class="col" data-form="senha"><label class="cp"><span>Senha</span><input id="adm-senha" type="password" autocomplete="off" enterkeyhint="go" data-in="senha" value="${esc(m.v)}"></label>${erro(m)}<button class="bt primario grande" type="submit" ${m.indo ? 'disabled' : ''}>${ic('cadeado')}${m.indo ? 'Conferindo…' : 'Entrar'}</button></form>`); },
    ligar() { return janela('Ligar na planilha', formLigar()); },
    recusado(m) { return janela('Não foi gravado', `<p class="nota atencao">${ic('alerta')}<span>${esc(m.tx)}</span></p><p class="sub">Outra pessoa mexeu nesta injetora antes${U.tela === 'inicial' ? ', em outro aparelho.' : '. A tela já mostra como ela está agora.'}</p><button class="bt primario grande" data-ac="fecha">Entendi</button>`); }
  };
  /* a pergunta é a mesma no hora a hora, no almoço, na troca e no fim do turno: só o que fez depois da última vez que contou */
  const deAte = (q, m) => { const f = fimEm(q, m || {}); return `das ${hmd(R.contaDesde(q.e, q.s))} até ${f ? `as ${hmd(f)}` : 'agora'}`; };
  function desdeQuando(q, m) {
    const s = q.s, tr = R.emenda(s.trechos), k = tr[tr.length - 1], ult = q.e.apontamentos_hora.filter(a => a.sessao_id === s.id && R.ms(a.registrado_em) > k.i).pop(), cx = q.e.historico_caixas.some(c => c.sessao_id === s.id && R.ms(c.fechado_em) > R.contaDesde(q.e, s));
    return `<h3 class="perg">Quantas injetadas ${deAte(q, m)}?</h3><p class="nota desde">${ic('relogio')}<span>${!ult ? `É desde que ${esc(primeiro(s.operador))} ${tr.length > 1 ? 'voltou para a' : 'pegou a'} máquina.` : ult.tipo === 'caixa' ? 'As injetadas da caixa que fechou já estão contadas.' : '<b>Só o que fez depois da última contagem.</b> O que já contou não entra de novo.'}${cx ? ' O que já foi para a caixa também conta aqui.' : ''}</span></p>`;
  }
  /* no fim do turno, hora a hora e caixas têm que fechar uma com a outra */
  function foraDeCaixa(f) {
    const n = f.fora == null ? 0 : f.fora + f.inj - f.inj0; if (n < 0) return `<p class="nota atencao">${ic('alerta')}<span><b>As caixas têm ${plural(-n, 'injetada', 'injetadas')} a mais que o hora a hora.</b> Confira o total em Injetadas no turno.</span></p>`; if (!n) return ''; const q = le(U.maq), col = q.pausadas.find(p => !faltaEncerrar(p, q.t));
    return f.caixa === 'aberta' && col ? `<p class="nota">${ic('caixa')}<span><b>${plural(n, 'injetada fica', 'injetadas ficam')}</b> na caixa aberta para ${esc(primeiro(col.operador))}.</span></p>` : `<p class="nota atencao">${ic('alerta')}<span><b>${plural(n, 'injetada', 'injetadas')} sem caixa.</b> Falta fechar uma, ou contou duas vezes? Se contou a mais, corrija em Injetadas no turno.</span></p>`;
  }
  /* ---------- a contagem ----------
     O número digitado é o que fica gravado e o que aparece no quadradinho: nada é somado nem descontado. Vale para o hora a hora, o almoço, a troca e o fim do turno. Quem digitou o total
     do turno passa do que cabe no tempo, e o total menos o que já tem cabe: aí a tela pergunta qual dos dois ele é. Nada é recusado por parecer demais: a pessoa confere e confirma */
  const demais = (q, n, ate) => { const s = q.s, meta = R.metaAte(q.e, s, ate); return s.meta_hora > 0 && n - meta >= 10 && n >= meta * 1.5; };
  function soma(q, m) {
    const s = q.s, t = q.tot, T = t.injetadas, n = m.n || 0, r = m.r || 0, ate = fimEm(q, m) || q.t, x = n - T, pode = { turno: T > 0 && x >= 0, hora: true }, duvida = pode.turno && demais(q, n, ate) && !demais(q, x, ate), como = m.como && pode[m.como] ? m.como : duvida ? '' : 'hora';
    const novas = como === 'turno' ? x : como ? n : 0, ref = como === 'turno' && r >= t.refugo ? r - t.refugo : r;
    return { n, op: duvida ? ['turno', 'hora'] : [], como, novas, ref, doTurno: T, tot: T + novas, refTot: t.refugo + ref, pecas: t.pecas + novas * s.cavidades, de: R.contaDesde(q.e, s), ate, demais: como === 'hora' && demais(q, novas, ate), /* nenhuma injetada só chama a atenção se a máquina rodou */ nada: !novas && !!como && s.meta_hora * R.tempoRodando(q.e, s, R.contaDesde(q.e, s), ate) / R.HORA >= 3 };
  }
  /* A caixa é só a caixa: o que tem nela vai para a etiqueta, e a produção é a do hora a hora. O hora a hora só ajuda a desconfiar do número: se ele não cabe no que foi feito desde a
     última caixa e cabe no turno inteiro, a tela pergunta qual dos dois ele é, sem deixar nada marcado.
     O refugo é só o que a pessoa digitar: não vem nada do hora a hora, nem de quem estava na injetora antes. Não digitou, é zero, e a tela mostra o zero */
  function somaCaixa(q, m) {
    const s = q.s, ab = R.caixaAberta(q.e, s.op, s.id), T = q.tot.injetadas, tRef = q.tot.refugo, n = m.n, tem = n != null, foram = T - ab.inj, x = tem ? n - foram : 0, pode = { cx: true, turno: tem && foram !== 0 && n >= T && x > 0 }, duvida = pode.turno && demais(q, n - ab.inj, q.t) && !demais(q, n - T, q.t);
    const como = m.como && pode[m.como] ? m.como : duvida ? '' : 'cx', tot = como === 'turno' ? x : n || 0, r = m.r || 0, ref = como === 'turno' && r >= tRef ? r - tRef + ab.minhasRef : r, pecas = tot * s.cavidades;
    return { cx: true, n, op: duvida ? ['cx', 'turno'] : [], como, tot, refTot: ref, pecas, boas: Math.max(0, pecas - ref), foram, x };
  }
  const OPCOES = {
    cx: x => [`Sim, ${int(x.n)} só nesta caixa`, ''], turno: x => (x.cx ? ['Não, é o total do turno', `nesta caixa ficam ${int(x.x)}`] : ['É o total do turno', `depois das ${hmd(x.de)} foram ${int(x.n - x.doTurno)}`]), hora: x => [`Foram ${int(x.n)} depois das ${hmd(x.de)}`, `o turno fica com ${int(x.doTurno + x.n)}`]
  };
  /* o que vai ser gravado, em letra grande, antes de gravar */
  function confirma(q, m, x, tit, ac, sim) {
    /* longe: o número não cabe no tempo. Ela pode confirmar, mas o botão laranja, que se aperta sem ler, é o de corrigir */
    const hora = m.tipo === 'hora', nome = esc(primeiro(q.s.operador)), n = x.cx ? x.tot : x.novas, das = `das ${hmd(x.de)} às ${hmd(x.ate)}`, l = (a, v) => `<div><dt>${a}</dt><dd>${v}</dd></div>`, falta = x.op.length && !x.como, longe = !x.cx && !falta && (x.demais || x.nada), meta = x.cx ? 0 : Math.round(R.metaAte(q.e, q.s, x.ate));
    const fato = x.cx || falta ? '' : longe ? `São <b>${dur(x.ate - x.de)}</b> de máquina, e nesse tempo a meta é <b>${int(meta)}</b>. Confira o número.` : `Em ${dur(x.ate - x.de)} de máquina.`, perg = `Você digitou ${int(x.n)}. ${x.cx ? 'Tem tudo isso nesta caixa?' : 'O que é esse número?'}`;
    const segue = `<button class="bt ${longe ? '' : 'primario '}grande" data-ac="${ac}" ${falta ? 'disabled' : ''}>${longe ? `Está certo, ${n === 1 ? 'foi 1' : n ? `foram ${int(n)}` : 'não fez nenhuma'}` : sim}</button>`, volta = `<button class="bt ${longe ? 'primario ' : ''}grande" data-ac="corrigir">${ic('lapis')}Corrigir${longe ? ' o número' : ''}</button>`;
    return janela(tit, `${x.op.length ? `<h3>${perg}</h3><div class="escolhas uma">${x.op.map(k => { const [a, b] = OPCOES[k](x); return `<button class="escolha${x.como === k ? ' sel' : ''}" data-ac="como" data-id="${k}">${a}${b ? `<span>${b}</span>` : ''}</button>`; }).join('')}</div>` : ''}
      ${falta ? '' : `<div class="cf${longe ? ' longe' : ''}"><b>${int(n)}</b><span>${n === 1 ? 'injetada' : 'injetadas'} ${x.cx ? `na caixa ${numCaixa(q.e)}` : `de ${nome}, ${das}`}</span></div>${fato ? `<p class="nota${longe ? ' atencao' : ''}">${ic(longe ? 'alerta' : 'relogio')}<span>${fato}</span></p>` : ''}<dl class="soma">${l('Refugo', plural(x.cx ? x.refTot : x.ref, 'peça', 'peças'))}${x.cx ? l('Peças boas na etiqueta', int(x.boas)) : ''}${x.cx || hora ? '' : l('Total no turno', plural(x.tot, 'injetada', 'injetadas'))}${m.tipo === 'pausar' || m.tipo === 'trocar' ? l('Borracha que sobrou', kg(sobrou(q, m) || 0)) : ''}</dl>`}${erro(m)}
      <div class="col">${longe ? volta + segue : segue + volta}</div>`, { trava: m.cobrado, classe: `${hora ? 'alerta ' : ''}t${q.s.turno_id}` });
  }
  const numCaixa = R.proximaCaixa;
  const erro = m => (m.erro ? `<p class="erro" role="alert">${esc(m.erro)}</p>` : '');
  function contagem(m, q, tit, sub, bts) {
    const nome = esc(primeiro(q.s.operador)), fim = R.corta(q.e, q.s, q.t, R.fimDoTurno(q.s)), conta = m.tipo === 'fim' ? null : R.sobraPelaConta(q.e, q.s, fimEm(q, m) || q.t, soma(q, m).novas, pesoPeca(ordem(q.s.op))), ate = m.depois && m.depois.tipo === 'veio' ? FL.saiuAs(q, m) : passou(q.s, q.t) > 10 ? `<h3>Até que horas ${nome} produziu?</h3><div class="escolhas">${[['turno', `Até ${hmd(fim)}`, fim > R.fimDoTurno(q.s) ? 'último apontamento' : `fim do ${turnoDe(q.s).nome}`], ['agora', 'Até agora', hm(q.t)]].map(([k, a, b]) => `<button class="escolha${m.ate === k ? ' sel' : ''}" data-ac="ate" data-id="${k}">${a}<span>${b}</span></button>`).join('')}</div>` : '';
    const quilos = m.kg != null ? kg(m.kg) + (m.tipo === 'fim' ? '' : '<small>pesado</small>') : conta == null ? '<em>pesar</em>' : `${kg(conta)}<small>pela contagem</small>`;
    const dica = m.tipo === 'fim' ? 'Pese o que ficou. É aqui que a conta da borracha se acerta.' : conta == null ? 'Pese o que ficou: é com isso que a outra pessoa começa.' : m.kg != null ? 'Vale o que você pesou.' : conta <= 0 ? 'A conta deu zero. Se ainda tem borracha, alguém colocou e não lançou: toque e informe quanto tem.' : 'Não precisa pesar, sai da contagem. Se você pesou, toque e corrija.';
    return janela(tit, `${desdeQuando(q, m)}${ate}<div class="par">${campoG('inj', 'Injetadas', m.n, 'verde')}${campoG('ref', 'Refugo', int(m.r || 0), 'vermelho')}</div>${campoG('kg', 'Borracha que sobrou na máquina', quilos, 'azul')}<p class="dica">${dica}${sub ? ' ' + sub : ''}</p>${erro(m)}<div class="col">${bts}</div>`, { classe: 't' + q.s.turno_id });
  }
  /* ---------- etiqueta da caixa ----------
     Igual à que a fábrica já usa, de 100 x 70 mm: cada campo no mesmo lugar, e o QR com os mesmos dados, na mesma ordem, separados por "=":
     dia, ordem, operador, lote da borracha, lote do arame, peça, matéria-prima, quantidade e número da etiqueta. Quem já lê a de hoje lê esta */
  /* as caixas que esta pessoa fechou no dia, em qualquer injetora: são as únicas que ela reimprime */
  const naHora = (a, b) => R.ms(b.fechado_em) - R.ms(a.fechado_em), todasEtq = () => B.maquinas().flatMap(x => R.etiquetas(B.visao(x.id))), caixasDe = (nome, dia) => todasEtq().filter(c => c.operador === nome && R.diaCaixa(c) === dia).sort(naHora);
  /* quem fechou caixa hoje. Quem é da noite e acabou de sair aparece por mais quatro horas */
  const quemFechou = t => { const g = new Map(); for (const c of todasEtq().sort(naHora)) if (!g.has(c.operador)) g.set(c.operador, c); return [...g.values()].filter(c => R.diaCaixa(c) === R.diaDaMaquina(t) || t - R.ms(c.fechado_em) < 4 * R.HORA).map(c => ({ nome: c.operador, dia: R.diaCaixa(c), ult: c, n: caixasDe(c.operador, R.diaCaixa(c)).length })).sort((a, b) => a.nome.localeCompare(b.nome)); };
  const daCaixa = c => ({ peca: c.peca, material: c.material, num: c.caixa_num, operador: c.operador, qtd: c.qtd_pecas - c.refugo, em: R.ms(c.fechado_em), op: c.op, lote: c.lote_mp, arame: c.lote_arame });
  const nomeEtq = n => { const s = String(n || '').trim().replace(/\s+/g, ' ').toUpperCase(); return s.length > 24 ? nomeCurto(s) : s; }, umDado = v => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f=]/g, '').trim();
  const textoQr = d => { const x = new Date(d.em); return [p2(x.getDate()) + p2(x.getMonth() + 1) + x.getFullYear(), d.op, nomeEtq(d.operador), d.lote, d.arame, d.peca, d.material, d.qtd, d.num].map(umDado).join('='); };
  function qr(d) { try { const k = window.qrcode(0, 'M'); k.addData(textoQr(d)); k.make(); return k.createSvgTag({ scalable: true, margin: 0 }); } catch (e) { return ''; } }
  /* largura do texto em Arial, para a letra encolher em vez de um campo entrar no outro */
  const larg = s => [...String(s)].reduce((n, c) => n + (/[MWÇ@%]/.test(c) ? 0.85 : /[A-ZÀ-Ý]/.test(c) ? 0.69 : /[0-9]/.test(c) ? 0.556 : /[ .,:;/|ilI]/.test(c) ? 0.278 : c === '-' ? 0.333 : 0.54), 0), cabe = (s, mm, corpo) => { const n = larg(s) * corpo; return n > mm ? ` style="font-size:calc(var(--u)*${(corpo * mm / n).toFixed(2)})"` : ''; };
  const daCentral = () => { const c = window.Terminal.kit.central; return c && c.ligada() ? c : null; };
  const papel = d => {
    const mat = String(d.peca).toLowerCase().includes(String(d.material).toLowerCase()) ? '' : d.material, x = new Date(d.em), nome = nomeEtq(d.operador), l = (a, v, mm) => `<p><b>${a}:</b> <span${mm ? cabe(v, mm, 3.6) : ''}>${esc(v)}</span></p>`;
    return `<div class="pp"><h4${cabe(`${d.peca} ${mat}`, 60, 5.64)}>${esc(d.peca)}${mat ? ` <small>${esc(mat)}</small>` : ''}</h4><b class="pp-num">Nº:${esc(d.num)}</b><div class="pp-l">${l('OP', nome, 46)}${l('QTD', String(d.qtd))}${l('DATA', `${R.dma(d.em)} ${p2(x.getHours())}:${p2(x.getMinutes())}:${p2(x.getSeconds())}`)}${l('ARAME', d.arame, 38)}${l('Nº ORDEM', d.op, 30)}</div><div class="pp-lote${larg(d.lote) * 3.6 > 21 ? ' dois' : ''}">${l('LOTE', d.lote, larg(d.lote) * 3.6 > 21 ? 29 : 17)}</div><div class="pp-qr">${qr(d)}</div><b class="pp-limp">LIMP:<i></i></b><b class="pp-qtde">QTDE:<i></i></b></div>`;
  };
  /* ligar o aparelho: o link só é pedido na primeira vez; depois, se o código mudar, pede só o código */
  function formLigar() {
    const f = U.lg, tem = B.link(), ct = window.Terminal.kit.conta; if (B.ligado === false && ct && ct.noSafari() && !f.aqui) return `<div class="ligar-f"><p class="sub">Primeiro coloque o app na tela de início. O código você digita lá dentro.</p>${ct.PASSOS}<button class="bt" data-ac="lg-aqui">Usar aqui no Safari mesmo</button></div>`;
    return `<form class="ligar-f" data-form="ligar">${tem && !f.outra ? '' : `<label class="cp"><span>Link do App da Web</span><input id="lg-link" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://script.google.com/…/exec" data-in="lg-link" value="${esc(f.link)}"></label>`}<label class="cp"><span>${tem && !f.outra ? 'Código' : 'Código dos tablets'}</span><input id="lg-cod" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX" data-in="lg-cod" value="${esc(f.cod)}"></label>${erro(f)}<button class="bt primario grande" type="submit" ${f.indo ? 'disabled' : ''}>${ic('elo')}${f.indo ? 'Ligando…' : 'Ligar'}</button><p class="dica">${f.indo ? 'Na primeira vez a planilha monta as abas dela. Pode levar até um minuto.' : tem && !f.outra ? (B.ligado === false ? 'É o código que veio junto com o endereço.' : 'O código está na aba Ajustes da planilha.') : 'O link é o que o Google mostrou em Implantar e termina em /exec. O código está na aba Ajustes da planilha.'}${tem || f.indo ? '' : ' Se outro aparelho já está ligado, abra nele o Admin, Ajustes, Aparelhos e aponte a câmera deste para o QR.'}</p>${tem && !f.outra && B.ligado === false && !f.indo ? '<button class="en-m" type="button" data-ac="lg-outra">Usar o link de outra planilha</button>' : ''}</form>`;
  }

  /* ---------- teclado ---------- */
  /* o lote da borracha tem letra e número: quatro fileiras de dez, com o apagar no fim. A letra da matéria-prima já vem na frente, e apagar com o resto vazio tira ela também */
  const LETRAS = '1234567890QWERTYUIOPASDFGHJKL-ZXCVBNM/.', LOTE = 20, loteMP = (alvo, mat) => ({ txt: 1, abc: 1, classe: 'abc', pre: mat, ok: (v, k) => { alvo.lote = k.pre + v; alvo.erro = ''; } });
  function teclado() {
    const k = U.tec, tecla = (v, tx) => `<button class="tecla" data-ac="tecla" data-id="${v}">${tx || v}</button>`, topo = `<div class="veu" data-ac="tec-fecha"></div><div class="janela teclado${k.classe ? ' ' + k.classe : ''}" role="dialog" aria-modal="true" aria-label="${esc(k.tit)}"><header><h2>${k.passo ? `<span class="passo">${esc(k.passo)}</span>` : ''}${esc(k.tit)}</h2><button class="x" data-ac="tec-fecha" aria-label="Fechar">${ic('fecha')}</button></header>`;
    if (k.op) return `${topo}<div class="col">${k.op.map(o => `<button class="bt grande tec-op" data-ac="tec-op" data-id="${esc(o)}">${esc(o)}${k.rec && k.rec.v === o ? '<small class="rec">recomendado</small>' : ''}${k.ult === o ? '<small>igual à última</small>' : ''}</button>`).join('')}</div></div>`;
    if (k.rel) return `${topo}<div class="visor"><b>${verHora(k.v)}</b></div>${k.dica ? `<p class="dica">${esc(k.dica)}</p>` : ''}<div class="teclas">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => tecla(n)).join('')}<span></span>${tecla(0)}<button class="tecla" data-ac="tecla" data-id="apaga" aria-label="Apagar">${ic('apaga')}</button></div><button class="bt primario grande" data-ac="tec-ok">Confirmar</button></div>`;
    return `${topo}${k.rec ? `<p class="tec-rec"><span>Recomendado<small>${esc(k.rec.de)}</small></span><b>${esc(k.rec.v)}</b></p>` : ''}<div class="visor"><b${k.abc && (k.pre + k.v).length > 9 ? ` style="font-size:${(28.8 / (k.pre + k.v).length).toFixed(2)}rem"` : ''}>${esc(k.pre || '')}${esc(k.v || (k.abc ? '' : '0'))}</b>${k.un ? `<span>${k.un}</span>` : ''}</div>${k.dica ? `<p class="dica">${esc(k.dica)}</p>` : ''}${k.aviso ? `<p class="nota atencao" role="alert">${ic('alerta')}<span>${esc(k.aviso)}</span></p>` : k.ult == null ? '' : `<button class="bt igual" data-ac="tec-igual">Igual à última: <b>${esc(String(k.ult).replace('.', ','))}</b></button>`}<div class="teclas">${k.abc ? [...LETRAS].map(n => tecla(n)).join('') : `${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => tecla(n)).join('')}${k.dec ? tecla(',') : '<span></span>'}${tecla(0)}`}<button class="tecla" data-ac="tecla" data-id="apaga" aria-label="Apagar">${ic('apaga')}</button></div><button class="bt primario grande" data-ac="tec-ok">${k.aviso ? 'Está certo, confirmar' : 'Confirmar'}</button></div>`;
  }
  /* hora digitada: 933 e 0933 são 09:33, 14 é 14:00. Devolve os minutos do dia, ou nada quando não é hora */
  const partesHora = v => (/^([3-9]|2[4-9])/.test(v) ? [v.slice(0, 1), v.slice(1, 3)] : [v.slice(0, 2), v.slice(2, 4)]), verHora = v => { const [h, m] = partesHora(v); return `${h ? (/^([3-9]|2[4-9])/.test(v) ? '0' + h : h.padEnd(2, '–')) : '––'}:${m.padEnd(2, '–')}`; }, leHora = v => { const [h, m] = partesHora(v); if (!h || m.length === 1) return null; const n = Number(h) * 60 + Number(m || 0); return Number(h) < 24 && Number(m || 0) < 60 ? n : null; };
  const abreTec = o => { U.tec = Object.assign({ v: '' }, o.rel ? { max: 4, txt: 1 } : {}, o); desenha(); };
  function digita(d) { const k = U.tec; if (k.op) return; const limpa = k.aviso; k.aviso = ''; k.certo = null; if (d === 'apaga') { if (k.abc && !k.v) k.pre = ''; k.v = k.v.slice(0, -1); } else if (k.abc) { if ((k.pre + k.v).length < LOTE) k.v += d; } else if (d === ',') { if (k.dec && !k.v.includes(',')) k.v = (k.v || '0') + ','; } else if (k.v.replace(',', '').length < (k.max || 5)) { if (k.v.includes(',') && k.v.split(',')[1].length >= Number(k.dec)) return; k.v = k.v === '0' && !k.txt ? String(d) : k.v + d; } /* teclado que mora na tela: só o número muda, o resto fica parado */ if (k.dentro && !limpa) { k.mexe(k); return anota(); } desenha(); }
  function campoTec(campo) {
    if (FL.tec[campo.split(':')[0]]) return FL.tec[campo.split(':')[0]](campo.split(':')[1]); const m = U.m, c = U.c, f = U.enc, num = (tit, ok, o) => abreTec(Object.assign({ tit, ok }, o)), pre = mat => String(mat || '').charAt(0).toUpperCase() + '-';
    const grava = (alvo, k) => v => { alvo[k] = v; alvo.erro = ''; };
    if (campo === 'cav') { const q = le(U.maq); return num('Cavidades ativas no molde', async v => { if (v > 0) avisa(await B.rpc('ajustar_producao', { maquina: q.nome, sessao: q.s.id, cavidades: v })); }, { max: 2 }); }
    if (campo === 'peso') { const q = le(U.maq), base = pesoPeca(ordem(q.s.op)), usa = R.pesoEm(q.e, q.s, q.t, base); return num('Peso de uma injetada', async v => { if (v > 0 && !avisa(await B.rpc('ajustar_producao', { maquina: q.nome, sessao: q.s.id, kg_injetada: v / 1000, kg_peca: base }))) toast(`A partir de agora a conta usa ${int(v)} g por injetada.`); }, { un: 'g', max: 4, dica: `${plural(q.s.cavidades, 'peça', 'peças')} e a rebarba, tudo junto na balança.${usa ? ` Até agora a conta usava ${int(usa * q.s.cavidades * 1000)} g.` : ''}` }); }
    if (U.tela === 'confirmar' && !m) return { kg: () => num('Borracha na máquina', grava(c, 'kg'), { dec: 1, un: 'kg' }), lote: () => abreTec(Object.assign({ tit: 'Lote da borracha' }, loteMP(c, pre(U.ordem.materia_prima)))), arame: () => num('Lote do arame', v => { c.arame = v; }, { txt: 1 }) }[campo]();
    if (campo.startsWith('enc-')) { const k = campo.slice(4), n = { inj: 'Injetadas no turno', ref: 'Refugo no turno', cav: 'Cavidades', usado: 'Borracha usada', sobra: 'Borracha que sobrou', arame: 'Refugo de arame' }[k]; return num(n, v => { f[k] = v; if (k === 'inj' || k === 'cav') f.pecas = f.inj * f.cav; if (k === 'ref' && v > 0 && f.motref === 'Sem Refugo') f.motref = ''; if (k === 'ref' && !v) f.motref = 'Sem Refugo'; }, k === 'usado' || k === 'sobra' ? { dec: 1, un: 'kg' } : {}); }
    if (!m) return; const q = le(U.maq);
    const cx = m.tipo === 'caixa', casa = m.tipo === 'casa', poe = k => v => { m[k] = v; m.como = ''; m.erro = ''; };
    return { inj: () => num(cx ? 'Quantas injetadas contém na caixa?' : casa ? 'Injetadas' : `Injetadas ${deAte(q, m)}`, poe(casa ? 'inj' : 'n'), m.tipo === 'hora' ? { dica: ultimasHoras(q) } : {}), ref: () => num(cx ? 'Refugo na caixa, em peças' : 'Refugo, em peças', poe(casa ? 'ref' : 'r')), kg: () => num('Borracha que sobrou', grava(m, 'kg'), { dec: 1, un: 'kg' }), lote: () => abreTec(Object.assign({ tit: 'Lote da borracha' }, loteMP(m, pre(q.s.material)))), arame: () => num('Lote do arame', v => { m.arame = v; }, { txt: 1 }) }[campo]();
  }

  /* ---------- o que cada toque faz ---------- */
  const hist = []; function vai(tela, limpa) { if (!['producao', 'encerrar'].includes(tela)) U.visita = null; if (!LANCA.includes(tela)) U.lanca = null; if (limpa) hist.length = 0; else if (U.tela !== tela && U.tela !== 'entrada') hist.push(U.tela); U.tela = tela; U.m = null; U.tec = null; paraAlarme(); desenha(true); if (['aovivo', 'responsavel', 'admin', 'producao'].includes(tela)) B.tentar(); }
  const avisa = r => { if (r && r.error) { toast(r.error.message); return true; } return false; };
  /* o teclado que mora na tela da coleta sai quando uma janela abre por cima: com os dois, a janela ficava inerte junto com a tela e nada mais respondia */
  const abre = (tipo, d) => { if (U.tec && U.tec.dentro) U.tec = null; U.m = Object.assign({ tipo }, d); desenha(); };
  const nova = d => Object.assign({ inj: 0, ref: 0, n: null, r: null, como: '', kg: null, obs: '', erro: '' }, d);
  const novaFim = d => nova(Object.assign({ n: recem(le(U.maq)) }, d));
  /* responsável, Admin e Ao vivo abrem a tela do operador de visita: o aparelho não vira o tablet da injetora, a hora não é cobrada, e a seta volta para onde a pessoa estava */
  const PAINEL = ['responsavel', 'admin', 'aovivo'], olhando = () => (PAINEL.includes(U.tela) ? { de: U.tela, hist: hist.slice() } : null);
  /* a produção que o aparelho segue passa a ser a desta injetora. Sem esquecer a de antes, ele achava que ela tinha mudado de injetora e voltava sozinho para a tela do outro tablet */
  function abreMaquina(id) { const comeca = U.tela === 'confirmar'; U.visita = comeca ? U.visita : olhando() || (mesa() && dono() !== id ? { de: 'inicial', hist: [] } : null); U.ses = U.sumiu = null; if (!U.visita) { U.abriu = true; memo.grava('maq', id); memo.grava('casa', id); memo.grava('ses', null); memo.grava('fora', null); } U.maq = id; vai('producao', true); }
  /* a janela que cobra não fecha, mas nunca prende: sempre dá para sair da tela */
  const presa = () => U.m && (U.m.cobrado || (U.m.tipo === 'conserto' && U.tela === 'producao' && !!le(U.maq).conserto));
  /* a borracha que sobrou: a que a pessoa pesou, ou a que sai da contagem */
  const sobrou = (q, m) => (m.kg != null ? m.kg : R.sobraPelaConta(q.e, q.s, fimEm(q, m) || q.t, soma(q, m).novas, pesoPeca(ordem(q.s.op))));
  function pesada(q, m) { if (m.n == null || sobrou(q, m) != null) return true; m.erro = 'Pese a borracha que sobrou na máquina.'; m.conf = false; desenha(); return false; }
  /* antes de gravar um total, a pessoa vê o que vai entrar e confirma. No hora a hora e no fim do turno, só quando o número foge do comum */
  function conferiu(q, m, sempre) {
    const diz = tx => { m.erro = tx; m.conf = false; desenha(); return false; }, sh = semHora(q, m); if (sh) return diz(sh); if (m.n == null) return diz(DIGITE); const x = soma(q, m);
    if (x.como && x.refTot > x.pecas) return diz(`Refugo maior que a produção: são ${plural(x.pecas, 'peça', 'peças')} ao todo.`); if (!m.conf && (sempre || x.op.length || x.demais || x.nada)) { m.conf = true; m.como = x.op.length ? '' : x.como; m.erro = ''; desenha(); return false; } if (!x.como) return false; m.inj = x.novas; m.ref = x.ref; return true;
  }
  const DIGITE = 'Digite quantas injetadas fez. Se não fez nenhuma, digite 0.', /* contou agora há pouco e já vai parar: o que falta contar é quase sempre nada */ recem = q => (q.s && q.t - R.contaDesde(q.e, q.s) < 3 * MIN ? 0 : null);
  function conferiuCaixa(q, m, x) {
    const diz = tx => { m.erro = tx; m.conf = false; desenha(); return false; }; if (!(m.n > 0)) return diz('Digite quantas injetadas a caixa contém.'); if (x.como && x.refTot > x.pecas) return diz(`Refugo maior que a caixa: são ${plural(x.pecas, 'peça', 'peças')}.`);
    if (!m.conf) { m.conf = true; m.como = x.como; m.erro = ''; desenha(); return false; } return !!x.como;
  }
  /* fecha a contagem de quem está rodando; devolve false se a regra recusar */
  const semHora = (q, m) => (passou(q.s, q.t) > 10 && !m.ate && m.saiu == null ? `Diga até que horas ${primeiro(q.s.operador)} produziu.` : ''), fimEm = (q, m) => (m.saiu != null ? R.corta(q.e, q.s, q.t, m.saiu) : passou(q.s, q.t) > 10 && m.ate === 'turno' ? R.corta(q.e, q.s, q.t, R.fimDoTurno(q.s)) : null);
  /* corrigiram ou apagaram uma hora com a tela de encerrar aberta: o total daqui acompanha, e a pessoa fica sabendo */
  function segueTotal(f, t) { const b = f.base, d = { inj: t.injetadas - b.injetadas, ref: t.refugo - b.refugo, pecas: t.pecas - b.pecas }; if (!d.inj && !d.ref && !d.pecas) return; for (const k in d) f[k] = Math.max(0, f[k] + d[k]); if (f.inj0 != null) f.inj0 += d.inj; if (!f.ref) f.motref = 'Sem Refugo'; else if (f.motref === 'Sem Refugo') f.motref = ''; f.base = { injetadas: t.injetadas, refugo: t.refugo, pecas: t.pecas }; if (d.inj) setTimeout(() => toast(`O total mudou para ${plural(f.inj, 'injetada', 'injetadas')}: corrigiram uma hora deste turno.`, 6000), 0); }
  /* o que vai para a tela de encerrar. Quem está em pausa já contou e já pesou: o turno fecha na hora em que parou */
  function fechamento(q, s, m, fim) {
    const viva = s.situacao === 'rodando', ate = viva ? fim || q.t : R.ms(s.pausada_em), tot = R.totais(q.e, s.id), inj = tot.injetadas + m.inj, ref = tot.refugo + m.ref, exFora = FL.foraDoTurno(turnoDe(s), R.diaDe(s), s.trechos[0].i, ate);
    /* o que foi pausado de verdade já responde a pergunta da parada. Toque sem querer, de menos de um minuto, não conta */
    const pausas = R.pausasDe(q.e, s, ate), motivos = new Set(B.tabela('motivos').filter(x => x.categoria === 'parada').map(x => x.texto)), pri = pausas.length ? pausas[0][0] : null;
    return { id: s.id, base: { injetadas: tot.injetadas, refugo: tot.refugo, pecas: tot.pecas }, inj, ref, cav: s.cavidades, pecas: tot.pecas + m.inj * s.cavidades, motref: ref ? '' : 'Sem Refugo', motrefTxt: '', usado: viva ? R.kgUsado(s, m.kg) : R.kgUsado(s), sobra: viva ? m.kg : (s.borracha.filter(b => b.tipo === 'sobrou').pop() || { kg: 0 }).kg, arame: 0, maquinaMs: R.somaTrechos(q.e, s, ate, 'maquina'), mntMs: R.tempoConserto(q.e, s, ate), pausas, parMs: R.tempoParada(q.e, s, ate), exFora, he: FL.passouDoTurno(exFora) ? '' : 'nao', ex: [], parada: pri ? (motivos.has(pri) ? pri : 'Outro') : q.e.manutencoes_maquina.some(x => x.sessao_id === s.id) ? 'Manutenção' : 'Não houve parada', paradaTxt: pri && !motivos.has(pri) ? pri : '', lib1: null, lib2: null, fim: viva ? fim : null, ate: viva ? fim : ate };
  }
  /* turnos que passaram do horário e ninguém encerrou, para o responsável cobrar */
  const esquecidos = () => { const t = B.agora(); return B.maquinas().flatMap(m => B.visao(m.id).producoes_ativas.filter(s => (s.situacao === 'rodando' ? largou(s, t, B.visao(m.id)) : passou(s, t) >= 10)).map(s => ({ maq: m.id, nome: m.nome, s, passou: passou(s, t) }))); };
  async function pausa(q, m) {
    const sh = semHora(q, m); if (sh) { m.erro = sh; desenha(); return false; }
    const base = pesoPeca(ordem(q.s.op)), pesou = m.kg != null, sob = pesou ? m.kg : R.sobraPelaConta(q.e, q.s, fimEm(q, m) || q.t, m.inj, base); if (sob == null) { m.erro = 'Pese a borracha que sobrou na máquina.'; desenha(); return false; }
    m.sob = sob;
    const r = await B.rpc('pausar_producao', { maquina: q.nome, sessao: q.s.id, injetadas: m.inj, refugo: m.ref, para: m.vai || undefined, kg_sobra: sob, pesou, fim_em: fimEm(q, m) ? R.iso(fimEm(q, m)) : undefined, kg_peca: base }); if (r.error) { m.erro = r.error.message; desenha(); return false; } return true;
  }
  async function volta(id, sid) { adota([sid]); const e = B.visao(id), s = R.sessao(e, sid), sob = R.sobraNaMaquina(e), lote = ultimoLote(e); const r = await B.rpc('retomar_producao', { maquina: e.maquina, sessao: sid, kg: sob || 0, pesou: false, lote_mp: lote.mp, lote_arame: lote.ar }); if (avisa(r)) return false; toast(`${primeiro(s.operador)} voltou a produzir na ${e.maquina}.`); return true; }
  function ultimoLote(e) { const l = e.producoes_ativas.map(p => ({ t: p.trechos[p.trechos.length - 1].f || Infinity, mp: p.lote_mp, ar: p.lote_arame })).concat(e.historico_turnos.map(h => ({ t: R.ms(h.finalizado_em), mp: h.lote_fim || h.lote_mp, ar: h.lote_arame }))).sort((a, b) => a.t - b.t).pop(); return l || {}; }
  function preparaNovo(op, de, deixou) { const e = B.visao(U.maq), base = de; U.operador = op; U.turno = op.turno_id; U.ordem = ordem(base.op); const l = ultimoLote(e); U.c = { maq: U.maq, de: de.operador, deixou, kg: deixou, lote: l.mp || base.lote_mp, arame: l.ar || base.lote_arame, cav: base.cavidades }; hist.length = 0; hist.push('producao'); U.tela = 'confirmar'; U.m = null; desenha(true); }
  /* ---------- manutenção e chamado andam juntos ----------
     Resolver de um lado some do outro: a injetora que volta fecha o chamado que era dela, e o chamado resolvido pelo responsável tira a injetora da manutenção.
     É o mesmo assunto quando o motivo fala da máquina ou do molde, ou quando os dois foram abertos com até 15 minutos de diferença */
  const daMaquina = (c, m) => !!c && !!m && (/manuten|maquina|injetora|quebr|molde|mecan|eletric/.test(`${c.motivo} ${c.detalhe || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()) || Math.abs(R.ms(c.criado_em) - R.ms(m.iniciado_em)) <= 15 * MIN);
  async function maquinaVoltou(q, quem) {
    const c = q.conserto, t = R.iso(B.agora()), abertos = q.e.chamados.filter(x => x.status === 'pendente' && daMaquina(x, c)); if (!c) return false; if (avisa(await B.from('manutencoes_maquina').update({ finalizado_em: t }).eq('id', c.id))) return false;
    if (q.e.situacao_manual === 'manutencao') await B.from('maquinas').update({ situacao_manual: null }).eq('id', q.id); for (const x of abertos) if (B.visao(q.id).chamados.some(y => y.id === x.id && y.status === 'pendente')) await B.from('chamados').update({ status: 'concluido', resolvido_em: t, responsavel_resolveu: quem }).eq('id', x.id); return true;
  }
  /* ---------- meta mudada na ordem ----------
     A produção guarda a meta de quando a pessoa começou. Mudou na ordem, pelo Admin ou direto na planilha, quem está com ela aberta passa para a nova. Só se confere logo
     depois de a planilha responder: um aparelho com cadastro velho não pode desfazer a mudança. Ordem sem meta não apaga a que já valia */
  B.aoConferir(() => { if (!B.pronto) return; for (const m of B.maquinas()) for (const s of B.visao(m.id).producoes_ativas) { const o = ordem(s.op); if (o && o.meta_hora > 0 && o.meta_hora !== s.meta_hora) B.rpc('ajustar_producao', { maquina: m.nome, sessao: s.id, meta_hora: o.meta_hora }); } });
  let metaVista = null;
  function avisaMeta(s) { const v = metaVista; metaVista = s && { id: s.id, m: s.meta_hora }; if (v && s && v.id === s.id && v.m !== s.meta_hora) toast(`A meta desta ordem mudou: agora são ${int(s.meta_hora)} por hora.`, 6000); }
  /* ---------- pausa ----------
     Na tela: botão 'Ausente', estado 'Operador ausente'. Foi ao banheiro, saiu da máquina: tem operador, e o hora a hora continua contando.
     A máquina parou e a pessoa continua com ela. A meta corre, então a porcentagem cai sozinha; o que a pausa guarda é o motivo e o tempo */
  /* já estava parada por outra coisa quando a janela abriu (foi para o café no meio da pausa, ou voltou do café e achou a máquina parada): aquela acaba agora e esta começa.
     Se quem parou foi outro aparelho, com a janela já aberta aqui, fica a dele */
  async function comecaPausa(motivo, detalhe) { const q = le(U.maq), de = U.m && U.m.de; if (!q.s) return; if (q.parada && q.parada.id === de && !(await acabaPausa(q))) return; if (avisa(await B.rpc('parar_maquina', { maquina: q.nome, sessao: q.s.id, motivo, detalhe }))) return; U.m = null; desenha(); }
  /* voltou: vale a hora do toque, sem perguntar. Se tocou tarde, o horário certo se acerta em Corrigir */
  async function acabaPausa(q) { return !q.parada || !avisa(await B.rpc('voltar_maquina', { maquina: q.nome, parada: q.parada.id })); }
  function lembraEncerrar(id) { if (U.tela !== 'producao') return; const q = le(U.maq), p = q.pausadas.find(x => (!id || x.id === id) && faltaEncerrar(x, q.t)); if (p && !U.m) abre('falta', { id: p.id, auto: true }); }
  const AC = {
    iniciar: () => vai('modo'), inicio: () => { const v = U.visita; U.filtro = null; if (v) { U.maq = memo.le('maq'); vai(v.de, true); hist.push(...v.hist); return; } if (U.tela === 'producao') memo.grava('fora', '1'); avisou = B.agora(); vai('inicial', true); }, voltar: () => { const p = hist.pop() || 'inicial'; if (!['producao', 'encerrar'].includes(p)) U.visita = null; if (!LANCA.includes(p)) U.lanca = null; U.tela = p; U.m = null; desenha(true); }, 'modo-operador': () => vai('turno'), 'modo-aovivo': () => vai('aovivo'), 'sai-vivo': () => { hist.length = 0; U.tela = 'modo'; hist.push('inicial'); B.sairAdmin(); desenha(true); },
    'modo-resp': () => vai('responsavel'), 'modo-admin': () => (B.senha ? vai('admin') : (abre('senha', { v: '', erro: '', indo: false }), foca('#adm-senha'))), turno: b => { U.turno = Number(b.dataset.id); vai('operador'); },
    operador: b => { const o = operadores().find(x => x.id === b.dataset.id), ab = abertasDe(o.id); U.operador = o; if (U.lanca) { U.busca = ''; return vai('op'); } /* a conta dela já está aberta neste tablet: entra direto. Se saiu pela casinha e escolheu o nome de novo, ou se está aberta em outra injetora, pergunta */ if (ab.length === 1 && ab[0].maq === daqui() && !memo.le('fora')) return abreMaquina(ab[0].maq); if (ab.length) return abre('qual', { pessoa: { id: o.id, nome: o.nome, turno_id: o.turno_id } }); U.busca = ''; vai('op'); },
    op: b => { U.ordem = ordem(b.dataset.id); if (U.lanca) return FL.lanca(); /* onde a peça já está. Se lá tem gente e a injetora deste tablet está livre, é nela que a pessoa vai começar */ const na = ondeEsta(U.ordem)[0], eu = daqui(), livre = eu && B.maquinas().some(x => x.id === eu) && !le(eu).s, z = na && (na.id === eu || !livre || !le(na.id).s) ? na.id : livre ? eu : null; U.c = { maq: z, kg: null, lote: '', arame: '', cav: U.ordem.cavidades }; vai('confirmar'); }, maq: b => { U.c.maq = b.dataset.id; desenha(); },
    /* só o Admin abre a tela do operador. O responsável e quem está no Ao vivo só olham */ 'abre-maq': b => { if (U.tela !== 'responsavel' && U.tela !== 'aovivo') abreMaquina(b.dataset.id); },
    async comecar() {
      const c = U.c, o = U.ordem, p = U.operador, tu = R.turnoPorId(p.turno_id), falta = !c.maq ? 'Escolha a injetora.' : c.kg == null ? 'Pese a borracha que está na máquina.' : !c.lote ? 'Informe o lote da borracha.' : !c.arame ? 'Informe o lote do arame.' : FL.jaFalta(c); if (falta) return toast(falta);
      const r = await B.rpc('iniciar_producao', Object.assign(FL.jaVai(c, o), { maquina: B.maquinas().find(m => m.id === c.maq).nome, op_id: o.id, op: o.op, peca: o.peca, material: o.materia_prima, cavidades: c.cav, meta_hora: o.meta_hora, operador_id: p.id, operador: p.nome, turno_id: tu.id, turno: tu.nome, lote_mp: c.lote, lote_arame: c.arame, kg: c.kg, pesou: !c.de || c.kg !== c.deixou, recebeu_de: c.de || null }));
      if (avisa(r)) return; const de = c.de; abreMaquina(c.maq); lembraEncerrar(); toast(de ? `Agora é a produção de ${primeiro(p.nome)}. A de ${primeiro(de)} ficou guardada.` : 'Produção iniciada.');
    },
    hora: () => abre('hora', nova()), 'foi-embora': () => { paraAlarme(); abre('fim', novaFim({ caixaOk: false })); },
    'hora-voltou': b => { U.m.voltou = b.dataset.id; U.m.erro = ''; desenha(); },
    async 'hora-ok'() { const m = U.m, q = le(U.maq), x = soma(q, m); if (m.n == null) { m.erro = DIGITE; return desenha(); } if (q.parada && !m.voltou) { m.erro = q.cafe ? 'Diga se já voltou do café.' : 'Diga se já voltou.'; return desenha(); } if (!m.conf && (x.op.length || x.demais || x.nada)) { m.conf = true; m.como = x.op.length ? '' : 'hora'; m.erro = ''; return desenha(); } if (!x.como) return; if (m.voltou === 'sim' && !(await acabaPausa(q))) return; const sid = q.s.id, r = await B.rpc('apontar', { maquina: q.nome, sessao: q.s.id, injetadas: x.novas, refugo: x.ref, motivo: m.obs.trim() }); if (r.error) { m.erro = r.error.message; m.conf = false; return desenha(); } paraAlarme(); const e = B.visao(U.maq), z = R.sessao(e, sid), k = z && R.casas(e, sid, z.trechos, INTERVALO()), c = k && k.feitas.slice(-1)[0]; /* contou no meio da hora: ela ainda não fechou, então não tem resultado */ if (!c || k.aberta) { U.m = null; if (k && k.aberta) toast(`${plural(x.novas, 'injetada anotada', 'injetadas anotadas')}. ${x.novas === 1 ? 'Entra' : 'Entram'} na hora que fecha às ${hm(q.t + faltaHora(q))}.`, 6000); return desenha(); } abre('resultado', { inj: c.injetadas, novas: x.novas, ms: c.duracao_ms, meta: c.meta_hora * c.duracao_ms / R.HORA, p: X.pctDe(c) }); },
    trocar: b => { const q = le(U.maq), para = b.dataset.para || null; if (para && !q.s) return AC.retomar(b); if (para && FL.volta(q, para)) return; abre('trocar', nova({ n: recem(q), passo: para ? 'conta' : 'quem', modo: b.dataset.modo || 'pessoa', vai: U.m && U.m.tipo === 'pausar' ? U.m.vai : q.cafe ? 'café' : '', para, novo: null, turno: turnoSugerido(q.t, (q.s || q.quem).turno_id) })); },
    'troca-turno': b => { U.m.turno = Number(b.dataset.id); desenha(); },
    'troca-volta': b => { const q = le(U.maq); if (!q.s) return AC.retomar({ dataset: { para: b.dataset.id } }); if (FL.volta(q, b.dataset.id)) return; Object.assign(U.m, { passo: 'conta', para: b.dataset.id, novo: null }); desenha(); },
    'troca-novo': b => { const q = le(U.maq), o = operadores().find(x => x.id === b.dataset.id); if (!b.dataset.sabe && FL.outra(o)) return; if (!q.s) { const u = q.quem, sob = u.borracha.filter(x => x.tipo === 'sobrou').pop(); return preparaNovo(o, u, sob ? sob.kg : 0); } Object.assign(U.m, { passo: 'conta', novo: o.id, para: null }); desenha(); },
    async 'troca-ok'() { const m = U.m, q = le(U.maq), sai = q.s, dest = m.para, novo = m.novo && operadores().find(o => o.id === m.novo); if (!pesada(q, m) || !conferiu(q, m, true) || !(await pausa(q, m))) return; const sobra = m.sob; U.m = null; if (dest) { await volta(U.maq, dest); desenha(true); lembraEncerrar(sai.id); } else preparaNovo(novo, sai, sobra); },
    borracha: () => abre('borracha', {}), ate: b => { U.m.ate = b.dataset.id; U.m.erro = ''; desenha(); }, falta: b => abre('falta', { id: b.dataset.id }),
    'falta-enc': b => { const id = b.dataset.maq || U.maq, q = le(id), s = R.sessao(q.e, b.dataset.id), de = U.tela; if (!s) return toast('Esse turno já foi encerrado.'); U.visita = olhando() || U.visita; U.maq = id; /* a janela abre por cima do painel, sem passar pela tela do operador */ if (s.situacao === 'rodando') return abre('fim', novaFim({ caixaOk: false, de })); U.enc = Object.assign(fechamento(q, s, { inj: 0, ref: 0 }), { de }); vai('encerrar'); },
    pausar: () => { const q = le(U.maq); abre('pausar', nova({ passo: 'quem', vai: qualParada(q.s, q.t), de: q.parada ? q.parada.id : null })); }, 'pausar-vai': b => { U.m.vai = b.dataset.id; desenha(); }, 'pausar-so': () => (U.m.vai === 'café' ? comecaPausa('Café', '') : abre('pausar', nova({ n: recem(le(U.maq)), vai: U.m.vai }))), async 'pausar-ok'() { const q = le(U.maq), m = U.m; if (pesada(q, m) && conferiu(q, m, true) && (await pausa(q, m))) { U.m = null; desenha(true); } }, como: b => { U.m.como = b.dataset.id; U.m.erro = ''; desenha(); }, corrigir: () => { U.m.conf = false; U.m.erro = ''; desenha(); },
    async retomar(b) { const id = U.maq; if (FL.volta(le(id), b.dataset.para)) return; U.m = null; await volta(id, b.dataset.para); if (U.tela !== 'producao') vai('producao', true); else desenha(true); },
    encerrar: () => abre('fim', novaFim({ caixaOk: false })), 'fim-caixa': b => { if (b.dataset.id === 'nao') { const q = le(U.maq); return abre('caixa', novaCaixa(q, { depois: U.m.depois, de: U.m.de, saiu: U.m.saiu })); } U.m.caixaOk = b.dataset.id; desenha(); }, 'fim-depois': () => abre('fim', novaFim(Object.assign({ caixaOk: 'sim' }, U.m.fim))),
    'fim-ok'() {
      const m = U.m, q = le(U.maq), s = q.s, dentro = R.tetoBorracha(q.e, s); m.erro = semHora(q, m) || (m.n == null ? DIGITE : m.kg == null ? 'Pese a borracha que sobrou na máquina.' : m.kg > dentro + 0.05 ? `Sobrou mais do que entrou (${kg(dentro)}). Confira o peso.` : ''); if (m.erro) { m.conf = false; return desenha(); } if (!conferiu(q, m)) return;
      U.enc = Object.assign(fechamento(q, s, m, fimEm(q, m)), { de: m.de, depois: m.depois, fora: R.caixaAberta(q.e, s.op).inj + m.inj, inj0: q.tot.injetadas + m.inj, caixa: m.caixaOk }); vai('encerrar');
    },
    async 'enc-ok'() {
      const f = U.enc, id = U.maq, v = U.visita, q = le(id), falta = f.ref > 0 && !f.motref ? 'Escolha o motivo do refugo.' : f.motref === 'Outro' && !f.motrefTxt.trim() ? 'Escreva o motivo do refugo.' : FL.extraFalta(f) || (f.parada === 'Outro' && !f.paradaTxt.trim() ? 'Escreva o que parou a máquina.' : !f.lib1 || !f.lib2 ? 'Marque as duas liberações.' : ''); if (falta) return toast(falta);
      const r = await B.rpc('encerrar_producao', { maquina: q.nome, sessao: f.id, base: f.base, fechamento: { injetadas: f.inj, refugo: f.ref, cavidades: f.cav, qtd_pecas: f.pecas, motivo_refugo: f.motref, motivo_refugo_detalhe: f.motref === 'Outro' ? f.motrefTxt.trim() : '', material: R.sessao(q.e, f.id).material, peso_mp: f.usado, peso_sobra_mp: f.sobra, refugo_arame: f.arame, ...FL.extraVai(f), motivo_parada: f.parada, parada_detalhe: f.parada === 'Outro' ? f.paradaTxt.trim() : '', liberacao1: f.lib1, liberacao2: f.lib2 }, fim_em: f.fim ? R.iso(f.fim) : undefined, pesou: true, kg_peca: pesoPeca(ordem(R.sessao(q.e, f.id).op)) }); if (avisa(r)) return;
      /* ao gravar, a tela já largou a injetora que ficou sem produção: o resumo ainda é dela */
      U.maq = id; U.visita = v; const h = B.visao(id).historico_turnos.find(x => x.id === f.id); if (f.depois && FL.segue(f, h)) return; hist.length = 0; U.tela = PAINEL.includes(f.de) ? f.de : B.visao(U.maq).producoes_ativas.length ? 'producao' : U.visita ? U.visita.de : 'inicial'; U.enc = null; abre('resumo', { h, depois: f.depois }); desenha(true);
    },
    caixa: () => abre('caixa', novaCaixa(le(U.maq))),
    etiquetas: () => { const q = U.tela === 'producao' && U.maq ? le(U.maq) : null, s = q && (q.s || q.quem); abre('etiquetas', s ? { nome: s.operador, dia: R.diaDe(s) } : {}); }, 'etq-quem': b => abre('etiquetas', { nome: b.dataset.id, dia: Number(b.dataset.dia), entrou: true }), 'etq-todas': b => abre('etiquetas', { todas: true, maq: b.dataset.id }), 'etq-maq': b => abre('maquina', { id: b.dataset.id }), 'etq-volta': () => abre('etiquetas', U.m.lista),
    etq: b => { const { nome, dia, entrou, todas, maq } = U.m, c = B.maquinas().flatMap(x => R.etiquetas(B.visao(x.id))).find(x => x.id === b.dataset.id); if (c) abre('etiqueta', { cx: c.id, d: daCaixa(c), lista: { nome, dia, entrou, todas, maq } }); },
    async 'caixa-ok'() {
      const m = U.m, q = le(U.maq), s = q.s; const x = somaCaixa(q, m); if (!conferiuCaixa(q, m, x)) return;
      const r = await B.rpc('fechar_caixa', { maquina: q.nome, sessao: s.id, so: true, injetadas: x.tot, refugo: x.refTot, /* mudou o lote que veio: com um lote só, é o que está em uso que estava errado; com dois, é só desta caixa */ ...(m.lote !== m.lote0 && !m.lote0.includes(R.SEPARA) ? { lote_mp: m.lote } : { lote_caixa: m.lote }), lote_arame: m.arame }); if (r.error) { m.erro = r.error.message; m.conf = false; return desenha(); }
      const c = B.visao(U.maq).historico_caixas.slice(-1)[0]; abre('etiqueta', { fim: m.fim, inj: c.injetadas, cx: c.id, d: daCaixa(c) });
    },
    /* com a Central de Impressão ligada no Admin, a etiqueta sai direto na impressora; sem ela, ou se ela falhar, abre a janela de impressão do aparelho */
    imprimir: () => { const ce = daCentral(); if (ce) ce.manda(U.m); else AC['imprimir-aqui'](); }, 'imprimir-aqui': () => { const m = U.m; $('#papel').innerHTML = papel(m.d); m.saiu = m.d.num; window.print(); },
    chamar: () => abre('chamar', { mot: '', obs: '', erro: '' }), 'chamar-mot': b => { U.m.mot = b.dataset.id; desenha(); },
    async 'chamar-ok'() { const m = U.m, q = le(U.maq); if (m.mot === 'Outro' && !m.obs.trim()) { m.erro = 'Descreva o problema.'; return desenha(); } if (avisa(await B.from('chamados').insert({ sessao_id: q.s.id, maquina: q.nome, motivo: m.mot, detalhe: m.obs.trim() || null, turno: q.s.turno, operador: q.s.operador }))) return; U.m = null; toast('Chamado enviado. O responsável já vê no ao vivo.'); desenha(); },
    async resolve(b) { const c = B.tabela('chamados').find(x => x.id === b.dataset.id), q = c && le(B.idDe(c.maquina)), quem = (B.resp && B.resp.nome) || (B.tabela('responsaveis').find(r => turnosDeAgora(B.agora()).some(t => t.id === r.turno_id)) || {}).nome || 'Responsável', junto = !!q && daMaquina(c, q.conserto); if (avisa(await B.from('chamados').update({ status: 'concluido', resolvido_em: R.iso(B.agora()), responsavel_resolveu: quem }).eq('id', b.dataset.id))) return; if (junto) await maquinaVoltou(q, quem); toast(junto ? `Resolvido, e a ${q.nome} saiu da manutenção.` : 'Chamado resolvido.'); if (U.m && U.m.tipo === 'chamar') U.m = null; desenha(); },
    /* a pausa já está ligada: mostra ela */
    parar: () => { const q = le(U.maq); if (q.parada && !q.cafe) return AC['parada-abre'](); abre('parar', { mot: '', obs: '', erro: '', de: q.parada ? q.parada.id : null }); }, 'parar-mot': b => { if (b.dataset.id !== 'Outro') return comecaPausa(b.dataset.id, ''); U.m.mot = 'Outro'; U.m.erro = ''; desenha(); },
    'parar-ok': () => { const m = U.m; if (!m.obs.trim()) { m.erro = 'Escreva o motivo.'; return desenha(); } return comecaPausa('Outro', m.obs.trim()); },
    'parada-ver': () => { const q = le(U.maq); U.viuPar = q.parada && q.parada.id; U.m = null; desenha(); }, 'parada-abre': () => { U.viuPar = null; desenha(); },
    async 'volta-maq'(b) { const q = le(U.maq), p = q.parada; if (p && !b.dataset.mesma && R.TROCOU.test(R.motivoDe(p))) return abre('mesmaPeca', { parada: p.id }); if (!p || !(await acabaPausa(q))) return; if (U.m && ['parada', 'mesmaPeca'].includes(U.m.tipo)) U.m = null; const foi = dur(B.agora() - R.ms(p.iniciado_em)); toast(q.cafe ? `Produzindo de novo. O café durou ${foi}, e a meta voltou a contar.` : `Produzindo de novo. Ficou ${foi} ausente.`); FL.voltou(); desenha(); },
    /* a pausa que virou caso de manutenção acaba quando a manutenção começa: dali para a frente o tempo não conta */
    conserto: () => abre('conserto', { obs: '', erro: '' }),
    async 'conserto-ok'() { const m = U.m, q = le(U.maq); if (!m.obs.trim()) { m.erro = 'Escreva o que aconteceu.'; return desenha(); } if (!(await acabaPausa(q))) return; if (avisa(await B.from('manutencoes_maquina').insert({ sessao_id: q.s.id, maquina: q.nome, motivo: m.obs.trim(), operador: q.s.operador, turno: q.s.turno }))) return; await B.from('maquinas').update({ situacao_manual: 'manutencao' }).eq('id', q.id); desenha(); },
    async 'conserto-fim'() { const q = le(U.maq); if (q.conserto && !(await maquinaVoltou(q, (q.s || {}).operador || 'Operador'))) return; U.m = null; toast('Máquina de volta. O cronômetro continua de onde parou.'); desenha(true); },
    async 'pausa-fim'(b) { const q = le(b.dataset.id); if (!q.parada || !(await acabaPausa(q))) return; toast(q.cafe ? `${primeiro(q.s.operador)} voltou do café. Foram ${dur(B.agora() - R.ms(q.parada.iniciado_em))}.` : `${primeiro(q.s.operador)} voltou para a ${q.nome}. Ficou ${dur(B.agora() - R.ms(q.parada.iniciado_em))} ausente.`); desenha(); },
    maquina: b => abre('maquina', { id: b.dataset.id, pg: Number(b.dataset.pg) || 0 }), 'hora-ver': b => {
      const k = b.dataset.id, m = U.m; if (m && ['maquina', 'turno'].includes(m.tipo)) { m.casa = m.casa === k ? null : k; desenha(); } else abre(U.tela === 'producao' ? 'casa' : 'maquina', { id: b.dataset.maq, casa: k });
      /* o que abriu tem que aparecer inteiro, sem perder de vista o quadradinho tocado */
      const j = $('#janela .janela'), d = $('.qh', j), li = $('.hq.on', j); if (d && li) { const a = d.getBoundingClientRect(), v = j.getBoundingClientRect(), n = Math.min(a.bottom - v.bottom + 16, li.getBoundingClientRect().top - v.top - 16); if (n > 0) j.scrollTop += n; }
    },
    /* a pessoa errou uma hora dela: muda o total daquele quadradinho */
    'casa-corrige': () => { const m = U.m, x = horaDa(le(m.id), m); if (x) Object.assign(m, { ed: true, inj: x.a.injetadas, ref: x.a.refugo, erro: '', conf: '' }); desenha(); }, 'casa-volta': () => { if (U.m.lista) return abre('acertos', { passo: 'hora' }); Object.assign(U.m, { ed: false, erro: '' }); desenha(); },
    async 'casa-ok'() {
      const m = U.m, q = le(m.id), x = horaDa(q, m), l = x && contagensDe(q, x); if (!l) { m.ed = false; return desenha(); } const a = x.a, meta = metaDa(a), eu = `${m.inj}|${m.ref}`; if (m.inj === a.injetadas && m.ref === a.refugo) { m.erro = 'Nada mudou ainda. Toque no número para trocar.'; return desenha(); }
      if (m.conf !== eu && meta > 0 && m.inj > a.injetadas && m.inj > Math.max(10, meta * 1.5)) { m.conf = eu; m.erro = ''; return desenha(); }
      const dif = [[m.inj, a.injetadas, 'Injetadas'], [m.ref, a.refugo, 'Refugo']].filter(([n, era]) => n !== era).map(([n, era, tx]) => `${tx} de ${era} para ${n}`).join('; '), r = await B.rpc('corrigir_hora', { maquina: q.nome, sessao: x.p.id, linhas: l.map(k => k.id), injetadas: m.inj, refugo: m.ref, quem: U.visita && U.visita.de === 'admin' ? 'admin' : 'operador', tx: `Hora a hora das ${hm(x.t)}, ${x.p.operador}: ${dif}` });
      if (r.error) { m.erro = r.error.message; m.conf = ''; return desenha(); } if (m.lista) abre('acertos', { passo: 'hora' }); else U.m = null; toast(`Corrigido. Das ${tempoHora(x)}: ${plural(m.inj, 'injetada', 'injetadas')} e ${int(m.ref)} de refugo.`, 5000); desenha();
    }, filtro: b => { U.filtro = U.filtro === b.dataset.id ? null : b.dataset.id; desenha(); },
    'enc-motref': b => { U.enc.motref = b.dataset.id; desenha(); }, 'enc-parada': b => { U.enc.parada = b.dataset.id; desenha(); }, 'enc-lib1': b => { U.enc.lib1 = b.dataset.id; desenha(); }, 'enc-lib2': b => { U.enc.lib2 = b.dataset.id; desenha(); },
    fecha: () => { if (U.m && U.m.cobrado) return; U.m = null; paraAlarme(); desenha(); }, tec: b => campoTec(b.dataset.campo), tecla: b => digita(b.dataset.id), 'tec-fecha': () => { U.tec = null; desenha(); },
    'tec-op': b => { const k = U.tec; U.tec = null; k.ok(b.dataset.id); desenha(); }, 'tec-igual': () => { const k = U.tec; U.tec = null; k.ok(k.ult); desenha(); },
    'tec-ok': () => { const k = U.tec; if (!k || k.op) return; if (k.rel) { const v = leHora(k.v); if (v == null) return toast('Digite a hora inteira, como 06:00.'); U.tec = null; k.ok(v, k); return desenha(); } if ((k.txt || k.obriga) && !k.v) return k.obriga ? toast('Digite o valor que está na máquina.') : undefined; const v = k.txt ? k.v.replace(',', '') : k.dec ? parseFloat((k.v || '0').replace(',', '.')) || 0 : parseInt(k.v || '0', 10) || 0; if (k.confere && k.certo !== v) { const d = k.confere(v); if (d) { k.aviso = d; k.certo = v; return desenha(); } } U.tec = null; k.ok(v, k); desenha(); },
    atualiza: () => { toast('Atualizando o terminal…', 6000); V.aplica(guardaTela()); }, instalar: () => V.instala().then(() => desenha()), tentar: () => { toast('Tentando de novo…'); B.tentar(); }, 'lg-aqui': () => { U.lg.aqui = true; desenha(true); }, 'lg-outra': () => { U.lg.outra = true; desenha(true); }, 'abre-ligar': () => { U.lg = { link: '', cod: '', erro: '', indo: false }; abre('ligar', {}); }
  };
  /* o lote que já vem na caixa é o da borracha que entrou nela. Trocou de borracha com a caixa aberta: vêm os dois */
  const novaCaixa = (q, fim) => { const lote = R.lotesDaCaixa(q.e, q.s, q.t) || q.s.lote_mp; return { n: null, r: null, como: '', lote, lote0: lote, arame: q.s.lote_arame, erro: '', fim: fim || null }; };

  /* ---------- alarme do apontamento de hora em hora ---------- */
  let som = null, alarme = null;
  /* o navegador só deixa tocar depois de alguém encostar na tela. Se a página recarregou sozinha, a tela avisa que o som está travado */
  let semSom = false, tentou = false; const somTravado = () => tentou && !semSom && !(som && som.state === 'running');
  /* tira só o aviso, sem redesenhar: se a tela fosse refeita entre encostar e soltar o dedo, o primeiro toque se perderia */
  function somLigou() { if (!somTravado()) for (const e of $$('.som-nao')) e.remove(); }
  function destrava() { if (semSom) return; if (som && som.state === 'running') return somLigou(); tentou = true; try { if (!som) { som = new (window.AudioContext || window.webkitAudioContext)(); som.onstatechange = somLigou; } som.resume().then(somLigou, () => {}); } catch (e) { semSom = true; } }
  for (const ev of ['pointerdown', 'pointerup', 'click', 'keydown']) document.addEventListener(ev, destrava, true); setTimeout(() => { destrava(); setTimeout(() => desenha(), 250); }, 300);
  function toca() { destrava(); if (!som || som.state !== 'running') return; const t0 = som.currentTime; for (let i = 0; i < 3; i++) { const a = t0 + i * 0.27, o = som.createOscillator(), g = som.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(900, a); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(0.25, a + 0.012); g.gain.setValueAtTime(0.25, a + 0.14); g.gain.linearRampToValueAtTime(0, a + 0.16); o.connect(g).connect(som.destination); o.start(a); o.stop(a + 0.18); } }
  function paraAlarme() { clearInterval(alarme); alarme = null; document.documentElement.classList.remove('cobrando'); }
  /* cala só em manutenção, com a máquina parada. Chamado aberto não cala: a injetora continua produzindo e a hora tem que ser apontada */
  const venceu = q => !!(q && q.s) && !q.conserto && !q.cafe && decorrido(q) >= INTERVALO() * MIN; let avisou = null;
  /* saiu sem apontar: o cartão da injetora fica amarelo na tela inicial e o aviso volta a tocar de 5 em 5 minutos, até alguém apontar ou o turno ter acabado há duas horas */
  function lembra() { const id = dono(), q = id ? le(id) : null, t = B.agora(); if (avisou == null) avisou = t; if (!(venceu(q) || (q && cafeTarde(q))) || passou(q.s, t) >= 120 || t - avisou < 5 * MIN) return; avisou = t; toca(); }
  /* o café passou da hora e ninguém tocou em Voltei. Com a meta parada, esquecer custa a produção do resto do turno: a janela volta para a frente e toca, de 5 em 5 minutos */
  let doCafe = 0; function lembraCafe(q) { const t = B.agora(); if (t - doCafe < 5 * MIN || passou(q.s, t) >= 120) return; doCafe = t; if (!U.m || U.m.tipo !== 'parada') abre('parada', {}); toca(); }
  function cobra() {
    if (U.tela === 'inicial' && !U.m) return lembra(); if (U.tela !== 'producao' || (U.m && !['parada', 'casa'].includes(U.m.tipo)) || U.tec || !U.maq || (U.m && U.m.ed && Date.now() - mexeu.t < 2 * MIN)) return;
    /* a visita não é cobrada. Se o aparelho é o tablet desta injetora e ficou dois minutos sem ninguém tocar, a visita acabou */
    if (U.visita) { if (dono() !== U.maq || Date.now() - mexeu.t < 2 * MIN) return; U.visita = null; memo.grava('fora', null); desenha(); }
    const q = le(U.maq); if (cafeTarde(q)) return lembraCafe(q); if (!venceu(q)) return; abre('hora', nova({ cobrado: true })); document.documentElement.classList.add('cobrando'); /* duas horas depois do fim do turno não tem mais ninguém ali: para de tocar, mas a janela continua */ const som1 = () => { const z = U.maq && le(U.maq); if (z && z.s && passou(z.s, z.t) < 120) toca(); }; som1(); alarme = setInterval(som1, 5000);
  }

  /* ---------- desenhar ---------- */
  let ultima = '', ultimaJ = '', ultimoK = '';
  function guardaRolagem(r) { return $$('[data-rola]', r).map(x => [x.dataset.rola, x.scrollTop, x.scrollLeft, x.scrollWidth, x.scrollLeft + x.clientWidth >= x.scrollWidth - 4]); }
  function poe(alvo, html, novo) {
    const f = document.activeElement, id = f && alvo.contains(f) && f.id, sel = id && 'selectionStart' in f ? [f.selectionStart, f.selectionEnd] : null, rol = novo ? [] : guardaRolagem(alvo); alvo.innerHTML = html;
    const fica = new Set(); for (const [k, y, x, w, fim] of rol) { const e = $(`[data-rola="${k}"]`, alvo); if (!e) continue; if ('fim' in e.dataset && (fim || e.scrollWidth !== w)) continue; e.scrollTop = y; e.scrollLeft = x; fica.add(e); } for (const e of $$('[data-fim]', alvo)) if (!fica.has(e)) e.scrollLeft = 1e5;
    if (id) { const n = $('#' + CSS.escape(id), alvo); if (n) { n.focus({ preventScroll: true }); if (sel) try { n.setSelectionRange(sel[0], sel[1]); } catch (e) { /* campo sem seleção */ } } }
  }
  /* o que muda a cada segundo fica fora da comparação, para a tela não piscar */
  const semRelogio = h => h.replace(/(<(\w+)[^>]*data-v="[^"]*"[^>]*>)[^<]*(<\/\2>)/g, '$1$3');
  const DES = {}, ENT = {};
  function preenche() {
    for (const x of $$('[data-d]')) {
      let h = ''; const k = x.dataset.d; if (DES[k]) h = DES[k](x); else if (k === 'palco') { const q = U.maq && le(U.maq); if (q && q.s) h = X.anelTurno(q.e, q.quem, q.t, INTERVALO()); }
      if (x._h !== h) { x._h = h; x.innerHTML = h; }
    }
  }
  /* o Admin passou esta produção para outra injetora: o aparelho vai atrás dela, com a tela aberta ou guardada na tela inicial.
     A injetora de antes pode chegar primeiro, já sem a produção: aí a tela vai para o começo, e volta sozinha assim que a outra chega */
  function acompanha() {
    const aqui = ['producao', 'encerrar'].includes(U.tela), id = aqui ? U.maq : memo.le('maq'), ses = !aqui ? memo.le('ses') : U.tela === 'encerrar' && U.enc ? U.enc.id : U.ses, onde = (s, menos) => B.maquinas().find(x => x.id !== menos && B.visao(x.id).producoes_ativas.some(y => y.id === s)); let foi = false;
    if (U.sumiu && (U.tela !== 'inicial' || Date.now() - U.sumiu.t > 60000)) U.sumiu = null; const la = U.sumiu && onde(U.sumiu.ses); if (la) { U.sumiu = null; memo.grava('maq', la.id); memo.grava('casa', la.id); U.maq = la.id; U.tela = 'producao'; foi = true; toast(`Esta produção passou para a ${la.nome}.`, 8000); }
    else if (id && ses && !B.visao(id).producoes_ativas.some(s => s.id === ses)) { const n = onde(ses, id); if (n) { if (!(aqui && U.visita)) { memo.grava('maq', n.id); memo.grava('casa', n.id); } if (aqui) { U.maq = n.id; foi = true; toast(`Esta produção passou para a ${n.nome}.`, 8000); } } else if (aqui && !U.visita && !B.visao(id).historico_turnos.some(h => h.id === ses)) U.sumiu = { ses, t: Date.now() }; }
    if (U.tela === 'producao') {
      const q = U.maq && le(U.maq).quem, s = q ? q.id : null;
      /* acabou de abrir por aqui: quem está nesta injetora passa a ser deste aparelho. Depois disso, se outra pessoa começou por outro aparelho, a tela não é mais daqui: sai, para ninguém lançar na produção errada */
      if (s && !U.visita) { if (U.abriu) adota(B.visao(U.maq).producoes_ativas.map(x => x.id)); else if (!minhas().includes(s)) { /* o aviso de que não gravou fica: é ele que diz por quê */ const r = U.m && U.m.tipo === 'recusado' ? U.m : null; if (!r) toast(`A ${le(U.maq).nome} está com ${primeiro(q.operador)}, em outro aparelho.`, 8000); paraAlarme(); U.maq = U.ses = U.tec = null; U.m = r; U.tela = 'inicial'; hist.length = 0; memo.grava('maq', null); return true; } U.abriu = false; }
      if (s !== U.ses) { U.ses = s; if (!U.visita) memo.grava('ses', s); } } return foi;
  }
  function desenha(novo) {
    /* com o menu de foto do iPhone aberto, a tela espera. Três minutos é a garantia de ela nunca ficar parada */ if (U.menu) { if (Date.now() < U.menu) return; U.menu = 0; }
    const r = document.documentElement; r.classList.toggle('ocupado', B.ocupado); if (B.convidado) { Object.assign(U.lg, B.convidado); B.convidado = null; } if (!B.pronto || U.volta) {
      const h = `<section class="tela inicial"><div class="ini-centro">${logo('grande')}<h1>${B.ligado === false ? (window.Terminal.kit.conta.noSafari() && !U.lg.aqui ? 'Instale no iPhone' : B.link() && !U.lg.outra ? 'Digite o código' : 'Ligar este aparelho') : 'Terminal de Produção'}</h1>${B.ligado === false ? formLigar() : `<p class="sub">${B.semRede ? 'Sem internet. Na primeira vez o aparelho precisa dela para buscar os cadastros.' : B.erro ? esc(B.erro) : B.demora ? 'A planilha está demorando para responder.' : 'Abrindo…'}</p>${B.demora || B.erro || B.semRede ? `<button class="bt grande curto" data-ac="tentar">${ic('novo')}Tentar de novo</button><button class="bt grande curto" data-ac="abre-ligar">Trocar link ou código</button>` : ''}`}</div></section>`; if (h !== ultima) { poe($('#tela'), h); ultima = h; }
      const j = U.m && U.m.tipo === 'ligar' ? JAN.ligar(U.m) : ''; if (j !== ultimaJ) { poe($('#janela'), j); ultimaJ = j; } return barra(); }
    const ct = window.Terminal && window.Terminal.kit.conta; if (ct) ct.saiu(); if (acompanha()) novo = true; if (U.tela === 'admin' && !B.senha) { U.tela = 'modo'; hist.length = 0; hist.push('inicial'); U.m = { tipo: 'senha', v: '', erro: 'Entre de novo no Admin.', indo: false }; }
    if ((U.tela === 'producao' || U.tela === 'encerrar') && !(U.maq && le(U.maq).quem) && !(U.m && U.m.tipo === 'resumo')) { if (U.visita) return AC.inicio(); U.tela = 'inicial'; U.m = null; hist.length = 0; memo.grava('maq', null); }
    const daMaq = !!U.m && ['hora', 'trocar', 'pausar', 'parar', 'fim', 'caixa', 'chamar', 'conserto', 'parada', 'borracha', 'bpor', 'btroca', 'bsem'].includes(U.m.tipo), noPainel = PAINEL.includes(U.tela); if (noPainel && U.visita && !U.m) { U.visita = null; U.maq = memo.le('maq'); }
    const q = U.maq && (['producao', 'encerrar'].includes(U.tela) || (noPainel && U.visita && daMaq)) ? le(U.maq) : null; if (daMaq && !(U.m.tipo === 'trocar' && U.m.passo === 'quem') && q && !q.s) U.m = null; /* outro aparelho pausou antes: a escolha do motivo não faz mais sentido */ if (U.m && U.m.tipo === 'parar' && q && q.parada && q.parada.id !== U.m.de) U.m = null; if (U.m && U.m.tipo === 'parada' && q && !q.parada) { const cf = U.m.cafe; U.m = null; if (!q.conserto) toast(cf ? 'O café acabou. A meta voltou a contar.' : 'De volta à máquina. A contagem continua.', 5000); } else if (U.m && U.m.tipo === 'parada' && q) U.m.cafe = q.cafe; if (q && q.s && q.parada && !U.m && U.tela === 'producao' && !U.tec && U.viuPar !== q.parada.id) U.m = { tipo: 'parada' }; if (q && q.s && q.conserto && !U.m && U.tela === 'producao') U.m = { tipo: 'conserto', obs: '', erro: '' }; if (U.m && U.m.tipo === 'conserto' && U.m.viu && q && !q.conserto) { U.m = null; toast('Máquina liberada. O cronômetro continua de onde parou.', 5000); } else if (U.m && U.m.tipo === 'conserto' && q && q.conserto) U.m.viu = true;
    r.dataset.tela = U.tela; const h = TELAS[U.tela](), ch = semRelogio(h); if (novo || ch !== ultima) { poe($('#tela'), h, novo); ultima = ch; if (window.Terminal.vivo) window.Terminal.vivo.compasso(); }
    const j = U.m ? JAN[U.m.tipo](U.m) : '', cj = semRelogio(j); /* só entra deslizando quando abre: a cada tecla ela é refeita, e piscar no meio da digitação atrapalha */ if (cj !== ultimaJ) { $('#janela').toggleAttribute('data-abre', !ultimaJ); poe($('#janela'), j, !ultimaJ); ultimaJ = cj; } const k = U.tec && !U.tec.dentro ? teclado() : ''; if (k !== ultimoK) { $('#teclado').toggleAttribute('data-abre', !ultimoK); poe($('#teclado'), k); ultimoK = k; }
    const dono = U.tela === 'confirmar' ? U.operador && U.operador.turno_id : q && q.quem && q.quem.turno_id; $('#janela').className = $('#teclado').className = dono ? 't' + dono : ''; $('#janela').inert = !!(U.tec && !U.tec.dentro); $('#tela').inert = !!(U.m || (U.tec && !U.tec.dentro)); preenche(); barra(); avisaMeta(U.tela === 'producao' && q ? q.quem : null);
  }
  /* quem mexeu direto na tela (abrir um menu, digitar na busca de um filtro) avisa aqui, para ela não ser refeita à toa logo depois */
  const anota = () => { ultima = semRelogio(TELAS[U.tela]()); };
  let minuto = 0;
  function tique() {
    trocaSozinho(); if (!B.pronto || U.volta) return; const t = B.agora(), q = U.maq && U.tela === 'producao' ? le(U.maq) : null;
    for (const x of $$('[data-v]')) { const v = x.dataset.v, de = Number(x.dataset.de); let n = null; if (v === 'hora') n = hm(t); else if (v === 'ha') n = dur(t - de); else if (v === 'ha-s') n = hms(t - de); else if (v === 'crono' && q && q.s) n = hms(R.cronometro(q.e, q.s, t)); else if (v === 'prox' && q && q.s) n = proximo(q); else if (v === 'prox-m') { const z = le(x.dataset.id); if (z.s && !z.conserto) n = proxTx(z); } if (n != null && x.textContent !== n) x.textContent = n; }
    const m = Math.floor(t / 15000); if (m !== minuto) { minuto = m; desenha(); } cobra(); acende();
  }
  /* ---------- versão nova: o aparelho troca sozinho ----------
     Ninguém toca em nada. Ele espera um momento parado, em segundos: 'livre' com a tela limpa, 'olha' com uma janela aberta só para olhar ou no Admin, e 'meio' quando ficou algo
     pela metade. Se a versão já estava pronta quando a pessoa chegou, troca antes de ela começar ('volta'). Depois abre no mesmo lugar, com a mesma janela */
  const TEMPO = (U.troca = { livre: 10, olha: 60, meio: 600, volta: 1.5, velha: 900, denovo: 60 }), mexe = { t: 0, v: Date.now(), x: -99, y: -99 }, LIVRES = ['inicial', 'modo', 'producao', 'aovivo', 'responsavel', 'admin'], MEIO = [], RETOMA = {};
  const MOSTRA = ['maquina', 'casa', 'parada', 'conserto', 'resultado', 'resumo', 'recusado', 'turno', 'celula', 'ddia', 'dmaq', 'conta', 'dpeca', 'dcoleta', 'dquem', 'dquebra', 'coletas', 'conta-fab'], VOLTAM = MOSTRA.concat(['hora', 'caixa', 'trocar', 'pausar', 'parar', 'chamar', 'borracha', 'fim', 'etiqueta', 'falta', 'bpor', 'btroca', 'acertos', 'accx', 'acbor', 'acpar', 'acnova']);
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchmove', 'input']) document.addEventListener(ev, () => { mexe.t = Date.now(); }, { capture: true, passive: true });
  /* mouse em cima de bancada que treme não é gente: só conta quando anda de verdade */
  document.addEventListener('pointermove', ev => { if (ev.pointerType !== 'mouse' || Math.hypot(ev.clientX - mexe.x, ev.clientY - mexe.y) < 12) return; mexe.x = ev.clientX; mexe.y = ev.clientY; mexe.t = Date.now(); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) mexe.v = Date.now(); });
  function calma() {
    const m = U.m; if (B.ocupado || (B.gravando && !B.semRede && !B.erro) || U.menu > Date.now()) return null;
    const meio = U.tec || U.cam || U.visita || (m && (!MOSTRA.includes(m.tipo) || m.obs || m.ed)) || (B.pronto ? !LIVRES.includes(U.tela) : U.lg.link || U.lg.cod || U.lg.indo) || (B.resp && !B.resp.fica) || (U.tela === 'admin' && MEIO.some(f => f()));
    return meio ? TEMPO.meio : m || U.tela === 'admin' ? TEMPO.olha : TEMPO.livre;
  }
  /* o que precisa para voltar igual. Janela com senha ou código dentro nunca entra na lista, e a que cobra a hora abre sozinha de novo */
  function guardaTela() {
    const tela = PAINEL.includes(U.tela) || U.tela === 'modo' ? U.tela : U.visita ? U.visita.de : '', m = U.m && !U.visita && !U.m.cobrado && VOLTAM.includes(U.m.tipo) ? U.m : null, v = { de: U.visita ? '' : U.tela, maq: U.maq, tela, hist: U.visita ? U.visita.hist : hist.slice(), m, rola: guardaRolagem(document).map(x => x.slice(0, 3)), kit: {} };
    if (U.tela === 'coleta' && window.Terminal.kit.coleta) window.Terminal.kit.coleta.marca(); if (tela === 'admin') for (const k in RETOMA) v.kit[k] = RETOMA[k].pega(); return { volta: v, segredo: tela === 'admin' ? B.senha : '' };
  }
  function poeTela(v, senha) {
    if (v.tela === 'admin') {
      if (!senha) v.m = null; else { B.voltaAdmin(senha); const poe = o => { for (const k in RETOMA) if (o[k]) RETOMA[k].poe(o[k]); }, era = JSON.parse(JSON.stringify(Object.fromEntries(Object.keys(RETOMA).map(k => [k, RETOMA[k].pega()])))); /* a versão nova pode guardar isso de outro jeito: se a tela não abrir com o que veio, fica como ela nasce */ try { poe(v.kit || {}); TELAS.admin(); } catch (e) { poe(era); } }
    }
    if (v.tela && TELAS[v.tela]) { U.tela = v.tela; hist.splice(0, hist.length, ...v.hist); } if (v.m && JAN[v.m.tipo] && U.tela === (v.tela || v.de) && (v.tela || U.maq === v.maq)) { U.m = v.m; try { TELAS[U.tela](); JAN[v.m.tipo](v.m); } catch (e) { U.m = null; } }
    desenha(true); for (const [k, y, x] of v.rola || []) { const e = $(`[data-rola="${k}"]`); if (e) { e.scrollTop = y; e.scrollLeft = x; } } if (v.tela) B.tentar();
  }
  let trocando = false, procurou = 0;
  function trocaSozinho() {
    if (document.hidden || trocando || V.aplicando()) return; const t = Date.now();
    /* outro aparelho já grava do jeito novo e este ficou para trás: vai buscar sem esperar a vez */ if (!V.nova()) { if (B.pronto && B.velho() && t - procurou > MIN) { procurou = t; V.procura(); } return; }
    const c = V.tentou(); if (c.n && t - c.t < (c.n >= 3 ? 30 * 60 : TEMPO.denovo) * 1000) return; if (V.velha() && t - V.desde() < TEMPO.velha * 1000) return;
    const chegou = mexe.t <= mexe.v && V.desde() - mexe.v < 3000, da = () => { const q = calma(); return q != null && Date.now() - Math.max(mexe.t, mexe.v) >= (chegou && q !== TEMPO.meio ? TEMPO.volta : q) * 1000; }; if (!da()) return;
    trocando = true; toast('Atualizando o terminal…', 6000); setTimeout(() => { if (document.hidden || !da()) { trocando = false; return; } V.anota(); V.aplica(guardaTela()); setTimeout(() => { trocando = false; }, 15000); }, 700);
  }
  /* faixas do topo: só aparecem quando alguém precisa saber de alguma coisa */
  let ultimaF = '';
  function barra() {
    const n = B.fila.length + B.fotos.length, f = (cl, i, tx, bt, ac) => `<div class="fx ${cl}">${ic(i)}<span>${tx}</span>${bt ? `<button data-ac="${ac}">${bt}</button>` : ''}</div>`, guard = n === 1 ? '<b>1 lançamento guardado aqui</b>, vai sozinho quando ela voltar.' : `<b>${int(n)} lançamentos guardados aqui</b>, vão sozinhos quando ela voltar.`;
    /* a versão nova entra sozinha: o botão só aparece quando este aparelho não conseguiu, ou quando ele ficou para trás e não pode mais gravar */
    const h = (B.velho() || (V.nova() && V.tentou().n >= 3) ? f('nova', 'novo', B.velho() ? '<b>O terminal mudou.</b> Este aparelho está buscando a versão nova para continuar.' : '<b>A versão nova não entrou sozinha neste aparelho.</b> Nada se perde.', 'Atualizar', 'atualiza') : '')
      + (B.pronto && B.ligado === false ? f('ruim', 'elo', `<b>Este aparelho saiu da planilha.</b> ${B.motivo === 'codigo' ? 'O código dos tablets mudou.' : esc(B.motivo)}${n ? ` ${int(n)} para gravar.` : ''}`, 'Digitar código', 'abre-ligar') : B.pronto && B.semRede ? f('rede', 'nuvem', `Sem internet. ${n ? guard : 'Pode continuar: o que apontar fica guardado aqui.'}`) : B.pronto && B.erro ? f('ruim', 'alerta', `${esc(B.erro)}${n ? ` <b>${int(n)} guardados aqui.</b>` : ''}`, 'Tentar', 'tentar') : '')
      + (new Date().getTimezoneOffset() !== 180 ? f('ruim', 'relogio', '<b>O fuso horário deste aparelho está errado.</b> Ajuste para o horário de Brasília.') : '');
    if (h !== ultimaF) { ultimaF = h; $('#faixa').innerHTML = h; medeBarra(); }
  }
  let tt = null; function toast(m, ms) { const e = $('#toast'); e.textContent = m; e.classList.add('vis'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('vis'), ms || 2800); }

  document.addEventListener('click', ev => { const b = ev.target.closest('[data-ac]'); if (!b || b.disabled || !b.dataset.ac) return; const f = AC[b.dataset.ac]; if (f) Promise.resolve(f(b)).catch(e => { console.error(e); toast('Algo deu errado. Tente de novo.'); }); });
  document.addEventListener('input', ev => { const i = ev.target.id, v = ev.target.value; if (i === 'busca-op') { U.busca = v; desenha(); } else if (i === 'obs' && U.m) U.m.obs = v; else if (i === 'enc-motref-txt') U.enc.motrefTxt = v; else if (i === 'enc-parada-txt') U.enc.paradaTxt = v; });
  for (const [ev, k] of [['input', 'in'], ['change', 'ch']]) document.addEventListener(ev, e => { const n = e.target.dataset && e.target.dataset[k]; if (n && ENT[n]) ENT[n](e.target.type === 'checkbox' ? e.target.checked : e.target.value, e.target); });
  /* o que a pessoa digitou já está na tela. Sem anotar isso, o campo seria trocado por outro igual no tique seguinte, no meio da digitação: no iPhone fecha a lista aberta e mexe com o teclado */
  const semTexto = h => h.replace(/(<input\b[^>]*\svalue=")[^"]*/g, '$1').replace(/(<textarea\b[^>]*>)[^<]*/g, '$1');
  document.addEventListener('input', () => { if (!B.pronto) return; try { if (U.m) { const j = semRelogio(JAN[U.m.tipo](U.m)); if (semTexto(j) === semTexto(ultimaJ)) ultimaJ = j; } else { const h = semRelogio(TELAS[U.tela]()); if (semTexto(h) === semTexto(ultima)) ultima = h; } } catch (e) { /* a produção acabou em outro aparelho: o próximo desenho resolve */ } });
  document.addEventListener('keydown', ev => { if (U.tec) { if (U.tec.abc && ev.key.length === 1) { const c = ev.key.toUpperCase(); if (LETRAS.includes(c) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) digita(c); } else if (/^\d$/.test(ev.key)) digita(ev.key); else if (ev.key === ',' || ev.key === '.') digita(','); else if (ev.key === 'Backspace') digita('apaga'); else if (ev.key === 'Enter') { ev.preventDefault(); AC['tec-ok'](); } else if (ev.key === 'Escape') AC['tec-fecha'](); return; } if (ev.key === 'Escape' && U.m && U.m.tipo !== 'resumo') { if (presa()) AC.inicio(); else AC.fecha(); } });
  document.addEventListener('submit', async ev => {
    const k = ev.target.dataset.form; if (k !== 'ligar' && k !== 'senha') return; ev.preventDefault();
    if (k === 'ligar') { const f = U.lg; if (f.indo) return; f.indo = true; f.erro = ''; desenha(); const er = await B.ligar(B.link() && !f.outra ? B.link() : f.link, f.cod); f.indo = false; f.erro = er; if (!er) { U.lg = { link: '', cod: '', erro: '', indo: false }; if (U.m && U.m.tipo === 'ligar') U.m = null; toast('Aparelho ligado na planilha.'); } return desenha(true); }
    const m = U.m; if (m.indo) return; if (!m.v) { m.erro = 'Digite a senha.'; return desenha(); } m.indo = true; m.erro = ''; desenha(); const er = await B.entrarAdmin(m.v); if (U.m !== m) return; m.indo = false; m.erro = er; if (er) { m.v = ''; desenha(); return foca('#adm-senha'); } vai('admin');
  });
  Object.assign(ENT, { 'lg-link': v => { U.lg.link = v; }, /* o traço do código entra sozinho */ 'lg-cod': v => { const e = $('#lg-cod'), l = v.toUpperCase().replace(/[^A-Z0-9]/g, ''), f = l.length > 4 ? l.slice(0, 4) + '-' + l.slice(4) : l; if (e && e.value !== f && e.selectionStart === e.value.length) e.value = f; U.lg.cod = e ? e.value : v; }, senha: v => { if (U.m) U.m.v = v; } });
  const foca = s => { const e = $(s); if (e) e.focus(); };
  /* iPhone: quando o teclado do sistema fecha, o app instalado pode continuar empurrado para cima, e o toque cai fora do botão (WebKit 254861 e 297779). Sem campo de texto em uso, a
     página volta para o lugar; rolar um ponto e voltar faz o iPhone refazer a conta mesmo quando ele acha que já está no zero */
  const emTexto = e => !!e && /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) && !/^(checkbox|radio|file)$/.test(e.type);
  function assenta() { const v = window.visualViewport, r = document.documentElement; if (emTexto(document.activeElement) || (v && v.scale > 1.01) || !(scrollY || r.scrollTop || document.body.scrollTop || (v && v.offsetTop > 0.5))) return; r.style.height = 'calc(100% + 1px)'; scrollTo(0, 1); scrollTo(0, 0); r.style.height = ''; document.body.scrollTop = 0; }
  for (const e of ['focusout', 'pointerup']) document.addEventListener(e, () => { for (const t of [80, 400]) setTimeout(assenta, t); }, true); if (window.visualViewport) visualViewport.addEventListener('resize', () => requestAnimationFrame(assenta));
  const medeBarra = () => document.documentElement.style.setProperty('--bt', $('#faixa').offsetHeight + 'px'); medeBarra(); if (window.ResizeObserver) new ResizeObserver(medeBarra).observe($('#faixa')); else addEventListener('resize', medeBarra);
  /* o botão de voltar do tablet volta uma tela em vez de fechar o app no meio da produção */
  const poeVolta = () => { try { history.pushState({ vb: 1 }, ''); } catch (e) { /* sem histórico, o botão só fecha */ } }; let temVolta = false;
  document.addEventListener('click', () => { if (!temVolta) { temVolta = true; poeVolta(); } }, true);
  addEventListener('popstate', () => { temVolta = false; if (!B.pronto) return; if (U.cam) U.cam(null); else if (U.tec) AC['tec-fecha'](); else if (presa()) AC.inicio(); else if (U.m) { if (U.m.tipo !== 'resumo') AC.fecha(); } else if (U.tela === 'producao') { if (U.visita) AC.inicio(); else toast('Para sair desta tela, toque na casinha no alto.'); } else if (U.tela === 'admin' || U.tela === 'aovivo') AC['sai-vivo'](); else if (U.tela === 'coleta') AC['col-recua'](); else if (U.tela !== 'inicial') AC.voltar(); });
  /* com alguém produzindo, a tela não apaga: apagada, o aviso da hora não toca */
  let luz = null, pedindo = false; const mexeu = { t: Date.now() }; for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { mexeu.t = Date.now(); }, true);
  async function acende() { const aq = U.tela === 'producao' ? U.maq : U.tela === 'inicial' ? dono() : null, quer = !document.hidden && ((aq && le(aq).quem && passou(le(aq).quem, B.agora()) < 120) || U.tela === 'aovivo' || (U.tela === 'responsavel' && !(window.Terminal.kit.conta && window.Terminal.kit.conta.avisado())) || U.tela === 'coleta'); if (!quer) { if (luz) { luz.release().catch(() => {}); luz = null; } return; } if (luz || pedindo || !navigator.wakeLock) return; pedindo = true; try { luz = await navigator.wakeLock.request('screen'); luz.addEventListener('release', () => { luz = null; }); } catch (e) { luz = null; } pedindo = false; }
  B.ritmo = () => ({ aovivo: 8000, responsavel: 7000, admin: 15000 }[U.tela] || (U.tela === 'producao' ? (U.maq && (le(U.maq).conserto || le(U.maq).chamado || le(U.maq).parada) ? 6000 : 15000) : Date.now() - mexeu.t > 10 * MIN ? 60000 : 20000));
  B.ouvir(() => desenha()); V.ouvir(() => desenha()); B.aoRecusar((x, e) => { if (!B.pronto || (U.m && U.m.tipo !== 'recusado') || U.tec) toast(e, 6000); else abre('recusado', { tx: e }); desenha(true); });
  /* veio de uma troca de versão: a tela fica em Abrindo até saber para onde voltar */ const vinha = V.volta(); U.volta = !!vinha; const senha = vinha && vinha.tela === 'admin' ? V.segredo() : null;
  desenha(); (() => { B.abrir(); const espera = setInterval(async () => { if (!B.pronto) return; clearInterval(espera); const s = await senha; U.volta = false; acompanha(); /* a primeira vez desta regra: o tablet que está com uma produção aberta fica com ela */ if (memo.le('minhas') == null) { const l = memo.le('maq') ? B.visao(memo.le('maq')).producoes_ativas.map(x => x.id) : []; memo.grava('minhas', JSON.stringify(!mesa() && l.includes(memo.le('ses')) ? l : [])); }
    const m = dono(); /* no computador só volta sozinho depois de trocar de versão */ if (m && !memo.le('fora') && (!mesa() || (vinha && vinha.de === 'producao')) && B.maquinas().some(x => x.id === m) && le(m).quem && U.tela === 'inicial') { U.maq = m; U.tela = 'producao'; U.abriu = true; } if (vinha) try { poeTela(vinha, s); } catch (e) { console.warn(e); U.m = null; desenha(true); } else desenha(true); tique(); if (memo.le('versao') && memo.le('versao') !== V.atual) toast('Terminal atualizado.'); memo.grava('versao', V.atual); }, 60); })(); setInterval(tique, 1000);
  window.Terminal = { U, AC, TELAS, JAN, ENT, DES, le, desenha, vai, kit: { dono, $, $$, T, esc, int, dec, kg, hm, hms, dur, hmin, p2, primeiro, hmd, nomeCurto, iniciais, plural, ic, logo, letra, cab, janela, erro, toast, avisa, abre, abreTec, turnosDeAgora, minutoDe, refeicaoDe, nomeRef, oA, pausasTx, ordem, operadores, borrachaDe, memo, tiraHoras, horasDoTurno, quadradinhos, casaDa, producaoDe, atrasoHora, ICONE, GRUPOS, INTERVALO, daCaixa, textoQr, papel, daMaquina, maquinaVoltou, audio: () => som, vivoMiolo, mediaChamados, largou, passou, faltaEncerrar, relogioDe: q => R.relogioHora(q.e, q.s, INTERVALO()), esquecidos, pc, anota, foca, meio: MEIO, retoma: RETOMA, temJanela: k => !!JAN[k], fluxo: FL, hist, nova, novaFim, campoG, sai, abreMaquina, abertasDe, ondeEsta, daqui, mesa, naOrdem, itemOperador, fechamento, acabaPausa, comecaPausa, cafeAte, cafeTarde, pesoPeca, daOrdem, nomeSaida, refDe, horasDe, tempoHora, chaveHora, contagensDe, turnoDe, turnoSugerido, recem, faltaHora, PAINEL, MOSTRA } };
})();

/* ===================== fluxo.js ===================== */
/* O caminho de quem mudou de ideia. Tocou errado: desfaz o último passo. Vai trocar alguma coisa: outra pessoa assume, a pessoa vai para outra injetora ou a peça mudou, e cada caso fecha a
   conta certa antes de seguir. Esqueceu de apontar: começa com a hora em que já estava produzindo, ou lança depois a produção inteira. */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, { U, AC, JAN, TELAS, ENT, le, desenha, vai, kit: K } = window.Terminal, MIN = R.MIN, HORA = R.HORA;
  const { esc, int, dec, kg, hm, hmd, hmin, dur, p2, primeiro, nomeCurto, plural, ic, letra, cab, janela, erro, toast, abre, abreTec, ordem, operadores, papel, memo, fluxo: FL, hist, nova, novaFim, campoG, abreMaquina, abertasDe, ondeEsta, daqui, mesa, itemOperador, fechamento, acabaPausa, pesoPeca, turnoDe, turnoSugerido, recem, faltaEncerrar } = K;
  const LINHA = { apontamentos_hora: 'injetadas', historico_caixas: 'caixa' }, achaPessoa = (id, nome, turno) => operadores().find(o => o.id === id) || operadores().find(o => o.nome === nome) || { id, nome, turno_id: turno };

  /* ---------- desfazer ----------
     Por uns minutos a injetora guarda como estava antes do último passo. O botão diz qual é, e a janela diz o que volta e o que some antes de mexer em qualquer coisa */
  function passoDe(q) {
    const p = R.ultimoPasso(q.e, q.t); if (!p) return null; const veio = tb => (p.veio[tb] || []).map(id => q.e[tb].find(x => x.id === id)).filter(Boolean)[0], era = (p.era.producoes_ativas || []).find(x => x.id === p.sid), s = R.sessao(q.e, p.sid) || era || q.e.historico_turnos.find(h => h.id === p.sid); if (!s) return null;
    const nm = primeiro(s.operador), a = veio('apontamentos_hora'), n = a ? a.injetadas : 0, r = { p, s, nm, a, sim: 'Desfazer' }, contou = n ? ` As ${plural(n, 'injetada', 'injetadas')} desta contagem ${n === 1 ? 'sai' : 'saem'}: conte de novo na próxima vez.` : '';
    if (p.fn === 'apontar') return Object.assign(r, { curto: plural(n, 'injetada', 'injetadas'), tit: `Desfazer a contagem das ${hm(p.t)}?`, diz: `${plural(n, 'injetada sai', 'injetadas saem')} da conta de ${nm}, e a hora volta a correr como antes.` });
    if (p.fn === 'fechar_caixa') { const c = veio('historico_caixas'); return c && Object.assign(r, { cx: c, curto: `caixa ${c.caixa_num}`, tit: `Desfazer a caixa ${c.caixa_num}?`, diz: `A caixa ${c.caixa_num} deixa de existir e o número volta a ser usado na próxima. Rasgue a etiqueta que saiu.` }); }
    if (p.fn === 'colocar_borracha') { const b = s.borracha.filter(x => x.tipo === 'colocou').pop(); return b && Object.assign(r, { curto: kg(b.kg), tit: `Desfazer ${kg(b.kg)} de borracha?`, diz: `A borracha lançada às ${hm(p.t)} sai da conta.` }); }
    if (p.fn === 'trocar_borracha') { const b = veio('trocas_borracha'); return b && Object.assign(r, { curto: 'a borracha', tit: 'Desfazer a troca da borracha?', diz: `Volta a borracha de antes${b.lote_saiu ? `, do lote ${b.lote_saiu}` : ''}, com a conta que ela tinha.` }); }
    if (p.fn === 'pausar_producao') return Object.assign(r, { curto: 'a parada', tit: `${nm} não parou?`, diz: `A ${q.nome} volta a produzir com ${nm}, como se não tivesse parado.${contou}`, sim: `${nm} continua produzindo` });
    if (p.fn === 'retomar_producao') return Object.assign(r, { curto: 'a volta', tit: `${nm} não voltou?`, diz: `A conta de ${nm} volta a ficar guardada, parada desde as ${hm(R.ms(era && era.pausada_em) || p.t)}.`, sim: `${nm} ainda não voltou` });
    /* ela já começou em outra injetora: a daqui não volta, para não ficar em duas */ if (p.fn === 'encerrar_producao' && abertasDe(era.operador_id).length >= B.porPessoa()) return null; if (p.fn === 'encerrar_producao') return Object.assign(r, { curto: 'o encerramento', tit: `${nm} não encerrou?`, diz: `O turno de ${nm} volta a ficar aberto, do jeito que estava, e a linha sai da planilha.`, sim: 'Continuar o turno' });
    /* começou. Se foi no lugar de outra pessoa, a parada dela é o passo de antes, e dá para voltar os dois de uma vez */
    const l = q.e.passos, x = l[l.length - 2], de = p.de && x && x.fn === 'pausar_producao' && p.t - x.t <= 10 * MIN ? R.sessao(q.e, x.sid) : null;
    return Object.assign(r, { curto: p.de ? 'a troca' : 'o começo', troca: de, tit: p.de ? `${nm} não vai assumir?` : `Desfazer o começo de ${nm}?`, diz: p.de ? `Nada fica gravado no nome de ${nm}. A conta de ${primeiro(p.de)} está guardada.` : `Nada desta produção fica gravado, e a tela de começar volta preenchida para você acertar.`, sim: p.de ? 'Escolher outra pessoa' : 'Voltar e acertar' });
  }
  const botao = (q, tx, ac, cl) => `<button class="${cl}" data-ac="${ac || 'desfaz'}" data-id="${q.id}">${ic('desfaz')}${tx}</button>`;
  FL.chip = q => { const d = passoDe(q); return d ? botao(q, `<span>Desfazer <b>${esc(d.curto)}</b></span>`, 'desfaz', 'desf') : ''; };
  FL.semQuerer = q => { const d = passoDe(q); return d && d.p.fn === 'pausar_producao' ? botao(q, 'Parei sem querer', 'desfaz', 'bt desf-p') : ''; };
  FL.errei = (q, fn, ac, tx, sid) => { const d = passoDe(q); return d && d.p.fn === fn && (!sid || d.p.sid === sid) ? botao(q, tx, ac, 'bt grande') : ''; };
  FL.erreiCaixa = m => { const q = U.maq && le(U.maq), d = q && passoDe(q); return d && d.cx && d.cx.id === m.cx ? botao(q, 'Errei esta caixa', 'desfaz', 'bt grande') : ''; };
  /* encerrou nesta injetora e ninguém começou depois: o caminho de volta fica na tela inicial do tablet dela */
  FL.encerrou = () => { const id = memo.le('casa'); if (!id || mesa() || !B.maquinas().some(x => x.id === id)) return ''; const q = le(id), d = passoDe(q); return d && d.p.fn === 'encerrar_producao' ? `<button class="retoma volta-enc t${d.s.turno_id}" data-ac="desfaz" data-id="${id}">${ic('desfaz')}<span><b>${esc(d.nm)} encerrou às ${hm(d.p.t)}</b>Foi sem querer? Toque aqui</span>${ic('seta')}</button>` : ''; };
  JAN.desfaz = m => {
    const q = le(m.maq), d = passoDe(q); if (!d || d.p.id !== m.passo) return janela('Não dá mais para desfazer', '<p class="sub">Já fizeram outra coisa nesta injetora, ou passou do tempo. Para acertar um número, toque no quadradinho da hora e em Corrigir.</p><button class="bt primario grande" data-ac="fecha">Entendi</button>');
    return janela(esc(d.tit), `<p class="sub">${esc(d.diz)}</p>${erro(m)}<div class="col">${d.troca ? `<button class="bt primario grande" data-ac="desfaz-ok" data-id="tudo">${ic('desfaz')}${esc(primeiro(d.troca.operador))} continua na injetora</button><button class="bt grande" data-ac="desfaz-ok">${ic('trocaPessoa')}${esc(d.sim)}</button>` : `<button class="bt primario grande" data-ac="desfaz-ok">${ic('desfaz')}${esc(d.sim)}</button>`}<button class="bt grande" data-ac="fecha">Deixar como está</button></div>`, { classe: 't' + d.s.turno_id });
  };
  AC.desfaz = b => { const id = b.dataset.id || U.maq, d = passoDe(le(id)); if (d) abre('desfaz', { maq: id, passo: d.p.id, erro: '' }); else { toast('Passou do tempo de desfazer.'); desenha(); } };
  /* depois de dois minutos já é correção, e não toque errado: fica anotado para o Admin */
  const manda = (q, d) => B.rpc('desfazer_passo', { maquina: q.nome, passo: d.p.id, quem: U.visita && U.visita.de === 'admin' ? 'admin' : 'operador', tx: d.p.fn === 'encerrar_producao' || q.t - d.p.t > 2 * MIN ? `Desfez ${d.p.fn === 'apontar' ? `a contagem de ${plural(d.a ? d.a.injetadas : 0, 'injetada', 'injetadas')}` : d.p.fn === 'iniciar_producao' ? 'o começo' : d.curto} das ${hm(d.p.t)}, ${d.s.operador}` : '' });
  AC['desfaz-ok'] = async b => {
    const m = U.m, q = le(m.maq), d = passoDe(q); if (!d || d.p.id !== m.passo) return desenha(); const s = d.s, fn = d.p.fn; let r = await manda(q, d); if (r.error) { m.erro = r.error.message; return desenha(); }
    if (b.dataset.id === 'tudo' && d.troca) { const q2 = le(m.maq), d2 = passoDe(q2); if (d2 && d2.p.fn === 'pausar_producao') r = await manda(q2, d2); if (r.error) { m.erro = r.error.message; return desenha(); } U.m = null; toast(`${primeiro(d.troca.operador)} continua produzindo na ${q.nome}.`, 5000); return desenha(true); }
    if (fn === 'iniciar_producao' && d.p.de) { U.m = null; const z = le(m.maq); return abre('trocar', nova({ passo: 'quem', modo: 'pessoa', para: null, novo: null, turno: turnoSugerido(z.t, (z.quem || s).turno_id) })); }
    if (fn === 'iniciar_producao') return reabre(q, s, d.p);
    if (fn === 'encerrar_producao' && U.tela !== 'producao') { U.m = null; toast(`O turno de ${d.nm} continua aberto.`, 5000); return U.visita || K.PAINEL.includes(U.tela) ? desenha(true) : abreMaquina(m.maq); }
    U.m = null; toast(fn === 'fechar_caixa' ? `Caixa ${d.cx.caixa_num} desfeita. Rasgue a etiqueta que saiu.` : fn === 'apontar' ? 'Contagem desfeita.' : fn === 'encerrar_producao' ? `O turno de ${d.nm} continua aberto.` : fn === 'trocar_borracha' ? 'Desfeito: é a borracha de antes que está na máquina.' : 'Desfeito.', 5000); desenha(true);
  };
  /* começou com alguma coisa errada: a tela de conferir volta com o que estava preenchido */
  function reabre(q, s, p) {
    const o = ordem(s.op), x = achaPessoa(s.operador_id, s.operador, s.turno_id), a = (p.veio.apontamentos_hora || []).length ? q.e.apontamentos_hora.find(k => k.id === p.veio.apontamentos_hora[0]) : null; U.m = null; memo.grava('maq', null); if (!o) return vai('inicial', true);
    const pesado = q.e.livro.filter(k => k.tipo === 'pesou' && k.t === p.t).pop(); U.operador = x; U.turno = x.turno_id; U.ordem = o; U.c = { maq: q.id, kg: pesado ? pesado.kg : (s.borracha[0] || {}).kg, lote: s.lote_mp, arame: s.lote_arame, cav: s.cavidades }; if (a) Object.assign(U.c, { ja: 'sim', jaDe: s.trechos[0].i, jaN: a.injetadas, jaR: a.refugo });
    hist.splice(0, hist.length, 'inicial', 'modo', 'turno', 'operador', 'op'); U.visita = null; U.maq = null; U.tela = 'confirmar'; toast('Desfeito. Acerte e comece de novo.', 5000); desenha(true);
  }
  /* errou o número da hora: volta para a pergunta, com o que tinha digitado */
  AC['errei-hora'] = async () => { const q = le(U.maq), d = passoDe(q); if (!d || d.p.fn !== 'apontar') return AC.fecha(); const { a } = d, r = await manda(q, d); if (r.error) return toast(r.error.message); abre('hora', nova({ n: a.injetadas, r: a.refugo, obs: a.motivo || '' })); };

  /* ---------- o que vai mudar na injetora ----------
     Outra pessoa assume: a conta de quem está fica guardada. A pessoa vai para outra injetora, ou a peça mudou: a conta daqui fecha, com o total e a linha na planilha, e a outra começa do zero.
     Assim cada injetora e cada peça ficam com o desempenho delas */
  FL.abas = (m, q) => (q.s ? `<div class="tr-abas">${[['pessoa', 'trocaPessoa', 'Outra pessoa assume'], ['muda', 'troca', `${esc(primeiro(q.s.operador))} vai para outra injetora`], ['peca', 'caixa', 'A peça mudou']].map(([k, i, tx]) => `<button class="tr-a${m.modo === k ? ' sel' : ''}" data-ac="troca-modo" data-id="${k}" aria-pressed="${m.modo === k}">${ic(i)}<span>${tx}</span></button>`).join('')}</div>` : '');
  const ops = (menos, ac) => { const f = U.busca.trim().toLowerCase(), l = B.tabela('ordens_producao').filter(o => o.status === 'aberta' && o.op !== menos && (!f || o.op.toLowerCase().includes(f) || o.peca.toLowerCase().includes(f))).sort((a, b) => a.op.localeCompare(b.op)); return `<label class="busca">${ic('lupa')}<input id="busca-op" type="search" placeholder="Número da OP ou peça" autocomplete="off" value="${esc(U.busca)}"></label><div class="lista curta" data-rola="troca-op">${l.map(o => `<button class="item" data-ac="${ac}" data-id="${esc(o.op)}"><span class="op-num">${esc(o.op)}</span><span class="it-tx"><b>${esc(o.peca)}</b><span>${esc(o.materia_prima)}, ${o.cavidades} cavidades</span></span>${ic('seta')}</button>`).join('') || '<p class="vazio">Nenhuma ordem aberta com esse número.</p>'}</div>`; };
  FL.ops = ops;
  FL.trocar = (m, q) => {
    if (!q.s || !m.modo || m.modo === 'pessoa') return ''; const s = q.s, nm = esc(primeiro(s.operador)), op = { classe: 'alta' };
    if (m.modo === 'muda') return janela(`Trocar na ${esc(q.nome)}`, `${FL.abas(m, q)}<p class="sub">A conta de ${nm} fecha aqui e começa outra lá. O que já fez na ${esc(q.nome)} fica com o desempenho desta injetora.</p><h3>${nm} vai para qual?</h3><div class="escolhas">${B.maquinas().filter(x => x.id !== q.id).map(x => { const z = le(x.id); return `<button class="escolha${z.s ? ' ocupada' : ''}" data-ac="troca-para" data-id="${x.id}">${esc(x.nome)}<span>${z.s ? `com ${esc(primeiro(z.s.operador))}` : 'livre'}</span></button>`; }).join('')}</div>`, op);
    return janela(`Trocar na ${esc(q.nome)}`, `${FL.abas(m, q)}<p class="sub">A OP ${esc(s.op)} (${esc(s.peca)}) fecha com o que ${nm} já fez, e a nova começa do zero com a mesma pessoa.</p><h3>Qual é a ordem nova?</h3>${ops(s.op, 'troca-op')}`, op);
  };
  AC['troca-modo'] = b => { U.m.modo = b.dataset.id; U.busca = ''; desenha(); };
  AC['troca-para'] = b => abre('fim', novaFim({ caixaOk: false, depois: { tipo: 'muda', para: b.dataset.id } })); AC['troca-op'] = b => abre('fim', novaFim({ caixaOk: false, depois: { tipo: 'peca', op: b.dataset.id } }));
  /* a máquina parou para trocar o molde: quase sempre a peça muda junto */
  JAN.mesmaPeca = m => { const q = le(U.maq), s = q.s; if (!s || !q.parada || q.parada.id !== m.parada) return janela('A máquina já voltou', '<button class="bt primario grande" data-ac="fecha">Entendi</button>'); return janela('A peça continua a mesma?', `<p class="sub">A máquina parou para ${esc(R.motivoDe(q.parada).toLowerCase())}.</p><div class="col"><button class="bt primario grande" data-ac="volta-maq" data-mesma="1">${ic('certo')}Sim, continua ${esc(s.peca)}</button><button class="bt grande" data-ac="mudou-peca">${ic('caixa')}Não, agora é outra peça</button></div>`, { classe: 't' + s.turno_id }); };
  AC['mudou-peca'] = async () => { const q = le(U.maq); if (!(await acabaPausa(q))) return; U.busca = ''; abre('trocar', nova({ passo: 'quem', modo: 'peca', turno: q.s.turno_id, para: null, novo: null })); };

  /* a conta fechou: para onde a pessoa vai agora. Devolve true quando a tela já foi para outro lugar */
  FL.segue = (f, h) => {
    const d = f.depois, vel = U.visita; U.enc = null; if (d.tipo === 'muda') { U.enc = f; return false; }
    if (d.tipo === 'peca') {
      const o = ordem(d.op), x = achaPessoa(h.operador_id || f.pessoa, h.operador, h.turno_id), igual = o && String(o.materia_prima).trim().toLowerCase() === String(h.material).trim().toLowerCase(); if (!o) { U.enc = f; return false; }
      U.m = null; U.operador = x; U.turno = x.turno_id; U.ordem = o; U.c = { maq: U.maq, peca: h.op, kg: igual ? f.sobra : null, lote: igual ? h.lote_fim || h.lote_mp : '', arame: h.lote_arame, cav: o.cavidades }; hist.splice(0, hist.length, 'inicial', 'modo', 'turno', 'operador', 'op'); U.visita = vel; U.tela = 'confirmar'; toast(`OP ${h.op} fechada com ${plural(h.injetadas, 'injetada', 'injetadas')}.`, 5000); desenha(true); return true;
    }
    /* veio de outra injetora: a de lá está fechada, e a vida segue neste tablet */
    toast(`A conta de ${primeiro(h.operador)} na ${h.maquina} está fechada.`, 5000); U.visita = d.visita || null; segue(d); return true;
  };
  FL.depois = m => { const d = m.depois; if (!d || d.tipo !== 'muda') return ''; const z = le(d.para), nm = esc(primeiro(m.h.operador)); return `<p class="nota ir">${ic('troca')}<span><b>Agora ${nm} vai para a ${esc(z.nome)}.</b> No tablet de lá: Iniciar, Operador, e o nome ${nm}.${z.s ? ` ${esc(primeiro(z.s.operador))} ainda está nela.` : ''}</span></p>${z.s ? '' : `<button class="bt grande" data-ac="muda-aqui" data-id="${d.para}">Começar a ${esc(z.nome)} por este aparelho</button>`}`; };
  AC['muda-aqui'] = b => { const h = U.m.h, x = achaPessoa(h.operador_id, h.operador, h.turno_id); U.m = null; U.visita = null; U.operador = x; U.turno = x.turno_id; U.busca = ''; memo.grava('casa', b.dataset.id); hist.splice(0, hist.length, 'inicial', 'modo', 'turno', 'operador'); U.tela = 'op'; desenha(true); };

  /* ---------- uma pessoa, uma injetora (ou duas, se o Admin deixar em Ajustes) ----------
     Quem está com a conta aberta em outra injetora não começa nesta: fecha a de lá primeiro, daqui mesmo, e segue. Vale também para quem está no almoço ou no café */
  const situa = x => { const n = R.totais(B.visao(x.maq), x.s.id).injetadas; return `<p class="nota">${ic(x.s.situacao === 'rodando' ? 'pulso' : 'relogio')}<span><b>${esc(x.nome)}</b>, ${x.s.situacao === 'rodando' ? `produzindo desde as ${hmd(x.s.trechos[x.s.trechos.length - 1].i)}` : `em ${esc(K.nomeRef(x.s))} desde as ${hmd(R.ms(x.s.pausada_em))}`}, com ${plural(n, 'injetada', 'injetadas')}</span></p>`; };
  JAN.qual = m => {
    const o = m.pessoa, l = abertasDe(o.id), nm = esc(primeiro(o.nome)), aqui = m.aqui || null, meu = daqui(), eu = aqui ? null : l.find(x => x.maq === meu), fora = l.filter(x => x.maq !== (aqui || meu)); if (!fora.length && !eu) return janela('Pode seguir', `<p class="sub">${nm} não tem mais conta aberta em outra injetora.</p><button class="bt primario grande" data-ac="qual-segue">Continuar</button>`);
    const x = fora[0], bt = (y, cl, tx) => `<button class="bt ${cl}grande" data-ac="veio" data-id="${y.maq}">${ic('troca')}${tx}</button>`; if (eu) return janela(`${nm} já está na ${esc(eu.nome)}`, `${l.map(situa).join('')}<div class="col"><button class="bt primario grande" data-ac="abre-maq" data-id="${eu.maq}">Continuar na ${esc(eu.nome)}</button>${bt(eu, '', `Vai para outra: fechar a conta da ${esc(eu.nome)}`)}</div>`, { classe: 't' + o.turno_id });
    const lim = B.porPessoa(), cabe = fora.length < lim; if (fora.length > 1) return janela(`${nm} já está em ${fora.length} injetoras`, `${fora.map(situa).join('')}<p class="sub">Uma pessoa fica no máximo em ${lim > 1 ? 'duas injetoras' : 'uma injetora'} de cada vez. Para seguir aqui, feche uma.</p><div class="col">${fora.map((y, k) => bt(y, k ? '' : 'primario ', `Saiu da ${esc(y.nome)}: fechar a conta de lá`)).join('')}<button class="bt grande sai" data-ac="fecha">Voltar</button></div>`, { classe: 't' + o.turno_id });
    return janela(`${nm} já está na ${esc(x.nome)}`, `${fora.map(situa).join('')}<p class="sub">${cabe ? 'Uma pessoa pode ficar em até duas injetoras ao mesmo tempo, cada uma com a conta dela.' : 'Uma pessoa só fica em uma injetora de cada vez. Para seguir aqui, feche a conta de lá.'}</p><div class="col">${cabe ? `<button class="bt primario grande" data-ac="qual-segue">${ic('mais')}Fica nas duas: começar aqui também</button>` : ''}${bt(x, cabe ? '' : 'primario ', `Saiu da ${esc(x.nome)}: fechar a conta de lá`)}${aqui ? '' : `<button class="bt grande" data-ac="abre-maq" data-id="${x.maq}">Abrir a ${esc(x.nome)} ${mesa() ? 'aqui' : 'neste tablet'}</button>`}<button class="bt grande sai" data-ac="fecha">Voltar</button></div>`, { classe: 't' + o.turno_id });
  };
  /* nada mais aberto em outro lugar: segue de onde a trava parou */
  const segue = d => { U.m = null; if (d.aqui) { U.maq = d.aqui; U.ses = U.sumiu = null; U.tela = 'producao'; hist.length = 0; const q = le(d.aqui), s = d.retoma && R.sessao(q.e, d.retoma); if (d.so || (d.retoma && !s)) return desenha(true); if (d.retoma) return q.s ? (abre('trocar', nova({ n: recem(q), passo: 'conta', modo: 'pessoa', vai: d.vai || '', para: d.retoma, novo: null, turno: s.turno_id })), desenha(true)) : AC.retomar({ dataset: { para: d.retoma } }); if (!q.s) return AC['troca-novo']({ dataset: { id: d.pessoa.id, sabe: '1' } }); abre('trocar', nova({ n: recem(q), passo: 'conta', modo: 'pessoa', vai: d.vai || '', novo: d.pessoa.id, para: null, turno: q.s.turno_id })); return desenha(true); } U.maq = memo.le('maq'); U.operador = achaPessoa(d.pessoa.id, d.pessoa.nome, d.pessoa.turno_id); U.turno = U.operador.turno_id; U.busca = ''; hist.splice(0, hist.length, 'inicial', 'modo', 'turno', 'operador'); U.tela = 'op'; desenha(true); };
  const leva = m => ({ pessoa: m.pessoa, aqui: m.aqui || null, retoma: m.retoma || null, vai: m.vai || '', so: !!m.so }); AC['qual-segue'] = () => segue(leva(U.m));
  /* fecha a conta de lá sem sair daqui. Quem ainda aparece produzindo diz até que horas ficou e quanto fez; quem já tinha parado só confere */
  AC.veio = b => {
    const m = U.m, id = b.dataset.id, q = le(id), s = q.e.producoes_ativas.find(x => x.operador_id === m.pessoa.id); if (!s) { toast('Essa conta já foi fechada.'); return desenha(); } const depois = Object.assign({ tipo: 'veio', visita: m.aqui ? U.visita : null }, leva(m));
    U.visita = { de: 'inicial', hist: [] }; U.maq = id; /* a tela agora é da outra injetora: não segue mais a produção desta */ U.ses = U.sumiu = null; U.m = null; hist.length = 0; if (s.situacao === 'rodando') { U.tela = 'producao'; return abre('fim', novaFim({ caixaOk: false, saiu: q.t, depois })); } U.enc = Object.assign(fechamento(q, s, { inj: 0, ref: 0 }), { depois }); U.tela = 'encerrar'; desenha(true);
  };
  const pessoaDe = s => ({ id: s.operador_id, nome: s.operador, turno_id: s.turno_id }), emOutra = (o, quantas) => abertasDe(o.id).filter(x => x.maq !== U.maq).length >= (quantas || 1);
  FL.outra = o => { if (!emOutra(o)) return false; abre('qual', { pessoa: { id: o.id, nome: o.nome, turno_id: o.turno_id }, aqui: U.maq, vai: U.m && U.m.tipo === 'trocar' ? U.m.vai : '' }); return true; };
  /* quem ia voltar do almoço aqui foi para outra injetora no meio do caminho */
  FL.volta = (q, sid) => { const s = R.sessao(q.e, sid), o = s && pessoaDe(s); if (!o || !emOutra(o, B.porPessoa())) return false; abre('qual', { pessoa: o, aqui: q.id, retoma: sid, vai: U.m && U.m.tipo === 'trocar' ? U.m.vai : '' }); return true; };
  /* já estava em duas quando a trava chegou, ou dois tablets sem internet começaram ao mesmo tempo: as duas telas pedem para fechar uma */
  FL.emDuas = q => { const l = abertasDe(q.s.operador_id).filter(y => y.maq !== q.id), x = l.length >= B.porPessoa() ? l[0] : null; return x ? { tom: 'forte cobra', txt: `${primeiro(q.s.operador)} também está com a conta aberta na ${x.nome}. Feche a de lá.`, bt: 'Fechar', ac: 'fecha-la', id: x.maq } : null; };
  AC['fecha-la'] = b => { const q = le(U.maq); U.m = { tipo: 'qual', pessoa: pessoaDe(q.s), aqui: q.id, so: true }; AC.veio(b); };
  FL.saiuAs = (q, m) => `<h3>Até que horas ${esc(primeiro(q.s.operador))} ficou na ${esc(q.nome)}?</h3><button class="campo" data-ac="tec" data-campo="saiu"><span>Saiu de lá às</span><b>${hm(m.saiu)}</b></button>`;
  const noDia = (q, min) => { const x = R.meiaNoite(q.t) + min * MIN; return x > q.t + MIN ? x - R.DIA : x; };
  FL.noDia = noDia; FL.tec.saiu = () => { const m = U.m, q = le(U.maq); abreTec({ rel: 1, tit: 'Saiu de lá às', dica: `Entre ${hm(R.contaDesde(q.e, q.s))}, a última contagem, e agora.`, ok: v => { const t = noDia(q, v); if (t < R.contaDesde(q.e, q.s)) { m.erro = `A última contagem foi às ${hm(R.contaDesde(q.e, q.s))}. Coloque uma hora depois dela.`; return; } m.saiu = Math.min(q.t, t); m.erro = ''; } }); };

  /* ---------- já estava produzindo ----------
     Abriu o app tarde: a injetora aparece sem ninguém desde o começo do turno. A tela pergunta, e a produção vale desde a hora certa */
  function desdeLivre(c, q) {
    if (!c.maq || c.de || c.peca || !q || q.s || !U.operador) return null; const tu = R.turnoPorId(U.operador.turno_id), t = q.t, ini = R.diaDoTurno(tu.id, t) + tu.entra * MIN, usos = q.e.producoes_ativas.flatMap(s => s.trechos.map(x => x.f || t)).concat(q.e.historico_turnos.flatMap(h => (h.trechos || []).map(x => x[1]))), /* ela estava em outra injetora até agora há pouco: é dali que conta */ dela = B.maquinas().filter(m => m.id !== c.maq).flatMap(m => { const e = B.visao(m.id); return e.producoes_ativas.filter(s => s.operador_id === U.operador.id).flatMap(s => s.trechos.map(x => x.f || t)).concat(e.historico_turnos.filter(h => h.operador === U.operador.nome).flatMap(h => (h.trechos || []).map(x => x[1]))); }), de = Math.max(ini, ...usos.concat(dela).filter(x => x <= t)); return t - de >= 25 * MIN && t - de < 12 * HORA && t < R.diaDoTurno(tu.id, t) + tu.sai * MIN + 3 * HORA ? de : null;
  }
  const dizJa = c => { const n = c.jaN; return n == null ? 'digitar' : int(n); };
  FL.jaEstava = (c, q) => {
    const de = desdeLivre(c, q); if (de == null) { c.ja = null; return ''; } const nm = esc(primeiro(U.operador.nome)), campo = (k, tx, v) => `<button class="campo" data-ac="tec" data-campo="${k}"><span>${tx}</span><b>${v}</b></button>`;
    return `<h2 id="ja-h">${nm} já estava produzindo?</h2><p class="nota">${ic('relogio')}<span>Não tem nada lançado de ${nm} na ${esc(q.nome)} desde as <b>${hm(de)}</b>.</span></p><div class="escolhas">${[['nao', 'Não, começa agora'], ['sim', 'Sim, desde antes']].map(([k, tx]) => `<button class="escolha${c.ja === k ? ' sel' : ''}" data-ac="ja" data-id="${k}">${tx}</button>`).join('')}</div>${c.ja === 'sim' ? `<div class="campos">${campo('jade', 'Começou às', hm(c.jaDe == null ? (c.jaDe = de) : c.jaDe))}${campo('jan', 'Injetadas até agora', c.jaN == null ? '<em>digitar</em>' : dizJa(c))}${campo('jar', 'Refugo, em peças', int(c.jaR || 0))}</div>` : ''}`;
  };
  AC.ja = b => { U.c.ja = b.dataset.id; desenha(); };
  FL.tec.jade = () => { const c = U.c, q = le(c.maq), de = desdeLivre(c, q); abreTec({ rel: 1, tit: 'Começou a produzir às', dica: de == null ? '' : `A injetora está livre desde as ${hm(de)}.`, ok: v => { c.jaDe = noDia(q, v); } }); };
  FL.tec.jan = () => abreTec({ tit: 'Injetadas até agora', ok: v => { U.c.jaN = v; } }); FL.tec.jar = () => abreTec({ tit: 'Refugo, em peças', ok: v => { U.c.jaR = v; } });
  FL.jaFalta = c => { const q = c.maq && le(c.maq); if (desdeLivre(c, q) == null) return ''; if (!c.ja) { const e = document.getElementById('ja-h'); if (e) e.scrollIntoView({ block: 'center' }); return 'Diga se já estava produzindo antes de agora.'; } if (c.ja === 'sim' && c.jaN == null) return 'Digite quantas injetadas já fez.'; return c.ja === 'sim' && !(c.jaDe < q.t) ? 'Confira a hora em que começou.' : ''; };
  FL.jaVai = (c, o) => (c.ja === 'sim' && c.jaN != null ? { inicio: R.iso(c.jaDe), ja: { id: 'ja' + Math.random().toString(36).slice(2, 12), injetadas: c.jaN, refugo: c.jaR || 0 }, kg_peca: pesoPeca(o) } : {});

  /* ---------- hora extra ----------
     Na hora da saída a tela não diz nada. Só ao encerrar a pessoa marca se fez. Marcou que sim, o app puxa o que passou do horário do turno, antes e depois, e cada período dá para mudar */
  const FOLGA = 10 * MIN, somaEx = l => l.reduce((n, [i, f]) => n + (i != null && f > i ? f - i : 0), 0), dizEx = l => l.map(([i, f]) => `das ${hm(i)} às ${hm(f)}`).join(' e ');
  FL.foraDoTurno = (tu, dia, de, ate) => { const a = dia + tu.entra * MIN, b = dia + tu.sai * MIN; return [[de, Math.min(a, ate)], [Math.max(b, de), ate]].filter(([i, f]) => f - i >= MIN).map(([i, f]) => [Math.floor(i / MIN) * MIN, Math.floor(f / MIN) * MIN]); };
  FL.passouDoTurno = l => l.some(([i, f]) => f - i > FOLGA); const donoEx = () => (U.tela === 'lancar' ? U.lanca : U.enc);
  FL.extra = (x, tu) => {
    const v = x.exFora.filter(([i, f]) => f - i > FOLGA), hora = t => (t == null ? '<em>digitar</em>' : hm(t)), campo = (k, i, tx, t) => `<button class="campo" data-ac="tec" data-campo="${k}:${i}"><span>${tx}</span><b>${hora(t)}</b></button>`;
    return `<h3 id="he-h">Fez hora extra?</h3>${v.length ? `<p class="dica">Produziu ${esc(dizEx(v))}, fora do horário do ${esc(tu.nome)}.</p>` : ''}<div class="escolhas">${[['nao', 'Não'], ['sim', 'Sim']].map(([k, tx]) => `<button class="escolha${x.he === k ? ' sel' : ''}" data-ac="he" data-id="${k}">${tx}</button>`).join('')}</div>${x.he !== 'sim' ? '' : `${x.ex.map(([i, f], k) => `<div class="campos ex-l">${campo('ex-i', k, 'Hora extra, das', i)}${campo('ex-f', k, 'até as', f)}${x.ex.length > 1 ? `<button class="ex-x" data-ac="ex-tira" data-id="${k}" aria-label="Tirar este período">${ic('lixo')}</button>` : ''}</div>`).join('')}<p class="nota">${ic('relogio')}<span>${somaEx(x.ex) ? `<b>${dur(somaEx(x.ex))} de hora extra.</b> ` : ''}Toque na hora para mudar.</span></p>`}`;
  };
  AC.he = b => { const x = donoEx(); x.he = b.dataset.id; if (x.he === 'sim' && !x.ex.length) x.ex = x.exFora.length ? x.exFora.map(p => p.slice()) : [[null, null]]; desenha(); const l = document.querySelector('.ex-l'); if (l) l.scrollIntoView({ block: 'center' }); }; AC['ex-tira'] = b => { donoEx().ex.splice(Number(b.dataset.id), 1); desenha(); };
  /* a hora digitada é a mais perto do período: no turno da noite ela pode ser de ontem ou de hoje */
  const perto = (ref, min) => [-1, 0, 1].map(k => R.meiaNoite(ref) + k * R.DIA + min * MIN).sort((a, b) => Math.abs(a - ref) - Math.abs(b - ref))[0];
  FL.perto = perto; const horaEx = (lado, tit) => i => { const x = donoEx(), p = x.ex[i], ref = p[lado] || p[1 - lado] || (x.exFora[0] || [])[1] || x.ate || x.f || B.agora(); abreTec({ rel: 1, tit, dica: '', ok: v => { const t = perto(ref, v); if (t > B.agora() + MIN) return toast('Essa hora ainda não chegou.'); p[lado] = t; } }); };
  Object.assign(FL.tec, { 'ex-i': horaEx(0, 'Hora extra: começou às'), 'ex-f': horaEx(1, 'Hora extra: terminou às') });
  const mostraEx = () => { const h = document.getElementById('he-h'); if (h) h.scrollIntoView({ block: 'center' }); };
  FL.extraFalta = x => { const f = !x.he ? 'Marque se fez hora extra.' : x.he === 'nao' ? '' : x.ex.some(p => p[0] == null || p[1] == null) ? 'Diga de que horas até que horas foi a hora extra.' : x.ex.some(p => !(p[1] > p[0])) ? 'Na hora extra, a hora em que terminou precisa ser depois da que começou.' : ''; if (f) mostraEx(); return f; };
  FL.extraVai = x => (x.he === 'sim' ? { hora_extra: 'sim', hora_extra_detalhe: `${dur(somaEx(x.ex))}, ${dizEx(x.ex)}`, extra: x.ex.map(p => p.slice()) } : { hora_extra: 'nao', hora_extra_detalhe: '' });

  /* ---------- lançar produção que faltou ----------
     Alguém esqueceu de apontar, ou o aparelho falhou. Qualquer operador lança, no nome de quem fez: os três passos de sempre, e depois onde, quando e quanto. Vira um turno já encerrado, marcado
     como lançado depois, com a hora e o aparelho, para o Admin conferir */
  const DIA = R.DIA, turnoL = () => R.turnoPorId(U.lanca.quem.turno_id), diaAntes = d => R.meiaNoite(d - 12 * HORA);
  AC.lancar = () => { const de = U.tela; U.m = null; U.lanca = { de, sec: null, quem: null, ordem: null, maq: null, dia: null, i: null, f: null, n: null, r: 0, cav: null, modo: 'total', horas: {}, parou: true, mot: '', motTx: '', mexeu: false, he: '', ex: [], exFora: [] }; hist.splice(0, hist.length, de); U.tela = 'turno'; desenha(true); };
  /* o dia do turno: o de agora ou, se ele ainda não começou, o anterior. 'min' é a hora do relógio; no turno da noite, a madrugada é do dia seguinte */
  const diasL = tu => { const t = B.agora(), d = R.diaDoTurno(tu.id, t), a = d + tu.entra * MIN > t - 5 * MIN ? diaAntes(d) : d; return [a, diaAntes(a)]; }, emMs = (dia, tu, min) => R.meiaNoite(dia + (tu.sai > 1440 && min < (tu.sai - 1440 + tu.entra) / 2 ? 36 : 12) * HORA) + min * MIN, minDe = t => Math.round((t - R.meiaNoite(t)) / MIN);
  const nomeDia = d => { const h = R.meiaNoite(B.agora()), x = new Date(d), dm = `${p2(x.getDate())}/${p2(x.getMonth() + 1)}`; return d === h ? ['Hoje', dm] : d === diaAntes(h) ? ['Ontem', dm] : [x.toLocaleDateString('pt-BR', { weekday: 'long' }).split('-')[0].replace(/^./, c => c.toUpperCase()), dm]; };
  /* quem já tem produção nesta injetora entre as duas horas: a de hoje está no estado dela, e a dos outros dias no histórico, quando este aparelho pode ver */
  const nela = (maq, a, b) => { const e = B.visao(maq), ja = R.ocupadaEntre(e, a, b), ids = new Set(e.historico_turnos.concat(e.producoes_ativas).map(x => x.id)); return ja.concat(B.tabela('historico_turnos').filter(h => h.maquina === e.maquina && !ids.has(h.id)).flatMap(h => (h.trechos || []).filter(([i, f]) => Math.min(f, b) - Math.max(i, a) >= MIN).map(([i, f]) => ({ id: h.id, operador: h.operador, i, f })))).sort((x, y) => x.i - y.i); };
  /* o maior pedaço do turno em que a injetora aparece sem ninguém, e a pessoa não estava em outra: é quase sempre o que faltou */
  const elaFora = L => B.tempoDe(L.quem.id, L.quem.nome, le(L.maq).nome);
  function vago(L) { const tu = turnoL(), a = L.dia + tu.entra * MIN, b = Math.min(L.dia + tu.sai * MIN, Math.floor(B.agora() / MIN) * MIN); if (!L.maq || !(b > a)) return null; let i = a, m = null; for (const x of nela(L.maq, a, b).concat(elaFora(L).filter(y => y.f > a && y.i < b)).sort((p, q) => p.i - q.i).concat({ i: b, f: b })) { const f = Math.min(b, x.i); if (f - i >= 5 * MIN && (!m || f - i > m[1] - m[0])) m = [i, f]; i = Math.max(i, x.f); } return m; }
  const sugere = L => { if (L.mexeu) return; const v = vago(L); L.i = v ? v[0] : null; L.f = v ? v[1] : null; L.horas = {}; };
  FL.lanca = () => { const L = U.lanca, meu = daqui(), na = ondeEsta(U.ordem)[0]; L.quem = U.operador; L.ordem = U.ordem; L.cav = U.ordem.cavidades; L.dia = diasL(turnoL())[0]; L.maq = L.maq || meu || (na && na.id) || null; L.mexeu = false; sugere(L); vai('lancar'); };
  const refeicoes = L => (L.i == null || L.f == null ? [] : turnoL().refeicoes.map(p => [L.dia + p.de * MIN, L.dia + p.ate * MIN, p.nome]).filter(([a, b]) => a > L.i + 10 * MIN && b < L.f - 10 * MIN));
  const trechos = L => { const r = [[L.i, L.f]]; if (L.parou) for (const [a, b] of refeicoes(L)) { const u = r.pop(); r.push([u[0], a], [b, u[1]]); } return r; };
  /* de hora em hora dentro de cada pedaço. Sobra de menos de dez minutos fica na última */
  const faixas = L => trechos(L).flatMap(([a, b]) => { const l = []; for (let i = a; i < b;) { let f = i + HORA; if (f > b - 10 * MIN) f = b; l.push([i, f]); i = f; } return l; }), deHora = L => faixas(L).map(([a, b]) => ({ i: a, f: b, n: L.horas[a] }));
  /* passou do horário do turno: aí, e só aí, pergunta da hora extra. Mudou o horário, pergunta de novo */
  function extraL(L) { const l = L.i != null && L.f > L.i ? FL.foraDoTurno(turnoL(), L.dia, L.i, L.f) : []; if (JSON.stringify(l) !== JSON.stringify(L.exFora)) { L.exFora = l; L.he = ''; L.ex = []; } return FL.passouDoTurno(l); }
  const totalL = L => (L.modo === 'horas' ? deHora(L).reduce((n, x) => n + (x.n || 0), 0) : L.n);
  function pedido(L) {
    const tu = turnoL(), o = L.ordem, tr = trechos(L), n = totalL(L); let falta = L.r; const contas = L.modo === 'horas' ? deHora(L).map(x => ({ f: x.f, injetadas: x.n || 0, refugo: 0 })) : [{ f: L.f, injetadas: n, refugo: 0 }]; for (let k = contas.length - 1; k >= 0 && falta > 0; k--) { const c = Math.min(falta, contas[k].injetadas * L.cav); contas[k].refugo = c; falta -= c; } if (falta > 0) contas[contas.length - 1].refugo += falta;
    const nome = le(L.maq).nome; return { maquina: nome, operador_id: L.quem.id, operador: L.quem.nome, turno_id: tu.id, op_id: o.id, op: o.op, peca: o.peca, material: o.materia_prima, cavidades: L.cav, meta_hora: o.meta_hora, dia: L.dia, trechos: tr, contas, motivo_refugo: L.r ? L.mot || 'Outro' : '', motivo_refugo_detalhe: L.r && L.mot === 'Outro' ? L.motTx.trim() : '', ...(extraL(L) ? FL.extraVai(L) : FL.extraVai({})), quem: L.de === 'admin' ? 'admin' : 'operador', por: mesa() ? 'computador' : `tablet da ${(B.maquinas().find(x => x.id === daqui()) || { nome: 'fábrica' }).nome}`, tx: `Produção de ${L.quem.nome}, ${nomeDia(L.dia)[1]}, das ${hm(L.i)} às ${hm(L.f)}, com ${plural(n, 'injetada', 'injetadas')}` };
  }
  const dizQuem = l => l.map(x => `${primeiro(x.operador)}, das ${hm(x.i)} às ${x.f === Infinity ? 'agora' : hm(x.f)}`).join('; ');
  const foraL = L => B.noutra({ maquina: le(L.maq).nome, operador_id: L.quem.id, operador: L.quem.nome, trechos: trechos(L) });
  const faltaL = L => {
    if (!L.maq) return 'Escolha a injetora.'; if (L.i == null || L.f == null) return 'Diga de que horas até que horas.'; if (!(L.f > L.i)) return 'A hora em que terminou precisa ser depois da que começou.'; if (L.f > B.agora() + MIN) return 'Essa hora ainda não chegou.';
    const o = trechos(L).flatMap(([a, b]) => nela(L.maq, a, b)); if (o.length) return `Nesse horário a injetora já tem produção: ${dizQuem(o)}.`; const z = foraL(L); if (z) return z.tx; if (L.modo === 'horas' && deHora(L).some(x => x.n == null)) return 'Falta digitar alguma hora. Se não fez nenhuma, coloque 0.'; if (totalL(L) == null) return 'Digite quantas injetadas fez.'; if (L.r > totalL(L) * L.cav) return `Refugo maior que a produção: são ${plural(totalL(L) * L.cav, 'peça', 'peças')}.`;
    if (L.r && !L.mot) return 'Escolha o motivo do refugo.'; if (L.r && L.mot === 'Outro' && !L.motTx.trim()) return 'Escreva o motivo do refugo.'; return extraL(L) ? FL.extraFalta(L) : '';
  };
  TELAS.lancar = () => {
    const L = U.lanca, tu = turnoL(), o = L.ordem, adm = L.de === 'admin', dias = diasL(tu), fora = !dias.includes(L.dia), campo = (k, tx, v) => `<button class="campo" data-ac="tec" data-campo="${k}"><span>${tx}</span><b>${v}</b></button>`, vz = '<em>digitar</em>', esco = (ac, id, sel, a, b) => `<button class="escolha${sel ? ' sel' : ''}" data-ac="${ac}" data-id="${esc(id)}">${esc(a)}${b ? `<span>${esc(b)}</span>` : ''}</button>`;
    const certo = L.maq && L.i != null && L.f > L.i, oc = certo ? trechos(L).flatMap(([a, b]) => nela(L.maq, a, b)) : [], ou = certo && !oc.length ? foraL(L) : null, v = oc.length || ou ? vago(L) : null, rf = certo ? refeicoes(L) : [], cheio = L.maq && !vago(L) && !L.mexeu, m = B.tabela('motivos').filter(x => x.categoria === 'refugo' && x.texto !== 'Sem Refugo').sort((a, b) => a.ordem - b.ordem);
    return `<section class="tela conf lanc t${tu.id}">${cab('Onde, quando e quanto?', `Lançar produção, passo 4 de 4`)}<div class="rolagem" data-rola="lanc">
      <div class="conf-quem">${letra(tu.id)}<span><b>${esc(L.quem.nome)}</b>OP ${esc(o.op)}, ${esc(o.peca)}, meta de ${int(o.meta_hora)} por hora</span></div>
      <h2>Em qual injetora?</h2><div class="escolhas">${B.maquinas().map(x => esco('lx-maq', x.id, L.maq === x.id, x.nome)).join('')}</div>
      <h2>Quando?</h2><div class="escolhas">${dias.map(d => esco('lx-dia', d, L.dia === d, ...nomeDia(d))).join('')}${adm ? `<label class="escolha dia-livre${fora ? ' sel' : ''}">Outro dia<input type="date" data-ch="lx-data" value="${fora ? diaIso(L.dia) : ''}" max="${diaIso(dias[0])}"></label>` : ''}</div>
      <div class="campos">${campo('lx-i', 'Começou às', L.i == null ? vz : hm(L.i))}${campo('lx-f', 'Terminou às', L.f == null ? vz : hm(L.f))}</div>
      ${oc.length || ou ? `<p class="nota atencao">${ic('alerta')}<span>${ou ? esc(ou.tx) : `Nesse horário a injetora já tem produção: ${esc(dizQuem(oc))}.`}</span>${v ? `<button class="bt" data-ac="lx-vago">Usar ${hm(v[0])} às ${hm(v[1])}</button>` : ''}</p>` : cheio ? `<p class="nota atencao">${ic('alerta')}<span>Neste turno a injetora já tem produção o tempo todo. Se o nome ou o número está errado, quem acerta é o Corrigir.</span></p>` : L.dia !== dias[0] && !adm ? `<p class="nota">${ic('relogio')}<span>Este aparelho só vê o turno de agora. Confira se a produção desse dia já não foi lançada.</span></p>` : ''}
      ${rf.length ? `<h3>Parou para ${rf.map(x => K.oA(x[2], 'o', 'a')).join(' e ')}, ${rf.map(x => `das ${hm(x[0])} às ${hm(x[1])}`).join(' e ')}?</h3><div class="escolhas">${esco('lx-parou', '1', L.parou, 'Parou')}${esco('lx-parou', '', !L.parou, 'Não parou')}</div>` : ''}
      ${certo && extraL(L) ? FL.extra(L, tu) : ''}<h2>Quanto fez?</h2><div class="escolhas">${esco('lx-modo', 'total', L.modo === 'total', 'Só o total')}${esco('lx-modo', 'horas', L.modo === 'horas', 'Hora a hora')}</div>
      ${L.modo === 'horas' ? (certo ? `<div class="campos lx-h">${deHora(L).map(x => campo(`lx-h:${x.i}`, `${hm(x.i)} às ${hm(x.f)}`, x.n == null ? vz : int(x.n))).join('')}</div><p class="nota">${ic('certo')}<span>Total de <b>${plural(totalL(L), 'injetada', 'injetadas')}</b>.</span></p>` : '<p class="nota">Diga primeiro de que horas até que horas.</p>') : ''}
      <div class="campos">${L.modo === 'total' ? campo('lx-n', 'Injetadas', L.n == null ? vz : int(L.n)) : ''}${campo('lx-r', 'Refugo, em peças', int(L.r))}${campo('lx-cav', 'Cavidades', L.cav)}</div>
      ${L.r > 0 ? `<h3>Motivo do refugo</h3><div class="escolhas">${m.map(x => esco('lx-mot', x.texto, L.mot === x.texto, x.texto)).join('')}</div>${L.mot === 'Outro' ? `<textarea data-in="lx-mottx" id="lx-mottx" placeholder="Qual foi o motivo?">${esc(L.motTx)}</textarea>` : ''}` : ''}</div>
      <div class="pe"><button class="bt primario grande" data-ac="lanca-ver">Conferir</button></div></section>`;
  };
  const diaIso = d => { const x = new Date(d); return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`; };
  AC['lx-maq'] = b => { const L = U.lanca; L.maq = b.dataset.id; sugere(L); desenha(); }; AC['lx-dia'] = b => { const L = U.lanca, era = L.dia, d = Number(b.dataset.id); if (L.mexeu) for (const k of ['i', 'f']) if (L[k] != null) L[k] = emMs(d, turnoL(), minDe(L[k])); if (era !== d) L.horas = {}; L.dia = d; sugere(L); desenha(); };
  ENT['lx-data'] = v => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v); if (!m || !U.lanca) return; const d = new Date(+m[1], +m[2] - 1, +m[3]).getTime(); if (d > diasL(turnoL())[0]) return toast('Esse dia ainda não chegou.'); if (B.precisa) B.precisa('historico_turnos', d - DIA); AC['lx-dia']({ dataset: { id: String(d) } }); }; ENT['lx-mottx'] = v => { if (U.lanca) U.lanca.motTx = v; };
  AC['lx-vago'] = () => { const L = U.lanca, v = vago(L); if (v) { L.i = v[0]; L.f = v[1]; L.horas = {}; } desenha(); }; AC['lx-parou'] = b => { U.lanca.parou = !!b.dataset.id; U.lanca.horas = {}; desenha(); }; AC['lx-modo'] = b => { U.lanca.modo = b.dataset.id; desenha(); }; AC['lx-mot'] = b => { U.lanca.mot = b.dataset.id; desenha(); };
  const horaL = (k, tit) => () => { const L = U.lanca, tu = turnoL(); abreTec({ rel: 1, tit, dica: `${tu.nome}, ${tu.horario}.`, ok: v => { L[k] = emMs(L.dia, tu, v); L.mexeu = true; L.horas = {}; } }); };
  Object.assign(FL.tec, { 'lx-i': horaL('i', 'Começou às'), 'lx-f': horaL('f', 'Terminou às'), 'lx-n': () => abreTec({ tit: 'Injetadas', ok: v => { U.lanca.n = v; } }), 'lx-r': () => abreTec({ tit: 'Refugo, em peças', ok: v => { U.lanca.r = v; if (!v) U.lanca.mot = ''; } }), 'lx-cav': () => abreTec({ tit: 'Cavidades', max: 2, ok: v => { if (v > 0) U.lanca.cav = v; } }), 'lx-h': i => { const L = U.lanca, x = deHora(L).find(y => String(y.i) === i); if (x) abreTec({ tit: `Injetadas das ${hm(x.i)} às ${hm(x.f)}`, ok: v => { L.horas[x.i] = v; } }); } });
  AC['lanca-ver'] = () => { const f = faltaL(U.lanca); if (f) return toast(f, 5000); abre('lancado', { erro: '' }); };
  /* a conta é feita de verdade numa cópia: o que aparece aqui é o que vai ficar */
  JAN.lancado = m => {
    const L = U.lanca; if (!L) return janela('Lançar produção', '<button class="bt grande" data-ac="fecha">Fechar</button>'); const v = pedido(L), e = JSON.parse(JSON.stringify(B.visao(L.maq))), r = R.aplicar(e, { id: 'ensaio', t: B.agora(), k: 'rpc', fn: 'lancar_turno', v: Object.assign({ id: 'ensaio' }, v) }), h = e.historico_turnos.find(x => x.id === 'ensaio'), meta = h ? h.meta_hora * h.duracao_ms / HORA : 0, p = meta > 0 ? Math.round(h.injetadas * 100 / meta) : null, muito = p > 150, l = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
    if (!r.ok) return janela('Não dá para lançar assim', `<p class="nota atencao">${ic('alerta')}<span>${esc(r.erro)}</span></p><button class="bt primario grande" data-ac="fecha">Voltar e acertar</button>`);
    return janela('Confirma o que vai lançar?', `<div class="cf${muito ? ' longe' : ''}"><b>${int(h.injetadas)}</b><span>${h.injetadas === 1 ? 'injetada' : 'injetadas'} de ${esc(primeiro(h.operador))}, das ${hm(L.i)} às ${hm(L.f)}</span></div>${muito ? `<p class="nota atencao">${ic('alerta')}<span>Nesse tempo a meta é <b>${int(meta)}</b>. Confira o número.</span></p>` : ''}<dl class="soma">${l('Injetora', esc(v.maquina))}${l('Dia', nomeDia(L.dia).join(', '))}${l('Peça', `${esc(h.peca)}, OP ${esc(h.op)}`)}${l('Da meta', p == null ? '–' : `${p}%, a meta era ${int(meta)}`)}${l('Refugo', plural(h.refugo, 'peça', 'peças'))}</dl><p class="dica">Fica marcada como lançada depois, para o Admin conferir.</p>${erro(m)}<div class="col">${muito ? `<button class="bt primario grande" data-ac="fecha">${ic('lapis')}Corrigir o número</button><button class="bt grande" data-ac="lanca-ok">Está certo, lançar</button>` : `<button class="bt primario grande" data-ac="lanca-ok">${ic('certo')}Lançar</button><button class="bt grande" data-ac="fecha">Voltar e corrigir</button>`}</div>`, { classe: 't' + L.quem.turno_id });
  };
  AC['lanca-ok'] = async () => {
    const m = U.m, L = U.lanca, f = faltaL(L); if (f) { m.erro = f; return desenha(); } const v = pedido(L), r = await B.rpc('lancar_turno', v); if (r.error) { m.erro = r.error.message; return desenha(); }
    const de = L.de; U.m = null; U.lanca = null; U.busca = ''; hist.length = 0; toast(`Lançado: ${plural(v.contas.reduce((n, c) => n + c.injetadas, 0), 'injetada', 'injetadas')} de ${primeiro(v.operador)} na ${v.maquina}.`, 6000); if (de === 'admin' && B.senha) { U.tela = 'admin'; hist.push('modo'); } else U.tela = 'inicial'; desenha(true);
  };
  K.MOSTRA.push('desfaz'); Object.assign(K, { passoDe });
})();

/* ===================== acerta.js ===================== */
/* Borracha e Corrigir. Em Borracha a pessoa põe mais, troca a que está dando defeito ou acerta o que lançou. Em Corrigir está tudo o que ela lançou na conta aberta, num lugar só, e o que esqueceu de
   marcar. Toda correção vale na hora para o desempenho, vai para a planilha e fica anotada para o Admin. Turno já encerrado é com ele */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, { U, AC, JAN, le, desenha, kit: K } = window.Terminal, MIN = R.MIN;
  const { esc, int, kg, hm, hmd, dur, primeiro, plural, ic, oA, janela, erro, toast, abre, abreTec, campoG, ordem, pesoPeca, daCaixa, refDe, horasDe, tempoHora, chaveHora, contagensDe, producaoDe, comecaPausa, nomeSaida, operadores, naOrdem, itemOperador, abertasDe, fluxo: FL } = K;
  const dono = q => q.s || q.quem, quem = () => (U.visita && U.visita.de === 'admin' ? 'admin' : 'operador'), nome1 = v => String(v || '').replace(/^./, c => c.toUpperCase()), cor = s => ({ classe: 't' + s.turno_id }), alta = s => ({ classe: 'alta t' + s.turno_id }), motivos = k => B.tabela('motivos').filter(x => x.categoria === k && !['Não houve parada', 'Manutenção'].includes(x.texto)).sort((a, b) => a.ordem - b.ordem).map(x => x.texto);
  const linha = (a, i, b, c, id, off) => `<button class="item" data-ac="${a}"${id ? ` data-id="${esc(id)}"` : ''}${off ? ' disabled' : ''}><i class="fica-i">${ic(i)}</i><span class="it-tx"><b>${b}</b>${c ? `<span>${c}</span>` : ''}</span>${off ? '' : ic('seta')}</button>`, sumiu = () => janela('Já mudou', '<p class="sub">Este lançamento não está mais aqui. Alguém mexeu nele em outra tela.</p><button class="bt primario grande" data-ac="fecha">Entendi</button>');
  const escolhas = (ac, l, sel) => `<div class="escolhas motivos">${l.map(x => `<button class="escolha${sel === x ? ' sel' : ''}" data-ac="${ac}" data-id="${esc(x)}">${esc(x)}</button>`).join('')}</div>`, texto = (m, tx) => `<textarea id="obs" placeholder="${tx}">${esc(m.obs)}</textarea>`, inicial = s => String(s.material || '').charAt(0).toUpperCase() + '-';
  const teclaLote = (s, ok) => abreTec({ tit: 'Lote da borracha', txt: 1, abc: 1, classe: 'abc', pre: inicial(s), ok: (v, k) => { ok(k.pre + v); U.m.erro = ''; } }), teclaKg = (tit, ok, o) => abreTec(Object.assign({ tit, dec: 1, un: 'kg', ok: v => { ok(v); U.m.erro = ''; } }, o));
  /* manda a correção. Recusou: o motivo fica na janela. A janela pode ter sido fechada enquanto gravava */
  async function manda(m, fn, v) { const q = le(U.maq), r = await B.rpc(fn, Object.assign({ maquina: q.nome, quem: quem() }, v)); if (U.m !== m) return false; if (r.error) { m.erro = r.error.message; desenha(); return false; } return true; }
  const volta = (passo, tx) => { toast(tx, 4500); abre('acertos', { passo }); desenha(true); };

  /* ---------- borracha ---------- */
  const conta = (q, s) => R.borrachaAgora(q.e, s, q.t, pesoPeca(ordem(s.op)));
  function contaTx(q, s, b) {
    const base = pesoPeca(ordem(s.op)), ps = R.pesosDe(q.e, s).filter(p => p.t <= q.t), vig = ps[ps.length - 1], ini = b.de || s.trechos[s.trechos.length - 1].i, g = v => `<b>${int(v * s.cavidades * 1000)} g</b>`, l = (a, c, v, cl) => `<div class="${cl || ''}"><dt>${a}${c ? `<small>${c}</small>` : ''}</dt><dd>${v}</dd></div>`, mais = Math.round(b.depois || 0);
    const diz = b.kg == null ? 'Falta o peso da injetada. Pese uma completa, com a rebarba, e a conta começa.' : !vig ? `Cada injetada gasta ${g(base)}, pelo cadastro da ordem.` : vig.por === 'balanca' ? `Cada injetada gasta ${g(vig.kg)}, medido na balança às ${hm(vig.t)}.` : `Desde o ajuste das ${hm(vig.t)}, cada injetada gasta ${g(vig.kg)}.${vig.t > ini && vig.antes ? ` Antes eram ${g(vig.antes)}, e o que já tinha sido injetado continua contado assim.` : ''}`;
    return `<details class="linha conta-b"${b.kg == null ? ' open' : ''}><summary>Como o app faz esta conta</summary><dl class="soma">${l('Entrou', `com ${esc(primeiro(s.operador))}, desde ${hm(ini)}`, kg(b.entrou))}${b.kg == null ? '' : l('Gastou', `${plural(b.feitas, 'injetada contada', 'injetadas contadas')}${mais ? ` e umas ${mais} depois` : ''}`, kg(Math.max(0, b.entrou - b.kg))) + l('Deve ter agora', b.acaba && b.injetadas > 0 ? `dá para umas ${int(b.injetadas)} injetadas` : 'já deve ter acabado', kg(b.kg), 'tot')}</dl><p class="nota">${ic('balanca')}<span>${diz}</span></p></details>`;
  }
  JAN.borracha = () => {
    const q = le(U.maq), s = q.s; if (!s) return sumiu(); const b = conta(q, s), em5 = t => Math.round(t / (5 * MIN)) * 5 * MIN, saiu = b.semNada && s.borracha.filter(x => x.tipo === 'tirou').pop();
    const topo = b.semNada ? `<div class="bor-a vazia"><b>Sem borracha</b><span>${saiu ? `Você tirou ${kg(saiu.kg)} às ${hm(saiu.t)}` : ''}</span></div>` : `<div class="bor-a"><b>${kg(b.kg == null ? b.entrou : b.kg)}</b><span>${b.kg == null ? 'entraram na máquina' : 'na máquina agora'}, lote ${esc(s.lote_mp || 'não informado')}</span>${b.kg == null ? '' : `<small>${b.injetadas >= 1 ? `Dá para umas ${int(b.injetadas)} injetadas, até umas ${hm(em5(b.acaba))}` : 'Já deve ter acabado'}</small>`}</div>`;
    return janela('Borracha', `${topo}<div class="lista fica">${linha('bor-mais', 'gota', b.semNada ? 'Pôr a borracha nova' : 'Pôr mais borracha', b.semNada ? 'quanto entrou e qual é o lote' : 'colocou mais na máquina')}${b.semNada ? '' : linha('bor-troca', 'troca', 'Trocar a borracha', 'está dando refugo ou defeito: sai esta, entra outra')}${linha('acertos', 'lapis', 'Corrigir', 'quilo ou lote lançado errado', 'borracha')}${linha('bor-peso', 'balanca', b.kg == null ? 'Pesar uma injetada' : 'Ajustei a máquina', b.kg == null ? 'sem o peso, a conta não anda' : 'agora a injetada gasta mais, ou menos, borracha')}</div>${contaTx(q, s, b)}`, cor(s));
  };
  AC['bor-peso'] = () => AC.tec({ dataset: { campo: 'peso' } });

  /* pôr mais: o teclado do quilo já abre, e o lote vem preenchido com o que está em uso */
  function porMais() { const q = le(U.maq), s = q.s; if (!s) return; const b = conta(q, s); abre('bpor', { kg: null, lote: b.semNada ? '' : s.lote_mp || '', erro: '' }); FL.tec['bp-kg'](); }
  AC['bor-mais'] = porMais; FL.tec['bp-kg'] = () => { const m = U.m; teclaKg('Quantos quilos colocou?', v => { m.kg = v; }); }; FL.tec['bp-lote'] = () => { const m = U.m; teclaLote(le(U.maq).s, v => { m.lote = v; }); };
  const doisLotes = (s, lote) => (lote && s.lote_mp && lote !== s.lote_mp ? `<p class="nota">${ic('caixa')}<span>É outro lote. A etiqueta da caixa que está aberta vai sair com os dois: <b>${esc(s.lote_mp)}</b> e <b>${esc(lote)}</b>.</span></p>` : '');
  JAN.bpor = m => {
    const q = le(U.maq), s = q.s; if (!s) return sumiu(); const vazia = conta(q, s).semNada;
    return janela(vazia ? 'Qual borracha entrou?' : 'Pôr mais borracha', `<div class="par">${campoG('bp-kg', 'Quanto colocou', m.kg == null ? null : kg(m.kg), 'verde')}${campoG('bp-lote', 'Lote da borracha', m.lote ? esc(m.lote) : null)}</div>${vazia ? '' : doisLotes(s, m.lote)}${erro(m)}<div class="par"><button class="bt grande" data-ac="borracha">Voltar</button><button class="bt primario grande" data-ac="bp-ok">${ic('gota')}Pôr borracha</button></div>`, cor(s));
  };
  AC['bp-ok'] = async () => {
    const m = U.m, q = le(U.maq), s = q.s; m.erro = !(m.kg > 0) ? 'Digite quantos quilos colocou.' : !m.lote ? 'Digite o lote da borracha.' : ''; if (m.erro) return desenha();
    if (await manda(m, 'colocar_borracha', { sessao: s.id, kg: m.kg, lote_mp: m.lote })) { U.m = null; toast(`${kg(m.kg)} do lote ${m.lote} registrados.`); desenha(true); }
  };

  /* trocar: por que saiu, quanto saiu e qual entrou no lugar. O que saiu já vem pela conta, e quem pesou muda */
  const novaTroca = () => ({ passo: 'mot', mot: '', obs: '', tirou: null, kg: null, lote: '', erro: '' }); AC['bor-troca'] = () => abre('btroca', novaTroca());
  Object.assign(FL.tec, { 'bt-tirou': () => { const m = U.m; teclaKg('Quantos quilos tirou?', v => { m.tirou = v; }); }, 'bt-kg': () => { const m = U.m; teclaKg('Quantos quilos colocou da nova?', v => { m.kg = v; }); }, 'bt-lote': () => { const m = U.m; teclaLote(le(U.maq).s, v => { m.lote = v; }); } });
  JAN.btroca = m => {
    const q = le(U.maq), s = q.s; if (!s) return sumiu(); const b = conta(q, s), tirou = m.tirou == null ? b.kg : m.tirou;
    if (m.passo === 'mot') return janela('Por que está tirando a borracha?', `${escolhas('bt-mot', motivos('borracha'), m.mot)}${m.mot === 'Outro' ? `${texto(m, 'O que a borracha tem?')}${erro(m)}<button class="bt primario grande" data-ac="bt-segue">Continuar</button>` : ''}`, cor(s));
    return janela('Trocar a borracha', `<h3>Saiu, do lote ${esc(s.lote_mp || 'sem número')}</h3>${campoG('bt-tirou', m.tirou == null && b.kg != null ? 'Tirou da máquina, pela conta do app' : 'Tirou da máquina', tirou == null ? null : kg(tirou), 'vermelho')}<h3>Entrou no lugar</h3><div class="par">${campoG('bt-kg', 'Quanto colocou', m.kg == null ? null : kg(m.kg), 'verde')}${campoG('bt-lote', 'Lote da nova', m.lote ? esc(m.lote) : null)}</div>${doisLotes(s, m.lote)}${erro(m)}<div class="col"><button class="bt primario grande" data-ac="bt-ok">${ic('troca')}Trocar a borracha</button><button class="bt grande" data-ac="bt-ok" data-id="sem">Só tirei, ainda não coloquei outra</button></div>`, cor(s));
  };
  AC['bt-mot'] = b => { const m = U.m; m.mot = b.dataset.id; m.erro = ''; if (m.mot !== 'Outro') { m.obs = ''; m.passo = 'num'; } desenha(); };
  AC['bt-segue'] = () => { const m = U.m; m.erro = m.obs.trim() ? '' : 'Escreva o que a borracha tem.'; if (!m.erro) m.passo = 'num'; desenha(); };
  AC['bt-ok'] = async bt => {
    const m = U.m, q = le(U.maq), s = q.s, so = bt.dataset.id === 'sem', b = conta(q, s), tirou = m.tirou == null ? b.kg : m.tirou; m.erro = tirou == null ? 'Digite quantos quilos tirou.' : so ? '' : !(m.kg > 0) ? 'Digite quantos quilos colocou da nova. Se ainda não colocou, toque no botão de baixo.' : !m.lote ? 'Digite o lote da borracha nova.' : ''; if (m.erro) return desenha();
    if (!(await manda(m, 'trocar_borracha', { sessao: s.id, motivo: m.mot, detalhe: m.mot === 'Outro' ? m.obs.trim() : '', kg_tirou: tirou, kg: so ? 0 : m.kg, lote_mp: so ? '' : m.lote }))) return;
    if (so) return q.parada ? (U.m = null, toast('Anotado. Quando colocar a outra, toque em Borracha.'), desenha(true)) : abre('bsem', {}); U.m = null; toast(`Borracha trocada. Agora é o lote ${m.lote}.`); desenha(true);
  };
  /* sem borracha a máquina não produz: a pausa já sai daqui, e na volta o app pergunta qual borracha entrou */
  JAN.bsem = () => { const q = le(U.maq); if (!q.s) return sumiu(); return janela('A máquina fica parada até chegar outra?', `<div class="col"><button class="bt primario grande" data-ac="bsem-pausa">${ic('ausente')}Sim, fica parada</button><button class="bt grande" data-ac="fecha">Não, já vou colocar outra</button></div>`, cor(q.s)); };
  AC['bsem-pausa'] = () => comecaPausa(motivos('parada').find(x => /borracha/i.test(x)) || 'Falta de borracha', '');
  FL.voltou = () => { const q = le(U.maq); if (q.s && !U.m && conta(q, q.s).semNada) porMais(); };

  /* ---------- corrigir ----------
     Primeiro o que quer corrigir, depois a lista só daquilo, e aí o lançamento */
  const HORA = (i, f) => (f ? `das ${hm(R.ms(i))} às ${hm(R.ms(f))}` : `desde as ${hm(R.ms(i))}`), dele = (q, s, tb, c) => (q.e[tb] || []).filter(x => x.sessao_id === s.id).sort((a, b) => R.ms(b[c]) - R.ms(a[c]));
  const horas = (q, s) => horasDe(q, producaoDe(s)).filter(x => contagensDe(q, x)).reverse(), caixas = (q, s) => dele(q, s, 'historico_caixas', 'fechado_em');
  /* cada entrada de borracha, e a troca numa linha só. O que sobrou ao sair não se corrige aqui: vale o que a pessoa recebeu na volta */
  function entradas(s) { const l = s.borracha.filter(b => b.tipo !== 'sobrou'); return l.filter(b => !(b.tipo === 'colocou' && l.some(x => x.t === b.t && x.tipo === 'tirou'))).map(b => ({ t: b.t, tipo: b.tipo, b, entrou: b.tipo === 'tirou' ? l.find(x => x.t === b.t && x.tipo === 'colocou') || null : b, pri: b === l[0] })).reverse(); }
  const tituloB = x => (x.tipo === 'tirou' ? 'Trocou a borracha' : `${x.tipo === 'colocou' ? 'Colocou' : x.pri ? 'Começou com' : 'Voltou com'} ${kg(x.b.kg)}`), detalheB = (x, s) => (x.tipo === 'tirou' ? `tirou ${kg(x.b.kg)}${x.b.lote ? ` do ${esc(x.b.lote)}` : ''}, ${x.entrou ? `colocou ${kg(x.entrou.kg)} do ${esc(x.entrou.lote)}` : 'não colocou outra na hora'}` : `lote ${esc(x.b.lote || s.lote_mp || 'não informado')}`);
  const paradas = (q, s) => dele(q, s, 'pausas_jantar', 'iniciado_em').map(x => { const n = nomeSaida(q.e, s, x); return { tb: 'pausas_jantar', x, i: n === 'café' ? 'xicara' : 'prato', n: nome1(n) || 'Fora da injetora' }; }).concat(dele(q, s, 'paradas_maquina', 'iniciado_em').map(x => ({ tb: 'paradas_maquina', x, i: R.ehCafe(x) ? 'xicara' : 'ausente', n: R.ehCafe(x) ? 'Café' : `Ausente: ${R.motivoDe(x).toLowerCase()}` })), dele(q, s, 'manutencoes_maquina', 'iniciado_em').map(x => ({ tb: 'manutencoes_maquina', x, i: 'chave', n: 'Manutenção' }))).sort((a, b) => R.ms(b.x.iniciado_em) - R.ms(a.x.iniciado_em));
  const TIT = { hora: 'Qual hora está errada?', caixa: 'Qual caixa está errada?', borracha: 'O que está errado na borracha?', parada: 'Qual parada está errada?', comeco: 'Como começou' };
  const LISTA = {
    hora: (q, s) => horas(q, s).map(x => linha('ac-hora', 'relogio', `Das ${tempoHora(x)}`, `${plural(x.a.injetadas, 'injetada', 'injetadas')} e ${int(x.a.refugo)} de refugo`, chaveHora(x))).join('') || '<p class="vazio">Nenhuma contagem ainda. A hora que está correndo entra quando você apontar.</p>',
    caixa: (q, s) => caixas(q, s).map(c => linha('ac-caixa', 'caixa', `Caixa ${esc(c.caixa_num)}, ${plural(c.injetadas, 'injetada', 'injetadas')}`, `fechada às ${hm(R.ms(c.fechado_em))}, ${int(c.refugo)} de refugo, lote ${esc(c.lote_mp || 'não informado')}`, c.id)).join('') || '<p class="vazio">Nenhuma caixa fechada neste turno.</p>',
    borracha: (q, s) => entradas(s).map(x => linha('ac-borr', x.tipo === 'tirou' ? 'troca' : 'gota', `${tituloB(x)}`, `às ${hm(x.t)}, ${detalheB(x, s)}`, String(x.t))).join('') + linha('ac-arame', 'elo', `Lote do arame: ${esc(s.lote_arame || 'não informado')}`, 'toque para trocar'),
    parada: (q, s) => (paradas(q, s).map(p => linha('ac-par', p.i, esc(p.n), `${HORA(p.x.iniciado_em, p.x.finalizado_em)}${p.tb === 'manutencoes_maquina' ? `, ${esc(p.x.motivo)}` : ''}`, `${p.tb}|${p.x.id}`)).join('') || '<p class="vazio">Nada marcado neste turno.</p>'),
    comeco: (q, s) => linha('ac-quem', 'pessoa', esc(s.operador), 'toque se a conta está no nome errado') + linha('ac-ini', 'relogio', `Começou às ${hm(s.trechos[0].i)}`, 'toque para mudar a hora') + linha('ac-op', 'caixa', `OP ${esc(s.op)}, ${esc(s.peca)}`, 'toque se a ordem ou a peça está errada')
  };
  JAN.acertos = m => {
    const q = le(U.maq), s = dono(q); if (!s || !R.sessao(q.e, s.id)) return sumiu(); const nm = esc(primeiro(s.operador));
    if (m.passo) return janela(TIT[m.passo], `<div class="lista fica rol" data-rola="ac-${m.passo}">${LISTA[m.passo](q, s)}</div>${m.passo === 'parada' ? `<button class="bt grande" data-ac="ac-nova">${ic('mais')}Esqueci de marcar uma parada</button>` : ''}<button class="bt grande" data-ac="acertos">Voltar</button>`, alta(s));
    const h = horas(q, s).length, c = caixas(q, s).length, p = paradas(q, s).length, b = entradas(s).length;
    return janela('O que você quer corrigir?', `<p class="sub">Tudo o que ${nm} lançou desde as ${hm(s.trechos[0].i)}. O que mudar aqui muda no desempenho e na planilha, e fica anotado para o Admin.</p><div class="lista fica">${linha('acertos', 'relogio', 'Hora a hora', h ? `injetadas e refugo, ${plural(h, 'hora', 'horas')}` : 'nenhuma contagem ainda', 'hora', !h)}${linha('acertos', 'caixa', 'Caixa', c ? `quantidade, lote e etiqueta, ${plural(c, 'caixa', 'caixas')}` : 'nenhuma caixa fechada ainda', 'caixa', !c)}${linha('acertos', 'gota', 'Borracha e lotes', `quilo e lote da borracha, lote do arame${b > 1 ? `, ${b} lançamentos` : ''}`, 'borracha')}${linha('acertos', 'prato', 'Café, almoço e paradas', p ? `hora em que saiu ou voltou, ${plural(p, 'parada', 'paradas')}` : 'esqueceu de marcar? é aqui', 'parada')}${linha('acertos', 'roda', 'Começo', 'quem fez, a hora em que começou e a OP', 'comeco')}</div>`, cor(s));
  };
  AC.acertos = b => abre('acertos', { passo: (b && b.dataset.id) || '' });

  /* hora a hora: a mesma janela de quem toca no quadradinho, já aberta para corrigir */
  AC['ac-hora'] = b => { const q = le(U.maq), x = horas(q, dono(q)).find(y => chaveHora(y) === b.dataset.id); if (x) abre('casa', { id: U.maq, casa: b.dataset.id, ed: true, inj: x.a.injetadas, ref: x.a.refugo, erro: '', conf: '', lista: 1 }); };

  /* caixa: mudou o que vai na etiqueta, ela sai de novo */
  const aCaixa = m => le(U.maq).e.historico_caixas.find(c => c.id === m.id); AC['ac-caixa'] = b => { const c = aCaixa({ id: b.dataset.id }); if (c) abre('accx', { id: c.id, inj: c.injetadas, ref: c.refugo, lote: c.lote_mp || '', arame: c.lote_arame || '', erro: '' }); };
  Object.assign(FL.tec, { 'cx-inj': () => { const m = U.m; abreTec({ tit: 'Quantas injetadas contém na caixa?', ok: v => { m.inj = v; m.erro = ''; } }); }, 'cx-ref': () => { const m = U.m; abreTec({ tit: 'Refugo na caixa, em peças', ok: v => { m.ref = v; m.erro = ''; } }); }, 'cx-lote': () => { const m = U.m; teclaLote(aCaixa(m), v => { m.lote = v; }); }, 'cx-arame': () => { const m = U.m; abreTec({ tit: 'Lote do arame', txt: 1, ok: v => { m.arame = v; m.erro = ''; } }); } });
  JAN.accx = m => { const c = aCaixa(m), s = dono(le(U.maq)); if (!c || !s) return sumiu(); return janela(`Corrigir a caixa ${esc(c.caixa_num)}`, `<p class="nota desde">${ic('caixa')}<span>Fechada às <b>${hm(R.ms(c.fechado_em))}</b>. Coloque o certo: a etiqueta sai de novo. O hora a hora não muda.</span></p><div class="par">${campoG('cx-inj', 'Injetadas na caixa', int(m.inj), 'verde')}${campoG('cx-ref', 'Refugo na caixa', int(m.ref), 'vermelho')}</div><div class="par">${campoG('cx-lote', 'Lote da borracha', m.lote ? esc(m.lote) : null)}${campoG('cx-arame', 'Lote do arame', m.arame ? esc(m.arame) : null)}</div>${erro(m)}<div class="par"><button class="bt grande" data-ac="acertos" data-id="caixa">Voltar</button><button class="bt primario grande" data-ac="cx-ok">Salvar</button></div><div class="par"><button class="bt grande" data-ac="cx-etq">${ic('impressora')}Imprimir de novo</button><button class="bt grande sai" data-ac="cx-tira">${ic('lixo')}Esta caixa não existe</button></div>`, cor(s)); };
  const etiqueta = (c, mudou) => abre('etiqueta', { cx: c.id, d: daCaixa(c), mudou, lista: { nome: c.operador, dia: R.diaCaixa(c) } }), dizC = (c, tx) => `Caixa ${c.caixa_num} das ${hm(R.ms(c.fechado_em))}, ${c.operador}${tx ? `: ${tx}` : ''}`;
  AC['cx-etq'] = () => { const c = aCaixa(U.m); if (c) etiqueta(c); };
  AC['cx-ok'] = async () => {
    const m = U.m, c = aCaixa(m); if (!c) return desenha(); const dif = [['injetadas', 'Injetadas', m.inj], ['refugo', 'Refugo', m.ref], ['lote_mp', 'Lote da borracha', m.lote], ['lote_arame', 'Lote do arame', m.arame]].filter(([k, , v]) => String(v) !== String(c[k] == null ? '' : c[k])); m.erro = !dif.length ? 'Nada mudou ainda. Toque no número para trocar.' : !(m.inj > 0) ? 'A caixa precisa ter injetadas. Se ela não existe, toque em Esta caixa não existe.' : ''; if (m.erro) return desenha();
    const tx = dizC(c, dif.map(([k, t, v]) => `${t} de ${c[k] == null || c[k] === '' ? 'vazio' : c[k]} para ${v}`).join('; ')); if (await manda(m, 'mudar_linha', { tb: 'historico_caixas', lid: c.id, v: Object.fromEntries(dif.map(([k, , v]) => [k, v])), tx })) { toast('Caixa corrigida.'); etiqueta(aCaixa(m), true); }
  };
  AC['cx-tira'] = () => { const m = U.m, c = aCaixa(m); if (!c) return desenha(); K.adm.pergunta(`Apagar a caixa ${c.caixa_num}?`, `Ela tem ${plural(c.injetadas, 'injetada', 'injetadas')}. O hora a hora não muda. Rasgue a etiqueta que saiu.`, 'Apagar', async () => { const r = await B.rpc('apagar_linha', { maquina: le(U.maq).nome, tb: 'historico_caixas', lid: c.id, quem: quem(), tx: dizC(c) }); if (r.error) return toast(r.error.message, 5000); volta('caixa', `Caixa ${c.caixa_num} apagada.`); }); };

  /* borracha: quilo, lote e, na troca, o que saiu e por quê */
  const aEntrada = (q, m) => { const s = dono(q); return s && entradas(s).find(x => x.t === m.b); }; AC['ac-borr'] = b => { const q = le(U.maq), x = aEntrada(q, { b: Number(b.dataset.id) }); if (x) abre('acbor', { b: x.t, kg: x.entrou ? x.entrou.kg : 0, lote: x.entrou ? x.entrou.lote || dono(q).lote_mp || '' : '', tirou: x.tipo === 'tirou' ? x.b.kg : null, mot: x.b.motivo || '', obs: x.b.detalhe || '', erro: '' }); };
  Object.assign(FL.tec, { 'cb-kg': () => { const m = U.m; teclaKg('Quantos quilos?', v => { m.kg = v; }); }, 'cb-tirou': () => { const m = U.m; teclaKg('Quantos quilos tirou?', v => { m.tirou = v; }); }, 'cb-lote': () => { const m = U.m; teclaLote(dono(le(U.maq)), v => { m.lote = v; }); } });
  JAN.acbor = m => {
    const q = le(U.maq), s = dono(q), x = aEntrada(q, m); if (!x) return sumiu(); const tr = x.tipo === 'tirou'; return janela(tr ? `Corrigir a troca das ${hm(x.t)}` : `Corrigir a borracha das ${hm(x.t)}`, `${tr ? `<h3>Saiu, do lote ${esc(x.b.lote || 'sem número')}</h3>${campoG('cb-tirou', 'Tirou da máquina', kg(m.tirou), 'vermelho')}<h3>Entrou no lugar</h3>` : ''}<div class="par">${campoG('cb-kg', tr || x.tipo === 'colocou' ? 'Quanto colocou' : x.pri ? 'Tinha na máquina' : 'Tinha na volta', kg(m.kg), 'verde')}${campoG('cb-lote', 'Lote', m.lote ? esc(m.lote) : null)}</div>${tr ? `<h3>Por que saiu</h3>${escolhas('cb-mot', [...new Set(motivos('borracha').concat(x.b.motivo))], m.mot)}${m.mot === 'Outro' ? texto(m, 'O que a borracha tinha?') : ''}` : ''}<p class="dica">As caixas e as horas feitas com ela passam para o lote certo.</p>${erro(m)}<div class="par"><button class="bt grande" data-ac="acertos" data-id="borracha">Voltar</button><button class="bt primario grande" data-ac="cb-ok">Salvar</button></div>${x.tipo === 'recebeu' ? '' : `<button class="bt grande sai" data-ac="cb-tira">${ic('lixo')}${tr ? 'Não teve esta troca' : 'Esta borracha não entrou'}</button>`}`, cor(s));
  };
  AC['cb-mot'] = b => { U.m.mot = b.dataset.id; U.m.erro = ''; desenha(); };
  AC['cb-ok'] = async () => {
    const m = U.m, q = le(U.maq), s = dono(q), x = aEntrada(q, m); if (!x) return desenha(); const tr = x.tipo === 'tirou', era = { kg: x.entrou ? x.entrou.kg : 0, lote: (x.entrou && x.entrou.lote) || (tr ? '' : s.lote_mp) || '' }, cx = caixas(q, s).map(c => [c.id, c.lote_mp]), v = {}, dif = [], muda = (k, tx, a, b, f) => { if (a === b) return; v[k] = b; dif.push(`${tx} de ${f ? f(a) : a || 'vazio'} para ${f ? f(b) : b}`); };
    if (tr) muda('kg_tirou', 'Tirou', x.b.kg, m.tirou, kg); muda('kg', tr || x.tipo === 'colocou' ? 'Colocou' : 'Tinha', era.kg, m.kg, kg); muda('lote', 'Lote', era.lote, m.lote); if (tr) { muda('motivo', 'Motivo', x.b.motivo, m.mot); if (m.mot === 'Outro') muda('detalhe', 'Detalhe', x.b.detalhe || '', m.obs.trim()); else if (x.b.detalhe) v.detalhe = ''; }
    m.erro = !dif.length ? 'Nada mudou ainda. Toque no número para trocar.' : m.kg > 0 && !m.lote ? 'Digite o lote.' : m.mot === 'Outro' && !m.obs.trim() ? 'Escreva o que a borracha tinha.' : ''; if (m.erro) return desenha();
    if (!(await manda(m, 'corrigir_borracha', Object.assign({ sessao: s.id, b: x.t, tx: `Borracha das ${hm(x.t)}, ${s.operador}: ${dif.join('; ')}` }, v)))) return; const q2 = le(U.maq), novas = caixas(q2, dono(q2)).filter(c => (cx.find(y => y[0] === c.id) || [])[1] !== c.lote_mp).map(c => c.caixa_num).reverse();
    volta('borracha', novas.length ? `Corrigido. ${novas.length > 1 ? `As caixas ${novas.join(', ')} mudaram` : `A caixa ${novas[0]} mudou`} de lote: imprima a etiqueta de novo.` : 'Borracha corrigida.');
  };
  AC['cb-tira'] = () => { const q = le(U.maq), s = dono(q), x = aEntrada(q, U.m); if (!x) return desenha(); const tr = x.tipo === 'tirou'; K.adm.pergunta(tr ? `Apagar a troca das ${hm(x.t)}?` : `Apagar ${kg(x.b.kg)} de borracha?`, tr ? 'A conta da borracha volta a ser como se ela não tivesse saído.' : `A borracha lançada às ${hm(x.t)} sai da conta.`, 'Apagar', async () => { const r = await B.rpc('corrigir_borracha', { maquina: q.nome, sessao: s.id, b: x.t, apagar: true, quem: quem(), tx: `Borracha das ${hm(x.t)}, ${s.operador}: apagou ${tr ? 'a troca' : kg(x.b.kg)}` }); if (r.error) return toast(r.error.message, 6000); volta('borracha', 'Apagado.'); }); };
  AC['ac-arame'] = () => { const q = le(U.maq), s = dono(q); abreTec({ tit: 'Lote do arame', txt: 1, ok: async v => { const r = await B.rpc('ajustar_producao', { maquina: q.nome, sessao: s.id, lote_arame: v }); toast(r.error ? r.error.message : `Lote do arame: ${v}. Vale daqui para a frente.`); desenha(); } }); };

  /* café, almoço, pausa e manutenção: a hora em que saiu e em que voltou */
  const aParada = (q, m) => { const s = dono(q); return s && paradas(q, s).find(p => p.tb === m.tb && p.x.id === m.id); }; AC['ac-par'] = b => { const [tb, id] = b.dataset.id.split('|'), p = aParada(le(U.maq), { tb, id }); if (p) abre('acpar', { tb, id, i: R.ms(p.x.iniciado_em), f: p.x.finalizado_em ? R.ms(p.x.finalizado_em) : null, mot: tb === 'paradas_maquina' ? p.x.motivo : '', obs: (tb === 'paradas_maquina' ? p.x.detalhe : tb === 'manutencoes_maquina' ? p.x.motivo : '') || '', erro: '' }); };
  const PEDE = { pausas_jantar: ['Saiu às', 'Voltou às'], paradas_maquina: ['Saiu às', 'Voltou às'], manutencoes_maquina: ['Começou às', 'Voltou às'] }, hora = (k, tx, v) => campoG(k, tx, v == null ? null : hm(v)), mesmo = (a, b) => Math.floor(a / MIN) === Math.floor(b / MIN);
  /* sem hora ainda, vale a última vez que o relógio marcou aquilo; com hora, a mais perto da que estava */
  const poeHora = (k, tit) => () => { const m = U.m, q = le(U.maq), ref = m[k] || (k === 'f' ? m.i : null); abreTec({ rel: 1, tit, dica: '', ok: v => { m[k] = ref ? FL.perto(ref, v) : FL.noDia(q, v); if (k === 'f' && m.i && m.f <= m.i && m.f + R.DIA <= q.t + MIN) m.f += R.DIA; m.erro = ''; } }); };
  Object.assign(FL.tec, { 'ac-i': poeHora('i', 'Que horas parou?'), 'ac-f': poeHora('f', 'Que horas voltou?') });
  JAN.acpar = m => {
    const q = le(U.maq), s = dono(q), p = aParada(q, m); if (!p) return sumiu(); const [a, b] = PEDE[m.tb], ref = nome1(refDe(s)); return janela(`Corrigir ${m.tb === 'manutencoes_maquina' ? 'a manutenção' : m.tb === 'paradas_maquina' && !R.ehCafe(p.x) ? 'a saída' : p.n === 'Fora da injetora' ? 'a saída' : esc(oA(p.n, 'o', 'a'))}`, `<div class="par">${hora('ac-i', a, m.i)}${p.x.finalizado_em ? hora('ac-f', b, m.f) : ''}</div>${m.tb === 'paradas_maquina' ? `<h3>O que foi?</h3>${escolhas('ap-mot', [...new Set(motivos('parada').filter(x => x !== 'Outro').concat(p.x.motivo === 'Outro' ? [] : p.x.motivo, 'Outro', 'Café', p.x.finalizado_em ? ref : []))], m.mot)}${m.mot === 'Outro' ? texto(m, 'Qual é o motivo?') : m.mot === ref || R.ehCafe({ motivo: m.mot }) ? `<p class="dica">${esc(m.mot)} não conta contra a produção: esse tempo sai da meta.</p>` : ''}` : m.tb === 'manutencoes_maquina' ? texto(m, 'O que aconteceu com a máquina?') : ''}${erro(m)}<div class="par"><button class="bt grande" data-ac="acertos" data-id="parada">Voltar</button><button class="bt primario grande" data-ac="ap-ok">Salvar</button></div>${m.tb === 'pausas_jantar' && !p.x.finalizado_em ? '' : `<button class="bt grande sai" data-ac="ap-tira">${ic('lixo')}${m.tb === 'pausas_jantar' ? `${esc(primeiro(s.operador))} nem saiu da máquina` : m.tb === 'paradas_maquina' ? `${esc(primeiro(s.operador))} não saiu` : 'Não teve manutenção'}</button>`}`, cor(s));
  };
  AC['ap-mot'] = b => { U.m.mot = b.dataset.id; U.m.erro = ''; desenha(); };
  const dizP = (p, s, tx) => `${p.n}, ${s.operador}${tx ? `: ${tx}` : ''}`;
  AC['ap-ok'] = async () => {
    const m = U.m, q = le(U.maq), s = dono(q), p = aParada(q, m); if (!p) return desenha(); const i0 = R.ms(p.x.iniciado_em), f0 = p.x.finalizado_em ? R.ms(p.x.finalizado_em) : null, [a, b] = PEDE[m.tb], di = !mesmo(m.i, i0), df = f0 != null && !mesmo(m.f, f0), dif = [di && `${a.toLowerCase()} ${hm(m.i)}, e não ${hm(i0)}`, df && `${b.toLowerCase()} ${hm(m.f)}, e não ${hm(f0)}`].filter(Boolean), nao = tx => { m.erro = tx; desenha(); }, par = m.tb === 'paradas_maquina', mnt = m.tb === 'manutencoes_maquina', ob = m.obs.trim();
    if (par && m.mot === 'Outro' && !ob) return nao('Escreva o motivo.'); if (mnt && !ob) return nao('Escreva o que aconteceu com a máquina.'); if (par && m.mot === nome1(refDe(s))) return (await manda(m, 'lancar_pausa', { turno: s.id, i: di ? m.i : i0, f: df ? m.f : f0, para: refDe(s), kg_peca: pesoPeca(ordem(s.op)), tx: `${dizP(p, s)}: era ${refDe(s)}, das ${hm(m.i)} às ${hm(m.f)}` })) && volta('parada', `Corrigido: era ${oA(refDe(s), 'o', 'a')}.`);
    const v = Object.assign({}, di ? { iniciado_em: R.iso(m.i) } : {}, df ? { finalizado_em: R.iso(m.f) } : {}); if (par && m.mot !== p.x.motivo) { v.motivo = m.mot; dif.push(`motivo ${m.mot.toLowerCase()}, e não ${String(p.x.motivo).toLowerCase()}`); } if (par && (m.mot === 'Outro' ? ob : '') !== (p.x.detalhe || '')) { v.detalhe = m.mot === 'Outro' ? ob : ''; if (v.detalhe) dif.push(`detalhe: ${ob}`); } if (mnt && ob !== p.x.motivo) { v.motivo = ob; dif.push(`o que aconteceu: ${ob}`); } if (!dif.length && !Object.keys(v).length) return nao('Nada mudou ainda. Toque na hora para trocar.');
    const tx = dizP(p, s, dif.join('; ')), ok = m.tb === 'pausas_jantar' ? await manda(m, 'mudar_pausa', { turno: s.id, pausa: m.id, i: di ? m.i : undefined, f: df ? m.f : undefined, tx }) : await manda(m, 'mudar_linha', { tb: m.tb, lid: m.id, v, tx }); if (ok) volta('parada', 'Corrigido.');
  };
  AC['ap-tira'] = () => {
    const m = U.m, q = le(U.maq), s = dono(q), p = aParada(q, m); if (!p) return desenha(); const pj = m.tb === 'pausas_jantar', quanto = dur((p.x.finalizado_em ? R.ms(p.x.finalizado_em) : q.t) - R.ms(p.x.iniciado_em));
    K.adm.pergunta(pj ? `${primeiro(s.operador)} não saiu?` : `Apagar ${p.n.toLowerCase()}?`, pj ? `${quanto === '0 min' ? 'Esse tempo volta' : `${nome1(quanto)} voltam`} a contar na meta, como se não tivesse parado.` : m.tb === 'manutencoes_maquina' ? `${nome1(quanto)} de manutenção saem da conta, e a meta volta a contar esse tempo.` : R.ehCafe(p.x) ? `${nome1(quanto)} de café voltam a contar na meta, como se não tivesse parado.` : `${nome1(quanto)} de ausência saem da conta.`, pj ? 'Não saiu' : 'Apagar', async () => { const r = pj ? await B.rpc('mudar_pausa', { maquina: q.nome, turno: s.id, pausa: m.id, nao: true, quem: quem(), tx: dizP(p, s, 'não saiu da máquina') }) : await B.rpc('apagar_linha', { maquina: q.nome, tb: m.tb, lid: m.id, quem: quem(), tx: dizP(p, s, HORA(p.x.iniciado_em, p.x.finalizado_em)) }); if (r.error) return toast(r.error.message, 6000); volta('parada', pj ? 'Corrigido.' : 'Apagado.'); });
  };
  /* esqueceu de marcar */
  AC['ac-nova'] = () => abre('acnova', { oque: '', i: null, f: null, mot: '', obs: '', erro: '' }); AC['an-que'] = b => { U.m.oque = b.dataset.id; U.m.erro = ''; desenha(); };
  JAN.acnova = m => {
    const q = le(U.maq), s = dono(q); if (!s) return sumiu(); const rf = refDe(s), l = [['café', 'xicara', 'Café'], [rf, 'prato', nome1(rf)], ['pausa', 'ausente', 'Ausente']];
    return janela('Esqueceu de marcar', `<h3>O que foi?</h3><div class="escolhas vai tres">${l.map(([k, i, tx]) => `<button class="escolha${m.oque === k ? ' sel' : ''}" data-ac="an-que" data-id="${esc(k)}">${ic(i)}${esc(tx)}</button>`).join('')}</div>${m.oque ? `<div class="par">${hora('ac-i', 'Saiu às', m.i)}${hora('ac-f', 'Voltou às', m.f)}</div>${m.oque === 'pausa' ? `<h3>Qual foi o motivo?</h3>${escolhas('ap-mot', motivos('parada'), m.mot)}${m.mot === 'Outro' ? texto(m, 'Qual é o motivo?') : ''}` : `<p class="dica">Esse tempo sai da meta de ${esc(primeiro(s.operador))}.</p>`}` : ''}${erro(m)}<div class="par"><button class="bt grande" data-ac="acertos" data-id="parada">Voltar</button><button class="bt primario grande" data-ac="an-ok" ${m.oque ? '' : 'disabled'}>Lançar</button></div>`, cor(s));
  };
  AC['an-ok'] = async () => {
    const m = U.m, q = le(U.maq), s = dono(q), rf = refDe(s), pausa = m.oque === 'pausa', ob = m.obs.trim(); m.erro = m.i == null || m.f == null ? 'Toque nas duas horas: quando saiu e quando voltou.' : !(m.f > m.i) ? 'A volta precisa ser depois da saída.' : pausa && !m.mot ? 'Escolha o motivo.' : pausa && m.mot === 'Outro' && !ob ? 'Escreva o motivo.' : ''; if (m.erro) return desenha();
    const quando = `das ${hm(m.i)} às ${hm(m.f)}`, ok = m.oque === rf ? await manda(m, 'lancar_pausa', { turno: s.id, i: m.i, f: m.f, para: rf, kg_peca: pesoPeca(ordem(s.op)), tx: `${nome1(rf)} de ${s.operador}, lançado depois: ${quando}` }) : await manda(m, 'lancar_parada', { turno: s.id, i: m.i, f: m.f, motivo: pausa ? m.mot : 'Café', detalhe: pausa && m.mot === 'Outro' ? ob : '', tx: `${pausa ? `Ausência, ${m.mot.toLowerCase()},` : 'Café'} de ${s.operador}, lançado depois: ${quando}` }); if (ok) volta('parada', `Lançado ${quando}.`);
  };

  /* começou em outra hora, ou com a ordem errada */
  AC['ac-ini'] = () => { const q = le(U.maq), s = dono(q), i0 = s.trechos[0].i; abreTec({ rel: 1, tit: 'Que horas começou?', dica: `Está marcado ${hm(i0)}.`, ok: async v => { const i = FL.perto(i0, v); if (mesmo(i, i0)) return; const r = await B.rpc('mudar_inicio', { maquina: q.nome, turno: s.id, i, quem: quem(), tx: `Começo do turno de ${s.operador}: ${hm(i)}, e não ${hm(i0)}` }); toast(r.error ? r.error.message : `Corrigido: começou às ${hm(i)}.`, 5000); desenha(true); } }); };
  AC['ac-op'] = () => { U.busca = ''; abre('acop', { erro: '' }); };
  JAN.acop = m => { const s = dono(le(U.maq)); if (!s) return sumiu(); return janela('Qual é a ordem certa?', `<p class="sub">Está na OP ${esc(s.op)}, ${esc(s.peca)}. Se a peça mudou no meio do turno, não é aqui: use Trocar, A peça mudou.</p>${FL.ops(s.op, 'ao-op')}${erro(m)}<button class="bt grande" data-ac="acertos" data-id="comeco">Voltar</button>`, alta(s)); };
  AC['ao-op'] = b => { const q = le(U.maq), s = dono(q), o = ordem(b.dataset.id); if (!o || !s) return; K.adm.pergunta(`Passar tudo para a OP ${o.op}?`, `Tudo o que ${primeiro(s.operador)} lançou desde as ${hm(s.trechos[0].i)} sai da OP ${s.op} e vai para a ${o.op}, ${o.peca}${o.meta_hora > 0 ? `, com meta de ${int(o.meta_hora)} por hora e ${o.cavidades} cavidades` : ''}. As etiquetas das caixas mudam: imprima de novo.`, 'Passar', async () => { const r = await B.rpc('corrigir_turno', Object.assign({ maquina: q.nome, turno: s.id, ordem: K.daOrdem(o, s.op), quem: quem(), tx: `Turno de ${s.operador}, OP ${s.op}: OP de ${s.op} para ${o.op}` }, o.meta_hora > 0 ? { meta_hora: o.meta_hora } : {})); if (r.error) return toast(r.error.message, 6000); volta('comeco', `Agora é a OP ${o.op}, ${o.peca}.`); }); };
  /* a conta está no nome errado: tudo o que foi lançado nela passa para quem fez. Quem está com a conta aberta em outra injetora não pode receber outra */
  AC['ac-quem'] = () => { const s = dono(le(U.maq)); if (s) abre('acquem', { turno: s.turno_id, erro: '' }); }; AC['aq-turno'] = b => { U.m.turno = Number(b.dataset.id); U.m.erro = ''; desenha(); };
  JAN.acquem = m => { const s = dono(le(U.maq)); if (!s) return sumiu(); return janela('Quem fez de verdade?', `<p class="sub">Está no nome de ${esc(s.operador)}. Se outra pessoa assumiu no meio do turno, não é aqui: use Trocar, Outra pessoa assume.</p><div class="seg">${R.TURNOS.map(t => `<button class="t${t.id}${m.turno === t.id ? ' sel' : ''}" data-ac="aq-turno" data-id="${t.id}">${t.nome}</button>`).join('')}</div><div class="lista curta" data-rola="aq-${m.turno}">${operadores().filter(o => o.turno_id === m.turno && o.id !== s.operador_id).sort(naOrdem).map(o => itemOperador(o, 'aq-ok')).join('') || '<p class="vazio">Ninguém neste turno.</p>'}</div>${erro(m)}<button class="bt grande" data-ac="acertos" data-id="comeco">Voltar</button>`, alta(s)); };
  AC['aq-ok'] = b => {
    const q = le(U.maq), s = dono(q), o = operadores().find(x => x.id === b.dataset.id); if (!s || !o) return desenha(); const l = abertasDe(o.id), ab = l.length >= B.porPessoa() ? l[0] : null, tu = R.turnoPorId(o.turno_id), muda = o.turno_id !== s.turno_id; if (ab) { U.m.erro = `${primeiro(o.nome)} está com a conta aberta na ${ab.nome}. Feche a de lá primeiro.`; return desenha(); }
    K.adm.pergunta(`Passar tudo para ${primeiro(o.nome)}?`, `Tudo o que está no nome de ${primeiro(s.operador)} desde as ${hm(s.trechos[0].i)} passa para ${o.nome}${muda ? `, no ${tu.nome}` : ''}.${caixas(q, s).length ? ' As etiquetas das caixas mudam: imprima de novo.' : ''}`, 'Passar', async () => { const r = await B.rpc('corrigir_turno', Object.assign({ maquina: q.nome, turno: s.id, operador: o.nome, operador_id: o.id, quem: quem(), tx: `Turno de ${s.operador}, OP ${s.op}: Operador de ${s.operador} para ${o.nome}` }, muda ? { turno_id: o.turno_id } : {})); if (r.error) return toast(r.error.message, 6000); volta('comeco', `Agora está no nome de ${o.nome}.`); });
  };
  void hmd;
})();

/* ===================== vivo.js ===================== */
/* ===== Máquinas ao vivo =====
   Cada injetora mostra como ela está agora: produzindo, em pausa, em almoço, em manutenção ou sem operador. A cor diz de longe. Embaixo são duas páginas: a do turno de agora e, quando
   o carrossel passa, a de todos os turnos, um embaixo do outro. Tocou, abre a janela; quem está no Admin ainda pode ir dali para o mapa de calor. */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, X = window.Desenhos, { U, le, kit: K } = window.Terminal, { $, $$, esc, int, dec, hm, dur, ic, letra, ordem } = K, MIN = R.MIN, HORA = R.HORA;
  const pct = (i, m) => (m > 0 ? Math.round(i * 100 / m) : null), z = p => `z-${X.zona(p)}`;
  const contaDe = (e, p) => { const h = e.historico_turnos.find(x => x.id === p.id); if (h) return { inj: h.injetadas, ref: h.refugo, pecas: h.qtd_pecas, boas: h.total_produzido, meta: h.meta_hora * h.duracao_ms / HORA, n: 1, valeu: h.duracao_ms, mh: h.meta_hora, op: h.op }; const t = R.totais(e, p.id); return { inj: t.injetadas, ref: t.refugo, pecas: t.pecas, boas: t.boas, meta: t.esperado, n: t.n, valeu: t.duracao, mh: (R.sessao(e, p.id) || {}).meta_hora || 0, op: (R.sessao(e, p.id) || {}).op }; };
  const soma = l => l.reduce((s, x) => { for (const k in s) s[k] += x[k]; return s; }, { inj: 0, ref: 0, pecas: 0, boas: 0, meta: 0 });
  /* o dia da injetora. O turno de ontem que ficou aberto aparece, porque é dele que está a máquina, mas não soma no dia de hoje. E, para não ficar sem o que tinha antes, quem passou por ela por último: o turno que ficou sem encerrar ou o último encerrado */
  function dia(q) {
    const conta = p => { const c = contaDe(q.e, p); return Object.assign({}, p, { c, pc: pct(c.inj, c.meta), viva: p.situacao === 'rodando' }); }, hoje = R.diaDaMaquina(q.t), ps = X.producoes(q.e, hoje).map(conta), t = soma(ps.filter(p => p.dia === hoje).map(p => p.c)), fim = p => p.trechos[p.trechos.length - 1][1] || q.t;
    const antes = ps.length > 1 ? [] : X.producoes(q.e).filter(p => !ps.some(x => x.id === p.id)).map(conta).sort((a, b) => (a.situacao === 'encerrada') - (b.situacao === 'encerrada') || fim(b) - fim(a)).slice(0, 1);
    return { ps: ps.sort((a, b) => b.viva - a.viva || fim(b) - fim(a)), t, pc: pct(t.inj, t.meta), n: ps.reduce((n, p) => n + p.c.n, 0), ant: antes[0] || null, fim };
  }
  const diaNome = (t, agora) => { const n = Math.round((R.diaDaMaquina(agora) - R.diaDaMaquina(t)) / 86400000); return n < 1 ? 'hoje' : n === 1 ? 'ontem' : n < 7 ? `${/^(s[áa]b|dom)/i.test(new Date(t).toLocaleDateString('pt-BR', { weekday: 'long' })) ? 'no' : 'na'} ${new Date(t).toLocaleDateString('pt-BR', { weekday: 'long' }).replace('-feira', '')}` : `em ${R.dma(t).slice(0, 5)}`; };
  const limite = () => (B.tabela('metas')[0] || window.Abas.METAS).ref;
  /* ---------- o cartão ----------
     Em cima, com a cor, como a injetora está agora e há quanto tempo. Embaixo, o dia dela: desempenho, refugo, peça e a barra com o tempo de cada estado */
  const ESTADO = { roda: ['Produzindo', 'pulso'], pausa: ['Operador ausente', 'ausente'], almoco: ['Em almoço', 'prato'], manutencao: ['Em manutenção', 'chave'], fim: ['Falta encerrar', 'fim'], vazia: ['Sem operador', 'desliga'] };
  /* turno que acabou e ninguém encerrou não está produzindo: o cartão não pode ficar verde a noite toda */
  const estado = q => (q.st === 'manutencao' ? 'manutencao' : q.quem && (q.s ? K.largou(q.s, q.t, q.e, 31) : q.st === 'parada') ? 'fim' : q.st === 'pausa' || q.st === 'almoco' ? q.st : q.s ? 'roda' : 'vazia');
  /* produzindo desde que a pessoa pegou a máquina, ou desde que ela voltou da última pausa ou manutenção */
  function desdeQuando(q, est) {
    if (est === 'fim') return R.fimDoTurno(q.quem); if (est !== 'roda') return q.desde; const i = q.s.trechos[q.s.trechos.length - 1].i;
    return Math.max(i, ...q.e.paradas_maquina.concat(q.e.manutencoes_maquina).map(p => (p.finalizado_em ? R.ms(p.finalizado_em) : 0)));
  }
  /* ---------- o tempo de uma pessoa ----------
     Rodando, em pausa e em manutenção enquanto está na injetora. Entre sair e voltar ela está no almoço, do começo ao fim, mesmo que um colega tenha rodado a injetora no lugar dela. Encerrou e
     começou de novo mais tarde: o meio não é de ninguém. Se já está em outra injetora, o almoço desta acabou quando ela começou lá */
  function tempoDela(q, ps) {
    const e = q.e, de = R.comecoDoDia(q.t), mnt = R.consertos(e, q.t), r = [], em = (l, m) => l.some(([a, b]) => m >= a && m < b), poe = (k, i, f) => { i = Math.max(i, de); if (f - i < 1000) return; const u = r[r.length - 1]; if (u && u.k === k && i - u.f < 1000) u.f = f; else r.push({ k, i, f }); };
    for (const p of ps.slice().sort((a, b) => a.trechos[0][0] - b.trechos[0][0])) {
      const s = R.sessao(e, p.id), par = R.paradasDe(e, { id: p.id }, q.t), caf = R.cafesDe(e, { id: p.id }, q.t), tr = R.emenda(p.trechos.map(([i, f]) => ({ i, f }))), acaba = s ? R.fimDoTurno(s) : 0;
      tr.forEach((x, k) => {
        if (k) poe('almoco', tr[k - 1].f, x.i); const f = x.f != null ? x.f : q.t - acaba > 30 * MIN ? Math.max(acaba, x.i) : q.t, pts = [x.i, f].concat(...mnt, ...par, ...caf).filter(v => v >= x.i && v <= f).sort((a, b) => a - b);
        for (let n = 1; n < pts.length; n++) { const m = (pts[n - 1] + pts[n]) / 2; poe(em(mnt, m) ? 'manutencao' : em(caf, m) ? 'almoco' : em(par, m) ? 'pausa' : 'roda', pts[n - 1], pts[n]); }
      });
      if (s && s.situacao === 'pausada') { const saiu = R.ms(s.pausada_em), la = B.maquinas().filter(m => m.id !== q.id).flatMap(m => { const z = B.visao(m.id); return z.producoes_ativas.filter(y => y.operador_id === s.operador_id).flatMap(y => y.trechos.map(t => t.i)).concat(z.historico_turnos.filter(h => h.operador === s.operador).flatMap(h => (h.trechos || []).map(t => t[0]))); }).filter(t => t >= saiu); poe('almoco', saiu, Math.min(q.t, Math.max(saiu, acaba), ...la)); }
    }
    return r;
  }
  /* ---------- quem passou por esta injetora hoje ----------
     Na ordem dos turnos, uma linha por pessoa, com os números e a barra só dela. Duas do mesmo turno, porque alguém trocou no meio, são duas linhas: nunca uma com o número da outra.
     O turno que ainda não começou, ou em que ninguém produziu, tem uma linha só */
  function turnos(q, d) {
    d = d || dia(q); const de = R.comecoDoDia(q.t), zero = R.diaDaMaquina(q.t), l = R.estadosDoDia(q.e, de, q.t, true), ult = l[l.length - 1], chegou = p => p.trechos[0][0];
    const nela = q.quem && d.ps.some(p => p.id === q.quem.id) ? q.quem.id : null, agora = nela ? q.quem.turno_id : ult ? ult.o : null, entra = id => { const u = R.turnoPorId(id), x = u ? zero + u.entra * MIN : de; return x < de ? x + R.DIA : x; };
    return [...new Set(R.TURNOS.map(u => u.id).concat(d.ps.map(p => p.turno)))].sort((a, b) => entra(a) - entra(b)).flatMap(id => {
      const dele = d.ps.filter(p => p.turno === id), nome = (R.turnoPorId(id) || {}).nome || 'Turno', falta = !dele.length && id !== agora && entra(id) > q.t, seg = falta ? [] : l.filter(x => x.o === id);
      /* m: os pedaços do dia da injetora que são desta linha. l: o tempo da pessoa, mais o que a injetora ficou sem ninguém antes dela */
      const linha = (ps, m, atual) => { const t = soma(ps.map(p => p.c)); return { id, nome, ps, t, pc: pct(t.inj, t.meta), m, l: ps.length ? tempoDela(q, ps).concat(m.filter(x => x.k === 'vazia')).sort((a, b) => a.i - b.i) : m, atual, falta, entra: entra(id) }; };
      const gente = [...new Set(dele.slice().sort((a, b) => chegou(a) - chegou(b)).map(p => p.operador))].map(n => dele.filter(p => p.operador === n)); if (gente.length < 2) return [linha(dele, seg, id === agora)];
      /* o tempo sem ninguém é de quem chegou depois dele, ou do último */
      const de_ = x => { if (x.p) return gente.findIndex(ps => ps.some(p => p.id === x.p)); const k = gente.findIndex(ps => ps.some(p => p.trechos.some(([i]) => i >= x.i))); return k < 0 ? gente.length - 1 : k; }, ultimo = gente.findIndex(ps => ps.includes(dele.slice().sort((a, b) => d.fim(b) - d.fim(a))[0]));
      return gente.map((ps, k) => linha(ps, seg.filter(x => de_(x) === k), id === agora && (nela ? ps.some(p => p.id === nela) : k === ultimo)));
    });
  }
  /* a primeira página é a de quem está nela agora. Injetora que ninguém usou hoje tem só ela, com o dia inteiro da máquina */
  const deAgora = (q, d, ts) => (d.ps.length && ts.find(t => t.atual)) || { id: 'dia', so: true, ps: d.ps, t: d.t, pc: d.pc, l: R.estadosDoDia(q.e, R.comecoDoDia(q.t), q.t) };
  /* o turno de quem está nela. Se ele já acabou e ninguém encerrou, não é o de agora: é o que ficou aberto */
  const selo = q => (estado(q) === 'fim' ? '<em class="av">não encerrou</em>' : '<em>agora</em>');
  /* de quem são os números e o botão que passa: ele fica no mesmo lugar nas duas páginas e já diz qual vem */
  const passador = (id, p, ts) => { const a = ts.find(t => t.atual); return `<button class="tc-p" data-ac="passa" data-id="${id}" aria-label="${p ? 'Voltar para o turno de agora' : 'Ver todos os turnos de hoje'}">${p ? `${a ? letra(a.id) : ''}<span>Agora</span>` : `<span>${new Set(ts.map(t => t.id)).size} turnos</span>`}${ic('seta')}</button>`; };
  const alto = (q, c, ts) => (c.so ? '' : `<div class="tc"><span class="tc-a">${letra(c.id)}<b>${c.nome}</b>${selo(q)}</span>${ts.length > 1 ? passador(q.id, 0, ts) : ''}</div>`);
  const TEMPOS = [['roda', 'rodando'], ['pausa', 'ausente'], ['almoco', 'almoço/café'], ['manutencao', 'manutenção'], ['vazia', 'sem operador']], tempo = m => (m < 30000 ? '0' : dur(m));
  /* a barra é o tempo da pessoa nesta injetora, do começo dela até agora ou até o fim: cada pedaço tem uma cor, e embaixo vai a soma de cada um. O risco no meio é o tempo em que ela
     encerrou e ainda não tinha começado de novo */
  function pedacos(q, l) {
    const tudo = Math.max(1, l.reduce((n, x) => n + x.f - x.i, 0));
    return `<span class="vm-b">${l.map((x, n) => `${n && x.i - l[n - 1].f > MIN ? `<i class="k-outro" data-dica="Fora desta injetora|${hm(l[n - 1].f)} às ${hm(x.i)}, ${dur(x.i - l[n - 1].f)}"></i>` : ''}<i class="k-${x.k}" style="flex:${((x.f - x.i) / tudo * 1000).toFixed(1)}" data-dica="${TEMPOS.find(y => y[0] === x.k)[1].replace(/^./, c => c.toUpperCase())}|${hm(x.i)} às ${x.f >= q.t ? 'agora' : hm(x.f)}, ${dur(x.f - x.i)}"></i>`).join('')}</span>`;
  }
  function barra(q, c) { const s = R.somaEstados(c.l); return `${pedacos(q, c.l)}<span class="vm-l">${TEMPOS.map(([k, n]) => `<span class="k-${k}${s[k] < 30000 ? ' zero' : ''}"><b>${tempo(s[k])}</b><small><i></i>${n}</small></span>`).join('')}</span>`; }
  /* como ela está agora: a cor, o nome do estado e o relógio. É igual no cartão e na janela */
  function faixa(q, semNome, tag) {
    const est = estado(q), desde = desdeQuando(q, est), p = est === 'fim' ? null : q.conserto || q.parada, ha = (v, f) => `<i data-v="${v}" data-de="${desde}">${f(q.t - desde)}</i>`, cafe = est === 'almoco' && q.cafe, nome = cafe ? 'No café' : est === 'almoco' ? 'Em ' + K.nomeRef(q.quem) : ESTADO[est][0], diz = cafe ? (K.cafeTarde(q) ? `era até as ${hm(K.cafeAte(q))}` : '') : p ? R.motivoDe(p) : '', quando = est === 'vazia' || !desde ? '' : cafe || est === 'pausa' || est === 'manutencao' ? ha('ha-s', K.hms) : est === 'fim' ? `desde ${K.hmd(desde)}` : `há ${ha('ha', dur)}`;
    return `<${tag || 'span'} class="vm-t"><span class="vm-i">${ic(cafe ? 'xicara' : ESTADO[est][1])}</span><span class="vm-s">${semNome ? '' : `<small>${esc(q.nome)}</small>`}<b>${nome}</b></span>${quando || diz ? `<span class="vm-h">${quando ? `<b>${quando}</b>` : ''}${diz ? `<small>${esc(diz)}</small>` : ''}</span>` : ''}</${tag ? 'button' : 'span'}>`;
  }
  const refPct = c => (c.pecas > 0 ? c.ref / c.pecas * 100 : null), zRef = r => (r == null ? '' : r <= limite() ? 'z-bom' : r <= limite() * 1.4 ? 'z-medio' : 'z-baixo');
  /* quem fez o turno, na ordem em que pegou a injetora, e a peça de quem esteve nela por último */
  const nomes = c => [...new Set(c.ps.slice().sort((a, b) => a.trechos[0][0] - b.trechos[0][0]).map(p => K.nomeCurto(p.operador)))].join(', '), registro = (e, p) => R.sessao(e, p.id) || e.historico_turnos.find(h => h.id === p.id) || {};
  /* um turno na lista de todos. No cartão, uma linha com a barra; na janela (m), também o tempo de cada estado e o hora a hora dele */
  function linhaTurno(q, t, m) {
    if (t.ps.length) t = Object.assign({}, t, { l: t.l.filter(x => x.k !== 'vazia') }); const r = refPct(t.t), x = t.ps[0] && registro(q.e, t.ps[0]), num = (v, tx, cl) => `<span class="tv-n ${cl}${v == null ? ' sem' : ''}" aria-label="${tx} ${v == null ? 'sem conta' : v}">${v == null ? '–' : v}</span>`, s = R.somaEstados(t.l);
    return `<li class="tv-l${t.atual ? ' agora' : ''}${t.falta ? ' falta' : ''}"${m ? '' : ` data-ac="maquina" data-id="${q.id}" data-pg="1"`}>${letra(t.id)}<span class="tv-q"><b>${t.ps.length ? esc(nomes(t)) : t.nome}</b><small>${t.atual ? selo(q) : ''}<span>${t.ps.some(p => registro(q.e, p).lancado) ? 'lançado depois, ' : ''}${t.ps.length ? esc(x.peca || '') + (m && x.op ? `, OP ${esc(x.op)}` : '') : t.falta ? `começa às ${hm(t.entra)}` : 'ninguém produziu'}</span></small></span>${num(t.pc == null ? null : t.pc + '%', 'desempenho', z(t.pc))}${num(r == null ? null : dec(r) + '%', 'refugo', zRef(r))}${m ? num(t.ps.length ? int(t.t.boas) : null, 'peças boas', 'boas') : ''}${t.falta || !t.l.length ? '' : pedacos(q, t.l)}${m && t.l.length ? `<span class="tv-s">${TEMPOS.filter(([k]) => s[k] >= 30000).map(([k, n]) => `<span class="k-${k}"><i></i>${dur(s[k])} ${n}</span>`).join('')}</span>` : ''}${m && t.ps.length ? `<div class="tv-h">${K.quadradinhos(q, m, null, t, true)}</div>` : ''}</li>`;
  }
  const lista = (q, ts, m) => `<ul class="tv${m ? ' jan' : ''}"><li class="tv-t" aria-hidden="true"><small>desempenho</small><small>refugo</small>${m ? '<small>peças boas</small>' : ''}</li>${ts.map(t => linhaTurno(q, t, m)).join('')}</ul>`;
  /* chamou o responsável ou parou para manutenção: o cartão pisca até alguém resolver. O redesenho da tela não faz o pisca recomeçar, e quem pisca pisca junto */
  const chama = (q, est) => !!q.chamado || est === 'manutencao', compasso = () => { try { if ($('#tela .vm.chama')) for (const a of document.getAnimations()) if (a.animationName === 'vm-chama') a.startTime = 0; } catch (x) { /* navegador antigo: cada um pisca no seu tempo */ } };
  function cartao(q, d) {
    const est = estado(q), ts = turnos(q, d), c = deAgora(q, d, ts), duas = !c.so && ts.length > 1, pg = duas ? pagina(q.id) : 0, quem = q.quem, ult = quem ? null : q.e.historico_turnos.reduce((u, h) => (!u || R.ms(h.finalizado_em) > R.ms(u.finalizado_em) ? h : u), null), r = refPct(c.t), num = (v, tx, cl) => `<span class="vm-n ${v == null ? 'sem' : cl}"><b>${v == null ? '–' : v + '%'}</b><small>${tx}</small></span>`, x = !c.so && c.ps[0] && registro(q.e, c.ps[0]), hs = c.so ? '' : K.horasDoTurno(q, c);
    const oque = y => `<span class="vm-o"><b>${esc(y.peca)}</b><i>OP ${esc(y.op)}</i></span>`, p = quem ? `${oque(quem)}<span class="vm-q">${letra(quem.turno_id)}<span>${esc(K.nomeCurto(quem.operador))}</span></span>` : x ? `${oque(x)}<span class="vm-q"><span>${esc(nomes(c))}</span></span>` : c.so && ult ? `<b>${esc(ult.peca)}</b><span>última produção ${diaNome(R.ms(ult.finalizado_em), q.t)}, às ${hm(R.ms(ult.finalizado_em))}</span>` : `<span>${c.so ? 'Ninguém produziu nela ainda' : `Ninguém produziu no ${c.nome}`}</span>`, pag = (n, h, cl) => `<div class="bl-c${cl || ''}${n === pg ? '' : ' fora'}"${n === pg ? '' : ' aria-hidden="true"'}>${h}</div>`;
    /* as duas páginas ficam no mesmo lugar, uma escondida: assim o cartão tem sempre a mesma altura, e nada na tela pula quando ele passa */
    return `<article class="vm e-${est}${chama(q, est) ? ' chama' : ''}" data-ac="maquina" data-id="${q.id}">${faixa(q, false, `button type="button" data-ac="maquina" data-id="${q.id}"`)}
      ${q.chamado ? `<span class="vm-c">${ic('sino')}<span>Chamou o responsável: ${esc(q.chamado.motivo)}</span></span>` : ''}<div class="bl" data-bl="${q.id}" data-p="${pg}" data-n="${duas ? 2 : 1}">${pag(0, `${alto(q, c, ts)}<span class="vm-d">${num(c.pc, 'desempenho', z(c.pc))}${num(r == null ? null : dec(r), 'refugo', zRef(r))}</span><span class="vm-p">${p}</span>${hs ? `<ol class="vm-hs" aria-label="Hora a hora">${hs}</ol>` : ''}${barra(q, c)}`, c.so ? ' um' : ' um tem')}${duas ? pag(1, `<div class="tc"><span class="tc-a"><b>Hoje, por turno</b></span>${passador(q.id, 1, ts)}</div>${lista(q, ts)}`) : ''}</div></article>`;
  }
  const GRUPOS = [['roda', 'Produzindo'], ['pausa', 'Ausente'], ['almoco', 'Café / almoço'], ['manutencao', 'Manutenção'], ['fim', 'Falta encerrar'], ['vazia', 'Sem operador']];
  function junta() { const qs = B.maquinas().map(m => le(m.id)); return { qs, ds: new Map(qs.map(q => [q.id, dia(q)])), t: B.agora() }; }
  /* como os cartões trocam: na mão, que é o normal, ou sozinhos. Na mão, um botão passa todos de uma vez */
  function trocador(qs, ds) {
    const tem = qs.filter(q => ds.get(q.id).ps.length && turnos(q, ds.get(q.id)).length > 1), todos = tem.length > 0 && tem.every(q => pagina(q.id)), a = anda() ? 'sim' : 'nao';
    return `<div class="v-gira"><span>Trocar cartões</span><div class="seg" role="group" aria-label="Como os cartões trocam de página">${[['nao', 'Manual'], ['sim', 'Automático']].map(([k, tx]) => `<button${a === k ? ' class="sel"' : ''} data-ac="gira" data-id="${k}" aria-pressed="${a === k}">${tx}</button>`).join('')}</div>${tem.length && a === 'nao' ? `<button class="bt" data-ac="passa-todos" data-id="${todos ? 0 : 1}" title="${todos ? 'Mostrar só o turno de agora em todos os cartões' : 'Mostrar todos os turnos em todos os cartões'}">${ic('troca')}<span>${todos ? 'Só o turno de agora' : 'Todos os turnos'}</span></button>` : ''}</div>`;
  }
  function topo(j) {
    const { qs, ds } = j || junta(), t = soma([...ds.values()].map(d => d.t)), p = pct(t.inj, t.meta);
    return `<div class="v-topo"><div class="v-res"><div class="filtros">${GRUPOS.map(([k, n]) => { const c = qs.filter(q => estado(q) === k).length; return k === 'fim' && !c ? '' : `<button class="filtro f-${k}${U.filtro === k ? ' sel' : ''}" data-ac="filtro" data-id="${k}" ${c ? '' : 'disabled'} aria-pressed="${U.filtro === k}"><b>${c}</b>${n}</button>`; }).join('')}</div><p class="v-fab ${z(p)}">Fábrica hoje <b>${p == null ? '–' : p + '%'}</b> da meta${ajuda('conta-fab', false, 'Como sai a porcentagem da fábrica')}</p></div>${trocador(qs, ds)}</div>`;
  }
  function quadro(j) { const { qs, ds } = j || junta(), vis = U.filtro ? qs.filter(q => estado(q) === U.filtro) : qs; return `<div class="vq" data-rola="maqs">${vis.map(q => cartao(q, ds.get(q.id))).join('') || '<p class="vazio">Nenhuma injetora neste filtro.</p>'}</div>`; }
  /* ---------- a janela da injetora: na primeira página, os números do turno de agora ---------- */
  const ajuda = (ac, on, tx) => `<button class="aj${on ? ' on' : ''}" data-ac="${ac}" aria-expanded="${!!on}" aria-label="${tx}">${ic('ajuda')}</button>`;
  function numeros(q, m, c) {
    const r = refPct(c.t), o = q.quem && ordem(q.quem.op), n = (v, tx, cl, dir) => `<div class="vj-n ${cl || ''}"><b>${v}</b><span>${tx}${dir || ''}</span></div>`;
    return `<div class="vj">${c.ps.length ? `<div class="vj-ns">${n(c.pc == null ? '–' : c.pc + '%', 'da meta no turno', z(c.pc), ajuda('conta', m.conta, 'Como essa conta é feita'))}${n(r == null ? '–' : dec(r) + '%', 'de refugo', zRef(r))}${n(int(c.t.boas), 'peças boas')}${o ? n(int(Math.max(0, o.qtd_restante)), 'para acabar a OP') : ''}</div>${m.conta ? conta(q, c) : ''}` : c.so ? '' : `<p class="vazio">Ninguém produziu no ${c.nome}.</p>`}${barra(q, c)}</div>`;
  }
  /* na segunda, todos os turnos do dia, um embaixo do outro, cada um com o hora a hora dele. O "?" abre a conta de todo mundo */
  function todos(q, m, ts) { return `<div class="tc"><span class="tc-a"><b>Hoje, por turno</b>${ajuda('conta', m.conta, 'Como essa conta é feita')}</span>${passador(q.id, 1, ts)}</div>${m.conta ? conta(q, Object.assign(dia(q), { id: 'dia', l: ts.flatMap(t => t.l) })) : ''}${lista(q, ts, m)}`; }
  /* ---------- a conta ----------
     Os mesmos números da tela, abertos: o que a meta pedia no tempo que valeu e o que foi feito. Quem quiser confere na calculadora */
  const linhaConta = (quem, diz, p) => `<li>${quem}<span>${diz}</span><strong class="${z(p)}">${p == null ? '–' : p + '%'}</strong></li>`;
  /* turnos de hoje que fecharam com uma meta diferente da que a ordem tem agora */
  const metaVelha = d => d.ps.filter(p => { const o = p.situacao === 'encerrada' && ordem(p.c.op); return o && o.meta_hora > 0 && o.meta_hora !== p.c.mh; });
  function conta(q, d) {
    const velhas = metaVelha(d), pausa = R.somaEstados(d.l).pausa, r = refPct(d.t), quando = d.id === 'dia' ? 'Hoje' : 'Neste turno';
    return `<div class="ct"><p><b>% da meta</b> é o que foi feito dividido pelo que a meta pedia no tempo que valeu.</p><ul>${d.ps.map(p => linhaConta(`${letra(p.turno)}<b>${esc(K.nomeCurto(p.operador))}</b>`, !p.c.n ? 'ainda sem contagem, entra depois da primeira' : !(p.c.mh > 0) ? `fez ${int(p.c.inj)}, mas a ordem está sem meta por hora` : `${int(p.c.mh)} por hora em ${R.hNoMeio(Math.round(p.c.valeu / MIN))} pedia ${int(p.c.meta)}. Fez <b>${int(p.c.inj)}</b>`, p.c.n ? p.pc : null)).join('')}${d.ps.length > 1 && d.pc != null ? linhaConta(d.id === 'dia' ? '<b>A injetora</b>' : '<b>O turno</b>', `pedia ${int(d.t.meta)}. Fez <b>${int(d.t.inj)}</b>`, d.pc) : ''}</ul>
      <p><b>A meta por hora é fixa:</b> cada hora contada vale a meta inteira. Só almoço, manutenção e o café marcado no botão ficam de fora. O pedaço de quem parou ou encerrou no meio da hora vale pelo tempo dele.</p><p><b>Operador ausente entra na conta:</b> a meta continua correndo até ele voltar.${pausa >= MIN ? ` ${quando} foram ${dur(pausa)}.` : ''}</p>${velhas.length ? `<div class="ct-av"><p>${velhas.map(p => `<b>${esc(K.primeiro(p.operador))}</b> encerrou com meta de ${int(p.c.mh)} por hora, e a ordem ${esc(p.c.op)} agora está com ${int(ordem(p.c.op).meta_hora)}.`).join(' ')} Quem está na máquina passa para a meta nova na hora; turno já encerrado fica com a que tinha.</p>${U.tela === 'admin' ? `<button class="bt" data-ac="conta-meta" data-id="${q.id}">Corrigir para a meta de agora</button>` : ''}</div>` : ''}${r == null ? '' : `<p><b>Refugo:</b> ${K.plural(d.t.ref, 'peça refugada', 'peças refugadas')} de ${int(d.t.pecas)} feitas.</p>`}</div>`;
  }
  window.Terminal.JAN['conta-fab'] = () => {
    const { qs, ds } = junta(), l = qs.map(q => ({ q, d: ds.get(q.id) })).filter(x => x.d.ps.some(p => p.dia === R.diaDaMaquina(x.q.t))), t = soma(l.map(x => x.d.t)), p = pct(t.inj, t.meta);
    return K.janela('Como sai a % da fábrica', `<div class="ct"><p>Soma o que todas as injetoras fizeram hoje e divide pelo que a meta pedia no tempo que valeu.</p>${l.length ? `<ul>${l.map(({ q, d }) => linhaConta(`<b>${esc(q.nome)}</b>`, d.t.meta > 0 ? `a meta pedia ${int(d.t.meta)}. Fez <b>${int(d.t.inj)}</b>` : 'ainda sem contagem ou sem meta', d.pc)).join('')}${linhaConta('<b>A fábrica</b>', `pedia ${int(t.meta)}. Fez <b>${int(t.inj)}</b>`, p)}</ul>` : '<p>Ninguém produziu ainda hoje.</p>'}<p>Injetora que não rodou não entra. Almoço, manutenção e o café marcado no botão não contam contra ninguém. O tempo ausente conta.</p><p>Para ver a conta de cada operador, abra a injetora e toque no <b>?</b> do lado da porcentagem.</p></div><button class="bt grande" data-ac="fecha">Fechar</button>`);
  };
  Object.assign(window.Terminal.AC, { async 'conta-meta'(b) { const q = le(b.dataset.id); for (const p of metaVelha(dia(q))) if (K.avisa(await B.corrigeTurno({ id: p.id, maquina: q.nome }, { meta_hora: ordem(p.c.op).meta_hora }))) return; K.toast('Meta corrigida. As contas de hoje já estão refeitas.'); window.Terminal.desenha(); }, conta: () => { U.m.conta = !U.m.conta; window.Terminal.desenha(); }, 'conta-fab': () => K.abre('conta-fab', {}) });
  /* ---------- o carrossel ----------
     O normal é manual: o cartão só passa quando alguém pede, e fica onde deixaram. No automático ele passa sozinho: um tempo no turno de agora, um tempo em todos os turnos. Se alguém está
     mexendo na tela, espera. Quem passa um cartão na mão fica com ele um minuto, e depois ele volta a andar com os outros. Na janela nada anda sozinho: ali a pessoa está lendo */
  const GIRO = [10000, 10000], QUIETO = 6000, FICA = 60000, vez = U.vez = {}, giro = U.giro = { p: 0, t: 0, mexi: 0 }, calmo = matchMedia('(prefers-reduced-motion: reduce)'), anda = () => K.memo.le('gira') === 'sim';
  function pagina(id) { return vez[id] ? vez[id].p : giro.p; }
  const CURVA = 'cubic-bezier(.22,.8,.24,1)', saiDe = (w, n, px) => (calmo.matches ? [{ visibility: 'visible', opacity: 1 }, { visibility: 'visible', opacity: 0 }] : [{ visibility: 'visible', transform: `translateX(${px}px)`, opacity: 1 }, { visibility: 'visible', transform: `translateX(${-n * w}px) scale(.92)`, opacity: 0.2 }]);
  const entraDe = (w, n, px) => (calmo.matches ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: `translateX(${n * w + px}px) scale(.92)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }]);
  /* f muda a página de um ou de vários. A tela é refeita já na página nova, e o movimento vem por cima: se ele falhar ou for cortado no meio, o que fica é o certo */
  function muda(f, n, px) {
    const era = new Map($$('#tela [data-bl]').map(x => [x.dataset.bl, x.dataset.p])); f(); window.Terminal.desenha(); let k = 0;
    for (const x of $$('#tela [data-bl]')) {
      const a = era.get(x.dataset.bl), sai = x.children[a], entra = x.children[x.dataset.p]; if (a == null || a === x.dataset.p || !sai || !entra || !entra.animate) continue;
      const w = x.offsetWidth * 1.04, op = { duration: calmo.matches ? 260 : 460, easing: CURVA, delay: Math.min(5, k++) * 60, fill: 'backwards' }; sai.animate(saiDe(w, n, px || 0), op); entra.animate(entraDe(w, n, px || 0), op);
    }
  }
  /* na janela as páginas têm tamanhos diferentes e só uma existe por vez: a que sai é uma cópia, só para o movimento */
  function passaJanela(n, px) {
    const cx = $('#janela [data-bl]'); if (!cx || cx.dataset.n !== '2') return; const copia = cx.firstElementChild.cloneNode(true), alt = cx.offsetHeight, w = cx.offsetWidth * 1.04;
    Object.assign(U.m, { pg: U.m.pg ? 0 : 1, conta: false, casa: null }); window.Terminal.desenha(); const nx = $('#janela [data-bl]'), novo = nx && nx.firstElementChild; if (!novo || !novo.animate) return;
    const rola = nx.closest('.janela'), cima = nx.offsetTop - 12; if (rola && rola.scrollTop > cima) rola.scrollTop = Math.max(0, cima);
    copia.classList.add('bl-sai'); copia.setAttribute('aria-hidden', 'true'); copia.style.transform = ''; nx.append(copia); const op = { duration: calmo.matches ? 260 : 420, easing: CURVA }, tira = () => copia.remove(), foi = copia.animate(saiDe(w, n, px || 0), op); foi.onfinish = foi.oncancel = tira; setTimeout(tira, 800);
    novo.animate(entraDe(w, n, px || 0), op); if (Math.abs(nx.offsetHeight - alt) > 1) nx.animate([{ height: alt + 'px' }, { height: nx.offsetHeight + 'px' }], op);
  }
  const passa = (id, n, px) => (U.m && U.m.tipo === 'maquina' ? passaJanela(n, px) : muda(() => { vez[id] = { p: pagina(id) ? 0 : 1, t: Date.now() }; }, n, px));
  setInterval(() => {
    const t = Date.now(); if (document.hidden || !B.pronto || U.m || U.tec || !$('#tela .vq')) { giro.t = t; if (!U.m && !U.tec) { giro.p = 0; for (const k in vez) delete vez[k]; } return; }
    const soltos = anda() ? Object.keys(vez).filter(k => t - vez[k].t > FICA) : [], troca = anda() && t - giro.mexi > QUIETO && t - giro.t > GIRO[giro.p]; if (soltos.length || troca) muda(() => { for (const k of soltos) delete vez[k]; if (troca) { giro.p = giro.p ? 0 : 1; giro.t = t; } }, 1);
  }, 1000);
  let onde = ''; for (const ev of ['pointerdown', 'pointermove', 'touchmove', 'wheel', 'keydown']) document.addEventListener(ev, x => { if (ev === 'pointermove') { const p = x.clientX + ',' + x.clientY; if (p === onde) return; onde = p; } giro.mexi = Date.now(); }, { capture: true, passive: true });
  /* com o dedo: a página acompanha, e passa se foi longe o bastante. Para cima e para baixo a tela rola como sempre */
  let dedo = null, passou = 0; const longe = d => Math.min(90, d.c.offsetWidth * 0.22);
  function arrasta(d) { const f = [...d.c.children], de = f.length > 1 ? f[d.c.dataset.p] : f[0], outra = f.length > 1 ? f[1 - d.c.dataset.p] : null; de.style.transform = d.dx ? `translateX(${d.dx}px)` : ''; if (outra) { outra.style.visibility = d.dx ? 'visible' : ''; outra.style.transform = d.dx ? `translateX(${d.dx + (d.dx < 0 ? 1.04 : -1.04) * d.c.offsetWidth}px)` : ''; } return de; }
  document.addEventListener('pointerdown', ev => { dedo = null; const c = ev.target.closest && ev.target.closest('[data-bl]'); if (!c || ev.pointerType === 'mouse' || c.dataset.n !== '2') return; dedo = { c, id: ev.pointerId, x: ev.clientX, y: ev.clientY, dx: 0, vai: false }; });
  document.addEventListener('pointermove', ev => { const d = dedo; if (!d || ev.pointerId !== d.id) return; const dx = ev.clientX - d.x, dy = ev.clientY - d.y; if (!d.vai) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { dedo = null; return; } if (Math.abs(dx) < 10) return; d.vai = true; } d.dx = dx; if (!calmo.matches) arrasta(d); }, { passive: true });
  const solta = ev => { const d = dedo; if (!d || ev.pointerId !== d.id) return; dedo = null; if (!d.vai) return; passou = Date.now(); const dx = d.dx; d.dx = 0; const el = arrasta(d); if (ev.type === 'pointerup' && Math.abs(dx) > longe(d)) passa(d.c.dataset.bl, dx < 0 ? 1 : -1, dx); else if (el.animate && !calmo.matches) el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 200, easing: 'ease-out' }); };
  document.addEventListener('pointerup', solta); document.addEventListener('pointercancel', solta); document.addEventListener('click', ev => { if (Date.now() - passou < 350) { passou = 0; ev.stopPropagation(); ev.preventDefault(); } }, true);
  document.addEventListener('keydown', ev => { if (!U.m || U.m.tipo !== 'maquina' || U.tec || !/^Arrow(Left|Right)$/.test(ev.key) || /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return; ev.preventDefault(); passa(U.m.id, ev.key === 'ArrowRight' ? 1 : -1); });
  Object.assign(window.Terminal.AC, { passa: b => passa(b.dataset.id, 1), gira: b => { const sim = b.dataset.id === 'sim'; if (sim === anda()) return; K.memo.grava('gira', sim ? 'sim' : null); giro.t = Date.now(); /* ligou: todos andam juntos, também os que ele tinha passado na mão */ if (sim) { giro.p = 0; for (const k in vez) delete vez[k]; } K.toast(sim ? 'Os cartões passam sozinhos neste aparelho.' : 'Os cartões só passam quando você pedir.'); window.Terminal.desenha(); }, 'passa-todos': b => { const p = Number(b.dataset.id); muda(() => { giro.p = p; giro.t = Date.now(); for (const k in vez) delete vez[k]; }, p ? 1 : -1); } });
  const miolo = () => { const j = junta(); return topo(j) + quadro(j); };
  window.Terminal.vivo = { compasso, miolo, topo, quadro, junta, dia, turnos, deAgora, alto, todos, numeros, faixa: q => `<div class="vj"><div class="vj-t e-${estado(q)}">${faixa(q, true)}</div></div>` };
})();

/* ===================== admin.js ===================== */
/* Responsável e Admin: chamados, painel, planilha, histórico e cadastros, com as mesmas peças da tela do operador. */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, X = window.Desenhos, V = window.Versao, Ab = window.Abas, { U, AC, TELAS, JAN, ENT, DES, le, desenha, vai, kit: K } = window.Terminal, MIN = R.MIN, DIA = 86400000;
  const { $, $$, esc, int, dec, kg, hm, dur, hmin, p2, primeiro, hmd, nomeCurto, iniciais, plural, ic, logo, letra, cab, janela, erro, toast, avisa, abre, turnosDeAgora, nomeRef, refeicaoDe, oA, pausasTx, memo } = K;
  Object.assign(K.T, {
    painel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 3v4.5"/>', tabela: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M3 10h18M3 15h18M9.5 4.5v15"/>', historico: '<path d="M4 12a8 8 0 108-8 8.3 8.3 0 00-6 2.6L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M12 8v4.4l3 1.8"/>', pessoas: '<circle cx="9" cy="8" r="3.6"/><path d="M2.5 20c.2-3.9 2.9-6.4 6.5-6.4s6.3 2.5 6.5 6.4"/><path d="M15.5 4.8a3.6 3.6 0 010 6.4M18 14.2c2.1.9 3.4 3 3.5 5.8"/>',
    ordem: '<rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 4.5V3h6v1.5M9 10.5h6M9 15h4"/>', ajustes: '<path d="M4 7h9M17.5 7H20M4 17h2.5M11 17h9"/><circle cx="15.2" cy="7" r="2.3"/><circle cx="8.8" cy="17" r="2.3"/>', baixar: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5"/><path d="M4.5 20h15"/>', copiar: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/><path d="M15.5 8.5V6.5A2.5 2.5 0 0013 4H6.5A2.5 2.5 0 004 6.5V13a2.5 2.5 0 002.5 2.5h2"/>', lixo: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>', som: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.5 4.5 0 010 6M18 6.5a8 8 0 010 11"/>', mudo: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>', fora: '<path d="M13.5 4.5H19.5V10.5"/><path d="M19.5 4.5L11 13"/><path d="M17.5 13.5V18a1.5 1.5 0 01-1.5 1.5H6A1.5 1.5 0 014.5 18V8A1.5 1.5 0 016 6.5h4.5"/>', aparelho: '<rect x="6" y="2.8" width="12" height="18.4" rx="2.4"/><path d="M10.8 18.2h2.4"/>', compartilha: '<path d="M12 15V3.5M8 7l4-3.7L16 7"/><path d="M8 10.5H6.5A1.5 1.5 0 005 12v7a1.5 1.5 0 001.5 1.5h11A1.5 1.5 0 0019 19v-7a1.5 1.5 0 00-1.5-1.5H16"/>', semSino: '<path d="M6.5 16.5V11a5.5 5.5 0 018.7-4.5M17.4 10c.1.3.1.7.1 1v5.5M4.5 16.5h15M10 19.5a2 2 0 004 0"/><path d="M4 4l16 16"/>'
  });
  const A = U.adm = { sec: 'painel', refugo: 'motivo', resp: { ver: ['maquinas', 'parametros'].includes(memo.le('resp')) ? memo.le('resp') : 'chamados', st: '', per: 'hoje', maq: '' }, som: memo.le('som') !== 'nao', f: { per: '7', de: '', ate: '', turno: '', maq: '', op: '' }, busca: '', st: 'aberta', cfg: 'maquinas' };
  const LIMITE = 30, TETO = 1.2, soma = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), maisUsado = l => { const c = {}; for (const x of l) c[x] = (c[x] || 0) + 1; return Object.keys(c).sort((a, b) => c[b] - c[a])[0]; };
  const opt = (v, tx, sel) => `<option value="${esc(v)}"${String(sel) === String(v) ? ' selected' : ''}>${esc(tx)}</option>`, chip = (ac, id, tx, sel, cl) => `<button class="fil${sel ? ' sel' : ''} ${cl || ''}" data-ac="${ac}" data-id="${esc(id)}" aria-pressed="${!!sel}">${tx}</button>`;
  const dm = d => { const x = new Date(d); return `${p2(x.getDate())}/${p2(x.getMonth() + 1)}`; }, curta = n => (/HORIZ/.test(n) ? 'Horizontal' : n.replace('INJETORA-', 'Injetora ')), iso = d => { const x = new Date(d); return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`; }, deIso = v => { const [a, m, d] = v.split('-').map(Number); return a > 2000 && m && d ? new Date(a, m - 1, d).getTime() : null; };

  /* ---------- todas as produções, encerradas e abertas, no mesmo formato ---------- */
  function sessoes() {
    const l = B.tabela('historico_turnos').map(h => ({ id: h.id, maquina: h.maquina, turno: h.turno_id, operador: h.operador, op: h.op, peca: h.peca, material: h.material, injetadas: h.injetadas, refugo: h.refugo, pecas: h.qtd_pecas, boas: h.total_produzido, cavidades: h.cavidades, meta: h.meta_hora || 0, esperado: (h.meta_hora || 0) * (h.duracao_ms || 0) / R.HORA, maq: h.maquina_ms || h.duracao_ms || 0, mnt: h.manutencao_ms || 0, pau: h.parada_ms || 0, pausas: h.paradas || [], motivo: h.refugo > 0 && h.motivo_refugo !== 'Sem Refugo' ? h.motivo_refugo_detalhe || h.motivo_refugo : null, valeu: h.duracao_ms || 0, parada: h.motivo_parada && h.motivo_parada !== 'Não houve parada' ? h.parada_detalhe || h.motivo_parada : (h.paradas || []).length ? h.paradas[0][0] : h.manutencao_ms ? 'Manutenção' : '', extra: h.hora_extra === 'sim', caixas: h.caixas_fechadas, fim: R.ms(h.finalizado_em), dia: R.diaDoH(h), aberta: false, h })), t = B.agora();
    for (const m of B.maquinas()) { const e = B.visao(m.id); for (const s of e.producoes_ativas) { const x = R.totais(e, s.id), ate = s.situacao === 'rodando' ? t : R.ms(s.pausada_em), pausas = R.pausasDe(e, s, ate); l.push({ id: s.id, maquina: m.nome, turno: s.turno_id, operador: s.operador, op: s.op, peca: s.peca, material: s.material, injetadas: x.injetadas, refugo: x.refugo, pecas: x.pecas, boas: x.boas, cavidades: s.cavidades, meta: s.meta_hora, esperado: x.esperado, maq: R.somaTrechos(e, s, ate, 'maquina'), mnt: R.tempoConserto(e, s, ate), pau: R.tempoParada(e, s, ate), pausas, fora: s.situacao === 'pausada' ? K.nomeRef(s) : '', valeu: s.meta_hora > 0 ? x.esperado / s.meta_hora * R.HORA : R.somaTrechos(e, s, ate), motivo: null, parada: pausas.length ? pausas[0][0] : R.tempoConserto(e, s, ate) ? 'Manutenção' : '', extra: false, caixas: x.caixas, fim: null, dia: R.diaDe(s), aberta: true, viva: s.situacao === 'rodando', esquecido: s.situacao === 'rodando' ? K.largou(s, t, e) : K.passou(s, t) >= 10 }); } }
    return l;
  }
  /* a mesma régua em todas as telas: horas que a produção rendeu, pela meta, sobre as horas que valeram na injetora. Cada hora de máquina pesa igual, seja a peça
     rápida ou lenta. Cada produção rende no máximo 120% do tempo dela: um número digitado errado não puxa a média do dia inteiro */
  const rende = s => (s.meta > 0 ? Math.min(s.injetadas, s.esperado * TETO) / s.meta : 0), comMeta = s => (s.meta > 0 ? s.esperado / s.meta : 0), taxa = l => { const h = soma(l, comMeta); return h > 0 ? soma(l, rende) / h * 100 : null; };
  const pct = l => { const v = taxa(l); return v == null ? null : Math.round(v); };
  const pctUm = s => (s.esperado > 0 ? Math.round(s.injetadas * 100 / s.esperado) : null), refPct = l => { const p = soma(l, s => s.pecas); return p ? soma(l, s => s.refugo) / p * 100 : null; }, zRef = r => (r == null ? 'calc' : r < 2 ? 'bom' : r < 5 ? 'medio' : 'baixo'), pc = v => (v == null ? '–' : v + '%');

  /* o histórico vem da planilha quando alguém pede. Enquanto não chega, a tela mostra o que já tem e diz que está buscando */
  const buscando = (tb, de) => ({ carregando: `<p class="busca-h">${ic('novo')}Buscando o histórico na planilha…</p>`, erro: `<p class="busca-h ruim">${ic('nuvem')}Não consegui buscar o histórico agora. Tento de novo sozinho.</p>` }[B.precisa(tb, de)] || '');
  const inicioDoMes = () => { const h = new Date(R.diaDaMaquina(B.agora())); return new Date(h.getFullYear(), h.getMonth(), 1).getTime(); };
  const pelaMetade = f => { const l = B.pelaMetade().filter(f); return l.length ? `<p class="nota atencao">${ic('alerta')}<span>Falta completar na planilha: ${l.map(esc).join('; ')}.</span></p>` : ''; };

  /* ---------- responsável ---------- */
  const achaChamado = id => B.tabela('chamados').find(c => c.id === id), respAgora = () => { const t = turnosDeAgora(B.agora()).map(x => x.id); return B.tabela('responsaveis').filter(r => t.includes(r.turno_id)); }, quemAtende = () => (B.resp ? B.resp.nome : (respAgora().slice(-1)[0] || {}).nome || '');
  DES.espera = x => { const m = B.agora() - Number(x.dataset.de), c = 2 * Math.PI * 27, p = Math.min(1, m / (LIMITE * MIN)); x.parentNode.classList.toggle('tarde', m > LIMITE * MIN); return `<svg viewBox="0 0 64 64" aria-hidden="true"><circle class="es-leito" cx="32" cy="32" r="27"/><circle class="es-cheio" cx="32" cy="32" r="27" stroke-dasharray="${(p * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 32 32)"/></svg><b>${Math.max(1, Math.round(m / MIN)) < 100 ? Math.max(1, Math.round(m / MIN)) : dur(m)}</b>${m < 100 * MIN ? '<small>min</small>' : ''}`; };
  const relogio = de => `<span class="espera" data-d="espera" data-de="${de}"></span>`;
  const idMaq = nome => (B.maquinas().find(m => m.nome === nome) || {}).id, verMaq = nome => { const id = idMaq(nome); return id ? `<button class="bt" data-ac="maquina" data-id="${id}">Ver máquina</button>` : ''; };
  /* o responsável tem três visões, sempre a um toque uma da outra: quem está chamando, como está cada injetora e a coleta de parâmetros */
  TELAS.responsavel = () => {
    const t = B.agora(), F = A.resp, qs = B.maquinas().map(m => le(m.id)), ab = B.tabela('chamados').filter(c => c.status === 'pendente').length, mnt = qs.filter(q => q.conserto).length, tarde = qs.filter(q => K.atrasoHora(q)).length, prod = qs.filter(q => q.s && !q.conserto && !q.parada).length, quem = respAgora().map(r => `<span class="de-agora">${letra(r.turno_id)}${esc(primeiro(r.nome))}</span>`).join(''), media = K.mediaChamados(), maq = F.ver === 'maquinas', col = F.ver === 'parametros', fc = K.coleta.faltam(qs);
    const aba = (k, i, n, tx, cl) => `<button class="rv${F.ver === k ? ' sel' : ''}${cl ? ' ' + cl : ''}" data-ac="resp-ver" data-id="${k}" aria-pressed="${F.ver === k}">${ic(i)}<span><b>${n}</b>${tx}</span></button>`;
    return `<section class="tela resp">${cab('Responsável', B.resp ? K.conta.chip() : quem, 'voltar', `<div class="vivo-hora"><b data-v="hora">${hm(t)}</b><span>${media == null ? '' : `atende em ${dur(media)}, em média`}</span></div><button class="volta som" data-ac="resp-som" aria-label="${A.som ? 'Desligar' : 'Ligar'} o som de chamado novo" aria-pressed="${A.som}">${ic(A.som ? 'som' : 'mudo')}</button>`)}
      <div class="resp-nav"><nav class="rvs" aria-label="O que ver">${aba('chamados', 'sino', 'Chamados', ab + mnt ? plural(ab + mnt, 'aberto', 'abertos') : 'nenhum aberto', ab + mnt ? 'tem' : '')}${aba('maquinas', 'pulso', 'Máquinas', tarde ? `${tarde} sem apontar` : `${prod} de ${qs.length} produzindo`, tarde ? 'cobra' : '')}${aba('parametros', 'painelMaq', 'Parâmetros', fc ? (fc === 1 ? 'falta 1 injetora' : `faltam ${fc} injetoras`) : 'nada para coletar', fc ? 'pede' : '')}</nav>${col ? '' : maq ? respFiltro(qs) : `<div class="filtros">${chip('resp-maq', '', 'Todas', !F.maq)}${B.maquinas().map(m => chip('resp-maq', m.nome, esc(curta(m.nome)), F.maq === m.nome)).join('')}</div>`}</div>
      ${col ? K.coleta.lista(qs) : maq ? respMaquinas(qs) : respChamados(t, F, qs)}</section>`;
  };
  /* máquina parada em manutenção é chamado também: fica no alto dos abertos, e resolver aqui libera a tela do operador */
  const cartaoMnt = q => `<article class="chamado mt">${relogio(R.ms(q.conserto.iniciado_em))}<div class="ch-tx"><span>${esc(q.nome)}, em manutenção</span><h3>${esc(q.conserto.motivo)}</h3><span class="ch-pe">${q.conserto.operador ? `${esc(q.conserto.operador)}, ` : ''}desde ${hm(R.ms(q.conserto.iniciado_em))}</span></div><div class="ch-bt"><button class="bt primario" data-ac="mnt-fim" data-id="${q.id}">Resolver</button>${verMaq(q.nome)}</div></article>`;
  function respChamados(t, F, todas) {
    const todos = B.tabela('chamados').filter(c => !F.maq || c.maquina === F.maq), ab = todos.filter(c => c.status === 'pendente').sort((a, b) => R.ms(a.criado_em) - R.ms(b.criado_em)), de = F.per === 'hoje' ? R.comecoDoDia(t) : F.per === '7' ? t - 7 * DIA : 0;
    const ok = todos.filter(c => c.status !== 'pendente' && R.ms(c.criado_em) >= de).sort((a, b) => R.ms(b.resolvido_em) - R.ms(a.resolvido_em)), qs = todas.filter(q => !F.maq || q.nome === F.maq), mnt = qs.filter(q => q.conserto), bor = qs.map(q => ({ q, b: !q.conserto && K.borrachaDe(q) })).filter(x => x.b && (x.b.injetadas < 1 || (x.b.falta != null && x.b.falta < 30))), fe = K.esquecidos().filter(x => !F.maq || x.nome === F.maq);
    const at = qs.map(q => ({ q, min: K.atrasoHora(q) })).filter(x => x.min >= 15 && !fe.some(f => f.s.id === x.q.s.id));
    return `<div class="resp-corpo" data-rola="resp"><div class="resp-ab"><h2>Abertos<em>${ab.length + mnt.length}</em></h2>${mnt.map(cartaoMnt).join('')}${ab.map(c => `<article class="chamado">${relogio(R.ms(c.criado_em))}<div class="ch-tx"><span>${esc(c.maquina)}</span><h3>${esc(c.motivo)}</h3>${c.detalhe ? `<p>${esc(c.detalhe)}</p>` : ''}<span class="ch-pe">${c.operador ? `${letra(idTurno(c.turno))}${esc(c.operador)}` : 'Sem operador'}, às ${hm(R.ms(c.criado_em))}</span></div><div class="ch-bt"><button class="bt primario" data-ac="resolver" data-id="${esc(c.id)}">Resolver</button>${verMaq(c.maquina)}</div></article>`).join('')}${ab.length + mnt.length ? '' : `<div class="limpo">${ic('certo', 'g')}<b>Nenhum chamado aberto</b><span>Quando um operador chamar, aparece aqui na hora.</span></div>`}
        ${bor.length || fe.length || at.length ? '<h2>Precisa de atenção</h2>' : ''}${fe.map(({ maq, nome, s, passou }) => `<article class="chamado fe"><span class="espera gota">${ic('fim', 'g')}</span><div class="ch-tx"><span>${esc(nome)}, turno sem encerrar</span><h3>${esc(s.operador)}</h3><span class="ch-pe">${letra(s.turno_id)}<span>${s.situacao === 'rodando' ? 'Ainda produzindo' : `Parou às ${hmd(R.ms(s.pausada_em))}`}, o turno acabou há ${dur(passou * MIN)}</span></span></div><div class="ch-bt"><button class="bt" data-ac="falta-enc" data-maq="${maq}" data-id="${esc(s.id)}">Encerrar</button></div></article>`).join('')}
        ${at.map(({ q, min }) => `<article class="chamado fe"><span class="espera gota">${ic('relogio', 'g')}</span><div class="ch-tx"><span>${esc(q.nome)}, hora a hora</span><h3>Atrasado há ${dur(min * MIN)}</h3><span class="ch-pe">${letra(q.s.turno_id)}<span>${esc(q.s.operador)} contou às ${hmd(R.contaDesde(q.e, q.s))}</span></span></div><div class="ch-bt">${verMaq(q.nome)}</div></article>`).join('')}${bor.map(({ q, b }) => `<article class="chamado bo"><span class="espera gota">${ic('gota', 'g')}</span><div class="ch-tx"><span>${esc(q.nome)}, borracha</span><h3>${b.injetadas < 1 ? 'Já deve ter acabado' : `Acaba em uns ${Math.max(5, Math.round(b.falta / 5) * 5)} min`}</h3><span class="ch-pe">${kg(b.kg)} de ${esc(q.s.material)}, com ${esc(q.s.operador)}</span></div><div class="ch-bt">${verMaq(q.nome)}</div></article>`).join('')}</div>
      <div class="resp-ok"><h2>Resolvidos<em>${ok.length}</em><span class="seg-m">${[['hoje', 'Hoje'], ['7', '7 dias'], ['tudo', 'Todos']].map(([k, n]) => chip('resp-per', k, n, F.per === k)).join('')}</span></h2>${F.per === 'tudo' ? buscando('chamados', 0) : ''}<div class="ok-lista">${ok.map(c => `<button class="ok-l" data-ac="resolver" data-id="${esc(c.id)}"><span class="ok-t"><b>${dur(R.ms(c.resolvido_em) - R.ms(c.criado_em))}</b></span><span class="it-tx"><b>${esc(c.motivo)}</b><span>${esc(c.maquina)}${c.responsavel_resolveu ? `, por ${esc(nomeCurto(c.responsavel_resolveu))}` : ''}</span></span><span class="ok-q">${R.ms(c.criado_em) >= R.comecoDoDia(t) ? '' : dm(R.ms(c.criado_em)) + ' '}${hm(R.ms(c.criado_em))}</span></button>`).join('') || '<p class="vazio">Nenhum chamado resolvido nesse período.</p>'}</div></div></div>`;
  }
  /* como está cada injetora: o estado, quem está nela e o hora a hora do dia */
  const VER = K.GRUPOS.map(([k, n, f]) => [k, k === 'almoco' ? 'Café / almoço' : n, f]).concat([['atraso', 'Sem apontar', q => K.atrasoHora(q) > 0]]);
  const respFiltro = qs => `<div class="rfs">${VER.map(([k, n, f]) => { const c = qs.filter(f).length, sel = A.resp.st === k; return `<button class="rf f-${k}${sel ? ' sel' : ''}" data-ac="resp-st" data-id="${k}" ${c || sel ? '' : 'disabled'} aria-pressed="${sel}"><b>${c}</b>${n.split('|')[c === 1 ? 0 : n.split('|').length - 1]}</button>`; }).join('')}</div>`;
  function respMaquinas(qs) { const g = VER.find(x => x[0] === A.resp.st), vis = g ? qs.filter(g[2]) : qs; return `<div class="rms" data-rola="rms">${vis.map(cartaoResp).join('') || '<p class="vazio">Nenhuma injetora assim agora.</p>'}</div>`; }
  function cartaoResp(q) {
    const s = q.quem, tira = K.tiraHoras(q), at = K.atrasoHora(q), ult = !s && q.e.historico_turnos.filter(h => R.ms(h.finalizado_em) > R.comecoDoDia(q.t)).slice(-1)[0], desde = q.desde || (ult ? R.ms(ult.finalizado_em) : null), tempo = q.s && K.largou(q.s, q.t, q.e) ? K.passou(q.s, q.t) : 0, ref = q.st === 'almoco' && !q.cafe ? refeicaoDe(s) : null, volta = ref ? Math.round((q.t - R.diaDe(s)) / MIN) - ref.ate : 0;
    const nota = (i, cl, tx) => `<p class="rm-nota${cl ? ' ' + cl : ''}">${ic(i)}<span>${tx}</span></p>`;
    return `<article class="rm s-${q.st}${at ? ' atrasada' : ''}" data-ac="maquina" data-id="${q.id}"><div class="faixa">${ic(q.cafe ? 'xicara' : K.ICONE[q.st])}<b>${q.rotulo}</b>${desde ? `<i data-v="ha" data-de="${desde}">${dur(q.t - desde)}</i>` : ''}</div>
      <div class="rm-corpo"><div class="rm-topo"><button class="rm-nome" data-ac="maquina" data-id="${q.id}">${esc(q.nome)}</button>${s ? `<span class="rm-quem">${letra(s.turno_id)}<b>${esc(s.operador)}</b></span><span class="rm-peca">${esc(s.peca)}, OP ${esc(s.op)}, meta ${int(s.meta_hora)}/h</span>${anelPct(q.pct, X.zona(q.pct))}` : `<span class="rm-peca">${ult ? `Livre. A última foi de ${esc(ult.operador)}, ${esc(ult.peca)}.` : 'Livre. Ninguém produziu nela hoje.'}</span>`}</div>
      ${tira}
      ${q.chamado ? nota('sino', 'ch', `<b>${esc(q.chamado.motivo)}</b>${q.st === 'aguardando' ? '' : `, chamou há ${dur(q.t - R.ms(q.chamado.criado_em))}`}`) : ''}${q.conserto ? nota('chave', 'mt', `<b>${esc(q.conserto.motivo)}</b>`) : ''}${q.parada && !q.cafe ? nota('ausente', 'pa', `<b>${esc(R.motivoDe(q.parada))}</b>`) : ''}${K.cafeTarde(q) ? nota('alerta', '', `O café era até as ${hm(K.cafeAte(q))} e ainda não voltou`) : ''}${tempo >= 15 ? nota('fim', 'fe', `O turno acabou há ${dur(tempo * MIN)} e não foi encerrado`) : ''}${volta >= 10 ? nota('alerta', '', `${esc(oA(ref.nome, 'O', 'A'))} acabou às ${hmin(ref.ate)} e ninguém voltou`) : ''}${s ? q.e.producoes_ativas.filter(p => p.id !== s.id).map(p => `<p class="maq-par t${p.turno_id}">${letra(p.turno_id)}<span><b>${esc(nomeCurto(p.operador))}</b> ${K.faltaEncerrar(p, q.t) ? 'não encerrou o turno' : `em ${esc(nomeRef(p))} há <i data-v="ha" data-de="${R.ms(p.pausada_em)}">${dur(q.t - R.ms(p.pausada_em))}</i>`}</span><em>${int(R.totais(q.e, p.id).injetadas)} inj</em></p>`).join('') : ''}</div></article>`;
  }
  const idTurno = nome => Ab.turnoDe(nome) || 0;
  /* os turnos de hoje mais os que o Admin já tirou e ainda aparecem no que está na tela */
  const turnosCom = l => R.TURNOS.concat([...new Set(l.map(s => s.turno))].filter(id => id && !R.TURNOS.some(x => x.id === id)).map(R.turnoPorId)).filter(Boolean).sort((a, b) => a.id - b.id);
  JAN.resolver = m => {
    const c = achaChamado(m.id); if (!c) return janela('Chamado', '<p class="sub">Este chamado não existe mais.</p>'); const feito = c.status !== 'pendente', id = idMaq(c.maquina), q = id && !feito ? le(id) : null;
    const base = `<dl class="fatos"><div><dt>Injetora</dt><dd>${esc(c.maquina)}</dd></div><div><dt>Operador</dt><dd>${esc(c.operador || '–')}</dd></div><div><dt>Aberto às</dt><dd>${dm(R.ms(c.criado_em))} ${hm(R.ms(c.criado_em))}</dd></div>${feito ? `<div><dt>Resolvido às</dt><dd>${hm(R.ms(c.resolvido_em))}, em ${dur(R.ms(c.resolvido_em) - R.ms(c.criado_em))}</dd></div><div><dt>Quem resolveu</dt><dd>${esc(c.responsavel_resolveu || '–')}</dd></div>` : ''}</dl>${c.detalhe ? `<p class="nota">${ic('sino')}<span>${esc(c.detalhe)}</span></p>` : ''}`;
    if (feito) return janela(esc(c.motivo), `${base}${c.observacao_responsavel ? `<h3>O que foi feito</h3><p>${esc(c.observacao_responsavel)}</p>` : ''}<button class="bt grande" data-ac="fecha">Fechar</button>`);
    return janela(esc(c.motivo), `${base}<h3>Quem está resolvendo?</h3><div class="escolhas">${B.tabela('responsaveis').length ? '' : '<p class="vazio">Nenhum encarregado na lista. Marque no Admin, em Operadores.</p>'}${B.tabela('responsaveis').map(r => `<button class="escolha${m.quem === r.nome ? ' sel' : ''}" data-ac="resolver-quem" data-id="${esc(r.nome)}">${esc(r.nome)}<span>${esc((R.turnoPorId(r.turno_id) || {}).nome || '')}</span></button>`).join('')}</div>${q && q.conserto ? `<h3>A ${esc(q.nome)} está em manutenção desde ${hm(R.ms(q.conserto.iniciado_em))}. Ela já voltou?</h3><div class="escolhas"><button class="escolha${m.voltou ? ' sel' : ''}" data-ac="resolver-voltou" data-id="sim">Já voltou<span>libera a tela do operador</span></button><button class="escolha${m.voltou ? '' : ' sel'}" data-ac="resolver-voltou" data-id="nao">Ainda não<span>continua em manutenção</span></button></div>` : ''}<textarea id="obs" placeholder="O que foi feito? (opcional)">${esc(m.obs)}</textarea>${erro(m)}<button class="bt primario grande" data-ac="resolver-ok">${ic('certo')}Marcar como resolvido</button>`);
  };
  Object.assign(AC, {
    'resp-ver': b => { A.resp.ver = b.dataset.id; memo.grava('resp', A.resp.ver === 'chamados' ? null : A.resp.ver); desenha(true); }, 'resp-st': b => { A.resp.st = A.resp.st === b.dataset.id ? '' : b.dataset.id; desenha(); },
    'resp-maq': b => { A.resp.maq = b.dataset.id; desenha(); }, 'resp-per': b => { A.resp.per = b.dataset.id; desenha(); }, 'resp-som': () => { A.som = !A.som; memo.grava('som', A.som ? null : 'nao'); toast(A.som ? 'Som de chamado novo ligado.' : 'Som de chamado novo desligado.'); desenha(); },
    resolver: b => { const c = achaChamado(b.dataset.id), id = c && idMaq(c.maquina); abre('resolver', { voltou: !!id && K.daMaquina(c, le(id).conserto), id: b.dataset.id, quem: quemAtende(), obs: '', erro: '' }); }, 'resolver-voltou': b => { U.m.voltou = b.dataset.id === 'sim'; desenha(); }, 'resolver-quem': b => { U.m.quem = b.dataset.id; U.m.erro = ''; desenha(); },
    async 'resolver-ok'() { const m = U.m; if (!m.quem && B.tabela('responsaveis').length) { m.erro = 'Escolha quem está resolvendo.'; return desenha(); } if (avisa(await B.from('chamados').update({ status: 'concluido', resolvido_em: R.iso(B.agora()), responsavel_resolveu: m.quem || 'Responsável', observacao_responsavel: m.obs.trim() || null }).eq('id', m.id))) return; const c = achaChamado(m.id), id = c && idMaq(c.maquina), q = id ? le(id) : null, solta = m.voltou && q && q.conserto; if (solta) await K.maquinaVoltou(q, m.quem || 'Responsável'); U.m = null; toast(solta ? `Resolvido. A ${q.nome} saiu da manutenção.` : 'Chamado resolvido.'); desenha(); },
    async 'mnt-fim'(b) { const q = le(b.dataset.id); if (!q.conserto) return; if (!(await K.maquinaVoltou(q, quemAtende() || 'Responsável'))) return; if (U.m && U.m.tipo === 'resolver') U.m = null; toast(`${q.nome} voltou. Ficou ${dur(B.agora() - R.ms(q.conserto.iniciado_em))} em manutenção.`); desenha(); }
  });
  /* toque de chamado novo, só na tela do responsável */
  let abertos = null;
  function toca() { const s = K.audio(); if (!s || s.state !== 'running') return; const t0 = s.currentTime; [[784, 0], [1047, 0.16], [1319, 0.32]].forEach(([f, d]) => { const o = s.createOscillator(), g = s.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t0 + d); g.gain.linearRampToValueAtTime(0.3, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + d + 0.5); o.connect(g).connect(s.destination); o.start(t0 + d); o.stop(t0 + d + 0.55); }); }
  B.ouvir(() => { if (!B.pronto) return; const a = new Set(B.tabela('chamados').filter(c => c.status === 'pendente').concat(B.maquinas().map(m => le(m.id).conserto).filter(Boolean)).map(c => c.id)), novo = abertos && [...a].some(x => !abertos.has(x)); abertos = a; if (novo && U.tela === 'responsavel' && A.som) toca(); });

  /* ---------- admin ---------- */
  const NAV = [['painel', 'Painel', 'painel'], ['d-painel', 'Dashboard', 'grafico'], ['vivo', 'Ao vivo', 'pulso'], ['planilha', 'Planilha', 'tabela'], ['historico', 'Histórico', 'historico'], ['operadores', 'Operadores', 'pessoas'], ['acessos', 'Senhas', 'cadeado'], ['turnos', 'Turnos', 'relogio'], ['ops', 'Ordens', 'ordem'], ['config', 'Ajustes', 'ajustes']], SEC = {};
  const daDash = () => /^d-|^(metas|ideal)$/.test(A.sec);
  TELAS.admin = () => (K.pc() ? K.casca() : `<section class="tela adm"><nav class="adm-nav" aria-label="Admin" data-rola="adm-nav">${logo()}${NAV.map(([k, n, i]) => { const on = A.sec === k || (k === 'd-painel' && daDash()); return `<button class="nav-i${on ? ' sel' : ''}" data-ac="adm" data-id="${k}" ${on ? 'aria-current="page"' : ''}>${ic(i)}<span>${n}</span></button>`; }).join('')}<button class="nav-i sai" data-ac="sai-vivo">${ic('volta')}<span>Sair</span></button></nav><div class="adm-corpo s-sec-${A.sec}" data-rola="adm-${A.sec}">${daDash() ? K.paginas() : ''}${SEC[A.sec]()}</div></section>`);
  /* troca de tela no tablet: as duas fileiras de botões ficam onde estavam, e o escolhido entra na vista */
  const abreTela = () => { const f = [['.adm-nav', '.nav-i.sel'], ['.pgs', '.pgs .sel']], xs = f.map(([c]) => ($(c) || {}).scrollLeft || 0); desenha(true); f.forEach(([c, s], k) => { const n = $(c), e = $(s); if (!n || !e) return; n.scrollLeft = xs[k]; const x = e.getBoundingClientRect().left - n.getBoundingClientRect().left; if (x < 40 || x + e.offsetWidth > n.clientWidth - 30) n.scrollTo({ left: n.scrollLeft + x - n.clientWidth / 2 + e.offsetWidth / 2, behavior: 'smooth' }); }); };
  AC.adm = b => { A.sec = b.dataset.id; U.filtro = null; A.busca = ''; abreTela(); };
  const tit = (t, sub, dir) => `<header class="sec-cab"><div><h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${dir || ''}</header>`;

  /* um anel por turno: quanto da meta cada um fez hoje */
  function aneis(l) { const C = 120, passo = l.length > 3 ? 70 / l.length : 23, w = l.length > 3 ? ` style="stroke-width:${(passo - 4).toFixed(1)}"` : ''; return `<svg class="aneis" viewBox="0 0 240 240" aria-hidden="true">${l.map((x, i) => { const r = 106 - i * passo, c = 2 * Math.PI * r, p = Math.min(1, (x.p || 0) / 100); return `<circle class="ane-leito" cx="${C}" cy="${C}" r="${r}"${w}/>${x.p ? `<circle class="ane-cheio t${x.id}" cx="${C}" cy="${C}" r="${r}"${w} stroke-dasharray="${(p * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${C} ${C})"/>` : ''}`; }).join('')}</svg>`; }
  const anelPct = (p, z) => { const c = 2 * Math.PI * 27; return `<span class="anel-p z-${z}"><svg viewBox="0 0 64 64" aria-hidden="true"><circle class="es-leito" cx="32" cy="32" r="27"/><circle class="es-cheio" cx="32" cy="32" r="27" stroke-dasharray="${(Math.min(1, (p || 0) / 100) * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 32 32)"/></svg><b>${pc(p)}</b></span>`; };
  SEC.painel = () => {
    const t = B.agora(), hoje = R.diaDaMaquina(t), S = sessoes(), H = S.filter(s => s.dia === hoje), TT = turnosCom(H), porT = TT.map(x => ({ id: x.id, x, l: H.filter(s => s.turno === x.id) })).map(x => Object.assign(x, { p: pct(x.l), viva: x.l.some(s => s.aberta), fe: x.l.filter(s => s.esquecido).length })), geral = pct(H);
    const mn = B.tabela('manutencoes_maquina').filter(m => R.ms(m.iniciado_em) >= R.comecoDoDia(t)).map(m => ({ m: m.maquina, d: (m.finalizado_em ? R.ms(m.finalizado_em) : t) - R.ms(m.iniciado_em) })), mnT = soma(mn, x => x.d), mnMaq = {}; for (const x of mn) mnMaq[x.m] = (mnMaq[x.m] || 0) + x.d; const pior = Object.keys(mnMaq).sort((a, b) => mnMaq[b] - mnMaq[a])[0];
    const ch = B.tabela('chamados').filter(c => R.ms(c.criado_em) >= R.comecoDoDia(t)), media = K.mediaChamados(), ab = ch.filter(c => c.status === 'pendente').length, ref = refPct(H), motivos = B.maquinas().flatMap(m => B.visao(m.id).apontamentos_hora).filter(a => a.refugo > 0 && a.motivo && R.ms(a.registrado_em) >= R.comecoDoDia(t)).map(a => a.motivo), comum = maisUsado(motivos);
    const cx = (tx, v, sub, cl) => `<div class="kpi ${cl || ''}"><span>${tx}</span><b>${v}</b><small>${sub}</small></div>`;
    return `${tit('Hoje', `${new Date(hoje).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}, até as ${hm(t)}`)}${buscando('historico_turnos', inicioDoMes())}
      <div class="p-topo"><div class="bloco p-aneis"><div class="ane-w">${aneis(porT)}<div class="ane-c"><b>${pc(geral)}</b><span>da meta</span></div></div><ul>${porT.map(x => `<li>${letra(x.id)}<span><b>${x.x.nome}</b>${x.fe ? `<em class="fe">${x.fe} sem encerrar</em>` : x.l.length ? (x.viva ? 'em andamento' : 'encerrado') : t < hoje + x.x.entra * MIN ? `começa às ${hmin(x.x.entra)}` : 'sem apontamento'}</span><strong>${pc(x.p)}</strong></li>`).join('')}</ul></div>
      <div class="kpis">${cx('Peças boas', int(soma(H, s => s.boas)), `${int(soma(H, s => s.injetadas))} injetadas`)}${cx('Refugo', ref == null ? '–' : dec(ref) + '%', `${int(soma(H, s => s.refugo))} peças${comum ? `, mais por ${esc(comum.toLowerCase())}` : ''}`, 'z-' + zRef(ref))}${cx('Em manutenção', mnT ? dur(mnT) : '0 min', mn.length ? `${plural(mn.length, 'parada', 'paradas')}, mais na ${esc(curta(pior))}` : 'nenhuma parada')}${cx('Chamados', ch.length, `${ab ? `${plural(ab, 'aberto', 'abertos')}, ` : ''}${media == null ? 'nenhum resolvido' : `resolve em ${dur(media)}`}`)}</div></div>
      <div class="bloco"><h2>Cada turno em cada injetora</h2><div class="rola"><table class="tb tb-hoje"><thead><tr><th>Injetora</th>${TT.map(x => `<th>${letra(x.id)} ${x.nome}</th>`).join('')}<th class="n">Peças boas</th><th class="n">Refugo</th><th class="n">Manutenção</th></tr></thead><tbody>${B.maquinas().map(m => { const l = H.filter(s => s.maquina === m.nome), r = refPct(l), mm = mnMaq[m.nome] || 0; return `<tr><th>${esc(m.nome)}</th>${TT.map(x => { const c = l.filter(s => s.turno === x.id), p = pct(c); return `<td>${c.length ? `<button class="tq" data-ac="cel" data-id="${esc(m.nome)}|${x.id}|${hoje}"><i class="bolinha z-${X.zona(p)}"></i><b>${pc(p)}</b><span>${int(soma(c, s => s.injetadas))} inj${c.some(s => s.esquecido) ? ', <em class="fe">sem encerrar</em>' : c.some(s => s.viva) ? ', agora' : c.some(s => s.aberta) ? `, em ${esc(c.find(s => s.aberta).fora)}` : ''}</span></button>` : '<span class="nada">–</span>'}</td>`; }).join('')}<td class="n">${int(soma(l, s => s.boas))}</td><td class="n">${r == null ? '–' : dec(r) + '%'}</td><td class="n">${mm ? dur(mm) : '–'}</td></tr>`; }).join('')}</tbody></table></div></div>
      ${mapa(S, hoje)}${refugos(S, hoje)}`;
  };
  const LETRA_TIPO = { manutencao: 'M', parada: 'P', sem_operador: 'O', outro: '?' };
  /* mapa de calor do mês: uma linha por injetora e turno, uma coluna por dia */
  function mapa(S, hoje) {
    const h = new Date(hoje), ini = new Date(h.getFullYear(), h.getMonth(), 1).getTime(), dias = []; for (let d = new Date(ini); d.getTime() <= hoje; d.setDate(d.getDate() + 1)) dias.push(d.getTime());
    const cel = {}; for (const s of S) if (s.dia >= ini) (cel[`${s.maquina}|${s.turno}|${s.dia}`] = cel[`${s.maquina}|${s.turno}|${s.dia}`] || []).push(s); const mk = K.dash.marcas();
    const maqs = B.maquinas(), dom = d => new Date(d).getDay() === 0, TM = turnosCom(S.filter(s => s.dia >= ini)), D = K.dash, mes = D.uma('mapa-mes', D.versao() + ini, () => D.calcula(ini, hoje, false)), resumo = dias.map(d => { const x = mes.dias.get(d); return { media: D.des(x), efi: d < hoje ? D.efi(x) : null, ref: D.ref(x), par: x ? [...x.t.values()].reduce((n, t) => n + (t.parou || 0), 0) : null }; });
    const linha = (tx, dica, f) => `<tr class="mp-r"><th colspan="2" data-dica="${dica}">${tx}</th>${dias.map((d, i) => (dom(d) ? '<td class="mp-dom"></td>' : `<td>${f(resumo[i])}</td>`)).join('')}</tr>`;
    return `<div class="bloco"><h2>${h.toLocaleDateString('pt-BR', { month: 'long' }).replace(/^./, c => c.toUpperCase())}, dia a dia<span class="leg"><i class="bolinha z-bom"></i>95% ou mais<i class="bolinha z-medio"></i>70 a 94%<i class="bolinha z-baixo"></i>abaixo de 70%</span></h2><div class="rola" data-rola="mapa" data-fim="1"><table class="mp"><thead><tr><th colspan="2"></th>${dias.map(d => `<th class="${dom(d) ? 'mp-dom' : d === hoje ? 'mp-hoje' : ''}">${new Date(d).getDate()}<small>${'DSTQQSS'[new Date(d).getDay()]}</small></th>`).join('')}</tr></thead>
      ${maqs.map(m => `<tbody>${TM.map((x, k) => `<tr>${k ? '' : `<th rowspan="${TM.length}">${esc(curta(m.nome))}</th>`}<th class="mp-t">${letra(x.id)}</th>${dias.map(d => { if (dom(d)) return '<td class="mp-dom"></td>'; const id = `${m.nome}|${x.id}|${d}`, l = cel[id], p = l && pct(l), n = l ? null : mk.de(m.nome, x.id, d), diz = `${curta(m.nome)}, ${x.nome}, ${dm(d)}|${l ? `${p == null ? 'sem meta para comparar' : p + '% da meta'}|${l.map(s => `${nomeCurto(s.operador)}: ${int(s.injetadas)} injetadas`).join('|')}${soma(l, s => s.mnt) ? `|${dur(soma(l, s => s.mnt))} em manutenção` : ''}` : n ? `${Ab.TIPOS[n.tipo]}${n.nota ? ': ' + n.nota : ''}` : 'sem produção'}`; return `<td><button class="cel ${l ? 'z-' + X.zona(p) : n ? 'cel-n' : 'cel-v'}" data-ac="cel" data-id="${esc(id)}" data-dica="${esc(diz)}">${l ? (p == null ? '!' : p) : n ? LETRA_TIPO[n.tipo] : ''}</button></td>`; }).join('')}</tr>`).join('')}</tbody>`).join('')}
      <tbody class="mp-res">${linha('Média de quem rodou', 'Só entram as injetoras que produziram', r => D.p0(r.media))}${linha('Eficiência do parque', 'Injetora parada conta como zero|Hoje só entra quando o dia acabar', r => D.p0(r.efi))}${linha('Refugo', 'Peças refugadas sobre peças feitas', r => (r.ref == null ? '–' : dec(r.ref) + '%'))}${linha('Sem produção', 'Injetoras paradas, somando os turnos que a fábrica trabalhou no dia', r => (r.par == null ? '–' : r.par))}</tbody></table></div></div>`;
  }
  function refugos(S, hoje) {
    const h = new Date(hoje), ini = new Date(h.getFullYear(), h.getMonth(), 1).getTime(), l = S.filter(s => s.dia >= ini), por = {}, k = A.refugo; for (const s of l) { const c = k === 'motivo' ? s.motivo : k === 'maquina' ? curta(s.maquina) : s.operador; if (!c) continue; const g = (por[c] = por[c] || { r: 0, p: 0 }); g.r += s.refugo; g.p += s.pecas; }
    const itens = Object.entries(por).map(([n, g]) => ({ n, v: k === 'motivo' ? g.r : g.p ? g.r / g.p * 100 : 0, g })).sort((a, b) => b.v - a.v).slice(0, 14), max = Math.max(0.01, ...itens.map(i => i.v));
    return `<div class="bloco"><h2>Refugo do mês<span class="seg-m">${[['motivo', 'Por motivo'], ['maquina', 'Por injetora'], ['operador', 'Por operador']].map(([a, b]) => chip('refugo-por', a, b, k === a)).join('')}</span></h2><div class="barras">${itens.map(i => `<div class="barra" data-dica="${esc(i.n)}|${int(i.g.r)} peças refugadas${k === 'motivo' ? '' : `|de ${int(i.g.p)} feitas`}"><span>${esc(i.n)}</span><i><u style="width:${(i.v / max * 100).toFixed(1)}%"></u></i><b>${k === 'motivo' ? int(i.v) : dec(i.v) + '%'}</b></div>`).join('') || '<p class="vazio">Nenhum refugo no mês.</p>'}</div><p class="dica">${k === 'motivo' ? 'Em peças. O motivo é o que o operador marcou ao encerrar o turno.' : 'Peças refugadas sobre peças feitas.'}</p></div>`;
  }
  AC['refugo-por'] = b => { A.refugo = b.dataset.id; desenha(); };
  AC.cel = b => { const [m, x, d] = b.dataset.id.split('|'), n = marcaDe(m, Number(x), Number(d)); abre('celula', { maq: m, turno: Number(x), dia: Number(d), mot: n ? n.tipo : '', segue: !!(n && n.segue), obs: (n && n.nota) || '', erro: '' }); };
  const marcaDe = (m, x, d) => B.tabela('anotacoes_calendario').find(a => a.maquina === m && a.turno_id === x && a.data === iso(d));
  const cartaoProducao = s => { const p = pctUm(s); return `<button class="dia-l" data-ac="ver-turno" data-id="${esc(s.id)}"><span class="avatar t${s.turno}">${esc(iniciais(s.operador))}</span><span class="it-tx"><b>${esc(s.operador)}</b><span>${esc(s.peca)}, OP ${esc(s.op)}${s.fim ? `, encerrou às ${hm(s.fim)}` : s.esquecido ? ', não encerrou o turno' : s.viva ? ', na injetora agora' : `, em ${esc(s.fora)}`}</span></span><span class="dia-n"><b>${int(s.injetadas)}</b>injetadas</span><span class="dia-n"><b>${int(s.refugo)}</b>refugo</span><span class="dia-n"><b>${s.mnt ? dur(s.mnt) : '–'}</b>manut.</span>${s.pau >= MIN ? `<span class="dia-n"><b>${dur(s.pau)}</b>ausente</span>` : ''}<span class="dia-n z-${X.zona(p)}"><b>${pc(p)}</b>da meta</span>${ic('seta')}</button>`; };
  JAN.celula = m => {
    const l = sessoes().filter(s => s.maquina === m.maq && s.turno === m.turno && s.dia === m.dia), tu = R.turnoPorId(m.turno), n = marcaDe(m.maq, m.turno, m.dia), futuro = m.dia > R.diaDaMaquina(B.agora()), w = n || l.length ? null : K.dash.marcas().de(m.maq, m.turno, m.dia);
    return janela(esc(m.maq), `<p class="sub">${tu.nome}, ${new Date(m.dia).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })}</p>${l.length ? `<div class="dia">${l.map(cartaoProducao).join('')}</div><button class="bt grande" data-ac="fecha">Fechar</button>`
      : `${w ? `<p class="nota">${ic('chave')}<span><b>${Ab.TIPOS[w.tipo]}</b> desde ${dm(w.dia)}, até ela voltar a produzir${w.nota ? `. ${esc(w.nota)}` : ''}</span><button class="bt" data-ac="cel" data-id="${esc(`${m.maq}|${w.turno}|${w.dia}`)}">Abrir a marcação</button></p>` : ''}${futuro ? '' : `<h3>${w ? 'Neste turno foi outro motivo?' : 'Ninguém produziu nesse turno. Por quê?'}</h3><div class="escolhas">${Object.entries(Ab.TIPOS).map(([k, tx]) => `<button class="escolha${m.mot === k ? ' sel' : ''}" data-ac="cel-tipo" data-id="${k}" aria-pressed="${m.mot === k}">${tx}</button>`).join('')}</div>
        <button class="liga${m.segue ? ' on' : ''}" data-ac="cel-segue" role="switch" aria-checked="${m.segue}"><i></i><span><b>Vale até a injetora voltar a produzir</b>Marca sozinho os próximos turnos dela, todos.</span></button><textarea id="obs" placeholder="O que aconteceu? (opcional)">${esc(m.obs)}</textarea>${erro(m)}`}<div class="par">${n ? '<button class="bt grande" data-ac="cel-tira">Tirar a marcação</button>' : '<button class="bt grande" data-ac="fecha">Cancelar</button>'}<button class="bt primario grande" data-ac="cel-nota">Salvar</button></div>`}`, { classe: 'larga' });
  };
  const chaveCel = m => ({ maquina: m.maq, turno_id: m.turno, data: iso(m.dia) });
  Object.assign(AC, {
    'cel-tipo': b => { U.m.mot = b.dataset.id; U.m.erro = ''; if (b.dataset.id !== 'manutencao') U.m.segue = false; desenha(); }, 'cel-segue': () => { U.m.segue = !U.m.segue; desenha(); },
    async 'cel-nota'() { const m = U.m; if (!m.mot) { m.erro = 'Escolha o motivo.'; return desenha(); } if (avisa(await B.from('anotacoes_calendario').upsert(Object.assign({}, chaveCel(m), { tipo: m.mot, segue: m.segue, nota: m.obs.trim() || null }), { onConflict: 'maquina,data,turno_id' }))) return; U.m = null; toast('Marcado no mapa.'); desenha(); },
    async 'cel-tira'() { const m = U.m, k = chaveCel(m); if (avisa(await B.from('anotacoes_calendario').delete().eq('maquina', k.maquina).eq('turno_id', k.turno_id).eq('data', k.data))) return; U.m = null; toast('Marcação tirada.'); desenha(); }
  });
  SEC.vivo = () => { const md = K.mediaChamados(); return `${tit('Máquinas ao vivo', md == null ? 'Toque numa injetora para ver o dia dela' : `O responsável resolve um chamado em ${dur(md)}, em média`)}${K.vivoMiolo()}`; };

  /* ---------- filtro de período, um só para planilha e histórico ---------- */
  function faixa() { const h = R.diaDaMaquina(B.agora()), f = A.f, m = new Date(h); return { hoje: [h, h], ontem: [h - DIA, h - DIA], '7': [h - 6 * DIA, h], mes: [new Date(m.getFullYear(), m.getMonth(), 1).getTime(), h], livre: [(f.de && deIso(f.de)) || 0, (f.ate && deIso(f.ate)) || h] }[f.per]; }
  const filtradas = () => { const [a, b] = faixa(), f = A.f; return sessoes().filter(s => s.dia >= a - 2 * 3600000 && s.dia <= b + 2 * 3600000 && (!f.turno || s.turno === Number(f.turno)) && (!f.maq || s.maquina === f.maq) && (!f.op || s.operador === f.op)); };
  function filtro() {
    const f = A.f; return `<div class="filtro-l"><span class="seg-m">${[['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7', '7 dias'], ['mes', 'Mês'], ['livre', 'Escolher']].map(([k, n]) => chip('f-per', k, n, f.per === k)).join('')}</span>${f.per === 'livre' ? `<label class="cp">De<input type="date" id="f-de" data-ch="f-de" value="${f.de}"></label><label class="cp">Até<input type="date" id="f-ate" data-ch="f-ate" value="${f.ate}"></label>` : ''}<span class="seg-m">${turnosCom(sessoes()).map(x => chip('f-turno', x.id, x.letra, String(f.turno) === String(x.id), 't' + x.id)).join('')}</span><select id="f-maq" data-ch="f-maq" aria-label="Injetora">${opt('', 'Todas as injetoras', f.maq)}${B.maquinas().map(m => opt(m.nome, m.nome, f.maq)).join('')}</select><select id="f-op" data-ch="f-op" aria-label="Operador">${opt('', 'Todos os operadores', f.op)}${[...new Set(B.tabela('operadores').map(o => o.nome))].sort((a, b) => a.localeCompare(b)).map(o => opt(o, o, f.op)).join('')}</select></div>`;
  }
  Object.assign(AC, { 'f-per': b => { A.f.per = b.dataset.id; if (A.f.per === 'livre' && !A.f.de) { const [, h] = faixa(); A.f.de = iso(h - 6 * DIA); A.f.ate = iso(h); } desenha(); }, 'f-turno': b => { A.f.turno = String(A.f.turno) === b.dataset.id ? '' : b.dataset.id; desenha(); } });
  for (const k of ['de', 'ate', 'maq', 'op']) ENT['f-' + k] = v => { A.f[k] = v; desenha(); };

  /* ---------- planilha: a mesma ordem de colunas da aba "Controle de produção" ---------- */
  const linhas = () => filtradas().filter(s => !s.aberta).sort((a, b) => b.fim - a.fim).map(s => ({ s, l: R.linhaPlanilha(s.h) }));
  SEC.planilha = () => {
    const L = linhas(), abertas = filtradas().filter(s => s.aberta).length, fe = filtradas().filter(s => s.esquecido), MAX = 200;
    return `${tit('Planilha', 'As linhas que o terminal grava na aba Controle de produção', `<div class="sec-bt">${B.planilha ? `<a class="bt" href="${esc(B.planilha)}" target="_blank" rel="noopener">${ic('fora')}Abrir a planilha</a>` : ''}<button class="bt" data-ac="copiar" ${L.length ? '' : 'disabled'}>${ic('copiar')}Copiar linhas</button><button class="bt primario" data-ac="baixar" ${L.length ? '' : 'disabled'}>${ic('baixar')}Baixar</button></div>`)}${filtro()}${buscando('historico_turnos', faixa()[0])}
      <p class="dica">${plural(L.length, 'linha', 'linhas')}${abertas ? `. ${plural(abertas, 'turno aberto entra', 'turnos abertos entram')} quando o operador encerrar` : ''}.${L.length > MAX ? ` Mostrando as ${MAX} mais novas; copiar e baixar levam todas.` : ''}</p>${fe.length ? `<p class="nota atencao">${ic('alerta')}<span>Já passou do horário e não encerrou: ${fe.map(s => `<b>${esc(s.operador)}</b>, ${esc(curta(s.maquina))}`).join('; ')}. Sem encerrar, a linha não entra.</span><button class="bt" data-ac="modo-resp">Resolver</button></p>` : ''}
      ${K.mexidas()}${L.length ? `<div class="rola pl" data-rola="pl"><table class="tb plan"><thead><tr>${R.COLUNAS.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${L.slice(0, MAX).map(({ s, l }) => `<tr class="t${s.turno}">${l.map((v, i) => (i ? `<td${typeof v === 'number' || i > 28 ? ` class="n${i > 28 && v !== '' ? ` pc-z z-${i === 29 ? X.zona(pctUm(s)) : zRef(s.pecas ? s.refugo / s.pecas * 100 : null)}` : ''}"` : ''}>${v === '' ? '<span class="nada">–</span>' : esc(v)}</td>` : `<th>${letra(s.turno)}<span>${esc(v)}</span></th>`)).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum turno encerrado nesse período. A linha entra quando o operador encerra o turno.</p>'}`;
  };
  const csv = sep => [R.COLUNAS].concat(linhas().reverse().map(x => x.l)).map(l => l.map(v => { const t = String(v == null ? '' : v); return sep === '\t' ? t.replace(/[\t\n]/g, ' ') : /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(sep)).join('\r\n');
  Object.assign(AC, {
    async copiar() { const n = linhas().length, tx = csv('\t').split('\r\n').slice(1).join('\n'); try { await navigator.clipboard.writeText(tx); toast(`${plural(n, 'linha copiada', 'linhas copiadas')}. É só colar na planilha.`); } catch (e) { toast('O navegador não deixou copiar. Use Baixar.'); } },
    async baixar() { const nome = `producao-vitalbor-${iso(faixa()[0] || B.agora())}-a-${iso(faixa()[1])}.csv`, data = '\ufeff' + csv(';'); try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv' })); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Arquivo pronto. Abre no Excel e no Google Planilhas.'); } catch (e) { toast('O arquivo não foi baixado. Tente Copiar linhas.'); } }
  });

  /* ---------- histórico por operador ---------- */
  SEC.historico = () => {
    const L = filtradas().sort((a, b) => (b.fim || Infinity) - (a.fim || Infinity) || b.dia - a.dia), cx = (tx, v, s) => `<div class="kpi"><span>${tx}</span><b>${v}</b><small>${s}</small></div>`, prev = soma(L, s => s.esperado * s.cavidades), r = refPct(L);
    return `${tit('Histórico', 'O que cada pessoa fez, sem misturar os turnos')}${filtro()}${buscando('historico_turnos', faixa()[0])}<div class="kpis quatro">${cx('Desempenho', pc(pct(L)), 'da meta')}${cx('Peças boas', int(soma(L, s => s.boas)), `de ${int(prev)} previstas`)}${cx('Refugo', r == null ? '–' : dec(r) + '%', `${int(soma(L, s => s.refugo))} peças`)}${cx('Em manutenção', dur(soma(L, s => s.mnt)).replace(/^1 min$/, soma(L, s => s.mnt) ? '1 min' : '0 min'), `em ${R.horas(soma(L, s => s.maq))} h de máquina`)}</div>
      ${turnosCom(L).map(x => { const l = L.filter(s => s.turno === x.id); if (!l.length) return ''; const p = pct(l), q = refPct(l), nomes = [...new Set(l.map(s => s.operador))].map(n => ({ n, l: l.filter(s => s.operador === n) })).map(o => Object.assign(o, { p: pct(o.l) })).sort((a, b) => (b.p || 0) - (a.p || 0)); return `<div class="bloco"><header class="h-cab">${letra(x.id)}<div><h2>${x.nome}</h2><span>${x.fora ? 'turno excluído' : x.horario}</span></div>${anelPct(p, X.zona(p))}</header><div class="h-nomes">${nomes.map(o => `<button class="h-n" data-ac="f-nome" data-id="${esc(o.n)}"><span class="avatar t${x.id}">${esc(iniciais(o.n))}</span><span class="it-tx"><b>${esc(o.n)}</b><span>${plural(o.l.length, 'turno', 'turnos')}, ${int(soma(o.l, s => s.boas))} boas, ${dec(refPct(o.l) || 0)}% refugo</span></span><strong class="z-${X.zona(o.p)}"><i class="bolinha z-${X.zona(o.p)}"></i>${pc(o.p)}</strong></button>`).join('')}</div>
        <details data-det="h${x.id}" ${A['h' + x.id] ? 'open' : ''}><summary>${l.length === 1 ? 'Ver o turno' : `Ver os ${l.length} turnos`}</summary>${A['h' + x.id] ? `<div class="rola"><table class="tb"><thead><tr><th>Dia</th><th>Operador</th><th>Injetora</th><th>Peça</th><th class="n">Injetadas</th><th class="n">Boas</th><th class="n">Refugo</th><th class="n">Manutenção</th><th class="n">Na máquina</th><th class="n">Da meta</th></tr></thead><tbody>${l.slice(0, 150).map(s => `<tr class="cl" data-ac="ver-turno" data-id="${esc(s.id)}"><td>${dm(s.dia)}</td><td>${esc(s.operador)}${s.aberta ? ' <em class="tag viva">aberto</em>' : ''}</td><td>${esc(curta(s.maquina))}</td><td>${esc(s.peca)}</td><td class="n">${int(s.injetadas)}</td><td class="n">${int(s.boas)}</td><td class="n">${int(s.refugo)}</td><td class="n">${s.mnt ? dur(s.mnt) : '–'}</td><td class="n">${R.horas(s.maq)}</td><td class="n"><i class="bolinha z-${X.zona(pctUm(s))}"></i> ${pc(pctUm(s))}</td></tr>`).join('')}</tbody></table></div>` : ''}</details></div>`; }).join('') || '<p class="vazio">Ninguém produziu nesse período com esses filtros.</p>'}`;
  };
  document.addEventListener('toggle', ev => { const k = ev.target.dataset && ev.target.dataset.det; if (k && !!A[k] !== ev.target.open) { A[k] = ev.target.open; desenha(); } }, true);
  AC['f-nome'] = b => { A.f.op = A.f.op === b.dataset.id ? '' : b.dataset.id; desenha(); };
  AC['ver-turno'] = b => abre('turno', { id: b.dataset.id });
  /* quem lançou depois, quando e por qual aparelho */
  const lancadoPor = l => `<p class="nota">${ic('lapis')}<span><b>Lançada depois</b>, em ${dm(l.t)} às ${hm(l.t)}, ${l.quem === 'admin' ? 'pelo Admin' : 'por um operador'}${l.por ? `, no ${esc(l.por)}` : ''}.</span></p>`;
  JAN.turno = m => {
    const s = sessoes().find(x => x.id === m.id); if (!s) return janela('Turno', m.busca && B.precisa('historico_turnos', m.busca) === 'carregando' ? `<p class="busca-h">${ic('novo')}Buscando na planilha…</p>` : '<p class="sub">Este turno não existe mais.</p><button class="bt grande" data-ac="fecha">Fechar</button>'); const ap = B.tabela('apontamentos_hora').filter(a => a.sessao_id === s.id), viva = !s.h && B.maquinas().flatMap(x => B.visao(x.id).producoes_ativas).find(x => x.id === s.id), daMaq = tb => B.tabela(tb).filter(x => x.maquina === s.maquina), mq = idMaq(s.maquina), qt = mq ? le(mq) : { id: '', t: B.agora(), e: R.vazio(s.maquina) }, q = Object.assign({}, qt, { e: Object.assign({}, qt.e, { apontamentos_hora: ap, historico_turnos: daMaq('historico_turnos'), historico_caixas: daMaq('historico_caixas'), paradas_maquina: daMaq('paradas_maquina'), manutencoes_maquina: daMaq('manutencoes_maquina'), chamados: daMaq('chamados'), parametros: daMaq('parametros') }) }), so = viva ? K.producaoDe(viva) : { id: s.id, turno: s.turno, operador: s.operador, situacao: 'encerrada', trechos: (s.h && s.h.trechos) || [] }, cxs = B.tabela('historico_caixas').filter(c => c.sessao_id === s.id), de = s.h && s.h.trechos && s.h.trechos.length ? s.h.trechos[0][0] : viva ? viva.trechos[0].i : s.dia, mt = B.tabela('manutencoes_maquina').filter(x => x.maquina === s.maquina && x.operador === s.operador && R.ms(x.iniciado_em) >= de && R.ms(x.iniciado_em) <= (s.fim || B.agora())), p = pctUm(s), det = s.h && !ap.length ? B.detalhe(s.id) : 'pronto';
    return janela(esc(s.operador), `<p class="sub">${esc(R.turnoPorId(s.turno).nome)}, ${esc(s.maquina)}, ${esc(s.peca)}, OP ${esc(s.op)}, ${dm(s.dia)}</p>${s.h && s.h.lancado ? lancadoPor(s.h.lancado) : ''}${s.extra ? `<p class="nota">${ic('relogio')}<span><b>Hora extra</b>${s.h.hora_extra_detalhe ? `: ${esc(s.h.hora_extra_detalhe)}` : ''}.</span></p>` : ''}<div class="kpis quatro">${[['Da meta', pc(p)], ['Injetadas', int(s.injetadas)], ['Peças boas', int(s.boas)], ['Refugo', int(s.refugo)], ['Na máquina', R.horas(s.maq)], ['Manutenção', s.mnt ? dur(s.mnt) : '–'], ['Ausente', s.pau >= MIN ? dur(s.pau) : '–'], ['Meta/h', int(s.meta)]].map(([a, v]) => `<div class="kpi mini"><span>${a}</span><b>${v}</b></div>`).join('')}</div>${det === 'carregando' ? `<p class="busca-h">${ic('novo')}Buscando o hora a hora na planilha…</p>` : det === 'erro' ? `<p class="busca-h ruim">${ic('nuvem')}Não consegui buscar o hora a hora agora.</p>` : ''}
      ${ap.length || (viva && viva.situacao === 'rodando') ? `<h3>Hora a hora</h3>${K.quadradinhos(q, m, so)}` : ''}${mt.length ? `<h3>Manutenção</h3>${mt.map(x => `<p class="nota">${ic('chave')}<span><b>${esc(x.motivo)}</b>, das ${hm(R.ms(x.iniciado_em))} às ${x.finalizado_em ? hm(R.ms(x.finalizado_em)) : 'agora'}</span></p>`).join('')}` : ''}${s.pausas.length ? `<h3>Operador ausente</h3>${s.pausas.map(([n, d, q]) => `<p class="nota">${ic('ausente')}<span><b>${esc(n)}</b>, ${dur(d)}${q > 1 ? ` em ${q} vezes` : ''}</span></p>`).join('')}` : ''}${cxs.length ? `<h3>${plural(cxs.length, 'caixa fechada', 'caixas fechadas')}</h3><div class="cxs">${cxs.map(c => `<button class="cx-b" data-ac="ver-caixa" data-id="${esc(c.id)}">Nº ${esc(c.caixa_num)}<span>${int(c.qtd_pecas - c.refugo)} peças, ${hm(R.ms(c.fechado_em))}</span></button>`).join('')}</div>` : ''}${s.h ? `<details class="linha"><summary>Ver a linha que vai para a planilha</summary><dl>${R.COLUNAS.map((c, i) => { const v = R.linhaPlanilha(s.h)[i]; return `<div><dt>${esc(c)}</dt><dd>${v === '' ? '–' : esc(v)}</dd></div>`; }).join('')}</dl></details>` : ''}<div class="par"><button class="bt grande" data-ac="corrige" data-id="${esc(s.id)}">${ic('lapis')}Corrigir</button><button class="bt grande" data-ac="fecha">Fechar</button></div>`, { classe: 'larga alta' });
  };
  AC['ver-caixa'] = b => { const c = B.tabela('historico_caixas').find(x => x.id === b.dataset.id); if (c) abre('etiqueta', { cx: c.id, d: K.daCaixa(c) }); };

  /* ---------- operadores e encarregados ----------
     Com o RH ligado, a lista é a dele: quem é operador de injetora ou encarregado já entra marcado, os outros ficam embaixo, desmarcados.
     Sem o RH, é o que estiver na aba Equipe da planilha. */
  const rhHora = () => { const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d:\d\d)/.exec(B.rhEm()); if (!m) return ''; const t = new Date(+m[1], m[2] - 1, +m[3], +m[4].slice(0, 2), +m[4].slice(3)).getTime(); return { t, tx: R.meiaNoite(t) === R.meiaNoite(B.agora()) ? `hoje às ${m[4]}` : `${m[3]}/${m[2]} às ${m[4]}` }; };
  SEC.operadores = () => {
    const S = sessoes().filter(s => s.dia >= inicioDoMes()), f = Ab.semAcento(A.busca), onde = o => { for (const m of B.maquinas()) { const s = B.visao(m.id).producoes_ativas.find(x => x.operador_id === o.id); if (s) return s.situacao === 'rodando' ? `<em class="tag viva">${esc(m.nome)}</em>` : `<em class="tag pausa">Em ${esc(nomeRef(s))}</em>`; } return ''; };
    const rh = B.tabela('rh'), porId = new Map(rh.map(p => [p.id, p])), acha = o => !f || Ab.semAcento(o.nome).includes(f) || String(o.matricula || '').includes(f) || Ab.semAcento(o.cargo || '').includes(f), h = rh.length && rhHora(), velha = h && B.agora() - h.t > 3 * 3600000;
    const marca = (on, id, nome, ac) => `<button class="mk${on ? ' on' : ''}" data-ac="${ac || 'rh-marca'}" data-id="${esc(id)}" role="checkbox" aria-checked="${on}" aria-label="${esc(nome)} entra no terminal">${on ? ic('certo') : ''}</button>`;
    const gente = (o, tb) => { const r = porId.get(o.id), p = tb === 'operadores' ? pct(S.filter(s => Ab.chaveDe(s.operador) === o.id)) : null, mat = `Matrícula ${esc(o.matricula || '–')}`, sub = tb === 'responsaveis' ? `Encarregado${r && r.funcao_rh !== 'responsaveis' ? `, no RH é ${esc(r.cargo || 'sem cargo')}` : ''}` : onde(o) || (r && r.funcao_rh !== 'operadores' ? `No RH é ${esc(r.cargo || 'sem cargo')}` : mat);
      return `<div class="pes-l">${rh.length ? marca(true, o.id, o.nome, r ? 'rh-marca' : 'pes-tira') : ''}<button class="pes" data-ac="${r ? 'rh-edita' : 'pes-edita'}" data-tb="${tb}" data-id="${esc(o.id)}">${rh.length ? '' : `<span class="avatar ${tb === 'responsaveis' ? 'en' : 't' + o.turno_id}">${esc(iniciais(o.nome))}</span>`}<span class="it-tx"><b>${esc(o.nome)}</b><span class="it-est">${sub}${rh.length && !r ? '<em class="tag">fora do RH</em>' : ''}</span></span>${tb === 'operadores' ? `<strong><i class="bolinha z-${X.zona(p)}"></i>${pc(p)}</strong>` : ''}${ic('lapis')}</button></div>`; };
    const fora = rh.filter(p => !p.entra && acha(p)).sort((a, b) => !!b.funcao_rh - !!a.funcao_rh || a.nome.localeCompare(b.nome)), dentro = rh.filter(p => p.entra).length;
    const linhaFora = p => `<div class="pes-l">${marca(false, p.id, p.nome)}<button class="pes" data-ac="rh-marca" data-id="${esc(p.id)}"><span class="it-tx"><b>${esc(p.nome)}</b><span class="it-est">${esc([p.cargo || 'Sem cargo', p.setor, p.turno_rh].filter(Boolean).join(', '))}${p.funcao_rh && !p.turno_id ? '<em class="tag falta">falta o turno</em>' : ''}</span></span></button></div>`;
    const topo = !rh.length ? `<div class="bloco rh-liga"><span class="rh-ic">${ic('elo', 'g')}</span><div><h2>Puxar do RH, direto do banco</h2><p>Quem você cadastrar no RH aparece aqui sozinho, já no turno certo. Quem sai de lá, sai daqui.</p></div><button class="bt primario" data-ac="rh-liga">Ligar com o RH</button></div>`
      : `<p class="nota${velha ? ' atencao' : ''}">${ic(velha ? 'alerta' : 'elo')}<span><b>${plural(rh.length, 'pessoa', 'pessoas')} no RH, ${dentro} no terminal.</b> ${velha ? `A última lista chegou ${h.tx}. O RH deveria mandar a cada 30 minutos.` : `Lista de ${h.tx}. Muda sozinha quando o RH muda.`}</span><button class="bt" data-ac="rh-liga">Ligação</button></p>`;
    return `${tit('Operadores e encarregados', rh.length ? 'Marcado entra no terminal, desmarcado não entra' : 'Com o turno, a carga horária e o desempenho do mês', `<button class="bt${rh.length ? '' : ' primario'}" data-ac="pes-nova">${ic('mais')}${rh.length ? 'Alguém fora do RH' : 'Nova pessoa'}</button>`)}${topo}${pelaMetade(x => (rh.length ? B.tabela('fora_rh').some(n => x === `${n}, sem turno`) : !/^(Ordem |Turno na aba)/.test(x)))}${buscando('historico_turnos', inicioDoMes())}<label class="busca">${ic('lupa')}<input id="b-op" type="search" placeholder="${rh.length ? 'Nome, matrícula ou cargo' : 'Nome ou matrícula'}" autocomplete="off" data-in="busca" value="${esc(A.busca)}"></label>
      <div class="tres-t">${R.TURNOS.map(x => { const l = tb => B.tabela(tb).filter(o => o.turno_id === x.id && acha(Object.assign({ cargo: (porId.get(o.id) || {}).cargo }, o))).sort((a, b) => a.nome.localeCompare(b.nome)), en = l('responsaveis'), ops = l('operadores'); return `<div class="bloco"><header class="h-cab">${letra(x.id)}<div><h2>${x.nome}</h2><span>${x.horario}, ${x.carga} por semana</span></div></header>${en.map(o => gente(o, 'responsaveis')).join('')}${rh.length && !en.length && !f ? `<p class="dica">Sem encarregado neste turno. Marque alguém e escolha Encarregado.</p>` : ''}${ops.map(o => gente(o, 'operadores')).join('') || (en.length ? '' : `<p class="vazio">${f ? 'Ninguém com esse nome.' : 'Ninguém neste turno ainda.'}</p>`)}</div>`; }).join('')}</div>
      ${rh.length ? `<div class="bloco"><h2>Não entram no terminal<span class="leg">${plural(fora.length, 'pessoa', 'pessoas')}</span></h2><div class="fora-l">${fora.map(linhaFora).join('') || `<p class="vazio">${f ? 'Ninguém com esse nome.' : 'Todo mundo do RH está marcado.'}</p>`}</div></div>` : ''}`;
  };
  /* ligar no banco do RH: o comando sai pronto, com o endereço e a chave desta planilha */
  JAN.rh = m => {
    const rh = B.tabela('rh'), h = rh.length && rhHora(), chegou = rh.length && B.rhEm() !== m.antes;
    if (m.erro) return janela('Ligar com o RH', `<p class="erro" role="alert">${esc(m.erro)}</p><button class="bt grande" data-ac="fecha">Fechar</button>`);
    return janela('Ligar com o RH', `${chegou ? `<p class="nota certo">${ic('certo')}<span><b>Ligado. Chegaram ${plural(rh.length, 'pessoa', 'pessoas')}.</b> Daqui para a frente é automático.</span></p>` : rh.length ? `<p class="nota">${ic('elo')}<span>Já está ligado, com a lista de ${h.tx}. Só repita se trocou o endereço da planilha.</span></p>` : '<p class="sub">Faz uma vez só, no computador.</p>'}
      <ol class="passos"><li><span>Copie o comando. Ele leva a chave desta planilha, então não mande para ninguém.</span><button class="bt${m.copiou ? '' : ' primario'}" data-ac="rh-copia" ${m.sql ? '' : 'disabled'}>${ic(m.copiou ? 'certo' : 'copiar')}${m.sql ? (m.copiou ? 'Copiado' : 'Copiar comando') : 'Preparando…'}</button></li>
      <li><span>Abra o Supabase com a conta dona do RH, cole no SQL Editor e clique em <b>Run</b>.</span>${m.onde ? `<a class="bt${m.copiou && !chegou ? ' primario' : ''}" href="${esc(m.onde)}" target="_blank" rel="noopener">${ic('fora')}Abrir o SQL Editor</a>` : ''}</li>
      <li><span>${chegou ? 'A lista chegou.' : 'Volte aqui. A lista chega em alguns segundos.'}</span>${chegou ? '' : `<em class="espera-rh">${ic('novo')}Esperando a lista</em>`}</li></ol><p class="dica">Vão só nome, matrícula, cargo, setor e turno de quem está ativo na Vitalbor. Nada no RH é alterado.</p><button class="bt${chegou ? ' primario' : ''} grande" data-ac="fecha">${chegou ? 'Ver a lista' : 'Fechar'}</button>`, { classe: 'larga' });
  };
  /* função de quem está no RH. O turno só se escolhe quando o RH não diz qual é */
  JAN.rhpessoa = m => {
    const p = B.tabela('rh').find(x => x.id === m.id); if (!p) return janela('Pessoa', '<p class="sub">Esta pessoa saiu da lista do RH.</p><button class="bt grande" data-ac="fecha">Fechar</button>');
    return janela(esc(p.nome), `<p class="sub">No RH: ${esc([p.cargo || 'sem cargo', p.setor, p.turno_rh || 'sem turno'].filter(Boolean).join(', '))}${p.matricula ? `. Matrícula ${esc(p.matricula)}` : ''}.</p><h3>No terminal entra como</h3><div class="escolhas">${[['operadores', 'Operador', 'aponta na injetora'], ['responsaveis', 'Encarregado', 'atende os chamados']].map(([k, a, b]) => `<button class="escolha${m.tb === k ? ' sel' : ''}" data-ac="rh-funcao" data-id="${k}">${a}<span>${b}</span></button>`).join('')}</div>${p.turno_fixo ? `<p class="nota">${letra(p.turno_id)}<span>O turno vem do RH. Se mudar lá, muda aqui.</span></p>` : `<h3>Turno</h3><div class="escolhas">${R.TURNOS.map(x => `<button class="escolha${m.turno_id === x.id ? ' sel' : ''}" data-ac="rh-turno" data-id="${x.id}">${x.nome}<span>${x.horario}</span></button>`).join('')}</div>`}${erro(m)}<div class="par">${p.entra ? '<button class="bt grande" data-ac="rh-tira">Não entra</button>' : '<button class="bt grande" data-ac="fecha">Cancelar</button>'}<button class="bt primario grande" data-ac="rh-ok">${p.entra ? 'Salvar' : 'Entra no terminal'}</button></div>`);
  };
  const doRh = id => B.tabela('rh').find(x => x.id === id), ocupada = p => { const q = trabalhando(p.id); if (q) toast(`${primeiro(p.nome)} está com produção aberta na ${q.nome}. Encerre antes.`, 4500); return !!q; };
  /* a escolha só é gravada quando é diferente do que o RH já diz; voltar atrás apaga a escolha */
  async function escolhe(p, entra, tb, turno) {
    const igual = entra === p.padrao && (!entra || tb === p.funcao_rh), mk = p.marca && B.tabela('marcas').find(x => x.id === p.marca), r = igual ? (mk ? await B.from('marcas').delete().eq('id', mk.id) : { error: null }) : null; if (r) return r;
    const v = { nome: p.nome, matricula: p.matricula, do_rh: entra ? 'sim' : 'nao', funcao: entra && tb !== p.funcao_rh ? (tb === 'responsaveis' ? 'Encarregado' : 'Operador') : '', turno_id: entra && !p.turno_fixo ? turno : null }; return mk ? B.from('marcas').update(v).eq('id', mk.id) : B.from('marcas').insert(v);
  }
  Object.assign(AC, {
    async 'rh-liga'() { const m = { sql: '', onde: '', copiou: false, antes: B.rhEm(), erro: '' }; abre('rh', m); const eu = U.m, r = await B.comandoRh(); if (U.m !== eu) return; if (r.erro) eu.erro = r.erro; else { eu.sql = r.sql; eu.onde = r.onde; } desenha(); },
    async 'rh-copia'() { const m = U.m; try { await navigator.clipboard.writeText(m.sql); m.copiou = true; desenha(); toast('Comando copiado. Agora cole no SQL Editor do RH.'); } catch (e) { toast('O navegador não deixou copiar. Tente no computador, pelo Chrome.', 4500); } },
    async 'rh-marca'(b) { const p = doRh(b.dataset.id); if (!p) return; if (p.entra) { if (ocupada(p)) return; if (avisa(await escolhe(p, false))) return; toast(`${primeiro(p.nome)} não entra mais no terminal.`); return desenha(); } if (p.padrao) { if (avisa(await escolhe(p, true, p.funcao_rh))) return; toast(`${primeiro(p.nome)} entra no ${R.turnoPorId(p.turno_id).nome}.`); return desenha(); } AC['rh-edita'](b); },
    'rh-edita': b => { const p = doRh(b.dataset.id); if (p) abre('rhpessoa', { id: p.id, tb: p.tb, turno_id: p.turno_id, erro: '' }); }, 'rh-funcao': b => { U.m.tb = b.dataset.id; desenha(); }, 'rh-turno': b => { U.m.turno_id = Number(b.dataset.id); U.m.erro = ''; desenha(); },
    async 'rh-ok'() { const m = U.m, p = doRh(m.id); if (!m.turno_id) { m.erro = 'Escolha o turno.'; return desenha(); } if (p.entra && m.tb !== p.tb && ocupada(p)) return; const r = await escolhe(p, true, m.tb, m.turno_id); if (r.error) { m.erro = r.error.message; return desenha(); } U.m = null; toast(`${primeiro(p.nome)} entra como ${m.tb === 'responsaveis' ? 'encarregado' : 'operador'} no ${R.turnoPorId(m.turno_id).nome}.`); desenha(); },
    async 'rh-tira'() { const p = doRh(U.m.id); if (ocupada(p)) return; if (avisa(await escolhe(p, false))) return; U.m = null; toast(`${primeiro(p.nome)} não entra mais no terminal.`); desenha(); },
    'pes-tira': b => { const o = B.tabela('operadores').concat(B.tabela('responsaveis')).find(x => x.id === b.dataset.id); if (!o) return; const tb = B.tabela('operadores').includes(o) ? 'operadores' : 'responsaveis'; U.m = { tipo: 'pessoa', id: o.id, nome: o.nome, tb, erro: '', v: { nome: o.nome, matricula: o.matricula || '', turno_id: o.turno_id, tb } }; AC['pes-apaga'](); }
  });
  JAN.pessoa = m => { const v = m.v; return janela(m.id ? esc(m.nome) : 'Nova pessoa', `<div class="form uma"><label class="cp"><span>Nome, como aparece para escolher</span><input id="pes-nome" type="text" autocomplete="off" maxlength="60" data-in="pes" data-k="nome" value="${esc(v.nome)}"></label><label class="cp"><span>Matrícula (opcional)</span><input id="pes-mat" type="text" inputmode="numeric" autocomplete="off" maxlength="15" data-in="pes" data-k="matricula" value="${esc(v.matricula)}"></label></div><h3>Turno</h3><div class="escolhas">${R.TURNOS.map(x => `<button class="escolha${v.turno_id === x.id ? ' sel' : ''}" data-ac="pes-turno" data-id="${x.id}">${x.nome}<span>${x.horario}</span></button>`).join('')}</div><h3>Função</h3><div class="escolhas">${[['operadores', 'Operador', 'aponta na injetora'], ['responsaveis', 'Encarregado', 'atende os chamados']].map(([k, a, b]) => `<button class="escolha${v.tb === k ? ' sel' : ''}" data-ac="pes-funcao" data-id="${k}">${a}<span>${b}</span></button>`).join('')}</div>${erro(m)}<div class="par">${m.id ? '<button class="bt grande" data-ac="pes-apaga">Tirar da lista</button>' : '<button class="bt grande" data-ac="fecha">Cancelar</button>'}<button class="bt primario grande" data-ac="pes-ok">Salvar</button></div>`); };
  ENT.pes = (v, el) => { if (U.m && U.m.v) U.m.v[el.dataset.k] = v; };
  const trabalhando = id => B.maquinas().find(m => B.visao(m.id).producoes_ativas.some(s => s.operador_id === id));
  Object.assign(AC, {
    'pes-nova': () => abre('pessoa', { id: null, erro: '', v: { nome: '', matricula: '', turno_id: null, tb: 'operadores' } }), 'pes-edita': b => { const o = B.tabela(b.dataset.tb).find(x => x.id === b.dataset.id); if (o) abre('pessoa', { id: o.id, nome: o.nome, tb: b.dataset.tb, erro: '', v: { nome: o.nome, matricula: o.matricula || '', turno_id: o.turno_id, tb: b.dataset.tb } }); },
    'pes-turno': b => { U.m.v.turno_id = Number(b.dataset.id); U.m.erro = ''; desenha(); }, 'pes-funcao': b => { U.m.v.tb = b.dataset.id; desenha(); },
    async 'pes-ok'() {
      const m = U.m, v = m.v, nome = v.nome.trim().replace(/\s+/g, ' '), id = Ab.chaveDe(nome), todos = B.tabela('operadores').concat(B.tabela('responsaveis')); m.erro = nome.length < 3 ? 'Escreva o nome.' : !v.turno_id ? 'Escolha o turno.' : todos.some(o => o.id === id && o.id !== m.id) ? 'Já existe alguém com esse nome. Coloque o sobrenome.' : ''; if (!m.erro && m.id && id !== m.id && trabalhando(m.id)) m.erro = `${m.nome} está com produção aberta. Encerre antes de mudar o nome.`; if (m.erro) return desenha();
      const d = { nome, matricula: v.matricula.trim(), turno_id: v.turno_id }, r = m.id ? await B.from(m.tb).trocaPara(v.tb).update(d).eq('id', m.id) : await B.from(v.tb).insert(d); if (r.error) { m.erro = r.error.message; return desenha(); } U.m = null; toast(m.id ? 'Salvo.' : `${primeiro(nome)} já aparece na escolha do turno.`); desenha();
    },
    'pes-apaga'() { const m = U.m, q = trabalhando(m.id); if (q) { m.erro = `${m.nome} está com produção aberta na ${q.nome}. Encerre antes.`; return desenha(); } pergunta(`Tirar ${m.nome}?`, 'Some da escolha de operador. O que já produziu continua no histórico e na planilha.', 'Tirar', async () => { if (avisa(await B.from(m.tb).delete().eq('id', m.id))) return; toast('Tirado da lista.'); }); }
  });
  ENT.busca = v => { A.busca = v; desenha(); };
  /* ---------- turnos ----------
     O que muda aqui chega em todos os aparelhos junto com os cadastros: aviso da refeição e do café, hora extra, passagem da máquina e data da linha.
     O que já foi apontado não muda. */
  const faixaT = (x0, x1) => (a, b, cl, dica) => `<i class="${cl}" style="left:${((a - x0) / (x1 - x0) * 100).toFixed(2)}%;width:${((b - a) / (x1 - x0) * 100).toFixed(2)}%" data-dica="${esc(dica)}|${hmin(a)} às ${hmin(b)}"></i>`;
  const barraT = (x, f) => f(x.entra, x.sai, 'tl-b t' + x.id, x.nome) + x.pausas.map(p => f(p.de, p.ate, p.fica ? 'tl-c' : 'tl-a', p.nome)).join('');
  SEC.turnos = () => {
    const L = R.TURNOS, X0 = Math.min(...L.map(x => x.entra)), X1 = Math.max(...L.map(x => x.sai)) + 4, f = faixaT(X0, X1), troca = R.naMaquina(L), hs = []; for (let h = Math.ceil(X0 / 60); h * 60 <= X1; h += 2) hs.push(h);
    const maquina = x => soma(troca.filter(q => q[0] === x.id), ([, a, b]) => b - a - soma(x.cafes, p => Math.max(0, Math.min(b, p.ate) - Math.max(a, p.de)))), gente = (tb, id) => B.tabela(tb).filter(o => o.turno_id === id).length;
    return `${tit('Turnos', 'O que você mudar aqui vale para todos os aparelhos', `<button class="bt primario" data-ac="te-novo" ${L.length < R.LETRAS.length ? '' : 'disabled'}>${ic('mais')}Novo turno</button>`)}${pelaMetade(x => /^Turno na aba/.test(x))}
      <div class="bloco tl"><div class="tl-h">${hs.map(h => `<span style="left:${((h * 60 - X0) / (X1 - X0) * 100).toFixed(2)}%">${h % 24}h</span>`).join('')}</div>${L.map(x => `<div class="tl-l" data-ac="te-abre" data-id="${x.id}"><b>${letra(x.id)}${x.nome}</b><div>${barraT(x, f)}</div></div>`).join('')}<div class="tl-l tl-m"><b>Na injetora</b><div>${troca.map(([i, a, b]) => f(a, b, 'tl-b t' + i, `${R.turnoPorId(i).nome} na máquina`)).join('')}</div></div><p class="leg"><span><i class="am tl-a"></i>sai da injetora</span><span><i class="am tl-c"></i>fica na injetora</span></p>${L.length > 1 ? '<p class="dica">Na injetora é quem fica com a máquina se todos usarem a mesma: um cobre a refeição do outro, e quem chega assume de quem está para sair.</p>' : ''}</div>
      <div class="tres-t">${L.map(x => { const n = gente('operadores', x.id), e = gente('responsaveis', x.id); return `<article class="bloco tn"><header class="h-cab">${letra(x.id)}<div><h2>${x.nome}</h2><b class="tn-h">${x.horario}</b></div></header><ul class="tn-p">${x.pausas.map(p => `<li><i class="am ${p.fica ? 'tl-c' : 'tl-a'}"></i><b>${esc(p.nome)}</b><span>${hmin(p.de)} às ${hmin(p.ate)}</span></li>`).join('') || '<li class="vazio">Sem pausa</li>'}</ul><dl class="tn-f"><div><dt>Trabalho por dia</dt><dd>${R.hNoMeio(R.trabalho(x))}</dd></div><div><dt>Por semana</dt><dd>${x.carga}</dd></div>${maquina(x) > 0 ? `<div><dt>Com a injetora, por dia</dt><dd>${R.hNoMeio(maquina(x))}</dd></div>` : ''}<div><dt>Pessoas</dt><dd>${plural(n, 'operador', 'operadores')}${e ? ` e ${plural(e, 'encarregado', 'encarregados')}` : ''}</dd></div></dl><button class="bt" data-ac="te-abre" data-id="${x.id}">${ic('lapis')}Alterar</button></article>`; }).join('')}</div>`;
  };
  /* os campos de hora não podem ser refeitos enquanto a pessoa digita: a janela é desenhada com 'ini' e só acompanha 'v' quando entra ou sai uma pausa.
     O resumo e o erro mudam a cada tecla, num pedaço separado */
  const copiaT = v => Object.assign({}, v, { pausas: v.pausas.map(p => Object.assign({}, p)) }), limpaT = x => String(x || '').replace(/[;<>"]/g, ' ').replace(/\s+/g, ' ').trim();
  /* hora só com números, sempre em 24 horas: 0730, 730 e 7:30 viram 07:30. O campo pronto do navegador mostra AM e PM quando o aparelho está em inglês */
  const leHora = v => { const r = /^(\d{1,2})\D?(\d{2})$/.exec(String(v).trim()); return r && Number(r[1]) < 24 && Number(r[2]) < 60 ? Number(r[1]) * 60 + Number(r[2]) : null; };
  function mascara(el) { const c = el.value; if (el.selectionStart !== c.length) return; let d = c.replace(/\D/g, ''); const uma = /^\d\D/.test(c) || Number(d.slice(0, 2)) > 23; if (uma) d = '0' + d; d = d.slice(0, 4); const n = d.length > 2 || uma ? `${d.slice(0, 2)}:${d.slice(2)}` : d; if (n !== c) el.value = n; }
  const horaT = (id, rot, v, k, i) => `<label class="cp"><span>${rot}</span><input type="text" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="00:00" class="te-hr" id="${id}" data-in="te" data-ch="te-h" data-k="${k}"${i == null ? '' : ` data-i="${i}"`} value="${v == null ? '' : R.relogio(v)}"></label>`;
  JAN.horario = m => {
    const v = m.ini, tipo = (i, fica, a) => `<button class="escolha${!!v.pausas[i].fica === fica ? ' sel' : ''}" data-ac="te-tipo" data-id="${i}" data-fica="${fica ? 1 : ''}" aria-pressed="${!!v.pausas[i].fica === fica}">${a}</button>`;
    return janela(`${m.novo ? 'Novo Turno ' : 'Turno '}${R.LETRAS[m.id - 1]}`, `<div class="te-topo">${horaT('te-entra', 'Entrada', v.entra, 'entra')}${horaT('te-sai', 'Saída', v.sai, 'sai')}<label class="cp"><span>Dias por semana</span><select id="te-dias" data-ch="te" data-k="dias">${[1, 2, 3, 4, 5, 6, 7].map(n => opt(n, n, v.dias)).join('')}</select></label></div>
      <div class="te-ps"><h3>Pausas</h3>${v.pausas.length ? '<p class="dica"><b>Sai da injetora</b>, como no almoço: o terminal avisa a hora de passar ou parar a máquina. <b>Fica na injetora</b>, como no café: a pessoa não precisa passar a máquina. Nos dois a meta para quando ela toca em Café / Almoço, e volta quando ela volta.</p>' : ''}</div>${v.pausas.map((p, i) => `<div class="te-l"><label class="cp te-n"><span>Nome</span><input type="text" id="te-n${i}" autocomplete="off" maxlength="24" placeholder="Almoço, café, janta" data-in="te" data-k="nome" data-i="${i}" value="${esc(p.nome)}"></label>${horaT('te-d' + i, 'Começa', p.de, 'de', i)}${horaT('te-a' + i, 'Termina', p.ate, 'ate', i)}<div class="te-tipo">${tipo(i, false, 'Sai da injetora')}${tipo(i, true, 'Fica na injetora')}</div><button class="te-x" data-ac="te-tira" data-id="${i}" aria-label="Tirar ${esc(p.nome || 'esta pausa')}">${ic('lixo')}</button></div>`).join('') || '<p class="vazio">Sem pausa neste turno.</p>'}
      ${v.pausas.length < 6 ? `<button class="bt" data-ac="te-mais">${ic('mais')}Pôr pausa</button>` : ''}
      <label class="cp te-pl"><span>Texto na coluna Turno da planilha</span><input type="text" id="te-pl" autocomplete="off" maxlength="60" placeholder="${m.id}° Turno, com o horário" data-in="te" data-k="planilha" value="${esc(v.planilha)}"></label><p class="dica">Esse texto não muda sozinho com o horário. Se alguma conta sua procura por ele, deixe como está.</p>
      <div class="te-pe"><div data-d="te-res"></div><div class="par">${m.novo ? '<button class="bt grande" data-ac="fecha">Cancelar</button>' : `<button class="bt grande" data-ac="te-exclui">${ic('lixo')}Excluir turno</button>`}<button class="bt primario grande" data-ac="te-ok">Salvar</button></div></div>`, { classe: 'larga t' + m.id });
  };
  DES['te-res'] = () => {
    const m = U.m; if (!m || m.tipo !== 'horario') return ''; const v = R.arrumaTurno(m.v), pronto = v.entra != null && v.sai != null && v.sai - v.entra < 1440, certas = v.pausas.filter(p => p.de != null && p.ate != null && p.de >= v.entra && p.ate <= v.sai), x = Object.assign({}, v, { id: m.id, nome: 'Turno ' + R.LETRAS[m.id - 1], pausas: certas });
    return `${pronto ? `<div class="te-res"><div class="te-bar">${barraT(x, faixaT(v.entra, v.sai))}</div><p><b>${R.hNoMeio(Math.max(0, R.trabalho(x)))}</b> de trabalho por dia, <b>${R.hNoMeio(Math.max(0, R.trabalho(x) * v.dias))}</b> por semana</p></div>` : ''}${erro(m)}`;
  };
  ENT.te = (val, el) => { const m = U.m, k = el.dataset.k, i = el.dataset.i; if (!m || m.tipo !== 'horario') return; const o = i == null ? m.v : m.v.pausas[i], hora = el.classList.contains('te-hr'); if (!o) return; if (hora) mascara(el); o[k] = hora ? leHora(el.value) : k === 'dias' ? Number(val) : val; m.erro = ''; desenha(); };
  /* saiu do campo só com a hora: 7 vira 07:00 */ ENT['te-h'] = (val, el) => { if (/^\d{1,2}:?$/.test(val) && parseInt(val, 10) < 24) el.value = `${p2(parseInt(val, 10))}:00`; else if (leHora(val) != null) el.value = R.relogio(leHora(val)); ENT.te(el.value, el); };
  const abreT = (id, novo, v) => abre('horario', { id, novo, v: copiaT(v), ini: copiaT(v), erro: '' }), refazT = m => { m.ini = copiaT(m.v); m.erro = ''; desenha(); };
  const comTurno = id => { for (const q of B.maquinas()) { const s = B.visao(q.id).producoes_ativas.find(x => x.turno_id === id); if (s) return `${s.operador} está com produção aberta na ${q.nome}. Encerre antes.`; } return ''; };
  Object.assign(AC, {
    'te-abre': b => { const x = R.TURNOS.find(q => q.id === Number(b.dataset.id)); if (x) abreT(x.id, false, { entra: x.entra, sai: x.sai, dias: x.dias, pausas: x.pausas, planilha: x.planilha }); },
    /* a primeira letra livre. Se for a de um turno de fábrica que saiu, já vem com o horário dele */
    'te-novo': () => { const id = [...R.LETRAS].findIndex((_, i) => !R.TURNOS.some(x => x.id === i + 1)) + 1, de = R.ORIGINAIS.find(x => x.id === id); if (id) abreT(id, true, de || { entra: null, sai: null, dias: 5, pausas: [{ nome: 'Almoço', de: null, ate: null, fica: false }], planilha: '' }); },
    'te-mais': () => { const m = U.m; m.v.pausas.push({ nome: '', de: null, ate: null, fica: false }); refazT(m); const e = $('#te-n' + (m.v.pausas.length - 1)); if (e) { e.scrollIntoView({ block: 'center' }); e.focus({ preventScroll: true }); } },
    'te-tira': b => { U.m.v.pausas.splice(Number(b.dataset.id), 1); refazT(U.m); }, 'te-tipo': b => { U.m.v.pausas[Number(b.dataset.id)].fica = !!b.dataset.fica; refazT(U.m); },
    async 'te-ok'() {
      const m = U.m, torta = $$('#janela .te-hr').find(e => e.value && leHora(e.value) == null), v = R.arrumaTurno(Object.assign({}, m.v, { pausas: m.v.pausas.map(p => Object.assign({}, p, { nome: limpaT(p.nome) })) })); m.erro = torta ? `Confira o horário: ${torta.value}.` : R.confereTurno(v); if (m.erro) return desenha();
      const de = R.ORIGINAIS.find(x => x.id === m.id), d = { id: m.id, fora: false, entra: v.entra, sai: v.sai, dias: v.dias, pausas: v.pausas, planilha: limpaT(v.planilha) || (de ? de.planilha : `${m.id}° Turno - ${R.relogio(v.entra)} às ${R.relogio(v.sai)}`) }, era = B.tabela('turnos').find(x => x.id === m.id), nome = 'Turno ' + R.LETRAS[m.id - 1];
      if (era && !era.fora && Ab.textoTurno(era) === Ab.textoTurno(d)) { U.m = null; return desenha(); }
      const r = era ? await B.from('turnos').update(d).eq('id', m.id) : await B.from('turnos').insert(d); if (r.error) { m.erro = r.error.message; return desenha(); } U.m = null; toast(m.novo ? `${nome} criado. Agora escolha quem entra nele, em Operadores.` : `${nome} salvo. Vale para todos os aparelhos.`, 4500); desenha();
    },
    'te-exclui'() {
      const m = U.m, id = m.id, nome = 'Turno ' + R.LETRAS[id - 1], n = ['operadores', 'responsaveis'].reduce((k, tb) => k + B.tabela(tb).filter(o => o.turno_id === id).length, 0); m.erro = R.TURNOS.length < 2 ? 'Precisa ficar pelo menos um turno.' : comTurno(id); if (m.erro) return desenha();
      pergunta(`Excluir o ${nome}?`, `${n ? `${plural(n, 'pessoa fica', 'pessoas ficam')} sem turno e não ${n === 1 ? 'aparece' : 'aparecem'} mais para apontar, até você escolher outro turno para ${n === 1 ? 'ela' : 'elas'}.` : 'Ninguém está nele.'} O que já foi produzido continua no histórico e na planilha.`, 'Excluir', async () => {
        const er = comTurno(id); if (er) return toast(er, 4500); /* de fábrica fica marcado como excluído; os outros a linha some */ const q = B.from('turnos'), r = await (R.ORIGINAIS.some(x => x.id === id) ? q.update({ fora: true }) : q.delete()).eq('id', id); if (avisa(r)) return; toast(`${nome} excluído.`);
      });
    }
  });

  /* ---------- ordens de produção ---------- */
  /* o que a balança ou o ajuste disse por último em cada injetora, para comparar com o peso do cadastro */
  const naBalanca = (peca, mat) => B.maquinas().map(m => ({ m, p: B.visao(m.id).pesos.filter(p => p.peca === peca && p.material === mat).pop() })).filter(x => x.p).sort((a, b) => b.p.t - a.p.t), gr = v => `${dec(v * 1000)} g`;
  const realDe = o => { const x = naBalanca(o.peca, o.materia_prima).find(y => y.p.vale), base = o.kg_injetada / o.cavidades; return x ? `na balança ${gr(x.p.kg)}${base > 0 && Math.abs(x.p.kg / base - 1) >= 0.05 ? ` <em class="fe">(${x.p.kg < base ? '-' : '+'}${Math.round(Math.abs(x.p.kg / base - 1) * 100)}%)</em>` : ''}` : ''; };
  SEC.ops = () => {
    const f = A.busca.trim().toLowerCase(), T = B.tabela('ordens_producao'), l = T.filter(o => (A.st === 'todas' || (o.status || 'aberta') === A.st) && (!f || o.op.toLowerCase().includes(f) || o.peca.toLowerCase().includes(f))).sort((a, b) => a.op.localeCompare(b.op)), c = s => T.filter(o => (o.status || 'aberta') === s).length;
    return `${tit('Ordens de produção', 'Só as abertas aparecem para o operador', `<button class="bt primario" data-ac="op-nova">${ic('mais')}Nova ordem</button>`)}${pelaMetade(x => /^Ordem /.test(x))}<div class="filtro-l"><span class="seg-m">${[['aberta', `Abertas ${c('aberta')}`], ['fechada', `Fechadas ${c('fechada')}`], ['finalizada', `Finalizadas ${c('finalizada')}`], ['todas', 'Todas']].map(([k, n]) => chip('op-st', k, n, A.st === k)).join('')}</span><label class="busca">${ic('lupa')}<input id="b-ops" type="search" placeholder="Número ou peça" autocomplete="off" data-in="busca" value="${esc(A.busca)}"></label></div>
      <div class="ops">${l.map(o => { const feito = Math.max(0, o.qtd_total - o.qtd_restante), p = o.qtd_total ? Math.round(feito / o.qtd_total * 100) : 0; return `<button class="opc" data-ac="op-edita" data-id="${esc(o.id)}"><span class="op-num">${esc(o.op)}</span><span class="it-tx"><b>${esc(o.peca)}</b><span>${esc(o.materia_prima)}, ${o.cavidades} cavidades, meta ${int(o.meta_hora)}/h${o.kg_injetada ? `, ${gr(o.kg_injetada / o.cavidades)} por peça` : ', sem peso da peça'}${realDe(o) ? `, ${realDe(o)}` : ''}</span></span><span class="opc-p"><i><u style="width:${Math.min(100, p)}%"></u></i><span><b>${p}%</b> ${int(feito)} de ${int(o.qtd_total)}</span></span>${ic('lapis')}</button>`; }).join('') || `<p class="vazio">${T.length ? 'Nenhuma ordem com esse filtro.' : 'Nenhuma ordem ainda. Crie aqui ou preencha a aba Ordens da planilha.'}</p>`}</div>`;
  };
  const naOrdem = op => B.maquinas().flatMap(m => B.visao(m.id).producoes_ativas.filter(s => s.op === op));
  const CAMPOS_OP = [['op', 'Número da ordem', 'text'], ['peca', 'Peça, como aparece para o operador', 'text'], ['materia_prima', 'Matéria-prima', 'mat'], ['cavidades', 'Cavidades do molde', 'number'], ['meta_hora', 'Meta de injetadas por hora', 'number'], ['qtd_total', 'Total de peças', 'number'], ['feitas_antes', 'Peças já feitas antes do terminal', 'number'], ['peso', 'Peso da peça com rebarba (g)', 'number']];
  JAN.op = m => { const v = m.v, o = m.id && B.tabela('ordens_producao').find(x => x.id === m.id); return janela(m.id ? `Ordem ${esc(v.op)}` : 'Nova ordem', `<div class="form">${CAMPOS_OP.map(([k, tx, tp]) => `<label class="cp"><span>${tx}</span>${tp === 'mat' ? `<select id="op-${k}" data-ch="op-c" data-k="${k}">${opt('', 'Escolha', v[k])}${v[k] && !B.tabela('materiais').some(x => x.nome === v[k]) ? opt(v[k], v[k], v[k]) : ''}${B.tabela('materiais').map(x => opt(x.nome, x.nome, v[k])).join('')}</select>` : `<input id="op-${k}" type="${tp}" ${tp === 'number' ? 'inputmode="decimal" min="0"' : 'autocomplete="off"'} data-in="op-c" data-k="${k}" value="${esc(v[k])}">`}</label>`).join('')}</div>${B.tabela('materiais').length ? '' : '<p class="dica">Nenhuma matéria-prima no cadastro. Inclua em Ajustes, Matérias-primas.</p>'}${o ? `<p class="dica">Faltam ${int(Math.max(0, o.qtd_restante))} peças. O saldo desce sozinho com os apontamentos.</p>` : ''}${o && naOrdem(o.op).length ? `<p class="nota">${ic('pulso')}<span><b>${naOrdem(o.op).map(x => esc(nomeCurto(x.operador))).join(' e ')}</b> ${naOrdem(o.op).length === 1 ? 'está' : 'estão'} com esta ordem aberta. Mudou a meta por hora, vale na hora para a produção inteira.</span></p>` : ''}<p class="dica">O peso da peça é o ponto de partida para calcular a borracha na máquina. Depois vale o que a balança mostrar no fim de cada turno.</p>${o ? naBalanca(o.peca, o.materia_prima).map(({ m: x, p }) => `<p class="nota">${ic('balanca')}<span><b>${esc(curta(x.nome))}:</b> ${p.vale ? `${gr(p.kg)} por peça, ${p.por === 'ajuste' ? `ajustado por ${esc(primeiro(p.operador))}` : 'medido no fim do turno,'} às ${hm(p.t)}.` : `a pesagem das ${hm(p.t)} não bateu. Gastou ${kg(p.real)} e a conta dava ${kg(p.conta)}. Pode ser peso errado ou borracha que ninguém lançou.`}</span></p>`).join('') : ''}<h3>Situação</h3><div class="escolhas">${['aberta', 'fechada', 'finalizada'].map(s => `<button class="escolha${v.status === s ? ' sel' : ''}" data-ac="op-sit" data-id="${s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div>${erro(m)}<div class="par">${m.id ? '<button class="bt grande" data-ac="op-apaga">Apagar</button>' : '<button class="bt grande" data-ac="fecha">Cancelar</button>'}<button class="bt primario grande" data-ac="op-ok">Salvar</button></div>`, { classe: 'larga' }); };
  ENT['op-c'] = (v, el) => { if (U.m && U.m.v) U.m.v[el.dataset.k] = v; };
  Object.assign(AC, {
    'op-st': b => { A.st = b.dataset.id; desenha(); }, 'op-nova': () => abre('op', { id: null, erro: '', v: { op: '', peca: '', materia_prima: '', cavidades: '', meta_hora: '', qtd_total: '', feitas_antes: '', peso: '', status: 'aberta' } }), 'op-sit': b => { U.m.v.status = b.dataset.id; desenha(); },
    'op-edita': b => { const o = B.tabela('ordens_producao').find(x => x.id === b.dataset.id); if (o) abre('op', { id: o.id, erro: '', v: { op: o.op, peca: o.peca, materia_prima: o.materia_prima, cavidades: o.cavidades, meta_hora: o.meta_hora, qtd_total: o.qtd_total, feitas_antes: o.feitas_antes || '', peso: o.kg_injetada ? R.arred(o.kg_injetada / o.cavidades * 1000, 1) : '', status: o.status || 'aberta' } }); },
    async 'op-ok'() {
      const m = U.m, v = m.v, n = k => Number(String(v[k]).replace(',', '.')) || 0, T = B.tabela('ordens_producao'), antes = m.id && T.find(x => x.id === m.id); m.erro = !String(v.op).trim() ? 'Informe o número da ordem.' : !String(v.peca).trim() ? 'Informe a peça.' : !v.materia_prima ? 'Escolha a matéria-prima.' : !(n('cavidades') > 0) ? 'Informe as cavidades do molde.' : !(n('qtd_total') > 0) ? 'Informe o total de peças.' : T.some(x => x.op === String(v.op).trim() && x.id !== m.id) ? 'Já existe uma ordem com esse número.' : antes && String(v.op).trim() !== antes.op && antes.qtd_total - (antes.feitas_antes || 0) !== antes.qtd_restante ? 'Esta ordem já tem produção no terminal, então o número não pode mudar.' : ''; if (m.erro) return desenha();
      const cav = Math.round(n('cavidades')), d = { op: String(v.op).trim(), peca: String(v.peca).trim(), codigo: `${String(v.peca).trim()} (${cav} cavidades)`, materia_prima: v.materia_prima, cavidades: cav, meta_hora: n('meta_hora'), qtd_total: Math.round(n('qtd_total')), kg_injetada: n('peso') > 0 ? n('peso') / 1000 * cav : 0, status: v.status, feitas_antes: Math.round(n('feitas_antes')) };
      const r = antes ? await B.from('ordens_producao').update(d).eq('id', m.id) : await B.from('ordens_producao').insert(d); if (r.error) { m.erro = r.error.message; return desenha(); } A.st = v.status; U.m = null; toast(antes ? 'Ordem salva.' : 'Ordem criada. O operador já consegue escolher.'); desenha();
    },
    'op-apaga'() { const id = U.m.id, o = B.tabela('ordens_producao').find(x => x.id === id), usando = B.maquinas().find(m => B.visao(m.id).producoes_ativas.some(s => s.op === o.op)); if (usando) { U.m.erro = `A ${usando.nome} está produzindo esta ordem. Feche a ordem em vez de apagar.`; return desenha(); } pergunta(`Apagar a ordem ${o.op}?`, `${o.peca}, com ${int(o.qtd_restante)} peças faltando. O que já foi produzido continua no histórico.`, 'Apagar', async () => { if (avisa(await B.from('ordens_producao').delete().eq('id', id))) return; toast('Ordem apagada.'); }); }
  });
  function pergunta(tt, tx, bt, ok) { abre('pergunta', { tt, tx, bt, ok }); }
  JAN.pergunta = m => janela(esc(m.tt), `<p class="sub">${esc(m.tx)}</p><div class="par"><button class="bt grande" data-ac="fecha">Cancelar</button><button class="bt perigo grande" data-ac="pergunta-ok">${esc(m.bt)}</button></div>`);
  AC['pergunta-ok'] = async () => { const f = U.m.ok; U.m = null; await f(); desenha(); };

  /* ---------- ajustes ---------- */
  const CFG = [['maquinas', 'Injetoras', 'Aparecem na escolha da máquina e no ao vivo.', 'Nome da injetora'], ['materiais', 'Matérias-primas', 'Aparecem no cadastro das ordens.', 'Nome da matéria-prima'], ['parada', 'Motivos de ausência', 'Por que o operador sai da máquina: banheiro, água, reunião. Aparecem nesta ordem quando ele toca em Ausente, e no encerramento do turno.', 'Novo motivo'], ['chamado', 'Motivos de chamado', 'Aparecem nesta ordem quando o operador chama o responsável.', 'Novo motivo'], ['refugo', 'Motivos de refugo', 'Aparecem nesta ordem no encerramento do turno.', 'Novo motivo'], ['borracha', 'Motivos da troca de borracha', 'Aparecem nesta ordem quando o operador tira a borracha da máquina antes de acabar.', 'Novo motivo'], ['tempo', 'Apontamento', 'De quanto em quanto tempo o terminal cobra a contagem do operador.', ''], ['aparelhos', 'Aparelhos', '', '']];
  const motivos = k => B.tabela('motivos').filter(x => x.categoria === k).sort((a, b) => a.ordem - b.ordem), itensCfg = k => (k === 'maquinas' || k === 'materiais' ? B.tabela(k).map(x => ({ id: x.id, n: x.nome })) : motivos(k).map(x => ({ id: x.id, n: x.texto, fixo: x.fixo || ['Sem Refugo', 'Não houve parada', 'Manutenção'].includes(x.texto) })));
  /* ---------- motivos: da pausa, do chamado e do refugo ----------
     A ordem daqui é a dos botões na tela do operador. O nome novo vale dali para a frente: o que já foi lançado fica com o de antes. Os de sempre não mudam, porque o app depende deles */
  const DE_SEMPRE = ['Sem Refugo', 'Não houve parada', 'Manutenção', 'Outro'], ehMotivo = k => ['parada', 'chamado', 'refugo', 'borracha'].includes(k), nomeLimpo = v => String(v || '').replace(/[;<>"`]/g, ' ').replace(/\s+/g, ' ').trim(), mesmoNome = (a, b) => window.Abas.semAcento(a).trim() === window.Abas.semAcento(b).trim();
  function soltos(k) { const l = motivos(k).filter(x => !x.fixo && !DE_SEMPRE.includes(x.texto)), o = A.ord && A.ord.k === k ? A.ord.ids : null; return o ? o.map(id => l.find(x => x.id === id)).filter(Boolean).concat(l.filter(x => !o.includes(x.id))) : l; }
  function listaMotivos(k) {
    const l = soltos(k), bt = (nome, x, i, tx, o) => `<button class="mv-b${o && o.cl ? ' ' + o.cl : ''}" data-ac="${nome}" data-id="${esc(x.id)}" aria-label="${tx} ${esc(x.texto)}"${o && o.nao ? ' disabled' : ''}>${ic(i, o && o.vira ? 'vira' : '')}${o && o.so ? '' : `<span>${tx}</span>`}</button>`;
    return `<div class="mv">${l.map((x, i) => `<div class="mv-l"><span class="mv-o">${bt('mot-sobe', x, 'desce', 'Subir', { so: 1, vira: 1, nao: !i })}${bt('mot-desce', x, 'desce', 'Descer', { so: 1, nao: i === l.length - 1 })}</span><b>${esc(x.texto)}</b>${bt('mot-muda', x, 'lapis', 'Mudar')}${bt('cfg-tira', x, 'lixo', 'Tirar', { cl: 'per' })}</div>`).join('') || '<p class="vazio">Nenhum motivo ainda. Escreva o primeiro em Novo motivo.</p>'}<div class="mv-l fixo"><span class="mv-o"></span><b>Outro<small>Sempre aparece no fim, e pede para escrever o motivo</small></b></div></div>`;
  }
  /* lista nova, que a planilha ainda não tem: antes da primeira mudança, os motivos de fábrica vão para lá, e aí dá para mudar e tirar como os outros */
  async function semeia(k) { const l = motivos(k).filter(x => x.fabrica).map(x => x.texto); if (l.length) toast('Montando a lista na planilha…', 60000); for (const texto of l) { const r = await B.from('motivos').insert({ categoria: k, texto, ordem: 0, fixo: false }); if (r.error) return r; } return {}; }
  let tOrd = 0;
  function moveMotivo(id, d) { const k = A.cfg, ids = soltos(k).map(x => x.id), i = ids.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= ids.length) return; ids.splice(j, 0, ids.splice(i, 1)[0]); A.ord = { k, ids }; clearTimeout(tOrd); tOrd = setTimeout(gravaOrdem, 1000); desenha(); }
  async function gravaOrdem() { const o = A.ord; if (!o) return; const l = motivos(o.k), itens = o.ids.map(id => (l.find(x => x.id === id) || {}).texto).filter(Boolean), r = await B.from('ordem_motivos').update({ itens }).eq('id', o.k); if (A.ord === o) A.ord = null; if (!avisa(r) && !A.ord) toast('Ordem salva. Vale em todos os aparelhos em até um minuto.'); desenha(); }
  JAN.motivo = m => janela('Mudar o motivo', `<form class="col" data-form="motivo"><label class="cp"><span>Nome</span><input id="mot-n" type="text" maxlength="40" autocomplete="off" data-in="mot" value="${esc(m.v)}"></label><p class="dica">O que já foi apontado continua com o nome de antes.${R.TROCOU.test(m.era) ? ' Deixe <b>troca de molde</b> ou <b>troca de ferramenta</b> no nome: é por ele que a planilha marca Sim em Ocorreu troca de ferramenta.' : ''}</p>${erro(m)}<div class="par"><button type="button" class="bt grande" data-ac="fecha">Voltar</button><button class="bt primario grande" type="submit">Salvar</button></div></form>`);
  ENT.mot = v => { if (U.m && U.m.tipo === 'motivo') U.m.v = v; };
  Object.assign(AC, { 'mot-sobe': b => moveMotivo(b.dataset.id, -1), 'mot-desce': b => moveMotivo(b.dataset.id, 1), 'mot-muda': b => { const x = soltos(A.cfg).find(y => y.id === b.dataset.id); if (!x) return; abre('motivo', { id: x.id, k: A.cfg, era: x.texto, v: x.texto, erro: '' }); K.foca('#mot-n'); } });
  document.addEventListener('submit', async ev => {
    if (ev.target.dataset.form !== 'motivo') return; ev.preventDefault(); const m = U.m, n = nomeLimpo(m && m.v); if (!m || m.indo) return; const ruim = tx => { m.erro = tx; m.indo = false; desenha(); };
    if (!n) return ruim('Escreva o nome.'); if (n === m.era) { U.m = null; return desenha(); } if (motivos(m.k).some(x => x.id !== m.id && mesmoNome(x.texto, n)) || DE_SEMPRE.some(x => mesmoNome(x, n))) return ruim('Já está na lista.'); m.indo = true; m.erro = ''; const sm = await semeia(m.k); if (sm.error) return ruim(sm.error.message);
    /* na linha da ordem o nome novo entra do lado do antigo antes da troca: se a internet cair no meio, o lugar dele não se perde */
    const o = B.tabela('ordem_motivos').find(x => x.id === m.k); if (o && o.linha) { const r = await B.from('ordem_motivos').update({ itens: o.linha.split(';').map(x => x.trim()).filter(x => x && !mesmoNome(x, n)).flatMap(x => (mesmoNome(x, m.era) ? [n, x] : [x])) }).eq('id', m.k); if (r.error) return ruim(r.error.message); }
    const r = await B.from('motivos').update({ texto: n }).eq('id', m.id); if (r.error) return ruim(r.error.message); if (U.m === m) U.m = null; toast('Motivo mudado. Vale em todos os aparelhos em até um minuto.'); desenha(true);
  });
  const dataVersao = v => { const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d:\d\d)/.exec(v); return m ? `${m[3]}/${m[2]}/${m[1]}, ${m[4]}` : v; };
  function aparelhos() {
    const c = B.convite(); let q = ''; try { const k = window.qrcode(0, 'M'); k.addData(c); k.make(); q = k.createSvgTag({ scalable: true, margin: 2 }); } catch (e) { q = ''; }
    return `${K.conta.blocoLink()}<div class="bloco cfg"><h2>Ligar pelo QR</h2><div class="apar"><div class="apar-qr">${q}</div><ol><li>No tablet novo, abra a câmera e aponte para este QR.</li><li>Ele abre o terminal no Chrome, já ligado nesta planilha.</li><li>Na tela inicial, toque em <b>Instalar neste aparelho</b>. Se o botão não aparecer, use o menu do Chrome, Adicionar à tela inicial.</li></ol></div><p class="dica">Este QR leva o código dos tablets junto. Mostre só para quem vai instalar.</p><button class="bt" data-ac="copia-convite">${ic('copiar')}Copiar o endereço</button></div>
      <div class="bloco cfg"><h2>Este aparelho</h2><p class="dica">Versão de <b>${esc(dataVersao(V.atual))}</b>. ${V.nova() ? 'Já baixou uma mais nova, que entra sozinha assim que ninguém estiver mexendo.' : V.falha() ? '' : 'É a mais nova que este aparelho achou.'} Quando você sobe arquivo novo no GitHub, cada aparelho troca sozinho em alguns minutos e volta para a tela em que estava.</p>${V.falha() ? `<p class="nota atencao">${ic('alerta')}<span>Tem versão nova no GitHub, mas ela não veio inteira: <b>${esc(V.falha())}</b>. Suba todos os arquivos do app juntos.</span></p>` : ''}<div class="sec-bt">${V.nova() ? `<button class="bt primario" data-ac="atualiza">${ic('novo')}Atualizar agora</button>` : `<button class="bt" data-ac="procura">${ic('novo')}Procurar versão nova</button>`}<button class="bt" data-ac="outra-planilha">${ic('elo')}Ligar em outra planilha</button></div></div>`;
  }
  /* a trava: em quantas injetoras a mesma pessoa pode estar com a conta aberta ao mesmo tempo */
  const porPessoa = () => `<p class="dica">Em quantas a mesma pessoa pode estar com a conta aberta ao mesmo tempo. Passou disso, o tablet não deixa começar e pede para fechar uma.</p><div class="escolhas">${[[1, 'Uma'], [2, 'Até duas']].map(([n, tx]) => `<button class="escolha${B.porPessoa() === n ? ' sel' : ''}" data-ac="cfg-pes" data-id="${n}">${tx}</button>`).join('')}</div>`;
  AC['cfg-pes'] = async b => { const n = Number(b.dataset.id); if (n === B.porPessoa() || avisa(await B.from('metas').update({ inj: n }).eq('id', 1))) return; toast(n > 1 ? 'Salvo: até duas injetoras por pessoa.' : 'Salvo: uma injetora por pessoa.'); desenha(); };
  AC['copia-convite'] = async () => { try { await navigator.clipboard.writeText(B.convite()); toast('Endereço copiado. Mande só para quem vai instalar.'); } catch (e) { toast('O navegador não deixou copiar.'); } };
  AC.procura = async () => { toast('Procurando…', 60000); const r = await V.procura(); if (r === 'nova') return AC.atualiza(); toast({ igual: 'Este aparelho já está com a mais nova.', baixando: 'Achei uma versão nova. Ela ainda está baixando e entra sozinha.', falha: 'A versão nova não veio inteira.', erro: 'Não consegui falar com o GitHub agora.' }[r]); desenha(); };
  AC['outra-planilha'] = () => { U.lg = { link: '', cod: '', erro: '', indo: false, outra: true }; abre('ligar', {}); };
  SEC.config = () => {
    const c = CFG.find(x => x[0] === A.cfg), k = A.cfg; if (k === 'aparelhos') return `${tit('Ajustes', 'Listas e tempos usados no terminal')}<div class="filtros quebra">${CFG.map(x => chip('cfg', x[0], x[1], k === x[0])).join('')}</div>${aparelhos()}`; if (k === 'impressao') return `${tit('Ajustes', 'Listas e tempos usados no terminal')}<div class="filtros quebra">${CFG.map(x => chip('cfg', x[0], x[1], k === x[0])).join('')}</div><div class="bloco"><h2>${c[1]}</h2><p class="dica">${c[2]}</p>${K.adm.impressao()}</div>`; return `${tit('Ajustes', 'Listas e tempos usados no terminal')}<div class="filtros quebra">${CFG.map(x => chip('cfg', x[0], x[1], k === x[0])).join('')}</div><div class="bloco cfg"><h2>${c[1]}</h2><p class="dica">${c[2]}</p>${k === 'tempo' ? `<div class="escolhas">${[30, 45, 60, 90, 120].map(n => `<button class="escolha${K.INTERVALO() === n ? ' sel' : ''}" data-ac="cfg-tempo" data-id="${n}">${n < 60 ? n + ' min' : n === 60 ? '1 hora' : n === 90 ? '1h30' : '2 horas'}</button>`).join('')}</div></div><div class="bloco cfg"><h2>Injetoras por pessoa</h2>${porPessoa()}` : ehMotivo(k) ? `${listaMotivos(k)}<form class="cfg-novo" data-form="cfg"><input id="cfg-novo" type="text" placeholder="${c[3]}" autocomplete="off" maxlength="40" data-in="cfg-novo" value="${esc(A.novo || '')}"><button class="bt primario" type="submit">${ic('mais')}Adicionar</button></form>` : `<div class="cfg-l">${itensCfg(k).map(x => `<div><span>${esc(x.n)}</span>${x.fixo ? '<small>fixo</small>' : `<button data-ac="cfg-tira" data-id="${esc(x.id)}" aria-label="Tirar ${esc(x.n)}">${ic('lixo')}</button>`}</div>`).join('')}</div><form class="cfg-novo" data-form="cfg"><input id="cfg-novo" type="text" placeholder="${c[3]}" autocomplete="off" maxlength="40" data-in="cfg-novo" value="${esc(A.novo || '')}"><button class="bt primario" type="submit">${ic('mais')}Adicionar</button></form>`}</div>`;
  };
  ENT['cfg-novo'] = v => { A.novo = v; };
  /* troca de versão: com nome novo digitado ela espera, e depois o Admin abre na mesma página, com os mesmos filtros */
  K.meio.push(() => !!(A.novo || '').trim() || !!A.ord); const LUGAR = ['sec', 'st', 'cfg', 'ver', 'busca', 'f', 'refugo', 'area', 'grupo']; K.retoma.adm = { pega: () => Object.fromEntries(LUGAR.map(k => [k, A[k]])), poe: o => { if (SEC[o.sec]) Object.assign(A, o); } };
  document.addEventListener('submit', async ev => {
    ev.preventDefault(); if (ev.target.dataset.form !== 'cfg') return; const k = A.cfg, n = nomeLimpo(A.novo); if (!n) return toast('Escreva o nome.'); if (itensCfg(k).some(x => mesmoNome(x.n, n)) || (ehMotivo(k) && DE_SEMPRE.some(x => mesmoNome(x, n)))) return toast('Já está na lista.'); if (A.ord) await gravaOrdem(); if (ehMotivo(k) && avisa(await semeia(k))) return;
    const l = motivos(k), r = k === 'maquinas' || k === 'materiais' ? await B.from(k).insert({ nome: k === 'maquinas' ? n.toUpperCase() : n }) : await B.from('motivos').insert({ categoria: k, texto: n, ordem: l.length ? l[l.length - 1].ordem + 1 : 0, fixo: false }); if (avisa(r)) return; A.novo = ''; toast('Adicionado.'); desenha(true);
  });
  Object.assign(AC, {
    cfg: b => { A.cfg = b.dataset.id; A.novo = ''; desenha(); }, 'cfg-tempo': async b => { if (avisa(await B.from('config_impressao').update({ intervalo_apontamento_min: Number(b.dataset.id) }).eq('id', 1))) return; toast('Salvo. Vale para todos os tablets em até um minuto.'); desenha(); },
    'cfg-tira': b => { const k = A.cfg, x = itensCfg(k).find(i => i.id === b.dataset.id); if (!x) return; if (k === 'maquinas' && B.visao(x.id).producoes_ativas.length) return toast(`A ${x.n} tem produção aberta. Encerre antes de tirar.`); pergunta(`Tirar ${x.n}?`, k === 'maquinas' ? 'Ela some da escolha e do ao vivo. O histórico continua.' : 'Some das escolhas. O que já foi apontado continua.', 'Tirar', async () => { if (ehMotivo(k) && avisa(await semeia(k))) return; if (avisa(await B.from(k === 'maquinas' || k === 'materiais' ? k : 'motivos').delete().eq('id', x.id))) return; toast('Tirado da lista.'); }); }
  });

  /* o que a casca do computador (pc.js) e a dashboard (dash.js) usam daqui */
  K.adm = { porPessoa, A, SEC, NAV, abreTela, CFG, sessoes, soma, taxa, pct, pctUm, rende, comMeta, refPct, zRef, pc, dm, curta, iso, deIso, opt, chip, tit, buscando, inicioDoMes, pelaMetade, turnosCom, anelPct, marcaDe, LETRA_TIPO, filtradas, faixa, filtro, linhas, relogio, rhHora, trabalhando, itensCfg, ehMotivo, soltos, listaMotivos, barraT, faixaT, realDe, gr, ocupada, doRh, dataVersao, aparelhos, idMaq, idTurno, pergunta, TETO };

  /* ---------- detalhe que segue o ponteiro ---------- */
  const dica = document.createElement('div'); dica.id = 'dica'; document.body.appendChild(dica); let alvo = null;
  function mostra(el, x, y) { if (el !== alvo) { alvo = el; dica.textContent = ''; const tx = el.dataset.dica; (tx[0] === '@' ? K.dicas[tx.slice(1)](el) : tx).split('|').forEach((l, i) => { const n = document.createElement(i ? 'span' : 'b'); n.textContent = l; dica.appendChild(n); }); } dica.classList.add('vis'); const r = dica.getBoundingClientRect(); dica.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 14)) + 'px'; dica.style.top = (y + 18 + r.height > innerHeight ? Math.max(8, y - r.height - 12) : y + 18) + 'px'; }
  const some = () => { alvo = null; dica.classList.remove('vis'); };
  document.addEventListener('pointermove', ev => { if (ev.pointerType === 'touch') return; const el = ev.target.closest && ev.target.closest('[data-dica]'); if (el) mostra(el, ev.clientX, ev.clientY); else if (alvo) some(); });
  document.addEventListener('focusin', ev => { const el = ev.target.closest('[data-dica]'); if (el && el.matches(':focus-visible')) { const r = el.getBoundingClientRect(); mostra(el, r.left, r.bottom - 10); } else some(); }); document.addEventListener('click', some, true); document.addEventListener('scroll', some, true);
})();

/* ===================== corrige.js ===================== */
/* Corrigir o que já foi lançado: quem fez, o turno, a ordem, a meta e cada número do hora a hora, das caixas, das pausas e da manutenção. Também apaga, e desfaz.
   É a mesma regra de quando alguém mexe direto na linha da planilha. */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, Ab = window.Abas, { U, AC, JAN, ENT, le, desenha, vai, kit: K } = window.Terminal, H = K.adm, { esc, int, hm, plural, ic, janela, erro, toast, abre, primeiro, memo } = K, { A, opt, dm, curta, turnosCom, sessoes, pergunta } = H;
  Object.assign(K.T, { desfaz: '<path d="M8.5 5L4 9.5 8.5 14"/><path d="M4 9.5h10a5.5 5.5 0 010 11h-3.5"/>' });
  const gente = () => K.operadores().slice().sort((a, b) => a.nome.localeCompare(b.nome)), ordens = () => B.tabela('ordens_producao'), apaga = () => B.script >= 4, falta = () => B.script > 0 && B.script < 4;
  const TIPO = { hora: 'Contagem', caixa: 'Ao fechar a caixa', pausa: 'Na troca', fim: 'No fim do turno' }, GRUPO = [['apontamentos_hora', 'Hora a hora', 'registrado_em'], ['historico_caixas', 'Caixas', 'fechado_em'], ['pausas_jantar', 'Café e almoço', 'iniciado_em'], ['paradas_maquina', 'Café e ausências', 'iniciado_em'], ['manutencoes_maquina', 'Manutenção', 'iniciado_em'], ['trocas_borracha', 'Trocas de borracha', 'trocado_em']];
  const doTurno = (s, tb, c) => B.tabela(tb).filter(x => x.sessao_id === s.id).sort((a, b) => R.ms(a[c]) - R.ms(b[c])), hora = v => (v ? hm(R.ms(v)) : '');
  /* cada campo: a coluna da planilha, o nome na tela, o valor de agora e o que cabe nele (número, hora, quilo ou lote) */
  const NUMEROS = [['Injetadas', 'injetadas', x => x.injetadas, 'n'], ['Refugo', 'refugo', x => x.refugo, 'n']], quilo = v => String(v || 0).replace('.', ','), CAMPOS = {
    apontamentos_hora: NUMEROS, historico_caixas: NUMEROS.concat([['Lote da borracha', 'lote', x => x.lote_mp || '', 't']]), pausas_jantar: [['i', 'das', x => hora(x.iniciado_em), 'h'], ['f', 'às', x => hora(x.finalizado_em), 'h']], paradas_maquina: [['Parou', 'das', x => hora(x.iniciado_em), 'h'], ['Voltou', 'às', x => hora(x.finalizado_em), 'h']], manutencoes_maquina: [['Começou', 'das', x => hora(x.iniciado_em), 'h'], ['Voltou', 'às', x => hora(x.finalizado_em), 'h']],
    trocas_borracha: [['Kg que saíram', 'saiu, kg', x => quilo(x.kg_saiu), 'k'], ['Lote que saiu', 'lote', x => x.lote_saiu || '', 't'], ['Kg que entraram', 'entrou, kg', x => quilo(x.kg_entrou), 'k'], ['Lote que entrou', 'lote', x => x.lote_entrou || '', 't']]
  }, campos = tb => CAMPOS[tb], ENTRA = { n: 'type="number" inputmode="numeric" min="0"', h: 'type="time"', k: 'type="text" inputmode="decimal" autocomplete="off"', t: 'type="text" autocomplete="off" maxlength="40" class="lote"' }, inicio = s => { const x = s.h ? (s.h.trechos || [])[0] : (R.sessao(B.visao(B.idDe(s.maquina)), s.id) || { trechos: [] }).trechos[0]; return x ? (Array.isArray(x) ? x[0] : x.i) : null; };

  const saiu = (s, x) => { const e = B.visao(B.idDe(s.maquina)), z = s.h || R.sessao(e, s.id); return ((z && K.nomeSaida(e, z, x)) || 'fora da injetora').replace(/^./, c => c.toUpperCase()); };
  AC.corrige = b => { const s = sessoes().find(x => x.id === b.dataset.id); if (s) abre('corrige', { id: s.id, volta: U.m && { tipo: U.m.tipo, id: U.m.id, casa: U.m.casa, pg: U.m.pg }, erro: '', v: { quem: '', turno: String(s.turno), maq: '', ordem: '', meta: s.meta || '', ini: '', l: {}, tira: {} } }); };
  JAN.corrige = m => {
    const s = sessoes().find(x => x.id === m.id); if (!s) return janela('Corrigir turno', '<p class="sub">Este turno não existe mais.</p>'); const g = gente(), agora = g.find(o => o.nome === s.operador), v = m.v, velho = s.h && !B.inteiro(s.id), det = velho ? B.detalhe(s.id) : 'pronto', so = velho && !apaga(), num = tb => ['apontamentos_hora', 'historico_caixas', 'trocas_borracha'].includes(tb), i0 = velho ? null : inicio(s);
    /* a injetora: quem está produzindo só cabe numa que esteja livre */ const maqs = B.maquinas().filter(x => x.nome !== s.maquina).map(x => { const r = s.aberta && R.rodando(B.visao(x.id)); return opt(x.id, r ? `${x.nome}, com ${primeiro(r.operador)}` : x.nome, v.maq); }).join('');
    const lin = (tb, x) => { const k = `${tb}|${x.id}`, fora = v.tira[k], tx = tb === 'apontamentos_hora' ? TIPO[x.tipo] || 'Contagem' : tb === 'historico_caixas' ? `Caixa nº ${x.caixa_num}` : tb === 'pausas_jantar' ? saiu(s, x) : R.motivoDe(x), cs = campos(tb).filter(c => tb !== 'pausas_jantar' || c[0] === 'i' || x.finalizado_em); return `<div class="lc c${cs.length}${fora ? ' fora' : ''}${num(tb) ? '' : ' hr'}"><span class="lc-t">${num(tb) ? `<b>${hora(x.registrado_em || x.fechado_em || x.trocado_em)}</b>` : ''}<span>${esc(tx)}</span></span>${cs.map(([cb, tt, f, tp]) => `<label><span>${tt}</span><input id="lc-${esc(x.id)}-${cb}" ${ENTRA[tp]} data-in="lc" data-k="${esc(k)}" data-c="${cb}" value="${esc((v.l[k] && v.l[k][cb]) != null ? v.l[k][cb] : f(x))}" ${fora ? 'disabled' : ''}></label>`).join('')}${apaga() && !(tb === 'pausas_jantar' && !x.finalizado_em) ? `<button class="lc-x" data-ac="lc-tira" data-id="${esc(k)}" aria-label="${fora ? 'Não apagar mais esta linha' : 'Apagar esta linha'}" aria-pressed="${!!fora}">${ic(fora ? 'desfaz' : 'lixo')}</button>` : ''}</div>`; };
    const grupos = so || det !== 'pronto' ? '' : GRUPO.map(([tb, n, c]) => { const l = doTurno(s, tb, c); return l.length ? `<h3>${n}</h3><div class="lcs">${l.map(x => lin(tb, x)).join('')}</div>` : ''; }).join(''), o = !s.h && ordens().find(x => x.op === (v.ordem || s.op));
    return janela('Corrigir turno', `<p class="sub">${esc(s.maquina)}, ${dm(s.dia)}, OP ${esc(s.op)}, no nome de ${esc(s.operador)}. O que mudar aqui muda no app e na planilha.</p><div class="form co-f"><label class="cp"><span>Quem fez</span><select id="cr-quem" data-ch="corr" data-k="quem">${opt('', agora ? s.operador : `${s.operador}, como está`, v.quem)}${g.filter(x => x !== agora).map(x => opt(x.id, `${x.nome}${x.enc ? ', encarregado' : ''}`, v.quem)).join('')}</select></label><label class="cp"><span>Turno</span><select id="cr-turno" data-ch="corr" data-k="turno">${turnosCom([s]).map(x => opt(String(x.id), `${x.nome}, ${x.horario}`, v.turno)).join('')}</select></label>${so ? '' : `<label class="cp"><span>Injetora</span><select id="cr-maq" data-ch="corr" data-k="maq">${opt('', s.maquina, v.maq)}${maqs}</select></label><label class="cp"><span>Ordem</span><select id="cr-ordem" data-ch="corr" data-k="ordem">${opt('', `${s.op}, ${s.peca}`, v.ordem)}${ordens().filter(x => x.op !== s.op).map(x => opt(x.op, `${x.op}, ${x.peca}`, v.ordem)).join('')}</select></label>`}${i0 == null ? '' : `<label class="cp"><span>Começou às</span><input id="cr-ini" type="time" data-in="corr" data-k="ini" value="${esc(v.ini || hm(i0))}"></label>`}${s.h ? `<label class="cp"><span>Injetadas por hora (meta)</span><input id="cr-meta" type="number" inputmode="decimal" min="0" data-in="corr" data-k="meta" value="${esc(v.meta)}"></label>` : `<p class="dica">Turno aberto: a meta segue a da ordem${o && o.meta_hora ? `, ${int(o.meta_hora)} por hora` : ''}.</p>`}</div>
      ${det === 'carregando' ? `<p class="busca-h">${ic('novo')}Buscando o hora a hora na planilha…</p>` : det === 'erro' ? `<p class="busca-h ruim">${ic('nuvem')}Não consegui buscar o hora a hora agora.</p>` : ''}${grupos}${!falta() ? '' : `<p class="nota atencao">${ic('alerta')}<span>Para apagar linhas${velho ? ' e mudar números de outro dia' : ''}, falta colar o script novo na planilha.</span></p>`}<div class="te-pe">${erro(m)}<div class="par co-pe">${apaga() ? `<button class="bt grande" data-ac="corr-apaga" aria-label="Apagar turno">${ic('lixo')}<span>Apagar turno</span></button>` : ''}<button class="bt grande" data-ac="fecha">Cancelar</button><button class="bt primario grande" data-ac="corrige-ok">Salvar</button></div></div>`, { classe: grupos ? 'larga alta' : '' });
  };
  ENT.corr = (x, el) => { if (!U.m || !U.m.v) return; const k = el.dataset.k, v = U.m.v, s = sessoes().find(p => p.id === U.m.id); v[k] = x; U.m.erro = ''; /* a pessoa leva o turno dela junto, e a ordem leva a meta; quem corrige ainda pode trocar */ if (k === 'quem') { const o = gente().find(p => p.id === x); v.turno = String(o ? o.turno_id : s.turno); desenha(); } if (k === 'ordem') { const o = ordens().find(p => p.op === (x || s.op)); if (o && o.meta_hora > 0) v.meta = x ? o.meta_hora : s.meta || ''; desenha(); } };
  ENT.lc = (x, el) => { if (!U.m || !U.m.v) return; const k = el.dataset.k; (U.m.v.l[k] = U.m.v.l[k] || {})[el.dataset.c] = x; U.m.erro = ''; };
  AC['lc-tira'] = b => { const t = U.m.v.tira, k = b.dataset.id; if (t[k]) delete t[k]; else t[k] = true; desenha(); };
  const minutos = v => { const [h, m] = String(v).split(':').map(Number); return h * 60 + (m || 0); };
  function pausa(s, x, tira, n) {
    const de = R.ms(x.iniciado_em), ate = x.finalizado_em ? R.ms(x.finalizado_em) : null, nm = `${saiu(s, x)} de ${s.operador}`, p = { turno: s.id, pausa: x.id }; if (tira) return { fn: 'mudar_pausa', v: Object.assign(p, { nao: true, tx: `${nm}, das ${hm(de)} às ${hm(ate)}: não saiu da máquina` }) }; if (!n) return null;
    const dif = []; if (n.i && n.i !== hm(de)) { p.i = K.fluxo.perto(de, minutos(n.i)); dif.push(`saiu às ${n.i}, e não ${hm(de)}`); } if (ate != null && n.f && n.f !== hm(ate)) { p.f = K.fluxo.perto(ate, minutos(n.f)); dif.push(`voltou às ${n.f}, e não ${hm(ate)}`); } return dif.length ? { fn: 'mudar_pausa', v: Object.assign(p, { tx: `${nm}: ${dif.join('; ')}` }) } : null;
  }
  function pedidos(s, v) {
    const l = [], o = v.quem && gente().find(x => x.id === v.quem), d = v.ordem && ordens().find(x => x.op === v.ordem), meta = Number(String(v.meta).replace(',', '.')) || 0, tu = Number(v.turno), p = { turno: s.id }, dz = [];
    if (o && o.nome !== s.operador) { p.operador = o.nome; p.operador_id = o.id; dz.push(`Operador de ${s.operador} para ${o.nome}`); } if (tu !== s.turno) { p.turno_id = tu; dz.push(`Turno de ${(R.turnoPorId(s.turno) || {}).nome} para ${(R.turnoPorId(tu) || {}).nome}`); } if (d && d.op !== s.op) { p.ordem = K.daOrdem(d, s.op); if (!s.h && d.meta_hora > 0) p.meta_hora = d.meta_hora; dz.push(`OP de ${s.op} para ${d.op}`); }
    if (s.h && meta !== s.meta) { if (!(meta > 0)) return { erro: 'Informe quantas injetadas por hora.' }; p.meta_hora = meta; dz.push(`Meta por hora de ${int(s.meta)} para ${int(meta)}`); } if (dz.length) l.push({ fn: 'corrigir_turno', v: Object.assign(p, { tx: `Turno de ${s.operador}, OP ${s.op}: ${dz.join('; ')}` }) });
    if (v.maq) l.push({ fn: 'passar_turno', v: { turno: s.id, para: v.maq, tx: `Turno de ${p.operador || s.operador}, OP ${p.ordem ? p.ordem.op : s.op}: Injetora de ${s.maquina} para ${(B.maquinas().find(x => x.id === v.maq) || {}).nome}` } });
    const i0 = inicio(s); if (v.ini && i0 != null && v.ini !== hm(i0)) l.push({ fn: 'mudar_inicio', v: { turno: s.id, i: K.fluxo.perto(i0, minutos(v.ini)), tx: `Começo do turno de ${s.operador}: ${v.ini}, e não ${hm(i0)}` } });
    for (const [tb, , c] of GRUPO) for (const x of doTurno(s, tb, c)) {
      /* café e almoço não têm linha na planilha: são o vão entre dois pedaços da produção */ if (tb === 'pausas_jantar') { const p2 = pausa(s, x, v.tira[`${tb}|${x.id}`], v.l[`${tb}|${x.id}`]); if (p2) l.push(p2); continue; }
      const k = `${tb}|${x.id}`; if (v.tira[k]) { l.push({ fn: 'apagar_linha', v: { tb, lid: x.id, tx: Ab.rotulo(tb, x) } }); continue; } if (!v.l[k]) continue; const r = Ab.conferida(tb, x, v.l[k], { ordens: [], pessoas: [], motivos: [] }); if (r.nao.length) return { erro: `${Ab.rotulo(tb, x)}: ${r.nao[0][1]}` }; if (Object.keys(r.linha).length) l.push({ fn: 'mudar_linha', v: { tb, lid: x.id, v: r.linha, tx: `${Ab.rotulo(tb, x)}: ${r.dif.map(([q, a, b]) => `${q} de ${a} para ${b}`).join('; ')}` } });
    }
    return { l };
  }
  const terminou = (m, tx) => { toast(tx, 4500); U.m = null; if (m.volta && m.volta.tipo && !(m.volta.tipo === 'turno' && !sessoes().some(x => x.id === m.volta.id))) abre(m.volta.tipo, { id: m.volta.id, casa: m.volta.casa, pg: m.volta.pg }); else desenha(); };
  AC['corrige-ok'] = async () => {
    const m = U.m, s = sessoes().find(x => x.id === m.id); if (!s) return; const r = pedidos(s, m.v); if (r.erro) { m.erro = r.erro; return desenha(); } if (!r.l.length) { m.erro = 'Nada mudou ainda.'; return desenha(); }
    /* sem o script novo, turno de outro dia só muda nome, turno e meta, do jeito de antes */
    const h = s.h || { id: s.id, maquina: s.maquina }, velho = s.h && !B.inteiro(s.id), g = velho && !apaga() ? await B.corrigeTurno(h, r.l[0].v) : await B.corrigeLinhas(h, r.l); if (U.m !== m) return; if (g.error) { m.erro = g.error.message; return desenha(); }
    const p = r.l.find(x => x.fn === 'corrigir_turno') || { v: {} }, ps = r.l.find(x => x.fn === 'passar_turno'), para = ps && (B.maquinas().find(x => x.id === ps.v.para) || {}).nome, tira = r.l.filter(x => x.fn === 'apagar_linha').length, fez = [p.v.operador && `agora é de ${primeiro(p.v.operador)}`, para && `${p.v.operador ? '' : 'agora está '}na ${para}`, p.v.meta_hora && `com meta de ${int(p.v.meta_hora)} por hora`].filter(Boolean); terminou(m, fez.length ? `Corrigido: ${fez.join(', ')}.` : tira === r.l.length ? `${plural(tira, 'linha apagada', 'linhas apagadas')}. Dá para desfazer em Fábrica, Planilha.` : 'Corrigido no app e na planilha.');
  };
  AC['corr-apaga'] = () => {
    const m = U.m, s = sessoes().find(x => x.id === m.id); if (!s) return; const cx = doTurno(s, 'historico_caixas', 'fechado_em').length;
    pergunta(`Apagar o turno de ${s.operador}?`, `${s.aberta ? 'A produção está aberta: a injetora fica livre na hora. ' : ''}Saem do app e da planilha ${plural(s.injetadas, 'injetada', 'injetadas')}${cx ? `, ${plural(cx, 'caixa', 'caixas')}` : ''} e as pausas dele. Dá para desfazer por três dias, em Fábrica, Planilha.`, 'Apagar', async () => { const r = await B.corrigeLinhas(s.h || { id: s.id, maquina: s.maquina }, [{ fn: 'apagar_turno', v: { turno: s.id, tx: `Turno da OP ${s.op}, ${s.operador}` } }]); if (r.error) return toast(r.error.message, 5000); toast('Turno apagado.', 4500); });
  };

  /* ---------- caixa que entrou na produção ----------
     Até 28/12 fechar a caixa também contava injetada. Quem digitou o total do turno na caixa deixou uma hora com número que não cabe nela. O Admin troca num toque, vendo a conta */
  K.caixasErradas = q => q.e.apontamentos_hora.map(a => ({ a, z: R.caixaErrada(q.e, a) })).filter(x => x.z);
  K.caixaNaHora = (q, x, m) => {
    const f = m.trocou; if (f && f.casa === m.casa) return `<div class="qh-tr ok">${ic('certo')}<p><b>Trocado por ${int(f.certo)}.</b> A etiqueta da caixa ${esc(f.num)} saiu com ${int(f.era)} peças, e agora são ${int(f.pecas)}.</p><button class="bt" data-ac="ver-caixa" data-id="${esc(f.cx)}">${ic('impressora')}Imprimir de novo</button></div>`;
    const r = K.caixasErradas(q).find(y => y.a.sessao_id === x.p.id && K.casaDa(q, y.a) === m.casa); if (!r) return ''; const { a, z } = r;
    return `<div class="qh-tr">${ic('alerta')}<p><b>Este ${int(a.injetadas)} veio da caixa ${esc(z.caixa.caixa_num)}, da versão antiga.</b> Foi digitado ${int(z.caixa.injetadas)}, que parece ser o total do turno: ${int(z.ja)} já estavam contadas, então nesta hora foram <b>${int(z.certo)}</b>.</p><button class="bt primario" data-ac="caixa-troca" data-maq="${q.id}" data-id="${esc(a.id)}">Trocar ${int(a.injetadas)} por ${int(z.certo)}</button><small>A caixa ${esc(z.caixa.caixa_num)} muda junto, de ${int(z.caixa.injetadas)} para ${plural(z.naCaixa, 'injetada', 'injetadas')} (${int(z.naCaixa * z.caixa.cavidades)} peças).</small></div>`;
  };
  AC['caixa-troca'] = async b => {
    const m = U.m, q = le(b.dataset.maq), a = q.e.apontamentos_hora.find(x => x.id === b.dataset.id), z = a && R.caixaErrada(q.e, a); if (!z) return desenha();
    const c = z.caixa, era = a.injetadas, eraCx = c.injetadas, cav = c.cavidades, muda = (tb, x, v, de, para) => ({ fn: 'mudar_linha', v: { tb, lid: x.id, v, tx: `${Ab.rotulo(tb, x)}: Injetadas de ${de} para ${para}` } });
    const r = await B.corrigeLinhas({ id: a.sessao_id, maquina: q.nome }, [muda('apontamentos_hora', a, Object.assign({ injetadas: z.certo }, z.ref === a.refugo ? {} : { refugo: z.ref }), era, z.certo), muda('historico_caixas', c, Object.assign({ injetadas: z.naCaixa }, z.refCaixa === c.refugo ? {} : { refugo: z.refCaixa }), eraCx, z.naCaixa)]);
    if (r.error) return toast(r.error.message, 5000); if (U.m === m && m) m.trocou = { casa: m.casa, certo: z.certo, cx: c.id, num: c.caixa_num, era: eraCx * cav, pecas: z.naCaixa * cav }; toast(`Trocado: ${int(era)} por ${int(z.certo)}, no app e na planilha.`, 4500); desenha();
  };
  /* do aviso do Admin direto para o quadradinho */
  AC['caixa-olha'] = b => { const [maq, id] = b.dataset.id.split('|'), q = le(maq), a = q.e.apontamentos_hora.find(x => x.id === id); A.sino = false; U.m = null; if (a) AC['hora-ver']({ dataset: { maq, id: K.casaDa(q, a) } }); };

  /* ---------- o que mudou depois de lançado, pela planilha ou pelo Admin ---------- */
  const quando = t => (R.meiaNoite(t) === R.meiaNoite(B.agora()) ? hm(t) : `${dm(t)}, ${hm(t)}`);
  /* produção que alguém lançou depois: o Admin abre, confere e, se precisar, corrige ou apaga. Aberta uma vez, sai do sino deste aparelho */
  const vistas = () => (memo.le('lancadas') || '').split(',').filter(Boolean); K.lancadas = () => { const v = vistas(), de = R.diaDaMaquina(B.agora()) - R.DIA; return B.mexidas().filter(m => m.q === 'lancou' && m.quem !== 'admin' && m.tr && m.t >= de && !v.includes(m.turno)); };
  AC['lanc-ver'] = b => { const id = b.dataset.id, v = vistas(), m = B.mexidas().find(x => x.turno === id); if (!v.includes(id)) memo.grava('lancadas', v.concat(id).slice(-30).join(',')); A.sino = false; abre('turno', { id, busca: m && m.tr ? R.diaDaMaquina(m.tr[0][0]) - R.DIA : null }); };
  K.mexidas = () => {
    const l = B.mexidas(), vis = l.slice(0, A.mxTudo ? 200 : 3); if (!l.length && !falta()) return '';
    return `<div class="bloco mx"><h2>Mudou depois de lançado</h2>${falta() ? `<p class="nota atencao">${ic('alerta')}<span>Mudar ou apagar na planilha ainda não muda o app: falta colar o script novo nela.</span></p>` : ''}
      ${vis.map(m => `<div class="mx-l"><i>${ic(m.q === 'apagou' ? 'lixo' : m.q === 'lancou' ? 'mais' : 'lapis')}</i><span class="it-tx"><b>${m.q === 'apagou' ? 'Apagou ' : m.q === 'lancou' ? 'Lançou ' : ''}${esc(m.q === 'apagou' || m.q === 'lancou' ? m.tx.charAt(0).toLowerCase() + m.tx.slice(1) : m.tx)}</b><span>${quando(m.t)}, ${{ planilha: 'pela planilha', operador: m.q === 'lancou' ? 'por um operador' : 'pelo operador, no tablet' }[m.quem] || 'pelo Admin'}, ${esc(curta(m.maquina))}</span></span>${m.q === 'lancou' ? (m.tr ? `<button class="bt" data-ac="lanc-ver" data-id="${esc(m.turno)}">Ver</button>` : '') : m.desfeito ? '<em class="tag">desfeito</em>' : m.era || (m.linhas && apaga()) ? `<button class="bt" data-ac="mx-desfaz" data-id="${esc(m.id)}">${ic('desfaz')}Desfazer</button>` : ''}</div>`).join('')}${l.length > vis.length ? `<button class="bt" data-ac="mx-tudo">Ver ${int(l.length - vis.length)} a mais</button>` : ''}</div>`;
  };
  AC['mx-tudo'] = () => { A.mxTudo = true; desenha(); };
  AC['mx-desfaz'] = async b => { const m = B.mexidas().find(x => x.id === b.dataset.id); if (!m) return; const r = await B.desfaz(m); toast(r.error ? r.error.message : 'Desfeito: voltou para o app e para a planilha.', 4500); desenha(); };

  void vai;
})();

/* ===================== central.js ===================== */
/* Etiqueta pela Central de Impressão da fábrica: o app põe o trabalho na fila e o PC da impressora imprime sozinho, sem abrir a janela de impressão.
   O endereço e a chave pública são os da Central. Quem deixa imprimir é a chave do espaço (esp_...): ela é digitada no Admin e fica na planilha, nas abas
   Ajustes e Listas, que só os aparelhos ligados leem. Nunca escreva essa chave aqui: este código é público. */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, { U, AC, ENT, desenha, kit: K } = window.Terminal, { $$, esc, hm, ic, toast, avisa, papel } = K, H = K.adm, { A, CFG, tit } = H;
  const ONDE = 'https://eeawgcggkzywvvexonfl.supabase.co', PUBLICA = 'sb_publishable_6T_7BNEd6temYb5ClQlyvg_zuCPq-pH', ACABOU = ['impresso', 'erro', 'cancelado', 'expirado'], CHAVE = /^esp_[0-9a-f]{40}$/i;
  Object.assign(K.T, { impressora: '<path d="M7 9V4h10v5"/><path d="M7 17H5a1.5 1.5 0 01-1.5-1.5v-5A1.5 1.5 0 015 9h14a1.5 1.5 0 011.5 1.5v5A1.5 1.5 0 0119 17h-2"/><path d="M7 14h10v6H7z"/>' });
  const cfg = () => B.tabela('impressao')[0] || {}, ligada = () => { const c = cfg(); return !!(c.liga && CHAVE.test(c.chave || '') && c.impressora); }, dorme = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- conversa com a Central ---------- */
  async function pede(nome, corpo) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 15000); let r, tx;
    try { r = await fetch(`${ONDE}/rest/v1/rpc/${nome}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: PUBLICA }, body: JSON.stringify(corpo), signal: c.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }); tx = await r.text(); }
    catch (e) { throw Object.assign(new Error(navigator.onLine === false ? 'Este aparelho está sem internet.' : 'A Central de Impressão não respondeu.'), { rede: true, partiu: navigator.onLine !== false }); } finally { clearTimeout(t); }
    let j = null; try { j = tx ? JSON.parse(tx) : null; } catch (e) { j = null; }
    if (!r.ok) throw new Error(r.status === 404 ? 'A Central de Impressão não está nesse endereço.' : (j && j.message) || `A Central de Impressão deu erro ${r.status}.`); return j;
  }
  /* a etiqueta vai como uma página do tamanho do papel, com o mesmo desenho da tela: as regras saem do próprio estilo do app */
  function pagina(d, larg, alt) {
    const regras = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch (e) { return []; } }).filter(x => x.selectorText && /(^|[\s,])\.pp\b/.test(x.selectorText) && !/#papel/.test(x.selectorText)).map(x => x.cssText).join('');
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Etiqueta ${esc(d.num)}</title><style>@page{size:${larg}mm ${alt}mm;margin:0}*{box-sizing:border-box;margin:0;padding:0}html,body{background:#fff}${regras}.pp{--u:${larg / 100}mm;width:${larg}mm;height:${Math.max(1, alt - 0.5)}mm}</style></head><body>${papel(d)}</body></html>`;
  }
  /* manda e acompanha até sair. 'conta' recebe cada mudança. A Central só diz "impresso" quando o trabalho sai da fila do Windows */
  async function imprime(d, c, conta) {
    let job; try { job = await pede('print_imprimir', { p_chave: c.chave, p_impressora: String(c.impressora), p_copias: 1, p_origem: 'Terminal de Produção', p_titulo: `Caixa ${d.num}, OP ${d.op}, ${d.peca}`, p_referencia: `${d.op}-${d.num}`, p_tipo: 'html', p_conteudo: pagina(d, c.larg, c.alt), p_largura_mm: c.larg, p_altura_mm: c.alt }); }
    catch (e) { return conta({ st: e.partiu ? 'duvida' : 'erro', tx: e.partiu ? 'Não deu para confirmar se ela saiu. Olhe na impressora antes de mandar de novo.' : e.message }); }
    if (!job || job.id == null) return conta({ st: 'erro', tx: 'A Central de Impressão respondeu diferente do esperado.' }); const t0 = Date.now(); let erros = 0; conta({ st: 'fila', job: job.id, tx: job.aviso || '' });
    while (Date.now() - t0 < 120000) {
      await dorme(Date.now() - t0 < 15000 ? 1200 : 3000); let s; try { s = await pede('print_status', { p_chave: c.chave, p_job_id: job.id }); erros = 0; } catch (e) { if (++erros < 5) continue; return conta({ st: 'duvida', tx: 'Ela foi para a fila, mas a Central parou de responder. Olhe na impressora.' }); }
      const st = s && s.status; if (st === 'impresso') return conta({ st: 'ok', tx: s.mensagem || '' }); if (ACABOU.includes(st)) return conta({ st: 'erro', tx: st === 'expirado' ? 'Ficou tempo demais na fila e não vai mais sair.' : st === 'cancelado' ? 'Foi cancelada no painel da Central.' : s.mensagem || 'A impressora recusou.' });
      conta({ st: 'fila', tx: (s && s.vencido) || Date.now() - t0 > 12000 ? 'O PC da impressora ainda não pegou a etiqueta. Veja se ele está ligado.' : '' });
    }
    conta({ st: 'duvida', tx: 'Continua na fila. Ela sai quando o PC da impressora voltar, se não demorar demais.' });
  }

  /* ---------- a janela da etiqueta ---------- */
  const idas = new Map(), idDe = m => m.cx || m.d.num, ocupada = i => !!i && (i.st === 'indo' || i.st === 'fila');
  function manda(m) {
    const id = idDe(m), d = m.d; if (ocupada(idas.get(id))) return; const i = { st: 'indo', tx: '', num: d.num, em: 0 }; idas.set(id, i); m.saiu = d.num; desenha();
    imprime(d, cfg(), x => {
      if (idas.get(id) !== i) return; const mudou = x.st !== i.st || x.tx !== i.tx; Object.assign(i, x); if (x.st === 'ok') i.em = B.agora(); if (!mudou) return; if (U.m && U.m.tipo === 'etiqueta' && idDe(U.m) === id) return desenha();
      if (x.st === 'ok') toast(`Etiqueta ${d.num} impressa.`); else if (x.st === 'erro' || x.st === 'duvida') toast(`Etiqueta ${d.num}: ${x.tx}`, 7000);
    }).catch(e => { console.error(e); Object.assign(i, { st: 'erro', tx: 'Algo deu errado ao montar a etiqueta.' }); desenha(); });
  }
  const recado = m => { const i = idas.get(idDe(m)); if (!i || i.num !== m.d.num) return ''; const cl = { ok: ' certo', erro: ' atencao', duvida: ' atencao', fila: i.tx ? ' atencao' : '' }[i.st] || '', tx = i.st === 'ok' ? `<b>Etiqueta ${esc(i.num)} impressa às ${hm(i.em)}.</b>${i.tx ? ' ' + esc(i.tx) : ''}` : i.st === 'erro' ? `<b>Não imprimiu.</b> ${esc(i.tx)}` : i.st === 'duvida' ? esc(i.tx) : i.st === 'fila' ? `<b>Na fila da impressora.</b> ${esc(i.tx)}` : '<b>Mandando para a impressora…</b>'; return `<p class="nota${cl}" role="status">${ic({ ok: 'certo', erro: 'alerta', duvida: 'alerta' }[i.st] || 'impressora')}<span>${tx}</span></p>`; };
  const botao = m => { const i = idas.get(idDe(m)), n = i && i.num === m.d.num ? i : null; return { tx: !n ? (m.lista ? 'Reimprimir' : 'Imprimir etiqueta') : n.st === 'indo' ? 'Mandando…' : n.st === 'fila' ? 'Na fila…' : n.st === 'ok' ? (m.lista ? 'Reimprimir' : 'Imprimir de novo') : 'Tentar de novo', off: ocupada(n), aqui: !!n && (n.st === 'erro' || n.st === 'duvida' || (n.st === 'fila' && !!n.tx)) }; };

  /* ---------- Admin, Ajustes, Impressão ----------
     Tudo se salva sozinho: a chave assim que é colada, a impressora quando é escolhida, o resto ao sair do campo. A.imp só tem o que está sendo digitado e ainda não foi salvo, nunca uma cópia
     do que já está: com esta tela aberta num computador, a chave pode ter sido trocada em outro. E o teste só sai depois de salvar: se ele imprimiu, está valendo para todos */
  CFG.splice(CFG.findIndex(c => c[0] === 'aparelhos'), 0, ['impressao', 'Impressão', 'A etiqueta sai direto na impressora, pela Central de Impressão.', '']);
  const CAMPOS = ['liga', 'chave', 'impressora', 'larg', 'alt'], aberta = () => A.imp || (A.imp = { v: {}, er: '', indo: null, mais: false, lista: null, ver: false, teste: null }), num = v => Number(String(v).replace(',', '.')), br = n => String(n).replace('.', ',');
  const agora = () => { const c = cfg(); return { liga: !!c.liga, chave: c.chave || '', impressora: c.impressora || '', larg: c.larg || 100, alt: c.alt || 70 }; }, naTela = k => { const d = aberta(), v = agora()[k]; return k in d.v ? d.v[k] : k === 'larg' || k === 'alt' ? br(v) : v; };
  const achaChave = x => (/\besp_[0-9a-f]{40}\b/i.exec(x) || [''])[0], falta = c => (!CHAVE.test(c.chave || '') ? 'Falta colar a chave do espaço.' : !c.impressora ? 'Falta escolher a impressora.' : '');
  /* o que já está salvo mais o que foi digitado. O que está errado fica na tela, com o motivo, e não vai. Campo apagado não apaga o que está salvo: para parar de imprimir por aqui existe a chave de ligar */
  function junta() {
    const d = aberta(), v = agora(), vai = [], tinha = !falta(v); let er = ''; const nao = tx => { er = er || tx; };
    if ('chave' in d.v) { const x = String(d.v.chave).trim(), ch = achaChave(x); if (ch) { v.chave = ch; vai.push('chave'); } else if (!x) delete d.v.chave; else nao(/…|\.\.\./.test(x) || (/^esp_/i.test(x) && x.length < 44) ? 'Essa é só o começo da chave. A inteira tem 44 letras e números, e aparece quando você cria o espaço ou pede Nova chave no painel.' : 'Essa não parece a chave de um espaço: ela começa com esp_ e tem 44 letras e números.'); }
    if ('impressora' in d.v) { const x = String(d.v.impressora).trim(); if (/;/.test(x)) nao('O número da impressora não leva ponto e vírgula.'); else if (!x) delete d.v.impressora; else { v.impressora = x; vai.push('impressora'); } }
    for (const [k, a, b] of [['larg', 30, 210], ['alt', 20, 300]]) if (k in d.v) { const n = num(d.v[k]); if (n >= a && n <= b) { v[k] = n; vai.push(k); } else nao('Confira o tamanho da etiqueta: largura de 30 a 210 mm e altura de 20 a 300 mm.'); }
    /* ligar espera a chave e a impressora. E quando as duas ficam prontas pela primeira vez, já liga */
    if ('liga' in d.v) { if (!d.v.liga || !falta(v)) { v.liga = d.v.liga; vai.push('liga'); } } else if (!tinha && !falta(v)) v.liga = true;
    return { v, vai, er };
  }
  /* salvo por um app ou por um script de antes, está numa aba só: a próxima vez que alguém salvar escreve nas duas */
  const soUma = () => { const c = cfg(); return B.script >= 6 && c.salvo && c.copias < 2; };
  /* uma gravação por vez. O que mudar enquanto ela vai entra na seguinte. Devolve se está tudo salvo */
  function salva() {
    const d = aberta(); if (d.indo) { d.mais = true; return d.indo; }
    const vai = async () => {
      for (;;) {
        d.mais = false; const j = junta(), era = agora(); d.er = j.er; if (!soUma() && CAMPOS.every(k => j.v[k] === era[k])) { for (const k of j.vai) delete d.v[k]; return !j.er; }
        const foi = {}; for (const k of j.vai) foi[k] = d.v[k]; const r = await B.from('impressao').update(j.v).eq('id', 1); if (r.error) { d.er = `Não salvou. ${r.error.message}`; return false; }
        for (const k in foi) if (d.v[k] === foi[k]) delete d.v[k]; if ('chave' in foi && !agora().impressora) lista(); if (!d.mais) return !j.er;
      }
    };
    d.indo = vai().catch(e => { console.error(e); d.er = 'Não salvou. Tente de novo.'; return false; }).then(ok => { d.indo = null; desenha(); return ok; }); desenha(); return d.indo;
  }
  async function lista() { const d = aberta(); d.lista = 'Buscando as impressoras deste espaço…'; desenha(); try { const r = await pede('print_listar_impressoras', { p_chave: agora().chave }); d.lista = Array.isArray(r) && r.length ? r : 'Este espaço ainda não tem impressora marcada no painel.'; } catch (e) { d.lista = e.message; } desenha(); }
  const TESTE = () => ({ peca: 'TESTE', material: '', num: '00', operador: 'TESTE DE IMPRESSAO', qtd: 0, em: B.agora(), op: '0000', lote: '0000', arame: '0000' });
  H.impressao = () => {
    const d = aberta(), c = agora(), t = d.teste, liga = naTela('liga'), fa = falta(c), linha = (tx, s, campo) => `<label class="ls-l"><span class="ls-t"><b>${tx}</b><small>${s}</small></span>${campo}</label>`, nota = (cl, i, tx) => `<p class="nota${cl}" role="status">${ic(i)}<span>${tx}</span></p>`;
    const st = d.indo ? nota('', 'impressora', '<b>Salvando…</b>') : d.er ? `<p class="erro" role="alert">${esc(d.er)}</p>` : fa ? nota(' atencao', 'alerta', `<b>Ainda não imprime direto.</b> ${fa}`) : c.liga ? nota(' certo', 'certo', `<b>Salvo e ligado.</b> O botão Imprimir manda para a impressora ${esc(c.impressora)} em todos os aparelhos.`) : nota('', 'impressora', '<b>Salvo, mas desligado.</b> A etiqueta abre na janela de impressão de cada aparelho.');
    return `<form class="mts imp" data-form="impressao"><div class="ls"><div class="ls-l"><span class="ls-t"><b>Imprimir direto na impressora</b><small>O botão Imprimir manda a etiqueta pela Central, sem abrir a janela do aparelho</small></span><button type="button" class="swt${liga ? ' on' : ''}" role="switch" aria-checked="${liga}" aria-label="Imprimir direto na impressora" data-ac="imp-liga"><i></i></button></div>
      ${linha('Chave do espaço', CHAVE.test(c.chave) && !('chave' in d.v) ? `Salva, termina em ${esc(c.chave.slice(-4))}. Para trocar, cole a nova por cima` : 'Está no painel da Central, em Espaços e chaves. Colou, ela já fica salva', `<span class="mt-c imp-ch"><input id="imp-chave" type="text"${d.ver ? '' : ' class="oculta"'} autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore placeholder="esp_…" data-in="imp" data-k="chave" value="${esc(naTela('chave'))}"><button type="button" class="bt fino" data-ac="imp-ver">${d.ver ? 'Esconder' : 'Mostrar'}</button></span>`)}
      ${linha('Impressora', 'O número dela no painel. Tem que estar marcada nesse espaço', `<span class="mt-c"><input id="imp-impressora" type="text" inputmode="numeric" autocomplete="off" maxlength="40" placeholder="nº" data-in="imp" data-k="impressora" value="${esc(naTela('impressora'))}"><button type="button" class="bt fino" data-ac="imp-lista">Ver impressoras</button></span>`)}
      ${d.lista ? `<div class="imp-l">${typeof d.lista === 'string' ? `<p class="dica">${esc(d.lista)}</p>` : d.lista.map(p => `<button type="button" class="escolha${String(p.codigo) === String(naTela('impressora')).trim() ? ' sel' : ''}" data-ac="imp-esta" data-id="${esc(p.codigo)}">${esc(p.rotulo || p.nome || p.codigo)}<span>${esc(p.codigo)}, ${p.online ? 'PC ligado' : 'PC sem sinal'}${p.agente ? `, ${esc(p.agente)}` : ''}</span></button>`).join('')}</div>` : ''}
      ${linha('Tamanho da etiqueta', 'Largura e altura do papel. Tem que ser o mesmo configurado na impressora', `<span class="mt-c"><input id="imp-larg" type="text" inputmode="decimal" autocomplete="off" maxlength="5" aria-label="Largura em milímetros" data-in="imp" data-k="larg" value="${esc(naTela('larg'))}">×<input id="imp-alt" type="text" inputmode="decimal" autocomplete="off" maxlength="5" aria-label="Altura em milímetros" data-in="imp" data-k="alt" value="${esc(naTela('alt'))}">mm</span>`)}</div>
      ${st}${t ? nota(t.st === 'ok' ? ' certo' : t.st === 'erro' || t.st === 'duvida' || t.tx ? ' atencao' : '', t.st === 'ok' ? 'certo' : t.st === 'erro' || t.st === 'duvida' ? 'alerta' : 'impressora', t.st === 'ok' ? '<b>O teste saiu da fila e foi para a impressora.</b> Confira no papel se nada ficou cortado.' : t.st === 'erro' ? `<b>O teste não saiu.</b> ${esc(t.tx)}` : t.st === 'indo' ? '<b>Mandando o teste…</b>' : t.st === 'fila' ? `<b>Teste na fila.</b> ${esc(t.tx)}` : esc(t.tx)) : ''}
      <div class="sec-bt"><button class="bt primario" type="submit" ${d.indo ? 'disabled' : ''}>Salvar</button><button type="button" class="bt" data-ac="imp-teste" ${d.indo || (t && (t.st === 'indo' || t.st === 'fila')) ? 'disabled' : ''}>${ic('impressora')}Imprimir teste</button></div><p class="dica">A chave fica ${B.script >= 6 ? 'nas abas Ajustes e Listas' : 'na aba Listas'} da planilha e só vai para os aparelhos ligados. Ela não vai para o GitHub.</p></form>`;
  };
  ENT.imp = (v, el) => { const d = aberta(), k = el.dataset.k; d.v[k] = v; d.er = ''; if (k === 'chave' && achaChave(v)) salva(); };
  /* saiu do campo, salva. A tela se refaz com o cursor dentro dele: só conta se ele não voltou para o mesmo lugar */
  document.addEventListener('focusout', ev => { const el = ev.target; if (!el.dataset || el.dataset.in !== 'imp') return; setTimeout(() => { const f = document.activeElement, d = A.imp; if (d && !(f && f.id === el.id) && el.dataset.k in d.v) salva(); }, 150); });
  Object.assign(AC, {
    'imp-liga': () => { aberta().v.liga = !naTela('liga'); salva(); }, 'imp-ver': () => { const d = aberta(); d.ver = !d.ver; desenha(); }, 'imp-esta': b => { aberta().v.impressora = b.dataset.id; salva(); },
    async 'imp-lista'() { const d = aberta(); await salva(); if (!CHAVE.test(agora().chave)) { d.er = d.er || 'Cole a chave do espaço primeiro.'; return desenha(); } lista(); },
    async 'imp-teste'() {
      const d = aberta(); if (!(await salva())) return; const c = agora(); d.er = falta(c); if (d.er) return desenha();
      d.teste = { st: 'indo', tx: '' }; desenha(); imprime(TESTE(), c, x => { d.teste = Object.assign({}, d.teste, x); if (A.imp === d) desenha(); }).catch(e => { console.error(e); d.teste = { st: 'erro', tx: 'Algo deu errado ao montar a etiqueta.' }; desenha(); });
    }
  });
  document.addEventListener('submit', async ev => { if (ev.target.dataset.form !== 'impressao') return; ev.preventDefault(); const nada = CAMPOS.every(k => !(k in aberta().v)) && !soUma(); if (await salva()) toast(falta(agora()) || (nada ? 'Já está tudo salvo.' : 'Salvo para todos os aparelhos.')); });
  K.central = { ligada, manda, recado, botao, cfg, pagina };
})();

/* ===================== coleta.js ===================== */
/* Coleta de parâmetros, na tela do Responsável. Os mesmos campos do formulário, na mesma ordem, uma linha na planilha por coleta, em volta da injetora em 3D.
   Injetora, ferramenta, matéria-prima, cavidades, período e operador vêm da produção que está rodando. Os números a pessoa lê na máquina e digita:
   a tela mostra o que era na última vez, mas não preenche sozinha, para a coleta não virar cópia da anterior. */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, P = window.Parametros, Ab = window.Abas, { U, AC, TELAS, JAN, ENT, DES, le, desenha, vai, kit: K } = window.Terminal, MIN = R.MIN;
  const { $, esc, int, dec, hm, hmd, primeiro, plural, ic, letra, cab, janela, erro, toast, abre, abreTec, turnosDeAgora, memo } = K, nBr = P.nBr;
  Object.assign(K.T, { painelMaq: '<rect x="3.5" y="4" width="17" height="12.5" rx="2.5"/><path d="M7.5 12.5v-2M12 12.5V7.5M16.5 12.5v-3.5M9 20h6"/>', camera: '<path d="M4 7.5h3.2L9 5h6l1.8 2.5H20A1.5 1.5 0 0121.5 9v9A1.5 1.5 0 0120 19.5H4A1.5 1.5 0 012.5 18V9A1.5 1.5 0 014 7.5z"/><circle cx="12" cy="13" r="3.8"/>', imagem: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4.5 17.5l5-4.5 3.5 3 2.5-2 4 3.5"/>' });

  /* ---------- o que já foi coletado ---------- */
  const coletas = id => (B.visao(id).parametros || []).slice().sort((a, b) => R.ms(a.coletado_em) - R.ms(b.coletado_em));
  /* vale para a produção de agora: a mesma pessoa, ou o mesmo turno do mesmo dia na mesma ordem */
  const feita = q => { const s = q.s; if (!s) return null; const dia = R.diaDe(s); return coletas(q.id).filter(p => p.sessao_id === s.id || (p.turno_id === s.turno_id && p.op === s.op && R.diaDoTurno(p.turno_id, R.ms(p.coletado_em)) === dia)).pop() || null; };
  const falta = q => !!q.s && !q.conserto && !feita(q), faltam = qs => qs.filter(falta).length;
  const antesDe = c => { const l = coletas(c.maq).filter(p => p.ferramenta === c.ferr); return l.filter(p => p.material === c.mat).pop() || l.pop() || null; };

  /* ---------- o ideal da peça e como a coleta ficou perto dele ----------
     O ideal vale o da hora da coleta: ele fica gravado junto, e a coleta de ontem não muda de nota porque a fábrica melhorou hoje */
  const cfg = () => Object.assign({}, P.CFG, B.tabela('par_cfg')[0], { ref: (B.tabela('metas')[0] || Ab.METAS).ref }), reguas = () => B.maquinas().map(m => B.visao(m.id).regua), minhaRegua = c => { const id = c.maq || B.idDe(c.maquina); return id ? B.visao(id).regua : null; };
  const idealDe = (c, fora, cf) => P.referencia(reguas(), minhaRegua(c), c, c.op ? K.ordem(c.op) : null, cf || cfg(), fora);
  const notaDe = c => { const ref = P.limpo(c.ideal) || idealDe(c, c.id); return Object.assign(P.julga(c, ref, cfg()), { ref }); };
  const COR = { boa: 'ok', atencao: 'avi', ruim: 'rui' }, selo = n => (n ? `<span class="selo ${COR[n]}">${P.NOTA[n]}</span>` : '<span class="selo">Aprendendo</span>');
  /* quantas coletas boas a peça já tem das que precisa. A do turno que ainda está aberto conta aqui, e só ensina quando ele fecha */
  const progresso = r => { const m = cfg().min, j = r.n + (r.abertas || 0); return j >= m ? `${m} de ${m}, falta o turno fechar` : `${j} de ${m}`; };
  /* a dica para quem coleta: ciclo e peso das melhores coletas da peça, os outros de como esta injetora estava quando rodou melhor. Nunca preenche sozinho:
     confirmar o recomendado sem olhar a máquina faria o histórico virar cópia dele mesmo */
  const recomenda = (k, ref) => { const v = ref.v[k.k]; if (v == null) return null; const res = P.RESULTADO.includes(k.k), ord = res && ref.de === 'ordem'; return { v: k.op ? v : `${nBr(k.k === 'peso' ? Math.round(v) : v)}${k.un ? ' ' + k.un : ''}`, curto: ord ? 'pela ordem' : 'recomendado', de: ord ? 'pelo que está na ordem' : res ? `das ${ref.n} coletas boas desta peça` : `das melhores coletas desta injetora` }; };
  const motivos = nt => (nt.porque.length ? `<ul>${nt.porque.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  const deOnde = r => (r.de === 'historico' ? `Ideal tirado de ${r.n} coletas boas desta peça${r.nm ? `, ${r.nm} delas nesta injetora` : ''}.` : `Aprendendo esta peça: ${progresso(r)}${r.n + (r.abertas || 0) >= cfg().min ? '' : ' coletas boas'}. ${r.v.peso ? 'Por enquanto só o peso é comparado, com o da ordem.' : 'O ideal aparece quando completar.'}`);
  const agora = c => ({ maq: c.maq, ferramenta: c.ferr, material: c.mat, cavidades: c.cav, op: c.op, v: c.v, analise: c.analise, liberado: c.lib });

  /* ---------- rascunho: se a página recarregar no meio, as respostas não se perdem ----------
     A foto é pesada para ir junto: fica na memória do aparelho (guarda.js), uma por injetora, até a coleta ser salva */
  const chave = id => 'col-' + id, VALE = 3 * 60 * MIN, comecou = r => Object.keys(r.v || {}).length + (r.analise || []).length > 0 || !!(r.foto || r.temFoto || r.lib || r.prot || r.obs);
  function rascunho(id) { try { const r = JSON.parse(memo.le(chave(id)) || 'null'); return r && Date.now() - r.t < VALE && comecou(r) ? r : null; } catch (e) { return null; } }
  const guarda = () => { const c = U.col; if (c) memo.grava(chave(c.maq), JSON.stringify(Object.assign({}, c, { foto: null, temFoto: !!(c.foto || c.temFoto), pede: '', t: Date.now() }))); };

  /* ---------- lista das injetoras ---------- */
  function lista(qs) {
    if (!arq3) (window.requestIdleCallback || setTimeout)(busca3, { timeout: 2500 }); /* deixa o arquivo da máquina pronto antes de alguém abrir a coleta */
    const ordem = q => (falta(q) ? 0 : q.s ? 1 : 2), esperando = B.fotos.length;
    return `<div class="cos" data-rola="cos">${esperando ? `<p class="nota${B.fotoErro ? ' atencao' : ''}">${ic(B.fotoErro ? 'alerta' : 'imagem')}<span><b>${plural(esperando, 'foto esperando', 'fotos esperando')} para subir.</b> ${B.fotoErro ? esc(B.fotoErro) : 'Vai sozinha, em segundo plano.'}</span></p>` : ''}
      ${qs.slice().sort((a, b) => ordem(a) - ordem(b)).map(q => {
        const s = q.s, f = feita(q), u = coletas(q.id).pop(), r = rascunho(q.id), st = falta(q) ? 'falta' : f ? 'feita' : 'nada', diz = st === 'falta' ? `Falta coletar${q.s.trechos.length > 1 || B.visao(q.id).producoes_ativas.length > 1 ? ` com ${esc(primeiro(s.operador))}` : ''}` : f ? `Coletado às ${hm(R.ms(f.coletado_em))}${f.quem ? `, por ${esc(primeiro(f.quem))}` : ''}` : q.conserto ? 'Em manutenção' : 'Ninguém produzindo';
        return `<article class="co ${st}"><span class="co-ic">${ic(st === 'falta' ? 'painelMaq' : st === 'feita' ? 'certo' : 'desliga')}</span><div class="co-tx"><b>${esc(q.nome)}${f ? selo(notaDe(f).geral) : ''}</b><strong>${diz}</strong><span>${s ? `${letra(s.turno_id)}${esc(s.peca)}, ${esc(s.material)}, ${plural(s.cavidades, 'cavidade', 'cavidades')}` : u ? `Última: ${esc(u.ferramenta)}, ${hmd(R.ms(u.coletado_em))}` : 'Nenhuma coleta ainda'}</span></div>
          <div class="co-bt"><button class="bt${st === 'falta' ? ' primario' : ''}" data-ac="col-nova" data-id="${q.id}">${r ? `Continuar${Object.keys(r.v).length ? `, ${Object.keys(r.v).length} de ${P.CAMPOS.length}` : ''}` : st === 'feita' ? 'Coletar de novo' : 'Coletar'}</button>${u ? `<button class="bt" data-ac="col-ver" data-id="${q.id}">Ver ${coletas(q.id).length > 1 ? 'as últimas' : 'a última'}</button>` : ''}</div></article>`; }).join('')}</div>`;
  }

  /* ---------- a coleta ---------- */
  function base(id) {
    const q = le(id), s = q.s, t = turnosDeAgora(q.t).map(x => x.id), resp = B.tabela('responsaveis'), eu = B.resp ? B.resp.nome : memo.le('coletor'), daqui = resp.filter(r => t.includes(r.turno_id));
    return { maq: id, sessao: s ? s.id : null, turno: s ? s.turno_id : t[t.length - 1] || R.TURNOS[0].id, op: s ? s.op : '', operador: s ? s.operador : '', ferr: s ? s.peca : '', mat: s ? s.material : '', cav: s ? s.cavidades : 0, v: {}, analise: [], prot: '', bate: '', alterado: false, lib: '', obs: '', quem: resp.some(r => r.nome === eu) ? eu : daqui.length === 1 ? daqui[0].nome : '', foto: null, semFoto: false, pq: [], pqt: '', pede: '', et: 'todas' };
  }
  /* o que ainda falta, na ordem do formulário */
  const PASSOS = [['base', c => c.ferr && c.mat && c.cav > 0]].concat(P.CAMPOS.map(k => [k.k, c => c.v[k.k] != null]), [['analise', c => c.analise.length], ['foto', c => c.foto || c.semFoto], ['lib', c => c.lib], ['prot', c => c.prot], ['bate', c => c.bate === 'sim'], ['quem', c => c.quem || !B.tabela('responsaveis').length]]);
  const faltaEm = c => PASSOS.filter(([, f]) => !f(c)).map(x => x[0]);
  const defeitos = () => [P.SEM_DEFEITO].concat(B.tabela('motivos').filter(m => m.categoria === 'refugo' && !['Sem Refugo', 'Outro'].includes(m.texto)).sort((a, b) => a.ordem - b.ordem).map(m => m.texto));
  const escolha = (ac, l, sel) => `<div class="escolhas">${l.map(x => { const [id, tx, sub] = [].concat(x), on = [].concat(sel).includes(id); return `<button class="escolha${on ? ' sel' : ''}" data-ac="${ac}" data-id="${esc(id)}" aria-pressed="${on}">${esc(tx || id)}${sub ? `<span>${esc(sub)}</span>` : ''}</button>`; }).join('')}</div>`;
  const parte = (c, id, tit, corpo) => `<div class="cp-b${c.pede === id ? ' pede' : ''}" data-passo="${id}"><h3>${tit}</h3>${corpo}</div>`;
  /* ---------- a coleta: a máquina é o formulário ----------
     Os 17 números continuam na ordem de sempre, divididos pela parte da injetora onde cada um manda. A máquina em 3D mostra a parte e o que o número muda;
     o teclado mora embaixo dela, na mesma tela. Sem 3D no aparelho, ficam as mesmas partes e o mesmo teclado, só sem o desenho */
  const ETAPAS = [
    { id: 'injecao', t: 'Injeção', nome: 'Injeção e vulcanização', ks: ['vel_inj', 'pres_inj', 'pres_rec', 'tempo_rec', 'vulc'] }, { id: 'dosagem', t: 'Dosagem', ks: ['dosagem', 'vel_dos', 'ctrl_dos', 'tempo_dos'] }, { id: 'placas', t: 'Placas', nome: 'Placas e molde', ks: ['temp_sup', 'temp_inf', 'cunhagem', 'ventila'] },
    { id: 'ciclo', t: 'Ciclo', ks: ['comuta', 'tempo_inj', 'ciclo'] }, { id: 'peca', t: 'Peça', ks: ['peso'], ps: ['analise', 'foto'] }, { id: 'fim', t: 'Liberação', ks: [], ps: ['lib', 'prot', 'bate', 'quem'] }
  ].map(e => Object.assign({ nome: e.t, ps: [] }, e)), daEtapa = id => ETAPAS.find(e => e.id === id) || null, etapaDe = k => ETAPAS.find(e => e.ks.includes(k) || e.ps.includes(k)) || null, itensDe = e => e.ks.concat(e.ps).filter(k => k !== 'quem' || B.tabela('responsaveis').length);
  const CURTO = { vel_inj: 'Velocidade', pres_inj: 'Pressão de injeção', pres_rec: 'Recalque', tempo_rec: 'Tempo de recalque', vulc: 'Vulcanização', dosagem: 'Dosagem', vel_dos: 'Rosca', ctrl_dos: 'Controle', tempo_dos: 'Tempo de controle', temp_sup: 'Placa superior', temp_inf: 'Placa inferior', cunhagem: 'Cunhagem', ventila: 'Ventilação', comuta: 'Comutação', tempo_inj: 'Tempo de injeção', ciclo: 'Ciclo', peso: 'Peso' };
  /* o que cada número faz, numa linha. Onde a máquina manda e a gente não tem certeza, fica sem */
  const FAZ = {
    vel_inj: 'A rapidez com que o pistão empurra a borracha para o molde.', pres_inj: 'A força que empurra a borracha até encher as cavidades.', pres_rec: 'A força que segura a borracha no molde depois de encher.', tempo_rec: 'Por quanto tempo o pistão continua segurando.', vulc: 'O tempo de molde fechado e quente, até a borracha curar.',
    dosagem: 'Quanta borracha a rosca deixa pronta para a próxima injetada.', vel_dos: 'A rapidez com que a rosca gira para encher a câmara.', temp_sup: 'A placa que aquece o molde por cima.', temp_inf: 'A placa que aquece o molde por baixo.', cunhagem: 'O molde fica quase fechado, recebe a borracha e só depois aperta.', ventila: 'Quantas vezes o molde abre um pouco para o ar sair.',
    comuta: 'O ponto em que a injeção vira recalque.', tempo_inj: 'Quanto tempo o pistão leva para injetar.', ciclo: 'A volta completa: fecha, injeta, cura e abre.'
  };
  const comUn = (k, v) => (k.op ? v : `${nBr(v)}${k.un ? ' ' + k.un : ''}`), longe = (k, v, ref) => { const i = ref.v[k.k]; if (k.op || i == null || v == null) return ''; const d = v - i, a = Math.abs(d), n = P.RESULTADO.includes(k.k) ? Math.round(a) : Math.round(a * 10 ** (k.dec || 0)) / 10 ** (k.dec || 0); return n ? `${nBr(n)}${k.un ? ' ' + k.un : ''} ${d > 0 ? 'acima' : 'abaixo'}` : ''; };

  /* ---------- a máquina na tela ----------
     Um desenho só, que vai e volta para o lugar dele toda vez que a tela é refeita. O arquivo é grande: só é buscado quando alguém abre a coleta */
  let m3 = null, sem3d = false, indo3 = null, arq3 = null, perdas = 0, palco = null, rot = { chave: '', l: [] };
  /* sem 3D no aparelho, nem busca o arquivo */
  function tem3d() { if (sem3d) return false; if (tem3d.sim) return true; try { const g = document.createElement('canvas').getContext('webgl2'); if (g) { const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return (tem3d.sim = true); } } catch (e) { /* aparelho antigo */ } sem3d = true; return false; }
  const busca3 = () => arq3 || (arq3 = new Promise(ok => { if (!tem3d()) return ok(false); if (window.Maquina3D) return ok(true); const s = document.createElement('script'); s.src = 'maquina.js'; s.onload = () => ok(!!window.Maquina3D); s.onerror = () => ok(false); document.head.appendChild(s); }));
  function carrega3() {
    if (m3 || indo3 || !tem3d()) return; const desiste = () => { sem3d = true; if (U.tela === 'coleta') desenha(true); };
    indo3 = busca3().then(async ok => {
      if (!ok) return desiste(); try { await Promise.all([700, 600].map(p => document.fonts.load(`${p} 40px Outfit`))); } catch (e) { /* sem a fonte, usa a do aparelho */ }
      try { const s = $('#vb-logo'), g = $('#vb-g'); m3 = window.Maquina3D.cria({ logo: s ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 898.8 102.1" width="1024" height="116"><defs>${g ? g.outerHTML : ''}</defs>${s.innerHTML}</svg>` : null }); } catch (e) { return desiste(); }
      /* tablet que dormiu pode perder o desenho: monta outro. Se perde toda hora, segue sem ele */
      m3.perdeu = () => { const x = m3; x.perdeu = null; m3 = indo3 = null; if (palco) palco.remove(); palco = null; rot = { chave: '', l: [] }; try { x.fim(); } catch (e) { /* já se foi */ } if (++perdas > 5) return desiste(); setTimeout(() => { if (U.tela === 'coleta') desenha(true); }, 400); };
      descansa(); m3.aoQuadro(poeRotulos); if (U.tela === 'coleta') { const x = $('[data-d="maq3"]'); if (x) prende(x); }
    });
  }
  /* com uma câmera aberta a máquina fica parada: sobra memória e processador para a foto */
  const calma = matchMedia('(prefers-reduced-motion: reduce)'), descansa = () => { if (m3) m3.parado(calma.matches || !!U.cam || !!U.menu || !!(ped && !ped.passou)); };
  function montaPalco() {
    palco = document.createElement('div'); palco.className = 'm3 nova'; setTimeout(() => palco && palco.classList.remove('nova'), 700); palco.innerHTML = `<div class="m3-rts"></div><p class="m3-fala" role="status"></p><button class="m3-tudo" data-ac="col-inteira" aria-label="Ver a máquina inteira">${ic('voltaMaq')}</button>`; let ini = null;
    let girou = false; palco.addEventListener('pointerdown', ev => { if (ev.target.closest('button')) return; girou = false; ini = { x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY }; try { palco.setPointerCapture(ev.pointerId); } catch (e) { /* sem captura, o giro para na borda */ } });
    palco.addEventListener('pointermove', ev => { if (!ini || !m3) return; if (!girou && Math.hypot(ev.clientX - ini.x, ev.clientY - ini.y) < 8) return; girou = true; m3.gira(ev.clientX - ini.lx, ev.clientY - ini.ly); ini.lx = ev.clientX; ini.ly = ev.clientY; });
    for (const e of ['pointerup', 'pointercancel']) palco.addEventListener(e, () => { ini = null; });
    /* no iPhone, arrastar a partir da beirada é voltar de tela. Em cima da máquina, é girar */
    palco.addEventListener('touchstart', ev => { const x = ev.touches[0].clientX; if ((x < 30 || x > innerWidth - 30) && !ev.target.closest('button')) ev.preventDefault(); }, { passive: false });
    /* no clique, e não ao levantar o dedo: a tela muda na hora, e o clique que vem depois cairia no que apareceu embaixo do dedo */
    palco.addEventListener('click', ev => { if (girou || ev.target.closest('button') || !m3 || !U.col || (U.tec && U.tec.dentro)) return; const r = palco.getBoundingClientRect(), z = m3.toca(ev.clientX - r.left, ev.clientY - r.top); if (z) irPara(z); });
  }
  K.T.voltaMaq = '<path d="M4 9V5.5A1.5 1.5 0 015.500 4H9M15 4h3.500A1.500 1.500 0 0120 5.500V9M20 15v3.500a1.500 1.500 0 01-1.500 1.500H15M9 20H5.500A1.500 1.500 0 014 18.500V15"/>';
  function prende(x) { if (!m3) { carrega3(); return; } if (!palco) montaPalco(); if (palco.parentNode !== x) x.appendChild(palco); /* parte da coleta sem a máquina na tela: ela para de desenhar */ if (!x.clientHeight) return m3.solta(); ajusta3(); m3.anexa(palco); }
  DES.maq3 = x => { x._h = ''; if (U.col) prende(x); return ''; };
  /* de que lado da máquina fica o rótulo de cada parte */
  const DIREITA = new Set(['e:injecao', 'e:ciclo', 'e:peca', 'vel_inj', 'pres_inj', 'pres_rec', 'comuta', 'tempo_inj', 'temp_sup', 'vulc', 'ventila', 'peso', 'tempo_rec', 'ciclo']), SOBE = { 'e:dosagem': 74, 'e:injecao': 58, 'e:peca': 66 }, ESQ_FIM = new Set(['vulc', 'temp_inf', 'tempo_rec', 'tempo_inj', 'comuta', 'ventila']);
  function rotula(l, margem) {
    m3.recua(margem); const chave = JSON.stringify(l); if (chave === rot.chave) return; const cx = $('.m3-rts', palco); cx.innerHTML = l.map(r => `<i class="m3-fio"></i><i class="m3-pt ${r.cl || ''}"></i><${r.ac ? `button data-ac="${r.ac}" data-id="${r.id}"` : 'span'} class="m3-rt ${r.cl || ''}">${r.tx}</${r.ac ? 'button' : 'span'}>`).join('');
    const e = [...cx.children]; rot = { chave, l: l.map((r, i) => ({ k: r.k, dir: r.esq ? false : DIREITA.has(r.k), sobe: SOBE[r.k] || 0, fio: e[i * 3], pt: e[i * 3 + 1], el: e[i * 3 + 2], w: e[i * 3 + 2].offsetWidth, h: e[i * 3 + 2].offsetHeight })) };
  }
  function poeRotulos() {
    if (!rot.l.length || !palco) return; const W = palco.clientWidth, H = palco.clientHeight, M = 14, enc = Math.min(1, H / 640); for (const r of rot.l) { const [x, y] = m3.ponto(r.k); r.x = x; r.y = y; }
    for (const d of [false, true]) { const l = rot.l.filter(r => r.dir === d).sort((a, b) => a.y - b.y); let y = M; for (const r of l) { r.ry = Math.max(y, Math.min(H - M - r.h, r.y - r.h / 2 - r.sobe * enc - (l.length === 1 && !r.sobe ? 18 : 0))); y = r.ry + r.h + 9; } let b = H - M; for (const r of l.slice().reverse()) { r.ry = Math.min(r.ry, b - r.h); b = r.ry - 9; } }
    for (const r of rot.l) {
      const rx = r.dir ? Math.min(W - M - r.w, Math.max(r.x + 46, W * 0.6)) : Math.max(M, Math.min(r.x - 46 - r.w, W * 0.4 - r.w)), x1 = r.dir ? rx : rx + r.w, y1 = r.ry + r.h / 2, dx = r.x - x1, dy = r.y - y1; r.el.style.transform = `translate(${rx.toFixed(1)}px,${r.ry.toFixed(1)}px)`; r.pt.style.transform = `translate(${r.x.toFixed(1)}px,${r.y.toFixed(1)}px)`;
      r.fio.style.width = `${Math.hypot(dx, dy).toFixed(1)}px`; r.fio.style.transform = `translate(${x1.toFixed(1)}px,${y1.toFixed(1)}px) rotate(${Math.atan2(dy, dx).toFixed(4)}rad)`;
    }
  }
  let calaT = null; const fala = (tx, cl) => { if (!palco) return; const e = $('.m3-fala', palco); e.textContent = tx; e.className = `m3-fala vis ${cl || ''}`; clearTimeout(calaT); calaT = setTimeout(() => e.classList.remove('vis'), 3200); };
  /* conta para a máquina o que está na tela: em que parte olhar, o número de agora, o recomendado e o que ficou fora dele */
  function ajusta3() {
    const c = U.col; if (!c || !m3 || !palco) return; const q = le(c.maq), tec = U.tec && U.tec.dentro ? U.tec : null, et = c.et || 'todas', cf = cfg(), a0 = agora(c), ref = c.ferr ? idealDe(a0) : { n: 0, de: '', v: {} }, nt = P.julga(a0, ref, cf), v = Object.assign({}, c.v), k = tec && campo(tec.k), W = palco.clientWidth, cb = $('.c3-cab'), topo = cb ? Math.max(0, cb.getBoundingClientRect().bottom - palco.getBoundingClientRect().top) : 0, raso = palco.clientHeight - topo < 90;
    if (k && !k.op) { const n = parseFloat(String(tec.v || '').replace(',', '.')); if (Number.isFinite(n)) v[k.k] = n; else delete v[k.k]; }
    m3.cor(getComputedStyle(palco).getPropertyValue('--turno').trim()); m3.nome(q.nome); m3.numeros(v, ref.v, cf.campos); m3.gomos(P.CAMPOS.map(f => (k && k.k === f.k ? 'foco' : c.v[f.k] == null ? 'vazio' : nt.campos[f.k] && nt.campos[f.k] !== 'boa' ? nt.campos[f.k] : 'cheio')));
    const fim = !k && et === 'fim'; m3.acende(fim ? nt.campos : {}, fim ? nt.geral : null); palco.classList.toggle('inteira', !k && (et === 'todas' || fim)); palco.classList.toggle('digitando', !!k);
    if (k) { m3.foca(k.k); const tx = v[k.k] == null ? '' : comUn(k, v[k.k]); m3.painel(`${k.n ? k.n + '. ' : ''}${k.t}`, k.op ? (ref.v[k.k] || '–') : tec.v || '–', k.un || ''); return rotula(raso ? [] : [{ k: k.k, tx: tx ? `<b>${esc(tx)}</b>` : esc(CURTO[k.k]), cl: tx ? 'num' : '' }], [topo + 8, 0, 26, 0]); }
    m3.etapa(fim && nt.campos.peso && nt.campos.peso !== 'boa' ? 'fim_c' : et); const feitos = P.CAMPOS.filter(f => c.v[f.k] != null).length; m3.painel(c.ferr || 'Sem ferramenta', `${feitos}/17`, ''); const deitado = W > palco.clientHeight * 0.95, lado = deitado ? Math.min(150, W * 0.16) : 34;
    if (et === 'todas') return rotula(ETAPAS.filter(e => e.id !== 'fim').map(e => { const n = itensDe(e), f = faltaEm(c), t = n.filter(i => !f.includes(i)).length; return { k: 'e:' + e.id, tx: `<b>${e.t}</b><small>${t === n.length ? 'pronto' : `${t} de ${n.length}`}</small>`, cl: t === n.length ? 'ok' : '', ac: 'col-etapa', id: e.id }; }), [topo + 10, lado, 14, lado]);
    if (fim) return rotula(P.CAMPOS.filter(f => nt.campos[f.k] && nt.campos[f.k] !== 'boa').sort((a, b) => (nt.campos[b.k] === 'ruim') - (nt.campos[a.k] === 'ruim')).slice(0, 6).map((f, i) => ({ k: f.k, tx: `<small>${CURTO[f.k]}</small><b>${esc(comUn(f, c.v[f.k]))}</b>`, cl: nt.campos[f.k], ac: 'col-campo', id: f.k, esq: ESQ_FIM.has(f.k) })), [topo + 6, lado, 22, lado]);
    rotula([], [topo, 0, 24, 0]);
  }
  function irPara(et) { const c = U.col; if (!c) return; c.et = et; c.pede = ''; U.tec = null; guarda(); desenha(); const r = $('.c3-pn [data-rola]'); if (r) r.scrollTop = 0; }

  TELAS.coleta = () => {
    const c = U.col; if (!c) return TELAS.responsavel(); const q = le(c.maq), ant = antesDe(c), av = ant && ant.v, f = faltaEm(c), tec = U.tec && U.tec.dentro ? U.tec : null, a0 = agora(c), cf = cfg(), ref = c.ferr ? idealDe(a0) : { n: 0, de: '', v: {} }, nt = P.julga(a0, ref, cf), et = daEtapa(c.et), modo = tec ? 'tec' : et ? 'etapa' : 'todas';
    const passos = `<nav class="c3-ets" aria-label="Partes da coleta">${ETAPAS.map(e => { const l = itensDe(e), n = l.filter(k => !f.includes(k)).length; return `<button class="${e === et ? 'sel' : ''}${n === l.length ? ' ok' : ''}" data-ac="col-etapa" data-id="${e.id}"${e === et ? ' aria-current="step"' : ''}><span>${e.t}</span><i style="--p:${Math.round(n / l.length * 100)}%"></i></button>`; }).join('')}</nav>`;
    return `<section class="tela col-t c3 t${c.turno}" data-modo="${modo}" data-et="${et ? et.id : ''}"${sem3d ? ' data-sem3d' : ''}>
      <header class="cab c3-cab"><button class="volta" data-ac="${tec ? 'tec-fecha' : 'col-sai'}" aria-label="Voltar">${ic('volta')}</button><button class="c3-base${c.pede === 'base' ? ' pede' : ''}" data-ac="col-base" data-passo="base"><span class="cab-tx"><h1>${esc(q.nome)}</h1><span class="c3-pc">${letra(c.turno)}${c.ferr ? `<span><b>${esc(c.ferr)}</b>, ${esc(c.mat || 'sem matéria-prima')}, ${plural(c.cav, 'cavidade', 'cavidades')}</span>` : '<span><b>Qual ferramenta?</b> Ninguém produzindo nela agora</span>'}</span></span>${ic('lapis')}</button></header>
      ${sem3d ? '' : '<div class="c3-palco" data-d="maq3"></div>'}
      <div class="c3-pn">${passos}${tec ? digitando(tec, c, ref, av, nt) : et ? etapa(et, c, ref, av, nt, cf, f, ant) : comeco(c, f)}</div></section>`;
  };
  /* abertura: a máquina inteira, e por onde começar */
  function comeco(c, f) {
    const nums = P.CAMPOS.filter(k => c.v[k.k] != null).length, bt = !c.ferr ? 'Escolher a ferramenta' : !f.length ? 'Conferir e salvar' : nums ? 'Continuar' : 'Começar';
    return `<div class="rolagem c3-todas" data-rola="col"><div class="c3-l">${ETAPAS.map(e => { const l = itensDe(e), n = l.filter(k => !f.includes(k)).length; return `<button class="c3-r" data-ac="col-etapa" data-id="${e.id}"><span><b>${e.nome}</b><em>${e.ks.length > 1 ? `parâmetros ${campo(e.ks[0]).n} a ${campo(e.ks[e.ks.length - 1]).n}` : e.id === 'peca' ? 'peso, análise e foto' : 'liberação e molde'}</em></span><strong>${n}<small>de ${l.length}</small></strong></button>`; }).join('')}</div></div><footer class="pe col-pe">${sem3d ? '' : `<p class="dica">${nums ? `${nums} de 17 parâmetros anotados.` : 'Toque numa parte da máquina, ou comece e siga na ordem.'}</p>`}<button class="bt primario grande" data-ac="col-segue">${bt}</button></footer>`;
  }
  /* ---------- o que mudou desde a última coleta ----------
     Na conferência a pessoa vê o que era e o que ficou, e diz por que mudou, se souber. Vai junto para a planilha: é o histórico de cada acerto */
  const dif = (c, ant) => (ant ? P.CAMPOS.filter(k => c.v[k.k] != null && ant.v[k.k] != null && c.v[k.k] !== ant.v[k.k]).map(k => [k.k, ant.v[k.k], c.v[k.k]]) : []);
  const porQue = c => (c.pq || []).concat((c.pqt || '').trim() || []).join('; ');
  function mudou(c, ant) {
    if (!c.ferr) return ''; if (!ant) return `<div class="cp-b mud"><h3>Mudou desde a última coleta</h3><p class="dica">É a primeira coleta desta peça nesta injetora: ainda não há com o que comparar.</p></div>`;
    const l = dif(c, ant), quando = `${hmd(R.ms(ant.coletado_em))}${ant.quem ? `, por ${esc(primeiro(ant.quem))}` : ''}`, n = P.CAMPOS.filter(k => c.v[k.k] != null && ant.v[k.k] != null).length - l.length, lin = (k, a, b) => `<button class="mud-i${a === b ? ' ig' : ''}" data-ac="col-campo" data-id="${k.k}"><span>${k.t}</span><span class="mud-v">${a === b ? '' : `<em>${esc(comUn(k, a))}</em>${ic('seta')}`}<b>${esc(comUn(k, b))}</b></span></button>`;
    return `<div class="cp-b mud"><h3>${l.length ? `${l.length === 1 ? 'Mudou 1 parâmetro' : `Mudaram ${l.length} parâmetros`} desde a última coleta` : 'Tudo igual à última coleta'}</h3><p class="dica">A última foi ${quando}.${l.length && n ? ` ${n === 1 ? 'O outro ficou igual' : `Os outros ${n} ficaram iguais`}.` : ''}</p>${l.length ? `<div class="mud-l">${l.map(([k, a, b]) => lin(campo(k), a, b)).join('')}</div><h3>Por que mudou? <small>se souber</small></h3>${escolha('col-pq', P.MUDOU, c.pq || [])}<textarea id="col-pqt" data-in="col-pqt" maxlength="300" placeholder="Quer explicar melhor? (opcional)">${esc(c.pqt || '')}</textarea>` : ''}</div>`;
  }
  /* uma parte da máquina, com os números dela */
  function etapa(e, c, ref, av, nt, cf, f, ant) {
    const linha = id => { const k = campo(id), v = c.v[id], u = av ? av[id] : null, duv = v != null && P.duvida(k, v, c.v, av), rc = recomenda(k, ref), n = nt.campos[id], d = n && n !== 'boa' ? longe(k, v, ref) : '', era = u == null ? '' : v == null ? `última ${nBr(u)}` : v === u ? 'igual à última' : `era ${nBr(u)}`, sub = [rc ? `${rc.curto}: ${rc.v}` : '', d, era].filter(Boolean).join(', ');
      return `<button class="c3-r${v == null ? ' vz' : ''}${duv ? ' duv' : ''}${rc ? ' tem-rec' : ''}${n ? ' nt-' + n : ''}${c.pede === id ? ' pede' : ''}" data-ac="col-campo" data-id="${id}" data-passo="${id}">${k.n ? `<i>${k.n}</i>` : ''}<span><b>${k.t}</b><em>${sub}</em></span><strong>${v == null ? '–' : esc(nBr(v))}${v != null && k.un ? `<small>${k.un}</small>` : ''}</strong></button>`; };
    const doIdeal = e.ks.length < 2 || !c.ferr ? '' : `<p class="dica">${ref.nm >= cf.min ? `Recomendado: como esta injetora estava nas melhores das ${ref.nm} coletas boas desta peça. Anote o que está na máquina.` : `Aprendendo esta peça nesta injetora: ${ref.nm || 0} de ${cf.min} coletas boas.${av ? ' Até lá aparece o valor da última.' : ''}`}</p>`;
    const foto = `${ft.lendo ? `<p class="nota" role="status">${ic('imagem')}<span>Preparando a foto…</span></p>` : `<div class="ft">${c.foto ? `<img src="data:image/jpeg;base64,${c.foto}" alt="Foto das peças">` : ''}${SIS === 'iphone' ? `<div class="ft-ip" data-d="ftip"><span>${ic('camera')}${c.foto ? 'Trocar a foto' : 'Tirar ou escolher a foto'}</span></div>` : `<div class="ft-bts"><button class="bt grande ft-nova" data-ac="col-foto">${ic('camera')}${c.foto ? 'Tirar outra' : 'Tirar a foto das peças'}</button><button class="bt grande ft-2" data-ac="col-galeria">${ic('imagem')}${SIS === 'pc' ? 'Escolher um arquivo' : 'Escolher da galeria'}</button></div>`}</div>`}
      ${ft.aviso ? `<p class="nota atencao" role="alert">${ic('alerta')}<span>${AVISO[ft.aviso]}</span></p>` : ''}${c.foto || ft.lendo ? '' : c.semFoto ? '<p class="dica">Vai sem foto.</p>' : ft.aviso || c.pede === 'foto' || ft.vezes ? `<div class="ft-bts">${ft.aviso === 'nada' && SIS !== 'iphone' ? '<button class="bt" data-ac="col-outra">Usar a câmera do app</button>' : ''}<button class="bt ft-2" data-ac="col-sem-foto">Seguir sem foto</button></div>` : ''}`;
    const corpo = e.id === 'peca' ? `${parte(c, 'analise', 'Análise de peças', escolha('col-analise', defeitos(), c.analise))}${parte(c, 'foto', P.FOTO, foto)}${parte(c, 'obs', 'Observação (opcional)', `<textarea id="col-obs" data-in="col-obs" maxlength="300" placeholder="Pino quebrado, cavidade travada…">${esc(c.obs)}</textarea>`)}`
      : e.id === 'fim' ? `${mudou(c, ant)}${c.v.ciclo != null || c.v.peso != null ? `<div class="cp-b nt-q"><h3>Como ela está ${selo(nt.geral)}</h3>${motivos(nt) || (nt.geral ? '<p>Tudo dentro do ideal.</p>' : '')}<p class="dica">${deOnde(ref)}</p></div>` : ''}
        ${parte(c, 'lib', 'Liberado para produção?', escolha('col-lib', P.LIBERADO, c.lib))}${parte(c, 'prot', 'Proteção de molde', escolha('col-prot', P.PLACAS, c.prot))}
        ${c.prot ? parte(c, 'bate', `19. Os parâmetros batem com a imagem do molde ${P.molde(c.prot)}?`, c.bate === 'nao' ? `<p class="nota atencao">${ic('alerta')}<span>Faça as alterações na máquina e toque quando terminar.</span><button class="bt" data-ac="col-alterou">Já alterei</button></p>` : escolha('col-bate', [['sim', 'Sim'], ['nao', 'Não']], c.bate) + (c.alterado ? '<p class="dica">Alterado na máquina antes de liberar.</p>' : '')) : ''}
        ${B.tabela('responsaveis').length ? parte(c, 'quem', 'Quem está coletando?', escolha('col-quem', B.tabela('responsaveis').slice().sort((a, b) => a.turno_id - b.turno_id || a.nome.localeCompare(b.nome)).map(r => [r.nome, r.nome, (R.turnoPorId(r.turno_id) || {}).nome]), c.quem)) : ''}` : '';
    const daqui = itensDe(e).filter(k => f.includes(k)), nd = daqui.filter(k => campo(k)).length, outra = f.filter(k => k !== 'base').map(etapaDe).find(Boolean), bt = !f.length ? (e.id === 'fim' ? 'Salvar coleta' : 'Conferir e salvar') : f[0] === 'base' ? 'Escolher a ferramenta' : nd ? (nd === e.ks.length ? (nd > 1 ? 'Preencher na ordem da máquina' : 'Anotar o peso') : `Continuar, ${nd === 1 ? 'falta 1 valor' : `faltam ${nd} valores`}`) : daqui.length ? (daqui.length === 1 ? 'Continuar, falta 1 item' : `Continuar, faltam ${daqui.length} itens`) : `Ir para ${outra.nome}`;
    return `<div class="rolagem" data-rola="col"><h2>${e.nome}</h2>${doIdeal}${e.ks.length ? `<div class="c3-l">${e.ks.map(linha).join('')}</div>` : ''}${corpo}</div><footer class="pe col-pe"><button class="bt primario grande" data-ac="col-segue">${bt}</button></footer>`;
  }
  /* o teclado, com a máquina à vista */
  function digitando(tc, c, ref, av, nt) {
    const k = campo(tc.k), rc = tc.rec, ja = P.CAMPOS.indexOf(k) + 1, tecla = (v, tx) => `<button class="tecla" data-ac="tecla" data-id="${v}">${tx || v}</button>`, ult = tc.ult == null ? '' : `<button class="c3-ult" data-ac="tec-igual">Igual à última<b>${esc(comUn(k, tc.ult))}</b></button>`;
    const topo = `<div class="c3-q"><span class="c3-qt"><small>${ja} de ${P.CAMPOS.length}</small><h2>${esc(tc.tit)}</h2>${tc.dica || FAZ[k.k] ? `<p class="dica">${esc(tc.dica || FAZ[k.k])}</p>` : ''}</span>${k.op ? '' : `<span class="visor"><b>${esc(tc.v || '0')}</b>${k.un ? `<span>${k.un}</span>` : ''}</span>`}</div>`, refs = rc || ult ? `<div class="c3-refs">${rc ? `<p class="tec-rec"><span>${rc.curto === 'recomendado' ? 'Recomendado' : 'Pela ordem'}<small>${esc(rc.de)}</small></span><b>${esc(rc.v)}</b></p>` : ''}${ult}</div>` : '';
    if (k.op) return `<div class="c3-tec sn" data-campo="${k.k}">${topo}${refs}<div class="c3-ops">${k.op.map(o => `<button class="bt grande tec-op" data-ac="tec-op" data-id="${esc(o)}">${esc(o)}${rc && rc.v === o ? '<small class="rec">recomendado</small>' : ''}</button>`).join('')}</div></div>`;
    return `<div class="c3-tec" data-campo="${k.k}">${topo}${tc.aviso ? `<p class="nota atencao" role="alert">${ic('alerta')}<span>${esc(tc.aviso)}</span></p>` : refs}<div class="teclas">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => tecla(n)).join('')}${k.dec ? tecla(',') : '<span></span>'}${tecla(0)}<button class="tecla" data-ac="tecla" data-id="apaga" aria-label="Apagar">${ic('apaga')}</button></div><button class="bt primario grande" data-ac="tec-ok">${tc.aviso ? 'Está certo, confirmar' : 'Confirmar'}</button></div>`;
  }
  /* leva a pessoa até o que falta. Número abre o teclado; o resto aparece na tela, marcado */
  function mostra(id) { const c = U.col, e0 = etapaDe(id); c.pede = id; if (e0) c.et = e0.id; desenha(); const e = $(`[data-passo="${id}"]`); if (e) e.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  const campo = id => P.CAMPOS.find(k => k.k === id);
  function abreCampo(k, emOrdem) {
    const c = U.col, ant = antesDe(c), u = ant ? ant.v[k.k] : null, i = P.CAMPOS.indexOf(k), ref = c.ferr ? idealDe(agora(c)) : null, rc = ref ? recomenda(k, ref) : null; c.pede = ''; c.et = etapaDe(k.k).id;
    abreTec({ dentro: true, k: k.k, tit: `${k.n ? k.n + '. ' : ''}${k.t}`, op: k.op, ult: u == null ? null : u, rec: rc, dec: k.dec, un: k.un, max: 6, obriga: true, dica: k.k === 'peso' ? (c.cav > 1 ? `As ${c.cav} peças da injetada, com a rebarba.` : 'A injetada inteira, com a rebarba.') : '', confere: v => P.duvida(k, v, c.v, ant && ant.v), mexe: x => { const b = $('.c3-tec .visor b'); if (b) b.textContent = x.v || '0'; ajusta3(); },
      ok: v => {
        if (U.col !== c) return; c.v[k.k] = v; guarda(); const ag = agora(c), r2 = c.ferr ? idealDe(ag) : null, n = r2 ? P.julga(ag, r2, cfg()).campos[k.k] : null, d = n && n !== 'boa' ? k.op ? `nas melhores é ${r2.v[k.k]}` : longe(k, v, r2) ? `${longe(k, v, r2)} do ideal` : 'não dá a meta da ordem' : ''; fala(`${k.t}: ${comUn(k, v)}${d ? `, ${d}` : ''}`, n && n !== 'boa' ? n : '');
        if (!emOrdem) return; const p = P.CAMPOS.slice(i + 1).concat(P.CAMPOS.slice(0, i)).find(x => c.v[x.k] == null); if (p) abreCampo(p, true); else setTimeout(() => segue(), 0);
      } });
  }
  function segue() { const c = U.col; if (!c) return; const l = faltaEm(c); if (!l.length) return c.et === 'fim' ? null : irPara('fim'); if (l[0] === 'base') return abreBase(); const e = daEtapa(c.et), f = (e && l.find(k => etapaDe(k) === e)) || l[0], k = campo(f), alvo = etapaDe(f); if (k) return abreCampo(k, true); return alvo && alvo.id !== c.et ? irPara(alvo.id) : mostra(f); }
  const muda = f => b => { const c = U.col; if (!c) return; f(c, b && b.dataset.id); c.pede = ''; guarda(); desenha(); };
  Object.assign(AC, {
    'col-nova': b => { carrega3(); const id = b.dataset.id, n = base(id), r = rascunho(id), vale = !!r && r.sessao === n.sessao; ft.aviso = ''; ft.vezes = 0; U.col = vale ? Object.assign(n, r, { foto: null, pede: '' }) : n; vai('coleta'); if (vale && r.temFoto) trazFoto(U.col); else G.tira('cfg', FT(id)); if (!U.col.ferr) abreBase(); },
    'col-sai': () => { const c = U.col, tem = c && comecou(c); memo.grava(ABERTA, null); AC.voltar(); if (tem) toast('Ficou guardado. É só tocar em Continuar.'); },
    /* o voltar do aparelho (no iPhone, o arrasto da borda): primeiro mostra a máquina inteira, só depois sai */
    'col-recua': () => (U.col && U.col.et !== 'todas' ? irPara('todas') : AC['col-sai']()),
    'col-campo': b => { const k = campo(b.dataset.id); abreCampo(k, U.col.v[k.k] == null); },
    'col-segue': () => { const c = U.col; if (faltaEm(c).length || c.et !== 'fim') return segue(); return salva(); }, 'col-etapa': b => irPara(b.dataset.id), 'col-inteira': () => irPara('todas'),
    'col-analise': muda((c, id) => { c.analise = id === P.SEM_DEFEITO ? (c.analise.includes(id) ? [] : [id]) : c.analise.includes(id) ? c.analise.filter(x => x !== id) : c.analise.filter(x => x !== P.SEM_DEFEITO).concat(id); }),
    'col-lib': muda((c, id) => { c.lib = id; }), 'col-prot': muda((c, id) => { if (c.prot !== id) { c.bate = ''; c.alterado = false; } c.prot = id; }), 'col-bate': muda((c, id) => { c.bate = id; if (id === 'nao') c.alterado = false; }), 'col-alterou': muda(c => { c.alterado = true; c.bate = 'sim'; }), 'col-pq': muda((c, id) => { const l = c.pq || [], n = P.MUDOU[P.MUDOU.length - 1]; c.pq = l.includes(id) ? l.filter(x => x !== id) : id === n ? [n] : l.filter(x => x !== n).concat(id); }), 'col-quem': muda((c, id) => { c.quem = id; memo.grava('coletor', id); }), 'col-sem-foto': muda(c => { c.semFoto = true; ft.aviso = ''; }),
    'col-foto': () => tiraFoto(false), 'col-outra': () => tiraFoto(true), 'col-galeria': () => chama(gal, U.col),
    'col-base': () => abreBase(), 'col-base-ferr': b => { U.m.ferr = b.dataset.id; U.m.erro = ''; desenha(); }, 'col-base-cav': b => { U.m.cav = Math.max(1, Math.min(99, U.m.cav + Number(b.dataset.id))); desenha(); },
    'col-base-ok': () => { const m = U.m, c = U.col, f = m.ferr.trim().replace(/\s+/g, ' '); if (!f) { m.erro = 'Escreva ou escolha a ferramenta.'; return desenha(); } if (!m.mat) { m.erro = 'Escolha a matéria-prima.'; return desenha(); } Object.assign(c, { ferr: f, mat: m.mat, cav: m.cav || 1, pede: '' }); U.m = null; guarda(); desenha(); },
    'col-ver': b => abre('coletas', { id: b.dataset.id, ver: null, foto: null }), 'col-qual': b => { U.m.ver = b.dataset.id; U.m.foto = null; desenha(); },
    async 'col-abre-foto'(b) { const m = U.m; m.foto = { indo: true }; desenha(); const r = await B.verFoto(b.dataset.id); if (U.m !== m) return; m.foto = r; desenha(); }
  });
  ENT['col-obs'] = v => { if (U.col) { U.col.obs = v; guarda(); } }; ENT['col-pqt'] = v => { if (U.col) { U.col.pqt = v; guarda(); } }; ENT['col-ferr'] = v => { if (U.m) U.m.ferr = v; }; ENT['col-mat'] = v => { if (U.m) { U.m.mat = v; U.m.erro = ''; desenha(); } };
  /* ferramenta, matéria-prima e cavidades vêm da ordem. Dá para trocar quando o nome da ferramenta é outro ou a máquina está sem ordem */
  function abreBase() { const c = U.col; abre('colbase', { ferr: c.ferr, mat: c.mat, cav: c.cav || 1, erro: '' }); }
  JAN.colbase = m => {
    const c = U.col, usadas = [...new Set((c.op ? [K.ordem(c.op)].filter(Boolean).map(o => o.peca) : []).concat(coletas(c.maq).map(p => p.ferramenta).reverse(), B.tabela('ordens_producao').filter(o => o.status === 'aberta').map(o => o.peca)))].slice(0, 10), mats = B.tabela('materiais').map(x => x.nome); if (m.mat && !mats.includes(m.mat)) mats.unshift(m.mat);
    return janela('O que está na máquina', `<div class="form uma"><label class="cp"><span>Ferramenta</span><input id="col-ferr" type="text" autocomplete="off" maxlength="60" data-in="col-ferr" value="${esc(m.ferr)}"></label></div>${usadas.length ? escolha('col-base-ferr', usadas, m.ferr) : ''}<div class="form uma"><label class="cp"><span>Matéria-prima</span><select id="col-mat" data-ch="col-mat"><option value="">Escolha</option>${mats.map(x => `<option${x === m.mat ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label></div><h3>2. Nº de cavidades</h3><div class="mm"><button class="bt" data-ac="col-base-cav" data-id="-1" aria-label="Uma a menos">−</button><b>${m.cav}</b><button class="bt" data-ac="col-base-cav" data-id="1" aria-label="Uma a mais">+</button></div>${erro(m)}<button class="bt primario grande" data-ac="col-base-ok">Pronto</button>`, { classe: 't' + c.turno });
  };
  async function salva() {
    const c = U.col, q = le(c.maq), t = B.agora(), id = B.novoId(), quando = R.iso(t), a0 = agora(c), ref = idealDe(a0), nt = P.julga(a0, ref, cfg()), ml = dif(c, antesDe(c)), r = await B.from('parametros').insert({ id, maquina: q.nome, coletado_em: quando, turno_id: c.turno, periodo: P.periodo(R.turnoPorId(c.turno)), sessao_id: c.sessao, op: c.op, operador: c.operador, ferramenta: c.ferr, material: c.mat, cavidades: c.cav, v: c.v, analise: c.analise, obs: c.obs.trim(), liberado: c.lib, protecao: c.prot, alterado: c.alterado, quem: c.quem, foto: c.foto ? 1 : 0, ideal: { de: ref.de, n: ref.n, nm: ref.nm, v: ref.v, teto: ref.teto, meta: ref.meta }, nota: nt.geral ? P.NOTA[nt.geral] : 'Aprendendo', porque: nt.porque.join('; '), mudou: ml, mudou_pq: ml.length ? porQue(c) : '' });
    if (r.error) return toast(r.error.message, 5000);
    if (c.foto) B.guardaFoto({ id, aba: Ab.ABAS.parametros.nome, coluna: Ab.ABAS.parametros.foto, nome: `${q.nome}, ${c.ferr}, ${R.dma(t)} ${hm(t)}`, dados: c.foto });
    memo.grava(chave(c.maq), null); memo.grava(ABERTA, null); G.tira('cfg', FT(c.maq)); U.col = null; AC.voltar(); toast(`Coleta da ${q.nome} salva.${nt.geral ? ` ${P.NOTA[nt.geral]}${nt.geral !== 'boa' && nt.porque.length ? `: ${nt.porque[0].replace(/^./, x => x.toLowerCase())}` : ''}.` : ''}`, nt.geral === 'ruim' ? 6000 : 0);
  }

  /* como ficou, com o ideal da hora da coleta. Serve também para a janela da dashboard */
  const quadro = nt => { const { ciclo, peso } = nt.ref.v || {}; return `<div class="nt-q"><h3>Como ela estava ${selo(nt.geral)}</h3>${motivos(nt)}<p class="dica">${nt.ref.de === 'historico' ? `O ideal era ciclo de ${nBr(ciclo)} s e peso de ${int(peso)} g, de ${nt.ref.n} coletas boas.` : `A peça ainda estava aprendendo.${peso ? ` O peso foi comparado com o da ordem, ${int(peso)} g.` : ''}`}</p></div>`; };

  /* ---------- as últimas coletas de uma injetora ---------- */
  JAN.coletas = m => {
    const l = coletas(m.id).reverse(), p = l.find(x => x.id === m.ver) || l[0], nome = B.visao(m.id).maquina; if (!p) return janela(esc(nome), '<p class="sub">Nenhuma coleta ainda.</p>'); const nt = notaDe(p), a = l.slice(l.indexOf(p) + 1).find(x => x.ferramenta === p.ferramenta && x.material === p.material), f = m.foto;
    const lin = (tx, v, u) => `<div class="${u != null && u !== '' && u !== v ? 'mudou' : ''}"><dt>${tx}</dt><dd>${v === '' || v == null ? '–' : esc(nBr(v))}${u != null && u !== '' && u !== v ? `<small>antes ${esc(nBr(u))}</small>` : ''}</dd></div>`;
    return janela(esc(nome), `${l.length > 1 ? `<div class="filtros">${l.slice(0, 12).map(x => `<button class="fil${x === p ? ' sel' : ''}" data-ac="col-qual" data-id="${esc(x.id)}">${hmd(R.ms(x.coletado_em))}</button>`).join('')}</div>` : ''}<p class="sub"><b>${esc(p.ferramenta)}</b>, ${esc(p.material)}, ${plural(p.cavidades, 'cavidade', 'cavidades')}. Coletado às ${hmd(R.ms(p.coletado_em))}${p.quem ? ` por ${esc(p.quem)}` : ''}${p.operador ? `, com ${esc(p.operador)} na máquina` : ''}.</p>
      ${quadro(nt)}<dl class="cl">${P.CAMPOS.map(k => lin(`${k.n ? k.n + '. ' : ''}${k.t}`, p.v[k.k] == null ? '' : p.v[k.k], a ? a.v[k.k] : null)).join('')}${lin('Análise de peças', p.analise.join(', '))}${lin('Liberado para produção?', p.liberado)}${lin('Proteção de molde', p.protecao)}${p.obs ? lin('Observação', p.obs) : ''}${p.mudou_pq ? lin('Por que mudou', p.mudou_pq) : ''}</dl>
      ${f && f.url ? `<img class="ft-ver" src="${esc(f.url)}" alt="Foto das peças">` : f && f.erro ? `<p class="nota">${ic('imagem')}<span>${esc(f.erro)}</span></p>` : p.foto ? `<button class="bt grande" data-ac="col-abre-foto" data-id="${esc(p.id)}" ${f ? 'disabled' : ''}>${ic('imagem')}${f ? 'Buscando a foto…' : 'Ver a foto'}</button>` : ''}<button class="bt grande" data-ac="fecha">Fechar</button>`, { classe: 'larga' });
  };

  /* ---------- foto das peças ----------
     No iPhone é um caminho só: o menu do próprio iPhone (Fototeca, Tirar Foto, Escolher Arquivos), aberto pelo campo de verdade, que fica em cima do botão. A câmera de dentro do app
     não entra lá: com o app na tela de início ela falha (WebKit 252465, 273938), pede a permissão toda vez (327237) e parece gravação.
     Nos outros são dois caminhos, e de cada um sempre dá para passar para o outro:
     · a câmera do aparelho, aberta por um campo de arquivo. É a primeira no Android, porque ela não depende da permissão do site;
     · a câmera de dentro do app. É a primeira no computador e no Android com pouca memória, ou que já fechou o Terminal ao sair para a câmera: ali a foto se perderia.
     Se nenhuma abrir, sobram a galeria e seguir sem foto. A foto sai com até 1 milhão de pontos, que é o que a planilha aceita na célula */
  const PONTOS = 1e6, G = window.Guarda, FT = id => 'foto-' + id, ABERTA = 'camera-aberta', ESPERA = 3500, UA = navigator.userAgent, DEDOS = navigator.maxTouchPoints || 0, ft = { aviso: '', lendo: false, vezes: 0 };
  /* tablet grande abre o Chrome como se fosse computador: some o "Android" do nome, mas não o toque */
  const SIS = /android/i.test(UA) || (/Linux/.test(UA) && DEDOS > 1 && matchMedia('(pointer: coarse)').matches) ? 'android' : /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && DEDOS > 1) ? 'iphone' : 'pc';
  const NAV = /SamsungBrowser/.test(UA) ? 'Samsung Internet' : /EdgA/.test(UA) ? 'Edge' : /Firefox/.test(UA) ? 'Firefox' : 'Chrome', noIcone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  /* app instalado não tem barra de endereço: a permissão se muda pelo ícone dele */
  const LIBERA = { android: `${noIcone ? 'Segure o dedo no ícone do Terminal, toque em Configurações do site' : 'Toque no ícone ao lado do endereço, depois em Permissões'}, em Câmera, e escolha Permitir. Se continuar igual, abra as configurações do aparelho: Aplicativos, ${NAV}, Permissões, Câmera.`, iphone: 'Feche o Terminal, arrastando para cima, abra de novo e toque em Permitir. Se ele nem perguntar, procure Safari nos Ajustes do iPhone e deixe Câmera em Perguntar.', pc: 'Clique no ícone ao lado do endereço, no alto, e permita a câmera.' }[SIS];
  const AVISO = { nada: `<b>A câmera não abriu?</b> ${SIS === 'iphone' ? 'Tire a foto pela câmera do iPhone e escolha em Fototeca. Ou feche o Terminal, arrastando para cima, e abra de novo: a coleta volta de onde parou.' : `Ela pode estar bloqueada. ${LIBERA}`}`, vazia: 'A foto voltou vazia. Tire de novo.', heic: 'Essa foto está em HEIC, um formato que este aparelho não abre aqui. Tire pela câmera.', arquivo: 'Não consegui abrir essa foto. Tire outra ou escolha outra.' };
  /* só no Android: no iPhone, perguntar pela permissão chega a travar a câmera do app instalado (WebKit 252465) */
  let bloqueada = false; if (SIS === 'android' && navigator.permissions) navigator.permissions.query({ name: 'camera' }).then(p => { const v = () => { bloqueada = p.state === 'denied'; }; v(); p.addEventListener('change', v); }, () => {});
  const deDentroAntes = () => SIS === 'pc' || (SIS === 'android' && !bloqueada && (memo.le('camera') === 'app' || navigator.deviceMemory <= 2));

  function reduz(fonte, w, h) {
    if (!w || !h) throw new Error('sem imagem'); const k = Math.min(1, Math.sqrt(PONTOS / (w * h))), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = Math.max(1, Math.floor(w * k)); c.height = Math.max(1, Math.floor(h * k)); x.imageSmoothingQuality = 'high'; x.drawImage(fonte, 0, 0, c.width, c.height);
    for (const q of [0.82, 0.65, 0.5]) { const u = c.toDataURL('image/jpeg', q); if (u.length > 480000 && q !== 0.5) continue; /* sem memória, o iPhone devolve um texto vazio em vez da imagem */ if (!u.startsWith('data:image/jpeg;base64,/9j/')) throw new Error('sem imagem'); return u.slice(u.indexOf(',') + 1); }
  }
  /* a <img> desvira a foto sozinha, abre HEIC no iPhone e gasta menos memória com foto grande. O createImageBitmap com 'from-image' dá erro no iPhone antes do iOS 17.2, com qualquer foto */
  async function leFoto(f) {
    const u = URL.createObjectURL(f), i = new Image();
    try { await new Promise((ok, erro) => { i.onload = ok; i.onerror = erro; setTimeout(erro, 20000); i.src = u; }); return reduz(i, i.naturalWidth, i.naturalHeight); } catch (e) { const b = await createImageBitmap(f); return reduz(b, b.width, b.height); } finally { URL.revokeObjectURL(u); }
  }
  function poeFoto(c, f) { c.foto = f; c.semFoto = false; c.pede = ''; ft.aviso = ''; G.poe('cfg', FT(c.maq), { sessao: c.sessao, dados: f }); if (U.col === c) { guarda(); desenha(); } }
  async function trazFoto(c) { const x = await G.le('cfg', FT(c.maq)); if (x && x.sessao === c.sessao && U.col === c && !c.foto) { c.foto = x.dados; desenha(); } }
  async function tiraFoto(outra) { const c = U.col; if (!c) return; if (deDentroAntes() === outra) return chama(cam, c); ft.aviso = ''; const f = await deDentro(c); if (f) return poeFoto(c, f); if (!ped && U.col === c && !c.foto) { c.pede = 'foto'; desenha(); } }

  /* ---------- a câmera do aparelho e a galeria ----------
     Os dois campos moram fora da tela, que é refeita a toda hora: se o campo sumisse com a câmera aberta, a foto voltaria para ninguém.
     São dois porque com capture não dá para escolher foto já tirada, e sem ele o Android novo mostra só a galeria */
  let ped = null; const campoFoto = camera => { const e = document.createElement('input'); e.type = 'file'; e.accept = 'image/*'; if (camera) e.setAttribute('capture', 'environment'); e.className = 'ft-arq'; e.tabIndex = -1; e.setAttribute('aria-hidden', 'true'); e.addEventListener('change', () => chegou(e)); e.addEventListener('cancel', () => desistiu(e)); return document.body.appendChild(e); }, cam = SIS === 'iphone' ? null : campoFoto(true), gal = SIS === 'iphone' ? null : campoFoto(false);
  /* ---------- o campo do iPhone ----------
     Do iOS 27.3 em diante o menu da foto nasce do tamanho do campo. Com o campo invisível, de 1 ponto, ele nascia da tela inteira: cobria tudo de preto e nada mais respondia.
     Aqui o campo é o próprio botão: pintado, do tamanho dele, e o dedo toca direto nele. Enquanto o menu está aberto a tela não é refeita, para o campo não sair do lugar */
  let campoIp = null; const guardaIp = [];
  function novoIp() {
    const e = document.createElement('input'); e.type = 'file'; e.accept = 'image/*'; e.className = 'ft-campo'; e.setAttribute('aria-label', 'Tirar ou escolher a foto das peças');
    e.addEventListener('click', ev => { const c = U.col; if (!c || ft.lendo) return ev.preventDefault(); e._c = c; ft.vezes++; ft.aviso = ft.vezes > 2 && !c.foto ? 'nada' : ''; U.menu = Date.now() + 3 * MIN; guarda(); memo.grava(ABERTA, JSON.stringify({ maq: c.maq, t: Date.now() })); descansa(); });
    e.addEventListener('change', async () => { const c = e._c || U.col, f = e.files[0]; fechaMenu(false); if (c && f) await recebeFoto(c, f); else desenha(); trocaIp(e); }); e.addEventListener('cancel', () => { fechaMenu(true); trocaIp(e); }); return e;
  }
  /* cada foto usa um campo novo. O de antes fica guardado mais um pouco: foto grande pode chegar depois de a pessoa já ter mexido na tela */
  function trocaIp(e) { if (campoIp !== e) return; guardaIp.push(e); if (guardaIp.length > 4) guardaIp.shift(); campoIp = novoIp(); const x = $('[data-d="ftip"]'); e.remove(); if (x) x.prepend(campoIp); }
  function fechaMenu(redesenha) { if (!U.menu) return; U.menu = 0; memo.grava(ABERTA, null); descansa(); if (redesenha) desenha(); }
  DES.ftip = x => { x._h = ''; if (!campoIp) campoIp = novoIp(); if (campoIp.parentNode !== x) x.prepend(campoIp); return ''; };
  /* a tela recebeu outro toque: o menu já fechou, mesmo que o iPhone não tenha avisado. Refazer a tela agora tiraria o botão de baixo do dedo, então ela espera o toque acabar */
  document.addEventListener('pointerdown', () => { if (!U.menu) return; fechaMenu(false); setTimeout(() => { if (!U.menu) desenha(); }, 450); }, true);
  /* tem que abrir no próprio toque: depois de uma espera, o navegador recusa. A marca serve para voltar à coleta se o aparelho fechar o Terminal enquanto isso */
  function chama(e, c) { if (!c) return; ped = { c, e, saiu: false, passou: e !== cam, ate: Date.now() + ESPERA }; ft.aviso = ''; guarda(); memo.grava(ABERTA, JSON.stringify({ maq: c.maq, camera: e === cam, t: Date.now() })); e.value = ''; e.click(); if (e === cam) vigia(ped); descansa(); }
  /* câmera bloqueada no Android não dá erro nenhum, e no iPhone às vezes a tela dela não aparece: passado um tempo sem sair daqui, mostra o que fazer */
  function vigia(p) { setTimeout(() => { if (ped !== p) return; if (document.hidden || (SIS === 'android' && !document.hasFocus())) p.ate = Date.now() + ESPERA; else if (Date.now() >= p.ate) return semFoto(p); vigia(p); }, 400); }
  /* no celular o aviso e os outros caminhos ficariam abaixo do que a tela mostra */
  function veFoto() { const e = $('[data-passo="foto"]'), u = e && e.lastElementChild; if (u) u.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  function semFoto(p) { p.passou = true; ft.aviso = p.saiu ? '' : 'nada'; if (!p.c.foto) p.c.pede = 'foto'; descansa(); desenha(); veFoto(); }
  document.addEventListener('visibilitychange', () => { if (!ped) return; if (document.hidden) ped.saiu = true; else ped.ate = Date.now() + ESPERA; });
  function desistiu(e) { const p = ped; if (!p || p.e !== e) return; ped = null; memo.grava(ABERTA, null); /* no iPhone o aviso de que desistiu só vem se a câmera abriu */ if (SIS !== 'android') p.saiu = true; if (e === cam) semFoto(p); else descansa(); }
  async function chegou(e) { const p = ped, f = e.files[0]; if (!p || p.e !== e) return; if (!f) return desistiu(e); ped = null; await recebeFoto(p.c, f); e.value = ''; }
  async function recebeFoto(c, f) {
    ft.aviso = ''; ft.lendo = true; desenha(); let r = null, er = ''; try { r = await leFoto(f); } catch (x) { er = !f.size ? 'vazia' : /hei[cf]/i.test(f.type + f.name) ? 'heic' : 'arquivo'; }
    ft.lendo = false; ft.aviso = er; memo.grava(ABERTA, null); descansa(); if (r) { ft.vezes = 0; poeFoto(c, r); } else { c.pede = 'foto'; desenha(); veFoto(); }
  }

  /* ---------- a câmera de dentro do app ----------
     O pedido pode nunca responder (a pessoa não viu a pergunta, ou o sistema travou a câmera) e a imagem pode não vir. Passado o tempo aparecem os outros caminhos;
     se a câmera abrir depois disso, ela entra assim mesmo */
  const PORQUE = { NotAllowedError: ['O Terminal está sem permissão para usar a câmera.', `Para liberar: ${LIBERA[0].toLowerCase()}${LIBERA.slice(1)}`], NotFoundError: ['Não achei câmera neste aparelho.'], NotReadableError: ['Outro aplicativo está usando a câmera.', 'Feche o outro aplicativo e toque em Tentar de novo.'] };
  const preta = v => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 8; x.drawImage(v, 0, 0, 8, 8); return x.getImageData(0, 0, 8, 8).data.every((n, i) => i % 4 === 3 || n < 6); };
  function deDentro(c) {
    if (U.cam) return Promise.resolve(null); return new Promise(ok => {
      const d = document.createElement('div'), cel = SIS !== 'pc'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Câmera');
      d.innerHTML = `<video playsinline muted autoplay></video><div class="cam-tx"><p role="status"></p><div class="cam-ou">${cel ? `<button class="bt primario grande" data-cam="aparelho">${ic('camera')}Abrir a câmera do aparelho</button>` : ''}<button class="bt ${cel ? '' : 'primario '}grande" data-cam="galeria">${ic('imagem')}${cel ? 'Escolher da galeria' : 'Escolher um arquivo'}</button></div><span></span><small></small></div><div class="cam-pe"><button class="bt" data-cam="fecha">Cancelar</button><button class="cam-tira" data-cam="tira" aria-label="Tirar a foto" disabled></button><button class="bt cam-gal" data-cam="galeria">${cel ? 'Galeria' : 'Arquivo'}</button><button class="bt cam-nov" data-cam="denovo">Tentar de novo</button></div>`;
      const v = d.querySelector('video'), tx = d.querySelector('.cam-tx p'), ex = d.querySelector('.cam-tx > span'), cod = d.querySelector('small'), bt = d.querySelector('.cam-tira'); let fluxo = null, fechou = false, viva = false, vez = 0, rel = 0;
      const larga = () => { if (fluxo) fluxo.getTracks().forEach(t => t.stop()); fluxo = null; }, fica = (como, t, er, mais) => { viva = como === 'viva'; d.className = `cam ${como}`; bt.disabled = !viva; tx.textContent = t || ''; ex.textContent = mais || ''; cod.textContent = er ? `Código: ${er.name || er}` : ''; };
      const fim = r => { if (fechou) return; fechou = true; clearTimeout(rel); document.removeEventListener('visibilitychange', volta); larga(); v.srcObject = null; d.remove(); U.cam = null; descansa(); ok(r); };
      const pronta = () => { if (!viva && fluxo && !v.paused && v.videoWidth && v.readyState > 1) { clearTimeout(rel); fica('viva'); } }; for (const e of ['loadeddata', 'playing', 'timeupdate']) v.addEventListener(e, pronta);
      const liga = () => {
        const n = ++vez, md = navigator.mediaDevices, pede = q => md.getUserMedia({ audio: false, video: q }); larga(); fica('', 'Abrindo a câmera…'); clearTimeout(rel); if (!md || !md.getUserMedia) return fica('falhou', 'Este navegador não abre a câmera aqui dentro.', 'sem getUserMedia');
        rel = setTimeout(() => (fluxo ? fica('falhou', 'A câmera abriu, mas a imagem não veio.', 'sem imagem') : fica('falhou', 'A câmera ainda não abriu.', 'sem resposta', 'Se apareceu uma pergunta na tela, toque em Permitir.')), 6000);
        pede({ facingMode: { ideal: 'environment' }, width: { ideal: 1600 }, height: { ideal: 1200 } }).catch(e => { if (/NotReadable|Abort|Overconstrained/.test(e && e.name)) return pede(true); throw e; }).then(s => {
          if (fechou || n !== vez) return s.getTracks().forEach(t => t.stop()); fluxo = s; s.getVideoTracks()[0].addEventListener('ended', () => { if (fluxo === s) { larga(); fica('falhou', 'A câmera fechou sozinha.', 'ended'); } });
          v.srcObject = s; return v.play().then(pronta, () => { if (!viva && fluxo === s) tx.textContent = 'Toque na tela para ligar a imagem.'; });
        }, e => { if (fechou || n !== vez) return; clearTimeout(rel); const q = PORQUE[e && e.name] || ['A câmera não abriu.']; fica('falhou', q[0], e, q[1]); });
      };
      /* foi liberar a permissão, ou a tela apagou: na volta, tenta outra vez */
      const volta = () => { if (document.hidden) return; const t = fluxo && fluxo.getVideoTracks()[0]; if (!t || t.readyState === 'ended' || t.muted) liga(); else v.play().catch(() => {}); };
      d.addEventListener('click', ev => {
        const b = ev.target.closest('[data-cam]'), k = b && b.dataset.cam; if (k === 'fecha') return fim(null); if (k === 'denovo') return liga(); if (k === 'aparelho' || k === 'galeria') { fim(null); return chama(k === 'galeria' ? gal : cam, c); }
        if (fluxo && !viva) return v.play().then(pronta, () => {}); if (k !== 'tira' || !viva) return; const ruim = (t, er) => { larga(); fica('falhou', t, er); }; try { if (preta(v)) return ruim('A imagem da câmera está preta.', 'imagem preta'); fim(reduz(v, v.videoWidth, v.videoHeight)); } catch (e) { ruim('A foto não saiu.', e); }
      });
      U.cam = fim; document.addEventListener('visibilitychange', volta); document.body.appendChild(d); if (!cel) d.querySelector('[data-cam="fecha"]').focus(); descansa(); liga();
    });
  }
  document.addEventListener('keydown', ev => { if (U.cam && ev.key === 'Escape') { ev.stopImmediatePropagation(); U.cam(null); } }, true);
  /* o aparelho fechou o Terminal enquanto a câmera estava aberta, ou a pessoa fechou e abriu de novo: volta sozinho para a mesma coleta.
     No Android, quem já fechou uma vez passa a usar a câmera de dentro do app */
  (() => {
    let r = null; try { r = JSON.parse(memo.le(ABERTA) || 'null'); } catch (e) { /* marca estragada */ } memo.grava(ABERTA, null); if (!r || Date.now() - r.t > 20 * MIN) return; if (r.camera && SIS === 'android') memo.grava('camera', 'app');
    const espera = setInterval(() => { if (!B.pronto) return; clearInterval(espera); if (!['inicial', 'producao'].includes(U.tela) || !B.maquinas().some(m => m.id === r.maq)) return; vai('responsavel'); AC['col-nova']({ dataset: { id: r.maq } }); if (!U.m) mostra('foto'); toast('A coleta voltou de onde estava.', 5000); }, 80);
  })();
  /* troca de versão com a coleta aberta: o rascunho já está guardado, e a marca faz o app voltar para ela */
  const marca = () => { const c = U.col; if (!c) return; guarda(); memo.grava(ABERTA, JSON.stringify({ maq: c.maq, camera: false, t: Date.now() })); };
  K.coleta = { marca, lista, faltam, coletas, feita, idealDe, notaDe, minhaRegua, cfg, selo, quadro, progresso };
})();

/* ===================== dash.js ===================== */
/* Dashboard de produção dentro do Admin: as telas da dashboard que a fábrica já usa, com os apontamentos deste sistema.
   A régua é a hora de injetora. Cada produção rende tantas horas de meta (injetadas ÷ meta por hora, no máximo 120% do tempo que valeu).
     Desempenho = horas rendidas ÷ horas que valeram na injetora. Diz como a pessoa trabalhou.
     Eficiência = horas rendidas ÷ horas que as injetoras tinham nos turnos que trabalharam. Injetora parada conta zero.
   O dia em andamento aparece, mas fica fora da eficiência e dos turnos sem apontamento. */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, P = window.Parametros, Ab = window.Abas, { U, AC, JAN, ENT, DES, le, desenha, kit: K } = window.Terminal, MIN = R.MIN, HORA = R.HORA;
  const { $$, esc, int, dec, hm, dur, p2, primeiro, nomeCurto, plural, ic, letra, janela, toast, avisa, abre } = K;
  const { A, SEC, sessoes, soma, taxa, pctUm, rende, comMeta, refPct, dm, curta, iso, deIso, tit, turnosCom, LETRA_TIPO } = K.adm;
  Object.assign(K.T, {
    grafico: '<path d="M4 4v15a1 1 0 001 1h15"/><path d="M8 15l3.5-4.5 3 2.5L20 7"/>', quadros: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    fabrica: '<path d="M3.5 20.5h17V9l-5 3.5V9l-5 3.5V4.5h-5z"/><path d="M8.5 16.5h1M13 16.5h1M17 16.5h.5"/>', barras: '<path d="M4 20h16"/><path d="M7 20v-7M12 20V6M17 20v-10"/>', folha: '<path d="M14 3.5H7A1.5 1.5 0 005.5 5v14A1.5 1.5 0 007 20.5h10a1.5 1.5 0 001.5-1.5V8z"/><path d="M14 3.5V8h4.5"/><path d="M9 13h6M9 16.5h4"/>',
    desce: '<path d="M6 9l6 6 6-6"/>', calendario: '<rect x="4" y="5" width="16" height="15.5" rx="2"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>', alvo: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 12h.01"/>'
  });

  /* ---------- datas e números ---------- */
  const mais = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.getTime(); }, seqDias = (a, b) => { const l = []; for (let d = a; d <= b; d = mais(d, 1)) l.push(d); return l; };
  const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'], MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const hoje = () => R.diaDaMaquina(B.agora()), dma = d => `${dm(d)}/${String(new Date(d).getFullYear()).slice(2)}`, dsem = d => `${SEM[new Date(d).getDay()]}, ${dm(d)}`, dext = d => `${new Date(d).toLocaleDateString('pt-BR', { weekday: 'long' })}, ${dm(d)}`;
  const p1 = v => (v == null ? '–' : dec(v) + '%'), inteira = v => Math.round(R.arred(v, 6)), p0 = v => (v == null ? '–' : inteira(v) + '%'), hs = h => (h >= 1000 ? `${int(h)} h` : R.hNoMeio(Math.round(h * 60))), div = (a, b) => (b > 0 ? a / b * 100 : null), pts = v => `${dec(Math.abs(v))} ${Math.abs(v) >= 1.95 ? 'pontos' : 'ponto'}`;
  /* as quatro cores do mapa de calor são as da dashboard */
  const cor = v => (v >= 90 ? 'h4' : v >= 75 ? 'h3' : v >= 60 ? 'h2' : 'h1'), metas = () => B.tabela('metas')[0] || Object.assign({ id: 1, linha: '' }, Ab.METAS);
  const zona = (v, meta, menor) => (v == null ? '' : (menor ? v <= meta : v >= meta) ? 'ok' : (menor ? v <= meta * 1.4 : v >= meta * 0.85) ? 'avi' : 'rui');
  const percentil = (l, p) => { if (!l.length) return null; const s = l.slice().sort((a, b) => a - b), i = p / 100 * (s.length - 1), a = Math.floor(i), b = Math.ceil(i); return s[a] + (s[b] - s[a]) * (i - a); };
  const moda = l => { const c = new Map(); let m = null; for (const x of l) { c.set(x, (c.get(x) || 0) + 1); if (m == null || c.get(x) > c.get(m)) m = x; } return m; };
  const grupos = (l, k) => { const m = new Map(); for (const x of l) { const c = k(x); if (c == null || c === '') continue; if (m.has(c)) m.get(c).push(x); else m.set(c, [x]); } return m; };

  /* conta grande só é refeita quando chega dado novo, vira o minuto ou muda o filtro */
  const guardado = {}, versao = () => `${B.vez()}|${Math.floor(B.agora() / MIN)}`, uma = (nome, k, f) => { const c = guardado[nome]; if (c && c.k === k) return c.v; const v = f(); guardado[nome] = { k, v }; return v; };
  const todas = () => uma('todas', versao(), sessoes);

  /* ---------- período e filtros ---------- */
  const PER = { '1s': [7, '1 semana'], '1m': [30, '1 mês'], '6m': [182, '6 meses'], '1a': [365, '1 ano'] };
  const F = { per: '1m', de: null, ate: null, turno: [], op: [], maq: [], peca: [], mat: [], abre: '', q: '' }, G = { met: 'des', per: '1m' }, ORD = {}, V = { quebra: 'tudo', apG: '', apM: '', parDia: null, paradas: true, tudo: {} };
  const periodo = () => (F.per ? [mais(hoje(), 1 - PER[F.per][0]), hoje()] : [Math.min(F.de, F.ate), Math.min(hoje(), Math.max(F.de, F.ate))]), LISTAS = { turno: s => String(s.turno), op: s => s.operador, maq: s => s.maquina, peca: s => s.peca, mat: s => s.material };
  const passa = s => { for (const k in LISTAS) if (F[k].length && !F[k].includes(LISTAS[k](s))) return false; return true; }, temFiltro = () => Object.keys(LISTAS).some(k => F[k].length), chaveF = () => JSON.stringify([periodo(), F.turno, F.op, F.maq, F.peca, F.mat]);

  /* ---------- marcações: por que um turno ficou sem produção ---------- */
  const ordem = (d, x) => d + (R.turnoPorId(x) || { entra: 0 }).entra * MIN;
  const marcas = () => uma('marcas', versao(), () => {
    const exata = new Map(), seg = new Map();
    for (const a of B.tabela('anotacoes_calendario')) { const d = deIso(a.data); if (d == null) continue; const m = { dia: d, maquina: a.maquina, turno: a.turno_id, tipo: a.tipo, nota: a.nota || '', segue: !!a.segue, t: ordem(d, a.turno_id), fim: null }; exata.set(`${a.maquina}|${a.turno_id}|${d}`, m); if (m.segue) { if (!seg.has(m.maquina)) seg.set(m.maquina, []); seg.get(m.maquina).push(m); } }
    /* a que vale até voltar termina na primeira produção da injetora depois dela */
    for (const s of seg.size ? todas() : []) for (const m of seg.get(s.maquina) || []) { const t = ordem(s.dia, s.turno); if (t >= m.t && (m.fim == null || t < m.fim)) m.fim = t; }
    return { lista: [...exata.values()], de: (maq, x, d) => { const e = exata.get(`${maq}|${x}|${d}`); if (e) return e; const t = ordem(d, x); return (seg.get(maq) || []).filter(m => m.t <= t && (m.fim == null || t < m.fim)).sort((a, b) => b.t - a.t)[0] || null; } };
  });

  /* ---------- a conta de um período ---------- */
  const zero = () => ({ rend: 0, val: 0, h: 0, cap: 0, rendF: 0, hF: 0, inj: 0, pecas: 0, boas: 0, ref: 0, prev: 0, mnt: 0, pau: 0, n: 0, maqs: new Set() }), des = x => (x && x.val > 0 ? x.rend / x.val * 100 : null), efi = x => (x && x.cap > 0 ? x.rendF / x.cap * 100 : null), ocup = x => (x && x.cap > 0 ? Math.min(100, x.hF / x.cap * 100) : null), ref = x => (x && x.pecas > 0 ? x.ref / x.pecas * 100 : null);
  const poe = (x, s, fechado) => { const r = rende(s), h = s.valeu / HORA; x.rend += r; x.val += comMeta(s); x.h += h; if (fechado) { x.rendF += r; x.hF += h; } x.inj += s.injetadas; x.pecas += s.pecas; x.boas += s.boas; x.ref += s.refugo; x.prev += s.esperado * s.cavidades; x.mnt += s.mnt; x.pau += s.pau; x.n++; x.maqs.add(s.maquina); };
  /* injetora que não é das seis de sempre entra na conta no primeiro apontamento dela: cadastrar uma nova não derruba os meses de antes */
  const DE_SEMPRE = new Set(Ab.ABAS.listas.inicio.filter(x => x[0] === 'Injetora').map(x => x[1]));
  function calcula(de, ate, filtra) {
    const hj = hoje(), tudo = todas(), no = tudo.filter(s => s.dia >= de && s.dia <= ate), l = filtra ? no.filter(passa) : no, querM = n => !filtra || !F.maq.length || F.maq.includes(n), querT = x => !filtra || !F.turno.length || F.turno.includes(String(x));
    const estreia = new Map(); for (const s of tudo) if (!DE_SEMPRE.has(s.maquina) && !(estreia.get(s.maquina) <= s.dia)) estreia.set(s.maquina, s.dia); const cadastro = B.maquinas().filter(m => !m.fora).map(m => m.nome).filter(querM);
    /* turnos que alguém trabalhou em cada dia, na fábrica inteira, com as horas que cada um tinha com a injetora: sábado só com o turno A não vira dois turnos parados */
    const trab = new Map(), rodou = new Set(); for (const s of no) { if (!trab.has(s.dia)) trab.set(s.dia, new Map()); const d = trab.get(s.dia), h = (s.h && s.h.turno_min) || 0; if (!d.get(s.turno)) d.set(s.turno, h); rodou.add(`${s.maquina}|${s.turno}|${s.dia}`); }
    const r = { de, ate, no, l, trab, rodou, T: zero(), turnos: new Map(), dias: new Map(), cel: new Map(), maqs: new Map(), md: new Map(), vazios: { n: 0, tipo: { manutencao: 0, parada: 0, sem_operador: 0, outro: 0 }, sem: 0, maq: new Map() } }, no2 = (m, k) => { if (!m.has(k)) m.set(k, zero()); return m.get(k); };
    r.frota = d => { const f = cadastro.filter(n => !estreia.has(n) || estreia.get(n) <= d); for (const n of new Set(no.filter(s => s.dia === d && !f.includes(s.maquina) && querM(s.maquina)).map(s => s.maquina))) f.push(n); return f; };
    r.turnosDe = d => [...(trab.get(d) || new Map()).keys()].filter(querT).sort((a, b) => a - b);
    for (const s of l) {
      const f = s.dia < hj, k = `${s.maquina}|${s.turno}|${s.dia}`; poe(r.T, s, f); poe(no2(r.turnos, s.turno), s, f); poe(no2(r.maqs, s.maquina), s, f); let d = r.dias.get(s.dia); if (!d) { d = Object.assign(zero(), { t: new Map() }); r.dias.set(s.dia, d); } poe(d, s, f); poe(no2(d.t, s.turno), s, f);
      if (!r.cel.has(k)) r.cel.set(k, []); r.cel.get(k).push(s); poe(no2(r.md, `${s.maquina}|${s.dia}`), s, f);
    }
    const mk = marcas(), todasM = new Set();
    for (const d of trab.keys()) {
      const fr = r.frota(d); for (const n of fr) todasM.add(n); let D = r.dias.get(d); if (!D) { D = Object.assign(zero(), { t: new Map() }); r.dias.set(d, D); } D.frota = fr;
      for (const x of r.turnosDe(d)) {
        const cap = (trab.get(d).get(x) || R.doTurnoNaMaquina(x)) / 60, t = no2(D.t, x); t.frota = fr.length; t.parou = 0;
        for (const n of fr) {
          const foi = rodou.has(`${n}|${x}|${d}`); if (!foi) t.parou++; if (d >= hj) continue; for (const y of [r.T, D, t, no2(r.turnos, x), no2(r.maqs, n), no2(r.md, `${n}|${d}`)]) y.cap += cap; const m = r.maqs.get(n); m.vagas = (m.vagas || 0) + 1; if (foi) { if (!m.rodou) m.rodou = new Map(); m.rodou.set(x, (m.rodou.get(x) || 0) + 1); continue; }
          const w = mk.de(n, x, d), v = r.vazios; v.n++; if (!w) v.sem++; else { v.tipo[w.tipo]++; v.maq.set(n, (v.maq.get(n) || 0) + 1); }
        }
      }
    }
    /* sem nenhum dia com produção, as injetoras do cadastro ainda aparecem, paradas */
    r.injetoras = (todasM.size ? [...todasM] : cadastro).sort((a, b) => (/HORIZ/.test(a) - /HORIZ/.test(b)) || a.localeCompare(b, 'pt-BR', { numeric: true })); r.fechados = [...trab.keys()].filter(d => d < hj).length;
    const ds = [...r.dias.keys()].filter(d => d < hj && des(r.dias.get(d)) != null).sort((a, b) => des(r.dias.get(b)) - des(r.dias.get(a))); r.melhor = ds[0]; r.pior = ds[ds.length - 1]; return r;
  }
  const resumo = () => uma('periodo', versao() + chaveF(), () => calcula(...periodo(), true)), janelaG = () => [mais(hoje(), 1 - PER[G.per][0]), hoje()], resumoG = () => uma('grafico', versao() + G.per, () => calcula(...janelaG(), false));

  /* ---------- peças de tela ---------- */
  const tq = s => (K.pc() ? s : String(s || '').replace(/Clique/g, 'Toque').replace(/clique/g, 'toque').replace('clicando', 'tocando'));
  const pn = (t, sub, dir, corpo, cl) => `<section class="pn ${cl || ''}"><header class="pn-cab"><div><h2>${t}</h2>${sub ? `<span class="pn-sub">${tq(sub)}</span>` : ''}</div>${dir || ''}</header><div class="pn-corpo">${corpo}</div></section>`;
  const seg = (ac, l, sel) => `<span class="sg">${l.map(([k, n]) => `<button class="${k === sel ? 'on' : ''}" data-ac="${ac}" data-id="${k}" aria-pressed="${k === sel}">${n}</button>`).join('')}</span>`;
  /* faixa de números: um painel só, dividido. A marca na barra é a meta */
  const barra = (v, meta, cl, ate) => `<i class="nu-b ${cl || ''}"><u style="width:${Math.max(0, Math.min(100, (v || 0) / (ate || 100) * 100)).toFixed(1)}%"></u>${meta == null ? '' : `<s style="left:${Math.min(100, meta / (ate || 100) * 100).toFixed(1)}%"></s>`}</i>`;
  const nu = (k, v, un, sub, o) => { o = o || {}; const tg = o.id ? 'button' : 'div'; return `<${tg} class="nu"${o.id ? ` data-ac="d-conta" data-id="${o.id}"` : ''}><span class="nu-k">${k}</span><b class="nu-v${o.cl ? ' c-' + o.cl : ''}">${v}${un ? `<small>${un}</small>` : ''}</b>${o.barra || ''}<span class="nu-s">${tq(sub || '')}</span></${tg}>`; };
  const nums = l => `<div class="nums q${l.length}">${l.join('')}</div>`, rl = l => `<dl class="rl">${l.map(([k, v, cl, dica]) => `<div${dica ? ` data-dica="${esc(dica)}"` : ''}><dt>${k}</dt><dd${cl ? ` class="c-${cl}"` : ''}>${v}</dd></div>`).join('')}</dl>`, como = tx => `<details class="como"><summary>Como esta página conta</summary><p>${tx}</p></details>`;
  /* lista com barra: o maior enche a barra */
  function rank(l, o) { o = o || {}; const mx = Math.max(1e-9, ...l.map(x => x.v)); return l.length ? `<div class="rk">${l.map(x => { const tg = x.ac ? 'button' : 'div'; return `<${tg} class="rk-l${x.sel ? ' sel' : ''}"${x.ac ? ` data-ac="${x.ac}" data-id="${esc(x.id)}"` : ''}><span class="rk-n"><b>${esc(x.n)}</b>${x.s ? `<small>${x.s}</small>` : ''}</span><i class="${x.cl || o.cl || ''}"><u style="width:${(x.v / mx * 100).toFixed(1)}%"></u></i><strong>${x.tx}</strong></${tg}>`; }).join('')}</div>` : `<p class="vazio">${o.vazio || 'Nada nesse período.'}</p>`; }
  /* tabela que ordena no cabeçalho. col: k, t (título), n (número, alinha à direita), h (desenha), o (valor para ordenar) */
  function tab(id, cols, l, o) {
    o = o || {}; const [k, dir] = ORD[id] || o.ord || ['', 1], c = cols.find(x => x.k === k), val = c && (c.o || (r => r[c.k])), ls = c ? l.slice().sort((a, b) => { const x = val(a), y = val(b); if (x == null || y == null) return (x == null) - (y == null); return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR', { numeric: true }) : x - y) * dir; }) : l, max = V.tudo[id] ? 5000 : o.max || 60;
    return l.length ? `<div class="rola" data-rola="tb-${id}"><table class="t"><thead><tr>${cols.map(x => `<th class="${x.n ? 'n' : ''}${x.k === k ? ' ord' : ''}"${x.d ? ` data-dica="${esc(x.d)}"` : ''} ${x.k === k ? `aria-sort="${dir > 0 ? 'ascending' : 'descending'}"` : ''}><button data-ac="d-ord" data-tb="${id}" data-id="${x.k}" data-n="${x.n ? 1 : ''}">${x.t}<i>${x.k === k ? (dir > 0 ? '↑' : '↓') : ''}</i></button></th>`).join('')}</tr></thead><tbody>${ls.slice(0, max).map(r => `<tr${o.lin ? ' ' + o.lin(r) : ''}>${cols.map(x => `<td class="${x.n ? 'n' : ''}${x.cl ? ' ' + (typeof x.cl === 'function' ? x.cl(r) : x.cl) : ''}">${x.h(r)}</td>`).join('')}</tr>`).join('')}</tbody>${o.pe ? `<tfoot><tr>${o.pe.map((x, i) => `<td class="${cols[i].n ? 'n' : ''}">${x}</td>`).join('')}</tr></tfoot>` : ''}</table></div>${ls.length > max ? `<button class="mais-l" data-ac="d-tudo" data-id="${id}">Mostrar ${ls.length <= 5000 ? `as ${int(ls.length)}` : 'mais'} linhas</button>` : ''}` : `<p class="vazio">${tq(o.vazio || 'Nenhuma produção nesse período com esses filtros.')}</p>`;
  }
  /* linha no tempo. O traço tracejado é a meta e o fundo claro marca o período do filtro. Os textos ficam fora do desenho para não esticar */
  const PASSO = { 2: 0.5, 4: 1, 6: 2, 10: 2, 15: 5, 20: 5, 30: 10, 50: 10, 100: 20, 120: 20, 140: 20 };
  function grafico(l, o) {
    if (!l.length) return `<p class="vazio">${o.vazio || 'Nenhum dia com produção nesse período.'}</p>`;
    const mx = Math.max(o.meta || 0, ...l.map(p => p.v)), teto = o.tetos.find(t => mx <= t) || Math.ceil(mx / 20) * 20, n = l.length, x = i => (n === 1 ? 50 : i / (n - 1) * 100), y = v => Math.max(0, v / teto * 100), w = n === 1 ? 30 : 100 / (n - 1), passo = PASSO[teto] || teto / 5, risc = []; for (let v = 0; v <= teto + 1e-9; v += passo) risc.push(v);
    const fx = o.faixa ? l.map((p, i) => (p.d >= o.faixa[0] && p.d <= o.faixa[1] ? i : -1)).filter(i => i >= 0) : [], a = fx.length && fx.length < n ? Math.max(0, x(fx[0]) - w / 2) : null, b = a == null ? 0 : Math.min(100, x(fx[fx.length - 1]) + w / 2), max = o.rotulos || 11, cada = Math.ceil(n / max), rot = l.map((p, i) => i).filter(i => i === n - 1 || (i % cada === 0 && n - 1 - i >= cada * 0.7));
    return `<div class="gr ${o.cl || ''}"><div class="gr-y">${risc.map(v => `<span style="bottom:${y(v).toFixed(2)}%">${dec(v, teto < 10 ? 1 : 0)}%</span>`).join('')}</div><div class="gr-a">${a == null ? '' : `<span class="gr-f" style="left:${a.toFixed(2)}%;width:${(b - a).toFixed(2)}%"></span>`}${risc.map(v => `<span class="gr-r" style="bottom:${y(v).toFixed(2)}%"></span>`).join('')}
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path class="gr-s" d="M${(x(0) * 10).toFixed(1)} 100L${l.map((p, i) => `${(x(i) * 10).toFixed(1)} ${(100 - y(p.v)).toFixed(2)}`).join('L')}L${(x(n - 1) * 10).toFixed(1)} 100Z"/><path class="gr-l" d="M${l.map((p, i) => `${(x(i) * 10).toFixed(1)} ${(100 - y(p.v)).toFixed(2)}`).join('L')}"/></svg>
      ${o.meta == null ? '' : `<span class="gr-m" style="bottom:${y(o.meta).toFixed(2)}%"><em>${o.metaTx}</em></span>`}${l.map((p, i) => `<button class="gr-p${n > 70 ? ' fino' : ''}${p.d === hoje() ? ' hj' : ''}" style="left:${(x(i) - w / 2).toFixed(3)}%;width:${w.toFixed(3)}%" data-ac="d-dia" data-id="${p.d}" data-dica="${esc(p.dica)}" aria-label="${esc(p.dica.replace(/\|/g, ', '))}"><i style="bottom:${y(p.v).toFixed(2)}%"></i></button>`).join('')}</div>
      <div class="gr-x">${rot.map(i => `<span style="left:${x(i).toFixed(2)}%">${dm(l[i].d)}</span>`).join('')}</div></div>`;
  }

  /* ---------- barra de filtros ---------- */
  const NOME_F = { turno: 'Turno', op: 'Operador', maq: 'Injetora', peca: 'Peça', mat: 'Matéria-prima' };
  const opcoes = k => uma('op-' + k, versao() + periodo(), () => { const [a, b] = periodo(), no = todas().filter(s => s.dia >= a && s.dia <= b), c = grupos(no, LISTAS[k]); if (k === 'turno') return turnosCom(no).map(t => [String(t.id), t.nome, (c.get(String(t.id)) || []).length]); if (k === 'maq') return B.maquinas().map(m => [m.nome, m.nome, (c.get(m.nome) || []).length]); return [...c].map(([n, l]) => [n, n, l.length]).sort((x, y) => x[1].localeCompare(y[1], 'pt-BR', { numeric: true })); });
  const acha = (n, q) => !q || Ab.semAcento(n).includes(Ab.semAcento(q));
  function painelF(k) {
    const l = opcoes(k), fora = F[k].filter(x => !l.some(o => o[0] === x)).map(x => [x, k === 'turno' ? (R.turnoPorId(x) || {}).nome || x : x, 0]), t = fora.concat(l);
    return `<div class="fi-p" role="dialog" aria-label="${NOME_F[k]}"><i data-d="fi-lado"></i>${t.length > 7 ? `<label class="fi-q">${ic('lupa')}<input id="fi-q" type="search" autocomplete="off" placeholder="Procurar" data-in="fi-busca" value="${esc(F.q)}"></label>` : ''}<div class="fi-l" data-rola="fi">${t.map(([v, n, q]) => `<button class="fi-o" role="checkbox" aria-checked="${F[k].includes(v)}" data-ac="fi-op" data-id="${esc(v)}" ${acha(n, F.q) ? '' : 'hidden'}><i>${F[k].includes(v) ? ic('certo') : ''}</i><span>${esc(n)}</span><em>${q}</em></button>`).join('') || '<p class="vazio">Nada nesse período.</p>'}</div>${F[k].length ? `<button class="fi-z" data-ac="fi-zera" data-id="${k}">Tirar este filtro</button>` : ''}</div>`;
  }
  function filtros(o) {
    o = o || {}; const [a, b] = periodo(), fi = k => { const s = F[k], n = s.length === 1 ? (k === 'turno' ? (R.turnoPorId(s[0]) || {}).letra : k === 'maq' ? curta(s[0]) : k === 'op' ? nomeCurto(s[0]) : s[0]) : s.length; return `<div class="fi${F.abre === k ? ' aberto' : ''}"><button class="fi-b${s.length ? ' tem' : ''}" data-ac="fi-abre" data-id="${k}" aria-expanded="${F.abre === k}"><span>${NOME_F[k]}</span>${s.length ? `<b>${esc(n)}</b>` : ''}${ic('desce')}</button>${F.abre === k ? painelF(k) : ''}</div>`; };
    return `<div class="fis" data-rola="fis">${o.semPer ? '' : `${seg('fi-per', Object.entries(PER).map(([k, v]) => [k, v[1]]), F.per)}<div class="fi${F.abre === 'data' ? ' aberto' : ''}"><button class="fi-b${F.per ? '' : ' tem'}" data-ac="fi-abre" data-id="data" aria-expanded="${F.abre === 'data'}">${ic('calendario')}<span>${dma(a)} a ${dma(b)}</span></button>${F.abre === 'data' ? `<div class="fi-p fi-d"><i data-d="fi-lado"></i><label>De<input type="date" id="fi-de" data-ch="fi-de" value="${iso(a)}" max="${iso(hoje())}"></label><label>Até<input type="date" id="fi-ate" data-ch="fi-ate" value="${iso(b)}" max="${iso(hoje())}"></label></div>` : ''}</div><span class="fis-d"></span>`}${Object.keys(LISTAS).filter(k => !(o.sem || []).includes(k)).map(fi).join('')}${temFiltro() ? `<button class="fi-limpa" data-ac="fi-limpa">${ic('fecha')}Limpar filtros</button>` : ''}</div>`;
  }
  /* o quadro abre embaixo do botão; perto da borda ele encosta nela em vez de sair da tela */
  DES['fi-lado'] = x => { const q = x.parentNode, c = $$('.adm-corpo')[0]; q.style.marginLeft = ''; if (c && getComputedStyle(q).position === 'absolute') { const s = q.getBoundingClientRect().right - c.getBoundingClientRect().left - c.clientWidth + 16; if (s > 0) q.style.marginLeft = -s + 'px'; } return ''; };
  const abreF = k => { F.abre = k; F.q = ''; desenha(); if (k) K.foca('#fi-q'); };
  Object.assign(AC, {
    'fi-per': b => { F.per = b.dataset.id; F.abre = ''; desenha(); }, 'fi-abre': b => abreF(F.abre === b.dataset.id ? '' : b.dataset.id), 'fi-limpa': () => { for (const k in LISTAS) F[k] = []; F.abre = ''; desenha(); }, 'fi-zera': b => { F[b.dataset.id] = []; desenha(); },
    'fi-op': b => { const l = F[F.abre], v = b.dataset.id; F[F.abre] = l.includes(v) ? l.filter(x => x !== v) : l.concat(v); desenha(); }
  });
  /* a busca só esconde: a página inteira não é refeita a cada tecla */
  ENT['fi-busca'] = v => { F.q = v; for (const o of $$('.fi-o')) o.hidden = !acha(o.children[1].textContent, v); K.anota(); };
  for (const k of ['de', 'ate']) ENT['fi-' + k] = v => { const d = deIso(v); if (d == null) return; const [a, b] = periodo(); F.per = ''; F.de = k === 'de' ? d : a; F.ate = k === 'ate' ? d : b; if (F.de > F.ate) F[k === 'de' ? 'ate' : 'de'] = d; desenha(); };
  document.addEventListener('click', ev => { if (F.abre && !(ev.target.closest && ev.target.closest('.fi')) && document.contains(ev.target)) { F.abre = ''; desenha(); } });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && F.abre && !U.m) abreF(''); });

  /* o histórico vem da planilha conforme o período: a tela mostra o que já tem e completa sozinha */
  const busca = (...ds) => K.adm.buscando('historico_turnos', mais(Math.min(...ds), -1)), doFiltro = () => { const [a, b] = periodo(); return a === b ? dsem(a) : `${dma(a)} a ${dma(b)}`; };
  const pagina = (t, sub, corpo, o) => { o = o || {}; const [a] = periodo(); return `<div class="dsh${o.largo ? ' largo' : ''}">${tit(t, sub, o.dir)}${o.semFiltro ? '' : filtros(o)}${busca(a, ...(o.desde ? [o.desde] : []))}${corpo}</div>`; };

  /* ---------- Visão geral, Painel ---------- */
  const serie = (r, m) => [...r.dias].filter(([d, x]) => (m === 'efi' ? d < hoje() && efi(x) != null : m === 'ref' ? ref(x) != null : des(x) != null)).sort((a, b) => a[0] - b[0]).map(([d, x]) => {
    const v = m === 'efi' ? efi(x) : m === 'ref' ? ref(x) : des(x), and = d === hoje() ? ', em andamento' : '';
    return { d, v, dica: `${dsem(d)}${and}|${m === 'ref' ? `${p1(v)} de refugo` : `${p1(v)} ${m === 'efi' ? 'de eficiência' : 'da meta'}`}|${m === 'ref' ? `${int(x.ref)} refugadas de ${int(x.pecas)} peças` : m === 'efi' ? `${hs(x.rendF)} rendidas de ${hs(x.cap)} de injetora` : `${hs(x.rend)} rendidas em ${hs(x.val)} na injetora`}` };
  });
  const TETOS = [100, 120, 140], TETOS_R = [2, 4, 6, 10, 15, 20, 30, 50, 100];
  SEC['d-painel'] = () => {
    const r = resumo(), g = resumoG(), M = metas(), T = r.T, vD = des(T), vE = efi(T), vR = ref(T), fr = r.injetoras.length, sem = r.injetoras.filter(n => !(r.maqs.get(n) || {}).n), falta = (v, m) => (v == null ? '' : v >= m ? ', acima dela' : `, faltam ${pts(m - v)}`), Z = r.vazios, per = [r.de, r.ate];
    return pagina('Painel', `Como a fábrica foi, de ${doFiltro()}`, `${nums([
      nu('Desempenho', p1(vD).replace('%', ''), vD == null ? '' : '%', `meta ${dec(M.des)}%${falta(vD, M.des)}`, { id: 'des', cl: zona(vD, M.des), barra: barra(vD, M.des, zona(vD, M.des), 120) }), nu('Eficiência', p1(vE).replace('%', ''), vE == null ? '' : '%', `meta ${dec(M.efi)}%, injetora parada conta zero`, { id: 'efi', cl: zona(vE, M.efi), barra: barra(vE, M.efi, zona(vE, M.efi)) }),
      nu('Refugo', p1(vR).replace('%', ''), vR == null ? '' : '%', `meta até ${dec(M.ref)}%`, { id: 'ref', cl: zona(vR, M.ref, true), barra: barra(vR, M.ref, zona(vR, M.ref, true), Math.max(10, M.ref * 2)) }), nu('Peças boas', int(T.boas), '', `de ${int(T.prev)} previstas, ${p0(div(T.boas, T.prev))}`, { id: 'boas' }),
      nu('Injetoras ativas', fr - sem.length, `de ${fr}`, sem.length ? `sem apontamento: ${sem.map(curta).map(esc).join(', ')}` : 'todas apontaram', { id: 'ativas' })])}
      <div class="gd g21">${pn(G.met === 'efi' ? 'Eficiência por dia' : 'Desempenho por dia', 'Período próprio, não segue os filtros', `<span class="pn-dir">${seg('g-met', [['des', 'Desempenho'], ['efi', 'Eficiência']], G.met)}${seg('g-per', Object.entries(PER).map(([k, v]) => [k, v[1]]), G.per)}</span>`, grafico(serie(g, G.met), { meta: G.met === 'efi' ? M.efi : M.des, metaTx: `meta ${dec(G.met === 'efi' ? M.efi : M.des)}%`, tetos: TETOS, faixa: per }))}
        ${pn('Resumo do período', '', '', rl([['Melhor dia', r.melhor == null ? '–' : `${dsem(r.melhor)}, ${p0(des(r.dias.get(r.melhor)))}`, 'ok'], ['Pior dia', r.pior == null || r.pior === r.melhor ? '–' : `${dsem(r.pior)}, ${p0(des(r.dias.get(r.pior)))}`, 'rui'], ['Injetoras ocupadas', p0(ocup(T)), '', 'Horas com produção sobre as horas que as injetoras tinham'], ['Horas em manutenção', T.mnt ? dur(T.mnt) : '0h'], ['Horas ausente', T.pau >= MIN ? dur(T.pau) : '0h', '', 'Tempo que os operadores marcaram com o botão Ausente. Conta na meta'], ['Dias com produção', `${r.trab.size}`], ['Turnos apontados', int(T.n)], ['Peças previstas', int(T.prev)]]))}
        ${pn('Refugo por dia', 'Peças refugadas sobre peças feitas', '', grafico(serie(g, 'ref'), { meta: M.ref, metaTx: `até ${dec(M.ref)}%`, tetos: TETOS_R, faixa: per, cl: 'lar' }))}
        ${pn('Turnos sem apontamento', 'Injetora parada um turno inteiro, sem contar hoje', '', `${rl([['No período', int(Z.n)], ['Com motivo marcado', `${int(Z.n - Z.sem)}${Z.n ? `, ${p0(div(Z.n - Z.sem, Z.n))}` : ''}`], ['Manutenção', int(Z.tipo.manutencao)], ['Sem operador', int(Z.tipo.sem_operador)], ['Parada não planejada', int(Z.tipo.parada)], ['Outro', int(Z.tipo.outro)]])}<button class="lk" data-ac="rota" data-id="d-paradas">Ver as paradas marcadas</button>`)}</div>
      ${mapa(r)}${como('<b>Desempenho</b> é quanto foi feito sobre a meta das horas que a pessoa ficou na injetora: café, almoço e manutenção não contam contra ela; o tempo ausente conta. <b>Eficiência</b> usa as mesmas peças, mas divide pelas horas que as injetoras tinham nos turnos que trabalharam: máquina parada conta zero. As duas batem assim: eficiência é o desempenho vezes a ocupação. Cada produção conta no máximo 120% da meta dela, para um número digitado errado não puxar a média. Hoje aparece no mapa, mas só entra na eficiência amanhã.')}`, { largo: true });
  };
  Object.assign(AC, { 'g-met': b => { G.met = b.dataset.id; desenha(); }, 'g-per': b => { G.per = b.dataset.id; desenha(); }, 'mapa-par': () => { V.paradas = !V.paradas; desenha(); },
    /* da injetora no Máquinas ao vivo para a linha dela no mapa. O filtro que a esconderia sai, e o gráfico volta para Desempenho, que mostra turno por turno */
    'ver-mapa': b => { V.alvo = b.dataset.id; G.met = 'des'; if (F.maq.length && !F.maq.includes(V.alvo)) F.maq = []; AC.rota({ dataset: { id: 'd-painel' } }); const mostra = n => { const e = document.querySelector('.mc-alvo'); if (e) e.closest('.pn').scrollIntoView({ block: 'center' }); else if (n) setTimeout(() => mostra(n - 1), 120); }; mostra(10); setTimeout(() => { V.alvo = null; if (U.tela === 'admin') desenha(); }, 12000); } });

  /* mapa de calor: uma linha por injetora e, em cada dia, uma coluna por turno. Com o gráfico em Eficiência, um quadro só por dia */
  function mapa(r) {
    const hj = hoje(), TT = turnosCom(r.no).filter(t => !F.turno.length || F.turno.includes(String(t.id))), n = TT.length, ds = seqDias(r.de, r.ate), mk = marcas(), meses = grupos(ds, d => { const x = new Date(d); return `${MES[x.getMonth()]} ${x.getFullYear()}`; }), folga = d => !r.trab.has(d) && new Date(d).getDay() === 0, porDia = G.met === 'efi';
    const pe = (tx, f, k) => `<tr class="mc-r"><th>${tx}</th>${ds.map(d => (folga(d) ? `<td class="mc-dom"></td>` : TT.map((t, i) => { const x = r.trab.has(d) && r.trab.get(d).has(t.id) ? r.dias.get(d) && r.dias.get(d).t.get(t.id) : null, v = x ? f(x, d) : null; return `<td class="${i ? '' : 'mc-i'}"${v == null ? '' : ` data-dica="@mc-pe" data-kk="${k}" data-dd="${d}" data-tt="${t.id}"`}>${v == null ? '' : v}</td>`; }).join(''))).join('')}</tr>`;
    const cel = (m, d, t, i) => {
      const k = `${m}|${t.id}|${d}`, l = r.cel.get(k), cl = i ? '' : 'mc-i ', at = `data-ac="cel" data-id="${esc(k)}" data-dica="@mc"`;
      if (l) { const v = taxa(l), par = V.paradas && l.some(s => s.parada); return `<td class="${cl}mc ${v == null ? 'h0' : cor(v)}${par ? ' prd' : ''}" ${at}>${v == null ? '!' : Math.round(v)}</td>`; }
      /* rodou, mas com outra pessoa, peça ou material: o filtro escondeu */ if (r.rodou.has(k)) return `<td class="${cl}mc-f"></td>`; const w = mk.de(m, t.id, d); if (w) return `<td class="${cl}mc mrc" ${at}>${LETRA_TIPO[w.tipo]}</td>`;
      return r.trab.has(d) && r.trab.get(d).has(t.id) ? `<td class="${cl}mc vaz" ${at}></td>` : `<td class="${cl}mc-n"></td>`;
    };
    const dia = (m, d) => { const v = efi(r.md.get(`${m}|${d}`)); return v == null ? `<td class="mc-i" colspan="${n}"></td>` : `<td class="mc-i mc ${v ? cor(v) : 'vaz'}" colspan="${n}" data-ac="d-maqdia" data-id="${esc(`${m}|${d}`)}" data-dica="@mc-dia">${v ? Math.round(v) : 0}</td>`; };
    const topo = ds.length && n ? `<div class="mc-w" data-rola="mc" data-fim="1"><table class="mct"><thead>${meses.size > 1 ? `<tr class="mc-m"><th></th>${[...meses].map(([m, l]) => `<th colspan="${l.reduce((q, d) => q + (folga(d) ? 1 : n), 0)}"><span>${m}</span></th>`).join('')}</tr>` : ''}<tr><th rowspan="2">Injetora</th>${ds.map(d => (folga(d) ? '<th rowspan="2" class="mc-dom"></th>' : `<th colspan="${n}" class="mc-i${d === hj ? ' mc-hoje' : ''}"><button data-ac="d-dia" data-id="${d}" data-dica="${esc(`${dsem(d)}${d === hj ? ', em andamento' : ''}|Ver o dia inteiro`)}">${n > 1 ? `<small>${SEM[new Date(d).getDay()]}</small> ` : ''}${new Date(d).getDate()}</button></th>`)).join('')}</tr>
      <tr class="mc-t">${ds.map(d => (folga(d) ? '' : TT.map((t, i) => `<th class="${i ? '' : 'mc-i'}">${t.letra}</th>`).join(''))).join('')}</tr></thead><tbody>${r.injetoras.map(m => `<tr${m === V.alvo ? ' class="mc-alvo"' : ''}><th><button data-ac="d-maq" data-id="${esc(m)}">${esc(K.pc() ? m : curta(m))}</button></th>${ds.map(d => (folga(d) ? '<td class="mc-dom"></td>' : porDia ? dia(m, d) : TT.map((t, i) => cel(m, d, t, i)).join(''))).join('')}</tr>`).join('')}</tbody>
      <tbody class="mc-res">${pe('Eficiência', (x, d) => (d < hj ? p0(efi(x)) : null), 'efi')}${pe('Média de quem rodou', x => (des(x) == null ? null : p0(des(x))), 'des')}${pe('Refugo', x => (ref(x) == null ? null : dec(ref(x)) + '%'), 'ref')}${pe('Injetoras paradas', x => x.parou, 'par')}</tbody></table></div>` : '<p class="vazio">Nenhuma produção nesse período.</p>';
    return pn('Mapa de calor', porDia ? 'Eficiência de cada injetora no dia, em %: turno parado conta zero. Hoje entra quando o dia acabar' : 'Quanto da meta cada injetora fez em cada turno, em %. Clique no quadro para ver quem produziu, ou para dizer por que ficou parada', `<span class="pn-dir">${porDia ? '' : `<button class="ck${V.paradas ? ' on' : ''}" data-ac="mapa-par" role="switch" aria-checked="${V.paradas}"><i></i>Marcar quem teve parada</button>`}</span>`, `${topo}<p class="lg"><span><i class="h1"></i>abaixo de 60</span><span><i class="h2"></i>60 a 74</span><span><i class="h3"></i>75 a 89</span><span><i class="h4"></i>90 ou mais</span>${porDia ? '<span><i class="vaz"></i>não rodou no dia</span>' : `<span><i class="mrc"></i>parada com motivo</span><span><i class="vaz"></i>sem apontamento</span>${V.paradas ? '<span><i class="h4 prd"></i>teve parada no turno</span>' : ''}`}</p>`, 'pn-mapa');
  }
  /* o texto que segue o mouse no mapa só é montado na hora: num ano são milhares de quadros */
  K.dicas = {
    mc(el) {
      const [m, x, dd] = el.dataset.id.split('|'), d = Number(dd), t = Number(x), l = resumo().cel.get(el.dataset.id), tu = R.turnoPorId(t), cab = `${curta(m)}, ${tu.nome}, ${dsem(d)}`; if (!l) { const w = marcas().de(m, t, d); return `${cab}|${w ? `${Ab.TIPOS[w.tipo]}${w.nota ? ': ' + w.nota : ''}${w.segue ? `|Desde ${dsem(w.dia)}, até voltar a produzir` : ''}` : 'Sem apontamento|Clique para dizer por quê'}`; }
      const v = taxa(l), mnt = soma(l, s => s.mnt); return `${cab}|${v == null ? 'Sem meta para comparar' : p0(v) + ' da meta'}|${l.map(s => `${nomeCurto(s.operador)}: ${int(s.injetadas)} injetadas em ${hs(s.valeu / HORA)}${s.viva ? ', agora' : ''}`).join('|')}${mnt ? `|${dur(mnt)} em manutenção` : ''}${soma(l, s => s.pau) >= MIN ? `|${dur(soma(l, s => s.pau))} ausente` : ''}${l.filter(s => s.parada && s.parada !== 'Manutenção').map(s => `|Parada: ${s.parada}`).join('')}`;
    },
    'mc-dia'(el) {
      const [m, dd] = el.dataset.id.split('|'), d = Number(dd), r = resumo(), x = r.md.get(el.dataset.id), l = r.turnosDe(d).map(t => { const c = r.cel.get(`${m}|${t}|${d}`), tu = R.turnoPorId(t); return `${tu.nome}: ${c ? `${p0(taxa(c))} da meta em ${hs(soma(c, s => s.valeu) / HORA)}` : 'parado'}`; });
      return `${curta(m)}, ${dsem(d)}|${p0(efi(x))} de eficiência|${l.join('|')}|${hs(x.rendF)} rendidas de ${hs(x.cap)} de injetora`;
    },
    'mc-pe'(el) {
      const d = Number(el.dataset.dd), t = Number(el.dataset.tt), x = resumo().dias.get(d).t.get(t), cab = `${dsem(d)}, ${R.turnoPorId(t).nome}`;
      return `${cab}|${{ efi: `${hs(x.rendF)} rendidas de ${hs(x.cap)}|${plural(x.frota, 'injetora', 'injetoras')} no turno`, des: `${hs(x.rend)} rendidas em ${hs(x.val)}|Só quem produziu: ${plural(x.maqs.size, 'injetora', 'injetoras')}`, ref: `${int(x.ref)} refugadas de ${int(x.pecas)} peças`, par: `${x.parou} de ${x.frota} sem apontamento` }[el.dataset.kk]}`;
    }
  };

  /* ---------- a mesma produção em mais de uma parte ----------
     Encerrou e começou de novo, ou voltou para a injetora depois: mesma pessoa, no mesmo dia e turno, na mesma injetora e com a mesma peça é uma linha só, com tudo somado. A peça é a mesma
     pelo nome ou pela ordem, porque o nome pode ter mudado no cadastro. Na planilha cada parte continua na linha dela */
  const previstas = s => (s.partes || [s]).reduce((n, x) => n + x.esperado * x.cavidades, 0), limpo = v => Ab.semAcento(v).replace(/\s+/g, ''), SOMAM = ['injetadas', 'refugo', 'pecas', 'boas', 'esperado', 'maq', 'mnt', 'pau', 'valeu', 'caixas'];
  function junta(l) {
    const r = [], m = new Map(); for (const s of l) {
      const k = [s.dia, s.turno, s.operador, s.maquina].join('|'), g = m.get(k) || [], ja = g.find(x => x[0].op === s.op || (limpo(x[0].peca) === limpo(s.peca) && limpo(x[0].material) === limpo(s.material))); if (!m.has(k)) m.set(k, g); if (ja) ja.push(s); else { const n = [s]; g.push(n); r.push(n); }
    }
    return r.map(p => { if (p.length < 2) return p[0]; const l = p.slice().sort((a, b) => (a.fim || Infinity) - (b.fim || Infinity)), u = l[l.length - 1], x = Object.assign({}, u, { partes: l, viva: l.some(s => s.viva), aberta: l.some(s => s.aberta), parada: (l.find(s => s.parada) || u).parada, pausas: l.flatMap(s => s.pausas) }); for (const c of SOMAM) x[c] = soma(l, s => s[c] || 0); const ab = l.find(s => s.viva) || l.find(s => s.aberta); if (ab) x.fora = ab.fora; return x; });
  }
  /* turnos trabalhados, e não produções: quem abriu duas no mesmo turno trabalhou um */
  const nTurnos = l => new Set(l.map(s => `${s.dia}|${s.turno}`)).size;
  /* ---------- janelas de detalhe ---------- */
  const COL = {
    dia: { k: 'dia', t: 'Dia', h: s => dm(s.dia), o: s => s.dia * 10 + s.turno }, maq: { k: 'maquina', t: 'Injetora', h: s => esc(curta(s.maquina)), cl: 'f' }, turno: { k: 'turno', t: 'Turno', h: s => letra(s.turno) }, op: { k: 'operador', t: 'Operador', h: s => { const n = (s.partes || [s]).filter(x => x.h && x.h.lancado).length; return esc(s.operador) + (s.partes ? `<small class="ab">em ${s.partes.length} partes${n ? `, ${n} ${n === 1 ? 'lançada' : 'lançadas'} depois` : ''}</small>` : n ? '<small class="ab">lançado depois</small>' : ''); }, cl: 'f' }, peca: { k: 'peca', t: 'Peça', h: s => esc(s.peca) }, mat: { k: 'material', t: 'Matéria-prima', h: s => esc(s.material) },
    inj: { k: 'injetadas', t: 'Injetadas', n: 1, h: s => int(s.injetadas) }, prev: { k: 'prev', t: 'Previstas', n: 1, h: s => int(previstas(s)), o: previstas, d: 'Peças pela meta, no tempo em que a pessoa ficou na injetora' }, boas: { k: 'boas', t: 'Boas', n: 1, h: s => int(s.boas) }, ref: { k: 'refugo', t: 'Refugo', n: 1, h: s => (s.pecas ? p1(s.refugo / s.pecas * 100) : '–'), o: s => (s.pecas ? s.refugo / s.pecas : null) }, mnt: { k: 'mnt', t: 'Manutenção', n: 1, h: s => (s.mnt ? dur(s.mnt) : '–') }, pau: { k: 'pau', t: 'Pausa', n: 1, h: s => (s.pau >= MIN ? dur(s.pau) : '–'), d: 'Tempo que o operador ficou ausente da máquina, no botão Ausente. Conta na meta' }, h: { k: 'valeu', t: 'Na injetora', n: 1, h: s => hs(s.valeu / HORA) },
    obs: { k: 'parada', t: 'Parada', h: s => (s.parada ? esc(s.parada) : s.aberta ? '' : 'Não'), cl: 'd' }, des: { k: 'des', t: 'Da meta', n: 1, h: s => marcaDes(pctUm(s)) + (s.aberta ? `<small class="ab">${s.viva ? 'agora' : 'em ' + esc(s.fora)}</small>` : ''), o: s => pctUm(s) }
  };
  const marcaDes = v => (v == null ? '–' : `<span class="mz"><i class="${cor(v)}"></i>${inteira(v)}%</span>`), linTurno = s => (s.partes ? `class="cl" data-ac="ver-partes" data-id="${esc(s.partes.map(x => x.id).join('|'))}"` : `class="cl" data-ac="ver-turno" data-id="${esc(s.id)}"`);
  const fecha = '<button class="bt grande" data-ac="fecha">Fechar</button>', numsDe = x => nums([nu('Da meta', p0(des(x)), '', '', { cl: zona(des(x), metas().des) }), nu('Peças boas', int(x.boas), '', `${int(x.inj)} injetadas`), nu('Refugo', p1(ref(x)), '', plural(x.ref, 'peça', 'peças'), { cl: zona(ref(x), metas().ref, true) }), nu('Manutenção', x.mnt ? dur(x.mnt) : '0', '', ''), nu('Ausente', x.pau >= MIN ? dur(x.pau) : '0', '', '')]);
  const somaDe = l => { const x = zero(); for (const s of l) poe(x, s, true); return x; };
  AC['ver-partes'] = b => abre('partes', { ids: b.dataset.id.split('|') });
  JAN.partes = m => {
    const l = todas().filter(s => m.ids.includes(s.id)), s = junta(l)[0]; if (!s) return janela('Turno', '<p class="sub">Este turno não existe mais.</p>'); const inicio = x => (x.h && x.h.trechos && x.h.trechos.length ? x.h.trechos[0][0] : (R.sessao(B.visao(K.adm.idMaq(x.maquina)), x.id) || { trechos: [{ i: x.dia }] }).trechos[0].i);
    return janela(esc(s.operador), `<p class="sub">${esc((R.turnoPorId(s.turno) || {}).nome || '')}, ${esc(s.maquina)}, ${esc(s.peca)}, ${dm(s.dia)}</p>${numsDe(somaDe(l))}${tab('jpartes', [{ k: 'i', t: 'Horário', h: x => `das ${K.hm(inicio(x))} ${x.fim ? `às ${K.hm(x.fim)}` : 'até agora'}${x.h && x.h.lancado ? '<small class="ab">lançada depois</small>' : ''}`, o: inicio, cl: 'f' }, COL.inj, COL.prev, COL.boas, COL.ref, COL.mnt, COL.des], l, { ord: ['i', 1], lin: linTurno })}<p class="dica">Clique numa parte para ver o hora a hora dela, corrigir ou imprimir etiqueta.</p>${fecha}`, { classe: 'larga gaveta' });
  };
  JAN.ddia = m => { const l = todas().filter(s => s.dia === m.dia && (m.solto || passa(s)) && (!m.maq || s.maquina === m.maq)), d = new Date(m.dia); return janela((m.maq ? curta(m.maq) + ', ' : '') + d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }).replace(/^./, c => (m.maq ? c : c.toUpperCase())), `${l.length ? numsDe(somaDe(l)) : ''}${tab('jdia', [COL.maq, COL.turno, COL.op, COL.peca, COL.inj, COL.boas, COL.ref, COL.mnt, COL.des], junta(l), { ord: ['maquina', 1], lin: linTurno, vazio: 'Ninguém produziu nesse dia.' })}${fecha}`, { classe: 'larga gaveta' }); };
  JAN.dmaq = m => {
    const r = resumo(), l = r.l.filter(s => s.maquina === m.maq), x = r.maqs.get(m.maq) || zero(), gr = [...grupos(l, s => s.dia)].map(([d, y]) => ({ d, v: taxa(y), dica: `${dsem(d)}|${p0(taxa(y))} da meta` })).filter(p => p.v != null).sort((a, b) => a.d - b.d);
    return janela(esc(m.maq), `<p class="sub">De ${doFiltro()}${temFiltro() ? ', com os filtros da página' : ''}. Eficiência de <b>${p0(efi(x))}</b>, rodou ${x.rodou ? [...x.rodou.values()].reduce((a, b) => a + b, 0) : 0} de ${plural(x.vagas || 0, 'turno', 'turnos')}.</p>${numsDe(x)}${gr.length > 1 ? grafico(gr, { meta: metas().des, metaTx: `meta ${dec(metas().des)}%`, tetos: TETOS, rotulos: 7, cl: 'baixo' }) : ''}${tab('jmaq', [COL.dia, COL.turno, COL.op, COL.peca, COL.inj, COL.boas, COL.ref, COL.mnt, COL.des], junta(l), { ord: ['dia', -1], lin: linTurno, max: 40, vazio: 'Ela não produziu nesse período.' })}${fecha}`, { classe: 'larga gaveta' });
  };
  /* de onde sai cada número do Painel */
  JAN.conta = m => {
    const r = resumo(), T = r.T, ds = [...r.dias].filter(([, x]) => x.n || x.cap).sort((a, b) => b[0] - a[0]).map(([d, x]) => Object.assign({ d }, x)), C = (k, t, h, o) => ({ k, t, n: 1, h, o }), dia = { k: 'd', t: 'Dia', h: x => `${dsem(x.d)}${x.d === hoje() ? '<small class="ab">em andamento</small>' : ''}`, cl: 'f' }, lin = x => `class="cl" data-ac="d-dia" data-id="${x.d}"`;
    const X = {
      des: ['Desempenho', `As produções renderam <b>${hs(T.rend)}</b> de meta em <b>${hs(T.val)}</b> na injetora: <b>${p1(des(T))}</b>. Almoço e manutenção ficam fora dessas horas.`, [dia, C('n', 'Produções', x => x.n), C('val', 'Horas na injetora', x => hs(x.val)), C('rend', 'Horas rendidas', x => hs(x.rend)), C('v', 'Desempenho', x => marcaDes(des(x)), des)]],
      efi: ['Eficiência', `As injetoras tinham <b>${hs(T.cap)}</b> nos turnos que trabalharam e renderam <b>${hs(T.rendF)}</b>: <b>${p1(efi(T))}</b>. Ficaram ocupadas <b>${p0(ocup(T))}</b> desse tempo. Hoje não entra, porque o dia não acabou.`, [dia, C('fr', 'Injetoras', x => (x.frota ? x.frota.length : '–'), x => (x.frota || []).length), C('cap', 'Horas que tinham', x => (x.cap ? hs(x.cap) : '–')), C('hF', 'Horas ocupadas', x => (x.cap ? hs(x.hF) : '–')), C('rendF', 'Horas rendidas', x => (x.cap ? hs(x.rendF) : '–')), C('v', 'Eficiência', x => p0(efi(x)), efi)]],
      ref: ['Refugo', `<b>${int(T.ref)}</b> peças refugadas de <b>${int(T.pecas)}</b> feitas: <b>${p1(ref(T))}</b>.`, [dia, C('pecas', 'Peças feitas', x => int(x.pecas)), C('ref', 'Refugadas', x => int(x.ref)), C('v', 'Refugo', x => p1(ref(x)), ref)]],
      boas: ['Peças boas', `<b>${int(T.inj)}</b> injetadas deram <b>${int(T.pecas)}</b> peças. Tirando <b>${int(T.ref)}</b> de refugo, ficaram <b>${int(T.boas)}</b> boas, de <b>${int(T.prev)}</b> previstas pela meta.`, [dia, C('inj', 'Injetadas', x => int(x.inj)), C('prev', 'Previstas', x => int(x.prev)), C('boas', 'Boas', x => int(x.boas)), C('v', 'Do previsto', x => p0(div(x.boas, x.prev)), x => div(x.boas, x.prev))]]
    }[m.id];
    if (m.id === 'ativas') return janela('Injetoras ativas', `<p class="sub">De ${doFiltro()}.</p>${tab('jativas', [{ k: 'n', t: 'Injetora', h: x => esc(x.n), o: x => x.pos, cl: 'f' }, C('q', 'Turnos rodados', x => x.q), C('vagas', 'Turnos que tinha', x => x.vagas), C('des', 'Desempenho', x => marcaDes(x.des)), C('efi', 'Eficiência', x => p0(x.efi))], r.injetoras.map((n, pos) => { const x = r.maqs.get(n) || zero(); return { n, pos, q: x.rodou ? [...x.rodou.values()].reduce((a, b) => a + b, 0) : 0, vagas: x.vagas || 0, des: des(x), efi: efi(x) }; }), { ord: ['q', -1], lin: x => `class="cl" data-ac="d-maq" data-id="${esc(x.n)}"` })}${fecha}`, { classe: 'larga gaveta' });
    return janela(X[0], `<p class="sub">De ${doFiltro()}${temFiltro() ? ', com os filtros da página' : ''}.</p><p>${X[1]}</p>${tab('jconta', X[2], ds, { ord: ['d', -1], lin, max: 400 })}${fecha}`, { classe: 'larga gaveta' });
  };
  Object.assign(AC, {
    'd-dia': b => abre('ddia', { dia: Number(b.dataset.id), solto: !!b.closest('.gr') }), 'd-maq': b => abre('dmaq', { maq: b.dataset.id }), 'd-maqdia': b => { const [maq, d] = b.dataset.id.split('|'); abre('ddia', { maq, dia: Number(d) }); }, 'd-conta': b => abre('conta', { id: b.dataset.id }), 'd-tudo': b => { V.tudo[b.dataset.id] = true; desenha(); },
    'd-ord': b => { const { tb, id, n } = b.dataset, o = ORD[tb], th = b.closest('th'), era = th.classList.contains('ord') ? (th.getAttribute('aria-sort') === 'ascending' ? 1 : -1) : 0; ORD[tb] = [id, era ? -era : n ? -1 : 1]; if (o && o[0] === id && !era) ORD[tb][1] = -o[1]; desenha(); }
  });

  /* ---------- Turnos ---------- */
  SEC['d-turnos'] = () => {
    const r = resumo(), T = r.T, M = metas(), TT = turnosCom(r.l).filter(t => r.turnos.has(t.id) && r.turnos.get(t.id).n);
    return pagina('Turnos', `Como cada turno foi, de ${doFiltro()}`, `${nums([nu('Previstas', int(T.prev), '', 'peças pela meta, no tempo de cada um'), nu('Fabricadas', int(T.boas), '', `${p0(div(T.boas, T.prev))} do previsto`), nu('Refugadas', int(T.ref), '', `${p1(ref(T))} do que foi feito`)])}
      ${TT.map(t => { const x = r.turnos.get(t.id), l = r.l.filter(s => s.turno === t.id); return pn(`${letra(t.id)}${t.nome}`, t.fora ? 'turno excluído' : t.horario, '', `<div class="nums q6 solto">${nu('Desempenho', p0(des(x)), '', '', { cl: zona(des(x), M.des), barra: barra(des(x), M.des, zona(des(x), M.des), 120) })}${nu('Eficiência', p0(efi(x)), '', '', { cl: zona(efi(x), M.efi), barra: barra(efi(x), M.efi, zona(efi(x), M.efi)) })}${nu('Refugo', p1(ref(x)), '', '', { cl: zona(ref(x), M.ref, true), barra: barra(ref(x), M.ref, zona(ref(x), M.ref, true), Math.max(10, M.ref * 2)) })}${nu('Operadores', new Set(l.map(s => s.operador)).size, '', '')}${nu('Injetoras', x.maqs.size, `de ${r.injetoras.length}`, '')}${nu('Peças diferentes', new Set(l.map(s => s.peca)).size, '', '')}</div>
        ${tab('tur' + t.id, [COL.dia, COL.op, COL.maq, COL.peca, COL.mat, COL.inj, COL.prev, COL.boas, COL.ref, COL.obs, COL.des], junta(l), { ord: ['dia', -1], lin: linTurno, max: 12 })}`); }).join('') || '<p class="vazio">Ninguém produziu nesse período com esses filtros.</p>'}`, { dir: `<button class="bt" data-ac="lancar">${ic('mais')}Lançar produção que faltou</button>` });
  };

  /* ---------- Comparativo mensal ---------- */
  SEC['d-mes'] = () => {
    const h = new Date(hoje()), ini = new Date(h.getFullYear(), h.getMonth(), 1).getTime(), antes = new Date(h.getFullYear(), h.getMonth() - 1, 1).getTime(), M = metas(), k = versao() + JSON.stringify([F.turno, F.op, F.maq, F.peca, F.mat]), a = uma('mes-a', k + ini, () => calcula(ini, hoje(), true)), b = uma('mes-b', k + antes, () => calcula(antes, mais(ini, -1), true)), nA = MES[h.getMonth()], nB = MES[new Date(antes).getMonth()];
    const lin = (t, va, vb, f, menor, max, cheio, corre) => {
      const d = va == null || vb == null ? null : va - vb, igual = d != null && (cheio ? Math.abs(d) < 1 : Math.abs(d) < 0.05), bom = d != null && (menor ? d < 0 : d > 0), cl = d == null || igual || corre ? '' : bom ? 'ok' : 'rui', te = max || Math.max(va || 0, vb || 0, 1) * 1.15, pos = v => Math.max(0, Math.min(100, v / te * 100)).toFixed(1);
      return `<div class="cm"><span class="cm-t">${t}</span><b class="cm-v">${va == null ? '–' : f(va)}</b><i class="cm-b ${cl}"><u style="width:${pos(va || 0)}%"></u>${vb == null ? '' : `<s style="left:${pos(vb)}%"></s>`}</i><span class="cm-a">${vb == null ? '' : `${nB}: <b>${f(vb)}</b>`}</span><strong class="${cl ? 'c-' + cl : ''}">${d == null ? '' : igual ? 'igual' : cheio ? `${d > 0 ? '+' : '−'}${vb ? p0(Math.abs(d) / vb * 100) : '–'}` : `${d > 0 ? '+' : '−'}${pts(d)}`}</strong></div>`;
    };
    /* por que ficou abaixo: o que o operador respondeu ao encerrar, mais os turnos parados marcados no mapa */
    const mot = new Map(); for (const s of a.l) { const v = pctUm(s); if (v == null || v >= M.des || !s.parada) continue; const g = mot.get(s.parada) || { n: 0, l: [] }; g.n++; g.l.push(s); mot.set(s.parada, g); } const ruins = [...mot].map(([n, g]) => ({ n, v: g.n, tx: plural(g.n, 'vez', 'vezes'), s: `fizeram ${p0(taxa(g.l))} da meta` })).concat(Object.entries(a.vazios.tipo).filter(x => x[1]).map(([t, n]) => ({ n: Ab.TIPOS[t], v: n, tx: plural(n, 'turno', 'turnos'), s: 'injetora parada o turno todo', cl: 'cin' })), a.vazios.sem ? [{ n: 'Sem motivo marcado', v: a.vazios.sem, tx: plural(a.vazios.sem, 'turno', 'turnos'), s: 'injetora parada o turno todo', cl: 'cin' }] : []).sort((x, y) => y.v - x.v).slice(0, 9);
    const refs = [...grupos(a.l, s => s.peca)].map(([n, l]) => ({ n, v: refPct(l) || 0, l })).filter(x => x.v > 0).sort((x, y) => y.v - x.v).slice(0, 9).map(x => ({ n: x.n, v: x.v, tx: p1(x.v), s: plural(soma(x.l, s => s.refugo), 'peça refugada', 'peças refugadas'), ac: 'd-quebra', id: 'peca|' + x.n }));
    return pagina('Comparativo mensal', `${nA[0].toUpperCase() + nA.slice(1)} até agora, contra ${nB} inteiro`, `${pn('Mês a mês', b.T.n ? `A barra é ${nA}; o traço marca onde ${nB} ficou` : `Ainda não tem ${nB} neste sistema para comparar${temFiltro() ? ' com esses filtros' : ''}`, '', `<div class="cms">${lin('Desempenho', des(a.T), des(b.T), p1, false, 120)}${lin('Eficiência', efi(a.T), efi(b.T), p1, false, 100)}${lin('Refugo', ref(a.T), ref(b.T), p1, true, Math.max(6, M.ref * 3, ref(a.T) || 0, ref(b.T) || 0))}${lin('Peças boas por dia', a.fechados ? soma([...a.dias].filter(([d]) => d < hoje()), ([, x]) => x.boas) / a.fechados : null, b.fechados ? b.T.boas / b.fechados : null, int, false, 0, true)}${lin('Peças boas', a.T.boas, b.T.n ? b.T.boas : null, int, false, 0, true, true)}${lin('Peças refugadas', a.T.ref, b.T.n ? b.T.ref : null, int, true, 0, true, true)}</div>${b.T.n ? `<p class="dica">${nA[0].toUpperCase() + nA.slice(1)} ainda não acabou, então os dois últimos totais ficam menores e não levam cor. Peças boas por dia já compara igual com igual.</p>` : ''}`)}
      <div class="gd g11">${pn('O que segurou a produção', `Turnos abaixo de ${dec(M.des)}% da meta e injetoras paradas, em ${nA}`, '', rank(ruins, { cl: 'lar', vazio: 'Nenhuma parada registrada no mês.' }))}${pn('Peças com mais refugo', `Em ${nA}`, '', rank(refs, { cl: 'ver', vazio: 'Nenhum refugo no mês.' }))}</div>`, { semPer: true, desde: antes });
  };

  /* ---------- Máquinas ---------- */
  SEC['d-frota'] = () => {
    const r = resumo(), M = metas(), TT = turnosCom(r.no), hj = hoje(), ab = new Map(B.maquinas().map(m => [m.nome, le(m.id)]));
    const l = r.injetoras.map((n, pos) => { const x = r.maqs.get(n) || zero(), q = ab.get(n), w = q && !q.quem ? marcas().de(n, (R.TURNOS[0] || {}).id, hj) : null, e = efi(x), sit = q && q.st === 'manutencao' ? ['rui', 'Em manutenção'] : q && q.cafe ? ['inf', q.rotulo] : q && q.st === 'pausa' ? ['avi', 'Operador ausente'] : q && q.s ? ['ok', 'Produzindo'] : q && q.st === 'almoco' ? ['inf', q.rotulo] : w ? ['avi', `${Ab.TIPOS[w.tipo]}, desde ${dm(w.dia)}`] : !x.n ? ['rui', 'Sem apontamento'] : e != null && e < 30 ? ['avi', 'Pouco uso'] : ['', 'Livre agora']; return Object.assign({ nome: n, pos, sit, vD: des(x), vE: e, vR: ref(x), q: x.rodou ? [...x.rodou.values()].reduce((a, b) => a + b, 0) : 0 }, x); });
    return pagina('Frota', `As injetoras, de ${doFiltro()}`, `${nums([nu('Injetoras', l.length, '', 'no cadastro ou com produção no período'), nu('Rodaram', l.filter(x => x.n).length, '', 'pelo menos um apontamento'), nu('Em manutenção agora', l.filter(x => x.sit[1] === 'Em manutenção').length, '', l.filter(x => x.sit[1] === 'Em manutenção').map(x => esc(curta(x.nome))).join(', ') || 'nenhuma'), nu('Pouco uso', l.filter(x => x.n && x.vE != null && x.vE < 30).length, '', 'eficiência abaixo de 30%')])}
      ${pn('Injetoras', 'Clique numa delas para ver o histórico', '', tab('frota', [{ k: 'nome', t: 'Injetora', h: x => esc(curta(x.nome)), o: x => x.pos, cl: 'f' }, { k: 'vD', t: 'Desempenho', n: 1, h: x => marcaDes(x.vD) }, { k: 'vE', t: 'Eficiência', n: 1, h: x => p0(x.vE), cl: x => 'c-' + zona(x.vE, M.efi) }, { k: 'vR', t: 'Refugo', n: 1, h: x => p1(x.vR), cl: x => 'c-' + zona(x.vR, M.ref, true) }, { k: 'boas', t: 'Peças boas', n: 1, h: x => int(x.boas) }].concat(TT.map(t => ({ k: 'q' + t.id, t: `Turno ${t.letra}`, n: 1, h: x => (x.rodou && x.rodou.get(t.id)) || '–', o: x => (x.rodou && x.rodou.get(t.id)) || 0, d: `Turnos ${t.letra} em que ela rodou` })), [{ k: 'vagas', t: 'Rodou', n: 1, h: x => (x.vagas ? `${x.q} de ${x.vagas}` : '–'), o: x => (x.vagas ? x.q / x.vagas : null), d: 'Turnos com produção sobre os turnos que a fábrica trabalhou' }, { k: 'mnt', t: 'Manutenção', n: 1, h: x => (x.mnt ? dur(x.mnt) : '–') }, { k: 'sit', t: 'Situação', h: x => `<span class="selo ${x.sit[0]}">${x.sit[1]}</span>`, o: x => x.sit[1] }]), l, { ord: ['nome', 1], lin: x => `class="cl" data-ac="d-maq" data-id="${esc(x.nome)}"` }))}`);
  };
  SEC['d-paradas'] = () => {
    const r = resumo(), Z = r.vazios, mk = marcas(), l = mk.lista.filter(m => (!F.maq.length || F.maq.includes(m.maquina)) && (!F.turno.length || F.turno.includes(String(m.turno))) && (m.segue ? m.dia <= r.ate && (m.fim == null || m.fim >= r.de) : m.dia >= r.de && m.dia <= r.ate)), CL = { manutencao: 'avi', parada: 'rui', sem_operador: 'inf', outro: '' };
    return pagina('Paradas registradas', `Turnos em que a injetora ficou parada, de ${doFiltro()}`, `${nums([nu('Manutenção', Z.tipo.manutencao, '', 'turnos'), nu('Parada não planejada', Z.tipo.parada, '', 'turnos'), nu('Sem operador', Z.tipo.sem_operador, '', 'turnos'), nu('Outro', Z.tipo.outro, '', 'turnos'), nu('Sem motivo marcado', Z.sem, '', Z.sem ? 'marque clicando no quadro vazio do mapa' : 'nenhum', { cl: Z.sem ? 'rui' : '' })])}
      <div class="gd g21">${pn('Marcações', 'O que foi marcado nos quadros vazios do mapa de calor. Clique para mudar', '', tab('marcas', [{ k: 'dia', t: 'Dia', h: m => (m.segue ? `${dsem(m.dia)} ${m.fim == null ? 'até hoje' : `a ${dsem(new Date(m.fim).setHours(0, 0, 0, 0))}`}` : dsem(m.dia)), o: m => m.t, cl: 'f' }, { k: 'maquina', t: 'Injetora', h: m => esc(curta(m.maquina)), cl: 'f' }, { k: 'turno', t: 'Turno', h: m => (m.segue ? 'Todos' : letra(m.turno)) }, { k: 'tipo', t: 'Motivo', h: m => `<span class="selo ${CL[m.tipo]}">${Ab.TIPOS[m.tipo]}</span>` }, { k: 'nota', t: 'Observação', h: m => esc(m.nota) || '–', cl: 'd' }], l, { ord: ['dia', -1], lin: m => `class="cl" data-ac="cel" data-id="${esc(`${m.maquina}|${m.turno}|${m.dia}`)}"`, vazio: 'Nada marcado nesse período. No mapa de calor, clique num quadro vazio para dizer por que a injetora ficou parada.' }))}
        ${pn('Quem mais parou', 'Turnos parados com motivo marcado', '', rank([...Z.maq].map(([n, v]) => ({ n: curta(n), v, tx: plural(v, 'turno', 'turnos'), ac: 'd-maq', id: n })).sort((a, b) => b.v - a.v), { cl: 'lar', vazio: 'Nenhum turno parado com motivo.' }))}</div>${como('Conta cada injetora em cada turno que a fábrica trabalhou e que ela ficou sem nenhum apontamento, sem contar hoje. Turno em que ninguém trabalhou, como a noite de sábado, não entra. Marcação que vale até voltar conta todos os turnos dela, até a injetora produzir de novo.')}`, { sem: ['op', 'peca', 'mat'] });
  };
  /* minutos de pausa de cada motivo, somando os turnos */
  const porPausa = l => { const m = new Map(); for (const s of l) for (const [n, t, q] of s.pausas) { const x = m.get(n) || [0, 0]; x[0] += t; x[1] += q; m.set(n, x); } return [...m].map(([n, [t, q]]) => ({ n, v: t, tx: dur(t), s: plural(q, 'vez', 'vezes') })).sort((a, b) => b.v - a.v).slice(0, 8); };
  SEC['d-apont'] = () => {
    const r = resumo(), fim = r.l.filter(s => !s.aberta), com = fim.filter(s => s.parada), sem = fim.filter(s => !s.parada), M = metas(), g = [...grupos(com, s => s.parada)].map(([n, l]) => ({ n, v: l.length, tx: `${l.length}, ${p0(div(l.length, com.length))}`, s: `fizeram ${p0(taxa(l))} da meta${soma(l, s => s.mnt) ? `, ${dur(soma(l, s => s.mnt))} em manutenção` : ''}${soma(l, s => s.pau) >= MIN ? `, ${dur(soma(l, s => s.pau))} ausente` : ''}`, ac: 'ap-g', id: n, sel: V.apG === n })).sort((a, b) => b.v - a.v), porM = grupos(fim, s => s.maquina);
    const mq = [...grupos(com, s => s.maquina)].map(([n, l]) => ({ n: curta(n), v: l.length, tx: `${l.length} de ${porM.get(n).length}`, s: `mais por ${esc(moda(l.map(s => s.parada)).toLowerCase())}`, ac: 'ap-m', id: n, sel: V.apM === n })).sort((a, b) => b.v - a.v), l = com.filter(s => (!V.apG || s.parada === V.apG) && (!V.apM || s.maquina === V.apM)), corte = [V.apG, V.apM && curta(V.apM)].filter(Boolean);
    return pagina('Paradas no apontamento', `O que os operadores responderam ao encerrar, de ${doFiltro()}`, `${nums([nu('Turnos com parada', com.length, `de ${fim.length}`, `${p0(div(com.length, fim.length))} dos turnos encerrados`), nu('Em manutenção', dur(soma(com, s => s.mnt)).replace(/^1 min$/, soma(com, s => s.mnt) ? '1 min' : '0'), '', 'marcado no botão Manutenção, não conta na meta'), nu('Ausente', soma(com, s => s.pau) >= MIN ? dur(soma(com, s => s.pau)) : '0', '', 'marcado no botão Ausente, conta na meta'), nu('Desempenho com parada', p0(taxa(com)), '', 'dos turnos que tiveram parada', { cl: zona(taxa(com), M.des) }), nu('Sem parada', p0(taxa(sem)), '', 'dos outros turnos', { cl: zona(taxa(sem), M.des) })])}
      <div class="gd g3">${pn('Tempo ausente', 'O que os operadores marcaram no botão Ausente, por motivo', '', rank(porPausa(fim), { cl: 'lar', vazio: 'Nenhuma ausência marcada no período.' }))}${pn('Por que parou', 'Clique para filtrar a lista', '', rank(g, { cl: 'lar', vazio: 'Nenhuma parada informada no período.' }))}${pn('Quem mais parou', 'Turnos com parada sobre os turnos dela', '', rank(mq, { cl: 'lar', vazio: 'Nenhuma parada informada no período.' }))}</div>
      ${pn('Turnos com parada', corte.length ? `Só ${esc(corte.join(', '))}` : 'Clique numa linha para ver o turno inteiro', corte.length ? `<button class="fi-limpa" data-ac="ap-z">${ic('fecha')}Tirar o corte</button>` : '', tab('apont', [COL.dia, COL.maq, COL.turno, COL.op, COL.peca, { k: 'parada', t: 'Motivo', h: s => esc(s.parada), cl: 'f' }, COL.mnt, COL.pau, COL.des], l, { ord: ['dia', -1], lin: linTurno, max: 40, vazio: 'Nenhuma parada com esse corte.' }))}`);
  };
  Object.assign(AC, { 'ap-g': b => { V.apG = V.apG === b.dataset.id ? '' : b.dataset.id; desenha(); }, 'ap-m': b => { V.apM = V.apM === b.dataset.id ? '' : b.dataset.id; desenha(); }, 'ap-z': () => { V.apG = V.apM = ''; desenha(); } });

  /* ---------- Parâmetros: quem coletou, quem rodou sem coletar e como a injetora ficou perto do ideal da peça ----------
     O ideal sai das coletas boas (ver parametros.js). A nota de uma coleta usa o ideal da hora em que ela foi feita */
  const CO = K.coleta, diaCol = c => R.diaDoTurno(c.turno_id, R.ms(c.coletado_em)), seg1 = n => `${Math.floor(Math.round(n) / 60)}:${p2(Math.round(n) % 60)}`, vv = c => c.v || {}, CN = { boa: 'ok', atencao: 'avi', ruim: 'rui' };
  const notas = () => uma('notas', versao(), () => new Map()), nota = c => { const m = notas(); if (!m.has(c.id)) m.set(c.id, CO.notaDe(c)); return m.get(c.id); };
  const RV = n => n.ref.v || {}, ruimEm = (n, k) => n.campos[k] && n.campos[k] !== 'boa', difs = (c, n) => [ruimEm(n, 'ciclo') ? (RV(n).ciclo ? `ciclo +${seg1(vv(c).ciclo - RV(n).ciclo)}` : 'ciclo não dá a meta') : '', ruimEm(n, 'peso') ? `peso ${vv(c).peso > RV(n).peso ? '+' : '−'}${int(Math.abs(vv(c).peso - RV(n).peso))} g` : '', n.fora ? `${n.fora} de ${plural(n.ajustes, 'ajuste', 'ajustes')} fora` : '', /^n/i.test(c.liberado || '') ? 'não liberada' : P.defeitosDe(c).length ? 'com defeito' : ''].filter(Boolean).join(', ');
  const lib = c => (/^n/i.test(c.liberado || '') ? `<span class="selo rui">${esc(c.liberado)}</span>` : /condic/i.test(c.liberado || '') ? `<span class="selo avi">Condicional</span>` : esc(c.liberado || '–')), val = (v, n, f) => (v == null ? '–' : n ? `<span class="c-${CN[n]}">${f(v)}</span>` : f(v)), idl = (v, f) => (v ? f(v) : '–'), g0 = v => int(Math.round(v));
  SEC['d-param'] = () => {
    const [de, ate] = periodo(), hj = hoje(), max = Math.min(ate, hj), d = V.parDia == null ? max : Math.max(de, Math.min(max, V.parDia)), r = resumo(); B.precisa('parametros', de); const cs = B.tabela('parametros').map(c => Object.assign({ dia: diaCol(c) }, c)).filter(c => c.dia >= de && c.dia <= ate), fez = grupos(cs, c => `${c.maquina}|${c.turno_id}|${c.dia}`), prod = new Set(r.no.filter(s => s.injetadas > 0).map(s => `${s.maquina}|${s.turno}|${s.dia}`)), TT = turnosCom(r.no).filter(t => !F.turno.length || F.turno.includes(String(t.id))), fr = r.frota(d).length ? r.frota(d) : r.injetoras, CT = { boa: 0, atencao: 0, ruim: 0 }; let apr = 0, falta = 0, col = 0, rod = 0, n = 0;
    const linhas = TT.map(t => ({ t, l: fr.map(m => { const k = `${m}|${t.id}|${d}`, c = (fez.get(k) || []).slice().sort((a, b) => R.ms(a.coletado_em) - R.ms(b.coletado_em)), p = prod.has(k); if (p) rod++; if (c.length) { if (p) col++; for (const x of c) { n++; const g = nota(x).geral; if (g) CT[g]++; else apr++; } return c.map(x => ({ m, st: 'ok', c: x })); } if (p) falta++; return [{ m, st: p ? 'falta' : 'parada' }]; }).flat() }));
    const rk = r.injetoras.map(m => { let P0 = 0, C0 = 0; const T = {}; for (const k of prod) { const [mm, x] = k.split('|'); if (mm !== m || (F.turno.length && !F.turno.includes(x))) continue; const y = (T[x] = T[x] || [0, 0]); P0++; y[0]++; if (fez.has(k)) { C0++; y[1]++; } } const g = cs.filter(c => c.maquina === m && (!F.turno.length || F.turno.includes(String(c.turno_id)))).map(c => nota(c).geral).filter(Boolean); return { m, P0, C0, T, v: div(C0, P0), n: g.length, boas: div(g.filter(x => x === 'boa').length, g.length), ruins: div(g.filter(x => x === 'ruim').length, g.length) }; }).filter(x => x.P0), som = f => soma(rk, f), pcs = f => { const q = som(x => x.n); return q ? p0(som(x => (x[f] || 0) * x.n) / q) : '–'; };
    return pagina('Parâmetros', 'Quem coletou, quem rodou sem coletar e como cada injetora ficou perto do ideal', `${pn(new Date(d).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }).replace(/^./, c => c.toUpperCase()), 'Escolha outro dia do período nas setas', `<span class="pn-dir"><button class="bi" data-ac="par-dia" data-id="${mais(d, -1)}" ${d <= de ? 'disabled' : ''} aria-label="Dia anterior">${ic('volta')}</button><button class="bi" data-ac="par-dia" data-id="${mais(d, 1)}" ${d >= max ? 'disabled' : ''} aria-label="Dia seguinte">${ic('seta')}</button></span>`, `<div class="nums q4 solto">${nu('Faltou coletar', falta, '', 'turnos que produziram sem coleta', { cl: falta ? 'rui' : '' })}${nu('Coletados', col, `de ${rod}`, rod ? `${p0(div(col, rod))} dos turnos que produziram` : 'turnos que produziram')}${nu('Coletas boas', n && apr === n ? '–' : CT.boa, n && apr === n ? '' : `de ${n - apr}`, apr ? `${plural(apr, 'peça ainda aprendendo', 'peças ainda aprendendo')}` : 'dentro do ideal da peça', { cl: n > apr && CT.boa === n - apr ? 'ok' : '' })}${nu('Ruins', CT.ruim, '', CT.atencao ? `e ${CT.atencao} em atenção` : 'nenhuma em atenção', { cl: CT.ruim ? 'rui' : '' })}</div>
      ${linhas.map(({ t, l }) => { const par = l.filter(x => x.st === 'parada'), at = l.filter(x => x.st !== 'parada'); return `<h3 class="sb">${letra(t.id)}${t.nome}</h3>${at.length ? `<div class="rola"><table class="t"><thead><tr><th>Injetora</th><th>Situação</th><th>Peça</th><th class="n">Peso (g)</th><th class="n">Peso ideal</th><th class="n">Vulcanização</th><th class="n">Ciclo</th><th class="n">Ciclo ideal</th><th>Como está</th><th>Liberação</th></tr></thead><tbody>${at.map(x => { const c = x.c; if (!c) return `<tr><td class="f">${esc(curta(x.m))}</td><td><span class="selo rui">Faltou</span></td><td colspan="8" class="d">Produziu e ninguém coletou</td></tr>`; const nt = nota(c), i = RV(nt); return `<tr class="cl" data-ac="col-ver-dash" data-c="${esc(c.id)}"><td class="f">${esc(curta(x.m))}</td><td><span class="selo ok">Coletado</span><small class="ab">${hm(R.ms(c.coletado_em))}${c.quem ? `, ${esc(nomeCurto(c.quem))}` : ''}</small></td><td>${esc(c.ferramenta)}</td><td class="n">${val(vv(c).peso, nt.campos.peso, g0)}</td><td class="n">${idl(i.peso, g0)}</td><td class="n">${val(vv(c).vulc, nt.campos.vulc, v => `${dec(v)} s`)}</td><td class="n">${val(vv(c).ciclo, nt.campos.ciclo, seg1)}</td><td class="n">${idl(i.ciclo, seg1)}</td><td>${CO.selo(nt.geral)}${difs(c, nt) || nt.ref.de !== 'historico' ? `<small class="ab">${esc(difs(c, nt) || CO.progresso(CO.idealDe(c)))}</small>` : ''}</td><td>${lib(c)}</td></tr>`; }).join('')}</tbody></table></div>` : ''}${par.length ? `<p class="dica">${at.length ? 'Paradas' : 'Ninguém produziu'}: ${par.map(x => esc(curta(x.m))).join(', ')}.</p>` : ''}`; }).join('') || '<p class="vazio">Ninguém produziu nesse dia.</p>'}`)}
      ${pn('Ideal de cada peça', 'Sai sozinho das coletas boas. Clique numa peça para ver o histórico dela', '<button class="bt fino" data-ac="rota" data-id="ideal">Percentil e parâmetros</button>', tab('ideais', [{ k: 'peca', t: 'Peça', h: x => esc(x.peca), cl: 'f' }, { k: 'mat', t: 'Matéria-prima', h: x => esc(x.mat || '–') }, { k: 'n', t: 'Coletas boas', n: 1, h: x => (x.r.de === 'historico' ? int(x.n) : CO.progresso(x.r)) }, { k: 'ci', t: 'Ciclo ideal', n: 1, h: x => idl(x.ci, seg1) }, { k: 'pi', t: 'Peso ideal (g)', n: 1, h: x => idl(x.pi, g0) }, { k: 'cav', t: 'Cavidades', n: 1, h: x => int(x.cav) }, { k: 'q', t: 'Última coleta', h: x => `${dm(diaCol(x.u))}<small class="ab">${esc(curta(x.u.maquina))}</small>` }, { k: 'c', t: 'Ciclo', n: 1, h: x => val(x.c, x.nt.campos.ciclo, seg1) }, { k: 'p', t: 'Peso (g)', n: 1, h: x => val(x.p, x.nt.campos.peso, g0) }, { k: 'g', t: 'Como está', h: x => CO.selo(x.nt.geral) }], ideais(), { ord: ['q', -1], max: 40, lin: x => `class="cl" data-ac="par-peca" data-id="${esc(x.k)}"`, vazio: 'Nenhuma coleta ainda. O ideal nasce sozinho conforme o Responsável coleta.' }))}
      ${pn('Injetora por injetora', `De ${doFiltro()}`, '', tab('parank', [{ k: 'm', t: 'Injetora', h: x => esc(curta(x.m)), cl: 'f' }, { k: 'boas', t: 'Coletas boas', n: 1, h: x => (x.boas == null ? '–' : `<span class="${x.boas >= 80 ? 'c-ok' : ''}">${p0(x.boas)}</span>`) }, { k: 'ruins', t: 'Ruins', n: 1, h: x => (x.ruins == null ? '–' : `<span class="${x.ruins >= 20 ? 'c-rui' : ''}">${p0(x.ruins)}</span>`) }, { k: 'v', t: 'Coletado', n: 1, h: x => `<span class="${x.v >= 100 ? 'c-ok' : ''}">${p0(x.v)}</span>` }, { k: 'f', t: 'Faltou', n: 1, h: x => int(x.P0 - x.C0), o: x => x.P0 - x.C0 }, { k: 'P0', t: 'Turnos com produção', n: 1, h: x => int(x.P0) }].concat(TT.map(t => ({ k: 't' + t.id, t: `Coletado, turno ${t.letra}`, n: 1, h: x => (x.T[t.id] ? p0(div(x.T[t.id][1], x.T[t.id][0])) : '–'), o: x => (x.T[t.id] ? x.T[t.id][1] / x.T[t.id][0] : null) }))), rk, { ord: ['boas', 1], pe: ['Total', pcs('boas'), pcs('ruins'), p0(div(som(x => x.C0), som(x => x.P0))), int(som(x => x.P0 - x.C0)), int(som(x => x.P0))].concat(TT.map(t => p0(div(som(x => (x.T[t.id] || [0, 0])[1]), som(x => (x.T[t.id] || [0, 0])[0]))))), vazio: 'Nenhuma injetora produziu no período.' }))}${como(comoIdeal())}`, { sem: ['op', 'peca', 'mat'] });
  };
  const comoIdeal = () => { const m = CO.cfg(), nc = Object.keys(m.campos).length; return `<b>Ciclo ideal</b> é o tempo que as ${dec(m.pct)}% melhores coletas da peça fizeram, em qualquer injetora. <b>Peso ideal</b> é o do meio das coletas boas, acertado pelo número de cavidades. Os <b>outros ajustes</b> são comparados só com a mesma injetora: o ideal é como ela estava nas coletas mais rápidas. Contam as últimas ${P.IDEAL.janela} coletas da mesma peça e matéria-prima, desde que liberadas, sem defeito e de turno com refugo até ${dec(m.ref)}%, ou até o normal da peça quando ela costuma dar mais. Com menos de ${m.min} a peça ainda está <b>aprendendo</b>: não tem nota, só o peso é comparado com o da ordem, e o ciclo só acende quando é tão demorado que não dá a meta por hora. Cada parâmetro é <b>bom</b> até a folga dele, <b>atenção</b> até o dobro e <b>ruim</b> daí em diante. Na nota, ciclo, peso e peça não liberada mandam; os ajustes acendem atenção quando mais de 1 em cada 4 está fora. Entram ${nc} parâmetros. O percentil, os parâmetros e as folgas se mudam em Ajustes, Ideal dos parâmetros.`; };
  /* uma linha por peça e matéria-prima que já teve coleta, com o ideal de agora e a última coleta */
  const ideais = () => uma('ideais', versao(), () => { const m = new Map(); for (const c of B.tabela('parametros')) { if (!c.ferramenta) continue; const k = P.chave(c.ferramenta, c.material), u = m.get(k); if (!u || R.ms(c.coletado_em) > R.ms(u.coletado_em)) m.set(k, c); } return [...m].map(([k, u]) => { const r = CO.idealDe(u), nt = nota(u); return { k, u, r, nt, peca: u.ferramenta, mat: u.material, n: r.n, ci: r.v.ciclo, pi: r.v.peso, cav: u.cavidades, q: R.ms(u.coletado_em), c: vv(u).ciclo, p: vv(u).peso, g: { ruim: 0, atencao: 1, boa: 2 }[nt.geral] }; }); });
  /* um ponto por coleta, na ordem em que foram feitas. A faixa é o que conta como boa e o traço é o ideal de hoje */
  function pontos(l, o) {
    if (!l.length) return '<p class="vazio">Nenhuma coleta com esse número.</p>'; const vs = l.map(p => p.v).concat(o.ideal ? [o.ideal, o.de, o.ate] : []).filter(v => v != null), a = Math.min(...vs), b = Math.max(...vs), passo = [1, 2, 5, 10, 15, 20, 30, 50, 100, 200, 500].find(p => (b - a) * 1.1 / p <= 5) || 1000, mn = Math.max(0, Math.floor(a / passo - 0.3) * passo), mx = Math.ceil(b / passo + 0.3) * passo, y = v => (Math.max(mn, Math.min(mx, v)) - mn) / (mx - mn) * 100, n = l.length, x = i => (n === 1 ? 50 : 1 + i / (n - 1) * 98), w = n === 1 ? 30 : 98 / (n - 1), risc = []; for (let v = mn; v <= mx + 1e-9; v += passo) risc.push(v); const cada = Math.ceil(n / 8), rot = l.map((p, i) => i).filter(i => i === n - 1 || (i % cada === 0 && n - 1 - i >= cada * 0.7));
    return `<div class="gr baixo pto"><div class="gr-y">${risc.map(v => `<span style="bottom:${y(v).toFixed(2)}%">${o.f(v)}</span>`).join('')}</div><div class="gr-a">${o.ideal ? `<span class="gr-b" style="bottom:${y(o.de == null ? mn : o.de).toFixed(2)}%;height:${(y(o.ate) - y(o.de == null ? mn : o.de)).toFixed(2)}%"></span>` : ''}${risc.map(v => `<span class="gr-r" style="bottom:${y(v).toFixed(2)}%"></span>`).join('')}${o.ideal ? `<span class="gr-m" style="bottom:${y(o.ideal).toFixed(2)}%"><em>ideal ${o.f(o.ideal)}</em></span>` : ''}${l.map((p, i) => `<button class="gr-p" style="left:${(x(i) - w / 2).toFixed(3)}%;width:${w.toFixed(3)}%" data-ac="col-ver-dash" data-c="${esc(p.id)}" data-dica="${esc(p.dica)}" aria-label="${esc(p.dica.replace(/\|/g, ', '))}"><i class="${p.cl || ''}" style="bottom:${y(p.v).toFixed(2)}%"></i></button>`).join('')}</div><div class="gr-x">${rot.map(i => `<span style="left:${x(i).toFixed(2)}%">${dm(l[i].d)}</span>`).join('')}</div></div>`;
  }
  Object.assign(AC, { 'par-dia': b => { V.parDia = Number(b.dataset.id); desenha(); }, 'par-peca': b => abre('dpeca', { k: b.dataset.id }), 'col-ver-dash': b => { const c = B.tabela('parametros').find(x => x.id === b.dataset.c); if (c) abre('dcoleta', { id: c.id }); } });
  /* por que uma coleta entrou, ou não, na conta do ideal */
  const entrou = (c, s, lim) => { const d = P.defeitosDe(c), rp = s && s.pecas > 0 ? s.refugo / s.pecas * 100 : null; return /^n/i.test(c.liberado || '') ? 'Não, sem liberação' : /condic/i.test(c.liberado || '') ? 'Não, liberada com condição' : d.length ? 'Não, com defeito' : !P.ensina(c) ? 'Não, falta ciclo ou peso' : s && s.aberta ? 'Quando o turno fechar' : rp != null && R.arred(rp, 2) > lim ? `Não, refugo de ${p1(rp)}` : 'Sim'; };
  /* como cada injetora estava ajustada nas coletas mais rápidas desta peça: serve para acertar a máquina quando a peça voltar */
  const melhorAjuste = x => {
    const cf = CO.cfg(), l = B.maquinas().map(m => ({ m, a: P.ajustes(B.visao(m.id).regua, x.u, cf) })).filter(y => Object.keys(y.a.v).length), ks = P.CAMPOS.filter(f => !P.RESULTADO.includes(f.k) && l.some(y => y.a.v[f.k] != null)); if (!l.length) return `<h3>Melhor ajuste</h3><p class="dica">Aparece quando uma injetora tiver ${cf.min} coletas boas desta peça.</p>`;
    return `<h3>Melhor ajuste de cada injetora</h3><div class="rola" data-rola="aj"><table class="t"><thead><tr><th>Parâmetro</th>${l.map(y => `<th class="n">${esc(curta(y.m.nome))}<small class="ab">${plural(y.a.n, 'coleta', 'coletas')}</small></th>`).join('')}</tr></thead><tbody>${ks.map(f => `<tr><td class="${cf.campos[f.k] == null ? '' : 'f'}">${f.t}</td>${l.map(y => `<td class="n">${y.a.v[f.k] == null ? '–' : `${esc(P.nBr(y.a.v[f.k]))}${f.un ? ` ${f.un}` : ''}`}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="dica">É o do meio das coletas mais rápidas de cada injetora. Em negrito, os que entram na nota.</p>`;
  };
  JAN.dpeca = m => {
    const x = ideais().find(i => i.k === m.k); if (!x) return janela('Peça', '<p class="sub">Nenhuma coleta desta peça.</p>'); const cf = CO.cfg(), r = x.r, desde = mais(hoje(), -365), es = B.precisa('parametros', desde), fc = cf.campos.ciclo == null ? P.FOLGA.ciclo : cf.campos.ciclo, fp = cf.campos.peso == null ? P.FOLGA.peso : cf.campos.peso, cs = B.tabela('parametros').filter(c => P.chave(c.ferramenta, c.material) === m.k).sort((a, b) => R.ms(a.coletado_em) - R.ms(b.coletado_em)), ss = new Map(todas().map(s => [s.id, s])), l = cs.slice(-90), fora = cs.filter(c => !P.ensina(c)).length;
    const pt = k => l.filter(c => vv(c)[k] > 0).map(c => { const nt = nota(c), v = k === 'peso' ? vv(c).peso / (c.cavidades || 1) * x.cav : vv(c).ciclo; return { v, d: diaCol(c), id: c.id, cl: nt.campos[k] ? CN[nt.campos[k]] : '', dica: `${dsem(diaCol(c))}, ${hm(R.ms(c.coletado_em))}|${k === 'peso' ? `${g0(vv(c).peso)} g com ${plural(c.cavidades, 'cavidade', 'cavidades')}` : `ciclo ${seg1(v)}`}|${curta(c.maquina)}${c.quem ? `, ${nomeCurto(c.quem)}` : ''}` }; });
    const pm = [...grupos(cs, c => c.maquina)].map(([n, q]) => { const ci = q.map(c => vv(c).ciclo).filter(v => v > 0), pe = q.filter(c => vv(c).peso > 0).map(c => vv(c).peso / (c.cavidades || 1) * x.cav), g = q.map(c => nota(c).geral).filter(Boolean); return { n, q: q.length, ci: percentil(ci, 50), me: ci.length ? Math.min(...ci) : null, pe: percentil(pe, 50), b: div(g.filter(v => v === 'boa').length, g.length) }; });
    return janela(`${esc(x.peca)}${x.mat ? `, ${esc(x.mat)}` : ''}`, `<p class="sub">${r.de === 'historico' ? `O ideal sai de ${r.n} coletas boas${r.refugo ? `. ${plural(r.refugo, 'coleta ficou', 'coletas ficaram')} de fora por refugo acima de ${dec(r.lim)}%` : ''}.` : `Aprendendo esta peça: ${r.n} de ${cf.min} coletas boas${r.abertas ? `, e ${r.abertas} esperando o turno fechar` : ''}.${x.pi ? ' Por enquanto só o peso é comparado, com o da ordem.' : ''}`}</p>${nums([nu('Ciclo ideal', idl(x.ci, seg1), '', r.de === 'historico' ? `boa até ${seg1(x.ci * (1 + fc / 100))}` : 'aprendendo'), nu('Peso ideal', idl(x.pi, g0), x.pi ? 'g' : '', `com ${plural(x.cav, 'cavidade', 'cavidades')}`), nu('Coletas', int(cs.length), '', fora ? `${int(fora)} sem liberação, com defeito ou incompletas` : es === 'carregando' ? 'buscando o histórico' : 'todas completas e liberadas'), nu('Última', x.nt.geral ? P.NOTA[x.nt.geral] : '–', '', `${dm(diaCol(x.u))}, ${curta(x.u.maquina)}`, { cl: x.nt.geral ? CN[x.nt.geral] : '' })])}
      <h3>Ciclo de cada coleta</h3>${pontos(pt('ciclo'), { ideal: x.ci, de: null, ate: x.ci && x.ci * (1 + fc / 100), f: seg1 })}<h3>Peso de cada coleta${new Set(l.map(c => c.cavidades)).size > 1 ? `, como se fossem ${x.cav} cavidades` : ''}</h3>${pontos(pt('peso'), { ideal: x.pi, de: x.pi && x.pi * (1 - fp / 100), ate: x.pi && x.pi * (1 + fp / 100), f: v => `${g0(v)} g` })}
      ${pm.length > 1 ? `<h3>Por injetora</h3>${tab('pecamaq', [{ k: 'n', t: 'Injetora', h: y => esc(curta(y.n)), cl: 'f' }, { k: 'q', t: 'Coletas', n: 1, h: y => int(y.q) }, { k: 'ci', t: 'Ciclo do meio', n: 1, h: y => idl(y.ci, seg1) }, { k: 'me', t: 'Melhor ciclo', n: 1, h: y => idl(y.me, seg1) }, { k: 'pe', t: 'Peso do meio (g)', n: 1, h: y => idl(y.pe, g0) }, { k: 'b', t: 'Coletas boas', n: 1, h: y => p0(y.b) }], pm, { ord: ['ci', 1] })}` : ''}${melhorAjuste(x)}
      <h3>Coletas</h3>${tab('pecacol', [{ k: 'd', t: 'Quando', h: c => `${dm(diaCol(c))}, ${hm(R.ms(c.coletado_em))}`, o: c => R.ms(c.coletado_em) }, { k: 'maquina', t: 'Injetora', h: c => esc(curta(c.maquina)), cl: 'f' }, { k: 'quem', t: 'Quem coletou', h: c => esc(c.quem ? nomeCurto(c.quem) : '–') }, { k: 'cavidades', t: 'Cavidades', n: 1, h: c => int(c.cavidades) }, { k: 'ciclo', t: 'Ciclo', n: 1, h: c => val(vv(c).ciclo, nota(c).campos.ciclo, seg1), o: c => vv(c).ciclo }, { k: 'peso', t: 'Peso (g)', n: 1, h: c => val(vv(c).peso, nota(c).campos.peso, g0), o: c => vv(c).peso }, { k: 'g', t: 'Como estava', h: c => CO.selo(nota(c).geral), o: c => ({ ruim: 0, atencao: 1, boa: 2 }[nota(c).geral]) }, { k: 'e', t: 'Entra no ideal?', h: c => esc(entrou(c, ss.get(c.sessao_id), r.lim)), o: c => entrou(c, ss.get(c.sessao_id), r.lim), cl: 'd' }], cs, { ord: ['d', -1], max: 15, lin: c => `class="cl" data-ac="col-ver-dash" data-c="${esc(c.id)}"` })}${fecha}`, { classe: 'larga gaveta solta' });
  };
  JAN.dcoleta = m => { const c = B.tabela('parametros').find(x => x.id === m.id); if (!c) return janela('Coleta', '<p class="sub">Esta coleta não existe mais.</p>'); return janela(esc(c.maquina), `<p class="sub"><b>${esc(c.ferramenta)}</b>, ${esc(c.material)}, ${plural(c.cavidades, 'cavidade', 'cavidades')}. Coletado em ${dm(diaCol(c))} às ${hm(R.ms(c.coletado_em))}${c.quem ? ` por ${esc(c.quem)}` : ''}${c.operador ? `, com ${esc(c.operador)} na injetora` : ''}.</p>${CO.quadro(nota(c))}<dl class="cl">${P.CAMPOS.map(k => { const nt = nota(c), i = RV(nt)[k.k], g = nt.campos[k.k]; return `<div><dt>${k.n ? k.n + '. ' : ''}${k.t}</dt><dd>${g && g !== 'boa' ? `<span class="c-${CN[g]}">` : ''}${vv(c)[k.k] == null ? '–' : esc(P.nBr(c.v[k.k]))}${k.un && vv(c)[k.k] != null ? ` ${k.un}` : ''}${g && g !== 'boa' ? '</span>' : ''}${i == null ? '' : `<small>ideal ${esc(P.nBr(i))}</small>`}</dd></div>`; }).join('')}<div><dt>Análise de peças</dt><dd>${esc((c.analise || []).join(', ')) || '–'}</dd></div><div><dt>Liberado para produção?</dt><dd>${esc(c.liberado || '–')}</dd></div><div><dt>Proteção de molde</dt><dd>${esc(c.protecao || '–')}</dd></div>${c.obs ? `<div><dt>Observação</dt><dd>${esc(c.obs)}</dd></div>` : ''}</dl><button class="bt grande" data-ac="par-peca" data-id="${esc(P.chave(c.ferramenta, c.material))}">Ver o histórico desta peça</button>${fecha}`, { classe: 'larga' }); };

  /* ---------- quantas injetadas por hora cada peça rende, e quanto os melhores turnos fizeram ---------- */
  SEC['d-ritmo'] = () => {
    const r = resumo(), M = metas(), TT = turnosCom(r.l), pc = 100 - M.mel, serve = s => s.valeu >= 30 * MIN && s.injetadas > 0, rit = s => s.injetadas / (s.valeu / HORA);
    const l = [...grupos(r.l, s => `${s.peca}\u0001${s.material}`)].map(([k, x]) => { const [peca, mat] = k.split('\u0001'), y = x.filter(serve), o = B.tabela('ordens_producao').filter(q => q.peca === peca && q.materia_prima === mat && q.meta_hora > 0), at = (o.find(q => q.status === 'aberta') || o[o.length - 1] || {}).meta_hora || moda(x.map(s => s.meta).filter(Boolean)) || null, cav = moda(x.map(s => s.cavidades)), mel = percentil(y.map(rit), pc); return { peca, mat, cav, n: x.length, med: y.length ? soma(y, s => s.injetadas) / soma(y, s => s.valeu / HORA) : null, mel, at, dif: mel != null && at ? (mel / at - 1) * 100 : null, T: new Map(TT.map(t => [t.id, percentil(y.filter(s => s.turno === t.id).map(rit), pc)])) }; });
    const f1 = v => (v == null ? '–' : dec(v));
    return pagina('Peças (percentil)', `Quantas injetadas por hora cada peça rende, de ${doFiltro()}`, `${pn('Injetadas por hora', `Os ${dec(M.mel)}% melhores são o ritmo que só 1 em cada ${Math.round(100 / M.mel)} turnos alcança. A porcentagem se muda em Ajustes, Metas`, '', tab('ritmo', [{ k: 'peca', t: 'Peça', h: x => esc(x.peca), cl: 'f' }, { k: 'mat', t: 'Matéria-prima', h: x => esc(x.mat) }, { k: 'cav', t: 'Cavidades', n: 1, h: x => x.cav }, { k: 'n', t: 'Turnos', n: 1, h: x => int(x.n) }, { k: 'at', t: 'Meta hoje', n: 1, h: x => f1(x.at) }, { k: 'med', t: 'Média', n: 1, h: x => f1(x.med) }, { k: 'mel', t: `${dec(M.mel)}% melhores`, n: 1, h: x => `<b>${f1(x.mel)}</b>` }, { k: 'dif', t: 'Contra a meta', n: 1, h: x => (x.dif == null ? '–' : `<span class="${Math.abs(x.dif) < 3 ? '' : x.dif > 0 ? 'c-ok' : 'c-rui'}">${x.dif > 0 ? '+' : x.dif < -0.5 ? '−' : ''}${dec(Math.abs(x.dif), 0)}%</span>`), d: 'Quanto os melhores turnos passam ou ficam abaixo da meta da ordem' }, { k: 'pcs', t: 'Peças por hora', n: 1, h: x => (x.mel == null ? '–' : int(x.mel * x.cav)), o: x => (x.mel == null ? null : x.mel * x.cav), d: 'Os melhores turnos, vezes as cavidades' }].concat(TT.map(t => ({ k: 't' + t.id, t: `Turno ${t.letra}`, n: 1, h: x => f1(x.T.get(t.id)), o: x => x.T.get(t.id), d: `${dec(M.mel)}% melhores do turno ${t.letra}` }))), l, { ord: ['n', -1] }))}${como(`Injetadas divididas pelas horas que valeram na injetora, sem almoço e manutenção. Uma linha para cada peça em cada matéria-prima. Turno com menos de meia hora fica de fora. Se os ${dec(M.mel)}% melhores ficam bem acima da meta, ela está baixa; se ficam abaixo, ninguém está conseguindo chegar nela.`)}`, { sem: ['maq'] });
  };

  /* ---------- Produção ---------- */
  SEC['d-prod'] = () => {
    const r = resumo(), T = r.T, cav = grupos(r.l, s => s.cavidades), mc = moda(r.l.map(s => s.cavidades)), l = [...grupos(r.l, s => s.material)].map(([n, x]) => { const y = somaDe(x); return { n, turnos: x.length, boas: y.boas, prev: y.prev, at: div(y.boas, y.prev), ref: ref(y), parte: div(y.boas, T.boas), h: y.h }; }), M = metas();
    return pagina('Resumo da produção', `Volume de ${doFiltro()}`, `${nums([nu('Peças boas', int(T.boas), '', `em ${plural(T.n, 'turno apontado', 'turnos apontados')}`), nu('Previstas', int(T.prev), '', 'pela meta, no tempo de cada um'), nu('Atingimento', p0(div(T.boas, T.prev)), '', 'boas sobre previstas'), nu('Horas de injetora', hs(T.h), '', 'que valeram para a meta'), nu('Cavidades', mc == null ? '–' : mc, '', mc == null ? '' : `o mais comum, em ${p0(div(cav.get(mc).length, r.l.length))} dos turnos`)])}
      ${pn('Por matéria-prima', '', '', tab('mat', [{ k: 'n', t: 'Matéria-prima', h: x => esc(x.n), cl: 'f' }, { k: 'turnos', t: 'Turnos', n: 1, h: x => int(x.turnos) }, { k: 'h', t: 'Horas', n: 1, h: x => hs(x.h) }, { k: 'boas', t: 'Peças boas', n: 1, h: x => int(x.boas) }, { k: 'prev', t: 'Previstas', n: 1, h: x => int(x.prev) }, { k: 'at', t: 'Atingimento', n: 1, h: x => p0(x.at) }, { k: 'ref', t: 'Refugo', n: 1, h: x => p1(x.ref), cl: x => 'c-' + zona(x.ref, M.ref, true) }, { k: 'parte', t: 'Da produção', n: 1, h: x => `<span class="fr"><i><u style="width:${(x.parte || 0).toFixed(1)}%"></u></i>${p0(x.parte)}</span>` }], l, { ord: ['boas', -1] }))}`);
  };
  SEC['d-pecas'] = () => {
    const r = resumo(), M = metas(), l = [...grupos(r.l, s => s.peca)].map(([n, x]) => { const y = somaDe(x); return { n, maqs: y.maqs.size, turnos: x.length, inj: y.inj, boas: y.boas, prev: y.prev, des: des(y), ref: ref(y), h: y.h, mats: [...new Set(x.map(s => s.material))].join(', '), cav: moda(x.map(s => s.cavidades)) }; });
    return pagina('Por peça', `${plural(l.length, 'peça produzida', 'peças produzidas')}, de ${doFiltro()}`, pn('Peças', 'Clique para ver de onde vem o refugo', '', tab('pecas', [{ k: 'n', t: 'Peça', h: x => esc(x.n), cl: 'f' }, { k: 'mats', t: 'Matéria-prima', cl: 'c-dobra', h: x => x.mats.split(', ').map(y => `<span class="c-junto">${esc(y)}</span>`).join(', ') }, { k: 'cav', t: 'Cavidades', n: 1, h: x => x.cav }, { k: 'maqs', t: 'Injetoras', n: 1, h: x => x.maqs }, { k: 'turnos', t: 'Turnos', n: 1, h: x => int(x.turnos) }, { k: 'h', t: 'Horas', n: 1, h: x => hs(x.h) }, { k: 'inj', t: 'Injetadas', n: 1, h: x => int(x.inj) }, { k: 'boas', t: 'Peças boas', n: 1, h: x => int(x.boas) }, { k: 'prev', t: 'Previstas', n: 1, h: x => int(x.prev) }, { k: 'des', t: 'Desempenho', n: 1, h: x => marcaDes(x.des) }, { k: 'ref', t: 'Refugo', n: 1, h: x => p1(x.ref), cl: x => 'c-' + zona(x.ref, M.ref, true) }], l, { ord: ['boas', -1], max: 100, lin: x => `class="cl" data-ac="d-quebra" data-id="${esc('peca|' + x.n)}"` })));
  };
  SEC['d-gente'] = () => {
    const r = resumo(), M = metas(), TT = turnosCom(r.l), melhores = op => [...grupos(todas().filter(s => s.operador === op && s.valeu >= 30 * MIN), s => s.peca)].map(([p, l]) => ({ p, v: taxa(l), n: l.length })).filter(x => x.v != null).sort((a, b) => b.v - a.v).slice(0, 3), MINIMO = 3;
    return pagina('Operadores', `Melhores de cada turno, de ${doFiltro()}`, `<div class="gd g3">${TT.map(t => { const l = [...grupos(r.l.filter(s => s.turno === t.id), s => s.operador)].map(([n, x]) => ({ n, v: taxa(x), q: nTurnos(x), ref: refPct(x) })), bons = l.filter(x => x.q >= MINIMO && x.v != null).sort((a, b) => b.v - a.v).slice(0, 10), poucos = l.length - l.filter(x => x.q >= MINIMO).length; return pn(`${letra(t.id)}${t.nome}`, poucos ? `${plural(poucos, 'pessoa', 'pessoas')} com menos de ${MINIMO} turnos fora da lista` : '', '', bons.length ? `<ol class="op">${bons.map((x, i) => `<li><button data-ac="d-quem" data-id="${esc(x.n)}"><em>${i + 1}</em><span><b>${esc(x.n)}</b><small>${plural(x.q, 'turno', 'turnos')}, ${p1(x.ref)} de refugo</small><small class="op-p">${melhores(x.n).map(p => `<i>${esc(p.p)} ${p0(p.v)}</i>`).join('')}</small></span><strong class="c-${zona(x.v, M.des)}">${p0(x.v)}</strong></button></li>`).join('')}</ol>` : `<p class="vazio">Ninguém com ${MINIMO} turnos ou mais.</p>`); }).join('') || '<p class="vazio">Ninguém produziu nesse período com esses filtros.</p>'}</div>${como(`Só entra quem tem pelo menos ${MINIMO} turnos no período, para um dia bom não virar o melhor do mês. As três peças de cada um são aquelas em que ele rende mais, olhando tudo que já veio da planilha.`)}`);
  };
  JAN.dquem = m => { const l = resumo().l.filter(s => s.operador === m.op), x = somaDe(l), gr = [...grupos(l, s => s.dia)].map(([d, y]) => ({ d, v: taxa(y), dica: `${dsem(d)}|${p0(taxa(y))} da meta` })).filter(p => p.v != null).sort((a, b) => a.d - b.d); return janela(esc(m.op), `<p class="sub">${plural(nTurnos(l), 'turno', 'turnos')}, de ${doFiltro()}.</p>${numsDe(x)}${gr.length > 1 ? grafico(gr, { meta: metas().des, metaTx: `meta ${dec(metas().des)}%`, tetos: TETOS, rotulos: 7, cl: 'baixo' }) : ''}${tab('jquem', [COL.dia, COL.turno, COL.maq, COL.peca, COL.inj, COL.boas, COL.ref, COL.mnt, COL.des], junta(l), { ord: ['dia', -1], lin: linTurno, max: 40 })}${fecha}`, { classe: 'larga gaveta' }); };
  AC['d-quem'] = b => abre('dquem', { op: b.dataset.id });

  /* ---------- Refugo ---------- */
  const POR = { motivo: ['Motivo', s => s.motivo], operador: ['Operador', s => s.operador], peca: ['Peça', s => s.peca], maquina: ['Injetora', s => curta(s.maquina)] };
  const quebra = (l, k) => { const tot = soma(l, s => s.refugo) || 1; return [...grupos(l.filter(s => s.refugo > 0), POR[k][1])].map(([n, x]) => ({ n, v: soma(x, s => s.refugo), q: x.length, x })).sort((a, b) => b.v - a.v).map(y => ({ n: y.n, v: y.v, tx: `${int(y.v)}, ${p0(y.v / tot * 100)}`, s: k === 'motivo' ? plural(y.q, 'turno', 'turnos') : `${p1(refPct(l.filter(s => POR[k][1](s) === y.n)))} do que ${k === 'peca' ? 'foi feito dela' : 'fez'}`, ac: 'd-quebra', id: `${k}|${y.n}` })); };
  SEC['d-refugo'] = () => {
    const r = resumo(), M = metas(), n = Math.round((r.ate - r.de) / 86400000) + 1, a = uma('ref-antes', versao() + chaveF(), () => calcula(mais(r.de, -n), mais(r.de, -1), true)), v = ref(r.T), w = ref(a.T), d = v == null || w == null ? null : v - w, tops = Object.keys(POR).map(k => [k, quebra(r.l, k)[0]]);
    return pagina('Refugo', `De ${doFiltro()}`, `${nums([nu('Refugo do período', p1(v), '', `meta até ${dec(M.ref)}%`, { id: 'ref', cl: zona(v, M.ref, true), barra: barra(v, M.ref, zona(v, M.ref, true), Math.max(10, M.ref * 2)) }), nu('Peças refugadas', int(r.T.ref), '', `de ${int(r.T.pecas)} feitas`), nu('Contra o período anterior', d == null ? '–' : Math.abs(d) < 0.05 ? 'igual' : `${d > 0 ? '+' : '−'}${dec(Math.abs(d))}`, d == null || Math.abs(d) < 0.05 ? '' : 'pontos', w == null ? `sem dados de ${dma(a.de)} a ${dma(a.ate)}` : `era ${p1(w)}, de ${dma(a.de)} a ${dma(a.ate)}`, { cl: d == null || Math.abs(d) < 0.05 ? '' : d > 0 ? 'rui' : 'ok' })])}
      <div class="gd g21">${pn('Dia a dia', 'Clique num ponto para abrir o dia', '', grafico(serie(r, 'ref'), { meta: M.ref, metaTx: `até ${dec(M.ref)}%`, tetos: TETOS_R, cl: 'lar', vazio: 'Nada produzido no período.' }))}${pn('Quem mais pesou', 'O maior de cada lista', '', tops.some(x => x[1]) ? `<div class="tp">${tops.map(([k, x]) => (x ? `<button data-ac="d-quebra" data-id="${esc(x.id)}"><span>${POR[k][0]}</span><b>${esc(x.n)}</b><em>${x.tx.split(', ')[1]} do refugo</em></button>` : '')).join('')}</div>` : '<p class="vazio">Nenhum refugo no período.</p>')}</div>`, { desde: a.de });
  };
  SEC['d-quebra'] = () => {
    const r = resumo(), ks = V.quebra === 'tudo' ? Object.keys(POR) : [V.quebra], sg = seg('q-por', [['tudo', 'Tudo junto']].concat(Object.entries(POR).map(([k, x]) => [k, x[0]])), V.quebra);
    return pagina('Quebra por motivo', `${plural(r.T.ref, 'peça refugada', 'peças refugadas')}, de ${doFiltro()}`, `<div class="barra-sg">${sg}</div><div class="gd ${ks.length > 1 ? 'g11' : ''}">${ks.map(k => pn(`Por ${POR[k][0].toLowerCase()}`, k === 'motivo' ? 'O que o operador marcou ao encerrar o turno' : '', '', rank(quebra(r.l, k).slice(0, ks.length > 1 ? 6 : 40), { cl: 'ver', vazio: 'Nenhum refugo no período.' }))).join('')}</div>`);
  };
  AC['q-por'] = b => { V.quebra = b.dataset.id; desenha(); }; AC['d-quebra'] = b => { const [k, ...n] = b.dataset.id.split('|'); abre('dquebra', { k, n: n.join('|') }); };
  JAN.dquebra = m => {
    const T = todas().filter(s => POR[m.k][1](s) === m.n), l = T.filter(s => s.refugo > 0).sort((a, b) => b.dia - a.dia), tot = soma(l, s => s.refugo), de = T.length ? Math.min(...T.map(s => s.dia)) : null;
    return janela(esc(m.n), `<p class="sub">${POR[m.k][0]}, em tudo que já veio da planilha${de ? `, desde ${dma(de)}` : ''}.</p>${nums([nu('Peças refugadas', int(tot), '', ''), nu('Turnos com refugo', l.length, m.k === 'motivo' ? '' : `de ${T.length}`, '')].concat(m.k === 'motivo' ? [] : [nu('Refugo', p1(refPct(T)), '', 'do que foi feito', { cl: zona(refPct(T), metas().ref, true) })], [nu('Injetoras', new Set(l.map(s => s.maquina)).size, '', '')]))}<div class="gd g11">${Object.keys(POR).filter(k => k !== m.k && k !== 'maquina').map(k => `<div><h3>${{ motivo: 'Motivos', operador: 'Operadores', peca: 'Peças' }[k]}</h3>${rank(quebra(l, k).slice(0, 5).map(x => Object.assign(x, { s: '' })), { cl: 'ver', vazio: 'Sem motivo marcado.' })}</div>`).join('')}</div>${tab('jquebra', [COL.dia, COL.turno, COL.op, COL.maq, COL.peca, { k: 'motivo', t: 'Motivo', h: s => esc(s.motivo || '–') }, { k: 'refugo', t: 'Refugadas', n: 1, h: s => int(s.refugo) }, COL.ref], l, { ord: ['dia', -1], lin: linTurno, max: 30, vazio: 'Nenhum refugo.' })}${fecha}`, { classe: 'larga gaveta' });
  };

  /* ---------- Relatório: texto pronto e a planilha do período ---------- */
  function texto() {
    const r = resumo(), T = r.T, M = metas(), vD = des(T), vR = ref(T), sem = r.injetoras.filter(n => !(r.maqs.get(n) || {}).n), par = [...grupos(r.l.filter(s => s.parada), s => s.parada)].sort((a, b) => b[1].length - a[1].length)[0], mot = quebra(r.l, 'motivo')[0]; if (!T.n) return ['Ninguém produziu nesse período com esses filtros.'];
    return [`De ${doFiltro()}, a fábrica fez <b>${int(T.boas)}</b> peças boas, de <b>${int(T.prev)}</b> previstas pela meta.`,
      `O desempenho foi de <b>${p1(vD)}</b>${vD == null ? '' : vD >= M.des ? `, acima da meta de ${dec(M.des)}%` : `, ${pts(M.des - vD)} abaixo da meta de ${dec(M.des)}%`}.${efi(T) == null ? '' : ` A eficiência ficou em <b>${p1(efi(T))}</b>, porque as injetoras trabalharam <b>${p0(ocup(T))}</b> das horas que tinham.`}`,
      `O refugo foi de <b>${p1(vR)}</b>, ${plural(T.ref, 'peça', 'peças')}${vR == null ? '' : vR <= M.ref ? ', dentro da meta' : `, acima da meta de ${dec(M.ref)}%`}.${mot ? ` O maior motivo foi ${esc(mot.n.toLowerCase())}, com ${mot.tx.split(', ')[1]}.` : ''}`,
      `${r.melhor == null || r.melhor === r.pior ? '' : `O melhor dia foi ${dext(r.melhor)}, com ${p0(des(r.dias.get(r.melhor)))}, e o pior foi ${dext(r.pior)}, com ${p0(des(r.dias.get(r.pior)))}. `}${T.mnt ? `Foram ${dur(T.mnt)} de manutenção. ` : ''}${T.pau >= MIN ? `Os operadores ficaram ausentes ${dur(T.pau)}. ` : ''}${par ? `A parada que mais apareceu foi ${esc(par[0].toLowerCase())}, em ${plural(par[1].length, 'turno', 'turnos')}. ` : ''}${sem.length ? `Sem nenhum apontamento: ${sem.map(curta).map(esc).join(', ')}.` : ''}`].map(x => x.trim()).filter(Boolean);
  }
  SEC['d-rel'] = () => pagina('Relatório', 'Texto pronto para mandar e a planilha do período', pn('Resumo do período', 'Muda com os filtros', `<span class="pn-dir"><button class="bt" data-ac="rel-copia">${ic('copiar')}Copiar o texto</button><button class="bt primario" data-ac="rel-csv">${ic('baixar')}Baixar planilha</button></span>`, `<div class="rel">${texto().map(x => `<p>${x}</p>`).join('')}</div>`));
  const semTag = h => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent; };
  Object.assign(AC, {
    async 'rel-copia'() { try { await navigator.clipboard.writeText(texto().map(semTag).join('\n\n')); toast('Texto copiado.'); } catch (e) { toast('O navegador não deixou copiar.'); } },
    'rel-csv'() {
      const l = resumo().l.slice().sort((a, b) => a.dia - b.dia || a.turno - b.turno), n = (v, c) => (v == null ? '' : R.arred(v, c == null ? 1 : c).toLocaleString('pt-BR', { useGrouping: false })), q = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`, cab = ['Data', 'Turno', 'Injetora', 'Operador', 'OP', 'Peça', 'Matéria-prima', 'Cavidades', 'Injetadas', 'Peças boas', 'Previstas', 'Refugo', '% de refugo', 'Motivo do refugo', 'Horas na injetora', 'Manutenção (min)', 'Pausa (min)', 'Parada', 'Desempenho %', 'Situação']; if (!l.length) return toast('Nada para baixar nesse período.');
      const csv = [cab.map(q).join(';')].concat(l.map(s => [R.dma(s.dia), R.turnoPorId(s.turno).letra, q(s.maquina), q(s.operador), q(s.op), q(s.peca), q(s.material), s.cavidades, s.injetadas, s.boas, n(s.esperado * s.cavidades, 0), s.refugo, n(s.pecas ? s.refugo / s.pecas * 100 : null), q(s.motivo || ''), n(s.valeu / HORA, 2), Math.round(s.mnt / MIN), Math.round(s.pau / MIN), q(s.parada || ''), pctUm(s) == null ? '' : pctUm(s), s.aberta ? 'em andamento' : 'encerrado'].join(';'))).join('\r\n'), a = document.createElement('a'), [de, ate] = periodo(); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = `dashboard-vitalbor-${iso(de)}-a-${iso(ate)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Planilha baixada.');
    }
  });

  /* ---------- metas e ideal dos parâmetros: valem para todos os aparelhos, numa linha da aba Listas ----------
     Salvam sozinhos ao sair do campo, como a Impressão. O rascunho só tem o que está sendo digitado, nunca uma cópia do que já vale: o campo nunca mostra um número que não está
     valendo, e com a tela aberta em dois computadores um não grava por cima do que o outro mudou */
  const numero = v => Number(String(v).replace(',', '.').replace('%', '').trim()), br = v => String(v).replace('.', ',');
  function ficha(sec, tb, monta, igual, diz) {
    const s = { d: {}, er: '', indo: null, mais: false, t: 0 }, limpa = foi => { for (const k in foi) if (s.d[k] === foi[k]) delete s.d[k]; };
    s.salva = () => {
      clearTimeout(s.t); if (s.indo) { s.mais = true; return s.indo; } let salvou = false;
      const vai = async () => { for (;;) { s.mais = false; const foi = Object.assign({}, s.d), r = monta(s.d); if (r.erro) { s.er = r.erro; return 'erro'; } if (!igual(r.v)) { const g = await B.from(tb).update(r.v).eq('id', 1); if (g.error) { s.er = `Não salvou. ${g.error.message}`; return 'erro'; } salvou = true; } s.er = ''; limpa(foi); if (!s.mais) return salvou ? 'salvo' : 'igual'; } };
      s.indo = vai().catch(e => { console.error(e); s.er = 'Não salvou. Tente de novo.'; return 'erro'; }).then(r => { s.indo = null; if (r === 'salvo') toast(diz); /* saiu da página com um número que não vale: diz, e a página volta a mostrar o que está valendo */ if (r === 'erro' && (A.sec !== sec || U.tela !== 'admin')) { toast(s.er, 6000); s.d = {}; s.er = ''; } desenha(); return r; }); return s.indo;
    };
    document.addEventListener('focusout', ev => { const el = ev.target, k = el.dataset && el.dataset.k; if (!k || el.dataset.in !== sec) return; setTimeout(() => { const f = document.activeElement; if (!(f && f.id === el.id) && k in s.d) s.salva(); }, 150); });
    document.addEventListener('submit', async ev => { if (ev.target.dataset.form !== sec) return; ev.preventDefault(); if ((await s.salva()) === 'igual') toast('Já está salvo assim.'); });
    K.meio.push(() => !!(s.indo || Object.keys(s.d).length)); return s;
  }

  const METAS = [['des', 'Desempenho', 'Feito sobre a meta das horas na injetora', 'mínimo', 30, 120], ['efi', 'Eficiência', 'Feito sobre as horas que as injetoras tinham', 'mínimo', 10, 120], ['ref', 'Refugo', 'Peças refugadas sobre peças feitas', 'até', 0.1, 50], ['mel', 'Melhores turnos', 'Quantos entram na conta de Peças (percentil)', 'os', 5, 50]];
  const valeMt = k => metas()[k] || Ab.METAS[k], ajMetas = ficha('metas', 'metas', d => { const v = {}; for (const [k, t, , , a, b] of METAS) { const n = numero(k in d ? d[k] : valeMt(k)); if (!(n >= a && n <= b)) return { erro: `${t}: use um número de ${dec(a)} a ${b}.` }; v[k] = R.arred(n, 1); } return { v }; }, v => METAS.every(([k]) => v[k] === metas()[k]), 'Metas salvas. Valem em todos os aparelhos.');
  SEC.metas = () => `${tit('Metas', 'As linhas e as cores da dashboard, em todos os aparelhos')}<form class="mts" data-form="metas">${pn('Metas da dashboard', '', '', `<div class="ls">${METAS.map(([k, t, s, a]) => `<label class="ls-l"><span class="ls-t"><b>${t}</b><small>${s}</small></span><span class="mt-c">${a}<input id="mt-${k}" type="text" inputmode="decimal" autocomplete="off" maxlength="5" data-in="metas" data-k="${k}" value="${esc(br(k in ajMetas.d ? ajMetas.d[k] : valeMt(k)))}">%</span></label>`).join('')}</div>${ajMetas.er ? `<p class="erro" role="alert">${esc(ajMetas.er)}</p>` : ''}<button class="bt primario" type="submit">Salvar metas</button>`)}</form><p class="dica">A meta de injetadas por hora de cada peça fica na ordem de produção.</p>`;
  ENT.metas = (v, el) => { ajMetas.d[el.dataset.k] = v; ajMetas.er = ''; };

  /* o percentil, o mínimo de coletas e o que entra na conta. No rascunho, on: é a marca do parâmetro e f: a folga dele */
  const valeIdl = k => { const c = CO.cfg(), q = k.slice(k.indexOf(':') + 1); return k === 'pct' ? c.pct : k === 'min' ? c.min : k.startsWith('on:') ? q in c.campos : c.campos[q] == null ? P.FOLGA[q] : c.campos[q]; }, naTela = k => (k in ajIdeal.d ? ajIdeal.d[k] : valeIdl(k)), marcados = () => P.CAMPOS.filter(f => naTela('on:' + f.k));
  function lidoIdeal(d) {
    const le = k => (k in d ? d[k] : valeIdl(k)), pct = numero(le('pct')), min = numero(le('min')), campos = {}; if (!(pct >= 1 && pct <= 90)) return { erro: 'Percentil: use um número de 1 a 90.' }; if (!(min >= 3 && min <= 50 && Number.isInteger(min))) return { erro: 'Coletas para começar: use um número inteiro de 3 a 50.' };
    for (const f of P.CAMPOS) { if (!le('on:' + f.k)) continue; const n = f.op ? 0 : numero(le('f:' + f.k)); if (!f.op && !(n > 0 && n <= 100)) return { erro: `${f.t}: a folga vai de 1 a 100.` }; campos[f.k] = f.op ? 0 : R.arred(n, 1); } return Object.keys(campos).length ? { v: { pct: R.arred(pct, 1), min, campos } } : { erro: 'Marque pelo menos um parâmetro.' };
  }
  const ajIdeal = ficha('ideal', 'par_cfg', lidoIdeal, v => P.textoCfg(v) === P.textoCfg(CO.cfg()), 'Salvo. Vale em todos os aparelhos.');
  /* o que essa escolha faria com as coletas que já existem, antes de salvar */
  const previa = v => uma('previa', versao() + JSON.stringify(v), () => { const cf = Object.assign({}, CO.cfg(), v), l = B.tabela('parametros').slice().sort((a, b) => R.ms(b.coletado_em) - R.ms(a.coletado_em)).slice(0, 60), r = { boa: 0, atencao: 0, ruim: 0, sem: 0, n: l.length }; for (const c of l) r[P.julga(c, CO.idealDe(c, c.id, cf), cf).geral || 'sem']++; return r; });
  SEC.ideal = () => {
    const c = CO.cfg(), lido = lidoIdeal(ajIdeal.d), pv = lido.v && previa(lido.v), linha = f => { const on = naTela('on:' + f.k); return `<div class="ls-l idl-l${on ? '' : ' off'}"><button type="button" class="idl-c" role="checkbox" aria-checked="${on}" data-ac="idl-marca" data-id="${f.k}"><i>${on ? ic('certo') : ''}</i><span class="ls-t"><b>${f.t}</b><small>${P.RESULTADO.includes(f.k) ? 'Compara com todas as injetoras' : 'Compara com a mesma injetora'}</small></span></button><span class="mt-c">${!on ? '' : f.op ? 'tem que ser igual' : `folga<input id="idl-${f.k}" type="text" inputmode="decimal" autocomplete="off" maxlength="5" data-in="ideal" data-k="f:${f.k}" aria-label="Folga de ${f.t}" value="${esc(br(naTela('f:' + f.k)))}">%`}</span></div>`; };
    return `${tit('Ideal dos parâmetros', 'De onde sai o ideal de cada peça e o que entra na nota da coleta')}<form class="mts idl" data-form="ideal">
      ${pn('De onde sai o ideal', `Valendo agora em todos os aparelhos: as ${dec(c.pct)}% melhores, com ${c.min} coletas`, '', `<div class="ls"><label class="ls-l"><span class="ls-t"><b>Percentil</b><small>Para o ciclo ideal, que sai das coletas mais rápidas de cada peça. Menor é mais exigente, e com poucas coletas quase não muda</small></span><span class="mt-c">as<input id="idl-pct" type="text" inputmode="decimal" autocomplete="off" maxlength="4" data-in="ideal" data-k="pct" value="${esc(br(naTela('pct')))}">% melhores</span></label><label class="ls-l"><span class="ls-t"><b>Coletas para começar</b><small>Quantas coletas boas a peça precisa ter. Antes disso ela fica aprendendo, sem nota</small></span><span class="mt-c">com<input id="idl-min" type="text" inputmode="numeric" autocomplete="off" maxlength="2" data-in="ideal" data-k="min" value="${esc(naTela('min'))}">coletas</span></label></div><p class="dica">Só ensina coleta liberada, sem defeito e de turno com refugo até ${dec(c.ref)}%, ou até o normal da peça quando ela costuma dar mais. O refugo se muda em Metas.</p>`)}
      ${pn('O que entra no cálculo', `${marcados().length} de ${P.CAMPOS.length} parâmetros marcados`, `<span class="pn-dir"><button type="button" class="bt fino" data-ac="idl-fab">Voltar aos ${P.DE_FABRICA.length} sugeridos</button></span>`, `<div class="ls idl-g">${P.CAMPOS.map(linha).join('')}</div>`)}
      ${pv && pv.n ? `<p class="nota idl-pv">${ic('grafico')}<span>Com essa escolha, as últimas ${plural(pv.n, 'coleta ficaria', 'coletas ficariam')} assim: <b class="c-ok">${plural(pv.boa, 'boa', 'boas')}</b>, <b class="c-avi">${pv.atencao} em atenção</b> e <b class="c-rui">${plural(pv.ruim, 'ruim', 'ruins')}</b>${pv.sem ? `. ${plural(pv.sem, 'ainda não tem', 'ainda não têm')} ideal` : ''}.</span></p>` : ''}${ajIdeal.er ? `<p class="erro" role="alert">${esc(ajIdeal.er)}</p>` : ''}<button class="bt primario" type="submit">Salvar</button></form>`;
  };
  ENT.ideal = (v, el) => { ajIdeal.d[el.dataset.k] = v; ajIdeal.er = ''; clearTimeout(V.idlT); V.idlT = setTimeout(() => { if (A.sec === 'ideal') desenha(); }, 500); };
  /* quem está marcando toca em várias: salva quando para */
  Object.assign(AC, { 'idl-marca': b => { const k = 'on:' + b.dataset.id, v = !naTela(k); if (v === valeIdl(k)) delete ajIdeal.d[k]; else ajIdeal.d[k] = v; ajIdeal.er = ''; clearTimeout(ajIdeal.t); ajIdeal.t = setTimeout(ajIdeal.salva, 1200); desenha(); }, 'idl-fab': () => { ajIdeal.d = { pct: P.CFG.pct, min: P.CFG.min }; for (const f of P.CAMPOS) { ajIdeal.d['on:' + f.k] = P.DE_FABRICA.includes(f.k); ajIdeal.d['f:' + f.k] = P.FOLGA[f.k]; } ajIdeal.er = ''; ajIdeal.salva(); desenha(); } });
  K.retoma.dash = { pega: () => ({ F, G, ORD, V: { quebra: V.quebra, apG: V.apG, apM: V.apM, parDia: V.parDia, paradas: V.paradas, tudo: V.tudo } }), poe: o => { Object.assign(F, o.F, { abre: '' }); Object.assign(G, o.G); Object.assign(ORD, o.ORD); Object.assign(V, o.V); } };
  K.dash = { marcas, F, G, V, resumo, calcula, des, efi, ref, ocup, metas, zona, cor, p0, p1, hs, nums, nu, barra, pn, seg, rank, tab, rl, grafico, grupos, todas, marcaDes, hoje, dsem, COL, linTurno, versao, uma };
})();

/* ===================== pc.js ===================== */
/* O Admin no computador, com a cara do Sistema de RH: menu lateral com áreas, menus e submenus (abrir um fecha o outro), barra de cima com a busca, e as telas
   em painéis e tabelas. No tablet e no celular o Admin continua o de sempre. */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, X = window.Desenhos, Ab = window.Abas, { U, AC, TELAS, JAN, ENT, le, desenha, kit: K } = window.Terminal, MIN = R.MIN, DIA = 86400000;
  const { $, $$, esc, int, dec, kg, hm, dur, hmin, primeiro, nomeCurto, hmd, plural, ic, logo, letra, janela, toast, abre, memo, nomeRef } = K, H = K.adm, { A, SEC, soma, pct, pctUm, taxa, refPct, sessoes, curta, tit, turnosCom, buscando, inicioDoMes, pelaMetade, itensCfg } = H, D = K.dash, { pn, seg, nums, nu, tab, marcaDes, zona, p0, p1, barra } = D;

  /* ---------- o menu ----------
     Área no trilho; dentro dela, itens que abrem uma tela ou um submenu. A rota é o nome da tela, com o recorte depois dos dois pontos */
  const nOp = s => B.tabela('ordens_producao').filter(o => (o.status || 'aberta') === s).length;
  const menu = () => [
    { k: 'inicio', t: 'Início', i: 'casa', vai: 'painel' },
    { k: 'dash', t: 'Dashboard', i: 'grafico', d: 'A produção do período, com os apontamentos deste sistema', l: [
      { t: 'Visão geral', i: 'quadros', f: [['d-painel', 'Painel'], ['d-turnos', 'Turnos'], ['d-mes', 'Comparativo mensal']] },
      { t: 'Máquinas', i: 'fabrica', f: [['d-frota', 'Frota'], ['d-paradas', 'Paradas registradas'], ['d-apont', 'Paradas no apontamento'], ['d-param', 'Parâmetros'], ['d-ritmo', 'Peças (percentil)']] },
      { t: 'Produção', i: 'barras', f: [['d-prod', 'Resumo'], ['d-pecas', 'Por peça'], ['d-gente', 'Operadores']] },
      { t: 'Refugo', i: 'lixo', f: [['d-refugo', 'Visão do período'], ['d-quebra', 'Quebra por motivo']] },
      { t: 'Relatório', i: 'folha', vai: 'd-rel' }] },
    { k: 'fab', t: 'Fábrica', i: 'pulso', d: 'O que está rodando agora e o que vai para a planilha', l: [
      { t: 'Ao vivo', i: 'pulso', vai: 'vivo', n: B.maquinas().filter(m => le(m.id).s).length },
      { t: 'Ordens', i: 'ordem', n: nOp('aberta'), f: [['ops:aberta', 'Abertas', nOp('aberta')], ['ops:fechada', 'Fechadas', nOp('fechada')], ['ops:finalizada', 'Finalizadas', nOp('finalizada')], ['ops:todas', 'Todas']] },
      { t: 'Planilha', i: 'tabela', vai: 'planilha' }, { t: 'Histórico', i: 'historico', vai: 'historico' }] },
    { k: 'pes', t: 'Pessoas', i: 'pessoas', d: 'Quem aponta na injetora e quem atende os chamados', aviso: B.pelaMetade().filter(x => /sem turno$/.test(x)).length, l: [
      { t: 'Equipe', i: 'pessoas', n: B.tabela('operadores').length + B.tabela('responsaveis').length, f: [['operadores:', 'Todos'], ...R.TURNOS.map(t => ['operadores:' + t.id, t.nome, B.tabela('operadores').concat(B.tabela('responsaveis')).filter(o => o.turno_id === t.id).length]), ...(B.tabela('rh').length ? [['operadores:fora', 'Não entram', B.tabela('rh').filter(p => !p.entra).length]] : [])] },
      { t: 'Senhas dos responsáveis', i: 'cadeado', vai: 'acessos' }, { t: 'Ligação com o RH', i: 'elo', ac: 'rh-liga' }] },
    { k: 'cad', t: 'Cadastros', i: 'tabela', d: 'O que aparece para escolher no terminal', aviso: B.pelaMetade().filter(x => /^(Ordem|Turno na aba)/.test(x)).length, l: [
      { t: 'Turnos', i: 'relogio', vai: 'turnos', n: R.TURNOS.length }, { t: 'Injetoras', i: 'fabrica', vai: 'config:maquinas', n: B.tabela('maquinas').length }, { t: 'Matérias-primas', i: 'gota', vai: 'config:materiais', n: B.tabela('materiais').length },
      { t: 'Motivos de ausência', i: 'ausente', vai: 'config:parada' }, { t: 'Motivos da troca de borracha', i: 'gota', vai: 'config:borracha' }, { t: 'Motivos de chamado', i: 'sino', vai: 'config:chamado' }, { t: 'Motivos de refugo', i: 'lixo', vai: 'config:refugo' }] },
    { k: 'aju', t: 'Ajustes', i: 'ajustes', d: 'Tempos, metas e aparelhos', l: [{ t: 'Apontamento', i: 'relogio', vai: 'config:tempo' }, { t: 'Metas', i: 'alvo', vai: 'metas' }, { t: 'Ideal dos parâmetros', i: 'grafico', vai: 'ideal' }, { t: 'Impressão', i: 'impressora', vai: 'config:impressao' }, { t: 'Aparelhos', i: 'painelMaq', vai: 'config:aparelhos' }] }
  ];
  const rota = () => A.sec + (A.sec === 'ops' ? ':' + A.st : A.sec === 'config' ? ':' + A.cfg : A.sec === 'operadores' ? ':' + (A.ver || '') : ''), tem = (it, r) => it.vai === r || (it.f || []).some(x => x[0] === r), areaDe = (m, r) => m.find(a => a.vai === r || (a.l || []).some(it => tem(it, r)));
  function vai(r) {
    const [s, x] = r.split(':'); if (!SEC[s]) return; A.sec = s; if (s === 'ops') A.st = x; else if (s === 'config') { A.cfg = x; A.novo = ''; } else if (s === 'operadores') A.ver = x || ''; A.busca = ''; U.filtro = null; A.flut = false; A.sino = false; D.F.abre = ''; segueRota(); H.abreTela();
  }
  function segueRota() { const m = menu(), r = rota(), a = areaDe(m, r); if (!a || !a.l) return; A.area = a.k; const g = a.l.find(it => it.f && tem(it, r)); A.grupo = g ? g.t : ''; }
  AC.rota = b => { U.m = null; vai(b.dataset.id); };
  const areaAberta = m => m.find(a => a.k === A.area && a.l) || m.find(a => a.l);
  Object.assign(AC, {
    'lat-area': b => { const m = menu(), a = m.find(x => x.k === b.dataset.id); if (!a.l) return vai(a.vai); const mesma = A.area === a.k; A.area = a.k; const r = rota(), g = a.l.find(it => it.f && tem(it, r)) || (a.l.some(it => it.vai === r) ? null : a.l.find(it => it.f)); if (!mesma || !A.mini) A.grupo = g ? g.t : ''; A.flut = A.mini ? !(mesma && A.flut) : false; desenha(); },
    /* abre um menu e fecha os outros. Mexe direto na tela para o movimento aparecer inteiro */
    'lat-abre': b => { const g = b.parentNode, abrir = !g.classList.contains('aberto'); for (const x of $$('.lat-g')) { const on = abrir && x === g; x.classList.toggle('aberto', on); x.firstElementChild.setAttribute('aria-expanded', on); x.lastElementChild.inert = !on; } A.grupo = abrir ? b.dataset.id : ''; K.anota(); },
    'lat-mini': () => { A.mini = !A.mini; A.flut = false; memo.grava('mini', A.mini ? 1 : null); desenha(); }, sino: () => { A.sino = !A.sino; desenha(); }, 'abre-busca': () => { abre('paleta', { q: '', i: 0 }); K.foca('#pal'); }
  });
  document.addEventListener('click', ev => { if (!(ev.target.closest && document.contains(ev.target))) return; let m = false; if (A.flut && !ev.target.closest('.lat')) { A.flut = false; m = true; } if (A.sino && !ev.target.closest('.sinos')) { A.sino = false; m = true; } if (m) desenha(); });

  function lateral(m) {
    const r = rota(), a = areaAberta(m), at = areaDe(m, r), n = x => (x ? `<em>${int(x)}</em>` : '');
    const item = it => (it.f ? `<div class="lat-g${A.grupo === it.t ? ' aberto' : ''}"><button class="lat-it lat-pai${tem(it, r) ? ' em' : ''}" data-ac="lat-abre" data-id="${esc(it.t)}" aria-expanded="${A.grupo === it.t}">${ic(it.i)}<span>${it.t}</span>${n(it.n)}${ic('desce', 'lat-exp')}</button><div class="lat-sub"${A.grupo === it.t ? '' : ' inert'}><div>${it.f.map(([k, t, q]) => `<button class="lat-si${k === r ? ' on' : ''}" data-ac="rota" data-id="${k}" ${k === r ? 'aria-current="page"' : ''}><span>${t}</span>${n(q)}</button>`).join('')}</div></div></div>`
      : `<button class="lat-it${it.vai === r ? ' on' : ''}" data-ac="${it.ac || 'rota'}" data-id="${it.vai || ''}" ${it.vai === r ? 'aria-current="page"' : ''}>${ic(it.i)}<span>${it.t}</span>${n(it.n)}</button>`);
    return `<aside class="lat${A.mini ? ' mini' : ''}${A.flut ? ' flut' : ''}"><button class="lat-marca" data-ac="rota" data-id="painel" aria-label="Início">${logo()}<small>Terminal de Produção</small></button>
      <nav class="lat-nav" aria-label="Menu do Admin"><div class="lat-trilho" data-rola="lat-t">${m.map(x => { const q = x.k === 'inicio' ? atencao().length : x.aviso; return `<button class="lat-area${at === x ? ' on' : ''}${a === x && x.l ? ' ab' : ''}" data-ac="lat-area" data-id="${x.k}" ${at === x ? 'aria-current="true"' : ''}>${ic(x.i)}<span>${x.t}</span>${q ? `<i>${q}</i>` : ''}</button>`; }).join('')}</div>
      <div class="lat-painel" data-rola="lat-p"><h2>${a.t}</h2><p>${a.d}</p>${a.l.map(item).join('')}</div></nav>
      <div class="lat-pe"><button data-ac="lat-mini" aria-pressed="${!!A.mini}">${ic('volta')}<span>${A.mini ? 'Abrir menu' : 'Recolher menu'}</span></button><button data-ac="sai-vivo">${ic('desliga')}<span>Sair do Admin</span></button></div></aside>`;
  }

  /* ---------- o que precisa de alguém agora: na tela de início e no sino ---------- */
  function atencao() {
    return D.uma('atencao', D.versao() + (memo.le('lancadas') || ''), () => {
      const t = B.agora(), qs = B.maquinas().map(m => le(m.id)), l = [], fe = K.esquecidos();
      if (B.semId.length) l.push({ i: 'tabela', cl: 'rui', t: `Falta a coluna ID em ${B.semId.join(' e ')}`, s: 'Sem ela o app não sabe qual linha é qual. Use Ctrl+Z na planilha', ac: 'rota', id: 'planilha' }); else if (B.script && B.script < 4) l.push({ i: 'tabela', cl: 'inf', t: 'Falta colar o script novo na planilha', s: 'Sem ele, mudar ou apagar na planilha não muda o app', ac: 'rota', id: 'planilha' }); else if (B.script === 4) l.push({ i: 'cadeado', cl: 'inf', t: 'Falta colar o script novo na planilha', s: 'Sem ele não tem senha de responsável nem aviso no celular', ac: 'rota', id: 'acessos' });
      for (const c of B.tabela('chamados').filter(c => c.status === 'pendente')) l.push({ i: 'sino', cl: 'mar', t: c.motivo, s: `${curta(c.maquina)}${c.operador ? `, ${nomeCurto(c.operador)}` : ''} chamou há ${dur(t - R.ms(c.criado_em))}`, ac: 'maquina', id: H.idMaq(c.maquina) || '' });
      for (const q of qs.filter(q => q.conserto)) l.push({ i: 'chave', cl: 'rui', t: `${curta(q.nome)} em manutenção`, s: `${q.conserto.motivo}, há ${dur(t - R.ms(q.conserto.iniciado_em))}`, ac: 'maquina', id: q.id });
      for (const q of qs.filter(q => q.parada && (q.cafe ? K.cafeTarde(q) : t - R.ms(q.parada.iniciado_em) >= 15 * MIN))) l.push({ i: q.cafe ? 'xicara' : 'ausente', cl: 'avi', t: q.cafe ? `${curta(q.nome)} no café há ${dur(t - R.ms(q.parada.iniciado_em))}` : `${curta(q.nome)} com operador ausente`, s: q.cafe ? `${nomeCurto(q.s.operador)}, a meta está parada` : `${R.motivoDe(q.parada)}, há ${dur(t - R.ms(q.parada.iniciado_em))}`, ac: 'maquina', id: q.id });
      for (const q of qs) for (const { a, z } of K.caixasErradas(q)) l.push({ i: 'caixa', cl: 'avi', t: `Caixa contada na produção da ${curta(q.nome)}`, s: `Entrou ${int(a.injetadas)} às ${hm(R.ms(a.registrado_em))}, e o certo é ${int(z.certo)}`, ac: 'caixa-olha', id: `${q.id}|${a.id}` });
      for (const x of fe) l.push({ i: 'fim', cl: 'avi', t: `${nomeCurto(x.s.operador)} não encerrou o turno`, s: `${curta(x.nome)}, o turno acabou há ${dur(x.passou * MIN)}`, ac: 'maquina', id: x.maq });
      for (const q of qs) { const m = K.atrasoHora(q); if (m >= 15 && !fe.some(x => x.s.id === q.s.id)) l.push({ i: 'relogio', cl: 'avi', t: `${curta(q.nome)} sem apontar há ${dur(m * MIN)}`, s: nomeCurto(q.s.operador), ac: 'maquina', id: q.id }); const b = !q.conserto && K.borrachaDe(q); if (b && (b.injetadas < 1 || (b.falta != null && b.falta < 30))) l.push({ i: 'gota', cl: 'avi', t: b.injetadas < 1 ? `Borracha da ${curta(q.nome)} já deve ter acabado` : `Borracha da ${curta(q.nome)} acaba em uns ${Math.max(5, Math.round(b.falta / 5) * 5)} min`, s: `${kg(b.kg)} de ${q.s.material}`, ac: 'maquina', id: q.id }); }
      for (const q of qs) { const c = q.s && !q.conserto && K.coleta.feita(q), nt = c && K.coleta.notaDe(c); if (nt && nt.geral === 'ruim') l.push({ i: 'painelMaq', cl: 'rui', t: `Parâmetro ruim na ${curta(q.nome)}`, s: `${nt.porque[0]}, às ${hm(R.ms(c.coletado_em))}`, ac: 'col-ver-dash', c: c.id }); }
      for (const x of K.lancadas()) l.push({ i: 'lapis', cl: 'inf', t: `Lançaram uma produção na ${curta(x.maquina)}`, s: x.tx.replace(/^Produção de /, ''), ac: 'lanc-ver', id: x.turno });
      const fc = K.coleta.faltam(qs); if (fc) l.push({ i: 'painelMaq', cl: 'inf', t: fc === 1 ? 'Falta coletar parâmetros de 1 injetora' : `Falta coletar parâmetros de ${fc} injetoras`, s: 'Quem coleta é o Responsável', ac: 'rota', id: 'd-param' });
      for (const o of B.tabela('ordens_producao')) if ((o.status || 'aberta') === 'aberta' && o.qtd_total > 0 && o.qtd_restante <= 0) l.push({ i: 'ordem', cl: 'inf', t: `Ordem ${o.op} já fez o total`, s: `${int(o.qtd_total - o.qtd_restante)} de ${int(o.qtd_total)} peças de ${o.peca}. Continua aberta`, ac: 'op-edita', id: o.id });
      const pm = B.pelaMetade(); if (pm.length) l.push({ i: 'alerta', cl: 'avi', t: 'Falta completar na planilha', s: pm.slice(0, 3).join('; ') + (pm.length > 3 ? ` e mais ${pm.length - 3}` : ''), ac: 'rota', id: /sem turno$/.test(pm[0]) ? 'operadores:' : /^Turno/.test(pm[0]) ? 'turnos' : 'ops:aberta' });
      const rh = B.tabela('rh').length && H.rhHora(); if (rh && t - rh.t > 3 * 3600000) l.push({ i: 'elo', cl: 'avi', t: 'O RH parou de mandar a lista', s: `A última chegou ${rh.tx}`, ac: 'rh-liga', id: '' }); return l;
    });
  }
  const listaAt = l => (l.length ? `<div class="at">${l.map(x => `<button data-ac="${x.ac}" data-id="${esc(x.id || '')}"${x.c ? ` data-c="${esc(x.c)}"` : ''}><i class="${x.cl}">${ic(x.i)}</i><span><b>${esc(x.t)}</b><small>${esc(x.s)}</small></span></button>`).join('')}</div>` : `<p class="vazio">${ic('certo')}Nada pendente agora.</p>`);
  const gravacao = () => { const n = B.fila.length + B.fotos.length; return B.semRede ? ['rui', n ? `Sem internet, ${int(n)} para gravar` : 'Sem internet'] : B.erro ? ['rui', 'A planilha não respondeu'] : n ? ['avi', `Gravando ${int(n)}`] : ['ok', 'Planilha em dia']; };
  function topo() { const [c, tx] = gravacao(), l = atencao(); return `<header class="topo"><button class="topo-q" data-ac="abre-busca">${ic('lupa')}<span>Buscar pessoa, ordem, injetora ou tela</span><kbd>Ctrl K</kbd></button><span class="topo-e"></span>${B.planilha ? `<a class="topo-p" href="${esc(B.planilha)}" target="_blank" rel="noopener" data-dica="Abrir a planilha"><i class="${c}"></i>${tx}</a>` : `<span class="topo-p"><i class="${c}"></i>${tx}</span>`}<div class="sinos"><button class="bi" data-ac="sino" aria-expanded="${!!A.sino}" aria-label="${l.length ? plural(l.length, 'aviso', 'avisos') : 'Nenhum aviso'}">${ic('sino')}${l.length ? `<em>${l.length}</em>` : ''}</button>${A.sino ? `<div class="susp"><h2>Precisa de atenção</h2>${listaAt(l)}</div>` : ''}</div></header>`; }
  K.casca = () => { if (A.area == null) { A.mini = !!memo.le('mini'); A.area = 'dash'; A.grupo = 'Visão geral'; segueRota(); } return `<section class="tela adm pc${A.mini ? ' mini' : ''}">${lateral(menu())}<div class="cx">${topo()}<main class="adm-corpo" data-rola="adm-${A.sec}"><div class="pg pg-${A.sec}">${(PC[A.sec] || SEC[A.sec])()}</div></main></div></section>`; };

  /* no tablet e no celular a dashboard é um item do menu de sempre, com as páginas numa fileira de botões */
  K.paginas = () => { const d = menu().find(a => a.k === 'dash'), l = d.l.flatMap(it => (it.f || [[it.vai, it.t]]).map(f => [f[0], { 'd-painel': 'Visão geral', 'd-prod': 'Produção', 'd-refugo': 'Refugo', 'd-gente': 'Melhores operadores' }[f[0]] || f[1]])).concat([['metas', 'Metas'], ['ideal', 'Ideal dos parâmetros']]); return `<div class="filtros pgs" data-rola="pgs">${l.map(([k, t]) => H.chip('adm', k, t, A.sec === k)).join('')}</div>`; };

  /* ---------- busca: telas, pessoas, ordens e injetoras num campo só ---------- */
  function acha(q) {
    const s = Ab.semAcento(q), bate = tx => !s || s.split(' ').every(p => Ab.semAcento(tx).includes(p)), l = [], tela = (t, onde, r) => { if (bate(`${t} ${onde}`)) l.push({ i: 'seta', t, s: onde || 'Tela', ac: 'rota', id: r }); };
    for (const a of menu()) { if (a.vai) tela('Hoje', 'Início', a.vai); for (const it of a.l || []) { if (it.vai) tela(it.t, a.t, it.vai); for (const f of it.f || []) tela(f[1], `${a.t}, ${it.t}`, f[0]); } } const nT = l.length; if (!s) return l.slice(0, 9);
    for (const m of B.maquinas()) if (bate(m.nome)) l.push({ i: 'fabrica', t: m.nome, s: le(m.id).rotulo, ac: 'maquina', id: m.id }); for (const o of B.tabela('ordens_producao')) if (bate(`${o.op} ${o.peca}`)) l.push({ i: 'ordem', t: `Ordem ${o.op}`, s: `${o.peca}, ${o.materia_prima}`, ac: 'op-edita', id: o.id });
    for (const tb of ['operadores', 'responsaveis']) for (const o of B.tabela(tb)) if (bate(`${o.nome} ${o.matricula || ''}`)) l.push({ i: 'pessoa', t: o.nome, s: `${tb === 'operadores' ? 'Operador' : 'Encarregado'}, ${(R.turnoPorId(o.turno_id) || {}).nome || 'sem turno'}`, ac: 'pal-pessoa', id: o.nome }); return l.slice(0, nT > 6 ? 6 : nT).concat(l.slice(nT)).slice(0, 12);
  }
  JAN.paleta = m => { const l = acha(m.q); m.i = Math.min(m.i, Math.max(0, l.length - 1)); return janela('Buscar', `<label class="pal-q">${ic('lupa')}<input id="pal" type="search" autocomplete="off" placeholder="Buscar pessoa, ordem, injetora ou tela" data-in="pal" value="${esc(m.q)}"></label><div class="pal-l" role="listbox">${l.map((x, i) => `<button class="${i === m.i ? 'on' : ''}" role="option" aria-selected="${i === m.i}" data-ac="${x.ac}" data-id="${esc(x.id)}">${ic(x.i)}<b>${esc(x.t)}</b><small>${esc(x.s)}</small></button>`).join('') || '<p class="vazio">Nada com esse nome.</p>'}</div>`, { classe: 'paleta', semTit: true }); };
  ENT.pal = v => { U.m.q = v; U.m.i = 0; desenha(); };
  /* a pessoa abre no histórico, já com o nome dela no filtro */
  AC['pal-pessoa'] = b => { A.f.op = b.dataset.id; A.f.per = 'mes'; U.m = null; vai('historico'); };
  document.addEventListener('keydown', ev => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k' && U.tela === 'admin' && K.pc()) { ev.preventDefault(); if (!U.m) AC['abre-busca'](); return; } if (ev.key === 'Escape' && (A.sino || A.flut)) { A.sino = A.flut = false; desenha(); }
    if (!U.m || U.m.tipo !== 'paleta') return; const n = $$('.pal-l button').length; if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); U.m.i = (U.m.i + (ev.key === 'ArrowDown' ? 1 : -1) + n) % (n || 1); desenha(); } else if (ev.key === 'Enter') { ev.preventDefault(); const b = $('.pal-l .on'); if (b) b.click(); }
  });

  /* ---------- as telas do Admin no computador ---------- */
  const PC = {}, ac = (nome, dado, tx, i, cl) => `<button class="lk-b${cl ? ' ' + cl : ''}" data-ac="${nome}" data-id="${esc(dado)}">${i ? ic(i) : ''}${tx}</button>`, novo = (nome, tx) => `<button class="bt primario" data-ac="${nome}">${ic('mais')}${tx}</button>`, busca = (id, ph) => `<label class="qb">${ic('lupa')}<input id="${id}" type="search" placeholder="${ph}" autocomplete="off" data-in="busca" value="${esc(A.busca)}"></label>`;

  PC.painel = () => {
    const t = B.agora(), hj = R.diaDaMaquina(t), S = D.todas().filter(s => s.dia === hj), TT = turnosCom(S), v = taxa(S), rf = refPct(S), M = D.metas(), ini = R.comecoDoDia(t), mn = B.tabela('manutencoes_maquina').filter(m => R.ms(m.iniciado_em) >= ini).map(m => ({ m: m.maquina, d: (m.finalizado_em ? R.ms(m.finalizado_em) : t) - R.ms(m.iniciado_em) })), mnT = soma(mn, x => x.d), ch = B.tabela('chamados').filter(c => R.ms(c.criado_em) >= ini), ab = ch.filter(c => c.status === 'pendente').length, md = K.mediaChamados(), rod = B.maquinas().filter(m => { const q = le(m.id); return q.s && !q.conserto && !q.parada; }).length;
    const prev = soma(S, s => s.esperado * s.cavidades), boas = soma(S, s => s.boas), por = m => mn.filter(x => x.m === m).reduce((n, x) => n + x.d, 0);
    const lin = B.maquinas().map(m => { const l = S.filter(s => s.maquina === m.nome), q = le(m.id); return `<tr><th><button data-ac="maquina" data-id="${m.id}">${esc(m.nome)}</button></th><td><span class="st s-${q.st}"><i></i>${q.rotulo}</span></td>${TT.map(x => { const c = l.filter(s => s.turno === x.id), p = pct(c); return `<td>${c.length ? `<button class="hj-c" data-ac="cel" data-id="${esc(m.nome)}|${x.id}|${hj}">${marcaDes(p)}<small>${int(soma(c, s => s.injetadas))} inj${c.some(s => s.esquecido) ? ', sem encerrar' : c.some(s => s.viva) ? ', agora' : c.some(s => s.aberta) ? `, em ${esc(c.find(s => s.aberta).fora)}` : ''}</small></button>` : '<span class="nada">–</span>'}</td>`; }).join('')}<td class="n">${int(soma(l, s => s.boas))}</td><td class="n">${refPct(l) == null ? '–' : p1(refPct(l))}</td><td class="n">${por(m.nome) ? dur(por(m.nome)) : '–'}</td></tr>`; }).join('');
    return `${tit('Hoje', `${new Date(hj).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase())}, até as ${hm(t)}`, `<button class="bt" data-ac="rota" data-id="d-painel">${ic('grafico')}Ver a dashboard</button>`)}${nums([
      nu('Desempenho', p0(v).replace('%', ''), v == null ? '' : '%', `meta ${dec(M.des)}%`, { cl: zona(v, M.des), barra: barra(v, M.des, zona(v, M.des), 120) }), nu('Peças boas', int(boas), '', prev ? `${p0(boas / prev * 100)} do que a meta pede até agora` : 'nada contado ainda'), nu('Refugo', p1(rf).replace('%', ''), rf == null ? '' : '%', plural(soma(S, s => s.refugo), 'peça', 'peças'), { cl: zona(rf, M.ref, true) }), nu('Injetoras produzindo', rod, `de ${B.maquinas().length}`, mnT ? `${dur(mnT)} de manutenção hoje` : 'nenhuma manutenção hoje'), nu('Chamados', ch.length, '', `${ab ? `${plural(ab, 'aberto', 'abertos')}, ` : ''}${md == null ? 'nenhum resolvido' : `resolve em ${dur(md)}, em média`}`, { cl: ab ? 'avi' : '' })])}
      <div class="gd g21 hj">${pn('Cada turno em cada injetora', '', '', `<div class="rola"><table class="t t-hj"><thead><tr><th>Injetora</th><th>Agora</th>${TT.map(x => `<th>${letra(x.id)}${x.nome} ${S.some(s => s.turno === x.id) ? `<b>${p0(taxa(S.filter(s => s.turno === x.id)))}</b>` : ''}</th>`).join('')}<th class="n">Peças boas</th><th class="n">Refugo</th><th class="n">Manutenção</th></tr></thead><tbody>${lin}</tbody></table></div>`)}
        ${pn('Precisa de atenção', '', atencao().length ? `<span class="selo avi">${atencao().length}</span>` : '', listaAt(atencao()))}</div>${horas(hj, t)}`;
  };
  /* peças boas em cada hora do dia, com um traço no que a meta pedia. Contagem que atravessa horas é repartida pelo tempo */
  function horas(hj, t) {
    const ini = hj + R.virada() * MIN, n = Math.min(24, Math.max(1, Math.ceil((t - ini) / 3600000))), h = Array.from({ length: 24 }, () => ({ f: 0, m: 0 })), l = B.tabela('apontamentos_hora').filter(a => R.ms(a.registrado_em) > ini);
    for (const a of l) { const i = Math.max(ini, R.ms(a.desde_em) || 0), f = R.ms(a.registrado_em), tot = Math.max(1, f - i), boas = a.qtd_pecas - a.refugo, meta = (a.meta_hora || 0) * a.duracao_ms / 3600000 * a.cavidades; if (f <= i) { h[Math.min(n - 1, Math.floor((f - ini) / 3600000))].f += boas; continue; } for (let k = Math.floor((i - ini) / 3600000); k < n && ini + k * 3600000 < f; k++) { const p = (Math.min(f, ini + (k + 1) * 3600000) - Math.max(i, ini + k * 3600000)) / tot; if (p > 0) { h[k].f += boas * p; h[k].m += meta * p; } } }
    const mx = Math.max(1, ...h.map(x => Math.max(x.f, x.m))); if (!l.length) return ''; const v0 = Math.floor(R.virada() / 60);
    return pn('Peças boas por hora', 'De todas as injetoras. O traço é o que a meta pedia', '', `<div class="hc">${h.map((x, k) => `<div${k < n ? ` data-dica="Das ${(v0 + k) % 24}h às ${(v0 + k + 1) % 24}h${k === n - 1 ? ', em andamento' : ''}|${int(x.f)} peças boas|${x.m ? `a meta pedia ${int(x.m)}` : 'sem meta contada'}"` : ''}><span class="${k === n - 1 ? 'agora' : ''}"><u style="height:${(x.f / mx * 100).toFixed(1)}%"></u>${x.m ? `<s style="bottom:${(x.m / mx * 100).toFixed(1)}%"></s>` : ''}</span><small>${(v0 + k) % 24}h</small></div>`).join('')}</div>`);
  }

  PC.vivo = () => { const md = K.mediaChamados(); return `${tit('Ao vivo', md == null ? 'Clique numa injetora para ver o dia dela' : `O responsável resolve um chamado em ${dur(md)}, em média`)}${K.vivoMiolo()}`; };

  PC.ops = () => {
    const T = B.tabela('ordens_producao'), f = Ab.semAcento(A.busca), l = T.filter(o => (A.st === 'todas' || (o.status || 'aberta') === A.st) && (!f || Ab.semAcento(`${o.op} ${o.peca}`).includes(f))).map(o => Object.assign({ feito: Math.max(0, o.qtd_total - o.qtd_restante) }, o)), SIT = { aberta: ['ok', 'Aberta'], fechada: ['', 'Fechada'], finalizada: ['inf', 'Finalizada'] }, onde = o => B.maquinas().filter(m => B.visao(m.id).producoes_ativas.some(s => s.op === o.op)).map(m => curta(m.nome));
    return `${tit('Ordens de produção', 'Só as abertas aparecem para o operador', novo('op-nova', 'Nova ordem'))}${pelaMetade(x => /^Ordem /.test(x))}${pn({ aberta: 'Abertas', fechada: 'Fechadas', finalizada: 'Finalizadas', todas: 'Todas' }[A.st], plural(l.length, 'ordem', 'ordens'), `<span class="pn-dir">${busca('b-ops', 'Número ou peça')}${seg('op-st', [['aberta', 'Abertas'], ['fechada', 'Fechadas'], ['finalizada', 'Finalizadas'], ['todas', 'Todas']], A.st)}</span>`,
      tab('ops', [{ k: 'op', t: 'Ordem', h: o => `<b>${esc(o.op)}</b>`, cl: 'f' }, { k: 'peca', t: 'Peça', h: o => esc(o.peca), cl: 'f' }, { k: 'materia_prima', t: 'Matéria-prima', h: o => esc(o.materia_prima) }, { k: 'cavidades', t: 'Cavidades', n: 1, h: o => o.cavidades }, { k: 'meta_hora', t: 'Meta por hora', n: 1, h: o => (o.meta_hora ? int(o.meta_hora) : '<span class="c-avi">sem meta</span>') }, { k: 'kg_injetada', t: 'Peso da peça', n: 1, h: o => (o.kg_injetada ? H.gr(o.kg_injetada / o.cavidades) : '<span class="c-avi">sem peso</span>') + (H.realDe(o) ? `<small class="ab c-dobra">${H.realDe(o)}</small>` : '') }, { k: 'p', t: 'Feito', h: o => { const p = o.qtd_total ? o.feito / o.qtd_total * 100 : 0; return `<span class="fr g"><i><u style="width:${Math.min(100, p).toFixed(1)}%"></u></i><b>${p0(p)}</b></span><small class="ab">${int(o.feito)} de ${int(o.qtd_total)}</small>`; }, o: o => (o.qtd_total ? o.feito / o.qtd_total : 0) }, { k: 'qtd_restante', t: 'Faltam', n: 1, h: o => int(Math.max(0, o.qtd_restante)) }, { k: 'onde', t: 'Rodando em', cl: 'c-dobra', h: o => onde(o).map(x => `<span class="c-junto">${esc(x)}</span>`).join(', ') || '<span class="nada">–</span>', o: o => onde(o).join() }, { k: 'status', t: 'Situação', h: o => { const s = SIT[o.status || 'aberta']; return `<span class="selo ${s[0]}">${s[1]}</span>`; } }], l, { ord: ['op', 1], max: 200, lin: o => `class="cl" data-ac="op-edita" data-id="${esc(o.id)}"`, vazio: T.length ? 'Nenhuma ordem com esse filtro.' : 'Nenhuma ordem ainda. Crie aqui ou preencha a aba Ordens da planilha.' }))}`;
  };

  PC.operadores = () => {
    const S = sessoes().filter(s => s.dia >= inicioDoMes()), f = Ab.semAcento(A.busca), rh = B.tabela('rh'), porId = new Map(rh.map(p => [p.id, p])), v = A.ver || '', ha = !!rh.length, passa = o => !f || Ab.semAcento(`${o.nome} ${o.matricula || ''} ${o.cargo || ''}`).includes(f), h = ha && H.rhHora(), velha = h && B.agora() - h.t > 3 * 3600000;
    const mk = (on, id, nome, a) => `<button class="mk${on ? ' on' : ''}" data-ac="${a || 'rh-marca'}" data-id="${esc(id)}" role="checkbox" aria-checked="${on}" aria-label="${esc(nome)} entra no terminal">${on ? ic('certo') : ''}</button>`, onde = o => { for (const m of B.maquinas()) { const s = B.visao(m.id).producoes_ativas.find(x => x.operador_id === o.id); if (s) return `<span class="selo ${s.situacao === 'rodando' ? 'ok' : 'inf'}">${s.situacao === 'rodando' ? esc(curta(m.nome)) : `Em ${esc(nomeRef(s))}`}</span>`; } return '<span class="nada">–</span>'; };
    const lin = (o, tb) => { const r = porId.get(o.id), en = tb === 'responsaveis', l = en ? [] : S.filter(s => Ab.chaveDe(s.operador) === o.id), p = pct(l); return `<tr>${ha ? `<td class="mk-c">${mk(true, o.id, o.nome, r ? 'rh-marca' : 'pes-tira')}</td>` : ''}<td class="f">${esc(o.nome)}${ha && !r ? ' <span class="selo">fora do RH</span>' : ''}</td><td>${en ? '<span class="selo mar">Encarregado</span>' : 'Operador'}</td>${ha ? `<td>${r ? esc(r.cargo || '–') : '–'}</td>` : ''}<td class="n">${esc(o.matricula || '–')}</td><td>${onde(o)}</td><td class="n">${en ? '<span class="nada">–</span>' : l.length ? int(l.length) : '–'}</td><td class="n">${en ? '<span class="nada">–</span>' : marcaDes(p)}</td><td class="acs">${ac(r ? 'rh-edita' : 'pes-edita', o.id, 'Editar', 'lapis').replace('data-ac', `data-tb="${tb}" data-ac`)}</td></tr>`; };
    const cols = ha ? 9 : 7, cab = `<thead><tr>${ha ? '<th></th>' : ''}<th>Nome</th><th>Entra como</th>${ha ? '<th>Cargo no RH</th>' : ''}<th class="n">Matrícula</th><th>Agora</th><th class="n">Turnos no mês</th><th class="n">Desempenho no mês</th><th></th></tr></thead>`;
    const grupo = x => { const da = tb => B.tabela(tb).filter(o => o.turno_id === x.id && passa(Object.assign({ cargo: (porId.get(o.id) || {}).cargo }, o))).sort((a, b) => a.nome.localeCompare(b.nome)), en = da('responsaveis'), op = da('operadores'); return `<tbody><tr class="gt"><td colspan="${cols}">${letra(x.id)}<b>${x.nome}</b><span>${x.horario}, ${x.carga} por semana</span>${ha && !en.length && !f ? '<em>sem encarregado</em>' : ''}</td></tr>${en.map(o => lin(o, 'responsaveis')).join('')}${op.map(o => lin(o, 'operadores')).join('')}${en.length + op.length ? '' : `<tr><td colspan="${cols}" class="d">${f ? 'Ninguém com esse nome.' : 'Ninguém neste turno ainda.'}</td></tr>`}</tbody>`; };
    const fora = rh.filter(p => !p.entra && passa(p)).sort((a, b) => !!b.funcao_rh - !!a.funcao_rh || a.nome.localeCompare(b.nome)), foraT = pn('Não entram no terminal', 'Marque quem deve aparecer para apontar ou atender chamado', '', fora.length ? `<div class="rola"><table class="t"><thead><tr><th></th><th>Nome</th><th>Cargo no RH</th><th>Setor</th><th>Turno no RH</th><th class="n">Matrícula</th></tr></thead><tbody>${fora.map(p => `<tr><td class="mk-c">${mk(false, p.id, p.nome)}</td><td class="f">${esc(p.nome)}${p.funcao_rh && !p.turno_id ? ' <span class="selo avi">falta o turno</span>' : ''}</td><td>${esc(p.cargo || '–')}</td><td>${esc(p.setor || '–')}</td><td>${esc(p.turno_rh || '–')}</td><td class="n">${esc(p.matricula || '–')}</td></tr>`).join('')}</tbody></table></div>` : `<p class="vazio">${f ? 'Ninguém com esse nome.' : 'Todo mundo do RH está marcado.'}</p>`);
    const T = v && v !== 'fora' ? R.TURNOS.filter(x => String(x.id) === v) : R.TURNOS, dentro = rh.filter(p => p.entra).length;
    return `${tit('Operadores e encarregados', ha ? 'Marcado entra no terminal, desmarcado não entra' : 'Com o turno, a carga horária e o desempenho do mês', `<span class="pn-dir">${busca('b-op', ha ? 'Nome, matrícula ou cargo' : 'Nome ou matrícula')}<button class="bt${ha ? '' : ' primario'}" data-ac="pes-nova">${ic('mais')}${ha ? 'Alguém fora do RH' : 'Nova pessoa'}</button></span>`)}
      ${ha ? `<p class="av${velha ? ' avi' : ''}">${ic(velha ? 'alerta' : 'elo')}<span><b>${plural(rh.length, 'pessoa', 'pessoas')} no RH, ${dentro} no terminal.</b> ${velha ? `A última lista chegou ${h.tx}. O RH deveria mandar a cada 30 minutos.` : `Lista de ${h.tx}. Muda sozinha quando o RH muda.`}</span>${ac('rh-liga', '', 'Ligação')}</p>` : `<p class="av mar">${ic('elo')}<span><b>Puxar do RH, direto do banco.</b> Quem você cadastrar no RH aparece aqui sozinho, já no turno certo. Quem sai de lá, sai daqui.</span><button class="bt primario" data-ac="rh-liga">Ligar com o RH</button></p>`}${pelaMetade(x => (ha ? B.tabela('fora_rh').some(n => x === `${n}, sem turno`) : !/^(Ordem |Turno na aba)/.test(x)))}${buscando('historico_turnos', inicioDoMes())}
      ${v === 'fora' ? '' : pn(v ? (T[0] || {}).nome || 'Turno' : 'No terminal', '', '', `<div class="rola"><table class="t t-pes">${cab}${T.map(grupo).join('')}</table></div>`)}${ha && (!v || v === 'fora') ? foraT : ''}`;
  };

  PC.turnos = () => {
    const L = R.TURNOS, X0 = Math.min(...L.map(x => x.entra)), X1 = Math.max(...L.map(x => x.sai)) + 4, f = H.faixaT(X0, X1), troca = R.naMaquina(L), hs = []; for (let h = Math.ceil(X0 / 60); h * 60 <= X1; h += 2) hs.push(h); const gente = (tb, id) => B.tabela(tb).filter(o => o.turno_id === id).length;
    return `${tit('Turnos', 'O que você mudar aqui vale para todos os aparelhos', `<button class="bt primario" data-ac="te-novo" ${L.length < R.LETRAS.length ? '' : 'disabled'}>${ic('mais')}Novo turno</button>`)}${pelaMetade(x => /^Turno na aba/.test(x))}
      ${pn('Horários', 'Horário de trabalho, pausas e quem está em cada turno', '', `<div class="ls">${L.map(x => { const n = gente('operadores', x.id), e = gente('responsaveis', x.id); return `<div class="ls-l">${letra(x.id)}<span class="ls-t"><b>${x.nome}</b><small>${x.horario}</small></span><span class="ls-m">${x.pausas.map(p => `<span><i class="am ${p.fica ? 'tl-c' : 'tl-a'}"></i>${esc(p.nome)}, ${hmin(p.de)} às ${hmin(p.ate)}</span>`).join('') || '<span class="nada">Sem pausa</span>'}</span><span class="ls-n"><b>${R.hNoMeio(R.trabalho(x))}</b><small>por dia</small></span><span class="ls-n"><b>${x.carga}</b><small>por semana</small></span><span class="ls-n"><b>${R.hNoMeio(R.doTurnoNaMaquina(x.id))}</b><small>com a injetora</small></span><button class="ls-q" data-ac="rota" data-id="operadores:${x.id}">${plural(n + e, 'pessoa', 'pessoas')}</button>${ac('te-abre', x.id, 'Editar', 'lapis')}</div>`; }).join('')}</div>`)}
      ${pn('O dia da injetora', L.length > 1 ? 'Na última linha, quem fica com a máquina se todos usarem a mesma: um cobre a refeição do outro' : '', '', `<div class="tl"><div class="tl-h">${hs.map(h => `<span style="left:${((h * 60 - X0) / (X1 - X0) * 100).toFixed(2)}%">${h % 24}h</span>`).join('')}</div>${L.map(x => `<div class="tl-l"><b>${x.nome}</b><div>${H.barraT(x, f)}</div></div>`).join('')}<div class="tl-l tl-m"><b>Na injetora</b><div>${troca.map(([i, a, b]) => f(a, b, 'tl-b t' + i, `${R.turnoPorId(i).nome} na máquina`)).join('')}</div></div></div><p class="lg"><span><i class="tl-a"></i>sai da injetora</span><span><i class="tl-c"></i>fica na injetora</span></p>`)}`;
  };

  /* listas dos cadastros: uma linha por item, como no RH */
  PC.config = () => {
    const c = H.CFG.find(x => x[0] === A.cfg) || H.CFG[0], k = c[0]; if (k === 'aparelhos') return `${tit('Aparelhos', 'Ligar tablets novos e ver a versão deste')}<div class="gd g11">${H.aparelhos()}</div>`;
    if (k === 'impressao') return `${tit('Impressão', c[2])}${pn('Central de Impressão', 'Vale para todos os aparelhos em até um minuto', '', H.impressao())}`;
    if (k === 'tempo') return `${tit('Apontamento', 'De quanto em quanto tempo o terminal cobra a contagem do operador')}${pn('Cobrar a contagem', 'Vale para todos os tablets em até um minuto', '', `<div class="escolhas">${[30, 45, 60, 90, 120].map(n => `<button class="escolha${K.INTERVALO() === n ? ' sel' : ''}" data-ac="cfg-tempo" data-id="${n}">${n < 60 ? n + ' min' : n === 60 ? '1 hora' : n === 90 ? '1h30' : '2 horas'}</button>`).join('')}</div>`)}${pn('Injetoras por pessoa', 'A trava dos tablets', '', H.porPessoa())}`;
    const form = `<form class="cfg-novo pn-dir" data-form="cfg"><input id="cfg-novo" type="text" placeholder="${c[3]}" autocomplete="off" maxlength="40" data-in="cfg-novo" value="${esc(A.novo || '')}"><button class="bt primario" type="submit">${ic('mais')}Adicionar</button></form>`; if (H.ehMotivo(k)) return `${tit(c[1], c[2])}${pn(plural(H.soltos(k).length, 'motivo', 'motivos'), '', form, H.listaMotivos(k))}`;
    const l = itensCfg(k), usa = x => { if (k === 'maquinas') { const q = le(x.id); return q.s ? `${q.rotulo}, com ${esc(nomeCurto(q.s.operador))}` : q.rotulo; } if (k === 'materiais') { const n = B.tabela('ordens_producao').filter(o => o.materia_prima === x.n && (o.status || 'aberta') === 'aberta').length; return n ? plural(n, 'ordem aberta', 'ordens abertas') : 'nenhuma ordem aberta'; } return x.fixo ? 'sempre aparece' : ''; };
    return `${tit(c[1], c[2])}${pn(plural(l.length, ...({ maquinas: ['injetora', 'injetoras'], materiais: ['matéria-prima', 'matérias-primas'] }[k] || ['motivo', 'motivos'])), '', form, `<div class="ls">${l.map(x => `<div class="ls-l"><span class="ls-t"><b>${esc(x.n)}</b><small>${usa(x)}</small></span>${x.fixo ? '' : ac('cfg-tira', x.id, 'Tirar', 'lixo', 'per')}</div>`).join('') || '<p class="vazio">Nada aqui ainda.</p>'}</div>`)}`;
  };

  PC.historico = () => {
    const L = H.filtradas(), v = taxa(L), rf = refPct(L), M = D.metas(), pv = soma(L, s => s.esperado * s.cavidades), TT = turnosCom(L), C = D.COL;
    return `${tit('Histórico', 'O que cada pessoa fez, sem misturar os turnos')}${H.filtro()}${buscando('historico_turnos', H.faixa()[0])}${nums([nu('Desempenho', p0(v), '', 'da meta', { cl: zona(v, M.des) }), nu('Peças boas', int(soma(L, s => s.boas)), '', `de ${int(pv)} previstas`), nu('Refugo', p1(rf), '', plural(soma(L, s => s.refugo), 'peça', 'peças'), { cl: zona(rf, M.ref, true) }), nu('Manutenção', soma(L, s => s.mnt) ? dur(soma(L, s => s.mnt)) : '0', '', `em ${R.horas(soma(L, s => s.maq))} h de máquina`)])}
      ${TT.map(x => { const l = L.filter(s => s.turno === x.id); if (!l.length) return ''; const p = [...new Set(l.map(s => s.operador))].map(n => { const y = l.filter(s => s.operador === n); return { n, q: y.length, inj: soma(y, s => s.injetadas), boas: soma(y, s => s.boas), rf: refPct(y), mnt: soma(y, s => s.mnt), v: taxa(y) }; }); return pn(`${letra(x.id)}${x.nome}`, x.fora ? 'turno excluído' : x.horario, `<b class="gd-n c-${zona(taxa(l), M.des)}">${p0(taxa(l))}</b>`, `${tab('his' + x.id, [{ k: 'n', t: 'Operador', h: y => esc(y.n), cl: 'f' }, { k: 'q', t: 'Turnos', n: 1, h: y => int(y.q) }, { k: 'inj', t: 'Injetadas', n: 1, h: y => int(y.inj) }, { k: 'boas', t: 'Peças boas', n: 1, h: y => int(y.boas) }, { k: 'rf', t: 'Refugo', n: 1, h: y => p1(y.rf) }, { k: 'mnt', t: 'Manutenção', n: 1, h: y => (y.mnt ? dur(y.mnt) : '–') }, { k: 'v', t: 'Da meta', n: 1, h: y => marcaDes(y.v) }], p, { ord: ['v', -1], lin: y => `class="cl${A.f.op === y.n ? ' sel' : ''}" data-ac="f-nome" data-id="${esc(y.n)}"` })}
        <details data-det="h${x.id}" ${A['h' + x.id] ? 'open' : ''}><summary>${l.length === 1 ? 'Ver o turno' : `Ver os ${l.length} turnos`}</summary>${A['h' + x.id] ? tab('ht' + x.id, [C.dia, C.op, C.maq, C.peca, C.inj, C.boas, C.ref, C.mnt, C.h, C.des], l, { ord: ['dia', -1], lin: D.linTurno, max: 80 }) : ''}</details>`); }).join('') || '<p class="vazio">Ninguém produziu nesse período com esses filtros.</p>'}`;
  };
  K.telasPc = PC;
})();

/* ===================== conta.js ===================== */
/* ===== A conta do responsável =====
   Cada um entra com o nome e a senha dele, que o Admin cria. Dentro da conta ele liga o aviso no celular, troca a senha e sai. Enquanto ninguém tem senha, ou com o script antigo na
   planilha, o Responsável abre direto, como sempre foi. */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, V = window.Versao, { U, AC, TELAS, JAN, vai, desenha, kit: K } = window.Terminal, { $, esc, ic, letra, cab, janela, erro, toast, abre, memo, hm, p2, nomeCurto, primeiro, plural } = K, H = K.adm, { SEC, tit, pergunta } = H, MIN = R.MIN, HORA = R.HORA;
  const sid = x => String(x.id), gente = () => B.tabela('responsaveis').slice().sort((a, b) => a.turno_id - b.turno_id || a.nome.localeCompare(b.nome)), turnoDele = r => (R.turnoPorId(r.turno_id) || {}).nome || 'Sem turno';
  /* o iPhone só recebe aviso com o app na tela de início, e lá ele guarda tudo separado do Safari: por isso instala primeiro e entra depois */
  const maca = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), naTela = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, noSafari = () => maca && !naTela();
  const PASSOS = `<ol class="en-passos"><li>Toque em <b>Compartilhar</b> <span class="en-ic">${ic('compartilha')}</span>, na barra do Safari.</li><li>Escolha <b>Adicionar à Tela de Início</b>.</li><li>Abra o app pelo ícone que apareceu e continue por lá.</li></ol>`;
  const aparelho = () => { const u = navigator.userAgent, m = /\((?:Linux; )?Android [\d.]+; ([^;)]+)/.exec(u); return /iPhone/.test(u) ? 'iPhone' : maca ? 'iPad' : m && !/^K$/.test(m[1].trim()) ? m[1].replace(/ Build.*$/, '').trim() : /Android/.test(u) ? 'Celular Android' : /Windows/.test(u) ? 'Computador Windows' : /Macintosh/.test(u) ? 'Mac' : 'Aparelho'; };

  /* ---------- entrar ----------
     Dois passos: quem é e a senha. A senha é só número, para digitar rápido no celular; no computador o teclado também serve */
  const E = (U.ent = { id: '', pin: '', erro: '', indo: false, fica: null }), limpa = o => Object.assign(E, { id: '', pin: '', erro: '', indo: false }, o), comSenha = () => { const l = B.acessos(); return gente().filter(r => l.includes(sid(r))); };
  const pede = () => B.script >= 5 && !B.senha && !B.resp && comSenha().length > 0, fica = () => (E.fica == null ? !K.dono() : E.fica);
  TELAS.entrada = () => {
    const l = comSenha(), r = l.find(x => sid(x) === E.id);
    if (!r) return `<section class="tela entrada">${cab('Quem é você?', 'Responsável')}<div class="en-l">${l.map(x => `<button class="en-p" data-ac="en-quem" data-id="${esc(sid(x))}">${letra(x.turno_id)}<span><b>${esc(x.nome)}</b>${esc(turnoDele(x))}</span>${ic('seta')}</button>`).join('')}</div><p class="dica">Seu nome não está aqui? A senha é criada no Admin.</p></section>`;
    return `<section class="tela entrada">${cab(esc(nomeCurto(r.nome)), 'Responsável', 'en-volta')}<div class="en-c"><p class="en-t">Digite a sua senha</p><div class="en-b${E.erro ? ' ruim' : ''}" role="status" aria-label="${plural(E.pin.length, 'número digitado', 'números digitados')}">${Array.from({ length: Math.max(4, E.pin.length) }, (_, k) => `<i${k < E.pin.length ? ' class="tem"' : ''}></i>`).join('')}</div>${E.erro ? `<p class="erro" role="alert">${esc(E.erro)}</p>` : ''}
      <div class="teclas en-k">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button class="tecla" data-ac="en-n" data-id="${n}">${n}</button>`).join('')}<span></span><button class="tecla" data-ac="en-n" data-id="0">0</button><button class="tecla" data-ac="en-n" data-id="apaga" aria-label="Apagar">${ic('apaga')}</button></div>
      <button class="bt primario grande" data-ac="en-ok" ${E.pin.length < 4 || E.indo ? 'disabled' : ''}>${E.indo ? 'Entrando…' : 'Entrar'}</button><button class="en-f" data-ac="en-fica" role="switch" aria-checked="${fica()}"><i></i><span>Continuar logado neste aparelho</span></button></div></section>`;
  };
  async function entra() {
    if (E.indo || E.pin.length < 4) return; E.indo = true; E.erro = ''; desenha(); const f = fica(), r = await B.entrarResp(E.id, E.pin, f, aparelho()); E.indo = false; E.pin = '';
    if (!r.ok) { E.erro = r.erro === 'pin' && r.resta === 1 ? 'A senha não confere. Só mais uma tentativa.' : r.erro === 'pin' && r.resta <= 0 ? B.diz({ erro: 'espera' }) : B.diz(r); return desenha(); }
    limpa(); memo.grava('saiu', null); if (U.tela === 'entrada') vai('responsavel'); presente(true); if (f && ['desligado', 'instala'].includes(estado()) && !memo.le('avisos')) abre('avisos-convite', {});
  }
  Object.assign(AC, {
    'modo-resp': () => { if (pede()) { limpa(); vai('entrada'); } else vai('responsavel'); }, 'en-quem': b => { limpa({ id: b.dataset.id }); desenha(true); }, 'en-volta': () => { limpa(); desenha(true); },
    'en-n': b => { if (E.indo) return; E.erro = ''; E.pin = b.dataset.id === 'apaga' ? E.pin.slice(0, -1) : (E.pin + b.dataset.id).slice(0, 8); desenha(); }, 'en-ok': entra, 'en-fica': () => { E.fica = !fica(); desenha(); }
  });
  addEventListener('keydown', ev => { if (U.tela !== 'entrada' || !E.id || U.m || ev.ctrlKey || ev.metaKey || ev.altKey) return; const k = /^\d$/.test(ev.key) ? ev.key : ev.key === 'Backspace' ? 'apaga' : null; if (k) { ev.preventDefault(); AC['en-n']({ dataset: { id: k } }); } else if (ev.key === 'Enter' && !(ev.target.closest && ev.target.closest('button'))) { ev.preventDefault(); entra(); } });

  /* ---------- o aviso no celular ---------- */
  const suporta = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), texto = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const S = { ligado: !!memo.le('avisos-on'), erro: '', indo: '', foi: 0, testou: '' };
  /* fica anotado: sem internet na hora de abrir, a tela mostra o que valia da última vez */ const poeLigado = v => { S.ligado = v; memo.grava('avisos-on', v ? '1' : null); };
  function estado() { return !suporta() ? (noSafari() ? 'instala' : 'sem') : Notification.permission === 'denied' ? 'negado' : Notification.permission === 'granted' && S.ligado ? 'ligado' : 'desligado'; }
  const diaTodo = () => !!memo.le('avisos-dia');
  /* até quando este celular pode ser avisado: no turno da pessoa, com uma hora de folga antes e depois. Fora dele, duas horas depois de abrir o app. Quem quer o dia todo escolhe na conta */
  function ate() {
    const t = B.agora(); if (diaTodo()) return Math.max(R.comecoDoDia(t) + R.DIA, t + 12 * HORA); const r = B.resp && gente().find(x => sid(x) === B.resp.id), u = r && R.turnoPorId(r.turno_id);
    if (u) for (const d of [-1, 0, 1]) { const i = R.meiaNoite(t) + d * R.DIA + u.entra * MIN, f = i + (u.sai - u.entra) * MIN; if (t > i - HORA && t < f + HORA) return f + HORA; } return t + 2 * HORA;
  }
  async function inscreve() {
    const g = await navigator.serviceWorker.ready, k = B.chaveAviso(); let s = await g.pushManager.getSubscription(); if (!k) return null;
    /* a chave da planilha mudou (planilha nova): a inscrição de antes não serve mais */
    if (s && s.options && s.options.applicationServerKey && texto(s.options.applicationServerKey) !== k) { await s.unsubscribe(); s = null; }
    if (!s) s = await g.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(k) }); return { e: s.endpoint, p: texto(s.getKey('p256dh')), a: texto(s.getKey('auth')) };
  }
  /* diz à planilha que a pessoa está por aí hoje, e confere se o celular continua inscrito. Vai quando o app abre, quando volta para a frente e de vez em quando com ele aberto */
  let indo = false; async function presente(ja) {
    if (indo || !B.resp || B.ligado !== true || B.script < 5 || (!ja && Date.now() - S.foi < 15 * MIN)) return S.ligado; indo = true; let s = null;
    try { if (suporta() && Notification.permission === 'granted' && memo.le('avisos') !== 'nao') s = await inscreve(); S.erro = ''; } catch (e) { S.erro = 'O celular não conseguiu se inscrever no aviso. Confira a internet e tente de novo.'; }
    const r = await B.oiResp(s, ate()); indo = false; if (r.ok) { S.foi = Date.now(); poeLigado(!!r.ligado); } else if (r.erro === 'passe') { poeLigado(false); toast(B.diz(r), 5000); if (U.tela === 'responsavel' && pede()) { limpa(); vai('entrada', true); } } desenha(); return S.ligado;
  }
  async function liga() {
    if (!suporta()) return; S.indo = 'liga'; S.erro = ''; S.testou = ''; desenha(); let p = Notification.permission; try { if (p !== 'granted') p = await Notification.requestPermission(); } catch (e) { p = 'denied'; }
    if (p === 'granted') { memo.grava('avisos', 'sim'); await presente(true); if (!S.ligado && !S.erro) S.erro = 'A planilha não respondeu. Tente de novo.'; } S.indo = ''; if (S.ligado && U.m && U.m.tipo === 'avisos-convite') { U.m = null; toast('Pronto. Os chamados chegam neste celular.', 4000); } desenha();
  }
  async function desliga() { S.indo = 'liga'; desenha(); memo.grava('avisos', 'nao'); try { const s = suporta() && (await (await navigator.serviceWorker.ready).pushManager.getSubscription()); if (s) await s.unsubscribe(); } catch (e) { /* segue: a planilha para de mandar */ } await presente(true); poeLigado(false); S.indo = ''; S.testou = ''; desenha(); }
  async function testa() { S.indo = 'teste'; S.testou = ''; S.erro = ''; desenha(); const r = await B.testaAviso(); S.indo = ''; if (r.ok) S.testou = 'Mandei. Se não aparecer em um minuto, veja se as notificações do app estão permitidas no celular.'; else S.erro = r.erro === 'desligada' || r.erro === 'passe' || r.erro === 'autoriza' || r.erro === 'rede' ? B.diz(r) : 'O serviço de aviso do celular não aceitou. Desligue, ligue de novo e teste outra vez.'; if (r.erro === 'desligada') poeLigado(false); desenha(); }
  const quando = () => { const d = ate(); return diaTodo() ? 'Você recebe o dia todo nos dias em que abrir o app.' : `Hoje você recebe até as ${hm(d)}.`; };
  function blocoAviso() {
    const e = estado(), t = (i, cl, b, s, bt) => `<div class="av ${cl}">${ic(i)}<span><b>${b}</b>${s}</span>${bt || ''}</div>`, ind = S.indo === 'liga';
    return `${e === 'ligado' ? t('sino', 'on', 'Aviso ligado', quando(), `<button class="bt" data-ac="av-desliga" ${ind ? 'disabled' : ''}>Desligar</button>`) : e === 'desligado' ? t('sino', '', 'Aviso desligado', 'Ligue para receber chamado e manutenção neste celular, mesmo com a tela apagada.', `<button class="bt primario" data-ac="av-liga" ${ind ? 'disabled' : ''}>${ind ? 'Ligando…' : 'Ligar'}</button>`)
      : e === 'negado' ? t('alerta', 'ruim', 'O celular está bloqueando', maca ? 'Abra Ajustes do iPhone, Notificações, Terminal, e permita.' : 'Toque no cadeado do lado do endereço, ou segure o ícone do app, abra Informações, Notificações, e permita.') : e === 'instala' ? `${t('alerta', '', 'Falta colocar o app na tela de início', 'O iPhone só entrega aviso de app que está nela.')}${PASSOS}` : t('alerta', '', 'Este aparelho não recebe aviso', maca ? 'O iPhone precisa do iOS 16.4 ou mais novo.' : 'O navegador dele não tem essa função. No celular, use o Chrome.')}
      ${e === 'ligado' ? `<div class="escolhas uma"><button class="escolha${diaTodo() ? '' : ' sel'}" data-ac="av-quando" data-id="">No meu turno<span>com uma hora de folga antes e depois</span></button><button class="escolha${diaTodo() ? ' sel' : ''}" data-ac="av-quando" data-id="1">O dia todo<span>nos dias em que eu abrir o app</span></button></div><button class="bt" data-ac="av-testa" ${S.indo ? 'disabled' : ''}>${ic('sino')}${S.indo === 'teste' ? 'Mandando…' : 'Mandar um teste para mim'}</button>` : ''}${S.testou ? `<p class="dica">${S.testou}</p>` : ''}${S.erro ? `<p class="erro" role="alert">${esc(S.erro)}</p>` : ''}`;
  }
  JAN['avisos-convite'] = () => { const e = estado(); return janela('Receber os chamados no celular?', `<p class="sub">Quando um operador chamar ou uma injetora entrar em manutenção, o celular avisa, mesmo com a tela apagada.</p>${e === 'instala' ? PASSOS : ''}${S.erro ? `<p class="erro" role="alert">${esc(S.erro)}</p>` : ''}${e === 'negado' ? blocoAviso() : ''}<div class="col">${e === 'desligado' ? `<button class="bt primario grande" data-ac="av-liga" ${S.indo ? 'disabled' : ''}>${ic('sino')}${S.indo ? 'Ligando…' : 'Ligar o aviso'}</button>` : ''}<button class="bt grande" data-ac="av-depois">${e === 'desligado' ? 'Agora não' : 'Entendi'}</button></div>`); };
  JAN['minha-conta'] = m => {
    const r = B.resp && gente().find(x => sid(x) === B.resp.id); if (!B.resp) return janela('Sua conta', '<p class="sub">Você saiu.</p>');
    if (m.troca) return janela('Trocar a senha', `<label class="cp"><span>Senha de agora</span><input id="ct-a" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" data-in="ct-a" value="${esc(m.v.a)}"></label><label class="cp"><span>Senha nova, de 4 a 8 números</span><input id="ct-n" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8" data-in="ct-n" value="${esc(m.v.n)}"></label><label class="cp"><span>Repita a senha nova</span><input id="ct-r" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8" data-in="ct-r" value="${esc(m.v.r)}"></label>${erro(m)}<div class="par"><button class="bt grande" data-ac="ct-volta">Voltar</button><button class="bt primario grande" data-ac="ct-ok" ${m.indo ? 'disabled' : ''}>${m.indo ? 'Trocando…' : 'Trocar'}</button></div>`);
    return janela('Sua conta', `<div class="conf-quem">${r ? letra(r.turno_id) : ''}<span><b>${esc(B.resp.nome)}</b>${r ? esc(turnoDele(r)) : ''}${B.resp.fica ? '' : ', só até sair desta tela'}</span></div>${blocoAviso()}<div class="par"><button class="bt grande" data-ac="ct-troca">Trocar a senha</button><button class="bt grande" data-ac="ct-sai">Sair</button></div>`);
  };
  Object.assign(AC, {
    'minha-conta': () => { S.testou = ''; S.erro = ''; abre('minha-conta', {}); presente(); }, 'av-liga': liga, 'av-desliga': desliga, 'av-testa': testa, 'av-depois': () => { memo.grava('avisos', 'depois'); U.m = null; desenha(); }, 'av-quando': b => { memo.grava('avisos-dia', b.dataset.id || null); desenha(); presente(true); },
    'ct-troca': () => { U.m.troca = true; U.m.v = { a: '', n: '', r: '' }; U.m.erro = ''; desenha(); K.foca('#ct-a'); }, 'ct-volta': () => { U.m.troca = false; desenha(); },
    async 'ct-ok'() { const m = U.m, a = m.v.a.trim(), n = m.v.n.trim(); m.erro = !/^\d{4,8}$/.test(n) ? B.diz({ erro: 'curta' }) : n !== m.v.r.trim() ? 'As duas senhas novas não são iguais.' : ''; if (m.erro) return desenha(); m.indo = true; desenha(); const r = await B.trocaSenha(a, n); m.indo = false; if (r.ok) { m.troca = false; toast('Senha trocada. Os outros aparelhos em que você estava logado saíram.', 4500); } else m.erro = B.diz(r); desenha(); },
    'ct-sai': async () => { U.m = null; memo.grava('avisos', null); poeLigado(false); S.foi = 0; try { const s = suporta() && (await (await navigator.serviceWorker.ready).pushManager.getSubscription()); if (s) await s.unsubscribe(); } catch (e) { /* a planilha já deixa de mandar */ } B.sairResp(); toast('Você saiu.'); vai('modo', true); }
  });
  /* quem entrou só por agora sai quando deixa a tela: no tablet da injetora o próximo não fica com a conta dele */
  const deixou = () => { if (B.resp && !B.resp.fica && !['responsavel', 'coleta', 'entrada'].includes(U.tela)) { poeLigado(false); B.sairResp(); } };
  let abriu = false; function acompanha() {
    deixou(); if (B.resp && B.ligado === true && gente().length && !gente().some(r => sid(r) === B.resp.id)) { poeLigado(false); B.sairResp(); } if (!abriu && B.pronto && B.ligado === true && B.script >= 5) { abriu = true; if (B.resp) presente(true); }
    if (B.ligado === true && U.tela === 'responsavel' && !U.m && pede()) { limpa(); vai('entrada', true); }
  }
  B.ouvir(acompanha); setInterval(() => { if (!document.hidden) { acompanha(); presente(); } }, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) presente(); });
  /* tocou no aviso: vai direto para os chamados */
  const abreChamados = () => { if (!B.pronto) return false; H.A.resp.ver = 'chamados'; U.m = null; AC['modo-resp'](); return true; };
  if (location.hash === '#responsavel') { history.replaceState(null, '', location.pathname + location.search); const f = () => { if (abreChamados()) f.foi = true; }; B.ouvir(() => { if (!f.foi) queueMicrotask(() => { if (!f.foi) f(); }); }); }
  addEventListener('hashchange', () => { if (location.hash !== '#responsavel') return; history.replaceState(null, '', location.pathname + location.search); abreChamados(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => { if (ev.data && ev.data.abre === 'responsavel' && !['producao', 'encerrar'].includes(U.tela)) abreChamados(); });
  /* o operador que chamou fica sabendo quem recebeu */
  B.aoAvisar((l, r) => { if (U.tela === 'producao' && r.nomes && r.nomes.length) toast(`${r.nomes.map(n => primeiro(n)).join(r.nomes.length > 2 ? ', ' : ' e ')} ${r.nomes.length > 1 ? 'receberam' : 'recebeu'} o aviso no celular.`, 5000); });

  /* ---------- no Admin: quem tem senha ---------- */
  const T = { l: null, em: 0, indo: false, erro: '' };
  async function busca(x) { if (T.indo) return { erro: 'indo' }; T.indo = true; const r = await B.adminAcessos(x || {}); T.indo = false; T.em = Date.now(); if (r.ok) { T.l = r.l; T.erro = ''; } else T.erro = B.diz(r); desenha(); return r; }
  const sorteia = () => { const l = crypto.getRandomValues(new Uint32Array(1))[0] % 9000 + 1000, s = String(l); return /^(\d)\1{3}$/.test(s) || '0123456789'.includes(s) || '9876543210'.includes(s) ? sorteia() : s; };
  const visto = v => { const d = Math.round((R.meiaNoite(B.agora()) - R.meiaNoite(v)) / R.DIA); return d < 1 ? `hoje, às ${hm(v)}` : d === 1 ? `ontem, às ${hm(v)}` : `em ${R.dma(v).slice(0, 5)}`; };
  function situacao(x) { if (!x) return ['sem senha', '']; if (!x.ap.length) return ['com senha, ainda não entrou', 'esp']; const u = x.ap.slice().sort((a, b) => b.v - a.v)[0], av = x.ap.some(a => a.avisa), t = x.ap.some(a => a.tem); return [`${esc(u.d || 'Aparelho')}, abriu ${visto(u.v)}${x.ap.length > 1 ? `, e mais ${plural(x.ap.length - 1, 'aparelho', 'aparelhos')}` : ''}`, av ? 'on' : t ? 'fora' : 'off']; }
  const SELO = { on: 'recebe aviso agora', fora: 'aviso ligado, fora do horário', off: 'sem aviso', esp: '' };
  function acessosLista() {
    if (B.script < 5) return `<p class="nota atencao">${ic('alerta')}<span>Falta colar o script novo (Codigo.txt) na planilha. Sem ele o Responsável continua abrindo sem senha.</span></p>`;
    if (!T.l || Date.now() - T.em > 5 * MIN) { if (!T.indo && Date.now() - T.em > 3000) { T.em = Date.now(); busca(); } if (!T.l) return T.erro ? `<p class="nota atencao">${ic('alerta')}<span>${esc(T.erro)}</span><button class="bt" data-ac="ac-busca">Tentar de novo</button></p>` : '<p class="vazio">Buscando na planilha…</p>'; }
    const g = gente(), fora = T.l.filter(x => !g.some(r => sid(r) === x.id)), ln = (id, n, tu, x, some) => { const [s, k] = situacao(x); return `<div class="ls-l ac-l">${tu ? letra(tu) : ''}<span class="ls-t"><b>${esc(n)}</b><small>${some ? 'não está mais na equipe' : s}</small></span>${SELO[k] ? `<em class="ac-s ${k}">${SELO[k]}</em>` : ''}<span class="ac-b">${some ? '' : `<button class="bt${x ? '' : ' primario'}" data-ac="ac-cria" data-id="${esc(id)}">${x ? 'Nova senha' : 'Criar senha'}</button>`}${x ? `<button class="bt" data-ac="ac-tira" data-id="${esc(id)}">Tirar</button>` : ''}</span></div>`; };
    return `${T.l.length ? '' : `<p class="nota">${ic('cadeado')}<span>Enquanto ninguém tem senha, o Responsável abre direto. Criou a primeira, só entra quem tem.</span></p>`}<div class="ls">${g.map(r => ln(sid(r), r.nome, r.turno_id, T.l.find(x => x.id === sid(r)))).join('') || '<p class="vazio">Nenhum encarregado na equipe. Marque em Pessoas, Equipe.</p>'}${fora.map(x => ln(x.id, x.n, 0, x, true)).join('')}</div>`;
  }
  /* a mensagem pronta para mandar: o endereço, o código do aparelho e a senha, na ordem em que a pessoa usa */
  const P = { site: null, indo: null }; function veSite(ja) {
    if (P.indo) return P.indo; if (P.site != null && !ja) return Promise.resolve();
    return (P.indo = B.doSite().then(u => { P.indo = null; P.site = u == null ? 'rede' : !u ? 'falta' : u === B.link() ? 'ok' : 'outro'; desenha(); }));
  }
  const mensagem = pin => `Terminal de Produção Vitalbor\n\n1. Abra no celular: ${P.site === 'ok' ? B.endereco() : B.convite()}\nSe for iPhone: toque em Compartilhar, Adicionar à Tela de Início, e abra pelo ícone.\n2. ${P.site === 'ok' ? 'Digite o código' : 'Se pedir, digite o código'}: ${B.codigo()}${pin ? `\n3. Toque em Iniciar, Responsável, escolha o seu nome e digite a senha: ${pin}` : ''}`;
  JAN['acesso-novo'] = m => janela(m.tem ? 'Nova senha' : 'Criar senha', `<div class="conf-quem">${m.turno ? letra(m.turno) : ''}<span><b>${esc(m.nome)}</b>${m.tem ? 'A senha de antes para de valer, e os aparelhos dele saem.' : 'Entra no Responsável com esta senha.'}</span></div><label class="cp"><span>Senha, de 4 a 8 números</span><input id="ac-pin" class="ac-pin" type="text" inputmode="numeric" autocomplete="off" maxlength="8" value="${esc(m.pin)}" data-in="ac-pin"></label>${erro(m)}<button class="bt primario grande" data-ac="ac-ok" ${m.indo ? 'disabled' : ''}>${m.indo ? 'Salvando…' : 'Salvar'}</button>`);
  JAN['acesso-pronto'] = m => janela('Pronto para mandar', `<p class="sub">A senha de <b>${esc(nomeCurto(m.nome))}</b> é <b class="ac-g">${esc(m.pin)}</b>. Ela não aparece de novo: se esquecer, crie outra.</p><pre class="ac-m">${esc(mensagem(m.pin))}</pre><div class="col"><button class="bt primario grande" data-ac="ac-zap">Mandar no WhatsApp</button><button class="bt grande" data-ac="ac-copia">${ic('copiar')}Copiar a mensagem</button><button class="bt grande" data-ac="fecha">Fechar</button></div>`);
  Object.assign(window.Terminal.ENT, { 'ac-pin': v => { if (U.m) U.m.pin = v; } }, Object.fromEntries(['a', 'n', 'r'].map(k => ['ct-' + k, v => { if (U.m && U.m.v) U.m.v[k] = v; }])));
  const manda = async (tx, zap) => { if (zap) return void window.open('https://wa.me/?text=' + encodeURIComponent(tx), '_blank', 'noopener'); try { await navigator.clipboard.writeText(tx); toast('Mensagem copiada.'); } catch (e) { toast('O navegador não deixou copiar.'); } };
  Object.assign(AC, {
    'ac-busca': () => { T.erro = ''; busca(); }, 'ac-cria': b => { const r = gente().find(x => sid(x) === b.dataset.id); if (!r) return; veSite(); abre('acesso-novo', { id: sid(r), nome: r.nome, turno: r.turno_id, tem: (T.l || []).some(x => x.id === sid(r)), pin: sorteia(), erro: '' }); },
    async 'ac-ok'() { const m = U.m; m.pin = m.pin.trim(); if (!/^\d{4,8}$/.test(m.pin)) { m.erro = B.diz({ erro: 'curta' }); return desenha(); } m.indo = true; m.erro = ''; desenha(); const r = await busca({ id: m.id, nome: m.nome, pin: m.pin }); m.indo = false; if (!r.ok) { m.erro = B.diz(r); return desenha(); } if (U.m === m) abre('acesso-pronto', { nome: m.nome, pin: m.pin }); },
    'ac-tira': b => { const x = (T.l || []).find(y => y.id === b.dataset.id); if (!x) return; pergunta(`Tirar a senha de ${nomeCurto(x.n)}?`, T.l.length === 1 ? 'É a última senha: sem nenhuma, o Responsável volta a abrir direto, para qualquer pessoa.' : 'Ele sai de todos os aparelhos e para de receber aviso.', 'Tirar', async () => { const r = await busca({ id: x.id }); toast(r.ok ? 'Senha tirada.' : B.diz(r)); }); },
    'ac-zap': () => manda(mensagem(U.m && U.m.pin), true), 'ac-copia': () => manda(mensagem(U.m && U.m.pin)), 'li-zap': () => manda(mensagem(), true), 'li-copia': () => manda(mensagem()), 'li-ve': async () => { P.site = null; desenha(); await veSite(true); if (P.site === 'falta' || P.site === 'outro') toast('Ainda não apareceu. O GitHub leva alguns minutos para publicar.', 5000); },
    /* o arquivo é feito aqui porque só este aparelho sabe o endereço da planilha */
    'li-baixa': () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([B.link() + '\n'], { type: 'text/plain' })); a.download = 'link.txt'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Baixei o link.txt. Suba no GitHub junto dos outros arquivos.', 5000); }
  });
  /* em Aparelhos: se o endereço já está no GitHub, é só mandar o link e o código */
  function blocoLink() {
    veSite(); const s = P.site, bts = `<button class="bt${s === 'ok' ? ' primario' : ''}" data-ac="li-zap">Mandar no WhatsApp</button><button class="bt" data-ac="li-copia">${ic('copiar')}Copiar a mensagem</button>`;
    return `<div class="bloco cfg li"><h2>Link automático</h2>${s == null ? '<p class="dica">Conferindo no GitHub…</p>' : s === 'ok' ? `<p class="av on">${ic('certo')}<span><b>Está ligado</b>Quem abrir o endereço digita só o código.</span></p><dl class="fatos"><div><dt>Endereço</dt><dd class="li-e">${esc(B.endereco().replace(/^https?:\/\//, ''))}</dd></div><div><dt>Código</dt><dd class="li-c">${esc(B.codigo())}</dd></div></dl><div class="sec-bt">${bts}</div>`
      : s === 'rede' ? `<p class="dica">Não consegui falar com o GitHub agora.</p><div class="sec-bt"><button class="bt" data-ac="li-ve">Tentar de novo</button></div>` : `<p class="av">${ic('alerta')}<span><b>${s === 'outro' ? 'O arquivo do GitHub é de outra planilha' : 'Falta um arquivo no GitHub'}</b>Baixe o link.txt e suba ${s === 'outro' ? 'no lugar do que está lá' : 'junto dos outros'}. É uma vez só: depois disso a pessoa digita só o código.</span></p><div class="sec-bt"><button class="bt primario" data-ac="li-baixa">${ic('baixar')}Baixar o link.txt</button><button class="bt" data-ac="li-ve">Já subi, conferir</button></div>`}</div>`;
  }
  const SUB = 'Cada um entra com o nome e a senha dele, e recebe os chamados no celular';
  SEC.acessos = () => `${tit('Senhas', SUB)}<div class="bloco">${acessosLista()}</div>`;
  if (K.telasPc) K.telasPc.acessos = () => `${tit('Senhas dos responsáveis', SUB)}${K.dash ? K.dash.pn('Quem pode entrar', 'A senha fica embaralhada na planilha: nem o Admin consegue ler', '', acessosLista()) : `<div class="bloco">${acessosLista()}</div>`}`;
  K.conta = { saiu: deixou, avisado: () => B.resp && S.ligado && estado() === 'ligado', noSafari, PASSOS, blocoLink, estado, presente, S, chip: () => { if (!B.resp) return ''; const r = gente().find(x => sid(x) === B.resp.id); return `<button class="en-eu" data-ac="minha-conta" aria-label="Sua conta, ${esc(B.resp.nome)}">${r ? letra(r.turno_id) : ''}<span>${esc(primeiro(B.resp.nome))}</span>${ic(estado() === 'ligado' ? 'sino' : 'semSino')}</button>`; } };
})();
