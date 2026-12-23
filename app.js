/* ===================== regras.js ===================== */
/* Regras da produção numa injetora.
   Uma injetora pode ter mais de uma produção aberta (uma por pessoa), mas só UMA rodando de cada vez.
   Quem sai para o almoço fecha a própria contagem; o que a outra pessoa produzir nunca entra na dele.
   Tudo aqui é conta pura: roda igual no navegador e nos testes. */
(function (raiz) {
  'use strict';
  const MIN = 60000, HORA = 3600000, DIA = 86400000;
  const TABELAS = ['producoes_ativas', 'apontamentos_hora', 'historico_caixas', 'historico_turnos', 'pausas_jantar', 'manutencoes_maquina', 'manutencoes_maquina_notas', 'chamados', 'parametros'];
  /* ---------- turnos ----------
     Minutos contados a partir da meia-noite do dia em que o turno entra; o que passa da meia-noite fica acima de 1440.
     Pausa com 'fica' é a do café: a pessoa continua na injetora e o tempo sai da meta sozinho. Sem 'fica' é a refeição: a pessoa passa ou para a máquina.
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
  const vazio = maquina => ({ maquina, formato: FORMATO, situacao_manual: null, feitos: {}, antes: {}, resto: {}, ult_caixa: 0, producoes_ativas: [], apontamentos_hora: [], historico_caixas: [], historico_turnos: [], pausas_jantar: [], manutencoes_maquina: [], manutencoes_maquina_notas: [], chamados: [], parametros: [], pesos: [], livro: [] });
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
  /* tempo de produção: fora café e manutenção. Com 'maquina', só tira o café: é a hora que a injetora esteve com a pessoa */
  const tempoUtil = (e, s, a, b, modo) => semIntervalos(a, b, modo === 'maquina' ? cafes(s.turno_id, a, b) : cafes(s.turno_id, a, b).concat(consertos(e, b)));
  const somaTrechos = (e, s, ate, modo) => s.trechos.reduce((n, x) => n + tempoUtil(e, s, x.i, x.f == null ? ate : x.f, modo), 0);
  /* o cronômetro da tela: só para na pausa e na manutenção */
  const cronometro = (e, s, ate) => s.trechos.reduce((n, x) => n + semIntervalos(x.i, x.f == null ? ate : x.f, consertos(e, x.f == null ? ate : x.f)), 0);
  /* quanto a injetora ficou em manutenção enquanto esteve com esta pessoa. Manutenção na vez do colega fica com o colega */
  const tempoConserto = (e, s, ate) => s.trechos.reduce((n, x) => { const f = x.f == null ? ate : x.f; return n + Math.max(0, f - x.i) - semIntervalos(x.i, f, consertos(e, f)); }, 0);
  /* de quando vale a próxima contagem desta pessoa: o último apontamento, ou a hora em que ela pegou a máquina */
  function contaDesde(e, s) {
    const k = s.trechos[s.trechos.length - 1], meus = e.apontamentos_hora.filter(a => a.sessao_id === s.id);
    return Math.max(k.i, meus.length ? ms(meus[meus.length - 1].registrado_em) : 0);
  }

  /* hora a hora como a pessoa enxerga: uma casa por hora. O que entrou ao fechar uma caixa no meio da hora soma na casa daquela hora, sem criar
     outra e sem adiar o aviso. Caixa fechada no último quarto da hora fecha a casa, porque ali já vale como o apontamento. */
  function casas(e, id, trechos, min) {
    const feitas = []; let c = null, k = -1, base = trechos.length ? trechos[0].i : 0; const fecha = () => { if (c) { feitas.push(c); base = ms(c.registrado_em); } c = null; };
    for (const a of e.apontamentos_hora) if (a.sessao_id === id) {
      const t = ms(a.registrado_em), n = trechos.findIndex(x => t <= (x.f == null ? Infinity : x.f)); if (n > k && n >= 0) { fecha(); k = n; base = Math.max(base, trechos[n].i); }
      if (!c) c = { desde_em: a.desde_em, injetadas: 0, refugo: 0, qtd_pecas: 0, duracao_ms: 0, meta_hora: a.meta_hora, motivos: [], caixas: 0 };
      c.registrado_em = a.registrado_em; c.injetadas += a.injetadas; c.refugo += a.refugo; c.qtd_pecas += a.qtd_pecas; c.duracao_ms += a.duracao_ms; if (a.motivo) c.motivos.push(a.motivo); if (a.tipo === 'caixa') c.caixas++;
      if (a.tipo !== 'caixa' || semIntervalos(base, t, consertos(e, t)) >= min * MIN * 0.75) fecha();
    }
    const u = trechos[trechos.length - 1]; if (u && k < trechos.length - 1) { fecha(); base = Math.max(base, u.i); } return { feitas, aberta: c, base };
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
    const l = e.apontamentos_hora.filter(a => a.op === op).map(a => [ms(a.registrado_em), 0, a]).concat(e.historico_caixas.filter(c => c.op === op).map(c => [ms(c.fechado_em), 1, c])).sort((x, y) => x[0] - y[0] || x[1] - y[1]), r = (e.resto && e.resto[op]) || { inj: 0, ref: 0 }; let inj = r.inj, ref = r.ref, minhas = 0;
    for (const [, caixa, x] of l) { inj = Math.max(0, inj + (caixa ? -x.injetadas : x.injetadas)); ref = Math.max(0, ref + (caixa ? -x.refugo : x.refugo)); minhas = caixa ? 0 : minhas + (x.sessao_id === sid ? x.injetadas : 0); }
    return { inj, ref, minhas };
  }
  const proximaCaixa = e => String(Math.max(e.ult_caixa || 0, 0, ...e.historico_caixas.map(c => parseInt(c.caixa_num, 10) || 0)) + 1).padStart(3, '0');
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
    if (!(pesoEm(e, s, t, base) > 0)) return null; const k = s.trechos[s.trechos.length - 1], meus = e.apontamentos_hora.filter(a => a.sessao_id === s.id && ms(a.registrado_em) > k.i);
    return Math.max(0, arred(kgTrecho(s) - meus.reduce((n, a) => n + a.qtd_pecas * pesoMedio(e, s, ms(a.desde_em), ms(a.registrado_em), base), 0) - inj * s.cavidades * pesoMedio(e, s, contaDesde(e, s), t, base), 1));
  }
  /* no fim do turno a balança diz quanto a máquina gastou desde a última pesagem, somando todos que passaram por ela. Até 3% de diferença é folga da pesagem e nada muda; até 20%, o gasto real passa a valer dali para a frente.
     Mais que isso pode ser peso digitado errado ou borracha que ninguém lançou: só vale se a pesagem seguinte disser a mesma coisa. */
  function aprende(e, s, t, sobra, base) {
    const l = desdeAPesagem(e); if (!l.length) return; const meus = e.apontamentos_hora.filter(a => ms(a.registrado_em) > l[0].t), inj = meus.reduce((n, a) => n + a.injetadas, 0), pecas = meus.reduce((n, a) => n + a.qtd_pecas, 0), real = l.reduce((n, x) => n + x.kg, 0) - sobra;
    if (inj < 15 || pecas <= 0 || !(real >= 2) || meus.some(a => a.peca !== s.peca || a.material !== s.material)) return;
    const conta = meus.reduce((n, a) => n + a.qtd_pecas * (pesoMedio(e, s, ms(a.desde_em), ms(a.registrado_em), base) || 0), 0), f = conta > 0 ? real / conta : 0, kg = arred(!f ? real / pecas : pesoEm(e, s, t, base) * (Math.abs(f - 1) <= 0.03 ? 1 : f), 6), ult = doProduto(e, s).pop();
    const vale = !f || Math.abs(f - 1) <= 0.2 || !!(ult && !ult.vale && Math.abs(kg / ult.kg - 1) <= 0.08);
    e.pesos.push({ t, peca: s.peca, material: s.material, kg, por: 'balanca', vale, operador: s.operador, turno: s.turno, inj, real: arred(real, 2), conta: arred(conta, 2) });
  }
  /* borracha que deve ter na máquina agora: do que entrou nesta passagem sai o gasto das peças apontadas.
     Depois do último apontamento a conta segue no ritmo da pessoa; o próximo apontamento ou a próxima pesagem corrige. */
  function borrachaAgora(e, s, t, kgPeca) {
    const k = s.trechos[s.trechos.length - 1], daqui = s.borracha.filter(b => b.t >= k.i && b.tipo !== 'sobrou'), entrou = kgTrecho(s);
    if (s.situacao !== 'rodando' || !(pesoEm(e, s, t, kgPeca) > 0)) return { entrou, kg: null };
    const meus = e.apontamentos_hora.filter(a => a.sessao_id === s.id && ms(a.registrado_em) > k.i), tt = totais(e, s.id), ult = contaDesde(e, s), ritmo = tt.injetadas > 0 && tt.duracao > 0 ? tt.injetadas / tt.duracao : (s.meta_hora || 0) / HORA;
    const resta = ate => {
      let n = 0; for (const b of daqui) if (b.t <= ate) n += b.kg;
      for (const a of meus) { const i = ms(a.desde_em), f = ms(a.registrado_em); if (ate > i || ate >= f) n -= a.qtd_pecas * (ate >= f ? pesoMedio(e, s, i, f, kgPeca) : pesoMedio(e, s, i, ate, kgPeca) * (ate - i) / (f - i)); }
      return ate > ult ? n - ritmo * tempoUtil(e, s, ult, ate) * s.cavidades * pesoMedio(e, s, ult, ate, kgPeca) : n;
    };
    const cheia = daqui[daqui.length - 1], kg = Math.max(0, resta(t)), porInj = pesoEm(e, s, t, kgPeca) * s.cavidades;
    return { entrou, kg, topo: Math.max(kg, cheia ? Math.max(cheia.kg, resta(cheia.t)) : 0, 0.1), injetadas: Math.floor(kg / porInj + 1e-6), acaba: ritmo > 0 ? t + kg / porInj / ritmo : null, porInj, feitas: meus.reduce((n, a) => n + a.injetadas, 0), depois: t > ult ? ritmo * tempoUtil(e, s, ult, t) : 0, ult };
  }
  /* o que foi pesado por último nesta injetora, por quem parou ou encerrou */
  function sobraNaMaquina(e) {
    const l = e.producoes_ativas.flatMap(p => p.borracha).concat(e.historico_turnos.map(h => ({ t: ms(h.finalizado_em), tipo: 'sobrou', kg: h.peso_sobra_mp }))).filter(b => b.tipo === 'sobrou').sort((a, b) => a.t - b.t); return l.length ? l[l.length - 1].kg : null;
  }

  /* ---------- o que pode ser feito ---------- */
  const nega = (codigo, erro) => ({ codigo, erro });
  function aponta(e, s, t, v, tipo) {
    const desde = contaDesde(e, s), inj = inteiro(v.injetadas), ref = inteiro(v.refugo);
    const a = { id: v.apontamento_id || v.id, sessao_id: s.id, tipo, op: s.op, peca: s.peca, turno: s.turno, operador: s.operador, maquina: s.maquina, material: s.material, cavidades: s.cavidades, qtd_pecas: inj * s.cavidades, injetadas: inj, refugo: ref, meta_hora: s.meta_hora, motivo: v.motivo || '', duracao_ms: Math.max(0, tempoUtil(e, s, desde, t)), desde_em: iso(desde), registrado_em: iso(t), dia: diaDe(s) };
    e.apontamentos_hora.push(a); return a;
  }
  function conta(s, v) {
    const inj = Number(v.injetadas), ref = Number(v.refugo);
    if (!Number.isInteger(inj) || inj < 0) return nega('conta', 'Informe o número de injetadas.');
    if (!Number.isInteger(ref) || ref < 0) return nega('conta', 'Informe o refugo.');
    if (ref > inj * s.cavidades) return nega('conta', `Refugo maior que a produção: ${inj} injetadas dão ${inj * s.cavidades} peças.`);
    return null;
  }
  const FN = {
    iniciar_producao(e, v, t) {
      const r = rodando(e);
      if (r) return nega('ocupada', `${e.maquina} está com ${r.operador} (${r.turno}). Precisa pausar ou encerrar antes.`);
      if (e.producoes_ativas.some(s => s.operador_id === v.operador_id)) return nega('aberta', `${v.operador} já tem uma produção aberta na ${e.maquina}.`);
      if (!(v.cavidades > 0)) return nega('dados', 'Nº de cavidades inválido.');
      if (!(v.kg >= 0)) return nega('dados', 'Informe quantos quilos de borracha estão na máquina.');
      e.producoes_ativas.push({
        id: v.id, op_id: v.op_id, op: v.op, peca: v.peca, material: v.material, cavidades: v.cavidades, meta_hora: v.meta_hora || 0, operador_id: v.operador_id, operador: v.operador, turno_id: v.turno_id, turno: v.turno, dia: diaDoTurno(v.turno_id, t),
        maquina: e.maquina, lote_mp: v.lote_mp, lote_arame: v.lote_arame, inicio_em: iso(t), situacao: 'rodando', pausada_em: null, trechos: [{ i: t, f: null }], borracha: [{ t, tipo: 'recebeu', kg: arred(v.kg, 2), de: v.recebeu_de || null }]
      });
      if (v.pesou !== false) e.livro.push({ t, tipo: 'pesou', kg: arred(v.kg, 2) });
    },
    apontar(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      if (s.situacao !== 'rodando') return nega('pausada', 'Esta produção está pausada. Retome antes de apontar.');
      const erro = conta(s, v); if (erro) return erro;
      aponta(e, s, t, v, 'hora');
    },
    pausar_producao(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      if (s.situacao !== 'rodando') return nega('pausada', 'Esta produção já está pausada.');
      const erro = conta(s, v); if (erro) return erro;
      const dentro = tetoBorracha(e, s);
      if (!(v.kg_sobra >= 0)) return nega('borracha', 'Informe quantos quilos de borracha sobraram.');
      if (v.kg_sobra > dentro + 0.05) return nega('borracha', `Sobrou mais do que entrou: você recebeu e colocou ${fmtKg(dentro)}. Confira o peso, ou registre a borracha que colocou.`);
      t = corta(e, s, t, v.fim_em);
      if (t - contaDesde(e, s) >= MIN || v.injetadas > 0 || v.refugo > 0) aponta(e, s, t, v, 'pausa');
      if (v.pesou !== false) { if (v.kg_peca !== undefined) aprende(e, s, t, v.kg_sobra, v.kg_peca); e.livro.push({ t, tipo: 'pesou', kg: arred(v.kg_sobra, 2) }); }
      s.trechos[s.trechos.length - 1].f = t; s.situacao = 'pausada'; s.pausada_em = iso(t);
      s.borracha.push({ t, tipo: 'sobrou', kg: arred(v.kg_sobra, 2) });
      e.pausas_jantar.push({ id: v.pausa_id, sessao_id: s.id, maquina: e.maquina, operador: s.operador, turno: s.turno, iniciado_em: iso(t), finalizado_em: null });
    },
    retomar_producao(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      if (s.situacao === 'rodando') return nega('rodando', 'Esta produção já está rodando.');
      const r = rodando(e); if (r) return nega('ocupada', `${e.maquina} está com ${r.operador} (${r.turno}). Precisa pausar ou encerrar antes.`);
      if (!(v.kg >= 0)) return nega('borracha', 'Informe quantos quilos de borracha estão na máquina.');
      s.situacao = 'rodando'; s.pausada_em = null; s.trechos.push({ i: t, f: null }); s.borracha.push({ t, tipo: 'recebeu', kg: arred(v.kg, 2), de: v.recebeu_de || null }); if (v.pesou !== false) e.livro.push({ t, tipo: 'pesou', kg: arred(v.kg, 2) });
      if (v.lote_mp) s.lote_mp = v.lote_mp; if (v.lote_arame) s.lote_arame = v.lote_arame;
      const p = e.pausas_jantar.filter(x => x.sessao_id === s.id && !x.finalizado_em).pop(); if (p) p.finalizado_em = iso(t);
    },
    colocar_borracha(e, v, t) {
      const s = sessao(e, v.sessao); if (!s || s.situacao !== 'rodando') return nega('pausada', 'Só quem está produzindo registra borracha.');
      if (!(v.kg > 0)) return nega('borracha', 'Informe quantos quilos colocou.');
      s.borracha.push({ t, tipo: 'colocou', kg: arred(v.kg, 2) }); e.livro.push({ t, tipo: 'colocou', kg: arred(v.kg, 2) }); if (v.lote_mp) s.lote_mp = v.lote_mp;
    },
    fechar_caixa(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      if (s.situacao !== 'rodando') return nega('pausada', 'Esta produção está pausada. Retome antes de fechar a caixa.');
      const inj = inteiro(v.injetadas), ref = inteiro(v.refugo); if (!(inj > 0)) return nega('conta', 'Informe as injetadas da caixa.');
      if (ref < 0 || ref > inj * s.cavidades) return nega('conta', 'Refugo maior que a produção da caixa.');
      if (v.lote_mp) s.lote_mp = v.lote_mp; if (v.lote_arame) s.lote_arame = v.lote_arame;
      /* se a caixa tem menos do que foi apontado, a diferença fica para a próxima; 'tirar' é quando a pessoa confirma que apontou a mais, e só vale para o que ela mesma apontou */
      const ab = caixaAberta(e, s.op, s.id), sobra = Math.max(0, ab.inj - inj), novas = v.tirar && sobra <= ab.minhas ? -sobra : Math.max(0, inj - ab.inj), refs = Math.max(0, ref - ab.ref);
      if (novas || refs || t - contaDesde(e, s) >= MIN) aponta(e, s, t, { id: v.apontamento_id, injetadas: novas, refugo: refs, motivo: v.motivo }, 'caixa');
      const num = v.caixa_num || proximaCaixa(e);
      e.historico_caixas.push({ id: v.id, sessao_id: s.id, op: s.op, maquina: s.maquina, operador: s.operador, peca: s.peca, material: s.material, cavidades: s.cavidades, refugo: ref, qtd_pecas: inj * s.cavidades, injetadas: inj, meta_hora: s.meta_hora, duracao_ms: 0, caixa_num: num, turno: s.turno, lote_mp: s.lote_mp, lote_arame: s.lote_arame, fechado_em: iso(t), dia: diaDe(s), novas });
    },
    ajustar_producao(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      if (v.cavidades != null) { if (!(v.cavidades > 0)) return nega('dados', 'Nº de cavidades inválido.'); s.cavidades = v.cavidades; }
      if (v.kg_injetada != null) {
        const antes = pesoEm(e, s, t, v.kg_peca), novo = v.kg_injetada / s.cavidades; if (!(novo > 0)) return nega('peso', 'Informe o peso da injetada.');
        if (antes > 0 && (novo < antes * 0.4 || novo > antes * 2.5)) return nega('peso', `Longe demais do peso de antes, ${Math.round(antes * s.cavidades * 1000)} g. Pese uma injetada completa, com a rebarba.`);
        e.pesos.push({ t, peca: s.peca, material: s.material, kg: arred(novo, 6), por: 'ajuste', vale: true, operador: s.operador, turno: s.turno, antes });
      }
      if (v.lote_mp) s.lote_mp = v.lote_mp; if (v.lote_arame) s.lote_arame = v.lote_arame;
    },
    encerrar_producao(e, v, t) {
      const s = sessao(e, v.sessao); if (!s) return nega('sumiu', 'Esta produção já foi encerrada em outra tela.');
      const viva = s.situacao === 'rodando', ja = totais(e, s.id), h = v.fechamento;
      if (!(h.injetadas >= 0) || !(h.refugo >= 0) || !(h.cavidades > 0)) return nega('conta', 'Confira injetadas, refugo e cavidades.');
      if (viva) t = corta(e, s, t, v.fim_em);
      /* o último apontamento leva a diferença: a soma dos apontamentos fica sempre igual à linha da planilha */
      const dif = { apontamento_id: v.apontamento_id, injetadas: h.injetadas - ja.injetadas, refugo: h.refugo - ja.refugo, motivo: h.motivo_refugo_detalhe || '' };
      if (viva || dif.injetadas || dif.refugo) { const a = aponta(e, s, viva ? t : ms(s.pausada_em), dif, 'fim'); a.qtd_pecas = h.qtd_pecas - ja.pecas; }
      if (viva && v.pesou !== false) { if (v.kg_peca !== undefined) aprende(e, s, t, h.peso_sobra_mp, v.kg_peca); e.livro.push({ t, tipo: 'pesou', kg: arred(h.peso_sobra_mp, 2) }); }
      if (viva) { s.trechos[s.trechos.length - 1].f = t; s.borracha.push({ t, tipo: 'sobrou', kg: arred(h.peso_sobra_mp, 2) }); }
      const pausa = e.pausas_jantar.filter(x => x.sessao_id === s.id && !x.finalizado_em).pop(); if (pausa) pausa.finalizado_em = iso(t);
      const fim = viva ? t : ms(s.pausada_em), consertosMeus = e.manutencoes_maquina.filter(m => s.trechos.some(x => ms(m.iniciado_em) < x.f && (m.finalizado_em ? ms(m.finalizado_em) : fim) > x.i));
      e.historico_turnos.push(Object.assign({}, h, {
        id: s.id, op: s.op, peca: s.peca, turno_id: s.turno_id, turno: s.turno, dia: diaDe(s), turno_planilha: (turnoPorId(s.turno_id) || {}).planilha, operador: s.operador, maquina: s.maquina, lote_mp: s.lote_mp, lote_arame: s.lote_arame, meta_hora: s.meta_hora, total_produzido: Math.max(0, h.qtd_pecas - h.refugo),
        caixas_fechadas: ja.caixas, duracao_ms: somaTrechos(e, s, fim), maquina_ms: somaTrechos(e, s, fim, 'maquina'), manutencao_ms: tempoConserto(e, s, fim), inicio_em: s.inicio_em, finalizado_em: iso(fim), trechos: s.trechos.map(x => [x.i, x.f]),
        parada_inicio: consertosMeus.length ? consertosMeus[0].iniciado_em : null, parada_fim: consertosMeus.length ? consertosMeus[consertosMeus.length - 1].finalizado_em : null
      }));
      e.producoes_ativas = e.producoes_ativas.filter(x => x.id !== s.id);
    }
  };
  /* linhas simples: chamados, caixas, manutenção e observações entram e mudam direto, sem disputar a máquina */
  function linha(e, o) {
    if (o.k === 'nada') return null;
    if (o.k === 'set') { Object.assign(e, o.v); return null; }
    const tab = e[o.tb]; if (!Array.isArray(tab)) return nega('tabela', 'Tabela desconhecida: ' + o.tb);
    if (o.k === 'ins') { if (!tab.some(x => x.id === o.v.id)) tab.push(Object.assign({}, o.v)); return null; }
    const i = tab.findIndex(x => x.id === o.lid);
    if (o.k === 'upd') { if (i < 0) return nega('sumiu', 'Este registro não existe mais.'); tab[i] = Object.assign({}, tab[i], o.v); return null; }
    if (o.k === 'del') { if (i >= 0) tab.splice(i, 1); return null; }
    return nega('comando', 'Comando desconhecido.');
  }
  /* aplica um comando no estado. Repetir o mesmo comando não faz nada: por isso reenviar depois de uma queda de rede é seguro */
  const jaFez = (e, id) => { for (const d in e.feitos) if ((' ' + e.feitos[d] + ' ').includes(' ' + id + ' ')) return true; return false; };
  const marcaFeito = (e, o) => { const d = Math.floor((o.t || 0) / DIA); e.feitos[d] = e.feitos[d] ? e.feitos[d] + ' ' + o.id : String(o.id); };
  function aplicar(e, o) {
    if (jaFez(e, o.id)) return { ok: true, repetido: true };
    const r = o.k === 'rpc' ? (FN[o.fn] ? FN[o.fn](e, o.v, o.t) : nega('comando', 'Comando desconhecido: ' + o.fn)) : linha(e, o);
    if (r && r.erro) return { ok: false, erro: r.erro, codigo: r.codigo };
    marcaFeito(e, o); return { ok: true };
  }
  /* o estado de cada injetora viaja inteiro a cada gravação, então não pode crescer para sempre. Fica o dia de hoje (das 06h em diante) e tudo desde que
     começou quem ainda está com o turno aberto. O resto já está nas abas da planilha; aqui só sobra o resumo que as contas usam. */
  function enxuga(e, t) {
    const abertas = e.producoes_ativas.map(s => s.trechos[0].i), corte = Math.min(comecoDoDia(t), ...abertas), velho = v => v != null && ms(v) < corte;
    const saiA = e.apontamentos_hora.filter(a => velho(a.registrado_em)), saiC = e.historico_caixas.filter(c => velho(c.fechado_em));
    if (saiA.length || saiC.length) {
      const so = { apontamentos_hora: saiA, historico_caixas: saiC, resto: e.resto }, resto = {}, ops = new Set(Object.keys(e.resto).concat(saiA.map(a => a.op), saiC.map(c => c.op)));
      for (const op of ops) { const x = caixaAberta(so, op); if (x.inj || x.ref) resto[op] = { inj: x.inj, ref: x.ref }; }
      e.antes = feitasPorOrdem({ antes: e.antes, apontamentos_hora: saiA }); e.resto = resto; e.ult_caixa = parseInt(proximaCaixa(e), 10) - 1;
      e.apontamentos_hora = e.apontamentos_hora.filter(a => !velho(a.registrado_em)); e.historico_caixas = e.historico_caixas.filter(c => !velho(c.fechado_em));
    }
    /* o último turno encerrado fica sempre: é dele que saem a sobra de borracha e os lotes para quem começa depois */
    const ult = e.historico_turnos.reduce((u, h) => (!u || ms(h.finalizado_em) >= ms(u.finalizado_em) ? h : u), null); e.historico_turnos = e.historico_turnos.filter(h => h === ult || !velho(h.finalizado_em));
    e.pausas_jantar = e.pausas_jantar.filter(p => !velho(p.finalizado_em)); e.manutencoes_maquina = e.manutencoes_maquina.filter(m => !velho(m.finalizado_em));
    e.manutencoes_maquina_notas = e.manutencoes_maquina_notas.filter(n => e.manutencoes_maquina.some(m => m.id === n.manutencao_id)); e.chamados = e.chamados.filter(c => c.status === 'pendente' || !(ms(c.resolvido_em) < t - 8 * DIA));
    /* das coletas de parâmetros ficam as de hoje e a última de cada ferramenta, que serve de comparação na próxima */
    const ja = new Set(); e.parametros = (e.parametros || []).slice().sort((a, b) => ms(b.coletado_em) - ms(a.coletado_em)).filter(p => { const k = p.ferramenta + '|' + p.material, nova = !ja.has(k); ja.add(k); return nova || !velho(p.coletado_em); }).slice(0, 40).reverse();
    const u = e.livro.map(x => x.tipo).lastIndexOf('pesou'); e.livro = e.livro.filter((x, i) => i >= u || x.t >= corte);
    /* dos pesos ficam os novos e, de cada peça, o último que valeu e o último que a balança disse */
    const fica = new Set(); e.pesos.forEach((p, i) => { if (p.t >= corte) fica.add(i); }); const vistos = {}; for (let i = e.pesos.length - 1; i >= 0; i--) { const p = e.pesos[i], k = p.peca + '|' + p.material, v = (vistos[k] = vistos[k] || {}); if (!v.ult) { v.ult = 1; fica.add(i); } if (p.vale && !v.vale) { v.vale = 1; fica.add(i); } } e.pesos = e.pesos.filter((_, i) => fica.has(i));
    for (const d in e.feitos) if (Number(d) < Math.floor(t / DIA) - 10) delete e.feitos[d];
    return e;
  }
  /* manutenção e "parada" marcadas à mão valem mais; sem ninguém rodando e com alguém no almoço, a máquina está em pausa */
  const situacao = e => e.situacao_manual || (!rodando(e) && pausadas(e).length ? 'pausa_jantar' : null);

  /* ---------- linha da planilha "Controle de produção" ---------- */
  const COLUNAS = ['Carimbo de data/hora', 'Data', 'CÓDIGO DO PRODUTO', 'Material', 'Quantidade de Peças', 'Refugo', 'Operador', 'Motivo Refugo', 'Nº de Injetadas', 'Ordem de Produção', 'Nº de cavidades', 'Turno', 'Maquina', 'Nº do lote M.P', 'Peso da Matéria Prima utilizada', 'Peso da Sobra de Matéria Prima', 'OCORREU TROCA DE FERRAMENTA?', 'Houve Parada de Máquina?', 'Início Parada', 'Máquina voltou', 'Motivo parada', 'Você fez Hora Extra?', 'Refugo Arame', 'Nº do lote Arame', 'Liberação 1 - Início de Turno', 'Liberação 2 - Fim de Turno', 'Horas na máquina', 'Tempo em manutenção', 'ID do apontamento', 'Desempenho', '% de refugo'];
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
    return [`${dma(fim)} ${hm(fim)}:${p2(new Date(fim).getSeconds())}`, dma(h.dia || diaProducao(fim)), h.peca, h.material, h.qtd_pecas, h.refugo, h.operador, h.refugo > 0 ? (h.motivo_refugo_detalhe || h.motivo_refugo) : 'Sem Refugo', h.injetadas, h.op, h.cavidades, h.turno_planilha || (t ? t.planilha : h.turno), h.maquina, h.lote_mp, num(arred((h.peso_mp || 0) + (h.peso_sobra_mp || 0), 2)), num(h.peso_sobra_mp), h.motivo_parada === 'Troca de molde' ? 'Sim' : 'Não',
      parou || h.parada_inicio ? 'Sim' : 'Não', h.parada_inicio ? hm(ms(h.parada_inicio)) : '', h.parada_fim ? hm(ms(h.parada_fim)) : '', parou ? (h.parada_detalhe || h.motivo_parada) : (h.parada_inicio ? 'Manutenção' : ''), h.hora_extra === 'sim' ? (h.hora_extra_detalhe || 'Sim') : 'Não', h.refugo_arame || 0, h.lote_arame, LIBERACAO[h.liberacao1] || '', LIBERACAO[h.liberacao2] || '', horas(h.maquina_ms == null ? h.duracao_ms : h.maquina_ms), horas(h.manutencao_ms || 0), h.id, desempenho(h) == null ? '' : Math.round(desempenho(h) * 100) + '%', refugoDe(h) == null ? '' : num(arred(refugoDe(h) * 100, 1)) + '%'];
  }

  const R = { MIN, HORA, DIA, FORMATO, TABELAS, LETRAS, ORIGINAIS, TURNOS, turnoPorId, poeTurnos, arrumaTurno, confereTurno, monta, trabalho, naMaquina, relogio, hNoMeio, diaDe, diaDoH, virada, comecoDoDia, vazio, aplicar, rodando, pausadas, sessao, situacao, tempoUtil, somaTrechos, cronometro, tempoConserto, contaDesde, totais, kgTrecho, kgUsado, borrachaAgora, doProduto, pesosDe, pesoEm, caixaAberta, proximaCaixa, feitasPorOrdem, enxuga, jaFez, casas, relogioHora, tetoBorracha, sobraPelaConta, sobraNaMaquina, fimDoTurno, corta, diaDoTurno, diaDaMaquina, foraDoHorario, semIntervalos, consertos, COLUNAS, linhaPlanilha, desempenho, refugoDe, iso, ms, arred, meiaNoite, diaProducao, hm, dma, horas, fmtKg, nomes: Object.keys(FN) };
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
  const P = { CAMPOS, FOTO, LIBERADO, PLACAS, SEM_DEFEITO, periodo, molde, duvida, nBr };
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
  const ESQUEMA = 2;

  /* ---------- datas e horas do jeito que a planilha guarda: dias desde 30/12/1899, na hora do relógio daqui ---------- */
  const serie = t => { if (t == null) return ''; const d = new Date(R.ms(t)); return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) / DIA) + 25569; };
  const soDia = t => (t == null ? '' : Math.floor(serie(t))), soHora = t => (t == null ? '' : serie(t) - Math.floor(serie(t))), dura = m => (m == null ? '' : m / DIA);
  const diaNum = t => { const d = new Date(t); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  /* número de ordem, lote e matrícula entram como número quando são só algarismos, para casar com as contas que já existem na planilha */
  const num = v => (/^[1-9]\d{0,14}$/.test(String(v)) ? Number(v) : v == null ? '' : String(v)), pct = a => { const m = (a.meta_hora || 0) * a.duracao_ms / R.HORA; return m > 0 ? a.injetadas / m : ''; };

  /* tipo de cada coluna: t texto, x texto que nunca vira número, n número, k quilos, d dia, h hora, dh dia e hora, du duração, p porcentagem */
  const FORMATO = { t: '', x: '@', n: '#,##0', k: '0.0#', d: 'dd/mm/yyyy', h: 'hh:mm', dh: 'dd/mm/yyyy hh:mm:ss', du: '[h]:mm', p: '0%', p1: '0.0%' };
  /* cor de fundo pelo número: a primeira faixa em que ele cabe. As mesmas faixas das telas */
  const VERDE = '#BFEBD2', AMARELO = '#FFE7A3', VERMELHO = '#FFC4C7';
  const ID = ['ID', 'x', 90];

  const ABAS = {
    controle: {
      nome: 'Controle de produção', chave: 'ID do apontamento', col: R.COLUNAS.map((c, i) => [c, { 0: 'dh', 1: 'd', 4: 'n', 5: 'n', 8: 'n', 10: 'n', 14: 'k', 15: 'k', 18: 'h', 19: 'h', 22: 'n', 26: 'du', 27: 'du', 28: 'x', 29: 'p', 30: 'p1' }[i] || 't', { 0: 150, 2: 150, 6: 160, 7: 150, 11: 210, 12: 150, 20: 170, 21: 130, 24: 210, 25: 210 }[i] || 110]),
      linha: h => { const l = R.linhaPlanilha(h), f = R.ms(h.finalizado_em); l[0] = serie(f); l[1] = soDia(h.dia || R.diaProducao(f)); l[9] = num(h.op); l[13] = num(h.lote_mp); l[14] = R.arred((h.peso_mp || 0) + (h.peso_sobra_mp || 0), 2); l[15] = h.peso_sobra_mp == null ? '' : h.peso_sobra_mp; l[18] = h.parada_inicio ? soHora(h.parada_inicio) : ''; l[19] = h.parada_fim ? soHora(h.parada_fim) : ''; l[23] = num(h.lote_arame); l[26] = dura(h.maquina_ms == null ? h.duracao_ms : h.maquina_ms); l[27] = dura(h.manutencao_ms || 0); const d = R.desempenho(h), r = R.refugoDe(h); l[29] = d == null ? '' : R.arred(d, 4); l[30] = r == null ? '' : R.arred(r, 4); return l; },
      cores: { Desempenho: [[0.945, VERDE], [0.695, AMARELO], [0, VERMELHO]], '% de refugo': [[0.05, VERMELHO], [0.02, AMARELO], [0, VERDE]] }
    },
    hora: {
      nome: 'Hora a hora', chave: 'ID', col: [['Data', 'd', 90], ['Hora', 'h', 60], ['Injetora', 't', 160], ['Turno', 't', 80], ['Operador', 't', 170], ['OP', 't', 70], ['Peça', 't', 130], ['Matéria-prima', 't', 110], ['Cavidades', 'n', 80], ['Injetadas', 'n', 80], ['Peças', 'n', 70], ['Refugo', 'n', 70], ['Peças boas', 'n', 85], ['Motivo ou observação', 't', 200], ['Meta por hora', 'n', 95], ['Minutos valendo', 'n', 110], ['Da meta', 'p', 75], ['Lançado em', 't', 130], ['Conta desde', 'h', 90], ID],
      linha: a => [soDia(a.dia || R.diaProducao(R.ms(a.registrado_em))), soHora(a.registrado_em), a.maquina, a.turno, a.operador, num(a.op), a.peca, a.material, a.cavidades, a.injetadas, a.qtd_pecas, a.refugo, a.qtd_pecas - a.refugo, a.motivo || '', a.meta_hora || '', Math.round(a.duracao_ms / R.MIN), pct(a), { hora: 'Hora a hora', caixa: 'Fechamento de caixa', pausa: 'Troca de operador', fim: 'Fim do turno' }[a.tipo] || a.tipo, soHora(a.desde_em), a.id]
    },
    caixas: {
      nome: 'Caixas', chave: 'ID', col: [['Data', 'd', 90], ['Hora', 'h', 60], ['Nº da caixa', 'x', 85], ['Injetora', 't', 160], ['Turno', 't', 80], ['Operador', 't', 170], ['OP', 't', 70], ['Peça', 't', 130], ['Matéria-prima', 't', 110], ['Injetadas', 'n', 80], ['Refugo', 'n', 70], ['Peças na caixa', 'n', 100], ['Lote da borracha', 't', 120], ['Lote do arame', 't', 110], ID],
      linha: c => [soDia(c.dia || R.diaProducao(R.ms(c.fechado_em))), soHora(c.fechado_em), String(c.caixa_num), c.maquina, c.turno, c.operador, num(c.op), c.peca, c.material, c.injetadas, c.refugo, c.qtd_pecas - c.refugo, num(c.lote_mp), num(c.lote_arame), c.id]
    },
    manutencao: {
      nome: 'Manutenção', chave: 'ID', col: [['Injetora', 't', 160], ['O que aconteceu', 't', 260], ['Começou', 'dh', 150], ['Voltou', 'dh', 150], ['Minutos parada', 'n', 110], ['Operador', 't', 170], ['Turno', 't', 80], ID],
      linha: m => [m.maquina, m.motivo, serie(m.iniciado_em), m.finalizado_em ? serie(m.finalizado_em) : '', m.finalizado_em ? Math.round((R.ms(m.finalizado_em) - R.ms(m.iniciado_em)) / R.MIN) : '', m.operador || '', m.turno || '', m.id]
    },
    chamados: {
      nome: 'Chamados', chave: 'ID', col: [['Injetora', 't', 160], ['Motivo', 't', 180], ['Detalhe', 't', 240], ['Operador', 't', 170], ['Turno', 't', 80], ['Aberto', 'dh', 150], ['Resolvido', 'dh', 150], ['Minutos até resolver', 'n', 130], ['Quem resolveu', 't', 160], ['O que foi feito', 't', 240], ID],
      linha: c => [c.maquina, c.motivo, c.detalhe || '', c.operador || '', c.turno || '', serie(c.criado_em), c.resolvido_em ? serie(c.resolvido_em) : '', c.resolvido_em ? Math.round((R.ms(c.resolvido_em) - R.ms(c.criado_em)) / R.MIN) : '', c.responsavel_resolveu || '', c.observacao_responsavel || '', c.id]
    },
    /* igual à planilha "Controle de parâmetros (respostas)", coluna por coluna. O que é só do terminal entra depois. A foto quem põe é o script, na célula */
    parametros: {
      nome: 'Controle de parâmetros', chave: 'ID', foto: P.FOTO,
      col: [['Carimbo de data/hora', 'dh', 150], ['Selecione o periodo', 't', 90], ['Selecione a maquina:', 't', 160], ['Selecione a Ferramenta', 'x', 170], ['Matéria Prima utilizada?', 'x', 110], ['2. Nº de cavidades ?', 'n', 90]].concat(P.CAMPOS.map(c => [c.col, 't', 110]), [['Analise de peças', 't', 140], ['Observação', 't', 200], [P.FOTO, 't', 130], ['Liberado para produção?', 't', 140], ['Proteção de molde', 't', 100], ['Realize as devidas alterações volte para continuar o processo', 't', 170], ['19. Parametros correspondem a imagem do molde 03?', 't', 150], ['19. Parametros correspondem a imagem do molde 02?', 't', 150], ['Quem coletou', 't', 180], ['Operador na injetora', 't', 180], ['OP', 't', 70], ID]),
      linha: c => { const duas = c.protecao === '2 Placas'; return [serie(c.coletado_em), c.periodo, c.maquina, c.ferramenta, c.material, c.cavidades].concat(P.CAMPOS.map(k => (c.v[k.k] == null ? '' : c.v[k.k])), [c.analise.join(', '), c.obs || '', c.liberado, c.protecao, c.alterado ? 'Alterado' : '', duas ? 'Sim' : '', duas ? '' : 'Sim', c.quem || '', c.operador || '', num(c.op), c.id]); }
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
      nome: 'Listas', chave: ['Lista', 'Item'], cadastro: true, col: [['Lista', 't', 180], ['Item', 'x', 260]], opcoes: { Lista: ['Injetora', 'Matéria-prima', 'Motivo de chamado', 'Motivo de refugo', 'Motivo de parada', 'Turno'] },
      inicio: [].concat(['INJETORA-01', 'INJETORA-02', 'INJETORA-03', 'INJETORA-04', 'INJETORA-05', 'INJETORA - HORIZONTAL'].map(x => ['Injetora', x]), ['Troca de molde', 'Borracha fora do padrão', 'Falta de arame', 'Problema na máquina', 'Dúvida de qualidade'].map(x => ['Motivo de chamado', x]),
        ['Peça rasgada', 'Bolha', 'Falta na peça', 'Arame visível', 'Peça rachada', 'Sem padrão'].map(x => ['Motivo de refugo', x]), ['Troca de molde', 'Falta de borracha', 'Falta de arame', 'Ajuste de temperatura', 'Limpeza do molde'].map(x => ['Motivo de parada', x]))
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
  const TAB = { apontamentos_hora: 'hora', historico_caixas: 'caixas', historico_turnos: 'controle', manutencoes_maquina: 'manutencao', chamados: 'chamados', parametros: 'parametros' }, cabDe = a => a.col.map(c => c[0]).filter(c => c !== a.foto);
  /* detalhe do turno encerrado: hora a hora, caixas e manutenção, para o Admin abrir depois sem vasculhar as abas */
  function detalhe(e, h) {
    const meu = x => x.sessao_id === h.id, dentro = m => (h.trechos || []).some(([i, f]) => R.ms(m.iniciado_em) < f && (m.finalizado_em ? R.ms(m.finalizado_em) : f) > i);
    return { apontamentos_hora: e.apontamentos_hora.filter(meu), historico_caixas: e.historico_caixas.filter(meu), manutencoes_maquina: e.manutencoes_maquina.filter(dentro) };
  }
  /* uma célula guarda 50 mil letras; turno esquecido por dias pode passar disso, e aí o detalhe fica só com o hora a hora mais novo */
  const cabe = d => { let j = JSON.stringify(d); while (j.length > 48000 && (d.historico_caixas.length || d.apontamentos_hora.length)) { d.historico_caixas = d.historico_caixas.slice(Math.ceil(d.historico_caixas.length / 2)); if (!d.historico_caixas.length) d.apontamentos_hora = d.apontamentos_hora.slice(Math.ceil(d.apontamentos_hora.length / 4)); j = JSON.stringify(d); } return j; };
  function mudancas(antes, depois) {
    const fora = [], reg = [];
    for (const tb in TAB) {
      const velhas = new Map((antes[tb] || []).map(x => [x.id, JSON.stringify(x)])), novas = [], muda = [];
      for (const x of depois[tb] || []) { const v = velhas.get(x.id); if (v == null) novas.push(x); else if (v !== JSON.stringify(x)) muda.push(x); else continue; if (tb === 'historico_turnos') reg.push([x.id, tb, diaNum(R.diaDoH(x)), JSON.stringify(x), cabe(detalhe(depois, x))]); else if (tb === 'chamados') reg.push([x.id, tb, diaNum(R.ms(x.criado_em)), JSON.stringify(x), '']); }
      const a = ABAS[TAB[tb]]; if (novas.length) fora.push({ aba: a.nome, chave: a.chave, cab: cabDe(a), linhas: novas.map(a.linha) }); if (muda.length) fora.push({ aba: a.nome, chave: a.chave, cab: cabDe(a), linhas: muda.map(a.linha), muda: true });
    }
    if (reg.length) fora.push({ aba: ABAS.registros.nome, chave: null, cab: ABAS.registros.col.map(c => c[0]), linhas: reg });
    return fora;
  }
  /* desempenho e refugo para as linhas que entraram antes de essas colunas existirem. Só completa: linha que alguém apagou não volta */
  const completa = hs => ({ aba: ABAS.controle.nome, chave: ABAS.controle.chave, cab: [ABAS.controle.chave, 'Desempenho', '% de refugo'], linhas: hs.map(h => { const l = ABAS.controle.linha(h); return [l[28], l[29], l[30]]; }), muda: true, existe: true });
  const comandos = (maq, ops, aparelho) => ({ aba: ABAS.comandos.nome, chave: null, cab: ABAS.comandos.col.map(c => c[0]), linhas: ops.map(o => [serie(o.t), maq, o.fn || o.k + (o.tb ? ' ' + o.tb : ''), JSON.stringify(o), aparelho, o.id]) });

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
  const FIXOS = { chamado: [[], ['Outro']], refugo: [['Sem Refugo'], ['Outro']], parada: [['Não houve parada'], ['Manutenção', 'Outro']] };
  function leCadastros(bruto) {
    const c = { maquinas: [], materiais: [], motivos: [], operadores: [], responsaveis: [], ordens_producao: [], anotacoes_calendario: [], config_impressao: [{ id: 1, intervalo_apontamento_min: 60 }] }, unico = l => { const vistos = new Set(); return l.filter(x => !vistos.has(x.id) && vistos.add(x.id)); };
    const li = tabela(bruto, ABAS.listas).map(l => ({ lista: semAcento(txt(l.Lista)), item: txt(l.Item) })).filter(l => l.item), da = f => li.filter(l => f.test(l.lista)).map(l => l.item);
    c.maquinas = unico(da(/^injetora|^maquina/).map(nome => ({ id: chaveDe(nome), nome }))); c.materiais = unico(da(/^materia/).map(nome => ({ id: chaveDe(nome), nome })));
    for (const k in FIXOS) { const [ini, fim] = FIXOS[k], fixos = new Set(ini.concat(fim).map(semAcento)), meio = da(new RegExp('^motivos? de ' + k)).filter(x => !fixos.has(semAcento(x))); unico(ini.concat(meio, fim).map(texto => ({ id: `${k}-${chaveDe(texto)}`, texto }))).forEach((x, i) => c.motivos.push({ id: x.id, categoria: k, texto: x.texto, ordem: i, fixo: fixos.has(semAcento(x.texto)) })); }
    c.turnos = leTurnos(li, c); lePessoas(bruto, c, unico);
    for (const o of tabela(bruto, ABAS.ordens)) {
      const op = txt(o.OP), peca = txt(o['Peça']), cav = Math.round(nro(o.Cavidades)); if (!op || !peca || !(cav > 0)) continue; const g = nro(o['Peso da peça com rebarba (g)']), total = Math.round(nro(o['Quantidade total (peças)'])), sit = semAcento(txt(o['Situação']));
      c.ordens_producao.push({ id: 'op-' + chaveDe(op), op, codigo: `${peca} (${cav} cavidades)`, peca, materia_prima: txt(o['Matéria-prima']), cavidades: cav, meta_hora: nro(o['Meta de injetadas por hora']), kg_injetada: g > 0 ? g / 1000 * cav : 0, qtd_total: total, feitas_antes: Math.round(nro(o['Feitas antes do terminal'])), status: /^fin/.test(sit) ? 'finalizada' : /^fech/.test(sit) ? 'fechada' : 'aberta' });
    }
    c.ordens_producao = unico(c.ordens_producao);
    for (const a of tabela(bruto, ABAS.marcacoes)) { const turno_id = turnoDe(txt(a.Turno)); const data = dataIso(a.Data); if (data && turno_id) c.anotacoes_calendario.push({ id: `${data}|${txt(a.Injetora)}|${turno_id}`, data, maquina: txt(a.Injetora), turno_id, tipo: /^manut/.test(semAcento(txt(a.Tipo))) ? 'manutencao' : 'parada', nota: txt(a['Observação']) || null }); }
    const min = ((bruto || {}).ajustes || []).find(l => /apontamento/.test(semAcento(txt(l[0])))); if (min && nro(min[1]) >= 5) c.config_impressao[0].intervalo_apontamento_min = nro(min[1]);
    /* quem está na planilha pela metade: aparece no Admin para alguém completar, em vez de sumir sem explicação */
    c.pela_metade = c.sem_turno.map(n => `${n}, sem turno`).concat(c.turno_ruim, tabela(bruto, ABAS.ordens).filter(o => (txt(o.OP) || txt(o['Peça'])) && !(txt(o.OP) && txt(o['Peça']) && nro(o.Cavidades) > 0)).map(o => `Ordem ${txt(o.OP) || txt(o['Peça'])}, falta ${!txt(o.OP) ? 'o número' : !txt(o['Peça']) ? 'a peça' : 'as cavidades'}`));
    return c;
  }
  /* do app para a planilha: que aba, que linha e o que escrever nela */
  const TURNO = id => R.LETRAS[id - 1] || '', LISTA = { maquinas: 'Injetora', materiais: 'Matéria-prima', chamado: 'Motivo de chamado', refugo: 'Motivo de refugo', parada: 'Motivo de parada' };
  function paraPlanilha(tb, x) {
    if (tb === 'ordens_producao') return { aba: ABAS.ordens.nome, chave: { OP: x.op }, linha: { OP: x.op, 'Peça': x.peca, 'Matéria-prima': x.materia_prima, Cavidades: x.cavidades, 'Meta de injetadas por hora': x.meta_hora, 'Peso da peça com rebarba (g)': x.kg_injetada > 0 ? R.arred(x.kg_injetada / x.cavidades * 1000, 2) : '', 'Quantidade total (peças)': x.qtd_total, 'Feitas antes do terminal': x.feitas_antes || 0, 'Situação': { aberta: 'Aberta', fechada: 'Fechada', finalizada: 'Finalizada' }[x.status] || 'Aberta' } };
    if (tb === 'operadores' || tb === 'responsaveis') return { aba: ABAS.equipe.nome, chave: { Nome: x.nome }, linha: { Nome: x.nome, 'Função': tb === 'responsaveis' ? 'Encarregado' : 'Operador', Turno: TURNO(x.turno_id), 'Matrícula': x.matricula || '', 'Do RH': '' } };
    if (tb === 'marcas') return { aba: ABAS.equipe.nome, chave: { Nome: x.nome }, linha: { Nome: x.nome, 'Função': x.funcao || '', Turno: TURNO(x.turno_id), 'Matrícula': x.matricula || '', 'Do RH': x.do_rh === 'nao' ? 'Não entra' : 'Entra' } };
    if (tb === 'maquinas' || tb === 'materiais' || tb === 'motivos') { const l = { Lista: LISTA[tb === 'motivos' ? x.categoria : tb], Item: x.nome || x.texto }; return { aba: ABAS.listas.nome, chave: l, linha: l }; }
    if (tb === 'anotacoes_calendario') { const k = { Data: dataBr(x.data), Injetora: x.maquina, Turno: TURNO(x.turno_id) }; return { aba: ABAS.marcacoes.nome, chave: k, linha: Object.assign({ Tipo: x.tipo === 'manutencao' ? 'Manutenção' : 'Parada', 'Observação': x.nota || '' }, k) }; }
    /* a linha de antes serve de chave: é ela que o script procura para trocar. Turno que ainda não tem linha entra como linha nova */
    if (tb === 'turnos') return { aba: ABAS.listas.nome, chave: { Lista: 'Turno', Item: x.linha || R.LETRAS[x.id - 1] }, linha: { Lista: 'Turno', Item: textoTurno(x) } };
    if (tb === 'config_impressao') return { ajuste: 'apontamento', valor: x.intervalo_apontamento_min };
    return null;
  }

  const A = { ESQUEMA, ABAS, FORMATO, definicoes, mudancas, completa, comandos, textoTurno, leTurno, turnoRh, bonito, leCadastros, paraPlanilha, detalhe, serie, soDia, soHora, diaNum, semAcento, chaveDe, turnoDe, nro, txt };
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
  const docs = {}, guardado = {}, vazios = {}, ouvintes = new Set(), recusas = new Set(), ultT = {};
  let cfg = null, base = 0, desvio = 0, cad = { v: '', d: A.leCadastros({}) }, regServidor = 0, ger = 0, avisado = false, drenando = false, falhas = 0, aparelho = '';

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

  /* ---------- gravar: vale na tela na hora e vai para a planilha em seguida ---------- */
  function grava(maq, op) {
    if (!maq) return { data: null, error: { code: 'maquina', message: 'Esta injetora não está mais na lista.' } }; if (velho()) return { data: null, error: { code: 'versao', message: 'Este app está desatualizado. Atualize para continuar.' } }; if (op.v) op.v = limpa(op.v);
    Object.assign(op, { id: op.id || uid(), t: Math.max(agora(), ultT[maq] || 0) }); const r = R.aplicar(clona(visao(maq)), op); if (!r.ok) return { data: null, error: { code: r.codigo || 'recusado', message: r.erro } };
    ultT[maq] = op.t; const item = { maq, op }; B.fila.push(item); G.poe('fila', op.id, item); mudou(); drena(); return { data: null, error: null };
  }
  function tira(lote) { B.fila = B.fila.filter(x => !lote.includes(x)); G.tira('fila', lote.map(x => x.op.id)); }
  const recusa = (x, erro) => { for (const f of recusas) f(x, erro); };
  async function drena() {
    if (drenando || !cfg || B.ligado === false) return; drenando = true;
    try {
      while (B.fila.length && B.ligado !== false) {
        const id = B.fila[0].maq, lote = B.fila.filter(x => x.maq === id).slice(0, 40), v = docs[id] ? docs[id].v : 0, antes = doBanco(id), novo = clona(antes), res = lote.map(x => R.aplicar(novo, x.op)), certos = lote.filter((x, k) => res[k].ok && !res[k].repetido);
        const fim = () => { tira(lote); lote.forEach((x, k) => { if (!res[k].ok) recusa(x, res[k].erro); }); mudou(); }; if (!certos.length) { fim(); continue; }
        /* as linhas saem do estado inteiro; só depois ele é enxugado para guardar */
        const saem = A.mudancas(antes, novo).concat(A.comandos(novo.maquina, certos.map(x => x.op), aparelho)), j = JSON.stringify(R.enxuga(novo, agora())); let r; B.gravando = true; emite();
        try { r = await pede('gravar', { base, docs: [{ id, v, j }], linhas: saem }); } catch (e) { r = { rede: 1, msg: e.estranho ? e.message : '' }; }
        if (r.ok) { bem(); regServidor = Math.max(regServidor, r.reg || 0); recebe(id, { v: r.v[id], j }); fim(); continue; }
        if (r.conflito) { bem(); for (const k in r.docs) recebe(k, r.docs[k], true); mudou(); continue; }
        if (r.erro === 'codigo') { desliga('codigo'); break; } if (r.erro === 'base') { await abreNaPlanilha(); continue; }
        mal(r); await dorme(Math.min(r.erro === 'ocupado' ? 3000 : 30000, 800 * 2 ** Math.min(falhas, 6)) * (0.7 + Math.random() * 0.6));
      }
    } finally { drenando = false; B.gravando = false; emite(); } mandaFotos();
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
  const sonos = new Set(), dorme = ms => new Promise(ok => { const s = () => { clearTimeout(t); sonos.delete(s); ok(); }, t = setTimeout(s, ms); sonos.add(s); }), acorda = () => { for (const s of [...sonos]) s(); fotoDepois = 0; drena(); consulta(); };
  function bem() { falhas = 0; if (B.semRede || B.erro) { B.semRede = false; B.erro = ''; emite(); } }
  function mal(r) { falhas++; const rede = !!r.rede, er = r.erro === 'ocupado' ? (falhas > 6 ? 'A planilha está muito ocupada.' : '') : r.erro ? 'A planilha não aceitou gravar: ' + (r.msg || r.erro) : r.msg || ''; const s = rede && (falhas > 1 || navigator.onLine === false); if (s !== B.semRede || er !== B.erro) { B.semRede = s; B.erro = er; emite(); } }

  /* ---------- receber ---------- */
  function recebe(id, d, forca) {
    const a = docs[id]; if (!forca && a && a.v >= d.v) return false; ger++;
    if (d.j == null) { delete docs[id]; G.tira('docs', id); return true; }
    let e; try { e = JSON.parse(d.j); } catch (x) { return false; } docs[id] = { v: d.v, e: Object.assign(R.vazio(e.maquina), e) }; G.poe('docs', id, { id, v: d.v, j: d.j });
    /* quem encerrou vai para o histórico deste aparelho antes de sair do estado da injetora */
    for (const h of e.historico_turnos) hist.historico_turnos.l.set(h.id, h); return true;
  }
  function recebeCad(c) { cad = { v: c.v, d: A.leCadastros(c.t) }; R.poeTurnos(cad.d.turnos.filter(t => !t.fora)); for (const k in vazios) delete vazios[k]; G.poe('cfg', 'cad', c); ger++; }
  function recebeTudo(r) {
    if (r.base && base && r.base !== base) { for (const id in docs) delete docs[id]; for (const id in guardado) delete guardado[id]; G.limpa('docs'); esqueceHistorico(); }
    if (r.base && r.base !== base) { base = r.base; G.poe('cfg', 'base', base); } for (const id in r.docs) recebe(id, r.docs[id]); if (r.cad) recebeCad(r.cad); if (r.reg) regServidor = r.reg; B.script = r.s || 1; mudou();
  }
  /* o formato do que está guardado é de uma versão mais nova do app: gravar com esta estragaria */
  const velho = () => Object.values(docs).some(d => (d.e.formato || 1) > R.FORMATO);

  /* ---------- consulta de tempos em tempos ---------- */
  let relogioC = null, consultando = false, ruins = 0; B.ritmo = () => 20000;
  async function consulta() {
    if (consultando || !cfg || B.ligado === false || !B.pronto) return; consultando = true;
    try { const vs = {}; for (const id in docs) vs[id] = docs[id].v; const r = await pede('novo', { base, cv: cad.v, vs }, 30); if (r.erro === 'codigo') desliga('codigo'); else if (r.erro) { ruins++; if (!B.fila.length && ruins > 2 && r.erro !== 'ocupado') mal(r); } else { ruins = 0; if (!B.fila.length) bem(); recebeTudo(r); if (B.ligado !== true) { B.ligado = true; emite(); } mandaFotos(); } }
    catch (e) { ruins++; if (ruins > 1 && !B.fila.length) mal({ rede: 1, msg: e.estranho ? e.message : '' }); } finally { consultando = false; agenda(); }
  }
  const agenda = () => { clearTimeout(relogioC); relogioC = setTimeout(consulta, document.hidden ? 90000 : Math.min(60000, B.ritmo() * 1.6 ** Math.min(ruins, 4))); };

  /* ---------- ligar o aparelho na planilha ---------- */
  const EXEC = /^https:\/\/script\.google\.com\/(?:a\/(?:macros\/)?[^/]+\/)?macros\/s\/([\w-]+)\/exec$|^https:\/\/script\.google\.com\/a\/macros\/[^/]+\/s\/([\w-]+)\/exec$|^http:\/\/localhost:\d+\/[\w/-]*exec$/;
  const arrumaLink = l => { const u = String(l || '').trim().replace(/[?#].*$/, '').replace(/\/$/, ''); return EXEC.test(u) ? u : null; }, arrumaCodigo = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  /* o endereço que o QR do Admin leva para outro tablet: só o número da implantação e o código */
  const convite = () => { const m = /^https:\/\/script\.google\.com\/macros\/s\/([\w-]+)\/exec$/.exec(cfg.url); return `${location.origin}${location.pathname}#ligar=${m ? m[1] : 'u' + encodeURIComponent(cfg.url)}.${arrumaCodigo(cfg.codigo)}`; };
  function leConvite() { const m = /^#ligar=(.+)\.([A-Z0-9]+)$/.exec(location.hash); if (!m) return null; history.replaceState(null, '', location.pathname + location.search); const url = /^uhttp/.test(m[1]) ? arrumaLink(decodeURIComponent(m[1].slice(1))) : `https://script.google.com/macros/s/${m[1]}/exec`; return url ? { url, codigo: m[2] } : null; }
  const DIZ = { codigo: 'O código não confere. Ele está na aba Ajustes da planilha.', ocupado: 'A planilha está ocupada. Tente de novo.', senha: 'A senha do Admin não confere.', existe: 'Já existe na planilha.', acao: 'A planilha não aceitou. Falta colar o script novo (Codigo.txt) nela.', link: 'A planilha ainda não sabe o próprio endereço. Feche e abra o terminal e tente de novo.' };
  function desliga(motivo) { B.ligado = false; B.motivo = motivo; emite(); }
  async function ligar(link, codigo) {
    const url = arrumaLink(link), c = arrumaCodigo(codigo); if (!url) return 'Esse não é o link do App da Web. Ele começa com https://script.google.com e termina em /exec.'; if (c.length < 4) return 'Digite o código dos tablets.'; const novo = { url, codigo: c }, outra = cfg && cfg.url !== url;
    if (outra && B.fila.length + B.fotos.length) return `Ainda há ${B.fila.length ? `${B.fila.length} lançamentos` : `${B.fotos.length} fotos`} deste aparelho para gravar na planilha de antes. Espere irem.`; let r; try { r = await pede('abrir', { esquema: A.ESQUEMA, abas: A.definicoes(), vs: {}, link: url }, 90, novo); } catch (e) { return e.estranho ? 'Esse link não respondeu como a planilha do terminal. Confira se o acesso está como Qualquer pessoa.' : 'Não consegui falar com a planilha. Confira a internet e o link.'; }
    if (r.erro) return DIZ[r.erro] || r.msg || 'A planilha recusou.'; if (outra) { B.senha = ''; B.planilha = ''; } cfg = novo; await G.poe('cfg', 'planilha', cfg); B.ligado = true; B.motivo = ''; recebeTudo(r); B.pronto = true; mudou(); drena(); agenda(); return '';
  }
  async function abreNaPlanilha() {
    const vs = {}; for (const id in docs) vs[id] = docs[id].v; let r; try { r = await pede('abrir', { esquema: A.ESQUEMA, abas: A.definicoes(), base, cv: cad.v, vs, link: cfg.url }, 90); } catch (e) { mal({ rede: 1, msg: e.estranho ? e.message : '' }); return false; }
    if (r.erro === 'codigo') { desliga('codigo'); return false; } if (r.erro) { mal(r); return false; } bem(); B.ligado = true; recebeTudo(r); B.pronto = true; mudou(); return true;
  }
  async function abrir() {
    await G.abre(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); const veio = leConvite(); cfg = (await G.le('cfg', 'planilha')) || null; aparelho = (await G.le('cfg', 'aparelho')) || uid().slice(0, 4).toUpperCase(); G.poe('cfg', 'aparelho', aparelho); desvio = (await G.le('cfg', 'desvio')) || 0; base = (await G.le('cfg', 'base')) || 0;
    B.fila = (await G.todos('fila')).sort((a, b) => a.op.t - b.op.t); for (const x of B.fila) ultT[x.maq] = Math.max(ultT[x.maq] || 0, x.op.t); B.fotos = await G.todos('fotos'); completou = await G.le('cfg', 'completou'); for (const d of await G.todos('docs')) recebe(d.id, d); const c = await G.le('cfg', 'cad'); if (c) recebeCad(c);
    if (veio && !(cfg && cfg.url === veio.url && cfg.codigo === veio.codigo)) { const er = await ligar(veio.url, veio.codigo); if (!er) return mudou(); /* o QR trouxe o endereço, mas a planilha não respondeu: deixa tudo preenchido para tentar de novo com um toque */ B.convidado = { link: veio.url, cod: veio.codigo, erro: er }; if (!cfg) { B.ligado = false; return mudou(); } }
    if (!cfg) { B.ligado = false; return mudou(); } if (c) { B.pronto = true; mudou(); drena(); }
    const t = setTimeout(() => { if (!B.pronto) { B.demora = true; emite(); } }, 9000); while (!(await abreNaPlanilha())) { if (B.ligado === false) break; if (!B.pronto) { B.demora = true; emite(); } await dorme(Math.min(30000, 1500 * 2 ** Math.min(falhas, 5))); } clearTimeout(t); drena(); agenda();
  }
  addEventListener('hashchange', async () => { const c = leConvite(); if (!c || (cfg && cfg.url === c.url && cfg.codigo === c.codigo)) return; const er = await ligar(c.url, c.codigo); if (er) recusa(null, er); });
  addEventListener('online', acorda); addEventListener('offline', () => mal({ rede: 1 })); document.addEventListener('visibilitychange', () => { if (!document.hidden) acorda(); });

  /* ---------- cadastros: gravam direto na planilha e esperam a resposta, porque precisam da senha ---------- */
  async function cadastra(tb, antes, v, tb2) {
    const depois = v && Object.assign({}, antes, v), nega = m => ({ data: null, error: { message: m } }), era = A.paraPlanilha(tb, antes || depois), vai = depois && A.paraPlanilha(tb2 || tb, depois); if (!era) return nega('Este cadastro não vai para a planilha.'); if (!B.senha) return nega('Entre no Admin de novo.');
    B.ocupado = true; emite(); let r; try { for (let k = 0; k < 4; k++) { r = await pede('cadastro', era.ajuste ? { senha: B.senha, ajuste: era.ajuste, valor: vai.valor } : { senha: B.senha, aba: era.aba, chave: era.chave, linha: vai ? vai.linha : null, novo: !antes && tb !== 'marcas' }); if (r.erro !== 'ocupado') break; await espera(1500); } } catch (e) { r = { erro: 'rede' }; } finally { B.ocupado = false; }
    if (r.erro === 'rede') { emite(); return nega('Sem internet. O cadastro só grava com a planilha respondendo.'); } if (r.erro) { if (r.erro === 'senha') B.senha = ''; emite(); return nega(DIZ[r.erro] || r.msg || 'A planilha recusou.'); } recebeCad(r.cad); mudou(); return { data: depois, error: null };
  }
  /* o comando que liga o banco do RH nesta planilha. Vem do script porque leva a chave junto, e a chave não pode ficar no GitHub */
  async function comandoRh() { let r; try { r = await pede('ligar_rh', { senha: B.senha, link: cfg.url }); } catch (e) { return { erro: 'Sem internet. O comando vem da planilha.' }; } if (r.erro) { if (r.erro === 'senha') B.senha = ''; return { erro: DIZ[r.erro] || r.msg || 'A planilha recusou.' }; } return r; }
  async function verFoto(id) { const f = B.fotos.find(x => x.id === id); if (f) return { url: 'data:image/jpeg;base64,' + f.dados }; try { const r = await pede('ver_foto', { aba: A.ABAS.parametros.nome, coluna: A.ABAS.parametros.foto, id }); return r.url ? r : { erro: r.erro === 'acao' ? DIZ.acao : 'Esta coleta está sem foto na planilha.' }; } catch (e) { return { erro: 'Sem internet. A foto está na planilha.' }; } }
  async function entrarAdmin(senha) { let r; try { r = await pede('entrar', { senha }); } catch (e) { return 'Sem internet. A senha é conferida na planilha.'; } if (r.erro) return DIZ[r.erro] || r.msg || 'A planilha recusou.'; B.senha = senha; B.planilha = r.planilha || ''; emite(); return ''; }

  /* ---------- histórico: vem da planilha só quando alguém abre o Admin ---------- */
  const novoHist = () => ({ l: new Map(), de: null, linha: 0, indo: false, erro: 0 }), hist = { historico_turnos: novoHist(), chamados: novoHist() }; let detalhes = {};
  function esqueceHistorico() { hist.historico_turnos = novoHist(); hist.chamados = novoHist(); detalhes = {}; }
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
  function detalhe(id) { const d = detalhes[id]; if (d) return d.j ? 'pronto' : d.erro ? 'erro' : 'carregando'; const n = (detalhes[id] = { j: null, erro: false }); pede('detalhe', { senha: B.senha, id }).then(r => { n.j = r.j ? JSON.parse(r.j) : { apontamentos_hora: [], historico_caixas: [], manutencoes_maquina: [] }; }).catch(() => { n.erro = true; setTimeout(() => { if (detalhes[id] === n) delete detalhes[id]; }, 8000); }).then(mudou); return 'carregando'; }

  /* ---------- avisos: a tela é redesenhada quando algo muda ---------- */
  function emite() { if (avisado) return; avisado = true; queueMicrotask(() => { avisado = false; for (const f of ouvintes) f(); }); }
  function mudou() { ger++; emite(); }

  Object.assign(B, {
    abrir, ligar, agora, visao, maquinas, idDe, tabela: linhas, from: tb => new Consulta(tb), precisa, detalhe, entrarAdmin, sairAdmin: () => { B.senha = ''; }, convite, tentar: acorda, velho, link: () => (cfg ? cfg.url : ''), aparelho: () => aparelho, relogioErrado: () => Math.abs(desvio) > 5 * R.MIN, pelaMetade: () => cad.d.pela_metade || [], guardaFoto, verFoto, comandoRh, rhEm: () => cad.d.rh_em || '', novoId: uid,
    /* o que mexe na produção passa por aqui: uma regra só, conferida de novo sobre o que estiver na planilha */
    rpc: async (fn, v) => { const id = idDe(v.maquina); if (!id) return { data: null, error: { code: 'maquina', message: 'Máquina não encontrada.' } }; const val = Object.assign({ id: uid(), apontamento_id: uid(), pausa_id: uid() }, v), r = grava(id, { k: 'rpc', fn, v: val }); return r.error ? r : { data: val, error: null }; },
    ouvir: f => ouvintes.add(f), aoRecusar: f => recusas.add(f)
  });
  raiz.Banco = B;
})(window);

/* ===================== desenhos.js ===================== */
/* Desenhos do terminal: o anel do turno, o anel do dia e o trilho com as produções lado a lado.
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
  const pctDe = a => { if (a.tipo === 'caixa' && !a.injetadas) return null; const m = (a.meta_hora || 0) * a.duracao_ms / R.HORA; return m > 0 ? a.injetadas / m * 100 : null; };
  /* todas as produções nesta injetora: abertas e já encerradas, na ordem em que começaram. Com 'dia', só as que passaram por ele (da entrada do primeiro turno em diante) */
  const doDia = (dia, i, f) => dia == null || ((f == null || f > dia + R.virada() * MIN) && i < dia + (R.virada() + 1440) * MIN);
  function producoes(e, dia) {
    const abertas = e.producoes_ativas.map(s => ({ id: s.id, turno: s.turno_id, operador: s.operador, trechos: s.trechos.map(x => [x.i, x.f]), situacao: s.situacao }));
    const fechadas = e.historico_turnos.map(h => ({ id: h.id, turno: h.turno_id, operador: h.operador, trechos: h.trechos || [], situacao: 'encerrada' }));
    return fechadas.concat(abertas).filter(x => x.trechos.some(([i, f]) => doDia(dia, i, f))).sort((a, b) => a.trechos[0][0] - b.trechos[0][0]);
  }

  /* anel do turno de quem está na tela: cada hora apontada vira um gomo, colorido pelo desempenho dela */
  function anelTurno(e, s, t, min) {
    const C = 170, r = 132, dia = R.diaDe(s), tu = R.turnoPorId(s.turno_id), d0 = Math.min(dia + tu.entra * MIN, s.trechos[0].i), d1 = Math.max(dia + tu.sai * MIN, t), g = x => 8 + (Math.min(d1, Math.max(d0, x)) - d0) / (d1 - d0) * 344;
    let v = `<path class="an-fundo" d="${arco(C, C, r, 8, 352)}"/>`;
    for (const p of tu.refeicoes) v += `<path class="an-prev" d="${arco(C, C, r, g(dia + p.de * MIN), g(dia + p.ate * MIN))}"/>`;
    const hh = R.casas(e, s.id, s.trechos, min || 60); for (const a of hh.feitas) if (a.duracao_ms > 0) v += `<path class="an-gomo z-${zona(pctDe(a))}" d="${arco(C, C, r, g(R.ms(a.desde_em)) + 0.9, g(R.ms(a.registrado_em)) - 0.9)}"/>`;
    /* manutenção: listrada, no lugar em que aconteceu */
    for (const m of e.manutencoes_maquina) for (const x of s.trechos) { const i = Math.max(x.i, R.ms(m.iniciado_em)), f = Math.min(x.f || t, m.finalizado_em ? R.ms(m.finalizado_em) : t); if (f > i) v += `<path class="an-conserto-f" d="${arco(C, C, r, g(i), g(f))}"/><path class="an-conserto" d="${arco(C, C, r, g(i), g(f))}"/>`; }
    for (let i = 1; i < s.trechos.length; i++) v += `<path class="an-pausa" d="${arco(C, C, r, g(s.trechos[i - 1].f), g(s.trechos[i].i))}"/>`;
    if (s.situacao === 'pausada') v += `<path class="an-pausa viva" d="${arco(C, C, r, g(R.ms(s.pausada_em)), g(t))}"/>`;
    else v += `<path class="an-agora" d="${arco(C, C, r, g(hh.base) + 0.6, g(t))}"/>`;
    for (const p of producoes(e)) if (p.id !== s.id) for (const [i, f] of p.trechos) if ((f || t) > d0 && i < d1) v += `<path class="an-par t${p.turno}" d="${arco(C, C, r - 24, g(i), g(f || t))}"/>`;
    const passo = Math.max(1, Math.ceil((d1 - d0) / 3600000 / 15)); for (let h = Math.ceil((d0 - dia) / 3600000 / passo) * passo; h * 3600000 <= d1 - dia; h += passo) { const [x, y] = pol(C, C, r + 25, g(dia + h * 3600000)); v += `<text class="an-hora" x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}">${h % 24}</text>`; }
    const [px, py] = pol(C, C, r, g(t)); v += `<circle class="an-ponto" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="9"/>`;
    return `<svg class="anel" viewBox="0 0 340 340" aria-hidden="true"><defs><pattern id="listra" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="an-listra" width="4.5" height="9"/></pattern></defs>${v}</svg>`;
  }
  /* anel do dia inteiro da injetora: quem esteve nela em cada momento, a partir da entrada do primeiro turno */
  function anelDia(e, t, dia) {
    const C = 60, r = 48, d0 = dia + R.virada() * MIN, g = x => (Math.min(d0 + 86400000, Math.max(d0, x)) - d0) / 86400000 * 360; let v = `<circle class="ad-fundo" cx="60" cy="60" r="${r}"/>`;
    for (const p of producoes(e, dia)) for (const [i, f] of p.trechos) if (doDia(dia, i, f)) v += `<path class="ad-gomo t${p.turno}" d="${arco(C, C, r, g(i) + 1.2, g(f || t) - 1.2)}"/>`;
    for (const m of e.manutencoes_maquina) if (doDia(dia, R.ms(m.iniciado_em), R.ms(m.finalizado_em))) v += `<path class="ad-conserto" d="${arco(C, C, r, g(R.ms(m.iniciado_em)), g(m.finalizado_em ? R.ms(m.finalizado_em) : t))}"/>`;
    const [x, y] = pol(C, C, r, g(t)); return `<svg class="anel-dia" viewBox="0 0 120 120" aria-hidden="true">${v}<circle class="ad-ponto" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5"/></svg>`;
  }
  const horas = (m0, m1, passo) => { let h = ''; for (let m = Math.ceil(m0 / passo) * passo; m <= m1; m += passo) h += `<span style="left:${((m - m0) / (m1 - m0) * 100).toFixed(2)}%">${Math.floor(m / 60) % 24}h</span>`; return h; };
  /* trilho: uma linha por produção. Duas pessoas na mesma injetora aparecem uma embaixo da outra, sem se misturar */
  function trilho(e, t, dia, op) {
    op = op || {}; const lista = producoes(e, dia), W = 1000, m0 = op.de == null ? R.virada() : op.de, m1 = op.ate == null ? R.virada() + 1440 : op.ate, x = v => (Math.min(m1, Math.max(m0, (v - dia) / MIN)) - m0) / (m1 - m0) * W, alt = op.alt || 26, gap = 6, uma = op.junto, linhas = uma ? 1 : Math.max(op.min || 1, lista.length), H = linhas * (alt + gap) - gap, larg = (a, b) => Math.max(3, x(b) - x(a)).toFixed(1); let v = '';
    const passo = op.passo || 120; for (let m = Math.ceil(m0 / passo) * passo; m <= m1; m += passo) v += `<line class="tr-marca" x1="${((m - m0) / (m1 - m0) * W).toFixed(1)}" x2="${((m - m0) / (m1 - m0) * W).toFixed(1)}" y1="0" y2="${H}"/>`;
    for (let i = 0; i < linhas; i++) v += `<rect class="tr-leito" x="0" y="${i * (alt + gap)}" width="${W}" height="${alt}" rx="3"/>`;
    lista.forEach((p, i) => {
      const y = uma ? 0 : i * (alt + gap); p.trechos.forEach(([a, b], k) => {
        if (!doDia(dia, a, b)) return;
        v += `<rect class="tr-trecho t${p.turno}${b ? '' : ' vivo'}" x="${x(a).toFixed(1)}" y="${y}" width="${larg(a, b || t)}" height="${alt}" rx="3"/>`;
        const fim = k + 1 < p.trechos.length ? p.trechos[k + 1][0] : p.situacao === 'pausada' ? t : null; if (fim && !uma) v += `<rect class="tr-pausa" x="${x(b).toFixed(1)}" y="${y + alt / 2 - 2}" width="${larg(b, fim)}" height="4"/>`;
      });
    });
    for (const m of e.manutencoes_maquina) if (doDia(dia, R.ms(m.iniciado_em), R.ms(m.finalizado_em))) v += `<rect class="tr-conserto" x="${x(R.ms(m.iniciado_em)).toFixed(1)}" y="0" width="${larg(R.ms(m.iniciado_em), m.finalizado_em ? R.ms(m.finalizado_em) : t)}" height="${H}"/>`;
    v += `<line class="tr-agora" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="-4" y2="${H + 4}"/>`;
    const hs = op.horas === false ? '' : horas(m0, m1, passo);
    return `<div class="trilho" aria-hidden="true"><svg viewBox="0 -4 ${W} ${H + 8}" preserveAspectRatio="none" style="height:${H + 8}px">${v}</svg>${hs ? `<div class="tr-horas">${hs}</div>` : ''}</div>`;
  }
  /* medidor do resultado de cada apontamento */
  function medidor(p) {
    const C = 100, r = 80, g = v => -90 + Math.min(150, Math.max(0, v)) / 150 * 180, faixa = (a, b, z) => `<path class="md-faixa z-${z}" d="${arco(C, C, r, g(a) + 1, g(b) - 1)}"/>`, [x, y] = pol(C, C, r - 22, g(p));
    return `<svg class="medidor" viewBox="0 0 200 118" aria-hidden="true">${faixa(0, 70, 'baixo')}${faixa(70, 95, 'medio')}${faixa(95, 150, 'bom')}<line class="md-ponteiro" x1="100" y1="100" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/><circle class="md-eixo" cx="100" cy="100" r="7"/></svg>`;
  }
  raiz.Desenhos = { anelTurno, anelDia, trilho, medidor, zona, pctDe, producoes };
})(window);

/* ===================== qrcode.js ===================== */
var qrcode=function(){var t=function(t,r){var e=t,n=g[r],o=null,i=0,a=null,u=[],f={},c=function(t,r){o=function(t){for(var r=new Array(t),e=0;e<t;e+=1){r[e]=new Array(t);for(var n=0;n<t;n+=1)r[e][n]=null}return r}(i=4*e+17),l(0,0),l(i-7,0),l(0,i-7),s(),h(),d(t,r),e>=7&&v(t),null==a&&(a=p(e,n,u)),w(a,r)},l=function(t,r){for(var e=-1;e<=7;e+=1)if(!(t+e<=-1||i<=t+e))for(var n=-1;n<=7;n+=1)r+n<=-1||i<=r+n||(o[t+e][r+n]=0<=e&&e<=6&&(0==n||6==n)||0<=n&&n<=6&&(0==e||6==e)||2<=e&&e<=4&&2<=n&&n<=4)},h=function(){for(var t=8;t<i-8;t+=1)null==o[t][6]&&(o[t][6]=t%2==0);for(var r=8;r<i-8;r+=1)null==o[6][r]&&(o[6][r]=r%2==0)},s=function(){for(var t=B.getPatternPosition(e),r=0;r<t.length;r+=1)for(var n=0;n<t.length;n+=1){var i=t[r],a=t[n];if(null==o[i][a])for(var u=-2;u<=2;u+=1)for(var f=-2;f<=2;f+=1)o[i+u][a+f]=-2==u||2==u||-2==f||2==f||0==u&&0==f}},v=function(t){for(var r=B.getBCHTypeNumber(e),n=0;n<18;n+=1){var a=!t&&1==(r>>n&1);o[Math.floor(n/3)][n%3+i-8-3]=a}for(n=0;n<18;n+=1){a=!t&&1==(r>>n&1);o[n%3+i-8-3][Math.floor(n/3)]=a}},d=function(t,r){for(var e=n<<3|r,a=B.getBCHTypeInfo(e),u=0;u<15;u+=1){var f=!t&&1==(a>>u&1);u<6?o[u][8]=f:u<8?o[u+1][8]=f:o[i-15+u][8]=f}for(u=0;u<15;u+=1){f=!t&&1==(a>>u&1);u<8?o[8][i-u-1]=f:u<9?o[8][15-u-1+1]=f:o[8][15-u-1]=f}o[i-8][8]=!t},w=function(t,r){for(var e=-1,n=i-1,a=7,u=0,f=B.getMaskFunction(r),c=i-1;c>0;c-=2)for(6==c&&(c-=1);;){for(var g=0;g<2;g+=1)if(null==o[n][c-g]){var l=!1;u<t.length&&(l=1==(t[u]>>>a&1)),f(n,c-g)&&(l=!l),o[n][c-g]=l,-1==(a-=1)&&(u+=1,a=7)}if((n+=e)<0||i<=n){n-=e,e=-e;break}}},p=function(t,r,e){for(var n=A.getRSBlocks(t,r),o=b(),i=0;i<e.length;i+=1){var a=e[i];o.put(a.getMode(),4),o.put(a.getLength(),B.getLengthInBits(a.getMode(),t)),a.write(o)}var u=0;for(i=0;i<n.length;i+=1)u+=n[i].dataCount;if(o.getLengthInBits()>8*u)throw"code length overflow. ("+o.getLengthInBits()+">"+8*u+")";for(o.getLengthInBits()+4<=8*u&&o.put(0,4);o.getLengthInBits()%8!=0;)o.putBit(!1);for(;!(o.getLengthInBits()>=8*u||(o.put(236,8),o.getLengthInBits()>=8*u));)o.put(17,8);return function(t,r){for(var e=0,n=0,o=0,i=new Array(r.length),a=new Array(r.length),u=0;u<r.length;u+=1){var f=r[u].dataCount,c=r[u].totalCount-f;n=Math.max(n,f),o=Math.max(o,c),i[u]=new Array(f);for(var g=0;g<i[u].length;g+=1)i[u][g]=255&t.getBuffer()[g+e];e+=f;var l=B.getErrorCorrectPolynomial(c),h=k(i[u],l.getLength()-1).mod(l);for(a[u]=new Array(l.getLength()-1),g=0;g<a[u].length;g+=1){var s=g+h.getLength()-a[u].length;a[u][g]=s>=0?h.getAt(s):0}}var v=0;for(g=0;g<r.length;g+=1)v+=r[g].totalCount;var d=new Array(v),w=0;for(g=0;g<n;g+=1)for(u=0;u<r.length;u+=1)g<i[u].length&&(d[w]=i[u][g],w+=1);for(g=0;g<o;g+=1)for(u=0;u<r.length;u+=1)g<a[u].length&&(d[w]=a[u][g],w+=1);return d}(o,n)};f.addData=function(t,r){var e=null;switch(r=r||"Byte"){case"Numeric":e=M(t);break;case"Alphanumeric":e=x(t);break;case"Byte":e=m(t);break;case"Kanji":e=L(t);break;default:throw"mode:"+r}u.push(e),a=null},f.isDark=function(t,r){if(t<0||i<=t||r<0||i<=r)throw t+","+r;return o[t][r]},f.getModuleCount=function(){return i},f.make=function(){if(e<1){for(var t=1;t<40;t++){for(var r=A.getRSBlocks(t,n),o=b(),i=0;i<u.length;i++){var a=u[i];o.put(a.getMode(),4),o.put(a.getLength(),B.getLengthInBits(a.getMode(),t)),a.write(o)}var g=0;for(i=0;i<r.length;i++)g+=r[i].dataCount;if(o.getLengthInBits()<=8*g)break}e=t}c(!1,function(){for(var t=0,r=0,e=0;e<8;e+=1){c(!0,e);var n=B.getLostPoint(f);(0==e||t>n)&&(t=n,r=e)}return r}())},f.createTableTag=function(t,r){t=t||2;var e="";e+='<table style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: "+(r=void 0===r?4*t:r)+"px;",e+='">',e+="<tbody>";for(var n=0;n<f.getModuleCount();n+=1){e+="<tr>";for(var o=0;o<f.getModuleCount();o+=1)e+='<td style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: 0px;",e+=" width: "+t+"px;",e+=" height: "+t+"px;",e+=" background-color: ",e+=f.isDark(n,o)?"#000000":"#ffffff",e+=";",e+='"/>';e+="</tr>"}return e+="</tbody>",e+="</table>"},f.createSvgTag=function(t,r,e,n){var o={};"object"==typeof arguments[0]&&(t=(o=arguments[0]).cellSize,r=o.margin,e=o.alt,n=o.title),t=t||2,r=void 0===r?4*t:r,(e="string"==typeof e?{text:e}:e||{}).text=e.text||null,e.id=e.text?e.id||"qrcode-description":null,(n="string"==typeof n?{text:n}:n||{}).text=n.text||null,n.id=n.text?n.id||"qrcode-title":null;var i,a,u,c,g=f.getModuleCount()*t+2*r,l="";for(c="l"+t+",0 0,"+t+" -"+t+",0 0,-"+t+"z ",l+='<svg version="1.1" xmlns="http://www.w3.org/2000/svg"',l+=o.scalable?"":' width="'+g+'px" height="'+g+'px"',l+=' viewBox="0 0 '+g+" "+g+'" ',l+=' preserveAspectRatio="xMinYMin meet"',l+=n.text||e.text?' role="img" aria-labelledby="'+y([n.id,e.id].join(" ").trim())+'"':"",l+=">",l+=n.text?'<title id="'+y(n.id)+'">'+y(n.text)+"</title>":"",l+=e.text?'<description id="'+y(e.id)+'">'+y(e.text)+"</description>":"",l+='<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>',l+='<path d="',a=0;a<f.getModuleCount();a+=1)for(u=a*t+r,i=0;i<f.getModuleCount();i+=1)f.isDark(a,i)&&(l+="M"+(i*t+r)+","+u+c);return l+='" stroke="transparent" fill="black"/>',l+="</svg>"},f.createDataURL=function(t,r){t=t||2,r=void 0===r?4*t:r;var e=f.getModuleCount()*t+2*r,n=r,o=e-r;return I(e,e,function(r,e){if(n<=r&&r<o&&n<=e&&e<o){var i=Math.floor((r-n)/t),a=Math.floor((e-n)/t);return f.isDark(a,i)?0:1}return 1})},f.createImgTag=function(t,r,e){t=t||2,r=void 0===r?4*t:r;var n=f.getModuleCount()*t+2*r,o="";return o+="<img",o+=' src="',o+=f.createDataURL(t,r),o+='"',o+=' width="',o+=n,o+='"',o+=' height="',o+=n,o+='"',e&&(o+=' alt="',o+=y(e),o+='"'),o+="/>"};var y=function(t){for(var r="",e=0;e<t.length;e+=1){var n=t.charAt(e);switch(n){case"<":r+="&lt;";break;case">":r+="&gt;";break;case"&":r+="&amp;";break;case'"':r+="&quot;";break;default:r+=n}}return r};return f.createASCII=function(t,r){if((t=t||1)<2)return function(t){t=void 0===t?2:t;var r,e,n,o,i,a=1*f.getModuleCount()+2*t,u=t,c=a-t,g={"██":"█","█ ":"▀"," █":"▄","  ":" "},l={"██":"▀","█ ":"▀"," █":" ","  ":" "},h="";for(r=0;r<a;r+=2){for(n=Math.floor((r-u)/1),o=Math.floor((r+1-u)/1),e=0;e<a;e+=1)i="█",u<=e&&e<c&&u<=r&&r<c&&f.isDark(n,Math.floor((e-u)/1))&&(i=" "),u<=e&&e<c&&u<=r+1&&r+1<c&&f.isDark(o,Math.floor((e-u)/1))?i+=" ":i+="█",h+=t<1&&r+1>=c?l[i]:g[i];h+="\n"}return a%2&&t>0?h.substring(0,h.length-a-1)+Array(a+1).join("▀"):h.substring(0,h.length-1)}(r);t-=1,r=void 0===r?2*t:r;var e,n,o,i,a=f.getModuleCount()*t+2*r,u=r,c=a-r,g=Array(t+1).join("██"),l=Array(t+1).join("  "),h="",s="";for(e=0;e<a;e+=1){for(o=Math.floor((e-u)/t),s="",n=0;n<a;n+=1)i=1,u<=n&&n<c&&u<=e&&e<c&&f.isDark(o,Math.floor((n-u)/t))&&(i=0),s+=i?g:l;for(o=0;o<t;o+=1)h+=s+"\n"}return h.substring(0,h.length-1)},f.renderTo2dContext=function(t,r){r=r||2;for(var e=f.getModuleCount(),n=0;n<e;n++)for(var o=0;o<e;o++)t.fillStyle=f.isDark(n,o)?"black":"white",t.fillRect(n*r,o*r,r,r)},f};t.stringToBytes=(t.stringToBytesFuncs={default:function(t){for(var r=[],e=0;e<t.length;e+=1){var n=t.charCodeAt(e);r.push(255&n)}return r}}).default,t.createStringToBytes=function(t,r){var e=function(){for(var e=S(t),n=function(){var t=e.read();if(-1==t)throw"eof";return t},o=0,i={};;){var a=e.read();if(-1==a)break;var u=n(),f=n()<<8|n();i[String.fromCharCode(a<<8|u)]=f,o+=1}if(o!=r)throw o+" != "+r;return i}(),n="?".charCodeAt(0);return function(t){for(var r=[],o=0;o<t.length;o+=1){var i=t.charCodeAt(o);if(i<128)r.push(i);else{var a=e[t.charAt(o)];"number"==typeof a?(255&a)==a?r.push(a):(r.push(a>>>8),r.push(255&a)):r.push(n)}}return r}};var r,e,n,o,i,a=1,u=2,f=4,c=8,g={L:1,M:0,Q:3,H:2},l=0,h=1,s=2,v=3,d=4,w=5,p=6,y=7,B=(r=[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]],e=1335,n=7973,i=function(t){for(var r=0;0!=t;)r+=1,t>>>=1;return r},(o={}).getBCHTypeInfo=function(t){for(var r=t<<10;i(r)-i(e)>=0;)r^=e<<i(r)-i(e);return 21522^(t<<10|r)},o.getBCHTypeNumber=function(t){for(var r=t<<12;i(r)-i(n)>=0;)r^=n<<i(r)-i(n);return t<<12|r},o.getPatternPosition=function(t){return r[t-1]},o.getMaskFunction=function(t){switch(t){case l:return function(t,r){return(t+r)%2==0};case h:return function(t,r){return t%2==0};case s:return function(t,r){return r%3==0};case v:return function(t,r){return(t+r)%3==0};case d:return function(t,r){return(Math.floor(t/2)+Math.floor(r/3))%2==0};case w:return function(t,r){return t*r%2+t*r%3==0};case p:return function(t,r){return(t*r%2+t*r%3)%2==0};case y:return function(t,r){return(t*r%3+(t+r)%2)%2==0};default:throw"bad maskPattern:"+t}},o.getErrorCorrectPolynomial=function(t){for(var r=k([1],0),e=0;e<t;e+=1)r=r.multiply(k([1,C.gexp(e)],0));return r},o.getLengthInBits=function(t,r){if(1<=r&&r<10)switch(t){case a:return 10;case u:return 9;case f:case c:return 8;default:throw"mode:"+t}else if(r<27)switch(t){case a:return 12;case u:return 11;case f:return 16;case c:return 10;default:throw"mode:"+t}else{if(!(r<41))throw"type:"+r;switch(t){case a:return 14;case u:return 13;case f:return 16;case c:return 12;default:throw"mode:"+t}}},o.getLostPoint=function(t){for(var r=t.getModuleCount(),e=0,n=0;n<r;n+=1)for(var o=0;o<r;o+=1){for(var i=0,a=t.isDark(n,o),u=-1;u<=1;u+=1)if(!(n+u<0||r<=n+u))for(var f=-1;f<=1;f+=1)o+f<0||r<=o+f||0==u&&0==f||a==t.isDark(n+u,o+f)&&(i+=1);i>5&&(e+=3+i-5)}for(n=0;n<r-1;n+=1)for(o=0;o<r-1;o+=1){var c=0;t.isDark(n,o)&&(c+=1),t.isDark(n+1,o)&&(c+=1),t.isDark(n,o+1)&&(c+=1),t.isDark(n+1,o+1)&&(c+=1),0!=c&&4!=c||(e+=3)}for(n=0;n<r;n+=1)for(o=0;o<r-6;o+=1)t.isDark(n,o)&&!t.isDark(n,o+1)&&t.isDark(n,o+2)&&t.isDark(n,o+3)&&t.isDark(n,o+4)&&!t.isDark(n,o+5)&&t.isDark(n,o+6)&&(e+=40);for(o=0;o<r;o+=1)for(n=0;n<r-6;n+=1)t.isDark(n,o)&&!t.isDark(n+1,o)&&t.isDark(n+2,o)&&t.isDark(n+3,o)&&t.isDark(n+4,o)&&!t.isDark(n+5,o)&&t.isDark(n+6,o)&&(e+=40);var g=0;for(o=0;o<r;o+=1)for(n=0;n<r;n+=1)t.isDark(n,o)&&(g+=1);return e+=Math.abs(100*g/r/r-50)/5*10},o),C=function(){for(var t=new Array(256),r=new Array(256),e=0;e<8;e+=1)t[e]=1<<e;for(e=8;e<256;e+=1)t[e]=t[e-4]^t[e-5]^t[e-6]^t[e-8];for(e=0;e<255;e+=1)r[t[e]]=e;var n={glog:function(t){if(t<1)throw"glog("+t+")";return r[t]},gexp:function(r){for(;r<0;)r+=255;for(;r>=256;)r-=255;return t[r]}};return n}();function k(t,r){if(void 0===t.length)throw t.length+"/"+r;var e=function(){for(var e=0;e<t.length&&0==t[e];)e+=1;for(var n=new Array(t.length-e+r),o=0;o<t.length-e;o+=1)n[o]=t[o+e];return n}(),n={getAt:function(t){return e[t]},getLength:function(){return e.length},multiply:function(t){for(var r=new Array(n.getLength()+t.getLength()-1),e=0;e<n.getLength();e+=1)for(var o=0;o<t.getLength();o+=1)r[e+o]^=C.gexp(C.glog(n.getAt(e))+C.glog(t.getAt(o)));return k(r,0)},mod:function(t){if(n.getLength()-t.getLength()<0)return n;for(var r=C.glog(n.getAt(0))-C.glog(t.getAt(0)),e=new Array(n.getLength()),o=0;o<n.getLength();o+=1)e[o]=n.getAt(o);for(o=0;o<t.getLength();o+=1)e[o]^=C.gexp(C.glog(t.getAt(o))+r);return k(e,0).mod(t)}};return n}var A=function(){var t=[[1,26,19],[1,26,16],[1,26,13],[1,26,9],[1,44,34],[1,44,28],[1,44,22],[1,44,16],[1,70,55],[1,70,44],[2,35,17],[2,35,13],[1,100,80],[2,50,32],[2,50,24],[4,25,9],[1,134,108],[2,67,43],[2,33,15,2,34,16],[2,33,11,2,34,12],[2,86,68],[4,43,27],[4,43,19],[4,43,15],[2,98,78],[4,49,31],[2,32,14,4,33,15],[4,39,13,1,40,14],[2,121,97],[2,60,38,2,61,39],[4,40,18,2,41,19],[4,40,14,2,41,15],[2,146,116],[3,58,36,2,59,37],[4,36,16,4,37,17],[4,36,12,4,37,13],[2,86,68,2,87,69],[4,69,43,1,70,44],[6,43,19,2,44,20],[6,43,15,2,44,16],[4,101,81],[1,80,50,4,81,51],[4,50,22,4,51,23],[3,36,12,8,37,13],[2,116,92,2,117,93],[6,58,36,2,59,37],[4,46,20,6,47,21],[7,42,14,4,43,15],[4,133,107],[8,59,37,1,60,38],[8,44,20,4,45,21],[12,33,11,4,34,12],[3,145,115,1,146,116],[4,64,40,5,65,41],[11,36,16,5,37,17],[11,36,12,5,37,13],[5,109,87,1,110,88],[5,65,41,5,66,42],[5,54,24,7,55,25],[11,36,12,7,37,13],[5,122,98,1,123,99],[7,73,45,3,74,46],[15,43,19,2,44,20],[3,45,15,13,46,16],[1,135,107,5,136,108],[10,74,46,1,75,47],[1,50,22,15,51,23],[2,42,14,17,43,15],[5,150,120,1,151,121],[9,69,43,4,70,44],[17,50,22,1,51,23],[2,42,14,19,43,15],[3,141,113,4,142,114],[3,70,44,11,71,45],[17,47,21,4,48,22],[9,39,13,16,40,14],[3,135,107,5,136,108],[3,67,41,13,68,42],[15,54,24,5,55,25],[15,43,15,10,44,16],[4,144,116,4,145,117],[17,68,42],[17,50,22,6,51,23],[19,46,16,6,47,17],[2,139,111,7,140,112],[17,74,46],[7,54,24,16,55,25],[34,37,13],[4,151,121,5,152,122],[4,75,47,14,76,48],[11,54,24,14,55,25],[16,45,15,14,46,16],[6,147,117,4,148,118],[6,73,45,14,74,46],[11,54,24,16,55,25],[30,46,16,2,47,17],[8,132,106,4,133,107],[8,75,47,13,76,48],[7,54,24,22,55,25],[22,45,15,13,46,16],[10,142,114,2,143,115],[19,74,46,4,75,47],[28,50,22,6,51,23],[33,46,16,4,47,17],[8,152,122,4,153,123],[22,73,45,3,74,46],[8,53,23,26,54,24],[12,45,15,28,46,16],[3,147,117,10,148,118],[3,73,45,23,74,46],[4,54,24,31,55,25],[11,45,15,31,46,16],[7,146,116,7,147,117],[21,73,45,7,74,46],[1,53,23,37,54,24],[19,45,15,26,46,16],[5,145,115,10,146,116],[19,75,47,10,76,48],[15,54,24,25,55,25],[23,45,15,25,46,16],[13,145,115,3,146,116],[2,74,46,29,75,47],[42,54,24,1,55,25],[23,45,15,28,46,16],[17,145,115],[10,74,46,23,75,47],[10,54,24,35,55,25],[19,45,15,35,46,16],[17,145,115,1,146,116],[14,74,46,21,75,47],[29,54,24,19,55,25],[11,45,15,46,46,16],[13,145,115,6,146,116],[14,74,46,23,75,47],[44,54,24,7,55,25],[59,46,16,1,47,17],[12,151,121,7,152,122],[12,75,47,26,76,48],[39,54,24,14,55,25],[22,45,15,41,46,16],[6,151,121,14,152,122],[6,75,47,34,76,48],[46,54,24,10,55,25],[2,45,15,64,46,16],[17,152,122,4,153,123],[29,74,46,14,75,47],[49,54,24,10,55,25],[24,45,15,46,46,16],[4,152,122,18,153,123],[13,74,46,32,75,47],[48,54,24,14,55,25],[42,45,15,32,46,16],[20,147,117,4,148,118],[40,75,47,7,76,48],[43,54,24,22,55,25],[10,45,15,67,46,16],[19,148,118,6,149,119],[18,75,47,31,76,48],[34,54,24,34,55,25],[20,45,15,61,46,16]],r=function(t,r){var e={};return e.totalCount=t,e.dataCount=r,e},e={};return e.getRSBlocks=function(e,n){var o=function(r,e){switch(e){case g.L:return t[4*(r-1)+0];case g.M:return t[4*(r-1)+1];case g.Q:return t[4*(r-1)+2];case g.H:return t[4*(r-1)+3];default:return}}(e,n);if(void 0===o)throw"bad rs block @ typeNumber:"+e+"/errorCorrectionLevel:"+n;for(var i=o.length/3,a=[],u=0;u<i;u+=1)for(var f=o[3*u+0],c=o[3*u+1],l=o[3*u+2],h=0;h<f;h+=1)a.push(r(c,l));return a},e}(),b=function(){var t=[],r=0,e={getBuffer:function(){return t},getAt:function(r){var e=Math.floor(r/8);return 1==(t[e]>>>7-r%8&1)},put:function(t,r){for(var n=0;n<r;n+=1)e.putBit(1==(t>>>r-n-1&1))},getLengthInBits:function(){return r},putBit:function(e){var n=Math.floor(r/8);t.length<=n&&t.push(0),e&&(t[n]|=128>>>r%8),r+=1}};return e},M=function(t){var r=a,e=t,n={getMode:function(){return r},getLength:function(t){return e.length},write:function(t){for(var r=e,n=0;n+2<r.length;)t.put(o(r.substring(n,n+3)),10),n+=3;n<r.length&&(r.length-n==1?t.put(o(r.substring(n,n+1)),4):r.length-n==2&&t.put(o(r.substring(n,n+2)),7))}},o=function(t){for(var r=0,e=0;e<t.length;e+=1)r=10*r+i(t.charAt(e));return r},i=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-"0".charCodeAt(0);throw"illegal char :"+t};return n},x=function(t){var r=u,e=t,n={getMode:function(){return r},getLength:function(t){return e.length},write:function(t){for(var r=e,n=0;n+1<r.length;)t.put(45*o(r.charAt(n))+o(r.charAt(n+1)),11),n+=2;n<r.length&&t.put(o(r.charAt(n)),6)}},o=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-"0".charCodeAt(0);if("A"<=t&&t<="Z")return t.charCodeAt(0)-"A".charCodeAt(0)+10;switch(t){case" ":return 36;case"$":return 37;case"%":return 38;case"*":return 39;case"+":return 40;case"-":return 41;case".":return 42;case"/":return 43;case":":return 44;default:throw"illegal char :"+t}};return n},m=function(r){var e=f,n=t.stringToBytes(r),o={getMode:function(){return e},getLength:function(t){return n.length},write:function(t){for(var r=0;r<n.length;r+=1)t.put(n[r],8)}};return o},L=function(r){var e=c,n=t.stringToBytesFuncs.SJIS;if(!n)throw"sjis not supported.";!function(){var t=n("友");if(2!=t.length||38726!=(t[0]<<8|t[1]))throw"sjis not supported."}();var o=n(r),i={getMode:function(){return e},getLength:function(t){return~~(o.length/2)},write:function(t){for(var r=o,e=0;e+1<r.length;){var n=(255&r[e])<<8|255&r[e+1];if(33088<=n&&n<=40956)n-=33088;else{if(!(57408<=n&&n<=60351))throw"illegal char at "+(e+1)+"/"+n;n-=49472}n=192*(n>>>8&255)+(255&n),t.put(n,13),e+=2}if(e<r.length)throw"illegal char at "+(e+1)}};return i},D=function(){var t=[],r={writeByte:function(r){t.push(255&r)},writeShort:function(t){r.writeByte(t),r.writeByte(t>>>8)},writeBytes:function(t,e,n){e=e||0,n=n||t.length;for(var o=0;o<n;o+=1)r.writeByte(t[o+e])},writeString:function(t){for(var e=0;e<t.length;e+=1)r.writeByte(t.charCodeAt(e))},toByteArray:function(){return t},toString:function(){var r="";r+="[";for(var e=0;e<t.length;e+=1)e>0&&(r+=","),r+=t[e];return r+="]"}};return r},S=function(t){var r=t,e=0,n=0,o=0,i={read:function(){for(;o<8;){if(e>=r.length){if(0==o)return-1;throw"unexpected end of file./"+o}var t=r.charAt(e);if(e+=1,"="==t)return o=0,-1;t.match(/^\s$/)||(n=n<<6|a(t.charCodeAt(0)),o+=6)}var i=n>>>o-8&255;return o-=8,i}},a=function(t){if(65<=t&&t<=90)return t-65;if(97<=t&&t<=122)return t-97+26;if(48<=t&&t<=57)return t-48+52;if(43==t)return 62;if(47==t)return 63;throw"c:"+t};return i},I=function(t,r,e){for(var n=function(t,r){var e=t,n=r,o=new Array(t*r),i={setPixel:function(t,r,n){o[r*e+t]=n},write:function(t){t.writeString("GIF87a"),t.writeShort(e),t.writeShort(n),t.writeByte(128),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(255),t.writeByte(255),t.writeByte(255),t.writeString(","),t.writeShort(0),t.writeShort(0),t.writeShort(e),t.writeShort(n),t.writeByte(0);var r=a(2);t.writeByte(2);for(var o=0;r.length-o>255;)t.writeByte(255),t.writeBytes(r,o,255),o+=255;t.writeByte(r.length-o),t.writeBytes(r,o,r.length-o),t.writeByte(0),t.writeString(";")}},a=function(t){for(var r=1<<t,e=1+(1<<t),n=t+1,i=u(),a=0;a<r;a+=1)i.add(String.fromCharCode(a));i.add(String.fromCharCode(r)),i.add(String.fromCharCode(e));var f,c,g,l=D(),h=(f=l,c=0,g=0,{write:function(t,r){if(t>>>r!=0)throw"length over";for(;c+r>=8;)f.writeByte(255&(t<<c|g)),r-=8-c,t>>>=8-c,g=0,c=0;g|=t<<c,c+=r},flush:function(){c>0&&f.writeByte(g)}});h.write(r,n);var s=0,v=String.fromCharCode(o[s]);for(s+=1;s<o.length;){var d=String.fromCharCode(o[s]);s+=1,i.contains(v+d)?v+=d:(h.write(i.indexOf(v),n),i.size()<4095&&(i.size()==1<<n&&(n+=1),i.add(v+d)),v=d)}return h.write(i.indexOf(v),n),h.write(e,n),h.flush(),l.toByteArray()},u=function(){var t={},r=0,e={add:function(n){if(e.contains(n))throw"dup key:"+n;t[n]=r,r+=1},size:function(){return r},indexOf:function(r){return t[r]},contains:function(r){return void 0!==t[r]}};return e};return i}(t,r),o=0;o<r;o+=1)for(var i=0;i<t;i+=1)n.setPixel(i,o,e(i,o));var a=D();n.write(a);for(var u=function(){var t=0,r=0,e=0,n="",o={},i=function(t){n+=String.fromCharCode(a(63&t))},a=function(t){if(t<0);else{if(t<26)return 65+t;if(t<52)return t-26+97;if(t<62)return t-52+48;if(62==t)return 43;if(63==t)return 47}throw"n:"+t};return o.writeByte=function(n){for(t=t<<8|255&n,r+=8,e+=1;r>=6;)i(t>>>r-6),r-=6},o.flush=function(){if(r>0&&(i(t<<6-r),t=0,r=0),e%3!=0)for(var o=3-e%3,a=0;a<o;a+=1)n+="="},o.toString=function(){return n},o}(),f=a.toByteArray(),c=0;c<f.length;c+=1)u.writeByte(f[c]);return u.flush(),"data:image/gif;base64,"+u};return t}();qrcode.stringToBytesFuncs["UTF-8"]=function(t){return function(t){for(var r=[],e=0;e<t.length;e++){var n=t.charCodeAt(e);n<128?r.push(n):n<2048?r.push(192|n>>6,128|63&n):n<55296||n>=57344?r.push(224|n>>12,128|n>>6&63,128|63&n):(e++,n=65536+((1023&n)<<10|1023&t.charCodeAt(e)),r.push(240|n>>18,128|n>>12&63,128|n>>6&63,128|63&n))}return r}(t)},function(t){"function"==typeof define&&define.amd?define([],t):"object"==typeof exports&&(module.exports=t())}(function(){return qrcode});

