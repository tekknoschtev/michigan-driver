/* Michigan Driver: pixel-art, sprite-stacked rendering, plus collisions, camera and menus.
   1. The scene is drawn at low resolution, one art pixel per texel, into an off-screen picture.
      Anything with height is a stack of flat slices, each one pixel further up the screen.
      A higher slice is always nearer the camera, so depth is simply height and nothing needs sorting.
      The picture's alpha says how light behaves: 0 ground (fully lit), .5 building (partly lit), 1 glowing.
   2. Lamps, headlights and tail lights are added up in a second, smooth picture.
   3. compose() darkens the scene to night, adds the lights, glow and falling snow, and enlarges the pixels.
   The camera may face any angle (cam.a); quarter turns keep the pixels perfectly crisp. */
(function () {
'use strict';
const M = window.MAP, { CARS, OWN, LAYER, TEX, PXM, MPH, step, newState, carLayers, wheelLayers, SHAPE, FLEET, ONEOFF, TIERS, CASH, odds } = window.Cars;
const cut = (window.earcut && window.earcut.default) || window.earcut, rnd = Ground.rnd;
const $ = id => document.getElementById(id), view = $('view'), labels = $('labels');
const GY = .66, KZ = .9, ZLOW = 8, ZMAX = 90 + ZLOW, CARZ = 1.1, high = Ground.high;   // camera tilt: ground squash, height rise; cars are drawn a little oversized
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
/* ---------- the sky: what is chosen, and the amounts in force right now (colours and numbers live in sky.js) ---------- */
const isDate = s => /^([0-9]|1[01])-[0-6]$/.test(s), sky = { time: 'night', season: 'winter', weather: 'wet', event: 'surprise', police: 'on', trains: 'some', date: '' }; try { const o = JSON.parse(localStorage.getItem('michigan-driver-sky')) || {}; if (Sky.TIMES[o.time]) sky.time = o.time; if (Sky.SEASONS[o.season]) sky.season = o.season; if (Sky.WEATHER[o.weather]) sky.weather = o.weather; if (Town.PICK[o.event]) sky.event = o.event; if (o.police === 'off') sky.police = 'off'; if (o.trains === 'often' || o.trains === 'none') sky.trains = o.trains; if (isDate(o.date) && window.Year.MONTHS[+o.date.split('-')[0]].season === sky.season) sky.date = o.date; } catch (e) { /* private mode */ }
const air = { hour: Sky.TIMES[sky.time][1], now: 'wet', nextT: 0, snow: 0, rain: 0, fog: 0, wet: 0, sun: 1, bolt: 0, grip: 1, flash: 0, boltT: 8, A: [.47, .49, .68], S: [0, 0, 0], night: 1, dir: [0, 0] };
let SEASON = Sky.SEASONS[sky.season], yr = null;      // yr: the date in the year you are playing, or null in Free Play
const gl = view.getContext('webgl2', { antialias: false, alpha: false });
if (!gl) { $('garage').insertAdjacentHTML('beforeend', '<p>This game needs WebGL 2, which this browser does not offer.</p>'); return; }

/* ---------- shaders ---------- */
const HEAD = `#version 300 es
precision highp float;
float hash(vec2 p){ p=fract(p*vec2(.1031,.1030)+.137); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*97.); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float bayer(vec2 p){ ivec2 q=ivec2(p)&3; int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(m[q.x+q.y*4])+.5)/16.; }
`;
const CAM = `uniform vec2 uC, uR, uS;
vec4 proj(vec2 w, float z){ vec2 d=w-uC; vec2 r=vec2(d.x*uR.x+d.y*uR.y, -d.x*uR.y+d.y*uR.x);
  return vec4(r.x*uS.x, (r.y*${GY}+z*${KZ})*uS.y, 1.-2.*(z+${ZLOW}.)/${ZMAX}.,1.); }
float lifted(inout float f){ if(f<1.5) return 0.; float q=floor(f/2.); f-=q*2.; return q/16.-16.; }      // some numbers also carry the height of the road below (see enc)
`;
const enc = e => e ? 2 * Math.max(1, Math.round((e + 16) * 16)) : 0;
function prog(v, f, flat) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, HEAD + (flat ? '' : CAM) + v], [gl.FRAGMENT_SHADER, HEAD + f]]) {
    const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
    gl.attachShader(p, o);
  }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, u };
}
/* The flat ground colours from ground.js get their texture here: grass in tufts, drifted snow, moving ripples and worn asphalt. Everything is
   placed by world position, in whole art pixels, so it stays put as the camera moves.
   uG: grass or snow, its light and dark tones, water, its light tone, road, light, dark, parking lot, light.  uI: time, season (0 winter), pixels per metre, night */
const NATURE = `uniform vec3 uG[10]; uniform vec4 uI; uniform vec2 uR;
bool is(vec3 a, vec3 b){ vec3 d=abs(a-b); return max(d.x,max(d.y,d.z))<.003; }
float fbm(vec2 p){ return noise(p)*.52+noise(p*2.3+7.1)*.30+noise(p*5.1+3.7)*.18; }
vec3 natural(vec3 c, vec2 w){
  vec2 r=vec2(w.x*uR.x+w.y*uR.y,-w.x*uR.y+w.y*uR.x), p=floor(r*vec2(uI.z,uI.z*${GY})+.25); float d=bayer(p)-.5;
  float g=is(c,uG[0])?0.:is(c,uG[1])?.10:is(c,uG[2])?-.12:9.;
  if(g<5.){
    if(uI.y<.5){                                       // snow: long low drifts, and a glint here and there
      vec2 q=vec2(w.x*.90+w.y*.44,w.y*.90-w.x*.44); q.y+=noise(q*.06)*9.; float n=fbm(q*vec2(.035,.13))+g+d*.10;
      c=n>.70?uG[1]*1.035:n>.57?uG[1]:n<.33?uG[2]*.965:n<.43?uG[2]:uG[0]; if(hash(p+.5)>.9986) c=vec3(.93,.95,1.); return c; }
    float n=fbm(w*.05)+g+d*.12, lush=noise(w*.12+40.); c=n>.70?uG[1]*1.04:n>.58?uG[1]:n<.31?uG[2]*.95:n<.42?uG[2]:uG[0];
    vec2 id=floor(p/vec2(8.,6.)), q=p-id*vec2(8.,6.)-floor(vec2(hash(id+.3),hash(id+3.1))*vec2(6.,5.)); float h=hash(id+8.7);      // tufts, thicker in some places than others
    if(h<.14+.62*smoothstep(.35,.75,lush)&&(q==vec2(1.,0.)||q==vec2(0.,1.)||q==vec2(2.,1.))) c=h*7.-floor(h*7.)<.62?uG[2]*.88:uG[1]*1.07;
    float s=hash(p+.5), patch0=noise(w*.085+11.); if(uI.y>2.5){ if(s>.992-.05*smoothstep(.5,.85,patch0)) c=s*997.-floor(s*997.)<.5?vec3(.78,.39,.18):vec3(.82,.60,.22); }
    else if(s>(uI.y<1.5?.9985:.9996)-.011*smoothstep(.6,.85,patch0)*(uI.y<1.5?1.:.35)) c=patch0>.72?vec3(.94,.90,.62):vec3(.92,.84,.90);
    return c; }
  if(is(c,uG[3])){                                     // water: slow swells, and short ripples that come and go
    float t=uI.x, n=fbm(r*vec2(.035,.075)+vec2(t*.035,t*.02))+d*.10; c=n>.66?mix(uG[3],uG[4],.42):n>.56?mix(uG[3],uG[4],.18):n<.38?uG[3]*.90:uG[3];
    float row=floor(p.y/4.), x=p.x+floor(hash(vec2(row,2.))*23.); vec2 id=vec2(floor(x/23.),row); float h=hash(id+.7), a=fract(h*7.3+t*(.10+.08*h)), y=p.y-row*4.-1.-floor(hash(id+5.)*2.);
    float len=(3.+h*11.)*sin(min(a*1.7,1.)*3.1416), mid=11.+floor(sin(a*3.1416)*3.); float u=abs(x-id.x*23.-mid);
    if(h<.28+.5*n&&len>1.){ if(y==0.&&u<len*.5) c=mix(uG[3],uG[4],.95); else if(y==-1.&&u<len*.5-1.5) c=uG[3]*.82; if(h<.05&&y==0.&&u<1.&&a>.2&&a<.4) c=mix(uG[4],vec3(.86,.93,1.),.65); }
    return c; }
  bool lot=is(c,uG[8]); if(lot||is(c,uG[5])){ float n=fbm(w*.07+90.)+d*.10; c=lot?(n>.62?uG[9]:n<.38?uG[8]*.95:c):(n>.62?uG[6]:n<.38?uG[7]:c); if(hash(p+.5)>.997) c*=.90; }
  return c; }
`, nature = P => { const C = Ground.C; gl.uniform3fv(P.u['uG[0]'], ['snow', 'snowHi', 'snowLo', 'water', 'waterHi', 'road', 'roadHi', 'roadLo', 'lot', 'lotHi'].flatMap(k => [1, 3, 5].map(i => parseInt(C[k].slice(i, i + 2), 16) / 255))); gl.uniform4f(P.u.uI, clock % 3600, ['winter', 'spring', 'summer', 'fall'].indexOf(sky.season), ppm, air.night); };
const pGround = prog(`layout(location=0) in vec2 q; uniform vec3 uT; out vec2 t, w; void main(){ t=vec2(q.x,1.-q.y); w=uT.xy+q*uT.z; gl_Position=proj(uT.xy+q*uT.z,0.); }`,
  NATURE + `in vec2 t, w; uniform sampler2D uX; out vec4 o; void main(){ o=vec4(natural(texture(uX,t).rgb,w),0.); }`);
const pFlat = prog(`layout(location=0) in vec3 a; layout(location=1) in vec4 c; out vec4 k; out vec2 w; void main(){ k=c; w=a.xy; gl_Position=proj(a.xy,a.z); }`,
  `in vec4 k; in vec2 w; uniform vec2 uN; out vec4 o; void main(){ vec3 c=k.rgb; float e=max(k.a,.004);
     if(k.a<.75){ float n=noise(w*.09)+.35*noise(w*.31); if(n>.78) c*=mix(1.07,1.16,uN.y); if(uN.y>.5&&hash(floor(w*4.))>.994) c=vec3(.85,.9,1.); }
     else if(uN.x<.3){ c=c*.5+vec3(.16,.20,.26); e=.5; }
     o=vec4(c,e); }`);
const pMark = prog(`layout(location=0) in vec3 a; out float k; void main(){ k=a.z; float e=lifted(k); gl_Position=proj(a.xy,e+.04); }`,
  `in float k; out vec4 o; void main(){ if(k<bayer(gl_FragCoord.xy)) discard; o=vec4(.16,.17,.24,.55); }`);
// bridges: their painted surface, their sides, and the hole a sunken road leaves in the ground. What hangs over the player turns see-through.
const pDeck = prog(`layout(location=0) in vec4 a; uniform vec3 uT; out vec2 t, w; out float l, z; void main(){ w=a.xy; t=(a.xy-uT.xy)/uT.z; l=a.w; z=a.z; gl_Position=proj(a.xy,a.z); }`,
  NATURE + `in vec2 t, w; in float l, z; uniform sampler2D uX; out vec4 o; void main(){ if(t.x<0.||t.y<0.||t.x>=1.||t.y>=1.) discard; o=vec4(natural(texture(uX,vec2(t.x,1.-t.y)).rgb,w)*l,0.); }`);
const pSide = prog(`layout(location=0) in vec3 a; layout(location=1) in vec4 c; out vec3 k; out float z; void main(){ k=c.rgb; z=a.z; gl_Position=proj(a.xy,a.z); }`,
  `in vec3 k; in float z; out vec4 o; void main(){ o=vec4(k,.04); }`);
const pArt = prog(`layout(location=0) in vec3 a; layout(location=1) in vec4 c; out vec4 k; out float z; void main(){ k=c; z=a.z; gl_Position=proj(a.xy,a.z); }`,
  `in vec4 k; in float z; out vec4 o; void main(){ o=k; }`);
const pHole = prog(`layout(location=0) in vec2 a; void main(){ gl_Position=proj(a,0.); gl_Position.z=.9999; }`, `uniform vec3 uK; out vec4 o; void main(){ o=vec4(uK,.01); }`);
const pWall = prog(`layout(location=0) in vec2 a; layout(location=1) in vec2 b; uniform vec4 uB; out float u, l; flat out float z;
  void main(){ z=uB.x+float(gl_InstanceID)*uB.y; u=b.x; l=b.y; gl_Position=proj(a,z); }`,
`in float u, l; flat in float z; uniform vec4 uB; uniform vec2 uK; out vec4 o;
uniform vec3 uP, uQ; uniform vec4 uL, uX, uZ; uniform float uN;                 // wall, trim; layout, bay, floor height, share of lit windows; door place and width, stair tower bay, wall texture
float F, WW; bool win(float a, float b, float c, float d){ float zf=fract(z/F), uf=fract(u/WW); return zf>a&&zf<b&&uf>c&&uf<d; }
void main(){
  float h=uB.z, c=uK.x, e=.5, on=uL.w*mix(.10,1.,uN); int s=int(uK.y), y=int(uL.x+.5), t=int(uX.w+.5); vec3 k=uP; F=uL.z; WW=uL.y; bool w=false;
  float uf=fract(u/WW), zf=fract(z/F);
  if(s==5){ float q=fract(u/1.5+z*.16*(mod(floor(u/9.),2.)*2.-1.)); k=q<.35?vec3(.46,.50,.60):q<.7?vec3(.68,.73,.82):vec3(.92,.95,1.); if(z<2.6&&fract(u/9.)>.6){ k=vec3(1.,.85,.55); e=1.; } }
  else if(s==7){ k=mix(vec3(.58,.58,.63),vec3(.62,.50,.44),step(.5,c)); if(fract(z/3.7)>.45&&fract(u/8.)>.08){ k=vec3(.52,.43,.30); e=.9; } }
  else if(s==8){ k=vec3(.95,.72,.62); e=fract(u/1.6)<.16?.5:.9; if(e<.6) k=vec3(.75,.82,.86); }
  else if(s==9){ k=mix(vec3(.56,.58,.64),vec3(.50,.52,.50),c); if(fract(z/2.4)<.1) k*=.8; }
  else {
    if(t==0){ float q=hash(floor(vec2(u*1.1+floor(z*2.5)*.5,z*2.5))); k*=q>.8?.86:q<.12?1.12:1.; }
    else if(t==1) k*=fract(z/.45)<.34?.86:1.;
    else if(fract(u/4.4)<.05||zf<.06) k*=.84;
    int m0=int(uZ.w+.5); bool shop=m0>0; float base=m0==6?h:m0>0&&h<4.6?h:shop?3.9:s==4?.35:.8;
    if(z>base&&z<h-.5&&h>2.9){
      if(y==0){ if(win(.18,.86,.18,.82)) k=uQ; w=win(.28,.78,.27,.73); }
      else if(y==1){ if(win(.20,.84,.10,.90)) k=uQ; w=win(.28,.78,.16,.46)||win(.28,.78,.54,.84); }
      else if(y==2){ if(zf>.80||zf<.30) k=mix(k,uQ,zf>.80&&zf<.88?1.:0.); w=zf>.32&&zf<.80&&uf>.07; if(zf>.32&&zf<.80&&!w) k=uQ*.8; }
      else if(y==3){ k=uf<.30?uQ:k*.75; w=uf>.38&&uf<.92&&zf>.16; }
      else if(y==4){ if(uf<.12) k*=.72; else if(win(.12,.92,.22,.90)) k=uQ; w=win(.18,.84,.28,.53)||win(.18,.84,.59,.84); }
      else if(y==5){ k=uQ*.75; w=uf>.09&&zf>.14; }
      else if(y==6){ w=win(.10,.80,.22,.78); if(win(.06,.86,.16,.84)&&!w) k=uQ; if(zf<.10) k=uQ; else if(zf<.36&&uf>.08&&uf<.92){ w=false; k=fract(u/.45)<.4?vec3(.30,.32,.42):k*.55; } }
      else if(y==7){ w=win(.50,.80,.10,.90); if(win(.44,.50,.06,.94)) k=uQ; }
      else if(y==8){ float q=abs(uf-.5), top=F*.74-max(0.,q-.02)*5.; float a=z-base; if(q<.27&&a>.5&&a<top+.35) k=uQ;                 // a tall pointed window in coloured glass
        if(q<.19&&a>.8&&a<top){ vec2 g=floor(vec2(u*3.2,z*2.)); float j=hash(g+c*50.); k=j<.2?vec3(.95,.30,.34):j<.4?vec3(.28,.46,.95):j<.58?vec3(.98,.78,.30):j<.74?vec3(.26,.74,.50):j<.88?vec3(.66,.38,.88):vec3(.98,.94,.84); if(fract(u*3.2)<.12||fract(z*2.)<.14) k*=.35; else e=mix(.5,1.,step(.5,uN)); } }
      else if(y==9){ float q=abs(uf-.5); if(z>h-1.5) k=z>h-1.25?uQ:uQ*.72; else if(q<.17) k=uQ*(q<.06?1.06:.90); else { k=uP*.52; w=q>.25&&zf>.22&&zf<.80; } if(z<base+.3) k=uQ*.85; }
      else if(y==10){ float id=floor(u/WW), j=hash(vec2(id,c*40.)); if(mod(id,2.)<.5){ if(uf>.25&&uf<.75&&z>h*.28&&z<h*.86){ k=j<.25?vec3(.84,.24,.28):j<.5?vec3(.22,.46,.80):j<.75?vec3(.95,.68,.24):vec3(.24,.62,.46); if(uf>.42&&uf<.58&&fract(z*.5)<.5) k=mix(k,vec3(1.),.6); } } else w=win(.20,.82,.18,.82); }
      else { if(uf<.05) k*=.72; if(z>h-1.9&&z<h-.9&&m0!=6) k=uQ; else if(m0==3&&z>h-3.2&&z<h-2.3) w=uf>.15&&uf<.85; }
    }
    if(z>h-.5) k=uQ; else if(z<base&&!shop&&s!=4) k=mix(k,uQ,.5)*.75;
    if(uX.z>1.&&h>7.&&mod(floor(u/WW),uX.z)==2.){ w=false; if(uf<.14||uf>.86||zf<.10) k=uQ; else { k=vec3(1.,.86,.55)*(.72+.28*hash(vec2(floor(z/F),c*70.))); e=1.; } if(z>h-.5) { k=uQ; e=.5; } }
    float g9=min(3.9,h-.5);
    if(m0==1&&z<g9){ float m=fract(u/2.4);                                                                  // glass front under a coloured band
      if(z<.5) k=uZ.rgb*.45; else if(z<g9-1.1){ k=m<.07?uQ*.45:vec3(1.,.90,.68); if(m>=.07){ e=1.; if(z<1.6&&hash(floor(vec2(u*1.9,c*80.)))<.45) k*=.6; } } else { k=uZ.rgb; e=.9; if(z<g9-.95||z>g9-.15) { k*=.55; e=.5; } } }
    else if(m0==2&&z<g9){ float m=fract(u/2.1); bool st=fract(u/1.1)<.5;                                    // striped awning
      if(z<.6) k=uP*.6; else if(z<g9-1.3){ k=m<.1?uQ*.6:vec3(1.,.80,.46); if(m>=.1){ e=1.; if(z<1.3&&hash(floor(vec2(u*1.5,c*60.)))<.5) k*=.55; } } else if(z<g9-.35) k=st?uZ.rgb:vec3(.95,.95,.97); else k=uZ.rgb*.6; }
    else if(m0==3&&z<min(3.9,h-1.)){ float m=fract(u/4.6); if(m<.14) k=uP*.9; else if(z>min(3.9,h-1.)-.4) k=uQ; else { k=uZ.rgb*(fract(z/.62)<.16?.66:1.); if(z>1.9&&z<2.4&&fract(u/.92)>.25){ k=vec3(1.,.88,.58); e=hash(vec2(floor(u/4.6),c*30.))<.7?1.:.5; if(e<.6) k=vec3(.3,.36,.48); } } }
    else if(m0==4&&z<4.6){ if(z<2.7){ float m=fract(u/2.); k=m<.12?uQ*.6:vec3(1.,.84,.5); if(m>=.12) e=1.; if(z<.4){ k=uP*.5; e=.5; } } else { k=z<3.0||z>4.3?vec3(1.,.85,.4)*(fract(u/.5)<.5?1.:.35):hash(floor(vec2(u*2.4,c*50.)))>.3&&fract(z*1.6)>.25?vec3(.20,.14,.24):vec3(1.,.97,.88); e=1.; } }
    else if(m0==6){ float m=mod(u,9.)-4.5; if(z>h-.5) k=uQ; else if(abs(m)<1.9&&z<3.4){ vec2 d=vec2(abs(m),z/3.4*1.9); k=abs(m)>1.7||z>3.15||abs(m)<.08||z<.2||abs(d.y-abs(abs(m)-.95)*2.)<.16?uQ:uP*.82; } else if(abs(m)<.7&&z>3.9&&z<5.1) { k=uQ; if(abs(m)<.5&&z>4.1&&z<4.9) { k=vec3(1.,.8,.42); e=1.; } } }
    else if(m0==5&&z<3.9){ float id=floor(u/7.)+floor(c*97.)*13., r=hash(vec2(id,3.)), m=fract(u/2.33);          // every seven metres is its own shop
      vec3 sc=r<.17?vec3(.86,.22,.26):r<.34?vec3(.18,.56,.40):r<.5?vec3(.25,.42,.82):r<.66?vec3(.95,.66,.25):r<.83?vec3(.62,.36,.72):vec3(.25,.66,.72);
      if(fract(u/7.)<.05) k=uP*.8;
      else if(z<.6) k=uQ*.45;
      else if(z<2.5){ k=m<.08?uQ*.5:r<.5?vec3(1.,.82,.46):r<.8?vec3(1.,.90,.70):vec3(.72,.88,.98); if(m>=.08){ e=1.; if(z<1.5&&hash(floor(vec2(u*1.7,id)))<.4) k*=.62; } }
      else if(z<3.1&&hash(vec2(id,8.))<.6) k=fract(u/.9)<.5?vec3(.92,.92,.96):sc;
      else if(z<3.8){ k=sc*.38; if(z>3.15&&fract(u/7.)>.18&&fract(u/7.)<.86){ if(hash(floor(vec2(u*2.6,id*7.)))>.32&&fract(z*2.6)>.2){ k=mix(sc,vec3(1.),.45); e=1.; } } } }
    else if(m0==0&&abs(u-uX.x)<uX.y+.35&&z<2.9){ w=false; float d=abs(u-uX.x); k=uQ;                                 // front door
      if(d<uX.y&&z<2.3){ if(s==4) k=c<.3?vec3(.60,.20,.22):c<.6?vec3(.20,.34,.44):vec3(.26,.22,.26); else { k=d<.1?uQ*.5:vec3(1.,.86,.55); e=d<.1?.5:1.; } }
      else if(s==4&&z>1.6&&z<2.1){ k=vec3(1.,.82,.44); e=1.; } }
  }
  if(w){ vec2 id=vec2(floor(u/WW),floor(z/F)+c*91.); float q=hash(id+.5); k=mix(vec3(.34,.43,.56)+.10*q,vec3(.17,.20,.33),uN);
    if(q<on){ e=1.; k=uB.w>.5?(q<on*.62?vec3(.96,.92,.74):q<on*.85?vec3(.72,.88,.95):vec3(1.,.80,.46)):q<on*.50?vec3(1.,.82,.44):q<on*.76?vec3(.95,.64,.32):q<on*.96||s==4||uX.z<1.?vec3(.55,.76,.98):vec3(.80,.50,.78); } }
  if(e>.75&&uN<.3&&!w&&z>3.9&&abs(uZ.w-4.)>.5){ k=k*.45+vec3(.18,.22,.28); e=.5; }
  if(e<.75) k*=l;
  o=vec4(k,e);
}`);
const pSpr = prog(`layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec4 d; uniform vec2 uO; out vec3 t; out vec4 m; out float f;
  void main(){ float c=cos(a.w), s=sin(a.w); vec2 p=(q-.5)*vec2(b.x,b.y); t=vec3(q,b.z); m=vec4(d.rgb,b.w); f=d.a; lifted(f); vec4 r=proj(a.xy+vec2(p.x*c-p.y*s,p.x*s+p.y*c),a.z); r.xy+=uO; gl_Position=r; }`,
  `in vec3 t; in vec4 m; in float f; uniform highp sampler2DArray uX; uniform vec4 uG; out vec4 o;
   void main(){ vec4 k=texture(uX,t); if(k.a<.5||f<bayer(gl_FragCoord.xy)) discard; if(uG.a>0.){ o=uG; return; }
     bool on=k.a<.85?m.a>.002&&m.a<.1:k.a<.9?m.a>.015&&m.a<.1:false; o=k.a>.97?vec4(k.rgb*m.rgb,max(m.a,.004)):vec4(k.rgb,on?1.:max(m.a,.004)); }`);
// shadows: everything tall is pushed flat along the sun's direction into a separate black and white picture
const pShade = prog(`layout(location=0) in vec3 a; uniform vec3 uD; void main(){ float k=float(gl_InstanceID+1)/uD.z; gl_Position=proj(a.xy+uD.xy*a.z*k,0.); gl_Position.z-=.0008; }`, `out vec4 o; void main(){ o=vec4(1.); }`);
const pShadeS = prog(`layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec4 d; uniform vec3 uD; out vec3 t; out vec2 m;
  void main(){ float c=cos(a.w), s=sin(a.w), f=d.a, e=lifted(f); vec2 p=(q-.5)*b.xy; t=vec3(q,b.z); m=vec2(b.w,f); gl_Position=proj(a.xy+uD.xy*(a.z-e)+vec2(p.x*c-p.y*s,p.x*s+p.y*c),e); gl_Position.z-=.008; }`,
  `in vec3 t; in vec2 m; uniform highp sampler2DArray uX; out vec4 o; void main(){ if(m.x>.9||m.y<.95||texture(uX,t).a<.5) discard; o=vec4(1.); }`);
const pLight = prog(`layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; out vec2 t; out vec4 k; 
  void main(){ float c=cos(a.z), s=sin(a.z); vec2 p=a.w>.5?vec2(q.x,q.y-.5)*vec2(b.x,b.x*.9):(q-.5)*2.*b.x; t=a.w>.5?vec2(q.x,q.y*2.-1.):q*2.-1.; k=vec4(b.yzw,a.w); gl_Position=proj(a.xy+vec2(p.x*c-p.y*s,p.x*s+p.y*c),0.); }`,
  `in vec2 t; in vec4 k; out vec4 o; void main(){ float v;
     if(k.a>.5){ float w=.10+t.x*.62; v=smoothstep(1.,.25,abs(t.y)/w)*pow(1.-t.x,1.25)*smoothstep(0.,.05,t.x); }
     else { float r=dot(t,t); v=r<1.?(1.-r)*(1.-r):0.; }
     o=vec4(k.rgb*v*.5,1.); }`);
const pOut = prog(`layout(location=0) in vec2 q; void main(){ gl_Position=vec4(q*2.-1.,0.,1.); }`,
`uniform sampler2D uX, uL, uD; uniform vec2 uF, uV, uW; uniform float uP, uT, uN; uniform vec3 uA, uS; uniform vec4 uE; uniform float uC; out vec4 o;      // uE: snow, rain, fog, wet street
vec3 lit(ivec2 i, vec3 L){ vec4 s=texelFetch(uX,i,0); if(s.a>.75) return s.rgb*1.05;
  float ground=s.a<.002?1.:0., sh=ground>.5?texelFetch(uD,i,0).r:0.; vec3 a=uA+uS*(1.-sh); if(ground>.5) a*=1.-uE.w*.10*step(.01,uE.y);
  return s.rgb*(a+floor(L*8.+bayer(vec2(i))*.85)/8.*(s.a>.25?.42:s.a>.08?uC:1.+uE.w*.35*step(.01,uE.y))); }         // light falls in steps, like shaded pixel art
void main(){
  vec2 p=gl_FragCoord.xy/uP+uF; ivec2 i=ivec2(floor(p)); vec2 size=vec2(textureSize(uX,0));
  vec3 L=texture(uL,p/size).rgb*2., B=vec3(0);
  // Each art pixel keeps a hard edge, blended only inside the one screen pixel it crosses. Without this the picture crawls while the view widens.
  vec2 g0=p-.5/uP, m=floor(g0), w1=clamp((fract(g0)+1./uP-1.)*uP,0.,1.); ivec2 j=ivec2(m);
  vec3 c=mix(mix(lit(j,L),lit(j+ivec2(1,0),L),w1.x),mix(lit(j+ivec2(0,1),L),lit(j+ivec2(1,1),L),w1.x),w1.y);
  for(int a=0;a<16;a++){ float g=float(a)*2.4, r=1.5+float(a)*.55; vec4 e=texelFetch(uX,clamp(ivec2(p+vec2(cos(g),sin(g))*r),ivec2(0),ivec2(size)-1),0); if(e.a>.95) B+=e.rgb/(1.+r*.35); }
  c+=B*.030*mix(.25,1.,uN)+L*L*vec3(.05,.045,.05);
  bool floor0=texelFetch(uX,i,0).a<.002; vec2 world=vec2(i)+uW;
  if(uE.y>.01&&floor0){                                                       // wet ground: lights smear towards you, and drops splash
    vec3 R=vec3(0); for(int a=1;a<7;a++){ vec4 e=texelFetch(uX,clamp(i+ivec2(0,a*5+int(hash(floor(world.xx*.5))*4.)),ivec2(0),ivec2(size)-1),0); if(e.a>.95) R+=e.rgb*(1.-float(a)/7.); }
    c+=R*.10*uE.w+L*L*.10*uE.w; vec2 q=floor(world/5.); float n=hash(q+floor(uT*9.+hash(q)*9.)*.37); vec2 at=floor(vec2(hash(q+n),hash(q-n))*4.), d=mod(world,5.)-at; if(n>1.-.14*uE.y&&d.y>=0.&&d.y<1.&&d.x>=0.&&d.x<2.) c+=.20*(uA+L); }
  if(uE.z>.01){ vec2 q=world*.011; float n=noise(q+vec2(uT*.05,uT*.02))*.6+noise(q*2.7-vec2(uT*.07,0.))*.4; vec2 v=gl_FragCoord.xy/uV-.5; v.x*=uV.x/uV.y; float d=smoothstep(.10,.75,length(v));
    c=mix(c,(uA+uS*.5)*vec3(.74,.78,.84)+L*.45,min(.86,uE.z*(.16+.34*n+.52*d))); }
  for(int n=0;n<6;n++){ float f=float(n), cell=34.+mod(f,3.)*17.; float amt=clamp(uE.x-step(3.,f),0.,1.); if(amt<.01) break; float k=uE.x>1.3?2.1:1.;
    vec2 w=vec2(i)+floor(uW*(1.+f*.18)+vec2(uT*(5.+f*4.)*(k>1.?9.:1.)+sin(uT*.6+f)*5.,uT*(15.+f*9.)*k));
    vec2 id=floor(w/cell), at=floor(vec2(hash(id+f*7.),hash(id+f*7.+3.3))*(cell-2.)), d=mod(w,cell)-at; if(hash(id+9.1+f)>1.-.65*amt&&d.x>=0.&&d.y>=0.&&d.x<(mod(f,3.)==2.?2.:1.)&&d.y<(mod(f,3.)==2.?2.:1.)) c=mix(c,vec3(.93,.95,1.),.72); }
  for(int n=0;n<4;n++){ float f=float(n); float amt=clamp(uE.y-f*.5,0.,1.); if(amt<.01) break; vec2 cell=vec2(23.+f*9.,61.+f*17.); vec2 w=vec2(i)+floor(uW*(1.+f*.15)+vec2(uT*60.,uT*(330.+f*60.))); w.x+=floor(w.y*-.18);
    vec2 id=floor(w/cell), at=floor(vec2(hash(id+f*5.),hash(id+f*5.+2.7))*(cell-vec2(1.,9.))), d=mod(w,cell)-at; if(hash(id+4.3+f)>1.-.8*amt&&d.x==clamp(d.x,0.,.9)&&d.y>=0.&&d.y<8.) c=mix(c,(uA+uS)*vec3(.8,.9,1.05)+.08,.34); }
  vec2 v=(gl_FragCoord.xy/uV-.5); c*=1.-dot(v,v)*mix(.18,.42,uN);
  o=vec4(c,1.);
}`, true);

/* ---------- collisions and surfaces ---------- */
let CUR = null;                                       // the sector being built; everything it adds is noted so it can be taken away again
const CELL = 32, edges = new Map(), roadCells = new Map(), key = (i, j) => i * 4096 + j;
function hash(map, ax, ay, bx, by, pad, v) {
  for (let i = Math.floor((Math.min(ax, bx) - pad) / CELL); i <= Math.floor((Math.max(ax, bx) + pad) / CELL); i++)
    for (let j = Math.floor((Math.min(ay, by) - pad) / CELL); j <= Math.floor((Math.max(ay, by) + pad) / CELL); j++) { const k = key(i, j); let a = map.get(k); if (!a) map.set(k, a = []); a.push(v); if (CUR) CUR.rec.push(map, k, v); }
}
function segs(r, close, fn) { for (let i = 0; i < r.length - (close ? 0 : 2); i += 2) { const j = (i + 2) % r.length; fn(r[i], r[i + 1], r[j], r[j + 1]); } }
for (const r of Ground.roads) { let i = 0; segs(r.p, false, (a, b, c, d) => { hash(roadCells, a, b, c, d, 14, r.z ? [a, b, c, d, r, r.z[i], r.z[i + 1], ...(r.ws ? [r.ws[i], r.ws[i + 1]] : [])] : r.ws ? [a, b, c, d, r, 0, 0, r.ws[i], r.ws[i + 1]] : [a, b, c, d, r]); i++; }); }
for (const e of high.rails) hash(edges, e[0], e[1], e[2], e[3], 4, e);      // railings and retaining walls: each stops only what is at its own height
const PENNY = high.under.find(Penny.isPenny); for (const u of high.under) for (const e of Penny.walls(u)) hash(edges, e[0], e[1], e[2], e[3], 4, e);
const RAIL = Trains.Railroad(M, high), gateOf = new Map(high.gates.map((g, i) => [g, RAIL.gates[i]]));      // trains, and the crossings with their gates (trains.js)
const stops = (e, z, tall) => !e[4] || z > e[4].lo && z < e[4].hi && (!e[4].tall || tall > e[4].tall), rise = (e, p) => e[5] === undefined ? 0 : e[5] + (e[6] - e[5]) * Math.hypot(p[0] - e[0], p[1] - e[1]) / (Math.hypot(e[2] - e[0], e[3] - e[1]) || 1);
function closest(x, y, e) { const dx = e[2] - e[0], dy = e[3] - e[1], q = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - e[0]) * dx + (y - e[1]) * dy) / q)); return [e[0] + dx * t, e[1] + dy * t]; }
const at = (map, x, y) => map.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) || [];
function inside(rings, x, y) { let c = false; for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; }
/* Half the width of a road at the point p beside it: wider where it eases in from a broader one */
const halfOf = (e, p) => { if (e.length < 9) return e[4].w / 2; const l = Math.hypot(e[2] - e[0], e[3] - e[1]) || 1, t = Math.min(1, Math.hypot(p[0] - e[0], p[1] - e[1]) / l); return (e[7] + (e[8] - e[7]) * t) / 2; };
function surface(x, y, z) {                           // z: how high the one asking is
  z = z || 0;
  let road = null, best = 1e9, named = null, nb = 1e9;
  for (const e of at(roadCells, x, y)) {
    const p = closest(x, y, e), d = Math.hypot(x - p[0], y - p[1]);
    if (Math.abs(rise(e, p) - z) > 1.6) continue; if (d < halfOf(e, p) + .6 && d < best) { best = d; road = e[4]; }
    if (e[4].name >= 0 && d < nb) { nb = d; named = e[4]; }
  }
  let kind = road ? 'road' : 'grass';
  if (!road) high.on(x, y, 0, (L, h) => { if (Math.abs(h - z) < 1.2) kind = 'road'; });
  if (kind === 'grass') for (const a of (sectorAt(x, y) || NONE).flats) if (x > a.bb[0] && x < a.bb[2] && y > a.bb[1] && y < a.bb[3] && inside(a.r, x, y)) { kind = a.k === 'water' ? 'water' : 'road'; }
  return { kind, name: named ? M.names[named.name] : '' };
}
const SURF = { road: { grip: 1, drag: 0 }, grass: { grip: .6, drag: .55, snow: true }, water: { grip: .35, drag: 3 } }, AFLOAT = { grip: .95, drag: .03 }, AGROUND = { grip: .7, drag: 9 }, under = (id, kind) => CARS[id].boat ? kind === 'water' ? AFLOAT : AGROUND : SURF[kind];
function collide(s, c) {
  const R = c.width / 2, reach = c.length / 2 - R; let hit = 0;
  const nc = Math.max(3, Math.ceil(reach * 2 / R) + 1);
  for (let ic = 0; ic < nc; ic++) { const o = reach * (1 - 2 * ic / (nc - 1));
    const px = s.x + Math.cos(s.h) * o, py = s.y + Math.sin(s.h) * o;
    for (const e of at(edges, px, py)) { if (!stops(e, (s.e || 0) + (s.z || 0), c.height) || c.boat && e[4] && e[4].hi > 1.7) continue;      // boats pass under bridge railings

      const p = closest(px, py, e); let nx = px - p[0], ny = py - p[1]; const d = Math.hypot(nx, ny);
      if (d >= R || d < 1e-6) continue; nx /= d; ny /= d;
      s.x += nx * (R - d); s.y += ny * (R - d);
      const vn = s.vx * nx + s.vy * ny; if (vn < 0) { s.vx -= 1.25 * vn * nx; s.vy -= 1.25 * vn * ny; hit = Math.max(hit, -vn); s.h += (o ? Math.sign(o) : 0) * (Math.cos(s.h) * ny - Math.sin(s.h) * nx) * Math.min(.06, .014 - vn * .012); }   // always peel off the wall a little, so a hit glances instead of wedging
    }
  }
  const B = M.bounds, m = 12;
  for (const [ax, lo, hi, v] of [['x', B[0], B[2], 'vx'], ['y', B[1], B[3], 'vy']]) {
    if (s[ax] < lo + m) { s[ax] = lo + m; s[v] = Math.max(0, s[v]); toast('That is the edge of the map, for now.'); }
    if (s[ax] > hi - m) { s[ax] = hi - m; s[v] = Math.min(0, s[v]); toast('That is the edge of the map, for now.'); }
  }
  return hit;
}

/* ---------- geometry ---------- */
const SUN = [-.35, -.94], hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
let wall = [], flatF = [], flatC = [], part = null, partId = 0; const buildings = [];
const light = (nx, ny) => .86 + .2 * (nx * SUN[0] + ny * SUN[1]);
function ribbon(r, w, put) {
  let u = 0;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length, ax = r[i], ay = r[i + 1], bx = r[j], by = r[j + 1], L = Math.hypot(bx - ax, by - ay); if (L < .05) continue;
    const dx = (bx - ax) / L, dy = (by - ay) / L, ix = -dy * w, iy = dx * w, l = light(dy, -dx);
    put(ax, ay, u, l); put(bx, by, u + L, l); put(bx + ix, by + iy, u + L, l);
    put(ax, ay, u, l); put(bx + ix, by + iy, u + L, l); put(ax + ix, ay + iy, u, l); u += L;
  }
}
let CODE = 128;                                       // light behaviour written into the vertex alpha
function fvert(x, y, z, c, l) { flatF.push(x, y, z); flatC.push(Math.min(255, c[0] * l), Math.min(255, c[1] * l), Math.min(255, c[2] * l), CODE); }
function fill(rings, z, c, l) {
  const pts = [], holes = [];
  for (const r of rings) { if (pts.length) holes.push(pts.length / 2); for (const v of r) pts.push(v); }
  for (const i of cut(pts, holes, 2)) fvert(pts[i * 2], pts[i * 2 + 1], z, c, l);
}
const TOP = ['#4b4f72', '#474f76', '#565c80', '#4a5b80', '#4d5070', '#8d9ac0', '#4a4a70', '#555a74', '#7f8fae', '#5b617f'];
let RIM = hex('#a4b2d8'), SNOWCAP = hex('#c3cee6');
function circle(r) { const b = Ground.bboxOf(r, 0); return { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, rad: Math.hypot(b[2] - b[0], b[3] - b[1]) / 2 + 2 }; }
function box(cx, cy, a, w, d) { const c = Math.cos(a), s = Math.sin(a); return [[-w, -d], [w, -d], [w, d], [-w, d]].flatMap(([x, y]) => [cx + (x * c - y * s) / 2, cy + (x * s + y * c) / 2]); }
function rooftop(b, z) {                              // vents, air handlers and lit skylights
  let best = 0, ang = 0; segs(b.r[0], true, (ax, ay, bx, by) => { const L = Math.hypot(bx - ax, by - ay); if (L > best) { best = L; ang = Math.atan2(by - ay, bx - ax); } });
  const B = Ground.bboxOf(b.r[0], -3), n = b.k === 'capitol' ? 0 : Math.min(b.a > 9000 ? 60 : 14, Math.round(b.a / 260));
  for (let i = 0; i < n; i++) {
    const x = B[0] + rnd(b.a, i, 1) * (B[2] - B[0]), y = B[1] + rnd(b.a, i, 2) * (B[3] - B[1]), t = rnd(b.a, i, 3), w = 1.6 + t * 2.4, d = 1.4 + rnd(b.a, i, 4) * 1.4;
    if ([[0, 0], [2.6, 0], [-2.6, 0], [0, 2.6], [0, -2.6]].some(([p, q]) => !inside(b.r, x + p, y + q))) continue;
    if (t < .28) { fill([box(x, y, ang, 3.1, 2.1)], z + .1, hex('#2a2e48'), 1); CODE = 255; for (const p of [-1, 0, 1]) for (const q of [-.5, .5]) { const c = Math.cos(ang), s = Math.sin(ang), e = p * .92, f = q * .92; fill([box(x + e * c - f * s, y + e * s + f * c, ang, .7, .7)], z + .15, hex('#ffd070'), 1); } CODE = 128; }
    else { for (let h = 0; h < 1.5; h += .125) fill([box(x, y, ang, w, d)], z + h, hex(t < .6 ? '#5a4650' : '#39405e'), h % .5 < .2 ? .8 : 1); fill([box(x, y, ang, w, d)], z + 1.5, SNOWCAP, 1); }
  }
}
function frontDoor(b) {                                // on the long wall nearest a road
  let u = 0, best = 1e9, out = [-99, .5], half = b.s === 4 ? .55 : b.a > 900 ? 2.2 : 1.1; if (b.k === 'shed' || b.s === 6) return out;
  segs(b.r[0], true, (ax, ay, bx, by) => { const L = Math.hypot(bx - ax, by - ay), mx = (ax + bx) / 2, my = (ay + by) / 2; if (L > half * 2 + 1.5) { let d = 60; for (const e of at(roadCells, mx, my)) { const p = closest(mx, my, e); d = Math.min(d, Math.hypot(mx - p[0], my - p[1])); } d -= Math.min(L, 40) * .8; if (d < best) { best = d; out = [u + L / 2, half]; } } u += L; });
  return out;
}
function block(x, y, a, w, d, z0, z1, c, top) { for (let z = z0; z < z1; z += .125) fill([box(x, y, a, w, d)], z, c, 1); fill([box(x, y, a, w, d)], z1, top || SNOWCAP, 1); }
const c255 = c => c.map(v => v * 255);
function roofDetail(b, L) {                           // chimneys, and dormers on the old halls
  const R = Looks.dice(b), rise = b.roof.length ? b.roof[b.roof.length - 1][0] - b.h : 0, C = circle(b.r[0]), brick = c255(b.s === 4 ? [.42, .27, .28] : L.wall);
  let long = 0, ang = 0; segs(b.r[0], true, (ax, ay, bx, by) => { const l = Math.hypot(bx - ax, by - ay); if (l > long) { long = l; ang = Math.atan2(by - ay, bx - ax); } });
  for (let i = 0, n = 0; i < 14 && n < L.chimney; i++) { const t = (R() - .5) * long * .8, q = (R() - .5) * 2, x = C.x + Math.cos(ang) * t - Math.sin(ang) * q, y = C.y + Math.sin(ang) * t + Math.cos(ang) * q; if (inside(b.r, x, y)) { block(x, y, ang, b.s === 4 ? .9 : 1.7, b.s === 4 ? .7 : 1.1, b.h + .3, b.h + rise + (b.s === 4 ? .7 : 1.6), brick); n++; } }
  if (L.dormers) segs(b.r[0], true, (ax, ay, bx, by) => {
    const l = Math.hypot(bx - ax, by - ay); if (l < 9) return; const dx = (bx - ax) / l, dy = (by - ay) / l, a = Math.atan2(dy, dx), n = Math.floor((l - 4) / L.dormers);
    for (let i = 0; i < n; i++) { const t = l / 2 + (i - (n - 1) / 2) * L.dormers, x = ax + dx * t, y = ay + dy * t, px = x - dy * 2, py = y + dx * 2; if (!inside(b.r, x - dy * 3.5, y + dx * 3.5)) continue;
      block(px, py, a, 1.9, 2.8, b.h + .3, b.h + 2.5, c255(L.trim)); const lit = R() < .5; CODE = lit ? 255 : 128; for (let z = b.h + 1; z < b.h + 2.05; z += .125) fill([box(x - dy * .5, y + dx * .5, a, 1, .3)], z, lit ? [255, 209, 112] : [44, 50, 84], 1); CODE = 128; }
  });
}
function solar(b) {                                   // the solar roofs over the commuter lots
  let long = 0, ang = 0; segs(b.r[0], true, (ax, ay, bx, by) => { const l = Math.hypot(bx - ax, by - ay); if (l > long) { long = l; ang = Math.atan2(by - ay, bx - ax); } });
  const C = circle(b.r[0]), c = Math.cos(ang), s = Math.sin(ang); fill(b.r, b.h, hex('#7484b4'), 1);
  for (let u = -C.rad; u < C.rad; u += 3.2) for (let v = -C.rad; v < C.rad; v += 2.1) { const x = C.x + u * c - v * s, y = C.y + u * s + v * c; if ([[1.4, .9], [-1.4, .9], [1.4, -.9], [-1.4, -.9]].every(([p, q]) => inside(b.r, x + p * c - q * s, y + p * s + q * c))) fill([box(x, y, ang, 2.9, 1.8)], b.h + .05, hex(rnd(Math.round(u), Math.round(v), 4) > .85 ? '#3f6cc4' : '#24408a'), 1); }
}
/* ---- what shows a building's use from above: steeples, domes, flags, chimneys, neon, and the signs of its businesses ---- */
function slab(x, y, a, w, d, z, c, l) { const r = box(x, y, a, w, d); for (const i of [0, 1, 2, 0, 2, 3]) fvert(r[i * 2], r[i * 2 + 1], z, c, l === undefined ? 1 : l); }
function disc(x, y, r, z, c, l, n) { n = n || 12; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832; fvert(x, y, z, c, l || 1); fvert(x + Math.cos(a) * r, y + Math.sin(a) * r, z, c, l || 1); fvert(x + Math.cos(b) * r, y + Math.sin(b) * r, z, c, l || 1); } }
function glow(fn) { CODE = 255; fn(); CODE = 128; }
function dome(x, y, r, z, c, k) { k = k || 1; for (let h = 0; h < r * k; h += .125) { const t = h / (r * k); disc(x, y, r * Math.sqrt(1 - t * t), z + h, c, .78 + t * .34 + (Math.floor(h / .5) % 2 ? .05 : 0), 14); } }
function cross(x, y, a, z, c) { glow(() => { for (let h = 0; h < 2.1; h += .125) slab(x, y, a, h > 1.15 && h < 1.5 ? 1.5 : .34, .34, z + h, c); }); }
function flag(x, y, a, z, H, cols) { for (let h = 0; h < H; h += .15) slab(x, y, a, .22, .22, z + h, [190, 198, 216]); glow(() => slab(x, y, a, .4, .4, z + H, [255, 220, 130])); const c = Math.cos(a), s = Math.sin(a); for (let h = 0; h < 1.5; h += .125) { const row = cols[Math.floor(h / 1.5 * cols.length)]; slab(x + c * 1.35, y + s * 1.35, a, 2.5, .3, z + H - 1.7 + h, row); if (cols.length > 3 && h > .7) slab(x + c * .6, y + s * .6, a, 1, .32, z + H - 1.7 + h, [52, 76, 150]); } }
const STARS = [[206, 56, 62], [240, 242, 250], [206, 56, 62], [240, 242, 250], [206, 56, 62]];
function facing(b, x, y) {                            // the wall that faces the street; with a point given, the wall that point belongs to
  let best = 1e9, out = null; segs(b.r[0], true, (ax, ay, bx, by) => { const L = Math.hypot(bx - ax, by - ay); if (L < 2.4) return; const p = x === undefined ? [(ax + bx) / 2, (ay + by) / 2] : closest(x, y, [ax, ay, bx, by]); let d = 70, road = null; for (const e of at(roadCells, p[0], p[1])) { const q = closest(p[0], p[1], e), k = Math.hypot(p[0] - q[0], p[1] - q[1]); if (k < d) { d = k; road = [q[0], q[1], e[4].w]; } }
    const nx = (by - ay) / L, ny = -(bx - ax) / L, away = road && (road[0] - p[0]) * nx + (road[1] - p[1]) * ny < 0 ? 25 : 0, cost = (x === undefined ? d - Math.min(L, 40) * .8 : Math.hypot(p[0] - x, p[1] - y) + d * .5) + away; if (cost < best) { best = cost; out = { x: p[0], y: p[1], nx, ny, a: Math.atan2(by - ay, bx - ax), L, d, road, ax, ay, bx, by }; } }); return out;
}
function crown(b, L, o) {
  const u = b.u, H = b.h, ridge = b.roof.length ? b.roof[b.roof.length - 1][0] : H; if (!u && !b.signs.length || b.k === 'capitol') return; const f = facing(b); if (!f) return;
  const R = Looks.dice(b), C = circle(b.r[0]), wallC = c255(L.wall), trim = c255(L.trim), brand = c255(L.brand), inn = d => [f.x - f.nx * d, f.y - f.ny * d], ok = (x, y, r) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([p, q]) => inside(b.r, x + p, y + q));
  const spotIn = r => { for (let i = 0; i < 24; i++) { const t = i ? .15 + R() * .7 : 0, x = i ? C.x + (R() - .5) * C.rad * 1.5 * t : C.x, y = i ? C.y + (R() - .5) * C.rad * 1.5 * t : C.y; if (ok(x, y, r)) return [x, y]; } return null; }, edge = (w, c, l, z, e) => { const put = () => ribbon(b.r[0], w, (x, y) => fvert(x, y, z, c, l)); e ? glow(put) : put(); };
  const top = z => { o.top = Math.max(o.top || 0, z); };
  if (u === 'church' || u === 'dome' || u === 'mosque') {
    if (u !== 'mosque') { const w = Math.max(2.6, Math.min(4.8, Math.sqrt(b.a) * .17)), [x, y] = inn(w * .5 + .1), z1 = ridge + 3.2 + R() * 3, sp = 4 + R() * 4, c = R() < .5 ? wallC : [226, 230, 242], sc = R() < .3 ? [96, 168, 148] : hex(L.roof); if (!ok(x, y, .4)) return;
      for (let z = H - .4; z < z1; z += .125) slab(x, y, f.a, w, w, z, c, z > z1 - .35 ? 1.12 : .9); glow(() => { for (const s of [-1, 1]) for (let z = z1 - 2.1; z < z1 - .7; z += .125) { slab(x + Math.cos(f.a) * s * w * .5, y + Math.sin(f.a) * s * w * .5, f.a, .25, w * .42, z, [255, 206, 112]); slab(x - Math.sin(f.a) * s * w * .5, y + Math.cos(f.a) * s * w * .5, f.a, w * .42, .25, z, [255, 206, 112]); } });
      if (u === 'dome') dome(x, y, w * .62, z1, [236, 190, 76], 1.15); else for (let h = 0; h < sp; h += .125) { const k = (w + .7) * (1 - h / sp); slab(x, y, f.a, k, k, z1 + h, sc, .8 + .35 * h / sp); } const e = u === 'dome' ? w * .72 : sp - .3; cross(x, y, f.a, z1 + e, [255, 226, 150]); top(z1 + sp + 2);
      if (u === 'dome') { const q = spotIn(5); if (q) { const r = 4.6; for (let z = ridge - 3; z < ridge + .6; z += .125) disc(q[0], q[1], r, z, wallC, .95, 14); dome(q[0], q[1], r + .2, ridge + .6, [236, 190, 76], .9); cross(q[0], q[1], f.a, ridge + r * .9 + .6, [255, 236, 170]); } } }
    else { const q = spotIn(3) || [C.x, C.y], r = Math.min(5, Math.sqrt(b.a) * .2), m = inn(1.4); dome(q[0], q[1], r, H, [92, 176, 168], 1.05); glow(() => { for (let h = 0; h < 1; h += .125) slab(q[0], q[1], 0, .3, .3, H + r * 1.05 + h, [255, 220, 130]); }); for (let z = H - .3; z < H + 7; z += .125) disc(m[0], m[1], z > H + 5 && z < H + 5.5 ? 1.5 : .95, z, [236, 232, 220], z % 2 < .25 ? .8 : 1, 10); dome(m[0], m[1], 1, H + 7, [92, 176, 168], 1.5); top(H + 10); }
  }
  if (u === 'school' || u === 'gov' || u === 'fire' || u === 'post' || u === 'police' || u === 'library') { const s = f.L * .32, x = f.x + f.nx * 2.6 + Math.cos(f.a) * s, y = f.y + f.ny * 2.6 + Math.sin(f.a) * s; if (!solidAt(x, y) && offRoad(x, y, 1)) { flag(x, y, .15, 0, 8.5, STARS); top(9); } }
  if (u === 'school' && b.a > 500 || u === 'gov' && b.a > 260 && H < 24) { const q = ok(...inn(5), 2.2) ? inn(5) : spotIn(3), g = u === 'gov'; if (q) { for (let z = H; z < H + 2.6; z += .125) slab(q[0], q[1], f.a, 3.4, 3.4, z, g ? [232, 232, 238] : wallC, z > H + 2.2 ? 1.1 : .94); glow(() => { for (const [p, r] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let z = H + 1; z < H + 2; z += .125) slab(q[0] + p * 1.66, q[1] + r * 1.66, 0, r ? 1.1 : .25, r ? .25 : 1.1, z, [255, 236, 180]); });
    if (g) dome(q[0], q[1], 1.9, H + 2.6, [104, 176, 152], 1.1); else for (let h = 0; h < 2.2; h += .125) slab(q[0], q[1], f.a, 3.9 * (1 - h / 2.4), 3.9 * (1 - h / 2.4), H + 2.6 + h, [176, 70, 62], .85 + h * .12); top(H + 6); } }
  if (u === 'hospital' || u === 'police' && b.a > 400) { const q = spotIn(7); if (q && u === 'hospital') { const z = (b.roof.length && b.roof.some(l => l[1].some(p => inside(p, q[0], q[1]))) ? ridge : H) + .1; disc(q[0], q[1], 6.4, z, [64, 72, 104], 1, 24); for (let i = 0; i < 28; i++) { const a = i / 28 * 6.283; slab(q[0] + Math.cos(a) * 5.8, q[1] + Math.sin(a) * 5.8, a, .5, 1.4, z + .05, [240, 244, 252]); } for (const s of [-1, 1]) slab(q[0] + s * 1.7, q[1], 0, .9, 5, z + .06, [255, 255, 255]); slab(q[0], q[1], 0, 3, .9, z + .06, [255, 255, 255]); glow(() => { for (let i = 0; i < 8; i++) { const a = i * .785 + .3; slab(q[0] + Math.cos(a) * 6.5, q[1] + Math.sin(a) * 6.5, 0, .45, .45, z + .12, [255, 90, 80]); } }); } }
  if (u === 'police') edge(.5, [70, 120, 255], 1, H + .45, true);
  if (u === 'fire') { const q = ok(...inn(3), 1.8) ? [inn(3)[0] + Math.cos(f.a) * f.L * .3, inn(3)[1] + Math.sin(f.a) * f.L * .3] : spotIn(2); if (q && ok(q[0], q[1], 1)) { for (let z = H; z < H + 5; z += .125) slab(q[0], q[1], f.a, 3.2, 3.2, z, wallC, z > H + 4.5 ? 1.3 : .95); slab(q[0], q[1], f.a, 3.4, 3.4, H + 5, SNOWCAP); glow(() => { for (let h = 0; h < .5; h += .125) slab(q[0], q[1], 0, .7, .7, H + 5.1 + h, [255, 70, 60]); }); top(H + 6); } }
  if (u === 'rest' || u === 'cafe') { edge(.55, brand, 1, H + .4); glow(() => { for (const r of b.r) along([...r, r[0], r[1]], 1.7, (x, y, dx, dy, n) => slab(x - dy * .3, y + dx * .3, 0, .34, .34, H + .62, n % 3 ? [255, 216, 130] : u === 'cafe' ? [255, 240, 210] : [255, 150, 90])); }); }
  if (u === 'bar') { edge(.5, [70, 64, 96], 1, H + .4); edge(.24, brand, 1.1, H + .55, true); }
  if (u === 'fast') { for (let i = 0; i < 6; i++) edge(1.5 - i * .2, brand, .8 + i * .07, H + .1 + i * .125); edge(.28, [255, 236, 180], 1, H + .95, true); }
  if (u === 'gas' || u === 'grocery' || u === 'store' && b.a > 400 || u === 'post') { edge(.7, brand, .95, H + .4); }
  if (u === 'wash') { edge(.7, [90, 170, 240], 1, H + .4); edge(.24, [150, 230, 255], 1, H + .55, true); }
  if (u === 'canopy') { edge(.6, trim, 1, H + .4); edge(.22, [255, 246, 220], 1, H + .55, true); o.bulbs = true; }
  if (u === 'hotel') edge(.3, [255, 214, 140], 1, H + .5, true);
  if (u === 'museum' || u === 'library') { const q = spotIn(3.2), z = b.roof.length ? ridge : H; if (q) glow(() => { for (let h = 0; h < 2; h += .125) slab(q[0], q[1], f.a, 5 * (1 - h / 2.2), 5 * (1 - h / 2.2), z + h, u === 'museum' ? [150, 214, 255] : [255, 222, 150], h % .5 < .13 ? .5 : .9); }); }
  if (u === 'theatre') { const w = Math.min(f.L * .7, 15), [x, y] = inn(-.9); for (let z = 3.5; z < 5; z += .125) { const bulb = z < 3.8 || z > 4.65; slab(x, y, f.a, w, 2, z, [52, 34, 62], 1); glow(() => { for (let i = 0; i < w / .6; i++) if (bulb && (i + Math.round(z * 2)) % 2) slab(x + Math.cos(f.a) * (i * .6 - w / 2 + .3) + f.nx * .95, y + Math.sin(f.a) * (i * .6 - w / 2 + .3) + f.ny * .95, f.a, .34, .3, z, [255, 214, 110]); if (!bulb) slab(x + f.nx * .92, y + f.ny * .92, f.a, w - .8, .3, z, z % .5 < .2 ? [90, 60, 70] : [255, 246, 226]); }); } slab(x, y, f.a, w, 2, 5, SNOWCAP); }
  if (u === 'works' || u === 'lab') { const n = u === 'works' ? 1 + Math.floor(R() * 2) : Math.min(5, 1 + Math.floor(b.a / 900)), smoke = []; for (let i = 0; i < n; i++) { const q = spotIn(1.6); if (!q) continue; const z0 = b.roof.length && b.roof[0][1].some(p => inside(p, q[0], q[1])) ? ridge : H, hh = u === 'works' ? 6 + R() * 4 : 2.6 + R() * 1.6, r = u === 'works' ? 1.1 : .6; for (let z = 0; z < hh; z += .125) disc(q[0], q[1], r * (1 - z / hh * .22), z0 + z, u === 'works' ? z > hh - 2.2 ? Math.floor(z / .7) % 2 ? [210, 74, 66] : [232, 234, 242] : [150, 128, 124] : [176, 186, 206], z % .9 < .13 ? .85 : 1, 9); disc(q[0], q[1], r * .5, z0 + hh, [30, 30, 44]); smoke.push([q[0], q[1], z0 + hh]); top(z0 + hh + 4); } o.smoke = smoke;
    if (u === 'works') { const c = Math.cos(f.a), s = Math.sin(f.a), D = Math.sqrt(b.a) * .4; for (let v = -D; v < D; v += 4.5) for (let t = -D * 1.4; t < D * 1.4; t += 6) { const x = C.x + c * t - s * v, y = C.y + s * t + c * v; if (!ok(x, y, 3.2)) continue; for (let h = 0; h < 1.1; h += .125) slab(x - s * h * .6, y + c * h * .6, f.a, 5.7, 2.2 * (1 - h / 1.3), H + .1 + h, hex(L.roof), .9 + h * .2); glow(() => { if (R() < .6) slab(x + s * .95, y - c * .95, f.a, 5, .5, H + .5, [255, 214, 140], .8); }); } }
    if (/Plant|Botan|Hort/.test(b.n)) { const q = spotIn(4); if (q) glow(() => { for (let h = 0; h < 2.2; h += .125) slab(q[0], q[1], f.a, 9, 5 * (1 - h / 3), ridge + h, h % .55 < .13 ? [190, 200, 220] : [232, 120, 206], .85); }); } }
  if (u === 'barn') { const q = [C.x, C.y]; if (ok(q[0], q[1], 1)) { for (let h = 0; h < 1.7; h += .125) slab(q[0], q[1], f.a, h < 1.1 ? 1.5 : 1.9 * (1.9 - h), h < 1.1 ? 1.5 : 1.9 * (1.9 - h), ridge + h - .2, h < 1.1 ? [236, 238, 246] : [90, 95, 114]); } }
  if (u === 'office' && H > 15) { const q = spotIn(1.5); if (q) { for (let h = 0; h < 7; h += .15) slab(q[0], q[1], 0, h < 3 ? .5 : .28, h < 3 ? .5 : .28, ridge + h, [150, 158, 180]); glow(() => slab(q[0], q[1], 0, .6, .6, ridge + 7, [255, 70, 60])); top(ridge + 8); } }
  if (u === 'sport') for (let i = 0; i < 3; i++) edge(1.6 - i * .5, i % 2 ? [240, 244, 250] : [46, 140, 96], 1, H + .4 + i * .05);
  // the signs: a large one for a building with a single business, small ones along the walls where there are several
  o.signs = []; const one = b.signs.length === 1 && u !== 'mixed'; for (const [icon, x, y] of b.signs) { const w = one ? f : facing(b, x, y), id = Signs.id(icon); if (!w || id < 0) continue; const low = H < 8.5, off = low ? -.3 : .7, p = { x: w.x + w.nx * off, y: w.y + w.ny * off, z: low ? H + .6 : 4.1, id, big: one }; for (let k = 0; k < 6 && o.signs.some(q => Math.hypot(q.x - p.x, q.y - p.y) < 2.7); k++) { const d = (k % 2 ? -1 : 1) * 1.5 * (k + 1); p.x += Math.cos(w.a) * d; p.y += Math.sin(w.a) * d; } o.signs.push(p); }
  o.front = f; b.front = f;
}
function flushPart(S) {                               // send finished geometry to the graphics card in modest pieces
  if (!part || !flatF.length && !wall.length) return; const p = part, mk = (d, set) => { const b = buf(d); p.bufs.push(b); set(); };
  p.w = vao(() => mk(new Float32Array(wall), () => { attr(0, 2, gl.FLOAT, false, 16, 0); attr(1, 2, gl.FLOAT, false, 16, 8); }));
  p.f = vao(() => { mk(new Float32Array(flatF), () => attr(0, 3, gl.FLOAT, false, 0, 0)); mk(new Uint8Array(flatC), () => attr(1, 4, gl.UNSIGNED_BYTE, true, 0, 0)); });
  S.parts.push(p); for (const o of p.of) { buildings.push(o); S.made.push(o); } part = null;
}
function newPart() { if (!part) { part = { id: ++partId, bufs: [], of: [] }; wall = []; flatF = []; flatC = []; } return part; }
function raise(b) {
  newPart(); const look = Looks.look(b), o = { ...circle(b.r[0]), look, u: b.u, r: b.r, door: frontDoor(b), n: b.n, h: b.h, s: b.s, c: b.c, open: b.open, area: b.a, part, w0: wall.length / 4, f0: flatF.length / 3 };
  for (const r of b.r) ribbon(r, .45, (x, y, u, l) => wall.push(x, y, u, l));
  o.wn = wall.length / 4 - o.w0;
  const arena = b.n.includes('Breslin') || b.n.includes('Munn');
  if (arena || b.pit) {
    const c = arena ? hex(b.n.includes('Breslin') ? '#a9b6d6' : '#6f7da6') : hex(look.roof), n = b.roof.length;
    fill(b.r, b.h, c, .8);
    b.roof.forEach((L, i) => { for (const p of L[1]) {
      const steps = arena ? 2 : 2, up = i < n - 1 ? (b.roof[i + 1][0] - L[0]) / steps : .1;
      for (let k = 0; k < steps; k++) { fill(p, L[0] + k * up, c, (i % 2 ? .9 : 1.02)); }
      for (const r of p) ribbon(r, .3, (x, y, u, l) => fvert(x, y, L[0] + up * (steps - 1) + .01, i ? c : RIM, i ? l * 1.22 : 1));
      if (i === n - 1) fill(p, L[0] + up * steps, b.a > 260 ? c : SNOWCAP, b.a > 260 ? 1.14 : 1);
    } });
    if (!arena) roofDetail(b, look);
  } else if (b.k === 'solar') solar(b);
  else {
    const c = hex(b.s < 5 || b.s === 6 ? look.roof : TOP[b.s]); fill(b.r, b.h, c, 1);
    for (const r of b.r) ribbon(r, .42, (x, y) => fvert(x, y, b.h + .35, RIM, 1));
    b.roof.forEach((L, i) => { for (const p of L[1]) { fill(p, L[0], c, i === b.roof.length - 1 ? 1.12 : .62); if (i === b.roof.length - 1) for (const r of p) ribbon(r, .3, (x, y) => fvert(x, y, L[0] + .02, RIM, .82)); } });
    if (!b.open && b.a > 220 && b.s !== 8) rooftop(b, b.h + .05);
  }
  crown(b, look, o); o.fn = flatF.length / 3 - o.f0; part.of.push(o);
}
function* monument(m) {
  newPart(); const o = { ...circle(m.r.flat()), n: m.n, h: m.h + 8, landmark: true, area: 9e9, part, wn: 0, f0: flatF.length / 3 }, stadium = m.n === 'Spartan Stadium', out = [];
  if (stadium) segs(m.r[0], true, (a, b, c, d) => out.push([a, b, c, d]));
  for (let n = 0; n < m.layers.length; n++) { if (n % 12 === 11) yield; const L = m.layers[n];
    const t = hex(L[2]), e = hex(L[3]), next = m.layers[n + 1], gap = next && next[0] > L[0] ? Math.min(next[0] - L[0], 1) : .25;
    CODE = stadium ? 0 : L[4] ? 255 : 60;
    for (let k = 0; k < Math.max(1, Math.round(gap / .25)); k++) for (const p of L[1]) {
      const z = L[0] + k * .25; fill(p, z, t, 1);
      p.forEach((r, i) => ribbon(r, stadium ? .4 : i ? .2 : .45, (x, y, u, l) => {
        const nr = !stadium || out.some(q => { const c = closest(x, y, q); return Math.hypot(c[0] - x, c[1] - y) < 2.5; });
        // the scoreboards glow on the side that faces the field
        if (stadium && L[3] === '#0c1512') { const face = Math.abs(y - M.field.y) < Math.abs(circle(p[0]).y - M.field.y); CODE = face ? 255 : 0; fvert(x, y, z + .01, hex(!face ? '#2a3350' : n % 5 < 1 ? '#e8f4ff' : n % 5 < 3 ? '#58c890' : '#2f9068'), 1); CODE = 0; return; }
        fvert(x, y, z + .01, nr && !i ? e : t, nr && !i ? l * 1.05 : .72);
      }));
    }
    CODE = 128;
  }
  o.fn = flatF.length / 3 - o.f0; part.of.push(o);
}
function vao(set) { const v = gl.createVertexArray(); gl.bindVertexArray(v); set(); gl.bindVertexArray(null); return v; }
function buf(data, use) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use || gl.STATIC_DRAW); return b; }
function attr(i, n, type, norm, stride, off, div) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, stride, off); if (div) gl.vertexAttribDivisor(i, div); }
const QUAD = buf(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
const quad = () => { gl.bindBuffer(gl.ARRAY_BUFFER, QUAD); attr(0, 2, gl.FLOAT, false, 0, 0); };
const vQuad = vao(quad);
function sprVao(data, use) { let b; const v = vao(() => { quad(); b = buf(data, use); attr(1, 4, gl.FLOAT, false, 48, 0, 1); attr(2, 4, gl.FLOAT, false, 48, 16, 1); attr(3, 4, gl.FLOAT, false, 48, 32, 1); }); return { v, b }; }

/* ---------- sprite slices: trees, cars, wheels, and two plain shapes for props and smoke ---------- */
const TREE = 14, KINDS = 4, WHEELN = 12, OFF = { wheel: TREE * KINDS, veh: {} };
OFF.dot = OFF.wheel + WHEELN; OFF.sq = OFF.dot + 1; OFF.blob = OFF.dot + 2; let LAYERS = OFF.dot + 3; for (const id in CARS) { OFF.veh[id] = LAYERS; LAYERS += SHAPE[id].layers * SHAPE[id].seg; } OFF.rail = {}; for (const k in Trains.KINDS) { OFF.rail[k] = LAYERS; LAYERS += Trains.LAYERS[k] * 2; }
const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, TEX, TEX, LAYERS);
for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
const putLayer = (i, d) => { gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, TEX, TEX, 1, gl.RGBA, gl.UNSIGNED_BYTE, d); };
const EMPTY = new Uint8Array(TEX * TEX * 4);
function layer(fn) { const d = new Uint8Array(TEX * TEX * 4); for (let j = 0; j < TEX; j++) for (let i = 0; i < TEX; i++) { const c = fn((i + .5) / TEX * 2 - 1, (j + .5) / TEX * 2 - 1, i, j); if (c) d.set([c[0], c[1], c[2], 255], (j * TEX + i) * 4); } return d; }
putLayer(OFF.dot, layer((x, y) => x * x + y * y < 1 && [255, 255, 255])); putLayer(OFF.sq, layer(() => [255, 255, 255]));
putLayer(OFF.blob, layer((x, y, i, j) => Math.hypot(x, y) < .90 + .06 * Math.sin(Math.atan2(y, x) * 5 + 1) - (rnd(i >> 3, j >> 3, 2) > .7 ? .12 : 0) && [255, 255, 255].map(v => v * (rnd(i >> 2, j >> 2, 9) > .6 ? .84 : 1))));
for (const id in CARS) for (let g = 0; g < SHAPE[id].seg; g++) carLayers(id, '#ffffff', false, true, g).forEach((L, i) => putLayer(OFF.veh[id] + g * SHAPE[id].layers + i, new Uint8Array(L.buffer)));
for (const k in Trains.KINDS) for (const g of [0, 1]) Trains.slices(k, g).forEach((d, i) => putLayer(OFF.rail[k] + g * Trains.LAYERS[k] + i, d));
wheelLayers('models').forEach((L, i) => i < WHEELN && putLayer(OFF.wheel + i, new Uint8Array(L.buffer)));
function growTrees() {
const leaves = Sky.LEAVES[sky.season];
if (leaves) for (let kind = 0; kind < 3; kind++) for (let k = 0; k < TREE; k++) { const t = (k + .5) / TREE, [lo, mid, hi] = leaves[kind]; putLayer(kind * TREE + k, layer((x, y, i, j) => {      // a trunk, then a round crown made of clumps
  const r = Math.hypot(x, y), a = Math.atan2(y, x); if (t < .28) return r < .10 ? [84, 64, 62] : null; const u = (t - .28) / .72, R = (.74 - kind * .05) * Math.sqrt(Math.max(.03, 1 - (u * 1.55 - .55) ** 2)) * (1 + .09 * Math.sin(a * 5 + kind * 2 + k * .5) + .05 * Math.sin(a * 9 + k)); if (r > R) return null;
  const n = rnd(i >> 2, j >> 2, kind * 20 + (k >> 1)), e = rnd(i >> 1, j >> 1, k + 40); if (r > R - .1 && e < .35) return null; return n * .55 + e * .2 + u * .45 > .78 ? hi : n * .5 + u * .6 > .42 ? mid : lo;
})); }
else for (let kind = 0; kind < 3; kind++) {                // bare winter trees: branches that climb outwards
  const br = []; for (let i = 0; i < 11; i++) { const a = i * 2.4 + rnd(kind, i, 1), h = .22 + rnd(kind, i, 2) * .4, r = .42 + rnd(kind, i, 3) * .45, t = Math.min(1, h + .3 + rnd(kind, i, 4) * .35); br.push([a, h, r, t]); for (const s of [-.55, .5]) br.push([a + s * .8, h + (t - h) * .4, r * .88, t, a, r * .4]); }
  for (let k = 0; k < TREE; k++) { const t = (k + .5) / TREE; putLayer(kind * TREE + k, layer((x, y, i, j) => {
    let on = Math.hypot(x, y) < .10 * (1 - t) + .02;
    for (const [a, h, r, e, a0, r0] of br) { if (t < h || t > e + .04) continue; const q = (t - h) / (e - h), bx = a0 === undefined ? 0 : Math.cos(a0) * r0, by = a0 === undefined ? 0 : Math.sin(a0) * r0, px = bx + (Math.cos(a) * r - bx) * q, py = by + (Math.sin(a) * r - by) * q; if (Math.hypot(x - px, y - py) < .07 - .03 * q) on = true; }
    if (!on) return null; return rnd(i >> 1, j >> 1, k) > .72 ? [190, 202, 226] : t < .4 ? [74, 58, 66] : [98, 78, 84];
  })); }
}
for (let k = 0; k < TREE; k++) { const t = (k + .5) / TREE, tier = (t * 4) % 1; putLayer(3 * TREE + k, layer((x, y, i, j) => {      // snowy pines in four tiers
  const r = Math.hypot(x, y), R = k < 2 ? .1 : (1 - t) * .55 + .10 + (1 - tier) * .16; if (r > R - (rnd(i >> 2, j >> 2, k) > .6 ? .06 : 0)) return null;
  if (k < 2) return [70, 54, 60]; return tier > .55 && r > R - .30 ? (leaves ? [74, 122, 92] : [206, 218, 238]) : r > R - .1 ? [34, 62, 70] : [48, 88, 88];
})); }
}
growTrees();
const CH = 96;
function* plant(S) {                                  // trees, in blocks that can be skipped when out of view
  const chunks = new Map(); let n = 0;
  for (const t of S.trees) { if (high.lifted(t[0], t[1], .8) || RAIL.gap(t[0], t[1]) < 3 || PENNY && Penny.nearSign(PENNY, t[0], t[1])) continue; const k = Math.floor(t[0] / CH) + ',' + Math.floor(t[1] / CH); let c = chunks.get(k); if (!c) chunks.set(k, c = { x: (Math.floor(t[0] / CH) + .5) * CH, y: (Math.floor(t[1] / CH) + .5) * CH, t: [] }); c.t.push(t); }
  for (const c of chunks.values()) {
    const N = TREE * 3, d = new Float32Array(c.t.length * N * 12); let w = 0;
    for (const [x, y, con, sc] of c.t) {
      const q = rnd(x, y, 3), kind = con ? 3 : Math.floor(q * 2.99), H = (con ? 7.6 : 6.6) * sc, size = (con ? 5.4 : 7.6) * sc, a = Math.floor(q * 4) * 1.5708;
      for (let i = 0; i < N; i++) { const l = .82 + .3 * i / N; d[w] = x; d[w + 1] = y; d[w + 2] = i / N * H + .1; d[w + 3] = a; d[w + 4] = d[w + 5] = size; d[w + 6] = kind * TREE + Math.floor(i / 3); d[w + 7] = .12; d[w + 8] = d[w + 9] = d[w + 10] = l; d[w + 11] = 1; w += 12; }
      const o = { x, y, r: (con ? .45 : .35) * sc, seen: 0, pine: con ? sc : 0 }, k = cellOf(o); if (!trunks.has(k)) trunks.set(k, []); trunks.get(k).push(o); S.rec.push(trunks, k, o);
    }
    const v = sprVao(d); S.chunks.push({ x: c.x, y: c.y, n: w / 12, v: v.v, b: v.b }); yield;
  }
}
const MAXS = 26000, sprBuf = new Float32Array(12 * MAXS), vSpr = sprVao(sprBuf, gl.DYNAMIC_DRAW);
const MAXL = 1500, litBuf = new Float32Array(8 * MAXL); let litB;
const vLit = vao(() => { quad(); litB = buf(litBuf, gl.DYNAMIC_DRAW); attr(1, 4, gl.FLOAT, false, 32, 0, 1); attr(2, 4, gl.FLOAT, false, 32, 16, 1); });
const MAXM = 5000, marks = new Float32Array(18 * MAXM); let markB, markN = 0;
const vMark = vao(() => { markB = buf(marks, gl.DYNAMIC_DRAW); attr(0, 3, gl.FLOAT, false, 0, 0); });

/* ---------- signs: small pictures that always face the camera, drawn on whole art pixels ---------- */
const signTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, signTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, Signs.sheet()); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
const pSign = prog(`layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec2 b; uniform vec2 uF; uniform float uM; out vec2 t; flat out float n;
  void main(){ vec4 r=proj(a.xy,a.z); vec2 c=floor(r.xy*uF*.5), s=vec2(q.x-.5,q.y)*16.*a.w; gl_Position=vec4((c+s)/uF*2.,1.-2.*(a.z+q.y*16.*a.w/uM+${ZLOW}.)/${ZMAX}.,1.); t=vec2(q.x,1.-q.y); n=b.x; }`,
  `in vec2 t; flat in float n; uniform sampler2D uX; uniform float uN; out vec4 o; void main(){ ivec2 p=ivec2(min(t*16.,15.)); vec4 k=texelFetch(uX,ivec2(int(n+.5)*16+p.x,p.y),0); if(k.a<.5) discard; bool face=p.x>0&&p.x<15&&p.y>0&&p.y<15; o=vec4(k.rgb,face&&uN>.35?1.:.5); }`);
const MAXG = 400, signBuf = new Float32Array(6 * MAXG); let signB, gn = 0; const vSign = vao(() => { quad(); signB = buf(signBuf, gl.DYNAMIC_DRAW); attr(1, 4, gl.FLOAT, false, 24, 0, 1); attr(2, 2, gl.FLOAT, false, 24, 16, 1); });
const sign = (x, y, z, id, big) => { if (gn < MAXG) signBuf.set([x, y, z, Math.max(1, Math.round(ppm * (big ? 2.7 : 1.6) / 16)), id, 0], gn++ * 6); };
function drawSigns(vis, seen) {
  if (ppm > 3.5) for (const b of vis) if (b.signs) for (const s of b.signs) if ((s.big || ppm > 5) && seen(s.x, s.y, 3, s.z + 3)) { sign(s.x, s.y, s.z, s.id, s.big); if (s.big) lamp(s.x + sr * 2, s.y - cr * 2, 0, 0, 8, .34 * air.night, .28 * air.night, .2 * air.night); }
  if (!gn) return; setCam(pSign); gl.uniform2f(pSign.u.uF, FW, FH); gl.uniform1f(pSign.u.uM, ppm * KZ); gl.uniform1f(pSign.u.uN, air.night); gl.uniform1i(pSign.u.uX, 0); gl.bindTexture(gl.TEXTURE_2D, signTex); gl.bindVertexArray(vSign); gl.bindBuffer(gl.ARRAY_BUFFER, signB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, signBuf, 0, gn * 6); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, gn); gn = 0;
}
function drawSmoke(vis) {                             // chimneys: each puff's place follows from the time, so nothing needs remembering
  for (const b of vis) if (b.smoke) for (const [x, y, z] of b.smoke) for (let i = 0; i < 7; i++) { const t = (clock * .22 + i / 7 + x * .01) % 1, r = 1 + t * 3.2, w = .62 + .2 * t; if (sn < MAXS - 1500) spr(x + t * 5 + Math.sin(t * 7 + i) * .5, y + t * 1.5, z + .3 + t * 7, i, r, r, OFF.blob, 0, w, w, w + .07, (1 - t) * .8); }
}

/* ---------- ground tiles, painted once per zoom level at exactly one texel per art pixel ---------- */
const PPMS = [14, 10, 8, 6, 4, 3], SPAN = 64, tiles = new Map(); let stamp = 0;
function tile(ppm, i, j, make, odd, S, layer) {             // odd: the camera faces east or west, so x is the squashed axis
  const k = ppm + (odd ? 'x' : ':') + i + ',' + j + (layer || ''); let t = tiles.get(k);
  if (!t && make) {
    t = { x: gl.createTexture(), u: stamp }; gl.bindTexture(gl.TEXTURE_2D, t.x);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer ? Ground.paintLift(SPAN * ppm * (odd ? GY : 1), SPAN * ppm * (odd ? 1 : GY), i * SPAN, j * SPAN, SPAN, layer === 'b') : Ground.paint(SPAN * ppm * (odd ? GY : 1), SPAN * ppm * (odd ? 1 : GY), i * SPAN, j * SPAN, SPAN, S));
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    tiles.set(k, t);
    if (tiles.size > 190) { let old = null, ok; for (const [q, v] of tiles) if (v !== t && (!old || v.u < old.u)) { old = v; ok = q; } gl.deleteTexture(old.x); tiles.delete(ok); }
  }
  if (t) t.u = stamp; return t;
}

/* ---------- bridges, ramps and trenches: surfaces, sides and railings, in blocks the size of a ground tile ---------- */
const liftCells = new Map(), blocks = new Map();
for (const L of high.lifts) { const m = L.W / 2 + 1; for (let k = 0; k < L.z.length - 1; k++) { const x = [L.p[k * 2], L.p[k * 2 + 2]], y = [L.p[k * 2 + 1], L.p[k * 2 + 3]]; for (let i = Math.floor((Math.min(...x) - m) / SPAN); i <= Math.floor((Math.max(...x) + m) / SPAN); i++) for (let j = Math.floor((Math.min(...y) - m) / SPAN); j <= Math.floor((Math.max(...y) + m) / SPAN); j++) { const q = i + ',' + j; if (!liftCells.has(q)) liftCells.set(q, { i, j, seg: [], side: [], far: [] }); liftCells.get(q).seg.push([L, k]); } }
  for (const S of L.sides) { const cell = (i, j) => { const q = i + ',' + j; if (!liftCells.has(q)) liftCells.set(q, { i, j, seg: [], side: [], far: [] }); return liftCells.get(q); }, i0 = Math.floor((S.a[0] + S.b[0]) / 2 / SPAN), j0 = Math.floor((S.a[1] + S.b[1]) / 2 / SPAN); cell(i0, j0).side.push([L, S]); if (S.bank) { const all = [S.a, S.b, ...S.bank], X = all.map(p => p[0]), Y = all.map(p => p[1]); for (let i = Math.floor(Math.min(...X) / SPAN); i <= Math.floor(Math.max(...X) / SPAN); i++) for (let j = Math.floor(Math.min(...Y) / SPAN); j <= Math.floor(Math.max(...Y) / SPAN); j++) if (i !== i0 || j !== j0) cell(i, j).far.push(S); } } }
function dropLifts() { for (const b of blocks.values()) for (const v of b.all) { gl.deleteBuffer(v.b); gl.deleteVertexArray(v.v); } blocks.clear(); }
function liftBlock(q, cell) {
  let B = blocks.get(q); if (B) return B; const deck = { g: [], a: [], b: [] }, side = [], hole = [], dark = [], cast = [], cap = WHITE() ? [.80, .86, .97] : [.66, .66, .70], wall = [.52, .52, .58], steel = [.62, .66, .76];
  const quad = (A, B, C, D, c, l) => { for (const [p, m] of [[A, l], [B, l], [C, l], [A, l], [C, l], [D, l]]) side.push(p[0], p[1], p[2], ...c.map(v => v * m)); };
  const up = (ax, ay, bx, by, za0, zb0, za1, zb1, c) => { const l = Math.hypot(bx - ax, by - ay) || 1; quad([ax, ay, za0], [bx, by, zb0], [bx, by, zb1], [ax, ay, za1], c, .80 + .24 * Math.abs(((by - ay) * SUN[0] - (bx - ax) * SUN[1]) / l)); };
  const box = (x, y, r, z0, z1, c) => { for (const [a, b, d, e] of [[-r, -r, r, -r], [r, -r, r, r], [r, r, -r, r], [-r, r, -r, -r]]) up(x + a, y + b, x + d, y + e, z0, z0, z1, z1, c); quad([x - r, y - r, z1], [x + r, y - r, z1], [x + r, y + r, z1], [x - r, y + r, z1], c, 1.15); };
  for (const [L, k] of cell.seg) {
    const c = [k, k + 1].map(j => [-1, 1].map(s => [L.p[j * 2] + L.nx[j] * s * L.half[j], L.p[j * 2 + 1] + L.ny[j] * s * L.half[j], L.z[j]])), six = [c[0][0], c[0][1], c[1][1], c[0][0], c[1][1], c[1][0]];
    const shade = z => { let m = 1; const x = (L.p[k * 2] + L.p[k * 2 + 2]) / 2, y = (L.p[k * 2 + 1] + L.p[k * 2 + 3]) / 2; high.on(x, y, -1, (o, oz) => { if (oz > z + 3) m = .62; }); return m; }, m = shade((L.z[k] + L.z[k + 1]) / 2), e = L.lay > 0 ? .03 : .012;
    const gx = L.p[k * 2 + 2] - L.p[k * 2], gy = L.p[k * 2 + 3] - L.p[k * 2 + 1], span_ = Math.hypot(gx, gy) || 1, lap = L.tip ? [L.tip[k] ? -.15 / span_ : 0, L.tip[k + 1] ? .15 / span_ : 0] : [0, 0];      // pieces that carry on overlap by a hair, so no pixel slips through
    for (const p of six) { const o = lap[c[1].includes(p) ? 1 : 0]; deck[L.lay > 0 ? 'b' : 'a'].push(p[0] + gx * o, p[1] + gy * o, p[2] + e, m); if (!(L.lay > 0) && (L.z[k] < 0 || L.z[k + 1] < 0)) hole.push(p[0], p[1]); if (p[2] > .3) cast.push(p[0], p[1], p[2]); else if (L.z[k] > .3 || L.z[k + 1] > .3) cast.push(p[0], p[1], 0); if (L.lay > 0 && L.z[k] > .6 && L.z[k + 1] > .6) dark.push(p[0], p[1], .5); }
  }
  const slope = (S, ground) => { const [C, D] = S.bank, ux = S.b[0] - S.a[0], uy = S.b[1] - S.a[1], l = Math.hypot(ux, uy) || 1, lit = .90 + .16 * (-uy / l * S.s * SUN[0] + ux / l * S.s * SUN[1]); for (const p of [[...S.a, S.za], [...S.b, S.zb], D, [...S.a, S.za], D, C]) { deck.g.push(p[0], p[1], p[2] + .005, lit); if (ground) hole.push(p[0], p[1]); } };
  for (const S of cell.far) slope(S, false);           // a bank that reaches into this tile from the next one
  for (const [L, S] of cell.side) {
    if (L.rail) continue;                            // the railroad's bridges are drawn by drawUnder
    const [ax, ay] = S.a, [bx, by] = S.b, { za, zb } = S, ux = bx - ax, uy = by - ay, l = Math.hypot(ux, uy) || 1, nx = uy / l * S.s, ny = -ux / l * S.s, slab = L.foot ? .3 : .9;      // n points outwards
    if (S.bank) slope(S, true);
    else if (S.deep) { if (!S.join) { const t = S.roof < 1 ? S.roof - .9 : 0; up(ax, ay, bx, by, za, zb, za * .5 + t * .5, zb * .5 + t * .5, wall.map(v => v * .72)); up(ax, ay, bx, by, za * .5 + t * .5, zb * .5 + t * .5, t, t, wall); } }
    else if (za > 0 || zb > 0) up(ax, ay, bx, by, L.lay > 0 ? Math.max(0, za - slab) : 0, L.lay > 0 ? Math.max(0, zb - slab) : 0, za, zb, L.foot && !L.stone ? [.44, .33, .25] : wall); else if (L.lay > 0 && L.open) up(ax, ay, bx, by, -slab, -slab, 0, 0, wall);
    if (S.bank && za < -.6 && zb < -.6) { up(ax, ay, bx, by, za + .35, zb + .35, za + .75, zb + .75, steel); up(ax, ay, bx, by, za + .75, zb + .75, za + .82, zb + .82, cap); box(ax, ay, .1, za, za + .7, wall); }
    if (!S.rail) continue; if (S.bank) { const [C, D] = S.bank; for (const [z0, z1] of [[.45, .55], [.95, 1.05]]) { up(C[0], C[1], D[0], D[1], z0, z0, z1, z1, steel); quad([C[0], C[1], z1], [D[0], D[1], z1], [D[0] - nx * .12, D[1] - ny * .12, z1], [C[0] - nx * .12, C[1] - ny * .12, z1], cap, 1); } box(C[0], C[1], .09, 0, 1, steel); continue; } const ta = S.deep ? 0 : za, tb = S.deep ? 0 : zb, t = L.foot ? .12 : .32, in_ = (d, z, e) => [e ? bx - nx * d : ax - nx * d, e ? by - ny * d : ay - ny * d, (e ? tb : ta) + z];
    const bar = (z0, z1, c, c2) => { up(ax, ay, bx, by, ta + z0, tb + z0, ta + z1, tb + z1, c); up(ax - nx * t, ay - ny * t, bx - nx * t, by - ny * t, ta + z0, tb + z0, ta + z1, tb + z1, c); quad(in_(0, z1, 0), in_(0, z1, 1), in_(t, z1, 1), in_(t, z1, 0), c2, 1); };
    if (L.foot && !L.stone) { bar(.85, 1, [.50, .38, .29], cap); bar(.4, .48, [.50, .38, .29], [.50, .38, .29]); box(ax, ay, .09, ta, ta + 1, [.42, .32, .25]); } else if (L.rank === 5 || S.deep) bar(0, .85, [.60, .60, .66], cap); else { bar(0, .4, [.60, .60, .66], cap); bar(.82, .94, steel, steel); box(ax - nx * .16, ay - ny * .16, .1, ta + .4, ta + .9, steel); }
  }
  for (const [L, k] of cell.seg) if (L.open && !L.foot && L.z[k] > 3.4 && k % 4 === 2) for (const s of [-1, 1]) {      // columns, wherever they do not stand in the road below
    const x = L.p[k * 2] + L.nx[k] * s * L.W * .3, y = L.p[k * 2 + 1] + L.ny[k] * s * L.W * .3; if (Math.floor(x / SPAN) !== cell.i || Math.floor(y / SPAN) !== cell.j || at(roadCells, x, y).some(e => { const p = closest(x, y, e); return e[4].lift !== L && Math.abs(rise(e, p) - L.z[k]) > 3 && Math.hypot(x - p[0], y - p[1]) < e[4].w / 2 + 1; })) continue; box(x, y, .55, 0, L.z[k] - .5, [.50, .50, .56]); }
  const mk = (d, set) => { if (!d.length) return null; let b; const v = vao(() => { b = buf(new Float32Array(d)); set(); }); const o = { v, b, n: 0 }; B.all.push(o); return o; }; B = { all: [] };
  for (const q of ['g', 'a', 'b']) if ((B[q] = mk(deck[q], () => attr(0, 4, gl.FLOAT, false, 0, 0)))) B[q].n = deck[q].length / 4;
  if ((B.side = mk(side, () => { attr(0, 3, gl.FLOAT, false, 24, 0); attr(1, 3, gl.FLOAT, false, 24, 12); }))) B.side.n = side.length / 6;
  if ((B.hole = mk(hole, () => attr(0, 2, gl.FLOAT, false, 0, 0)))) B.hole.n = hole.length / 2;
  for (const [q, d] of [['dark', dark], ['cast', cast]]) if ((B[q] = mk(d, () => attr(0, 3, gl.FLOAT, false, 0, 0)))) B[q].n = d.length / 3;
  blocks.set(q, B); return B;
}
let liftsSeen = [];
function drawLifts(seen, odd, budget) {
  liftsSeen = []; for (const [q, c] of liftCells) if (seen((c.i + .5) * SPAN, (c.j + .5) * SPAN, SPAN * .71 + 3, 8)) liftsSeen.push([c, liftBlock(q, c)]);
  gl.enable(gl.DEPTH_TEST); if (!liftsSeen.length) { gl.depthFunc(gl.LEQUAL); return; }
  gl.depthFunc(gl.ALWAYS); setCam(pHole); gl.uniform3fv(pHole.u.uK, hex(Ground.C.snowDeep).map(v => v / 290)); for (const [, b] of liftsSeen) if (b.hole) { gl.bindVertexArray(b.hole.v); gl.drawArrays(gl.TRIANGLES, 0, b.hole.n); } gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); setCam(pMark); for (const [, b] of liftsSeen) if (b.dark) { gl.bindVertexArray(b.dark.v); gl.drawArrays(gl.TRIANGLES, 0, b.dark.n); } gl.depthMask(true); gl.disable(gl.BLEND);
  setCam(pDeck); gl.uniform1i(pDeck.u.uX, 0); for (const q of ['g', 'a', 'b']) for (const [c, b] of liftsSeen) if (b[q]) { const S = q === 'g' && sectorAt((c.i + .5) * SPAN, (c.j + .5) * SPAN), t = q === 'g' ? tile(ppm, c.i, c.j, S && S.ground, odd, S) : tile(ppm, c.i, c.j, true, odd, null, q); if (!t) continue; gl.bindTexture(gl.TEXTURE_2D, t.x); gl.uniform3f(pDeck.u.uT, c.i * SPAN, c.j * SPAN, SPAN); gl.bindVertexArray(b[q].v); gl.drawArrays(gl.TRIANGLES, 0, b[q].n); }
  setCam(pSide); for (const [, b] of liftsSeen) if (b.side) { gl.bindVertexArray(b.side.v); gl.drawArrays(gl.TRIANGLES, 0, b.side.n); }
}
/* Where streets go under the railroad. Small enough to build again every frame, so that Big Penny can look at you */
const artB = gl.createBuffer(), vArt = vao(() => { gl.bindBuffer(gl.ARRAY_BUFFER, artB); attr(0, 3, gl.FLOAT, false, 28, 0); attr(1, 4, gl.FLOAT, false, 28, 12); }), artOf = new Map();
const score19 = (() => { try { return Penny.read(localStorage.getItem('michigan-driver-penny')); } catch (e) { return Penny.read(); } })(); let chompT = -99;
function drawUnder(seen) {
  for (const u of high.under) { if (!seen(u.x, u.y, 24, 8)) continue; let a = artOf.get(u); const snow = WHITE(); if (!a || u === PENNY || a.snow !== snow) { a = { snow, d: new Float32Array(Penny.art(u, { clock, you: car, chomp: clock - chompT, count: score19, snow })) }; artOf.set(u, a); }
    setCam(pArt); gl.bindVertexArray(vArt); gl.bindBuffer(gl.ARRAY_BUFFER, artB); gl.bufferData(gl.ARRAY_BUFFER, a.d, gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLES, 0, a.d.length / 7); }
}
const keepPenny = () => { try { localStorage.setItem('michigan-driver-penny', JSON.stringify(score19)); } catch (e) { /* private mode */ } };
function munch(o, mineToo) {                           // something tall met a low bridge. It costs nothing but pride
  const u = high.under.find(q => Math.hypot(q.x - o.x, q.y - o.y) < 40); if (!u) return; const fx = o.x + Math.cos(o.h) * CARS[o.kind].length * .45, fy = o.y + Math.sin(o.h) * CARS[o.kind].length * .45, near = Math.hypot(o.x - car.x, o.y - car.y) < 90;
  if (u === PENNY) { score19.year++; score19.all++; chompT = clock; keepPenny(); } if (!near) return;
  burst({ x: fx, y: fy }, { r: 2.6, h: 3, bits: ['#f4f1ea', '#d8d4cc', '#e8683e', '#9a9aa6'] }, 9); for (let i = 0; i < 9; i++) puff(fx + (Math.random() - .5) * 3, fy + (Math.random() - .5) * 2, .05, 1.1); thump(190, .5, .5 * (mineToo ? 1 : loud(o))); thump(900, .16, .3 * (mineToo ? 1 : loud(o)));
  if (u !== PENNY) return; if (mineToo) { jolt(.6); award(300, 'MUNCHED! No. ' + score19.all, fx, fy - 9, true); } else shout({ id: 'penny' + score19.all, x: fx, y: fy - 7, e: 0 }, 'CHOMP! No. ' + score19.all);
}
let bitT = -99; function low(hit) {                    // the player's own roof
  const c = CARS[carId]; if (hit < 1.5 || clock - bitT < 3 || car.air || onFoot()) return; for (const u of high.under) if (c.height > u.clear && Math.hypot(u.x - car.x, u.y - car.y) < 30 && Math.abs((car.e || 0) - u.z) < 2.5) { const d = Math.abs(-(car.x - u.x) * Math.sin(u.h) + (car.y - u.y) * Math.cos(u.h)) - u.w / 2 - c.length / 2; if (d < 1.2) { bitT = clock; munch({ x: car.x, y: car.y, h: car.h, kind: carId }, true); } }
}
function shadeLifts(seen, dx, dy) { setCam(pShade); gl.uniform3f(pShade.u.uD, dx, dy, 1); for (const [, b] of liftsSeen) if (b.cast) { gl.bindVertexArray(b.cast.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, b.cast.n, 1); } }

/* ---------- places ---------- */
const START = M.places.flatMap(([group, list]) => list.map(s => ({ label: s.l, group, lane: /Beaumont|statue|Rock|Zoo/.test(s.l) ? 0 : 1, b: { x: s.x, y: s.y, rad: s.rad, h: s.h } })));
START.splice(START.findIndex(s => s.group !== START[0].group), 0, { label: 'Alumni Memorial Chapel', group: START[0].group, lane: 1, home: true, b: { x: 571, y: 205, rad: 20, h: 9 } });
/* ---------- up and down ---------- */
const born = (x, y, h, e) => { const s = newState(x, y, h); s.e = e === undefined ? high.level(x, y) : e; return s; };
function settle(s, dt) {                              // keep the car on the surface below it, or let it leave the ground
  if (CARS[carId].boat && !(s.e > 1)) { s.e = s.climb = 0; return; }      // the river runs under every bridge
  if (s.e === undefined) s.e = high.level(s.x, s.y); const f = high.floor(s.x, s.y, s.e + (s.z || 0)), d = s.e - f, climb = -d / dt; s.e = f; if (s.air) { s.z += d; s.climb = 0; return; }
  if (d > .5) { s.air = true; s.airT = 0; s.z = (s.z || 0) + d; s.vz = 0; s.climb = 0; return; }
  if (Math.abs(climb) > 7) { s.climb = 0; return; } const up = s.climb || 0; s.climb = up + (climb - up) * .12; if (!onFoot() && up - climb > 2.6 && Math.hypot(s.vx, s.vy) > 20) { s.air = true; s.airT = 0; s.z = .03; s.vz = Math.min(6, up - climb); s.climb = 0; }      // over the crest too fast
}
const sinkTo = (o, dt) => { const f = o.kind && CARS[o.kind].boat && !(o.e > 1) ? 0 : high.floor(o.x, o.y, o.e || 0); o.e = (o.e || 0) > f ? Math.max(f, o.e - 11 * dt) : f; };
function onRoad(x, y, minRank) {
  let best = null, bd = 1e9;
  for (const r of Ground.roads) if (r.rank >= minRank) segs(r.p, false, (a, b, c, d) => { if (Math.hypot(c - a, d - b) < 4) return; const p = closest(x, y, [a, b, c, d]), q = Math.hypot(x - p[0], y - p[1]); if (q < bd) { bd = q; best = [p[0], p[1], Math.atan2(d - b, c - a), r]; } });
  const [px, py, h, r] = best, o = r.one || r.rank < 1 ? 0 : r.w / 4;      // keep right on two-way streets
  return born(px + Math.sin(h) * o, py - Math.cos(h) * o, h, r.lift ? high.level(px, py) : 0);
}

/* ---------- lamps, signals and window light ---------- */
function addLamp(x, y, small) { if (CUR.k === ZOOSEC && zooClear.some(F => Math.hypot(F.x - x, F.y - y) < 6)) return;
  if (!own(x, y) || high.lifted(x, y, .5)) return; const a = Math.floor(x / 11), b = Math.floor(y / 11); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (CUR.lit.has(key(a + i, b + j))) return;
  for (const e of at(roadCells, x, y)) { const p = closest(x, y, e); if (Math.hypot(x - p[0], y - p[1]) < e[4].w / 2 + .5) return; }
  for (const e of at(edges, x, y)) { const p = closest(x, y, e); if (Math.hypot(x - p[0], y - p[1]) < 1.5) return; }
  if (solidAt(x, y)) return; CUR.lit.add(key(a, b)); CUR.lampSpots.push({ x, y, small });
}
function solidAt(x, y) { const l = CUR.solid.get(key(Math.floor(x / CELL), Math.floor(y / CELL))); return !!l && l.some(b => x > b.bb[0] && x < b.bb[2] && y > b.bb[1] && y < b.bb[3] && inside([b.r], x, y)); }
const own = (x, y) => x >= CUR.x0 && x < CUR.x0 + SZ && y >= CUR.y0 && y < CUR.y0 + SZ;
function along(p, gap, fn) { let d = gap / 2, n = 0; segs(p, false, (a, b, c, e) => { const L = Math.hypot(c - a, e - b); while (d < L) { fn(a + (c - a) * d / L, b + (e - b) * d / L, (c - a) / L, (e - b) / L, n++); d += gap; } d -= L; }); }
const signals = M.signals.map(([x, y], i) => { let h = 0, w = 8; for (const e of at(roadCells, x, y)) { const p = closest(x, y, e); if (Math.hypot(x - p[0], y - p[1]) < 3 && e[4].rank) { h = Math.atan2(e[3] - e[1], e[2] - e[0]); w = e[4].w; } } const o = w / 2 + 1.2; return { x: x + Math.sin(h) * o, y: y - Math.cos(h) * o, e: high.level(x, y), i }; });
const net = TrafficNet(M, CARS);

/* ---------- things to hit ----------
   Everything loose lives in one grid. Small things burst; parked cars get shoved. */
const KIND = {
  cone: { r: .35, pts: 10, cost: .004, bits: ['#ff8a3c', '#ffffff'], h: .8 }, trash: { r: .45, pts: 25, cost: .015, bits: ['#3f6a5c', '#c8d4ec', '#d8b060'], h: 1.1 },
  bush: { r: .7, pts: 15, cost: .02, bits: ['#3f6f62', '#2f5650', '#e4ecfa'], h: 1 }, bank: { r: 1.1, pts: 10, cost: .025, bits: ['#e8f0ff', '#c6d4f0'], h: .8, snow: 1 },
  snowman: { r: .6, pts: 100, cost: .02, bits: ['#ffffff', '#dfe9fb', '#ff9040', '#2a2c40'], h: 2, snow: 1 }, bench: { r: .8, pts: 40, cost: .03, bits: ['#a8744c', '#7c5238'], h: .7 },
  sign: { r: .3, pts: 25, cost: .01, bits: ['#d84a50', '#ffffff', '#8890a8'], h: 2.2 }, hydrant: { r: .4, pts: 75, cost: .04, bits: ['#ffc040', '#d89020'], h: 1.2 },
  leaves: { r: 1, pts: 15, cost: .012, bits: ['#c8632e', '#d09a38', '#a04030', '#e0b050'], h: 1.4 }, pumpkin: { r: .5, pts: 100, cost: .015, bits: ['#f08a2c', '#d86a20', '#ffd070'], h: 1.2 },
  flamingo: { r: .35, pts: 100, cost: .005, bits: ['#f47aa8', '#ff9cc0'], h: 1.2 }, gnome: { r: .4, pts: 100, cost: .01, bits: ['#d84a50', '#f4e8dc', '#4a7ac0'], h: 1.2 },
  barricade: { r: .95, pts: 40, cost: .012, bits: ['#ff8a3c', '#ffffff'], h: 1.2, name: 'Barricade' }, closed: { r: .9, pts: 75, cost: .02, bits: ['#ffffff', '#f4f6ff', '#2a2c40'], h: 2.6, name: 'Road open!' },
  drum: { r: .42, pts: 20, cost: .008, bits: ['#ff8a3c', '#ffffff', '#ff8a3c'], h: 1.1, name: 'Barrel' }, arrow: { r: 1, pts: 90, cost: .03, bits: ['#ffc040', '#2a2c40', '#8890a8'], h: 2.8, name: 'Arrow board' }, work: { r: .6, pts: 40, cost: .01, bits: ['#ff8a3c', '#2a2c40'], h: 2.4, name: 'Road work' },
  deer: { r: .6, pts: 90, cost: .015, bits: ['#fff0c8', '#ffe08a'], h: 1.8, name: 'Oh, deer' }, cane: { r: .25, pts: 50, cost: .008, bits: ['#f4f6ff', '#e23b3b'], h: 1.2, name: 'Candy cane' }, fir: { r: .6, pts: 75, cost: .02, bits: ['#2f7a4c', '#ffdf80', '#e23b3b'], h: 2.3, name: 'Little tree' }, gift: { r: .4, pts: 50, cost: .01, bits: ['#e23b3b', '#3fb06a', '#ffe08a'], h: .7, name: 'Unwrapped!' },
  jack: { r: .4, pts: 60, cost: .01, bits: ['#f08a2c', '#d86a20', '#ffd070'], h: .8, name: 'Jack-o’-lantern' }, grave: { r: .45, pts: 50, cost: .02, bits: ['#8a90a4', '#6e7488'], h: 1, name: 'Foam tombstone' }, ghost: { r: .9, pts: 90, cost: .01, bits: ['#f4f6ff', '#d4dcf4'], h: 2.6, name: 'Blow-up ghost' },
  bones: { r: .4, pts: 90, cost: .01, bits: ['#f4f2e8', '#dcd8c8'], h: 1.9, name: 'Funny bones' }, spider: { r: 1, pts: 90, cost: .015, bits: ['#2a2434', '#463c58'], h: 1.1, name: 'Giant spider' }, straw: { r: .5, pts: 75, cost: .01, bits: ['#e0b858', '#a8744c', '#4a7ac0'], h: 2.1, name: 'Scarecrow' },
  tent: { r: 1.5, pts: 75, cost: .03, bits: ['#2f8a5c', '#ffffff', '#e8eef8'], h: 2.4 }, lamp: { r: .3, pts: 50, cost: .05, bits: ['#454a68', '#ffe0a0'], h: 5 },
  mailbox: { r: .3, pts: 30, cost: .008, bits: ['#8a6a4a', '#d8dce8', '#d84a50', '#f4f6ff'], h: 1.3, name: 'Mailbox' }, postbox: { r: .5, pts: 60, cost: .03, bits: ['#2f5ab0', '#f4f6ff', '#f4f6ff'], h: 1.4, name: 'Special delivery' },
  picnic: { r: 1.1, pts: 50, cost: .03, bits: ['#a8744c', '#d8b080', '#d84a50', '#f4f6ff'], h: 2.2, name: 'Picnic table' }, cart: { r: .5, pts: 30, cost: .01, bits: ['#b8c0d4', '#d84a50'], h: 1, name: 'Shopping cart' },
  crate: { r: .6, pts: 25, cost: .015, bits: ['#b8864e', '#8a6038', '#d8a868'], h: 1.1, name: 'Crate' }, barrel: { r: .45, pts: 30, cost: .02, bits: ['#3a78b8', '#8ab4e0'], h: 1.1, name: 'Barrel' },
  tires: { r: .5, pts: 30, cost: .02, bits: ['#26272e', '#3a3c46'], h: 1, name: 'Tires' }, hay: { r: .9, pts: 40, cost: .03, bits: ['#e0bc58', '#c89a3c', '#f0d484'], h: 1.3, name: 'Hay bale' },
  fence: { r: .85, pts: 20, cost: .006, bits: ['#f0f2fa', '#d4d8e8'], h: 1, name: 'Fence' }, dumpster: { r: 1.1, pts: 75, cost: .12, bits: ['#2f6a52', '#c8d4ec', '#d8b060', '#8a6a4a'], h: 1.5, name: 'Dumpster' },
  potty: { r: .7, pts: 120, cost: .03, bits: ['#3a8ad0', '#f4f6ff', '#6ab0e8'], h: 2.3, name: 'Occupied!' }, meter: { r: .25, pts: 30, cost: .008, bits: ['#8890a8', '#ffd84a', '#ffd84a', '#ffe890'], h: 1.3, name: 'Loose change' },
  news: { r: .35, pts: 30, cost: .01, bits: ['#f4f6ff', '#f4f6ff', '#d84a50'], h: 1.1, name: 'Extra, extra' }, totem: { r: .45, pts: 100, cost: .05, bits: ['#8890a8', '#ffd84a', '#ffffff'], h: 4.5, name: 'Big sign' },
  pump: { r: .6, pts: 300, cost: .05, bits: ['#d84a50', '#ffffff', '#ffb040'], h: 1.8, name: 'Kaboom!' }, ramp: { r: 1.6, pts: 0, cost: 0, bits: [], h: 1.3 }, goose: { r: .3, pts: 40, cost: 0, bits: [], h: .8 },
  car: { r: 1.15, pts: 100, cost: .3, bits: ['#b8d0e8', '#ffffff'], h: 1.5 }
};
const FUN = { winter: 'snowman', fall: 'pumpkin', summer: 'flamingo', spring: 'gnome' }, WHITE = () => sky.season === 'winter';
const things = new Map(), loose = [], trunks = new Map();
const cellOf = o => key(Math.floor(o.x / CELL), Math.floor(o.y / CELL));
function insert(o) { const k = cellOf(o); let a = things.get(k); if (!a) things.set(k, a = []); a.push(o); }
function add(t, x, y, h, more) { const o = { t, x, y, h: h || 0, ok: true, q: rnd(x, y, 8), x0: x, y0: y, h0: h || 0, ...more }; CUR.all.push(o); insert(o); return o; }
function parked(x, y) { if (!CUR.lotMix) CUR.lotMix = tableFor('park', x, y); const kind = pickKind(rnd(x, y, 3), CUR.lotMix); return { kind, tint: tintFor(kind, rnd(x, y, 4)) }; }
function offRoad(x, y, gap) { return RAIL.gap(x, y) > 2.4 + Math.min(gap, 1) && !high.lifted(x, y, Math.min(gap, 1)) && !at(roadCells, x, y).some(e => { const p = closest(x, y, e); return Math.hypot(x - p[0], y - p[1]) < halfOf(e, p) + gap; }); }
const zooClear = [];                                 // where people stand to look at the animals: no bushes, benches or lamps there
const free = (x, y, gap) => own(x, y) && !(CUR.k === ZOOSEC && zooClear.some(F => Math.hypot(F.x - x, F.y - y) < 5.5)) && offRoad(x, y, gap) && !at(edges, x, y).some(e => { const p = closest(x, y, e); return Math.hypot(x - p[0], y - p[1]) < .9; }) && !solidAt(x, y) && !CUR.wet.some(a => x > a.bb[0] && x < a.bb[2] && y > a.bb[1] && y < a.bb[3] && inside(a.r, x, y));
const PAINTS = [[1, 1, 1], [.75, .78, .85], [.3, .32, .4], [.85, .25, .25], [.3, .45, .8], [.25, .5, .42], [.9, .75, .4], [.55, .57, .65]];
const tableFor = (what, x, y) => { const t = {}; for (const id in FLEET) { const w = odds(id, what, sky.season, air.snow, air.rain, x, y); if (w) t[id] = w; } return t; };      // who may turn up here and now (numbers are in cars.js)
function pickKind(u, table) { let t = 0; for (const k in table) t += table[k]; u *= t; for (const k in table) if ((u -= table[k]) < 0) return k; return 'crv'; }
const tintFor = (kind, u) => { const l = FLEET[kind].paints || PAINTS; return l[Math.floor((u === undefined ? Math.random() : u) * l.length)]; };

/* ---------- the world, loaded in sectors around the car ----------
   Each sector is one file in data/s. It is fetched when the car gets near, built a few milliseconds per frame, and dropped again far behind. */
const SZ = M.size, NONE = { flats: [] }, live = new Map(); let waiting = true;
const sectorAt = (x, y) => { const S = live.get(Math.floor(x / SZ) + '_' + Math.floor(y / SZ)); return S && S.i !== undefined ? S : null; };
M.take = (k, D) => { const S = live.get(k); if (S && S.state === 'load') S.raw = D; };
function fetchSector(k) {
  const S = { k, state: 'load', t: performance.now() }, el = document.createElement('script'); live.set(k, S); el.src = 'data/s/' + k + '.js';
  el.onload = () => el.remove(); el.onerror = () => { el.remove(); S.state = 'failed'; console.warn('Could not load map piece ' + k); }; document.head.append(el);
}
const ZOOSEC = Math.floor(Zoo.AREA[0] / SZ) + '_' + Math.floor(Zoo.AREA[1] / SZ);
function* build(S) {
  const [i, j] = S.k.split('_').map(Number); Object.assign(S, Ground.sector(i, j, S.raw), { rec: [], all: [], parts: [], made: [], chunks: [], spill: [], lampSpots: [], lit: new Set(), solid: new Map() }); S.raw = null; yield;
  S.flats = S.areas.filter(a => a.k === 'water' || a.k === 'parking' || a.k === 'plaza'); S.wet = S.areas.filter(a => a.k === 'water' || a.k === 'pitch' || a.k === 'turf' || a.k === 'track'); S.ground = true;
  for (const b of S.solids) for (let p = Math.floor(b.bb[0] / CELL); p <= Math.floor(b.bb[2] / CELL); p++) for (let q = Math.floor(b.bb[1] / CELL); q <= Math.floor(b.bb[3] / CELL); q++) { const k = key(p, q); if (!S.solid.has(k)) S.solid.set(k, []); S.solid.get(k).push(b); }
  let n = 0; const wallOf = (a, b, c, d) => hash(edges, a, b, c, d, 4, [a, b, c, d]);
  for (const b of S.buildings) { if (!b.open) for (const r of b.r) segs(r, true, wallOf); if (!(++n % 12)) yield; }
  for (const m of S.landmarks) if (!m.ghost) for (const r of m.r) segs(r, true, wallOf);
  const isZoo = S.k === ZOOSEC; if (isZoo) zooGround(S, wallOf);
  for (const b of S.buildings) { raise(b); if (flatF.length > 110000) flushPart(S); yield; } 
  for (const m of S.landmarks) { yield* monument(m); flushPart(S); } flushPart(S); yield;
  yield* plant(S); yield* furnish(S); S.solid = S.lit = S.trees = null; S.state = 'live'; if (isZoo) zooOpen(S);
}
/* ---------- things that suit the building they stand beside ---------- */
function dress(b) {
  const home = b.s === 4 && !b.u && b.a > 60 && b.a < 450 && !b.open, R = Looks.dice(b); if (!b.u && !home) return; const wants = home ? [R() < .45, R() < .09] : null; if (home && !wants[0] && !wants[1]) return;
  const f = b.front || facing(b); if (!f) return; const u = b.u, used = [], spot = (t, out) => [f.ax + (f.bx - f.ax) * t + f.nx * out, f.ay + (f.by - f.ay) * t + f.ny * out];
  const put = (t, [x, y], h, gap, more) => { if (!free(x, y, gap === undefined ? .6 : gap) || used.some(q => Math.hypot(q[0] - x, q[1] - y) < KIND[t].r + q[2])) return null; used.push([x, y, KIND[t].r]); return add(t, x, y, h === undefined ? f.a : h, more); };
  const kerb = (along, out) => { if (!f.road || f.d > 45) return null; const dx = f.x - f.road[0], dy = f.y - f.road[1], d = Math.hypot(dx, dy) || 1, o = f.road[2] / 2 + out; return o < d - 1 ? [f.road[0] + dx / d * o + Math.cos(f.a) * along, f.road[1] + dy / d * o + Math.sin(f.a) * along] : null; };
  if (home) {
    if (wants[0]) { const k = kerb((R() - .5) * 8, 1.1); if (k) put('mailbox', k); }
    if (wants[1] && f.road) { const o = Math.min(6, f.d - f.road[2] / 2 - 2.2); if (o > 2.6) for (let d = -f.L / 2 - 3; d < f.L / 2 + 3; d += 1.9) if (Math.abs(d) > 1.5) put('fence', [f.x + f.nx * o + Math.cos(f.a) * d, f.y + f.ny * o + Math.sin(f.a) * d]); } return;
  }
  const row = (t, n, out, from, gap) => { for (let i = 0; i < n; i++) put(t, spot(from === undefined ? (i + .5) / n : from + i * gap / f.L, out + (R() - .5) * .3), f.a + (R() - .5) * .3); }, n = Math.max(1, Math.floor(Math.min(f.L, 40) / 5));
  const pile = (t, k, x, y, h) => { for (let i = 0; i < k; i++) put(t, [x + Math.cos(f.a) * (i % 3) * 1.35 - f.nx * 0 + f.nx * Math.floor(i / 3) * 1.35, y + Math.sin(f.a) * (i % 3) * 1.35 + f.ny * Math.floor(i / 3) * 1.35], h); }, corner = k => spot(k ? .88 : .12, 2.2);
  const back = t => { const r = b.r[0], m = r.length / 2, i = Math.floor(R() * m), j = (i + 1) % m, ax = r[i * 2], ay = r[i * 2 + 1], L = Math.hypot(r[j * 2] - ax, r[j * 2 + 1] - ay); if (L > 4) put(t, [(ax + r[j * 2]) / 2 + (r[j * 2 + 1] - ay) / L * 2, (ay + r[j * 2 + 1]) / 2 - (r[j * 2] - ax) / L * 2], Math.atan2(r[j * 2 + 1] - ay, r[j * 2] - ax), .3); };
  if (u === 'rest' || u === 'cafe' || u === 'bar') { row('picnic', Math.min(4, n), 3.4); back('dumpster'); } if (u === 'school' || u === 'library' || u === 'sport' || u === 'frat' || u === 'office' && R() < .3) row('picnic', Math.min(3, n), 6);
  if (u === 'grocery' || u === 'store' && b.a > 1000) { pile('cart', 4 + Math.floor(R() * 5), ...spot(.25, 2.4)); pile('cart', 3, ...spot(.7, 7 + R() * 8)); back('dumpster'); back('crate'); }
  if (u === 'works' || u === 'store' && R() < .4) { for (let i = 0; i < 3; i++) { back('crate'); back('barrel'); } pile('crate', 5, ...corner(0)); if (u === 'works') { pile('barrel', 5, ...corner(1)); back('dumpster'); } }
  if (u === 'garage') { pile('tires', 5, ...corner(0)); pile('barrel', 2, ...corner(1)); } if (u === 'barn') { pile('hay', 5, ...corner(0)); pile('hay', 3, ...corner(1)); } if (u === 'fast' || u === 'hotel' || u === 'mixed') back('dumpster');
  if (u === 'post') pile('postbox', 3, ...corner(0)); if (u === 'sport' || u === 'works' && R() < .5) pile('potty', 2, ...spot(.8, 4));
  if (u === 'mixed' || u === 'cafe' || u === 'bank') { const k = kerb(4, 1); if (k && R() < .6) put('news', k, f.a, .3); if (f.d < 22) for (let d = -f.L / 2 + 2; d < f.L / 2; d += 6.5) { const k = kerb(d, .9); if (k) put('meter', k, f.a, .3); } }
  if (u === 'canopy') { const c = circle(b.r[0]); let L = 0, a = 0; segs(b.r[0], true, (x, y, p, q) => { const l = Math.hypot(p - x, q - y); if (l > L) { L = l; a = Math.atan2(q - y, p - x); } }); for (let d = -L / 2 + 4; d < L / 2 - 3; d += 6) { const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d; if (own(x, y) && inside(b.r, x, y)) add('pump', x, y, a); } }
  if (b.signs.length === 1 && ['canopy', 'gas', 'fast', 'bank', 'garage', 'wash', 'grocery', 'hotel', 'store'].includes(u)) { const k = kerb(R() < .5 ? 6 : -6, 2.6), id = Signs.id(b.signs[0][0]); if (k && id >= 0) put('totem', k, f.a, 1, { id }); }
}
function haunt(S, b) {                                // where this house puts its Halloween and Christmas things, if it does
  if (b.s !== 4 || b.u || b.a < 60 || b.a > 450 || b.open) return; const R = Looks.dice(b); R(); R(); const plan = [Spook.house(R, 10), Xmas.house(R, 10)]; if (!plan[0] && !plan[1]) return; const f = b.front || facing(b); if (!f || !f.road || f.d > 60 || f.d < f.road[2] / 2 + 3 || !own(f.x, f.y)) return;
  const walls = []; segs(b.r[0], true, (ax, ay, bx, by) => { const L = Math.hypot(bx - ax, by - ay); if (L > 1.6 && ((by - ay) * f.nx - (bx - ax) * f.ny) / L > .6) walls.push([ax, ay, bx, by, L]); });      // every wall that looks the same way as the front
  plan.forEach((q, i) => { if (!q) return; const door = Spook.step(f, Spook.DOOR), H = { S, walls, wreath: q.wreath, shut: solidAt(...door) || !offRoad(...door, .5) || at(edges, ...door).some(e => { const p = closest(...door, e); return Math.hypot(door[0] - p[0], door[1] - p[1]) < 1; }), x: f.x, y: f.y, nx: f.nx, ny: f.ny, a: f.a, L: f.L, ax: f.ax, ay: f.ay, bx: f.bx, by: f.by, h: b.h, day: q.day, lights: q.lights, items: [] }; for (const [t, u, o] of q.items) { const x = f.x + Math.cos(f.a) * u + f.nx * o, y = f.y + Math.sin(f.a) * u + f.ny * o; if (o < f.d - f.road[2] / 2 - 1 && free(x, y, .8) && noTrees(x, y, 1.2)) H.items.push({ t, x, y }); } (i ? S.jolly : S.haunts).push(H); });
}
const noTrees = (x, y, r) => { let ok = true; near4(trunks, x, y, r, o => { if (Math.hypot(o.x - x, o.y - y) < r) ok = false; }); return ok; };
function* furnish(S) {
for (const r of S.roads) if (r.rank && !r.lift) { along(r.p, 380, (x, y, dx, dy) => {      // plywood ramps on the verge, with a clear run before and after
  if (rnd(x, y, 14) > .6) return; const o = r.w / 2 + 2.5, a = x + dy * o, b = y - dx * o; for (let k = -12; k <= 28; k += 4) { const p = a + dx * k, q = b + dy * k; if (solidAt(p, q) || !offRoad(p, q, k > 20 ? -9 : .9) || !noTrees(p, q, 2.3)) return; } if (free(a, b, .9)) add('ramp', a, b, Math.atan2(dy, dx)); }); yield; }
for (const [x, y] of S.racks) { const a = rnd(x, y, 21) * 3.14, n = 2 + Math.floor(rnd(x, y, 22) * (WHITE() ? 2 : 5)); for (let i = 0; i < n; i++) { const p = x + Math.cos(a) * (i - n / 2) * .8, q = y + Math.sin(a) * (i - n / 2) * .8, kind = rnd(p, q, 23) < (WHITE() ? .03 : .08) ? 'moped' : 'bicycle'; if (own(p, q) && !solidAt(p, q) && offRoad(p, q, .6)) add('car', p, q, a + Math.PI / 2, { kind, tint: tintFor(kind, rnd(p, q, 24)) }); } } yield;
for (const a of S.areas) if (a.k === 'water' && a.sub !== 'zoo') { for (const r of a.r) along([...r, r[0], r[1]], 70, (x, y, dx, dy) => { if (rnd(x, y, 15) > .45) return; const s = free(x + dy * 5, y - dx * 5, 1) ? 1 : -1; for (let i = 0; i < 7; i++) { const p = x + dy * 5 * s + (rnd(x, y, 20 + i) - .5) * 7, q = y - dx * 5 * s + (rnd(x, y, 30 + i) - .5) * 7; if (free(p, q, 1)) add('goose', p, q, rnd(p, q, 2) * 6.28); } }); yield;
  for (const r of a.r) along([...r, r[0], r[1]], 45, (x, y, dx, dy) => { if (rnd(x, y, 41) > .7 || x - S.i * SZ < 12 || y - S.j * SZ < 12 || (S.i + 1) * SZ - x < 12 || (S.j + 1) * SZ - y < 12) return; const W = (p, q) => inside(a.r, p, q), s = W(x + dy * 2, y - dx * 2) ? 1 : -1, at = o => [x + dy * o * s, y - dx * o * s]; if (!W(...at(2)) || !W(...at(6)) || !W(...at(10))) return;
    const table = tableFor('dock', x, y), kind = pickKind(rnd(x, y, 42), { ...table, none: a.bb[2] - a.bb[0] > 250 && a.bb[3] - a.bb[1] > 250 ? 50 : 170 }); if (kind === 'none' || !kind) return; const [p, q] = at(kind === 'boat' ? 2.3 : 1.7); for (const u of [-3.2, 0, 3.2]) if (!W(p + dx * u, q + dy * u) || solidAt(p + dx * u, q + dy * u) || !offRoad(p + dx * u, q + dy * u, 1.5)) return; if (!own(p, q)) return; add('car', p, q, Math.atan2(dy, dx), { kind, tint: tintFor(kind, rnd(x, y, 43)) }); }); yield; }
for (const l of S.lamps) addLamp(l[0], l[1], false);
for (const r of S.roads) if (r.rank && !r.lift) { along(r.p, r.rank > 1 ? 30 : 42, (x, y, dx, dy, n) => { const o = (n % 2 ? 1 : -1) * (r.w / 2 + 1.4); if (!r.ws || offRoad(x - dy * o, y + dx * o, .5)) addLamp(x - dy * o, y + dx * o, false); }); yield; }
for (const p of S.paths) if (!p.kind) { along(p.p, 44, (x, y, dx, dy) => addLamp(x - dy * 1.6, y + dx * 1.6, true)); yield; }
for (const b of S.buildings) { const shop = b.s === 6; if (b.open || b.s === 4 && b.a < 60 || b.s === 9) continue; segs(b.r[0], true, (ax, ay, bx, by) => { const L = Math.hypot(bx - ax, by - ay), n = Math.floor(L / 11 + .4); for (let i = 0; i < n; i++) { const t = (i + .5) / n, o = shop ? 2.5 : 1.8; S.spill.push({ x: ax + (bx - ax) * t + (by - ay) / L * o, y: ay + (by - ay) * t - (bx - ax) / L * o, r: shop ? 9 : 7, c: shop ? [.75, .50, .24] : [.24, .17, .10] }); } }); }
for (const b of S.buildings) if (b.u === 'canopy') { const c = circle(b.r[0]); S.spill.push({ x: c.x, y: c.y, r: c.rad + 5, c: [.72, .74, .78] }); }
for (const m of S.landmarks) {                       // floodlights on the landmarks
  const c = circle(m.r.flat()), f = M.field, low = { 'Beaumont Tower': [13, [1.1, .80, .45]], 'The Spartan statue': [8, [1.0, .85, .55]], 'The Rock': [8, [.9, .85, .7]] }[m.n];
  if (m.n === 'Spartan Stadium') for (const y of [-42, -14, 14, 42]) for (const x of [-16, 16]) S.spill.push({ x: f.x + x, y: f.y + y, r: 44, c: [.27, .30, .34] });
  if (low) S.spill.push({ x: c.x, y: c.y - 3, r: low[0], c: low[1] }, { x: c.x, y: c.y + low[0] * .6, r: low[0], c: low[1].map(v => v * .8) });
  if (m.glow) for (const d of [-1, 0, 1]) S.spill.push({ x: c.x + d * c.rad * .45, y: c.y - c.rad * (d ? .35 : .5), r: m.glow[0], c: m.glow.slice(1) });
}
for (const r of S.roads) if (r.rank && r.lift) {      // lamps along the railings
  const L = r.lift; along(r.p, r.rank > 2 ? 30 : 38, (x, y, dx, dy, n) => { let h = L.W / 2; if (L.ws) high.on(x, y, 0, (l, z, d, e, w) => { if (l === L) h = Math.max(h, w); }); const o = (n % 2 ? 1 : -1) * (h - .35), a = x - dy * o, b = y + dx * o; if (!own(a, b)) return; let e = null, clash = false; high.on(a, b, 0, (l, z) => { if (l === L) e = z; }); if (e === null) return; high.on(a, b, -.6, (l, z) => { if (l !== L && Math.abs(z - e) < 7) clash = true; }); if (!clash && (e < -1 || e > .6)) add('lamp', a, b, 0, { e }); }); yield; }
for (const l of S.lampSpots) add('lamp', l.x, l.y, 0, { small: l.small });
for (const [x, y] of S.hydrants) add('hydrant', x, y);
for (const r of S.roads) if (r.rank && !r.lift) {
  along(r.p, 87, (x, y, dx, dy) => { const o = r.w / 2 + 1.5; if (free(x + dy * o, y - dx * o, .4)) add('hydrant', x + dy * o, y - dx * o); });
  // ploughed snow piled along the kerbs, with gaps
  along(r.p, 3.4, (x, y, dx, dy, n) => { for (const s of [-1, 1]) { if (!own(x, y) || rnd(Math.floor(n / 5), r.p[0] + s, r.p[1]) > .42) continue; const o = s * (r.w / 2 + 1.7), a = x - dy * o, b = y + dx * o; if (free(a, b, .7)) { if (WHITE()) add('bank', a, b, Math.atan2(dy, dx)); else if (sky.season === 'fall' ? n % 5 < 2 : n % 5 === 1) add(sky.season === 'fall' ? 'leaves' : 'bush', a, b, Math.atan2(dy, dx)); } } });
  along(r.p, 58, (x, y, dx, dy, n) => { const o = r.w / 2 + 2.1; if (rnd(x, y, 4) < .6 && free(x + dy * o, y - dx * o, .8)) add(n % 2 ? 'sign' : 'trash', x + dy * o, y - dx * o, Math.atan2(dy, dx)); });
  // little road works: a taper of cones
  if (r.rank > 1) along(r.p, 150, (x, y, dx, dy, n) => { if (own(x, y) && rnd(x, y, 6) < .7) for (let i = 0; i < 7; i++) { const o = r.w / 2 + .2 - Math.min(i, 3) * .2; add('cone', x + dx * i * 2.4 + dy * o, y + dy * i * 2.4 - dx * o); } });
  yield;
}
for (const p of S.paths) if (!p.kind) {
  along(p.p, 41, (x, y, dx, dy, n) => { const a = x + dy * 1.8, b = y - dx * 1.8; if (free(a, b, 1.5)) add(rnd(x, y, 7) < .6 ? 'bench' : 'trash', a, b, Math.atan2(dy, dx)); });
  along(p.p, 19, (x, y, dx, dy, n) => { const s = n % 2 ? 1 : -1; if (rnd(x, y, 12) < .55) for (let i = 0; i < 3; i++) { const a = x - dy * 2.6 * s + dx * i * 1.5, b = y + dx * 2.6 * s + dy * i * 1.5; if (free(a, b, 1.2)) add('bush', a, b); } });
  yield;
}
for (const b of S.buildings) if (!b.open && b.a > 70) { segs(b.r[0], true, (ax, ay, bx, by) => {      // foundation planting
  const L = Math.hypot(bx - ax, by - ay); if (L < 5 || rnd(ax, ay, 3) > (b.s === 6 ? .1 : .65)) return;
  for (let d = 1.6; d < L - 1.4; d += 1.7) { if (rnd(ax + d, ay, 5) > .72) continue; const x = ax + (bx - ax) * d / L + (by - ay) / L * 1.7, y = ay + (by - ay) * d / L - (bx - ax) / L * 1.7; if (free(x, y, .8)) add('bush', x, y); }
}); yield; }
{ let n = 0; for (const b of S.buildings) { dress(b); if (!(++n % 6)) yield; } } S.haunts = []; S.jolly = []; { let n = 0; for (const b of S.buildings) { haunt(S, b); if (!(++n % 8)) yield; } }
for (const b of S.buildings) if (b.s === 4 && b.a > 80 && rnd(b.a, b.c, 2) < .3) { const c = circle(b.r[0]), a = rnd(b.a, b.c, 3) * 6.28, x = c.x + Math.cos(a) * (c.rad + 3), y = c.y + Math.sin(a) * (c.rad + 3); if (free(x, y, 1.5)) add(FUN[sky.season], x, y); }
for (const s of START) for (let i = 0; i < 3; i++) { const a = rnd(s.b.x, i, 1) * 6.28, d = 18 + rnd(s.b.x, i, 2) * 45, x = s.b.x + Math.cos(a) * d, y = s.b.y + Math.sin(a) * d; if (free(x, y, 1.5)) add(FUN[sky.season], x, y); }
{ // parked cars fill about half of each lot
  const taken = new Map(); let row = 0;
  for (const a of S.areas) if (a.k === 'parking') {
    const ang = a.ang, c = Math.cos(ang), s = Math.sin(ang), X = [a.bb[0], a.bb[2], a.bb[2], a.bb[0]], Y = [a.bb[1], a.bb[1], a.bb[3], a.bb[3]], U = X.map((x, i) => x * c + Y[i] * s), V = X.map((x, i) => Y[i] * c - x * s), cx = 0, cy = 0;      // rows line up across sector borders
    for (let v = Math.floor(Math.min(...V) / 1.5) * 1.5; v < Math.max(...V); v += 1.5) { if (!(++row % 4)) yield; for (let u = Math.floor(Math.min(...U) / 3.1) * 3.1; u < Math.max(...U); u += 3.1) {
      const x = cx + u * c - v * s, y = cy + u * s + v * c; if (!own(x, y) || !inside(a.r, x, y)) continue; const h = ang + Math.PI / 2, dx = Math.cos(h), dy = Math.sin(h);
      if (![[2.9, 1.1], [2.9, -1.1], [-2.9, 1.1], [-2.9, -1.1]].every(([p, q]) => inside(a.r, x + dx * p - dy * q, y + dy * p + dx * q))) continue;
      if (![-2.6, 0, 2.6].every(p => offRoad(x + dx * p, y + dy * p, .6) && !solidAt(x + dx * p, y + dy * p))) continue;
      const k = key(Math.floor(x / 8), Math.floor(y / 8)); let clash = false; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of taken.get(key(Math.floor(x / 8) + i, Math.floor(y / 8) + j)) || []) { const ex = x - o[0], ey = y - o[1]; if (Math.abs(ex * dx + ey * dy) < 6.3 && Math.abs(-ex * dy + ey * dx) < 2.9) clash = true; }
      if (clash) continue; if (!taken.has(k)) taken.set(k, []); taken.get(k).push([x, y]);
      let full = false; near4(things, x, y, 3.4, o => { if (o.t !== 'car' && o.t !== 'bush' && Math.hypot(o.x - x, o.y - y) < 2.6 + KIND[o.t].r * .5) full = true; }); if (!full && rnd(x, y, 1) < .55) add('car', x, y, h + (rnd(x, y, 2) < .5 ? Math.PI : 0), parked(x, y));
    } }
    if ((a.bb[2] - a.bb[0]) * (a.bb[3] - a.bb[1]) > 3000) for (let i = 0; i < 40; i++) {      // a ramp in an open lane of the larger lots
      const x = a.bb[0] + rnd(a.bb[0], i, 16) * (a.bb[2] - a.bb[0]), y = a.bb[1] + rnd(a.bb[1], i, 17) * (a.bb[3] - a.bb[1]), h = ang + (i % 4) * Math.PI / 2, p = Math.cos(h), q = Math.sin(h); if (!own(x, y) || !inside(a.r, x, y)) continue; let ok = true;
      for (let k = -14; k <= 30 && ok; k += 3) { const u = x + p * k, v = y + q * k; if (solidAt(u, v) || !noTrees(u, v, 2)) ok = false; near4(things, u, v, 4, o => { if (o.t === 'car' || o.t === 'ramp') { const e = o.x - u, g = o.y - v; if (Math.hypot(e, g) < (k > 12 && o.t === 'car' ? 0 : 3.6)) ok = false; } }); } if (ok) { add('ramp', x, y, h); break; }
    }
  }
}
}
function drop(S) {
  for (let i = 0; i < (S.rec || []).length; i += 3) { const a = S.rec[i].get(S.rec[i + 1]); if (!a) continue; const at = a.indexOf(S.rec[i + 2]); if (at >= 0) { a[at] = a[a.length - 1]; a.pop(); } if (!a.length) S.rec[i].delete(S.rec[i + 1]); }
  for (const o of S.all || []) { offGrid(o); if (o.moved) { pull1(loose, o); pull1(strays, o); } if (o === near) near = null; }
  for (const p of S.parts || []) { for (const b of p.bufs) gl.deleteBuffer(b); gl.deleteVertexArray(p.w); gl.deleteVertexArray(p.f); } for (const c of S.chunks || []) { gl.deleteBuffer(c.b); gl.deleteVertexArray(c.v); }
  if (S.made && S.made.length) { const gone = new Set(S.made); let w = 0; for (const b of buildings) if (!gone.has(b)) buildings[w++] = b; buildings.length = w; }
  live.delete(S.k);
}
const away = (S, x, y) => { const [i, j] = S.k.split('_').map(Number); return Math.hypot(Math.max(0, i * SZ - x, x - (i + 1) * SZ), Math.max(0, j * SZ - y, y - (j + 1) * SZ)); };
let building = null, gen = null;
function stream(x, y, ms) {                           // returns true once everything close to x, y is in place
  const R = viewR + 260, G = M.grid;
  for (let i = Math.max(G[0], Math.floor((x - R) / SZ)); i <= Math.min(G[2], Math.floor((x + R) / SZ)); i++) for (let j = Math.max(G[1], Math.floor((y - R) / SZ)); j <= Math.min(G[3], Math.floor((y + R) / SZ)); j++) { const k = i + '_' + j; if (!live.has(k) && away({ k }, x, y) < R) fetchSector(k); }
  for (const S of [...live.values()]) { const d = away(S, x, y); S.d = d; if (d > R + 300 && S !== building) drop(S); else if (S.state === 'failed' && performance.now() - S.t > 8000) live.delete(S.k); }
  const end = performance.now() + ms;
  while (performance.now() < end) {
    if (!building) { let b = null; for (const S of live.values()) if (S.raw && (!b || S.d < b.d)) b = S; if (!b) break; building = b; b.state = 'build'; gen = build(b); }
    CUR = building; let done = false; try { while (!done && performance.now() < end) done = gen.next().done; } finally { CUR = null; } if (done) building = null;
  }
  for (const S of live.values()) if (S.d < viewR * .8 && (S.state === 'load' || S.state === 'build')) return false; return true;
}
function restock() { paradeOff(); worksHide(); hauntOff(); for (const S of live.values()) for (const o of S.all || []) if (!o.ok || o.moved) { if (o.moved) { for (const l of [things.get(cellOf(o))]) if (l) { const i = l.indexOf(o); if (i >= 0) l.splice(i, 1); } o.x = o.x0; o.y = o.y0; o.h = o.h0; o.moved = false; insert(o); } o.ok = true; o.hot = 0; } for (const o of strays.slice()) if (o.extra) takeAway(o); strays.length = loose.length = geysers.length = traffic.length = walkers.length = folk.list.length = garaged.length = blasts.length = flyers.length = fuses.length = 0; mine = null; filled = false; clearExtras(); chase = null; cops.length = 0; }

/* ---------- state, input ---------- */
let carId = 'foot', ownId = 'models', tint = null, near = null, mine = null, filled = false, viewR = 150; const strays = [], traffic = [], driven = new Set(OWN); try { for (const id of JSON.parse(localStorage.getItem('michigan-driver-found')) || []) if (CARS[id]) driven.add(id); } catch (e) { /* private mode */ }
let arrive = true, hopping = false;                    // arrive: you and your cars still need a place to stand
let paint = { models: CARS.models.paints[0], crv: CARS.crv.paints[0] }, car = onRoad(START[0].b.x, START[0].b.y, 1), choice = 0;
let focus = START[0].b, driving = false, zoom = 1, pull = 1, shake = 0, sx = 0, sy = 0, turn = 0, showLabels = true, cam = { x: START[0].b.x, y: START[0].b.y, a: 0 }, spin = .4, surf = { kind: 'road', name: '' }, sound = true, snapView = true, clock = 0;
const keys = {}, MAP = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'hand', ShiftLeft: 'boost', ShiftRight: 'boost' };
const zoomBy = d => { zoom = Math.max(0, Math.min(PPMS.length - 1, zoom + d)); snapView = true; };
const FACES = ['north', 'west', 'south', 'east'];
addEventListener('keydown', e => {
  if (!driving) return;
  if (jobsOpen) { if (e.code === 'Escape' || e.code === 'KeyJ' || e.code === 'KeyZ') showJobs(false); return; }
  if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) atlas(); return; }
  if (bigMap) { if (e.code === 'Escape') atlas(false); return; }
  if (e.code === 'KeyJ') { showJobs(true); return; }
  if (MAP[e.code]) { keys[MAP[e.code]] = true; e.preventDefault(); return; }
  if (e.repeat) return;
  if (e.code === 'KeyQ' || e.code === 'KeyE') { turn += e.code === 'KeyQ' ? 1 : -1; toast('Looking ' + FACES[((turn % 4) + 4) % 4]); }
  if (e.code === 'KeyL') { showLabels = !showLabels; toast(showLabels ? 'Labels on' : 'Labels off'); }
  if (e.code === 'KeyR') { car = CARS[carId].boat && refloat() || onRoad(car.x, car.y, 0); lastWheel = null; combo = 0; }
  if (e.code === 'Digit1') stepSky('time'); if (e.code === 'Digit2') stepSky('season'); if (e.code === 'Digit3') stepSky('weather'); if (e.code === 'Digit4') stepSky('event'); if (e.code === 'Digit5') nextDate();
  if (e.code === 'KeyF') swap(); if (e.code === 'KeyG') getOut();
  if (e.code === 'KeyC') callCar(); if (e.code === 'KeyV') watchShow(); if (e.code === 'KeyZ') week();
  if (e.code === 'KeyH' && onFoot()) hello();
  if (e.code === 'KeyH') { if (kit && sound && !onFoot()) kit.horn(hornOf(carId), .7, 0, ac.currentTime); near4(things, car.x, car.y, 32, o => { if (o.t === 'goose' && o.ok) shoo(o); }); }
  if (e.code === 'KeyM') { sound = !sound; audio(); toast(sound ? 'Sound on' : 'Sound off'); }
  if (e.code === 'Equal') zoomBy(-1);
  if (e.code === 'Minus') zoomBy(1);
  if (e.code === 'Escape') garage(true);
});
addEventListener('keyup', e => { if (MAP[e.code]) keys[MAP[e.code]] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
let wheelAt = 0; view.addEventListener('wheel', e => { const t = performance.now(); if (t - wheelAt < 180 || !e.deltaY) return; wheelAt = t; zoomBy(Math.sign(e.deltaY)); }, { passive: true });
for (const b of document.querySelectorAll('#touch [data-k]')) { const k = b.dataset.k; b.addEventListener('pointerdown', e => { keys[k] = true; b.setPointerCapture(e.pointerId); }); for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => keys[k] = false); }
$('swapBtn').onclick = () => swap(); $('mineBtn').onclick = () => callCar(); $('garageBtn').onclick = () => garage(true);
let toastT = 0; function toast(t, ms) { $('toast').textContent = t; $('toast').classList.add('on'); toastT = performance.now() + (ms || 1600); }

let ac = null, kit = null;
function audio() { if (sound && !ac && window.AudioContext) { ac = new AudioContext(); kit = SoundKit(ac); } if (ac && ac.state === 'suspended') ac.resume(); }
const VOICE = window.Engines.VOICES;
const hornOf = kind => kind === 'bicycle' ? 'bell' : CARS[kind].mass > 9000 ? 'big' : kind === 'hatch' || kind === 'moped' ? 'small' : 'car';
function hum(dt) { if (kit) kit.update({ car: VOICE[carId] || 'four', id: carId, top: onFoot() ? 9 : CARS[carId].topMph * .447, pitch: onFoot() ? 1 : window.Engines.pitch(carId, CARS[carId].mass), on: driving && sound, v: car.v, gas: keys.gas || keys.brake && car.v < 0 ? 1 : 0, boost: driving && boosting, slip: surf.kind === 'water' || CARS[carId].boat ? 0 : Math.max(0, (car.slip || 0) - 1), snow: surf.kind === 'grass', rain: air.rain, gust: Math.max(air.snow - 1, air.rain - 1, 0) }, dt, ac.currentTime); if (kit) { let q = null, l = 0; if (driving && sound && !jobsOpen && !bigMap) for (const s of sirens) { const k = s.ref === car ? .7 : loud(s); if (k > l) { l = k; q = s; } } kit.siren(l, q ? q.kind : '', q && q.ref !== car ? side(q) : 0, ac.currentTime); } }
document.addEventListener('visibilitychange', () => { if (ac) document.hidden ? ac.suspend() : ac.resume(); });

/* ---------- score, smashing and particles ---------- */
const puffs = [], bits = [], pops = [], geysers = []; let lastWheel = null, skidding = false, puffT = 0;
let score = 0, best = 0, combo = 0, comboT = 0, chain = 0, boost = .6, boosting = false, driftPts = 0, driftT = 0, stop = 0, spent = false;
try { best = +localStorage.getItem('michigan-driver-best') || 0; } catch (e) { /* private mode */ }
function award(pts, text, x, y, big) {
  combo = Math.min(combo + 1, 99); comboT = 3; const m = Math.min(8, 1 + Math.floor(combo / 4)), p = Math.round(pts) * m; if (chase) chase.pot += p; else score += p; boost = Math.min(1, boost + pts * .0011);
  const same = pops.find(q => q.name === text && q.t < .6);      // a pile-up reads as one growing number, not a stack of labels
  if (same) { same.sum += p; same.text = text + ' +' + same.sum; same.t = Math.min(same.t, .15); same.big = same.big || big; }
  else { if (pops.length > 7) pops.shift(); pops.push({ name: text, sum: p, text: text + ' +' + p, x, y, e: car.e, t: 0, big }); }
  if (score > best) { best = score; try { localStorage.setItem('michigan-driver-best', best); } catch (e) { /* private mode */ } }
}
function burst(o, K, v) {
  const n = Math.round(6 + K.h * 5); for (let i = 0; i < n && bits.length < 420; i++) bits.push({ x: o.x + (Math.random() - .5) * K.r, y: o.y + (Math.random() - .5) * K.r, z: Math.random() * K.h, vx: car.vx * (.35 + Math.random() * .6) + (Math.random() - .5) * 7, vy: car.vy * (.35 + Math.random() * .6) + (Math.random() - .5) * 7, vz: 2 + Math.random() * 6, c: hex(K.bits[i % K.bits.length]).map(q => q / 255), s: .18 + Math.random() * .28, t: 0 });
  if (K.snow || o.t === 'bush') for (let i = 0; i < 6; i++) puff(o.x + (Math.random() - .5) * 1.5, o.y + (Math.random() - .5) * 1.5, .3, .8);
}
function puff(x, y, k, r, c) { if (puffs.length < 320) puffs.push({ x, y, z: .3 + (car.e || 0), vx: car.vx * k + (Math.random() - .5) * 2.6, vy: car.vy * k + (Math.random() - .5) * 2.6, r: r * (.6 + Math.random() * .6), t: 0, c, life: .7 + Math.random() * .8 }); }
function thump(f, len, vol) { if (kit && sound && driving) kit.thump(f, len, vol, ac.currentTime); }
function near4(map, x, y, r, fn) { for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((y - r) / CELL); j <= Math.floor((y + r) / CELL); j++) { const a = map.get(key(i, j)); if (a) for (const o of a.slice()) fn(o); } }
function push(nx, ny, depth, bounce) { car.x += nx * depth; car.y += ny * depth; const vn = car.vx * nx + car.vy * ny; if (vn < 0) { car.vx -= bounce * vn * nx; car.vy -= bounce * vn * ny; } return -vn; }
const EXT = { foot: [.01, .32] }; for (const id in CARS) { const w = CARS[id].width / 2 * 1.1; EXT[id] = [CARS[id].length / 2 * 1.1 - w, w]; } for (const k in Trains.KINDS) EXT[k] = [Trains.LENGTH / 2 - 1.6, 1.6];      // half length of the core line, and radius
function gapCars(a, ka, b, kb) {                      // closest approach of two vehicles: [distance, direction from b to a]
  if (Math.abs((a.e || 0) - (b.e || 0)) > 2.4) return [99, 1, 0];      // one of them is on a bridge
  const [La, wa] = EXT[ka], [Lb, wb] = EXT[kb], ca = Math.cos(a.h), sa = Math.sin(a.h), cb = Math.cos(b.h), sb = Math.sin(b.h), n = Math.ceil(2 * Lb / wb) + 1; let best = [1e9, 0, 0];
  const test = (x, y, X, Y) => { const d = Math.hypot(x - X, y - Y) || .001; if (d < best[0]) best = [d, (x - X) / d, (y - Y) / d]; };
  for (let i = 0; i < n; i++) { const q = Lb * (1 - 2 * i / (n - 1)), x = b.x + cb * q, y = b.y + sb * q, u = Math.max(-La, Math.min(La, (x - a.x) * ca + (y - a.y) * sa)); test(a.x + ca * u, a.y + sa * u, x, y); }
  best[0] -= wa + wb; return best;
}
function offGrid(o) { const l = things.get(cellOf(o)), i = l ? l.indexOf(o) : -1; if (i >= 0) l.splice(i, 1); return i >= 0; }
function pull1(list, o) { const i = list.indexOf(o); if (i >= 0) list.splice(i, 1); }
function takeAway(o) { pull1(garaged, o); offGrid(o); pull1(loose, o); pull1(strays, o); if (o === mine) mine = null; }
function shove(o, vx, vy, w) { offGrid(o); o.vx = vx; o.vy = vy; o.w = w; o.moved = true; if (!loose.includes(o)) loose.push(o); if (!strays.includes(o)) strays.push(o); }
function knock(t, vx, vy, w) {                        // a hard hit takes a moving car off its path until it settles
  net.drop(t); pull1(traffic, t); const o = { t: 'car', kind: t.kind, tint: t.tint, x: t.x, y: t.y, e: t.e, h: t.h, ok: true, q: .5, extra: true, back: t, hot: clock + 1.5, seen: clock + 3 }; shove(o, vx, vy, w); if (CARS[o.kind].two) hopOff(t, vx, vy); return o;
}
const heavy = o => CARS[o.kind].mass;
function bump(o, moving) {                            // the player against any other vehicle
  if (onFoot()) { brush(o, moving); return; }
  const [d, nx, ny] = gapCars(car, carId, o, o.kind), speed = Math.hypot(car.vx, car.vy); if (o.grace > clock) return; if (car.air && car.z > 1.3) { if (d < 0 && !(o.over > clock)) { o.over = clock + 5; award(250, 'Jumped a ' + (CARS[o.kind].mass > 9000 ? 'truck' : 'car'), car.x, car.y, true); } return; }
  const ovx = moving ? Math.cos(o.h) * o.v : o.vx || 0, ovy = moving ? Math.sin(o.h) * o.v : o.vy || 0, rx = car.vx - ovx, ry = car.vy - ovy;
  if (d >= 0) { if (!moving) return nearMiss(o, d, speed); const rel = Math.hypot(rx, ry); if (d < 1.1 && rel > 11 && speed > 9 && !(o.seen > clock)) { o.seen = clock + 4; const facing = Math.cos(o.h - Math.atan2(car.vy, car.vx)) < -.6; award(facing ? 60 + rel : 40 + rel, facing ? 'Head-on dodge' : 'Close call', car.x, car.y, facing); whoosh(o); if (Math.random() < .5) honk(o); } return; }
  const hit = -(rx * nx + ry * ny), mp = CARS[carId].mass * (boosting ? 1.8 : 1), share = heavy(o) / (heavy(o) + mp); car.x -= nx * d * share; car.y -= ny * d * share;
  if (hit > 0) { car.vx += nx * hit * 1.25 * share; car.vy += ny * hit * 1.25 * share; }
  const kx = ovx - nx * Math.max(0, hit) * 1.25 * (1 - share), ky = ovy - ny * Math.max(0, hit) * 1.25 * (1 - share), w = (Math.cos(o.h) * ny - Math.sin(o.h) * nx) * hit * .16 * (1 - share) + (Math.random() - .5) * .5 * (1 - share);
  let hot = o.hot > clock; if (hit > 6) wipeout(nx, ny); ouch(hit); const rider = moving && CARS[o.kind].two;
  if (moving) { if (hit > 3.2) { hot = false; honk(o); o = knock(o, kx, ky, w); } else { o.ox += nx * d * (1 - share); o.oy += ny * d * (1 - share); o.v *= hit > .5 ? .5 : .97; if (hit > .8 && !(o.honkT > clock)) { o.honkT = clock + 2; honk(o); } } }
  else if (hit > .5) shove(o, kx, ky, w); else if (o.vx === undefined || !loose.includes(o)) { car.x -= nx * d * (1 - share); car.y -= ny * d * (1 - share); }
  if (rider && hit > 3.2) { combo = 0; trouble(.4); jolt(.25); thump(900, .2, .2); toast('Careful! The rider jumped clear'); return; }
  if (hit > 5 && !hot) { o.hot = clock + 1.5; burst(o, KIND.car, hit); jolt(hit * .035); thump(500, .35, Math.min(.5, hit * .02)); trouble(o.kind === 'police' ? 1 : moving ? .17 : .07); award(moving ? heavy(o) > 9000 ? 220 : 140 : KIND.car.pts, moving ? 'Traffic smash' : 'Crunch', o.x, o.y, true); if (hit > 16 && share > .3) driftPts = 0; }
}
const side = o => Math.max(-1, Math.min(1, ((o.x - car.x) * cr + (o.y - car.y) * sr) / 40)), loud = o => 1 / (1 + (Math.hypot(o.x - car.x, o.y - car.y) / 22) ** 2);
function honk(o) { if (kit && sound && driving && loud(o) > .06) kit.horn(hornOf(o.kind), .5 * loud(o), side(o), ac.currentTime); }
function whoosh(o) { if (kit && sound) kit.whoosh(.5, side(o), ac.currentTime); }

/* ---------- jumps, explosions, geese and places worth stopping at ---------- */
const blasts = [], flyers = [], fuses = []; let gooseT = 0, stopT = 0, stopHint = '';
function shoo(o) { o.ok = false; const a = Math.atan2(o.y - car.y, o.x - car.x) + (Math.random() - .5) * .7; flyers.push({ x: o.x, y: o.y, z: .3, h: a, v: 7 + Math.random() * 4, t: 0 }); if (clock > gooseT) { gooseT = clock + 6; award(40, 'Geese!', o.x, o.y); if (kit && sound) { kit.quack(.5, 0, ac.currentTime); kit.quack(.35, .4, ac.currentTime + .25); kit.quack(.35, -.4, ac.currentTime + .45); } } }
function explode(x, y) {                              // a gas pump: it throws everything nearby, and sets off its neighbours
  blasts.push({ x, y, t: 0 }); if (kit && sound && driving) kit.boom(.9, ac.currentTime); thump(200, .7, .6); for (let i = 0; i < 46 && bits.length < 420; i++) { const a = Math.random() * 6.28, v = 3 + Math.random() * 13; bits.push({ x, y, z: .5 + Math.random(), vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 4 + Math.random() * 11, c: [[1, .85, .4], [1, .55, .2], [.95, .3, .15], [.3, .28, .32]][i % 4], s: .25 + Math.random() * .4, t: 0 }); }
  near4(things, x, y, 9, o => { const d = Math.hypot(o.x - x, o.y - y); if (!o.ok || d > 9 || o.t === 'ramp') return; const ux = (o.x - x) / (d || 1), uy = (o.y - y) / (d || 1); if (o.t === 'car') { const v = Math.min(13, 15000 / heavy(o)) * (1 - d / 13); shove(o, ux * v, uy * v, (Math.random() - .5) * 4); o.hot = clock + 1.5; award(60, 'Blown away', o.x, o.y); } else if (o.t === 'pump') fuses.push({ o, t: .22 + Math.random() * .2 }); else if (o.t === 'goose') shoo(o); else { o.ok = false; burst(o, KIND[o.t], 8); if (o.t === 'hydrant') geysers.push({ x: o.x, y: o.y, t: 14 }); } });
  for (const t of traffic.slice()) { const d = Math.hypot(t.x - x, t.y - y); if (d < 9) { const v = Math.min(11, 13000 / heavy(t)) * (1 - d / 13); knock(t, (t.x - x) / (d || 1) * v, (t.y - y) / (d || 1) * v, (Math.random() - .5) * 4); } }
  const dx = car.x - x, dy = car.y - y, d = Math.hypot(dx, dy) || 1; if (d < 10) { const k = (1 - d / 14) * Math.min(1, 2600 / CARS[carId].mass); car.vx += dx / d * 8 * k; car.vy += dy / d * 8 * k; if (!car.air) { car.air = true; car.airT = 0; car.z = .05; car.vz = 6 * k; } } jolt(Math.max(.2, 1 - d / 30)); trouble(.3);
}
function ramp(o) {                                    // up the slope, then off the end
  const c = Math.cos(o.h), s = Math.sin(o.h), u = (car.x - o.x) * c + (car.y - o.y) * s, v = -(car.x - o.x) * s + (car.y - o.y) * c, go = car.vx * c + car.vy * s; if (car.air || Math.abs(v) > 1.9 || u < -3.4 || u > 3.4) return;
  if (go > 5) { if (u > 1.2) { car.air = true; car.airT = 0; car.z = 1.3; car.vz = Math.min(8.6, 2.6 + go * .17); thump(320, .2, .35); } else car.z = Math.max(0, (u + 2.6) / 5.2 * 1.3); }
  else if (go < -1 && u > 0) { const hit = push(c, s, 0, 1.3); if (hit > 3) crash(hit, car.x, car.y); } else car.z = Math.max(0, Math.min(1.3, (u + 2.6) / 5.2 * 1.3)) * (u < 2.8 ? 1 : 0);
}
function fly(dt) {                                    // no steering in the air
  car.airT += dt; car.x += car.vx * dt; car.y += car.vy * dt; car.vz -= 16 * (CARS[carId].float || 1) * dt; car.z += car.vz * dt; comboT = Math.max(comboT, 1); if (car.z > 0) return; const t = car.airT, v = -car.vz; car.z = car.vz = 0; car.air = false; lastWheel = null; if (hopping) { hopping = false; thump(300, .08, .12); return; }
  jolt(Math.min(.8, v * .07)); thump(300, .3, Math.min(.5, v * .05)); for (let i = 0; i < 12; i++) puff(car.x + (Math.random() - .5) * 2, car.y + (Math.random() - .5) * 2, .2, 1); if (t > .35) award(t * 260, t > 1.1 ? 'Huge air' : t > .8 ? 'Big air' : 'Air', car.x, car.y, t > .8);
}
/* ---- two wheels: riders who jump clear, and falling off yourself ---- */
const walkers = [], JACKET = [[.86, .30, .28], [.28, .50, .86], [.96, .74, .26], [.30, .66, .46], [.62, .42, .80], [.92, .93, .97]], wearing = id => JACKET[id % JACKET.length];
function hopOff(t, vx, vy) { const a = Math.atan2(vy, vx) + (Math.random() < .5 ? 1.2 : -1.2); walkers.push({ x: t.x, y: t.y, e: t.e, z: .8, vx: vx * .25 + Math.cos(a) * 3.2, vy: vy * .25 + Math.sin(a) * 3.2, vz: 5, h: t.h, t: 0, ride: t, c: wearing(t.id) }); }
function wipeout() { const q = CARS[carId]; if (!q.two && !q.foot || q.sled || car.down > 0 || car.safe > clock || !driving) return; car.down = 1.3; combo = 0; driftPts = 0; car.vx *= .55; car.vy *= .55; jolt(.6); toast(q.foot ? 'Watch the traffic!' : 'Wipeout!'); }
function walk(dt) { for (let i = walkers.length - 1; i >= 0; i--) { const p = walkers[i]; p.t += dt; sinkTo(p, dt); if (p.z > 0 || p.vz > 0) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 16 * dt; if (p.z < 0) p.z = p.vz = 0; } else p.h = Math.atan2(car.y - p.y, car.x - p.x); if (traffic.includes(p.ride) || p.t > 25 || Math.hypot(p.x - car.x, p.y - car.y) > viewR + 60) walkers.splice(i, 1); } }
/* People are stacked from round slices like the cars. style (0 to 1, from people.js) picks hair, hats, bags and long coats. */
const dim = (c, k) => c.map(v => v * k), SHOE = [[.92, .93, .97], [.20, .19, .24], [.48, .32, .22]], BAG = [[.82, .34, .30], [.24, .44, .62], [.26, .28, .36], [.90, .66, .28]];
function head(put, zc, L, c, cold, f) {               // put(u, v, z, length, width, colour): u forward, v to the side, z up. f: how far the head leans forward
  const s = L.s, skin = L.skin, hair = L.hair, knit = cold && s < .78, cap = !cold && s > .80, long = s > .30 && s < .62, hat = s * 10 % 1 < .5 ? dim(c, .72) : BAG[Math.floor(s * 97) % 4];
  for (let q = -.24; q < .25; q += .068) {            // a ball: face in front, hair behind and on top
    const d = 2 * Math.sqrt(Math.max(.008, .066 - q * q)), top = q > .09; put(f, 0, zc + q, d, d * .96, skin); if (!(knit && q > .03) && !(cap && top)) put(f - (top ? .015 : .075), 0, zc + q + .008, top ? d * 1.1 : d * .92, d * 1.08, dim(hair, top ? 1.12 : .95));
    if (knit && q > .03 || cap && top) put(f, 0, zc + q + .012, d * 1.16, d * 1.16, q < .1 ? dim(hat, 1.2) : hat);
  }
  for (const e of [-1, 1]) put(f + .235, e * .09, zc + .005, .055, .055, [.13, .11, .16]);
  if (knit) for (const q of [.28, .34]) put(f, 0, zc + q, .15, .15, [.95, .96, 1]); if (cap) put(f + .2, 0, zc + .10, .24, .30, dim(hat, .8)); if (long) for (let q = -.42; q < -.14; q += .07) put(f - .17, 0, zc + q, .18, .38, hair); else if (s < .12 && !cold) for (const q of [.2, .27]) put(f - .14, 0, zc + q, .19, .19, hair);
}
const plainLook = (c, L) => L || { skin: [.95, .78, .66], hair: [.30, .20, .15], legs: [.22, .25, .40], s: .7 };
function person(x, y, z, h, c, cross, gait, amp, L) { // gait and amp swing the legs and arms; L is a look from people.js
  L = plainLook(c, L); const m = L.m || 1, k = .075, s = L.s, cold = WHITE(), C = Math.cos(h) * m, S = Math.sin(h) * m, put = (u, v, q, l, w, col, sq) => spr(x + C * u - S * v, y + S * u + C * v, z + q * CARZ * m, h, l * m, w * m, sq ? OFF.sq : OFF.dot, 0, col[0], col[1], col[2]), shoe = cold ? SHOE[2] : SHOE[Math.floor(s * 31) % 3], bag = BAG[Math.floor(s * 53) % 4];
  spr(x, y, .07, 0, .66, .56, OFF.dot, 0, .1, .1, .16); amp = amp || 0; const bob = Math.abs(Math.cos(gait || 0)) * amp * .16, tip = Math.min(.12, amp * .22), hem = cold ? .60 : .74, sleeve = cold ? c : L.skin;
  for (const d of [-1, 1]) {
    const a = (gait || 0) + (d > 0 ? Math.PI : 0), w = Math.sin(a) * amp, lift = Math.max(0, Math.cos(a)) * amp * .42;      // the foot comes up as the leg swings forward
    for (let q = 0; q < .80; q += k) { const t = 1 - q / .8, knee = Math.sin(t * Math.PI) * lift * .9, u = w * t + knee; if (q < .14) put(u + .05, d * .115, q + lift, .34, .18, dim(shoe, q < .07 ? .75 : 1)); else put(u, d * .11, q + lift * t, .21 - t * .03, .20 - t * .03, dim(L.legs, .82 + q * .3)); }
    if (cross && d > 0) { const o = Math.sin(clock * 9) * .12; for (let q = 0; q < .56; q += k) put(.03, .27 + q * .12 + o * q / .5, 1.27 + q, .15, .15, q > .44 ? L.skin : q > .22 ? sleeve : c); continue; }
    for (let q = 0; q < .56; q += k) { const t = q / .56, u = -w * .95 * t + t * t * (.06 + amp * .30); put(u + tip * (1 - t), d * (.255 + Math.sin(t * 2.6) * .045), 1.29 - q + bob + t * t * amp * .22, .155, .145, q > .48 ? L.skin : dim(q > .22 ? sleeve : c, .9)); }
  }
  for (let q = hem; q < 1.36; q += k) { const t = (q - .74) / .62, w = q < .74 ? .46 : .39 + .13 * Math.sin(Math.max(0, Math.min(1, t * 1.15)) * Math.PI * .62) - Math.max(0, t - .82) * .9, e = tip * Math.max(0, t); put(e, 0, q + bob, .29 + (q < .74 ? .05 : 0), w, dim(s > .62 && s < .78 && t > .45 && t < .68 ? [.95, .95, .97] : c, q < hem + .07 ? .68 : .84 + Math.max(0, t) * .24)); }
  if (s > .55 && s < .92) for (let q = .88; q < 1.32; q += k) put(-.215 + tip * .7, 0, q + bob, q > 1.24 ? .15 : .2, q > 1.24 ? .26 : .33, dim(bag, q < 1.06 ? .8 : 1), q < 1.2);
  if (cold) for (const q of [1.34, 1.40]) put(tip, 0, q + bob, .33, .33, dim(bag, 1.1)); else put(tip, 0, 1.37 + bob, .16, .16, dim(L.skin, .88));
  head((u, v, q, l, w, col) => put(u, v, q, l, w, col), 1.60 + bob, L, c, cold, tip * 1.3);
}
function lying(x, y, z, h, c, L) {                    // stretched out after a dive or a fall, head towards h
  L = plainLook(c, L); const C = Math.cos(h), S = Math.sin(h), put = (u, v, q, l, w, col) => spr(x + C * u - S * v, y + S * u + C * v, z + q, h, l, w, OFF.dot, 0, col[0], col[1], col[2]), cold = WHITE(), sleeve = cold ? c : L.skin; spr(x, y, .07, h, 1.9, .7, OFF.dot, 0, .1, .1, .16);
  for (const d of [-1, 1]) { for (const q of [.08, .16]) { put(-.52, d * .13, q, .78, .2, dim(L.legs, .8 + q)); put(-.92, d * .15, q, .22, .2, SHOE[1]); put(.50, d * .30, q, .52, .16, sleeve); put(.76, d * .32, q, .15, .15, L.skin); } }
  for (let q = .07; q < .36; q += .07) { const w = Math.sqrt(1 - ((q - .17) / .24) ** 2); put(.08, 0, q, .78, .50 * w, dim(c, .78 + q * .8)); } for (let q = .06; q < .46; q += .07) { const d = 2 * Math.sqrt(Math.max(.006, .0506 - (q - .25) ** 2)); put(.62, 0, q, d, d, q > .2 ? dim(cold ? c : L.hair, cold ? .72 : 1) : L.skin); }
}

/* ---------- on foot ---------- */
const garaged = [], folk = People(), YOU = { skin: [.95, .78, .66], hair: [.30, .20, .15], legs: [.20, .24, .42], s: .70 }, MINE = [.96, .84, .36]; let crowdOn = false, stepT = 0, lastFoot = null;
const onFoot = () => carId === 'foot';
function stride(s, dt) {                              // walk the way you press, as seen on screen; Shift runs
  const snow = surf.kind === 'grass' && WHITE(), c = CARS.foot; let a = (keys.right ? 1 : 0) - (keys.left ? 1 : 0), b = (keys.gas ? 1 : 0) - (keys.brake ? 1 : 0); const l = Math.hypot(a, b) || 1, top = s.down > 0 ? 0 : (keys.boost ? c.run : c.walk) * (surf.kind === 'water' ? .4 : snow ? .88 : 1);
  const C = Math.cos(cam.a), S = Math.sin(cam.a), wx = (a * C - b * S) / l * top, wy = (a * S + b * C) / l * top, k = Math.min(1, dt * (s.down > 0 ? 3 : snow ? 7 : 12)); s.vx += (wx - s.vx) * k; s.vy += (wy - s.vy) * k; s.x += s.vx * dt; s.y += s.vy * dt; s.v = Math.hypot(s.vx, s.vy); s.slip = 0;
  if (wx || wy) { const d = Math.atan2(wy, wx) - s.h, e = Math.atan2(Math.sin(d), Math.cos(d)); s.h += e * Math.min(1, dt * 14); } s.gait = (s.gait || 0) + s.v * dt * (s.v > 6 ? 2.6 : 3.3);
}
function hop() { if (car.air || car.down > 0 || surf.kind === 'water') return; car.air = hopping = true; car.airT = 0; car.z = .05; car.vz = 5.2; }
function footsteps() {                                // soft steps, and prints left behind in the snow
  if (car.air || car.v < 1 || car.down > 0) { lastFoot = null; return; } const n = Math.floor((car.gait || 0) / Math.PI); if (n === lastFoot) return; lastFoot = n; const snow = surf.kind === 'grass' && WHITE(); thump(snow ? 2600 : 700, .05, snow ? .05 : .035); if (!snow) return;
  const c = Math.cos(car.h), s = Math.sin(car.h), e = n % 2 ? .17 : -.17, x = car.x - s * e, y = car.y + c * e, P = [[-.2, -.1], [.2, -.1], [-.2, .1], [.2, -.1], [.2, .1], [-.2, .1]], o = markN % MAXM * 18; marks.set(P.flatMap(([u, v]) => [x + c * u - s * v, y + s * u + c * v, .8 + enc(car.e)]), o); gl.bindBuffer(gl.ARRAY_BUFFER, markB); gl.bufferSubData(gl.ARRAY_BUFFER, o * 4, marks, o, 18); markN++;
}
function brush(o, moving) {                           // you, on foot, against a vehicle: a fast one sends you tumbling, and that is all
  if (o.grace > clock || car.air && car.z > CARS[o.kind].height) return; const [d, nx, ny] = gapCars(car, 'foot', o, o.kind); if (d >= 0) return; car.x -= nx * d; car.y -= ny * d;
  const vx = moving ? Math.cos(o.h) * o.v : o.vx || 0, vy = moving ? Math.sin(o.h) * o.v : o.vy || 0, hit = -((car.vx - vx) * nx + (car.vy - vy) * ny), sp = Math.hypot(vx, vy); if (sp > 3.5 && hit > 3) { if (car.down > 0) return; wipeout(); if (car.down > 0) { car.vx = vx * .45 + nx * 5; car.vy = vy * .45 + ny * 5; } if (moving && !o.ref) { o.v *= .3; honk(o); } thump(500, .25, .3); } else { const n = car.vx * nx + car.vy * ny; if (n < 0) { car.vx -= n * nx; car.vy -= n * ny; } }
}
function wallAt(x, y, z) { let best = null, m = .35; for (const e of at(edges, x, y)) { if (!stops(e, z || 0)) continue; const p = closest(x, y, e), d = Math.hypot(x - p[0], y - p[1]); if (d < m && d > 1e-5) { m = d; best = [(x - p[0]) / d, (y - p[1]) / d, .35 - d]; } } return best; }
const onStreet = (x, y) => at(roadCells, x, y).some(e => { if (!e[4].rank) return false; const p = closest(x, y, e); return Math.hypot(x - p[0], y - p[1]) < halfOf(e, p) + .2; }), pathsAt = (x, y) => { const S = sectorAt(x, y); return S && S.paths || []; };
const OOPS = ['Whoa!', 'Hey!', 'Yikes!', 'Watch it!', 'Eek!']; let oopsT = 0;
function shout(p, text) { pops.push({ name: text + p.id, text, x: p.x, y: p.y, e: p.e, t: 0, big: false }); if (pops.length > 8) pops.shift(); }
const folkEnv = { threats: [], halt: (p, ux, uy) => !!RAIL.train && p.e > -1 && p.e < 2 && RAIL.gap(p.x, p.y) > 2.7 && RAIL.gap(p.x + ux * 2.8, p.y + uy * 2.8) < 2.9 && RAIL.soon(p.x, p.y, 9), paths: pathsAt, wall: wallAt, road: onStreet, scared(p, q) { if (q.ref !== car) return; shout(p, OOPS[p.id % OOPS.length]); thump(1400, .08, .08); trouble(.05); if (clock > oopsT) { oopsT = clock + 20; toast('Careful, people are walking here'); } } };
const low0 = p => !p.line.up && high.under.some(u => Math.hypot(u.x - p.x, u.y - p.y) < u.half) ? -1.2 : 0;      // ...but they do go under the railroad
function people(dt) {                                 // who is out, and what they have to watch for
  const T = folkEnv.threats; T.length = 0; const add = (o, kind, vx, vy, ref) => T.push({ x: o.x, y: o.y, e: o.e || 0, h: o.h, vx, vy, L: EXT[kind][0] + EXT[kind][1], w: EXT[kind][1], ref });
  if (!onFoot() && !(car.z > 1.9)) add(car, carId, car.vx, car.vy, car); for (const t of traffic) add(t, t.kind, Math.cos(t.h) * t.v, Math.sin(t.h) * t.v); for (const c of cops) add(c, 'police', c.vx, c.vy); for (const o of loose) add(o, o.kind, o.vx, o.vy); if (RAIL.train) for (const c of RAIL.train.cars) if (c.ok && Math.hypot(c.x - car.x, c.y - car.y) < viewR + 80) add(c, c.kind, Math.cos(c.h) * c.v, Math.sin(c.h) * c.v, c);
  const l = folk.list, R = viewR + 70, want = Math.round((air.night > .5 ? 24 : 42) * (air.rain > .5 ? .55 : 1) * (on('game') ? 1.5 : 1)); let free = 0; for (let i = l.length - 1; i >= 0; i--) if (Math.hypot(l[i].x - car.x, l[i].y - car.y) > R + 30) l.splice(i, 1); else if (!l[i].spot) free++;
  for (let i = 0; i < (crowdOn ? 1 : want) && free + i < want; i++) { const a = Math.random() * 6.283, r = Math.random() * R; folk.spawn(pathsAt(car.x + Math.cos(a) * r, car.y + Math.sin(a) * r), car.x, car.y, crowdOn ? viewR + 4 : 5, R, (x, y) => !!sectorAt(x, y) && sectorAt(x, y).state === 'live' && !odd(x, y)); } crowdOn = true;
  for (const p of l) p.e = p.e === undefined ? p.line.up ? high.level(p.x, p.y) : high.floor(p.x, p.y, low0(p)) : high.floor(p.x, p.y, Math.max(p.e, low0(p)));      // footpaths are never down on a sunken freeway, so look from street level
  folk.step(dt, folkEnv);
  if (onFoot()) for (const p of l) { const dx = car.x - p.x, dy = car.y - p.y, d = Math.hypot(dx, dy); if (Math.abs(p.e - car.e) < 2 && d < .6 && d > .01 && !car.air) { car.x += dx / d * (.6 - d); car.y += dy / d * (.6 - d); } }
}
function drawFolk(seen) {
  for (const p of folk.list) if (sn < MAXS - 1400 && seen(p.x, p.y, 2, 4)) { raiseTo(p.e); if (p.role === 'kid') costume(p.x, p.y, p.z, p.h, p.cos, 1, p.gait, p.v, p.spot && p.spot.cheer); else if (p.state === 'dive' || p.state === 'down') lying(p.x, p.y, p.z, p.h, p.look.c, p.look); else { if (p.role) held(p); person(p.x, p.y, p.z, p.h, p.look.c, p.state === 'mad' || p.state === 'wave' || !!p.spot && (p.spot.cheer || p.role === 'wave'), p.gait, Math.min(.34, p.v * .2), p.look); } } raiseTo(0);
}
function hello() { car.hi = clock + 1.4; for (const p of folk.list) if (p.state === 'walk' && Math.hypot(p.x - car.x, p.y - car.y) < 11) { p.state = 'wave'; p.t = -Math.random() * .3; p.from = car; shout(p, p.id % 3 ? 'Hi!' : 'Hello!'); } }
function getOut() {                                   // step out of the car, or bail out if it is still moving
  if (!driving || onFoot()) return; if (riding === 'job') { toast('Finish the mission first'); return; } if (job && job.J.kind !== 'taxi') { toast('You need a car for this mission'); return; } if (car.air) return;
  const q = CARS[carId], c = car, ch = Math.cos(c.h), sh = Math.sin(c.h), sp = Math.hypot(c.vx, c.vy), bike = q.two; let spot = null; for (const [u, v] of [[.3, 1], [.3, -1], [-q.length / 2 / (q.width / 2 + .9) - .9, 0]]) { const o = EXT[carId][1] + .75, x = c.x + ch * u * (v ? 1 : o) - sh * v * o, y = c.y + sh * u * (v ? 1 : o) + ch * v * o; if (!wallAt(x, y, c.e) && !odd(x, y) && clear(c.x, c.y, x, y)) { spot = [x, y, v ? Math.atan2(ch * v, -sh * v) : c.h + Math.PI]; break; } }
  if (!spot) { toast('No room to get out here'); return; } leave(); if (sp < 7 && !bike) { c.vx = c.vy = 0; const o = loose[loose.length - 1]; if (o) { o.vx *= .3; o.vy *= .3; } } riding = 'foot'; carId = 'foot'; tint = null; car = born(spot[0], spot[1], spot[2], c.e); near = null; lastWheel = null; driftPts = driftT = 0; boosting = false; snapView = true; thump(300, .09, .25);
  if (sp > 7) { car.vx = c.vx * .7; car.vy = c.vy * .7; car.down = 1.2; car.h = Math.atan2(c.vy, c.vx); jolt(.5); toast('Bail out!'); }
}
function roomy(x, y, r) {                             // clear ground, off the street and away from walls, trees and everything else
  if (!offRoad(x, y, r + .2) || odd(x, y) || surface(x, y).kind === 'water') return false; for (const e of at(edges, x, y)) { const p = closest(x, y, e); if (Math.hypot(x - p[0], y - p[1]) < r + .2) return false; }
  let ok = true; near4(trunks, x, y, 4, o => { if (Math.hypot(o.x - x, o.y - y) < o.r + r + .2) ok = false; }); near4(things, x, y, 6, o => { if (o.ok && Math.hypot(o.x - x, o.y - y) < (o.t === 'car' ? CARS[o.kind].length / 2 : KIND[o.t].r) + r) ok = false; }); return ok;
}
function park(kind, t, x, y, h, yours) { const o = { t: 'car', kind, tint: t, x, y, h, ok: true, q: .5, extra: true, hot: 0, own: !!yours, seen: 0 }; insert(o); strays.push(o); if (yours) garaged.push(o); return o; }
let oddT = 0;
function carsHome() {                                 // come to the Chapel and your own cars are there, wherever you left them. Any that is close to you stays put
  const d = Math.hypot(HOME.x - car.x, HOME.y - car.y); if (d > viewR + 160 || riding === 'job' || job) return;
  (yr ? rides : OWN).forEach((id, i) => { if (carId === id && riding === 'own') return; const o = garaged.find(o => o.kind === id); const [sx, sy] = toScreen(HOME.x, HOME.y, 0), seen = sx > -120 && sx < W + 120 && sy > -120 && sy < H + 120; if (o && (seen || Math.hypot(o.x - car.x, o.y - car.y) < 150 || Math.hypot(o.x - HOME.x, o.y - HOME.y) < 90)) return;
    const was = o && o === mine; if (o) takeAway(o); const [x, y, h] = HOME.spots[i % HOME.spots.length], n = park(id, rgb01(paint[id]), x, y, h, true); if (was) mine = n; });
}
function oneOffs(dt) {                                // the one-of-a-kind vehicles wait at their own spots, and go back there once you have left them behind
  if ((oddT -= dt) > 0) return; oddT = .5; carsHome();
  for (const id in ONEOFF) { const [x, y, h] = ONEOFF[id].at, out = strays.filter(o => o.kind === id && !o.march), open = ONEOFF[id].when ? isOut(id) : !ONEOFF[id].seasons || ONEOFF[id].seasons.includes(sky.season), d = Math.hypot(x - car.x, y - car.y);
    if (out.length) { if (!open) for (const o of out) if (Math.hypot(o.x - x, o.y - y) < 2) takeAway(o); continue; } if (carId === id || !open || d > viewR + 160 || d < 4 || !sectorAt(x, y)) continue; park(id, tintFor(id, 0), x, y, h); }
}
function settleIn() {                                 // you on the sidewalk, and your own cars parked close by
  arrive = false; const any = $('any').value; if (!yr && any && CARS[any].boat) { riding = 'found'; enter(any, tintFor(any), 6200, 3390, .8, 0, 0, 0); toast('Lake Lansing is all yours', 3000); return; }
  const a = car, c = Math.cos(a.h), s = Math.sin(a.h), spots = []; for (let u = -48; u <= 48; u += 3) for (let v = -24; v <= 24; v += 1) if (Math.abs(v) > 2) spots.push([a.x + c * u - s * v, a.y + s * u + c * v, Math.hypot(u, v)]); spots.sort((p, q) => p[2] - q[2]);
  const me = spots.find(p => roomy(p[0], p[1], .5) && plain(p[0], p[1])) || spots.find(p => roomy(p[0], p[1], .5)) || [a.x - s * 3, a.y + c * 3], used = [[me[0], me[1], 2.6]], cast = yr ? [] : [ownId, ...OWN.filter(k => k !== ownId)].map(k => [k, rgb01(paint[k]), true]); if (WHITE() && !yr) cast.push(['snowmobile', tintFor('snowmobile'), false]); if (yr) { const l = STARTERS.filter(k => odds(k, 'street', sky.season, 0, 0, a.x, a.y) && !(WHITE() && CARS[k].two)), k = l[Math.floor(Math.random() * l.length)]; cast.push([k, tintFor(k), false]); } else if (any) cast.unshift([any, tintFor(any), false]);
  spots.sort((p, q) => Math.hypot(p[0] - me[0], p[1] - me[1]) - Math.hypot(q[0] - me[0], q[1] - me[1])); let first = null;
  for (const [kind, t, yours] of cast) { const l = CARS[kind].length / 2 - .6, w = CARS[kind].width / 2 + .35, fits = p => used.every(o => Math.hypot(o[0] - p[0], o[1] - p[1]) > o[2] + (Math.abs((o[0] - p[0]) * c + (o[1] - p[1]) * s) > 3 ? 2.9 : 1.6)) && [-l, 0, l].every(u => roomy(p[0] + c * u, p[1] + s * u, w)), p = spots.find(p => fits(p) && plain(p[0], p[1])) || spots.find(fits); if (!p && !yours && kind === 'snowmobile') continue;
    const q = p || [a.x + c * 8 * (first ? -1 : 1), a.y + s * 8 * (first ? -1 : 1)], o = park(kind, t, q[0], q[1], a.h, yours); used.push([q[0], q[1], 2.9]); if (!first) first = o; if (yours && !mine) mine = o; }
  riding = 'foot'; carId = 'foot'; tint = null; car = born(me[0], me[1], first ? Math.atan2(first.y - me[1], first.x - me[0]) : a.h, a.e); cam.x = car.x; cam.y = car.y; snapView = true; crowdOn = false; folk.list.length = 0; toast(yr ? 'Your own cars are at the Chapel. Take any ride you find' : 'Walk up to a car and press F to drive', yr ? 7000 : 4200);
}
function rider(kind, x, y, h, lean, up, c, v, id) {   // someone in the saddle: legs, back, arms and a helmet, leaning with the bike
  const q = CARS[kind], k = .09, C = Math.cos(h), S = Math.sin(h); x += C * (q.sit || 0) * SHAPE[kind].scale; y += S * (q.sit || 0) * SHAPE[kind].scale; const st = q.seat, r = q.reach, pedal = kind === 'bicycle' ? clock * Math.min(14, Math.abs(v) * 1.5) + id : 0;
  const part = (u, w, z0, z1, a, b, l, col, du) => { for (let z = z0; z < z1; z += k) { const Z = z * CARZ, t = (z - z0) / (z1 - z0), U = (u + (du || 0) * t) * 1.3, V = w * 1.3 - lean * Z; spr(x + C * U - S * V, y + S * U + C * V, Z + up + .05, h, a, b, l, 0, ...col); } };
  const mid = (u, w, q, a, b, col) => part(u, w, q, q + .01, a, b, OFF.dot, col);
  for (const s of [-1, 1]) { const f = kind === 'bicycle' ? pedal + (s > 0 ? Math.PI : 0) : 0, fu = kind === 'bicycle' ? .06 + Math.cos(f) * .15 : r > .3 ? -.2 : .2, fz = kind === 'bicycle' ? .28 + Math.sin(f) * .13 : .3, n = Math.max(3, Math.ceil((st - fz) / .07));
    for (let i = 0; i <= n; i++) { const t = i / n; mid(fu + (-.1 - fu) * t + Math.sin(t * Math.PI) * .24, s * (.17 + Math.sin(t * Math.PI) * .04), fz + (st - fz) * t, .24, .18, dim([.25, .28, .43], .8 + t * .25)); } mid(fu + .05, s * .18, fz - .07, .33, .18, [.14, .14, .18]); mid(fu + .05, s * .18, fz, .28, .17, [.22, .22, .27]); }
  for (let q = 0; q < .5; q += .065) { const t = q / .5; mid(-.2 + r * t, 0, st + q, .33, .38 + Math.sin(Math.min(1, t * 1.2) * 1.9) * .13, dim(c, .8 + t * .28)); }
  const hu = -.18 + r * 1.15, helm = c[2] > .9 ? [.88, .28, .28] : [.92, .94, 1], bike = kind === 'bicycle';
  for (const s of [-1, 1]) for (let i = 0; i <= 5; i++) { const t = i / 5; mid(-.14 + r * .85 + (.48 - r * .25) * t, s * (.24 + Math.sin(t * Math.PI) * .05), st + .42 - t * (.16 + r * .12), .17, .15, t > .9 ? [.16, .16, .2] : dim(c, .88)); }
  for (let q = -.2; q < .21; q += .065) { const d = 2 * Math.sqrt(Math.max(.01, .0506 - q * q)), face = q > -.13 && q < .07; mid(hu, 0, st + .74 + q, d, d, bike && q < .02 ? [.95, .78, .66] : dim(helm, .85 + (q + .2) * .5)); if (face && !bike) mid(hu + .07, 0, st + .745 + q, d * .84, d * .8, [.12, .15, .24]); if (bike && q > .02) mid(hu, 0, st + .745 + q, d * 1.18, d * 1.08, Math.floor(q * 15) % 2 ? dim(helm, .7) : helm); }
}
const STOPS = { canopy: ['Stop here to fill up', 'Filled up'], wash: ['Stop here for a wash', 'Squeaky clean'], fast: ['Stop here for a snack', 'Order up'], cafe: ['Stop here for a coffee', 'Coffee to go'] };
function places(dt) { walk(dt); people(dt);
  for (let i = fuses.length - 1; i >= 0; i--) if ((fuses[i].t -= dt) < 0) { const o = fuses.splice(i, 1)[0].o; if (o.ok) { o.ok = false; explode(o.x, o.y); award(300, 'Chain reaction', o.x, o.y, true); } }
  for (let i = blasts.length - 1; i >= 0; i--) if ((blasts[i].t += dt) > 9) blasts.splice(i, 1);
  for (let i = flyers.length - 1; i >= 0; i--) { const g = flyers[i]; g.t += dt; g.x += Math.cos(g.h) * g.v * dt; g.y += Math.sin(g.h) * g.v * dt; g.z += dt * (3.4 - g.t * .3); if (g.t > 6) flyers.splice(i, 1); }
  const speed = Math.hypot(car.vx, car.vy); stopHint = ''; if (speed > 14 || car.air) { stopT = 0; return; } let at = null;
  for (const b of buildings) { const q = STOPS[b.u]; if (!q || onFoot() && (b.u === 'canopy' || b.u === 'wash') || b.visit > clock || Math.abs(b.x - car.x) + Math.abs(b.y - car.y) > b.rad * 1.5 + 14) continue; let d = inside(b.r, car.x, car.y) ? 0 : 99; if (d) segs(b.r[0], true, (x, y, p, r) => { const c = closest(car.x, car.y, [x, y, p, r]); d = Math.min(d, Math.hypot(c[0] - car.x, c[1] - car.y)); }); if (d < 9) { stopHint = q[0]; if (d < 6.5) at = b; } }
  if (!at || speed > 1.5) { stopT = 0; return; } if ((stopT += dt) < .7) return; stopT = 0; at.visit = clock + 60; boost = 1; award(80, STOPS[at.u][1], car.x, car.y, true); chime(523, 784); if (at.u === 'wash') for (let i = 0; i < 60; i++) bits.push({ x: car.x + (Math.random() - .5) * 4, y: car.y + (Math.random() - .5) * 4, z: 1 + Math.random() * 2, vx: (Math.random() - .5) * 4, vy: (Math.random() - .5) * 4, vz: 3 + Math.random() * 5, c: i % 2 ? [.9, .97, 1] : [.6, .85, 1], s: .3, t: 0 });
}
function drawPlaces(seen, st) {
  for (const b of blasts) if (seen(b.x, b.y, 16, 12)) {
    if (b.t < .7) { const k = b.t / .7, R = 3 + k * 7; for (let z = 0; z < R * .9; z += st * 2) { const w = 2 * Math.sqrt(Math.max(0, R * R - z * z)) * (1 - k * .25); spr(b.x, b.y, z + k * 3, z + b.t * 6, w, w, OFF.blob, 1, 1, .92 - k * .5 - z * .03, .55 - k * .45); } }
    const f = Math.max(0, 1 - b.t / 9); for (let i = 0; i < 5; i++) { const a = i * 1.26, x = b.x + Math.cos(a) * 1.1, y = b.y + Math.sin(a) * 1.1, H = (1.3 + Math.sin(clock * 13 + i * 2) * .5) * f; for (let z = .1; z < H; z += st) spr(x, y, z, z * 3 + clock * 5, .9 * (1 - z / H * .8), .9 * (1 - z / H * .8), OFF.blob, 1, 1, .75 - z / H * .4, .25); } lamp(b.x, b.y, 0, 0, b.t < .7 ? 34 : 14, (b.t < .7 ? 2 : .9) * f, (b.t < .7 ? 1.2 : .45) * f, .25 * f);
  }
  drawWorks(seen); drawHaunts(seen); drawXmas(seen); drawFolk(seen); for (const p of walkers) if (seen(p.x, p.y, 2, 4)) { raiseTo(p.e); person(p.x, p.y, p.z, p.h, p.c, p.z <= 0); } raiseTo(0);
  for (const g of flyers) if (seen(g.x, g.y, 3, g.z + 2)) { const w = .25 + Math.abs(Math.sin(g.t * 11)) * 1.1, c = Math.cos(g.h), s = Math.sin(g.h); spr(g.x, g.y, .07, g.h, .7, .4, OFF.dot, 0, .1, .1, .16); for (let z = 0; z < .28; z += st) spr(g.x, g.y, g.z + z, g.h, .95, .4, OFF.dot, 0, .50, .42, .36); spr(g.x, g.y, g.z + .25, g.h, .4, w * 1.6, OFF.sq, 0, .40, .33, .29); spr(g.x + c * .6, g.y + s * .6, g.z + .2, g.h, .6, .14, OFF.sq, 0, .1, .1, .12); }
}

/* ---------- traffic, and changing cars ---------- */
let heat = 0; const CROWD = 42, wails = (kind, id) => kind === 'ambulance' || kind === 'fire' || kind === 'police' && id % 3 === 0; let sirens = [];
function drive(dt) {
  const clear = t => traffic.every(o => Math.hypot(o.x - t.x, o.y - t.y) > 16) && strays.every(o => Math.hypot(o.x - t.x, o.y - t.y) > 12) && Math.hypot(car.x - t.x, car.y - t.y) > 24;
  const lo = filled ? viewR + 14 : 26, hi = viewR + (filled ? 170 : 120);
  const busy = crowd(); if (traffic.length > busy) for (const t of traffic.slice()) if (traffic.length > busy && Math.hypot(t.x - car.x, t.y - car.y) > viewR + 24) { net.drop(t); pull1(traffic, t); }
  for (let i = 0; i < (filled ? 1 : busy) && traffic.length < busy; i++) { const mix = tableFor('street', car.x, car.y), snowed = on('snow'); if (snowed) { for (const k of ['bus', 'schoolbus', 'garbage', 'taxi']) delete mix[k]; mix.plow = 260; } if (PENNY && Math.hypot(PENNY.x - car.x, PENNY.y - car.y) < 420 && mix.mover) mix.mover *= 4; for (const o of traffic) if (FLEET[o.kind].tier > 1 && !(snowed && o.kind === 'plow' && traffic.filter(q => q.kind === 'plow').length < 3)) delete mix[o.kind]; const kind = pickKind(Math.random(), mix), t = net.spawn(kind, car.x, car.y, lo, hi, clear); if (t) { t.tint = tintFor(kind); t.siren = wails(kind, t.id); if (on('game') && Math.hypot(t.x + 316, t.y - 186) < 1400 && !t.siren) { t.pace *= .85; if (FLEET[kind].tier < 1 && Math.random() < .6) t.tint = Math.random() < .55 ? [.13, .42, .28] : [1, 1, 1]; } traffic.push(t); } } filled = true;
  for (const t of traffic.slice()) if (Math.hypot(t.x - car.x, t.y - car.y) > viewR + 230) { net.drop(t); pull1(traffic, t); }
  const ob = (o, kind, v, t) => ({ x: o.x, y: o.y, e: o.e || 0, h: o.h, v, L: EXT[kind][0], w: EXT[kind][1] / 1.1, ref: o, t }), obs = traffic.map(t => ob(t, t.kind, t.v, t)); obs.push(ob(car, carId, onFoot() ? 0 : car.v)); for (const p of folk.list) if ((!p.spot || p.role && p.role !== 'dig' && p.role !== 'crew' && p.role !== 'kid' && p.role !== 'guide' && p.role !== 'carol') && onStreet(p.x, p.y)) obs.push({ x: p.x, y: p.y, e: p.e || 0, h: p.h, v: 0, L: .05, w: .35, ref: p }); for (const o of strays) if (o.ok) obs.push(ob(o, o.kind, o.march && show ? show.v : 0));
  sirens = traffic.filter(t => t.siren).map(t => ({ x: t.x, y: t.y, h: t.h, v: t.v, ref: t, kind: t.kind })); if (BEACON[carId]) sirens.push({ x: car.x, y: car.y, h: car.h, v: car.v, ref: car, kind: carId === 'oldfire' ? 'fire' : carId }); for (const c of cops) { sirens.push({ x: c.x, y: c.y, h: c.h, v: Math.max(4, c.v), ref: c, kind: 'police' }); obs.push(ob(c, 'police', c.v)); }
  for (const u of high.under) if (Math.hypot(u.x - car.x, u.y - car.y) < viewR + 260) for (const t of traffic.slice()) if (!t.lid && Math.hypot(t.x - u.x, t.y - u.y) < 30 && Math.abs((t.e || 0) - u.z) < 2.5 && Penny.bites(u, t.x, t.y, t.h, t.v, CARS[t.kind].length, CARS[t.kind].height)) { t.lid = true; const o = knock(t, -Math.cos(t.h) * 3.2, -Math.sin(t.h) * 3.2, 0); o.lid = true; o.rest = clock + 2; munch(o); }      // the roof comes off once, and then it fits
  for (const t of traffic) t.h0 = t.h; for (const t of net.step(traffic, dt, clock, obs, honk, sirens)) { net.drop(t); pull1(traffic, t); } for (const t of traffic) if (CARS[t.kind].two) { const w = Math.atan2(Math.sin(t.h - t.h0), Math.cos(t.h - t.h0)) / Math.max(dt, .001); t.tilt = (t.tilt || 0) + (Math.max(-.45, Math.min(.45, -w * t.v * .07)) - (t.tilt || 0)) * Math.min(1, dt * 6); }
  for (const o of strays.slice()) {                   // shaken drivers pull themselves together and carry on
    if (!o.extra || o === mine || o.own) continue; const far = Math.hypot(o.x - car.x, o.y - car.y); if (far > viewR + 230) { takeAway(o); continue; }
    if (o.back && !loose.includes(o) && clock > (o.rest || 0) + 2.5 && far > 5) { const t = o.back; o.back = null; if (net.rejoin(t, o.x, o.y, o.h)) { takeAway(o); t.honkT = clock + 1; traffic.push(t); } }
  }
}
function findRide() {                                 // the closest vehicle within reach
  near = null; if (!onFoot()) return; let best = 2.4; const look = (o, moving) => { if (!o.ok && !moving || o.grace > clock || Math.abs(o.x - car.x) + Math.abs(o.y - car.y) > 26) return; const g = gapCars(car, carId, o, o.kind)[0], d = g + .5 * (1 - Math.cos(Math.atan2(o.y - car.y, o.x - car.x) - car.h)); if (g < 2.4 && (!near || d < best)) { best = d; near = o; } };      // of several, the one you face
  near4(things, car.x, car.y, 13, o => { if (o.t === 'car') look(o); }); for (const o of loose) look(o); for (const t of traffic) look(t, true);
}
const rgb01 = p => hex(p).map(v => v / 255);
function leave() {                                    // the car you step out of stays in the world
  const o = { t: 'car', kind: carId, tint, x: car.x, y: car.y, e: car.e, h: car.h, ok: true, q: .5, extra: true, hot: 0, grace: clock + 1, seen: clock + 3 }; shove(o, car.vx * .9, car.vy * .9, 0); o.moved = false; if (riding === 'own') { mine = o; o.own = true; garaged.push(o); }
}
let riding = 'foot';
const wet = (x, y, r) => { for (let i = 0; i < 8; i++) if (surface(x + Math.cos(i * .785) * r, y + Math.sin(i * .785) * r).kind !== 'water') return false; return surface(x, y).kind === 'water'; };      // open water for r metres around
function refloat() { for (const gap of [4, 2.2]) for (let d = 0; d < 90; d += 3) for (let i = 0; i < 16; i++) { const x = car.x + Math.cos(i * .393) * d, y = car.y + Math.sin(i * .393) * d; if (wet(x, y, gap)) { let h = car.h, far = 0; for (let k = 0; k < 12; k++) { let n = 0; const a = car.h + k * .524; while (n < 40 && surface(x + Math.cos(a) * n, y + Math.sin(a) * n).kind === 'water') n += 3; if (n > far) { far = n; h = a; } } return born(x, y, h, 0); } } return null; }
function enter(kind, t, x, y, h, vx, vy, e) { arrive = false; if (onFoot() !== (kind === 'foot')) snapView = true; carId = kind; tint = t; car = born(x, y, h, e); car.vx = vx; car.vy = vy; car.v = vx * Math.cos(h) + vy * Math.sin(h); lastWheel = null; driftPts = driftT = 0; near = null; jolt(.3); thump(420, .16, .3); for (let i = 0; i < 8; i++) puff(x, y, .1, .9); }
function driverOut(o) { const s = Math.sin(o.h), c = Math.cos(o.h), w = EXT[o.kind][1] + .8, x = o.x - s * w, y = o.y + c * w, l = pathsAt(x, y); if (wallAt(x, y, o.e) || !l.length) return; const p = folk.make(x, y, l[0].p, 0, 1); let best = 1e9; for (const q of l) for (let i = 0; i < q.p.length / 2; i++) { const d = Math.hypot(q.p[i * 2] - x, q.p[i * 2 + 1] - y); if (d < best) { best = d; p.line = q.p; p.i = i; } } p.state = 'mad'; p.from = car; p.h = o.h; shout(p, 'My car!'); }
function swap() {
  if (!driving) return; if (!onFoot()) { getOut(); return; } if (car.down > 0) return; findRide(); const o = near; if (!o) { toast('Get next to a car, then press F'); return; }
  const moving = traffic.includes(o), home = o === mine || !!o.own, vx = moving ? Math.cos(o.h) * o.v : loose.includes(o) ? o.vx : 0, vy = moving ? Math.sin(o.h) * o.v : loose.includes(o) ? o.vy : 0;
  if (moving) { net.drop(o); pull1(traffic, o); if (CARS[o.kind].two) hopOff(o, 0, 0); else driverOut(o); } else if (o.extra) takeAway(o); else { if (loose.includes(o)) { pull1(loose, o); insert(o); } pull1(strays, o); o.ok = false; }
  riding = home ? 'own' : 'found'; if (home) ownId = o.kind; enter(o.kind, o.tint, o.x, o.y, o.h, vx, vy, o.e); if (chase && chase.hide > .3) { escaped('Switched cars. Clean getaway!'); return; }
  if (home) toast('Back in your ' + CARS[ownId].name); else { const fresh = !driven.has(o.kind); driven.add(o.kind); const tier = FLEET[o.kind].tier; toast(CARS[o.kind].name + (fresh ? ', ' + TIERS[tier].toLowerCase() + '. ' + driven.size + ' of ' + Object.keys(CARS).length + ' found' : '')); if (fresh) { try { localStorage.setItem('michigan-driver-found', JSON.stringify([...driven])); } catch (e) { /* private mode */ } } if (fresh) award(CASH[tier], tier > 1 ? TIERS[tier] + ' find' : 'New ride', car.x, car.y, true); else if (BEACON[carId]) toast('Lights and siren on. Traffic will pull over.'); }
}
function callCar() {                                  // your own car, wherever you are
  if (!driving) return; if (yr) { toast('Your cars are where you left them. Tab shows the map', 3000); return; } if (chase) { toast('Not with the police behind you'); return; } if (riding === 'job') { toast('Finish the mission first'); return; } if (riding === 'own') { toast('You are already in your own car'); return; }
  for (const o of garaged.slice()) if (o.kind === ownId) takeAway(o); const c = surf.kind === 'water' ? onRoad(car.x, car.y, 0) : car; riding = 'own'; enter(ownId, rgb01(paint[ownId]), c.x, c.y, c.h, c.vx, c.vy, c.e); toast('Back in your ' + CARS[ownId].name);
}
function hits() {
  const q = CARS[carId], [hl, hw] = EXT[carId], ch = Math.cos(car.h), sh = Math.sin(car.h), speed = Math.hypot(car.vx, car.vy);
  const gap = (x, y) => { const u = Math.max(-hl, Math.min(hl, (x - car.x) * ch + (y - car.y) * sh)), px = car.x + ch * u, py = car.y + sh * u, d = Math.hypot(px - x, py - y) || .001; return [d, (px - x) / d, (py - y) / d]; };
  for (const o of loose.slice()) bump(o); for (const t of traffic.slice()) if (Math.abs(t.x - car.x) + Math.abs(t.y - car.y) < 30) bump(t, true);
  near4(things, car.x, car.y, 13, o => {
    if (!o.ok || Math.abs((o.e || 0) - (car.e || 0)) > 1.8) return; const K = KIND[o.t];
    if (o.t === 'car') { bump(o); return; } if (o.t === 'ramp') { ramp(o); return; } if (o.t === 'goose') { if (Math.hypot(o.x - car.x, o.y - car.y) < 5 + speed * .3) shoo(o); return; } if ((car.z || 0) > K.h) return;
    const [d, nx, ny] = gap(o.x, o.y);
    if (d < hw + K.r) {
      if (onFoot() ? K.cost > .02 || speed < 6 : speed < 2.2) { push(nx, ny, hw + K.r - d, 1); return; }
      o.ok = false; trouble(o.t === 'lamp' || o.t === 'tent' ? .05 : .015); const k = 1 - K.cost * q.plow * (boosting ? .3 : 1); car.vx *= k; car.vy *= k; burst(o, K, speed); jolt(.05 + K.cost * 3);
      thump(o.t === 'bank' || o.t === 'bush' ? 700 : o.t === 'snowman' ? 900 : 2400, .18, .22);
      if (o.t === 'hydrant') geysers.push({ x: o.x, y: o.y, t: 14 });
      if (o.t === 'pump') explode(o.x, o.y);
      award(K.pts, K.name || { cone: 'Cone', trash: 'Trash can', bush: 'Bush', bank: 'Snowbank', snowman: 'Snowman!', pumpkin: 'Pumpkin!', flamingo: 'Flamingo!', gnome: 'Gnome!', leaves: 'Leaves', tent: 'Tailgate!', bench: 'Bench', sign: 'Sign', hydrant: 'Hydrant!', lamp: 'Lights out' }[o.t], o.x, o.y, K.pts >= 75);
    }
  });
  if (!car.air) for (const c of cops.slice()) ram(c);
  if (Math.abs(car.e || 0) < 1.8) near4(trunks, car.x, car.y, 9, o => {
    const [d, nx, ny] = gap(o.x, o.y);
    if (d < hw + o.r) { const hit = push(nx, ny, hw + o.r - d, 1.2); o.seen = clock + 3; if (hit > 3 && !onFoot()) crash(hit, o.x, o.y); }
    else nearMiss(o, d - hw - o.r, speed);
  });
}
function nearMiss(o, d, speed) { if (d < .85 && speed > 15 && !(o.seen > clock)) { o.seen = clock + 4; o.pend = clock + .12; award(30 + speed, 'Near miss', car.x, car.y); } }
function ouch(hit) { const s = job && job.seat; if (!s || hit < 6 || s.ow > clock) return; s.ow = clock + 1.5; s.bumps++; say(['Ouch!', 'Easy!', 'My neck!', 'Hey, watch it!'][s.bumps % 4]); }      // a passenger feels every hard knock
function crash(hit, x, y) { jolt(Math.min(1, hit * .05)); thump(260, .4, Math.min(.6, hit * .03)); for (let i = 0; i < Math.min(14, hit); i++) puff(x, y, .05, .9); ouch(hit); if (hit > 9) { combo = 0; driftPts = 0; } if (hit > 6) wipeout(); }
function jolt(k) { if (!CALM) shake = Math.max(shake, Math.min(1, k)); }   // the hardest recent knock counts; a run of small ones never adds up
function tumble(dt) {                                  // shoved cars, debris, broken hydrants
  for (let i = loose.length - 1; i >= 0; i--) {
    const o = loose[i], sp = Math.hypot(o.vx, o.vy); o.x += o.vx * dt; o.y += o.vy * dt; o.h += o.w * dt; const f = Math.max(0, 1 - dt * 7 / Math.max(sp, .1)); o.vx *= f; o.vy *= f; o.w *= 1 - Math.min(1, dt * 2.2); sinkTo(o, dt);
    const [eL, eW] = EXT[o.kind];
    for (const s of [-1, 0, 1]) { const px = o.x + Math.cos(o.h) * s * eL, py = o.y + Math.sin(o.h) * s * eL; for (const e of at(edges, px, py)) { if (!stops(e, o.e || 0, o.lid ? 0 : CARS[o.kind].height)) continue; const p = closest(px, py, e), nx = px - p[0], ny = py - p[1], d = Math.hypot(nx, ny); if (d < eW && d > 1e-4) { o.x += nx / d * (eW - d); o.y += ny / d * (eW - d); const vn = (o.vx * nx + o.vy * ny) / d; if (vn < 0) { o.vx -= 1.3 * vn * nx / d; o.vy -= 1.3 * vn * ny / d; } } } }
    const into = (p, moving) => {                      // one sliding car meets another: momentum is shared by weight
      if (sp < 1.5) return; const [d, nx, ny] = gapCars(o, o.kind, p, p.kind); if (d >= 0) return; const pvx = moving ? Math.cos(p.h) * p.v : 0, pvy = moving ? Math.sin(p.h) * p.v : 0, hit = -((o.vx - pvx) * nx + (o.vy - pvy) * ny); if (hit <= .3) return;
      const m = heavy(p) / (heavy(p) + heavy(o)), kx = pvx - nx * hit * 1.2 * (1 - m), ky = pvy - ny * hit * 1.2 * (1 - m); o.vx += nx * hit * 1.2 * m; o.vy += ny * hit * 1.2 * m; const w = (Math.random() - .5) * hit * .3 * (1 - m);
      if (moving) { if (hit < 2) return; honk(p); p = knock(p, kx, ky, w); } else shove(p, kx, ky, w); if (hit > 3 && o.hot && Math.hypot(o.x - car.x, o.y - car.y) < 60) award(60, 'Pile up', p.x, p.y); if (!(p.hot > clock)) p.hot = clock;
    };
    for (const t of traffic.slice()) if (Math.abs(t.x - o.x) + Math.abs(t.y - o.y) < 26) into(t, true);
    near4(things, o.x, o.y, 11, p => { if (p === o || !p.ok || Math.abs((p.e || 0) - (o.e || 0)) > 1.8) return; if (p.t === 'car') { into(p); return; } if (p.t === 'ramp' || p.t === 'goose') return; const K = KIND[p.t], d = Math.hypot(p.x - o.x, p.y - o.y); if (d < 1.5 + K.r && sp > 2) { p.ok = false; burst(p, K, sp); if (p.t === 'pump') explode(p.x, p.y); if (o.hot) award(K.pts, 'Chain hit', p.x, p.y); } });
    if (sp < .25) { o.vx = o.vy = o.w = 0; pull1(loose, o); o.rest = clock; insert(o); }
  }
  for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t > 2.6) { bits.splice(i, 1); continue; } if (b.f === undefined) { b.f = car.e || 0; b.z += b.f; } b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vz -= 19 * dt; if (b.z < b.f) { b.z = b.f; b.vz *= -.4; b.vx *= .6; b.vy *= .6; } }
  for (let i = geysers.length - 1; i >= 0; i--) { const g = geysers[i]; g.t -= dt; if (g.t < 0) { geysers.splice(i, 1); continue; } if (bits.length < 380) for (let k = 0; k < 2; k++) bits.push({ x: g.x, y: g.y, f: 0, z: .3, vx: (Math.random() - .5) * 3, vy: (Math.random() - .5) * 3, vz: 9 + Math.random() * 4, c: [.75, .9, 1], s: .28, t: 1.2 }); }
  for (let i = pops.length - 1; i >= 0; i--) if ((pops[i].t += dt) > 1.1) pops.splice(i, 1);
}
function scoring(dt) {
  const speed = Math.hypot(car.vx, car.vy);
  if (car.drift && car.slip > 2.2 && speed > 7 && (surf.kind !== 'water' || CARS[carId].boat)) { driftT += dt; driftPts += car.slip * speed * dt * .75; boost = Math.min(1, boost + dt * .22); comboT = Math.max(comboT, 1.2); }
  else if (driftPts) { if (driftT > .45) award(driftPts, driftT > 2.5 ? 'Huge drift' : driftT > 1.2 ? 'Great drift' : 'Drift', car.x, car.y, driftT > 1.2); driftPts = driftT = 0; }
  if (comboT > 0 && (comboT -= dt) <= 0) combo = 0;
  if (boost < .01) spent = true; else if (!keys.boost || boost > .3) spent = false;      // an empty boost stays off until it is let go or partly refilled; otherwise it sputters on and off
  boosting = keys.boost && !onFoot() && !spent && (CARS[carId].boat ? surf.kind === 'water' : surf.kind !== 'water'); if (boosting) { boost = Math.max(0, boost - dt * .34); } else boost = Math.min(1, boost + dt * .035);
}

/* ---------- tyre marks and smoke ---------- */
const FOAM = [.84, .93, 1];
function wake(dt) {                                   // foam behind a boat, and spray off the bow when it is quick
  if (surf.kind !== 'water' || Math.hypot(car.vx, car.vy) < 1.5) return; puffT += dt; if (puffT < .03) return; puffT = 0; const q = CARS[carId], c = Math.cos(car.h), s = Math.sin(car.h), L = q.length / 2 * SHAPE[carId].scale, w = q.width / 2, v = Math.hypot(car.vx, car.vy);
  for (const k of [-1, 1]) { puff(car.x - c * L - s * w * k * .8, car.y - s * L + c * w * k * .8, .05, .5 + Math.min(.6, v * .02), FOAM); if (v > 9 && bits.length < 380) bits.push({ x: car.x + c * L * .5 - s * w * k, y: car.y + s * L * .5 + c * w * k, z: .2, vx: car.vx * .5 - s * k * (2 + Math.random() * 3), vy: car.vy * .5 + c * k * (2 + Math.random() * 3), vz: 2 + Math.random() * v * .12, c: [.80, .92, 1], s: .16 + Math.random() * .16, t: 1.7 }); }
}
function tracks(inp, dt) {
  if (onFoot()) { lastWheel = null; skidding = false; footsteps(); return; } if (CARS[carId].boat) { lastWheel = null; skidding = false; wake(dt); return; } const q = CARS[carId], S = SHAPE[carId], ch = Math.cos(car.h), sh = Math.sin(car.h), v = Math.abs(car.v), snow = surf.kind === 'grass';
  if (car.air) { lastWheel = null; skidding = false; return; } const launch = inp.gas && v > .2 && v < (carId === 'models' ? 7 : 3.5);
  skidding = surf.kind !== 'water' && (car.slip > 1.9 || boosting && v < 20 || inp.hand && v > 3 || inp.brake && car.v > 9 || launch);
  const spray = snow && v > 7;
  puffT += dt; const now = [-1, 1].map(s => { const fx = (S.axles[1] === undefined ? -.3 : S.axles[1]) * q.length * SHAPE[carId].scale, fy = q.sled ? s * .55 : q.two ? 0 : s * (q.width / 2 - .16) * SHAPE[carId].scale; return [car.x + ch * fx - sh * fy, car.y + sh * fx + ch * fy]; });
  if ((skidding || spray) && puffT > (skidding ? .022 : .035)) { puffT = 0; for (const w of now) puff(w[0], w[1], .22, spray ? .55 + v * .025 : .8); }
  if ((skidding || snow) && v > .4) {
    if (lastWheel) { if (Math.hypot(now[0][0] - lastWheel[0][0], now[0][1] - lastWheel[0][1]) < .35) return;
      const a = (snow && !skidding ? .55 : .9) + enc(car.e);
      for (const i of [0, 1]) { const [ax, ay] = lastWheel[i], [bx, by] = now[i], L = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / L * .13, ny = (bx - ax) / L * .13, o = markN % MAXM * 18; if (L < 6) { marks.set([ax - nx, ay - ny, a, bx - nx, by - ny, a, bx + nx, by + ny, a, ax - nx, ay - ny, a, bx + nx, by + ny, a, ax + nx, ay + ny, a], o); gl.bindBuffer(gl.ARRAY_BUFFER, markB); gl.bufferSubData(gl.ARRAY_BUFFER, o * 4, marks, o, 18); markN++; } } }
    lastWheel = now;
  } else lastWheel = null;
}
function smoke(dt) { for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i]; p.t += dt; if (p.t > p.life) { puffs.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 1.6; p.vy *= 1 - dt * 1.6; p.z += dt * 1.5; p.r += dt * 1.5; } }

/* ---------- car sprites and garage ---------- */
const previews = {};
const toCanvas = d => { const c = document.createElement('canvas'); c.width = c.height = TEX; c.getContext('2d').putImageData(new ImageData(d, TEX, TEX), 0, 0); return c; };
const shadowOf = cv => { const c = document.createElement('canvas'); c.width = c.height = TEX; const g = c.getContext('2d'); g.drawImage(cv, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#0c0d18'; g.fillRect(0, 0, TEX, TEX); return c; };
function makePreview(id) { const body = carLayers(id, paint[id], false).map(toCanvas), wheel = wheelLayers(id).map(toCanvas); previews[id] = { body, wheel, dark: body.map(shadowOf), wdark: wheel.map(shadowOf) }; }
function drawPreview(id) {                              // drawn small, then enlarged by CSS
  const cv = $('pv-' + id), c = cv.getContext('2d'), P = previews[id], S = SHAPE[id], q = CARS[id], z = 1.25; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.imageSmoothingEnabled = false;
  const pass = (B, W, dx, dy) => { for (let k = 0; k < B.length; k++) {
    const base = () => { c.setTransform(1, 0, 0, 1, 0, 0); c.translate(cv.width / 2 + dx, Math.round(cv.height * (S.step > 1 ? .74 : .64) - k * .72 * S.step) + dy); c.scale(z, z * .72); c.rotate(spin); };
    if (W[k]) for (const ax of S.axles) for (const sd of [-1, 1]) { base(); c.translate(ax * q.length * PXM, sd * (q.width / 2 - .14) * PXM); c.drawImage(W[k], -TEX / 2, -TEX / 2); }
    base(); c.drawImage(B[k], -TEX / 2, -TEX / 2);
  } };
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) pass(P.dark, P.wdark, x, y);
  pass(P.body, P.wheel, 0, 0);
}
const ZOOKEY = 'michigan-driver-zoo', zooSeen = new Set(); let zoo = null, zooAt = 0, zooHint = '', zooIn = false, zooT = 0, calls = null, beastT = 0, wonder = false; const fams = [];
try { for (const id of JSON.parse(localStorage.getItem(ZOOKEY)) || []) if (Zoo.YARDS.some(Y => Y.id === id)) zooSeen.add(id); } catch (e) { /* private mode */ }
const face9 = H => ({ yaw: H.star ? -1.35 : -.8, pose: { winter: sky.season === 'winter', i: H.kind === 'elk' ? 2 : 0 } });
const { DUCKS, PRIZES } = Town, rides = [...OWN], ducks = new Set(), toHex = l => '#' + l.map(v => Math.round(Math.min(1, v) * 255).toString(16).padStart(2, '0')).join(''); try { for (const id of JSON.parse(localStorage.getItem('michigan-driver-ducks')) || []) if (DUCKS.some(d => d.id === id)) ducks.add(id); } catch (e) { /* private mode */ }
const paintsOf = id => [...CARS[id].paints || FLEET[id].paints.map(toHex), ...DUCKS.filter(d => ducks.has(d.id)).map(d => d.paint[1])], paintName = (p, i) => (DUCKS.find(d => d.paint[1] === p) || { paint: ['Paint ' + (i + 1)] }).paint[0];
function swatches(id) { $('car-' + id).querySelector('.paints').innerHTML = paintsOf(id).map((p, i) => `<button class="sw" style="background:${p}" data-p="${p}" title="${paintName(p, i)}" aria-label="${paintName(p, i)}"></button>`).join(''); }
function card(id) { const c = CARS[id], prize = Object.values(PRIZES).find(p => p[0] === id); if (!paint[id]) paint[id] = paintsOf(id)[0];
  const d = document.createElement('div'); d.className = 'car'; d.id = 'car-' + id; d.tabIndex = 0; d.setAttribute('role', 'radio');
  d.innerHTML = `<canvas id="pv-${id}" width="84" height="66"></canvas><h2>${c.year ? c.year + ' ' : ''}${c.name}</h2><p>${c.blurb || prize[1]}</p>
    <dl><dt>Power</dt><dd>${c.hp} hp</dd><dt>0–60</dt><dd>${c.zeroSixty.toFixed(1)} s</dd><dt>Weight</dt><dd>${Math.round(c.mass * 2.20462).toLocaleString('en-US')} lb</dd>${c.trim ? `<dt>Trim</dt><dd>${c.trim}</dd>` : ''}</dl>
    <div class="paints"></div>`;
  $('cars').append(d); swatches(id); makePreview(id);
  d.onclick = e => { const p = e.target.dataset && e.target.dataset.p; if (p) { paint[id] = p; makePreview(id); } if (onFoot()) for (const o of garaged) { if (o.kind === id) { o.tint = rgb01(paint[id]); mine = o; } } else if (id !== carId || riding !== 'own') { if (mine) takeAway(mine); riding = 'own'; const v = car; carId = id; car = born(v.x, v.y, v.h, v.e); } ownId = id; if (!onFoot()) tint = rgb01(paint[id]); mark(); };
  d.onkeydown = e => { if (e.target === d && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); d.click(); } };
}
function prizes() { for (const g in PRIZES) { const id = PRIZES[g][0]; if (!rides.includes(id) && DUCKS.every(d => g !== 'all' && d.g !== g || ducks.has(d.id))) { rides.push(id); card(id); } } }
for (const id of OWN) card(id); prizes();
function mark() { for (const id of rides) { $('car-' + id).setAttribute('aria-checked', id === ownId); for (const b of $('car-' + id).querySelectorAll('.sw')) b.classList.toggle('on', b.dataset.p === paint[id]); } }
for (const g of new Set(START.map(s => s.group))) { const el = document.createElement('optgroup'); el.label = g; START.forEach((s, i) => { if (s.group === g) el.append(new Option(s.label, i)); }); $('start').append(el); }
function place(i) { car = onRoad(START[i].b.x, START[i].b.y, START[i].lane); choice = i; focus = START[i].b; cam.x = driving ? car.x : focus.x; cam.y = driving ? car.y : focus.y; snapView = true; lastWheel = null; }
let moved = false; $('start').onchange = e => { place(+e.target.value); moved = true; };
function garage(open) { if (open && job) endJob(); if (open && chase) endChase(); if (open) showFound(); driving = !open; if (open) focus = null; else { cam.x = car.x; cam.y = car.y; cam.lx = cam.ly = 0; shake = 0; pull = 1; }   // cut straight to the car
  $('garage').hidden = !open; $('hud').hidden = open; if (open) { saveYear(); menu(!yr); } if (!open && moved) { restock(); riding = 'foot'; carId = 'foot'; tint = null; arrive = true; score = combo = driftPts = 0; boost = .6; moved = false; } for (const k in keys) keys[k] = false; snapView = true; if (!open) document.activeElement.blur(); }
$('go').onclick = () => { garage(false); audio(); };

/* ---------- time, seasons and weather ---------- */
function setSeason(id) { sky.season = id; SEASON = Sky.SEASONS[id]; Ground.season(SEASON.ground); RIM = hex(SEASON.rim); SNOWCAP = hex(SEASON.cap); growTrees(); Object.assign(SURF.grass, SEASON.off, { snow: id === 'winter' }); }
function rebuild() {                                  // the same place again, in other colours
  for (const S of [...live.values()]) drop(S); building = gen = CUR = part = null; for (const t of tiles.values()) gl.deleteTexture(t.x); tiles.clear(); dropLifts(); markN = 0; lastWheel = null; near = null; snapView = true; waiting = true; $('loading').hidden = false;
}
function setSky(what, id, quiet) {
  if (sky[what] === id) return; if (what === 'event') { sky.event = id; endEvent(); evT = 60; if (Town.EVENTS[id]) startEvent(id, true); } else if (what === 'season') { setSeason(id); rebuild(); for (const t of traffic.slice()) if (!odds(t.kind, 'street', id, 0, 0, t.x, t.y)) { net.drop(t); pull1(traffic, t); } } else sky[what] = id; if (id === 'off') { heat = 0; endChase(); } if (what === 'time') air.hour = Sky.TIMES[id][1]; if (what === 'weather') air.nextT = 0; if (ev && ev.id === 'snow' && !WHITE() || ev && ev.id === 'fireworks' && what === 'time' && !['night', 'cycle'].includes(id)) { endEvent(); sky.event = 'surprise'; }
  if (!quiet) { try { localStorage.setItem('michigan-driver-sky', JSON.stringify(sky)); } catch (e) { /* private mode */ } } skyMenus();
}
/* A day of the year in Free Play: the decorations, vehicles and events of that day. Time and weather stay as picked */
const cal = () => yr || (sky.date ? { y: 1, m: +sky.date.split('-')[0], d: +sky.date.split('-')[1], hour: air.hour } : null), offDate = () => { const q = cal(); if (!yr && q && Year.MONTHS[q.m].season !== sky.season) { sky.date = ''; keepSky(); skyMenus(); } };
const keepSky = () => { try { localStorage.setItem('michigan-driver-sky', JSON.stringify(sky)); } catch (e) { /* private mode */ } };
function setDate(m, d) {
  if (m < 0) { sky.date = ''; keepSky(); skyMenus(); return; } const on1 = Year.AGENDA.find(a => a.m === m && a.d === d); sky.date = m + '-' + d; setSky('season', Year.MONTHS[m].season, true);
  const id = on1 ? on1.ev : 'none'; if (sky.event === id) { endEvent(); sky.event = ''; } setSky('event', id, true); keepSky(); skyMenus();
}
function nextDate() {                                 // key 5. Without a date yet, it starts with the most festive month of the season
  if (yr) { stepSky('date'); return; } if (job && job.snow) { toast('Finish the mission first'); return; } const q = cal(); let m = q ? q.m : { winter: 11, spring: 4, summer: 6, fall: 9 }[sky.season], d = q ? q.d + 1 : 0; if (d > 6) { d = 0; m = (m + 1) % 12; }
  setDate(m, d); if (!ev) toast(Year.DAYS[d] + ' in ' + Year.MONTHS[m].name);
}
const skyName = what => what === 'event' ? Town.PICK[sky.event] : what === 'time' ? Sky.TIMES[sky.time][0] : what === 'season' ? SEASON.name : Sky.label(sky.weather, sky.season);
function stepSky(what) { if (yr) { toast('The year moves on by itself. Press Z to skip ahead', 3000); return; } if (what === 'season' && riding === 'job' && job && job.snow) { toast('Finish the mission first'); return; } const list = Object.keys(what === 'event' ? Town.PICK : what === 'time' ? Sky.TIMES : what === 'season' ? Sky.SEASONS : Sky.WEATHER); setSky(what, list[(list.indexOf(sky[what]) + 1) % list.length]); offDate(); if (what !== 'event' || !ev) toast((what === 'event' ? 'In town' : what[0].toUpperCase() + what.slice(1)) + ': ' + skyName(what)); }
function skyMenus() { $('sky-police').replaceChildren(new Option('They chase you', 'on'), new Option('They let it go', 'off')); $('sky-police').value = sky.police; $('sky-trains').replaceChildren(new Option('Now and then', 'some'), new Option('One after another', 'often'), new Option('None', 'none')); $('sky-trains').value = sky.trains; $('sky-event').replaceChildren(...Object.entries(Town.PICK).map(([k, n]) => new Option(n, k))); $('sky-event').value = sky.event; const q9 = sky.date ? sky.date.split('-').map(Number) : null; $('sky-month').replaceChildren(new Option('Any', -1), ...Year.MONTHS.map((M, i) => new Option(M.name, i))); $('sky-month').value = q9 ? q9[0] : -1; $('sky-day').replaceChildren(...(q9 ? Year.DAYS.map((D, i) => new Option([D, ...Year.AGENDA.filter(a => a.m === q9[0] && a.d === i).map(a => a.name)].join(': '), i)) : [new Option('Pick a month first', 0)])); $('sky-day').value = q9 ? q9[1] : 0; $('sky-day').disabled = !q9; const fill = (id, list, v) => { const el = $('sky-' + id); el.replaceChildren(...list.map(([k, n]) => new Option(n, k))); el.value = v; }; fill('time', Object.entries(Sky.TIMES).map(([k, v]) => [k, v[0]]), sky.time); fill('season', Object.entries(Sky.SEASONS).map(([k, v]) => [k, v.name]), sky.season); fill('weather', Object.keys(Sky.WEATHER).map(k => [k, Sky.label(k, sky.season)]), sky.weather); }
function showFound() {                                 // the collection, in the garage
  zooPage(); $('foundN').textContent = driven.size + ' of ' + Object.keys(CARS).length; { $('duckN').textContent = ducks.size + ' of ' + DUCKS.length; const li = (cls, a, b) => { const el = document.createElement('li'), t = document.createElement('small'); el.className = cls; el.textContent = a; t.textContent = b; el.append(t); return el; }, out = []; for (const g of ['Campus', 'Lansing', 'Okemos']) { const all = DUCKS.filter(d => d.g === g), n = all.filter(d => ducks.has(d.id)).length; out.push(li('area', g + ', ' + n + ' of ' + all.length, 'All ' + all.length + ': ' + CARS[PRIZES[g][0]].name.toLowerCase())); for (const d of all) out.push(ducks.has(d.id) ? li('', d.n, d.paint[0] + ' paint') : li('no', '???', d.hint)); } out.push(li('area', 'All ' + DUCKS.length + ' ducks', 'A monster truck')); $('ducks').replaceChildren(...out); } $('found').replaceChildren(...Object.keys(FLEET).sort((a, b) => FLEET[a].tier - FLEET[b].tier).map(id => { const f = FLEET[id], got = driven.has(id), el = document.createElement('li'), t = document.createElement('small'); el.className = 't' + f.tier + (got ? '' : ' no'); el.textContent = got ? CARS[id].name : '???'; t.textContent = TIERS[f.tier] + (!got && f.hint ? '. ' + f.hint : ''); el.append(t); return el; }));
}
showFound();
for (const w of ['time', 'season', 'weather', 'event', 'police', 'trains']) $('sky-' + w).onchange = e => { setSky(w, e.target.value); offDate(); };
$('sky-month').onchange = $('sky-day').onchange = () => setDate(+$('sky-month').value, $('sky-day').disabled ? 0 : +$('sky-day').value);
function weatherNow(dt, jump) {                       // moves everything smoothly towards what was chosen
  if (yr) air.hour = Year.sun(yr.hour, yr.m); else if (sky.time === 'cycle') air.hour = (air.hour + dt / Sky.HOUR) % 24; else { const d = Sky.TIMES[sky.time][1] - air.hour; air.hour += Math.abs(d) < .01 || jump ? d : Math.sign(d) * Math.min(Math.abs(d), dt * 6); }
  if (yr) { if (clock > air.nextT) { air.now = pickKind(Math.random() * .999, Year.MONTHS[yr.m].weather); air.nextT = clock + 70 + Math.random() * 80; } } else if (sky.weather !== 'change') air.now = sky.weather; else if (clock > air.nextT) { if (air.nextT || !air.now) { const o = ['clear', 'wet', 'wet', 'storm', 'fog', 'clear'].filter(k => k !== air.now); air.now = o[Math.floor(Math.random() * o.length)]; } air.nextT = clock + 50 + Math.random() * 60; }
  const q = Sky.WEATHER[air.now], white = WHITE(), k = jump ? 1 : 1 - Math.exp(-dt * .8), go = (n, v) => air[n] += (v - air[n]) * k; go('snow', white ? q.snow : 0); go('rain', white ? 0 : q.rain); go('fog', q.fog); go('wet', white ? 0 : q.wet); go('sun', q.sun); go('grip', q.grip); SURF.road.grip = air.grip * (on('snow') ? .88 : 1);
  const s = Sky.at(air.hour), dull = (1 - air.sun) * (1 - s.night); air.night = Math.min(1, s.night + dull * .3); air.S = s.sun.map(v => v * air.sun); air.A = s.sky.map((v, i) => v + dull * [.02, .03, .05][i]); air.dir = s.shadow;
  air.flash = Math.max(0, air.flash - dt * 3.2); if (q.bolt && !white && driving && !jobsOpen && !bigMap && (air.boltT -= dt) < 0) { air.boltT = 7 + Math.random() * 14; if (!CALM) air.flash = .7; const far = .25 + Math.random() * 1.6; if (kit && sound) kit.thunder(.5 / (1 + far * .5), ac.currentTime + far); }
}
setSeason(sky.season); skyMenus(); let skyWas = null;

/* ---------- golden ducks ---------- */
let quackT = 0, duckNear = null;
function duckStep(dt) {
  let best = 1e9, q = null; for (const d of DUCKS) if (!ducks.has(d.id)) { const k = Math.hypot(d.x - car.x, d.y - car.y); if (k < best) { best = k; q = d; } } duckNear = best < 110 ? q : null; if (!duckNear) { quackT = 0; return; }
  if ((quackT -= dt) < 0) { quackT = .7 + best * .03; if (kit && sound) kit.quack(.15 + .5 / (1 + (best / 30) ** 2), side(q), ac.currentTime); }
  const ch = Math.cos(car.h), sh = Math.sin(car.h), [hl, hw] = EXT[carId], u = Math.max(-hl, Math.min(hl, (q.x - car.x) * ch + (q.y - car.y) * sh)); if (Math.hypot(car.x + ch * u - q.x, car.y + sh * u - q.y) > hw + 1.1) return;
  ducks.add(q.id); duckNear = null; try { localStorage.setItem('michigan-driver-ducks', JSON.stringify([...ducks])); } catch (e) { /* private mode */ }
  for (let i = 0; i < 46; i++) { const a = Math.random() * 6.283, v = 2 + Math.random() * 6; bits.push({ x: q.x, y: q.y, z: 1, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 5 + Math.random() * 7, c: i % 3 ? [1, .8, .25] : [1, .96, .7], s: .25 + Math.random() * .25, t: 0 }); } jolt(.2);
  const had = rides.length; prizes(); for (const id of rides) swatches(id); mark(); showFound(); award(1000, 'Golden duck!', car.x, car.y, true); chime(659, 784, 988, 1319);
  toast(rides.length > had ? ducks.size + ' of ' + DUCKS.length + '. Now in your garage: ' + rides.slice(had).map(id => CARS[id].name.toLowerCase()).join(' and ') : 'Duck ' + ducks.size + ' of ' + DUCKS.length + '. New paint: ' + q.paint[0], 3600);
}
function drawDucks(seen, st) {
  for (const d of DUCKS) { if (ducks.has(d.id) || !seen(d.x, d.y, 4, 4)) continue; const a = clock * .7 + d.x, c = Math.cos(a), s = Math.sin(a), up = .75 + Math.sin(clock * 2.2) * .07, part = (u, z0, z1, l, w, col, o) => { const mid = (z0 + z1) / 2, r = (z1 - z0) / 2; for (let z = z0; z < z1; z += st) { const k = Math.sqrt(Math.max(.12, 1 - ((z - mid) / r) ** 2)), m = .82 + .3 * (z - z0) / (z1 - z0); spr(d.x + c * u, d.y + s * u, up + z, a, l * k, w * k, o || OFF.dot, 0, col[0] * m, col[1] * m, col[2] * m); } };
    for (let z = 0; z < .7; z += st) { const k = z < .15 || z > .55 ? 1.9 : 1.5; spr(d.x, d.y, z, .4, k, k, OFF.sq, 0, .55 + z * .2, .58 + z * .2, .68 + z * .2); }
    const G = [1, .76, .2]; part(0, 0, 1, 1.9, 1.25, G); part(-.85, .55, .95, .6, .5, G); part(.55, .75, 1.75, .95, .9, G); part(1.02, 1.05, 1.3, .55, .5, [1, .5, .14]); for (const e of [-1, 1]) spr(d.x + c * .78 - s * e * .32, d.y + s * .78 + c * e * .32, up + 1.42, a, .2, .2, OFF.sq, 0, .1, .1, .16);
    lamp(d.x, d.y, 0, 0, 11, .34 * (.3 + .7 * air.night), .24 * (.3 + .7 * air.night), .06); for (let i = 0; i < 3; i++) { const t = (clock * .6 + i / 3) % 1, b = i * 2.1 + Math.floor(clock * .6 + i / 3) * 1.7; spr(d.x + Math.cos(b) * 1.5, d.y + Math.sin(b) * 1.5, .6 + t * 2.4, 0, .22 * (1 - t), .22 * (1 - t), OFF.sq, 1, 1, .95, .6); } }
}

/* ---------- trains (tracks, timing, artwork and sounds are in trains.js) ---------- */
net.rails(g => gateOf.get(g)); let railVoice = null, hornT = 0, clackN = 0, struckT = -9, leapt = null; const REDS = [[.92, .24, .22], [.96, .97, 1]];
const heard = (x, y, r) => 1 / (1 + (Math.hypot(x - car.x, y - car.y) / r) ** 2);
function railStep(dt) {
  RAIL.step(dt, car.x, car.y, yr || sky.trains === 'some' ? [110, 260] : sky.trains === 'often' ? [12, 30] : null); const T = RAIL.train, speed = Math.hypot(car.vx, car.vy);
  for (const g of RAIL.gates) if (g.on && Math.abs(g.x - car.x) + Math.abs(g.y - car.y) < 40) {
    if (!onFoot() && speed > 5 && !car.air && g.arm > .6) g.posts.forEach((p, i) => { if (g.cut[i]) return; const q = closest(car.x, car.y, [p.x, p.y, p.x + Math.cos(p.h) * p.long, p.y + Math.sin(p.h) * p.long]); if (Math.hypot(q[0] - car.x, q[1] - car.y) > CARS[carId].width / 2 + .8) return; g.cut[i] = true; burst({ x: q[0], y: q[1] }, { r: 2, h: 1.4, bits: ['#eb3d38', '#f5f7ff'] }, speed); thump(900, .12, .3); jolt(.15); award(120, 'Snapped a gate', q[0], q[1]); });
    if (T && g.in > 0 && g.in < 3.2 && speed > 5 && !g.beat && RAIL.gap(car.x, car.y) < 1.6) { g.beat = T; award(400, 'Beat the train', car.x, car.y, true); } }
  for (const g of RAIL.gates) if (!g.on) g.beat = null;
  if (T) {
    for (const c of T.cars) if (c.ok && Math.abs(c.x - car.x) + Math.abs(c.y - car.y) < 40) meet(c, T);
    const shoveOff = (o, go) => { if (Math.abs(o.e || 0) > 2.4) return; for (const c of T.cars) if (c.ok && Math.abs(c.x - o.x) + Math.abs(c.y - o.y) < 24 && gapCars(o, o.kind, c, c.kind)[0] < 0) { const s = -(o.x - c.x) * Math.sin(c.h) + (o.y - c.y) * Math.cos(c.h) < 0 ? -1 : 1; go(Math.cos(c.h) * c.v * .55 - Math.sin(c.h) * s * 9, Math.sin(c.h) * c.v * .55 + Math.cos(c.h) * s * 9); if (loud(o) > .05) { burst(o, KIND.car, 9); thump(300, .5, .6 * loud(o)); } return; } };      // it cannot stop, so what stands on the tracks is thrown clear
    for (const t of traffic.slice()) shoveOff(t, (vx, vy) => knock(t, vx, vy, 3)); for (const o of strays.slice()) if (o.ok && !(o.flung > clock)) shoveOff(o, (vx, vy) => { o.flung = clock + 1; shove(o, vx, vy, 3); }); for (const c of cops) if (!(c.flung > clock)) shoveOff(c, (vx, vy) => { c.flung = clock + 1; c.vx = vx; c.vy = vy; });
  }
  railSound(T);
}
function meet(c, T) {                                 // you and a train. The train always wins, and all it costs is a tumble
  const H = Trains.KINDS[c.kind]; if (car.air && (car.z || 0) + (car.e || 0) > H) { if (leapt !== T && gapCars(car, carId, c, c.kind)[0] < 0) { leapt = T; award(1000, 'Jumped a train', car.x, car.y, true); } return; }
  const [d, nx, ny] = gapCars(car, carId, c, c.kind); if (d >= 0) return; const tx = Math.cos(c.h) * c.v, ty = Math.sin(c.h) * c.v, hit = -((car.vx - tx) * nx + (car.vy - ty) * ny), front = tx * nx + ty * ny; car.x -= nx * d; car.y -= ny * d; if (hit <= 0) return;
  if (hit > 3 && clock > struckT) { struckT = clock + 1.2; crash(hit, car.x, car.y); } car.vx += nx * hit * 1.3; car.vy += ny * hit * 1.3; if (front < 5) return;
  const s = -(car.x - c.x) * Math.sin(c.h) + (car.y - c.y) * Math.cos(c.h) < 0 ? -1 : 1; car.vx -= Math.sin(c.h) * s * 10; car.vy += Math.cos(c.h) * s * 10; if (!car.air) { car.air = true; car.airT = 0; car.z = .05; car.vz = 5.5; toast('The train always wins'); }
}
function railSound(T) {
  if (!kit) return; const on = driving && sound && !jobsOpen && !bigMap, t = ac.currentTime; if (!railVoice) { if (!T || !on) return; railVoice = Trains.Voice(ac, kit.panned, kit.noise); }
  let near = null, best = 1e9; if (T) for (const c of T.cars) if (c.ok) { const d = Math.hypot(c.x - car.x, c.y - car.y); if (d < best) { best = d; near = c; } }
  const head = T && T.cars[0].ok ? heard(T.cars[0].x, T.cars[0].y, 55) : 0, k = near ? heard(near.x, near.y, 32) : 0; railVoice.roll(on ? k : 0, on ? head : 0, t); if (!on || !T) return;
  const n = Math.floor(T.s / (Trains.SPACE / 2)); if (near && n !== clackN) { clackN = n; if (k > .05) railVoice.clack(.5 * k, side(near), t); }
  let bell = null, b = 0; for (const g of RAIL.gates) { if (g.on) { const v = heard(g.x, g.y, 26); if (v > b) { b = v; bell = g; } } if (g.in > 6 && g.in < 11.5 && t > hornT) { const v = Math.max(heard(T.x, T.y, 130), heard(g.x, g.y, 60) * .5); if (v > .04) hornT = t + 1 + railVoice.horn(.8 * v, side(T), t + .03, T.what === 'passenger'); } } if (bell && b > .03) railVoice.bell(.55 * b, side(bell), t + .02);
}
function drawRail(seen, st, far) {
  raiseTo(0); const NL = air.night, T = RAIL.train, W8 = WHITE(), dz = Trains.STEP * CARZ, size = TEX / PXM * Trains.SCALE;
  if (T && driving) for (const c of T.cars) if (c.ok && sn < MAXS - 1500 && seen(c.x, c.y, 11, 7)) {
    const h = c.h + (c.turn ? Math.PI : 0), C = Math.cos(h), S = Math.sin(h), n = Trains.LAYERS[c.kind], up = c.kind === 'stack' ? Math.floor(3.2 / Trains.STEP) : 99; spr(c.x, c.y, .06, h, Trains.LENGTH, 2.9, OFF.sq, 0, .09, .09, .14); const m = far ? 1 : 3;
    for (const g of [0, 1]) for (let i = 1; i < n; i++) { const q = i > up ? c.two : c.tint; for (let k = 0; k < m; k++) spr(c.x + C * size * (g - .5), c.y + S * size * (g - .5), i * dz + k * dz / m + .05, h, size, size, OFF.rail[c.kind] + g * n + i, .01, q[0], q[1], q[2]); }
    if (W8 && (c.kind === 'boxcar' || c.kind === 'rack' || c.kind === 'coach' || c.kind === 'stack')) spr(c.x, c.y, n * dz + .03, h, c.kind === 'stack' ? 11.4 : 14.6, 2.1, OFF.sq, 0, .85, .90, 1);
    if (c.kind === 'coach' && NL > .15) { for (let i = 0; i < 8; i++) for (const e of [-1, 1]) { const u = -5.46 + i * 1.56, v = e * 1.56; for (let z = 2.72; z < 3.5; z += st * .8) spr(c.x + C * u - S * v, c.y + S * u + C * v, z, h, 1.05, .1, OFF.sq, 1, 1, .84, .52); } lamp(c.x, c.y, 0, 0, 12, .5 * NL, .38 * NL, .2 * NL); }
    if (c === T.cars[0]) { const x = c.x + C * 7.4, y = c.y + S * 7.4; beam(x, y, h, 1, 46, .95, .9, .72); lamp(x, y, 0, 0, 9, .6 * (.3 + NL), .56 * (.3 + NL), .42 * (.3 + NL)); } if (c === T.cars[T.cars.length - 1]) { const f = Math.floor(clock * 1.5) % 2, x = c.x - Math.cos(c.h) * 7.9, y = c.y - Math.sin(c.h) * 7.9; spr(x, y, 2.2, h, .3, .3, OFF.dot, f ? 1 : 0, f ? 1 : .4, .1, .1); if (f) lamp(x, y, 0, 0, 6, .6, .06, .06); }
  }
  for (const g of RAIL.gates) if (seen(g.x, g.y, 22, 6)) g.posts.forEach((p, i) => {
    const C = Math.cos(p.h), S = Math.sin(p.h), f = Math.floor(clock * 1.7) % 2, a = (1 - g.arm * g.arm * (3 - 2 * g.arm)) * 1.42, ca = Math.cos(a), sa = Math.sin(a), sq = (x, y, z, w, h, c, code) => spr(x, y, z, p.h, w, h, OFF.sq, code || 0, ...c); for (let z = 0; z < 3.3; z += st) sq(p.x, p.y, z, .2, .2, [.72, .75, .82]); for (let z = 0; z < .9; z += st) sq(p.x, p.y, z, .7, .55, [.56, .59, .68]);
    for (const e of [-1, 1]) for (let q = -.85; q <= .86; q += .12) for (let k = 0; k < .2; k += st) sq(p.x + C * q * .8, p.y + S * q * .8, 3.35 + q * e * .55 + k, .16, .12, [.97, .97, 1]);
    for (const e of [-1, 1]) { const on = g.on && e > 0 === !!f, x = p.x + C * e * .48, y = p.y + S * e * .48; for (let z = 2.05; z < 2.6; z += st) sq(x, y, z, .52, .12, [.1, .1, .14]); for (let z = 2.17; z < 2.48; z += st) sq(x, y, z, .32, .2, on ? [1, .2, .16] : [.34, .09, .1], on ? 1 : 0); if (on) lamp(x, y, 0, 0, 8, .4 * (.25 + .75 * NL), .04, .03); }
    const L = g.cut && g.cut[i] && g.arm > .05 ? 1.2 : p.long; for (let l = -.9; l < L; l += .2) { const c = l < .2 ? [.5, .53, .6] : REDS[Math.floor(l / .9) % 2]; for (let k = 0; k < .2; k += st) sq(p.x + C * l * ca, p.y + S * l * ca, 1.15 + Math.max(-.8, l * sa) + k, .24, .13, c); } if (g.on && L > 2) for (const u of [.4, .7, .98]) { const l = p.long * u, on = u > .9 || (u < .5) === !!f; spr(p.x + C * l * ca, p.y + S * l * ca, 1.42 + l * sa, p.h, .2, .2, OFF.dot, on ? 1 : 0, on ? 1 : .4, .12, .1); }
  });
}

/* ---------- Potter Park Zoo (who lives where is in zoo.js, what they look like in beasts.js, their voices in calls.js) ---------- */
function zooGround(S, wallOf) {                       // fences stop everybody, at any height, so nothing with wheels ever gets in with the animals
  const box = r => Ground.bboxOf(r, 2), lane = Zoo.LANE; S.paths.push({ kind: 0, w: 2, p: lane, bb: Ground.bboxOf(lane, 3) });
  for (const Y of Zoo.YARDS) { segs(Y.ring, true, wallOf); if (Y.pool) { const a = { k: 'water', sub: 'zoo', r: [Y.pool], ang: 0, bb: box(Y.pool) }; S.areas.push(a); S.flats.push(a); S.wet.push(a); } }
  const paths = S.paths.filter(p => p.kind < 2 && Zoo.within(p.p[0], p.p[1], 60)).map(p => p.p); zooClear.length = 0;
  for (const Y of Zoo.YARDS) { const F = Zoo.front(Y.ring, paths), side = [3, -3].map(u => { const q = Zoo.rim(Y.ring, F.x - F.ny * u, F.y + F.nx * u); return { x: q[0] + F.nx * .3, y: q[1] + F.ny * .3, d: q[2] + (Zoo.inside(Y.ring, q[0] + F.nx * .3, q[1] + F.ny * .3) ? 9 : 0) }; }).sort((a, b) => a.d - b.d)[0]; F.sign = side; zooClear.push(F); }      // the sign stands a little to one side, so it hides nobody
  S.trees = S.trees.filter(t => { if (zooClear.some(F => Math.hypot(F.x - t[0], F.y - t[1]) < 5)) return false; const Y = Zoo.YARDS.find(Y => Zoo.inside(Y.ring, t[0], t[1])); return !Y || Y.fence !== 'net' && !Y.pool && Zoo.rim(Y.ring, t[0], t[1])[2] > 2.2 && rnd(t[0], t[1], 61) < .4; });
}
function zooOpen(S) {
  const near = S.solids.filter(b => Zoo.within(b.bb[0], b.bb[1], 20)), ponds = S.areas.filter(a => a.k === 'water' && a.sub !== 'zoo' && Zoo.within(a.bb[0], a.bb[1], 60)); let q = 77; const dice = () => (q = q * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 9; i++) dice();
  const solid = (x, y, r) => { if (r < 0) return ponds.some(a => inside(a.r, x, y)); let hit = false; near4(trunks, x, y, r + 1, o => { if (Math.hypot(o.x - x, o.y - y) < o.r + r) hit = true; }); return hit || near.some(b => x > b.bb[0] + 3 - r && x < b.bb[2] - 3 + r && y > b.bb[1] + 3 - r && y < b.bb[3] - 3 + r && (inside([b.r], x, y) || Zoo.rim(b.r, x, y)[2] < r)); };
  zoo = Zoo(dice, solid); zoo.S = S; zooAt = clock;
  for (const H of zoo.yards) { H.front = zooClear[zoo.yards.indexOf(H)]; H.label = [H.n, Zoo.who(H)]; H.bars = []; segs(H.ring, true, (ax, ay, bx, by) => { const L = Math.hypot(bx - ax, by - ay); H.bars.push({ ax, ay, bx, by, L, x: (ax + bx) / 2, y: (ay + by) / 2, a: Math.atan2(by - ay, bx - ax) }); }); H.crowd = null; }
}
const zooEnv = { you: { x: 0, y: 0, v: 0, foot: false, hi: false }, night: 0, say(b, kind) { if (!kit || !sound) return; if (!calls) calls = Calls(ac, kit.panned, kit.noise); calls.say(kind, .55 * loud(b), side(b), ac.currentTime + .02); }, mutter(b, text) { pops.push({ name: text, text, x: b.x, y: b.y, e: b.z, t: 0, big: false }); if (pops.length > 8) pops.shift(); } };
function zooStep(dt) {
  zooHint = ''; if (beastT && clock > beastT) { beastT = 0; $('beast').hidden = true; } if (!zoo || zoo.S.state !== 'live') { zoo = null; zooIn = false; fams.length = 0; return; } if (!Zoo.within(car.x, car.y, 260)) { zooIn = false; return; }
  const u = zooEnv.you; u.x = car.x; u.y = car.y; u.v = Math.hypot(car.vx, car.vy); u.foot = onFoot(); u.hi = car.hi > clock; zooEnv.night = air.night; wonder = xmasAt >= 0 && air.night > .3; zoo.step(dt, zooEnv); families(dt);
  const here = Zoo.within(car.x, car.y, 0); if (here && !zooIn && onFoot() && !busy()) { zooIn = true; toast((wonder ? 'Wonderland of Lights at Potter Park Zoo' : 'Potter Park Zoo') + (zooSeen.size < zoo.yards.length ? '. ' + zooSeen.size + ' of ' + zoo.yards.length + ' spotted' : ''), 3600); } else if (!Zoo.within(car.x, car.y, 120)) zooIn = false;
  let best = 13; for (const H of zoo.yards) { const d = Zoo.rim(H.ring, car.x, car.y)[2]; if (d < best) { best = d; zooHint = H.n + (!onFoot() ? '. Get out for a closer look' : H.who ? ': ' + Zoo.who(H) : ''); } }
  if (onFoot() && !beastT) for (const H of Zoo.spot(zoo, car.x, car.y)) if (!zooSeen.has(H.id) && H.near > .7) { spotted(H); break; }
}
function spotted(H) {
  zooSeen.add(H.id); try { localStorage.setItem(ZOOKEY, JSON.stringify([...zooSeen])); } catch (e) { /* private mode */ } showFound(); const all = zooSeen.size === Zoo.YARDS.length; Beasts.portrait($('beastPic'), H.kind, face9(H)); $('beastName').textContent = H.n; $('beastWho').textContent = Zoo.who(H); $('beastNote').textContent = H.note; $('beastN').textContent = zooSeen.size + ' of ' + Zoo.YARDS.length; $('beast').hidden = false; beastT = clock + 6.5;
  award(all ? 5000 : H.star ? 500 : 150, all ? 'Every animal spotted!' : 'Spotted!', car.x, car.y, all || H.star); if (all) { chime(523, 659, 784, 1047, 1319); toast('You have met everybody at the zoo', 4200); } else chime(659, 880);
}
function zooPage() {
  $('zooN').textContent = zooSeen.size + ' of ' + Zoo.YARDS.length; $('zoo').replaceChildren(...Zoo.YARDS.map(Y => { const got = zooSeen.has(Y.id), el = document.createElement('li'), cv = document.createElement('canvas'), t = document.createElement('small'), w = document.createElement('div'); el.className = got ? Y.star ? 'star' : '' : 'no'; cv.width = 56; cv.height = 48; Beasts.portrait(cv, Y.kind, { ...face9(Y), dark: !got }); w.append(got ? Y.n : '???'); t.textContent = got ? (Y.who ? Zoo.who(Y) + '. ' : '') + Y.note : Y.hint; w.append(t); el.append(cv, w); return el; }));
}
/* Families: some stand at the rails, some stroll with the children trailing behind */
let famT = 0; const child = (x, y) => { const p = folk.make(x, y, [x, y, x, y], 0, 1); p.look = { ...p.look, m: .66 }; p.pace = 2.2; return p; };
function families(dt) {
  for (let i = fams.length - 1; i >= 0; i--) { const f = fams[i], a = f.lead; if (!folk.list.includes(a) || a.spot) { for (const k of f.kids) pull1(folk.list, k); fams.splice(i, 1); continue; } f.kids.forEach((k, n) => { const s = n ? -.75 : .75, c = Math.cos(a.h), q = Math.sin(a.h), b = .5 + n * .3; k.spot = { x: a.x - c * b - q * s, y: a.y - q * b + c * s, h: a.h, v: a.v, pace: 3.4 }; }); }
  if ((famT -= dt) > 0) return; famT = .5; const hour = air.hour, open = hour > 8.5 && hour < 18.5 && air.night < .7 || wonder; if (!open || busy()) return; const first = clock - zooAt < 1.5 || !crowdOn;
  for (const H of zoo.yards) { const F = H.front, d = Math.hypot(F.x - car.x, F.y - car.y); if (H.crowd) { if (!H.crowd.some(p => folk.list.includes(p))) H.crowd = null; else { const on9 = H.beasts.some(b => b.state === 'watch' || b.boom > 0 && b.saidAt > 0); for (const p of H.crowd) if (p.spot) p.spot.cheer = on9 && p.look.m < 1 && (Math.floor(clock * 1.3) + p.id) % 4 === 0; } continue; }
    if (d > viewR + 62 || !first && d < viewR + 3 || Math.random() > (H.star ? .9 : .3) * (air.rain > .5 && sky.season !== 'winter' ? .4 : 1)) continue; H.crowd = []; const n = H.star ? 5 : 2 + Math.floor(Math.random() * 3), tx = -F.ny, ty = F.nx;
    for (let i = 0; i < n; i++) { const kid = i % 2 === 1, u = (i - (n - 1) / 2) * .95 + (i >= n / 2 ? 1.1 : -1.1), o = kid ? .75 : 1.15, x = F.x + F.nx * o + tx * u, y = F.y + F.ny * o + ty * u; if (wallAt(x, y, 0) || Zoo.inside(H.ring, x, y) || zoo.yards.some(q => Zoo.inside(q.ring, x, y)) || surface(x, y).kind === 'water') continue; const p = kid ? child(x, y) : folk.make(x, y, [x, y, x, y], 0, 1); p.h = Math.atan2(-F.ny, -F.nx) + (Math.random() - .5) * .5; p.spot = { x, y, h: p.h, v: 0 }; H.crowd.push(p); } }
  if (fams.length < 7) for (const p of folk.list) if (!p.spot && !p.role && !p.fam && Zoo.within(p.x, p.y, 0) && Math.hypot(p.x - car.x, p.y - car.y) > (first ? 0 : viewR + 2)) { p.fam = true; if (Math.random() < .5) { const kids = []; for (let i = 0; i < 1 + Math.floor(Math.random() * 2); i++) kids.push(child(p.x - .8, p.y + i * .5)); p.pace = Math.min(p.pace, 1.15); fams.push({ lead: p, kids }); } if (fams.length >= 7) break; }
}
const ROCK = [.55, .56, .61], WOOD = [.52, .36, .25], GRAZE = new Set(['cow', 'goat', 'alpaca', 'okapi', 'bongo', 'elk', 'tufted', 'cavy', 'pig', 'rhino', 'emu', 'anteater', 'hornbill', 'tortoise']);
function drawProp(o, st) {
  const C = Math.cos(o.h), S = Math.sin(o.h), W8 = WHITE(), put = (u, v, z, l, w, c, sq) => spr(o.x + C * u - S * v, o.y + S * u + C * v, z, o.h, l, w, sq ? OFF.sq : OFF.dot, 0, ...c), lump = (u, v, r, H, c, z0) => { for (let z = 0; z < H; z += st) { const t = z / H, k = 2 * r * Math.sqrt(Math.max(.18, 1 - t * t * .8)); spr(o.x + C * u - S * v, o.y + S * u + C * v, (z0 || 0) + z, o.h + u, k, k * .82, OFF.blob, 0, ...dim(W8 && t > .8 ? SNOWCAP : c, .78 + t * .3)); } };
  switch (o.t) {
    case 'rock': lump(0, 0, .8, .6 + o.q * .3, ROCK); lump(.55, .35, .4, .35, dim(ROCK, .92)); break;
    case 'den': lump(0, 0, 1.35, 1.25, ROCK); for (let z = .05; z < .75; z += st) { const k = .95 * Math.sqrt(1 - (z / .8) ** 2); spr(o.x + sr * 1.02, o.y - cr * 1.02, z, cam.a, k, .2, OFF.sq, 0, .09, .08, .12); } break;
    case 'ledge': for (const [u, v, r, H] of [[-.5, .25, .85, .5], [.5, -.2, .8, .62]]) lump(u, v, r, H, ROCK); for (let z = .5; z < o.up; z += st) put(0, 0, z, 2.1, 1.35, dim(ROCK, .8 + z * .28)); put(0, 0, o.up, 1.95, 1.2, W8 ? SNOWCAP : dim(ROCK, 1.12)); break;
    case 'log': for (let z = .05; z < .48; z += st) { const k = Math.sqrt(Math.max(.2, 1 - ((z - .25) / .26) ** 2)); put(0, 0, z, 2, .5 * k, dim(WOOD, .75 + z * .6), true); } for (const s of [-1, 1]) for (let z = .12; z < .42; z += st) put(s * 1, 0, z, .05, .34, [.76, .60, .42], true); break;
    case 'perch': for (let z = 0; z < 2.5; z += st) put(-.38, .1, z, .24 - z * .03, .24 - z * .03, dim(WOOD, .8 + z * .08)); for (let i = 0; i < 6; i++) put(-.38 - i * .12, .1 + i * .13, 1.9 + i * .09, .13, .13, WOOD); for (const [u, v] of [[.4, .35], [.4, -.35]]) for (let z = 0; z < 1.4; z += st) put(u, v, z, .12, .12, dim(WOOD, .7), true); for (let z = 1.38; z < o.up; z += st * .6) put(0, 0, z, 1.25, 1.1, dim([.66, .48, .33], .9 + z * .08), true); break;
    case 'trough': for (let z = .1; z < .5; z += st) put(0, 0, z, 1.5, .6, [.48, .52, .60], true); put(0, 0, .5, 1.3, .42, [.36, .56, .74], true); break;
    case 'hayrack': for (let z = 0; z < .7; z += st) for (const u of [-.7, .7]) put(u, 0, z, .12, .5, WOOD, true); for (let z = .35; z < 1.05; z += st) put(0, 0, z, 1.5 * (1 - (z - .35) * .25), .8 * (1 - (z - .35) * .4), dim([.86, .70, .32], .82 + z * .2)); break;
    case 'crateling': for (let z = 0; z < .4; z += st) put(0, 0, z, 1.7, 1.5, dim(WOOD, .9), true); for (let z = .4; z < o.up; z += st) put(.1, 0, z, 1.05, 1.05, WOOD, true); put(.1, 0, o.up, 1, 1, [.70, .52, .36], true); break;
    case 'bamboo': for (let i = 0; i < 7; i++) { const a = i * 2.4, r = .2 + i * .08, H = 1.7 + (i * 7 % 5) * .25; for (let z = 0; z < H; z += st * 1.3) spr(o.x + Math.cos(a) * (r + z * .05), o.y + Math.sin(a) * (r + z * .05), z, 0, .09, .09, OFF.dot, 0, ...dim([.50, .68, .32], .8 + z * .12)); for (let z = .8; z < H; z += .4) spr(o.x + Math.cos(a) * (r + .15), o.y + Math.sin(a) * (r + .15), z, a + z * 3, .5, .16, OFF.dot, 0, .36, .60, .28); } break;
  }
}
function drawFence(H, seen, st) {
  const k = H.fence, [T, gap, c, pw] = k === 'net' ? [2.3, 2.6, [.20, .27, .26], .12] : k === 'wood' ? [1.25, 2.3, [.50, .37, .28], .18] : k === 'steel' ? [1.5, 1.25, [.46, .50, .58], .26] : k === 'glass' ? [1.05, 2.8, [.70, .74, .80], .14] : k === 'low' ? [.5, 99, [.60, .57, .54], .3] : [1.2, 2.2, [.34, .40, .36], .12];
  for (const b of H.bars) { if (!seen(b.x, b.y, b.L / 2 + 1, 3) || sn > MAXS - 1200) continue; const rail = (z, w, q) => spr(b.x, b.y, z, b.a, b.L, w, OFF.sq, 0, ...q), n = Math.max(1, Math.round(b.L / gap));
    for (let i = 0; i < n; i++) { const t = i / n, x = b.ax + (b.bx - b.ax) * t, y = b.ay + (b.by - b.ay) * t; if (seen(x, y, 1, 3)) for (let z = 0; z < T + .08; z += st) spr(x, y, z, b.a, pw, pw, OFF.sq, 0, ...dim(c, .78 + z / T * .3)); }
    if (k === 'net') for (const z of [.12, .5, .9, 1.3, 1.7, 2.26]) rail(z, z > 2 ? .1 : .035, z > 2 ? c : dim(c, 1.5)); else if (k === 'wood') for (const z of [.42, .78, 1.14]) { rail(z, .1, c); rail(z + .07, .1, dim(c, 1.15)); } else if (k === 'steel') for (const z of [.55, 1.25]) { rail(z, .14, c); rail(z + .08, .14, dim(c, 1.2)); } else if (k === 'glass') { for (let z = 0; z < .42; z += st) rail(z, .34, dim([.60, .62, .68], .8 + z * .5)); rail(1.02, .1, [.92, .95, 1]); rail(.72, .03, [.72, .86, .94]); } else if (k === 'low') for (let z = 0; z < .5; z += st) rail(z, .36, dim(c, .8 + z * .6)); else { for (const z of [.3, .6, .9]) rail(z, .035, dim(c, 1.45)); rail(1.18, .1, c); }
    if (wonder) { const m = Math.floor(b.L / .85), P = Xmas.LIGHTS[H.beasts[0].K.r * 97 % 6 | 0]; for (let i = 0; i < m && sn < MAXS - 900; i++) { const t = (i + .5) / m, x = b.ax + (b.bx - b.ax) * t, y = b.ay + (b.by - b.ay) * t, q = P[i % P.length], g = Math.sin(clock * 2 + i * 2.1) > -.6 ? 1 : .5; if (seen(x, y, 0, 2)) spr(x, y, T + .1 - Math.abs(Math.sin(i * .9)) * .14, 0, .2, .2, OFF.dot, 1, q[0] * g, q[1] * g, q[2] * g); } const a = [0, 1, 2].map(j => P.reduce((s, q) => s + q[j], 0) / P.length * .24 * air.night); for (let i = 0; i < b.L / 7; i++) { const t = (i + .5) / Math.ceil(b.L / 7); lamp(b.ax + (b.bx - b.ax) * t, b.ay + (b.by - b.ay) * t, 0, 0, 5, ...a); } } }
}
function drawBeast(b, st) {
  const C = Math.cos(b.h), S = Math.sin(b.h), calm = b.state === 'stand' && !b.on && !b.wet, g = calm && GRAZE.has(b.kind) && Math.abs(b.head) < .2 ? Math.max(0, Math.min(1, Math.sin(clock * .4 + b.q * 9) * 3)) : 0; b.dip = (b.dip || 0) + (g - (b.dip || 0)) * .08;
  const pose = { t: clock, q: b.q, i: b.i, v: b.v, gait: b.gait, head: b.head, nap: b.nap, rear: b.rear, puff: b.puff, wet: b.wet > .5 ? b.wet : 0, hop: b.hop, graze: b.dip, state: b.state, size: b.size, z: b.z, winter: sky.season === 'winter', mark: b.kind === 'lynx' ? b.i ? 1 : -1 : 0 };
  Beasts.draw(b.kind, pose, (u, v, z, l, w, c, sq, glow, turn) => b.on && c[0] === .10 && c[2] === .14 ? 0 : spr(b.x + C * u - S * v, b.y + S * u + C * v, z, b.h + (turn || 0), l, w, sq ? OFF.sq : OFF.dot, glow || 0, c[0], c[1], c[2]), st * .9);
  if (b.nap > .8 && sn < MAXS) { const t = (clock * .35 + b.q) % 1; spr(b.x + .3 + t * .5, b.y + .2, 1.1 + b.z + t * 1.2, cam.a, .2 * (1 - t) + .06, .12 * (1 - t) + .04, OFF.sq, .4, .9, .94, 1); }
}
function drawZoo(seen, st) {
  if (!zoo || zoo.S.state !== 'live' || !Zoo.within(cam.cx, cam.cy, viewR + 10)) return;
  for (const H of zoo.yards) { if (!seen(H.x, H.y, H.rad + 2, 4)) continue; drawFence(H, seen, st); for (const o of H.props) if (seen(o.x, o.y, 2, 3)) drawProp(o, st);
    { const { x, y } = H.front.sign; if (seen(x, y, 2, 3)) { for (let z = 0; z < 1.1; z += st) spr(x, y, z, cam.a, .14, .14, OFF.sq, 0, ...WOOD); for (let z = 1.05; z < 1.75; z += st * .7) spr(x, y, z, cam.a, 1.5, .1, OFF.sq, .25, ...(z < 1.14 || z > 1.66 ? [.95, .93, .86] : H.star ? [.72, .40, .16] : [.16, .42, .33])); if (air.night > .2) lamp(x + sr, y - cr, 0, 0, 5, .2 * air.night, .18 * air.night, .12 * air.night); } }
    for (const b of H.beasts) if (sn < MAXS - 700 && seen(b.x, b.y, 2.5, 4)) { drawBeast(b, st); if (air.night > .3) lamp(b.x, b.y, 0, 0, 4.5, .17 * air.night, .17 * air.night, .2 * air.night); } }
  if (wonder) drawWonder(seen);
}
function drawWonder(seen) {                           // the evenings in December: a tunnel of hoops, lights round the trunks and big shapes on the lawns
  const N = air.night, A = Zoo.LIGHTS.arch, a = Math.atan2(A.y1 - A.y0, A.x1 - A.x0), nx = -Math.sin(a), ny = Math.cos(a); for (let i = 0; i < A.n; i++) { const x = A.x0 + (A.x1 - A.x0) * i / (A.n - 1), y = A.y0 + (A.y1 - A.y0) * i / (A.n - 1); if (!seen(x, y, 4, 4) || sn > MAXS - 900) continue; const P = Xmas.LIGHTS[0], c = P[(i + Math.floor(clock * 1.5)) % 5]; for (let k = 0; k <= 24; k++) { const q = k / 24 * Math.PI, u = Math.cos(q) * 2.3; spr(x + (nx + ny * .6) * u, y + (ny - nx * .6) * u, Math.sin(q) * 3.1 + .1, 0, .2, .2, OFF.dot, 1, ...(k % 4 ? c : [1, .96, .84])); } lamp(x, y, 0, 0, 6.5, c[0] * .3 * N, c[1] * .3 * N, c[2] * .3 * N); }
  for (const [id, x, y, flip] of Zoo.LIGHTS.shapes) { if (!seen(x, y, 4, 6) || sn > MAXS - 500) continue; const D = Beasts.bulbs(id), m = [0, 0, 0]; D.forEach(([u, z, c], i) => { const g = Math.sin(clock * 1.8 + i * 1.7) > -.8 ? 1 : .5, w = (flip ? -u : u) * 1.35; spr(x + cr * w, y + sr * w, z * 1.35 + .15, 0, .25, .25, OFF.dot, 1, c[0] * g, c[1] * g, c[2] * g); for (let j = 0; j < 3; j++) m[j] += c[j] / D.length; }); lamp(x + sr, y - cr, 0, 0, 7, m[0] * .42 * N, m[1] * .42 * N, m[2] * .42 * N); }
  near4(trunks, cam.cx, cam.cy, viewR + 4, o => { if (o.pine || !Zoo.within(o.x, o.y, 0) || !seen(o.x, o.y, 2, 5) || sn > MAXS - 900 || rnd(o.x, o.y, 79) > .5) return; const P = Xmas.LIGHTS[Math.floor(rnd(o.x, o.y, 78) * 6)]; for (let i = 0; i < 16; i++) { const q = i * .9, c = P[i % P.length]; spr(o.x + Math.cos(q) * (o.r + .12), o.y + Math.sin(q) * (o.r + .12), .2 + i * .15, 0, .17, .17, OFF.dot, 1, ...c); } lamp(o.x, o.y, 0, 0, 3.4, P[0][0] * .22 * N, P[0][1] * .22 * N, P[0][2] * .22 * N); });
}
function zooLabels() {                                // what the signs say, once you are close enough to read them
  if (!zoo || !Zoo.within(car.x, car.y, 30)) return; lctx.textAlign = 'center'; lctx.textBaseline = 'middle'; const used = [];
  for (const H of zoo.yards.filter(H => { const d = Math.hypot(H.front.x - car.x, H.front.y - car.y); return d < 24 && (!onFoot() || H.d > 7); }).sort((a, b) => Math.hypot(a.front.x - car.x, a.front.y - car.y) - Math.hypot(b.front.x - car.x, b.front.y - car.y))) { let [x, y] = toScreen(H.front.sign.x, H.front.sign.y, 2.1); x = Math.round(x); y = Math.round(y) - 14; if (x < 60 || x > W - 60 || y < 90 || y > H9() - 30) continue; const two = H.label[1]; lctx.font = '14px Silkscreen, monospace'; const w = Math.max(lctx.measureText(H.label[0]).width, two ? lctx.measureText(two).width * .86 : 0) + 18, h = two ? 38 : 24; if (used.some(q => Math.abs(q[0] - x) < (q[2] + w) / 2 && Math.abs(q[1] - y) < (q[3] + h) / 2 + 2)) continue; used.push([x, y, w, h]);
    lctx.fillStyle = '#12142a'; lctx.fillRect(Math.round(x - w / 2) - 3, y - h / 2 - 3, Math.round(w) + 6, h + 6); lctx.fillStyle = H.star ? '#8a4a1c' : '#1c5c48'; lctx.fillRect(Math.round(x - w / 2), y - h / 2, Math.round(w), h); lctx.fillStyle = '#fff'; lctx.fillText(H.label[0], x, y - (two ? 8 : 0)); if (two) { lctx.font = '12px Silkscreen, monospace'; lctx.fillStyle = '#ffe2a0'; lctx.fillText(two, x, y + 9); } }
}
const H9 = () => innerHeight;

/* ---------- police chases ---------- */
let chase = null, calm = 0, warned = false; const cops = [];
function trouble(k) {                                 // chaos gets you noticed, and then chased
  if (busy() || sky.police === 'off' || chase || calm > 0 || !driving) return; heat = Math.min(1, heat + k); if (heat > .6 && !warned) { warned = true; toast('The police have noticed you'); } if (heat >= 1) startChase();
}
function startChase() {
  heat = 0; warned = false; chase = { t: 0, pot: 0, hide: 0, bust: 0, next: 9, down: 0 }; toast('Police! Lose them to keep your points', 2600); chime(880, 660, 880, 660);
  for (const t of traffic.slice()) if (t.kind === 'police' && Math.hypot(t.x - car.x, t.y - car.y) < 200) { net.drop(t); pull1(traffic, t); addCop(t.x, t.y, t.h, t.v, t.e); } while (cops.length < 2 && newCop());
}
function addCop(x, y, h, v, e) { const c = born(x, y, h, e); c.vx = Math.cos(h) * v; c.vy = Math.sin(h) * v; c.v = v; c.kind = 'police'; c.tint = tintFor('police'); c.n = chase.n = (chase.n || 0) + 1; c.stuck = c.back = 0; c.pathT = -9; cops.push(c); return c; }
function newCop() {                                   // arrives by street, from just out of view
  for (let i = 0; i < 30; i++) { const a = Math.random() * 6.283, r = viewR + 25 + Math.random() * 70, n = router.near(car.x + Math.cos(a) * r, car.y + Math.sin(a) * r); if (!n || n.d > 30 || Math.hypot(n.x - car.x, n.y - car.y) < viewR + 12 || cops.some(c => Math.hypot(c.x - n.x, c.y - n.y) < 12)) continue; const to = Math.atan2(car.y - n.y, car.x - n.x), h = Math.cos(n.h - to) > 0 ? n.h : n.h + Math.PI; return addCop(n.x + Math.sin(h) * 2, n.y - Math.cos(h) * 2, h, 12); } return null;
}
function endChase() { chase = null; for (const c of cops) if (Math.hypot(c.x - car.x, c.y - car.y) < viewR + 20) { const o = { t: 'car', kind: 'police', tint: c.tint, x: c.x, y: c.y, e: c.e, h: c.h, ok: true, q: .5, extra: true, hot: 0, seen: clock + 3 }; shove(o, c.vx * .6, c.vy * .6, 0); } cops.length = 0; }
function escaped(say) { const k = 1 + Math.min(4, Math.floor(chase.t / 20)) * .5, p = Math.round(chase.pot * k) + 250; endChase(); calm = 20; combo = 0; award(p, 'Got away!', car.x, car.y, true); toast(say || 'You lost them!', 2400); chime(523, 659, 784, 1047); }
function busted() { const lost = chase.pot; endChase(); calm = 25; combo = 0; comboT = 0; driftPts = 0; car.vx = car.vy = car.v = 0; toast('Busted! ' + (lost ? lost.toLocaleString('en-US') + ' points gone' : ''), 3200); chime(392, 330, 262); jolt(.4); }
function clear(x, y, X, Y) {                          // is there a wall between two points?
  const L = Math.hypot(X - x, Y - y), n = Math.ceil(L / 12), cells = new Set(); for (let i = 0; i <= n; i++) cells.add(at(edges, x + (X - x) * i / (n || 1), y + (Y - y) * i / (n || 1)));
  for (const c of cells) for (const e of c) { if (e[4]) continue; const d1 = (X - x) * (e[1] - y) - (Y - y) * (e[0] - x), d2 = (X - x) * (e[3] - y) - (Y - y) * (e[2] - x), d3 = (e[2] - e[0]) * (y - e[1]) - (e[3] - e[1]) * (x - e[0]), d4 = (e[2] - e[0]) * (Y - e[1]) - (e[3] - e[1]) * (X - e[0]); if (d1 * d2 < 0 && d3 * d4 < 0) return false; } return true;
}
function chaseStep(dt) {
  calm = Math.max(0, calm - dt); if (!chase) { heat = Math.max(0, heat - dt * .013); if (heat < .3) warned = false; return; } if (busy()) { endChase(); return; }
  chase.t += dt; const speed = Math.hypot(car.vx, car.vy); let seen = false, close = false;
  for (const c of cops.slice()) { const d = copStep(c, dt, speed); if (d > 330 || c.wet > 2.5) { pull1(cops, c); continue; } if (d < 150 && (d < 40 || c.los)) seen = true; if (d < 8.5) close = true; }
  if (seen) chase.met = true; chase.hide = seen || !chase.met && chase.t < 25 ? 0 : chase.hide + dt;      // no slipping away before they arrive
  if (chase.hide > 6) { escaped(); return; }
  chase.bust = close && speed < 3 && chase.t > 6 ? chase.bust + dt / 2.4 : Math.max(0, chase.bust - dt); if (chase.bust > 1) { busted(); return; }
  if (seen && cops.length < Math.min(5, 2 + Math.floor(chase.t / 20)) && (chase.next -= dt) < 0) { chase.next = 10; if (newCop()) toast('More police: ' + cops.length + ' on you'); }
}
function copStep(c, dt, speed) {
  const dx = car.x - c.x, dy = car.y - c.y, d = Math.hypot(dx, dy), sp = Math.hypot(c.vx, c.vy), q = CARS.police; if ((c.losT = (c.losT || 0) - dt) < 0) { c.losT = .25; c.los = d < 160 && clear(c.x, c.y, car.x, car.y); }
  let tx, ty, want = Math.min(33 + Math.min(4, chase.t / 20) * 2, Math.max(13, speed + (d > 25 ? 9 : 4)));
  if (d < 65 && c.los) { const k = Math.min(1.1, d / 28), s = [0, 1, -1, .5, -.5][c.n % 5] * Math.min(5, d * .2); tx = car.x + car.vx * k - Math.sin(car.h) * s; ty = car.y + car.vy * k + Math.cos(car.h) * s; c.path = null; if (d < 9 && speed < 3) want = 1; }
  else {
    if (!c.path || clock - c.pathT > 2.2) { c.pathT = clock + Math.random() * .6; const r = router.route(c.x, c.y, car.x, car.y, c.h); c.path = r && r.pts; c.pi = 1; }
    const P = c.path; if (P) { while (c.pi < P.length - 1 && Math.hypot(P[c.pi][0] - c.x, P[c.pi][1] - c.y) < 8 + sp * .5) c.pi++; [tx, ty] = P[c.pi]; for (let i = c.pi, s = Math.hypot(tx - c.x, ty - c.y); i < P.length - 1 && s < 70; i++) { const a = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]), b = Math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]), e = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); if (e > .3) want = Math.min(want, Math.sqrt((e > .9 ? 81 : 220) + 16 * Math.max(0, s - 4))); s += P[i + 1][2] - P[i][2]; } } else { tx = car.x; ty = car.y; }
  }
  const ch = Math.cos(c.h), sh = Math.sin(c.h); for (const t of traffic) { const u = (t.x - c.x) * ch + (t.y - c.y) * sh, v = (t.y - c.y) * ch - (t.x - c.x) * sh; if (u > 2 && u < 8 + sp * .9 && Math.abs(v) < 2.3) { const s = v > 0 ? -3.4 : 3.4; tx -= sh * s; ty += ch * s; if (u < 9 && t.v < sp) want = Math.min(want, t.v + 6); } }      // weave around the traffic
  const e0 = Math.atan2(ty - c.y, tx - c.x) - c.h, e = Math.atan2(Math.sin(e0), Math.cos(e0)); if (Math.abs(e) > 1.1) want = Math.min(want, 8); c.stuck = sp < 1.2 && want > 4 ? c.stuck + dt : 0; if (c.stuck > 1) { c.back = 1.1; c.stuck = 0; c.path = null; }
  const rev = c.back > 0; if (rev) c.back -= dt; const inp = { gas: !rev && c.v < want ? 1 : 0, brake: rev || c.v > want + 2 ? 1 : 0, steer: rev ? -Math.sign(e) : Math.max(-1, Math.min(1, e * 2.6)), hand: false, boost: false }, on = surface(c.x, c.y, c.e).kind; c.wet = on === 'water' ? (c.wet || 0) + dt : 0;
  for (let i = 0; i < 2; i++) { step(c, q, inp, SURF[on], dt / 2); collide(c, q); } sinkTo(c, dt);
  if (Math.abs(c.e || 0) < 1.8) near4(trunks, c.x, c.y, 5, o => { const X = c.x - o.x, Y = c.y - o.y, D = Math.hypot(X, Y) || .1, m = 1.5 + o.r - D; if (m > 0) { c.x += X / D * m; c.y += Y / D * m; c.vx *= .9; c.vy *= .9; } });
  const bang = (o, moving) => { const [g, nx, ny] = gapCars(c, 'police', o, o.kind); if (g >= 0) return; const ox = moving ? Math.cos(o.h) * o.v : o.vx || 0, oy = moving ? Math.sin(o.h) * o.v : o.vy || 0, hit = -((c.vx - ox) * nx + (c.vy - oy) * ny), m = heavy(o) / (heavy(o) + q.mass); c.x -= nx * g * m; c.y -= ny * g * m; if (hit <= 0) return; c.vx += nx * hit * 1.2 * m; c.vy += ny * hit * 1.2 * m; if (hit < 2.5) return; const kx = ox - nx * hit * 1.2 * (1 - m), ky = oy - ny * hit * 1.2 * (1 - m), w = (Math.random() - .5) * hit * .25; if (moving) { honk(o); knock(o, kx, ky, w); } else shove(o, kx, ky, w); if (d < 70) { thump(420, .25, .2); burst(o, KIND.car, hit); if (moving && d < 45) award(50, 'Police pile up', o.x, o.y); } };
  for (const t of traffic.slice()) if (Math.abs(t.x - c.x) + Math.abs(t.y - c.y) < 18) bang(t, true); for (const o of loose.slice()) if (Math.abs(o.x - c.x) + Math.abs(o.y - c.y) < 18) bang(o);
  near4(things, c.x, c.y, 9, o => { if (!o.ok || Math.abs((o.e || 0) - (c.e || 0)) > 1.8) return; if (o.t === 'car') bang(o); else if (Math.hypot(o.x - c.x, o.y - c.y) < 1.5 + KIND[o.t].r && sp > 2) { o.ok = false; if (d < 60) burst(o, KIND[o.t], sp); } });
  for (const o of cops) if (o !== c) { const [g, nx, ny] = gapCars(c, 'police', o, 'police'); if (g < 0) { c.x -= nx * g / 2; c.y -= ny * g / 2; o.x += nx * g / 2; o.y += ny * g / 2; const k = (c.vx - o.vx) * nx + (c.vy - o.vy) * ny; if (k < 0) { c.vx -= nx * k * .5; c.vy -= ny * k * .5; o.vx += nx * k * .5; o.vy += ny * k * .5; } } }
  return d;
}
function ram(c) {                                     // you and a police car, whoever hits whom
  if (onFoot()) { brush({ kind: 'police', x: c.x, y: c.y, h: c.h, v: c.v, ref: c }, true); return; } const [d, nx, ny] = gapCars(car, carId, c, 'police'); if (d >= 0) return; const hit = -((car.vx - c.vx) * nx + (car.vy - c.vy) * ny), mine = CARS[carId].mass * (boosting ? 1.8 : 1), m = CARS.police.mass / (CARS.police.mass + mine); car.x -= nx * d * m; car.y -= ny * d * m; c.x += nx * d * (1 - m); c.y += ny * d * (1 - m); if (hit <= 0) return;
  const push = -(car.vx * nx + car.vy * ny); car.vx += nx * hit * 1.15 * m; car.vy += ny * hit * 1.15 * m; c.vx -= nx * hit * 1.15 * (1 - m); c.vy -= ny * hit * 1.15 * (1 - m); if (hit > 3) { jolt(hit * .03); thump(420, .3, Math.min(.5, hit * .025)); }
  if (chase && hit > 8.5 && push > hit * .55) { pull1(cops, c); const o = { t: 'car', kind: 'police', tint: c.tint, x: c.x, y: c.y, e: c.e, h: c.h, ok: true, q: .5, extra: true, hot: clock + 1.5, seen: clock + 3 }; shove(o, c.vx, c.vy, (Math.random() - .5) * hit * .3); burst(o, KIND.car, hit); chase.down++; chase.next = Math.min(chase.next, 4); award(250, 'Police car down', c.x, c.y, true); }
}

/* ---------- local events ---------- */
let ev = null, evT = 0, evLast = '', evWait = 75, seats = null, watching = false; const sparks = [], shells = [], flares = [], extras = [];
function on(id) { return ev && ev.id === id && !busy(); }
function crowd() { const E = ev && !busy() && ev.E; return E && (!E.at || Math.hypot(car.x - E.at[0], car.y - E.at[1]) < E.reach) ? E.cars : CROWD; }
function startEvent(id, chosen) {
  const E = Town.EVENTS[id]; if (chosen && id === 'snow') { setSky('season', 'winter', true); setSky('weather', 'wet', true); } if (chosen && id === 'parade') { setSky('season', 'fall', true); if (air.night > .3) setSky('time', 'day', true); } if (chosen && (id === 'tree' || id === 'christmas')) { setSky('season', 'winter', true); if (air.night < .6) setSky('time', 'night', true); } if (chosen && id === 'halloween') { setSky('season', 'fall', true); if (air.night < .6) setSky('time', 'night', true); } if (chosen && id === 'fireworks' && air.night < .6) setSky('time', 'night', true);
  ev = { id, E, t: 0, end: chosen ? 1e9 : 260, next: 3, score: 25, seen: false, n: 0 }; evLast = id; if (driving) { toast(E.say, 3200); chime(587, 784, 988); }
}
function endEvent(say) { if (!ev) return; if (say && driving) toast(ev.E.name + ' is over'); ev = null; evT = 0; evWait = 130 + Math.random() * 110; watching = false; }
function clearExtras() { for (const o of extras) offGrid(o); extras.length = 0; }
function extra(t, x, y, h) {                          // a prop that belongs to an event, if there is room for it
  const S = sectorAt(x, y), K = KIND[t]; if (!S || S.state !== 'live') return false; for (const [a, b] of [[0, 0], [1.9, 0], [-1.9, 0], [0, 1.9], [0, -1.9]]) if (surface(x + a, y + b).kind !== 'grass') return false;
  if (at(edges, x, y).some(e => { const p = closest(x, y, e); return Math.hypot(x - p[0], y - p[1]) < K.r + 1; })) return false; let ok = true; near4(trunks, x, y, 4, o => { if (Math.hypot(o.x - x, o.y - y) < K.r + o.r + .6) ok = false; }); near4(things, x, y, 5, o => { if (Math.hypot(o.x - x, o.y - y) < K.r + 1.4) ok = false; }); if (!ok || inBuilding(x, y)) return false;
  const o = { t, x, y, h, ok: true, q: rnd(x, y, 8), x0: x, y0: y, h0: h }; extras.push(o); insert(o); return true;
}
function inBuilding(x, y) { return buildings.some(b => Math.hypot(b.x - x, b.y - y) < b.rad && !b.open && odd(x, y)); }
function odd(x, y) { const S = sectorAt(x, y); if (!S) return true; for (const b of S.buildings || []) if (inside(b.r, x, y)) return true; for (const m of S.landmarks || []) if (inside(m.r, x, y)) return true; return false; }
const TOUCH = matchMedia('(pointer: coarse)').matches; $('event').onclick = () => watchShow();
const canWatch = () => !!ev && !busy() && !chase && !!ev.E.watch && Math.hypot(car.x - ev.E.at[0], car.y - ev.E.at[1]) < ev.E.watch;
function watchShow() {                                // the view only ever goes to the show when you ask for it
  if (!driving || !canWatch()) return; if (watching) { watching = false; snapView = true; return; } if (Math.hypot(car.vx, car.vy) > 2) { toast('Stop first, then watch'); return; }
  watching = true; snapView = true; if (!ev.seen) { ev.seen = true; boost = 1; award(400, 'Front row seat', car.x, car.y, true); }
}
function eventStep(dt) {
  for (let i = extras.length - 1; i >= 0; i--) { const o = extras[i], d = Math.hypot(o.x - car.x, o.y - car.y); if (d > 1100 || !ev && d > viewR + 12) { offGrid(o); extras.splice(i, 1); } }
  worksStep(dt); paradeStep(dt); hauntStep(dt); if (busy()) { watching = false; return; }
  if (!ev) { if (yr) return; if (Town.EVENTS[sky.event]) { startEvent(sky.event, true); return; } if (sky.event === 'surprise' && (evT += dt) > evWait) { const d = id => Math.hypot(car.x - Town.EVENTS[id].at[0], car.y - Town.EVENTS[id].at[1]), c = { game: d('game') < 3000 ? 3 : 1, fireworks: air.night > .6 ? d('fireworks') < 3000 ? 3 : 1 : 0, snow: WHITE() && air.snow > .5 ? 1.6 : 0, parade: sky.season === 'fall' && air.night < .3 ? d('parade') < 2500 ? 3 : 1 : 0 }; if (evLast) c[evLast] = 0; for (const k in c) if (!c[k]) delete c[k]; if (Object.keys(c).length) startEvent(pickKind(Math.random(), c)); else evT = evWait - 20; } return; }
  ev.t += dt; if (ev.t > ev.end) { endEvent(true); return; } const E = ev.E, d = E.at ? Math.hypot(car.x - E.at[0], car.y - E.at[1]) : 1e9, speed = Math.hypot(car.vx, car.vy);
  if (watching && (!(d < E.watch) || speed > 2 || chase)) watching = false;      // drive off and the view follows you again
  if ((ev.score -= dt) < 0) { ev.score = 1;
    if (ev.id === 'snow') { for (let i = 0; i < 14 && extras.length < 46; i++) { const a = Math.random() * 6.28, r = viewR + 10 + Math.random() * 110; extra('snowman', car.x + Math.cos(a) * r, car.y + Math.sin(a) * r, 0); } for (const o of extras.slice()) if (Math.hypot(o.x - car.x, o.y - car.y) > viewR + 200) { offGrid(o); pull1(extras, o); } }
  }
  if (ev.id === 'game' && d < 1000) {
    if (ev.n < 420) for (let i = 0; i < 4 && extras.length < 60; i++) { const k = ev.n++, a = rnd(k, 1, 31) * 6.28, r = 105 + rnd(k, 2, 31) * 300, x = E.at[0] + Math.cos(a) * r, y = E.at[1] + Math.sin(a) * r; if (sectorAt(x, y) && sectorAt(x, y).state === 'live') extra('tent', x, y, Math.round(rnd(k, 3, 31) * 4) * .4); else if (ev.n >= 420) ev.n = 0; }
    if ((ev.next -= dt) < 0) { ev.next = 24 + Math.random() * 22; ev.cheer = clock; const l = .7 / (1 + (d / 260) ** 2); if (kit && sound) kit.cheer(l, side({ x: E.at[0], y: E.at[1] }), ac.currentTime); if (d < 420) { toast('Touchdown!'); boost = Math.min(1, boost + .5); for (let i = 0; i < 4; i++) shell(E.at[0] + (Math.random() - .5) * 60, E.at[1] + (Math.random() - .5) * 110, 26 + Math.random() * 14, i % 2 ? [.35, 1, .55] : [1, 1, 1], .55); } }
  }
  if (ev.id === 'tree' && d < 500) { if (ev.t > 20 && !ev.lit) { ev.lit = true; ev.E = { ...E, say: 'The Capitol tree is lit' }; chime(523, 659, 784, 1047); if (d < 260) { toast('The tree is lit!'); if (kit && sound) kit.cheer(.6, side({ x: E.at[0], y: E.at[1] }), ac.currentTime); } } if (ev.t > 20 && (ev.t - 20) % 75 < 22 && (ev.next -= dt) < 0) { ev.next = .5 + Math.random() * .8; shell(E.at[0] + (Math.random() - .5) * 70, E.at[1] + (Math.random() - .5) * 60, 44 + Math.random() * 20, Town.FIRE[Math.floor(Math.random() * Town.FIRE.length)], .8); } }
  if (ev.id === 'fireworks' && d < 800) { const big = ev.t % 60 > 50 || ev.end - ev.t < 12; if ((ev.next -= dt) < 0) { ev.next = big ? .22 : .5 + Math.random() * .9; shell(E.at[0] + (Math.random() - .5) * 110, E.at[1] - 15 + (Math.random() - .5) * 70, 46 + Math.random() * 26, Town.FIRE[Math.floor(Math.random() * Town.FIRE.length)], 1); } }
}
function shell(x, y, z, c, k) { if (shells.length < 24) shells.push({ x, y, z: 4, top: z, c, k, type: Math.floor(Math.random() * 4), v: z / 1.1 }); }
function sky9(dt) {                                   // shells climb, burst and fall
  for (let i = shells.length - 1; i >= 0; i--) { const s = shells[i]; s.z += s.v * dt; if (sparks.length < 1500) sparks.push({ x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 1, c: [1, .8, .5], t: 0, life: .35, s: .7, g: 3 }); if (s.z < s.top) continue; shells.splice(i, 1);
    const n = Math.round(95 * s.k), v = 19 * (.8 + Math.random() * .4) * Math.sqrt(s.k); for (let j = 0; j < n && sparks.length < 1500; j++) { const u = s.type === 1 ? 0 : 2 * Math.random() - 1, a = Math.random() * 6.283, w = Math.sqrt(1 - u * u), q = s.type === 2 ? v * (.5 + .5 * Math.random()) : v; sparks.push({ x: s.x, y: s.y, z: s.z, vx: Math.cos(a) * w * q, vy: Math.sin(a) * w * q, vz: u * q + (s.type === 1 ? Math.sin(a) * q * .5 : 0), c: s.type === 3 && j % 2 ? [1, .95, .8] : s.c, t: 0, life: (s.type === 2 ? 2.3 : 1.5) * (.8 + Math.random() * .4), s: .95, g: s.type === 2 ? 11 : 6 }); }
    flares.push({ x: s.x, y: s.y, c: s.c, t: 0, k: s.k }); const d = Math.hypot(s.x - car.x, s.y - car.y); if (kit && sound && driving && d < 900) kit.boom(.5 * s.k / (1 + (d / 220) ** 2), ac.currentTime + d / 343); }
  for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; if ((s.t += dt) > s.life) { sparks[i] = sparks[sparks.length - 1]; sparks.pop(); continue; } const f = 1 - dt * 1.5; s.vx *= f; s.vy *= f; s.vz = s.vz * f - s.g * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z = Math.max(.2, s.z + s.vz * dt); }
  for (let i = flares.length - 1; i >= 0; i--) if ((flares[i].t += dt) > .9) flares.splice(i, 1);
}
function findSeats() {                                // spots for fans on the stands: the highest step under random points
  const S = [...live.values()].find(S => S.state === 'live' && S.landmarks.some(m => m.n === 'Spartan Stadium')); if (!S) return; const m = S.landmarks.find(m => m.n === 'Spartan Stadium'), c = circle(m.r.flat()), f = M.field; seats = [];
  for (let i = 0; i < 16000 && seats.length < 3200; i++) { const a = rnd(i, 1, 41) * 6.283, r = Math.sqrt(rnd(i, 2, 41)) * c.rad, x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r; if (inside([f.ring], x, y)) continue; let z = -1; for (const L of m.layers) if (L[0] > z && L[1].some(p => inside(p, x, y))) z = L[0]; if (z < 1 || z > 18.5) continue; const q = rnd(i, 3, 41); seats.push([x, y, z + .5, Math.atan2(y - f.y, x - f.x), q < .55 ? [.16, .55, .34] : q < .85 ? [.95, .97, 1] : q < .93 ? [.95, .78, .62] : [.25, .3, .42]]); }
}
function drawEvent(seen, st) {
  if (on('game') && seen(-331, 187, 165, 20)) { if (!seats) findSeats(); const big = ppm < 5 ? 1.35 : .95, up = ev.cheer && clock - ev.cheer < 3.5; for (const [x, y, z, a, c] of seats || []) if (sn < MAXS - 2500 && seen(x, y, 2, 20)) { const w = up ? Math.abs(Math.sin(clock * 9 + x * 7)) : Math.max(0, Math.cos(a + clock * 1.1)) ** 14; spr(x, y, z + w * 1.1, 0, big, big, OFF.dot, 0, c[0], c[1], c[2]); if (w > .5) spr(x, y, z + w * 1.1 + .6, 0, big * .7, big * .7, OFF.dot, 0, .95, .8, .66); } for (const d of [-40, 0, 40]) lamp(M.field.x, M.field.y + d, 0, 0, 62, .12, .13, .15); }
  for (const f of flares) { const k = (1 - f.t / .9) * (CALM ? .12 : .34) * f.k / Math.sqrt(flares.length); lamp(f.x, f.y, 0, 0, 120 * Math.sqrt(f.k), f.c[0] * k, f.c[1] * k, f.c[2] * k); }
}
function drawSparks() { for (const s of sparks) { const k = s.t / s.life; if (k > .6 && Math.random() < .3) continue; const w = s.s * (1 - k * .6) * Math.max(1, 6 / ppm), l = 1.15 - k * .5; for (let i = 0; i < 3; i++) { const m = l * (1 - i * .28), q = i * .07; spr(s.x - s.vx * q, s.y - s.vy * q, s.z - s.vz * q, 0, w * (1 - i * .2), w * (1 - i * .2), OFF.sq, 1, s.c[0] * m, s.c[1] * m, s.c[2] * m); } } }

/* ---------- the homecoming parade (the route, the line-up and the closed streets are in parade.js) ---------- */
const PARADE = window.Parade; let lane = null, show = null, lineT = 0; const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
const homecoming = () => !!ev && ev.id === 'parade' || sky.date === '9-5' && !yr || !!yr && yr.m === 9 && yr.d === 5;
function paradeOn() {
  lane = lane || PARADE.Parade(net); shutStreets(lane.shut); const a = yr && Year.now(yr), late = a && a.ev === 'parade' ? (yr.hour - a.from) / (a.to - a.from) * PARADE.TIME * lane.pace : ev.end < 1e8 ? 420 : 0;
  show = { S: ev.S || PARADE.LEAD + late, v: lane.pace, parts: PARADE.ORDER.map(u => ({ u, o: null, lost: false, free: false, crew: [] })), held: 0, t: 0, step: 0, beat: 0, gait: 0, in: 0, seen: 0, hoot: 6, fun: 0, over: false }; lineT = 0;
  for (const t of traffic.slice()) if (net.closed(t) && Math.hypot(t.x - car.x, t.y - car.y) > viewR + 6) { net.drop(t); pull1(traffic, t); }
}
function paradeOff() {                                // streets open again. Anybody still in view walks off
  if (!show) return; shutStreets([]); for (const p of show.parts) if (p.o && !p.lost) takeAway(p.o); show = null; for (const s of lane.spots) s.p = null;
  for (const p of folk.list.slice()) if (p.spot && !['dig', 'crew', 'kid', 'guide', 'carol'].includes(p.role)) { const l = pathsAt(p.x, p.y); p.spot = null; p.role = ''; if (l.length && Math.hypot(p.x - car.x, p.y - car.y) < viewR + 20) { const q = l.reduce((a, b) => far1(b.p, p) < far1(a.p, p) ? b : a); p.line = q.p; p.i = 0; p.dir = 1; } else pull1(folk.list, p); }
  for (const g of lane.gates) { g.on = false; if (Math.hypot(g.x - car.x, g.y - car.y) > viewR) for (const o of g.list || []) { offGrid(o); pull1(extras, o); } }
}
const far1 = (P, p) => Math.hypot(P[0] - p.x, P[1] - p.y);
function paradeStep(dt) {
  const on1 = !!ev && ev.id === 'parade' && !busy(); if (!show) { if (!on1) return; paradeOn(); } if (busy()) { paradeOff(); return; }
  const w = lane, H = show; H.t += dt; H.over = !on1; const q = w.along(car.x, car.y), ride = !onFoot(), my = CARS[carId].length / 2, sp = Math.hypot(car.vx, car.vy), front = p => H.S - p.u.at + (p.u.kind ? CARS[p.u.kind].length / 2 * SHAPE[p.u.kind].scale : .6);
  // somebody in the way: the whole parade waits
  const block = ride && q.d < 2.6 && H.parts.some(p => !p.lost && !p.free && q.s - my - front(p) > -2 && q.s - my - front(p) < 3) && sp < H.v + .4 && Math.abs(car.z || 0) < 1; H.held = block ? H.held + dt : 0; if (H.held > 2.5 && !H.told) { H.told = true; toast('You are holding up the parade!', 2600); const p = H.parts.find(p => p.o); if (p) honk(p.o); } if (!block && H.v > 1) H.told = false;
  H.v += Math.max(-4 * dt, Math.min(1.5 * dt, (block ? 0 : w.pace) - H.v)); H.S += H.v * dt; H.gait += H.v * dt * 3.1; if (ev && ev.id === 'parade') { ev.S = H.S; const m = w.pose(Math.max(5, H.S - 80), 2); ev.E.at[0] = m.x; ev.E.at[1] = m.y; }
  if (H.S - PARADE.LONG > w.len || H.over && !H.parts.some(p => { const s = H.S - p.u.at; if (s < 0 || s > w.len) return false; const m = w.pose(s, 2); return Math.hypot(m.x - car.x, m.y - car.y) < viewR + 16; })) { paradeOff(); if (ev && ev.id === 'parade') ev.S = 0; return; }
  const slow = (lineT -= dt) < 0; if (slow) lineT = .3; const out = slow ? new Set(folk.list) : null; let band = 1e9, close = 1e9, bx = 0;
  for (const p of H.parts) {
    const u = p.u, s = H.S - u.at; if (p.lost) continue; if (s < 1 || s > w.len - 1) { if (p.o) { takeAway(p.o); p.o = null; } for (const c of p.crew) if (c) pull1(folk.list, c); p.crew.length = 0; continue; }
    const L = u.kind ? CARS[u.kind].length : 1, m = w.pose(s, L), d = Math.hypot(m.x - car.x, m.y - car.y); close = Math.min(close, d); if (u.role === 'brass') { band = d; bx = side(m); }
    if (u.kind) {
      if (!p.o) { if (d < viewR + 120) { p.o = park(u.kind, u.tint, m.x, m.y, m.h); p.o.march = p; p.o.e = m.e; p.free = false; } continue; } const o = p.o;
      if (!strays.includes(o)) { p.o = null; if (Math.hypot(o.x - car.x, o.y - car.y) < viewR + 100) p.lost = true; continue; } if (d > viewR + 160) { takeAway(o); p.o = null; continue; }
      if (loose.includes(o)) { p.free = true; continue; } if (p.free) { if (clock < (o.rest || 0) + 1.2) continue; }
      const gap = Math.hypot(m.x - o.x, m.y - o.y); if (gap > 45) { p.lost = true; o.march = null; continue; } offGrid(o);
      if (p.free) { const t = w.pose(s + Math.min(9, gap + 2), L), a = wrapA(Math.atan2(t.y - o.y, t.x - o.x) - o.h), v = Math.min(7, H.v + gap * .5) * (Math.cos(a) > .2 ? 1 : .35); o.h += Math.max(-dt, Math.min(dt, a)); o.x += Math.cos(o.h) * v * dt; o.y += Math.sin(o.h) * v * dt; if (gap < .8 && Math.abs(wrapA(m.h - o.h)) < .25) p.free = false; }      // knocked out of line: drive back to its place
      else { const k = Math.min(1, dt * 3); o.x += Math.cos(m.h) * H.v * dt + (m.x - o.x) * k; o.y += Math.sin(m.h) * H.v * dt + (m.y - o.y) * k; o.h += wrapA(m.h - o.h) * Math.min(1, dt * 4); }
      o.vx = Math.cos(o.h) * H.v; o.vy = Math.sin(o.h) * H.v; o.e = m.e; insert(o);
      if (u.kind === 'float' && d < viewR && bits.length < (CALM ? 40 : 130) && Math.random() < dt * 9) { const c = Town.FIRE[Math.floor(Math.random() * Town.FIRE.length)], a = Math.random() * 6.28; bits.push({ x: o.x + Math.cos(a) * 1.2, y: o.y + Math.sin(a) * 1.2, z: 2.6, vx: Math.cos(a) * 3, vy: Math.sin(a) * 3, vz: 5 + Math.random() * 3, c, s: .2, t: 0 }); }
    } else {
      if (d > viewR + 75) { if (p.crew.length) { for (const c of p.crew) if (c) pull1(folk.list, c); p.crew.length = 0; } continue; }
      for (let i = 0; i < u.rows * u.cols; i++) { const r = Math.floor(i / u.cols), b = w.pose(s - r * u.gap, 1, (i % u.cols - (u.cols - 1) / 2) * 1.35); let c = p.crew[i]; if (slow && c && !out.has(c)) c = p.crew[i] = null; if (!c) { if (!slow) continue; c = p.crew[i] = folk.make(b.x, b.y, [b.x, b.y, b.x, b.y], 0, 1); c.h = b.h; c.role = u.role; c.look = uniform(u.role, c.look); c.nth = i; c.spot = {}; } Object.assign(c.spot, { x: b.x, y: b.y, h: b.h, e: b.e, v: H.v, gait: H.gait }); c.e = b.e; }
    }
  }
  if (slow) { crowdStep(out, H, q); gatesStep(); }
  if (kit && sound && driving) { if ((H.beat -= dt) < 0) { H.beat = Math.max(0, H.beat + PARADE.BEAT); const l = .5 / (1 + (band / 42) ** 2); if (l > .02) kit.march(PARADE.TUNE[H.step % PARADE.TUNE.length], H.step, l, bx, ac.currentTime + .02); H.step++; } if ((H.hoot -= dt) < 0) { H.hoot = 7 + Math.random() * 8; if (close < 60) kit.cheer(.22 / (1 + (close / 40) ** 2), 0, ac.currentTime); } }
  // in the line, or watching from the kerb
  if (ride && q.d < 3.5 && q.s > H.S - PARADE.LONG - 40 && q.s < H.S + 45 && sp > 1.2 && sp < 7.5 && close < 60) { H.in += dt; if (H.in > 4) { H.in = -2; const f = carId === 'float'; award(H.fun++ ? f ? 200 : 60 : f ? 1000 : 400, H.fun > 1 ? f ? 'The crowd loves it' : 'Smile and wave' : f ? 'Star of the parade!' : 'In the parade!', car.x, car.y, f || H.fun < 2); } } else if (H.in > 0) H.in = 0;
  if (sp < 2 && q.d > 3.5 && q.d < 16 && close < 18 && !ev?.seen && (H.seen += dt) > 8 && ev) { ev.seen = true; boost = 1; award(400, 'Front row spot', car.x, car.y, true); }
}
const GREEN = [.13, .42, .28], SNOW1 = [.95, .97, 1], GOLD = [.95, .76, .30];
function uniform(role, l) { const c = role === 'pom' || role === 'baton' ? SNOW1 : role === 'wave' ? l.c : GREEN; return { ...l, c, legs: role === 'wave' ? l.legs : role === 'pom' ? GREEN : [.90, .92, .96], s: role === 'wave' ? l.s : .2 }; }
function crowdStep(out, H, q) {                       // people along the kerb near you, cheering when something goes by
  let n = 0; for (const s of lane.spots) { const d = Math.abs(s.x - car.x) + Math.abs(s.y - car.y) > viewR * 1.5 + 90 ? 1e9 : Math.hypot(s.x - car.x, s.y - car.y); if (d > viewR + 60 || H.over) { if (!H.over) s.p = null; continue; }
    if (s.p && out.has(s.p)) { const k = H.S - s.s, by = k > -14 && k < PARADE.LONG + 8; s.p.spot.cheer = by && (s.p.id * 7 + Math.floor(clock * .7 + s.p.id * .37)) % 3 > 0; continue; }
    if (s.p && d < viewR || d < viewR && H.t > 1 && n > 4) continue; if (s.ok === undefined) { const S = sectorAt(s.x, s.y); if (!S || S.state !== 'live') continue; let ok = !odd(s.x, s.y) && !onStreet(s.x, s.y) && surface(s.x, s.y).kind !== 'water' && !wallAt(s.x, s.y, s.e); near4(trunks, s.x, s.y, 2, o => { if (Math.hypot(o.x - s.x, o.y - s.y) < o.r + .5) ok = false; }); s.ok = ok; } if (!s.ok) continue; n++;
    const p = s.p = folk.make(s.x, s.y, [s.x, s.y, s.x, s.y], 0, 1); p.h = s.h; p.e = s.e; p.spot = { x: s.x, y: s.y, h: s.h, v: 0 }; if (p.look.s < .45) p.look.c = p.id % 2 ? GREEN : SNOW1; }
}
function gatesStep() {                                // barriers and signs across the side streets
  for (const g of lane.gates) { const d = Math.hypot(g.x - car.x, g.y - car.y); if (g.on) { if (d > viewR + 260) { for (const o of g.list) { offGrid(o); pull1(extras, o); } g.on = false; } continue; } if (d > viewR + 150) continue; g.on = true; g.list = [];
    const c = Math.cos(g.h), s = Math.sin(g.h), n = Math.max(2, Math.round(g.w / 2.5)), put = (t, u, v, h) => { const o = { t, x: g.x + c * u - s * v, y: g.y + s * u + c * v, h, e: g.e, ok: true, q: rnd(g.x, g.y, n), x0: 0, y0: 0, h0: h }; o.x0 = o.x; o.y0 = o.y; extras.push(o); insert(o); g.list.push(o); };
    for (let i = 0; i < n; i++) { const v = ((i + .5) / n - .5) * g.w; if (g.gap && Math.abs(v) < 2.6) continue; put('barricade', 0, v, g.h + Math.PI / 2); } if (!g.gap) put('closed', 1.5, 0, g.h); }
}
const GLYPH = { R: '65655', O: '75557', A: '25755', D: '65556', C: '74447', L: '44447', S: '74717', E: '74647' };
function closedSign(o, st) {                          // a white board on two legs that says ROAD CLOSED, always turned to face you
  const px = .125, put = (u, z, w, c, near) => spr(o.x + cr * u + sr * (near || 0), o.y + sr * u - cr * (near || 0), z, cam.a, w, .1, OFF.sq, 0, ...c);
  for (let z = 0; z < 1; z += st) for (const u of [-1, 1]) put(u, z, .14, [.5, .53, .62]); for (let z = .95; z < 2.75; z += st / 2) put(0, z, 3.1, z < 1.06 || z > 2.64 ? [.14, .15, .2] : [.97, .97, 1]);
  ['ROAD', 'CLOSED'].forEach((t, j) => { const w = t.length * 4 - 1; for (let i = 0; i < t.length; i++) for (let r = 0; r < 5; r++) { const b = +GLYPH[t[i]][r]; for (let k = 0; k < 3; k++) if (b >> 2 - k & 1) for (const e of [0, .045, .09]) put((i * 4 + k - (w - 1) / 2) * px, 2.5 - j * .78 - r * .13 - e, px * 1.05, [.1, .1, .16], .1); } });
}
function held(p) {                                    // what people in the parade carry
  const C = Math.cos(p.h), S = Math.sin(p.h), put = (u, v, z, l, w, c, sq, h) => spr(p.x + C * u - S * v, p.y + S * u + C * v, z + p.z, h === undefined ? p.h : h, l, w, sq ? OFF.sq : OFF.dot, 0, ...c), r = p.role, b = Math.abs(Math.sin(p.gait)) * .05;
  if (r === 'dig' || r === 'crew') { for (let z = 1.9; z < 2.24; z += .05) { const w = z < 1.94 ? .6 : .52 * Math.sqrt(1 - ((z - 1.9) / .38) ** 2); put(z < 1.94 ? .04 : 0, 0, z, w, w * .92, dim([1, .84, .22], .86 + (z - 1.9) * .5)); } if (r === 'dig') { const a = .9 + Math.max(0, Math.sin(clock * 2.6 + p.id)) * .5; for (let i = 0; i < 9; i++) put(.3 + i * .09, .1, 1.25 - i * .13 * a + (a - .9) * .9, .09, .09, i > 7 ? [.5, .53, .62] : [.66, .46, .30]); } return; }
  if (r === 'brass' || r === 'drum' || r === 'baton') { for (let z = 1.84; z < 2.12; z += .07) put(0, 0, z + b, .34, .34, z > 2.02 ? SNOW1 : GREEN); for (let z = 2.12; z < (r === 'baton' ? 2.6 : 2.36); z += .07) put(.04, 0, z + b, .13, .13, r === 'baton' ? GOLD : SNOW1); }
  if (r === 'brass') { for (let i = 0; i < 5; i++) put(.26 + i * .11, 0, 1.52 + b + i * .02, .16 + i * .05, .14 + i * .075, GOLD); }
  else if (r === 'drum') { for (let z = .86; z < 1.2; z += .07) put(.42, 0, z + b, .62, .62, z < .92 || z > 1.1 ? GOLD : SNOW1); }
  else if (r === 'baton') { const a = clock * 9; for (let i = -4; i < 5; i++) put(.35, .35 + Math.cos(a) * i * .1, 2.1 + Math.sin(a) * i * .1, .1, .1, Math.abs(i) > 3 ? SNOW1 : GOLD); }
  else if (r === 'flag') { for (let z = .9; z < 3.3; z += .09) put(.2, 0, z, .08, .08, GOLD); for (let i = 0; i < 11; i++) { const y = Math.sin(clock * 5 + i * .7 + p.id) * .1 * i / 5; for (let z = 2.45; z < 3.25; z += .09) put(.1 - i * .12, y, z - i * .012, .15, .1, (p.nth || 0) % 2 === (z > 2.62 && z < 3.06 && i > 2 && i < 8 ? 1 : 0) ? GREEN : SNOW1, true); } }
  else if (r === 'pom') { for (const d of [-1, 1]) { const a = clock * 6 + d * 1.57, z = 1.55 + Math.sin(a) * .5; for (const q of [0, .1, .2]) put(.28, d * .42, z + q, .42 - q, .42 - q, d > 0 ? GREEN : SNOW1); } }
}
function topper(x, y, h, tint) {                      // what stands on a float. The colour of the skirt says which
  let k = 0, bd = 9; PARADE.FLOATS.forEach((c, i) => { const d = Math.hypot(c[0] - tint[0], c[1] - tint[1], c[2] - tint[2]); if (d < bd) { bd = d; k = i; } }); const C = Math.cos(h), S = Math.sin(h), Z = 1.12 * CARZ, u0 = -1.15, st = .1;
  const put = (u, v, z, l, w, c, sq, code) => spr(x + C * (u0 + u) - S * v, y + S * (u0 + u) + C * v, Z + z, h, l, w, sq ? OFF.sq : OFF.dot, code || 0, ...c), ball = (u, v, z, a, b, r, col) => { for (let q = -r; q < r; q += st) { const w = 2 * Math.sqrt(1 - q * q / (r * r)); put(u, v, z + q, a * w, b * w, dim(col, .8 + (q / r + 1) * .14)); } };
  if (k === 0) { const Y = [1, .80, .20]; ball(-.1, 0, .85, 1.45, 1.05, .85, Y); ball(-1.35, 0, 1.35, .45, .4, .3, Y); for (const d of [-1, 1]) ball(-.25, d * .92, .95, .75, .2, .42, [.94, .70, .14]); ball(.95, 0, 2.1, .66, .62, .62, Y); ball(1.62, 0, 1.98, .34, .3, .14, [1, .52, .14]); for (const d of [-1, 1]) for (const q of [0, .1]) put(1.36, d * .36, 2.24 + q, .18, .16, [.1, .1, .14]); }
  else if (k === 1) { for (let z = 0; z < .6; z += st) put(0, 0, z, .5, .5, GOLD); const q0 = .9; for (let q = -.88; q < .9; q += st) { const w = Math.sqrt(1 - q * q / (q0 * q0)); put(0, 0, 1.45 + q, 3.1 * w * w ** .4, 1.8 * w, dim([.56, .29, .16], .8 + (q + .9) * .2)); } for (const u of [-1.05, 1.05]) put(u, 0, 1.96, .16, 1.0, SNOW1, true); put(0, 0, 2.36, .9, .1, SNOW1, true); for (let i = -3; i < 4; i++) put(i * .13, 0, 2.4, .05, .34, SNOW1, true); }
  else if (k === 2) { let z0 = 0; for (const [r, H, c] of [[1.0, .75, [.98, .62, .74]], [.72, .65, SNOW1], [.45, .55, [.62, .84, .98]]]) { for (let z = 0; z < H; z += st) put(0, 0, z0 + z, r * 2, r * 2, z > H - .16 ? SNOW1 : dim(c, .84 + z * .2)); for (let i = 0; i < 8; i++) put(Math.cos(i * .785) * r * .96, Math.sin(i * .785) * r * .96, z0 + H - .05, .16, .16, [.92, .25, .32]); z0 += H; } for (const d of [[-.2, 0], [.2, .16], [.16, -.2]]) { for (let z = 0; z < .4; z += st) put(d[0], d[1], z0 + z, .1, .1, GREEN); put(d[0], d[1], z0 + .46 + Math.sin(clock * 9 + d[0] * 9) * .04, .17, .17, [1, .82, .35], false, 1); } }
  else { for (let z = 0; z < 3.1; z += st) { const w = z < .3 ? 1.5 : 1.16 - z * .04, top = z > 2.3; put(0, 0, z, w, w, top ? [.93, .88, .78] : dim([.74, .40, .32], (Math.floor(z * 5) % 2 ? .94 : 1.06)), true); if (top && z > 2.45 && z < 2.9) for (const d of [-.24, .24]) { put(w / 2, d, z, .06, .22, [.16, .16, .26], true); put(-w / 2, d, z, .06, .22, [.16, .16, .26], true); put(d, w / 2, z, .22, .06, [.16, .16, .26], true); put(d, -w / 2, z, .22, .06, [.16, .16, .26], true); } } for (let z = 3.1; z < 4; z += st) { const w = .95 * (1 - (z - 3.1) / .95); put(0, 0, z, w, w, [.42, .62, .58], true); } }
}

/* ---------- road work (works.js says where) ---------- */
let works = [], worksKey = '', worksT = 0, worksTold = ''; const session = 1 + Math.floor(Math.random() * 9999), HIVIS = [1, .52, .16];
const QUIPS = ['Road work ahead. Should be done by spring', 'Michigan has two seasons: winter and road work', 'Road work. It was here last year too', 'Road work ahead. Expect delays until further notice'];
function shutStreets(list) { net.close([...list, ...works.filter(S => S.kind === 'road').map(S => S.e)]); }
function worksHide(S) {                               // take a site off the street again
  for (const q of S ? [S] : works) { if (!q.on) continue; q.on = false; for (const o of q.list) offGrid(o); for (const r of q.rides) { if (r.o && strays.includes(r.o) && r.o !== mine && !r.o.own) takeAway(r.o); r.o = null; } for (const c of q.crew) { if (c.p) pull1(folk.list, c.p); c.p = null; } q.list = []; }
}
function worksPlan() {                                // new sites every month of the year, and every visit to Free Play. Few in winter, none in the way of a mission or the parade
  const party = homecoming() || !!cal() && cal().m === 9, key = busy() ? 'off' : [yr ? yr.y * 12 + yr.m : 'free', sky.season === 'winter', party].join(); if (key === worksKey) return; worksKey = key; worksHide(); for (const S of works) S.e.work = null;
  if (party && !lane) lane = PARADE.Parade(net); const near = (e, x, y, r) => e.pts.some(p => Math.hypot(p[0] - x, p[1] - y) < r), ok = e => !near(e, HOME.x, HOME.y, 130) && !(party && e.pts.some(p => lane.P.some(q => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) < 260)));
  works = key === 'off' ? [] : window.Works.plan(net, yr ? yr.y * 12 + yr.m : session, ok, net.leads); if (sky.season === 'winter') works.length = Math.min(works.length, 6); for (const S of works) { S.e.work = S; S.list = []; } shutStreets(show ? lane.shut : []);
  for (const t of traffic.slice()) if (t.legs.some(l => l.e.work && l.s1 > t.d) && Math.hypot(t.x - car.x, t.y - car.y) > viewR + 6) { net.drop(t); pull1(traffic, t); }
}
function worksStep(dt) {
  if ((worksT -= dt) > 0) return; worksT = .4; worksPlan(); const out = new Set(folk.list);
  for (const S of works) {
    const d = Math.hypot(S.x - car.x, S.y - car.y); if (S.on && d > viewR + 330) { worksHide(S); continue; } if (d > viewR + 260) continue;
    if (!S.on) { const at = sectorAt(S.x, S.y); if (!at || at.state !== 'live') continue; S.on = true; S.list = []; for (const p of S.props) { if (p.t === 'hole') continue; let free = true; near4(things, p.x, p.y, 4, o => { if (o.t === 'car' && Math.hypot(o.x - p.x, o.y - p.y) < 2.6) free = false; }); if (!free) continue; const o = { t: p.t, x: p.x, y: p.y, h: p.h, e: 0, ok: true, q: rnd(p.x, p.y, 5), x0: p.x, y0: p.y, h0: p.h }; insert(o); S.list.push(o); }
      for (const r of S.rides) { let free = Math.hypot(r.x - car.x, r.y - car.y) > 7; near4(things, r.x, r.y, 8, o => { if (o.t === 'car' && Math.hypot(o.x - r.x, o.y - r.y) < 7) free = false; }); if (free) r.o = park(r.kind, tintFor(r.kind), r.x, r.y, r.h); } }
    for (const c of S.crew) if (!(c.p && out.has(c.p))) { const q = Math.hypot(c.x - car.x, c.y - car.y); if (q > viewR + 55 || q < viewR && c.p) { c.p = q > viewR + 55 ? null : c.p; continue; } const p = c.p = folk.make(c.x, c.y, [c.x, c.y, c.x, c.y], 0, 1); p.h = c.h; p.role = c.dig ? 'dig' : 'crew'; p.spot = { x: c.x, y: c.y, h: c.h, v: 0 }; p.look = { ...p.look, c: HIVIS, legs: [.24, .27, .42], s: .2 }; }
    if (d < 75 && driving && !show && worksTold !== worksKey) { worksTold = worksKey; toast(QUIPS[Math.floor(Math.random() * QUIPS.length)], 3600); }
  }
}
function drawWorks(seen) {                            // broken-up asphalt and the hole everybody is looking at
  for (const S of works) { if (!S.on) continue; for (const d of S.dirt) if (seen(d.x, d.y, 4, 1)) { spr(d.x, d.y, .03, d.h, d.l, d.w, OFF.sq, 0, .40, .33, .30); const q = rnd(d.x, d.y, 3); for (let i = 0; i < 4; i++) spr(d.x + Math.cos(d.h) * (i - 1.5) * 1.3 + (q - .5), d.y + Math.sin(d.h) * (i - 1.5) * 1.3 + (rnd(d.x, d.y, i) - .5) * (d.w - 1.2), .05, q * 6 + i, .5 + q * .5, .4, OFF.blob, 0, .52, .44, .38); }
    for (const p of S.props) if (p.t === 'hole' && seen(p.x, p.y, 3, 1)) { spr(p.x, p.y, .07, p.h, 1.9, 1.4, OFF.blob, 0, .22, .17, .16); spr(p.x, p.y, .09, p.h, 1.4, 1, OFF.blob, 0, .10, .08, .09); for (let z = 0; z < .6; z += .08) spr(p.x - Math.sin(p.h) * 1.25, p.y + Math.cos(p.h) * 1.25, z, 1, 1.3 * (1 - z), 1.1 * (1 - z), OFF.blob, 0, .48 + z * .2, .36 + z * .18, .27 + z * .15); } }
}
const ARROW = ['000100000', '001100000', '011111111', '001100000', '000100000'], DIGGER = ['0110000', '0110000', '0011000', '0111100', '1011010', '0010101', '0101011', '1001111'];
function board(o, st) {                               // the flashing arrow (towards the open lane), or the orange diamond; both turn to face you
  const put = (u, z, w, c, near, code) => spr(o.x + cr * u + sr * (near || 0), o.y + sr * u - cr * (near || 0), z, cam.a, w, .1, OFF.sq, code || 0, ...c);
  if (o.t === 'work') { for (let z = 0; z < 1; z += st) for (const u of [-.3, .3]) put(u * (1.5 - z), z, .1, [.5, .53, .62]); for (let z = .75; z < 2.65; z += st / 2) { const w = 1.9 - Math.abs(z - 1.7) * 2; put(0, z, w, [.16, .14, .16]); if (w > .24) put(0, z, w - .2, [1, .53, .15], .04); } DIGGER.forEach((t, r) => { for (let k = 0; k < 7; k++) if (+t[k]) for (const e of [0, .05]) put((k - 3) * .115, 2.08 - r * .1 - e, .125, [.12, .1, .14], .1); }); return; }
  const flip = -Math.sin(o.h) * cr + Math.cos(o.h) * sr > 0, lit = Math.floor(clock * 1.6) % 2; for (let z = .15; z < .55; z += st) spr(o.x, o.y, z, o.h, 1.5, 1, OFF.sq, 0, .34, .36, .44); for (let z = .7; z < 1.5; z += st) put(0, z, .18, [.5, .53, .62]); for (let z = 1.45; z < 2.75; z += st / 2) put(0, z, 2.5, [.12, .13, .18]);
  ARROW.forEach((t, r) => { for (let k = 0; k < 9; k++) if (+t[flip ? 8 - k : k]) put((k - 4) * .26, 2.58 - r * .24, .19, lit ? [1, .78, .25] : [.34, .28, .2], .1, lit); }); if (lit) lamp(o.x, o.y, 0, 0, 9, .5 * air.night, .34 * air.night, .08);
}

/* ---------- Halloween (spook.js says who decorates and when) ---------- */
let groups = [], hauntT = 0, hauntAt = -1, xmasAt = -1, sweets = 0, suit = -1; const isOut = id => ONEOFF[id].when === 'parade' ? homecoming() : ONEOFF[id].when === 'christmas' ? merry() : halloween(), merry = () => !!ev && (ev.id === 'christmas' || ev.id === 'tree') || !!cal() && cal().m === 11, halloween = () => !!ev && ev.id === 'halloween' || sky.date === '9-6' && !yr || !!yr && yr.m === 9 && yr.d === 6;
function hauntOff() { for (const g of groups) for (const p of g.all) pull1(folk.list, p); groups = []; }
function hauntStep(dt) {
  const night = on('halloween'), eve = on('christmas'), show9 = on('tree'); if (!night && !eve && !show9 && groups.length) for (const g of groups.slice()) if (busy() || g.all.every(p => Math.hypot(p.x - car.x, p.y - car.y) > viewR + 12 || !folk.list.includes(p))) { for (const p of g.all) pull1(folk.list, p); pull1(groups, g); } if (!night && !eve && (sweets || suit >= 0) && !halloween()) { sweets = 0; suit = -1; }
  for (const g of groups) if (!g.still) stroll(g, dt); if (night || eve) candy(dt); if (carId === 'sleigh') deliver(dt); if (eve) carol(dt); if ((hauntT -= dt) > 0) return; hauntT = .5; hauntAt = Spook.level(cal(), !!ev && ev.id === 'halloween'); xmasAt = Xmas.level(cal(), !!ev && (ev.id === 'christmas' || ev.id === 'tree')); bigTree(); const phase = hauntAt + '/' + xmasAt;
  for (const S of live.values()) { if (S.state !== 'live' || S.spooked === phase) continue; const gone = new Set(S.ghouls || []); S.spooked = phase; for (const o of gone) offGrid(o); if (gone.size) S.all = S.all.filter(o => !gone.has(o)); S.ghouls = [];
    for (const [homes, day] of [[S.haunts, hauntAt], [S.jolly, xmasAt]]) for (const H of homes) if (H.day <= day) for (const q of H.items) { let ok = true; near4(things, q.x, q.y, 4, o => { if (Math.hypot(o.x - q.x, o.y - q.y) < KIND[q.t].r + (o.t === 'car' ? 2.4 : KIND[o.t].r)) ok = false; }); if (!ok) continue; const o = { t: q.t, x: q.x, y: q.y, h: q.t === 'jack' || q.t === 'ghost' ? H.a : rnd(q.x, q.y, 9) * .7 - .35, ok: true, q: rnd(q.x, q.y, 8), x0: q.x, y0: q.y }; o.h0 = o.h; S.all.push(o); S.ghouls.push(o); insert(o); } }
  if (!night && !eve && !show9) return; const out = new Set(folk.list); for (const g of groups.slice()) { g.all = g.all.filter(p => out.has(p)); if (!g.all.length) pull1(groups, g); }
  if (show9) { gather(); for (const g of groups) for (const p of g.all) if (g.still && p.spot) p.spot.cheer = ev.t > 20 && ev.t < 34 && (p.nth + Math.floor(ev.t * 2)) % 3 > 0; return; } const most = eve ? 5 : 9, homes = doors(viewR + 75), first = ev.t < 3; for (let i = 0; i < (first ? 9 : 2) && groups.length < most && homes.length; i++) { const H = homes[Math.floor(Math.random() * homes.length)], d = Math.hypot(H.x - car.x, H.y - car.y); if (!first && d < viewR + 6 || groups.some(g => g.home === H) || !Spook.next(H, homes, [H], clear9)) continue; party(H); }
}
function doors(r) { const l = [], X = xmasAt >= 0, day = X ? xmasAt : hauntAt; for (const S of live.values()) if (S.state === 'live') for (const H of X ? S.jolly : S.haunts) if (!H.shut && H.day <= day && Math.abs(H.x - car.x) < r && Math.abs(H.y - car.y) < r && Math.hypot(H.x - car.x, H.y - car.y) < r) l.push(H); return l; }
function party(H) {                                   // two to four children in costume, and somebody with a flashlight
  const n = 2 + Math.floor(Math.random() * 3), g = { n, home: H, seen: [H], t: Math.random() * 4, path: null, d: 0, all: [] }, c0 = Math.floor(Math.random() * 8); [g.x, g.y] = Spook.step(H, Spook.DOOR); g.h = Math.atan2(-H.ny, -H.nx); g.all.length = n + 1; g.all.fill(0); squeeze(g); g.all = [];
  for (let i = 0; i <= n; i++) { const [x, y] = place9(g, i, true), p = folk.make(x, y, [x, y, x, y], 0, 1); p.role = xmasAt >= 0 ? i < n ? 'carol' : 'guide' : i < n ? 'kid' : 'guide'; p.nth = i; p.cos = (c0 + i * 3) % 8; p.h = g.h; p.spot = { x, y, h: g.h, v: 0, pace: 2.6 }; g.all.push(p); } groups.push(g);
}
const squeeze = g => { g.tight = false; g.tight = g.all.some((p, i) => { const [x, y] = place9(g, i, true); return odd(x, y) || !!wallAt(x, y, 0); }); };      // no room to stand side by side: they queue up instead
function place9(g, i, door) { if (g.tight) door = false; const c = Math.cos(g.h), s = Math.sin(g.h), u = door ? i < g.n ? -Math.abs(i - (g.n - 1) / 2) * .35 : -1.5 : -i * 1.05, v = door ? i < g.n ? (i - (g.n - 1) / 2) * 1.05 : .5 : (i % 2 ? .35 : -.35); return [g.x + c * u - s * v, g.y + s * u + c * v]; }
const clear9 = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / .8); for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n; if (at(edges, x, y).some(e => { const p = closest(x, y, e); return Math.hypot(x - p[0], y - p[1]) < .7; }) || onStreet(x, y) || !noTrees(x, y, .7) || surface(x, y).kind === 'water') return false; let ok = true; near4(things, x, y, 3, o => { if ((o.t === 'car' || o.t === 'fence') && o.ok && Math.hypot(o.x - x, o.y - y) < (o.t === 'car' ? 2 : 1)) ok = false; }); if (!ok) return false; } return true; };
function stroll(g, dt) {                              // ring the bell, wait, and on to the next house
  let v = 0; if (!g.path) { if ((g.t -= dt) < 0) { const n = Spook.next(g.home, doors(viewR + 140), g.seen, clear9); if (n) { g.path = n.path; g.i = 1; g.to = n.home; } else { g.t = 6 + Math.random() * 5; if (g.seen.length > 2) g.seen = [g.home, g.seen[g.seen.length - 2]]; } } }
  if (g.path) { const q = g.path[g.i], dx = q[0] - g.x, dy = q[1] - g.y, d = Math.hypot(dx, dy), m = 1.35 * dt; if (d < m + .05) { [g.x, g.y] = q; if (++g.i >= g.path.length) { g.path = null; g.home = g.to; g.seen.push(g.home); g.t = 4 + Math.random() * 3; g.h = Math.atan2(-g.home.ny, -g.home.nx); squeeze(g); } } else { v = 1.35; g.x += dx / d * m; g.y += dy / d * m; const a = wrapA(Math.atan2(dy, dx) - g.h); g.h += Math.max(-dt * 5, Math.min(dt * 5, a)); } }
  for (const p of g.all) if (p.spot) { const [x, y] = place9(g, p.nth, !g.path); Object.assign(p.spot, { x, y, h: g.h, v, cheer: !g.path && g.t < 3 && p.role === 'kid' || p.role === 'carol' && !g.path && Math.sin(clock * 1.7 + p.nth) > .8 }); }
}
let bell = 0, rung = new Set(), rungEv = null;
function candy(dt) {                                  // you can go door to door too
  if (rungEv !== ev) { rungEv = ev; rung = new Set(); sweets = 0; } const v = Math.hypot(car.vx, car.vy); if (!onFoot() || v > 1.2 || car.down > 0) { bell = 0; return; }
  const H = doors(40).find(H => !rung.has(H) && Math.hypot(car.x - H.x - H.nx * 1.8, car.y - H.y - H.ny * 1.8) < 2.7); if (!H) { bell = 0; return; } if ((bell += dt) < .6) return; bell = 0; rung.add(H); sweets++; boost = 1; chime(659, 880); award(100, xmasAt >= 0 ? 'Happy holidays!' : 'Trick or treat!', car.x, car.y, true); if (xmasAt >= 0) { toast(Xmas.TREATS[Math.floor(Math.random() * Xmas.TREATS.length)] + ', fresh from the kitchen', 2400); return; }
  if (sweets === 3 && suit < 0) { suit = Math.floor(Math.random() * 8); toast('Somebody had a spare costume for you!', 3600); } else toast(Spook.CANDY[Math.floor(Math.random() * Spook.CANDY.length)] + '! That makes ' + sweets + (sweets > 1 ? ' treats' : ' treat'), 2400);
}
let sung = 0, jingle = 0, dropped = new WeakSet(), drops = 0, pine9 = null;
function carol(dt) {                                  // a few soft bell notes when carolers near you are at a door
  if ((sung -= dt) > 0) return; const g = groups.find(g => !g.path && Math.hypot(g.x - car.x, g.y - car.y) < 26); sung = g ? .42 : 1; if (!g) return; if (Math.random() < .8 && kit && sound) kit.chime([Xmas.CAROL[Math.floor(Math.random() * 6)]], .3, ac.currentTime); if (Math.random() < .12) { const p = g.all[0]; if (p) shout(p, ['Fa la la!', 'Hey ho!', 'La la la!'][p.id % 3]); }
}
function deliver(dt) {                                // drive the sleigh past a decorated house and a present lands on the step
  const v = Math.hypot(car.vx, car.vy); if (v > 2 && (jingle -= dt) < 0) { jingle = Math.max(.16, .42 - v * .009); thump(6500, .05, .045); } if (xmasAt < 0 || busy()) return;
  for (const H of doors(24)) { if (dropped.has(H)) continue; dropped.add(H); const [x, y] = Spook.step(H, 1.9), o = { t: 'gift', x, y, h: H.a, ok: true, q: rnd(x, y, 8), x0: x, y0: y, h0: H.a }; if (H.S.ghouls) { H.S.all.push(o); H.S.ghouls.push(o); insert(o); } drops++; award(60, drops % 10 ? 'Delivered!' : drops + ' delivered!', x, y, drops % 10 === 0); chime(784, 1047); boost = Math.min(1, boost + .15); for (let i = 0; i < 10; i++) if (sparks.length < 1500) sparks.push({ x, y, z: 1, vx: Math.random() * 4 - 2, vy: Math.random() * 4 - 2, vz: 3 + Math.random() * 3, c: [1, .9, .5], t: 0, life: .7, s: .5, g: 7 }); return; }
}
function bigTree() {                                  // the trunk is only solid while the tree stands there
  const T = Xmas.TREE; if (xmasAt >= 0 === !!pine9) return; if (pine9) { const a = trunks.get(cellOf(pine9)); if (a) pull1(a, pine9); pine9 = null; } else { pine9 = { x: T.x, y: T.y, r: 2.2, seen: 0, pine: 0 }; const k = cellOf(pine9); if (!trunks.has(k)) trunks.set(k, []); trunks.get(k).push(pine9); }
}
function gather() {                                   // a crowd around the tree, looking up
  const T = Xmas.TREE; if (groups.length || Math.hypot(T.x - car.x, T.y - car.y) > viewR + 40) return; const g = { still: true, all: [], x: T.x, y: T.y };
  for (let i = 0; i < 46; i++) { const a = i * 2.4, r = 7.5 + (i % 5) * 1.5 + rnd(i, 3, 9), x = T.x + Math.cos(a) * r, y = T.y + Math.sin(a) * r; if (odd(x, y) || onStreet(x, y) || !noTrees(x, y, .5) || Math.hypot(x - car.x, y - car.y) < 2.5) continue; const p = folk.make(x, y, [x, y, x, y], 0, 1), h = Math.atan2(T.y - y, T.x - x); p.role = 'guide'; p.h = h; p.spot = { x, y, h, v: 0, cheer: false }; p.nth = i; g.all.push(p); } if (g.all.length) groups.push(g);
}
function drawXmas(seen) {
  if (xmasAt < 0) return; const N = air.night, glow9 = .35 + .65 * N, T = Xmas.TREE, st = .22;
  for (const S of live.values()) if (S.state === 'live') for (const H of S.jolly) { if (H.day > xmasAt || !seen(H.x, H.y, H.L / 2 + 3, H.h + 2) || sn > MAXS - 1500) continue;
    if (H.lights) { const P = H.lights, m = P.length, z = Math.min(H.h - .25, 5.2); for (const [ax, ay, bx, by, L] of H.walls) for (let i = 0, n = Math.floor(L / .62); i <= n; i++) { const c = P[i % m], k = Math.sin(clock * 2 + i * 2.1) > -.6 ? 1 : .5; spr(ax + (bx - ax) * i / n + H.nx * .24, ay + (by - ay) * i / n + H.ny * .24, z - (i % 2) * .16, 0, .25, .25, OFF.dot, 1, c[0] * k, c[1] * k, c[2] * k); }
      for (const e of [0, 1]) for (let q = .3; q < z; q += .7) { const c = P[Math.floor(q / .7) % m]; spr(H.ax + (H.bx - H.ax) * e + H.nx * .24, H.ay + (H.by - H.ay) * e + H.ny * .24, q, 0, .22, .22, OFF.dot, 1, ...c); } const a = [0, 1, 2].map(j => P.reduce((s, c) => s + c[j], 0) / m * .46 * N); lamp(H.x + H.nx * 1.6, H.y + H.ny * 1.6, 0, 0, H.L * .6 + 3, ...a); }
    if (H.wreath) ring(H.x + H.nx * .3, H.y + H.ny * .3, 2.1, .34, H.a); if (on('christmas') && !H.shut) lamp(H.x + H.nx * 1.6, H.y + H.ny * 1.6, 0, 0, 6, .22 * N, .17 * N, .09 * N); }
  near4(trunks, cam.cx, cam.cy, viewR + 6, o => {     // strings of lights wound around the evergreens
    if (!o.pine || rnd(o.x, o.y, 77) * 9 > xmasAt + 1 || !seen(o.x, o.y, 4, 9) || sn > MAXS - 1500) return; const P = Xmas.LIGHTS[Math.floor(rnd(o.x, o.y, 78) * 6)], H = 7.2 * o.pine, n = Math.round(34 * o.pine); for (let i = 0; i < n; i++) { const t = (i + .5) / n, a = i * .78, r = 2.55 * o.pine * (1 - t) + .15, c = P[i % P.length], k = Math.sin(clock * 1.6 + i * 1.3) > -.7 ? 1 : .45; spr(o.x + Math.cos(a) * r, o.y + Math.sin(a) * r, .9 + t * (H - .9), 0, .26, .26, OFF.dot, 1, c[0] * k, c[1] * k, c[2] * k); } const c = P[0]; lamp(o.x, o.y, 0, 0, 5.5 * o.pine, c[0] * .2 * N, c[1] * .2 * N, c[2] * .2 * N); });
  for (const g of groups) for (const p of g.all) if (p.role === 'carol' && seen(p.x, p.y, 4, 3)) { const x = p.x + Math.cos(p.h) * .36, y = p.y + Math.sin(p.h) * .36; spr(x, y, 1.0, 0, .16, .16, OFF.dot, 0, .95, .93, .85); spr(x, y, 1.14, 0, .14, .14, OFF.dot, 1, 1, .8, .35); if (!p.nth) lamp(x, y, 0, 0, 3.6, .3 * glow9, .2 * glow9, .08 * glow9); }
  if (seen(T.x, T.y, 7, T.h + 2)) { const on9 = Xmas.lit(cal(), ev); spr(T.x, T.y, .08, 0, T.r * 2.3, T.r * 2.1, OFF.dot, 0, .1, .12, .18); for (let z = 0; z < 1.2; z += st) spr(T.x, T.y, z, 0, .8, .8, OFF.dot, 0, .36, .26, .2);
    for (let z = 1; z < T.h; z += st) { const t = (z - 1) / (T.h - 1), q = t * 7 % 1, r = T.r * (1 - t) * (1.08 - q * .3) + .15; spr(T.x, T.y, z, z * 2.1, r * 2, r * 2, OFF.blob, 0, .12 + q * .07 + t * .05, .32 + q * .12 + t * .08, .24 + q * .06); }
    const P = Xmas.LIGHTS[0], n = 230; for (let i = 0; i < n; i++) { const t = (i + .5) / n, a = i * .71, r = T.r * (1 - t) * 1.02 + .1, c = P[(i * 3 + (on9 ? Math.floor(clock * .8) : 0)) % 5], k = on9 ? Math.sin(clock * 2.4 + i * 1.9) > -.75 ? 1 : .4 : .3; spr(T.x + Math.cos(a) * r, T.y + Math.sin(a) * r, 1.2 + t * (T.h - 1.4), 0, .36, .36, OFF.dot, on9 ? 1 : 0, c[0] * k, c[1] * k, c[2] * k); }
    for (let i = -4; i < 5; i++) { const w = (5 - Math.abs(i)) * .3; spr(T.x, T.y, T.h + .9 + i * .18, cam.a, w, .3, OFF.sq, on9 ? 1 : 0, 1, .9 * (on9 ? 1 : .6), on9 ? .5 : .3); } if (on9) { lamp(T.x, T.y, 0, 0, 20, .34 * N, .26 * N, .17 * N); lamp(T.x, T.y, 0, 0, 9, .20 * N, .10 * N, .12 * N); } }
}
function ring(x, y, z, r, a) { const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 12; i++) { const q = i / 12 * 6.283, u = Math.cos(q) * r; spr(x + c * u, y + s * u, z + Math.sin(q) * r, a, r * .85, .3, OFF.dot, 0, .2, i % 3 ? .5 : .62, .28); } spr(x, y, z - r, a, .3, .22, OFF.sq, .4, .9, .16, .18); }
function drawHaunts(seen) {                           // strings of lights along the eaves, and a warm porch light
  if (hauntAt < 0) return; for (const S of live.values()) if (S.state === 'live') for (const H of S.haunts) { if (H.day > hauntAt || !seen(H.x, H.y, H.L / 2 + 3, H.h + 2) || sn > MAXS - 1500) continue; const c = Math.cos(H.a), s = Math.sin(H.a), N = air.night;
    if (H.lights) { const z = Math.min(H.h - .3, 5); for (const [ax, ay, bx, by, L] of H.walls) for (let i = 0, n = Math.floor(L / .8); i <= n; i++) { const u = (i / n - .5) * L, k = Math.floor(clock * 1.4 + i) % 3 ? 1 : .55; spr(ax + (bx - ax) * i / n + H.nx * .22, ay + (by - ay) * i / n + H.ny * .22, z - Math.abs(Math.sin(u * 1.2)) * .25, 0, .24, .24, OFF.dot, 1, H.lights[0] * k, H.lights[1] * k, H.lights[2] * k); } lamp(H.x + H.nx * 1.5, H.y + H.ny * 1.5, 0, 0, H.L * .6 + 3, H.lights[0] * .42 * N, H.lights[1] * .42 * N, H.lights[2] * .42 * N); }
    if (!H.shut && hauntAt >= Spook.LAST && on('halloween')) { spr(H.x + H.nx * .2, H.y + H.ny * .2, 2.5, 0, .3, .3, OFF.dot, 1, 1, .86, .55); lamp(H.x + H.nx * 1.6, H.y + H.ny * 1.6, 0, 0, 6, .40 * N, .30 * N, .16 * N); } }
  for (const g of groups) for (const p of g.all) if (p.role === 'guide' && seen(p.x, p.y, 8, 3)) lamp(p.x + Math.cos(p.h) * .4, p.y + Math.sin(p.h) * .4, p.h, .9, 9, .7 * air.night, .66 * air.night, .5 * air.night);
}
const INK = [.10, .09, .13], BONE = [.95, .94, .88], FACE = [.90, .70, .55];
function costume(x, y, z0, h, k, K, gait, v, wave) {  // small people in big costumes; K makes one your size
  const C = Math.cos(h), S = Math.sin(h), put = (u, w, z, l, d, c, sq, code) => spr(x + (C * u - S * w) * K, y + (S * u + C * w) * K, z0 + z * K, h, l * K, d * K, sq ? OFF.sq : OFF.dot, code || 0, ...c), q = .07 / K, st = Math.max(.05, q), swing = Math.sin(gait) * Math.min(.16, v * .11), up = wave ? Math.abs(Math.sin(clock * 8 + x)) * .12 : 0, eyes = (u, z, c, r) => { for (const d of [-1, 1]) put(u, d * .1, z, r || .08, r || .08, c); };
  const col = (a, b, f, c, sq) => { for (let z = a; z < b; z += st) { const t = (z - a) / (b - a), w = f(t); put(0, 0, z, w, w * (sq ? .9 : 1.1), dim(c, .84 + t * .22), sq); } }, ball = (zc, r, c, u) => { for (let e = -r; e < r; e += st) { const d = 2 * Math.sqrt(Math.max(.002, r * r - e * e)); put(u || 0, 0, zc + e, d, d, dim(c, .88 + (e / r + 1) * .09)); } }, legs = c => { for (const d of [-1, 1]) for (let z = .02; z < .36; z += st) put(swing * d * (1 - z / .36), d * .1, z, .17, .15, c); }, arms = c => { for (const d of [-1, 1]) for (let i = 0; i < 4; i++) put(.06 + i * .07, d * .26, .76 - i * .05 + (d > 0 ? up * i : 0), .13, .13, c); };
  spr(x, y, .07, 0, .55 * K, .48 * K, OFF.dot, 0, .1, .1, .16);
  if (k === 0) { for (let z = .04; z < 1.24; z += st) { const t = z / 1.24, w = t < .6 ? .62 - t * .22 : .49 * Math.sqrt(Math.max(.06, 1 - ((t - .6) / .42) ** 2)); put(0, 0, z, w, w * 1.08, dim([.96, .97, 1], t < .08 ? .7 : .86 + t * .16)); } eyes(.2, .96, INK, .1); put(.23, 0, .82, .07, .1, INK); arms([.96, .97, 1]); }
  else if (k === 1) { legs(INK); col(.1, .82, t => .62 - t * .3, [.34, .20, .46]); arms([.34, .20, .46]); ball(.98, .18, [.62, .80, .42]); eyes(.17, 1, INK, .06); col(1.1, 1.16, () => .62, INK); col(1.16, 1.62, t => .34 * (1 - t) + .04, INK); put(0, 0, 1.18, .37, .39, [.95, .55, .15]); }
  else if (k === 2) { legs([.24, .44, .26]); for (let e = -.36; e < .36; e += st) { const d = 2 * Math.sqrt(.15 - e * e); put(0, 0, .64 + e, d, d * 1.08, [.96, .50 + e * .1, .13]); } for (const d of [-1, 1]) put(.34, d * .15, .74, .09, .12, INK); put(.38, 0, .54, .07, .34, INK); arms([.24, .44, .26]); ball(1.14, .17, FACE); eyes(.16, 1.15, INK, .05); col(1.24, 1.36, t => .36 - t * .2, [.28, .52, .28]); }
  else if (k === 3) { legs(BONE); for (let z = .34, i = 0; z < .86; z += st, i++) put(0, 0, z, .26, .36, INK); for (let i = 0; i < 4; i++) put(.05, 0, .46 + i * .11, .25, .3 + (i > 1 ? .05 : 0), BONE); arms(BONE); ball(1.05, .2, BONE); eyes(.18, 1.07, INK, .11); put(.2, 0, .93, .05, .16, INK); }
  else if (k === 4) { const G = [.34, .68, .34]; legs(G); col(.24, .84, t => .46 - t * .1, G); for (let z = .3; z < .7; z += st) put(.17, 0, z, .14, .26, [.86, .88, .56]); for (let i = 0; i < 6; i++) put(-.22 - i * .1, Math.sin(clock * 3 + i * .5) * .03 * i, .34 - i * .035, .2 - i * .022, .2 - i * .022, G); arms(G); ball(1.02, .2, G); put(.2, 0, .97, .22, .24, G); eyes(.14, 1.16, [1, 1, 1], .1); eyes(.19, 1.17, INK, .05); for (let i = 0; i < 5; i++) put(-.2 + (i > 3 ? .08 : 0), 0, .46 + i * .18, .12, .08, [.96, .74, .26]); }
  else if (k === 5) { const A = [.92, .94, .98]; legs(A); col(.3, .86, () => .42, A); for (let z = .42; z < .88; z += st) put(-.26, 0, z, .18, .34, [.60, .64, .74]); put(.19, 0, .66, .08, .2, [.90, .36, .22]); arms(A); ball(1.06, .25, A); for (let e = -.1; e < .12; e += st) put(.12, 0, 1.06 + e, .32, .34, [.20, .30, .52]); }
  else if (k === 6) { const M = [.66, .70, .78]; legs([.44, .48, .58]); col(.3, .86, () => .46, M, true); put(.23, 0, .66, .06, .26, [.30, .85, .95], true, 1); put(.23, 0, .54, .06, .12, [1, .8, .3], true, 1); arms([.44, .48, .58]); col(.9, 1.22, () => .36, M, true); for (const d of [-1, 1]) put(.18, d * .09, 1.08, .06, .08, [1, .85, .35], true, 1); col(1.22, 1.36, () => .05, M); put(0, 0, 1.38, .1, .1, [1, .25, .2], false, 1); }
  else { legs(INK); col(.12, .84, t => .56 - t * .16, [.14, .12, .18]); for (let z = .4; z < .8; z += st) put(.17, 0, z, .14, .18, z > .7 ? [.80, .16, .18] : [.94, .94, .98]); for (let z = .76; z < 1.02; z += st) put(-.16, 0, z, .12, .46, [.72, .12, .16]); arms([.14, .12, .18]); ball(1.02, .18, [.94, .88, .86]); eyes(.17, 1.04, [.7, .1, .12], .05); for (let e = .04; e < .2; e += st) put(-.04, 0, 1.02 + e, .34 - e, .38 - e, INK); }
  put(.12, .33, .34 + up, .2, .2, [.95, .48, .12]); put(.12, .33, .41 + up, .22, .22, [.95, .48, .12]); put(.12, .33, .47 + up, .15, .15, [1, .8, .35], false, 1);
}
function jolly9(o, st) {
  const C = Math.cos(o.h), S = Math.sin(o.h), N = air.night, put = (u, v, z, l, w, c, code, sq) => spr(o.x + C * u - S * v, o.y + S * u + C * v, z, o.h, l, w, sq ? OFF.sq : OFF.dot, code || 0, ...c), WIRE = [1, .92, .68];
  if (o.t === 'deer') { const d = o.q < .5 ? 1 : -1, nod = Math.sin(clock * .9 + o.q * 9) * .06; for (const u of [-.42, .42]) for (let z = 0; z < .8; z += .1) put(u, 0, z, .09, .09, WIRE, 1); for (let u = -.5; u < .55; u += .1) { put(u, 0, .84, .11, .11, WIRE, 1); put(u, 0, 1.1, .11, .11, WIRE, 1); } for (let i = 0; i < 6; i++) put(d * (.5 + i * .05), 0, 1.1 + i * .09 + nod * i * .2, .1, .1, WIRE, 1); for (let i = 0; i < 4; i++) put(d * (.78 + i * .08), 0, 1.6 + nod - i * .02, .11, .11, i > 2 ? [1, .3, .25] : WIRE, 1); for (const e of [-1, 1]) for (let i = 0; i < 4; i++) put(d * .76 + e * i * .06, 0, 1.7 + nod + i * .09, .07, .07, WIRE, 1); lamp(o.x, o.y, 0, 0, 4, .4 * N, .35 * N, .22 * N); }
  else if (o.t === 'cane') { for (let z = 0; z < .95; z += .07) put(0, 0, z, .15, .15, Math.floor(z / .14) % 2 ? [.94, .18, .2] : [1, 1, 1], .35); for (let i = 0; i < 6; i++) { const a = i / 5 * Math.PI; put(.16 - Math.cos(a) * .16, 0, .95 + Math.sin(a) * .18, .15, .15, i % 2 ? [.94, .18, .2] : [1, 1, 1], .35); } lamp(o.x, o.y, 0, 0, 2.2, .3 * N, .16 * N, .16 * N); }
  else if (o.t === 'fir') { for (let z = .1; z < 2; z += st) { const q = z * 1.9 % 1, r = .66 * (1 - z / 2.1) * (1.1 - q * .3); spr(o.x, o.y, z, z * 3, r * 2, r * 2, OFF.blob, 0, .14, .38 + q * .14, .26); } for (let i = 0; i < 22; i++) { const t = (i + .5) / 22, a = i * 1.1, r = .64 * (1 - t), c = Xmas.LIGHTS[0][i % 5]; spr(o.x + Math.cos(a) * r, o.y + Math.sin(a) * r, .3 + t * 1.7, 0, .15, .15, OFF.dot, 1, ...c); } spr(o.x, o.y, 2.1, cam.a, .3, .2, OFF.sq, 1, 1, .9, .45); lamp(o.x, o.y, 0, 0, 3.6, .36 * N, .30 * N, .2 * N); }
  else { const A = [[.88, .22, .24], [.24, .62, .38], [.28, .44, .86], [.94, .78, .34]], k = Math.floor(o.q * 4), H = .42 + o.q * .2; for (let z = 0; z < H; z += st) { put(0, 0, z, .62, .5, dim(A[k], .8 + z * .5), 0, true); put(0, 0, z, .12, .52, [1, .96, .84], 0, true); } put(0, 0, H, .64, .12, [1, .96, .84], 0, true); for (const e of [-1, 1]) put(e * .1, 0, H + .08, .16, .12, [1, .96, .84]); }
}
function ghoul(o, st) {                               // what stands on the lawns
  const C = Math.cos(o.h), S = Math.sin(o.h), N = air.night, nx = S, ny = -C, put = (u, out, z, l, w, c, sq, code, a) => spr(o.x + C * u + nx * out, o.y + S * u + ny * out, z, a === undefined ? o.h : a, l, w, sq ? OFF.sq : OFF.dot, code || 0, ...c), near = (u, z, w, d, c, code, k) => spr(o.x + cr * u + sr * k, o.y + sr * u - cr * k, z, cam.a, w, d, OFF.sq, code || 0, ...c);
  if (o.t === 'jack') { const r = .34 + o.q * .12; for (let z = 0; z < r * 1.7; z += st) { const k = 2 * r * Math.sqrt(Math.max(.15, 1 - ((z - r * .85) / r) ** 2)); spr(o.x, o.y, z, 0, k * 1.1, k * 1.1, OFF.dot, 0, .95, .48, .13); } spr(o.x, o.y, r * 1.75, 0, .13, .13, OFF.sq, 0, .3, .45, .22); const f = .8 + Math.sin(clock * 11 + o.q * 40) * .12 + Math.sin(clock * 17) * .08; for (const d of [-1, 1]) near(d * r * .42, r * 1.05, .15, .1, [1, .82 * f, .3], 1, r); near(0, r * .58, r * .95, .1, [1, .78 * f, .28], 1, r * 1.05); lamp(o.x, o.y, 0, 0, 3.4, .42 * f * N, .21 * f * N, .05 * N); }
  else if (o.t === 'grave') { const H = .8 + o.q * .35; for (let z = 0; z < H; z += st) { const t = (z - H + .35) / .35; put(0, 0, z, t > 0 ? .78 * Math.sqrt(Math.max(.1, 1 - t * t)) : .78, .3, dim([.56, .59, .68], .82 + z * .25), true); } for (const [u, z, w] of [[0, H - .28, .42], [0, H - .44, .3], [0, H - .6, .36]]) put(u, .16, z, w, .05, [.24, .25, .33], true); }
  else if (o.t === 'ghost') { const sway = Math.sin(clock * 1.3 + o.q * 9) * .12; for (let z = 0; z < 2.45; z += st) { const t = z / 2.45, w = t < .12 ? 1.5 : t < .6 ? 1.35 - t * .5 : 1.06 * Math.sqrt(Math.max(.05, 1 - ((t - .6) / .41) ** 2)); put(sway * t, 0, z, w, w, dim([.86, .92, 1], .8 + t * .2), false, .5 * N); } for (const d of [-1, 1]) near(sway * .8 + d * .2, 1.85, .17, .1, INK, 0, .5); near(sway * .7, 1.5, .24, .1, INK, 0, .55); lamp(o.x, o.y, 0, 0, 5, .34 * N, .42 * N, .58 * N); }
  else if (o.t === 'bones') { const a = Math.sin(clock * 2 + o.q * 9) * .1; for (const d of [-1, 1]) for (let z = 0; z < .8; z += st) put(d * .12, 0, z, .14, .12, BONE); for (let z = .8; z < 1.4; z += st) put(0, 0, z, .14, .12, BONE); for (let i = 0; i < 4; i++) put(0, 0, .96 + i * .12, .28 + i * .05, .2, BONE); for (const d of [-1, 1]) for (let i = 0; i < 7; i++) put(d * (.25 + i * .05), 0, 1.36 + (d > 0 ? i * (.08 + a) : -i * .07), .14, .14, BONE); for (let e = -.18; e < .2; e += st) { const k = 2 * Math.sqrt(.045 - e * e); put(0, 0, 1.66 + e, k, k, BONE); } for (const d of [-1, 1]) near(d * .08, 1.68, .09, .06, INK, 0, .2); near(0, 1.54, .16, .05, INK, 0, .2); }
  else if (o.t === 'spider') { const b = Math.sin(clock * 2.2 + o.q * 9) * .05; for (let e = -.42; e < .44; e += st) { const k = 2 * Math.sqrt(.2 - e * e); put(0, -.3, .66 + b + e, k, k * 1.15, [.16, .13, .21]); } for (let e = -.24; e < .26; e += st) { const k = 2 * Math.sqrt(.07 - e * e); put(0, .36, .58 + b + e, k, k, [.20, .16, .27]); } for (const d of [-1, 1]) { for (let j = 0; j < 4; j++) for (let i = 1; i < 8; i++) { const t = i / 7; put(d * (.25 + t * .95), .32 - j * .24 + (j - 1.5) * -.34 * t, .62 + b + Math.sin(t * 2.7) * .45 - t * .62, .12, .12, [.24, .19, .32]); } put(d * .09, .6, .66 + b, .09, .09, [1, .25, .2], false, 1); } }
  else { for (let z = 0; z < 1.1; z += st) put(0, 0, z, .1, .1, [.50, .36, .25], true); for (let z = .5; z < 1.35; z += st) put(0, 0, z, .46, .3, z < .8 ? [.30, .36, .58] : [.74, .26, .24]); for (let u = -.75; u < .8; u += .12) put(u, 0, 1.24, .15, .16, Math.abs(u) > .6 ? [.92, .76, .36] : [.74, .26, .24]); for (let e = -.18; e < .2; e += st) { const k = 2 * Math.sqrt(.045 - e * e); put(0, 0, 1.56 + e, k, k, [.90, .76, .48]); } put(0, 0, 1.72, .68, .68, [.56, .38, .22]); for (let z = 1.72; z < 2; z += st) put(0, 0, z, .36 - (z - 1.72) * .5, .36 - (z - 1.72) * .5, [.56, .38, .22]); for (const d of [-1, 1]) near(d * .08, 1.58, .07, .05, INK, 0, .2); }
}

/* ---------- missions ---------- */
const { JOBS, medal, Router, fare, tip } = Missions, router = Router(net), MEDAL = ['Gold', 'Silver', 'Bronze'], TYPES = { race: 'Races', taxi: 'Taxi fares', drop: 'Pizza delivery', bus: 'Bus routes', plow: 'Snow plowing' };
let job = null, jobsOpen = false, result = null, records = {}; try { records = JSON.parse(localStorage.getItem('michigan-driver-missions')) || {}; } catch (e) { /* private mode */ }
const mmss = t => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0'), chime = (...n) => { if (kit && sound) kit.chime(n, .8, ac.currentTime); };
const goalText = (J, v) => J.kind === 'taxi' ? '$' + v : J.endless ? v + (v === 1 ? ' pizza' : ' pizzas') : mmss(v), goalOf = (J, m) => J.endless ? J.medals[m] : J.par * [1, 1.2, 1.55][m];
function streetNear(x, y, reach, not) {                // the closest named street, other than the one given
  let best = '', bd = reach; for (const r of Ground.roads) { const n = M.names[r.name]; if (!n || n === not || r.rank < 1 || r.rank > 4 || x < r.bb[0] - bd || x > r.bb[2] + bd || y < r.bb[1] - bd || y > r.bb[3] + bd) continue; segs(r.p, false, (a, b, c, d) => { const p = closest(x, y, [a, b, c, d]), k = Math.hypot(p[0] - x, p[1] - y); if (k < bd) { bd = k; best = n; } }); } return best;
}
function spot([name, x, y]) { const n = router.near(x, y); return { x: n.x, y: n.y, name: name || streetNear(n.x, n.y, 140, streetNear(n.x, n.y, 30)) || 'Next stop' }; }
function startJob(J) {
  endJob(); result = null; showJobs(false); offDuty = false; if (J.kind === 'taxi' && driving && carId === 'taxi') { shift(J); return; } const here = driving && J.kind === 'taxi' ? [car.x, car.y] : null; if (!driving) { garage(false); audio(); }
  const pts = J.endless ? [] : J.stops.map(spot); let sx0 = -75, sy0 = 839, first = pts[1];
  if (!J.endless) { sx0 = pts[0].x; sy0 = pts[0].y; } else if (here) [sx0, sy0] = here; job = { J, pts, i: 1, n: 0, t: 0, left: J.limit, count: 3.6, pi: 1, path: null, wait: 0, target: null, routeT: -9 };
  if (J.kind === 'plow') { if (!WHITE()) { skyWas = sky.season; setSky('season', 'winter', true); } let h, all = []; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], r = router.route(a.x, a.y, pts[i].x, pts[i].y, h); if (!r) continue; all.push(...r.pts); const q = r.pts.slice(-2); h = Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]); } layDrifts(all); first = job.snow[6]; }
  const p = first ? router.route(sx0, sy0, first.x, first.y) : null, a = p ? p.pts[0] : [sx0, sy0], b = p ? p.pts.find(q => Math.hypot(q[0] - a[0], q[1] - a[1]) > 4) || p.pts[1] : null;
  const mineToo = yr ? garaged.filter(o => o.own) : [], bare = onFoot() || !!CARS[carId].boat, kind = J.car || (yr ? bare ? 'coupe' : carId : ownId), same = yr && !J.car && !bare ? [tint, riding] : null; restock(); worksPlan(); if (mine && !yr) takeAway(mine); for (const o of mineToo) if (!garaged.includes(o)) park(o.kind, o.tint, o.x, o.y, o.h, true).e = o.e; enter(kind, same ? same[0] : J.car || yr ? tintFor(kind) : rgb01(paint[ownId]), a[0], a[1], b ? Math.atan2(b[1] - a[1], b[0] - a[0]) : onRoad(sx0, sy0, 1).h, 0, 0); riding = J.kind === 'taxi' ? 'found' : J.car ? 'job' : same ? same[1] : yr ? 'found' : 'own'; focus = null; moved = false;
  for (const t of traffic.slice()) { net.drop(t); pull1(traffic, t); } filled = false; puffs.length = pops.length = 0; cam.x = car.x; cam.y = car.y; cam.lx = cam.ly = 0; shake = 0; pull = 1; snapView = true; boost = 1; score = combo = driftPts = 0; if (J.kind === 'taxi') shift(J); else aim();
}
function layDrifts(P) {                               // deep snow along the plow's route, a patch every few metres
  job.snow = []; let d = 0; for (let i = 1; i < P.length; i++) { const [ax, ay] = P[i - 1], [bx, by] = P[i], L = Math.hypot(bx - ax, by - ay); if (L > 60 || !L) continue; const h = Math.atan2(by - ay, bx - ax); while (d < L) { const x = ax + (bx - ax) * d / L, y = ay + (by - ay) * d / L; if (!job.snow.some(q => Math.hypot(q.x - x, q.y - y) < 2.4)) job.snow.push({ x, y, h, q: rnd(x, y, 5) }); d += 3.2; } d -= L; }
}
function endJob() { if (!job) return; if (job.J.kind === 'taxi') { offDuty = true; if (!job.over && job.cash) { keep(job.J, job.cash); toast('Shift over. You made $' + job.cash, 3000); } } job = null; if (skyWas) { setSky('season', skyWas, true); skyWas = null; } $('count').hidden = true; if (riding === 'job' && yr) riding = 'found'; else if (riding === 'job') { riding = 'own'; const c = car; enter(ownId, rgb01(paint[ownId]), c.x, c.y, c.h, 0, 0); } }
function aim() {                                      // choose the next target and the way there
  const J = job.J; if (J.kind === 'plow') { const S = job.snow; job.target = S.find((q, i) => !q.gone && i > job.i - 30) || S.find(q => !q.gone) || null; if (job.target) job.target.name = 'Snow'; }
  else if (J.kind === 'taxi') { nextFare(); return; }
  else if (J.endless) job.target = address(); else job.target = job.pts[job.i] || null;
  way(); if (J.limit && job.target) job.left += job.path ? job.path.len / (J.endless ? Math.min(30, 18 + job.n * .7) : 16) + (job.n ? 5 : 0) : 15;      // each address brings its own time
}
function way() { job.routeT = clock; job.pi = 1; const q = job.target; job.path = q && (!job.snow || Math.hypot(q.x - car.x, q.y - car.y) > 45) ? router.route(car.x, car.y, q.x, q.y, car.h) : null; }
/* ---------- taxi fares ---------- */
let offDuty = false; const busy = () => job && !job.idle;      // idle: a taxi with its light on and nobody in it yet. Nothing else in town stops for that
function shift(J) { job = { J, pts: [], i: 1, n: 0, t: 0, cash: 0, left: J.limit, count: 0, pi: 1, path: null, wait: 0, target: null, routeT: -9, idle: true, seat: null, rider: null }; nextFare(); if (job.target) toast('Your light is on. Pull up next to the person waving', 3600); }
function onDuty() {                                   // taking any taxi starts a shift
  if (carId !== 'taxi') { offDuty = false; return; } if (job || offDuty || chase || !driving || car.air || (hailT -= 1 / 60) > 0) return; hailT = 1; shift(JOBS.find(J => J.kind === 'taxi')); if (!job.target) job = null;
}
let hailT = 0;
const plain = (x, y) => { for (let d = 2; d < 19; d += 2.5) if (odd(x + Math.sin(cam.a) * d, y - Math.cos(cam.a) * d)) return false; return true; };      // not hidden behind a building
function curb(n, x, y) {                              // room to stand beside the street, on the side closer to (x, y)
  const nx = -Math.sin(n.h), ny = Math.cos(n.h), s = (x - n.x) * nx + (y - n.y) * ny < 0 ? -1 : 1; for (const o of [n.e.w / 2 + 1.5, n.e.w / 2 + 2.4, n.e.w / 2 + 3.4]) for (const k of [s, -s]) { const a = n.x + nx * o * k, b = n.y + ny * o * k; if (offRoad(a, b, .9) && !odd(a, b) && !wallAt(a, b, 0) && !high.lifted(a, b, 1) && surface(a, b).kind !== 'water') return { x: a, y: b }; } return null;
}
function nextFare() {                                 // first someone to pick up, then where they want to go
  const s = job.seat; let q = null, r = null; job.target = job.path = null; const way = (x, y, lo, hi) => { const n = router.near(x, y); if (!n || n.d > 190 || n.e.rank > 3 || high.lifted(n.x, n.y, 0)) return null; const w = router.route(car.x, car.y, n.x, n.y, car.h); return w && w.len > lo && w.len < hi ? [n, w] : null; };
  if (!s) {
    const all = buildings.filter(b => b.n && b.n !== job.last && Math.abs(Math.hypot(b.x - car.x, b.y - car.y) - 210) < 150); let least = 2000, tried = 0; while (all.length && tried++ < 14) { const b = all.splice(Math.floor(Math.random() * all.length), 1)[0], w = way(b.x, b.y, 45, 620), p = w && curb(w[0], b.x, b.y), cost = p ? w[1].len + (plain(p.x, p.y) ? 0 : 900) : 1e9; if (cost < least) { least = cost; q = { x: w[0].x, y: w[0].y, name: b.n }; r = w[1]; job.rider = p; } }
    for (let i = 0; i < 30 && !q; i++) { const a = Math.random() * 6.283, d = 70 + Math.random() * (120 + i * 9), x = car.x + Math.cos(a) * d, y = car.y + Math.sin(a) * d; if (!sectorAt(x, y)) continue; const w = way(x, y, 45, 1100), p = w && curb(w[0], x, y); if (p) { q = { x: w[0].x, y: w[0].y, name: streetNear(w[0].x, w[0].y, 30) || 'Fare' }; r = w[1]; job.rider = p; } }
    if (q) { Object.assign(job.rider, { e: 0, z: 0, id: Math.floor(Math.random() * 1e6), look: folk.look(), h: 0, gait: 0, v: 0, t: 0 }); job.last = q.name; }
  } else {
    const far = 900 + job.n * 260, places = START.filter(o => o.label !== job.last && Math.abs(Math.hypot(o.b.x - car.x, o.b.y - car.y) - far) < 650); if (places.length && Math.random() < .7) { const o = places[Math.floor(Math.random() * places.length)], w = way(o.b.x, o.b.y, 350, 5200); if (w) { q = { x: w[0].x, y: w[0].y, name: o.label.replace(/ (on|and) .*/, '') }; r = w[1]; } }
    if (!q) { const a = address(); if (a) { r = router.route(car.x, car.y, a.x, a.y, car.h); if (r) q = a; } }
    if (!q) { const o = START.filter(o => o.label !== job.last).sort((a, b) => Math.hypot(a.b.x - car.x, a.b.y - car.y) - Math.hypot(b.b.x - car.x, b.b.y - car.y)).find(o => (r = (way(o.b.x, o.b.y, 200, 9e9) || [])[1])); if (o) { const n = router.near(o.b.x, o.b.y); q = { x: n.x, y: n.y, name: o.label }; } }
    if (q) { Object.assign(s, fare(r.len, job.n), { t: 0, bumps: 0, to: q.name }); job.left += s.clock; job.last = q.name; }
  }
  if (!q) return; if (!s && !job.idle) job.left += Math.round(r.len / 20 + 5); job.target = q; job.path = r; job.pi = 1; job.along = 0; job.routeT = clock;
}
function say(text) { shout({ id: 'fare' + Math.floor(clock * 9), x: car.x, y: car.y, e: car.e || 0 }, text); }
function taxiStep(dt, speed, d) {
  const p = job.rider, s = job.seat;
  if (s) { s.t += dt; if (d < 12 && speed < 1.6 && (job.wait += dt) > .35) {
    job.wait = 0; const extra = tip(s, s.t, s.bumps), pay = s.fare + extra; job.cash += pay; job.n++; job.seat = null; award(pay * 8, 'Fare $' + pay, car.x, car.y, true); chime(784, 988, 1319); thump(300, .1, .25); if (extra) say(s.bumps ? 'Thanks... I think. $' + extra + ' tip' : extra > s.fare * .55 ? 'Wow, that was fast! $' + extra + ' tip' : 'Thanks! $' + extra + ' tip'); else say(s.bumps > 3 ? 'Never again!' : 'You took your time'); setDown(p); nextFare(); if (job.target) toast('Next: ' + job.target.name); }
    return; }
  if (!p) return; p.t += dt; const X = car.x - p.x, Y = car.y - p.y, D = Math.hypot(X, Y) || .1; p.h = Math.atan2(Y, X); p.v = 0;
  if (D < 15 && speed < 2.2) { const k = Math.min(D, 4 * dt); p.x += X / D * k; p.y += Y / D * k; p.v = 4; p.gait += dt * 12; job.wait += dt; if (D < EXT.taxi[1] + 1.1 || job.wait > 3.2) { job.wait = 0; job.idle = false; job.seat = { look: p.look }; thump(300, .1, .25); nextFare(); if (!job.target) { job.seat = null; nextFare(); return; } say(job.target.name + (job.n % 2 ? ', and hurry!' : ', please!')); chime(660, 880); } }
  else { job.wait = 0; if (D < 2.4 && speed > 2.2) { p.x -= X / D * (2.4 - D); p.y -= Y / D * (2.4 - D); if (!(p.oops > clock)) { p.oops = clock + 2; shout(p, 'Hey! Watch it!'); } } }
}
function setDown(p) {                                 // the passenger gets out and walks off down the closest path
  const s = Math.sin(car.h), c = Math.cos(car.h), w = EXT.taxi[1] + .8; for (const k of [1, -1]) { const x = car.x + s * w * k, y = car.y - c * w * k, l = pathsAt(x, y); if (wallAt(x, y, car.e) || !l.length) continue; const q = folk.make(x, y, l[0].p, 0, 1); let best = 1e9; for (const o of l) for (let i = 0; i < o.p.length / 2; i++) { const d = Math.hypot(o.p[i * 2] - x, o.p[i * 2 + 1] - y); if (d < best) { best = d; q.line = o.p; q.i = i; } } if (p) q.look = p.look; q.state = 'wave'; q.t = 0; q.from = car; return; }
}
function address() {                                  // somewhere with a name, a short drive away
  const c = buildings.filter(b => b.n && b.n !== job.last && Math.abs(Math.hypot(b.x - car.x, b.y - car.y) - 520) < 270); for (let i = 0; i < 12 && c.length; i++) { const b = c.splice(Math.floor(Math.random() * c.length), 1)[0], n = router.near(b.x, b.y); if (!n || n.d > b.rad + 45) continue; const r = router.route(car.x, car.y, n.x, n.y, car.h); if (r && r.len < 1300) { job.last = b.n; return { x: n.x, y: n.y, name: b.n }; } }
  for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, d = 350 + Math.random() * 350, n = router.near(Math.max(B[0] + 60, Math.min(B[2] - 60, car.x + Math.cos(a) * d)), Math.max(B[1] + 60, Math.min(B[3] - 60, car.y + Math.sin(a) * d))), r = n && router.route(car.x, car.y, n.x, n.y, car.h); if (r && r.len > 120 && r.len < 1600) { return { x: n.x, y: n.y, name: streetNear(n.x, n.y, 30) || 'House call' }; } }
  return null;
}
function jobStep(dt) {
  const J = job.J, q = job.target, speed = Math.hypot(car.vx, car.vy);
  if (J.kind === 'taxi' && (carId !== 'taxi' || job.idle && chase)) { if (job.idle) job = null; else endJob(); return; }
  if (job.over) { if ((job.over -= dt) <= 0) { const r = job.out; endJob(); result = r; showJobs(true); } return; }
  if (job.count > 0) { const a = Math.ceil(job.count); job.count -= dt; const b = Math.ceil(job.count); $('count').hidden = false; $('count').textContent = b > 3 ? '' : b > 0 ? b : 'Go'; if (a !== b) b > 0 ? chime(440) : chime(880); if (b <= 0) job.goT = clock + .7; return; }
  if (job.goT && clock > job.goT) { $('count').hidden = true; job.goT = 0; }
  job.t += dt; if (J.limit && !job.idle) { job.left -= dt; if (job.left <= 5 && Math.ceil(job.left) !== job.beep) { job.beep = Math.ceil(job.left); chime(660); } if (job.left <= 0) { finish(J.endless && job.n > 0); return; } }
  if (!q && job.idle) { job = null; return; }
  if (!q) { if (J.kind !== 'plow') { aim(); if (!job.target && J.endless) finish(job.n > 0); } return; }
  const d = Math.hypot(q.x - car.x, q.y - car.y);
  if (job.snow) plowing(dt, speed);
  else if (J.kind === 'taxi') taxiStep(dt, speed, d);
  else if (J.kind === 'bus') { if (d < 13 && speed < 1.6) { if ((job.wait += dt) > .8) { job.wait = 0; const n = 4 + Math.floor(rnd(q.x, q.y, 3) * 14); award(100, n + ' aboard', car.x, car.y, true); reached(); } } else job.wait = 0; }
  else if (d < (J.kind === 'drop' ? 15 : 16)) {
    if (J.kind === 'drop') { const s = Math.sign((q.x - car.x) * -Math.sin(car.h) + (q.y - car.y) * Math.cos(car.h)) || 1; for (let i = 0; i < 3; i++) bits.push({ x: car.x, y: car.y, z: 1.4, vx: car.vx * .6 - Math.sin(car.h) * s * 9 + i, vy: car.vy * .6 + Math.cos(car.h) * s * 9, vz: 5 + i, c: i ? [.95, .3, .2] : [.95, .85, .65], s: i ? .35 : .8, t: 0 }); award(120, 'Delivered', car.x, car.y, true); } else award(80, 'Checkpoint', car.x, car.y, true);
    reached();
  }
  if (job && !job.over && job.path) track();
}
function track() {                                    // follow progress along the guide line, and find a new way after a wrong turn
  const P = job.path.pts; let bd = 1e9, at = job.pi; for (let i = Math.max(1, job.pi - 2); i < Math.min(P.length, job.pi + 30); i++) { const p = closest(car.x, car.y, [P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]]), d = Math.hypot(p[0] - car.x, p[1] - car.y); if (d < bd - .01) { bd = d; at = i; job.along = P[i - 1][2] + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]); } } job.pi = at; if (bd > 32 && clock - job.routeT > 1) way();
}
function reached() { job.n++; job.i++; chime(660, 990); if (!job.J.endless && job.i >= job.pts.length) finish(true); else { aim(); if (job.target) toast('Next: ' + job.target.name); } }
function plowing(dt, speed) {
  const c = Math.cos(car.h), s = Math.sin(car.h), f = EXT[carId][0] + 1.6; let hit = false;
  for (let i = 0; i < job.snow.length; i++) { const q = job.snow[i]; if (q.gone) continue; const dx = q.x - car.x, dy = q.y - car.y; if (Math.abs(dx) + Math.abs(dy) > 14) continue; const u = dx * c + dy * s, v = -dx * s + dy * c; if (u > -2 && u < f + 1 && Math.abs(v) < 3.3) { q.gone = true; job.n++; hit = true; job.i = Math.max(job.i, i); if (bits.length < 260) for (let k = 0; k < 4; k++) bits.push({ x: q.x, y: q.y, z: .4, vx: car.vx * .5 + s * (3 + Math.random() * 5), vy: car.vy * .5 - c * (3 + Math.random() * 5), vz: 2 + Math.random() * 4, c: [.88, .93, 1], s: .3 + Math.random() * .4, t: 1 + Math.random() * .6 }); } }
  if (hit) { if (job.n % 6 === 0) { puff(car.x + c * f, car.y + s * f, .2, 1.2); thump(700, .12, .1); } if (job.n % 40 === 0) { award(60, 'Street cleared', car.x, car.y, true); } if (job.n >= job.snow.length * .9) { finish(true); return; } }
  if (hit || !job.target || job.target.gone) { const S = job.snow; job.target = S.find((q, i) => !q.gone && i >= job.i) || S.find(q => !q.gone); if (job.target) { job.target.name = 'Snow'; if (job.path || Math.hypot(job.target.x - car.x, job.target.y - car.y) > 45) way(); } }
  if (job.path && Math.hypot(job.target.x - car.x, job.target.y - car.y) < 30) job.path = null; else if (!job.path && clock - job.routeT > 2 && Math.hypot(job.target.x - car.x, job.target.y - car.y) > 45) way();
}
function keep(J, v) {                                 // a new best?
  const old = records[J.id], fresh = old === undefined || (J.endless ? v > old : v < old); if (fresh) { records[J.id] = v; try { localStorage.setItem('michigan-driver-missions', JSON.stringify(records)); } catch (e) { /* private mode */ } } return fresh;
}
function finish(ok) {
  const J = job.J, v = ok ? J.kind === 'taxi' ? job.cash : J.endless ? job.n : Math.round(job.t * 10) / 10 : null, old = records[J.id], m = medal(J, v), fresh = ok && keep(J, v);
  if (ok) { award(m < 0 ? 200 : [1000, 600, 400][m], 'Mission complete', car.x, car.y, true); chime(523, 659, 784, 1047); } else chime(330, 262);
  job.out = { J, v, m, fresh, old, ok }; job.over = ok ? 1.3 : .6; job.path = null;
}
function showJobs(open) {
  jobsOpen = open; $('jobs').hidden = !open; for (const k in keys) keys[k] = false; if (!open) { result = null; document.activeElement.blur(); return; } const R = result, out = [];
  if (R) { const next = R.m === 0 ? null : R.J.endless ? (R.J.kind === 'taxi' ? 'Earn ' : 'Deliver ') + goalOf(R.J, R.m < 0 ? 2 : R.m - 1) + ' for ' : 'Beat ' + mmss(goalOf(R.J, R.m < 0 ? 2 : R.m - 1)) + ' for '; out.push(`<h2>${R.ok ? R.J.name : 'Out of time'}</h2>${R.ok ? `<p class="big ${R.m >= 0 ? 'm' + R.m : ''}">${goalText(R.J, R.v)}${R.m >= 0 ? ' ' + MEDAL[R.m] : ''}</p>` : ''}<p>${R.fresh ? 'New best. ' : R.old !== undefined && R.ok ? 'Your best is ' + goalText(R.J, records[R.J.id]) + '. ' : ''}${next ? next + MEDAL[R.m < 0 ? 2 : R.m - 1].toLowerCase() + '.' : 'Nothing left to win here.'}</p><div class="acts"><button class="main" data-j="${R.J.id}">Again</button><button data-x>Keep driving</button></div>`); }
  else out.push(`<h2>Missions</h2>${job ? `<div class="acts"><button class="main" data-x>Keep going</button><button data-j="${job.J.id}">Restart</button><button data-q>Give up</button></div>` : `<div class="acts"><button data-x>Just drive</button></div>`}`);
  for (const t in TYPES) if (t !== 'plow' || !yr || WHITE()) out.push(`<h3>${TYPES[t]}</h3><div class="list">${JOBS.filter(J => J.kind === t).map(J => { const v = records[J.id], m = medal(J, v); return `<button data-j="${J.id}">${J.name}<small>${J.about}</small><em class="${m >= 0 ? 'm' + m : ''}">${v === undefined ? 'Gold: ' + goalText(J, goalOf(J, 0)) : 'Best ' + goalText(J, v) + (m >= 0 ? ', ' + MEDAL[m].toLowerCase() : '')}</em></button>`; }).join('')}</div>`);
  $('sheet').innerHTML = out.join(''); $('jobs').scrollTop = 0; const b = $('sheet').querySelector('button'); if (b) b.focus();
}
$('sheet').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.s) dozeOff(b.dataset.s); else if (b.dataset.j) startJob(JOBS.find(J => J.id === b.dataset.j)); else { if ('q' in b.dataset) endJob(); showJobs(false); } };
$('jobsBtn').onclick = () => showJobs(true); $('goJobs').onclick = () => { garage(false); audio(); showJobs(true); };
function jobHud() {
  $('job').hidden = !job; if (!job) return; const J = job.J, el = $('jobTime'); el.textContent = job.idle ? 'TAXI' : J.limit ? Math.max(0, job.left).toFixed(1) : mmss(job.t); el.classList.toggle('low', !job.idle && !!J.limit && job.left < 10);
  $('jobLine').textContent = job.snow ? Math.min(100, Math.round(job.n / job.snow.length / .9 * 100)) + '% cleared' : J.kind === 'taxi' ? job.idle ? 'Looking for a fare' : '$' + job.cash + (job.seat ? ', fare $' + job.seat.fare : '') : J.endless ? job.n + ' delivered' : J.name + ', ' + Math.min(job.i, job.pts.length - 1) + ' of ' + (job.pts.length - 1); const m = J.endless ? J.medals.filter(x => (J.kind === 'taxi' ? job.cash : job.n) < x).length - 1 : [0, 1, 2].findIndex(k => job.t <= goalOf(J, k));
  $('jobGoal').textContent = J.endless ? m >= 0 ? MEDAL[m] + ': ' + goalText(J, J.medals[m]).replace(/ pizza.*/, '') : '' : m >= 0 ? MEDAL[m] + ': ' + mmss(goalOf(J, m)) : '';
}
function drawJob(seen, st) {                          // the ring at the next stop, arrows on the road, and deep snow
  const q = job.target, lvl = (x, y) => high.level(x, y);
  if (job.snow) for (const p of job.snow) if (!p.gone && sn < MAXS - 3000 && seen(p.x, p.y, 4, 1)) { const H = .5 + p.q * .35; for (let z = .06; z < H; z += st) { const t = z / H, k = 4.6 * Math.sqrt(1 - t * .8), l = .8 + t * .24; spr(p.x, p.y, z, p.h + p.q * 2, k * 1.1, k, OFF.blob, 0, l * .86, l * .92, l); } }
  if (job.over) return; { const p = job.rider; if (p && !job.seat && job.J.kind === 'taxi' && seen(p.x, p.y, 2, 4)) { raiseTo(p.e); person(p.x, p.y, 0, p.h, p.look.c, !p.v, p.gait, p.v ? .3 : 0, p.look); raiseTo(0); } }
  if (q && !job.snow && seen(q.x, q.y, 20, 8)) { raiseTo(lvl(q.x, q.y)); const R = job.J.kind === 'bus' || job.J.kind === 'taxi' ? 11 : 13; for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283 + clock * .7; for (let z = .1; z < .9; z += st) spr(q.x + Math.cos(a) * R, q.y + Math.sin(a) * R, z, a, .9, .9, OFF.sq, 1, 1, .8, .25); } for (let z = 0; z < 1.6; z += st) { const k = .4 + z * 1.5, who = job.J.kind === 'taxi' && !job.seat && job.rider || q; spr(who.x, who.y, (who === q ? 5 : 4) + Math.sin(clock * 4) * .5 + z, clock * 2, k, k, OFF.sq, 1, 1, .84, .3); } lamp(q.x, q.y, 0, 0, 22, .7, .5, .14); raiseTo(0); }
  if (job.path) { const P = job.path.pts, from = (job.along || 0) + 14; let k = Math.ceil(from / 15) * 15; for (let i = job.pi; i < P.length && k < from + 190; i++) while (k <= P[i][2]) { const a = P[i - 1], b = P[i], t = (k - a[2]) / (b[2] - a[2] || 1), x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, h = Math.atan2(b[1] - a[1], b[0] - a[0]), f = Math.floor(clock * 6 - k / 15) % 4 === 0 ? 1 : .72; if (t >= 0 && seen(x, y, 3, 0)) for (const s of [-1, 1]) spr(x - Math.sin(h) * s * .62 - Math.cos(h) * .55, y + Math.cos(h) * s * .62 - Math.sin(h) * .55, .12, h - s * .8, 2, .5, OFF.sq, 1, f, f * .82, f * .28); k += 15; } }
}
function pointer(q) {                                 // name and distance, held at the edge of the screen when the stop is out of view
  const d = Math.hypot(q.x - car.x, q.y - car.y); if (job.snow && d < 40) return; let [x, y] = toScreen(q.x, q.y, 8); const phone = W < 700, l = phone ? 70 : 130, t0 = phone ? 210 : 120, b0 = phone ? 250 : 130, out = x < l || x > W - l || y < t0 || y > H - b0, cx = W / 2, cy = H / 2;
  if (out) { const dx = x - cx, dy = y - cy, k = Math.min((cx - l) / Math.abs(dx || 1), (dy < 0 ? cy - t0 : cy - b0) / Math.abs(dy || 1)); x = cx + dx * k; y = cy + dy * k; lctx.save(); lctx.translate(x, y); lctx.rotate(Math.atan2(dy, dx)); lctx.fillStyle = '#12142a'; lctx.beginPath(); lctx.moveTo(25, 0); lctx.lineTo(-13, -19); lctx.lineTo(-13, 19); lctx.fill(); lctx.fillStyle = '#ffd84a'; lctx.beginPath(); lctx.moveTo(19, 0); lctx.lineTo(-9, -13); lctx.lineTo(-9, 13); lctx.fill(); lctx.restore(); y += 32; }
  const m = job.path ? Math.max(0, job.path.len - (job.along || 0)) : d, text = ((job.J.kind === 'bus' || job.J.kind === 'taxi') && d < 30 ? 'Stop here: ' : job.J.kind === 'taxi' && !job.seat ? 'Pick up: ' : '') + q.name + ' ' + (m > 300 ? (m / 1609).toFixed(1) + ' mi' : Math.round(m * 3.28 / 10) * 10 + ' ft'); lctx.font = (phone ? 13 : 17) + 'px Silkscreen, monospace'; x = Math.max(90, Math.min(W - 90, x)); lctx.fillStyle = '#12142a'; for (const [a, b] of [[-2, 0], [2, 0], [0, -2], [0, 2], [2, 2]]) lctx.fillText(text, Math.round(x) + a, Math.round(y) + b); lctx.fillStyle = '#ffd84a'; lctx.fillText(text, Math.round(x), Math.round(y));
}

/* ---------- minimap ---------- */
const B = M.bounds, MS = .25, mini = document.createElement('canvas');
{
  mini.width = (B[2] - B[0]) * MS; mini.height = (B[3] - B[1]) * MS; const c = mini.getContext('2d'); c.fillStyle = '#4a5578'; c.fillRect(0, 0, mini.width, mini.height); c.setTransform(MS, 0, 0, -MS, -B[0] * MS, B[3] * MS);
  const tr = r => { c.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) c.lineTo(r[i], r[i + 1]); };
  c.fillStyle = '#22406c'; for (const a of M.water) { c.beginPath(); a.forEach(tr); c.fill('evenodd'); }
  for (const [named, f] of M.big) { c.fillStyle = named ? '#d08a4e' : '#2b3050'; c.beginPath(); tr(f); c.fill(); }
  c.fillStyle = '#3e8a4c'; c.beginPath(); tr(M.field.ring); c.fill();
  for (const r of Ground.roads) if (r.rank) { c.beginPath(); tr(r.p); c.lineWidth = r.w + 3; c.strokeStyle = '#c4cbe0'; c.stroke(); }
}
function drawMini() {
  const cv = $('map'), c = cv.getContext('2d'), n = cv.width; c.imageSmoothingEnabled = false; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#4a5578'; c.fillRect(0, 0, n, n);
  c.translate(n / 2, n / 2); c.rotate(cam.a); c.drawImage(mini, Math.round(-(car.x - B[0]) * MS), Math.round(-(B[3] - car.y) * MS));
  const dot = (o, col, r) => { const x = (o.x - car.x) * MS, y = -(o.y - car.y) * MS; c.fillStyle = col; c.fillRect(Math.round(x) - r, Math.round(y) - r, r * 2, r * 2); }; for (const t of traffic) dot(t, '#141628', 1.5); for (const S of works) { c.strokeStyle = '#ff8a3c'; c.lineWidth = 4; c.beginPath(); for (const p of S.e.pts) c.lineTo((p[0] - car.x) * MS, -(p[1] - car.y) * MS); c.stroke(); } for (const c of cops) { dot(c, '#ffffff', 4); dot(c, Math.floor(clock * 4 + c.n) % 2 ? '#ff3a44' : '#3a6aff', 3); } if (show) { c.strokeStyle = '#ffa04a'; c.lineWidth = 4; c.setLineDash([7, 5]); c.beginPath(); for (const p of lane.P) if (p[2] < lane.finish) c.lineTo((p[0] - car.x) * MS, -(p[1] - car.y) * MS); c.stroke(); c.setLineDash([]); } for (const o of garaged) dot(o, '#ffd070', 2.5); if (job) { const X = x => (x - car.x) * MS, Y = y => -(y - car.y) * MS; if (job.path) { c.strokeStyle = '#ffd84a'; c.lineWidth = 2.5; c.beginPath(); job.path.pts.forEach((p, i) => { if (i < job.pi - 1 || i > job.pi + 120) return; c.lineTo(X(p[0]), Y(p[1])); }); c.stroke(); } if (job.snow) for (const q of job.snow) if (!q.gone && Math.abs(q.x - car.x) + Math.abs(q.y - car.y) < 400) dot(q, '#ffffff', 1); if (job.target) { const q = job.target, d = Math.hypot(q.x - car.x, q.y - car.y), k = Math.min(1, 168 / d); dot({ x: car.x + (q.x - car.x) * k, y: car.y + (q.y - car.y) * k }, '#141628', 4.5); dot({ x: car.x + (q.x - car.x) * k, y: car.y + (q.y - car.y) * k }, '#ffd84a', 3.5); } } if (ev && ev.E.at && !job) { const q = { x: ev.E.at[0], y: ev.E.at[1] }, k = Math.min(1, 172 / Math.hypot(q.x - car.x, q.y - car.y)), p = { x: car.x + (q.x - car.x) * k, y: car.y + (q.y - car.y) * k }; dot(p, '#141628', 5); dot(p, Math.floor(clock * 2) % 2 ? '#7fe8a0' : '#d8ffe4', 4); } if (mine) { dot(mine, '#141628', 4); dot(mine, '#ff6a7a', 3); }
  c.setTransform(1, 0, 0, 1, n / 2, n / 2); c.rotate(cam.a - car.h + Math.PI / 2); c.fillStyle = '#ffd070'; c.strokeStyle = '#141628'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -6); c.lineTo(4, 5); c.lineTo(-4, 5); c.closePath(); c.stroke(); c.fill();
}

let bigMap = false;
function atlas(on) { bigMap = on === undefined ? !bigMap : on; $('atlas').hidden = !bigMap; for (const k in keys) keys[k] = false; if (bigMap) drawAtlas(); }
function drawAtlas() {                                // the whole map, north up
  const cv = $('atlas'), d = Math.min(2, devicePixelRatio || 1), w = innerWidth * d, h = innerHeight * d, c = cv.getContext('2d'); cv.width = w; cv.height = h;
  const bw = B[2] - B[0], bh = B[3] - B[1], pad = 26 * d, tall = h > w; let k = Math.min((w - pad * 2) / (tall ? bh : bw), (h - pad * 3.4) / (tall ? bw : bh));      // turned on its side on a phone
  c.fillStyle = '#12142af2'; c.fillRect(0, 0, w, h); c.imageSmoothingEnabled = true; c.save(); c.translate(w / 2, h / 2 + pad * .5); if (tall) c.rotate(Math.PI / 2); c.drawImage(mini, -bw * k / 2, -bh * k / 2, bw * k, bh * k); c.restore();
  const put = (x, y) => { const a = (x - (B[0] + B[2]) / 2) * k, b = -(y - (B[1] + B[3]) / 2) * k; return tall ? [w / 2 - b, h / 2 + pad * .5 + a] : [w / 2 + a, h / 2 + pad * .5 + b]; };
  const txt = (t, x, y, px, col) => { c.font = Math.round(px * d) + 'px Silkscreen, monospace'; c.fillStyle = '#12142a'; for (const [p, q] of [[-2, 0], [2, 0], [0, -2], [0, 2], [2, 2]]) c.fillText(t, x + p * d, y + q * d); c.fillStyle = col; c.fillText(t, x, y); };
  if (job && job.path) { c.strokeStyle = '#ffd84a'; c.lineWidth = 3 * d; c.beginPath(); for (let i = Math.max(0, job.pi - 1); i < job.path.pts.length; i++) c.lineTo(...put(job.path.pts[i][0], job.path.pts[i][1])); c.stroke(); }
  c.textAlign = 'center'; c.textBaseline = 'middle'; const used = [];
  for (const s of START) { if (s.home) continue; const [x, y] = put(s.b.x, s.b.y); c.fillStyle = '#12142a'; c.fillRect(x - 5 * d, y - 5 * d, 10 * d, 10 * d); c.fillStyle = '#ffd070'; c.fillRect(x - 3 * d, y - 3 * d, 6 * d, 6 * d); c.font = 13 * d + 'px Silkscreen, monospace'; const W = c.measureText(s.label).width; for (const o of [-14, 15, -28, 29, -42, 43]) { const Y = y + o * d, X = Math.max(W / 2 + 4, Math.min(w - W / 2 - 4, x)); if (used.some(u => Math.abs(u[0] - X) < (u[2] + W) / 2 + 4 && Math.abs(u[1] - Y) < 14 * d)) continue; used.push([X, Y, W]); txt(s.label, X, Y, 13, '#ffe2a0'); break; } }
  for (const S of works) { c.strokeStyle = '#ff8a3c'; c.lineWidth = 4 * d; c.beginPath(); for (const p of S.e.pts) c.lineTo(...put(p[0], p[1])); c.stroke(); const [x, y] = put(S.x, S.y); ['#12142a', '#ff7a2c', '#ffffff', '#ff7a2c'].forEach((q, i) => { c.fillStyle = q; i ? c.fillRect(x - 3 * d, y + (i * 3 - 7.5) * d, 6 * d, 3 * d) : c.fillRect(x - 5 * d, y - 6.5 * d, 10 * d, 13 * d); }); }
  if (show) { c.strokeStyle = '#ffa04a'; c.lineWidth = 3 * d; c.beginPath(); for (const p of lane.P) if (p[2] < lane.finish) c.lineTo(...put(p[0], p[1])); c.stroke(); }
  if (ev && ev.E.at && !job) { const [x, y] = put(...ev.E.at); c.fillStyle = '#12142a'; c.fillRect(x - 9 * d, y - 9 * d, 18 * d, 18 * d); c.fillStyle = '#7fe8a0'; c.fillRect(x - 6 * d, y - 6 * d, 12 * d, 12 * d); txt(ev.E.name, x, y + 20 * d, 15, '#7fe8a0'); }
  if (yr) { for (const o of garaged) if (o.own) { const [x, y] = put(o.x, o.y); c.fillStyle = '#12142a'; c.fillRect(x - 6 * d, y - 6 * d, 12 * d, 12 * d); c.fillStyle = '#ff6a7a'; c.fillRect(x - 4 * d, y - 4 * d, 8 * d, 8 * d); } } { const [x, y] = put(HOME.x, HOME.y); c.fillStyle = '#12142a'; c.fillRect(x - 6 * d, y - 6 * d, 12 * d, 12 * d); c.fillStyle = '#ff6a7a'; c.fillRect(x - 4 * d, y - 4 * d, 8 * d, 8 * d); txt('Home', x + 26 * d, y + 3 * d, 13, '#ff9aa6'); }
  if (!job) for (const id in ONEOFF) if (driven.has(id) && (!ONEOFF[id].when || isOut(id))) { const [x, y] = put(...ONEOFF[id].at); c.fillStyle = '#12142a'; c.fillRect(x - 5 * d, y - 5 * d, 10 * d, 10 * d); c.fillStyle = '#ff9ed0'; c.fillRect(x - 3 * d, y - 3 * d, 6 * d, 6 * d); }
  if (mine && !yr) { const [x, y] = put(mine.x, mine.y); c.fillStyle = '#ff6a7a'; c.fillRect(x - 5 * d, y - 5 * d, 10 * d, 10 * d); }
  const [x, y] = put(car.x, car.y); c.save(); c.translate(x, y); c.rotate((tall ? Math.PI : Math.PI / 2) - car.h); c.fillStyle = '#ff5a4a'; c.strokeStyle = '#fff'; c.lineWidth = 2 * d; c.beginPath(); c.moveTo(0, -13 * d); c.lineTo(9 * d, 10 * d); c.lineTo(-9 * d, 10 * d); c.closePath(); c.fill(); c.stroke(); c.restore();
  txt(W < 700 ? 'Tap to close' : 'Tab: close map', w / 2, pad * .9, 16, '#ffffff');
}
$('map').onclick = () => atlas(true); $('atlas').onclick = () => atlas(false);

/* ---------- draw ---------- */
const PULL = .72;                                    // how far the view widens at speed
let W = 0, H = 0, dpr = 1, PE = 2, PX = 2, FW = 0, FH = 0, scene = null, lit = null, shade = null;
function target(w, h, depth, linear) {
  const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); let r = null;
  if (depth) { r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r); }
  return { t, f, r, w, h };
}
function resize() {
  dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth || 1; H = innerHeight || 1; view.width = Math.round(W * dpr); view.height = Math.round(H * dpr); PX = Math.max(1, Math.round(view.height / 420));
  FW = 2 * Math.ceil(view.width / PX / PULL / 2) + 12; FH = 2 * Math.ceil(view.height / PX / PULL / 2) + 12; labels.width = W * dpr; labels.height = H * dpr;
  for (const o of [scene, lit, shade]) if (o) { gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); if (o.r) gl.deleteRenderbuffer(o.r); }
  scene = target(FW, FH, true, false); lit = target(FW >> 1, FH >> 1, false, true); shade = target(FW, FH, false, false); gl.bindFramebuffer(gl.FRAMEBUFFER, shade.f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, scene.r); snapView = true;
}
addEventListener('resize', resize); resize();
const lctx = labels.getContext('2d'); let cr = 1, sr = 0, ppm = 8, fx = 0, fy = 0;
function toScreen(x, y, z) { const dx = x - cam.cx, dy = y - cam.cy; return [((dx * cr + dy * sr) * ppm + FW / 2 - fx) * PE / dpr, H - (((-dx * sr + dy * cr) * GY + z * KZ) * ppm + FH / 2 - fy) * PE / dpr]; }
function setCam(p) { gl.useProgram(p.p); gl.uniform2f(p.u.uC, cam.cx, cam.cy); gl.uniform2f(p.u.uR, cr, sr); gl.uniform2f(p.u.uS, 2 * ppm / FW, 2 * ppm / FH); }
let lift = 0, liftK = 0; const raiseTo = e => { lift = e || 0; liftK = enc(lift); };      // everything drawn next stands this high
let sn = 0; const spr = (x, y, z, a, w, h, l, code, r, g, b, f) => { if (sn < MAXS) { const o = sn++ * 12; sprBuf[o] = x; sprBuf[o + 1] = y; sprBuf[o + 2] = z + lift; sprBuf[o + 3] = a; sprBuf[o + 4] = w; sprBuf[o + 5] = h; sprBuf[o + 6] = l; sprBuf[o + 7] = code; sprBuf[o + 8] = r; sprBuf[o + 9] = g; sprBuf[o + 10] = b; sprBuf[o + 11] = (f === undefined ? 1 : f) + liftK; } };
let ln = 0; const beam = (x, y, a, cone, r, R, G, Bl) => { const k = .22 + .78 * air.night + air.fog * .2; lamp(x, y, a, cone, r, R * k, G * k, Bl * k); }; const lamp = (x, y, a, cone, r, R, G, Bl) => { if (ln < MAXL) { const u = lift * KZ / GY; litBuf.set([x - sr * u, y + cr * u, a, cone, r, R, G, Bl], ln++ * 8); } };
function drawThings(seen, px1, st) {
  const reach = Math.hypot(FW, FH / GY) / 2 / ppm + 8, I0 = Math.floor((cam.cx - reach) / CELL), I1 = Math.floor((cam.cx + reach) / CELL), J0 = Math.floor((cam.cy - reach) / CELL), J1 = Math.floor((cam.cy + reach) / CELL), far = ppm < 6;
  const NL = air.night; const col = (o, z0, z1, w, h, l, r, g, b, code) => { for (let z = z0; z < z1; z += st) spr(o.x, o.y, z, o.h, w, h, l, code || 0, r, g, b); };
  const W8 = WHITE(), topCol = { winter: [.84, .9, 1], spring: [.62, .76, .42], summer: [.40, .58, .32], fall: [.72, .46, .26] }[sky.season], cap = W8 ? [.85, .9, 1] : [.34, .50, .46];
  const at2 = (o, u, v) => ({ x: o.x + Math.cos(o.h) * u - Math.sin(o.h) * v, y: o.y + Math.sin(o.h) * u + Math.cos(o.h) * v, h: o.h });
  const one = o => {
    if (!o.ok || sn > MAXS - 1200 || !seen(o.x, o.y, o.t === 'lamp' ? 16 : 3, 6)) return; const q = o.q; raiseTo(o.e);
    switch (o.t) {
      case 'lamp': { if (xmasAt >= 0 && !o.small && rnd(o.x, o.y, 79) * 5 < xmasAt + 1) ring(o.x + sr * .2, o.y - cr * .2, 3.7, .5, cam.a); const t = o.small ? 3 : 5, on = NL > .15 + q * .5; col(o, 0, t, .28, .28, OFF.sq, .20, .21, .32, .5); col(o, t, t + .6, o.small ? .65 : .85, o.small ? .65 : .85, OFF.dot, ...(on ? [1, .86, .55, 1] : [.62, .64, .68, .5])); spr(o.x, o.y, t + .65, 0, .75, .75, OFF.dot, .5, .72, .78, .92); if (on) o.small ? lamp(o.x, o.y, 0, 0, 9, .62 * NL, .46 * NL, .27 * NL) : lamp(o.x, o.y, 0, 0, 15, .95 * NL, .70 * NL, .40 * NL); break; }
      case 'closed': closedSign(o, st); break; case 'arrow': case 'work': board(o, st); break; case 'jack': case 'grave': case 'ghost': case 'bones': case 'spider': case 'straw': ghoul(o, st); break; case 'deer': case 'cane': case 'fir': case 'gift': jolly9(o, st); break;
      case 'drum': { const f = NL > .3 && Math.floor(clock * 1.5 + q * 9) % 2; for (let z = 0; z < 1.05; z += st) { const k = Math.floor(z / .21) % 2; spr(o.x, o.y, z, 0, z < .1 ? .8 : .62 - z * .1, z < .1 ? .8 : .62 - z * .1, OFF.dot, 0, z < .1 ? .16 : 1, z < .1 ? .16 : k ? .96 : .47, z < .1 ? .2 : k ? .94 : .15); } if (f) { spr(o.x, o.y, 1.15, 0, .22, .22, OFF.dot, 1, 1, .75, .25); lamp(o.x, o.y, 0, 0, 4, .4 * NL, .24 * NL, .05); } break; }
      case 'barricade': { const c = Math.cos(o.h), s = Math.sin(o.h); for (const d of [-.9, .9]) for (let z = 0; z < 1.15; z += st) spr(o.x + c * d, o.y + s * d, z, o.h, .12, .5 - z * .3, OFF.sq, 0, .62, .65, .72); for (const z0 of [.5, .92]) for (let z = z0; z < z0 + .26; z += st) for (let i = 0; i < 8; i++) { const e = i >> 1 & 1; spr(o.x + c * (i - 3.5) * .28, o.y + s * (i - 3.5) * .28, z, o.h, .29, .1, OFF.sq, 0, 1, e ? .96 : .48, e ? .94 : .16); } const f = Math.floor(clock * 2 + q * 7) % 2; spr(o.x + c * .9, o.y + s * .9, 1.28, 0, .24, .24, OFF.dot, f ? 1 : 0, 1, f ? .8 : .5, .2); if (f && NL > .2) lamp(o.x, o.y, 0, 0, 5, .5 * NL, .3 * NL, .05); break; }
      case 'cone': col(o, 0, .1, .6, .6, OFF.sq, .75, .35, .15); for (let z = .1; z < .85; z += st) { const w = .46 * (1 - z) + .08, s = z > .35 && z < .55; spr(o.x, o.y, z, 0, w, w, OFF.dot, 0, 1, s ? .96 : .50, s ? .92 : .18); } break;
      case 'trash': col(o, 0, 1, .75, .75, OFF.dot, .25, .42, .38); col(o, 1, 1.15, .85, .85, OFF.dot, ...cap); break;
      case 'bush': { const w = 1.3 + q * .6, H = .75 + q * .5; for (let z = 0; z < H; z += st) { const t = z / H, k = w * (1 - t * t * .6); t > .66 ? spr(o.x, o.y, z, q * 6, k, k, OFF.blob, 0, ...topCol) : spr(o.x, o.y, z, q * 6, k, k, OFF.blob, 0, .19 + t * .12, .36 + t * .15, .35 + t * .1); } break; }
      case 'bank': { const w = 2.3 + q * 1.1, H = .55 + q * .5; for (let z = 0; z < H; z += st) { const t = z / H, k = w * Math.sqrt(1 - t * .85), l = .72 + t * .28; spr(o.x, o.y, z, o.h, k * 1.35, k * .8, OFF.blob, 0, l * .82, l * .89, l); } break; }
      case 'snowman': for (const [z0, r] of [[0, .62], [.85, .46], [1.5, .32]]) for (let z = 0; z < r * 1.7; z += st) { const k = 2 * r * Math.sqrt(Math.max(.1, 1 - ((z - r * .8) / r) ** 2)); spr(o.x, o.y, z0 + z, 0, k, k, OFF.dot, 0, .93, .96, 1); } col(o, 1.45, 1.6, .85, .85, OFF.dot, .15, .55, .42); col(o, 2.02, 2.1, .85, .85, OFF.dot, .12, .13, .2); col(o, 2.1, 2.5, .5, .5, OFF.dot, .12, .13, .2); spr(o.x + sr * .32, o.y - cr * .32, 1.78, 0, .2, .3, OFF.sq, 0, 1, .55, .2); break;
      case 'bench': col(o, .1, .45, 1.6, .3, OFF.sq, .2, .2, .28); col(o, .45, .6, 1.9, .65, OFF.sq, .62, .42, .30); if (W8) spr(o.x, o.y, .62, o.h, 1.7, .4, OFF.sq, 0, .85, .9, 1); break;
      case 'sign': col(o, 0, 1.7, .16, .16, OFF.sq, .5, .53, .62); for (let z = 1.7; z < 2.5; z += st) { const k = .85 * Math.sqrt(Math.max(.2, 1 - ((z - 2.1) / .46) ** 2)); spr(o.x, o.y, z, cam.a, k, .14, OFF.sq, 0, q < .5 ? .85 : .95, q < .5 ? .22 : .72, .2); } break;
      case 'hydrant': col(o, 0, .7, .45, .45, OFF.dot, .92, .62, .16); col(o, .5, .72, .8, .4, OFF.sq, .95, .68, .18); col(o, .7, .95, .5, .5, OFF.dot, .92, .62, .16); if (W8) spr(o.x, o.y, 1, 0, .5, .5, OFF.dot, 0, .9, .94, 1); break;
      case 'leaves': { const w = 2 + q, H = .45 + q * .4; for (let z = 0; z < H; z += st) { const t = z / H, k = w * Math.sqrt(1 - t * .85), m = .8 + t * .3; spr(o.x, o.y, z, q * 9 + z * 3, k * 1.2, k * .9, OFF.blob, 0, (q < .5 ? .80 : .72) * m, (q < .5 ? .42 : .52) * m, .2 * m); } break; }
      case 'pumpkin': for (let z = 0; z < .95; z += st) { const k = 1.25 * Math.sqrt(Math.max(.15, 1 - ((z - .45) / .55) ** 2)); spr(o.x, o.y, z, q * 6, k, k, OFF.dot, 0, .95, .50, .14); } col(o, .95, 1.25, .2, .2, OFF.sq, .3, .45, .22); for (const s of [-1, 1]) spr(o.x + cr * .25 * s + sr * .5, o.y + sr * .25 * s - cr * .5, .6, cam.a, .22, .3, OFF.sq, 1, 1, .85, .3); spr(o.x + sr * .55, o.y - cr * .55, .32, cam.a, .6, .25, OFF.sq, 1, 1, .8, .28); lamp(o.x, o.y, 0, 0, 5, .6 * air.night, .34 * air.night, .08 * air.night); break;
      case 'tent': { const g = q < .5, c0 = g ? [.16, .5, .33] : [.95, .97, 1], c1 = g ? [.95, .97, 1] : [.16, .5, .33], c = Math.cos(o.h), s = Math.sin(o.h); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = o.x + (c * a - s * b) * 1.35, y = o.y + (s * a + c * b) * 1.35; for (let z = 0; z < 2; z += st) spr(x, y, z, o.h, .16, .16, OFF.sq, 0, .7, .73, .8); } col(o, 0, .75, 1.7, .7, OFF.sq, .62, .45, .32); col(o, .75, .85, 1.9, .8, OFF.sq, ...c0); for (let z = 2; z < 3; z += st) { const k = 3.2 * (1 - (z - 2) * .8), e = z < 2.25 ? c1 : c0; spr(o.x, o.y, z, o.h, k, k, OFF.sq, 0, ...e); } if (NL > .2) lamp(o.x, o.y, 0, 0, 7, .6 * NL, .46 * NL, .25 * NL); break; }
      case 'flamingo': col(o, 0, .6, .1, .1, OFF.sq, .35, .35, .4); for (let z = .6; z < 1.05; z += st) spr(o.x, o.y, z, o.q * 6, .95, .5, OFF.dot, 0, .98, .50, .68); { const a = o.q * 6, x = o.x + Math.cos(a) * .45, y = o.y + Math.sin(a) * .45; for (let z = .9; z < 1.6; z += st) spr(x, y, z, a, .2, .2, OFF.dot, 0, .98, .50, .68); spr(x + Math.cos(a) * .15, y + Math.sin(a) * .15, 1.62, a, .42, .26, OFF.dot, 0, .98, .55, .70); } break;
      case 'mailbox': col(o, 0, .95, .14, .14, OFF.sq, .48, .36, .26); col(o, .95, 1.3, .75, .42, OFF.sq, ...(q < .4 ? [.25, .28, .38] : q < .7 ? [.9, .92, .97] : [.36, .5, .72])); col(at2(o, .1, .26), 1.1, 1.55, .12, .1, OFF.sq, .9, .25, .25); if (W8) col(o, 1.3, 1.38, .8, .46, OFF.sq, ...cap); break;
      case 'postbox': col(o, 0, 1.15, .75, .7, OFF.sq, .18, .34, .68); col(o, .55, .72, .78, .73, OFF.sq, .92, .95, 1); col(o, 1.15, 1.35, .6, .68, OFF.sq, .22, .40, .78); break;
      case 'picnic': { const c = [[.9, .28, .3], [.2, .55, .5], [.95, .7, .25], [.3, .45, .8]][Math.floor(q * 4)]; for (const s of [-1, 1]) col(at2(o, 0, s * .85), .3, .42, 1.8, .32, OFF.sq, .55, .38, .27); col(o, 0, .68, .25, .25, OFF.sq, .4, .3, .24); col(o, .68, .8, 1.9, .9, OFF.sq, .68, .48, .33); col(o, .8, 1.9, .1, .1, OFF.sq, .8, .82, .88); for (let z = 1.9; z < 2.4; z += st) { const k = 2.5 * (1 - (z - 1.9) * 1.6); spr(o.x, o.y, z, o.h + (Math.floor(z * 8) % 2) * .4, k, k, OFF.dot, 0, ...(Math.floor((z - 1.9) * 9) % 2 ? [.96, .97, 1] : c)); } break; }
      case 'cart': col(o, 0, .3, .6, .4, OFF.sq, .2, .21, .28); col(o, .35, .95, .95, .58, OFF.sq, .62, .67, .78); col(o, .8, 1, .75, .4, OFF.sq, .34, .38, .5); col(at2(o, -.55, 0), .9, 1.05, .12, .6, OFF.sq, .88, .25, .28); break;
      case 'crate': { const H = .8 + q * .5; for (let z = 0; z < H; z += st) { const e = z < .14 || z > H - .16; spr(o.x, o.y, z, o.h + q, 1.1, 1.1, OFF.sq, 0, e ? .52 : .72, e ? .36 : .52, e ? .22 : .31); } break; }
      case 'barrel': { const c = q < .5 ? [.24, .46, .74] : [.86, .48, .2]; for (let z = 0; z < 1.1; z += st) { const e = Math.abs(z - .38) < .06 || Math.abs(z - .74) < .06; spr(o.x, o.y, z, 0, .78, .78, OFF.dot, 0, ...c.map(v => v * (e ? .6 : 1))); } col(o, 1.1, 1.16, .66, .66, OFF.dot, ...c.map(v => v * .8)); break; }
      case 'tires': for (let z = 0; z < 1; z += st) { const k = z % .25 < .06 ? .8 : .95; spr(o.x, o.y, z, 0, k, k, OFF.dot, 0, .15, .155, .19); } col(o, 1, 1.05, .9, .9, OFF.dot, .21, .22, .27); col(o, 1.05, 1.08, .42, .42, OFF.dot, .07, .07, .1); break;
      case 'hay': for (let z = 0; z < 1.35; z += st) { const k = 1.9 * Math.sqrt(Math.max(.1, 1 - ((z - .67) / .72) ** 2)); spr(o.x, o.y, z, o.h, k, 1.3, OFF.sq, 0, .84 + (z * 7 % 1) * .08, .68, .28); } if (W8) col(o, 1.32, 1.4, .9, 1.2, OFF.sq, ...cap); break;
      case 'fence': for (const d of [-.8, -.4, 0, .4, .8]) { const p = at2(o, d, 0); col(p, 0, .9, .22, .1, OFF.sq, .88, .90, .96); col(p, .9, 1, .12, .1, OFF.sq, .95, .96, 1); } col(o, .3, .4, 1.9, .08, OFF.sq, .78, .80, .88); col(o, .65, .75, 1.9, .08, OFF.sq, .78, .80, .88); break;
      case 'dumpster': col(o, .1, 1.15, 2.1, 1.3, OFF.sq, .18, q < .5 ? .42 : .34, q < .5 ? .32 : .56); col(o, 1.15, 1.3, 2.2, 1.4, OFF.sq, .16, .17, .22); if (W8) col(o, 1.3, 1.4, 2, 1.2, OFF.sq, ...cap); break;
      case 'potty': col(o, 0, 2, 1.15, 1.15, OFF.sq, .22, .52, .80); { const p = { x: o.x + sr * .6, y: o.y - cr * .6, h: cam.a }; col(p, .1, 1.8, .7, .08, OFF.sq, .78, .88, .97); col(p, 1.25, 1.45, .2, .12, OFF.sq, .9, .25, .25); } col(o, 2, 2.15, 1.25, 1.25, OFF.sq, .93, .95, 1); break;
      case 'meter': col(o, 0, 1, .12, .12, OFF.sq, .46, .49, .58); col(o, 1, 1.4, .3, .22, OFF.sq, .62, .66, .76); col(o, 1.4, 1.5, .2, .18, OFF.sq, .9, .75, .3); break;
      case 'news': { const c = q < .33 ? [.85, .25, .25] : q < .66 ? [.25, .45, .8] : [.95, .75, .25]; col(o, 0, .35, .15, .15, OFF.sq, .25, .26, .32); col(o, .35, 1.1, .6, .5, OFF.sq, ...c); col({ x: o.x + sr * .27, y: o.y - cr * .27, h: cam.a }, .6, .95, .42, .08, OFF.sq, .95, .96, 1); break; }
      case 'totem': col(o, 0, 3.4, .35, .35, OFF.sq, .48, .51, .62); col(o, 0, .3, 1, 1, OFF.sq, .5, .48, .5); sign(o.x, o.y, 3.3, o.id, true); if (NL > .1) lamp(o.x + sr * 1.5, o.y - cr * 1.5, 0, 0, 10, .6 * NL, .5 * NL, .36 * NL); break;
      case 'pump': col(o, 0, .18, 2.2, 1.2, OFF.sq, .62, .64, .70); col(o, .18, 1.5, .8, .55, OFF.sq, .88, .24, .26); col(o, .95, 1.3, .84, .6, OFF.sq, NL > .2 ? .75 : .5, NL > .2 ? .95 : .6, .9, NL > .2 ? 1 : 0); col(o, 1.5, 1.75, .95, .62, OFF.sq, .95, .96, 1); col(at2(o, .5, 0), .4, 1.1, .12, .2, OFF.sq, .12, .12, .16); break;
      case 'ramp': { const c = Math.cos(o.h), s = Math.sin(o.h); for (let z = .05; z < 1.3; z += st) { const u0 = -2.6 + z / 1.3 * 5.2, L = 2.6 - u0, m = (u0 + 2.6) / 2, e = Math.floor(z / .22) % 2; spr(o.x + c * m, o.y + s * m, z, o.h, L, 3.2, OFF.sq, 0, e ? .95 : .78, e ? .78 : .56, e ? .25 : .34); } for (const v of [-1.5, 1.5]) col(at2(o, 2.5, v), 0, 1.45, .18, .18, OFF.sq, .9, .3, .25); break; }
      case 'goose': { const c = Math.cos(o.h), s = Math.sin(o.h), n = Math.sin(clock * .9 + q * 9) > .5 ? .18 : .75; for (let z = .15; z < .5; z += st) spr(o.x, o.y, z, o.h, .75, .42, OFF.dot, 0, .52, .44, .38); spr(o.x - c * .3, o.y - s * .3, .4, o.h, .25, .3, OFF.sq, 0, .95, .95, .95); for (let z = Math.min(.4, n); z < Math.max(.5, n); z += st) spr(o.x + c * .38, o.y + s * .38, z, o.h, .14, .14, OFF.sq, 0, .1, .1, .13); spr(o.x + c * .46, o.y + s * .46, n, o.h, .32, .17, OFF.sq, 0, .1, .1, .13); spr(o.x + c * .4, o.y + s * .4, n - .04, o.h, .14, .2, OFF.sq, 0, .95, .95, .95); break; }
      case 'gnome': col(o, 0, .55, .6, .6, OFF.dot, .28, .46, .76); col(o, .55, .8, .5, .5, OFF.dot, .95, .92, .88); for (let z = .8; z < 1.45; z += st) { const k = .56 * (1.5 - z) / .7; spr(o.x, o.y, z, 0, k, k, OFF.dot, 0, .86, .26, .28); } break;
      case 'car': { const live = o.back && !(o.hot > clock + 9), blink = !CARS[o.kind].two && (o.extra && o !== mine && o.back || o.hot > 0 && clock - o.hot < 6) && Math.floor(clock * 3) % 2; stack(o.kind, o.x, o.y, o.h, o.tint, live ? .01 : 0, far, !!o.extra, CARS[o.kind].two && !CARS[o.kind].sled ? o.back || o.hot > 0 ? .95 : .14 : 0); const Z = CARS[o.kind].height * CARZ * (o.kind === 'pickup' ? .99 : 1); if (W8 && !CARS[o.kind].two && !['tractor', 'monster', 'icecream', 'convertible', 'plow'].includes(o.kind) && !o.extra && !(o.hot > 0)) spr(o.x, o.y, Z + .05, o.h, 1.9, 1.3, OFF.blob, 0, .82, .88, 1); if (blink) lamp(o.x, o.y, 0, 0, 7, .9, .5, .1); if (o.kind === 'float') topper(o.x, o.y, o.h, o.tint); if (o.march) { if (CARS[o.kind].two) rider(o.kind, o.x, o.y, o.h, 0, 0, [.95, .97, 1], 1, 3); beacon(o.kind, o.x, o.y, o.h, 1, true); if (o.march.u.wave) person(o.x - Math.cos(o.h) * .9, o.y - Math.sin(o.h) * .9, .5, o.h + Math.sin(clock * .8), GOLD, true, 0, 0); } if (ONEOFF[o.kind] && !o.march && !driven.has(o.kind)) { const g = .3 + .14 * Math.sin(clock * 2.4); lamp(o.x, o.y, 0, 0, 10, g, g * .78, g * .3); } break; }
    }
  };
  for (let i = I0; i <= I1; i++) for (let j = J0; j <= J1; j++) { const a = things.get(key(i, j)); if (a) for (const o of a) one(o); }
  for (const o of loose) one(o); raiseTo(0);
  drawRail(seen, st, far); if (driving && job) drawJob(seen, st); drawDucks(seen, st); drawEvent(seen, st); drawPlaces(seen, st); drawZoo(seen, st);
  if (driving) for (const c of cops) if (seen(c.x, c.y, 8, 6)) { raiseTo(c.e); stack('police', c.x, c.y, c.h, c.tint, c.braking ? .02 : .01, far, !far, 0, 0, c.steer); beam(c.x + Math.cos(c.h) * 2.2, c.y + Math.sin(c.h) * 2.2, c.h, 1, 22, .5, .48, .38); beacon('police', c.x, c.y, c.h, c.n, true); }
  if (driving) for (const t of traffic) if (sn < MAXS - 1200 && seen(t.x, t.y, 8, 6)) {
    raiseTo(t.e); const two = CARS[t.kind].two; stack(t.kind, t.x, t.y, t.h, t.tint, t.braking ? .02 : .01, far && !two, !far, two ? t.tilt : 0); if (two) rider(t.kind, t.x, t.y, t.h, t.tilt || 0, 0, wearing(t.id), t.v, t.id); const q = CARS[t.kind], f = q.length / 2 * SHAPE[t.kind].scale, c = Math.cos(t.h), s = Math.sin(t.h);
    beam(t.x + c * (f - .4), t.y + s * (f - .4), t.h, 1, 19, .42, .40, .31); beam(t.x - c * (f + .7), t.y - s * (f + .7), 0, 0, t.braking ? 7 : 4.5, t.braking ? .8 : .32, .05, .08); if (t.kind === 'bus') lamp(t.x, t.y, 0, 0, 10, .34, .25, .12); beacon(t.kind, t.x, t.y, t.h, t.id, t.siren);
  } raiseTo(0);
}
function stack(id, x, y, h, c, code, far, wheels, lean, sink, steer) {      // draws any vehicle: slices, bottom to top
  const S = SHAPE[id], q = CARS[id], K = S.scale, size = TEX / PXM * K, dz = LAYER * CARZ * S.step, ch = Math.cos(h), sh = Math.sin(h), half = S.seg > 1 ? size / 2 : 0; lean = lean || 0; sink = sink || 0;
  spr(x, y, .06, h, q.length * K * .94, q.width * K * (q.two ? .5 : S.round ? .6 : .92), S.round ? OFF.dot : OFF.sq, 0, .09, .09, .14);
  for (let g = 0; g < S.seg; g++) { const o = half * (g * 2 - 1), L = OFF.veh[id] + g * S.layers; for (let i = 1; i < S.layers; i += far && S.step < 2 ? 2 : 1) for (let k = 0; k < (far ? 1 : S.step); k++) { const z = i * dz + k * dz / 2 - sink, e = lean * z; if (z >= 0) spr(x + ch * o + sh * e, y + sh * o - ch * e, z + .05, h, size, size, L + i, code, c[0], c[1], c[2]); } }
  if (wheels) { const R = S.wheelR / .35, w = size / (half ? 1 : 1) * R, n = Math.ceil(.7 / LAYER); for (const ax of S.axles) for (const sd of [-1, 1]) { const u = ax * q.length * K, v = sd * (q.width / 2 - .14) * K; for (let i = 0; i < n; i++) { const z = i * LAYER * CARZ * R - sink; if (z >= 0) spr(x + ch * u - sh * v, y + sh * u + ch * v, z + .04, h + (ax > 0 ? steer || 0 : 0), w, w, OFF.wheel + i, 0, 1.1, 1.1, 1.1); } } }
}
const BEACON = { police: [-.2, 1.68], ambulance: [.9, 2.86], fire: [3.2, 2.9], oldfire: [1.66, 1.98] };
function beacon(kind, x, y, h, id, on, up) {              // flashing roof lights: how far forward and how high they sit
  const f = Math.floor(clock * 4 + id) % 2, c = Math.cos(h), s = Math.sin(h); if (kind === 'plow') { lamp(x + c * 2, y + s * 2, 0, 0, 13, f ? .9 : .1, f ? .5 : .05, .06); return; }
  const B = BEACON[kind]; if (!B || kind === 'police' && !on) return; const blue = kind !== 'fire' && kind !== 'oldfire', K = SHAPE[kind].scale;
  for (const d of [-1, 1]) { const lit = d > 0 === !!f, u = B[0] * K, v = d * .36 * K, px = x + c * u - s * v, py = y + s * u + c * v; for (let z = 0; z < .2; z += .07) spr(px, py, (B[1] + z) * CARZ + (up || 0), h, .3, .55, OFF.sq, lit ? 1 : 0, ...(d > 0 || !blue ? lit ? [1, .25, .22] : [.4, .12, .14] : lit ? [.35, .55, 1] : [.12, .16, .4])); }
  f || !blue ? lamp(x, y, 0, 0, 11, f ? .75 : .2, .1, .08) : lamp(x, y, 0, 0, 11, .1, .22, .85);
}
function carStack() {
  raiseTo(car.e);
  if (onFoot()) { if (car.down > 0) lying(car.x, car.y, Math.max(0, Math.sin(Math.min(1, (1.3 - car.down) * 2.2) * Math.PI)) * .8, car.h, MINE, YOU); else if (suit >= 0) costume(car.x, car.y, car.z || 0, car.h, suit, 1.32, car.gait || 0, car.v, car.hi > clock); else person(car.x, car.y, car.z || (surf.kind === 'water' ? -.8 : 0), car.h, MINE, car.hi > clock, car.gait || 0, car.air ? .45 : Math.min(.5, car.v * .075), YOU); return; }
  const two = CARS[carId].two;
  const lean = two ? car.down > 0 ? 1 : car.tilt || 0 : Math.max(-.07, Math.min(.07, (car.yaw || 0) * car.v * .008)) * (SHAPE[carId].top && CARS[carId].height < 1.5 ? 1 : 1.6), c = (tint || rgb01(paint[ownId])).map(v => v * 1.12);
  stack(carId, car.x, car.y, car.h, c, car.braking ? .02 : .01, false, true, lean, car.z ? -car.z : surf.kind === 'water' ? CARS[carId].boat ? .12 - Math.sin(clock * 2.2) * .05 : .8 : 0, car.steer);
  if (carId === 'float') topper(car.x, car.y, car.h, c);
  if (two) { const c9 = [.96, .84, .36]; if (car.down > 0) { const u = Math.sin(car.down / 1.3 * Math.PI), a = Math.atan2(car.vy, car.vx); person(car.x + Math.cos(a) * u * 2.4, car.y + Math.sin(a) * u * 2.4, Math.max(0, u - .35) * 1.6, a + (1.3 - car.down) * 7, c9); } else rider(carId, car.x, car.y, car.h, car.tilt || 0, car.z || (surf.kind === 'water' ? CARS[carId].boat ? Math.sin(clock * 2.2) * .05 - .12 : -.8 : 0), c9, car.v, 0); }
  beacon(carId, car.x, car.y, car.h, 0, true, car.z);
}
function flush(n0, n1) { gl.bindVertexArray(vSpr.v); gl.bindBuffer(gl.ARRAY_BUFFER, vSpr.b); if (n0 === 0) gl.bufferSubData(gl.ARRAY_BUFFER, 0, sprBuf, 0, sn * 12); const o = n0 * 48; gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 48, o); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 48, o + 16); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 48, o + 32); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n1 - n0); }
function render() {
  stamp++; ppm = PPMS[driving && watching ? 5 : driving || !focus ? onFoot() ? Math.max(0, zoom - 1) : zoom : focus.rad > 60 ? 4 : focus.rad > 25 ? 3 : 1]; cr = Math.cos(cam.a); sr = Math.sin(cam.a); if (Math.abs(cr) < 1e-6) cr = 0; if (Math.abs(sr) < 1e-6) sr = 0;
  const side = driving || W < 900 ? 0 : -250 / PX * dpr / ppm, vx = cam.x * cr + cam.y * sr + side + sx, vy = -cam.x * sr + cam.y * cr + sy, qx = Math.round(vx * ppm) / ppm, qy = Math.round(vy * ppm * GY) / ppm / GY; PE = PX * pull;
  cam.cx = qx * cr - qy * sr; cam.cy = qx * sr + qy * cr; fx = (vx - qx) * ppm + (FW - view.width / PE) / 2; fy = (vy - qy) * ppm * GY + (FH - view.height / PE) / 2;
  const hw = view.width / PE / 2 / ppm + 1, hh = view.height / PE / 2 / ppm / GY + 1, odd = Math.abs(turn) % 2 === 1;
  const seen = (x, y, r, h) => { const dx = x - cam.cx, dy = y - cam.cy, a = dx * cr + dy * sr, b = -dx * sr + dy * cr; return Math.abs(a) < hw + r && b < hh + r + 8 && b > -hh - r - 8 - h * KZ / GY; };
  viewR = Math.hypot(hw, hh); gl.bindFramebuffer(gl.FRAMEBUFFER, scene.f); gl.viewport(0, 0, FW, FH); gl.depthMask(true); gl.clearColor(.68, .73, .83, 0); gl.clearDepth(1 - (ZLOW - .03) / ZMAX); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.activeTexture(gl.TEXTURE0);
  // ground
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); setCam(pGround); nature(pGround); gl.bindVertexArray(vQuad); gl.uniform1i(pGround.u.uX, 0);
  const todo = [], ex = Math.abs(cr) * hw + Math.abs(sr) * hh + 24, ey = Math.abs(sr) * hw + Math.abs(cr) * hh + 24; let budget = snapView ? 99 : 1, fresh = 0;
  for (let i = Math.floor((cam.cx - ex) / SPAN); i <= Math.floor((cam.cx + ex) / SPAN); i++) for (let j = Math.floor((cam.cy - ey) / SPAN); j <= Math.floor((cam.cy + ey) / SPAN); j++) {
    if ((i + 1) * SPAN < B[0] || i * SPAN > B[2] || (j + 1) * SPAN < B[1] || j * SPAN > B[3]) continue; const mx = (i + .5) * SPAN, my = (j + .5) * SPAN; todo.push([seen(mx, my, SPAN * .71, 0) ? 0 : 1, Math.hypot(mx - cam.cx, my - cam.cy), i, j]);
  }
  todo.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [off, , i, j] of todo) { if (off && snapView) continue; const S = sectorAt((i + .5) * SPAN, (j + .5) * SPAN), had = tiles.has(ppm + (odd ? 'x' : ':') + i + ',' + j), other = !had && tiles.has(ppm + (odd ? ':' : 'x') + i + ',' + j); let t = tile(ppm, i, j, S && S.ground && (budget > 0 || !off && !other), odd, S); if (!had && t) budget--; if (!t && other) t = tile(ppm, i, j, false, !odd); if (!t || off) continue; gl.bindTexture(gl.TEXTURE_2D, t.x); gl.uniform3f(pGround.u.uT, i * SPAN, j * SPAN, SPAN); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  snapView = false;
  drawLifts(seen, odd, budget); drawUnder(seen);
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); setCam(pMark); gl.bindVertexArray(vMark); if (markN) gl.drawArrays(gl.TRIANGLES, 0, Math.min(markN, MAXM) * 6); gl.disable(gl.BLEND); gl.depthMask(true);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  // buildings
  const vis = buildings.filter(b => seen(b.x, b.y, b.rad, (b.top || b.h) + 8)), dz = 1 / (KZ * ppm);
  vis.sort((a, b) => a.part === b.part ? 0 : a.part.id - b.part.id); let bound = null; setCam(pFlat); gl.uniform2f(pFlat.u.uN, air.night, WHITE() ? 1 : 0); for (const b of vis) { if (b.part !== bound) { bound = b.part; gl.bindVertexArray(bound.f); } gl.drawArrays(gl.TRIANGLES, b.f0, b.fn); }
  setCam(pWall); gl.uniform1f(pWall.u.uN, air.night); bound = null;
  for (const b of vis) if (b.wn) { if (b.part !== bound) { bound = b.part; gl.bindVertexArray(bound.w); } const z0 = b.open ? b.h - .6 : 0; gl.uniform4f(pWall.u.uB, z0, dz, b.h, b.look.office); gl.uniform2f(pWall.u.uK, b.c, b.s); gl.uniform3fv(pWall.u.uP, b.look.wall); gl.uniform3fv(pWall.u.uQ, b.look.trim); gl.uniform4f(pWall.u.uL, b.look.layout, b.look.bay, b.look.floor, b.look.lit); gl.uniform4f(pWall.u.uX, b.door[0], b.door[1], b.look.tower, b.look.tex); gl.uniform4f(pWall.u.uZ, b.look.brand[0], b.look.brand[1], b.look.brand[2], b.look.front); gl.drawArraysInstanced(gl.TRIANGLES, b.w0, b.wn, Math.ceil((b.h - z0) / dz)); }
  // trees
  setCam(pSpr); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.uniform1i(pSpr.u.uX, 0); gl.uniform4f(pSpr.u.uG, 0, 0, 0, 0); gl.uniform2f(pSpr.u.uO, 0, 0);
  for (const S of live.values()) if (S.chunks && S.d < viewR + 60) for (const c of S.chunks) if (seen(c.x, c.y, CH * .75, 14)) { gl.bindVertexArray(c.v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, c.n); }
  // props, then the car (with a black outline), then smoke, all from one buffer
  sn = 0; ln = 0; const st = 1.3 / (KZ * ppm);
  raiseTo(0); const px1 = 1 / (KZ * ppm); drawThings(seen, px1, st);
  for (const s of signals) if (seen(s.x, s.y, 8, 6)) { raiseTo(s.e); for (let z = 0; z < 4.6; z += st) spr(s.x, s.y, z, 0, z > 2.7 ? .75 : .3, z > 2.7 ? .75 : .3, OFF.sq, .5, .15, .17, .26); const S = net.signals[s.i], G = net.light(S, S.h, clock), g = G === 'go', am = G === 'slow'; spr(s.x, s.y, 4.7, 0, .75, .75, OFF.sq, .5, .3, .33, .45); for (let z = g ? 3 : am ? 3.45 : 3.9; z < (g ? 3.4 : am ? 3.85 : 4.3); z += st / 2) spr(s.x - sr * -.1, s.y - cr * .1, z, cam.a, .62, .75, OFF.sq, 1, g ? .3 : 1, g ? 1 : am ? .75 : .25, g ? .6 : .25); lamp(s.x, s.y, 0, 0, 6, g ? .1 : .7, g ? .6 : am ? .5 : .12, g ? .3 : .12); } raiseTo(0);
  drawSmoke(vis); const c0 = sn; if (driving) carStack(); const c1 = sn; if (driving && boosting) { const q = CARS[carId], ch = Math.cos(car.h), sh = Math.sin(car.h); for (const y of q.two ? [0] : [-.55, .55]) for (let i = 0; i < 9; i++) { const d = q.length / 2 * SHAPE[carId].scale + i * .28, w = .62 * (1 - i / 10) * (.7 + Math.random() * .5); spr(car.x - ch * d - sh * y, car.y - sh * d + ch * y, .4 + (car.z || 0), car.h, w, w, OFF.dot, 1, i < 3 ? 1 : .35, i < 3 ? 1 : .75, 1); } } raiseTo(0); for (const p of puffs) { const f = 1 - p.t / p.life; { const k = p.c || SEASON.puff; spr(p.x, p.y, p.z + (p.c ? .1 : .4), 0, p.r * 2, p.r * 2, OFF.dot, 0, k[0], k[1], k[2], f * .75); }; } for (const b of bits) if (sn < MAXS) spr(b.x, b.y, b.z, b.t * 9, b.s, b.s, OFF.sq, 0, b.c[0], b.c[1], b.c[2]); drawSparks(); const c2 = sn;
  flush(0, c0);
  if (c1 > c0) {
    gl.depthFunc(gl.GREATER); gl.depthMask(false); gl.enable(gl.BLEND); gl.uniform4f(pSpr.u.uG, 1, .82, .45, .75); if (onFoot()) flush(c0 + 1, c1); else flush(c0 + 8, c0 + 9); gl.disable(gl.BLEND); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false); gl.uniform4f(pSpr.u.uG, .05, .05, .10, .01); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { gl.uniform2f(pSpr.u.uO, x * 2 / FW, y * 2 / FH); flush(c0, c1); }
    gl.uniform2f(pSpr.u.uO, 0, 0); gl.uniform4f(pSpr.u.uG, 0, 0, 0, 0); gl.depthMask(true); flush(c0, c1);
  }
  drawSigns(vis, seen); setCam(pSpr); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); if (c2 > c1) { gl.depthMask(false); flush(c1, c2); gl.depthMask(true); }
  // sun shadows
  const sunny = Math.max(...air.S) > .04; gl.bindFramebuffer(gl.FRAMEBUFFER, shade.f); gl.viewport(0, 0, FW, FH); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  if (sunny) {
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.BLEND); const [dx, dy] = air.dir, len = Math.hypot(dx, dy); setCam(pShade); let on = null;
    for (const b of buildings) { const k = b.h / 2; if (!seen(b.x + dx * k, b.y + dy * k, b.rad + len * k, 0)) continue; if (b.part !== on) { on = b.part; gl.bindVertexArray(on.f); } const n = b.landmark ? 1 : Math.max(2, Math.min(18, Math.ceil(b.h * len / 3.5))); gl.uniform3f(pShade.u.uD, dx, dy, n); gl.drawArraysInstanced(gl.TRIANGLES, b.f0, b.fn, n); }
    setCam(pShadeS); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.uniform1i(pShadeS.u.uX, 0); gl.uniform3f(pShadeS.u.uD, dx, dy, 1);
    for (const S of live.values()) if (S.chunks && S.d < viewR + 60) for (const c of S.chunks) if (seen(c.x, c.y, CH * .75 + 14, 14)) { gl.bindVertexArray(c.v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, c.n); }
    if (c1) flush(0, c1); shadeLifts(seen, dx, dy); gl.depthMask(true);
  }
  // lights
  raiseTo(driving ? car.e : 0); if (driving && onFoot()) lamp(car.x, car.y, 0, 0, 10, .36 * air.night, .33 * air.night, .26 * air.night); else if (driving) {
    const q = CARS[carId], ch = Math.cos(car.h), sh = Math.sin(car.h), f = q.length / 2 * SHAPE[carId].scale;
    for (const s of q.two ? [0] : [-.62, .62]) beam(car.x + ch * (f - .5) - sh * s, car.y + sh * (f - .5) + ch * s, car.h, 1, 26, .58, .56, .42);
    beam(car.x + ch * (f + 1), car.y + sh * (f + 1), 0, 0, 4, .5, .48, .36); const b = car.braking ? 1 : .38; beam(car.x - ch * (f + .8), car.y - sh * (f + .8), 0, 0, car.braking ? 9 : 6, b, .10 * b, .16 * b);
    if (boosting) { lamp(car.x - ch * (f + 2), car.y - sh * (f + 2), 0, 0, 13, .15, .55, 1.1); lamp(car.x, car.y, 0, 0, 8, .1, .3, .6); }
    if (car.reversing) lamp(car.x - ch * (f + 1.5), car.y - sh * (f + 1.5), 0, 0, 7, .6, .6, .6);
  }
  raiseTo(0); if (PENNY && seen(PENNY.x, PENNY.y, 24, 8)) { const s = Math.sin(PENNY.h), c = Math.cos(PENNY.h), on = Math.floor(clock * 1.6) % 2 ? 1 : -1; for (const q of [-1, 1]) { const o = q * (PENNY.w / 2 + 2); lamp(PENNY.x - s * o - c * on * q * 3.7, PENNY.y + c * o - s * on * q * 3.7, 0, 0, 7, .7 * (.25 + .75 * air.night), .42 * (.25 + .75 * air.night), .08); lamp(PENNY.x - s * o, PENNY.y + c * o, 0, 0, 13, .3 * air.night, .28 * air.night, .24 * air.night); } }
  if (air.night > .05) for (const S of live.values()) if (S.spill && S.d < viewR + 60) for (const s of S.spill) if (seen(s.x, s.y, s.r, 0)) lamp(s.x, s.y, 0, 0, s.r, s.c[0] * air.night, s.c[1] * air.night, s.c[2] * air.night);
  gl.bindFramebuffer(gl.FRAMEBUFFER, lit.f); gl.viewport(0, 0, lit.w, lit.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  setCam(pLight); gl.bindVertexArray(vLit); gl.bindBuffer(gl.ARRAY_BUFFER, litB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, litBuf, 0, ln * 8); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ln); gl.disable(gl.BLEND);
  compose(qx * ppm, qy * ppm); drawLabels(vis); return vis.length;
}
function compose(ox, oy) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, view.width, view.height); gl.useProgram(pOut.p); const u = pOut.u;
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, lit.t); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scene.t); gl.uniform1i(u.uX, 0); gl.uniform1i(u.uL, 1);
  gl.uniform2f(u.uF, fx, fy); gl.uniform2f(u.uV, view.width, view.height); gl.uniform2f(u.uW, ox % 1e5, oy * GY % 1e5); gl.uniform1f(u.uP, PE); gl.uniform1f(u.uT, clock % 1000); const fl = air.flash; gl.uniform3f(u.uA, air.A[0] + fl * .5, air.A[1] + fl * .52, air.A[2] + fl * .6); gl.uniform3fv(u.uS, air.S); gl.uniform1f(u.uN, air.night); gl.uniform1f(u.uC, WHITE() ? 1 : .4); gl.uniform4f(u.uE, air.snow, air.rain, air.fog, air.wet); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, shade.t); gl.uniform1i(u.uD, 2); gl.activeTexture(gl.TEXTURE0);
  gl.bindVertexArray(vQuad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
function drawLabels(vis) {
  lctx.setTransform(dpr, 0, 0, dpr, 0, 0); lctx.clearRect(0, 0, W, H); if (!driving) return;
  if (showLabels) { drawNames(vis); zooLabels(); }
  lctx.textAlign = 'center'; lctx.textBaseline = 'middle';
  if (near) { const [x, y] = toScreen(near.x, near.y, CARS[near.kind].height + 1 + (near.e || 0)), X = Math.round(x), Y = Math.round(y - 14 + Math.sin(clock * 7) * 3); lctx.fillStyle = '#12142a'; lctx.fillRect(X - 15, Y - 15, 30, 28); lctx.fillStyle = '#ffd070'; lctx.fillRect(X - 12, Y - 12, 24, 22); lctx.fillStyle = '#12142a'; lctx.font = '18px Silkscreen, monospace'; lctx.fillText('F', X + 1, Y); lctx.fillStyle = '#ffd070'; lctx.beginPath(); lctx.moveTo(X - 6, Y + 14); lctx.lineTo(X + 6, Y + 14); lctx.lineTo(X, Y + 21); lctx.fill(); }
  if (job && job.target && !job.over) pointer(job.target);
  for (const o of strays) if (ONEOFF[o.kind] && !o.march && !driven.has(o.kind) && o !== near) {      // twinkles around a one-off you have not driven yet
    const c = CARS[o.kind], star = (x, y, r, col) => { lctx.fillStyle = col; lctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? r * .34 : r; lctx.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q); } lctx.closePath(); lctx.fill(); };
    for (let i = 0; i < 6; i++) { const t = clock * .55 + i * .37, k = Math.floor(t), r = Math.sin((t - k) * Math.PI), a = rnd(k, i, 3) * 6.28, w = .5 + rnd(k, i, 4) * .6, [x, y] = toScreen(o.x + Math.cos(a) * c.length * .55 * w, o.y + Math.sin(a) * c.length * .55 * w, c.height * rnd(k, i, 5) + .4 + (o.e || 0)), X = Math.round(x), Y = Math.round(y); if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue; star(X, Y, 3 + r * 13, '#12142a'); star(X, Y, r * 11, i % 2 ? '#ffe9a0' : '#ffd24a'); }
  }
  if (onFoot()) for (const o of garaged) if (o !== near) { const [x, y] = toScreen(o.x, o.y, CARS[o.kind].height + 1 + (o.e || 0)); if (x < 20 || x > W - 20 || y < 20 || y > H - 20) continue; const X = Math.round(x), Y = Math.round(y - 8 + Math.sin(clock * 4) * 3); for (const [r, c] of [[13, '#12142a'], [8, '#ffd070']]) { lctx.fillStyle = c; lctx.beginPath(); lctx.moveTo(X - r, Y - r * .7); lctx.lineTo(X + r, Y - r * .7); lctx.lineTo(X, Y + r * .8); lctx.fill(); } }
  pops.forEach((p, i) => { const [x, y] = toScreen(p.x, p.y, 2 + (p.e || 0)), X = Math.round(Math.max(90, Math.min(W - 90, x))), Y = Math.round(Math.max(110, Math.min(H - 60, y - 30 - p.t * 46 - (pops.length - i) * 4))); lctx.font = (p.big ? 26 : 18) + 'px Silkscreen, monospace'; lctx.fillStyle = '#12142a'; for (const [a, b] of [[-2, 0], [2, 0], [0, -2], [0, 2], [3, 3]]) lctx.fillText(p.text, X + a, Y + b); lctx.fillStyle = p.big ? '#ffd070' : '#f4f6ff'; lctx.fillText(p.text, X, Y); });
}
function drawNames(vis) {
  lctx.font = '16px Silkscreen, monospace'; lctx.textAlign = 'center'; lctx.textBaseline = 'middle'; const boxes = [[W / 2 - 200, 0, 400, 84]];
  for (const b of vis.filter(b => b.n).sort((a, c) => c.area - a.area)) {
    let [x, y] = toScreen(b.x, b.y, b.landmark ? b.h : b.h * .5); if (b.landmark && b.rad < 20) y -= 14; const w = lctx.measureText(b.n).width + 12; x = Math.round(x); y = Math.round(y); if (x < w / 2 || x > W - w / 2 || y < 14 || y > H - 14) continue;
    if (boxes.some(o => x - w / 2 < o[0] + o[2] && x + w / 2 > o[0] && y - 11 < o[1] + o[3] && y + 11 > o[1])) continue; boxes.push([x - w / 2, y - 11, w, 22]);
    lctx.fillStyle = '#12142a'; for (const [p, q] of [[-2, 0], [2, 0], [0, -2], [0, 2], [2, 2], [-2, 2]]) lctx.fillText(b.n, x + p, y + q); lctx.fillStyle = '#ffe2a0'; lctx.fillText(b.n, x, y);
  }
}

/* ---------- the year: calendar, sleeping and saving (the calendar itself is in year.js) ---------- */
const HOME = { name: 'The Chapel', x: 571, y: 189, spots: [[564, 188.5, .1], [574, 190, .1], [587, 196, .25], [597, 200, .25], [607, 204, .25], [617, 208, .25]] };      // the lawn in front of Alumni Memorial Chapel
const YEAR = 'michigan-driver-year', STARTERS = ['hatch', 'sedan', 'pickup', 'minivan', 'moped', 'bicycle']; let saveT = 0, homeT = 0, newsDay = -1;
const savedYear = () => { try { return Year.read(localStorage.getItem(YEAR)); } catch (e) { return null; } }, dayName = (t, year) => Year.DAYS[t.d] + ' in ' + Year.MONTHS[t.m].name + (year ? ', year ' + t.y : '');
function saveYear() {
  if (!yr || arrive) return; const at = (o, kind) => ({ kind, tint: o.tint || null, x: +o.x.toFixed(2), y: +o.y.toFixed(2), h: +o.h.toFixed(3), e: +(o.e || 0).toFixed(2) }), me = { ...at(car, carId), tint, yours: riding === 'own' };
  saveT = 0; try { localStorage.setItem(YEAR, JSON.stringify({ v: 1, y: yr.y, m: yr.m, d: yr.d, hour: +yr.hour.toFixed(3), me, own: garaged.filter(o => o.own).map(o => at(o, o.kind)) })); } catch (e) { /* private mode */ }
}
addEventListener('pagehide', saveYear); document.addEventListener('visibilitychange', () => { if (document.hidden) saveYear(); });
function yearSky() {                                  // season, light and weather for the date, all at once
  const M = Year.MONTHS[yr.m]; if (sky.season !== M.season) setSky('season', M.season, true); air.now = pickKind(Math.random() * .999, M.weather); air.nextT = clock + 70 + Math.random() * 80; weatherNow(0, true);
}
function mode(on) { document.body.classList.toggle('year', !!on); $('home').hidden = true; }
function clearTown() { endJob(); endChase(); endEvent(); restock(); for (const o of garaged.slice()) takeAway(o); mine = null; for (const t of traffic.slice()) { net.drop(t); pull1(traffic, t); } filled = false; puffs.length = pops.length = 0; folk.list.length = 0; crowdOn = false; score = combo = driftPts = 0; boost = .6; moved = false; focus = null; lastWheel = null; }
function bringHome(far) {                             // your cars wait at the Chapel. Any that is missing, or was left further than this from you, is taken back there
  let n = 0; for (const o of garaged.slice()) if (o.own && far && Math.hypot(o.x - car.x, o.y - car.y) > far && Math.hypot(o.x - HOME.x, o.y - HOME.y) > 90) { takeAway(o); n++; }
  rides.forEach((id, i) => { if (carId === id && riding === 'own' || garaged.some(o => o.own && o.kind === id)) return; const [x, y, h] = HOME.spots[i % HOME.spots.length]; park(id, rgb01(paint[id]), x, y, h, true); }); return n;
}
function somewhere() {                                // a random address: near a landmark, or on any street in town
  if (Math.random() < .5) { const b = START[Math.floor(Math.random() * START.length)].b, a = Math.random() * 6.283, r = b.rad + Math.random() * 160; return onRoad(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r, 1); }
  const l = Ground.roads.filter(r => r.rank > 0 && r.rank < 4 && !r.lift && M.names[r.name] && r.p[0] > B[0] + 300 && r.p[0] < B[2] - 300 && r.p[1] > B[1] + 300 && r.p[1] < B[3] - 300), r = l[Math.floor(Math.random() * l.length)], k = Math.floor(r.p.length / 4) * 2; return onRoad(r.p[k], r.p[k + 1], 1);
}
function newYear() {                                  // a random day, somewhere in town, with nothing but the clothes you are wearing
  yr = { y: 1, m: Math.floor(Math.random() * 12), d: Math.floor(Math.random() * 5), hour: 8 + Math.random() * 7 }; mode(true); clearTown(); riding = 'foot'; carId = 'foot'; tint = null; car = somewhere(); arrive = true; yearSky(); bringHome(0); newsDay = -1; garage(false); audio(); dream(dayName(yr));
}
function goOn(o) {                                    // pick a saved year up where it was left
  yr = { y: o.y, m: o.m, d: o.d, hour: o.hour }; mode(true); clearTown(); yearSky(); const tone = t => Array.isArray(t) && t.length === 3 && t.every(v => typeof v === 'number') ? t : null;
  for (const q of o.own) if (rides.includes(q.kind) && !garaged.some(g => g.kind === q.kind) && !(o.me.yours && o.me.kind === q.kind)) { park(q.kind, tone(q.tint) || rgb01(paint[q.kind]), q.x, q.y, q.h, true).e = q.e; }
  const k = CARS[o.me.kind] ? o.me.kind : 'foot', yours = !!o.me.yours && rides.includes(k); enter(k, k === 'foot' ? null : tone(o.me.tint) || tintFor(k), o.me.x, o.me.y, o.me.h, 0, 0, o.me.e); riding = k === 'foot' ? 'foot' : yours ? 'own' : 'found'; if (yours) ownId = k;
  bringHome(0); newsDay = yr.hour > 9 ? yr.d : -1; garage(false); audio(); dream(dayName(yr));
}
function freePlay() {                                 // back to the menu where everything can be picked
  if (!yr) return; saveYear(); yr = null; mode(false); clearTown(); let o = {}; try { o = JSON.parse(localStorage.getItem('michigan-driver-sky')) || {}; } catch (e) { /* private mode */ }
  sky.event = Town.PICK[o.event] ? o.event : 'surprise'; sky.time = Sky.TIMES[o.time] ? o.time : 'night'; sky.weather = Sky.WEATHER[o.weather] ? o.weather : 'wet'; setSky('season', Sky.SEASONS[o.season] ? o.season : 'winter', true); offDate(); air.nextT = 0; weatherNow(0, true); skyMenus(); place(choice); moved = true;
}
function dream(text) { $('dream').textContent = text; $('dream').classList.remove('on'); void $('dream').offsetWidth; $('dream').classList.add('on'); }
function sleepTo(t) {
  yr = { y: t.y, m: t.m, d: t.d, hour: t.hour }; endEvent(); const n = bringHome(150); newsDay = -1; paradeOff(); for (const q of traffic.slice()) { net.drop(q); pull1(traffic, q); } filled = false; folk.list.length = 0; crowdOn = false; yearSky(); dream(dayName(yr)); saveYear(); if (n) toast(n > 1 ? 'Your cars are back at the Chapel' : 'Your car is back at the Chapel', 4200);
}
const canSleep = () => chase ? 'Not with the police behind you' : busy() || riding === 'job' ? 'Finish the mission first' : surf.kind === 'water' ? 'Get out of the water first' : Math.hypot(car.vx, car.vy) > 2 || car.air ? 'Stop first, then sleep' : '';
function week() {                                     // the calendar, with the ways to skip ahead
  if (!yr || !driving || jobsOpen) return; const no = canSleep(), n = Year.next(yr), a = Year.morning(yr), M = Year.MONTHS[yr.m], soon = n && { y: n.y, m: n.m, d: n.d, hour: n.from - .5 }; jobsOpen = true; $('jobs').hidden = false; for (const k in keys) keys[k] = false;
  const days = Year.DAYS.map((D, d) => `<li class="${d === yr.d ? 'now' : d < yr.d ? 'past' : ''}">${D.slice(0, 3)}${Year.AGENDA.filter(q => q.m === yr.m && q.d === d).map(q => `<small>${q.name}, ${Year.clock(q.from)}</small>`).join('')}</li>`).join('');
  $('sheet').innerHTML = `<h2>${M.name}, year ${yr.y}</h2><p>${Year.DAYS[yr.d]}, ${Year.clock(yr.hour)}. Sunrise ${Year.clock(M.rise, true)}, sunset ${Year.clock(M.set, true)}.</p><ol class="week">${days}</ol><h3>${no || 'Sleep until'}</h3><div class="list">${no ? '' : `<button data-s="morning">${a.d === yr.d ? 'This morning' : 'Tomorrow morning'}<small>${dayName(a)}</small></button>${Year.now(yr) || !soon || Year.stamp(soon) <= Year.stamp(yr) ? '' : `<button data-s="event">${n.name}<small>${dayName(n)}, ${Year.clock(n.from)}</small></button>`}<button data-s="month">Next month<small>${dayName(Year.nextMonth(yr))}</small></button>`}</div><div class="acts"><button class="main" data-x>Keep playing</button></div>`;
  $('jobs').scrollTop = 0; $('sheet').querySelector('.acts button').focus();
}
function dozeOff(what) { const n = Year.next(yr); showJobs(false); sleepTo(what === 'morning' ? Year.morning(yr) : what === 'month' ? Year.nextMonth(yr) : { y: n.y, m: n.m, d: n.d, hour: n.from - .5 }); }
function yearStep(dt) {
  const c = Year.step(yr, dt), M = Year.MONTHS[yr.m]; if (c === 'month') dream(M.name); if (sky.season !== M.season && !busy()) setSky('season', M.season, true);
  const a = Year.now(yr); if (ev && (!a || a.ev !== ev.id)) endEvent(true); if (a && !ev && !busy() && (a.ev !== 'snow' || WHITE())) { startEvent(a.ev); if (ev) ev.end = 1e9; } if (a && a.ev === 'snow') air.now = 'wet'; if (a && a.ev === 'fireworks') air.now = 'clear'; if (a && (a.ev === 'christmas' || a.ev === 'tree')) air.now = 'wet'; if (a && a.ev === 'halloween' && air.now !== 'clear') air.now = 'fog';
  if (newsDay !== yr.d && yr.hour > 9 && !busy() && !toastT) { newsDay = yr.d; const q = Year.AGENDA.find(q => q.m === yr.m && (q.d > yr.d || q.d === yr.d && q.from > yr.hour)); if (q) toast(q.name + (q.d === yr.d ? ' is today at ' + Year.clock(q.from) : ' is on ' + Year.DAYS[q.d]), 4200); }
  if ((homeT += dt) > 3) { homeT = 0; if (Math.hypot(car.x - HOME.x, car.y - HOME.y) > viewR + 60) bringHome(0); } if ((saveT += dt) > 10) saveYear();
}
function menu(free) {                                 // the title screen, and the Free Play menu behind it
  const o = yr || savedYear(); $('title').hidden = free; $('free').hidden = !free; $('goYear').firstChild.textContent = o ? 'Continue' : 'Start your year'; $('yearAt').textContent = o ? dayName(o, true) : 'A random day, somewhere in town'; $('newYear').hidden = !o; $('newYear').textContent = 'Start a new year'; $('garage').scrollTop = 0;
}
$('goYear').onclick = () => { if (yr) { garage(false); audio(); return; } const o = savedYear(); if (o) goOn(o); else newYear(); };
$('newYear').onclick = e => { if (e.target.textContent !== 'Start a new year') newYear(); else e.target.textContent = 'Sure? This replaces your saved year'; };
$('any').append(new Option('Just my own cars', ''), ...Object.keys(CARS).filter(k => !OWN.includes(k)).sort((a, b) => CARS[a].name.localeCompare(CARS[b].name)).map(k => new Option(CARS[k].name, k))); $('any').onchange = () => { place(+$('start').value || 0); moved = true; };
$('goFree').onclick = () => { freePlay(); menu(true); }; $('back').onclick = () => menu(false); $('date').onclick = () => week(); menu(false);

/* ---------- loop ---------- */
let last = performance.now(), acc = 0, hudT = 0;
function simulate(dt) {
  if (arrive) settleIn(); if (onFoot() && keys.hand) hop(); onDuty(); oneOffs(dt); if (job) jobStep(dt); if (job && job.count > 0) { drive(dt); return; }
  const inp = { gas: keys.gas ? 1 : 0, brake: keys.brake ? 1 : 0, steer: (keys.left ? 1 : 0) - (keys.right ? 1 : 0), hand: !!keys.hand, boost: boosting }; if (car.down > 0) { inp.gas = inp.brake = inp.steer = 0; inp.boost = false; inp.hand = true; if ((car.down -= dt) <= 0) { car.down = 0; car.safe = clock + 1.5; } }
  acc += dt; if (car.e === undefined) car.e = high.level(car.x, car.y); surf = surface(car.x, car.y, car.e); let bump = 0;
  if (yr && PENNY) { const per = Year.MONTHS.length * 7, day = yr.y * per + yr.m * 7 + yr.d; if (day !== score19.day) { Penny.pass(score19, day, per, Math.random); keepPenny(); } }
  while (acc >= 1 / 120) { if (car.air) fly(1 / 120); else if (onFoot()) stride(car, 1 / 120); else step(car, CARS[carId], inp, under(carId, surf.kind), 1 / 120); bump = Math.max(bump, collide(car, CARS[carId])); settle(car, 1 / 120); acc -= 1 / 120; }
  if (CARS[carId].sled) car.tilt = (car.tilt || 0) + (Math.max(-.16, Math.min(.16, -(car.yaw || 0) * car.v * .01)) - (car.tilt || 0)) * Math.min(1, dt * 9); else if (CARS[carId].two) { const w = car.air ? 0 : Math.max(-.6, Math.min(.6, -(car.yaw || 0) * car.v * .045)); car.tilt = (car.tilt || 0) + (w - (car.tilt || 0)) * Math.min(1, dt * 9); }
  railStep(dt); low(bump); if (bump > 3 && !onFoot()) crash(bump, car.x + car.vx * .01, car.y); if (!car.air) car.z = 0; hits(); places(dt); scoring(dt); tumble(dt); drive(dt); chaseStep(dt); duckStep(dt); zooStep(dt); if (yr) yearStep(dt); eventStep(dt); sky9(dt); tracks(inp, dt); smoke(dt);
}
function follow(dt) {
  const fast = driving ? Math.min(1, Math.max(0, (Math.hypot(car.vx, car.vy) - 8) / 32) + (boosting ? .25 : 0)) : 0;      // the view widens with speed
  pull += (1 - (1 - PULL) * fast - pull) * (1 - Math.exp(-dt * 2)); if (!fast && pull > .995) pull = 1;
  shake = Math.max(0, shake - dt * 2.4); const k9 = shake * shake * .4; sx = Math.sin(clock * 46) * k9; sy = Math.sin(clock * 58 + 2) * k9;
  if (!driving) { if (focus) { cam.x = focus.x; cam.y = focus.y + focus.h * .2; } return; }      // the garage shows the chosen landmark
  const lim = driving ? view.height / PX / ppm / GY * .23 : 0, l = Math.hypot(car.vx, car.vy) || 1, k = Math.min(lim, l * .55) / l, e = 1 - Math.exp(-dt * 4.5);
  cam.lx = (cam.lx || 0) + (car.vx * k - (cam.lx || 0)) * (1 - Math.exp(-dt * 1.8)); cam.ly = (cam.ly || 0) + (car.vy * k - (cam.ly || 0)) * (1 - Math.exp(-dt * 1.8));
  const tall = (car.e || 0) * KZ / GY, L = watching && ev ? ev.E.look : null, up = L ? L[2] * KZ / GY : 0, gx = L ? (L[0] - Math.sin(cam.a) * up) * .75 + car.x * .25 : car.x + car.vx / 4.5 + cam.lx - Math.sin(cam.a) * tall, gy = L ? (L[1] + Math.cos(cam.a) * up) * .75 + car.y * .25 : car.y + car.vy / 4.5 + cam.ly + Math.cos(cam.a) * tall; cam.x += (gx - cam.x) * e; cam.y += (gy - cam.y) * e;
  const d = turn * Math.PI / 2 - cam.a; cam.a = Math.abs(d) < .004 ? turn * Math.PI / 2 : cam.a + d * (1 - Math.exp(-dt * 9));
}
function hud(now) {
  if (toastT && now > toastT) { $('toast').classList.remove('on'); toastT = 0; }
  if (now < hudT) return; hudT = now + 90;
  $('mph').textContent = Math.round(Math.abs(car.v) / MPH); $('gear').textContent = onFoot() ? '' : car.v < -.3 ? 'R' : 'D';
  $('score').textContent = score.toLocaleString('en-US'); $('best').textContent = 'Best ' + best.toLocaleString('en-US'); const m = Math.min(8, 1 + Math.floor(combo / 4)); $('combo').textContent = driftPts > 40 ? 'Drift ' + Math.round(driftPts) : combo > 1 ? combo + ' chain' + (m > 1 ? '  x' + m : '') : ''; $('fuel').style.width = Math.round(boost * 100) + '%'; $('fuel').classList.toggle('hot', !!boosting);
  findRide(); if (riding === 'job') near = null; { const out = !near && !onFoot() && riding !== 'job' && !job, still = out && Math.hypot(car.vx, car.vy) < 1; $('swap').hidden = !near && !still; $('swapBtn').hidden = !near && !out; $('swapBtn').textContent = near ? 'Get in' : 'Get out'; $('swapBtn').style.fontSize = '12px'; if (still) $('swapName').textContent = 'Get out'; document.body.classList.toggle('foot', onFoot()); } if (near) $('swapName').textContent = (near.own ? 'Take your ' : 'Take the ') + CARS[near.kind].name + (!near.own && FLEET[near.kind].tier > 1 ? ' (' + TIERS[FLEET[near.kind].tier].toLowerCase() + ')' : ''); $('ride').textContent = riding === 'own' ? '' : CARS[carId].name; if (yr) $('date').textContent = Year.DAYS[yr.d].slice(0, 3) + ', ' + Year.MONTHS[yr.m].name.slice(0, 3) + ' ' + Year.clock(yr.hour); $('home').hidden = $('mineBtn').hidden = yr || riding !== 'found' && !(onFoot() && !near && !garaged.some(o => Math.hypot(o.x - car.x, o.y - car.y) < 60)); jobHud();
  $('road').textContent = surf.name || (car.y > 2400 && car.x > 3000 ? 'Haslett' : car.x < -2500 ? 'Lansing' : car.x > 2300 ? 'Okemos' : 'Campus'); let by = null, nd = 110;
  for (const b of buildings) if (b.n) { const d = Math.max(0, Math.hypot(b.x - car.x, b.y - car.y) - b.rad * .7); if (d < nd) { nd = d; by = b; } }
  $('near').textContent = CARS[carId].boat ? surf.kind === 'water' ? 'On the water' : 'Run aground. Press R to float it again' : surf.kind === 'water' ? onFoot() ? 'Swimming. Press R to get out' : 'In the water. Press R to get out.' : stopHint ? stopHint : duckNear ? Math.hypot(duckNear.x - car.x, duckNear.y - car.y) < 45 ? 'Quack! Very close' : 'You hear quacking nearby' : zooHint ? zooHint : by ? 'Near ' + by.n : ''; $('chase').hidden = !chase; if (chase) { const k = 1 + Math.min(4, Math.floor(chase.t / 20)) * .5; $('chase').classList.toggle('hid', chase.hide > .3); $('chaseN').textContent = chase.pot.toLocaleString('en-US') + (k > 1 ? ' x' + k : ''); $('chaseT').textContent = chase.bust > .25 ? 'Move or get busted!' : chase.hide > .3 ? 'Out of sight: ' + Math.ceil(6 - chase.hide) : 'Police chase. Lose them!'; } { const E = ev && !job && ev.E, d = E && E.at ? Math.hypot(car.x - E.at[0], car.y - E.at[1]) : 0; $('event').hidden = !E || !!chase; if (E) $('event').textContent = !E.at || !E.watch && d < 160 ? E.name : d > (E.watch || 0) ? (E.watch ? E.say : E.name) + ', ' + (d / 1609).toFixed(1) + ' mi' : watching ? E.say + (TOUCH ? '. Tap to go back' : '. Press V to go back') : E.say + (TOUCH ? '. Tap here to watch' : '. Press V to watch'); $('event').classList.toggle('ask', canWatch()); } drawMini();
}
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; clock += dt; spin += dt * .5;
  const at = driving ? car : focus || car, ok = stream(at.x + (driving ? car.vx * 2 : 0), at.y + (driving ? car.vy * 2 : 0), !driving || waiting ? 22 : 4); if (ok === waiting) { waiting = !ok; $('loading').hidden = ok; }
  if (driving) { if (!waiting && !bigMap && !jobsOpen) simulate(dt); hud(now); } else for (const id of rides) drawPreview(id);
  weatherNow(dt); hum(dt); follow(dt); render(); requestAnimationFrame(frame);
}
weatherNow(0, true); tint = rgb01(paint[ownId]); mark(); if (document.fonts) document.fonts.load('16px Silkscreen'); requestAnimationFrame(frame);
window.GAME = { PENNY, score19, munch, get chompT() { return chompT; }, RAIL, get zoo() { return zoo; }, zooSeen, spotted, zooEnv, get wonder() { return wonder; }, fams, get sn() { return sn; }, MAXS, setDate, nextDate, cal, get xmasAt() { return xmasAt; }, get drops() { return drops; }, get jolly() { return [...live.values()].filter(S => S.state === 'live').flatMap(S => S.jolly); }, halloween, hauntStep, get groups() { return groups; }, get sweets() { return sweets; }, get suit() { return suit; }, set suit(v) { suit = v; }, get haunts() { return [...live.values()].filter(S => S.state === 'live').flatMap(S => S.haunts); }, get works() { return works; }, worksStep, ONEOFF, paradeOff, homecoming, get show() { return show; }, get lane() { return lane; }, strays, takeAway, get yr() { return yr; }, set yr(v) { yr = v; }, HOME, newYear, goOn, savedYear, saveYear, sleepTo, somewhere, freePlay, week, bringHome, get air() { return air; }, folk, garaged, park, getOut, hello, hop, settleIn, set arrive(v) { arrive = v; }, explode, walkers, flyers, blasts, KIND, DUCKS, ducks, rides, room: (x, y) => { let e = 99, t = 99; for (const q of at(edges, x, y)) { const p = closest(x, y, q); e = Math.min(e, Math.hypot(x - p[0], y - p[1])); } near4(trunks, x, y, 6, o => { t = Math.min(t, Math.hypot(x - o.x, y - o.y) - o.r); }); return { kind: surface(x, y).kind, in: !!sectorAt(x, y) && odd(x, y), e, t }; }, cops, get chase() { return chase; }, get heat() { return heat; }, startChase, trouble, get ev() { return ev; }, startEvent, endEvent, extras, sparks, shells, get watching() { return watching; }, get seats() { return seats; }, get sirens() { return sirens; }, traffic, enter, tableFor, tintFor, showFound, driven, get shake() { return shake; }, tick: dt => { clock += dt; simulate(dt); follow(dt); }, get car() { return car; }, set car(v) { car = v; }, get surf() { return surf; }, cam, keys, place, garage, render, simulate, follow, surface, buildings, START, onRoad, newState: born, puffs, bits, things, live, stream, get all() { return [...live.values()].flatMap(S => S.all || []); }, settle: async (ms) => { const t0 = performance.now(); while (performance.now() - t0 < (ms || 20000)) { const p = driving ? car : focus || car; if (stream(p.x, p.y, 200) && ![...live.values()].some(S => S.state === 'load' || S.state === 'build')) break; await new Promise(r => setTimeout(r, 4)); } return performance.now() - t0; }, loose, get score() { return score; }, get boost() { return boost; }, set boost(v) { boost = v; }, get combo() { return combo; }, get pull() { return pull; }, get marks() { return markN; }, zoomTo: z => { zoom = z; snapView = true; }, turnTo: t => { turn = t; cam.a = t * Math.PI / 2; snapView = true; }, setCar: (id, c) => { carId = id; tint = c || [1, 1, 1]; }, traffic, strays, net, swap, callCar, knock, startJob, onDuty, get offDuty() { return offDuty; }, endJob, showJobs, sky, air, setSky, weatherNow, SURF, JOBS, router, get job() { return job; }, get result() { return result; }, get jobsOpen() { return jobsOpen; }, get near() { return near; }, get mine() { return mine; }, get riding() { return riding; }, get carId() { return carId; }, findRide };
})();
