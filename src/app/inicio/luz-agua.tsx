"use client";

import { useEffect, useRef } from "react";
import { CICLO, MAX_ORBITA, ORBITA, criaOrbita } from "./orbita";

// A superfície da água vista de baixo. Mesmo método da abertura da Raycast (uma cena de luz simples desenhada
// em baixa resolução e depois vista através de um material físico), com o material trocado por água.
// Passo 1, a 1/2 da tela: uma forma só, a janela clara da superfície no alto à direita (o círculo de luz que
// quem mergulha vê acima de si), com raios largos descendo em leque até o produto e um fio de luz na borda dele.
// Passo 2, tela cheia: perto da superfície a onda desvia a luz (com um leve prisma nas bordas) e desenha
// cáusticas finas; mais para baixo a água fica parada e lisa. Granulado só nos tons médios e um pontilhado
// invisível contra faixas no degradê. Um azul só.
// Passo 3, por cima: a gota d'água à direita, que explode em órbita e vira galão e botijão (orbita.ts).
// WebGL2 puro, sem biblioteca: são três shaders de tela cheia, que é tudo o que este efeito precisa.

const VERT = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

const LUZ = `#version 300 es
precision highp float;
in vec2 uv; out vec4 cor;
uniform vec2 res; uniform float t; uniform vec2 alvo; uniform vec2 lados; uniform vec2 gota; uniform float foco;
float h1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
// a cor muda de matiz com a intensidade, como na água de verdade: índigo no fundo, azul real no meio,
// ciano claro perto da luz e branco só no núcleo. Uma rampa de um matiz só fica chapada.
vec3 rampa(float x) {
  vec3 c = mix(vec3(0.004, 0.006, 0.03), vec3(0.03, 0.08, 0.42), smoothstep(0.0, 0.3, x));
  c = mix(c, vec3(0.06, 0.3, 0.95), smoothstep(0.25, 0.6, x));
  c = mix(c, vec3(0.42, 0.78, 1.0), smoothstep(0.55, 0.85, x));
  return mix(c, vec3(0.94, 0.98, 1.0), smoothstep(0.85, 1.2, x));
}
void main() {
  float asp = res.x / res.y;
  // a janela fica acima da borda da tela, à direita: entra só a metade de baixo dela
  // em tela estreita (celular) a janela vai para o canto e fica menor, para não ficar atrás do logo e do título
  float estreito = smoothstep(1.0, 0.5, asp);
  vec2 c = vec2(mix(0.74, 1.02, estreito) + 0.008 * sin(t * 0.07), mix(1.06, 1.1, estreito));
  vec2 q = (uv - c) * vec2(asp, 1.0);
  float r = length(q * vec2(0.85, 2.1));
  // contida: o brilho mais forte da cena é da gota, não da faixa atrás do cabeçalho
  float janela = (exp(-r * r * 5.5) * 0.95 + exp(-r * r * 26.0) * 0.5) * mix(0.68, 0.75, estreito);
  // raios: o ângulo a partir da janela decide a faixa; dois ruídos lentos fazem as faixas abrirem e fecharem
  float ang = atan(q.x, -q.y);
  float d = length(q);
  float faixas = n1(ang * 7.0 + t * 0.045) * 0.55 + n1(ang * 17.0 - t * 0.07 + 4.0) * 0.45;
  faixas = smoothstep(0.35, 0.85, faixas);
  // o leque desce na direção da gota, e não por trás do título
  vec2 qg = (gota - c) * vec2(asp, 1.0);
  float cone = smoothstep(0.9, 0.1, abs(ang - atan(qg.x, -qg.y)));
  float raios = faixas * cone * exp(-d * 1.2) * 0.7;
  // a água funda: um véu azul que desce do alto e some antes do meio da tela
  float veu = exp(-(1.0 - uv.y) * 2.6) * 0.1;
  // a borda acesa do produto fica no CSS dele, que sabe onde ele começa e termina
  vec2 b = (uv - alvo) * vec2(asp, 1.0);
  // e a luz não atravessa o produto: abaixo da borda ela some, mas só na largura dele; fora, segue descendo
  float dentro = smoothstep(lados.x - 0.004, lados.x + 0.004, uv.x) * smoothstep(lados.y + 0.004, lados.y - 0.004, uv.x);
  float acima = mix(1.0, smoothstep(-0.015, 0.01, b.y), dentro);
  // a gota é uma lente: junta a luz que atravessa num ponto claro onde ela bate, na borda do produto
  vec2 pf = (uv - vec2(gota.x, alvo.y)) * vec2(asp, 1.0);
  float poca = (exp(-pf.x * pf.x * 55.0 - pf.y * pf.y * 900.0) * 0.4 + exp(-pf.x * pf.x * 420.0 - pf.y * pf.y * 5000.0) * 0.5) * foco * (1.0 - estreito)
    // o foco bate no produto: some antes do canto em vez de vazar para fora dele
    * smoothstep(lados.x, lados.x + 0.05, uv.x) * smoothstep(lados.y, lados.y - 0.05, uv.x);
  // no celular o título fica logo abaixo da gota: a luz se apaga antes dele, para o texto ficar no escuro
  float alto = mix(1.0, smoothstep(gota.y - 0.12, gota.y + 0.03, uv.y), estreito);
  float v = (janela + raios + veu + poca) * acima * alto;
  cor = vec4(rampa(clamp(v, 0.0, 1.0)) * v, 1.0);
}`;

