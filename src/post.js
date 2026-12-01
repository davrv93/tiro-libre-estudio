// Posproceso de transmisión, pensado para ser barato: la escena se dibuja una vez en HDR (media precisión, MSAA x4)
// y luego todo trabaja a media resolución o menos.
// · Bloom por cadena de mips (filtro de 13 muestras al bajar, carpa 3×3 al subir): focos, vallas LED y flashes brillan.
// · Profundidad de campo de teleobjetivo: mezcla la imagen nítida con sus versiones a 1/2 y 1/4 según la profundidad.
// · Gradación: exposición, ACES, saturación, tono partido (sombras frías, luces cálidas), contraste, viñeta y grano.
// En calidad «ahorro» no se usa: la escena va directo a pantalla.
import { S } from './core.js';

const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

const DOWN = `uniform sampler2D tSrc;uniform vec2 uTexel;uniform float uPre,uThresh,uKnee;varying vec2 vUv;
vec3 s(vec2 o){return texture2D(tSrc,vUv+o*uTexel).rgb;}
void main(){
 vec3 a=s(vec2(-2.,2.)),b=s(vec2(0.,2.)),c=s(vec2(2.,2.)),d=s(vec2(-2.,0.)),e=s(vec2(0.)),f=s(vec2(2.,0.)),g=s(vec2(-2.,-2.)),h=s(vec2(0.,-2.)),i=s(vec2(2.,-2.));
 vec3 j=s(vec2(-1.,1.)),k=s(vec2(1.,1.)),l=s(vec2(-1.,-1.)),m=s(vec2(1.,-1.));
 vec3 col=e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125;
 if(uPre>.5){float br=max(col.r,max(col.g,col.b));float sf=clamp(br-uThresh+uKnee,0.,2.*uKnee);sf=sf*sf/(4.*uKnee+1e-4);col*=max(sf,br-uThresh)/max(br,1e-4);}
 gl_FragColor=vec4(min(col,vec3(48.)),1.);
}`;

const UP = `uniform sampler2D tSrc;uniform vec2 uTexel;uniform float uScale;varying vec2 vUv;
vec3 s(vec2 o){return texture2D(tSrc,vUv+o*uTexel).rgb;}
void main(){vec3 c=s(vec2(-1.,1.))+2.*s(vec2(0.,1.))+s(vec2(1.,1.))+2.*s(vec2(-1.,0.))+4.*s(vec2(0.))+2.*s(vec2(1.,0.))+s(vec2(-1.,-1.))+2.*s(vec2(0.,-1.))+s(vec2(1.,-1.));
 gl_FragColor=vec4(c*(uScale/16.),1.);}`;

const COMP = `uniform sampler2D tMain,tA1,tA2,tBloom,tDepth,tStreak;uniform float uStreak;uniform vec2 uRes;uniform float uNear,uFar,uFocus,uAp,uBloom,uExpo,uTime,uVig,uGrain,uSat,uCon,uCA;
uniform vec3 uShadow,uHigh;varying vec2 vUv;
float linZ(float d){float z=d*2.-1.;return 2.*uNear*uFar/(uFar+uNear-z*(uFar-uNear));}
vec3 rrt(vec3 v){vec3 a=v*(v+.0245786)-.000090537;vec3 b=v*(.983729*v+.4329510)+.238081;return a/b;}
vec3 aces(vec3 c){
 const mat3 I=mat3(vec3(.59719,.07600,.02840),vec3(.35458,.90834,.13383),vec3(.04823,.01566,.83777));
 const mat3 O=mat3(vec3(1.60475,-.10208,-.00327),vec3(-.53108,1.10813,-.07276),vec3(-.07367,-.00605,1.07602));
 c*=1./.6;c=I*c;c=rrt(c);c=O*c;return clamp(c,0.,1.);}
vec3 toSRGB(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float cocAt(vec2 uv){float z=linZ(texture2D(tDepth,uv).x);return clamp(uAp*abs(z-uFocus)/max(z,.1),0.,1.);}
void main(){
 vec2 uv=vUv,px=1./uRes;
 vec3 c=texture2D(tMain,uv).rgb;
 if(uCA>0.){vec2 d=(uv-.5)*uCA*px*2.;c.r=texture2D(tMain,uv+d).r;c.b=texture2D(tMain,uv-d).b;}
 if(uAp>.001){
  float coc=cocAt(uv);
  vec3 b1=texture2D(tA1,uv).rgb,b2=texture2D(tA2,uv).rgb;
  c=coc<.5?mix(c,b1,coc*2.):mix(b1,b2,coc*2.-1.);
 }
 c+=texture2D(tBloom,uv).rgb*uBloom;
 if(uStreak>0.){vec3 st=vec3(0.);for(int i=-7;i<=7;i++){float fi=float(i);st+=texture2D(tStreak,uv+vec2(fi*.018,0.)).rgb*exp(-abs(fi)*.28);}
  c+=max(st/5.5-.06,0.)*vec3(.55,.72,1.)*uStreak;}
 c=aces(c*uExpo);
 float L=dot(c,vec3(.2126,.7152,.0722));
 c=mix(vec3(L),c,uSat);
 c*=mix(uShadow,uHigh,smoothstep(.05,.6,L));
 vec2 q=uv-.5;q.x*=uRes.x/uRes.y;c*=clamp(1.-uVig*dot(q,q)*1.35,0.,1.);
 vec3 o=toSRGB(clamp(c,0.,1.));
 o=mix(o,o*o*(3.-2.*o),uCon);
 o+=(h12(uv*uRes+fract(uTime*7.31)*517.)-.5)*uGrain;
 gl_FragColor=vec4(o,1.);
}`;

