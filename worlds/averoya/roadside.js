import * as THREE from 'three';
import { village } from './buildings.js';
import { foliage } from './foliage.js';
import { props } from './props.js';
import { equipment } from './road-equipment.js';
import { structures } from './earthworks.js';
import { drainage } from './drainage.js';
import { trailMarks } from './trails.js';
import { autumnAir } from './autumn-air.js';

export function roadside(kit, land, rand, noise, crowns) {
  const clock={value:0}; kit.onFrame((state,dt)=>{clock.value+=dt;});
  const air=autumnAir(kit,clock);
  const {scene,road}=kit, {floor,cover,nearby}=land;
  const box=new THREE.BoxGeometry(), stone=new THREE.DodecahedronGeometry(1), spire=new THREE.ConeGeometry(1,1,8);
  const mat=new THREE.MeshLambertMaterial({flatShading:true});
  const {materials,trunk,bark,pine,pineNear,spruce,spruceNear,birch,birchNear,grass,scrub}=foliage(kit.random(914),clock);
  const transform=new THREE.Object3D(), tint=new THREE.Color(), groups=new Map();
  // Batch by district and geometry so only nearby stretches are drawn.
  const wild=new Set([stone,trunk,bark,pine,pineNear,spruce,spruceNear,birch,birchNear,scrub]);
  let blocked=()=>false;
  function add(shape,x,y,z,w,h,d,color,yaw=0,tilt=0,range=1450,slope=null) {
    if(wild.has(shape) && blocked(x,z)) return;
    if(shape===birchNear && h>4) air.birch(x,y,z,w,h);
    const size=range<160?64:512, id=[Math.floor(x/size),Math.floor(z/size),shape.id,range].join(':');
    let batch=groups.get(id);
    if(!batch) groups.set(id,batch={shape,range,matrices:[],colors:[]});
    transform.position.set(x,y,z); transform.rotation.set(tilt,yaw,0,'YXZ'); transform.scale.set(w,h,d); transform.updateMatrix();
    if(slope) {
      // Shear the clump so its foot follows the hillside while the blades stay upright.
      const e=transform.matrix.elements;
      e[1]+=slope[0]*e[0]+slope[1]*e[2]; e[9]+=slope[0]*e[8]+slope[1]*e[10];
    }
    transform.matrix.toArray(batch.matrices,batch.matrices.length); tint.set(color).toArray(batch.colors,batch.colors.length);
  }
  const pick=list=>list[Math.floor(rand()*list.length)];
  const timber='#644533';
  const plots=new Map(), cell=(x,z)=>Math.floor(x/32)*4096+Math.floor(z/32);
  function occupied(x,z,r) {
    const plotsHere=plots.get(cell(x,z));
    return land.onWay(x,z) || (plotsHere && plotsHere.some(p=>(x-p.x)**2+(z-p.z)**2<(r+p.r)**2));
  }
  village(scene,land,add,box,spire,pick,plots,cell,air.chimney);
  function reserve(x,z,r) {
    const plot={x,z,r}, reach=r+3;
    for(let i=Math.floor((x-reach)/32);i<=Math.floor((x+reach)/32);i++) {
      for(let j=Math.floor((z-reach)/32);j<=Math.floor((z+reach)/32);j++) {
        const key=cell(i*32,j*32);
        if(!plots.has(key)) plots.set(key,[]);
        plots.get(key).push(plot);
      }
    }
  }
  // Reserve paved bus bays and shelters before placing verge markers and lights.
  const extras=props(kit,land,add,occupied,materials,reserve);
  equipment(road,land,add,box,occupied,reserve);
  structures(kit,land,add,box,reserve,extras.layers,noise);
  drainage(road,land,add,box,occupied,reserve,materials);
  blocked=extras.blocked;
  // Red blazes indicate marked walking routes, not surveyed sign locations.
  for(const [x,z] of trailMarks) {
    if(occupied(x,z,.4) || cover(x,z)>=4) continue;
    const y=floor(x,z);
    add(box,x,y+.54,z,.13,1.28,.13,timber,0,0,245);
    add(box,x,y+1.21,z,.14,.19,.14,'#c53221',0,0,245);
    reserve(x,z,.35);
  }

  const pose=road.at(0);
  // Kartverket DOM crown peaks, thinned with distance from the route. NIBIO
  // SR16 maps dominant stands, not individual trees. Use birch for garden
  // trees outside mapped stands as well as the broadleaf class.
  for(let i=0;i<crowns.byteLength;i+=6) {
    const x=crowns.getInt16(i,true)/2, z=crowns.getInt16(i+2,true)/2;
    if(cover(x,z)>=4 || occupied(x,z,2)) continue;
    const n=nearby(x,z);
    if(n && n.d<10.5) continue;
    const y=floor(x,z);
    if(y<1) continue;
    const h=crowns.getUint8(i+4)/5, kind=crowns.getUint8(i+5);
    const close=n && n.d<145, yaw=rand()*Math.PI*2;
    const tall=kind===1, deciduous=kind===3 || kind===0;
    const k=Math.min(1.65,h/(deciduous?11:tall?14.5:14));
    if(deciduous) {
      const w=(4.6+rand()*1.8)*k, start=.2+rand()*.1;
      add(bark,x,y-.4,z,.36*k,h*.93,.36*k,'#ffffff',yaw);
      add(close?birchNear:birch,x,y+h*start,z,w,h*(1-start),w,pick(['#fff0a8','#ffe28c','#e9e59a','#ffcf83','#f6b56c']),yaw);
      continue;
    }
    const w=(tall?5.4:6.6)*k*(.82+rand()*.36), start=tall ? .05 : .36+rand()*.16;
    add(trunk,x,y-.55,z,.44*k,h*1.01,.44*k,tall?'#a69386':'#e0a583',yaw);
    add(tall?(close?spruceNear:spruce):(close?pineNear:pine),x,y+h*start,z,w,h*(1-start),w,
      pick(tall?['#c4d2b8','#b3c4ac','#d3d8bc']:['#e2e6c8','#d2dcc0','#eee5c4']),yaw);
  }
  const granite=kit.random(208);
  const stoneColours=['#746f63','#827c6e','#a29a88','#655f57','#908b7b'];
  function wall(s,side) {
    const q=road.at(s);
    for(let course=0;course<3;course++) {
      for(let i=0;i<5;i++) {
        road.at(s-2+i*.8+course*.32,q);
        const edge=q.width/2, off=side*(edge+4.2+granite()*.12), x=q.p.x+q.r.x*off,z=q.p.z+q.r.z*off;
        if(road.near(x,z).d<edge+2.8 || occupied(x,z,.5)) continue;
        add(stone,x,floor(x,z)+.12+course*.245,z,.5+granite()*.11,.17+granite()*.09,.47-course*.063,
          stoneColours[Math.floor(granite()*stoneColours.length)],Math.atan2(-q.t.z,q.t.x)+granite()*.18,granite()*.27,245);
      }
    }
  }
  for(let s=0;s<road.length;s+=4) {
    road.at(s,pose);
    const {p,r,t}=pose,edge=pose.width/2,yaw=Math.atan2(-t.z,t.x);
    for(const side of [-1,1]) {
      const at=off=>[p.x+r.x*side*off,p.z+r.z*side*off];
      const [x,z]=at(edge+1.9), [u,v]=at(edge+5.5);
      if(road.near(x,z).d<edge+1.6 || land.onWay(x,z) || land.onWay(u,v) ||
         land.onWay(x+2*t.x,z+2*t.z) || land.onWay(x-2*t.x,z-2*t.z)) continue;
      const clearance=road.near(u,v).d-edge;
      if(cover(u,v)===2 && !occupied(u,v,1) && clearance>3.5) {
        if(noise(u/190,v/190)>.19) wall(s,side);
        else {
          const y=floor(u,v);
          add(box,u,y+.48,v,.12,1.35,.12,timber,yaw,0,450);
          for(const h of [.43,.91]) add(box,u,y+h,v,4.12,.11,.09,'#a08964',yaw,0,450);
        }
      }
      if(rand()<.24 && cover(u,v)!==2 && !occupied(u,v,2) && clearance>4.5) {
        const k=.5+rand()*1.4; add(stone,u,floor(u,v),v,k*1.25,k*.84,k,'#85877a',rand()*6,0,500);
      }
      // Boulders where the land meets the sea, wherever the shore is close enough to see.
      if(granite()<.6) for(let off=12;off<76;off+=4) {
        const [wx,wz]=at(off); if(cover(wx,wz)!==4) continue;
        for(let j=0;j<2;j++) {
          const [sx,sz]=at(off-3+granite()*4.5), sy=floor(sx,sz), k=.35+granite()**2*1.2;
          if(sy<-.7 || sy>1.6 || road.near(sx,sz).d<edge+5.5 || occupied(sx,sz,1)) continue;
          add(stone,sx,sy,sz,k*1.3,k*.75,k,stoneColours[Math.floor(granite()*stoneColours.length)],granite()*6,granite()*.4,520);
        }
        break;
      }
      // Rough grass on the bank, thinning into shorter tufts across the field.
      for(let j=0;j<17;j++) {
        // Two clumps abreast in each bank row close the gaps between stations.
        const bank=j<7, row=j>>1, reach=edge+(bank ? 1.28+row*.85+rand()*.3 : 4.1+rand()**1.5*29);
        const slip=bank ? (j&1)*2-1+rand()*.6-.3 : (rand()-.5)*4;
        const gx=p.x+r.x*side*reach+t.x*slip, gz=p.z+r.z*side*reach+t.z*slip, type=cover(gx,gz);
        if(type>=4 || occupied(gx,gz,-.5) || road.near(gx,gz).d<edge+1.2) continue;
        const gy=floor(gx,gz); if(gy<.6) continue;
        const dry=noise(gx/23,gz/23)+rand()*.7-.35;
        const h=bank ? .42+row*.07+rand()*.24 : (type===2?.17:.27)+rand()*.2;
        const shade=dry>.12?pick(['#f3e2ac','#e8d29a']):pick(['#c3cf86','#d2d592','#b4c47c']);
        const slope=[(floor(gx+1,gz)-floor(gx-1,gz))/2,(floor(gx,gz+1)-floor(gx,gz-1))/2];
        add(grass,gx,gy-.04,gz,bank?3.4:2.7,h,bank?1.5:2.7,shade,bank?yaw+rand()*.5-.25:rand()*6.3,0,105,slope);
      }
      if(rand()<.2 && clearance>3.5 && !occupied(u,v,1)) {
        const k=.35+rand()*.7;
        add(scrub,u,floor(u,v)-.08,v,k*1.7,k,k*1.7,pick(['#d9b08a','#f0dca4','#cdd09a']),yaw,0,340);
      }
    }
  }
  const batches=extras.layers.map(({mesh,limit})=>({mesh,limit}));
  for(const {shape,matrices,colors,range} of groups.values()) {
    const mesh=new THREE.InstancedMesh(shape,materials.get(shape) || mat,matrices.length/16);
    mesh.instanceMatrix.array.set(matrices); mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(colors),3);
    mesh.castShadow=shape!==grass; mesh.receiveShadow=true; mesh.computeBoundingSphere(); scene.add(mesh);
    batches.push({mesh,limit:(range+mesh.boundingSphere.radius)**2});
  }
  return camera=>{for(const {mesh,limit} of batches) mesh.visible=(mesh.boundingSphere || mesh.geometry.boundingSphere).center.distanceToSquared(camera.position)<limit;};
}