const AGUA = `#version 300 es
precision highp float;
in vec2 uv; out vec4 cor;
uniform sampler2D luz; uniform vec2 res; uniform float t; uniform vec3 fundo; uniform float forca; uniform float escala; uniform float amplia;
float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
// ruído de gradiente suave, base da superfície da água
vec2 g2(vec2 p) { float a = hash(p) * 6.2831853; return vec2(cos(a), sin(a)); }
float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(g2(i), f), b = dot(g2(i + vec2(1, 0)), f - vec2(1, 0));
  float c = dot(g2(i + vec2(0, 1)), f - vec2(0, 1)), d = dot(g2(i + vec2(1, 1)), f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
// a superfície: ondas largas e lentas com um empurrão de uma camada na outra
float altura(vec2 p) {
  vec2 w = vec2(ruido(p * 0.6 + vec2(t * 0.04, -t * 0.03)), ruido(p * 0.6 + vec2(-t * 0.035, t * 0.045) + 7.3));
  p += w * 0.8;
  return ruido(p + vec2(t * 0.09, t * 0.05)) * 0.7 + ruido(p * 2.0 - vec2(t * 0.12, -t * 0.08) + 3.1) * 0.3;
}
void main() {
  // a cena pode ter menos pixels que a tela: as contas seguem nos pixels da tela, para o desenho não mudar
  vec2 px = gl_FragCoord.xy * amplia;
  // onde não chega luz (embaixo do título, atrás do Painel) a água é só o fundo: pula as ondas, que são o
  // grosso da conta. Perto daí a onda quase não desvia, então o resultado é o mesmo
  if (dot(texture(luz, uv).rgb, vec3(1.0)) < 0.003) { cor = vec4(fundo + (hash(px * 1.37) - hash(px * 0.71 + 5.0)) / 255.0, 1.0); return; }
  // vista de baixo, a superfície fica em perspectiva: as ondas achatam e encolhem perto dela
  float perto = smoothstep(0.5, 1.0, uv.y);
  vec2 p = vec2(px.x / 170.0, px.y / mix(170.0, 70.0, perto));
  float e = 0.06;
  // diferença para frente: três alturas em vez de quatro, e a diferença não se vê
  float h0 = altura(p);
  vec2 n = vec2(altura(p + vec2(e, 0)) - h0, altura(p + vec2(0, e)) - h0) / e;
  // cáusticas finas: as curvas onde um ruído torcido pela onda passa por zero, em duas camadas que se cruzam
  vec2 q2 = p * 1.2 + n * 0.3;
  float r1 = 1.0 - abs(ruido(q2 + vec2(t * 0.07, -t * 0.05)));
  float r2 = 1.0 - abs(ruido(q2 * 1.41 + vec2(-t * 0.06, t * 0.07) + 11.7));
  float caus = pow(r1, 18.0) * 0.6 + pow(r2, 18.0) * 0.5 + pow(r1 * r2, 10.0) * 0.5;
  // o desvio vale perto da superfície; embaixo a água está parada e a luz chega lisa
  vec2 off = n * forca * (0.04 + 0.96 * perto * perto) / res;
  vec3 c;
  c.r = texture(luz, uv + off * 0.95).r;
  c.g = texture(luz, uv + off).g;
  c.b = texture(luz, uv + off * 1.06).b;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= 1.0 + caus * 0.9 * perto * smoothstep(0.04, 0.5, lum);
  // partículas em suspensão: pontos minúsculos que sobem devagar e só aparecem dentro dos raios
  float cel = 46.0;
  vec2 pp = px / escala + vec2(t * 3.0, -t * 9.0);
  vec2 id = floor(pp / cel), f = fract(pp / cel);
  float sorte = hash(id + 3.7);
  vec2 onde = vec2(hash(id + 1.3), hash(id + 9.1)) * 0.8 + 0.1;
  onde += 0.08 * vec2(sin(t * 0.6 + sorte * 6.28), cos(t * 0.5 + sorte * 4.0));
  float ponto = smoothstep(1.4 / cel, 0.0, length(f - onde)) * step(0.72, sorte);
  ponto *= 0.6 + 0.4 * sin(t * (0.8 + sorte) + sorte * 20.0);
  c += vec3(0.75, 0.88, 1.0) * ponto * smoothstep(0.03, 0.35, lum) * 0.55;
  // exposição e curva de filme: os claros saturam suave em vez de virar uma mancha branca chapada
  c *= 1.15;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  c = fundo + c;
  c += (hash(px * 1.37) - hash(px * 0.71 + 5.0)) / 255.0;
  cor = vec4(c, 1.0);
}`;