/* ===================== atualiza.js ===================== */
/* Versão do app e atualização. O app inteiro fica guardado no aparelho, então ele abre sem internet. De 5 em 5 minutos pergunta ao GitHub se mudou:
   se mudou, baixa tudo por trás, confere arquivo por arquivo e só então avisa na tela. Quem está usando escolhe a hora de tocar em Atualizar. */
(function (raiz) {
  'use strict';
  const ouvintes = new Set(), avisa = () => { for (const f of ouvintes) f(); }, V = { atual: '2026-12-23 14:06' }; let nova = false, falha = '', reg = null, pedido = null, aplicando = false;
  addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); pedido = ev; avisa(); }); addEventListener('appinstalled', () => { pedido = null; avisa(); });
  const achou = () => { if (!nova) { nova = true; falha = ''; avisa(); } };
  function olha(w) { if (!w) return; const v = () => { if (w.state === 'installed' && navigator.serviceWorker.controller) achou(); }; w.addEventListener('statechange', v); v(); }
  async function liga() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.addEventListener('message', ev => { if (ev.data && ev.data.falha) { falha = ev.data.falha; avisa(); } });
    /* outra janela do mesmo aparelho pode ter atualizado: aqui só avisa, para não recarregar em cima de quem está digitando */
    const tinha = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (aplicando) location.reload(); else if (tinha) achou(); });
    try { reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); } catch (e) { return; }
    if (reg.waiting) achou(); olha(reg.installing); reg.addEventListener('updatefound', () => olha(reg.installing));
    const ve = () => { if (navigator.onLine !== false) reg.update().catch(() => {}); }; setInterval(ve, 5 * 60000); addEventListener('online', ve); document.addEventListener('visibilitychange', () => { if (!document.hidden) ve(); });
  }
  Object.assign(V, {
    nova: () => nova, falha: () => falha, ouvir: f => ouvintes.add(f),
    async aplica() { aplicando = true; if (reg && !reg.waiting) await V.procura(); if (reg && reg.waiting) { reg.waiting.postMessage('assume'); setTimeout(() => location.reload(), 4000); } else location.reload(); },
    async procura() { if (!reg) return 'erro'; falha = ''; try { await reg.update(); } catch (e) { return falha ? 'falha' : 'erro'; } for (let k = 0; k < 60; k++) { if (nova || reg.waiting) { achou(); return 'nova'; } if (falha) return 'falha'; if (!reg.installing) return 'igual'; await new Promise(r => setTimeout(r, 250)); } return 'igual'; },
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
    lapis: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>', certo: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', alerta: '<path d="M12 4L2.5 20h19z"/><path d="M12 10v4.5"/><path d="M12 17.3v.1"/>', relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>', pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>', cadeado: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>', pulso: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    mais: '<path d="M12 5v14M5 12h14"/>', fecha: '<path d="M6 6l12 12M18 6L6 18"/>', lupa: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', seta: '<path d="M9 6l6 6-6 6"/>', apaga: '<path d="M21 5H9l-6 7 6 7h12z"/><path d="M17 9.5l-5 5M12 9.5l5 5"/>', prato: '<path d="M7 3v7a3 3 0 006 0V3M10 13v8M10 3v5"/><path d="M18 3c-1.7 1.5-2.5 4-2.5 7H18v11"/>', desliga: '<path d="M12 3v7"/><path d="M6.3 6.3a9 9 0 1011.4 0"/>',
    nuvem: '<path d="M7 18.5h10.2a4 4 0 00.6-7.95A6 6 0 006.4 9.6 4.5 4.5 0 007 18.5z"/><path d="M4 4l16 16"/>', novo: '<path d="M20 12a8 8 0 11-2.5-5.8L20 8.5"/><path d="M20 3.5v5h-5"/>', elo: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1.2-1.2"/>'
  };
  const ic = (n, c) => `<svg class="ic ${c || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${T[n]}</svg>`;
  const logo = c => `<svg class="logo ${c || ''}" viewBox="0 0 898.8 102.1" role="img" aria-label="Vitalbor"><use href="#vb-logo"/></svg>`;
  const letra = id => { const t = R.turnoPorId(id); return `<i class="letra t${id}">${t ? t.letra : '?'}</i>`; };
  const turnoDe = s => R.turnoPorId(s.turno_id), nomeCurto = n => { const p = String(n || '').split(' '); return p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : p[0]; };

  /* ---------- estado da tela ---------- */
  const U = { tela: 'inicial', turno: null, operador: null, busca: '', ordem: null, c: null, maq: null, enc: null, m: null, tec: null, filtro: null, veioDe: 'modo', lg: { link: '', cod: '', erro: '', indo: false } };
  const memo = { le: k => { try { return localStorage.getItem('vb-term-tela:' + k); } catch (e) { return null; } }, grava: (k, v) => { try { v == null ? localStorage.removeItem('vb-term-tela:' + k) : localStorage.setItem('vb-term-tela:' + k, v); } catch (e) { /* segue sem lembrar */ } } };
  const INTERVALO = () => (B.tabela('config_impressao')[0] || {}).intervalo_apontamento_min || 60;
  const ordem = num => B.tabela('ordens_producao').find(o => o.op === num), operadores = () => B.tabela('operadores');

  /* ---------- leitura de uma injetora ---------- */
  const ROTULO = { bom: 'Produzindo bem', medio: 'Produção média', baixo: 'Produção baixa', calc: 'Começou agora', almoco: 'Em almoço', aguardando: 'Chamou o responsável', manutencao: 'Em manutenção', parada: 'Parada' };
  const ICONE = { bom: 'certo', medio: 'alerta', baixo: 'alerta', calc: 'relogio', almoco: 'pausa', aguardando: 'sino', manutencao: 'chave', parada: 'desliga' };
  function le(id) {
    const e = B.visao(id), t = B.agora(), s = R.rodando(e), pausadas = R.pausadas(e), chamados = e.chamados.filter(c => c.status === 'pendente'), conserto = e.manutencoes_maquina.find(m => !m.finalizado_em) || null;
    const q = { id, nome: e.maquina, e, t, s, pausadas, chamado: chamados[chamados.length - 1] || null, conserto, tot: null, pct: null, desde: null };
    const quem = s || pausadas[pausadas.length - 1]; if (quem) { q.tot = R.totais(e, quem.id); q.pct = q.tot.esperado > 0 ? Math.round(q.tot.injetadas / q.tot.esperado * 100) : null; } q.quem = quem || null;
    if (conserto || e.situacao_manual === 'manutencao') { q.st = 'manutencao'; q.desde = conserto ? R.ms(conserto.iniciado_em) : null; }
    else if (!s && pausadas.length && pausadas.every(p => faltaEncerrar(p, t))) { q.st = 'parada'; q.desde = Math.max(...pausadas.map(p => R.ms(p.pausada_em))); q.rotulo = 'Falta encerrar o turno'; return q; }
    else if (!s && pausadas.length) { q.st = 'almoco'; q.desde = Math.max(...pausadas.map(p => R.ms(p.pausada_em))); }
    else if (!s) q.st = 'parada';
    else if (q.chamado) { q.st = 'aguardando'; q.desde = R.ms(q.chamado.criado_em); }
    else { q.st = X.zona(q.pct); q.desde = s.trechos[s.trechos.length - 1].i; }
    q.rotulo = q.st === 'almoco' ? 'Em ' + nomeRef(quem) : q.st === 'calc' && !(s.meta_hora > 0) ? 'Produzindo, sem meta' : q.st === 'calc' && t - q.desde > 70 * MIN ? 'Sem contagem ainda' : ROTULO[q.st]; return q;
  }
  /* ---------- refeição ----------
     É a pausa em que a pessoa sai da injetora. Está feita quando ela voltou a produzir depois. O nome é o que o Admin deu: almoço, refeição, janta */
  const minutoDe = (s, t) => Math.floor((t - R.diaDe(s)) / MIN), fez = (s, p) => s.trechos.some((x, i) => i && minutoDe(s, x.i) >= p.de - 30), proxRefeicao = (s, m) => turnoDe(s).refeicoes.find(p => m < p.ate && !fez(s, p)) || null;
  /* a refeição de quem está parado, ou a próxima de quem está produzindo. Depois da última, continua sendo ela */
  const refeicaoDe = (s, t) => { const l = turnoDe(s).refeicoes; return proxRefeicao(s, minutoDe(s, t || R.ms(s.pausada_em) || B.agora())) || l[l.length - 1] || null; }, nomeRef = (s, t) => { const p = refeicaoDe(s, t); return p ? p.nome.toLowerCase() : 'pausa'; };
  const fem = n => /(ção|são|dade|gem|a)$/i.test(String(n).trim().split(/\s+/)[0]), oA = (n, masc, femi) => `${fem(n) ? femi : masc} ${n.toLowerCase()}`;
  /* quem parou e não volta mais: o turno acabou, ou já fez a refeição e está na última hora. Só falta encerrar */
  const passou = (s, t) => Math.round((t - R.fimDoTurno(s)) / MIN), jaComeu = s => turnoDe(s).refeicoes.every(p => fez(s, p));
  const faltaEncerrar = (s, t) => s.situacao === 'pausada' && (passou(s, t) >= 0 || (passou(s, t) >= -45 && jaComeu(s)));
  const abertasDe = opId => B.maquinas().flatMap(m => { const e = B.visao(m.id); return e.producoes_ativas.filter(s => s.operador_id === opId).map(s => ({ maq: m.id, nome: m.nome, s, livre: !R.rodando(e) })); });
  const outraNaMaquina = (e, s) => e.producoes_ativas.filter(p => p.id !== s.id);

  /* ---------- horários: saem dos turnos do Admin ---------- */
  function turnosDeAgora(t) { const m = Math.floor((t - R.meiaNoite(t)) / MIN); return R.TURNOS.filter(x => (m >= x.entra && m < x.sai) || (m + 1440 >= x.entra && m + 1440 < x.sai)); }
  function turnoSugerido(t, menos) { const l = turnosDeAgora(t).filter(x => x.id !== menos); return (l[l.length - 1] || R.TURNOS.find(x => x.id !== menos) || R.TURNOS[0]).id; }
  /* tem outro turno trabalhando na hora desta refeição, e que ainda não parou para a dele? É ele quem cobre */
  const temQuemCubra = (tu, r) => R.TURNOS.some(x => x.id !== tu.id && [-1440, 0, 1440].some(k => x.entra + k <= r.de && x.sai + k >= r.ate && !x.refeicoes.some(p => p.de + k < r.ate)));
  function aviso(q) {
    const s = q.s; if (!s) return null; const tu = turnoDe(s), m = minutoDe(s, q.t), fim = R.fimDoTurno(s), r = proxRefeicao(s, m), pend = q.pausadas.find(p => faltaEncerrar(p, q.t)), das = p => `das ${hmin(p.de)} às ${hmin(p.ate)}`;
    /* quem está em pausa nesta injetora e a hora em que volta */
    const volta = q.pausadas.filter(p => !faltaEncerrar(p, q.t)).map(p => { const x = refeicaoDe(p); return x && { p, x, t: R.diaDe(p) + x.ate * MIN }; }).filter(Boolean);
    if (m >= tu.sai) return { tom: 'forte', txt: `O ${tu.nome} acabou às ${hmd(fim)}. O que passar disso é hora extra.`, bt: 'Encerrar turno', ac: 'encerrar' };
    const rende = !r && volta.find(v => R.fimDoTurno(v.p) > fim && q.t >= v.t - 5 * MIN && fim - v.t <= 60 * MIN);
    if (rende) return { tom: 'forte', txt: `${primeiro(rende.p.operador)} volta ${oA(rende.x.nome, 'do', 'da')} às ${hm(rende.t)}. Encerre a sua até ${hmin(tu.sai)}.`, bt: 'Encerrar turno', ac: 'encerrar' };
    const v = r && m >= r.de - 10 && volta.find(x => q.t >= x.t); if (v) return { tom: 'forte', txt: `${primeiro(v.p.operador)} já voltou ${oA(v.x.nome, 'do', 'da')}. ${v.x.nome === r.nome ? (fem(r.nome) ? 'A sua' : 'O seu') : oA(r.nome, 'Seu', 'Sua')} é ${das(r)}: passe a máquina.`, bt: `Parar para ${oA(r.nome, 'o', 'a')}`, ac: 'trocar', para: v.p.id };
    if (r && m >= r.de - 5) return temQuemCubra(tu, r) ? { tom: 'forte', txt: `${oA(r.nome, 'Seu', 'Sua')} é ${das(r)}. Passe a máquina para outra pessoa.`, ac: 'trocar' } : { tom: 'forte', txt: `${oA(r.nome, 'Seu', 'Sua')} é ${das(r)}.`, bt: `Parar para ${oA(r.nome, 'o', 'a')}`, ac: 'pausar' };
    if (pend) return { tom: 'forte cobra', txt: `Falta encerrar o turno de ${primeiro(pend.operador)}, que parou às ${hmd(R.ms(pend.pausada_em))}.`, bt: 'Encerrar', ac: 'falta-enc', id: pend.id };
    const cafe = tu.cafes.find(p => m >= p.de && m < p.ate); if (cafe) return { tom: 'leve', txt: `${cafe.nome} até ${hmin(cafe.ate)}. Esses ${cafe.ate - cafe.de} minutos não contam na sua meta.` };
    if (r && r.de - m <= 90) return { tom: 'leve', txt: `${oA(r.nome, 'Seu', 'Sua')} é ${das(r)}.` };
    return { tom: 'leve', txt: `${tu.nome} até ${hmin(tu.sai)}.` };
  }

  /* ---------- telas ---------- */
  const cab = (tit, sobre, volta, extra) => `<header class="cab"><button class="volta" data-ac="${volta || 'voltar'}" aria-label="Voltar">${ic('volta')}</button><div class="cab-tx">${sobre ? `<span class="passo">${sobre}</span>` : ''}<h1>${tit}</h1></div>${extra || ''}</header>`;
  const pausasTx = l => l.map(p => `${esc(p.nome)} das ${hmin(p.de)} às ${hmin(p.ate)}`).join(', ');
  const TELAS = {
    inicial() {
      const t = B.agora(), d = new Date(t), dia = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }), tn = turnosDeAgora(t), meu = memo.le('maq'), q = meu ? le(meu) : null;
      return `<section class="tela inicial"><div class="ini-centro"><div class="arte" aria-hidden="true"><i></i><i></i><i></i></div>${logo('grande')}<h1>Terminal de Produção</h1><button class="bt primario enorme" data-ac="iniciar">Iniciar</button>${V.instalavel() ? `<button class="bt instalar" data-ac="instalar">${ic('baixar')}Instalar neste aparelho</button>` : ''}</div>${q && q.quem ? `<button class="retoma t${q.quem.turno_id}" data-ac="abre-maq" data-id="${q.id}">${letra(q.quem.turno_id)}<span><b>${esc(q.nome)}</b>${esc(q.quem.operador)}, ${q.s ? 'produzindo' : 'em pausa'}</span>${ic('seta')}</button>` : ''}
      <footer class="ini-pe"><span>${esc(dia)}, <b data-v="hora">${hm(t)}</b></span><span class="ini-turnos">${tn.map(x => `${letra(x.id)} ${x.nome} até ${hmin(x.sai)}`).join('<em></em>')}</span></footer></section>`;
    },
    modo() {
      const qs = B.maquinas().map(m => le(m.id)), rod = qs.filter(q => q.s).length, ch = qs.filter(q => q.chamado).length, fe = esquecidos().length;
      return `<section class="tela">${cab('Como você quer entrar?', '', 'inicio')}<div class="modos">
        <button class="modo dest" data-ac="modo-operador">${ic('pessoa', 'g')}<b>Operador</b><span>Apontar a produção na injetora</span></button>
        <button class="modo" data-ac="modo-aovivo">${ic('pulso', 'g')}<b>Máquinas ao vivo</b><span>${rod} de ${qs.length} em uso agora</span><em class="pontos">${qs.map(q => `<i class="s-${q.st}" title="${esc(q.nome)}"></i>`).join('')}</em></button>
        <button class="modo" data-ac="modo-resp">${ic('chave', 'g')}<b>Responsável</b><span>${ch ? plural(ch, 'chamado aberto', 'chamados abertos') : fe ? '' : 'Nenhum chamado aberto'}${ch && fe ? ', ' : ''}${fe ? plural(fe, 'turno sem encerrar', 'turnos sem encerrar') : ''}</span></button>
        <button class="modo" data-ac="modo-admin">${ic('cadeado', 'g')}<b>Admin</b><span>Cadastros, histórico e planilha</span></button></div></section>`;
    },
    turno() {
      const ag = turnosDeAgora(B.agora()).map(x => x.id);
      return `<section class="tela">${cab('Qual é o seu turno?', 'Passo 1 de 3')}<div class="turnos" data-n="${R.TURNOS.length}">${R.TURNOS.map(t => `<button class="turno t${t.id}${ag.includes(t.id) ? ' agora' : ''}" data-ac="turno" data-id="${t.id}"><i class="tu-letra">${t.letra}</i><span class="tu-tx"><b>${t.horario}</b><span>${pausasTx(t.refeicoes) || 'Sem parada para refeição'}</span><span>${pausasTx(t.cafes) || 'Sem café'}, ${t.carga} por semana</span></span>${ag.includes(t.id) ? '<em>agora</em>' : ''}</button>`).join('')}</div></section>`;
    },
    operador() {
      const t = R.turnoPorId(U.turno);
      return `<section class="tela">${cab('Quem vai operar?', `Passo 2 de 3, ${t.nome}`)}<div class="lista" data-rola="op">${operadores().filter(o => o.turno_id === U.turno).sort((a, b) => a.nome.localeCompare(b.nome)).map(o => itemOperador(o, 'operador')).join('') || semCadastro(`Nenhum operador do ${t.nome} no cadastro.`, 'Operadores', 'Equipe')}</div></section>`;
    },
    op() {
      const f = U.busca.trim().toLowerCase(), l = B.tabela('ordens_producao').filter(o => o.status === 'aberta' && (!f || o.op.toLowerCase().includes(f) || o.peca.toLowerCase().includes(f))).sort((a, b) => a.op.localeCompare(b.op));
      return `<section class="tela">${cab('Qual ordem de produção?', `Passo 3 de 3, ${esc(U.operador.nome)}`)}<label class="busca">${ic('lupa')}<input id="busca-op" type="search" placeholder="Número da OP ou peça" autocomplete="off" value="${esc(U.busca)}"></label><div class="lista" data-rola="ops">${l.map(o => `<button class="item" data-ac="op" data-id="${esc(o.op)}"><span class="op-num">${esc(o.op)}</span><span class="it-tx"><b>${esc(o.peca)}</b><span>${esc(o.materia_prima)}, ${o.cavidades} cavidades</span></span><span class="it-fim"><b>${int(Math.max(0, o.qtd_restante))}</b><span>faltam</span></span>${ic('seta')}</button>`).join('') || (f ? '<p class="vazio">Nenhuma OP aberta com esse número.</p>' : semCadastro('Nenhuma ordem de produção aberta.', 'Ordens', 'Ordens'))}</div></section>`;
    },
    confirmar() {
      const o = U.ordem, c = U.c, tu = R.turnoPorId(U.operador.turno_id), t = B.agora(), fora = R.foraDoHorario(tu.id, t, t), fixo = !!c.de, q = c.maq ? le(c.maq) : null, ocup = q && q.s;
      return `<section class="tela conf t${tu.id}">${cab('Confira antes de começar', fixo ? `${esc(q.nome)}, no lugar de ${esc(primeiro(c.de))}` : `OP ${esc(o.op)}`)}<div class="rolagem" data-rola="conf">
        <div class="conf-quem">${letra(tu.id)}<span><b>${esc(U.operador.nome)}</b>${tu.nome}, ${tu.horario}</span></div>
        <div class="conf-peca"><span class="op-num">${esc(o.op)}</span><b>${esc(o.peca)}</b><dl><div><dt>Matéria-prima</dt><dd>${esc(o.materia_prima)}</dd></div><div><dt>Cavidades</dt><dd>${c.cav}</dd></div><div><dt>Meta por hora</dt><dd>${int(o.meta_hora)} injetadas</dd></div><div><dt>Falta produzir</dt><dd>${int(Math.max(0, o.qtd_restante))} peças</dd></div></dl></div>
        ${fora.antes > 10 || fora.depois > 10 ? `<p class="nota atencao">${ic('relogio')}<span>Fora do horário do ${tu.nome} (${tu.horario}). O tempo de fora vai marcado como hora extra.</span></p>` : ''}
        ${fixo ? `<p class="nota">${ic('troca')}<span>A produção de ${esc(primeiro(c.de))} ficou em pausa, guardada. Esta começa do zero, no nome de ${esc(primeiro(U.operador.nome))}.</span></p>` : `<h2>Em qual injetora?</h2><div class="escolhas">${B.maquinas().map(m => { const z = le(m.id); return `<button class="escolha${c.maq === m.id ? ' sel' : ''}${z.s ? ' ocupada' : ''}" data-ac="maq" data-id="${m.id}">${esc(m.nome)}${z.s ? `<span>${esc(primeiro(z.s.operador))}</span>` : ''}</button>`; }).join('')}</div>`}
        ${ocup ? `<p class="nota atencao">${ic('alerta')}<span>${esc(q.nome)} está com ${esc(q.s.operador)}. Para assumir, abra essa produção e toque em Trocar operador.</span><button class="bt" data-ac="abre-maq" data-id="${q.id}">Abrir</button></p>` : ''}
        <h2>O que está na máquina?</h2><div class="campos">
          <button class="campo" data-ac="tec" data-campo="kg"><span>Borracha</span><b>${c.kg == null ? '<em>pesar</em>' : kg(c.kg)}</b></button>
          <button class="campo" data-ac="tec" data-campo="lote"><span>Lote da borracha</span><b>${c.lote ? esc(c.lote) : '<em>informar</em>'}</b></button>
          <button class="campo" data-ac="tec" data-campo="arame"><span>Lote do arame</span><b>${c.arame ? esc(c.arame) : '<em>informar</em>'}</b></button></div>
        ${fixo ? `<p class="dica">${esc(primeiro(c.de))} deixou ${kg(c.deixou)} e os mesmos lotes. Só mude se estiver diferente na máquina.</p>` : ''}</div>
        <div class="pe"><button class="bt primario grande" data-ac="comecar" ${ocup ? 'disabled' : ''}>${ic('roda')}Começar produção</button></div></section>`;
    },
    producao() {
      const q = le(U.maq), e = q.e, s = q.quem; if (!s) { U.tela = 'inicial'; memo.grava('maq', null); return TELAS.inicial(); }
      const o = ordem(s.op) || {}, viva = !!q.s, tot = q.tot, z = X.zona(q.pct), av = aviso(q), hh = R.casas(e, s.id, s.trechos, INTERVALO()), pct = o.qtd_total ? Math.min(100, Math.max(0, Math.round((1 - o.qtd_restante / o.qtd_total) * 100))) : 0;
      const muitos = e.producoes_ativas.length > 1, mnt = R.tempoConserto(e, s, q.t), passar = av && av.ac === 'trocar';
      const abas = e.producoes_ativas.slice().sort((a, b) => a.trechos[0].i - b.trechos[0].i).map(p => { const v = p.situacao === 'rodando', tp = R.totais(e, p.id), fe = faltaEncerrar(p, q.t); return `<button class="aba t${p.turno_id}${v ? ' viva' : fe ? ' falta' : passar && av.para === p.id ? ' chama' : ''}" ${v ? 'aria-current="true"' : fe ? `data-ac="falta" data-id="${p.id}"` : `data-ac="trocar" data-para="${p.id}"`}>${letra(p.turno_id)}<span class="aba-tx"><b>${esc(muitos ? primeiro(p.operador) : nomeCurto(p.operador))}</b><span>${v ? 'produzindo' : fe ? '<em>falta</em> encerrar' : `${esc(nomeRef(p))} <em>há</em> <i data-v="ha" data-de="${R.ms(p.pausada_em)}">${dur(q.t - R.ms(p.pausada_em))}</i>`}</span></span><span class="aba-n">${int(tp.injetadas)}<small>inj</small></span></button>`; }).join('');
      return `<section class="tela prod t${s.turno_id}${viva ? '' : ' em-pausa'}${q.conserto ? ' em-conserto' : ''}${q.chamado && viva ? ' chamando' : ''}" data-zona="${viva ? z : 'almoco'}">
        <header class="prod-cab"><button class="volta" data-ac="inicio" aria-label="Início">${ic('casa')}</button><div class="prod-maq"><b>${esc(q.nome)}</b><span>${esc(s.peca)}, OP ${esc(s.op)}, ${esc(s.material)}</span></div><button class="chip" data-ac="tec" data-campo="cav" ${viva ? '' : 'disabled'}><span>Cavidades</span><b>${s.cavidades}${ic('lapis')}</b></button><div class="chip fixo"><span>Meta/h</span><b>${int(s.meta_hora)}</b></div></header>
        <nav class="abas${muitos ? ' duas' : ''}${e.producoes_ativas.length > 2 ? ' tres' : ''}" aria-label="Produções nesta injetora">${abas}<button class="aba nova${passar && !av.para ? ' chama' : ''}" data-ac="trocar" title="Trocar operador" aria-label="Trocar operador"><i class="bola">${ic('trocaPessoa')}</i><span class="aba-tx"><b>${muitos ? 'Trocar' : 'Trocar operador'}</b>${muitos ? '' : '<span>abre outra produção</span>'}</span></button></nav>
        ${viva && av ? `<div class="aviso ${av.tom}">${ic('relogio')}<span>${esc(av.txt)}</span>${av.bt && !passar ? `<button data-ac="${av.ac}"${av.id ? ` data-id="${av.id}"` : ''}>${esc(av.bt)}</button>` : ''}</div>` : ''}
        ${viva ? `<div class="palco"><div class="desenho" data-d="palco"></div>
          <div class="miolo"><span class="estado">${q.conserto ? 'Em manutenção' : 'Em produção'}</span><b class="crono" data-v="crono">${hms(R.cronometro(e, s, q.t))}</b>
            <div class="perf"><b>${q.pct == null ? '–' : q.pct + '%'}</b><span>${q.pct == null ? 'sai no 1º apontamento' : 'da meta'}</span></div>
            <div class="mnt${mnt ? ' teve' : ''}"><i></i><b>${mnt ? dur(mnt) : '0 min'}</b><span>em manutenção</span></div></div>
          <div class="num n1"><span>Produzido</span><b>${int(tot.boas)}</b><small>peças boas</small></div>
          <div class="num n2 r-${tot.pecas ? (tot.refugo / tot.pecas >= 0.05 ? 'baixo' : tot.refugo / tot.pecas >= 0.02 ? 'medio' : 'bom') : 'calc'}"><span>Refugo</span><b>${int(tot.refugo)}</b><small>${tot.pecas ? dec(tot.refugo / tot.pecas * 100) + '% das peças' : 'nenhum ainda'}</small></div>
          <div class="num n3"><span>Caixas</span><b>${int(tot.caixas)}</b><small>fechadas</small></div>
          <div class="num n4"><span>Falta da OP</span><b>${int(Math.max(0, o.qtd_restante || 0))}</b><small>${pct}% pronta</small></div></div>
        <div class="horas"><h2>Hora a hora${somTravado() ? `<em class="som-nao">${ic('mudo')}toque na tela para ligar o som</em>` : ''}</h2><ol data-rola="horas" data-fim="1">${hh.feitas.map(a => { const p = X.pctDe(a); return `<li class="hora z-${X.zona(p)}" style="--p:${Math.min(120, Math.round(p || 0))}"><span>${hm(R.ms(a.registrado_em))}</span><b>${int(a.injetadas)}</b><i></i><small>${a.refugo ? int(a.refugo) + ' ref' : ''}</small></li>`; }).join('')}<li class="hora prox"><button data-ac="hora"><span>Próximo em</span><b data-v="prox">${proximo(q)}</b><small>${hh.aberta && hh.aberta.injetadas ? `${int(hh.aberta.injetadas)} já ${hh.aberta.injetadas === 1 ? 'contada' : 'contadas'} na caixa` : 'apontar já'}</small></button></li></ol></div>
 ${fitaBorracha(q, o)}
        <div class="acoes">
          <button class="acao a-caixa" data-ac="caixa">${ic('caixa')}<b>Fechar caixa</b><span>${int(R.caixaAberta(e, s.op).inj)} contadas até agora</span></button>
          <button class="acao a-gota" data-ac="tec" data-campo="mais-kg">${ic('gota')}<b>Pôr borracha</b><span>já entraram ${kg(R.kgTrecho(s))}</span></button>
          <button class="acao a-sino${q.chamado ? ' aberto' : ''}" data-ac="chamar">${ic('sino')}<b>Chamar responsável</b>${q.chamado ? `<span>aberto há ${dur(q.t - R.ms(q.chamado.criado_em))}</span>` : ''}</button>
          <button class="acao a-chave" data-ac="conserto">${ic('chave')}<b>Manutenção</b></button>
          <button class="acao a-pausa" data-ac="pausar">${ic('pausa')}<b>Parada p/ ${esc(nomeRef(s, q.t))}</b><span>ninguém assume</span></button>
          <button class="acao a-fim" data-ac="encerrar">${ic('fim')}<b>Encerrar turno</b></button></div>` : pausada(q)}</section>`;
    },
    encerrar() {
      const f = U.enc, s = R.sessao(B.visao(U.maq), f.id); if (!s) { U.tela = 'producao'; return TELAS.producao(); }
      const marca = (ac, v, sel, tx) => `<button class="escolha${sel ? ' sel' : ''}" data-ac="enc-${ac}" data-id="${esc(v)}">${esc(tx || v)}</button>`, campo = (c, tx, v) => `<button class="campo" data-ac="tec" data-campo="enc-${c}"><span>${tx}</span><b>${v}</b></button>`, m = cat => B.tabela('motivos').filter(x => x.categoria === cat).sort((a, b) => a.ordem - b.ordem).map(x => x.texto);
      return `<section class="tela enc t${s.turno_id}">${cab(`Encerrar o turno de ${esc(primeiro(s.operador))}`, `${esc(s.maquina)}, OP ${esc(s.op)}`)}<div class="rolagem colunas" data-rola="enc">
        <div><h2>Produção</h2><div class="campos">${campo('inj', 'Injetadas no turno', int(f.inj))}${campo('ref', 'Refugo no turno', int(f.ref))}${campo('cav', 'Cavidades', f.cav)}<div class="campo fixo"><span>Peças</span><b>${int(f.pecas)}</b></div></div>${foraDeCaixa(f)}
          ${f.ref > 0 ? `<h3>Motivo do refugo</h3><div class="escolhas">${m('refugo').filter(x => x !== 'Sem Refugo').map(x => marca('motref', x, f.motref === x)).join('')}</div>${f.motref === 'Outro' ? `<textarea id="enc-motref-txt" placeholder="Qual foi o motivo?">${esc(f.motrefTxt)}</textarea>` : ''}` : ''}
          <h2>Borracha e arame</h2><div class="campos">${campo('usado', 'Borracha usada', kg(f.usado))}${campo('sobra', 'Sobrou na máquina', kg(f.sobra))}${campo('arame', 'Refugo de arame', int(f.arame))}<div class="campo fixo"><span>Lote</span><b>${esc(s.lote_mp)}</b></div></div></div>
        <div><h2>Horário</h2><p class="nota">${ic('relogio')}<span>${f.ate ? `Produziu até ${hm(f.ate)}. ` : ''}<b>${R.horas(f.maquinaMs)}</b> na máquina, já sem café e sem as pausas.${f.mntMs ? ` Dessas, <b>${dur(f.mntMs)}</b> em manutenção.` : ''}${f.extra ? ` Passou ${f.extra} min do horário do ${turnoDe(s).nome}.` : ''}</span></p><h3>Fez hora extra?</h3><div class="escolhas">${marca('he', 'nao', f.he === 'nao', 'Não')}${marca('he', 'sim', f.he === 'sim', f.extra ? `Sim, ${f.extra} min` : 'Sim')}</div>
          <h3>Teve parada de máquina?</h3><div class="escolhas">${m('parada').map(x => marca('parada', x, f.parada === x)).join('')}</div>${f.parada === 'Outro' ? `<textarea id="enc-parada-txt" placeholder="O que aconteceu?">${esc(f.paradaTxt)}</textarea>` : ''}
          <h2>Liberações</h2><h3>No início do turno</h3><div class="escolhas">${marca('lib1', 'ok', f.lib1 === 'ok', 'Sem defeito')}${marca('lib1', 'defeito', f.lib1 === 'defeito', 'Defeito encontrado')}</div><h3>No fim do turno</h3><div class="escolhas">${marca('lib2', 'ok', f.lib2 === 'ok', 'Sem defeito')}${marca('lib2', 'defeito', f.lib2 === 'defeito', 'Defeito encontrado')}</div></div></div>
        <div class="pe"><button class="bt grande" data-ac="voltar">Voltar</button><button class="bt primario grande" data-ac="enc-ok">${ic('fim')}Encerrar turno</button></div></section>`;
    },
    aovivo() {
      const media = mediaChamados(); return `<section class="tela vivo">${cab('Máquinas ao vivo', '', 'sai-vivo', `<div class="vivo-hora"><b data-v="hora">${hm(B.agora())}</b><span>${media == null ? 'nenhum chamado resolvido hoje' : `responsável resolve em ${dur(media)}`}</span></div>`)}${vivoMiolo()}</section>`;
    }
  };
  const GRUPOS = [['produzindo', 'Produzindo', q => ['bom', 'medio', 'baixo', 'calc'].includes(q.st)], ['almoco', 'Em almoço', q => q.st === 'almoco'], ['aguardando', 'Chamando', q => q.st === 'aguardando'], ['manutencao', 'Manutenção', q => q.st === 'manutencao'], ['parada', 'Paradas', q => q.st === 'parada']];
  function mediaChamados() { const hoje = R.diaDaMaquina(B.agora()), res = B.tabela('chamados').filter(c => c.resolvido_em && R.ms(c.criado_em) >= hoje); return res.length ? res.reduce((n, c) => n + R.ms(c.resolvido_em) - R.ms(c.criado_em), 0) / res.length : null; }
  function vivoMiolo() {
    const qs = B.maquinas().map(m => le(m.id)), vis = U.filtro ? qs.filter(GRUPOS.find(g => g[0] === U.filtro)[2]) : qs;
    return `<div class="filtros">${GRUPOS.map(([k, n, f]) => { const c = qs.filter(f).length; return `<button class="filtro f-${k}${U.filtro === k ? ' sel' : ''}" data-ac="filtro" data-id="${k}" ${c ? '' : 'disabled'} aria-pressed="${U.filtro === k}"><b>${c}</b>${n}</button>`; }).join('')}</div>
        <div class="maqs" data-rola="maqs">${vis.map(cartao).join('') || '<p class="vazio">Nenhuma injetora neste filtro.</p>'}</div>`;
  }
  const semCadastro = (tx, sec, aba) => `<div class="sem-cad">${ic('pessoa', 'g')}<b>${tx}</b><span>${sec === 'Operadores' && B.rhEm() ? 'A lista vem do RH. Confira no Admin, em Operadores, quem está marcado para entrar.' : `Cadastre no Admin, em ${sec}, ou direto na aba ${aba} da planilha. Aparece aqui em seguida.`}</span></div>`;
  function itemOperador(o, ac) {
    const ab = abertasDe(o.id), viva = ab.find(x => x.s.situacao === 'rodando'), t = B.agora();
    const est = ab.length ? ab.map(x => (x.s.situacao === 'rodando' ? `<span class="tag viva">${esc(x.nome)}</span>` : faltaEncerrar(x.s, t) ? `<span class="tag falta">Falta encerrar, ${esc(x.nome)}</span>` : `<span class="tag pausa">Em ${esc(nomeRef(x.s))}, ${esc(x.nome)}</span>`)).join('') : '<span>Livre</span>';
    return `<button class="item${viva ? ' com' : ''}" data-ac="${ac}" data-id="${esc(o.id)}"><span class="avatar t${o.turno_id}">${esc(iniciais(o.nome))}</span><span class="it-tx"><b>${esc(o.nome)}</b><span class="it-est">${est}</span></span>${ic('seta')}</button>`;
  }
  /* quanto de borracha ainda tem na injetora. A conta desce sozinha com as injetadas; tocar na fita abre a conta e o ajuste do peso */
  const pesoPeca = o => (o && o.kg_injetada > 0 && o.cavidades > 0 ? o.kg_injetada / o.cavidades : null);
  function fitaBorracha(q, o) {
    const s = q.s, b = R.borrachaAgora(q.e, s, q.t, pesoPeca(o)), fim = R.fimDoTurno(s), em5 = t => Math.round(t / (5 * MIN)) * 5 * MIN;
    const tag = (cl, n, f, a, c) => `<button class="borr${cl}" data-ac="borracha" aria-label="Borracha na máquina: ${n}. ${a}. Tocar para ver a conta">${ic('gota')}<span class="borr-n"><span>Borracha na máquina</span><b>${n}</b></span><span class="borr-fita" style="--f:${f}%"><i></i></span><span class="borr-ate"><b>${a}</b><span>${c}</span></span></button>`;
    if (b.kg == null) return tag(' sem', kg(b.entrou), 100, 'Falta o peso da injetada', 'toque para pesar');
    const f = Math.round(b.kg / b.topo * 100), falta = b.acaba == null ? null : Math.round((b.acaba - q.t) / MIN);
    if (b.injetadas < 1) return tag(' acabou', kg(b.kg), f, 'Já deve ter acabado', 'coloque mais');
    if (falta != null && falta < 30) return tag(' pouca', kg(b.kg), f, `Acaba em uns ${Math.max(5, Math.round(falta / 5) * 5)} min`, 'coloque mais');
    return tag('', kg(b.kg), f, b.acaba >= fim && q.t < fim ? 'Dá até o fim do turno' : `Dá até umas ${hm(em5(b.acaba))}`, `mais ${int(b.injetadas)} injetadas`);
  }
  const borrachaDe = q => { const o = q.s && ordem(q.s.op), b = q.s && R.borrachaAgora(q.e, q.s, q.t, pesoPeca(o)); return b && b.kg != null ? Object.assign(b, { falta: b.acaba == null ? null : Math.round((b.acaba - q.t) / MIN) }) : null; };
  const borrachaEm = (q, o) => { const b = q.s ? R.borrachaAgora(q.e, q.s, q.t, pesoPeca(o)).kg : R.sobraNaMaquina(q.e); return b == null ? '–' : kg(b); };
  function decorrido(q) { const d = R.relogioHora(q.e, q.s, INTERVALO()); return R.semIntervalos(d, q.t, R.consertos(q.e, q.t)); }
  const proximo = q => { const f = INTERVALO() * MIN - decorrido(q); return f > 0 ? `${p2(Math.floor(f / MIN))}:${p2(Math.floor(f / 1000) % 60)}` : 'agora'; };
  /* ---------- hora a hora de uma injetora, para quem olha de fora ----------
     Cada hora é uma casa que enche até a meta. As casas vão na ordem em que aconteceram e agrupadas por pessoa: dá para ver a
     injetora inteira sem misturar os turnos. A última casa é a hora que está correndo. */
  const faltaHora = q => INTERVALO() * MIN - decorrido(q), atrasoHora = q => { if (!q.s || q.conserto) return 0; const a = Math.floor(-faltaHora(q) / MIN); return a >= 5 ? a : 0; };
  const proxTx = q => { const f = faltaHora(q), a = atrasoHora(q); return a ? dur(a * MIN) : f > 0 ? `${Math.ceil(f / MIN)} min` : 'agora'; };
  function horasDe(q, so) {
    const dia = R.comecoDoDia(q.t), l = [];
    for (const p of X.producoes(q.e, R.diaDaMaquina(q.t))) if (!so || p.id === so) {
      const s = R.sessao(q.e, p.id), c = R.casas(q.e, p.id, s ? s.trechos : p.trechos.map(([i, f]) => ({ i, f })), INTERVALO()), viva = p.situacao === 'rodando';
      for (const a of c.feitas.concat(!viva && c.aberta ? [c.aberta] : [])) if (s || R.ms(a.registrado_em) > dia) l.push({ p, a, t: R.ms(a.registrado_em) });
      if (viva) l.push({ p, prox: true, ja: c.aberta ? c.aberta.injetadas : 0, t: Infinity });
    }
    return l.sort((a, b) => a.t - b.t);
  }
  function tiraHoras(q, so) {
    const l = horasDe(q, so), g = []; if (!l.length) return ''; for (const x of l) { const u = g[g.length - 1]; if (u && u.p.id === x.p.id) u.l.push(x); else g.push({ p: x.p, l: [x] }); }
    const prox = x => { const a = atrasoHora(q), f = faltaHora(q); return q.conserto ? `<li class="hq corre conserto"><span class="hq-c">${ic('chave')}</span><span>parada</span></li>` : `<li class="hq corre${a ? ' tarde' : ''}"><span class="hq-c"><b data-v="prox-m" data-id="${q.id}">${proxTx(q)}</b></span><span>${a ? 'atrasado' : f > 0 ? `às ${hm(q.t + f)}` : 'apontar'}</span>${x.ja ? `<small class="ja">${int(x.ja)} já</small>` : ''}</li>`; };
    const casa = x => { const a = x.a, p = X.pctDe(a), diz = `${plural(a.injetadas, 'injetada', 'injetadas')}${p == null ? '' : `, ${Math.round(p)}% da meta`}${a.refugo ? `, ${int(a.refugo)} de refugo` : ''}`; return `<li class="hq z-${X.zona(p)}" style="--p:${Math.min(120, Math.round(p || 0))}" data-dica="${esc(primeiro(x.p.operador))}, ${hm(R.ms(a.desde_em))} às ${hm(x.t)}|${diz}${a.motivos.length ? `|${esc(a.motivos.join('. '))}` : ''}"><span class="hq-c"><i></i><b>${int(a.injetadas)}</b></span><span>${hm(x.t)}</span>${so && p != null ? `<small class="pc">${Math.round(p)}%</small>` : ''}${a.refugo ? `<small>${int(a.refugo)} ref</small>` : ''}</li>`; };
    return `<div class="tira" data-rola="tira-${q.id}-${so || ''}" data-fim="1">${g.map(x => `<div class="tg t${x.p.turno}${x.l.length < 3 ? ' curto' : ''}">${g.length < 2 ? '' : `<span class="tg-n"><span>${letra(x.p.turno)}<b>${esc(primeiro(x.p.operador))}</b></span></span>`}<ol>${x.l.map(y => (y.prox ? prox(y) : casa(y))).join('')}</ol></div>`).join('')}</div>`;
  }
  const recados = (q, id) => { const l = horasDe(q, id).filter(x => x.a && x.a.motivos.length); return l.length ? `<ul class="recados">${l.map(x => `<li><b>${hm(x.t)}</b><span>${esc(x.a.motivos.join('. '))}</span></li>`).join('')}</ul>` : ''; };
  function pausada(q) {
    const ps = q.pausadas.slice().sort((a, b) => a.trechos[0].i - b.trechos[0].i), u = q.quem, r = refeicaoDe(u), mp = minutoDe(u, R.ms(u.pausada_em)), falta = r ? Math.round((R.diaDe(u) + r.ate * MIN - q.t) / MIN) : 0, dentro = r && mp >= r.de - 30 && mp < r.ate;
    const sob = R.sobraNaMaquina(q.e), fe = faltaEncerrar(u, q.t), nome = esc(primeiro(u.operador)); return `<div class="parado${fe ? ' falta' : ''}"><div class="parado-ic">${ic(fe ? 'fim' : 'prato', 'g')}</div><h2>${fe ? `Falta encerrar o turno de ${nome}` : `Injetora parada para ${esc(nomeRef(u))}`}</h2><b class="parado-t" data-v="ha-s" data-de="${R.ms(u.pausada_em)}">${hms(q.t - R.ms(u.pausada_em))}</b>
      <p>${fe ? `${nome} parou às ${hmd(R.ms(u.pausada_em))}. A linha só vai para a planilha depois de encerrar.` : !dentro ? 'Esse tempo não entra na produção de ninguém.' : falta > 0 ? `${esc(primeiro(u.operador))} volta às ${hmin(r.ate)}, ${falta === 1 ? 'falta 1' : `faltam ${falta}`} min. Esse tempo não entra na produção.` : `${esc(oA(r.nome, 'O', 'A'))} de ${esc(primeiro(u.operador))} acabou às ${hmin(r.ate)}${falta < 0 ? `, há ${-falta} min` : ''}.`}</p>
      ${sob == null ? '' : `<p class="parado-borr">${ic('gota')}<b>${kg(sob)}</b> de borracha na máquina</p>`}<div class="parado-bts">${ps.map(p => faltaEncerrar(p, q.t) ? `<button class="bt primario grande volta-prod t${p.turno_id}" data-ac="falta-enc" data-id="${p.id}">${letra(p.turno_id)}Encerrar o turno de ${esc(primeiro(p.operador))}</button>` : `<button class="bt primario grande volta-prod t${p.turno_id}" data-ac="retomar" data-para="${p.id}">${letra(p.turno_id)}${esc(primeiro(p.operador))} volta a produzir</button>`).join('')}${fe ? `<button class="bt grande" data-ac="retomar" data-para="${u.id}">${nome} volta a produzir</button>` : ''}<button class="bt grande" data-ac="trocar">${ic('trocaPessoa')}Outra pessoa assume</button></div></div>`;
  }
  /* cartão de cada injetora no ao vivo */
  function cartao(q) {
    const s = q.quem, num = q.nome.includes('HORIZ') ? 'H' : (/(\d+)\s*$/.exec(q.nome) || [])[1] || q.nome, ult = !s && B.tabela('historico_caixas').filter(c => c.maquina === q.nome).sort((a, b) => R.ms(b.fechado_em) - R.ms(a.fechado_em))[0], ulth = !s && B.tabela('historico_turnos').filter(h => h.maquina === q.nome && h.sessao_id !== 0).sort((a, b) => R.ms(b.finalizado_em) - R.ms(a.finalizado_em))[0], pares = s ? outraNaMaquina(q.e, s) : [], o = s && ordem(s.op);
    return `<button class="maq s-${q.st}${s ? ' t' + s.turno_id : ''}" data-ac="maquina" data-id="${q.id}"><span class="faixa">${ic(ICONE[q.st])}<b>${q.rotulo}</b>${q.desde ? `<i data-v="ha" data-de="${q.desde}">${dur(q.t - q.desde)}</i>` : ''}</span>
      <span class="maq-corpo"><span class="maq-num" aria-hidden="true">${num}</span><span class="maq-nome">${esc(q.nome)}</span><span class="maq-traco"><span data-d="maq" data-id="${q.id}"></span>${s ? `<span class="maq-pct z-${X.zona(q.pct)}"><b>${q.pct == null ? '–' : q.pct + '%'}</b><small>da meta</small></span>` : ''}</span>
      ${s ? `<span class="maq-quem">${letra(s.turno_id)}<b>${esc(s.operador)}</b></span><span class="maq-peca">${esc(s.peca)}, OP ${esc(s.op)}</span><span class="maq-nums"><span><b>${int(q.tot.boas)}</b>peças boas</span><span><b>${q.tot.pecas ? dec(q.tot.refugo / q.tot.pecas * 100) + '%' : '–'}</b>refugo</span><span><b>${int(q.tot.caixas)}</b>caixas</span><span><b>${o ? int(Math.max(0, o.qtd_restante)) : '–'}</b>falta da OP</span></span>${q.chamado ? `<span class="maq-obs">${ic('sino')}${esc(q.chamado.motivo)}</span>` : ''}${q.conserto ? `<span class="maq-obs">${ic('chave')}${esc(q.conserto.motivo)}</span>` : ''}${pares.map(p => `<span class="maq-par t${p.turno_id}">${letra(p.turno_id)}<span><b>${esc(nomeCurto(p.operador))}</b> ${faltaEncerrar(p, q.t) ? 'não encerrou o turno' : `em ${esc(nomeRef(p))} há <i data-v="ha" data-de="${R.ms(p.pausada_em)}">${dur(q.t - R.ms(p.pausada_em))}</i>`}</span><em>${int(R.totais(q.e, p.id).injetadas)} inj</em></span>`).join('')}`
        : `<span class="maq-livre">Livre para nova produção.${ult ? ` Última caixa: ${esc(ult.peca)}, ${esc(primeiro(ult.operador))}, ${R.dma(R.ms(ult.fechado_em)).slice(0, 5)} às ${hm(R.ms(ult.fechado_em))}.` : ulth ? ` Última: ${esc(ulth.peca)}, ${esc(primeiro(ulth.operador))}.` : ''}</span>`}</span></button>`;
  }

  /* ---------- janelas ---------- */
  const janela = (tit, corpo, op) => `<div class="veu" data-ac="${op && op.trava ? '' : 'fecha'}"></div><div class="janela ${(op && op.classe) || ''}" role="dialog" aria-modal="true" aria-label="${esc(tit)}">${op && op.semTit ? '' : `<header><h2>${tit}</h2>${op && op.trava ? '' : `<button class="x" data-ac="fecha" aria-label="Fechar">${ic('fecha')}</button>`}</header>`}${corpo}</div>`;
  const campoG = (c, tx, v, cl) => `<button class="campo-g ${cl || ''}" data-ac="tec" data-campo="${c}"><span>${tx}</span><b>${v == null ? '–' : v}</b></button>`;
  const JAN = {
    hora(m) { const q = le(U.maq); return janela('Apontamento de produção', `${desdeQuando(q)}<div class="par">${campoG('inj', 'Injetadas', m.inj, 'verde')}${campoG('ref', 'Refugo', m.ref, 'vermelho')}</div><textarea id="obs" placeholder="Aconteceu alguma coisa? (opcional)">${esc(m.obs)}</textarea>${erro(m)}<button class="bt primario grande" data-ac="hora-ok">Enviar apontamento</button>`, { trava: m.cobrado, classe: 'alerta t' + q.s.turno_id }); },
    passou(m) {
      const q = le(U.maq), s = q.s, nome = esc(primeiro(s.operador)); return janela(`O turno de ${nome} acabou`, `<p class="sub">Era até as ${hmd(R.fimDoTurno(s))}, há ${dur(passou(s, q.t) * MIN)}. A última contagem foi às ${hmd(R.contaDesde(q.e, s))}.</p><div class="col"><button class="bt primario grande" data-ac="passou-fim">${ic('fim')}Encerrar o turno de ${nome}</button><button class="bt grande" data-ac="passou-segue">${nome} continua, é hora extra</button></div>`, { trava: true, classe: 'alerta t' + s.turno_id });
    },
    resultado(m) { const z = X.zona(m.p), q = le(U.maq); return janela('Resultado', `<div class="res z-${z}">${m.p == null ? '' : X.medidor(m.p)}<b>${m.p == null ? 'Registrado' : Math.round(m.p) + '%'}</b><h2>${m.p == null ? 'Sem meta nesta OP' : { bom: 'Hora boa', medio: 'Hora média', baixo: 'Hora fraca' }[z]}</h2><p>${m.novas < m.inj ? `${int(m.inj - m.novas)} da caixa + ${int(m.novas)} agora: ` : ''}${int(m.inj)} injetadas em ${dur(m.ms)}${m.p == null ? '' : `, a meta era ${int(m.meta)}`}.${q.pct != null ? ` No turno você está em <b>${q.pct}%</b>.` : ''}</p></div><button class="bt primario grande" data-ac="fecha">Continuar produção</button>`, { semTit: true }); },
    trocar(m) {
      const q = le(U.maq), s = q.s, ps = q.pausadas;
      if (m.passo === 'quem') return janela(`Quem assume a ${esc(q.nome)}?`, `<p class="sub">${s ? `A produção de ${esc(primeiro(s.operador))} fica em pausa, guardada. A outra pessoa faz a dela, separada.` : 'Cada pessoa tem a própria produção, separada.'}</p>${ps.length ? `<h3>Volta a produzir</h3><div class="lista curta">${ps.map(p => `<button class="item" data-ac="troca-volta" data-id="${p.id}"><span class="avatar t${p.turno_id}">${esc(iniciais(p.operador))}</span><span class="it-tx"><b>${esc(p.operador)}</b><span>Parou às ${hm(R.ms(p.pausada_em))}, com ${int(R.totais(q.e, p.id).injetadas)} injetadas</span></span>${ic('seta')}</button>`).join('')}</div>` : ''}<h3>Começa uma produção nova</h3><div class="seg">${R.TURNOS.map(t => `<button class="t${t.id}${m.turno === t.id ? ' sel' : ''}" data-ac="troca-turno" data-id="${t.id}">${t.nome}</button>`).join('')}</div><div class="lista curta" data-rola="troca">${operadores().filter(o => o.turno_id === m.turno && !q.e.producoes_ativas.some(p => p.operador_id === o.id)).sort((a, b) => a.nome.localeCompare(b.nome)).map(o => itemOperador(o, 'troca-novo')).join('') || '<p class="vazio">Ninguém livre neste turno.</p>'}</div>`, { classe: 'alta' });
      const quem = m.para ? ps.find(p => p.id === m.para) : null, novo = m.novo ? operadores().find(o => o.id === m.novo) : null, dest = quem ? quem.operador : novo ? novo.nome : ''; return contagem(m, q, `Contagem de ${esc(primeiro(s.operador))}`, `Depois da troca, o que a máquina fizer é de ${esc(primeiro(dest))}.`, `<button class="bt primario grande" data-ac="troca-ok">${ic('trocaPessoa')}Passar para ${esc(primeiro(dest))}</button>`);
    },
    falta(m) {
      const q = le(U.maq), p = R.sessao(q.e, m.id); if (!p) return janela('Turno encerrado', '<p class="sub">Esse turno já foi encerrado em outra tela.</p><button class="bt grande" data-ac="fecha">Fechar</button>'); const n = R.totais(q.e, p.id), nome = esc(primeiro(p.operador));
      return janela(`Falta encerrar o turno de ${nome}`, `<p class="sub">A contagem já está feita: ${plural(n.injetadas, 'injetada', 'injetadas')} e ${int(n.refugo)} de refugo, até as ${hmd(R.ms(p.pausada_em))}. Sem encerrar, a linha não vai para a planilha.</p><div class="col"><button class="bt primario grande" data-ac="falta-enc" data-id="${p.id}">${ic('fim')}Encerrar o turno de ${nome}</button>${m.auto ? '<button class="bt grande" data-ac="fecha">Depois</button>' : `<button class="bt grande" data-ac="trocar" data-para="${p.id}">${nome} vai voltar a produzir</button>`}</div>`, { classe: 't' + p.turno_id });
    },
    borracha() {
      const q = le(U.maq), s = q.s, base = pesoPeca(ordem(s.op)), b = R.borrachaAgora(q.e, s, q.t, base), ps = R.pesosDe(q.e, s).filter(p => p.t <= q.t), vig = ps[ps.length - 1], ini = s.trechos[s.trechos.length - 1].i, g = v => `<b>${int(v * s.cavidades * 1000)} g</b>`, l = (a, c, v, cl) => `<div class="${cl || ''}"><dt>${a}${c ? `<small>${c}</small>` : ''}</dt><dd>${v}</dd></div>`, mais = Math.round(b.depois || 0);
      const diz = b.kg == null ? 'Falta o peso da injetada. Pese uma completa, com a rebarba, e a conta começa.' : !vig ? `Cada injetada gasta ${g(base)}, pelo cadastro da ordem.` : vig.por === 'balanca' ? `Cada injetada gasta ${g(vig.kg)}, medido na balança às ${hm(vig.t)}.` : `Desde o ajuste das ${hm(vig.t)}, cada injetada gasta ${g(vig.kg)}.${vig.t > ini && vig.antes ? ` Antes eram ${g(vig.antes)}, e o que já tinha sido injetado continua contado assim.` : ''}`;
      return janela('Borracha na máquina', `<dl class="soma">${l('Entrou', `com ${esc(primeiro(s.operador))}, desde ${hm(ini)}`, kg(b.entrou))}${b.kg == null ? '' : l('Gastou', `${plural(b.feitas, 'injetada contada', 'injetadas contadas')}${mais ? ` e umas ${mais} depois` : ''}`, kg(Math.max(0, b.entrou - b.kg))) + l('Deve ter agora', b.acaba && b.injetadas > 0 ? `dá para umas ${int(b.injetadas)} injetadas` : 'já deve ter acabado', kg(b.kg), 'tot')}</dl><p class="nota">${ic('balanca')}<span>${diz}</span></p><div class="col"><button class="bt primario grande" data-ac="tec" data-campo="mais-kg">${ic('gota')}Pôr borracha</button><button class="bt grande" data-ac="tec" data-campo="peso">${ic('balanca')}${b.kg == null ? 'Pesar uma injetada' : 'Ajustei a máquina'}</button></div>`, { classe: 't' + s.turno_id });
    },
    pausar(m) { const q = le(U.maq), r = esc(nomeRef(q.s, q.t)); return contagem(m, q, `Parada para ${r}`, 'A injetora fica parada até alguém voltar.', `<button class="bt primario grande" data-ac="pausar-ok">${ic('pausa')}Parar para ${r}</button><button class="bt grande" data-ac="trocar">${ic('trocaPessoa')}Outra pessoa vai assumir</button>`); },
    fim(m) { const q = le(U.maq); if (!m.caixaOk) return janela('A última caixa já foi fechada, com etiqueta?', `<div class="col"><button class="bt primario grande" data-ac="fim-caixa" data-id="sim">Sim, já fechei</button><button class="bt grande" data-ac="fim-caixa" data-id="nao">Não, falta fechar</button>${q.pausadas.length ? `<button class="bt grande" data-ac="fim-caixa" data-id="aberta">Fica aberta para ${esc(primeiro(q.pausadas[0].operador))} continuar</button>` : ''}</div>`); return contagem(m, q, `Última contagem de ${esc(primeiro(q.s.operador))}`, '', `<button class="bt primario grande" data-ac="fim-ok">Continuar</button>`); },
    caixa(m) {
      const q = le(U.maq), s = q.s, x = contaCaixa(q, m), l = (a, c, v, cl) => `<div class="${cl || ''}"><dt>${a}<small>${c}</small></dt><dd>${v}</dd></div>`, opc = (k, tx) => `<button class="escolha${!!m.tirar === (k === 'tirar') ? ' sel' : ''}" data-ac="caixa-sobra" data-id="${k}">${tx}</button>`;
      return janela(`Fechar caixa ${numCaixa(q.e)}`, `${desdeQuando(q)}<div class="par">${campoG('inj', `Injetadas depois das ${hm(R.contaDesde(q.e, s))}`, m.inj, 'verde')}${campoG('ref', 'Refugo', m.ref, 'vermelho')}</div>
        <dl class="soma">${l('Já contadas', esc(x.de), int(x.ja))}${l('Injetadas na caixa', m.tot == null ? `${int(x.ja)} + ${int(m.inj)}` : 'corrigido por você', `<button class="muda" data-ac="tec" data-campo="tot" aria-label="Corrigir as injetadas na caixa">${int(x.tot)}${ic('lapis')}</button>`, 'tot')}${l('Peças na caixa', 'vão na etiqueta', int(Math.max(0, x.tot * s.cavidades - x.ref)))}</dl>
        ${x.sobra ? `<h3>${x.sobra === 1 ? 'Sobra 1 injetada' : `Sobram ${int(x.sobra)} injetadas`} do hora a hora</h3><div class="escolhas">${opc('fica', 'Ficam para a próxima caixa')}${x.minhas >= x.sobra ? opc('tirar', 'Apontei a mais, tirar') : ''}</div>` : ''}<div class="par">${campoG('lote', 'Lote da borracha', esc(m.lote))}${campoG('arame', 'Lote do arame', esc(m.arame))}</div>${erro(m)}<button class="bt primario grande" data-ac="caixa-ok">Fechar caixa</button>`);
    },
    etiqueta(m) { const d = m.d; return janela('Caixa fechada', `${m.inj == null ? '' : `<p class="nota">${ic('certo')}<span><b>Caixa com ${plural(m.inj, 'injetada', 'injetadas')}.</b> A contagem recomeça agora, às ${hm(m.em)}.</span></p>`}<div class="etiqueta"><div class="et-topo"><b>${esc(d.peca)} ${esc(d.material)}</b><b>Nº ${esc(d.num)}</b></div><div class="et-corpo"><dl><dt>Operador</dt><dd>${esc(d.operador)}</dd><dt>Quantidade</dt><dd>${int(d.qtd)}</dd><dt>Data</dt><dd>${esc(d.data)}</dd><dt>Ordem</dt><dd>${esc(d.op)}</dd><dt>Lotes</dt><dd>${esc(d.lote)} / ${esc(d.arame)}</dd></dl><div class="et-qr">${qr(d)}</div></div></div><div class="par"><button class="bt grande" data-ac="${m.fim ? 'fim-depois' : 'fecha'}">${m.fim ? 'Continuar encerrando' : 'Fechar'}</button><button class="bt primario grande" data-ac="imprimir">Imprimir etiqueta</button></div>`); },
    chamar(m) { const q = le(U.maq); if (q.chamado) return janela('Chamado aberto', `<p class="sub">${esc(q.chamado.motivo)}${q.chamado.detalhe ? ': ' + esc(q.chamado.detalhe) : ''}. Aberto há ${dur(q.t - R.ms(q.chamado.criado_em))}, o responsável já vê no painel.</p><div class="par"><button class="bt grande" data-ac="fecha">Fechar</button><button class="bt primario grande" data-ac="resolve" data-id="${q.chamado.id}" data-maq="${q.id}">Já foi resolvido</button></div>`); return janela('Chamar responsável', `<div class="escolhas uma">${B.tabela('motivos').filter(x => x.categoria === 'chamado').sort((a, b) => a.ordem - b.ordem).map(x => `<button class="escolha${m.mot === x.texto ? ' sel' : ''}" data-ac="chamar-mot" data-id="${esc(x.texto)}">${esc(x.texto)}</button>`).join('')}</div>${m.mot ? `<textarea id="obs" placeholder="${m.mot === 'Outro' ? 'Descreva o problema' : 'Quer explicar? (opcional)'}">${esc(m.obs)}</textarea>` : ''}${erro(m)}<button class="bt primario grande" data-ac="chamar-ok" ${m.mot ? '' : 'disabled'}>${ic('sino')}Chamar</button>`); },
    conserto(m) { const q = le(U.maq); if (!q.conserto) return janela('Iniciar manutenção', `<p class="sub">O cronômetro para até a máquina voltar.</p><textarea id="obs" placeholder="O que aconteceu com a máquina?">${esc(m.obs)}</textarea>${erro(m)}<button class="bt primario grande" data-ac="conserto-ok">${ic('chave')}Iniciar manutenção</button>`); const c = q.conserto; return janela('Em manutenção', `<div class="parado"><div class="parado-ic">${ic('chave', 'g')}</div><h2>${esc(c.motivo)}</h2><b class="parado-t" data-v="ha-s" data-de="${R.ms(c.iniciado_em)}">${hms(q.t - R.ms(c.iniciado_em))}</b><p>Começou às ${hm(R.ms(c.iniciado_em))}. Esse tempo não conta no desempenho.</p></div><button class="bt primario grande" data-ac="conserto-fim">${ic('certo')}Máquina voltou</button>`, { trava: true, classe: 'conserto', semTit: true }); },
    qual(m) { const o = operadores().find(x => x.id === m.op); return janela(`Onde ${esc(primeiro(o.nome))} vai trabalhar?`, `<div class="col">${abertasDe(o.id).map(x => `<button class="bt primario grande" data-ac="abre-maq" data-id="${x.maq}">Continuar na ${esc(x.nome)}</button>`).join('')}<button class="bt grande" data-ac="qual-outra">Começar em outra injetora</button></div>`); },
    resumo(m) { const h = m.h, p = h.meta_hora * h.duracao_ms > 0 ? Math.round(h.injetadas / (h.meta_hora * h.duracao_ms / R.HORA) * 100) : null, l = R.linhaPlanilha(h), q = le(U.maq); return janela('Turno encerrado', `<div class="res z-${X.zona(p)}">${p == null ? '' : X.medidor(p)}<b>${p == null ? '–' : p + '%'}</b><h2>${esc(h.operador)}</h2><p>${int(h.injetadas)} injetadas, ${int(h.total_produzido)} peças boas e ${int(h.refugo)} de refugo em <b>${R.horas(h.maquina_ms)}</b> de máquina${h.manutencao_ms ? `, com ${dur(h.manutencao_ms)} em manutenção` : ''}.</p></div><details class="linha"><summary>Ver a linha que vai para a planilha</summary><dl>${R.COLUNAS.map((c, i) => `<div><dt>${esc(c)}</dt><dd>${l[i] === '' ? '–' : esc(l[i])}</dd></div>`).join('')}</dl></details><div class="col">${U.tela === 'responsavel' ? '<button class="bt primario grande" data-ac="fecha">Voltar aos chamados</button>' : `${q.pausadas.map(x => faltaEncerrar(x, q.t) ? `<button class="bt grande" data-ac="falta-enc" data-id="${x.id}">${letra(x.turno_id)}Encerrar o turno de ${esc(primeiro(x.operador))}</button>` : q.s ? '' : `<button class="bt primario grande t${x.turno_id}" data-ac="retomar" data-para="${x.id}">${letra(x.turno_id)}${esc(primeiro(x.operador))} volta a produzir</button>`).join('')}${q.s ? `<button class="bt primario grande t${q.s.turno_id}" data-ac="fecha">${letra(q.s.turno_id)}Continuar com ${esc(primeiro(q.s.operador))}</button>` : '<button class="bt grande" data-ac="inicio">Voltar ao início</button>'}`}</div>`, { trava: true }); },
    maquina(m) {
      const q = le(m.id), s = q.quem, ps = X.producoes(q.e, R.diaDaMaquina(q.t)), o = s && ordem(s.op);
      const lin = p => { const h = q.e.historico_turnos.find(x => x.id === p.id), mp = h ? h.manutencao_ms : R.tempoConserto(q.e, R.sessao(q.e, p.id), q.t), tt = h ? { injetadas: h.injetadas, refugo: h.refugo, pecas: h.qtd_pecas, esperado: h.meta_hora * h.duracao_ms / R.HORA } : R.totais(q.e, p.id), pc = tt.esperado > 0 ? Math.round(tt.injetadas / tt.esperado * 100) : null, tr = p.trechos.reduce((n, [a, b]) => n + (b || q.t) - a, 0); return `<div class="dia-l"><span class="avatar t${p.turno}">${R.turnoPorId(p.turno).letra}</span><span class="it-tx"><b>${esc(p.operador)}</b><span>${p.trechos.map(([a, b]) => `${hm(a)}–${b ? hm(b) : 'agora'}`).join(', ')}${mp ? `. ${dur(mp)} em manutenção` : ''}</span><em class="tag ${p.situacao === 'rodando' ? 'viva' : p.situacao === 'pausada' ? 'pausa' : ''}">${{ rodando: 'produzindo', pausada: 'em pausa', encerrada: 'encerrada' }[p.situacao]}</em></span><span class="dia-n"><b>${int(tt.injetadas)}</b>injetadas</span><span class="dia-n"><b>${int(tt.refugo)}</b>refugo</span><span class="dia-n z-${X.zona(pc)}"><b>${pc == null ? '–' : pc + '%'}</b>da meta</span>${tiraHoras(q, p.id)}${recados(q, p.id)}</div>`; };
      const resp = U.tela === 'responsavel', hoje = R.comecoDoDia(q.t), fatos = q.e.chamados.filter(c => c.status !== 'pendente' && c.resolvido_em && R.ms(c.criado_em) >= hoje).map(c => ({ t: R.ms(c.criado_em), i: 'sino', tx: c.motivo, d: `resolvido em ${dur(R.ms(c.resolvido_em) - R.ms(c.criado_em))}${c.responsavel_resolveu ? `, por ${nomeCurto(c.responsavel_resolveu)}` : ''}` })).concat(q.e.manutencoes_maquina.filter(m => m.finalizado_em && R.ms(m.iniciado_em) >= hoje).map(m => ({ t: R.ms(m.iniciado_em), i: 'chave', tx: m.motivo, d: `${dur(R.ms(m.finalizado_em) - R.ms(m.iniciado_em))} em manutenção` }))).sort((a, b) => a.t - b.t);
      const recado = (q.chamado ? `<p class="nota atencao">${ic('sino')}<span><b>${esc(q.chamado.motivo)}</b>${q.chamado.detalhe ? '. ' + esc(q.chamado.detalhe) : ''}. Aberto às ${hm(R.ms(q.chamado.criado_em))}.</span><button class="bt" data-ac="${resp ? 'resolver' : 'resolve'}" data-id="${q.chamado.id}" data-maq="${q.id}">${resp ? 'Resolver' : 'Resolvido'}</button></p>` : '') + (q.conserto ? `<p class="nota atencao">${ic('chave')}<span><b>${esc(q.conserto.motivo)}</b>. Parada desde ${hm(R.ms(q.conserto.iniciado_em))}.</span>${resp ? `<button class="bt" data-ac="mnt-fim" data-id="${q.id}">Máquina voltou</button>` : ''}</p>` : '');
      return janela(esc(q.nome), `<div class="det-st s-${q.st}">${ic(ICONE[q.st])}<b>${q.rotulo}</b>${q.desde ? `<i data-v="ha" data-de="${q.desde}">${dur(q.t - q.desde)}</i>` : ''}</div>${recado}${ps.length ? `<h3>Quem usou a injetora hoje</h3><div data-d="dia" data-id="${q.id}"></div><div class="dia">${ps.map(lin).join('')}</div>` : '<p class="vazio">Ninguém produziu nesta injetora hoje.</p>'}
        ${s ? `<h3>Agora na máquina</h3><dl class="fatos"><div><dt>Peça</dt><dd>${esc(s.peca)}</dd></div><div><dt>OP</dt><dd>${esc(s.op)}</dd></div><div><dt>Matéria-prima</dt><dd>${esc(s.material)}</dd></div><div><dt>Cavidades</dt><dd>${s.cavidades}</dd></div><div><dt>Borracha na máquina</dt><dd>${esc(borrachaEm(q, o))}</dd></div><div><dt>Lote da borracha</dt><dd>${esc(s.lote_mp)}</dd></div><div><dt>Lote do arame</dt><dd>${esc(s.lote_arame)}</dd></div><div><dt>Total da OP</dt><dd>${o ? int(o.qtd_total) : '–'}</dd></div><div><dt>Já produzido</dt><dd>${o ? int(o.qtd_total - o.qtd_restante) : '–'}</dd></div></dl>` : ''}
        ${fatos.length ? `<h3>Chamados e manutenção de hoje</h3><ul class="fatos-l">${fatos.map(f => `<li>${ic(f.i)}<b>${hm(f.t)}</b><span>${esc(f.tx)}<small>${esc(f.d)}</small></span></li>`).join('')}</ul>` : ''}
        <div class="par">${s ? `<button class="bt${resp ? '' : ' primario'} grande" data-ac="abre-maq" data-id="${q.id}">Abrir a tela do operador</button>` : ''}<button class="bt grande" data-ac="fecha">Fechar</button></div>`, { classe: 'larga alta' });
    },
    senha(m) { return janela('Entrar no Admin', `<form class="col" data-form="senha"><label class="cp"><span>Senha</span><input id="adm-senha" type="password" autocomplete="off" enterkeyhint="go" data-in="senha" value="${esc(m.v)}"></label>${erro(m)}<button class="bt primario grande" type="submit" ${m.indo ? 'disabled' : ''}>${ic('cadeado')}${m.indo ? 'Conferindo…' : 'Entrar'}</button></form>`); },
    ligar() { return janela('Ligar na planilha', formLigar()); },
    recusado(m) { return janela('Não foi gravado', `<p class="nota atencao">${ic('alerta')}<span>${esc(m.tx)}</span></p><p class="sub">Outra pessoa mexeu nesta injetora antes. A tela já mostra como ela está agora.</p><button class="bt primario grande" data-ac="fecha">Entendi</button>`); }
  };
  /* de onde começa a próxima contagem, dito de um jeito que ninguém some de novo o que já contou */
  function desdeQuando(q) {
    const s = q.s, k = s.trechos[s.trechos.length - 1], ult = q.e.apontamentos_hora.filter(a => a.sessao_id === s.id && R.ms(a.registrado_em) > k.i).pop(), h = `<b>${hmd(ult ? R.ms(ult.registrado_em) : k.i)}</b>`;
    return `<p class="nota desde">${ic('relogio')}<span>${!ult ? `Conte desde as ${h}, quando ${esc(primeiro(s.operador))} pegou a máquina.` : ult.tipo === 'caixa' ? `Conte só depois das ${h}. As injetadas da caixa que fechou já estão contadas.` : `Conte só depois das ${h}, do último apontamento.`}</span></p>`;
  }
  /* no fim do turno, hora a hora e caixas têm que fechar uma com a outra */
  function foraDeCaixa(f) {
    const n = f.fora == null ? 0 : f.fora + f.inj - f.inj0; if (!(n > 0)) return ''; const q = le(U.maq), col = q.pausadas.find(p => !faltaEncerrar(p, q.t));
    return f.caixa === 'aberta' && col ? `<p class="nota">${ic('caixa')}<span><b>${plural(n, 'injetada fica', 'injetadas ficam')}</b> na caixa aberta para ${esc(primeiro(col.operador))}.</span></p>` : `<p class="nota atencao">${ic('alerta')}<span><b>${plural(n, 'injetada', 'injetadas')} sem caixa.</b> Falta fechar uma, ou contou duas vezes? Se contou a mais, corrija em Injetadas no turno.</span></p>`;
  }
  /* o que vai na caixa: tudo o que foi apontado desde a última caixa mais o que a pessoa contou agora. Dá para corrigir o total */
  function contaCaixa(q, m) {
    const s = q.s, ab = R.caixaAberta(q.e, s.op, s.id), tot = m.tot == null ? ab.inj + m.inj : m.tot, cx = q.e.historico_caixas.filter(c => c.op === s.op).slice(-1)[0], t0 = cx ? R.ms(cx.fechado_em) : 0, l = q.e.apontamentos_hora.filter(a => a.op === s.op && a.injetadas && R.ms(a.registrado_em) > t0), resto = ab.inj - l.reduce((n, a) => n + a.injetadas, 0);
    const ps = (resto > 0 ? [`${int(resto)} da caixa anterior`] : []).concat(l.reduce((g, a) => { const u = g[g.length - 1]; if (a.sessao_id !== s.id && u && u.id === a.sessao_id) u.n += a.injetadas; else g.push({ id: a.sessao_id, n: a.injetadas, tx: a.sessao_id === s.id ? `das ${hm(R.ms(a.registrado_em))}` : `de ${primeiro(a.operador)}` }); return g; }, []).map(g => `${int(g.n)} ${g.tx}`));
    return { ja: ab.inj, minhas: ab.minhas, tot, ref: ab.ref + m.ref, novas: Math.max(0, tot - ab.inj), sobra: Math.max(0, ab.inj - tot), de: !ps.length ? 'nada desde a última caixa' : ps.length <= 4 ? ps.join(' + ') : `${ps.length} apontamentos desde a última caixa` };
  }
  const numCaixa = R.proximaCaixa;
  const erro = m => (m.erro ? `<p class="erro" role="alert">${esc(m.erro)}</p>` : '');
  function contagem(m, q, tit, sub, bts) {
    const nome = esc(primeiro(q.s.operador)), fim = R.corta(q.e, q.s, q.t, R.fimDoTurno(q.s)), conta = m.tipo === 'fim' ? null : R.sobraPelaConta(q.e, q.s, fimEm(q, m) || q.t, m.inj, pesoPeca(ordem(q.s.op))), ate = passou(q.s, q.t) > 10 ? `<h3>Até que horas ${nome} produziu?</h3><div class="escolhas">${[['turno', `Até ${hmd(fim)}`, fim > R.fimDoTurno(q.s) ? 'último apontamento' : `fim do ${turnoDe(q.s).nome}`], ['agora', 'Até agora', 'fez hora extra']].map(([k, a, b]) => `<button class="escolha${m.ate === k ? ' sel' : ''}" data-ac="ate" data-id="${k}">${a}<span>${b}</span></button>`).join('')}</div>` : '';
    const quilos = m.kg != null ? kg(m.kg) + (m.tipo === 'fim' ? '' : '<small>pesado</small>') : conta == null ? '<em>pesar</em>' : `${kg(conta)}<small>pela contagem</small>`;
    const dica = m.tipo === 'fim' ? 'Pese o que ficou. É aqui que a conta da borracha se acerta.' : conta == null ? 'Pese o que ficou: é com isso que a outra pessoa começa.' : m.kg != null ? 'Vale o que você pesou.' : conta <= 0 ? 'A conta deu zero. Se ainda tem borracha, alguém colocou e não lançou: toque e informe quanto tem.' : 'Não precisa pesar, sai da contagem. Se você pesou, toque e corrija.';
    return janela(tit, `${desdeQuando(q)}${ate}<div class="par">${campoG('inj', 'Injetadas', m.inj, 'verde')}${campoG('ref', 'Refugo', m.ref, 'vermelho')}</div>${campoG('kg', 'Borracha que sobrou na máquina', quilos, 'azul')}<p class="dica">${dica}${sub ? ' ' + sub : ''}</p>${erro(m)}<div class="col">${bts}</div>`, { classe: 't' + q.s.turno_id });
  }
  function qr(d) { try { const k = window.qrcode(0, 'M'); k.addData(['VITALBOR', 'OP' + d.op, 'PC:' + d.peca, 'MT:' + d.material, 'MQ:' + d.maquina, 'OPR:' + d.operador, 'LOTE BORR:' + d.lote, 'LOTE ARA:' + d.arame, 'CX' + d.num, d.data].join('|')); k.make(); return k.createSvgTag({ scalable: true }); } catch (e) { return ''; } }

  /* a etiqueta que sai no papel: 100 x 70 mm, com os mesmos campos e o espaço de LIMP e QTDE da etiqueta de hoje */
  const papel = d => `<div class="pp"><div class="pp-tit">${esc(String(d.peca).toLowerCase().includes(String(d.material).toLowerCase()) ? d.peca : `${d.peca} ${d.material}`)}</div><div class="pp-num">Nº ${esc(d.num)}</div><div class="pp-qr">${qr(d)}</div><dl><dt>OP:</dt><dd>${esc(d.operador)}</dd><dt>QTD:</dt><dd>${int(d.qtd)}</dd><dt>DATA:</dt><dd>${esc(d.data)}</dd><dt>ARAME:</dt><dd>${esc(d.arame)}</dd><dt>LOTE:</dt><dd>${esc(d.lote)}</dd><dt>Nº ORDEM:</dt><dd>${esc(d.op)}</dd></dl><div class="pp-pe"><span>LIMP:<i></i></span><span>QTDE:<i></i></span></div></div>`;
  /* ligar o aparelho: o link só é pedido na primeira vez; depois, se o código mudar, pede só o código */
  function formLigar() {
    const f = U.lg, tem = B.link(); return `<form class="ligar-f" data-form="ligar">${tem && !f.outra ? '' : `<label class="cp"><span>Link do App da Web</span><input id="lg-link" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://script.google.com/…/exec" data-in="lg-link" value="${esc(f.link)}"></label>`}<label class="cp"><span>Código dos tablets</span><input id="lg-cod" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX" data-in="lg-cod" value="${esc(f.cod)}"></label>${erro(f)}<button class="bt primario grande" type="submit" ${f.indo ? 'disabled' : ''}>${ic('elo')}${f.indo ? 'Ligando…' : 'Ligar'}</button><p class="dica">${f.indo ? 'Na primeira vez a planilha monta as abas dela. Pode levar até um minuto.' : tem && !f.outra ? 'O código está na aba Ajustes da planilha.' : 'O link é o que o Google mostrou em Implantar e termina em /exec. O código está na aba Ajustes da planilha.'}${tem || f.indo ? '' : ' Se outro aparelho já está ligado, abra nele o Admin, Ajustes, Aparelhos e aponte a câmera deste para o QR.'}</p></form>`;
  }

  /* ---------- teclado ---------- */
  function teclado() {
    const k = U.tec, tecla = (v, tx) => `<button class="tecla" data-ac="tecla" data-id="${v}">${tx || v}</button>`, topo = `<div class="veu" data-ac="tec-fecha"></div><div class="janela teclado${k.classe ? ' ' + k.classe : ''}" role="dialog" aria-modal="true" aria-label="${esc(k.tit)}"><header><h2>${k.passo ? `<span class="passo">${esc(k.passo)}</span>` : ''}${esc(k.tit)}</h2><button class="x" data-ac="tec-fecha" aria-label="Fechar">${ic('fecha')}</button></header>`;
    if (k.op) return `${topo}<div class="col">${k.op.map(o => `<button class="bt grande tec-op" data-ac="tec-op" data-id="${esc(o)}">${esc(o)}${k.ult === o ? '<small>igual à última</small>' : ''}</button>`).join('')}</div></div>`;
    return `${topo}<div class="visor"><b>${esc(k.pre || '')}${esc(k.v || '0')}</b>${k.un ? `<span>${k.un}</span>` : ''}</div>${k.dica ? `<p class="dica">${esc(k.dica)}</p>` : ''}${k.aviso ? `<p class="nota atencao" role="alert">${ic('alerta')}<span>${esc(k.aviso)}</span></p>` : k.ult == null ? '' : `<button class="bt igual" data-ac="tec-igual">Igual à última: <b>${esc(String(k.ult).replace('.', ','))}</b></button>`}<div class="teclas">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => tecla(n)).join('')}${k.dec ? tecla(',') : '<span></span>'}${tecla(0)}<button class="tecla" data-ac="tecla" data-id="apaga" aria-label="Apagar">${ic('apaga')}</button></div><button class="bt primario grande" data-ac="tec-ok">${k.aviso ? 'Está certo, confirmar' : 'Confirmar'}</button></div>`;
  }
  const abreTec = o => { U.tec = Object.assign({ v: '' }, o); desenha(); };
  function digita(d) { const k = U.tec; if (k.op) return; k.aviso = ''; k.certo = null; if (d === 'apaga') k.v = k.v.slice(0, -1); else if (d === ',') { if (k.dec && !k.v.includes(',')) k.v = (k.v || '0') + ','; } else if (k.v.replace(',', '').length < (k.max || 5)) { if (k.v.includes(',') && k.v.split(',')[1].length >= Number(k.dec)) return; k.v = k.v === '0' ? String(d) : k.v + d; } desenha(); }
  function campoTec(campo) {
    const m = U.m, c = U.c, f = U.enc, num = (tit, ok, o) => abreTec(Object.assign({ tit, ok }, o)), pre = mat => String(mat || '').charAt(0).toUpperCase() + '-';
    const grava = (alvo, k) => v => { alvo[k] = v; alvo.erro = ''; };
    if (campo === 'cav') { const q = le(U.maq); return num('Cavidades ativas no molde', async v => { if (v > 0) avisa(await B.rpc('ajustar_producao', { maquina: q.nome, sessao: q.s.id, cavidades: v })); }, { max: 2 }); }
    if (campo === 'mais-kg') { const q = le(U.maq); return num('Borracha colocada na máquina', async v => { if (v > 0 && !avisa(await B.rpc('colocar_borracha', { maquina: q.nome, sessao: q.s.id, kg: v }))) toast(`${kg(v)} registrados.`); }, { dec: 1, un: 'kg' }); }
    if (campo === 'peso') { const q = le(U.maq), base = pesoPeca(ordem(q.s.op)), usa = R.pesoEm(q.e, q.s, q.t, base); return num('Peso de uma injetada', async v => { if (v > 0 && !avisa(await B.rpc('ajustar_producao', { maquina: q.nome, sessao: q.s.id, kg_injetada: v / 1000, kg_peca: base }))) toast(`A partir de agora a conta usa ${int(v)} g por injetada.`); }, { un: 'g', max: 4, dica: `${plural(q.s.cavidades, 'peça', 'peças')} e a rebarba, tudo junto na balança.${usa ? ` Até agora a conta usava ${int(usa * q.s.cavidades * 1000)} g.` : ''}` }); }
    if (U.tela === 'confirmar' && !m) return { kg: () => num('Borracha na máquina', grava(c, 'kg'), { dec: 1, un: 'kg' }), lote: () => num('Lote da borracha', v => { c.lote = pre(U.ordem.materia_prima) + v; }, { txt: 1, pre: pre(U.ordem.materia_prima) }), arame: () => num('Lote do arame', v => { c.arame = v; }, { txt: 1 }) }[campo]();
    if (campo.startsWith('enc-')) { const k = campo.slice(4), n = { inj: 'Injetadas no turno', ref: 'Refugo no turno', cav: 'Cavidades', usado: 'Borracha usada', sobra: 'Borracha que sobrou', arame: 'Refugo de arame' }[k]; return num(n, v => { f[k] = v; if (k === 'inj' || k === 'cav') f.pecas = f.inj * f.cav; if (k === 'ref' && v > 0 && f.motref === 'Sem Refugo') f.motref = ''; if (k === 'ref' && !v) f.motref = 'Sem Refugo'; }, k === 'usado' || k === 'sobra' ? { dec: 1, un: 'kg' } : {}); }
    if (!m) return; const q = le(U.maq);
    return { inj: () => num('Injetadas', v => { m.inj = v; m.tot = null; m.tirar = false; m.erro = ''; }), tot: () => num('Injetadas na caixa', v => { m.tot = v; m.tirar = false; m.erro = ''; }), ref: () => num('Refugo, em peças', grava(m, 'ref')), kg: () => num('Borracha que sobrou', grava(m, 'kg'), { dec: 1, un: 'kg' }), lote: () => num('Lote da borracha', v => { m.lote = pre(q.s.material) + v; }, { txt: 1, pre: pre(q.s.material) }), arame: () => num('Lote do arame', v => { m.arame = v; }, { txt: 1 }) }[campo]();
  }

  /* ---------- o que cada toque faz ---------- */
  const hist = []; function vai(tela, limpa) { if (limpa) hist.length = 0; else if (U.tela !== tela) hist.push(U.tela); U.tela = tela; U.m = null; U.tec = null; paraAlarme(); desenha(true); if (['aovivo', 'responsavel', 'admin', 'producao'].includes(tela)) B.tentar(); }
  const avisa = r => { if (r && r.error) { toast(r.error.message); return true; } return false; };
  const abre = (tipo, d) => { U.m = Object.assign({ tipo }, d); desenha(); };
  const nova = d => Object.assign({ inj: 0, ref: 0, kg: null, obs: '', erro: '' }, d);
  function abreMaquina(id) { U.maq = id; memo.grava('maq', id); U.m = null; vai('producao', true); }
  /* número alto demais para o tempo quase sempre é a caixa somada de novo. Pergunta uma vez; se a pessoa confirmar, grava */
  function estranho(q, m, inj, tipo) {
    if (m.certeza === inj) return ''; const s = q.s; const util = R.tempoUtil(q.e, s, R.contaDesde(q.e, s), (tipo !== 'caixa' && fimEm(q, m)) || q.t), meta = s.meta_hora * util / R.HORA, tempo = dur(util); let d = '';
    if (s.meta_hora > 0 && inj - meta >= 10 && inj >= meta * 1.5) d = `${int(inj)} injetadas em ${tempo} é muito, a meta era ${int(meta)}. ${tipo === 'caixa' ? 'Contou de novo o que já estava no hora a hora?' : 'Somou uma caixa que já fechou?'}`;
    else if (tipo === 'caixa' && !inj && m.tot == null && meta >= 3) d = `Já passaram ${tempo} da última contagem e você informou zero. A máquina não fez nada?`;
    if (!d) return ''; m.certeza = inj; return d + ' Se estiver certo, toque de novo.';
  }
  /* fecha a contagem de quem está rodando; devolve false se a regra recusar */
  const semHora = (q, m) => (passou(q.s, q.t) > 10 && !m.ate ? `Diga até que horas ${primeiro(q.s.operador)} produziu.` : ''), fimEm = (q, m) => (passou(q.s, q.t) > 10 && m.ate === 'turno' ? R.corta(q.e, q.s, q.t, R.fimDoTurno(q.s)) : null);
  /* o que vai para a tela de encerrar. Quem está em pausa já contou e já pesou: o turno fecha na hora em que parou */
  function fechamento(q, s, m, fim) {
    const viva = s.situacao === 'rodando', ate = viva ? fim || q.t : R.ms(s.pausada_em), tot = R.totais(q.e, s.id), inj = tot.injetadas + m.inj, ref = tot.refugo + m.ref, fora = R.foraDoHorario(s.turno_id, s.trechos[0].i, ate, R.diaDe(s)), extra = (fora.antes > 10 ? fora.antes : 0) + (fora.depois > 10 ? fora.depois : 0);
    return { id: s.id, inj, ref, cav: s.cavidades, pecas: tot.pecas + m.inj * s.cavidades, motref: ref ? '' : 'Sem Refugo', motrefTxt: '', usado: viva ? R.kgUsado(s, m.kg) : R.kgUsado(s), sobra: viva ? m.kg : (s.borracha.filter(b => b.tipo === 'sobrou').pop() || { kg: 0 }).kg, arame: 0, maquinaMs: R.somaTrechos(q.e, s, ate, 'maquina'), mntMs: R.tempoConserto(q.e, s, ate), extra, he: extra ? 'sim' : 'nao', parada: q.e.manutencoes_maquina.some(x => x.sessao_id === s.id) ? 'Manutenção' : 'Não houve parada', paradaTxt: '', lib1: null, lib2: null, fim: viva ? fim : null, ate: viva ? fim : ate };
  }
  /* turnos que passaram do horário e ninguém encerrou, para o responsável cobrar */
  const esquecidos = () => { const t = B.agora(); return B.maquinas().flatMap(m => B.visao(m.id).producoes_ativas.filter(s => passou(s, t) >= (s.situacao === 'rodando' ? 15 : 10)).map(s => ({ maq: m.id, nome: m.nome, s, passou: passou(s, t) }))); };
  async function pausa(q, m) {
    const sh = semHora(q, m); if (sh) { m.erro = sh; desenha(); return false; }
    const base = pesoPeca(ordem(q.s.op)), pesou = m.kg != null, sob = pesou ? m.kg : R.sobraPelaConta(q.e, q.s, fimEm(q, m) || q.t, m.inj, base); if (sob == null) { m.erro = 'Pese a borracha que sobrou na máquina.'; desenha(); return false; }
    const est = estranho(q, m, m.inj, 'saida'); if (est) { m.erro = est; desenha(); return false; } m.sob = sob;
    const r = await B.rpc('pausar_producao', { maquina: q.nome, sessao: q.s.id, injetadas: m.inj, refugo: m.ref, kg_sobra: sob, pesou, fim_em: fimEm(q, m) ? R.iso(fimEm(q, m)) : undefined, kg_peca: base }); if (r.error) { m.erro = r.error.message; desenha(); return false; } return true;
  }
  async function volta(id, sid) { const e = B.visao(id), s = R.sessao(e, sid), sob = R.sobraNaMaquina(e), lote = ultimoLote(e); const r = await B.rpc('retomar_producao', { maquina: e.maquina, sessao: sid, kg: sob || 0, pesou: false, lote_mp: lote.mp, lote_arame: lote.ar }); if (avisa(r)) return false; toast(`${primeiro(s.operador)} voltou a produzir na ${e.maquina}.`); return true; }
  function ultimoLote(e) { const l = e.producoes_ativas.map(p => ({ t: p.trechos[p.trechos.length - 1].f || Infinity, mp: p.lote_mp, ar: p.lote_arame })).concat(e.historico_turnos.map(h => ({ t: R.ms(h.finalizado_em), mp: h.lote_mp, ar: h.lote_arame }))).sort((a, b) => a.t - b.t).pop(); return l || {}; }
  function preparaNovo(op, de, deixou) { const e = B.visao(U.maq), base = de; U.operador = op; U.turno = op.turno_id; U.ordem = ordem(base.op); const l = ultimoLote(e); U.c = { maq: U.maq, de: de.operador, deixou, kg: deixou, lote: l.mp || base.lote_mp, arame: l.ar || base.lote_arame, cav: base.cavidades }; hist.length = 0; hist.push('producao'); U.tela = 'confirmar'; U.m = null; desenha(true); }
  function lembraEncerrar(id) { if (U.tela !== 'producao') return; const q = le(U.maq), p = q.pausadas.find(x => (!id || x.id === id) && faltaEncerrar(x, q.t)); if (p && !U.m) abre('falta', { id: p.id, auto: true }); }
  const AC = {
    iniciar: () => vai('modo'), inicio: () => { U.filtro = null; vai('inicial', true); }, voltar: () => { const p = hist.pop() || 'inicial'; U.tela = p; U.m = null; desenha(true); }, 'modo-operador': () => vai('turno'), 'modo-aovivo': () => vai('aovivo'), 'sai-vivo': () => { hist.length = 0; U.tela = 'modo'; hist.push('inicial'); B.sairAdmin(); desenha(true); },
    'modo-resp': () => vai('responsavel'), 'modo-admin': () => (B.senha ? vai('admin') : (abre('senha', { v: '', erro: '', indo: false }), foca('#adm-senha'))), turno: b => { U.turno = Number(b.dataset.id); vai('operador'); },
    operador: b => { const o = operadores().find(x => x.id === b.dataset.id), ab = abertasDe(o.id); U.operador = o; if (ab.length === 1 && (!memo.le('maq') || memo.le('maq') === ab[0].maq)) return abreMaquina(ab[0].maq); if (ab.length) return abre('qual', { op: o.id }); U.busca = ''; vai('op'); },
    'qual-outra': () => { U.m = null; U.busca = ''; vai('op'); }, op: b => { U.ordem = ordem(b.dataset.id); const livre = memo.le('maq'), z = livre && !le(livre).s ? livre : null; U.c = { maq: z, kg: null, lote: '', arame: '', cav: U.ordem.cavidades }; vai('confirmar'); }, maq: b => { U.c.maq = b.dataset.id; desenha(); },
    'abre-maq': b => abreMaquina(b.dataset.id),
    async comecar() {
      const c = U.c, o = U.ordem, p = U.operador, tu = R.turnoPorId(p.turno_id), falta = !c.maq ? 'Escolha a injetora.' : c.kg == null ? 'Pese a borracha que está na máquina.' : !c.lote ? 'Informe o lote da borracha.' : !c.arame ? 'Informe o lote do arame.' : ''; if (falta) return toast(falta);
      const r = await B.rpc('iniciar_producao', { maquina: B.maquinas().find(m => m.id === c.maq).nome, op_id: o.id, op: o.op, peca: o.peca, material: o.materia_prima, cavidades: c.cav, meta_hora: o.meta_hora, operador_id: p.id, operador: p.nome, turno_id: tu.id, turno: tu.nome, lote_mp: c.lote, lote_arame: c.arame, kg: c.kg, pesou: !c.de || c.kg !== c.deixou, recebeu_de: c.de || null });
      if (avisa(r)) return; const de = c.de; abreMaquina(c.maq); lembraEncerrar(); toast(de ? `Agora é a produção de ${primeiro(p.nome)}. A de ${primeiro(de)} está em pausa.` : 'Produção iniciada.');
    },
    hora: () => abre('hora', nova()), 'passou-fim': () => { paraAlarme(); abre('fim', nova({ caixaOk: false })); }, 'passou-segue': () => abre('hora', nova({ cobrado: true })),
    async 'hora-ok'() { const m = U.m, q = le(U.maq), est = estranho(q, m, m.inj, 'hora'); if (est) { m.erro = est; return desenha(); } const sid = q.s.id, r = await B.rpc('apontar', { maquina: q.nome, sessao: q.s.id, injetadas: m.inj, refugo: m.ref, motivo: m.obs.trim() }); if (r.error) { m.erro = r.error.message; return desenha(); } paraAlarme(); const e = B.visao(U.maq), z = R.sessao(e, sid), c = z && R.casas(e, sid, z.trechos, INTERVALO()).feitas.slice(-1)[0]; if (!c) { U.m = null; return desenha(); } abre('resultado', { inj: c.injetadas, novas: m.inj, ms: c.duracao_ms, meta: c.meta_hora * c.duracao_ms / R.HORA, p: X.pctDe(c) }); },
    trocar: b => { const q = le(U.maq), para = b.dataset.para || null; if (para && !q.s) return AC.retomar(b); abre('trocar', nova({ passo: para ? 'conta' : 'quem', para, novo: null, turno: turnoSugerido(q.t, (q.s || q.quem).turno_id) })); },
    'troca-turno': b => { U.m.turno = Number(b.dataset.id); desenha(); },
    'troca-volta': b => { const q = le(U.maq); if (!q.s) return AC.retomar({ dataset: { para: b.dataset.id } }); Object.assign(U.m, { passo: 'conta', para: b.dataset.id, novo: null }); desenha(); },
    'troca-novo': b => { const q = le(U.maq), o = operadores().find(x => x.id === b.dataset.id); if (!q.s) { const u = q.quem, sob = u.borracha.filter(x => x.tipo === 'sobrou').pop(); return preparaNovo(o, u, sob ? sob.kg : 0); } Object.assign(U.m, { passo: 'conta', novo: o.id, para: null }); desenha(); },
    async 'troca-ok'() { const m = U.m, q = le(U.maq), sai = q.s, dest = m.para, novo = m.novo && operadores().find(o => o.id === m.novo); if (!(await pausa(q, m))) return; const sobra = m.sob; U.m = null; if (dest) { await volta(U.maq, dest); desenha(true); lembraEncerrar(sai.id); } else preparaNovo(novo, sai, sobra); },
    borracha: () => abre('borracha', {}), 'caixa-sobra': b => { U.m.tirar = b.dataset.id === 'tirar'; U.m.erro = ''; desenha(); }, ate: b => { U.m.ate = b.dataset.id; U.m.erro = ''; desenha(); }, falta: b => abre('falta', { id: b.dataset.id }),
    'falta-enc': b => { const id = b.dataset.maq || U.maq, q = le(id), s = R.sessao(q.e, b.dataset.id), de = U.tela; if (!s) return toast('Esse turno já foi encerrado.'); if (s.situacao === 'rodando') { abreMaquina(id); return abre('fim', nova({ caixaOk: false, de })); } U.maq = id; U.enc = Object.assign(fechamento(q, s, { inj: 0, ref: 0 }), { de }); vai('encerrar'); },
    pausar: () => abre('pausar', nova()), async 'pausar-ok'() { if (await pausa(le(U.maq), U.m)) { U.m = null; desenha(true); } },
    async retomar(b) { const id = U.maq; U.m = null; await volta(id, b.dataset.para); if (U.tela !== 'producao') vai('producao', true); else desenha(true); },
    encerrar: () => abre('fim', nova({ caixaOk: false })), 'fim-caixa': b => { if (b.dataset.id === 'nao') { const q = le(U.maq); return abre('caixa', novaCaixa(q, true)); } U.m.caixaOk = b.dataset.id; desenha(); }, 'fim-depois': () => abre('fim', nova({ caixaOk: 'sim' })),
    'fim-ok'() {
      const m = U.m, q = le(U.maq), s = q.s, dentro = R.tetoBorracha(q.e, s), sh = semHora(q, m); if (sh) m.erro = sh; else if (m.kg == null) m.erro = 'Pese a borracha que sobrou na máquina.'; else if (m.kg > dentro + 0.05) m.erro = `Sobrou mais do que entrou (${kg(dentro)}). Confira o peso.`; else if (m.ref > m.inj * s.cavidades) m.erro = 'Refugo maior que a produção.'; else m.erro = estranho(q, m, m.inj, 'fim'); if (m.erro) return desenha();
      U.enc = Object.assign(fechamento(q, s, m, fimEm(q, m)), { de: m.de, fora: R.caixaAberta(q.e, s.op).inj + m.inj, inj0: q.tot.injetadas + m.inj, caixa: m.caixaOk }); vai('encerrar');
    },
    async 'enc-ok'() {
      const f = U.enc, q = le(U.maq), falta = f.ref > 0 && !f.motref ? 'Escolha o motivo do refugo.' : f.motref === 'Outro' && !f.motrefTxt.trim() ? 'Escreva o motivo do refugo.' : f.parada === 'Outro' && !f.paradaTxt.trim() ? 'Escreva o que parou a máquina.' : !f.lib1 || !f.lib2 ? 'Marque as duas liberações.' : ''; if (falta) return toast(falta);
      const r = await B.rpc('encerrar_producao', { maquina: q.nome, sessao: f.id, fechamento: { injetadas: f.inj, refugo: f.ref, cavidades: f.cav, qtd_pecas: f.pecas, motivo_refugo: f.motref, motivo_refugo_detalhe: f.motref === 'Outro' ? f.motrefTxt.trim() : '', material: R.sessao(q.e, f.id).material, peso_mp: f.usado, peso_sobra_mp: f.sobra, refugo_arame: f.arame, hora_extra: f.he, hora_extra_detalhe: f.he === 'sim' && f.extra ? `${f.extra} min` : '', motivo_parada: f.parada, parada_detalhe: f.parada === 'Outro' ? f.paradaTxt.trim() : '', liberacao1: f.lib1, liberacao2: f.lib2 }, fim_em: f.fim ? R.iso(f.fim) : undefined, pesou: true, kg_peca: pesoPeca(ordem(R.sessao(q.e, f.id).op)) }); if (avisa(r)) return;
      const h = B.visao(U.maq).historico_turnos.find(x => x.id === f.id); hist.length = 0; U.tela = f.de === 'responsavel' ? 'responsavel' : B.visao(U.maq).producoes_ativas.length ? 'producao' : 'inicial'; U.enc = null; abre('resumo', { h }); desenha(true);
    },
    caixa: () => abre('caixa', novaCaixa(le(U.maq))),
    async 'caixa-ok'() {
      const m = U.m, q = le(U.maq), s = q.s, x = contaCaixa(q, m); if (!(x.tot > 0)) { m.erro = 'Informe as injetadas da caixa.'; return desenha(); } if (x.ref > x.tot * s.cavidades) { m.erro = 'Refugo maior que a produção da caixa.'; return desenha(); }
      const est = estranho(q, m, x.novas, 'caixa'); if (est) { m.erro = est; return desenha(); }
      const r = await B.rpc('fechar_caixa', { maquina: q.nome, sessao: s.id, injetadas: x.tot, refugo: x.ref, tirar: !!(x.sobra && m.tirar), lote_mp: m.lote, lote_arame: m.arame }); if (r.error) { m.erro = r.error.message; return desenha(); }
      const c = B.visao(U.maq).historico_caixas.slice(-1)[0], em = R.ms(c.fechado_em); abre('etiqueta', { fim: m.fim, inj: c.injetadas, em, d: { peca: c.peca, material: c.material, num: c.caixa_num, operador: c.operador, qtd: c.qtd_pecas - c.refugo, data: `${R.dma(em)} ${hm(em)}`, op: c.op, maquina: c.maquina, lote: c.lote_mp, arame: c.lote_arame } });
    },
    imprimir: () => { $('#papel').innerHTML = papel(U.m.d); window.print(); },
    chamar: () => abre('chamar', { mot: '', obs: '', erro: '' }), 'chamar-mot': b => { U.m.mot = b.dataset.id; desenha(); },
    async 'chamar-ok'() { const m = U.m, q = le(U.maq); if (m.mot === 'Outro' && !m.obs.trim()) { m.erro = 'Descreva o problema.'; return desenha(); } if (avisa(await B.from('chamados').insert({ sessao_id: q.s.id, maquina: q.nome, motivo: m.mot, detalhe: m.obs.trim() || null, turno: q.s.turno, operador: q.s.operador }))) return; U.m = null; toast('Chamado enviado. O responsável já vê no ao vivo.'); desenha(); },
    async resolve(b) { if (avisa(await B.from('chamados').update({ status: 'concluido', resolvido_em: R.iso(B.agora()), responsavel_resolveu: (B.tabela('responsaveis').find(r => turnosDeAgora(B.agora()).some(t => t.id === r.turno_id)) || {}).nome || 'Responsável' }).eq('id', b.dataset.id))) return; toast('Chamado resolvido.'); if (U.m && U.m.tipo === 'chamar') U.m = null; desenha(); },
    conserto: () => abre('conserto', { obs: '', erro: '' }),
    async 'conserto-ok'() { const m = U.m, q = le(U.maq); if (!m.obs.trim()) { m.erro = 'Escreva o que aconteceu.'; return desenha(); } if (avisa(await B.from('manutencoes_maquina').insert({ sessao_id: q.s.id, maquina: q.nome, motivo: m.obs.trim(), operador: q.s.operador, turno: q.s.turno }))) return; await B.from('maquinas').update({ situacao_manual: 'manutencao' }).eq('id', q.id); desenha(); },
    async 'conserto-fim'() { const q = le(U.maq); if (avisa(await B.from('manutencoes_maquina').update({ finalizado_em: R.iso(B.agora()) }).eq('id', q.conserto.id))) return; await B.from('maquinas').update({ situacao_manual: null }).eq('id', q.id); U.m = null; toast('Máquina de volta. O cronômetro continua de onde parou.'); desenha(true); },
    maquina: b => abre('maquina', { id: b.dataset.id }), filtro: b => { U.filtro = U.filtro === b.dataset.id ? null : b.dataset.id; desenha(); },
    'enc-motref': b => { U.enc.motref = b.dataset.id; desenha(); }, 'enc-he': b => { U.enc.he = b.dataset.id; desenha(); }, 'enc-parada': b => { U.enc.parada = b.dataset.id; desenha(); }, 'enc-lib1': b => { U.enc.lib1 = b.dataset.id; desenha(); }, 'enc-lib2': b => { U.enc.lib2 = b.dataset.id; desenha(); },
    fecha: () => { if (U.m && U.m.cobrado) return; U.m = null; paraAlarme(); desenha(); }, tec: b => campoTec(b.dataset.campo), tecla: b => digita(b.dataset.id), 'tec-fecha': () => { U.tec = null; desenha(); },
    'tec-op': b => { const k = U.tec; U.tec = null; k.ok(b.dataset.id); desenha(); }, 'tec-igual': () => { const k = U.tec; U.tec = null; k.ok(k.ult); desenha(); },
    'tec-ok': () => { const k = U.tec; if (!k || k.op) return; if ((k.txt || k.obriga) && !k.v) return k.obriga ? toast('Digite o valor que está na máquina.') : undefined; const v = k.txt ? k.v.replace(',', '') : k.dec ? parseFloat((k.v || '0').replace(',', '.')) || 0 : parseInt(k.v || '0', 10) || 0; if (k.confere && k.certo !== v) { const d = k.confere(v); if (d) { k.aviso = d; k.certo = v; return desenha(); } } U.tec = null; k.ok(v); desenha(); },
    atualiza: () => { toast('Atualizando…'); V.aplica(); }, instalar: () => V.instala().then(() => desenha()), tentar: () => { toast('Tentando de novo…'); B.tentar(); }, 'abre-ligar': () => { U.lg = { link: '', cod: '', erro: '', indo: false }; abre('ligar', {}); }
  };
  const novaCaixa = (q, fim) => { return { inj: 0, ref: 0, tot: null, tirar: false, lote: q.s.lote_mp, arame: q.s.lote_arame, erro: '', fim: !!fim }; };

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
  function cobra() { if (U.tela !== 'producao' || U.m || U.tec || !U.maq) return; const q = le(U.maq); if (!q.s || q.conserto || decorrido(q) < INTERVALO() * MIN) return; abre(passou(q.s, q.t) > 10 ? 'passou' : 'hora', nova({ cobrado: true })); document.documentElement.classList.add('cobrando'); /* duas horas depois do fim do turno não tem mais ninguém ali: para de tocar, mas a janela continua */ const som1 = () => { const z = U.maq && le(U.maq); if (z && z.s && passou(z.s, z.t) < 120) toca(); }; som1(); alarme = setInterval(som1, 5000); }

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
      let h = ''; const k = x.dataset.d; if (DES[k]) h = DES[k](x); else if (k === 'palco') { const q = U.maq && le(U.maq); if (q && q.s) h = X.anelTurno(q.e, q.quem, q.t, INTERVALO()); } else { const q = le(x.dataset.id), dia = R.diaDaMaquina(q.t); h = k === 'dia' ? X.trilho(q.e, q.t, dia, { alt: 18, passo: 180 }) : X.anelDia(q.e, q.t, dia); }
      if (x._h !== h) { x._h = h; x.innerHTML = h; }
    }
  }
  function desenha(novo) {
    const r = document.documentElement; r.classList.toggle('ocupado', B.ocupado); if (B.convidado) { Object.assign(U.lg, B.convidado); B.convidado = null; } if (!B.pronto) {
      const h = `<section class="tela inicial"><div class="ini-centro">${logo('grande')}<h1>${B.ligado === false ? 'Ligar este aparelho' : 'Terminal de Produção'}</h1>${B.ligado === false ? formLigar() : `<p class="sub">${B.semRede ? 'Sem internet. Na primeira vez o aparelho precisa dela para buscar os cadastros.' : B.erro ? esc(B.erro) : B.demora ? 'A planilha está demorando para responder.' : 'Abrindo…'}</p>${B.demora || B.erro || B.semRede ? `<button class="bt grande curto" data-ac="tentar">${ic('novo')}Tentar de novo</button><button class="bt grande curto" data-ac="abre-ligar">Trocar link ou código</button>` : ''}`}</div></section>`; if (h !== ultima) { poe($('#tela'), h); ultima = h; }
      const j = U.m && U.m.tipo === 'ligar' ? JAN.ligar(U.m) : ''; if (j !== ultimaJ) { poe($('#janela'), j); ultimaJ = j; } return barra(); }
    if (U.tela === 'admin' && !B.senha) { U.tela = 'modo'; hist.length = 0; hist.push('inicial'); U.m = { tipo: 'senha', v: '', erro: 'Entre de novo no Admin.', indo: false }; }
    if ((U.tela === 'producao' || U.tela === 'encerrar') && !(U.maq && le(U.maq).quem) && !(U.m && U.m.tipo === 'resumo')) { U.tela = 'inicial'; U.m = null; hist.length = 0; memo.grava('maq', null); }
    const q = U.maq && ['producao', 'encerrar'].includes(U.tela) ? le(U.maq) : null; if (U.m && ['hora', 'passou', 'trocar', 'pausar', 'fim', 'caixa', 'chamar', 'conserto', 'borracha'].includes(U.m.tipo) && !(U.m.tipo === 'trocar' && U.m.passo === 'quem') && q && !q.s) U.m = null; if (q && q.s && q.conserto && !U.m && U.tela === 'producao') U.m = { tipo: 'conserto', obs: '', erro: '' }; if (U.m && U.m.tipo === 'conserto' && U.m.viu && q && !q.conserto) U.m = null; else if (U.m && U.m.tipo === 'conserto' && q && q.conserto) U.m.viu = true;
    r.dataset.tela = U.tela; const h = TELAS[U.tela](), ch = semRelogio(h); if (novo || ch !== ultima) { poe($('#tela'), h, novo); ultima = ch; }
    const j = U.m ? JAN[U.m.tipo](U.m) : '', cj = semRelogio(j); /* só entra deslizando quando abre: a cada tecla ela é refeita, e piscar no meio da digitação atrapalha */ if (cj !== ultimaJ) { $('#janela').toggleAttribute('data-abre', !ultimaJ); poe($('#janela'), j, !ultimaJ); ultimaJ = cj; } const k = U.tec ? teclado() : ''; if (k !== ultimoK) { $('#teclado').toggleAttribute('data-abre', !ultimoK); poe($('#teclado'), k); ultimoK = k; }
    const dono = U.tela === 'confirmar' ? U.operador && U.operador.turno_id : q && q.quem && q.quem.turno_id; $('#janela').className = $('#teclado').className = dono ? 't' + dono : ''; $('#janela').inert = !!U.tec; $('#tela').inert = !!(U.m || U.tec); preenche(); barra();
  }
  let minuto = 0;
  function tique() {
    if (!B.pronto) return; const t = B.agora(), q = U.maq && U.tela === 'producao' ? le(U.maq) : null;
    for (const x of $$('[data-v]')) { const v = x.dataset.v, de = Number(x.dataset.de); let n = null; if (v === 'hora') n = hm(t); else if (v === 'ha') n = dur(t - de); else if (v === 'ha-s') n = hms(t - de); else if (v === 'crono' && q && q.s) n = hms(R.cronometro(q.e, q.s, t)); else if (v === 'prox' && q && q.s) n = proximo(q); else if (v === 'prox-m') { const z = le(x.dataset.id); if (z.s && !z.conserto) n = proxTx(z); } if (n != null && x.textContent !== n) x.textContent = n; }
    const m = Math.floor(t / 15000); if (m !== minuto) { minuto = m; desenha(); } cobra(); acende();
  }
  /* faixas do topo: só aparecem quando alguém precisa saber de alguma coisa */
  let ultimaF = '';
  function barra() {
    const n = B.fila.length + B.fotos.length, f = (cl, i, tx, bt, ac) => `<div class="fx ${cl}">${ic(i)}<span>${tx}</span>${bt ? `<button data-ac="${ac}">${bt}</button>` : ''}</div>`, guard = n === 1 ? '<b>1 lançamento guardado aqui</b>, vai sozinho quando ela voltar.' : `<b>${int(n)} lançamentos guardados aqui</b>, vão sozinhos quando ela voltar.`;
    const h = (V.nova() || B.velho() ? f('nova', 'novo', B.velho() ? '<b>O terminal mudou.</b> Atualize para continuar apontando.' : '<b>Tem versão nova do terminal.</b> Leva uns segundos e nada se perde.', 'Atualizar', 'atualiza') : '')
      + (B.pronto && B.ligado === false ? f('ruim', 'elo', `<b>Este aparelho saiu da planilha.</b> ${B.motivo === 'codigo' ? 'O código dos tablets mudou.' : esc(B.motivo)}${n ? ` ${int(n)} para gravar.` : ''}`, 'Digitar código', 'abre-ligar') : B.pronto && B.semRede ? f('rede', 'nuvem', `Sem internet. ${n ? guard : 'Pode continuar: o que apontar fica guardado aqui.'}`) : B.pronto && B.erro ? f('ruim', 'alerta', `${esc(B.erro)}${n ? ` <b>${int(n)} guardados aqui.</b>` : ''}`, 'Tentar', 'tentar') : '')
      + (new Date().getTimezoneOffset() !== 180 ? f('ruim', 'relogio', '<b>O fuso horário deste aparelho está errado.</b> Ajuste para o horário de Brasília.') : '');
    if (h !== ultimaF) { ultimaF = h; $('#faixa').innerHTML = h; medeBarra(); }
  }
  let tt = null; function toast(m, ms) { const e = $('#toast'); e.textContent = m; e.classList.add('vis'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('vis'), ms || 2800); }

  document.addEventListener('click', ev => { const b = ev.target.closest('[data-ac]'); if (!b || b.disabled || !b.dataset.ac) return; const f = AC[b.dataset.ac]; if (f) Promise.resolve(f(b)).catch(e => { console.error(e); toast('Algo deu errado. Tente de novo.'); }); });
  document.addEventListener('input', ev => { const i = ev.target.id, v = ev.target.value; if (i === 'busca-op') { U.busca = v; desenha(); } else if (i === 'obs' && U.m) U.m.obs = v; else if (i === 'enc-motref-txt') U.enc.motrefTxt = v; else if (i === 'enc-parada-txt') U.enc.paradaTxt = v; });
  for (const [ev, k] of [['input', 'in'], ['change', 'ch']]) document.addEventListener(ev, e => { const n = e.target.dataset && e.target.dataset[k]; if (n && ENT[n]) ENT[n](e.target.type === 'checkbox' ? e.target.checked : e.target.value, e.target); });
  document.addEventListener('keydown', ev => { if (U.tec) { if (/^\d$/.test(ev.key)) digita(ev.key); else if (ev.key === ',' || ev.key === '.') digita(','); else if (ev.key === 'Backspace') digita('apaga'); else if (ev.key === 'Enter') { ev.preventDefault(); AC['tec-ok'](); } else if (ev.key === 'Escape') AC['tec-fecha'](); return; } if (ev.key === 'Escape' && U.m && !['resumo', 'conserto'].includes(U.m.tipo)) AC.fecha(); });
  document.addEventListener('submit', async ev => {
    const k = ev.target.dataset.form; if (k !== 'ligar' && k !== 'senha') return; ev.preventDefault();
    if (k === 'ligar') { const f = U.lg; if (f.indo) return; f.indo = true; f.erro = ''; desenha(); const er = await B.ligar(B.link() && !f.outra ? B.link() : f.link, f.cod); f.indo = false; f.erro = er; if (!er) { U.lg = { link: '', cod: '', erro: '', indo: false }; if (U.m && U.m.tipo === 'ligar') U.m = null; toast('Aparelho ligado na planilha.'); } return desenha(true); }
    const m = U.m; if (m.indo) return; if (!m.v) { m.erro = 'Digite a senha.'; return desenha(); } m.indo = true; m.erro = ''; desenha(); const er = await B.entrarAdmin(m.v); if (U.m !== m) return; m.indo = false; m.erro = er; if (er) { m.v = ''; desenha(); return foca('#adm-senha'); } vai('admin');
  });
  Object.assign(ENT, { 'lg-link': v => { U.lg.link = v; }, 'lg-cod': v => { U.lg.cod = v; }, senha: v => { if (U.m) U.m.v = v; } });
  const foca = s => { const e = $(s); if (e) e.focus(); };
  const medeBarra = () => document.documentElement.style.setProperty('--bt', $('#faixa').offsetHeight + 'px'); medeBarra(); if (window.ResizeObserver) new ResizeObserver(medeBarra).observe($('#faixa')); else addEventListener('resize', medeBarra);
  /* o botão de voltar do tablet volta uma tela em vez de fechar o app no meio da produção */
  const poeVolta = () => { try { history.pushState({ vb: 1 }, ''); } catch (e) { /* sem histórico, o botão só fecha */ } }; let temVolta = false;
  document.addEventListener('click', () => { if (!temVolta) { temVolta = true; poeVolta(); } }, true);
  addEventListener('popstate', () => { temVolta = false; if (!B.pronto) return; if (U.cam) U.cam(null); else if (U.tec) AC['tec-fecha'](); else if (U.m) { if (!['resumo', 'conserto'].includes(U.m.tipo)) AC.fecha(); } else if (U.tela === 'admin' || U.tela === 'aovivo') AC['sai-vivo'](); else if (!['inicial', 'producao'].includes(U.tela)) AC.voltar(); });
  /* com alguém produzindo, a tela não apaga: apagada, o aviso da hora não toca */
  let luz = null, pedindo = false; const mexeu = { t: Date.now() }; for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { mexeu.t = Date.now(); }, true);
  async function acende() { const quer = !document.hidden && ((U.tela === 'producao' && U.maq && le(U.maq).quem && passou(le(U.maq).quem, B.agora()) < 120) || U.tela === 'aovivo' || U.tela === 'responsavel' || U.tela === 'coleta'); if (!quer) { if (luz) { luz.release().catch(() => {}); luz = null; } return; } if (luz || pedindo || !navigator.wakeLock) return; pedindo = true; try { luz = await navigator.wakeLock.request('screen'); luz.addEventListener('release', () => { luz = null; }); } catch (e) { luz = null; } pedindo = false; }
  B.ritmo = () => ({ aovivo: 8000, responsavel: 7000, admin: 15000 }[U.tela] || (U.tela === 'producao' ? 15000 : Date.now() - mexeu.t > 10 * MIN ? 60000 : 20000));
  B.ouvir(() => desenha()); V.ouvir(() => desenha()); B.aoRecusar((x, e) => { if (!B.pronto || (U.m && U.m.tipo !== 'recusado') || U.tec) toast(e, 6000); else abre('recusado', { tx: e }); desenha(true); });
  desenha(); (() => { B.abrir(); const espera = setInterval(() => { if (!B.pronto) return; clearInterval(espera); const m = memo.le('maq'); if (m && B.maquinas().some(x => x.id === m) && le(m).quem && U.tela === 'inicial') { U.maq = m; U.tela = 'producao'; } desenha(true); tique(); if (memo.le('versao') && memo.le('versao') !== V.atual) toast('Terminal atualizado.'); memo.grava('versao', V.atual); }, 60); })(); setInterval(tique, 1000);
  window.Terminal = { U, AC, TELAS, JAN, ENT, DES, le, desenha, vai, kit: { $, $$, T, esc, int, dec, kg, hm, hms, dur, hmin, p2, primeiro, hmd, nomeCurto, iniciais, plural, ic, logo, letra, cab, janela, erro, toast, avisa, abre, abreTec, turnosDeAgora, minutoDe, refeicaoDe, nomeRef, oA, pausasTx, ordem, operadores, borrachaDe, memo, cartao, tiraHoras, atrasoHora, ICONE, GRUPOS, INTERVALO, etiquetaQr: qr, audio: () => som, vivoMiolo, mediaChamados, passou, faltaEncerrar, esquecidos } };
})();

