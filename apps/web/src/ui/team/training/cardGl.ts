// 집중 훈련 카드 한 장만 그리는 셰이더(WebGL2). 받침 · 배경 · 망치는 미리 그린 그림이라 여기 없다. 카드 밖 픽셀은 그림자(검정 + 투명도)로 낸다.
// 좌표: 카드 가로 1, 세로 1.36, 놓인 면 y = 0. 카메라와 등은 미리 그린 그림과 같아야 한다.
import { SHAPE, makeCardMaps, specOf, texRng, type CardLook } from './cardTex';

const DIST = 6.5;
/** 카드 가로가 화면에서 차지하는 길이(배율 1). */
const CARD = 212;
const SP = Math.sin(Math.PI / 3);
const CP = 0.5;
const FOC = CARD * DIST;
const LAMP = [-2.1, 4.3, -1.5];

export type Vec3 = [number, number, number];
/** 세계 좌표 → 카드 가운데를 0으로 둔 화면 좌표와 배율. */
export const project = (x: number, y: number, z: number): Vec3 => {
  const k = FOC / (DIST - (y * SP + z * CP));
  return [x * k, -(y * CP - z * SP) * k, k / CARD];
};

const SHAPE_GLSL = SHAPE.map(
  ([x, y]) => `vec2(${(x - 0.5).toFixed(4)},${((y - 0.5) * 1.36).toFixed(4)})`,
).join(',');
const VS = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0,1);}`;
const FS = `#version 300 es
precision highp float;out vec4 o;
uniform vec2 uRes;uniform vec4 uView;uniform sampler2D a0,h0,m0,a1,h1,m1,nz;uniform float uMix,uHeat,uLampI,uPx;uniform vec4 uG0,uG1,uCard,uWarp,uHam;uniform vec3 uT;uniform vec2 uHit;uniform vec4 uD[4],uE[4];
const vec3 LP=vec3(${LAMP.join(',')});
const vec2 S[12]=vec2[12](${SHAPE_GLSL});
float poly(vec2 p){float d=dot(p-S[0],p-S[0]),s=1.;for(int i=0,j=11;i<12;j=i,i++){vec2 e=S[j]-S[i],w=p-S[i],b=w-e*clamp(dot(w,e)/dot(e,e),0.,1.);d=min(d,dot(b,b));bvec3 c=bvec3(p.y>=S[i].y,p.y<S[j].y,e.x*w.y>e.y*w.x);if(all(c)||all(not(c)))s=-s;}return s*sqrt(d);}
vec4 N(vec2 p){return texture(nz,p);}
float fb(vec2 p){vec4 a=N(p*.031),b=N(p*.083+.37);return a.r*.6+b.g*.4;}
vec2 toC(vec2 p){p-=uCard.xz;float c=cos(uCard.w),s=sin(uCard.w);return vec2(c*p.x+s*p.y,-s*p.x+c*p.y);}
vec3 toW(vec3 n){float c=cos(uCard.w),s=sin(uCard.w);return vec3(c*n.x-s*n.z,n.y,s*n.x+c*n.z);}
float warp(vec2 q){float u=max(0.,dot(q,uWarp.yz)-uWarp.w);return uWarp.x*u*u;}
float grain(vec4 g,vec2 q){float c=cos(g.w),s=sin(g.w);vec2 r=vec2(c*q.x+s*q.y,-s*q.x+c*q.y)*g.xy*.11;return ((N(r).r-.5)+(N(r*2.3+.4).g-.5)*.6)*g.z;}
float H0(vec2 u,vec2 q){return texture(h0,u).r*6.8+grain(uG0,q);}float H1(vec2 u,vec2 q){return texture(h1,u).r*6.8+grain(uG1,q);}
vec3 bb(float T){T=max(T,0.);return vec3(smoothstep(.05,.7,T)*1.25,pow(smoothstep(.22,1.15,T),1.7)*.85,pow(smoothstep(.7,1.6,T),2.)*.6)*(T*T*2.2+T*.25);}
float spec(vec3 r,vec3 l,float ro){float b=.015+ro*ro*1.15,a=acos(clamp(dot(r,l),-1.,1.));return smoothstep(.17+b,max(0.,.17-b),a)*.0289/((.17+b*.7)*(.17+b*.7));}
vec3 room(vec3 r){return mix(vec3(.010,.011,.011),vec3(.05,.052,.052),smoothstep(-.3,1.,r.y))*(.35+2.6*pow(smoothstep(-.75,.75,dot(r,normalize(vec3(-.55,.35,-.6)))),3.));}
float dent(vec2 q){float h=0.;for(int i=0;i<4;i++){if(uD[i].z<=0.)continue;vec2 d=q-uD[i].xy;float c=cos(uD[i].w),s=sin(uD[i].w);d=vec2(c*d.x+s*d.y,-s*d.x+c*d.y);vec2 a=abs(d)-.052;float e=length(max(a,0.))+min(max(a.x,a.y),0.)-.022;e+=(fb(d*60.+float(i)*9.)-.5)*.014;h-=uD[i].z*(smoothstep(.018,-.03,e)-.42*exp(-pow((e-.024)/.017,2.)))*(1.+d.x*3.);}return h;}
float hamS(vec3 p,vec3 L){float s=0.;for(int i=0;i<3;i++){float y=uHam.z+float(i)*.17;vec2 d=p.xz+L.xz/L.y*(y-p.y)-uHam.xy;float c=cos(.62),k=sin(.62);d=vec2(c*d.x+k*d.y,-k*d.x+c*d.y);float so=.014+max(0.,y-p.y)*.16;vec2 a=abs(d)-.13;float e=length(max(a,0.))+min(max(a.x,a.y),0.);s=max(s,smoothstep(so,-so,e));vec2 g=vec2(max(d.x-.1,0.),d.y);if(i==1)s=max(s,smoothstep(.045+so,.045-so*.6,abs(d.y))*step(0.,d.x)*.85);}return s*uHam.w;}
void main(){vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uRes*uView.zw+uView.xy;vec2 u=px/${FOC.toFixed(1)};
 vec3 f=vec3(0,${-SP},${-CP}),up=vec3(0,${CP},${-SP}),ro=-f*${DIST.toFixed(1)},rd=normalize(f+vec3(1,0,0)*u.x-up*u.y);
 float th=uT.x,y=th+uCard.y;vec3 p=ro+rd*((y-ro.y)/rd.y);vec2 q=toC(p.xz);for(int i=0;i<2;i++){float w=warp(q);if(uWarp.x<=0.)break;p=ro+rd*((y+w-ro.y)/rd.y);q=toC(p.xz);}
 float d=poly(q),cov=clamp(.5-d/uPx,0.,1.);vec4 under=vec4(0);float gw=0.;
 if(cov<1.){bool side=false;for(int i=1;i<8;i++){float yy=y-th*float(i)/7.;vec3 s=ro+rd*((yy-ro.y)/rd.y);vec2 c=toC(s.xz);float w=warp(c);if(w>0.){s=ro+rd*((yy+w-ro.y)/rd.y);c=toC(s.xz);}float e=poly(c);if(e<0.){vec2 k=vec2(.004,0);vec3 n=toW(normalize(vec3(poly(c+k.xy)-e,.12,poly(c+k.yx)-e)));vec3 L=normalize(LP-s),v=uT.z*vec3(.36,.355,.34)+(1.-uT.z)*vec3(.42,.37,.28);float seam=.72+.28*N(vec2(c.x*2.+c.y*2.,yy*9.)).r;vec3 r=reflect(rd,n);vec3 k3=v*seam*(vec3(1.,.86,.68)*uLampI*(max(dot(n,L),0.)*.9+uT.z*spec(r,L,.45)*3.)+room(n)*1.6*mix(.15,1.,uLampI))+bb(uHeat*.72);k3*=mix(.55,1.,1.-float(i)/9.);k3*=1.15;k3=k3*(2.51*k3+.03)/(k3*(2.43*k3+.59)+.14);under=vec4(pow(clamp(k3,0.,1.),vec3(.4545)),1.);side=true;break;}}
  if(!side){vec3 g=ro+rd*(-ro.y/rd.y),L=normalize(LP-g);float so=.018+uCard.y*.3,s=smoothstep(so,-so,poly(toC(g.xz+L.xz/L.y*(th*.8+uCard.y))))*.78;s=max(s,hamS(g,L)*.75);s*=uLampI;float e=poly(toC(g.xz));s=max(s,smoothstep(.07,0.,e)*.5*(1.-uHeat)/(1.+uCard.y*12.));vec2 ed=min(px-uView.xy,uView.xy+uView.zw-px);under=vec4(0,0,0,clamp(s,0.,.9)*smoothstep(0.,22.,min(ed.x,ed.y)));vec2 gq=toC(g.xz);for(int i=0;i<4;i++){vec2 k=gq-uD[i].xy;gw+=uE[i].x*.006/(dot(k,k)+.035);}gw*=smoothstep(0.,40.,min(ed.x,ed.y));}}
 vec3 c=vec3(0);
 if(cov>0.){vec2 v=q/vec2(1.,1.36)+.5,tx=vec2(1./512.,1./696.);float m=uMix>5.?1.:smoothstep(uMix+.05,uMix-.05,length(q-uHit)+(fb(q*9.)-.5)*.2);vec4 A,M;vec2 g;float hc;
  if(m<1.){A=texture(a0,v);M=texture(m0,v);hc=H0(v,q);g=vec2(hc-H0(v+vec2(tx.x,0),q+vec2(tx.x,0)),hc-H0(v+vec2(0,tx.y),q+vec2(0,tx.x)))*1.3;}
  if(m>0.){vec4 A1=texture(a1,v),M1=texture(m1,v);float h=H1(v,q);vec2 g1=vec2(h-H1(v+vec2(tx.x,0),q+vec2(tx.x,0)),h-H1(v+vec2(0,tx.y),q+vec2(0,tx.x)))*1.3;if(m>=1.){A=A1;M=M1;g=g1;hc=h;}else{A=mix(A,A1,m);M=mix(M,M1,m);g=mix(g,g1,m);hc=mix(hc,h,m);}}
  float bg=N(q*.7+.2).b;vec3 alb=pow(A.rgb,vec3(2.2))*(1.+(bg-.5)*.34);float me=M.g,pl=M.b,rg=clamp(M.r*(1.+(bg-.5)*.5),.05,1.);
  float dn=dent(q);if(dn!=0.){vec2 e=vec2(.004,0);g-=vec2(dent(q+e.xy)-dn,dent(q+e.yx)-dn)/e.x;}if(uWarp.x>0.){vec2 e=vec2(.004,0);float w=warp(q);g-=vec2(warp(q+e.xy)-w,warp(q+e.yx)-w)/e.x;}
  if(d>-uT.y){vec2 k=vec2(.004,0);vec2 b=vec2(poly(q+k.xy)-d,poly(q+k.yx)-d)/k.x;g+=b*.8*smoothstep(-uT.y,-uT.y*.6,d);}
  vec3 n=toW(normalize(vec3(g.x,1.,g.y)));float cav=clamp(1.+dn*9.,.4,1.15)*clamp(.62+(hc-3.4)*.12+.38,.62,1.12);
  float T=0.,so=0.;for(int i=0;i<4;i++){if(uE[i].x+uE[i].z<=0.)continue;vec2 k=q-uD[i].xy;float r=length(k)+(fb(q*13.+float(i)*4.)-.5)*.08;T+=uE[i].x*(smoothstep(uE[i].y+.04,uE[i].y-.05,r)*.85+.15*exp(-pow(r/uE[i].y,2.)));so+=uE[i].z*smoothstep(.2,.03,r+(fb(q*26.)-.5)*.1);}
  T+=max(uHeat*(.9+.24*(bg-.5)-.5*smoothstep(-.15,.01,d)),0.)*(1.-pl);T*=1.-smoothstep(.5,.72,fb(q*vec2(34.,19.)))*mix(.4,.14,smoothstep(0.,.4,uHeat));
  so=clamp(so,0.,1.);float ink=dot(alb,vec3(.33));alb*=mix(1.,.32,so);rg=mix(rg,.95,so);vec3 em=bb(T)*mix(1.,mix(.07,1.,smoothstep(.0,.16,max(ink,me*.3))),smoothstep(0.,.25,uHeat+T*.3))*clamp(cav,.6,1.1)*(1.-pl*.85);
  alb*=1.-clamp(T*1.1,0.,.8)*(1.-pl);vec3 L=LP-p;float ld=length(L);L/=ld;float at=26./(ld*ld)*smoothstep(.62,.9,dot(L,normalize(LP-vec3(0.,0.,.1)))),nl=max(dot(n,L),0.),sh=1.-hamS(p,L)*.92;vec3 r=reflect(rd,n);float fz=pow(1.-max(dot(n,-rd),0.),5.);vec3 F0=mix(vec3(.04),alb,me),F=F0+(1.-F0)*fz*(1.-rg),lc=vec3(1.,.86,.68)*uLampI*at;float am=mix(.12,1.,uLampI);
  c=alb*(1.-me*.9)*(lc*nl*sh+room(n)*am*cav*1.4)+F*(lc*spec(r,L,rg)*sh*5.5+room(r)*am*cav*2.)+em;
  float bd=dot(q,vec2(.8,.6))+.12-uCard.y*1.4+(N(q*vec2(1.7,.5)).b-.5)*.12;c+=F*me*lc*sh*(.62*exp(-pow(bd/(.13+rg*.22),2.))+.2*exp(-pow((bd-.42)/.07,2.)))*(1.+g.x*.5)*(1.1-rg);
  c+=alb*pl*uHeat*vec3(1.25,.86,.58)*.95; /* 달아오른 쇠가 얼굴을 비춘다: 집중 상태에서도 알아본다 */
  c*=1.15;c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(.4545));}
 o=vec4(c*cov+(under.rgb*under.a+vec3(1.,.36,.09)*min(gw,.5))*(1.-cov),cov+under.a*(1.-cov));}`;

export type CardUniforms = {
  from: number;
  to: number;
  mixK: number;
  view: readonly number[];
  uMix: number;
  uHeat: number;
  uLampI: number;
  hit: readonly number[];
  uCard: readonly number[];
  uWarp: readonly number[];
  uHam: readonly number[];
  uD: Float32Array;
  uE: Float32Array;
};
export type CardGl = {
  has: (lv: number) => boolean;
  /** 그 단계의 지도를 만들어 올린다(이미 있으면 그대로). */
  prep: (lv: number, look: CardLook | null) => void;
  clear: () => void;
  draw: (u: CardUniforms) => void;
  destroy: () => void;
};
/** 들고 있는 단계 수(한 단계 약 5.7MB). */
const KEEP = 6;

/** WebGL2나 셰이더를 못 쓰면 null(부르는 쪽이 정지 그림으로 바꾼다). */
export function createCardGl(canvas: HTMLCanvasElement): CardGl | null {
  const g = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    powerPreference: 'low-power',
  });
  if (!g) return null;
  const shader = (type: number, src: string) => {
    const x = g.createShader(type)!;
    g.shaderSource(x, src);
    g.compileShader(x);
    return x;
  };
  const program = g.createProgram();
  g.attachShader(program, shader(g.VERTEX_SHADER, VS));
  g.attachShader(program, shader(g.FRAGMENT_SHADER, FS));
  g.linkProgram(program);
  if (!g.getProgramParameter(program, g.LINK_STATUS)) return null;
  g.useProgram(program);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const at = g.getAttribLocation(program, 'p');
  g.enableVertexAttribArray(at);
  g.vertexAttribPointer(at, 2, g.FLOAT, false, 0, 0);

  const locs = new Map<string, WebGLUniformLocation | null>();
  const loc = (n: string) => {
    if (!locs.has(n)) locs.set(n, g.getUniformLocation(program, n));
    return locs.get(n)!;
  };
  ['a0', 'h0', 'm0', 'a1', 'h1', 'm1', 'nz'].forEach((n, i) => g.uniform1i(loc(n), i));

  const texture = (src: TexImageSource, repeat = false) => {
    const t = g.createTexture();
    g.activeTexture(g.TEXTURE7);
    g.bindTexture(g.TEXTURE_2D, t);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
    g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    const wrap = repeat ? g.REPEAT : g.CLAMP_TO_EDGE;
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, wrap);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, wrap);
    return t;
  };
  const bind = (i: number, t: WebGLTexture) => {
    g.activeTexture(g.TEXTURE0 + i);
    g.bindTexture(g.TEXTURE_2D, t);
  };
  bind(6, texture(noiseImage(), true));

  const sets = new Map<number, WebGLTexture[]>();
  let using = new Set<number>();
  const drop = (lv: number) => {
    sets.get(lv)?.forEach((t) => g.deleteTexture(t));
    sets.delete(lv);
  };
  const clear = () => {
    for (const lv of [...sets.keys()]) drop(lv);
  };
  return {
    has: (lv) => sets.has(lv),
    prep(lv, look) {
      if (sets.has(lv)) return;
      sets.set(
        lv,
        makeCardMaps(lv, look).map((c) => texture(c)),
      );
      for (const k of [...sets.keys()]) {
        if (sets.size <= KEEP) break;
        if (k !== lv && !using.has(k)) drop(k);
      }
    },
    clear,
    draw(u) {
      const a = sets.get(u.from);
      const b = sets.get(u.to);
      if (!a || !b) return;
      using = new Set([u.from, u.to]);
      g.viewport(0, 0, canvas.width, canvas.height);
      a.forEach((t, i) => bind(i, t));
      b.forEach((t, i) => bind(3 + i, t));
      const A = specOf(u.from);
      const B = specOf(u.to);
      const mx = (x: number, y: number) => x + (y - x) * u.mixK;
      g.uniform2f(loc('uRes'), canvas.width, canvas.height);
      g.uniform4fv(loc('uView'), u.view);
      g.uniform1f(loc('uPx'), u.view[2]! / canvas.width / CARD);
      for (const n of ['uMix', 'uHeat', 'uLampI'] as const) g.uniform1f(loc(n), u[n]);
      g.uniform4fv(loc('uG0'), A.g);
      g.uniform4fv(loc('uG1'), B.g);
      g.uniform3f(
        loc('uT'),
        mx(A.th, B.th),
        Math.max(0.0005, mx(A.bev, B.bev)),
        mx(A.metal, B.metal),
      );
      g.uniform2fv(loc('uHit'), u.hit);
      for (const n of ['uCard', 'uWarp', 'uHam', 'uD', 'uE'] as const) g.uniform4fv(loc(n), u[n]);
      g.drawArrays(g.TRIANGLES, 0, 3);
    },
    destroy() {
      clear();
      g.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

/** 결 · 얼룩에 쓰는 이어 붙는 잡음 한 장(굵기가 다른 셋을 색 칸에 담는다). */
function noiseImage(): ImageData {
  const n = 256;
  const img = new ImageData(n, n);
  const r = texRng(5);
  const seeds = Array.from({ length: 3 }, () => Float32Array.from({ length: n * n }, r));
  [1, 2, 9].forEach((rad, c) => {
    let o = seeds[c]!;
    for (let pass = 0; pass < 2; pass++) {
      const q = new Float32Array(n * n);
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          let sum = 0;
          for (let j = -rad; j <= rad; j++)
            sum += pass ? o[((y + j + n) % n) * n + x]! : o[y * n + ((x + j + n) % n)]!;
          q[y * n + x] = sum / (rad * 2 + 1);
        }
      o = q;
    }
    let lo = 1;
    let hi = 0;
    for (const x of o) {
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    for (let i = 0; i < o.length; i++) {
      img.data[i * 4 + c] = ((o[i]! - lo) / (hi - lo)) * 255;
      img.data[i * 4 + 3] = 255;
    }
  });
  return img;
}