// Monta sem perguntar se deu certo: a pergunta espera a montagem terminar, e a da gota levava segundos no
// celular com a página congelada. Quem confere é `confere`, depois que `montado` diz que acabou.
function programa(gl: WebGL2RenderingContext, frag: string) {
  const sh = (tipo: number, src: string) => {
    const s = gl.createShader(tipo)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const p = gl.createProgram()!;
  const fs = sh(gl.FRAGMENT_SHADER, frag);
  gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(p, fs);
  gl.bindAttribLocation(p, 0, "p");
  gl.linkProgram(p);
  const confere = () => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(p) || "programa");
  };
  // o endereço de cada uniform é pedido uma vez só; perguntar a cada quadro custa uma ida ao driver
  const locais = new Map<string, WebGLUniformLocation | null>();
  const u = (n: string) => {
    if (!locais.has(n)) locais.set(n, gl.getUniformLocation(p, n));
    return locais.get(n)!;
  };
  return { p, u, confere };
}

// mola criticamente amortecida: segue o alvo sem passar dele e sem tranco
function mola(s: { v: number; vel: number }, alvo: number, tempo: number, dt: number) {
  const w = 2 / tempo, x = w * dt, k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const d = s.v - alvo, tmp = (s.vel + w * d) * dt;
  s.vel = (s.vel - w * tmp) * k;
  s.v = alvo + (d + tmp) * k;
}

