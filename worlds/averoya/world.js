// Averøya rundt · Golden Hour Ride world kit v1, adapted from Starter hills.
import * as THREE from 'three';

import { track } from './track.js';
import { island, fjord } from './island.js';
import { roadside } from './roadside.js';
import { goldenHour } from './light.js';

export const name = 'Averøya rundt · Golden Hour';
export const route = track;
const SUN = new THREE.Vector3(-.48,.19,.86).normalize();
export const look = { sun: SUN.toArray(), sunColour: '#ffcc8c', sunStrength: 1.1, sky: '#dbddff', ground: '#a07a59', fog: '#d5c1bb', fogDensity: .00062, sounds: 'sea' };

export default async function build(kit) {
  const { scene, camera, renderer, road } = kit, rand = kit.random(7);
  renderer.toneMappingExposure = .91;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  camera.far = 5400; camera.updateProjectionMatrix();

  /* ---------- light and sky ---------- */
  const sun = new THREE.DirectionalLight(look.sunColour, 5.3);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.000055; sun.shadow.normalBias = .044;
  Object.assign(sun.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72, near: 1, far: 600 });
  scene.add(sun, sun.target, new THREE.HemisphereLight('#c3ddff', '#c5a57d', 1.24));
  scene.fog = new THREE.FogExp2(look.fog, look.fogDensity);

  /* ---------- the ground: hills, which flatten to meet the road ---------- */
  // a smooth noise, so the hills have no seams
  const perm = Array.from({ length: 512 }, () => 0), base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255];
  const grad = (h, x, y) => ((h & 1) ? -x : x) + ((h & 2) ? -y : y);
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  const noise = (x, y) => { const X = Math.floor(x) & 255, Y = Math.floor(y) & 255; x -= Math.floor(x); y -= Math.floor(y); const u = fade(x), v = fade(y), a = perm[X] + Y, b = perm[X + 1] + Y;
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(grad(perm[a], x, y), grad(perm[b], x - 1, y), u), THREE.MathUtils.lerp(grad(perm[a + 1], x, y - 1), grad(perm[b + 1], x - 1, y - 1), u), v); };
  const land = await island(kit, noise, SUN);
  goldenHour(kit,SUN,land.ridge);
  fjord(scene,land.coast);

  /* ---------- the road: a ribbon straight from the road's own points ---------- */
  const W = road.width, pose = road.at(0), steps = road.points.length;
  const cross = [[-5.1,-.8,0],[-W/2,.012,.08],[W/2,.012,.92],[5.1,-.8,1]];
  const rp = new Float32Array((steps+1)*12), ruv = new Float32Array((steps+1)*8), ri = new Uint32Array(steps*18);
  const junctions=new Float32Array((steps+1)*4);
  const repeats = Math.round(road.length/12);
  for (let i=0; i<=steps; i++) {
    road.at(i/steps*road.length,pose);
    for (let j=0; j<4; j++) {
      const [off,dy,u]=cross[j], a=i*4+j;
      rp[a*3]=pose.p.x+pose.r.x*off; rp[a*3+1]=pose.p.y+dy; rp[a*3+2]=pose.p.z+pose.r.z*off;
      if(j===0 || j===3) {
        const x=rp[a*3],z=rp[a*3+2];
        if(land.onWay(x,z)) {
          rp[a*3+1]=land.floor(x,z)-.015;
          junctions[a]=1;
        }
      }
      ruv[a*2]=u; ruv[a*2+1]=i/steps*repeats;
      if(i<steps && j<3) ri.set([a,a+1,a+4,a+1,a+5,a+4],i*18+j*6);
    }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position',new THREE.BufferAttribute(rp,3));
  rg.setAttribute('uv',new THREE.BufferAttribute(ruv,2));
  rg.setIndex(new THREE.BufferAttribute(ri,1)); rg.computeVertexNormals();
  // Worn paint, tyre bands and fine aggregate. Keep the grain continuous over the UV seam.
  const cv=document.createElement('canvas'); cv.width=1024; cv.height=1536;
  const g=cv.getContext('2d'), pixels=g.createImageData(cv.width,cv.height);
  for(let y=0;y<cv.height;y++) {
    const edge=83+noise(5,y/48)*7;
    for(let x=0;x<cv.width;x++) {
      const i=4*(y*cv.width+x), d=Math.min(x,1023-x), a=Math.abs(x-511.5);
      const grain=(rand()+rand()-1)*48, pit=rand()<.045;
      let v=86+grain+noise(x/28,y/32)*6+noise(x/85,y/128)*9;
      const gravel=d<edge+rand()*8; if(gravel) v+=22+grain;
      if(Math.abs(d-211)<53 || Math.abs(d-407)<49) v-=6;
      let r=gravel?v+9:v,b=gravel?v-13:v+2;
      // One 12 m repeat: a 3 m yellow centre dash, and white edge dashes of 3 m with 3 m gaps.
      // Houses draw from the same random sequence: keep the number of calls here unchanged.
      const edgeLine=!pit && Math.abs(d-107)<6.3+rand(), centreLine=!pit && !edgeLine && a<6+rand();
      if((edgeLine && y%768<384) || (centreLine && y<384)) {
        r=212+grain; v=(a<20?168:209)+grain; b=(a<20?60:192)+grain;
      }
      pixels.data[i]=r; pixels.data[i+1]=v; pixels.data[i+2]=b; pixels.data[i+3]=255;
    }
  }
  g.putImageData(pixels,0,0);
  const tex = new THREE.CanvasTexture(cv); tex.wrapT=THREE.RepeatWrapping; tex.colorSpace=THREE.SRGBColorSpace; tex.anisotropy=16;
  rg.setAttribute('junction',new THREE.BufferAttribute(junctions,1));
  const asphalt=new THREE.MeshStandardMaterial({map:tex,roughness:.89});
  asphalt.onBeforeCompile=shader=>{
    shader.vertexShader=`attribute float junction; varying float entry; varying vec2 plan;
      ${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nentry=junction; plan=position.xz;')}`;
    shader.fragmentShader=`varying float entry; varying vec2 plan;
      float hash(vec2 p){ p=fract(p*vec2(.1031,.1137)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*47.); }
      float worn(vec2 p){ vec2 i=floor(p),f=fract(p); f*=f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y); }
      ${shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        // Weathering in world space hides the texture repeat: stains, cracks and repaired strips.
        float stain=worn(plan*.045)*.6+worn(plan*.31)*.4;
        float close=1.-smoothstep(12.,60.,length(vViewPosition));
        float crackle=abs(worn(plan*.9)*.7+worn(plan*3.7)*.3-.5);
        float crack=(1.-smoothstep(.004,.016,crackle))*smoothstep(.6,.78,worn(plan*.07+40.))*close;
        float strip=floor(vMapUv.y/2.), inside=fract(vMapUv.y/2.), lot=hash(vec2(strip,7.));
        float lane=step(.5,hash(vec2(strip,19.))), x=mix(vMapUv.x,1.-vMapUv.x,lane);
        float patched=step(lot,.24)*step(.2,inside)*step(inside,.32+lot*1.8)*step(.15,x)*step(x,.47);
        diffuseColor.rgb*=(.76+.5*stain)*(1.-.24*patched)*(1.-.32*crack);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.08,.077,.074),smoothstep(.0,.6,entry));
        float chips=worn(plan*135.)-.5;
        diffuseColor.rgb*=1.+chips*.64*(1.-smoothstep(1.,6.,length(vViewPosition)));`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(.73+.18*stain+.08*patched+.13*chips*close,.55,1.);`)}`;
  };
  asphalt.customProgramCacheKey=()=>'asphalt-junction';
  const tarmac = new THREE.Mesh(rg,asphalt);
  tarmac.receiveShadow=true; scene.add(tarmac);

  const showDistricts = roadside(kit,land,rand,noise);
  // Aim the shadow map ahead of the rider, and move it in whole texels so edges do not crawl.
  const across=new THREE.Vector3(0,1,0).cross(SUN).normalize(), along=SUN.clone().cross(across), centre=new THREE.Vector3();
  const texel=144/sun.shadow.mapSize.x, snap=axis=>{const d=centre.dot(axis); centre.addScaledVector(axis,Math.round(d/texel)*texel-d);};
  kit.onFrame(() => {
    showDistricts(camera);
    camera.getWorldDirection(centre); centre.y=0; centre.setLength(42).add(camera.position);
    snap(across); snap(along);
    sun.target.position.copy(centre); sun.position.copy(centre).addScaledVector(SUN, 300);
  });
}
