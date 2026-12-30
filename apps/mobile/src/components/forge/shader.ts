// T-11-1001 카드 한 장만 그리는 셰이더(SkSL). 받침과 망치는 미리 그린 그림이라 여기 없다. 카드 밖 화소는 그림자(검정 + 투명도)로 낸다.
// SkSL은 GLSL ES 1.0 규칙이라 상수 배열을 못 쓴다. 방패는 좌우가 같으니 반으로 접어 변 여섯 개를 식으로 펼쳐 둔다(계산도 절반).
import { CAM, LAMP, MAP, SHAPE } from './spec';

const f = (n: number) => {
  const s = n.toFixed(5);
  return s.includes('.') ? s : `${s}.`;
};
const edges = (() => {
  const P = SHAPE.slice(3, 10).map(([x, y]) => [x - 0.5, (y - 0.5) * 1.36] as const);
  let s = '';
  for (let i = 0; i < P.length - 1; i++) {
    const [ax, ay] = P[i]!;
    const [bx, by] = P[i + 1]!;
    const ex = bx - ax;
    const ey = by - ay;
    s += `w=p-float2(${f(ax)},${f(ay)});b=w-float2(${f(ex)},${f(ey)})*clamp(dot(w,float2(${f(ex)},${f(ey)}))*${f(1 / (ex * ex + ey * ey))},0.,1.);d=min(d,dot(b,b));`;
    if (Math.abs(ey) > 1e-6) s += `if((p.y<${f(ay)})!=(p.y<${f(by)})&&w.x<w.y*${f(ex / ey)})s=-s;`;
  }
  return s;
})();