/** Fundo da abertura. A luz nasce na borda de cima do elemento marcado com data-luz-ancora, na mesma seção. */
export function LuzAgua({ className = "", gravar = false }: { className?: string; gravar?: boolean }) {
  const caixa = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = caixa.current, cv = tela.current;
    if (!el || !cv) return;
    const gl = cv.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
    if (!gl) return; // sem WebGL2 fica o degradê em CSS que já está por baixo

    let parar = () => {};
    try {
      const luz = programa(gl, LUZ), agua = programa(gl, AGUA), go = programa(gl, ORBITA);
      // com a extensão, o navegador monta em outra linha de execução e avisa quando terminou; sem ela, a
      // primeira pergunta espera, como antes
      const paralelo = gl.getExtension("KHR_parallel_shader_compile");
      let montado = false;
      const terminou = () => !paralelo || [luz, agua, go].every((x) => gl.getProgramParameter(x.p, paralelo.COMPLETION_STATUS_KHR));
      // a gota: o roteiro e o que vai para o shader a cada quadro (gotinhas, o rastro de cada uma e as sementes)
      const orb = criaOrbita();
      const posO = new Float32Array(MAX_ORBITA * 4), rab1 = new Float32Array(MAX_ORBITA * 4), rab2 = new Float32Array(MAX_ORBITA * 4), sem = new Float32Array(MAX_ORBITA * 4);
      let mudando = false;
      const vb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      // a luz em meia precisão quando dá (sem faixas no degradê), senão em 8 bits
      const hdr = !!gl.getExtension("EXT_color_buffer_float");
      const tex = gl.createTexture();
      const fb = gl.createFramebuffer();
      let lw = 0, lh = 0, cw = 0, ch = 0;
      // a cena (luz e água) desenhada numa textura, para a gota refratar
      const texCena = gl.createTexture();
      const fbCena = gl.createFramebuffer();
      const alocaCena = (w: number, h: number) => {
        cw = w;
        ch = h;
        gl.bindTexture(gl.TEXTURE_2D, texCena);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbCena);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texCena, 0);
      };
      const alocaLuz = (w: number, h: number) => {
        lw = Math.max(1, Math.round(w / 2));
        lh = Math.max(1, Math.round(h / 2));
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, lw, lh, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      };

      const fundo = getComputedStyle(el).backgroundColor.match(/\d+/g)?.slice(0, 3).map((x) => Number(x) / 255) ?? [0.04, 0.04, 0.04];
      const menos = matchMedia("(prefers-reduced-motion: reduce)");
      const foco = { v: 1, vel: 0 };
      // qualidade: 1 no começo; se o aparelho não aguenta, cai um degrau (menos pixels) e, no último, para
      // a animação e fica o quadro parado, que é a mesma cena
      let qualidade = 1, lentos = 0, medidos = 0, gasto = 0, parado = false;
      let w = 0, h = 0, alvoY = 0.4, ladoE = 0, ladoD = 1, naTela = false, quadro = 0, ultimo = 0, andou = 0, pronto = false, dpr = 1;
      // onde fica a gota (pixels da tela, de baixo para cima) e quantos pixels vale uma unidade dela
      const g = { cx: 0, cy: 0, esc: 1 };

      const desenha = (agora: number) => {
        quadro = 0;
        if (!montado) {
          if (!terminou()) {
            quadro = requestAnimationFrame(desenha);
            return;
          }
          try {
            [luz, agua, go].forEach((x) => x.confere());
          } catch (erro) {
            console.error("luz-agua:", erro); // fica o degradê em CSS
            return;
          }
          montado = true;
          ultimo = 0;
        }
        // a transformação em curso termina mesmo depois dos 200 s, para a cena não parar no meio
        const anima = naTela && !document.hidden && !menos.matches && !parado && (andou < 200 || mudando);
        const real = ultimo && anima ? (agora - ultimo) / 1000 : 0;
        const dt = Math.min(real, 0.1);
        // a cada 40 quadros, ou 1,5 s no aparelho muito lento: mais da metade acima de 45 ms (abaixo de ~22
        // quadros por segundo) é aparelho fraco; o celular em economia de bateria trava em 30 e não conta
        if (real > 0 && agora > 2000) {
          medidos++;
          gasto += real;
          if (real > 0.045) lentos++;
          if (medidos === 40 || gasto > 1.5) {
            if (lentos * 2 > medidos) {
              if (qualidade > 0.5) {
                qualidade -= 0.25;
                // desenha já neste quadro: trocar o tamanho apaga a tela, e esperar o próximo piscaria
                mede();
              } else parado = true;
            }
            medidos = lentos = gasto = 0;
          }
        }
        ultimo = agora;
        passa(dt);
        if (anima) pede();
      };
      // anda dt segundos e desenha; a gravação chama direto, com 1/60 s exato por quadro
      const passa = (dt: number) => {
        andou += dt;
        const t = 40 + andou;
        if (dt > 0) mudando = orb.passo(dt);
        const o = orb.empacota(posO, rab1, rab2, sem);
        // o foco some quando a gota estoura e volta quando a forma se refaz
        mola(foco, Math.max(o.sA, o.sB), 0.5, dt);

        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.viewport(0, 0, lw, lh);
        gl.useProgram(luz.p);
        gl.uniform2f(luz.u("res"), lw, lh);
        gl.uniform1f(luz.u("t"), t);
        gl.uniform2f(luz.u("alvo"), 0.5, alvoY);
        gl.uniform2f(luz.u("lados"), ladoE, ladoD);
        gl.uniform2f(luz.u("gota"), g.cx / w, g.cy / h);
        gl.uniform1f(luz.u("foco"), foco.v);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.bindFramebuffer(gl.FRAMEBUFFER, fbCena);
        gl.viewport(0, 0, cw, ch);
        gl.useProgram(agua.p);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(agua.u("luz"), 0);
        gl.uniform2f(agua.u("res"), w, h);
        gl.uniform1f(agua.u("t"), t);
        gl.uniform3f(agua.u("fundo"), fundo[0], fundo[1], fundo[2]);
        gl.uniform1f(agua.u("forca"), 22 * dpr);
        gl.uniform1f(agua.u("escala"), dpr);
        gl.uniform1f(agua.u("amplia"), w / cw);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, w, h);
        gl.useProgram(go.p);
        gl.bindTexture(gl.TEXTURE_2D, texCena);
        gl.uniform1i(go.u("cena"), 0);
        gl.uniform2f(go.u("res"), w, h);
        gl.uniform1f(go.u("t"), t);
        // flutuando: sobe e desce devagar, três vezes por volta do roteiro, para o vídeo emendar sem pulo
        gl.uniform2f(go.u("centro"), g.cx, g.cy + Math.sin((andou / CICLO) * Math.PI * 6) * g.esc * 0.04);
        gl.uniform1f(go.u("escala"), g.esc);
        gl.uniform4f(go.u("corpo"), o.sA, o.sB, o.item, 0);
        gl.uniform4fv(go.u("sementes"), sem);
        gl.uniform1i(go.u("brota"), o.brota);
        gl.uniform3f(go.u("onda"), o.onda, o.fase, o.agita);
        gl.uniform1i(go.u("nGotas"), o.n);
        gl.uniform4fv(go.u("gotas"), posO);
        gl.uniform4fv(go.u("gotasV"), rab1);
        gl.uniform4fv(go.u("gotasR"), rab2);
        gl.uniform1f(go.u("alcance"), o.alcance);
        gl.uniform1i(go.u("um"), 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        if (!pronto) {
          pronto = true;
          cv.dataset.pronto = "";
        }
      };
      const pede = () => {
        if (gravando) return;
        if (!quadro) quadro = requestAnimationFrame(desenha);
      };
      // gravação do vídeo da abertura (só no desenvolvimento, com ?gravar no endereço): nada anda sozinho;
      // o script de gravação pede cada quadro e lê a imagem na hora
      const gravando = gravar;
      if (gravando) {
        (window as unknown as { luzAgua: unknown }).luzAgua = {
          pronto: () => terminou() && ([luz, agua, go].forEach((x) => x.confere()), (montado = true)),
          quadro: (dt: number) => passa(dt),
          gota: () => ({ ...g, w, h, topo: (1 - alvoY) * el.clientHeight, ciclo: CICLO }),
        };
      }

      const mede = () => {
        // a água em 1 pixel por pixel da página ficava borrada no celular (tela 3x): ela volta à nitidez da
        // tela, e quem economiza é o pulo das ondas onde não há luz e o degrau de qualidade no aparelho lento
        const nitidez = Math.min(devicePixelRatio, 2 * qualidade);
        w = Math.max(1, Math.round(el.clientWidth * Math.max(nitidez, 1)));
        h = Math.max(1, Math.round(el.clientHeight * Math.max(nitidez, 1)));
        cv.width = w;
        cv.height = h;
        const cena = Math.min(devicePixelRatio, 2 * qualidade);
        alocaCena(Math.max(1, Math.round(el.clientWidth * cena)), Math.max(1, Math.round(el.clientHeight * cena)));
        alocaLuz(cw, ch);
        // lido aqui e não a cada quadro: ler o layout no meio da animação obriga a recalcular a página
        dpr = w / el.clientWidth;
        // offsetTop ignora o transform da entrada (o Painel sobe 16 px): mede onde ele vai assentar, sem a gota pular depois
        const ancora = el.parentElement?.querySelector<HTMLElement>("[data-luz-ancora]");
        const topoDe = (n: HTMLElement) => {
          let y = 0;
          for (let e: HTMLElement | null = n; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
          return y;
        };
        const topo = ancora ? topoDe(ancora) - topoDe(el) : 0.6 * el.clientHeight;
        alvoY = 1 - topo / el.clientHeight;
        // o transform da entrada só move na vertical: as laterais podem vir do retângulo
        const r = ancora?.getBoundingClientRect(), base = el.getBoundingClientRect();
        ladoE = r ? (r.left - base.left) / el.clientWidth : 0;
        ladoD = r ? (r.right - base.left) / el.clientWidth : 1;
        // a gota é a protagonista: grande, à direita, no meio da faixa entre o cabeçalho e o Painel;
        // no celular, no centro da faixa própria entre o cabeçalho e o título, longe do botão Entrar
        const estreito = el.clientWidth < 640;
        const titulo = el.parentElement?.querySelector<HTMLElement>("h1");
        const faixa = titulo ? topoDe(titulo) - topoDe(el) : 140;
        g.cx = (estreito ? 0.5 : 0.75) * w;
        g.cy = h - (estreito ? (56 + faixa) / 2 : (72 + topo) / 2) * dpr;
        g.esc = (estreito ? 30 : Math.min(140, Math.max(90, (topo - 80) / 3.6))) * dpr;
        ultimo = 0;
        pede();
      };
      const ro = new ResizeObserver(mede);
      ro.observe(el);
      const io = new IntersectionObserver(([en]) => {
        naTela = en.isIntersecting;
        ultimo = 0;
        pede();
      });
      io.observe(el);
      const volta = () => {
        ultimo = 0;
        pede();
      };
      document.addEventListener("visibilitychange", volta);
      menos.addEventListener("change", volta);
      cv.addEventListener("webglcontextlost", (e) => e.preventDefault());

      parar = () => {
        cancelAnimationFrame(quadro);
        ro.disconnect();
        io.disconnect();
        document.removeEventListener("visibilitychange", volta);
        menos.removeEventListener("change", volta);
      };
    } catch (erro) {
      console.error("luz-agua:", erro); // fica o degradê em CSS
    }
    return () => parar();
  }, [gravar]);

  return (
    <div ref={caixa} aria-hidden="true" className={`luz-agua ${className}`}>
      <canvas ref={tela} />
    </div>
  );
}