export function makePost(renderer) {
  const THREE = S.THREE;
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new THREE.Mesh(tri), oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsScene = new THREE.Scene();
  quad.frustumCulled = false; fsScene.add(quad);
  const mat = (fs, u, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const down = mat(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uPre: { value: 0 }, uThresh: { value: 1.05 }, uKnee: { value: .55 } });
  const up = mat(UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uScale: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  const U = {
    tMain: { value: null }, tA1: { value: null }, tA2: { value: null }, tBloom: { value: null }, tDepth: { value: null }, tStreak: { value: null }, uStreak: { value: .5 },
    uRes: { value: new THREE.Vector2() }, uNear: { value: .1 }, uFar: { value: 900 }, uFocus: { value: 10 }, uAp: { value: 0 },
    uBloom: { value: .9 }, uExpo: { value: 1.18 }, uTime: { value: 0 }, uVig: { value: .32 }, uGrain: { value: .028 }, uSat: { value: 1.08 }, uCon: { value: .22 }, uCA: { value: .8 },
    uShadow: { value: new THREE.Vector3(.94, .99, 1.06) }, uHigh: { value: new THREE.Vector3(1.03, 1.0, .97) },
  };
  const comp = mat(COMP, U);

  const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  let main = null, A1, A2, B = [], W = 0, H = 0;
  const size = new THREE.Vector2();
  function ensure() {
    renderer.getDrawingBufferSize(size); const w = Math.max(2, size.x | 0), h = Math.max(2, size.y | 0);
    if (w === W && h === H && main) return; W = w; H = h;
    for (const t of [main, A1, A2, ...B]) t && t.dispose();
    main = rt(w, h, { samples: 4, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h) });
    A1 = rt(w >> 1, h >> 1); A2 = rt(w >> 2, h >> 2);
    B = [2, 3, 4, 5].map(s => rt(Math.max(1, w >> s), Math.max(1, h >> s)));
    for (const t of [A1, A2, ...B]) t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
    U.uRes.value.set(w, h);
  }
  function pass(m, target) { quad.material = m; renderer.setRenderTarget(target); renderer.render(fsScene, oc); }
  function downTo(src, dst, pre) { down.uniforms.tSrc.value = src.texture; down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height); down.uniforms.uPre.value = pre ? 1 : 0; renderer.autoClear = true; pass(down, dst); }

  const P = {
    enabled: true, U,
    render(scene, camera, o) {
      ensure();
      const ac = renderer.autoClear;
      renderer.setRenderTarget(main); renderer.clear(); renderer.render(scene, camera);
      downTo(main, A1, false); downTo(A1, A2, false);
      downTo(A1, B[0], true); for (let i = 1; i < B.length; i++) downTo(B[i - 1], B[i], false);
      renderer.autoClear = false;
      for (let i = B.length - 1; i > 0; i--) { up.uniforms.tSrc.value = B[i].texture; up.uniforms.uTexel.value.set(1 / B[i].width, 1 / B[i].height); up.uniforms.uScale.value = .85; pass(up, B[i - 1]); }
      renderer.autoClear = true;
      Object.assign(U.uNear, { value: camera.near }); U.uFar.value = camera.far;
      U.tMain.value = main.texture; U.tDepth.value = main.depthTexture; U.tA1.value = A1.texture; U.tA2.value = A2.texture; U.tBloom.value = B[0].texture; U.tStreak.value = B[2].texture;
      U.uFocus.value = o.focus; U.uAp.value = o.aperture; U.uTime.value = o.time;
      pass(comp, null);
      renderer.autoClear = ac;
    },
    dispose() { for (const t of [main, A1, A2, ...B]) t && t.dispose(); main = null; W = H = 0; },
  };
  return P;
}