/* ===================== admin.js ===================== */
/* Responsável e Admin: chamados, painel, planilha, histórico e cadastros, com as mesmas peças da tela do operador. */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, X = window.Desenhos, V = window.Versao, Ab = window.Abas, { U, AC, TELAS, JAN, ENT, DES, le, desenha, vai, kit: K } = window.Terminal, MIN = R.MIN, DIA = 86400000;
  const { $, $$, esc, int, dec, kg, hm, dur, hmin, p2, primeiro, hmd, nomeCurto, iniciais, plural, ic, logo, letra, cab, janela, erro, toast, avisa, abre, turnosDeAgora, nomeRef, refeicaoDe, oA, pausasTx, memo } = K;
  Object.assign(K.T, {
    painel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 3v4.5"/>', tabela: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M3 10h18M3 15h18M9.5 4.5v15"/>', historico: '<path d="M4 12a8 8 0 108-8 8.3 8.3 0 00-6 2.6L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M12 8v4.4l3 1.8"/>', pessoas: '<circle cx="9" cy="8" r="3.6"/><path d="M2.5 20c.2-3.9 2.9-6.4 6.5-6.4s6.3 2.5 6.5 6.4"/><path d="M15.5 4.8a3.6 3.6 0 010 6.4M18 14.2c2.1.9 3.4 3 3.5 5.8"/>',
    ordem: '<rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 4.5V3h6v1.5M9 10.5h6M9 15h4"/>', ajustes: '<path d="M4 7h9M17.5 7H20M4 17h2.5M11 17h9"/><circle cx="15.2" cy="7" r="2.3"/><circle cx="8.8" cy="17" r="2.3"/>', baixar: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5"/><path d="M4.5 20h15"/>', copiar: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/><path d="M15.5 8.5V6.5A2.5 2.5 0 0013 4H6.5A2.5 2.5 0 004 6.5V13a2.5 2.5 0 002.5 2.5h2"/>', lixo: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>', som: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.5 4.5 0 010 6M18 6.5a8 8 0 010 11"/>', mudo: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>', fora: '<path d="M13.5 4.5H19.5V10.5"/><path d="M19.5 4.5L11 13"/><path d="M17.5 13.5V18a1.5 1.5 0 01-1.5 1.5H6A1.5 1.5 0 014.5 18V8A1.5 1.5 0 016 6.5h4.5"/>', aparelho: '<rect x="6" y="2.8" width="12" height="18.4" rx="2.4"/><path d="M10.8 18.2h2.4"/>'
  });
  const A = U.adm = { sec: 'painel', refugo: 'motivo', resp: { ver: ['maquinas', 'parametros'].includes(memo.le('resp')) ? memo.le('resp') : 'chamados', st: '', per: 'hoje', maq: '' }, som: memo.le('som') !== 'nao', f: { per: '7', de: '', ate: '', turno: '', maq: '', op: '' }, busca: '', st: 'aberta', cfg: 'maquinas' };
  const LIMITE = 30, TETO = 1.2, soma = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), maisUsado = l => { const c = {}; for (const x of l) c[x] = (c[x] || 0) + 1; return Object.keys(c).sort((a, b) => c[b] - c[a])[0]; };
  const opt = (v, tx, sel) => `<option value="${esc(v)}"${String(sel) === String(v) ? ' selected' : ''}>${esc(tx)}</option>`, chip = (ac, id, tx, sel, cl) => `<button class="fil${sel ? ' sel' : ''} ${cl || ''}" data-ac="${ac}" data-id="${esc(id)}" aria-pressed="${!!sel}">${tx}</button>`;
  const dm = d => { const x = new Date(d); return `${p2(x.getDate())}/${p2(x.getMonth() + 1)}`; }, curta = n => (/HORIZ/.test(n) ? 'Horizontal' : n.replace('INJETORA-', 'Injetora ')), iso = d => { const x = new Date(d); return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`; }, deIso = v => { const [a, m, d] = v.split('-').map(Number); return a > 2000 && m && d ? new Date(a, m - 1, d).getTime() : null; };

  /* ---------- todas as produções, encerradas e abertas, no mesmo formato ---------- */
  function sessoes() {
    const l = B.tabela('historico_turnos').map(h => ({ id: h.id, maquina: h.maquina, turno: h.turno_id, operador: h.operador, op: h.op, peca: h.peca, material: h.material, injetadas: h.injetadas, refugo: h.refugo, pecas: h.qtd_pecas, boas: h.total_produzido, cavidades: h.cavidades, meta: h.meta_hora || 0, esperado: (h.meta_hora || 0) * (h.duracao_ms || 0) / R.HORA, maq: h.maquina_ms || h.duracao_ms || 0, mnt: h.manutencao_ms || 0, motivo: h.motivo_refugo, caixas: h.caixas_fechadas, fim: R.ms(h.finalizado_em), dia: R.diaDoH(h), aberta: false, h })), t = B.agora();
    for (const m of B.maquinas()) { const e = B.visao(m.id); for (const s of e.producoes_ativas) { const x = R.totais(e, s.id), ate = s.situacao === 'rodando' ? t : R.ms(s.pausada_em); l.push({ id: s.id, maquina: m.nome, turno: s.turno_id, operador: s.operador, op: s.op, peca: s.peca, material: s.material, injetadas: x.injetadas, refugo: x.refugo, pecas: x.pecas, boas: x.boas, cavidades: s.cavidades, meta: s.meta_hora, esperado: x.esperado, maq: R.somaTrechos(e, s, ate, 'maquina'), mnt: R.tempoConserto(e, s, ate), motivo: null, caixas: x.caixas, fim: null, dia: R.diaDe(s), aberta: true, viva: s.situacao === 'rodando', esquecido: K.passou(s, t) >= (s.situacao === 'rodando' ? 15 : 10) }); } }
    return l;
  }
  /* cada produção pesa no máximo 120% do esperado: um número digitado errado não puxa a média do dia inteiro */
  const pct = l => { const e = soma(l, s => s.esperado); return e > 0 ? Math.round(soma(l, s => Math.min(s.injetadas, s.esperado * TETO)) / e * 100) : null; };
  const pctUm = s => (s.esperado > 0 ? Math.round(s.injetadas / s.esperado * 100) : null), refPct = l => { const p = soma(l, s => s.pecas); return p ? soma(l, s => s.refugo) / p * 100 : null; }, zRef = r => (r == null ? 'calc' : r < 2 ? 'bom' : r < 5 ? 'medio' : 'baixo'), pc = v => (v == null ? '–' : v + '%');

  /* o histórico vem da planilha quando alguém pede. Enquanto não chega, a tela mostra o que já tem e diz que está buscando */
  const buscando = (tb, de) => ({ carregando: `<p class="busca-h">${ic('novo')}Buscando o histórico na planilha…</p>`, erro: `<p class="busca-h ruim">${ic('nuvem')}Não consegui buscar o histórico agora. Tento de novo sozinho.</p>` }[B.precisa(tb, de)] || '');
  const inicioDoMes = () => { const h = new Date(R.diaDaMaquina(B.agora())); return new Date(h.getFullYear(), h.getMonth(), 1).getTime(); };
  const pelaMetade = f => { const l = B.pelaMetade().filter(f); return l.length ? `<p class="nota atencao">${ic('alerta')}<span>Falta completar na planilha: ${l.map(esc).join('; ')}.</span></p>` : ''; };

  /* ---------- responsável ---------- */
  const achaChamado = id => B.tabela('chamados').find(c => c.id === id), respAgora = () => { const t = turnosDeAgora(B.agora()).map(x => x.id); return B.tabela('responsaveis').filter(r => t.includes(r.turno_id)); };
  DES.espera = x => { const m = B.agora() - Number(x.dataset.de), c = 2 * Math.PI * 27, p = Math.min(1, m / (LIMITE * MIN)); x.parentNode.classList.toggle('tarde', m > LIMITE * MIN); return `<svg viewBox="0 0 64 64" aria-hidden="true"><circle class="es-leito" cx="32" cy="32" r="27"/><circle class="es-cheio" cx="32" cy="32" r="27" stroke-dasharray="${(p * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 32 32)"/></svg><b>${Math.max(1, Math.round(m / MIN)) < 100 ? Math.max(1, Math.round(m / MIN)) : dur(m)}</b>${m < 100 * MIN ? '<small>min</small>' : ''}`; };
  const relogio = de => `<span class="espera" data-d="espera" data-de="${de}"></span>`;
  const idMaq = nome => (B.maquinas().find(m => m.nome === nome) || {}).id, verMaq = nome => { const id = idMaq(nome); return id ? `<button class="bt" data-ac="maquina" data-id="${id}">Ver máquina</button>` : ''; };
  /* o responsável tem três visões, sempre a um toque uma da outra: quem está chamando, como está cada injetora e a coleta de parâmetros */
  TELAS.responsavel = () => {
    const t = B.agora(), F = A.resp, qs = B.maquinas().map(m => le(m.id)), ab = B.tabela('chamados').filter(c => c.status === 'pendente').length, tarde = qs.filter(q => K.atrasoHora(q)).length, prod = qs.filter(q => q.s && !q.conserto).length, quem = respAgora().map(r => `<span class="de-agora">${letra(r.turno_id)}${esc(primeiro(r.nome))}</span>`).join(''), media = K.mediaChamados(), maq = F.ver === 'maquinas', col = F.ver === 'parametros', fc = K.coleta.faltam(qs);
    const aba = (k, i, n, tx, cl) => `<button class="rv${F.ver === k ? ' sel' : ''}${cl ? ' ' + cl : ''}" data-ac="resp-ver" data-id="${k}" aria-pressed="${F.ver === k}">${ic(i)}<span><b>${n}</b>${tx}</span></button>`;
    return `<section class="tela resp">${cab('Responsável', quem, 'voltar', `<div class="vivo-hora"><b data-v="hora">${hm(t)}</b><span>${media == null ? '' : `atende em ${dur(media)}, em média`}</span></div><button class="volta som" data-ac="resp-som" aria-label="${A.som ? 'Desligar' : 'Ligar'} o som de chamado novo" aria-pressed="${A.som}">${ic(A.som ? 'som' : 'mudo')}</button>`)}
      <div class="resp-nav"><nav class="rvs" aria-label="O que ver">${aba('chamados', 'sino', 'Chamados', ab ? plural(ab, 'aberto', 'abertos') : 'nenhum aberto', ab ? 'tem' : '')}${aba('maquinas', 'pulso', 'Máquinas', tarde ? `${tarde} sem apontar` : `${prod} de ${qs.length} produzindo`, tarde ? 'cobra' : '')}${aba('parametros', 'painelMaq', 'Parâmetros', fc ? (fc === 1 ? 'falta 1 injetora' : `faltam ${fc} injetoras`) : 'nada para coletar', fc ? 'pede' : '')}</nav>${col ? '' : maq ? respFiltro(qs) : `<div class="filtros">${chip('resp-maq', '', 'Todas', !F.maq)}${B.maquinas().map(m => chip('resp-maq', m.nome, esc(curta(m.nome)), F.maq === m.nome)).join('')}</div>`}</div>
      ${col ? K.coleta.lista(qs) : maq ? respMaquinas(qs) : respChamados(t, F, qs)}</section>`;
  };
  function respChamados(t, F, todas) {
    const todos = B.tabela('chamados').filter(c => !F.maq || c.maquina === F.maq), ab = todos.filter(c => c.status === 'pendente').sort((a, b) => R.ms(a.criado_em) - R.ms(b.criado_em)), de = F.per === 'hoje' ? R.comecoDoDia(t) : F.per === '7' ? t - 7 * DIA : 0;
    const ok = todos.filter(c => c.status !== 'pendente' && R.ms(c.criado_em) >= de).sort((a, b) => R.ms(b.resolvido_em) - R.ms(a.resolvido_em)), qs = todas.filter(q => !F.maq || q.nome === F.maq), mnt = qs.filter(q => q.conserto), bor = qs.map(q => ({ q, b: !q.conserto && K.borrachaDe(q) })).filter(x => x.b && (x.b.injetadas < 1 || (x.b.falta != null && x.b.falta < 30))), fe = K.esquecidos().filter(x => !F.maq || x.nome === F.maq);
    const at = qs.map(q => ({ q, min: K.atrasoHora(q) })).filter(x => x.min >= 15 && !fe.some(f => f.s.id === x.q.s.id));
    return `<div class="resp-corpo" data-rola="resp"><div class="resp-ab"><h2>Abertos<em>${ab.length}</em></h2>${ab.map(c => `<article class="chamado">${relogio(R.ms(c.criado_em))}<div class="ch-tx"><span>${esc(c.maquina)}</span><h3>${esc(c.motivo)}</h3>${c.detalhe ? `<p>${esc(c.detalhe)}</p>` : ''}<span class="ch-pe">${c.operador ? `${letra(idTurno(c.turno))}${esc(c.operador)}` : 'Sem operador'}, às ${hm(R.ms(c.criado_em))}</span></div><div class="ch-bt"><button class="bt primario" data-ac="resolver" data-id="${esc(c.id)}">Resolver</button>${verMaq(c.maquina)}</div></article>`).join('') || `<div class="limpo">${ic('certo', 'g')}<b>Nenhum chamado aberto</b><span>Quando um operador chamar, aparece aqui na hora.</span></div>`}
        ${mnt.length || bor.length || fe.length || at.length ? '<h2>Precisa de atenção</h2>' : ''}${fe.map(({ maq, nome, s, passou }) => `<article class="chamado fe"><span class="espera gota">${ic('fim', 'g')}</span><div class="ch-tx"><span>${esc(nome)}, turno sem encerrar</span><h3>${esc(s.operador)}</h3><span class="ch-pe">${letra(s.turno_id)}<span>${s.situacao === 'rodando' ? 'Ainda produzindo' : `Parou às ${hmd(R.ms(s.pausada_em))}`}, o turno acabou há ${dur(passou * MIN)}</span></span></div><div class="ch-bt"><button class="bt" data-ac="falta-enc" data-maq="${maq}" data-id="${esc(s.id)}">Encerrar</button></div></article>`).join('')}${mnt.map(q => `<article class="chamado mt">${relogio(R.ms(q.conserto.iniciado_em))}<div class="ch-tx"><span>${esc(q.nome)}, em manutenção</span><h3>${esc(q.conserto.motivo)}</h3><span class="ch-pe">${q.conserto.operador ? `${esc(q.conserto.operador)}, ` : ''}desde ${hm(R.ms(q.conserto.iniciado_em))}</span></div><div class="ch-bt"><button class="bt" data-ac="mnt-fim" data-id="${q.id}">Máquina voltou</button></div></article>`).join('')}
        ${at.map(({ q, min }) => `<article class="chamado fe"><span class="espera gota">${ic('relogio', 'g')}</span><div class="ch-tx"><span>${esc(q.nome)}, hora a hora</span><h3>Atrasado há ${dur(min * MIN)}</h3><span class="ch-pe">${letra(q.s.turno_id)}<span>${esc(q.s.operador)} contou às ${hmd(R.contaDesde(q.e, q.s))}</span></span></div><div class="ch-bt">${verMaq(q.nome)}</div></article>`).join('')}${bor.map(({ q, b }) => `<article class="chamado bo"><span class="espera gota">${ic('gota', 'g')}</span><div class="ch-tx"><span>${esc(q.nome)}, borracha</span><h3>${b.injetadas < 1 ? 'Já deve ter acabado' : `Acaba em uns ${Math.max(5, Math.round(b.falta / 5) * 5)} min`}</h3><span class="ch-pe">${kg(b.kg)} de ${esc(q.s.material)}, com ${esc(q.s.operador)}</span></div><div class="ch-bt">${verMaq(q.nome)}</div></article>`).join('')}</div>
      <div class="resp-ok"><h2>Resolvidos<em>${ok.length}</em><span class="seg-m">${[['hoje', 'Hoje'], ['7', '7 dias'], ['tudo', 'Todos']].map(([k, n]) => chip('resp-per', k, n, F.per === k)).join('')}</span></h2>${F.per === 'tudo' ? buscando('chamados', 0) : ''}<div class="ok-lista">${ok.map(c => `<button class="ok-l" data-ac="resolver" data-id="${esc(c.id)}"><span class="ok-t"><b>${dur(R.ms(c.resolvido_em) - R.ms(c.criado_em))}</b></span><span class="it-tx"><b>${esc(c.motivo)}</b><span>${esc(c.maquina)}${c.responsavel_resolveu ? `, por ${esc(nomeCurto(c.responsavel_resolveu))}` : ''}</span></span><span class="ok-q">${R.ms(c.criado_em) >= R.comecoDoDia(t) ? '' : dm(R.ms(c.criado_em)) + ' '}${hm(R.ms(c.criado_em))}</span></button>`).join('') || '<p class="vazio">Nenhum chamado resolvido nesse período.</p>'}</div></div></div>`;
  }
  /* como está cada injetora: o estado, quem está nela e o hora a hora do dia */
  const VER = K.GRUPOS.map(([k, n, f]) => [k, k === 'parada' ? 'Parada|Paradas' : k === 'almoco' ? 'No almoço' : n, f]).concat([['atraso', 'Sem apontar', q => K.atrasoHora(q) > 0]]);
  const respFiltro = qs => `<div class="rfs">${VER.map(([k, n, f]) => { const c = qs.filter(f).length, sel = A.resp.st === k; return `<button class="rf f-${k}${sel ? ' sel' : ''}" data-ac="resp-st" data-id="${k}" ${c || sel ? '' : 'disabled'} aria-pressed="${sel}"><b>${c}</b>${n.split('|')[c === 1 ? 0 : n.split('|').length - 1]}</button>`; }).join('')}</div>`;
  function respMaquinas(qs) { const g = VER.find(x => x[0] === A.resp.st), vis = g ? qs.filter(g[2]) : qs; return `<div class="rms" data-rola="rms">${vis.map(cartaoResp).join('') || '<p class="vazio">Nenhuma injetora assim agora.</p>'}</div>`; }
  function cartaoResp(q) {
    const s = q.quem, tira = K.tiraHoras(q), at = K.atrasoHora(q), ult = !s && q.e.historico_turnos.filter(h => R.ms(h.finalizado_em) > R.comecoDoDia(q.t)).slice(-1)[0], desde = q.desde || (ult ? R.ms(ult.finalizado_em) : null), tempo = q.s ? K.passou(q.s, q.t) : 0, ref = q.st === 'almoco' ? refeicaoDe(s) : null, volta = ref ? Math.round((q.t - R.diaDe(s)) / MIN) - ref.ate : 0;
    const nota = (i, cl, tx) => `<p class="rm-nota${cl ? ' ' + cl : ''}">${ic(i)}<span>${tx}</span></p>`;
    return `<article class="rm s-${q.st}${at ? ' atrasada' : ''}" data-ac="maquina" data-id="${q.id}"><div class="faixa">${ic(K.ICONE[q.st])}<b>${q.rotulo}</b>${desde ? `<i data-v="ha" data-de="${desde}">${dur(q.t - desde)}</i>` : ''}</div>
      <div class="rm-corpo"><div class="rm-topo"><button class="rm-nome" data-ac="maquina" data-id="${q.id}">${esc(q.nome)}</button>${s ? `<span class="rm-quem">${letra(s.turno_id)}<b>${esc(s.operador)}</b></span><span class="rm-peca">${esc(s.peca)}, OP ${esc(s.op)}, meta ${int(s.meta_hora)}/h</span>${anelPct(q.pct, X.zona(q.pct))}` : `<span class="rm-peca">${ult ? `Livre. A última foi de ${esc(ult.operador)}, ${esc(ult.peca)}.` : 'Livre. Ninguém produziu nela hoje.'}</span>`}</div>
      ${tira}
      ${q.chamado ? nota('sino', 'ch', `<b>${esc(q.chamado.motivo)}</b>${q.st === 'aguardando' ? '' : `, chamou há ${dur(q.t - R.ms(q.chamado.criado_em))}`}`) : ''}${q.conserto ? nota('chave', 'mt', `<b>${esc(q.conserto.motivo)}</b>`) : ''}${tempo >= 15 ? nota('fim', 'fe', `O turno acabou há ${dur(tempo * MIN)} e não foi encerrado`) : ''}${volta >= 10 ? nota('alerta', '', `${esc(oA(ref.nome, 'O', 'A'))} acabou às ${hmin(ref.ate)} e ninguém voltou`) : ''}${s ? q.e.producoes_ativas.filter(p => p.id !== s.id).map(p => `<p class="maq-par t${p.turno_id}">${letra(p.turno_id)}<span><b>${esc(nomeCurto(p.operador))}</b> ${K.faltaEncerrar(p, q.t) ? 'não encerrou o turno' : `em ${esc(nomeRef(p))} há <i data-v="ha" data-de="${R.ms(p.pausada_em)}">${dur(q.t - R.ms(p.pausada_em))}</i>`}</span><em>${int(R.totais(q.e, p.id).injetadas)} inj</em></p>`).join('') : ''}</div></article>`;
  }
  const idTurno = nome => Ab.turnoDe(nome) || 0;
  /* os turnos de hoje mais os que o Admin já tirou e ainda aparecem no que está na tela */
  const turnosCom = l => R.TURNOS.concat([...new Set(l.map(s => s.turno))].filter(id => id && !R.TURNOS.some(x => x.id === id)).map(R.turnoPorId)).filter(Boolean).sort((a, b) => a.id - b.id);
  JAN.resolver = m => {
    const c = achaChamado(m.id); if (!c) return janela('Chamado', '<p class="sub">Este chamado não existe mais.</p>'); const feito = c.status !== 'pendente';
    const base = `<dl class="fatos"><div><dt>Injetora</dt><dd>${esc(c.maquina)}</dd></div><div><dt>Operador</dt><dd>${esc(c.operador || '–')}</dd></div><div><dt>Aberto às</dt><dd>${dm(R.ms(c.criado_em))} ${hm(R.ms(c.criado_em))}</dd></div>${feito ? `<div><dt>Resolvido às</dt><dd>${hm(R.ms(c.resolvido_em))}, em ${dur(R.ms(c.resolvido_em) - R.ms(c.criado_em))}</dd></div><div><dt>Quem resolveu</dt><dd>${esc(c.responsavel_resolveu || '–')}</dd></div>` : ''}</dl>${c.detalhe ? `<p class="nota">${ic('sino')}<span>${esc(c.detalhe)}</span></p>` : ''}`;
    if (feito) return janela(esc(c.motivo), `${base}${c.observacao_responsavel ? `<h3>O que foi feito</h3><p>${esc(c.observacao_responsavel)}</p>` : ''}<button class="bt grande" data-ac="fecha">Fechar</button>`);
    return janela(esc(c.motivo), `${base}<h3>Quem está resolvendo?</h3><div class="escolhas">${B.tabela('responsaveis').length ? '' : '<p class="vazio">Nenhum encarregado na lista. Marque no Admin, em Operadores.</p>'}${B.tabela('responsaveis').map(r => `<button class="escolha${m.quem === r.nome ? ' sel' : ''}" data-ac="resolver-quem" data-id="${esc(r.nome)}">${esc(r.nome)}<span>${esc((R.turnoPorId(r.turno_id) || {}).nome || '')}</span></button>`).join('')}</div><textarea id="obs" placeholder="O que foi feito? (opcional)">${esc(m.obs)}</textarea>${erro(m)}<button class="bt primario grande" data-ac="resolver-ok">${ic('certo')}Marcar como resolvido</button>`);
  };
  Object.assign(AC, {
    'resp-ver': b => { A.resp.ver = b.dataset.id; memo.grava('resp', A.resp.ver === 'chamados' ? null : A.resp.ver); desenha(true); }, 'resp-st': b => { A.resp.st = A.resp.st === b.dataset.id ? '' : b.dataset.id; desenha(); },
    'resp-maq': b => { A.resp.maq = b.dataset.id; desenha(); }, 'resp-per': b => { A.resp.per = b.dataset.id; desenha(); }, 'resp-som': () => { A.som = !A.som; memo.grava('som', A.som ? null : 'nao'); toast(A.som ? 'Som de chamado novo ligado.' : 'Som de chamado novo desligado.'); desenha(); },
    resolver: b => { const r = respAgora(); abre('resolver', { id: b.dataset.id, quem: r.length ? r[r.length - 1].nome : '', obs: '', erro: '' }); }, 'resolver-quem': b => { U.m.quem = b.dataset.id; U.m.erro = ''; desenha(); },
    async 'resolver-ok'() { const m = U.m; if (!m.quem && B.tabela('responsaveis').length) { m.erro = 'Escolha quem está resolvendo.'; return desenha(); } if (avisa(await B.from('chamados').update({ status: 'concluido', resolvido_em: R.iso(B.agora()), responsavel_resolveu: m.quem || 'Responsável', observacao_responsavel: m.obs.trim() || null }).eq('id', m.id))) return; U.m = null; toast('Chamado resolvido.'); desenha(); },
    async 'mnt-fim'(b) { const q = le(b.dataset.id); if (!q.conserto) return; if (avisa(await B.from('manutencoes_maquina').update({ finalizado_em: R.iso(B.agora()) }).eq('id', q.conserto.id))) return; if (q.e.situacao_manual === 'manutencao') await B.from('maquinas').update({ situacao_manual: null }).eq('id', q.id); toast(`${q.nome} voltou. Ficou ${dur(B.agora() - R.ms(q.conserto.iniciado_em))} em manutenção.`); desenha(); }
  });
  /* toque de chamado novo, só na tela do responsável */
  let abertos = null;
  function toca() { const s = K.audio(); if (!s || s.state !== 'running') return; const t0 = s.currentTime; [[784, 0], [1047, 0.16], [1319, 0.32]].forEach(([f, d]) => { const o = s.createOscillator(), g = s.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t0 + d); g.gain.linearRampToValueAtTime(0.3, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + d + 0.5); o.connect(g).connect(s.destination); o.start(t0 + d); o.stop(t0 + d + 0.55); }); }
  B.ouvir(() => { if (!B.pronto) return; const a = new Set(B.tabela('chamados').filter(c => c.status === 'pendente').map(c => c.id)), novo = abertos && [...a].some(x => !abertos.has(x)); abertos = a; if (novo && U.tela === 'responsavel' && A.som) toca(); });

  /* ---------- admin ---------- */
  const NAV = [['painel', 'Painel', 'painel'], ['vivo', 'Ao vivo', 'pulso'], ['planilha', 'Planilha', 'tabela'], ['historico', 'Histórico', 'historico'], ['operadores', 'Operadores', 'pessoas'], ['turnos', 'Turnos', 'relogio'], ['ops', 'Ordens', 'ordem'], ['config', 'Ajustes', 'ajustes']], SEC = {};
  TELAS.admin = () => `<section class="tela adm"><nav class="adm-nav" aria-label="Admin" data-rola="adm-nav">${logo()}${NAV.map(([k, n, i]) => `<button class="nav-i${A.sec === k ? ' sel' : ''}" data-ac="adm" data-id="${k}" ${A.sec === k ? 'aria-current="page"' : ''}>${ic(i)}<span>${n}</span></button>`).join('')}<button class="nav-i sai" data-ac="sai-vivo">${ic('volta')}<span>Sair</span></button></nav><div class="adm-corpo s-sec-${A.sec}" data-rola="adm-${A.sec}">${SEC[A.sec]()}</div></section>`;
  AC.adm = b => { A.sec = b.dataset.id; U.filtro = null; A.busca = ''; const x = ($('.adm-nav') || {}).scrollLeft || 0; desenha(true); const n = $('.adm-nav'), i = $('.nav-i.sel'); if (n && i) { n.scrollLeft = x; if (i.offsetLeft < n.scrollLeft + 60 || i.offsetLeft + i.offsetWidth > n.scrollLeft + n.clientWidth - 40) n.scrollTo({ left: i.offsetLeft - n.clientWidth / 2 + i.offsetWidth / 2, behavior: 'smooth' }); } };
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
      <div class="bloco"><h2>Cada turno em cada injetora</h2><div class="rola"><table class="tb tb-hoje"><thead><tr><th>Injetora</th>${TT.map(x => `<th>${letra(x.id)} ${x.nome}</th>`).join('')}<th class="n">Peças boas</th><th class="n">Refugo</th><th class="n">Manutenção</th></tr></thead><tbody>${B.maquinas().map(m => { const l = H.filter(s => s.maquina === m.nome), r = refPct(l), mm = mnMaq[m.nome] || 0; return `<tr><th>${esc(m.nome)}</th>${TT.map(x => { const c = l.filter(s => s.turno === x.id), p = pct(c); return `<td>${c.length ? `<button class="tq" data-ac="cel" data-id="${esc(m.nome)}|${x.id}|${hoje}"><i class="bolinha z-${X.zona(p)}"></i><b>${pc(p)}</b><span>${int(soma(c, s => s.injetadas))} inj${c.some(s => s.esquecido) ? ', <em class="fe">sem encerrar</em>' : c.some(s => s.viva) ? ', agora' : c.some(s => s.aberta) ? ', em pausa' : ''}</span></button>` : '<span class="nada">–</span>'}</td>`; }).join('')}<td class="n">${int(soma(l, s => s.boas))}</td><td class="n">${r == null ? '–' : dec(r) + '%'}</td><td class="n">${mm ? dur(mm) : '–'}</td></tr>`; }).join('')}</tbody></table></div></div>
      ${mapa(S, hoje)}${refugos(S, hoje)}`;
  };
  /* mapa de calor do mês: uma linha por injetora e turno, uma coluna por dia */
  function mapa(S, hoje) {
    const h = new Date(hoje), ini = new Date(h.getFullYear(), h.getMonth(), 1).getTime(), dias = []; for (let d = new Date(ini); d.getTime() <= hoje; d.setDate(d.getDate() + 1)) dias.push(d.getTime());
    const cel = {}; for (const s of S) if (s.dia >= ini) (cel[`${s.maquina}|${s.turno}|${s.dia}`] = cel[`${s.maquina}|${s.turno}|${s.dia}`] || []).push(s); const nota = {}; for (const a of B.tabela('anotacoes_calendario')) nota[`${a.maquina}|${a.turno_id}|${a.data}`] = a;
    const maqs = B.maquinas(), dom = d => new Date(d).getDay() === 0, TM = turnosCom(S.filter(s => s.dia >= ini)), vagas = maqs.length * R.TURNOS.length, resumo = dias.map(d => { const l = maqs.flatMap(m => TM.map(x => cel[`${m.nome}|${x.id}|${d}`])).filter(Boolean), ps = l.map(pct).filter(v => v != null), tudo = l.flat(); return { media: ps.length ? Math.round(soma(ps, v => v) / ps.length) : null, efi: Math.round(soma(ps, v => v) / vagas), ref: refPct(tudo), par: Math.max(0, vagas - l.length) }; });
    const linha = (tx, dica, f) => `<tr class="mp-r"><th colspan="2" data-dica="${dica}">${tx}</th>${dias.map((d, i) => (dom(d) ? '<td class="mp-dom"></td>' : `<td>${f(resumo[i])}</td>`)).join('')}</tr>`;
    return `<div class="bloco"><h2>${h.toLocaleDateString('pt-BR', { month: 'long' }).replace(/^./, c => c.toUpperCase())}, dia a dia<span class="leg"><i class="bolinha z-bom"></i>95% ou mais<i class="bolinha z-medio"></i>70 a 94%<i class="bolinha z-baixo"></i>abaixo de 70%</span></h2><div class="rola" data-rola="mapa" data-fim="1"><table class="mp"><thead><tr><th colspan="2"></th>${dias.map(d => `<th class="${dom(d) ? 'mp-dom' : d === hoje ? 'mp-hoje' : ''}">${new Date(d).getDate()}<small>${'DSTQQSS'[new Date(d).getDay()]}</small></th>`).join('')}</tr></thead>
      ${maqs.map(m => `<tbody>${TM.map((x, k) => `<tr>${k ? '' : `<th rowspan="${TM.length}">${esc(curta(m.nome))}</th>`}<th class="mp-t">${letra(x.id)}</th>${dias.map(d => { if (dom(d)) return '<td class="mp-dom"></td>'; const id = `${m.nome}|${x.id}|${d}`, l = cel[id], p = l && pct(l), n = nota[`${m.nome}|${x.id}|${iso(d)}`], diz = `${curta(m.nome)}, ${x.nome}, ${dm(d)}|${l ? `${p == null ? 'sem meta para comparar' : p + '% da meta'}|${l.map(s => `${nomeCurto(s.operador)}: ${int(s.injetadas)} injetadas`).join('|')}${soma(l, s => s.mnt) ? `|${dur(soma(l, s => s.mnt))} em manutenção` : ''}` : n ? `${n.tipo === 'manutencao' ? 'Manutenção' : 'Parada'}${n.nota ? ': ' + n.nota : ''}` : 'sem produção'}`; return `<td><button class="cel ${l ? 'z-' + X.zona(p) : n ? 'cel-n' : 'cel-v'}" data-ac="cel" data-id="${esc(id)}" data-dica="${esc(diz)}">${l ? (p == null ? '!' : p) : n ? (n.tipo === 'manutencao' ? 'M' : 'P') : ''}</button></td>`; }).join('')}</tr>`).join('')}</tbody>`).join('')}
      <tbody class="mp-res">${linha('Média de quem rodou', 'Só entram as injetoras que produziram', r => pc(r.media))}${linha('Eficiência do parque', 'Injetora parada conta como zero', r => pc(r.efi))}${linha('Refugo', 'Peças refugadas sobre peças feitas', r => (r.ref == null ? '–' : dec(r.ref) + '%'))}${linha('Sem produção', `De ${vagas} vagas: ${maqs.length} injetoras em ${R.TURNOS.length} turnos`, r => r.par)}</tbody></table></div></div>`;
  }
  function refugos(S, hoje) {
    const h = new Date(hoje), ini = new Date(h.getFullYear(), h.getMonth(), 1).getTime(), l = S.filter(s => s.dia >= ini), por = {}, k = A.refugo; for (const s of l) { const c = k === 'motivo' ? (s.refugo > 0 && s.motivo && s.motivo !== 'Sem Refugo' ? s.motivo : null) : k === 'maquina' ? curta(s.maquina) : s.operador; if (!c) continue; const g = (por[c] = por[c] || { r: 0, p: 0 }); g.r += s.refugo; g.p += s.pecas; }
    const itens = Object.entries(por).map(([n, g]) => ({ n, v: k === 'motivo' ? g.r : g.p ? g.r / g.p * 100 : 0, g })).sort((a, b) => b.v - a.v).slice(0, 14), max = Math.max(0.01, ...itens.map(i => i.v));
    return `<div class="bloco"><h2>Refugo do mês<span class="seg-m">${[['motivo', 'Por motivo'], ['maquina', 'Por injetora'], ['operador', 'Por operador']].map(([a, b]) => chip('refugo-por', a, b, k === a)).join('')}</span></h2><div class="barras">${itens.map(i => `<div class="barra" data-dica="${esc(i.n)}|${int(i.g.r)} peças refugadas${k === 'motivo' ? '' : `|de ${int(i.g.p)} feitas`}"><span>${esc(i.n)}</span><i><u style="width:${(i.v / max * 100).toFixed(1)}%"></u></i><b>${k === 'motivo' ? int(i.v) : dec(i.v) + '%'}</b></div>`).join('') || '<p class="vazio">Nenhum refugo no mês.</p>'}</div><p class="dica">${k === 'motivo' ? 'Em peças. O motivo é o que o operador marcou ao encerrar o turno.' : 'Peças refugadas sobre peças feitas.'}</p></div>`;
  }
  AC['refugo-por'] = b => { A.refugo = b.dataset.id; desenha(); };
  AC.cel = b => { const [m, x, d] = b.dataset.id.split('|'); abre('celula', { maq: m, turno: Number(x), dia: Number(d), obs: '' }); };
  const cartaoProducao = s => { const p = pctUm(s); return `<div class="dia-l"><span class="avatar t${s.turno}">${esc(iniciais(s.operador))}</span><span class="it-tx"><b>${esc(s.operador)}</b><span>${esc(s.peca)}, OP ${esc(s.op)}${s.fim ? `, encerrou às ${hm(s.fim)}` : s.esquecido ? ', não encerrou o turno' : s.viva ? ', produzindo agora' : ', em pausa'}</span></span><span class="dia-n"><b>${int(s.injetadas)}</b>injetadas</span><span class="dia-n"><b>${int(s.refugo)}</b>refugo</span><span class="dia-n"><b>${s.mnt ? dur(s.mnt) : '–'}</b>manut.</span><span class="dia-n z-${X.zona(p)}"><b>${pc(p)}</b>da meta</span></div>`; };
  JAN.celula = m => {
    const l = sessoes().filter(s => s.maquina === m.maq && s.turno === m.turno && s.dia === m.dia), tu = R.turnoPorId(m.turno), n = B.tabela('anotacoes_calendario').find(a => a.maquina === m.maq && a.turno_id === m.turno && a.data === iso(m.dia));
    return janela(esc(m.maq), `<p class="sub">${tu.nome}, ${new Date(m.dia).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })}</p>${l.length ? `<div class="dia">${l.map(cartaoProducao).join('')}</div>` : `<p class="vazio">${n ? `Marcado como ${n.tipo === 'manutencao' ? 'manutenção' : 'parada'}${n.nota ? `: ${esc(n.nota)}` : '.'}` : 'Ninguém produziu nesse turno. Se quiser, marque o motivo:'}</p><textarea id="obs" placeholder="O que aconteceu? (opcional)">${esc(m.obs)}</textarea><div class="par"><button class="bt grande" data-ac="cel-nota" data-id="parada">Marcar parada</button><button class="bt grande" data-ac="cel-nota" data-id="manutencao">Marcar manutenção</button></div>${n ? '<button class="bt grande" data-ac="cel-nota" data-id="">Tirar a marcação</button>' : ''}`}<button class="bt grande" data-ac="fecha">Fechar</button>`, { classe: 'larga' });
  };
  AC['cel-nota'] = async b => { const m = U.m, chave = { maquina: m.maq, turno_id: m.turno, data: iso(m.dia) }; const r = b.dataset.id ? await B.from('anotacoes_calendario').upsert(Object.assign({}, chave, { tipo: b.dataset.id, nota: m.obs.trim() || null }), { onConflict: 'maquina,data,turno_id' }) : await B.from('anotacoes_calendario').delete().eq('maquina', m.maq).eq('turno_id', m.turno).eq('data', chave.data); if (avisa(r)) return; U.m = null; toast(b.dataset.id ? 'Marcado no mapa.' : 'Marcação tirada.'); desenha(); };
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
      ${L.length ? `<div class="rola pl" data-rola="pl"><table class="tb plan"><thead><tr>${R.COLUNAS.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${L.slice(0, MAX).map(({ s, l }) => `<tr class="t${s.turno}">${l.map((v, i) => (i ? `<td${typeof v === 'number' || i > 28 ? ` class="n${i > 28 && v !== '' ? ` pc-z z-${i === 29 ? X.zona(pctUm(s)) : zRef(s.pecas ? s.refugo / s.pecas * 100 : null)}` : ''}"` : ''}>${v === '' ? '<span class="nada">–</span>' : esc(v)}</td>` : `<th>${letra(s.turno)}<span>${esc(v)}</span></th>`)).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum turno encerrado nesse período. A linha entra quando o operador encerra o turno.</p>'}`;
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
  JAN.turno = m => {
    const s = sessoes().find(x => x.id === m.id); if (!s) return janela('Turno', '<p class="sub">Este turno não existe mais.</p>'); const ap = B.tabela('apontamentos_hora').filter(a => a.sessao_id === s.id), viva = !s.h && B.maquinas().flatMap(x => B.visao(x.id).producoes_ativas).find(x => x.id === s.id), casas = R.casas({ apontamentos_hora: ap, manutencoes_maquina: B.tabela('manutencoes_maquina').filter(x => x.maquina === s.maquina) }, s.id, viva ? viva.trechos : ((s.h && s.h.trechos) || []).map(([i, f]) => ({ i, f })), K.INTERVALO()), hh = casas.feitas.concat(casas.aberta || []), cxs = B.tabela('historico_caixas').filter(c => c.sessao_id === s.id), de = s.h && s.h.trechos && s.h.trechos.length ? s.h.trechos[0][0] : viva ? viva.trechos[0].i : s.dia, mt = B.tabela('manutencoes_maquina').filter(x => x.maquina === s.maquina && x.operador === s.operador && R.ms(x.iniciado_em) >= de && R.ms(x.iniciado_em) <= (s.fim || B.agora())), p = pctUm(s), det = s.h && !ap.length ? B.detalhe(s.id) : 'pronto';
    return janela(esc(s.operador), `<p class="sub">${esc(R.turnoPorId(s.turno).nome)}, ${esc(s.maquina)}, ${esc(s.peca)}, OP ${esc(s.op)}, ${dm(s.dia)}</p><div class="kpis quatro">${[['Da meta', pc(p)], ['Injetadas', int(s.injetadas)], ['Peças boas', int(s.boas)], ['Refugo', int(s.refugo)], ['Na máquina', R.horas(s.maq)], ['Manutenção', s.mnt ? dur(s.mnt) : '–'], ['Caixas', int(s.caixas || 0)], ['Meta/h', int(s.meta)]].map(([a, v]) => `<div class="kpi mini"><span>${a}</span><b>${v}</b></div>`).join('')}</div>${det === 'carregando' ? `<p class="busca-h">${ic('novo')}Buscando o hora a hora na planilha…</p>` : det === 'erro' ? `<p class="busca-h ruim">${ic('nuvem')}Não consegui buscar o hora a hora agora.</p>` : ''}
      ${hh.length ? `<h3>Hora a hora</h3><div class="hh">${hh.map(a => { const q = X.pctDe(a); return `<span class="z-${X.zona(q)}" data-dica="${hm(R.ms(a.desde_em))} às ${hm(R.ms(a.registrado_em))}|${int(a.injetadas)} injetadas, ${int(a.refugo)} de refugo${a.caixas ? `|${plural(a.caixas, 'caixa fechada', 'caixas fechadas')} nesse tempo` : ''}${a.motivos.length ? '|' + esc(a.motivos.join(', ')) : ''}"><small>${hm(R.ms(a.registrado_em))}</small><b>${int(a.injetadas)}</b><i class="bolinha z-${X.zona(q)}"></i></span>`; }).join('')}</div>` : ''}${mt.length ? `<h3>Manutenção</h3>${mt.map(x => `<p class="nota">${ic('chave')}<span><b>${esc(x.motivo)}</b>, das ${hm(R.ms(x.iniciado_em))} às ${x.finalizado_em ? hm(R.ms(x.finalizado_em)) : 'agora'}</span></p>`).join('')}` : ''}${cxs.length ? `<h3>Caixas fechadas</h3><div class="cxs">${cxs.map(c => `<button class="cx-b" data-ac="ver-caixa" data-id="${esc(c.id)}">Nº ${esc(c.caixa_num)}<span>${int(c.qtd_pecas - c.refugo)} peças, ${hm(R.ms(c.fechado_em))}</span></button>`).join('')}</div>` : ''}${s.h ? `<details class="linha"><summary>Ver a linha que vai para a planilha</summary><dl>${R.COLUNAS.map((c, i) => { const v = R.linhaPlanilha(s.h)[i]; return `<div><dt>${esc(c)}</dt><dd>${v === '' ? '–' : esc(v)}</dd></div>`; }).join('')}</dl></details>` : ''}<button class="bt grande" data-ac="fecha">Fechar</button>`, { classe: 'larga alta' });
  };
  AC['ver-caixa'] = b => { const c = B.tabela('historico_caixas').find(x => x.id === b.dataset.id); if (c) abre('etiqueta', { d: { peca: c.peca, material: c.material, num: c.caixa_num, operador: c.operador, qtd: c.qtd_pecas - c.refugo, data: `${R.dma(R.ms(c.fechado_em))} ${hm(R.ms(c.fechado_em))}`, op: c.op, maquina: c.maquina, lote: c.lote_mp, arame: c.lote_arame } }); };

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
     O que muda aqui chega em todos os aparelhos junto com os cadastros: aviso da refeição, desconto do café, hora extra, passagem da máquina e data da linha.
     O que já foi apontado não muda. */
  const faixaT = (x0, x1) => (a, b, cl, dica) => `<i class="${cl}" style="left:${((a - x0) / (x1 - x0) * 100).toFixed(2)}%;width:${((b - a) / (x1 - x0) * 100).toFixed(2)}%" data-dica="${esc(dica)}|${hmin(a)} às ${hmin(b)}"></i>`;
  const barraT = (x, f) => f(x.entra, x.sai, 'tl-b t' + x.id, x.nome) + x.pausas.map(p => f(p.de, p.ate, p.fica ? 'tl-c' : 'tl-a', p.nome)).join('');
  SEC.turnos = () => {
    const L = R.TURNOS, X0 = Math.min(...L.map(x => x.entra)), X1 = Math.max(...L.map(x => x.sai)) + 4, f = faixaT(X0, X1), troca = R.naMaquina(L), hs = []; for (let h = Math.ceil(X0 / 60); h * 60 <= X1; h += 2) hs.push(h);
    const maquina = x => soma(troca.filter(q => q[0] === x.id), ([, a, b]) => b - a - soma(x.cafes, p => Math.max(0, Math.min(b, p.ate) - Math.max(a, p.de)))), gente = (tb, id) => B.tabela(tb).filter(o => o.turno_id === id).length;
    return `${tit('Turnos', 'O que você mudar aqui vale para todos os aparelhos', `<button class="bt primario" data-ac="te-novo" ${L.length < R.LETRAS.length ? '' : 'disabled'}>${ic('mais')}Novo turno</button>`)}${pelaMetade(x => /^Turno na aba/.test(x))}
      <div class="bloco tl"><div class="tl-h">${hs.map(h => `<span style="left:${((h * 60 - X0) / (X1 - X0) * 100).toFixed(2)}%">${h % 24}h</span>`).join('')}</div>${L.map(x => `<div class="tl-l" data-ac="te-abre" data-id="${x.id}"><b>${letra(x.id)}${x.nome}</b><div>${barraT(x, f)}</div></div>`).join('')}<div class="tl-l tl-m"><b>Na injetora</b><div>${troca.map(([i, a, b]) => f(a, b, 'tl-b t' + i, `${R.turnoPorId(i).nome} na máquina`)).join('')}</div></div><p class="leg"><span><i class="am tl-a"></i>sai da injetora</span><span><i class="am tl-c"></i>fica na injetora, o tempo sai da meta</span></p>${L.length > 1 ? '<p class="dica">Na injetora é quem fica com a máquina se todos usarem a mesma: um cobre a refeição do outro, e quem chega assume de quem está para sair.</p>' : ''}</div>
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
      <div class="te-ps"><h3>Pausas</h3>${v.pausas.length ? '<p class="dica"><b>Sai da injetora</b>, como no almoço: o terminal avisa a hora de passar ou parar a máquina. <b>Fica na injetora</b>, como no café: o tempo sai da meta sozinho.</p>' : ''}</div>${v.pausas.map((p, i) => `<div class="te-l"><label class="cp te-n"><span>Nome</span><input type="text" id="te-n${i}" autocomplete="off" maxlength="24" placeholder="Almoço, café, janta" data-in="te" data-k="nome" data-i="${i}" value="${esc(p.nome)}"></label>${horaT('te-d' + i, 'Começa', p.de, 'de', i)}${horaT('te-a' + i, 'Termina', p.ate, 'ate', i)}<div class="te-tipo">${tipo(i, false, 'Sai da injetora')}${tipo(i, true, 'Fica na injetora')}</div><button class="te-x" data-ac="te-tira" data-id="${i}" aria-label="Tirar ${esc(p.nome || 'esta pausa')}">${ic('lixo')}</button></div>`).join('') || '<p class="vazio">Sem pausa neste turno.</p>'}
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
  const CAMPOS_OP = [['op', 'Número da ordem', 'text'], ['peca', 'Peça, como aparece para o operador', 'text'], ['materia_prima', 'Matéria-prima', 'mat'], ['cavidades', 'Cavidades do molde', 'number'], ['meta_hora', 'Meta de injetadas por hora', 'number'], ['qtd_total', 'Total de peças', 'number'], ['feitas_antes', 'Peças já feitas antes do terminal', 'number'], ['peso', 'Peso da peça com rebarba (g)', 'number']];
  JAN.op = m => { const v = m.v, o = m.id && B.tabela('ordens_producao').find(x => x.id === m.id); return janela(m.id ? `Ordem ${esc(v.op)}` : 'Nova ordem', `<div class="form">${CAMPOS_OP.map(([k, tx, tp]) => `<label class="cp"><span>${tx}</span>${tp === 'mat' ? `<select id="op-${k}" data-ch="op-c" data-k="${k}">${opt('', 'Escolha', v[k])}${v[k] && !B.tabela('materiais').some(x => x.nome === v[k]) ? opt(v[k], v[k], v[k]) : ''}${B.tabela('materiais').map(x => opt(x.nome, x.nome, v[k])).join('')}</select>` : `<input id="op-${k}" type="${tp}" ${tp === 'number' ? 'inputmode="decimal" min="0"' : 'autocomplete="off"'} data-in="op-c" data-k="${k}" value="${esc(v[k])}">`}</label>`).join('')}</div>${B.tabela('materiais').length ? '' : '<p class="dica">Nenhuma matéria-prima no cadastro. Inclua em Ajustes, Matérias-primas.</p>'}${o ? `<p class="dica">Faltam ${int(Math.max(0, o.qtd_restante))} peças. O saldo desce sozinho com os apontamentos.</p>` : ''}<p class="dica">O peso da peça é o ponto de partida para calcular a borracha na máquina. Depois vale o que a balança mostrar no fim de cada turno.</p>${o ? naBalanca(o.peca, o.materia_prima).map(({ m: x, p }) => `<p class="nota">${ic('balanca')}<span><b>${esc(curta(x.nome))}:</b> ${p.vale ? `${gr(p.kg)} por peça, ${p.por === 'ajuste' ? `ajustado por ${esc(primeiro(p.operador))}` : 'medido no fim do turno,'} às ${hm(p.t)}.` : `a pesagem das ${hm(p.t)} não bateu. Gastou ${kg(p.real)} e a conta dava ${kg(p.conta)}. Pode ser peso errado ou borracha que ninguém lançou.`}</span></p>`).join('') : ''}<h3>Situação</h3><div class="escolhas">${['aberta', 'fechada', 'finalizada'].map(s => `<button class="escolha${v.status === s ? ' sel' : ''}" data-ac="op-sit" data-id="${s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div>${erro(m)}<div class="par">${m.id ? '<button class="bt grande" data-ac="op-apaga">Apagar</button>' : '<button class="bt grande" data-ac="fecha">Cancelar</button>'}<button class="bt primario grande" data-ac="op-ok">Salvar</button></div>`, { classe: 'larga' }); };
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
  const CFG = [['maquinas', 'Injetoras', 'Aparecem na escolha da máquina e no ao vivo.', 'Nome da injetora'], ['materiais', 'Matérias-primas', 'Aparecem no cadastro das ordens.', 'Nome da matéria-prima'], ['chamado', 'Motivos de chamado', 'Aparecem quando o operador chama o responsável.', 'Novo motivo'], ['refugo', 'Motivos de refugo', 'Aparecem no encerramento do turno.', 'Novo motivo'], ['parada', 'Motivos de parada', 'Aparecem no encerramento do turno.', 'Novo motivo'], ['tempo', 'Apontamento', 'De quanto em quanto tempo o terminal cobra a contagem do operador.', ''], ['aparelhos', 'Aparelhos', '', '']];
  const motivos = k => B.tabela('motivos').filter(x => x.categoria === k).sort((a, b) => a.ordem - b.ordem), itensCfg = k => (k === 'maquinas' || k === 'materiais' ? B.tabela(k).map(x => ({ id: x.id, n: x.nome })) : motivos(k).map(x => ({ id: x.id, n: x.texto, fixo: x.fixo || ['Sem Refugo', 'Não houve parada', 'Manutenção'].includes(x.texto) })));
  const dataVersao = v => { const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d:\d\d)/.exec(v); return m ? `${m[3]}/${m[2]}/${m[1]}, ${m[4]}` : v; };
  function aparelhos() {
    const c = B.convite(); let q = ''; try { const k = window.qrcode(0, 'M'); k.addData(c); k.make(); q = k.createSvgTag({ scalable: true, margin: 2 }); } catch (e) { q = ''; }
    return `<div class="bloco cfg"><h2>Ligar outro tablet</h2><div class="apar"><div class="apar-qr">${q}</div><ol><li>No tablet novo, abra a câmera e aponte para este QR.</li><li>Ele abre o terminal no Chrome, já ligado nesta planilha.</li><li>Na tela inicial, toque em <b>Instalar neste aparelho</b>. Se o botão não aparecer, use o menu do Chrome, Adicionar à tela inicial.</li></ol></div><p class="dica">Este QR leva o código dos tablets junto. Mostre só para quem vai instalar.</p><button class="bt" data-ac="copia-convite">${ic('copiar')}Copiar o endereço</button></div>
      <div class="bloco cfg"><h2>Este aparelho</h2><p class="dica">Versão de <b>${esc(dataVersao(V.atual))}</b>. ${V.nova() ? 'Já tem uma mais nova pronta.' : V.falha() ? '' : 'É a mais nova que este aparelho achou.'}</p>${V.falha() ? `<p class="nota atencao">${ic('alerta')}<span>Tem versão nova no GitHub, mas ela não veio inteira: <b>${esc(V.falha())}</b>. Suba todos os arquivos do app juntos.</span></p>` : ''}<div class="sec-bt">${V.nova() ? `<button class="bt primario" data-ac="atualiza">${ic('novo')}Atualizar</button>` : `<button class="bt" data-ac="procura">${ic('novo')}Procurar versão nova</button>`}<button class="bt" data-ac="outra-planilha">${ic('elo')}Ligar em outra planilha</button></div></div>`;
  }
  AC['copia-convite'] = async () => { try { await navigator.clipboard.writeText(B.convite()); toast('Endereço copiado. Mande só para quem vai instalar.'); } catch (e) { toast('O navegador não deixou copiar.'); } };
  AC.procura = async () => { toast('Procurando…'); const r = await V.procura(); toast({ nova: 'Achei uma versão nova.', igual: 'Este aparelho já está com a mais nova.', falha: 'A versão nova não veio inteira.', erro: 'Não consegui falar com o GitHub agora.' }[r]); desenha(); };
  AC['outra-planilha'] = () => { U.lg = { link: '', cod: '', erro: '', indo: false, outra: true }; abre('ligar', {}); };
  SEC.config = () => {
    const c = CFG.find(x => x[0] === A.cfg), k = A.cfg; if (k === 'aparelhos') return `${tit('Ajustes', 'Listas e tempos usados no terminal')}<div class="filtros quebra">${CFG.map(x => chip('cfg', x[0], x[1], k === x[0])).join('')}</div>${aparelhos()}`; return `${tit('Ajustes', 'Listas e tempos usados no terminal')}<div class="filtros quebra">${CFG.map(x => chip('cfg', x[0], x[1], k === x[0])).join('')}</div><div class="bloco cfg"><h2>${c[1]}</h2><p class="dica">${c[2]}</p>${k === 'tempo' ? `<div class="escolhas">${[30, 45, 60, 90, 120].map(n => `<button class="escolha${K.INTERVALO() === n ? ' sel' : ''}" data-ac="cfg-tempo" data-id="${n}">${n < 60 ? n + ' min' : n === 60 ? '1 hora' : n === 90 ? '1h30' : '2 horas'}</button>`).join('')}</div>` : `<div class="cfg-l">${itensCfg(k).map(x => `<div><span>${esc(x.n)}</span>${x.fixo ? '<small>fixo</small>' : `<button data-ac="cfg-tira" data-id="${esc(x.id)}" aria-label="Tirar ${esc(x.n)}">${ic('lixo')}</button>`}</div>`).join('')}</div><form class="cfg-novo" data-form="cfg"><input id="cfg-novo" type="text" placeholder="${c[3]}" autocomplete="off" maxlength="40" data-in="cfg-novo" value="${esc(A.novo || '')}"><button class="bt primario" type="submit">${ic('mais')}Adicionar</button></form>`}</div>`;
  };
  ENT['cfg-novo'] = v => { A.novo = v; };
  document.addEventListener('submit', async ev => {
    ev.preventDefault(); if (ev.target.dataset.form !== 'cfg') return; const k = A.cfg, n = (A.novo || '').trim(); if (!n) return toast('Escreva o nome.'); if (itensCfg(k).some(x => x.n.toLowerCase() === n.toLowerCase())) return toast('Já está na lista.');
    const l = motivos(k), r = k === 'maquinas' || k === 'materiais' ? await B.from(k).insert({ nome: k === 'maquinas' ? n.toUpperCase() : n }) : await B.from('motivos').insert({ categoria: k, texto: n, ordem: l.length ? l[l.length - 1].ordem + 1 : 0, fixo: false }); if (avisa(r)) return; A.novo = ''; toast('Adicionado.'); desenha(true);
  });
  Object.assign(AC, {
    cfg: b => { A.cfg = b.dataset.id; A.novo = ''; desenha(); }, 'cfg-tempo': async b => { if (avisa(await B.from('config_impressao').update({ intervalo_apontamento_min: Number(b.dataset.id) }).eq('id', 1))) return; toast('Salvo. Vale para todos os tablets em até um minuto.'); desenha(); },
    'cfg-tira': b => { const k = A.cfg, x = itensCfg(k).find(i => i.id === b.dataset.id); if (!x) return; if (k === 'maquinas' && B.visao(x.id).producoes_ativas.length) return toast(`A ${x.n} tem produção aberta. Encerre antes de tirar.`); pergunta(`Tirar ${x.n}?`, k === 'maquinas' ? 'Ela some da escolha e do ao vivo. O histórico continua.' : 'Some das escolhas. O que já foi apontado continua.', 'Tirar', async () => { if (avisa(await B.from(k === 'maquinas' || k === 'materiais' ? k : 'motivos').delete().eq('id', x.id))) return; toast('Tirado da lista.'); }); }
  });

  /* ---------- detalhe que segue o ponteiro ---------- */
  const dica = document.createElement('div'); dica.id = 'dica'; document.body.appendChild(dica); let alvo = null;
  function mostra(el, x, y) { if (el !== alvo) { alvo = el; dica.textContent = ''; el.dataset.dica.split('|').forEach((l, i) => { const n = document.createElement(i ? 'span' : 'b'); n.textContent = l; dica.appendChild(n); }); } dica.classList.add('vis'); const r = dica.getBoundingClientRect(); dica.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 14)) + 'px'; dica.style.top = (y + 18 + r.height > innerHeight ? Math.max(8, y - r.height - 12) : y + 18) + 'px'; }
  const some = () => { alvo = null; dica.classList.remove('vis'); };
  document.addEventListener('pointermove', ev => { if (ev.pointerType === 'touch') return; const el = ev.target.closest && ev.target.closest('[data-dica]'); if (el) mostra(el, ev.clientX, ev.clientY); else if (alvo) some(); });
  document.addEventListener('focusin', ev => { const el = ev.target.closest('[data-dica]'); if (el && el.matches(':focus-visible')) { const r = el.getBoundingClientRect(); mostra(el, r.left, r.bottom - 10); } else some(); }); document.addEventListener('click', some, true); document.addEventListener('scroll', some, true);
})();

