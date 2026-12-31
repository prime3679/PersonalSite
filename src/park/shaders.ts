// Every pass the park needs, in the order it runs.
//
// Ground space is metres with y down the page. Light comes from the top left of
// the screen, the same direction the trees and people were rendered with.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
`;

// Toward the sun: 128 degrees round, 36 up, as in scripts/park/tree.py. A
// crown can be mirrored across this line and still be lit the right way.
const SUN = `
const vec3 L=vec3(-.4981,-.6375,.5878);
const vec2 D=vec2(.6157,.7880);               // the way shadows fall
const float SINE=.5878, COT=1.3764;
vec2 mirrored(vec2 v, float yes){ return yes>.5 ? 2.*dot(D,v)*D-v : v; }
`;

const COMMON = `
float hash(uint n){ n=(n<<13U)^n; n=n*(n*n*15731U+789221U)+1376312589U; return float(n&0x7fffffffU)/2147483647.; }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
vec3 hex(int v){ return lin(vec3(float((v>>16)&255), float((v>>8)&255), float(v&255))/255.); }
`;

/** fills the target; vUv runs 0..1 from the top left */
export const FULL = `${HEAD}
out vec2 vUv;
void main(){ vec2 p=vec2(gl_VertexID&1, gl_VertexID>>1)*2.; vUv=vec2(p.x, 1.-p.y); gl_Position=vec4(p*2.-1.,0,1); }`;

/** same, but keeps the texture's own row order: for passes that write textures */
export const FILL = `${HEAD}
out vec2 vUv;
void main(){ vec2 p=vec2(gl_VertexID&1, gl_VertexID>>1)*2.; vUv=p; gl_Position=vec4(p*2.-1.,0,1); }`;

/** three grey sheets into one texture that can be mipmapped */
export const MERGE = `${HEAD}
in vec2 vUv; out vec4 o;
uniform sampler2D uLight, uLeaf, uAlpha;
void main(){ o=vec4(texture(uLight,vUv).r, texture(uLeaf,vUv).r, 0., texture(uAlpha,vUv).r); }`;

/** the same for a tree with nothing on it: light on the boughs, and where they are */
export const BOUGHS = `${HEAD}
in vec2 vUv; out vec4 o;
uniform sampler2D uLight, uAlpha;
void main(){ o=vec4(texture(uLight,vUv).r, texture(uAlpha,vUv).r, 0., 1.); }`;

/** tiling value noise at four scales, one per channel */
export const NOISE = `${HEAD}${COMMON}
in vec2 vUv; out vec4 o;
float v(ivec2 c, int n, uint s){ c=((c%n)+n)%n; return hash(uint(c.x+c.y*n)+s*7919U); }
float vn(vec2 p, int n, uint s){ p*=float(n); vec2 i=floor(p), f=p-i; f=f*f*f*(f*(f*6.-15.)+10.); ivec2 c=ivec2(i);
  return mix(mix(v(c,n,s),v(c+ivec2(1,0),n,s),f.x), mix(v(c+ivec2(0,1),n,s),v(c+ivec2(1,1),n,s),f.x), f.y); }
