// A gota que explode em órbita e vira galão ou botijão de água, e volta.
// Roteiro (sempre o mesmo, calculado a partir do relógio, sem simulação):
//   gota parada 2 s → aperta e treme → estoura em gotinhas que giram em órbita 3D, na frente e atrás,
//   esticando nas curvas → mergulham no centro e se fundem no item, com uma onda subindo → item parado 2 s →
//   o item derrete de cima para baixo em fios que se enrolam em espiral e refazem a gota → o mesmo para o botijão.
// O desenho é por raio (ray marching): corpo e gotinhas são fórmulas de distância somadas com fusão suave,
// e o material é o da gota de referência: miolo escuro mostrando o fundo invertido, beira fina acesa e reflexos.

export const MAX_ORBITA = 30;
const GOTA = 0, GALAO = 1, BOTIJAO = 2;
const SEGURA = 2, IDA = 3.9, VOLTA = 3.9;
type Etapa = { tipo: "segura"; forma: number } | { tipo: "ida" | "volta"; item: number };
const ETAPAS: Etapa[] = [
  { tipo: "segura", forma: GOTA },
  { tipo: "ida", item: GALAO },
  { tipo: "segura", forma: GALAO },
  { tipo: "volta", item: GALAO },
  { tipo: "segura", forma: GOTA },
  { tipo: "ida", item: BOTIJAO },
  { tipo: "segura", forma: BOTIJAO },
  { tipo: "volta", item: BOTIJAO },
];
const dura = (e: Etapa) => (e.tipo === "segura" ? SEGURA : e.tipo === "ida" ? IDA : VOLTA);
export const CICLO = ETAPAS.reduce((s, e) => s + dura(e), 0);

