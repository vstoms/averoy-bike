import * as THREE from 'three';

import {waterGLSL, waterUniforms} from './light.js';
import {terrainCells, roadCells} from './districts.js';
import { roadworks } from './earthworks.js';

// Kartverket NHM DTM 1 (CC BY 4.0) + © OpenStreetMap contributors (ODbL).
// Forest and farmland: SR16 and AR50 (NLOD 1.0). Kilde: NIBIO.
// Only the distant horizon beyond the survey uses AWS Terrain Tiles (Mapzen)
// and OpenFreeMap. RG = height in eighths of a metre + 64, B = land cover.
const key = (x,z) => x*4096+z;
const districts = cells => new Map(cells.map(([x,z],i)=>[key(x,z),i]));

async function readAtlas(kit,file) {
  const image=new Image(); image.src=kit.file(file); await image.decode();
  const cv=document.createElement('canvas'); cv.width=image.width; cv.height=image.height;
  const ctx=cv.getContext('2d'); ctx.drawImage(image,0,0);
  return ctx.getImageData(0,0,cv.width,cv.height);
}

// Roads are painted onto the same triangles as the surveyed slopes, never
// floating ribbons. Keep their one-channel rasters for clearing the verges too.
async function lanes(kit) {
  const cells=districts(roadCells), textures=[];
  for(let page=0; page*16<roadCells.length; page++) {
    const {data,width,height}=await readAtlas(kit,`lanes${page}.png`);
    const gray=new Uint8Array(width*height);
    for(let i=0;i<gray.length;i++) gray[i]=data[i*4];
    const map=new THREE.DataTexture(gray,width,height,THREE.RedFormat);
    map.magFilter=map.minFilter=THREE.LinearFilter; map.needsUpdate=true;
    textures.push(map);
  }
  function onWay(x,z) {
    const a=Math.floor(x/512), b=Math.floor(z/512), i=cells.get(key(a,b));
    if(i===undefined) return false;
    const u=(i%4)*512+Math.floor(x)-a*512, v=((i>>2)%4)*512+Math.floor(z)-b*512;
    return textures[i>>4].image.data[v*2048+u]!==0;
  }
  return {cells,textures,onWay};
}
export async function island(kit, noise, sun) {
  const { scene, road } = kit;
  const [cv,{data:detail},ways]=await Promise.all([readAtlas(kit,'relief.png'),readAtlas(kit,'detail.png'),lanes(kit)]);
  const data=cv.data, cells=districts(terrainCells);
  const index = (x,z) => ((z + 720) * 1920 + x + 960) * 4;
  const height = i => data[i]*32 + data[i+1]/8 - 8;
  function sample(x,z) {
    const u=Math.round(x/4), v=Math.round(z/4), i=cells.get(key(u>>6,v>>6));
    if(i===undefined) return -1;
    return (((i>>5)*64+(v&63))*2048+(i&31)*64+(u&63))*4;
  }
  function cover(x,z) {
    const i=sample(x,z);
    return i<0 ? data[index(Math.round(x/16),Math.round(z/16))+2] : detail[i+2];
  }
  const {lerp, smoothstep} = THREE.MathUtils;
  // Sweep the survey from south to north. Each row inherits the height of
  // the ridge towards the evening sun, minus the light's rise over one cell.
  const rim=new Float32Array(cv.width*cv.height);
  const east=-sun.x/sun.z, rise=16*sun.y/sun.z;
  for(let row=cv.height-1;row>=0;row--) {
    for(let col=0;col<cv.width;col++) {
      const i=row*cv.width+col, j=i+cv.width;
      const incoming=row===cv.height-1 || !col ? 0 : lerp(rim[j],rim[j-1],east)-rise;
      rim[i]=Math.max(height(4*i),incoming);
    }
  }
  const ridge=new THREE.DataTexture(Uint8Array.from(rim,y=>Math.max(0,Math.min(255,Math.round(y/4)))),cv.width,cv.height,THREE.RedFormat);
  ridge.magFilter=ridge.minFilter=THREE.LinearFilter;
  ridge.needsUpdate=true;
  // Land spread one cell out to sea, so the water can pale over the shallows.
  const shelf=new Uint8Array(cv.width*cv.height);
  for(let row=1;row<cv.height-1;row++) for(let col=1;col<cv.width-1;col++) {
    let sum=0;
    for(let j=-1;j<=1;j++) for(let i=-1;i<=1;i++) if(data[((row+j)*cv.width+col+i)*4+2]!==4) sum++;
    shelf[row*cv.width+col]=sum*28;
  }
  const coast=new THREE.DataTexture(shelf,cv.width,cv.height,THREE.RedFormat);
  coast.magFilter=coast.minFilter=THREE.LinearFilter; coast.needsUpdate=true;
  // Breakwaters and skerries at the sea's edge share the lakes' code. A real lake is
  // a body of water of its own: one that never touches the sea, or a large one.
  const lakes=new Uint8Array(cv.width*cv.height), seen=new Uint8Array(cv.width*cv.height);
  for(let i=0;i<seen.length;i++) {
    if(seen[i] || data[i*4+2]!==5) continue;
    const body=[i]; let salt=false; seen[i]=1;
    for(let k=0;k<body.length;k++) for(const step of [-1,1,-cv.width,cv.width]) {
      const n=body[k]+step, type=data[n*4+2];
      if(type===4) salt=true;
      if(type===5 && !seen[n]) { seen[n]=1; body.push(n); }
    }
    if(!salt || body.length>60) for(const n of body) lakes[n]=1;
  }
  // The 4 m survey resolves shores between the 16 m cells, so accept a neighbour too.
  function tarn(x,z) {
    const u=Math.round(x/16)+960,v=Math.round(z/16)+720;
    for(let j=-1;j<=1;j++) for(let i=-1;i<=1;i++) if(lakes[(v+j)*cv.width+u+i]) return true;
    return false;
  }
  function relief(x,z) {
    const fineIndex=sample(x,z);
    if(fineIndex>=0) return detail[fineIndex]*32+detail[fineIndex+1]/8-8;
    const u = x/16, v = z/16, a = Math.floor(u), b = Math.floor(v), i = index(a,b), j = i+7680;
    return lerp(lerp(height(i),height(i+4),u-a),lerp(height(j),height(j+4),u-a),v-b);
  }

  // Mark only cells within reach of the road. The kit's distant near() fallback scans the loop.
  const fine = new Set(), close = new Set();
  for (const p of road.points) {
    for (const dx of [-80,0,80]) for (const dz of [-80,0,80]) fine.add(key(Math.floor((p.x+dx)/512),Math.floor((p.z+dz)/512)));
    close.add(key(Math.floor(p.x/64), Math.floor(p.z/64)));
  }
  function nearby(x,z) {
    const a = Math.floor(x/64), b = Math.floor(z/64);
    for(let i=a-1;i<=a+1;i++) for(let j=b-1;j<=b+1;j++) if(close.has(key(i,j))) return road.near(x,z);
    return null;
  }
  const pose = road.at(0), works=roadworks(road);
  function ground(x,z) {
    const n = nearby(x,z), y = relief(x,z);
    if (!n || n.d >= 60) return y;
    road.at(n.s,pose);
    const {p,t} = pose;
    const grade = p.y + ((x-p.x)*t.x+(z-p.z)*t.z)*t.y;
    // Lakes stay level: they meet the road with a short bank instead of a long ramp.
    const depth=works.drop(n);
    const bank=depth && !ways.onWay(x,z) ? depth*smoothstep(n.d,pose.width/2+.8,pose.width/2+5) : 0;
    return lerp(grade-.42-bank, y, cover(x,z)===5 ? smoothstep(n.d,8,17) : smoothstep(n.d,10,40));
  }
  const turf=document.createElement('canvas'); turf.width=turf.height=512;
  const brush=turf.getContext('2d'), rand=kit.random(130), pixels=brush.createImageData(512,512);
  for(let y=0;y<512;y++) for(let x=0;x<512;x++) {
    const i=(y*512+x)*4;
    const v=185+rand()*58+noise(x/45,y/45)*44+noise(x/9,y/9)*48+noise(x/2,y/2)*38;
    pixels.data[i]=v; pixels.data[i+1]=v; pixels.data[i+2]=v; pixels.data[i+3]=255;
  }
  brush.putImageData(pixels,0,0);
  const map=new THREE.CanvasTexture(turf); map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.anisotropy=4; map.colorSpace=THREE.SRGBColorSpace;
  function landscape(lanes) {
    const mat = new THREE.MeshLambertMaterial({vertexColors:true,map});
    mat.onBeforeCompile=shader=>{
    if(lanes) shader.uniforms.lanes={value:lanes};
    Object.assign(shader.uniforms,waterUniforms);
    shader.vertexShader=`varying vec3 landPosition; attribute vec2 wet; varying vec2 shore;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      landPosition=position; shore=wet;
    `);
    shader.fragmentShader=`varying vec3 landPosition; varying vec2 shore;
    ${waterGLSL}
    ${lanes?'uniform sampler2D lanes;':''}
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 w=landPosition.xz;
      float patchiness=texture2D(map,w/77.).r;
      float grain=texture2D(map,mat2(.8,-.6,.6,.8)*w/3.6).r;
      float turf=texture2D(map,w/17.).r;
      float detail=mix(grain,turf,.4+.6*smoothstep(12.,95.,length(landPosition-cameraPosition)));
      diffuseColor.rgb*=mix(.46,1.15,detail)*(.62+.65*patchiness);
      float crag=smoothstep(145.,385.,landPosition.y+105.*(patchiness-.5));
      float stratum=texture2D(map,vec2((w.x+w.y)*.008,landPosition.y*.052+.16*turf)).r;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.22,.205,.19)*(.24+stratum)*(.48+patchiness),crag);
    `);
    // Bare rock along the tide line, then weed, then a lapping edge of foam. Lakes get a muddy rim.
    shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`
      if(shore.x>.001) {
        float ragged=landPosition.y+(turf-.5)*.5+(grain-.5)*.25;
        vec3 bank=vec3(.30,.285,.26)*(.45+.95*grain);
        bank=mix(vec3(.052,.047,.022)*(.6+grain),bank,smoothstep(.12,.42,ragged));
        diffuseColor.rgb=mix(diffuseColor.rgb,bank,smoothstep(.02,.22,shore.x+(patchiness-.5)*.2));
        float lap=.045+.035*sin(clock*.9+w.x*.13+w.y*.09)+.05*(grain-.5);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.76,.72),(1.-smoothstep(lap,lap+.05,landPosition.y))*.8);
      }
      float reach=shore.y+(turf-.5)*.16;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.07,.042)*(.6+.8*grain),smoothstep(.12,.42,reach));
    `).replace('#include <opaque_fragment>',`
      // Only level ground holds water; the banks around it stay earth.
      if(shore.y>.3) {
        float level=smoothstep(.95,.99,dot(normal,mat3(viewMatrix)*vec3(0.,1.,0.)));
        vec3 tarn=water(landPosition,normalize(cameraPosition-landPosition),1.-smoothstep(.5,1.,shore.y),.17);
        outgoingLight=mix(outgoingLight,tarn,level*smoothstep(.48,.54,reach));
      }
      #include <opaque_fragment>
    `);
    if(lanes) shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float lane=texture2D(lanes,vMapUv).r;
      vec3 surface=mix(vec3(.25,.185,.115),vec3(.081,.077,.074),smoothstep(.43,.72,lane));
      diffuseColor.rgb=mix(diffuseColor.rgb,surface*(.59+.6*grain),smoothstep(.035,.34,lane));
    `);
    };
    mat.customProgramCacheKey=()=>lanes?'island-lanes':'island-turf';
    return mat;
  }
  const mat=landscape(null), mapped=ways.textures.map(landscape);
  const palette = ['#9c9a58','#656a3b','#93a350','#94794a','#596e64','#5d5a3c'].map(s=>new THREE.Color(s));
  const rock = new THREE.Color('#8d9088'), c = new THREE.Color();
  const tiles = new Map();
  for(let a=-29;a<29;a++) for(let b=-22;b<22;b++) {
    const detailed = fine.has(key(a,b)), count = detailed ? 128 : 16;
    const page=ways.cells.get(key(a,b));
    const geo = new THREE.PlaneGeometry(512,512,count,count).rotateX(-Math.PI/2);
    const pos = geo.attributes.position, colors = new THREE.BufferAttribute(new Float32Array(pos.count*3),3), wet = new Float32Array(pos.count*2);
    const x0=a*512, z0=b*512;
    for(let i=0;i<pos.count;i++) {
      const u=pos.getX(i)+256, v=pos.getZ(i)+256, x=x0+u, z=z0+v;
      let y = detailed ? ground(x,z) : relief(x,z);
      const step=512/count;
      let type=cover(x,z);
      if(type===5 && !tarn(x,z)) type=0;
      if(type===4) wet[i*2]=1; else if(type===5 && (!detailed || Math.abs(y-relief(x,z))<.4)) wet[i*2+1]=1;
      // Let the sea bed shelve for one step, so the shore has some width.
      if(detailed && type===4 && y<-1 && (cover(x+step,z)!==4 || cover(x-step,z)!==4 || cover(x,z+step)!==4 || cover(x,z-step)!==4)) y=-.6;
      // Match the coarser neighbour's straight edges.
      if(detailed && (u===0 || u===512) && !fine.has(key(a+(u?1:-1),b))) y=lerp(relief(x,z-v%32),relief(x,z-v%32+32),v%32/32);
      if(detailed && (v===0 || v===512) && !fine.has(key(a,b+(v?1:-1)))) y=lerp(relief(x-u%32,z),relief(x-u%32+32,z),u%32/32);
      pos.setXYZ(i,x,y,z);
      if(page!==undefined) geo.attributes.uv.setXY(i,((page%4)*512+.5+u*511/512)/2048,
        (((page>>2)%4)*512+.5+v*511/512)/2048);
      c.copy(palette[type]).lerp(rock,smoothstep(y+noise(x/100,z/100)*70,180,410));
      c.multiplyScalar(.94+noise(x/70,z/70)*.31+noise(x/19,z/19)*.14);
      colors.setXYZ(i,c.r,c.g,c.b);
    }
    geo.setAttribute('color',colors); geo.setAttribute('wet',new THREE.BufferAttribute(wet,2)); geo.computeVertexNormals();
    const tile = new THREE.Mesh(geo,page===undefined?mat:mapped[page>>4]);
    tile.receiveShadow=detailed; scene.add(tile);
    tiles.set(key(a,b),{pos,count});
  }
  // Seat every foundation and trunk on the actual terrain triangles, not the raw DEM.
  function floor(x,z) {
    const a=Math.floor(x/512), b=Math.floor(z/512), {pos,count}=tiles.get(key(a,b));
    const u=(x/512-a)*count,v=(z/512-b)*count, i=Math.floor(u)+Math.floor(v)*(count+1), j=i+count+1;
    const f=u%1,g=v%1;
    return f+g<1 ? pos.getY(i)*(1-f-g)+pos.getY(i+1)*f+pos.getY(j)*g : pos.getY(j+1)*(f+g-1)+pos.getY(i+1)*(1-g)+pos.getY(j)*(1-f);
  }
  return {cover, floor, nearby, ridge, coast, works, turf:map, onWay:ways.onWay};
}

export function fjord(scene,coast) {
  const material = new THREE.ShaderMaterial({
    uniforms:{...waterUniforms,coast:{value:coast},density:{value:scene.fog.density}},
    vertexShader:`varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec3 v; uniform float density; uniform sampler2D coast;
    ${waterGLSL}
    void main(){
      vec3 eye=cameraPosition-v; float d=length(eye); eye/=d;
      float shallow=smoothstep(.08,.62,texture2D(coast,(v.xz/16.+vec2(960.5,720.5))/vec2(1920.,1440.)).r);
      vec3 col=water(v,eye,shallow,mix(.42,.2,shallow));
      gl_FragColor=vec4(mix(col,haze,1.-exp(-d*d*density*density)),1.);
      #include <colorspace_fragment>
    }`
  });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(36000,30000).rotateX(-Math.PI/2),material));
}