export const CARD_SKSL = `
uniform shader a0;uniform shader h0;uniform shader m0;uniform shader a1;uniform shader h1;uniform shader m1;uniform shader nz;
uniform float4 uView;uniform float uMix;uniform float uHeat;uniform float uLampI;uniform float uPx;
uniform float4 uG0;uniform float4 uG1;uniform float4 uCard;uniform float4 uWarp;uniform float4 uHam;uniform float3 uT;uniform float2 uHit;
uniform float4 uD[4];uniform float4 uE[4];
const float3 LP=float3(${LAMP.map(f).join(',')});
const float2 TS=float2(${f(MAP.w)},${f(MAP.h)});
float poly(float2 p){p.x=abs(p.x);float d=1e9;float s=1.;float2 w;float2 b;${edges}return s*sqrt(d);}
float4 N(float2 p){return float4(nz.eval(p*256.));}
float fb(float2 p){return N(p*.031).r*.6+N(p*.083+.37).g*.4;}
float2 toC(float2 p){p-=uCard.xz;float c=cos(uCard.w);float s=sin(uCard.w);return float2(c*p.x+s*p.y,-s*p.x+c*p.y);}
float3 toW(float3 n){float c=cos(uCard.w);float s=sin(uCard.w);return float3(c*n.x-s*n.z,n.y,s*n.x+c*n.z);}
float warpAt(float2 q){float u=max(0.,dot(q,uWarp.yz)-uWarp.w);return uWarp.x*u*u;}
float grain(float4 g,float2 q){float c=cos(g.w);float s=sin(g.w);float2 r=float2(c*q.x+s*q.y,-s*q.x+c*q.y)*g.xy*.11;return ((N(r).r-.5)+(N(r*2.3+.4).g-.5)*.6)*g.z;}
float H0(float2 u,float2 q){return h0.eval(u*TS).r*6.8+grain(uG0,q);}
float H1(float2 u,float2 q){return h1.eval(u*TS).r*6.8+grain(uG1,q);}
float3 bb(float T){T=max(T,0.);return float3(smoothstep(.05,.7,T)*1.25,pow(smoothstep(.22,1.15,T),1.7)*.85,pow(smoothstep(.7,1.6,T),2.)*.6)*(T*T*2.2+T*.25);}
float spec(float3 r,float3 l,float ro){float b=.015+ro*ro*1.15;float a=acos(clamp(dot(r,l),-1.,1.));return (1.-smoothstep(max(0.,.17-b),.17+b,a))*.0289/((.17+b*.7)*(.17+b*.7));}
float3 room(float3 r){return mix(float3(.010,.011,.011),float3(.05,.052,.052),smoothstep(-.3,1.,r.y))*(.35+2.6*pow(smoothstep(-.75,.75,dot(r,normalize(float3(-.55,.35,-.6)))),3.));}
float dent(float2 q){float h=0.;for(int i=0;i<4;i++){if(uD[i].z>0.){float2 d=q-uD[i].xy;float c=cos(uD[i].w);float s=sin(uD[i].w);d=float2(c*d.x+s*d.y,-s*d.x+c*d.y);float2 a=abs(d)-.052;float e=length(max(a,float2(0.)))+min(max(a.x,a.y),0.)-.022;e+=(fb(d*60.+float(i)*9.)-.5)*.014;h-=uD[i].z*((1.-smoothstep(-.03,.018,e))-.42*exp(-pow(abs(e-.024)/.017,2.)))*(1.+d.x*3.);}}return h;}
float hamS(float3 p,float3 L){float s=0.;for(int i=0;i<3;i++){float y=uHam.z+float(i)*.17;float2 d=p.xz+L.xz/L.y*(y-p.y)-uHam.xy;float c=cos(.62);float k=sin(.62);d=float2(c*d.x+k*d.y,-k*d.x+c*d.y);float so=.014+max(0.,y-p.y)*.16;float2 a=abs(d)-.13;float e=length(max(a,float2(0.)))+min(max(a.x,a.y),0.);s=max(s,1.-smoothstep(-so,so,e));if(i==1)s=max(s,(1.-smoothstep(.045-so*.6,.045+so,abs(d.y)))*step(0.,d.x)*.85);}return s*uHam.w;}
float3 tone(float3 c){c*=1.15;c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),float3(.4545));}
half4 main(float2 px){
 float2 u=px/${f(CAM.foc)};
 float3 fw=float3(0.,${f(-CAM.sp)},${f(-CAM.cp)});float3 up=float3(0.,${f(CAM.cp)},${f(-CAM.sp)});float3 ro=-fw*${f(CAM.dist)};float3 rd=normalize(fw+float3(1.,0.,0.)*u.x-up*u.y);
 float th=uT.x;float y=th+uCard.y;float3 p=ro+rd*((y-ro.y)/rd.y);float2 q=toC(p.xz);
 if(uWarp.x>0.){for(int i=0;i<2;i++){float w=warpAt(q);p=ro+rd*((y+w-ro.y)/rd.y);q=toC(p.xz);}}
 float d=poly(q);float cov=clamp(.5-d/uPx,0.,1.);float4 under=float4(0.);float gw=0.;
 if(cov<1.){
  bool side=false;
  /* 옆면은 카드 바로 아래쪽에만 보인다. 먼 화소는 훑지 않는다. */
  if(d<th*1.3+uWarp.x*.2+.02){for(int i=1;i<8;i++){float yy=y-th*float(i)/7.;float3 s=ro+rd*((yy-ro.y)/rd.y);float2 c=toC(s.xz);if(uWarp.x>0.){float w=warpAt(c);s=ro+rd*((yy+w-ro.y)/rd.y);c=toC(s.xz);}float e=poly(c);if(e<0.){
   float3 n=toW(normalize(float3(poly(c+float2(.004,0.))-e,.12,poly(c+float2(0.,.004))-e)));float3 L=normalize(LP-s);float3 v=uT.z*float3(.36,.355,.34)+(1.-uT.z)*float3(.42,.37,.28);float seam=.72+.28*N(float2(c.x*2.+c.y*2.,yy*9.)).r;float3 r=reflect(rd,n);
   float3 k3=v*seam*(float3(1.,.86,.68)*uLampI*(max(dot(n,L),0.)*.9+uT.z*spec(r,L,.45)*3.)+room(n)*1.6*mix(.15,1.,uLampI))+bb(uHeat*.72);k3*=mix(.55,1.,1.-float(i)/9.);under=float4(tone(k3),1.);side=true;break;}}}
  if(!side){float3 g=ro+rd*(-ro.y/rd.y);float3 L=normalize(LP-g);float so=.018+uCard.y*.3;float s=(1.-smoothstep(-so,so,poly(toC(g.xz+L.xz/L.y*(th*.8+uCard.y)))))*.78;if(uHam.w>0.)s=max(s,hamS(g,L)*.75);s*=uLampI;float2 gq=toC(g.xz);float e=poly(gq);s=max(s,(1.-smoothstep(0.,.07,e))*.5*(1.-uHeat)/(1.+uCard.y*12.));float2 ed=min(px-uView.xy,uView.xy+uView.zw-px);under=float4(0.,0.,0.,clamp(s,0.,.9)*smoothstep(0.,22.,min(ed.x,ed.y)));for(int i=0;i<4;i++){float2 k=gq-uD[i].xy;gw+=uE[i].x*.006/(dot(k,k)+.035);}gw*=smoothstep(0.,40.,min(ed.x,ed.y));}
 }
 float3 c=float3(0.);
 if(cov>0.){
  float2 v=q/float2(1.,1.36)+.5;float2 tx=float2(1./512.,1./696.);float m=uMix>5.?1.:1.-smoothstep(uMix-.05,uMix+.05,length(q-uHit)+(fb(q*9.)-.5)*.2);float4 A=float4(0.);float4 M=float4(0.);float2 g=float2(0.);float hc=0.;
  if(m<1.){A=float4(a0.eval(v*TS));M=float4(m0.eval(v*TS));hc=H0(v,q);g=float2(hc-H0(v+float2(tx.x,0.),q+float2(tx.x,0.)),hc-H0(v+float2(0.,tx.y),q+float2(0.,tx.x)))*1.3;}
  if(m>0.){float4 A1=float4(a1.eval(v*TS));float4 M1=float4(m1.eval(v*TS));float h=H1(v,q);float2 g1=float2(h-H1(v+float2(tx.x,0.),q+float2(tx.x,0.)),h-H1(v+float2(0.,tx.y),q+float2(0.,tx.x)))*1.3;A=mix(A,A1,m);M=mix(M,M1,m);g=mix(g,g1,m);hc=mix(hc,h,m);}
  float bg=N(q*.7+.2).b;float3 alb=pow(A.rgb,float3(2.2))*(1.+(bg-.5)*.34);float me=M.g;float pl=M.b;float rg=clamp(M.r*(1.+(bg-.5)*.5),.05,1.);
  float dn=dent(q);if(dn!=0.)g-=float2(dent(q+float2(.004,0.))-dn,dent(q+float2(0.,.004))-dn)/.004;
  if(uWarp.x>0.){float w=warpAt(q);g-=float2(warpAt(q+float2(.004,0.))-w,warpAt(q+float2(0.,.004))-w)/.004;}
  if(d>-uT.y){float2 b=float2(poly(q+float2(.004,0.))-d,poly(q+float2(0.,.004))-d)/.004;g+=b*.8*smoothstep(0.,1.,clamp((d+uT.y)/(uT.y*.4),0.,1.));}
  float3 n=toW(normalize(float3(g.x,1.,g.y)));float cav=clamp(1.+dn*9.,.4,1.15)*clamp(1.+(hc-3.4)*.12,.62,1.12);
  float T=0.;float so=0.;for(int i=0;i<4;i++){if(uE[i].x+uE[i].z>0.){float2 k=q-uD[i].xy;float r=length(k)+(fb(q*13.+float(i)*4.)-.5)*.08;T+=uE[i].x*((1.-smoothstep(uE[i].y-.05,uE[i].y+.04,r))*.85+.15*exp(-pow(r/uE[i].y,2.)));so+=uE[i].z*(1.-smoothstep(.03,.2,r+(fb(q*26.)-.5)*.1));}}
  T+=max(uHeat*(.9+.24*(bg-.5)-.5*smoothstep(-.15,.01,d)),0.)*(1.-pl);if(T>0.)T*=1.-smoothstep(.5,.72,fb(q*float2(34.,19.)))*mix(.4,.14,smoothstep(0.,.4,uHeat));
  so=clamp(so,0.,1.);float ink=dot(alb,float3(.33));alb*=mix(1.,.32,so);rg=mix(rg,.95,so);float3 em=bb(T)*mix(1.,mix(.07,1.,smoothstep(0.,.16,max(ink,me*.3))),smoothstep(0.,.25,uHeat+T*.3))*clamp(cav,.6,1.1)*(1.-pl*.85);
  alb*=1.-clamp(T*1.1,0.,.8)*(1.-pl);float3 L=LP-p;float ld=length(L);L/=ld;float at=26./(ld*ld)*smoothstep(.62,.9,dot(L,normalize(LP-float3(0.,0.,.1))));float nl=max(dot(n,L),0.);float sh=uHam.w>0.?1.-hamS(p,L)*.92:1.;float3 r=reflect(rd,n);float fz=pow(1.-max(dot(n,-rd),0.),5.);float3 F0=mix(float3(.04),alb,me);float3 F=F0+(1.-F0)*fz*(1.-rg);float3 lc=float3(1.,.86,.68)*uLampI*at;float am=mix(.12,1.,uLampI);
  c=alb*(1.-me*.9)*(lc*nl*sh+room(n)*am*cav*1.4)+F*(lc*spec(r,L,rg)*sh*5.5+room(r)*am*cav*2.)+em;
  float bd=dot(q,float2(.8,.6))+.12-uCard.y*1.4+(N(q*float2(1.7,.5)).b-.5)*.12;c+=F*me*lc*sh*(.62*exp(-pow(abs(bd)/(.13+rg*.22),2.))+.2*exp(-pow(abs(bd-.42)/.07,2.)))*(1.+g.x*.5)*(1.1-rg);
  /* 달아오른 쇠가 얼굴을 비춘다: 집중 상태에서도 알아본다 */
  c+=alb*pl*uHeat*float3(1.25,.86,.58)*.95;c=tone(c);
 }
 return half4(half3(c*cov+(under.rgb*under.a+float3(1.,.36,.09)*min(gw,.5))*(1.-cov)),half(cov+under.a*(1.-cov)));
}`;
