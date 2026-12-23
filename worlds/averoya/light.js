import * as THREE from 'three';
import {foliageEdge} from './foliage.js';

// A repeating field shared by the clouds and their softer reflections on the fjord.
function weather(rand) {
  const n=512, field=new Float32Array(n*n);
  for(let cells=8;cells<=256;cells*=2) {
    const grid=Float32Array.from({length:cells*cells},rand);
    const weight=Math.pow(8/cells,.73);
    for(let y=0;y<n;y++) {
      const v=y*cells/n, j=Math.floor(v), b=(j+1)%cells, fy=THREE.MathUtils.smoothstep(v-j,0,1);
      for(let x=0;x<n;x++) {
        const u=x*cells/n, i=Math.floor(u), a=(i+1)%cells, fx=THREE.MathUtils.smoothstep(u-i,0,1);
        const lo=grid[j*cells+i]*(1-fx)+grid[j*cells+a]*fx;
        const hi=grid[b*cells+i]*(1-fx)+grid[b*cells+a]*fx;
        field[y*n+x]+=weight*(lo*(1-fy)+hi*fy-.5);
      }
    }
  }
  return {n,field};
}

function cirrus(rand) {
  const {n,field}=weather(rand);
  return repeating(Uint8Array.from(field,v=>THREE.MathUtils.clamp(128+v*136,0,255)),n,THREE.RedFormat);
}

// The slope of the same kind of field, for ripples. Mipmaps calm it with distance.
function ripple(rand) {
  const {n,field}=weather(rand), pixels=new Uint8Array(n*n*4);
  const at=(x,y)=>field[((y+n)%n)*n+(x+n)%n];
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const i=(y*n+x)*4;
    pixels[i]=THREE.MathUtils.clamp(128+(at(x+1,y)-at(x-1,y))*520,0,255);
    pixels[i+1]=THREE.MathUtils.clamp(128+(at(x,y+1)-at(x,y-1))*520,0,255);
    pixels[i+3]=255;
  }
  return repeating(pixels,n,THREE.RGBAFormat);
}