float fb(vec2 p, int n, uint s){ float a=0.,w=.5; for(int i=0;i<5;i++){ a+=w*vn(p,n,s+uint(i)); w*=.5; n*=2; } return a/.97; }
void main(){ o=vec4(fb(vUv,6,1U), fb(vUv+.31,11,20U), fb(vUv+.67,24,40U), v(ivec2(vUv*512.),512,77U)); }`;

/** one tuft of grass per instance, laid over a tile that repeats */
export const BLADE_VS = `${HEAD}${COMMON}
uniform vec2 uWrap; uniform sampler2D uNoise;
out vec4 vC; out vec2 vP;
void main(){
  uint i=uint(gl_InstanceID)*8U;
  vec2 at=vec2(hash(i),hash(i+1U));
  float clump=textureLod(uNoise, at*2., 0.).b, lean=textureLod(uNoise, at, 0.).g;
  float a=(hash(i+2U)-.5)*4.2 + lean*9.;
  float len=mix(.0022,.0056,hash(i+3U))*mix(.7,1.25,clump), wid=mix(.0010,.0020,hash(i+4U));
  vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1); vP=q;
  vec2 d=vec2(cos(a),sin(a)), n=vec2(-d.y,d.x);
  vec2 p=at+uWrap+d*(q.y-.5)*len+n*(q.x-.5)*wid*(1.-.55*q.y);
  // tufts leaning toward the light catch more of it
  float lit=.5-.5*dot(d, vec2(.6157,.7880));
  float h=hash(i+5U);
  vC=vec4(.30+.34*h+.26*lit*h+.20*(clump-.5), hash(i+6U)*.65+clump*.35, hash(i+7U), 1.);
  gl_Position=vec4(p*2.-1.,0,1);
}`;
export const BLADE_FS = `${HEAD}
in vec4 vC; in vec2 vP; out vec4 o;
void main(){ float t=.62+.5*vP.y; o=vec4(vC.r*t, vC.g, vC.b, 1.); }`;

/** fallen leaves: little lobed shapes, each with a colour and a week to fall in */
export const LITTER_VS = `${HEAD}${COMMON}
uniform vec2 uWrap; out vec2 vP; flat out vec3 vC;
void main(){
  uint i=uint(gl_InstanceID)*8U+900001U;
  vec2 at=vec2(hash(i),hash(i+1U)); float a=hash(i+2U)*6.2832, s=mix(.0034,.0056,hash(i+3U));
  vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1)*2.-1.; vP=q;
  q.x*=mix(.55,1.,hash(i+4U)); mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a));
  vC=vec3(mix(.55,1.,hash(i+5U)), hash(i+6U), hash(i+7U));
  gl_Position=vec4((at+uWrap+r*q*s)*2.-1.,0,1);
}`;
export const LITTER_FS = `${HEAD}
in vec2 vP; flat in vec3 vC; out vec4 o;
void main(){
  float a=atan(vP.y,vP.x), r=length(vP), rim=.60+.22*cos(a*3.+vC.y*6.)*step(.4,vC.y);
  float k=smoothstep(rim+.14,rim-.14,r); if(k<.01) discard;
  float fold=.86+.24*smoothstep(-.12,.12,vP.x*.8+vP.y*.3);
  o=vec4(vC.x*fold, vC.y, vC.z, 1.)*k;
}`;

/** where the sun does not reach: trees in red, everyone else in green */
export const SHADE_VS = `${HEAD}${SUN}
layout(location=0) in vec4 aBox;   // metres from the trunk
layout(location=1) in vec4 aUv;
layout(location=2) in vec4 aAt;    // trunk x, y, mirrored, species
uniform vec4 uStage;               // x, y, w, h in metres
uniform float uLeaves[5];
out vec2 vUv; flat out float vLeaves;
void main(){ vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1); vUv=aUv.xy+q*aUv.zw; vLeaves=uLeaves[int(aAt.w)];
  vec2 p=(aAt.xy+mirrored(aBox.xy+q*aBox.zw,aAt.z)-uStage.xy)/uStage.zw; gl_Position=vec4(p.x*2.-1., 1.-p.y*2., 0,1); }`;
export const SHADE_FS = `${HEAD}
in vec2 vUv; flat in float vLeaves; out vec4 o; uniform sampler2D uTex, uBare;
void main(){ o=vec4(mix(texture(uBare,vUv).r, texture(uTex,vUv).r, vLeaves)); }`;

/** where feet have come down lately: a sole or a paw each, for the snow to show */
export const PRINT_VS = `${HEAD}
layout(location=0) in vec4 aPrint; // x, y, heading, length
uniform vec4 uStage; uniform int uNext, uMost; out vec2 vP; flat out float vK;
void main(){ vec2 q=(vec2(gl_VertexID&1, gl_VertexID>>1)-.5)*1.3; vP=q*2.;
  // the oldest are blown over before they are forgotten
  vK=smoothstep(1.,.75,float((uNext-1-gl_InstanceID+uMost)%uMost)/float(uMost));
  q*=aPrint.w*vec2(1.,aPrint.w>.15?.42:.9); float c=cos(aPrint.z), s=sin(aPrint.z);
  vec2 p=(aPrint.xy+vec2(q.x*c-q.y*s, q.x*s+q.y*c)-uStage.xy)/uStage.zw; gl_Position=vec4(p.x*2.-1., 1.-p.y*2., 0,1); }`;
export const PRINT_FS = `${HEAD}
in vec2 vP; flat in float vK; out vec4 o;
void main(){ float r=length(vec2(vP.x, vP.y*(1.+.22*sin(vP.x*3.+.6)))); o=vec4(smoothstep(1.12,.72,r)*vK); }`;

const LIGHTS = `
uniform float uNight; uniform vec4 uLamps[24]; uniform int uLampCount;
vec3 sunlight(){ return mix(vec3(2.55,2.30,1.92), vec3(.52,.62,.78), uNight); }
vec3 skylight(){ return mix(vec3(.53,.60,.71), vec3(.050,.066,.096), uNight); }
// a lamp four metres up: inverse square, and flat light far from the post
vec3 lamplight(vec2 p, float reach){ vec3 s=vec3(0); if(uNight<.5) return s;
  for(int i=0;i<uLampCount;i++){ vec2 d=p-uLamps[i].xy; float r=dot(d,d)/reach; float f=1./((1.+r)*(1.+r)); s+=vec3(1.,.77,.50)*f*smoothstep(8.,1.,r); } return s*2.; }
