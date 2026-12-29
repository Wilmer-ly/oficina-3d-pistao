// Scroll, roda 3D, formulário e assistente — sem bibliotecas além do Three.js local.
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const WA = '5519989989685';

/* ---------- História da roda ---------- */
const story = $('.story');
const stage = $('.stage');
const canvas = $('.wheel-canvas');
const steps = $$('.step');
const callouts = Object.fromEntries($$('.callout').map((el) => [el.dataset.part, el]));
const MARKS = [0.32, 0.45, 0.58, 0.71, 0.87];
const PART_KEYS = ['tire', 'rim', 'disc', 'caliper'];

let wheel = null;
let storyTop = 0, storyLen = 1;
let running = false;
let visible = true;

function measure() {
  const r = story.getBoundingClientRect();
  storyTop = r.top + window.scrollY;
  storyLen = Math.max(1, story.offsetHeight - window.innerHeight);
}
function rawProgress() { return clamp((window.scrollY - storyTop) / storyLen, 0, 1); }

function activeIndex(p) {
  if (p < MARKS[0] - 0.02) return -1;
  for (let i = MARKS.length - 1; i >= 0; i--) if (p >= MARKS[i] - 0.02) return i;
  return -1;
}

let lastIdx = -2;
function updateDom(p) {
  stage.style.setProperty('--hero', (1 - smooth(0.025, 0.09, p)).toFixed(3));
  const idx = activeIndex(p);
  if (idx !== lastIdx) {
    steps.forEach((s, i) => s.classList.toggle('is-active', i === idx));
    lastIdx = idx;
  }
  const railOn = p > MARKS[0] - 0.03 && p < 0.99 ? 1 : 0;
  stage.style.setProperty('--rail', railOn);
  stage.style.setProperty('--railp', smooth(MARKS[0] - 0.02, MARKS[4], p).toFixed(3));
  const gx = p < 0.2 ? 72 : p < 0.86 ? 34 : 68;
  stage.style.setProperty('--gx', gx + '%');
}