function repeating(pixels,n,format) {
  const map=new THREE.DataTexture(pixels,n,n,format);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true; map.minFilter=THREE.LinearMipmapLinearFilter; map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

 // The sky, its reflection and the shade on the ground drift together.
const cloudGLSL=`
  uniform sampler2D clouds;
  uniform float clock;
  vec2 wind(){ return clock*vec2(.00043,.00008); }
  vec2 cloudUV(vec3 d){ return d.xz*vec2(.093,.23)/(max(d.y,0.)+.12)+wind(); }`;

// One water for the fjord and the lakes. The uniforms are filled in by goldenHour.
export const waterUniforms={clouds:{value:null},ripples:{value:null},clock:{value:0},sun:{value:null},haze:{value:null}};
export const waterGLSL=`
  ${cloudGLSL}
  uniform sampler2D ripples; uniform vec3 sun,haze;
  vec3 heavens(vec3 d){
    vec3 blue=mix(haze,vec3(.082,.165,.38),1.-exp(-d.y*3.7));
    vec2 uv=cloudUV(d);
    float cloud=smoothstep(.43,.78,texture2D(clouds,uv).r)*smoothstep(.025,.24,d.y);
    float a=max(dot(d,sun),0.);
    return mix(blue,mix(vec3(.62,.46,.42),vec3(1.5,.98,.62),a*a),cloud*.5)+vec3(1.,.57,.26)*.5*pow(a,7.);
  }
  vec3 water(vec3 p,vec3 eye,float shallow,float swell){
    vec2 q=p.xz;
    vec2 r=(texture2D(ripples,mat2(.8,.6,-.6,.8)*q/5.3+clock*vec2(.034,.021)).rg-.5)*.8
      +(texture2D(ripples,mat2(.39,-.92,.92,.39)*q/19.+clock*vec2(-.012,.017)).rg-.5)*1.1
      +(texture2D(ripples,mat2(.95,.31,-.31,.95)*q/61.+clock*vec2(.004,-.003)).rg-.5)*1.3;
    vec3 n=normalize(vec3(r.x*swell,1.,r.y*swell));
    float fresnel=.02+.66*pow(1.-max(dot(n,eye),0.),4.);
    vec3 view=reflect(-eye,n), up=normalize(vec3(view.x,abs(view.y)+.13,view.z));
    vec3 body=mix(vec3(.009,.063,.091),vec3(.039,.135,.124),shallow);
    float a=max(dot(view,sun),0.);
    float spark=1.7*pow(a,130.)+13.*pow(a,1350.);
    return mix(body,heavens(up),fresnel*.86)+vec3(1.,.66,.33)*spark;
  }`;

export function goldenHour(kit, sun, ridge) {
  const {scene, camera, renderer} = kit;
  const clouds={value:cirrus(kit.random(241))}, clock=waterUniforms.clock;
  Object.assign(waterUniforms,{clouds,ripples:{value:ripple(kit.random(77))},sun:{value:sun},haze:{value:scene.fog.color}});
  kit.onFrame((state,dt)=>{clock.value+=dt;});
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4900,40,24), new THREE.ShaderMaterial({
    side:THREE.BackSide, depthWrite:false,
    uniforms:{sun:{value:sun}, haze:{value:scene.fog.color},clouds,clock},
    vertexShader:`varying vec3 dir;
      void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 dir; uniform vec3 sun,haze;
      ${cloudGLSL}
      void main(){
        vec3 d=normalize(dir);
        float h=max(d.y,0.), a=max(dot(d,sun),0.);
        vec3 blue=mix(haze,vec3(.045,.152,.34),1.-exp(-h*4.8));
        vec2 uv=cloudUV(d);
        float curl=texture2D(clouds,uv*.62).r;
        float wisps=texture2D(clouds,uv+vec2(.06,.14)*curl).r;
        float veil=texture2D(clouds,uv*2.6+wind()).r;
        float cloud=smoothstep(.46,.82,wisps*.78+veil*.22)*smoothstep(.025,.24,h);
        vec3 tint=mix(vec3(.86,.61,.55),vec3(1.92,1.21,.73),a*a);
        float rim=wisps-texture2D(clouds,uv+vec2(.06,.14)*curl+sun.xz*.012).r;
        blue=mix(blue,tint*(.49+veil*.73+rim*.95),cloud*.68);
        vec3 light=vec3(1.,.53,.21)*(.46*pow(a,7.)+1.24*pow(a,52.)+3.*pow(a,820.));
        light+=vec3(18.,14.,10.)*smoothstep(.99980,.99991,a);
        gl_FragColor=vec4(blue+light,1.);
      }`
  }));
  sky.renderOrder=10; /* last, so hidden sky is never shaded */ scene.add(sky);

  // Keep highlights in linear colour until the final pass. Sample the sun through
  // the rendered scene, so a tree trunk or hill really does cut off the flare.
  const hdr=renderer.extensions.has('EXT_color_buffer_float');
  const frame=new THREE.WebGLRenderTarget(1,1,{type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType,samples:4});
  // Step anti-aliasing down (4, 2, off) if this computer falls below 30 fps for sustained periods.
  let slow=0, settled=-4;
  kit.onFrame((state,dt)=>{
    if(!frame.samples || dt>=.1) return;
    settled+=dt; if(settled<0) return;
    slow+=((dt>1/30?1:0)-slow)*Math.min(1,dt*.7);
    if(slow>.6) {
      frame.samples=frame.samples>2?2:0; frame.dispose();
      foliageEdge.value=frame.samples?.05:.5;
      slow=0; settled=-3;
    }
  });
  const size=new THREE.Vector2(), screenSun=new THREE.Vector3();
  frame.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
  const mist=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false});
  const air=new THREE.Scene();
  const lens=new THREE.Scene(), ortho=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const quad=new THREE.PlaneGeometry(2,2);
  const vertexShader=`varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }`;
  const depthGL=`
    uniform sampler2D depths;
    uniform vec2 clip;
    float metres(vec2 uv){
      float z=texture2D(depths,uv).r;
      return clip.x/(1.-z*(1.-clip.x/clip.y));
    }`;
  const shared={size:{value:size},source:{value:screenSun},depths:{value:frame.depthTexture},
    clip:{value:new THREE.Vector2(camera.near,camera.far)}};
  // Integrate sunlit gaps in the canopy at half resolution. Opposing short
  // samples cancel on a flat road but darken the join between a trunk and turf.
  air.add(new THREE.Mesh(quad,new THREE.ShaderMaterial({
    uniforms:shared,depthTest:false,depthWrite:false,vertexShader,
    fragmentShader:`varying vec2 v; uniform vec2 size; uniform vec3 source;
      ${depthGL}
      void main(){
        float d=metres(v), occ=0., rays=0.;
        float jitter=fract(dot(gl_FragCoord.xy,vec2(.75488,.56984)));
        if(d<80.){
          vec2 stepUV=clamp(size.y*.24/d,2.,23.)/size;
          for(int i=0;i<12;i++){
            float angle=(float(i)+jitter)*.2618;
            vec2 dv=vec2(cos(angle),sin(angle))*stepUV;
            vec2 gaps=d-vec2(metres(v+dv),metres(v-dv));
            vec2 slope=clamp(gaps/(abs(gaps)+.29),-1.,1.);
            occ+=max(0.,slope.x+slope.y-.09)*.047;
          }
        }
        if(source.z>.35){
          vec2 delta=source.xy-v;
          float reach=1.-smoothstep(.12,.78,length(delta*vec2(size.x/size.y,1.)));
          if(reach>0.){
            for(int i=0;i<64;i++){
              float f=(float(i)+jitter)/64.;
              vec2 q=v+delta*f*.87;
              float openSky=smoothstep(140.,640.,metres(q));
              rays+=openSky*(1.-f)*.03077;
            }
            rays*=reach*smoothstep(.35,.7,source.z);
          }
        }
        gl_FragColor=vec4(occ,rays,0.,1.);
      }`
  })));
  const finish=new THREE.ShaderMaterial({
    uniforms:{...shared,picture:{value:frame.texture},air:{value:mist.texture},threshold:{value:hdr?3.5:.89},
      clouds,clock,sun:{value:sun},ridge:{value:ridge},world:{value:camera.matrixWorld},lensInverse:{value:camera.projectionMatrixInverse}},
    depthTest:false,depthWrite:false,
    vertexShader,
    fragmentShader:`varying vec2 v; uniform sampler2D picture,air; uniform vec2 size; uniform vec3 source; uniform float threshold;
      uniform mat4 world,lensInverse;
      uniform sampler2D ridge; uniform vec3 sun;
      ${cloudGLSL}
      ${depthGL}
      void main(){
        vec3 col=texture2D(picture,v).rgb;
        vec2 atmosphere=texture2D(air,v).rg;
        float dist=metres(v);
        if(dist<2850.){
          vec3 ray=(lensInverse*vec4(v*2.-1.,-1.,1.)).xyz;
          vec3 point=(world*vec4(ray*(-dist/ray.z),1.)).xyz;
          float crest=texture2D(ridge,(point.xz/16.+vec2(960.5,720.5))/vec2(1920.,1440.)).r*1020.;
          // Project along the low sun onto a 600 m cloud deck. Soft mip levels
          // keep the shadows broad and avoid sampling across depth edges.
          vec2 offset=(point.xz*sun.y-point.y*sun.xz)/600.;
          vec2 uv=cloudUV(sun+vec3(offset.x,0.,offset.y));
          float field=textureLod(clouds,uv,3.).r*.4+textureLod(clouds,uv*2.6+wind(),2.5).r*.6;
          float cloud=.66*smoothstep(.46,.68,field);
          float shade=max(cloud,smoothstep(8.,32.,crest-point.y))*(1.-smoothstep(750.,2850.,dist));
          col*=mix(vec3(1.),vec3(.54,.64,.81),shade);
        }
        col*=1.-.54*atmosphere.r;
        col+=vec3(1.,.56,.25)*atmosphere.g*.22*smoothstep(2.,55.,dist);
        vec2 q=(v-.5)*vec2(size.x/size.y,1.);
        if(source.z>0. && all(greaterThan(source.xy,vec2(0.))) && all(lessThan(source.xy,vec2(1.)))) {
          vec2 p=(v-source.xy)*vec2(size.x/size.y,1.);
          float strength=0.;
          for(int i=-2;i<=2;i++) {
            float l=texture2D(picture,source.xy+vec2(float(i)*.002,0.)).g;
            strength+=.2*smoothstep(threshold,threshold*1.1,l);
          }
          float halo=.17*exp(-length(p)*5.)+.52*exp(-length(p)*24.);
          float streak=.46*exp(-abs(p.y)*78.-abs(p.x)*7.);
          col+=vec3(1.,.58,.29)*(halo+streak)*strength;
        }
        col*=1.-.21*smoothstep(.18,1.24,length(q));
        col+=vec3(.003,.005,.008)*exp(-5.*col.g);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        gl_FragColor.rgb+=(grain-.5)*.007;
      }`
  });
  lens.add(new THREE.Mesh(quad,finish));
  kit.setRender(()=>{
    renderer.getDrawingBufferSize(size);
    frame.setSize(size.x,size.y);
    sky.position.copy(camera.position);
    renderer.setRenderTarget(frame); renderer.render(scene,camera);
    screenSun.copy(sun).transformDirection(camera.matrixWorldInverse);
    const facing=-screenSun.z;
    if(facing>0) screenSun.applyMatrix4(camera.projectionMatrix).multiplyScalar(.5).addScalar(.5);
    screenSun.z=facing;
    mist.setSize(Math.ceil(size.x/2),Math.ceil(size.y/2));
    renderer.setRenderTarget(mist); renderer.render(air,ortho);
    renderer.setRenderTarget(null); renderer.render(lens,ortho);
  });
}