// by moonlight the eye loses some of its colour
vec3 moonlit(vec3 c){ return mix(c, vec3(dot(c,vec3(.25,.62,.13))), .22*uNight); }
vec3 show(vec3 c){ c=max(c,vec3(0)); c=c*(1.+c*.12)/(1.+c*.42); return pow(c, vec3(1./2.2)); }
`;

export const GROUND_FS = `${HEAD}${COMMON}${SUN}${LIGHTS}
in vec2 vUv; out vec4 o;
uniform vec4 uStage, uLawn; uniform vec2 uGrid; uniform float uRadius, uWeek, uTime, uTile, uMix;
uniform vec4 uLook; // season.ts: how far through the year, snow, how much of the grass is growing, how wet it is
uniform sampler2D uShade, uGrass, uLitter, uNoise, uPath, uPrints; uniform sampler3D uWear, uWearB;
uniform vec2 uPaved; uniform float uReach; // half widths of the path that is laid and the one the grass is closing over
uniform vec4 uTrees[16]; uniform vec4 uTurn[16]; uniform int uTreeCount;
float box(vec2 p, vec2 h, float r){ vec2 q=abs(p)-h+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
// small stones lying in the dirt: x is how much stone, y its side to the sun, z which one
vec3 stones(vec2 p, float cell, float some){
  vec2 q=p/cell, i=floor(q), f=q-i; vec3 r=vec3(0);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 c=vec2(x,y); vec4 h=texelFetch(uNoise, ivec2(i+c)&255, 0);
    vec4 k=fract(h*vec4(37.3,61.7,23.1,47.9)); if(k.x>some) continue;
    vec2 d=f-c-.2-.6*k.yz; float a=k.w*3.1416; d=mat2(cos(a),-sin(a),sin(a),cos(a))*d*vec2(1.,1.45);
    float R=.16+.26*k.y*k.z+.05; float m=smoothstep(R,R-.12,length(d)); if(m>r.x) r=vec3(m, dot(f-c-.2-.6*k.yz,-D)/R, k.w); }
  return r; }
// the lie of the snow: turned and bent, so the grid under the noise never shows
float swells(vec2 p){ vec2 r=mat2(.80,.60,-.60,.80)*p;
  return (textureLod(uNoise,(r+(textureLod(uNoise,r/19.,3.).rg-.5)*6.)/29.,1.).g-.5)*2.+(textureLod(uNoise,r/9.,2.).r-.5)*.5; }
