import * as THREE from 'three';
import {speeds, places, stops, power} from './details.js';
import {houses} from './houses.js';
import {sheep} from './sheep.js';

// Speed limits, place names, bus stops and the 22/66 kV lines are where OpenStreetMap
// has them. Village cables, bales, jetties and boats are invented to suit the setting.

const CELL=32, cellOf=(x,z)=>Math.floor(x/CELL)*8192+Math.floor(z/CELL);

function hullShape() {
  const xyz=[],rgb=[],n=9;
  const paint=[1,1,1], inside=[.52,.36,.22], rail=[.6,.42,.26];
  const section=i=>{
    const t=i/(n-1)*2-1, w=.5*Math.sqrt(Math.max(0,1-Math.pow(Math.abs(t),t>0?2.2:5)*(t>0?1:.45))), y=.62+.22*t*t;
    return {x:t*.5,w,y};
  };
  const quad=(a,b,c,d,col)=>{for(const p of [a,b,c,b,d,c]){xyz.push(...p);rgb.push(...col);}};
  for(let i=1;i<n;i++) {
    const a=section(i-1),b=section(i);
    for(const s of [-1,1]) {
      quad([a.x,a.y,s*a.w],[b.x,b.y,s*b.w],[a.x,0,s*a.w*.55],[b.x,0,s*b.w*.55],paint);
      quad([a.x,a.y+.03,s*a.w],[b.x,b.y+.03,s*b.w],[a.x,a.y,s*a.w*.84],[b.x,b.y,s*b.w*.84],rail);
      quad([a.x,a.y,s*a.w*.84],[b.x,b.y,s*b.w*.84],[a.x,.26,s*a.w*.6],[b.x,.26,s*b.w*.6],inside);
    }
    quad([a.x,.26,-a.w*.6],[b.x,.26,-b.w*.6],[a.x,.26,a.w*.6],[b.x,.26,b.w*.6],inside);
  }
  const stern=section(0);
  quad([-.5,stern.y,-stern.w],[-.5,stern.y,stern.w],[-.5,0,-stern.w*.55],[-.5,0,stern.w*.55],paint);
  const shape=new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  shape.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  shape.computeVertexNormals(); return shape;
}

// One atlas: symbols at the top, blue place names in the middle, yellow distance boards below.
function signFaces() {
  const canvas=document.createElement('canvas'); canvas.width=1024; canvas.height=2048;
  const g=canvas.getContext('2d'), faces=new Map();
  g.textAlign='center'; g.textBaseline='middle'; g.lineJoin='round';
  let slot=0;
  function symbol(name,draw) {
    const x=slot%8*128,y=Math.floor(slot/8)*128; slot++;
    g.save(); g.translate(x+64,y+64); draw(); g.restore();
    faces.set(name,[x+1,y+1,126,126]);
  }
  for(const v of new Set(speeds.map(s=>s[2]))) symbol(`speed${v}`,()=>{
    g.fillStyle='#c8202c'; g.beginPath(); g.arc(0,0,61,0,7); g.fill();
    g.fillStyle='#f6f5ee'; g.beginPath(); g.arc(0,0,47,0,7); g.fill();
    g.fillStyle='#141414'; g.font='bold 58px sans-serif'; g.fillText(v,0,4);
  });
  for(const side of [-1,1]) symbol(`bend${side}`,()=>{
    const triangle=r=>{g.beginPath();g.moveTo(0,-r);g.lineTo(r*.9,r*.62);g.lineTo(-r*.9,r*.62);g.closePath();};
    g.translate(0,10); g.fillStyle=g.strokeStyle='#c8202c'; g.lineWidth=8; triangle(60); g.fill(); g.stroke();
    g.fillStyle='#f6f5ee'; triangle(43); g.fill();
    g.scale(side,1); g.strokeStyle=g.fillStyle='#141414'; g.lineWidth=8;
    g.beginPath(); g.moveTo(-7,23); g.lineTo(-7,6); g.quadraticCurveTo(-6,-6,7,-6); g.stroke();
    g.beginPath(); g.moveTo(6,-16); g.lineTo(20,-6); g.lineTo(6,4); g.fill();
  });
  symbol('bus',()=>{
    g.fillStyle='#17479e'; g.fillRect(-62,-62,124,124);
    g.fillStyle='#f6f5ee'; g.fillRect(-46,-46,92,92);
    g.fillStyle='#141414'; g.fillRect(-36,-22,72,38);
    for(const x of [-20,20]) { g.beginPath(); g.arc(x,17,9,0,7); g.fill(); }
    g.fillStyle='#f6f5ee'; for(let i=0;i<4;i++) g.fillRect(-31+i*16,-16,12,14);
  });
  symbol('back',()=>{g.fillStyle='#8b908f';g.fillRect(-64,-64,128,128);});
  places.forEach(([,,name],i)=>{
    const x=i%4*256,y=256+Math.floor(i/4)*64;
    g.fillStyle='#17479e'; g.fillRect(x,y,256,64);
    g.strokeStyle='#f6f5ee'; g.lineWidth=3; g.strokeRect(x+5,y+5,246,54);
    g.fillStyle='#f6f5ee'; g.font='600 38px sans-serif'; g.fillText(name,x+128,y+34,226);
    faces.set(name,[x+1,y+1,254,62]);
  });
  let boards=0;
  function distanceBoard(s,destinations,length,way) {
    const x=boards%3*336,y=640+Math.floor(boards/3)*96, face=`distance${boards++}`;
    g.save(); g.translate(x,y);
    g.strokeStyle=g.fillStyle='#ffca24';
    g.beginPath(); g.roundRect(4,4,328,88,7); g.lineWidth=5; g.fill(); g.stroke();
    g.strokeStyle=g.fillStyle='#171813'; g.lineWidth=3; g.stroke();
    g.beginPath(); g.moveTo(31,19); g.lineTo(48,41); g.lineTo(36,37);
    g.lineTo(36,76); g.lineTo(26,76); g.lineTo(26,37); g.lineTo(14,41); g.fill();
    g.font='bold 35px sans-serif';
    destinations.forEach(({name,at},i)=>{
      const km=Math.round((((at-s)*way+length)%length)/1000);
      g.textAlign='left'; g.fillText(name,60,30+i*38,198);
      g.textAlign='right'; g.fillText(km,314,30+i*38);
    });
    g.restore(); faces.set(face,[x+1,y+1,334,94]);
    return face;
  }
  const map=new THREE.CanvasTexture(canvas); map.colorSpace=THREE.SRGBColorSpace; map.anisotropy=8;
  return {map,faces,distanceBoard};
}