/* ===================== coleta.js ===================== */
/* Coleta de parâmetros, na tela do Responsável. Substitui o formulário: os mesmos campos, na mesma ordem, uma linha na planilha por coleta.
   Injetora, ferramenta, matéria-prima, cavidades, período e operador vêm da produção que está rodando. Os números a pessoa lê na máquina e digita:
   a tela mostra o que era na última vez, mas não preenche sozinha, para a coleta não virar cópia da anterior. */
(function () {
  'use strict';
  const B = window.Banco, R = window.Regras, P = window.Parametros, Ab = window.Abas, { U, AC, TELAS, JAN, ENT, le, desenha, vai, kit: K } = window.Terminal, MIN = R.MIN;
  const { $, esc, int, dec, hm, hmd, primeiro, plural, ic, letra, cab, janela, erro, toast, abre, abreTec, turnosDeAgora, memo } = K, nBr = P.nBr;
  Object.assign(K.T, { painelMaq: '<rect x="3.5" y="4" width="17" height="12.5" rx="2.5"/><path d="M7.5 12.5v-2M12 12.5V7.5M16.5 12.5v-3.5M9 20h6"/>', camera: '<path d="M4 7.5h3.2L9 5h6l1.8 2.5H20A1.5 1.5 0 0121.5 9v9A1.5 1.5 0 0120 19.5H4A1.5 1.5 0 012.5 18V9A1.5 1.5 0 014 7.5z"/><circle cx="12" cy="13" r="3.8"/>', imagem: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4.5 17.5l5-4.5 3.5 3 2.5-2 4 3.5"/>' });

  /* ---------- o que já foi coletado ---------- */
  const coletas = id => (B.visao(id).parametros || []).slice().sort((a, b) => R.ms(a.coletado_em) - R.ms(b.coletado_em));
  /* vale para a produção de agora: a mesma pessoa, ou o mesmo turno do mesmo dia na mesma ordem */
  const feita = q => { const s = q.s; if (!s) return null; const dia = R.diaDe(s); return coletas(q.id).filter(p => p.sessao_id === s.id || (p.turno_id === s.turno_id && p.op === s.op && R.diaDoTurno(p.turno_id, R.ms(p.coletado_em)) === dia)).pop() || null; };
  const falta = q => !!q.s && !q.conserto && !feita(q), faltam = qs => qs.filter(falta).length;
  const antesDe = c => { const l = coletas(c.maq).filter(p => p.ferramenta === c.ferr); return l.filter(p => p.material === c.mat).pop() || l.pop() || null; };

  /* ---------- rascunho: se a página recarregar no meio, os números não se perdem ---------- */
  const chave = id => 'col-' + id, VALE = 3 * 60 * MIN;
  function rascunho(id) { try { const r = JSON.parse(memo.le(chave(id)) || 'null'); return r && Date.now() - r.t < VALE && Object.keys(r.v || {}).length ? r : null; } catch (e) { return null; } }
  const guarda = () => { const c = U.col; if (c) memo.grava(chave(c.maq), JSON.stringify(Object.assign({}, c, { foto: null, pede: '', t: Date.now() }))); };

  /* ---------- lista das injetoras ---------- */
  function lista(qs) {
    const ordem = q => (falta(q) ? 0 : q.s ? 1 : 2), esperando = B.fotos.length;
    return `<div class="cos" data-rola="cos">${esperando ? `<p class="nota${B.fotoErro ? ' atencao' : ''}">${ic(B.fotoErro ? 'alerta' : 'imagem')}<span><b>${plural(esperando, 'foto esperando', 'fotos esperando')} para subir.</b> ${B.fotoErro ? esc(B.fotoErro) : 'Vai sozinha, em segundo plano.'}</span></p>` : ''}
      ${qs.slice().sort((a, b) => ordem(a) - ordem(b)).map(q => {
        const s = q.s, f = feita(q), u = coletas(q.id).pop(), r = rascunho(q.id), st = falta(q) ? 'falta' : f ? 'feita' : 'nada', diz = st === 'falta' ? `Falta coletar${q.s.trechos.length > 1 || B.visao(q.id).producoes_ativas.length > 1 ? ` com ${esc(primeiro(s.operador))}` : ''}` : f ? `Coletado às ${hm(R.ms(f.coletado_em))}${f.quem ? `, por ${esc(primeiro(f.quem))}` : ''}` : q.conserto ? 'Em manutenção' : 'Ninguém produzindo';
        return `<article class="co ${st}"><span class="co-ic">${ic(st === 'falta' ? 'painelMaq' : st === 'feita' ? 'certo' : 'desliga')}</span><div class="co-tx"><b>${esc(q.nome)}</b><strong>${diz}</strong><span>${s ? `${letra(s.turno_id)}${esc(s.peca)}, ${esc(s.material)}, ${plural(s.cavidades, 'cavidade', 'cavidades')}` : u ? `Última: ${esc(u.ferramenta)}, ${hmd(R.ms(u.coletado_em))}` : 'Nenhuma coleta ainda'}</span></div>
          <div class="co-bt"><button class="bt${st === 'falta' ? ' primario' : ''}" data-ac="col-nova" data-id="${q.id}">${r ? `Continuar, ${Object.keys(r.v).length} de ${P.CAMPOS.length}` : st === 'feita' ? 'Coletar de novo' : 'Coletar'}</button>${u ? `<button class="bt" data-ac="col-ver" data-id="${q.id}">Ver ${coletas(q.id).length > 1 ? 'as últimas' : 'a última'}</button>` : ''}</div></article>`; }).join('')}</div>`;
  }

  /* ---------- a coleta ---------- */
  function base(id) {
    const q = le(id), s = q.s, t = turnosDeAgora(q.t).map(x => x.id), resp = B.tabela('responsaveis'), eu = memo.le('coletor'), daqui = resp.filter(r => t.includes(r.turno_id));
    return { maq: id, sessao: s ? s.id : null, turno: s ? s.turno_id : t[t.length - 1] || R.TURNOS[0].id, op: s ? s.op : '', operador: s ? s.operador : '', ferr: s ? s.peca : '', mat: s ? s.material : '', cav: s ? s.cavidades : 0, v: {}, analise: [], prot: '', bate: '', alterado: false, lib: '', obs: '', quem: resp.some(r => r.nome === eu) ? eu : daqui.length === 1 ? daqui[0].nome : '', foto: null, semFoto: false, pede: '' };
  }
  /* o que ainda falta, na ordem do formulário */
  const PASSOS = [['base', c => c.ferr && c.mat && c.cav > 0]].concat(P.CAMPOS.map(k => [k.k, c => c.v[k.k] != null]), [['analise', c => c.analise.length], ['foto', c => c.foto || c.semFoto], ['lib', c => c.lib], ['prot', c => c.prot], ['bate', c => c.bate === 'sim'], ['quem', c => c.quem || !B.tabela('responsaveis').length]]);
  const faltaEm = c => PASSOS.filter(([, f]) => !f(c)).map(x => x[0]);
  const defeitos = () => [P.SEM_DEFEITO].concat(B.tabela('motivos').filter(m => m.categoria === 'refugo' && !['Sem Refugo', 'Outro'].includes(m.texto)).sort((a, b) => a.ordem - b.ordem).map(m => m.texto));
  const escolha = (ac, l, sel) => `<div class="escolhas">${l.map(x => { const [id, tx, sub] = [].concat(x), on = [].concat(sel).includes(id); return `<button class="escolha${on ? ' sel' : ''}" data-ac="${ac}" data-id="${esc(id)}" aria-pressed="${on}">${esc(tx || id)}${sub ? `<span>${esc(sub)}</span>` : ''}</button>`; }).join('')}</div>`;
  const parte = (c, id, tit, corpo) => `<div class="cp-b${c.pede === id ? ' pede' : ''}" data-passo="${id}"><h3>${tit}</h3>${corpo}</div>`;
  TELAS.coleta = () => {
    const c = U.col; if (!c) return TELAS.responsavel(); const q = le(c.maq), ant = antesDe(c), av = ant && ant.v, f = faltaEm(c), nums = P.CAMPOS.filter(k => c.v[k.k] == null).length, tu = R.turnoPorId(c.turno), o = c.op && K.ordem(c.op), ideal = o && o.kg_injetada > 0 && o.peca === c.ferr ? o.kg_injetada * 1000 : 0;
    const casa = k => { const v = c.v[k.k], u = av ? av[k.k] : null, duv = v != null && P.duvida(k, v, c.v, av), sub = u == null ? (k.k === 'peso' && ideal ? `cadastro: ${int(ideal)} g` : '') : v == null ? `última: ${nBr(u)}` : v === u ? 'igual à última' : `antes: ${nBr(u)}`;
      return `<button class="pr${v == null ? ' vz' : ''}${duv ? ' duv' : ''}${v != null && u != null && v !== u ? ' mudou' : ''}${c.pede === k.k ? ' pede' : ''}" data-ac="col-campo" data-id="${k.k}" data-passo="${k.k}"><span>${k.n ? k.n + '. ' : ''}${k.t}</span><b>${v == null ? '–' : esc(nBr(v))}${v != null && k.un ? `<small>${k.un}</small>` : ''}</b><em>${sub}</em></button>`; };
    const foto = c.foto ? `<div class="ft"><img src="data:image/jpeg;base64,${c.foto}" alt="Foto das peças"><button class="bt" data-ac="col-foto">${ic('camera')}Tirar outra</button></div>` : `<button class="bt grande ft-nova" data-ac="col-foto">${ic('camera')}Tirar a foto das peças</button>${c.semFoto ? '<p class="dica">Vai sem foto.</p>' : c.pede === 'foto' ? '<button class="bt" data-ac="col-sem-foto">Salvar sem foto</button>' : ''}`;
    const total = PASSOS.length, feitos = total - f.length, bt = !f.length ? 'Salvar coleta' : f[0] === 'base' ? 'Escolher a ferramenta' : nums === P.CAMPOS.length ? 'Preencher na ordem da máquina' : nums ? `Continuar, ${nums === 1 ? 'falta 1 valor' : `faltam ${nums} valores`}` : f.length === 1 ? 'Continuar, falta 1 item' : `Continuar, faltam ${f.length} itens`;
    return `<section class="tela col-t t${c.turno}">${cab('Coleta de parâmetros', esc(q.nome), 'col-sai')}
      <div class="rolagem" data-rola="col">
        <button class="col-base${c.pede === 'base' ? ' pede' : ''}" data-ac="col-base" data-passo="base">${letra(c.turno)}<span><b>${c.ferr ? esc(c.ferr) : 'Qual ferramenta?'}</b><span>${c.ferr ? `${esc(c.mat || 'sem matéria-prima')}, ${plural(c.cav, 'cavidade', 'cavidades')}. ${P.periodo(tu)}${c.operador ? `, com ${esc(c.operador)}` : ''}` : 'Não tem ninguém produzindo nela agora'}</span></span>${ic('lapis')}</button>
        <h2>Na tela da máquina</h2><div class="prs">${P.CAMPOS.filter(k => k.n).map(casa).join('')}</div>
        <h2>Peças</h2><div class="prs um">${P.CAMPOS.filter(k => !k.n).map(casa).join('')}</div>
        ${parte(c, 'analise', 'Análise de peças', escolha('col-analise', defeitos(), c.analise))}
        ${parte(c, 'obs', 'Observação (opcional)', `<textarea id="col-obs" data-in="col-obs" maxlength="300" placeholder="Pino quebrado, cavidade travada…">${esc(c.obs)}</textarea>`)}
        ${parte(c, 'foto', P.FOTO, foto)}
        ${parte(c, 'lib', 'Liberado para produção?', escolha('col-lib', P.LIBERADO, c.lib))}
        <h2>Molde</h2>
        ${parte(c, 'prot', 'Proteção de molde', escolha('col-prot', P.PLACAS, c.prot))}
        ${c.prot ? parte(c, 'bate', `19. Os parâmetros batem com a imagem do molde ${P.molde(c.prot)}?`, c.bate === 'nao' ? `<p class="nota atencao">${ic('alerta')}<span>Faça as alterações na máquina e toque quando terminar.</span><button class="bt" data-ac="col-alterou">Já alterei</button></p>` : escolha('col-bate', [['sim', 'Sim'], ['nao', 'Não']], c.bate) + (c.alterado ? '<p class="dica">Alterado na máquina antes de liberar.</p>' : '')) : ''}
        ${B.tabela('responsaveis').length ? parte(c, 'quem', 'Quem está coletando?', escolha('col-quem', B.tabela('responsaveis').slice().sort((a, b) => a.turno_id - b.turno_id || a.nome.localeCompare(b.nome)).map(r => [r.nome, r.nome, (R.turnoPorId(r.turno_id) || {}).nome]), c.quem)) : ''}
      </div>
      <footer class="pe col-pe"><span class="col-n"><i style="--p:${Math.round(feitos / total * 100)}%"></i><span>${feitos} de ${total}</span></span><button class="bt primario grande" data-ac="col-segue">${bt}</button></footer></section>`;
  };
  /* leva a pessoa até o que falta. Número abre o teclado; o resto aparece na tela, marcado */
  function mostra(id) { const c = U.col; c.pede = id; desenha(); const e = $(`[data-passo="${id}"]`); if (e) e.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  const campo = id => P.CAMPOS.find(k => k.k === id);
  function abreCampo(k, emOrdem) {
    const c = U.col, ant = antesDe(c), u = ant ? ant.v[k.k] : null, i = P.CAMPOS.indexOf(k), o = c.op && K.ordem(c.op); c.pede = '';
    abreTec({ tit: `${k.n ? k.n + '. ' : ''}${k.t}`, passo: `${i + 1} de ${P.CAMPOS.length}`, classe: 'col-tec t' + c.turno, op: k.op, ult: u == null ? null : u, dec: k.dec, un: k.un, max: 6, obriga: true, dica: k.k === 'peso' ? `${c.cav > 1 ? `As ${c.cav} peças da injetada, com a rebarba.` : 'A injetada inteira, com a rebarba.'}${o && o.kg_injetada > 0 && o.peca === c.ferr ? ` Pelo cadastro da ordem seriam ${int(o.kg_injetada * 1000)} g.` : ''}` : '', confere: v => P.duvida(k, v, c.v, ant && ant.v), ok: v => { if (U.col !== c) return; c.v[k.k] = v; guarda(); if (!emOrdem) return; const p = P.CAMPOS.slice(i + 1).concat(P.CAMPOS.slice(0, i)).find(x => c.v[x.k] == null); if (p) abreCampo(p, true); else setTimeout(() => segue(), 0); } });
  }
  function segue() { const c = U.col; if (!c) return; const f = faltaEm(c)[0]; if (!f) return; if (f === 'base') return abreBase(); const k = campo(f); return k ? abreCampo(k, true) : mostra(f); }
  const muda = f => b => { const c = U.col; if (!c) return; f(c, b && b.dataset.id); c.pede = ''; guarda(); desenha(); };
  Object.assign(AC, {
    'col-nova': b => { const n = base(b.dataset.id), r = rascunho(b.dataset.id); U.col = r && r.sessao === n.sessao ? Object.assign(n, r, { foto: null, pede: '' }) : n; vai('coleta'); if (!U.col.ferr) abreBase(); },
    'col-sai': () => { const c = U.col, tem = c && (Object.keys(c.v).length || c.foto); AC.voltar(); if (tem) toast('Ficou guardado. É só tocar em Continuar.'); },
    'col-campo': b => { const k = campo(b.dataset.id); abreCampo(k, U.col.v[k.k] == null); },
    'col-segue': () => { if (faltaEm(U.col).length) return segue(); return salva(); },
    'col-analise': muda((c, id) => { c.analise = id === P.SEM_DEFEITO ? (c.analise.includes(id) ? [] : [id]) : c.analise.includes(id) ? c.analise.filter(x => x !== id) : c.analise.filter(x => x !== P.SEM_DEFEITO).concat(id); }),
    'col-lib': muda((c, id) => { c.lib = id; }), 'col-prot': muda((c, id) => { if (c.prot !== id) { c.bate = ''; c.alterado = false; } c.prot = id; }), 'col-bate': muda((c, id) => { c.bate = id; if (id === 'nao') c.alterado = false; }), 'col-alterou': muda(c => { c.alterado = true; c.bate = 'sim'; }), 'col-quem': muda((c, id) => { c.quem = id; memo.grava('coletor', id); }), 'col-sem-foto': muda(c => { c.semFoto = true; }),
    async 'col-foto'() { const c = U.col, f = await fotografa(); if (!f || U.col !== c) return; c.foto = f; c.semFoto = false; c.pede = ''; desenha(); },
    'col-base': () => abreBase(), 'col-base-ferr': b => { U.m.ferr = b.dataset.id; U.m.erro = ''; desenha(); }, 'col-base-cav': b => { U.m.cav = Math.max(1, Math.min(99, U.m.cav + Number(b.dataset.id))); desenha(); },
    'col-base-ok': () => { const m = U.m, c = U.col, f = m.ferr.trim().replace(/\s+/g, ' '); if (!f) { m.erro = 'Escreva ou escolha a ferramenta.'; return desenha(); } if (!m.mat) { m.erro = 'Escolha a matéria-prima.'; return desenha(); } Object.assign(c, { ferr: f, mat: m.mat, cav: m.cav || 1, pede: '' }); U.m = null; guarda(); desenha(); },
    'col-ver': b => abre('coletas', { id: b.dataset.id, ver: null, foto: null }), 'col-qual': b => { U.m.ver = b.dataset.id; U.m.foto = null; desenha(); },
    async 'col-abre-foto'(b) { const m = U.m; m.foto = { indo: true }; desenha(); const r = await B.verFoto(b.dataset.id); if (U.m !== m) return; m.foto = r; desenha(); }
  });
  ENT['col-obs'] = v => { if (U.col) { U.col.obs = v; guarda(); } }; ENT['col-ferr'] = v => { if (U.m) U.m.ferr = v; }; ENT['col-mat'] = v => { if (U.m) { U.m.mat = v; U.m.erro = ''; desenha(); } };
  /* ferramenta, matéria-prima e cavidades vêm da ordem. Dá para trocar quando o nome da ferramenta é outro ou a máquina está sem ordem */
  function abreBase() { const c = U.col; abre('colbase', { ferr: c.ferr, mat: c.mat, cav: c.cav || 1, erro: '' }); }
  JAN.colbase = m => {
    const c = U.col, usadas = [...new Set((c.op ? [K.ordem(c.op)].filter(Boolean).map(o => o.peca) : []).concat(coletas(c.maq).map(p => p.ferramenta).reverse(), B.tabela('ordens_producao').filter(o => o.status === 'aberta').map(o => o.peca)))].slice(0, 10), mats = B.tabela('materiais').map(x => x.nome); if (m.mat && !mats.includes(m.mat)) mats.unshift(m.mat);
    return janela('O que está na máquina', `<div class="form uma"><label class="cp"><span>Ferramenta</span><input id="col-ferr" type="text" autocomplete="off" maxlength="60" data-in="col-ferr" value="${esc(m.ferr)}"></label></div>${usadas.length ? escolha('col-base-ferr', usadas, m.ferr) : ''}<div class="form uma"><label class="cp"><span>Matéria-prima</span><select id="col-mat" data-ch="col-mat"><option value="">Escolha</option>${mats.map(x => `<option${x === m.mat ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label></div><h3>2. Nº de cavidades</h3><div class="mm"><button class="bt" data-ac="col-base-cav" data-id="-1" aria-label="Uma a menos">−</button><b>${m.cav}</b><button class="bt" data-ac="col-base-cav" data-id="1" aria-label="Uma a mais">+</button></div>${erro(m)}<button class="bt primario grande" data-ac="col-base-ok">Pronto</button>`, { classe: 't' + c.turno });
  };
  async function salva() {
    const c = U.col, q = le(c.maq), t = B.agora(), id = B.novoId(), quando = R.iso(t), r = await B.from('parametros').insert({ id, maquina: q.nome, coletado_em: quando, turno_id: c.turno, periodo: P.periodo(R.turnoPorId(c.turno)), sessao_id: c.sessao, op: c.op, operador: c.operador, ferramenta: c.ferr, material: c.mat, cavidades: c.cav, v: c.v, analise: c.analise, obs: c.obs.trim(), liberado: c.lib, protecao: c.prot, alterado: c.alterado, quem: c.quem, foto: c.foto ? 1 : 0 });
    if (r.error) return toast(r.error.message, 5000);
    if (c.foto) B.guardaFoto({ id, aba: Ab.ABAS.parametros.nome, coluna: Ab.ABAS.parametros.foto, nome: `${q.nome}, ${c.ferr}, ${R.dma(t)} ${hm(t)}`, dados: c.foto });
    memo.grava(chave(c.maq), null); U.col = null; AC.voltar(); toast(`Coleta da ${q.nome} salva.`);
  }

  /* ---------- as últimas coletas de uma injetora ---------- */
  JAN.coletas = m => {
    const l = coletas(m.id).reverse(), p = l.find(x => x.id === m.ver) || l[0], nome = B.visao(m.id).maquina; if (!p) return janela(esc(nome), '<p class="sub">Nenhuma coleta ainda.</p>'); const a = l.slice(l.indexOf(p) + 1).find(x => x.ferramenta === p.ferramenta && x.material === p.material), f = m.foto;
    const lin = (tx, v, u) => `<div class="${u != null && u !== '' && u !== v ? 'mudou' : ''}"><dt>${tx}</dt><dd>${v === '' || v == null ? '–' : esc(nBr(v))}${u != null && u !== '' && u !== v ? `<small>antes ${esc(nBr(u))}</small>` : ''}</dd></div>`;
    return janela(esc(nome), `${l.length > 1 ? `<div class="filtros">${l.slice(0, 12).map(x => `<button class="fil${x === p ? ' sel' : ''}" data-ac="col-qual" data-id="${esc(x.id)}">${hmd(R.ms(x.coletado_em))}</button>`).join('')}</div>` : ''}<p class="sub"><b>${esc(p.ferramenta)}</b>, ${esc(p.material)}, ${plural(p.cavidades, 'cavidade', 'cavidades')}. Coletado às ${hmd(R.ms(p.coletado_em))}${p.quem ? ` por ${esc(p.quem)}` : ''}${p.operador ? `, com ${esc(p.operador)} na máquina` : ''}.</p>
      <dl class="cl">${P.CAMPOS.map(k => lin(`${k.n ? k.n + '. ' : ''}${k.t}`, p.v[k.k] == null ? '' : p.v[k.k], a ? a.v[k.k] : null)).join('')}${lin('Análise de peças', p.analise.join(', '))}${lin('Liberado para produção?', p.liberado)}${lin('Proteção de molde', p.protecao)}${p.obs ? lin('Observação', p.obs) : ''}</dl>
      ${f && f.url ? `<img class="ft-ver" src="${esc(f.url)}" alt="Foto das peças">` : f && f.erro ? `<p class="nota">${ic('imagem')}<span>${esc(f.erro)}</span></p>` : p.foto ? `<button class="bt grande" data-ac="col-abre-foto" data-id="${esc(p.id)}" ${f ? 'disabled' : ''}>${ic('imagem')}${f ? 'Buscando a foto…' : 'Ver a foto'}</button>` : ''}<button class="bt grande" data-ac="fecha">Fechar</button>`, { classe: 'larga' });
  };

  /* ---------- câmera ----------
     Abre dentro do app: em tablet simples, sair para o aplicativo da câmera faz o Chrome fechar a página e a coleta voltaria do começo.
     Sem câmera, ou sem permissão, dá para escolher um arquivo. A foto sai com até 1 milhão de pontos, que é o que a planilha aceita na célula */
  const PONTOS = 1e6;
  function reduz(fonte, w, h) { const k = Math.min(1, Math.sqrt(PONTOS / (w * h))), c = document.createElement('canvas'); c.width = Math.floor(w * k); c.height = Math.floor(h * k); c.getContext('2d').drawImage(fonte, 0, 0, c.width, c.height); for (const q of [0.82, 0.65, 0.5]) { const u = c.toDataURL('image/jpeg', q); if (u.length < 480000 || q === 0.5) return u.slice(u.indexOf(',') + 1); } return null; }
  function fotografa() {
    return new Promise(ok => {
      const d = document.createElement('div'); d.className = 'cam'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Câmera'); let fluxo = null, fechou = false;
      d.innerHTML = `<video playsinline muted autoplay></video><p class="cam-tx">Abrindo a câmera…</p><input type="file" accept="image/*" capture="environment" hidden><div class="cam-pe"><button class="bt" data-cam="fecha">Cancelar</button><button class="cam-tira" data-cam="tira" aria-label="Tirar a foto" disabled></button><button class="bt" data-cam="arquivo">Escolher foto</button></div>`;
      const v = d.querySelector('video'), tx = d.querySelector('.cam-tx'), bt = d.querySelector('.cam-tira'), arq = d.querySelector('input');
      const fim = r => { if (fechou) return; fechou = true; if (fluxo) fluxo.getTracks().forEach(t => t.stop()); d.remove(); U.cam = null; ok(r); }; U.cam = fim;
      const diz = t => { tx.textContent = t; tx.hidden = !t; };
      d.addEventListener('click', ev => { const a = ev.target.closest('[data-cam]'); if (!a) return; const k = a.dataset.cam; if (k === 'fecha') return fim(null); if (k === 'arquivo') return arq.click(); if (v.videoWidth) fim(reduz(v, v.videoWidth, v.videoHeight)); });
      arq.addEventListener('change', async () => { const f = arq.files[0]; if (!f) return; try { const b = await createImageBitmap(f, { imageOrientation: 'from-image' }); fim(reduz(b, b.width, b.height)); } catch (e) { diz('Esse arquivo não é uma foto que eu consiga abrir. Escolha outro.'); } });
      document.body.appendChild(d);
      const sem = 'A câmera não abriu. Toque em Escolher foto para usar a câmera do aparelho ou uma foto já tirada.'; if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return diz(sem);
      navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 }, height: { ideal: 1200 } } }).then(s => { if (fechou) return s.getTracks().forEach(t => t.stop()); fluxo = s; v.srcObject = s; v.addEventListener('playing', () => { bt.disabled = false; diz(''); }, { once: true }); v.play().catch(() => {}); }, e => diz(e && e.name === 'NotAllowedError' ? 'O Chrome está sem permissão para a câmera. Libere no cadeado do endereço, ou toque em Escolher foto.' : sem));
    });
  }
  document.addEventListener('keydown', ev => { if (U.cam && ev.key === 'Escape') { ev.stopImmediatePropagation(); U.cam(null); } }, true);
  K.coleta = { lista, faltam, coletas, feita };
})();