// sorteio com semente: o mesmo desenho em toda visita
function sorteio(semente: number) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lim = (x: number) => Math.min(1, Math.max(0, x));
const suave = (a: number, b: number, x: number) => {
  const k = lim((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const saiRapido = (k: number) => 1 - Math.pow(1 - lim(k), 3);
// passa um pouco do ponto e volta: o empurrão do estouro
const passaEVolta = (k: number) => {
  const x = lim(k) - 1;
  return 1 + 2.4 * x * x * x + 1.4 * x * x;
};

const rnd = sorteio(11);
// cada gotinha: tamanho, órbita (raio, inclinação, giro de lado, velocidade, fase) e o lugar dela dentro do item
const GOTINHAS = Array.from({ length: MAX_ORBITA }, (_, i) => {
  const r = i < 4 ? 0.2 + rnd() * 0.07 : i < 13 ? 0.12 + rnd() * 0.05 : 0.05 + rnd() * 0.05;
  const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 0.42;
  return {
    r,
    R: 1.05 + rnd() * 0.45,
    incl: 0.35 + rnd() * 0.9,
    lado: (rnd() - 0.5) * 1.2,
    w: 2.4 + rnd() * 1.4,
    fi: rnd() * Math.PI * 2,
    sai: 0.42 + rnd() * 0.08,
    volta: 2.1 + rnd() * 0.35,
    alvo: [Math.cos(a) * rr, -0.8 + rnd() * 1.35, Math.sin(a) * rr] as const,
  };
});

// ponto numa órbita inclinada: um anel deitado, inclinado para a câmera e girado de lado
function naOrbita(g: (typeof GOTINHAS)[number], ang: number, raio: number): [number, number, number] {
  const x = Math.cos(ang) * raio, z = Math.sin(ang) * raio;
  const y1 = -z * Math.sin(g.incl), z1 = z * Math.cos(g.incl);
  const c = Math.cos(g.lado), s = Math.sin(g.lado);
  return [x * c - y1 * s, x * s + y1 * c, z1];
}

// onde está a gotinha i no tempo tau da etapa (e o raio dela); raio 0 é não existir.
// Ida: nasce na superfície da gota no estouro. Volta: nasce dentro do item quando o derretimento chega
// na altura dela. Nas duas, voa para a órbita, gira e no fim mergulha no lugar dela dentro da forma nova.
function gotinha(e: Etapa, i: number, tau: number, sentido: number): [number, number, number, number] {
  const g = GOTINHAS[i];
  if (e.tipo === "segura") return [0, 0, 0, 0];
  const ida = e.tipo === "ida";
  const a = tau - (ida ? g.sai : saiNaVolta(g));
  if (a <= 0) return [0, 0, 0, 0];
  const abre = Math.min(1, a / 0.55);
  const raio = 0.7 + (g.R - 0.7) * passaEVolta(abre);
  const ang = g.fi + sentido * (g.w * a + 1.3 * saiRapido(abre));
  let p = naOrbita(g, ang, raio);
  // na volta ela sai de onde estava no item e só aos poucos entra na órbita
  if (!ida) {
    const m = saiRapido(abre);
    p = [g.alvo[0] + (p[0] - g.alvo[0]) * m, g.alvo[1] + (p[1] - g.alvo[1]) * m, g.alvo[2] + (p[2] - g.alvo[2]) * m];
  }
  // na ida ela nasce da gota; na volta ela já é a bolsa que se soltou do item, inteira
  let r = ida ? g.r * suave(0, 0.14, a) : g.r;
  const k = lim((tau - g.volta) / 0.55);
  if (k > 0) {
    // puxada para o centro, cada vez mais rápido, até o lugar dela dentro da forma nova
    const m = k * k * k;
    const alvo = ida ? g.alvo : naGota(g);
    p = [p[0] + (alvo[0] - p[0]) * m, p[1] + (alvo[1] - p[1]) * m, p[2] + (alvo[2] - p[2]) * m];
    r *= 1 - suave(0.75, 1, k) * 0.9;
  }
  return [...p, k >= 1 ? 0 : r];
}
// na volta o item se solta de cima para baixo: quanto mais alto o pedaço, mais cedo ele sai
const saiNaVolta = (g: (typeof GOTINHAS)[number]) => 0.45 + 0.9 * lim((0.55 - g.alvo[1]) / 1.35);
// onde ela cai dentro da gota que se refaz
const naGota = (g: (typeof GOTINHAS)[number]) => [g.alvo[0] * 0.6, g.alvo[1] * 0.35, g.alvo[2] * 0.6];
// quando ela termina de mergulhar (antes disso a semente dela não existe)
const chega = (g: (typeof GOTINHAS)[number]) => g.volta + 0.55;
// a semente cresce do tamanho da gotinha até cobrir a forma inteira
const CRESCE = 1.3;

export function criaOrbita() {
  // onda0: quando a última forma assentou; ondaEtapa: em qual etapa, para disparar uma vez só por etapa
  let relogio = 0, onda0 = -99, ondaEtapa = -1;
  return {
    /** Anda o relógio. Devolve se está no meio de uma transformação (a cena não deve parar no meio). */
    passo(dt: number) {
      relogio = (relogio + dt) % CICLO;
      return this.etapa().e.tipo !== "segura";
    },
    etapa() {
      let t = relogio, i = 0;
      while (t >= dura(ETAPAS[i])) t -= dura(ETAPAS[i++]);
      return { e: ETAPAS[i], tau: t, i };
    },
    /** Preenche as gotinhas: a cabeça e dois pontos do rastro (onde ela estava há pouco), com raio cada vez menor. */
    empacota(pos: Float32Array, rab1: Float32Array, rab2: Float32Array, sem: Float32Array) {
      const { e, tau, i } = this.etapa();
      // o giro troca de lado a cada transformação
      const sentido = i % 4 === 1 ? 1 : -1;
      let n = 0, alcance = 1.9;
      for (let k = 0; k < MAX_ORBITA; k++) {
        const a = gotinha(e, k, tau, sentido);
        if (a[3] <= 0.004) continue;
        // o rastro segue o caminho de verdade (curvo na órbita), e não uma reta para trás
        const rastro = (atras: number, fator: number) => {
          const b = gotinha(e, k, Math.max(0, tau - atras), sentido);
          if (b[3] <= 0) return [a[0], a[1], a[2], a[3] * fator * 0.5];
          // nunca mais longo que três vezes o tamanho da gotinha
          const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz), m = Math.min(1, (a[3] * 3 * atras) / 0.1 / Math.max(l, 1e-4));
          return [a[0] + dx * m, a[1] + dy * m, a[2] + dz * m, a[3] * fator];
        };
        pos.set(a, n * 4);
        rab1.set(rastro(0.05, 0.6), n * 4);
        rab2.set(rastro(0.1, 0.38), n * 4);
        alcance = Math.max(alcance, Math.hypot(a[0], a[1]) + a[3] + 0.5);
        n++;
      }
      // o corpo: a gota (A) e o item (B), cada um com o seu tamanho; o item pode estar derretendo
      const item = e.tipo === "segura" ? (e.forma === GOTA ? GALAO : e.forma) : e.item;
      let sA = 0, sB = 0, agita = 0, brota = 0;
      // as sementes: a forma que está nascendo (ou se desfazendo) só existe perto delas.
      // Nascendo, cada gotinha que mergulha vira uma bolha de água que se espalha até se juntar às vizinhas;
      // desfazendo, a forma se divide em bolsas que encolhem até o tamanho da gotinha e se soltam
      sem.fill(0);
      const semeia = (k: number, p: readonly number[] | number[], raio: number) => sem.set([p[0], p[1], p[2], raio], k * 4);
      if (e.tipo === "segura") {
        if (e.forma === GOTA) sA = 1;
        else sB = 1;
      } else if (e.tipo === "ida") {
        // aperta e treme, estoura (some em 0,16 s enquanto as gotinhas nascem dela), e o item cresce no fim
        sA = tau < 0.42 ? 1 - 0.1 * suave(0, 0.42, tau) : Math.max(0, 0.9 * (1 - (tau - 0.42) / 0.16));
        agita = tau < 0.45 ? suave(0, 0.45, tau) : Math.max(0, 1 - (tau - 0.45) * 4);
        sB = tau > 2 ? 1 : 0;
        brota = 2;
        GOTINHAS.forEach((g, k) => {
          const a = tau - chega(g);
          if (a > 0) semeia(k, g.alvo, g.r + CRESCE * suave(0, 0.9, a));
        });
        if (tau >= 2.85 && ondaEtapa !== i) [onda0, ondaEtapa] = [relogio, i];
      } else if (tau < 1.6) {
        // o item se desfaz em bolsas
        sB = 1;
        brota = 2;
        GOTINHAS.forEach((g, k) => {
          const s0 = saiNaVolta(g);
          if (tau < s0) semeia(k, g.alvo, g.r + CRESCE * (1 - suave(s0 - 0.5, s0, tau)));
        });
      } else {
        // e a gota se refaz das gotinhas que mergulham
        sA = tau > 2 ? 1 : 0;
        brota = 1;
        GOTINHAS.forEach((g, k) => {
          const a = tau - chega(g);
          if (a > 0) semeia(k, naGota(g), g.r + CRESCE * suave(0, 0.9, a));
        });
        if (tau >= 2.85 && ondaEtapa !== i) [onda0, ondaEtapa] = [relogio, i];
      }
      // depois de assentar, uma onda sobe pela forma algumas vezes, cada vez menor
      const desde = relogio >= onda0 ? relogio - onda0 : relogio + CICLO - onda0;
      const onda = desde < 4 ? 0.055 * Math.exp(-desde * 2.6) : 0;
      return { n, sA, sB, item, brota, agita, onda, fase: desde * 11, alcance };
    },
  };
}

export const ORBITA = `#version 300 es
precision highp float;
in vec2 uv; out vec4 cor;
uniform sampler2D cena; uniform vec2 res; uniform float t;
// tudo o que mexe a gota parada gira um número inteiro de vezes por volta do roteiro: o vídeo em loop emenda
// sem a gota pular (as gotinhas e o tremor do estouro não aparecem na emenda)
const float W = ${(2 * Math.PI) / CICLO};
uniform vec2 centro; uniform float escala;
uniform vec4 corpo;   // tamanho da gota, tamanho do item, qual item (1 galão, 2 botijão)
uniform vec4 sementes[${MAX_ORBITA}]; // onde a forma está nascendo ou se desfazendo, e o raio de cada bolha
uniform int brota;    // qual forma só existe perto das sementes: 0 nenhuma, 1 a gota, 2 o item
uniform vec3 onda;    // amplitude e fase da onda que sobe depois de assentar; tremor antes do estouro
uniform vec4 gotas[${MAX_ORBITA}];
uniform vec4 gotasV[${MAX_ORBITA}]; // o rastro: onde ela estava há 0,05 s e o raio ali
uniform vec4 gotasR[${MAX_ORBITA}]; // e há 0,1 s
uniform int nGotas;
uniform float alcance;
// vale sempre 1. Multiplicar o limite de um laço por ele impede o compilador de desenrolar o laço e copiar
// a forma inteira a cada volta: era isso que fazia o programa levar segundos para montar e travava a página
uniform int um;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float cilR(vec3 p, float ra, float h, float rb) {
  vec2 d = vec2(length(p.xz) - ra, abs(p.y) - h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - rb;
}
float anel(vec3 p, float r, float esp, float h) {
  vec2 d = abs(vec2(length(p.xz) - r, p.y)) - vec2(esp, h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - 0.025;
}
float caixa(vec3 p, vec3 b) { vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
float coneR(vec3 p, float r1, float r2, float h) {
  float b = (r1 - r2) / h, a = sqrt(1.0 - b * b);
  vec2 q = vec2(length(p.xz), p.y);
  float k = dot(q, vec2(-b, a));
  if (k < 0.0) return length(q) - r1;
  if (k > a * h) return length(q - vec2(0.0, h)) - r2;
  return dot(q, vec2(a, b)) - r1;
}
// a gota solta no ar: uma bolha levemente achatada com lóbulos largos que mudam devagar, nunca redonda
float gota(vec3 p) {
  float d = length(p * vec3(0.92, 1.08, 1.0)) - 0.95;
  d += 0.16 * sin(p.x * 1.6 + t * W * 2.0) * sin(p.y * 1.8 - t * W * 1.0 + 1.0);
  d += 0.1 * sin(p.z * 2.1 + p.x * 1.2 + t * W * 3.0);
  d += 0.05 * sin(p.y * 2.9 + p.z * 1.7 - t * W * 4.0);
  d += 0.04 * sin(p.x * 2.3 - p.y * 1.3 + t * W) * sin(p.z * 1.9 - t * W);
  return d * 0.75;
}
// botijão P13: corpo largo e redondo, a alça em anel subindo acima dele com duas janelas, a válvula no meio e a saia
float botijao(vec3 p) {
  float d = cilR(p - vec3(0.0, -0.1, 0.0), 0.36, 0.42, 0.52);
  vec3 q = p - vec3(0.0, 0.92, 0.0);
  float alca = anel(q, 0.37, 0.035, 0.2);
  alca = max(alca, -(caixa(q - vec3(0.0, 0.05, 0.0), vec3(0.8, 0.09, 0.2)) - 0.03));
  d = smin(d, alca, 0.08);
  d = smin(d, cilR(p - vec3(0.0, 0.88, 0.0), 0.08, 0.1, 0.03), 0.06);
  d = smin(d, anel(p - vec3(0.0, -1.06, 0.0), 0.6, 0.04, 0.08), 0.06);
  return d;
}
float galao(vec3 p) {
  p /= 0.95;
  float d = cilR(p - vec3(0.0, -0.2, 0.0), 0.5, 0.52, 0.24);
  d += 0.016 * smoothstep(0.46, 0.36, abs(p.y + 0.2)) * (0.5 + 0.5 * cos(p.y * 24.0));
  d = smin(d, coneR(p - vec3(0.0, 0.36, 0.0), 0.68, 0.2, 0.62), 0.12);
  d = smin(d, cilR(p - vec3(0.0, 1.02, 0.0), 0.14, 0.1, 0.04), 0.05);
  d = smin(d, cilR(p - vec3(0.0, 1.16, 0.0), 0.19, 0.045, 0.03), 0.03);
  return d * 0.95;
}
// gota em movimento: cabeça redonda (raio r1 em a) e a cauda afinando até r2 em b
float conoR(vec3 p, vec3 a, vec3 b, float r1, float r2) {
  vec3 ba = b - a;
  float l2 = dot(ba, ba), rr = r1 - r2, a2 = l2 - rr * rr;
  if (a2 < 1e-5) return length(p - a) - r1;
  float il2 = 1.0 / l2;
  vec3 pa = p - a;
  float y = dot(pa, ba), z = y - l2;
  vec3 xv = pa * l2 - ba * y;
  float x2 = dot(xv, xv), y2 = y * y * l2, z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

int perto[12];
int nPerto = 0;
void escolhePerto(vec2 o) {
  nPerto = 0;
  for (int i = 0; i < ${MAX_ORBITA} * um; i++) {
    if (i >= nGotas || nPerto >= 12) break;
    vec4 g = gotas[i];
    vec2 oc = o * (5.0 - g.z) / 5.0;
    // folga: o rastro, a fusão com as vizinhas e a dobra da luz por dentro da água
    float d = min(length(oc - g.xy), min(length(oc - gotasV[i].xy), length(oc - gotasR[i].xy))) - g.w - 0.45;
    if (d < 0.0) { perto[nPerto] = i; nPerto++; }
  }
}

// as bolhas de água em volta das sementes, fundidas entre si como líquido
float bolhas(vec3 p) {
  float s = 1e3;
  for (int i = 0; i < ${MAX_ORBITA} * um; i++) {
    vec4 c = sementes[i];
    if (c.w > 0.0) s = smin(s, length(p - c.xyz) - c.w, 0.18);
  }
  return s;
}
float smax(float a, float b, float k) { return -smin(-a, -b, k); }

float mapa(vec3 p) {
  float d = 1e3;
  float b = brota > 0 ? bolhas(p) : -1e3;
  if (corpo.x > 0.02) {
    vec3 q = p / corpo.x;
    q.xz *= rot(t * W);
    d = gota(q) * corpo.x;
    if (brota == 1) d = smax(d, b, 0.1);
  }
  if (corpo.y > 0.02) {
    vec3 q = p / corpo.y;
    // inclinado para a câmera (a alça do botijão aparece de cima) e girando em volta do próprio eixo
    q.yz *= rot(corpo.z < 1.5 ? -0.12 : -0.32);
    q.xz *= rot(t * W);
    float di = (corpo.z < 1.5 ? galao(q) : botijao(q)) * corpo.y;
    // nascendo ou se desfazendo: só existe dentro das bolhas, com a beira arredondada como água
    if (brota == 2) di = smax(di, b, 0.1);
    d = smin(d, di, 0.22);
  }
  // as gotinhas: cada uma esticada para trás na direção em que voa; perto, se fundem com o corpo e entre si
  for (int k = 0; k < 12 * um; k++) {
    if (k >= nPerto) break;
    int i = perto[k];
    vec4 g = gotas[i], a = gotasV[i], b = gotasR[i];
    // a cabeça e o rastro curvo em dois trechos que afinam, tudo fundido como um líquido só
    float dg = length(p - g.xyz) - g.w;
    dg = smin(dg, conoR(p, g.xyz, a.xyz, g.w * 0.9, a.w), g.w * 0.45);
    dg = smin(dg, conoR(p, a.xyz, b.xyz, a.w, b.w), g.w * 0.35);
    // água solta no ar nunca para de tremer: ondas pela superfície, cada gotinha no seu ritmo
    float fi = float(i) * 1.37;
    vec3 l = (p - g.xyz) / max(g.w, 0.03);
    dg += g.w * 0.1 * sin(l.x * 2.4 + t * 8.0 + fi) * sin(l.y * 2.2 - t * 6.5 + fi * 1.7) * sin(l.z * 2.0 + t * 7.3 + fi * 0.6);
    // as vizinhas se puxam e formam pontes de água quando passam perto
    d = smin(d, dg, 0.2);
  }
  // a superfície nunca para; antes do estouro ela treme, e depois de assentar uma onda sobe pela forma
  float ond = sin(p.x * 3.1 + t * W * 6.0) * sin(p.y * 2.7 - t * W * 5.0) * sin(p.z * 2.9 + t * W * 5.0);
  d += ond * (0.014 + 0.05 * onda.z);
  d += sin(p.x * 9.0 + t * 40.0) * sin(p.y * 8.0 - t * 33.0) * 0.012 * onda.z;
  d += onda.x * sin(p.y * 5.0 - onda.y) * (0.7 + 0.3 * sin(p.x * 3.0 + p.z * 2.0));
  return d;
}
vec3 normal(vec3 p) {
  // as quatro pontas de um tetraedro, num laço só para a forma ser montada uma vez
  vec3 n = vec3(0.0);
  for (int i = 0; i < 4 * um; i++) {
    vec3 e = i == 0 ? vec3(1, -1, -1) : i == 1 ? vec3(-1, -1, 1) : i == 2 ? vec3(-1, 1, -1) : vec3(1);
    n += e * mapa(p + e * 0.003);
  }
  return normalize(n);
}
// o estúdio que a água reflete: duas janelas de luz macia, uma borda clara embaixo e o resto azul bem escuro
vec3 estudio(vec3 r) {
  vec3 c = mix(vec3(0.005, 0.01, 0.035), vec3(0.04, 0.08, 0.25), smoothstep(-0.6, 0.9, r.y));
  float janela = smoothstep(0.5, 0.54, r.y) * smoothstep(0.62, 0.58, r.y) * smoothstep(0.7, 0.35, abs(r.x + 0.25)) * smoothstep(-0.3, 0.2, r.z);
  float janela2 = smoothstep(0.72, 0.75, r.y) * smoothstep(0.8, 0.77, r.y) * smoothstep(0.3, 0.12, abs(r.x - 0.3));
  float contorno = smoothstep(0.55, 0.85, length(r.xy)) * smoothstep(0.2, -0.3, r.z);
  return c + vec3(0.9, 0.95, 1.0) * (janela * 2.6 + janela2 * 1.6) + vec3(0.35, 0.55, 1.0) * contorno * 1.2;
}

vec4 amostra(vec2 fc, out float borda) {
  borda = 0.0;
  vec2 o = (fc - centro) / escala;
  vec3 ro = vec3(0.0, 0.0, 5.0), rd = normalize(vec3(o, 0.0) - ro);
  float tt = 2.4, dmin = 1e3, px = 1.5 / escala;
  bool bateu = false;
  for (int i = 0; i < 80 * um; i++) {
    float d = mapa(ro + rd * tt);
    dmin = min(dmin, d);
    if (d < 0.0012) { bateu = true; break; }
    tt += d * 0.8;
    if (tt > 7.8) break;
  }
  float cobre = bateu ? 1.0 : 1.0 - smoothstep(0.0, px * 0.5, dmin);
  if (cobre <= 0.0) { borda = 1.0 - step(px * 2.0, dmin); return vec4(0.0); }
  for (int i = 0; i < 2 * um; i++) tt += mapa(ro + rd * tt);
  vec3 p = ro + rd * tt, n = normal(p);
  float cosv = max(dot(-rd, n), 0.0);
  borda = 1.0 - cobre;

  // a lente: entra dobrando, atravessa por dentro e sai dobrando; o fundo aparece menor e de cabeça para baixo
  vec3 rr = refract(rd, n, 1.0 / 1.333);
  vec3 q = p - n * 0.004;
  for (int i = 0; i < 44 * um; i++) {
    float d = -mapa(q);
    if (d < 0.0015) break;
    q += rr * max(d * 0.85, 0.008);
  }
  for (int i = 0; i < 3 * um; i++) q -= rr * mapa(q);
  vec3 n2 = -normal(q);
  vec3 c = vec3(0.0);
  float preso = 0.0;
  const float FUNDO_Z = -10.0;
  for (int k = 0; k < 3 * um; k++) {
    float ior = k == 0 ? 1.326 : k == 1 ? 1.333 : 1.342;
    vec3 sai = refract(rr, n2, ior);
    if (dot(sai, sai) < 0.01) { sai = reflect(rr, n2); preso += 1.0 / 3.0; }
    float s = (FUNDO_Z - q.z) / min(sai.z, -0.05);
    vec3 b = q + sai * s;
    vec2 pixel = centro + b.xy * (ro.z / (ro.z - FUNDO_Z)) * escala;
    c[k] = texture(cena, pixel / res)[k];
  }
  c = mix(c, c * 0.5 + estudio(reflect(rd, n)) * 0.2, preso);
  // miolo escuro, como na referência, mas transparente: água mostra o fundo, vidro fumê não
  c *= vec3(0.72, 0.82, 0.95);

  vec3 luzDir = normalize(vec3(-0.45, 0.8, 0.4));
  // a luz que entra por cima sai concentrada embaixo: o crescente claro de toda gota
  float crescente = pow(max(dot(n, normalize(vec3(0.35, -0.85, 0.4))), 0.0), 2.5) * smoothstep(0.05, 0.5, cosv);
  c += vec3(0.45, 0.65, 1.0) * crescente * 0.4;
  float fres = 0.02 + 0.98 * pow(1.0 - cosv, 5.0);
  vec3 r = reflect(rd, n);
  c = mix(c, estudio(r), fres);
  // a beira: um fio fino, branco azulado
  c += vec3(0.3, 0.55, 1.0) * smoothstep(0.28, 0.03, cosv) * 1.2;
  float janela = smoothstep(0.985, 0.994, dot(r, luzDir)) * smoothstep(0.35, 0.1, abs(r.x - luzDir.x * 1.1 + r.z * 0.1));
  c += vec3(1.0) * (janela * 1.8 + pow(max(dot(n, normalize(luzDir - rd)), 0.0), 2500.0) * 2.5);
  c += vec3(0.6, 0.78, 1.0) * pow(max(dot(n, normalize(normalize(vec3(0.7, -0.2, 0.6)) - rd)), 0.0), 120.0) * 0.4;
  return vec4(c * cobre, cobre);
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  vec3 fundo = texture(cena, fc / res).rgb;
  vec2 o = (fc - centro) / escala;
  if (dot(o, o) > alcance * alcance) { cor = vec4(fundo, 1.0); return; }
  escolhePerto(o);
  float rc = 1.75 * max(corpo.x, corpo.y);
  if (nPerto == 0 && dot(o, o) > rc * rc) { cor = vec4(fundo, 1.0); return; }
  vec4 a = vec4(0.0), soma = vec4(0.0);
  for (int i = 0; i < 5 * um; i++) {
    vec2 d = i == 0 ? vec2(0.0) : i == 1 ? vec2(-0.375, 0.125) : i == 2 ? vec2(0.125, 0.375) : i == 3 ? vec2(0.375, -0.125) : vec2(-0.125, -0.375);
    float borda;
    vec4 s = amostra(fc + d, borda);
    if (i == 0) { a = s; if (borda <= 0.0) break; }
    else soma += s;
    if (i == 4) a = soma * 0.25;
  }
  if (a.a > 0.0) a.rgb /= a.a;
  cor = vec4(mix(fundo, a.rgb, a.a), 1.0);
}`;