void main(){
  vec2 p=uStage.xy+vUv*uStage.zw;
  vec4 n1=texture(uNoise,p/31.), n2=texture(uNoise,p/7.3+.4), n3=texture(uNoise,p/3.1+.17);
  vec2 sh=texture(uShade,vec2(vUv.x,1.-vUv.y)).rg;
  float shade=1.-(1.-sh.r)*(1.-sh.g*.96);
  float season=uLook.x, snow=uLook.y, wet=uLook.w;

  vec2 c=uLawn.xy+uLawn.zw*.5;
  vec4 g=texture(uGrass,p/uTile+(n1.rg-.5)*.012);
  // turf cut with a spade: the line wanders, and single blades hang over it
  float cut=(n2.b-.5)*.10+(texture(uNoise,p/1.9).b-.5)*.07+(g.g-.5)*.07;
  float rim=box(p-c, uLawn.zw*.5, uRadius), edge=rim+cut;
  vec2 out_=abs(p-c)-uLawn.zw*.5; float away=out_.x>out_.y?sign(p.x-c.x)*D.x:sign(p.y-c.y)*D.y;
  // a path is the page showing through: the same cut, the same pavement
  vec2 laid=uPaved-texture(uPath,p/uGrid).rg*uReach-(1.-min(vec2(1),uPaved/.85))*.6; float gap=max(laid.x,laid.y)+cut*.7;
  if(max(uPaved.x,uPaved.y)>.02&&gap>edge){ vec2 h=vec2(.2,0.); vec2 to=laid.x>laid.y?vec2(1,0):vec2(0,1);
    vec2 rise=vec2(dot(to,texture(uPath,(p+h)/uGrid).rg-texture(uPath,(p-h)/uGrid).rg), dot(to,texture(uPath,(p+h.yx)/uGrid).rg-texture(uPath,(p-h.yx)/uGrid).rg));
    edge=gap; away=dot(-rise/max(length(rise),1e-4),D)*smoothstep(0.,.02,length(rise)); }
  // turf does not come to a needle point
  if(max(uPaved.x,uPaved.y)>.02){ float tip=max(laid.x,laid.y)+rim;
    // between two edges that nearly meet this grows slowly, so put it back in metres
    float slow=clamp(length(vec2(dFdx(tip),dFdy(tip)))/max(abs(dFdx(p.x)),1e-5),.12,1.);
    edge=max(edge, (.28*min(1.,max(uPaved.x,uPaved.y)/.85)+tip+cut)/slow); }
  float px=uStage.z/float(textureSize(uShade,0).x);
  float lawn=smoothstep(px*.6,-px*.6,edge);

  // fallen leaves gather under the tree that dropped them
  float drift=0.; float tint=0.; float well=0.;
  for(int i=0;i<uTreeCount;i++){ vec2 d=p-uTrees[i].xy; float r=length(d)/uTrees[i].z; vec2 foot=d+.4; well=max(well,exp(-dot(foot,foot)*1.9));
    float g=exp(-r*r*.9)*uTrees[i].w; if(g>drift){ drift=g; tint=uTurn[i].x; } }
  vec4 lt=texture(uLitter,p/uTile*1.31+.2); lt.rgb/=max(lt.a,.02);

  vec3 sun=sunlight(), sky=skylight(), lamp=lamplight(p,7.);
  vec3 light=sun*(1.-shade)*.43+sky*mix(.40,.72,shade);

  vec3 col=vec3(0); float a=0.;
  if(lawn>0.){
    vec3 at=vec3((p+(n1.rg-.5)*vec2(.9,1.1))/uGrid, (uWeek+.5)/27.);
    // after a change the new way opens first, then the old one heals
    float w=max(texture(uWear,at).r*min(1.,2.-2.*uMix), texture(uWearB,at).r*min(1.,2.*uMix));
    float trod=w;
    // feet do not wear evenly: the edge wanders and clumps hold out in the middle
    float rag=(n1.g-.5)*1.5+(n2.r-.5)*.7+(n2.b-.5)*.5+(n3.b-.5)*.66;
    w=clamp(w+rag*smoothstep(.04,.40,w)*(1.-.62*smoothstep(.72,1.,w)),0.,1.);

    // grass: fresh at launch, tired by autumn, never one green
    vec3 fresh=hex(0x7c9356), high=hex(0x6f8851), tired=hex(0x7e8757);
    vec3 grass=mix(mix(fresh,high,smoothstep(.0,.35,season)), tired, smoothstep(.55,1.,season));
    grass*=mix(.78,1.22,n1.r)*mix(.88,1.12,n1.b); grass=mix(grass, grass*vec3(1.13,1.03,.80), smoothstep(.45,.75,n1.g)*.42);
    grass=mix(grass, grass*vec3(.74,.93,.80), smoothstep(.52,.7,n2.r)*.38);
    float mow=sin((p.x-uLawn.x)*3.14159/1.9); grass*=1.+.055*smoothstep(-.35,.35,mow)*(1.-.65*season)*(1.-smoothstep(.1,.5,w))-.0275;
    // asleep all winter, and it wakes in patches
    float patchy=(n1.b+n2.g)*.5, awake=smoothstep(patchy-.32,patchy+.26,uLook.z*1.1);
    grass=mix(mix(hex(0x8e8b5c),hex(0xa8a071),n2.r)*mix(.84,1.14,n1.r), grass, awake);
    vec3 straw=hex(0xa79a68);
    grass=mix(grass, straw*mix(.85,1.1,g.b), clamp(smoothstep(.06,.66,w)*.85+step(.93,g.b)*.25,0.,1.));
    float body=mix(g.r*1.55+.22, 1., .18);

    // soil: paler where it is dry, scuffed lengthwise, with grit and a few stones
    float grit=texture(uNoise,p/2.6).a, fine=texture(uNoise,p/5.3+.61).a, pebble=texture(uGrass,p/uTile*1.9+.37).r;
    vec3 soil=mix(hex(0xb3a07e),hex(0xa08a66),smoothstep(.30,.80,n3.g*.45+n2.g*.55));
    soil*=(1.+(grit-.5)*.62+(fine-.5)*.44)*mix(.90,1.06,pebble);
    soil=mix(soil*vec3(.86,.84,.80), mix(soil,hex(0xc2b393),.42), smoothstep(.62,.98,w)); // packed pale down the middle
    soil=mix(soil, straw*.9, step(.90,g.b)*step(.3,g.g)*.55);
    // wet ground churns to mud sooner than dry ground wears to dust
    float bare=smoothstep(g.g*.54+.36-.20*wet, g.g*.54+.56-.20*wet, w);
    if(bare>.01){
      vec3 a1=stones(p,.105,.16), a2=stones(p+3.7,.052,.22);
      vec3 st=a1.x>a2.x*.8?a1:a2*vec3(.8,1.,1.);
      soil*=1.-.30*smoothstep(.0,.5,max(stones(p-D*.02,.105,.16).x,0.))*(1.-a1.x);
      soil=mix(soil, mix(hex(0xc3b79f),hex(0x8c8272),st.z)*(1.+.30*clamp(st.y,-1.,1.)), st.x*.85);
    }
    soil*=mix(vec3(1), vec3(.49,.43,.33)*mix(.86,1.12,n3.g), wet*.86*(1.-.75*uNight));
    soil=mix(soil, vec3(dot(soil,vec3(.25,.62,.13)))*vec3(1.17,1.045,.53), .9*uNight)*mix(1.,1.5,uNight); // moonlight greys dry earth, and a little warmth keeps it from reading violet beside the grass. it is the palest thing out there, and the thing to see
    col=mix(grass*body, soil, bare);
    // a trodden line sits a little lower than the lawn around it
    vec2 e=D*.27; float up=texture(uWear,at-vec3(e/uGrid,0.)).r-texture(uWear,at+vec3(e/uGrid,0.)).r;
    col*=1.+clamp(up,-.5,.5)*.30;
    // light spreads through the edge of the turf
    col*=mix(.84,1.,smoothstep(0.,-.10,edge));
    // bare earth shows along the cut, more where the sun looks into it
    float lip=smoothstep(-.10,-.015,edge)*smoothstep(.30,.62,g.b+(n3.g-.5)*.8);
    col=mix(col, soil*mix(.62,.40,step(0.,away)), lip*.75*(1.-bare));
    a=lawn;

    if(snow>0.){
      // how deep it lies here, and a step nearer the sun, which says which way it leans.
      // it goes first where people walk, round the trunks and out in the sun
      const float STEP=.13; vec2 q=p-D*STEP;
      float swell=swells(p), swellQ=swells(q);
      float crust=(n3.r-.5)*.30+(texture(uNoise,p/1.9).b-.5)*.16, crustQ=(texture(uNoise,q/3.1+.17).r-.5)*.30+(texture(uNoise,q/1.9).b-.5)*.16;
      float trodQ=trod+texture(uWear,at-vec3(D*STEP/uGrid,0.)).r-texture(uWear,at).r;
      // whoever clears the way round leaves a bank of it along the edge
      float in1=-edge, in2=-(box(q-c, uLawn.zw*.5, uRadius)+cut);
      float bank=smoothstep(-.02,.26,in1)*smoothstep(1.05,.34,in1)*(.6+.9*n2.b), bankQ=smoothstep(-.02,.26,in2)*smoothstep(1.05,.34,in2)*(.6+.9*n2.b);
      float left=snow*1.6-.6+sh.r*.42-well*1.5*(1.-snow);
      float deep=left+swell+crust+bank*.45-smoothstep(.24,.72,trod)*2.1, deepQ=left+swellQ+crustQ+bankQ*.45-smoothstep(.24,.72,trodQ)*2.1;
      float high=smoothstep(0.,.5,deep)*.42+swell*.16+crust*.10-smoothstep(.02,.32,trod)*.30+bank*.34;
      float highQ=smoothstep(0.,.5,deepQ)*.42+swellQ*.16+crustQ*.10-smoothstep(.02,.32,trodQ)*.30+bankQ*.34;
      // each step is a small pit with a wall in shadow and a wall in the sun
      vec2 uv=vec2(vUv.x,1.-vUv.y), to=vec2(D.x,-D.y)*.05/uStage.zw;
      float foot=texture(uPrints,uv).r, footQ=texture(uPrints,uv-to).r;
      float pressed=smoothstep(.015,.30,trod);
      vec3 white=mix(vec3(.865,.915,.985), hex(0xd8cfbf), pressed*(.45+.35*n3.g));
      white*=1.+clamp((high-highQ)*1.5,-.40,.17)+(footQ-foot)*(footQ>foot?.10:.34)*(1.-.5*pressed)-.10*foot;
      white*=1.+(texture(uNoise,p/2.6).a-.5)*.05;
      // what it leaves behind is wet for a while
      float lie=smoothstep(0.,.15,deep+(g.g-.5)*.16);
      col*=mix(1.,.76,smoothstep(-.7,-.05,deep));
      col=mix(col,white,lie);
    }
  }
  // the page stays swept, except right beside the grass
  drift*=edge<0.?1.:.6*smoothstep(.9,.0,edge);
  float fall=smoothstep(lt.b*.95+.03, lt.b*.95+.08, drift);
  vec3 leaf=mix(mix(hex(0xc08a3c),hex(0x9a5a30),lt.g), hex(0xd8b545), tint*step(.25,lt.g))*lt.r*1.25;
  col=mix(col,leaf,fall*lt.a); float onPaper=1.-a; a=max(a,fall*lt.a);
  // shoes carry some of the path out onto the pavement
  if(edge>0.&&edge<1.8){
    vec3 at=vec3(clamp(p,uLawn.xy+.3,uLawn.xy+uLawn.zw-.3)/uGrid,(uWeek+.5)/27.);
    float w=max(texture(uWear,at).r*min(1.,2.-2.*uMix), texture(uWearB,at).r*min(1.,2.*uMix));
    float out2=smoothstep(.25,1.05,w+(n2.g-.5)*.5)*smoothstep(1.1+(n3.b-.5)*1.4,.0,edge); float crumb=texture(uNoise,p/10.6).a;
    float k=smoothstep(1.-.22*out2*out2,1.02-.22*out2*out2,crumb)*.75*step(.001,out2);
    k*=1.-a; col=mix(col,hex(0x9c8965)*mix(.8,1.1,n2.a),k/max(a+k,.001)); a+=k; onPaper=max(onPaper,k);
  }
  // a leaf on the page is lit like the page
  light=mix(light, mix(vec3(1.9),vec3(.14,.17,.22),uNight)*(1.-.62*shade)*.62, onPaper);

  vec3 lit=show(moonlit(col)*light+mix(moonlit(col),col,.4)*vec3(1.12,.95,1.)*lamp);
  // on the paper only the shadow is ours to draw
  float dark=mix(.36,.20,uNight)*shade*smoothstep(0.,2.2,uStage.y+uStage.w-p.y)*smoothstep(0.,1.2,p.y-uStage.y);
  dark+=smoothstep(.03+(.16+.20*snow)*max(away,0.),.0,edge)*step(0.,edge)*(.08+(.22+.10*snow)*max(away,0.))*(1.-shade)*(1.-.6*uNight);
  vec3 shadowInk=mix(vec3(.085,.115,.135), vec3(.01,.015,.025), uNight);
  vec4 paper=vec4(shadowInk*dark, dark);
  // the pools of light on the pavement, and the stone they show
  float stone=.86+.22*n2.b+.10*texture(uNoise,p*1.7).a;
  float in_=smoothstep(0.,2.5,p.y-uStage.y)*smoothstep(0.,2.5,uStage.y+uStage.w-p.y);
  paper.rgb+=(show(lamplight(p,3.)*vec3(.150,.152,.148)*stone*in_+vec3(.0075,.010,.013))-show(vec3(.0075,.010,.013)))*uNight;
  // a path across the lawn has the moon on it, where the page around it has none
  float inside=-box(p-c, uLawn.zw*.5, uRadius);
  paper.rgb+=vec3(.080,.080,.076)*uNight*smoothstep(0.,5.,inside)*(1.-.8*shade)*stone;
  o=mix(paper, vec4(lit,1.), a);
  o.rgb+=(n2.a-.5)/255.*o.a;
}`;

export const TREE_VS = `${HEAD}${SUN}
layout(location=0) in vec4 aBox; layout(location=1) in vec4 aUv; layout(location=2) in vec4 aTree; layout(location=3) in vec4 aAt; // species, turn, seed; trunk x, y, mirrored, radius
uniform vec4 uStage; uniform float uTime;
out vec2 vUv; out vec2 vAt; out vec2 vIn; flat out vec4 vTree; flat out vec4 vBounds;
void main(){ vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1); vUv=aUv.xy+q*aUv.zw; vTree=aTree; vBounds=vec4(aUv.xy,aUv.xy+aUv.zw);
  vec2 m=mirrored(aBox.xy+q*aBox.zw,aAt.z); vIn=m/aAt.w; m+=aAt.xy; vAt=m;
  m+=vec2(sin(uTime*.61+aTree.z*9.),cos(uTime*.47+aTree.z*5.))*.018;
  vec2 p=(m-uStage.xy)/uStage.zw; gl_Position=vec4(p.x*2.-1., 1.-p.y*2., 0,1); }`;
export const TREE_FS = `${HEAD}${COMMON}${SUN}${LIGHTS}
in vec2 vUv, vAt, vIn; flat in vec4 vTree, vBounds; out vec4 o;
uniform sampler2D uAtlas, uBare, uNoise; uniform float uTime, uLeaves[5]; uniform vec4 uLook; uniform vec2 uSheet; // atlas size in metres
// spring, summer, turning, turned, and the odd one out
vec3 leafColour(int s, float t, float turned, float id, float bough){
  vec3 a,b,c,d,e;
  if(s==0){ a=hex(0x8f9f56); b=hex(0x617540); c=hex(0x9a9540); d=hex(0xa57c3a); e=hex(0x6f7a3c); }       // plane
  else if(s==1){ a=hex(0x86984a); b=hex(0x5a7238); c=hex(0xb3a03c); d=hex(0xc0602c); e=hex(0xcf8f3a); }   // maple
  else if(s==2){ a=hex(0x9fae5a); b=hex(0x768b4a); c=hex(0xb4a746); d=hex(0xc9a43a); e=hex(0x9aa04a); }   // locust
  else if(s==3){ a=hex(0xeccfd2); b=hex(0x587040); c=hex(0xa8923e); d=hex(0x8e4b3c); e=hex(0xb5703c); }   // cherry
  else { a=hex(0x98ab5c); b=hex(0x728a48); c=hex(0xc2b246); d=hex(0xdcb52e); e=hex(0xb9b04a); }           // ginkgo
  float out_=smoothstep(id*.5, id*.5+.35, t*(s==3?11.:3.4)+(s==3?-.35:.1));
  vec3 k=mix(a,b,out_);
  k=mix(k,c,smoothstep(0.,.5,turned)); k=mix(k,d,smoothstep(.45,1.,turned));
  return mix(k,e,smoothstep(.50,.74,bough+(abs(fract(id*2.65)*2.-1.)-.5)*.35)*.75*smoothstep(.2,.8,turned));
}
vec3 bark(int s){ return s==0?hex(0xa39a84):s==1?hex(0x7b7065):s==2?hex(0x695b4f):s==3?hex(0x74544a):hex(0x887c6b); }
void main(){
  float gust=texture(uNoise, vAt/38.-vec2(uTime*.021,uTime*.013)).g;
  vec2 sway=vec2(sin(uTime*1.3+vAt.x*1.7+vAt.y*.9+vTree.z*20.), cos(uTime*1.1+vAt.y*1.9-vAt.x*.7+vTree.z*11.))*.020*gust;
  vec2 uv=clamp(vUv+sway/uSheet, vBounds.xy, vBounds.zw);
  vec4 s=texture(uAtlas,uv); int kind=int(vTree.x);
  // leaves come and go one at a time, and there is a tree under them
  float out_=uLeaves[kind]; s.a*=out_>=1.?1.:smoothstep(s.g*.84,s.g*.84+.16,out_);
  vec2 b=vec2(0); float limb=0.;
  if(out_<1.){ vec2 at=clamp(vUv+sway*.3/uSheet, vBounds.xy, vBounds.zw); b=texture(uBare,at).rg; limb=textureLod(uBare,at,3.).g; }
  if(s.a+b.g<.004) discard;
  float L=s.r*s.r*.64*mix(1.5,1.,out_), id=s.g; // undoes LIGHT_TOP in scripts/park/pack.py
  float t=uLook.x;
  vec2 inTree=vAt/6.5+vTree.z*3.7;
  float bough=texture(uNoise,inTree).b, patch_=texture(uNoise,inTree*.6+.3).g;
  // a tree turns from its sunny top and outside in, bough by bough
  float far=length(vIn), sunny=dot(vIn,-D);
  float prog=(t-.58-vTree.y*.13)/.36+(far-.62)*.42+sunny*.26-(patch_-.5)*.7-(bough-.5)*.5;
  float turned=smoothstep(id*.34-.02, id*.34+.62, prog)*.97;
  vec3 alb=leafColour(kind, t, turned, id, bough);
  alb*=mix(.78,1.20,id)*mix(.88,1.10,bough);
  L*=1.+.16*(gust-.45)*sin(uTime*2.3+id*19.)*smoothstep(.10,.3,L);
  // dim light is sky, bright light is sun, and thin leaves glow
  float lit=smoothstep(.06,.28,L);
  vec3 pale=moonlit(alb);
  vec3 c=pale*L*mix(skylight()*2.5, sunlight()*1.38, lit);
  c+=pale*pale*vec3(1.05,1.,.45)*L*lit*.95*sunlight();
  // lamps reach a crown from below: its near edges and gaps glow
  c+=alb*lamplight(vAt,7.)*.34*(1.-.6*lit)*uNight;
  o=vec4(show(c*1.12),1.)*s.a;
  if(b.g*(1.-s.a)>.002){
    // the render's bark is dark already: this puts back the light that fell on it
    float B=b.r*b.r*1.5; vec3 falls=mix(skylight()*2.1, sunlight()*1.15, smoothstep(.05,.34,B));
    vec3 k=moonlit(bark(kind))*mix(.85,1.15,bough)*B*falls;
    // snow lies along the tops of the big limbs
    k=mix(k, vec3(.86,.91,.98)*mix(skylight()*.9, sunlight()*.62, smoothstep(.02,.22,B)), uLook.y*smoothstep(.50,.86,limb)*smoothstep(.36,.58,patch_*.5+bough*.5)*.85);
    k+=bark(kind)*lamplight(vAt,7.)*.30*uNight;
    o+=vec4(show(k),1.)*b.g*(1.-s.a);
  }
}`;

// People. Each part is a rounded cone from A to B; see figure.ts. Seen from
// straight above it is a flat shape with a known height and slope at every
// point, so the edge can be antialiased exactly.
const PARTS = `
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aCol;
layout(location=3) in vec4 aHead; layout(location=4) in vec4 aChest;
`;
export const BODY_VS = `${HEAD}${PARTS}
uniform vec4 uStage; uniform float uPx; out vec2 vP; flat out vec4 vA, vB, vHead, vChest; flat out vec4 vCol;
void main(){ vA=aA; vB=aB; vCol=aCol; vHead=aHead; vChest=aChest;
  vec2 d=aB.xy-aA.xy; float len=length(d); vec2 u=len>1e-4?d/len:vec2(1,0), n=vec2(-u.y,u.x);
  float r=max(aA.w,aB.w)+uPx*1.5; vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1);
  vP=aA.xy+u*mix(-r,len+r,q.x)+n*mix(-r,r,q.y);
  vec2 p=(vP-uStage.xy)/uStage.zw; gl_Position=vec4(p.x*2.-1., 1.-p.y*2., 0,1); }`;
export const BODY_FS = `${HEAD}${COMMON}${LIGHTS}${SUN}
in vec2 vP; flat in vec4 vA, vB, vHead, vChest, vCol; out vec4 o;
uniform sampler2D uShade; uniform vec4 uStage; uniform float uPx;
float kept(vec3 p, vec4 ball){ vec3 d=ball.xyz-p; float along=dot(d,L); if(along<ball.w*.6) return 0.;
  float off=length(d-L*along); return smoothstep(ball.w*1.12,ball.w*.82,off); }