function placeCallouts(p, ex) {
  if (!wheel) return;
  const show = ex > 0.6;
  const idx = activeIndex(p);
  const narrow = window.innerWidth < 900;
  const pts = PART_KEYS.map((k) => wheel.project(k));
  // todas as legendas numa linha comum acima das peças, em duas alturas alternadas
  const top = Math.min(...pts.map((q) => q.y)) - (narrow ? 28 : 46);
  PART_KEYS.forEach((k, i) => {
    const el = callouts[k];
    const on = show && (!narrow || i === idx);
    el.classList.toggle('is-on', on);
    el.classList.toggle('is-active', i === idx);
    if (!on) return;
    const pt = pts[i];
    const lift = narrow ? 0 : (i % 2) * 38;
    el.style.setProperty('--len', Math.max(16, pt.y - top + lift).toFixed(0) + 'px');
    el.classList.toggle('flip', pt.x > window.innerWidth - 190);
    el.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`;
  });
}

function tick(now) {
  if (!wheel) return;
  wheel.setProgress(rawProgress());
  const ex = wheel.frame(now);
  const p = wheel.getProgress();
  updateDom(p);
  placeCallouts(p, ex);
  if (running) requestAnimationFrame(tick);
}

function start() {
  if (running || !wheel) return;
  running = true;
  requestAnimationFrame(tick);
}
function stop() { running = false; }

async function initWheel() {
  measure();
  updateDom(rawProgress());
  let createWheel;
  try {
    ({ createWheel } = await import('./wheel.js'));
    wheel = createWheel(canvas, { reducedMotion: reduced });
  } catch (err) {
    console.warn('WebGL indisponível, usando imagem estática.', err);
    stage.classList.add('no-webgl');
    // sem 3D, os textos seguem o scroll normalmente
    window.addEventListener('scroll', () => updateDom(rawProgress()), { passive: true });
    return;
  }
  stage.classList.add('is-ready');
  window.addEventListener('resize', () => { measure(); wheel.resize(); if (!running) tick(performance.now()); });

  if (reduced) {
    // sem animação contínua: renderiza só quando o scroll muda
    let queued = false;
    const draw = () => { queued = false; tick(performance.now()); };
    window.addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(draw); } }, { passive: true });
    tick(performance.now());
    return;
  }

  new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting;
    visible ? start() : stop();
  }, { rootMargin: '100px' }).observe(story);

  const onPointer = (x, y) => wheel.setPointer((x / window.innerWidth) * 2 - 1, (y / window.innerHeight) * 2 - 1);
  window.addEventListener('pointermove', (e) => onPointer(e.clientX, e.clientY), { passive: true });
  window.addEventListener('deviceorientation', (e) => {
    if (e.gamma == null) return;
    wheel.setPointer(clamp(e.gamma / 30, -1, 1), clamp((e.beta - 45) / 30, -1, 1));
  }, { passive: true });
  start();
}

/* ---------- Serviços: foto que segue o cursor ---------- */
function initServices() {
  const peek = $('.svc-peek');
  const list = $('.svc-list');
  if (!peek || !window.matchMedia('(hover: hover) and (min-width: 900px)').matches) return;
  const crops = {
    disc: 'url(assets/rueda.jpg) 34% 42% / 260% auto',
    wheel: 'url(assets/rueda.jpg) 38% 60% / 170% auto',
    car: 'url(assets/elevador.jpg) 52% 34% / 190% auto',
  };
  const sec = $('.services');
  $$('.svc').forEach((row) => {
    row.addEventListener('pointerenter', () => { peek.style.background = crops[row.dataset.img]; peek.classList.add('is-on'); });
  });
  list.addEventListener('pointerleave', () => peek.classList.remove('is-on'));
  sec.addEventListener('pointermove', (e) => {
    const r = sec.getBoundingClientRect();
    peek.style.setProperty('--px', (e.clientX - r.left + 28) + 'px');
    peek.style.setProperty('--py', (e.clientY - r.top - 120) + 'px');
  }, { passive: true });
}

/* ---------- Fotos: zoom leve conforme o scroll ---------- */
function initShop() {
  if (reduced) return;
  const figs = $$('.shop figure');
  let on = false;
  const loop = () => {
    if (!on) return;
    const vh = window.innerHeight;
    figs.forEach((f) => {
      const r = f.getBoundingClientRect();
      const t = clamp(1 - (r.top + r.height / 2) / (vh + r.height), 0, 1);
      f.style.setProperty('--zoom', (1.16 - t * 0.12).toFixed(4));
    });
    requestAnimationFrame(loop);
  };
  new IntersectionObserver((en) => {
    const any = en.some((e) => e.isIntersecting) || figs.some((f) => { const r = f.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
    if (any && !on) { on = true; requestAnimationFrame(loop); } else if (!any) on = false;
  }).observe($('.shop'));
}

/* ---------- Formulário -> WhatsApp ---------- */
function initForm() {
  const form = $('#form-agendar');
  const status = $('#form-status');
  const date = $('#f-data');
  const today = new Date();
  const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  date.min = iso(today);

  const rules = {
    nome: (v) => v.trim().length >= 2 || 'Escreva seu nome para a oficina saber com quem fala.',
    carro: (v) => v.trim().length >= 3 || 'Informe o modelo e o ano, por exemplo: Onix 1.0 2021.',
    servico: (v) => !!v || 'Escolha o serviço, ou a opção de avaliação.',
    data: (v) => {
      if (!v) return true;
      if (v < date.min) return 'Escolha hoje ou um dia futuro.';
      const d = new Date(v + 'T12:00:00');
      return d.getDay() !== 0 || 'Domingo a oficina fica fechada. Escolha outro dia.';
    },
  };
  const setErr = (name, msg) => {
    const el = form.elements[name];
    const box = el.closest('.field');
    const err = $('#e-' + name);
    box.classList.toggle('has-error', !!msg);
    el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    err.textContent = msg || '';
  };
  const check = (name) => {
    const r = rules[name](form.elements[name].value);
    setErr(name, r === true ? '' : r);
    return r === true;
  };
  Object.keys(rules).forEach((n) => form.elements[n].addEventListener('blur', () => check(n)));
  Object.keys(rules).forEach((n) => form.elements[n].addEventListener('input', () => { if (form.elements[n].getAttribute('aria-invalid') === 'true') check(n); }));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const ok = Object.keys(rules).map(check);
    if (ok.includes(false)) {
      const first = Object.keys(rules)[ok.indexOf(false)];
      form.elements[first].focus();
      status.textContent = 'Falta corrigir os campos marcados.';
      return;
    }
    const f = form.elements;
    const fmt = f.data.value ? new Date(f.data.value + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }) : 'sem data definida';
    const lines = [
      `Olá, Pistão! Sou ${f.nome.value.trim()}.`,
      `Carro: ${f.carro.value.trim()}`,
      `Serviço: ${f.servico.value}`,
      `Preferência: ${fmt}, ${f.periodo.value}`,
    ];
    if (f.relato.value.trim()) lines.push(`O que percebi: ${f.relato.value.trim()}`);
    const url = `https://wa.me/${WA}?text=${encodeURIComponent(lines.join('\n'))}`;
    status.innerHTML = 'Mensagem pronta. Se o WhatsApp não abriu, <a target="_blank" rel="noopener">toque aqui para abrir</a>.';
    status.querySelector('a').href = url;
    form.dataset.waUrl = url;
    window.open(url, '_blank', 'noopener');
  });
}