export function props(kit,land,add,occupied,materials) {
  const {scene,road}=kit, {floor,cover}=land, rand=kit.random(4127);
  const pole=new THREE.CylinderGeometry(.38,.5,1,7).translate(0,.5,0), box=new THREE.BoxGeometry();
  const bale=new THREE.CylinderGeometry(.5,.5,1,16).rotateZ(Math.PI/2), hull=hullShape();
  materials.set(hull,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,flatShading:true}));
  const kept=new Map(), layers=[];
  // Trees, boulders and bushes ask this before they are planted.
  function keep(x,z,r) {
    const n=Math.ceil(r/CELL);
    for(let i=-n;i<=n;i++) for(let j=-n;j<=n;j++) {
      const k=cellOf(x+i*CELL,z+j*CELL); if(!kept.has(k)) kept.set(k,[]); kept.get(k).push([x,z,r*r]);
    }
  }
  const blocked=(x,z)=>{const list=kept.get(cellOf(x,z)); return !!list && list.some(([a,b,r])=>(a-x)**2+(b-z)**2<r);};
  const wood='#7d6a55', steel='#9aa09f';

  /* ---------- power lines ---------- */
  const spans=new Map();
  function wire(a,b,sag) {
    const id=Math.floor(a[0]/1024)+','+Math.floor(a[2]/1024);
    if(!spans.has(id)) spans.set(id,[]);
    const list=spans.get(id), steps=10;
    const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t-4*sag*t*(1-t),a[2]+(b[2]-a[2])*t];
    for(let i=0;i<steps;i++) list.push(...at(i/steps),...at((i+1)/steps));
  }
  for(const [volts,line] of power) {
    const big=volts>50, reach=big?2.6:.95;
    // Stand clear of the recorded road, which can differ from the map by a few metres.
    const posts=line.map(([x,z])=>{
      const n=road.near(x,z);
      if(n.d<9) { const q=road.at(n.s); x=q.p.x+q.r.x*n.side*9.6; z=q.p.z+q.r.z*n.side*9.6; }
      return {x,z};
    });
    const tops=posts.map((p,i)=>{
      const a=posts[Math.max(0,i-1)],b=posts[Math.min(posts.length-1,i+1)], len=Math.hypot(b.x-a.x,b.z-a.z)||1;
      const span=Math.max(Math.hypot(p.x-a.x,p.z-a.z),Math.hypot(b.x-p.x,b.z-p.z));
      const nx=-(b.z-a.z)/len,nz=(b.x-a.x)/len, h=(big?13:9.6)+Math.min(9,Math.max(0,span-150)*.03);
      const y=Math.max(0,floor(p.x,p.z)), yaw=Math.atan2(-nz,nx);
      if(cover(p.x,p.z)!==4) {
        for(const s of big?[-1.5,1.5]:[0]) add(pole,p.x+nx*s,y-.5,p.z+nz*s,big?.36:.3,h+.5,big?.36:.3,wood,0,0,1100);
        add(box,p.x,y+h-.25,p.z,reach*2+.3,.16,.16,big?steel:wood,yaw,0,1100);
        for(const s of [-1,0,1]) add(box,p.x+nx*s*reach,y+h-.02,p.z+nz*s*reach,.1,.3,.1,'#4a3a34',yaw,0,420);
        keep(p.x,p.z,3.5);
      }
      return [-1,0,1].map(s=>[p.x+nx*s*reach,y+h+.12,p.z+nz*s*reach]);
    });
    for(let i=1;i<tops.length;i++) {
      const len=Math.hypot(tops[i][0][0]-tops[i-1][0][0],tops[i][0][2]-tops[i-1][0][2]);
      for(let k=0;k<3;k++) wire(tops[i-1][k],tops[i][k],Math.min(7,len*.018));
      // A cleared strip through the forest under the wires.
      for(let t=0;t<len;t+=5) {
        const f=t/len; keep(posts[i-1].x+(posts[i].x-posts[i-1].x)*f,posts[i-1].z+(posts[i].z-posts[i-1].z)*f,big?8:5.5);
      }
    }
  }
  // Low poles with a single bundled cable follow the road past clusters of houses.
  const homes=new Map();
  for(const h of houses) { const k=cellOf(h[0],h[1]); homes.set(k,(homes.get(k)||0)+1); }
  const settled=(x,z)=>{let n=0; for(let i=-3;i<=3;i++) for(let j=-3;j<=3;j++) n+=homes.get(cellOf(x+i*CELL,z+j*CELL))||0; return n;};
  let last=null, side=1;
  for(let s=20;s<road.length-20;s+=37) {
    const q=road.at(s);
    if(settled(q.p.x,q.p.z)<7) { last=null; continue; }
    if(!last) side=rand()<.5?-1:1;
    let spot=null;
    for(const off of [10.6,12,13.5]) {
      const x=q.p.x+q.r.x*side*off,z=q.p.z+q.r.z*side*off;
      if(cover(x,z)<4 && !occupied(x,z,1) && !blocked(x,z) && road.near(x,z).d>8.5) { spot={x,z}; break; }
    }
    if(!spot) { last=null; continue; }
    const y=floor(spot.x,spot.z), top=[spot.x,y+7.3,spot.z];
    add(pole,spot.x,y-.4,spot.z,.24,7.9,.24,wood,0,0,800); keep(spot.x,spot.z,3);
    if(last) wire(last,top,.75);
    last=top;
  }
  const cable=new THREE.LineBasicMaterial({color:'#26272a'});
  for(const list of spans.values()) {
    const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.Float32BufferAttribute(list,3));
    geo.computeBoundingSphere();
    const mesh=new THREE.LineSegments(geo,cable); scene.add(mesh);
    layers.push({mesh,limit:(700+geo.boundingSphere.radius)**2});
  }

  /* ---------- signs ---------- */
  const {map,faces,distanceBoard}=signFaces(), xyz=[],uv=[],index=[];
  function panel(c,rx,rz,w,h,face) {
    const [u,v,a,b]=faces.get(face), j=xyz.length/3;
    for(const [i,k] of [[-1,-1],[1,-1],[-1,1],[1,1]]) {
      xyz.push(c[0]+rx*i*w/2,c[1]+k*h/2,c[2]+rz*i*w/2);
      uv.push((u+(i+1)/2*a)/1024,1-(v+(1-k)/2*b)/2048);
    }
    index.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  // way 1 faces the rider from the right-hand verge; way -1 faces oncoming traffic from the left.
  function sign(s,face,w,h,way=1,up=2.25) {
    const board=Array.isArray(face);
    for(const shift of board?[0,-9,9,-18,18,-36,36,-54,54,-72,72]:[0,-9,9,-18,18]) {
      const q=road.at(s+shift*way), off=5.75+w/2, x=q.p.x+q.r.x*way*off,z=q.p.z+q.r.z*way*off;
      if(land.onWay(x,z) || occupied(x,z,.4) || blocked(x,z) || road.near(x,z).d<off-.4) continue;
      const len=Math.hypot(q.t.x,q.t.z), tx=q.t.x/len*way,tz=q.t.z/len*way, rx=q.r.x*way,rz=q.r.z*way;
      const y=floor(x,z), c=[x,q.p.y+up,z];
      const front=[c[0]-tx*.06,c[1],c[2]-tz*.06];
      if(board) {
        if(occupied(x-rx*w/2,z-rz*w/2,.5) || occupied(x+rx*w/2,z+rz*w/2,.5)) continue;
        face=distanceBoard(s+shift*way,face,road.length,way);
      }
      panel(front,rx,rz,w,h,face);
      if(!face.startsWith('speed') && !face.startsWith('bend')) panel([c[0]-tx*.03,c[1],c[2]-tz*.03],-rx,-rz,w,h,'back');
      else add(face.startsWith('speed')?disc:tri,c[0]-tx*.03,c[1]-(face.startsWith('bend')?h*.08:0),c[2]-tz*.03,w*.94,h*.94,.02,'#8b908f',Math.atan2(tx,tz),0,300);
      for(const i of w>1.2?[-.36,.36]:[0]) add(pole,x+rx*i*w,y-.3,z+rz*i*w,.08,c[1]+h*.42-y+.3,.08,steel,0,0,420);
      keep(x,z,3); return true;
    }
    return false;
  }
  const disc=new THREE.CylinderGeometry(.5,.5,1,20).rotateX(Math.PI/2);
  const tri=new THREE.CylinderGeometry(.56,.56,1,3).rotateX(Math.PI/2).rotateZ(Math.PI);
  speeds.forEach(([x,z,v],i)=>{
    const s=road.near(x,z).s;
    sign(i?s:s+45,`speed${v}`,.78,.78,1);
    sign(i?s:s+45,`speed${speeds[(i+speeds.length-1)%speeds.length][2]}`,.78,.78,-1);
  });
  const hubs=['Leitet','Kvernes','Rokset','Mork','Kornstad','Tøvika','Kårvåg','Hoset','Vebenstad','Bruhagen'];
  const destinations=[];
  for(const [x,z,name] of places) {
    const s=road.near(x,z).s; sign(s-140,name,2.2,.55,1,2.1); sign(s+140,name,2.2,.55,-1,2.1);
    if(hubs.includes(name)) destinations.push({name,at:s});
  }
  for(const [x,z] of stops) { const n=road.near(x,z); sign(n.s,'bus',.62,.62,n.side,2.35); }
  // Warn of bends that turn more than 50 degrees within 80 m.
  const turn=s=>{const a=road.at(s).t,b=road.at(s+80).t; return Math.atan2(a.x*b.z-a.z*b.x,a.x*b.x+a.z*b.z);};
  for(let s=0,quiet=0;s<road.length;s+=10) {
    const bend=turn(s); if(Math.abs(bend)<.87 || s<quiet) continue;
    sign(s-110,`bend${Math.sign(bend)}`,.95,.95,1); quiet=s+420;
  }
  // Leaving each village, count forward around the lap, including the turn through Bruhagen.
  destinations.sort((a,b)=>a.at-b.at);
  const n=destinations.length;
  destinations.forEach(({at},i)=>{
    sign(at+260,[destinations[(i+1)%n],destinations[(i+2)%n]],4.05,1.14,1,2.3);
  });

  /* ---------- wrapped bales on the hayfields ---------- */
  for(let s=60;s<road.length;s+=85) for(const side of [-1,1]) {
    if(rand()>.3) continue;
    const q=road.at(s), off=20+rand()*50, cx=q.p.x+q.r.x*side*off, cz=q.p.z+q.r.z*side*off;
    if(cover(cx,cz)!==2 || cover(cx+12,cz)!==2 || cover(cx,cz+12)!==2) continue;
    const row=rand()<.5, along=Math.atan2(-q.t.z,q.t.x)+(rand()-.5)*.5, count=5+Math.floor(rand()*9);
    const colour=rand()<.72?'#eceee8':rand()<.5?'#b9cfba':'#2c2f30';
    for(let i=0;i<count;i++) {
      const t=(i-count/2)*1.42, x=cx+(row?Math.cos(along)*t:(rand()-.5)*46), z=cz-(row?Math.sin(along)*t:(rand()-.5)*46);
      const slope=Math.hypot(floor(x+2,z)-floor(x-2,z),floor(x,z+2)-floor(x,z-2))/4;
      if(cover(x,z)!==2 || slope>.2 || occupied(x,z,1.5) || blocked(x,z) || road.near(x,z).d<13) continue;
      add(bale,x,floor(x,z)+.56,z,1.2,1.24,1.24,colour,row?along+Math.PI/2:rand()*6.3,0,900);
      if(!row) keep(x,z,1.6);
    }
    if(row) keep(cx,cz,count*.8);
  }

  sheep(kit,land,{occupied,blocked,keep,settled});

  /* ---------- a jetty and often a boat by each boathouse near the road ---------- */
  const built=[];
  for(const [hx,hz,,,,kind] of houses) {
    if(kind!=='boathouse' || road.near(hx,hz).d>420) continue;
    let best=null;
    for(let i=0;i<20;i++) {
      const a=i*Math.PI/10, dx=Math.cos(a),dz=Math.sin(a);
      for(let r=3;r<42;r+=2) if(cover(hx+dx*r,hz+dz*r)===4 && floor(hx+dx*r,hz+dz*r)<0) { if(!best || r<best.r) best={r,dx,dz}; break; }
    }
    if(!best) continue;
    const {r,dx,dz}=best, length=8+rand()*7, x=hx+dx*(r-2.5), z=hz+dz*(r-2.5), end=[x+dx*length,z+dz*length];
    if(cover(...end)!==4 || road.near(...end).d<14 || road.near(x,z).d<14 || built.some(p=>Math.hypot(p[0]-x,p[1]-z)<13)) continue;
    built.push([x,z]);
    const yaw=Math.atan2(-dz,dx), at=(u,v)=>[x+dx*u-dz*v,z+dz*u+dx*v];
    const [mx,mz]=at(length/2,0); add(box,mx,.86,mz,length,.12,1.7,'#9b8c78',yaw,0,900);
    for(const v of [-.78,.78]) {
      const [bx,bz]=at(length/2,v); add(box,bx,.74,bz,length,.16,.12,'#6b5c4b',yaw,0,900);
      for(let u=2.6;u<=length;u+=2.4) { const [px,pz]=at(u,v); add(pole,px,-1.6,pz,.2,2.75,.2,'#5d4f41',0,0,700); }
    }
    keep(mx,mz,length*.6);
    if(rand()<.7) {
      const big=rand()<.35, [bx,bz]=at(length*.62,(rand()<.5?-1:1)*(big?2.25:1.95)), l=big?6.4:4.4;
      if(cover(bx,bz)===4) {
        add(hull,bx,-.22,bz,l,big?1.35:.95,big?2.3:1.65,['#f4f2ea','#f4f2ea','#c9d6d8','#a8422f','#3e5d74'][Math.floor(rand()*5)],yaw+(rand()-.5)*.12,0,900);
        if(big) { add(box,bx+dx*.6,1.05,bz+dz*.6,1.7,1.35,1.35,'#f1efe7',yaw,0,900); add(box,bx+dx*.6,1.38,bz+dz*.6,1.74,.42,1.39,'#2b3a44',yaw,0,900); }
      }
    }
  }

  // The same bend warnings and distance boards for riders going the other way round. They come last,
  // so that the bales, sheep and boats keep their places.
  for(let s=road.length,quiet=Infinity;s>0;s-=10) {
    const bend=-turn(s-80); if(Math.abs(bend)<.87 || s>quiet) continue;
    sign(s+110,`bend${Math.sign(bend)}`,.95,.95,-1); quiet=s-420;
  }
  destinations.forEach(({at},i)=>{
    sign(at-260,[destinations[(i+n-1)%n],destinations[(i+n-2)%n]],4.05,1.14,-1,2.3);
  });
  const signs=new THREE.BufferGeometry();
  signs.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  signs.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  signs.setIndex(index); signs.computeVertexNormals();
  // A little of the light comes straight back, as from a reflective sheet.
  scene.add(new THREE.Mesh(signs,new THREE.MeshLambertMaterial({map,alphaTest:.5,emissive:'#ffffff',emissiveMap:map,emissiveIntensity:.16})));
  return {blocked,layers,counts:{jetties:built.length}};
}