void main(){
  vec2 ab=vB.xy-vA.xy, ap=vP-vA.xy; float len=length(ab);
  // a length of back carries on from the one before it, so it has no start of its own
  bool back=vCol.a>3.5; if(back&&dot(ap,ab)<0.) discard;
  float t=len>1e-3?clamp(dot(ap,ab)/(len*len),0.,1.):step(vA.z,vB.z);
  float r=mix(vA.w,vB.w,t), d=length(ap-ab*t);
  float edge=clamp(.5-(d-r)/uPx,0.,1.)*min(1.,r*2./uPx); if(edge<.004) discard;
  // on a slope the highest skin over this point belongs to a bit further up
  if(len>1e-3){ float s=(vB.z-vA.z)/len; t=clamp(t+s*sqrt(max(r*r-d*d,0.))/len,0.,1.); r=mix(vA.w,vB.w,t); }
  vec3 c=mix(vA.xyz,vB.xyz,t); vec2 e=vP-c.xy; float h=sqrt(max(r*r-dot(e,e),r*r*.02));
  vec3 n=normalize(vec3(e,h)), p=vec3(vP,c.z+h);
  vec2 g=(vec2(vA.xy)-uStage.xy)/uStage.zw; float tree=texture(uShade,vec2(g.x,1.-g.y)).r;
  float sun=clamp(dot(n,L)*.92+.08,0.,1.)*(1.-kept(p,vHead)*.92)*(p.z<vChest.z-.1?1.-kept(p,vChest)*.92:1.)*(1.-tree);
  float open=mix(.42,1.,smoothstep(.1,vHead.z>0.?vHead.z:1.,p.z))*(.62+.38*n.z);
  vec3 light=(sunlight()*sun*.62+skylight()*open*mix(.52,1.3,uNight))*mix(1.,1.45,uNight); // by moonlight a person has to stand out from the grass
  // cloth 0, hair 1, fur 2, painted metal 3, a length of a dog's back 4
  bool iron=vCol.a>2.5&&!back;
  vec3 skin=vCol.rgb; float gloss=iron?.55:back?.07:vCol.a>.5?.16:.0;
  if(back) skin*=mix(.74,1.08,smoothstep(.1,.9,abs(ap.x*ab.y-ap.y*ab.x)/(len*r)));
  float shine=pow(max(dot(n,normalize(L+vec3(0,0,1.))),0.),iron?60.:22.)*gloss*sun;
  o=vec4(show(moonlit(skin)*light+skin*lamplight(vP,7.)*.6*(.4+.6*n.z)+sunlight()*shine),1.)*edge;
}`;
export const CAST_VS = `${HEAD}${PARTS}${SUN}
uniform vec4 uStage; uniform float uPx; out vec2 vQ; flat out vec4 vA, vB;
// squeezed along the light, the shadow of a ball is a circle
vec4 lay(vec4 a){ return vec4((dot(a.xy,D)+a.z*COT)*SINE, dot(a.xy,vec2(-D.y,D.x)), a.w, a.z); }
void main(){ vA=lay(aA); vB=lay(aB); float r=max(aA.w,aB.w)+.05+uPx*1.5; vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1);
  vQ=mix(min(vA.xy,vB.xy)-r, max(vA.xy,vB.xy)+r, q);
  vec2 m=D*vQ.x/SINE+vec2(-D.y,D.x)*vQ.y; vec2 p=(m-uStage.xy)/uStage.zw; gl_Position=vec4(p.x*2.-1., 1.-p.y*2., 0,1); }`;
export const CAST_FS = `${HEAD}
in vec2 vQ; flat in vec4 vA, vB; out vec4 o; uniform float uPx;
void main(){ vec2 ab=vB.xy-vA.xy, ap=vQ-vA.xy; float l=dot(ab,ab); float t=l>1e-6?clamp(dot(ap,ab)/l,0.,1.):0.;
  float r=mix(vA.z,vB.z,t), z=mix(vA.w,vB.w,t), soft=max(uPx*.6, .008+z*.026);
  o=vec4(smoothstep(soft,-soft,length(ap-ab*t)-r)*min(1.,r/soft)); }`;