/* ---------- Assistente automático (respostas prontas) ---------- */
function initAssistant() {
  const root = $('#assist');
  const btn = $('.assist-toggle', root);
  const panel = $('#assist-panel');
  const log = $('.assist-log', root);
  const chips = $('.assist-chips', root);
  const QA = [
    ['Quanto custa um alinhamento?', 'Alinhamento 3D com balanceamento começa em R$ 90 para as quatro rodas. O valor final depende do carro e de ajustes extras, e sai na avaliação.'],
    ['Vocês atendem meu carro?', 'Atendemos carros nacionais e importados do dia a dia: hatch, sedã, SUV e picape pequena. Do Mobi ao Compass.'],
    ['Qual o horário?', 'De segunda a sexta, das 7h30 às 18h, e sábado das 8h às 12h. Domingo fechado.'],
    ['Fazem leva e traz?', 'Sim, em Campinas, Sousas, Barão Geraldo e Valinhos. Combine o horário pelo WhatsApp.'],
    ['Falar com uma pessoa', 'Claro. <a href="https://wa.me/' + WA + '" target="_blank" rel="noopener">Abra o WhatsApp da oficina</a> e um atendente responde no horário de funcionamento.'],
  ];
  const say = (cls, html) => { const d = document.createElement('p'); d.className = cls; d.innerHTML = html; log.appendChild(d); log.scrollTop = log.scrollHeight; };
  say('a', 'Oi. Sou o assistente automático da oficina, com respostas prontas. Escolha uma pergunta abaixo.');
  QA.forEach(([q, a]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = q;
    b.addEventListener('click', () => { say('q', q); say('a', a); });
    chips.appendChild(b);
  });
  const open = (v) => {
    panel.hidden = !v;
    btn.setAttribute('aria-expanded', String(v));
    if (v) chips.querySelector('button').focus(); else btn.focus();
  };
  btn.addEventListener('click', () => open(panel.hidden));
  $('.assist-close', root).addEventListener('click', () => open(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) open(false); });
}

initWheel();
initServices();
initShop();
initForm();
initAssistant();
window.addEventListener('load', measure);
