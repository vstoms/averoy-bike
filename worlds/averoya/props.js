import * as THREE from 'three';
import {places, power} from './details.js';
import {signposts, shelters, bays} from './signs.js';
import {houses} from './houses.js';
import {sheep} from './sheep.js';

// Signs, bus stops and bays: Statens vegvesen, NVDB (NLOD). Village labels and
// the 22/66 kV lines: OpenStreetMap. Yellow lap-distance boards are ride aids.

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

// Draw each distinct face once. The back uses the same silhouette as the front.
function signFaces() {
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=2048;
  const g=canvas.getContext('2d'), faces=new Map();
  const red='#cc2416', blue='#064ca9', white='#fafaf5', ink='#101111', yellow='#ffc31b', steel='#919795';
  g.textAlign='center'; g.textBaseline='middle'; g.lineJoin='round';
  let slot=0, labels=0, boards=0;
  function path(col,d,width=0) {
    const p=new Path2D(d);
    if(width) { g.strokeStyle=col; g.lineWidth=width; g.stroke(p); }
    else { g.fillStyle=col; g.fill(p); }
  }
  function circle(col,x,y,r) {
    g.fillStyle=col; g.beginPath(); g.arc(x,y,r,0,7); g.fill();
  }
  function rect(bg,stroke,w,h,line=4) {
    g.fillStyle=bg; g.strokeStyle=stroke; g.lineWidth=line;
    g.beginPath(); g.roundRect(-w/2,-h/2,w,h,5); g.fill(); g.stroke();
  }
  function text(label,color,size,w,x=0,y=2) {
    g.fillStyle=color; g.font=`bold ${size}px sans-serif`; g.fillText(label,x,y,w);
  }
  function sight(x,y,size) {
    g.save(); g.translate(x,y); g.scale(size,size);
    path('#834a30','M-11 -11 H11 V11 H-11 Z M-11 -11 v-7 a7 7 0 1 0 -7 7 Z M11 -11 h7 a7 7 0 1 0 -7 -7 Z M11 11 v7 a7 7 0 1 0 7 -7 Z M-11 11 h-7 a7 7 0 1 0 7 7 Z',5);
    g.restore();
  }
  function symbol(key,w,h,draw,back='back') {
    const x=slot%16*128,y=Math.floor(slot++/16)*128;
    g.save(); g.translate(x+64,y+64); draw(); g.restore();
    faces.set(key,{u:x+1,v:y+1,a:126,b:126,w,h,back});
  }
  symbol('back',1,1,()=>{g.fillStyle=steel;g.fillRect(-64,-64,128,128);});
  symbol('disc',1,1,()=>circle(steel,0,0,61));
  const diamond='M0 -60 L60 0 0 60 -60 0 Z';
  symbol('diamond',1,1,()=>path(steel,diamond));
  symbol('206',.77,.77,()=>{
    path(white,diamond); path(ink,diamond,4); g.scale(.57,.57);
    path(yellow,diamond); path(ink,diamond,5);
  },'diamond');
  for(const code of ['362.40','362.50','362.60','362.70','364.60','364.70']) symbol(code,.78,.78,()=>{
    const end=code.startsWith('364');
    circle(end?white:red,0,0,61);
    if(!end) circle(white,0,0,48);
    text(code.slice(4),end?'#aaa59b':ink,60,78);
    if(end) {
      g.clip(); g.rotate(-Math.PI/4); g.fillStyle=ink;
      for(const y of [-13,-5,3,11]) g.fillRect(-64,y,128,3);
    }
  },'disc');
  function triangle(col) {
    const edge='M0 -49 L55 46 H-55 Z'; path(col,edge); path(col,edge,11);
  }
  symbol('triangle',1,1,()=>triangle(steel));
  function warning(key,draw) {
    symbol(key,.97,.97,()=>{triangle(red); path(white,'M0 -32 L41 38 H-41 Z'); draw();},'triangle');
  }
  for(const code of ['100.1','100.2','102.1','102.2']) warning(code,()=>{
    if(code.endsWith('.2')) g.scale(-1,1);
    if(code.startsWith('102')) {
      path(ink,'M-10 34 V16 C-10 2 10 23 10 11 V1',8);
      path(ink,'M2 3 L10 -8 18 3 Z');
    } else {
      path(ink,'M-8 34 V18 Q-8 6 5 6',8);
      path(ink,'M3 -3 L16 6 3 15 Z');
    }
  });
  warning('106.1',()=>path(ink,'M-17 34 V24 L-8 8 V-5 M17 34 V24 L8 8 V-5',5));
  warning('210',()=>path(ink,'M-5 34 V-12 H5 V34 Z M-18 14 H18 V20 H-18 Z'));
  warning('156',()=>{path(ink,'M-5 -12 H5 L3 20 H-3 Z'); circle(ink,0,29,4);});
  warning('142',()=>{
    for(const [x,y,s] of [[-7,0,1],[12,10,.7]]) {
      g.save(); g.translate(x,y); g.scale(s,s); g.lineCap='round';
      circle(ink,0,-3,4); path(ink,'M0 6 V19 M-7 16 L-3 5 H3 L8 14 M-6 33 L0 18 6 33',5);
      g.restore();
    }
  });
  warning('146.3',()=>{
    path(ink,'M-19 3 L-12 -1 -5 -2 -7 9 Q12 8 15 13 L17 20 27 34 H23 L11 23 5 20 -6 22 -15 29 -3 33 -9 34 -21 29 -13 20 -14 15 -11 4 Z');
    path(ink,'M-11 1 L-9 -6 -3 -9 1 -17 M-8 -6 L-10 -11 M-4 -9 L-5 -15 M0 -14 L5 -17',1.5);
  });
  warning('146.4',()=>{
    path(ink,'M-26 24 L-19 14 -22 9 -17 12 -10 9 H16 Q24 10 22 26 L19 15 18 33 H14 L12 24 9 31 H6 V25 L-9 24 -11 34 H-15 L-16 23 -21 26 Z');
  });
  symbol('512',.8,.52,()=>{
    rect(blue,white,118,116);
    path(white,'M-51 18 V-5 L-45 -26 H50 V19 H-51 Z');
    for(const x of [-31,29]) {circle(blue,x,20,11);circle(white,x,20,9);}
    g.fillStyle=blue; for(let i=0;i<4;i++) g.fillRect(-44+i*23,-19,20,19);
  });
  symbol('755',.48,.48,()=>{
    rect('#981d35',white,117,117);
    for(const x of [-24,24]) {circle(white,x,-13,16);circle('#981d35',x,-13,12);}
    path(white,'M-24 -13 L-13 -44 H-6 M-15 -37 L15 -28 24 -13 H-2 L-16 -31 M-2 -13 L13 -40 M7 -40 H18',4);
    g.translate(0,28); rect('#981d35',white,38,32,2); text('1',white,28,25);
  });
  symbol('723.15',.67,.46,()=>{rect(white,ink,117,117,6); text('64',ink,90,99);});
  symbol('640.10',.68,.68,()=>{rect(white,blue,107,107,10);sight(0,0,1.65);});
  symbol('610',.8,.66,()=>{
    rect(white,blue,106,106,12);
    path(ink,'M-31 39 H17 V31 H12 V-36 H-26 V31 H-31 Z');
    path(white,'M-20 -30 H6 V-7 H-20 Z');
    path(ink,'M9 0 C35 -5 10 36 30 30 Q35 30 34 20 V-18 L21 -34',5);
  });
  for(const side of ['H','V']) {
    symbol('810.'+side+'90',.65,.32,()=>{
      rect(white,ink,119,116,3); if(side==='V') g.scale(-1,1);
      path(ink,'M-34 42 V-19 H11 V-44 L46 -9 11 26 V1 H-16 V42 Z');
    });
    symbol('902'+side,2.5,.77,()=>{
      g.fillStyle=ink; g.fillRect(-64,-64,128,128); if(side==='V') g.scale(-1,1);
      for(const x of [-58,-14,30]) {g.save();g.translate(x,0);path(yellow,'M0 -64 H14 L25 0 14 64 H0 L11 0 Z');g.restore();}
    });
  }
  for(const side of ['H','V','VH']) symbol('906'+side,.32,1.28,()=>{
    g.fillStyle=ink; g.fillRect(-64,-64,128,128); if(side==='V') g.scale(-1,1);
    for(const y of [-64,0]) {g.save(); g.translate(0,y); path(yellow,side==='VH'?'M-64 24 L0 7 64 24 V56 L0 39 -64 56 Z':'M-64 32 L64 0 V32 L-64 64 Z'); g.restore();}
  });
  function pictogram(code,x,col) {
    g.save(); g.translate(x,0);
    switch(code) {
      case '640.10': sight(0,0,.73); break;
      case '790.15': path(col,'M-20 17 V-19 H-14 V-2 L2 -11 V-2 L19 -11 V17 Z'); break;
      case '618': path(col,'M-20 15 L6 -19 M20 15 L-6 -19 M-19 15 H19',4); break;
      case '622': path(col,'M-21 0 L0 -19 21 0 H16 V16 H4 V3 H-4 V16 H-16 V0 Z'); break;
      case '626':
        path(col,'M-19 -12 V15 M-19 7 H19 V15',4); circle(col,-11,-3,5);
        path(col,'M-4 3 V-8 H14 Q20 -8 20 3 Z'); break;
      case '611':
        path(col,'M-19 -16 H14 V-3 H-19 Z M-19 7 H-6 V14 H6 V7 H19 V18 H-19 Z');
        path(col,'M1 -3 V9 M-4 4 L1 9 6 4',3); break;
      case '650.10':
        circle(col,-12,-5,5); path(col,'M-9 2 L4 -6 -4 -14 1 -17 13 -6 4 4 Z');
        path(col,'M-20 9 Q-15 4 -10 9 T0 9 T10 9 T20 9',4); break;
      case '773':
        path(col,'M-20 6 V-4 L-16 -12 H20 V6 Z');
        circle(col,-12,9,4); circle(col,12,9,4); g.fillStyle=white;
        for(let i=0;i<4;i++) g.fillRect(-15+i*9,-9,6,7); break;
    }
    g.restore();
  }
  function face(key) {
    if(faces.has(key)) return faces.get(key);
    const [code,label,tint,icon]=key.split('|'), place=code==='727.1', service=code==='600';
    const x=labels%8*256,y=384+Math.floor(labels++/8)*64;
    const arrow=code.startsWith('713'), turn=code.startsWith('701');
    const bg=place?blue:tint==='yellow'?yellow:tint==='brown'?'#854325':white, fg=place||tint==='brown'?white:ink;
    g.save(); g.translate(x+128,y+32); g.scale(256/288,1);
    rect(bg,service?blue:fg,278,54,service?6:3);
    let left=-130,right=130;
    if(arrow || turn) {
      const dir=code.endsWith('V')?-1:1;
      g.save(); g.scale(dir,1);
      if(arrow) path(fg,'M109 -27 H139 V27 H109 L136 0 Z');
      else path(fg,'M-124 18 V-6 H-96 V-17 L-76 -1 -96 14 V4 H-112 V18 Z');
      g.restore();
      if((dir<0)===arrow) left+=arrow?29:54; else right-=arrow?29:54;
    }
    if(icon==='64') {
      g.save(); g.translate(left+26,0); rect(white,ink,50,39,2); text('64',ink,32,44); g.restore(); left+=60;
    } else if(service || icon) {
      const icons=service?['640.10']:icon.split(',');
      if(!label) left=(left+right-52*icons.length)/2;
      for(const code of icons) { pictogram(code,left+26,fg); left+=52; }
    }
    if(label) text(label,fg,36,right-left,(left+right)/2);
    g.restore();
    const w=place?2.15:service?2.45:tint?Math.min(3.6,1.35+label.length*.115):1.13;
    const h=place ? .55 : service ? .67 : tint ? .49 : .32;
    const spec={u:x+1,v:y+1,a:254,b:62,w,h,back:'back'};
    faces.set(key,spec); return spec;
  }
  function distanceBoard(s,destinations,length,way) {
    const x=boards%6*336,y=1664+Math.floor(boards/6)*96, face=`distance${boards++}`;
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
    g.restore(); faces.set(face,{u:x+1,v:y+1,a:334,b:94,w:4.05,h:1.14,back:'back'});
    return face;
  }
  const map=new THREE.CanvasTexture(canvas); map.colorSpace=THREE.SRGBColorSpace; map.anisotropy=8;
  return {map,face,distanceBoard};
}

// Cross-sections follow the road's grade at the inner edge, easing down to
// the terrain at wide turning pockets. Keep the island in divided bays.
function busBays(scene,road,floor,reserve) {
  const xyz=[], index=[], q=road.at(0);
  for(const [x,z,side,length,profile] of bays) {
    const start=road.near(x,z).s-length/2;
    const steps=profile?profile.length/2-1:Math.ceil(length/2);
    const cols=profile?Math.ceil(Math.max(...profile)/20):2;
    for(let i=0;i<=steps;i++) {
      const d=i/steps*length;
      road.at(start+d,q);
      const edge=q.width/2-.05;
      const inner=profile?Math.max(edge,profile[2*i]/10):edge;
      const outer=profile?Math.max(inner,profile[2*i+1]/10):inner+3.2*Math.min(1,d/13,(length-d)/13);
      for(let j=0;j<=cols+1;j++) {
        const distance=inner+(outer-inner)*Math.min(1,j/cols);
        const x=q.p.x+q.r.x*side*distance,z=q.p.z+q.r.z*side*distance;
        const ground=floor(x,z), blend=Math.min(1,(distance-edge)/6);
        const y=Math.max(ground+.045,q.p.y-.012+(ground-q.p.y)*blend);
        const k=xyz.length/3;
        xyz.push(x,j>cols?ground-.15:y,z);
        if(i && j) index.push(k-cols-3,k-cols-2,k-1,k-1,k-cols-2,k);
        if(j<=cols) reserve(x,z,2.4);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3)); geo.setIndex(index); geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({color:'#585754',side:THREE.DoubleSide}));
  mesh.receiveShadow=true; scene.add(mesh);
}

export function props(kit,land,add,occupied,materials,reserve) {
  const {scene,road}=kit, {floor,cover}=land, rand=kit.random(4127);
  const pole=new THREE.CylinderGeometry(.38,.5,1,7).translate(0,.5,0), box=new THREE.BoxGeometry();
  const bale=new THREE.CylinderGeometry(.5,.5,1,16).rotateZ(Math.PI/2), hull=hullShape();
  materials.set(hull,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,flatShading:true}));
  const kept=new Map(), layers=[];
  // Trees, boulders and bushes ask this before they are planted.
  function keep(x,z,r) {
    const area=[x,z,r*r];
    for(let i=Math.floor((x-r)/CELL);i<=Math.floor((x+r)/CELL);i++) for(let j=Math.floor((z-r)/CELL);j<=Math.floor((z+r)/CELL);j++) {
      const k=i*8192+j; if(!kept.has(k)) kept.set(k,[]); kept.get(k).push(area);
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

  /* ---------- surveyed stops, shelters and signposts ---------- */
  busBays(scene,road,floor,reserve);
  const huts=[];
  for(const [px,pz,w,d,material,seat] of shelters) {
    const n=road.near(px,pz), q=road.at(n.s);
    const off=Math.max(n.d,q.width/2+2+d/2);
    const rx=q.r.x*n.side, rz=q.r.z*n.side, x=q.p.x+rx*off,z=q.p.z+rz*off;
    const ground=floor(x,z), y=(off<9?Math.max(ground,q.p.y-.08):ground)+.09;
    const wall=material==='Tre'?'#914f3e':material==='Betong'?'#bbb7aa':'#8ca5a9';
    const yaw=Math.atan2(rx,rz);
    const part=(u,v,h,a,b,c,col)=>add(box,x+rz*u+rx*v,y+h,z-rx*u+rz*v,a,b,c,col,yaw,0,420);
    part(0,0,-.27,w+.2,.54,d+.25,'#8c8a80');
    part(0,d/2,1.1,w,2.2,.12,wall);
    for(const s of [-1,1]) part(s*(w/2-.06),0,1.1,.12,2.2,d,wall);
    part(0,-.05,2.24,w+.3,.16,d+.42,'#534f49');
    part(0,-d/2-.12,2.18,w+.28,.11,.07,'#ddd8c8');
    if(seat) part(0,d/2-.28,.48,w-.24,.1,.46,'#977452');
    part(w*.22,d/2-.075,1.4,.43,.6,.035,'#efede3');
    huts.push({s:n.s,side:n.side,w,d,off});
    reserve(x,z,w*.7+1);
  }

  const {map,face,distanceBoard}=signFaces(), xyz=[],uv=[],index=[];
  function panel(x,y,z,rx,rz,w,h,{u,v,a,b}) {
    const j=xyz.length/3;
    for(const [i,k] of [[-1,-1],[1,-1],[-1,1],[1,1]]) {
      xyz.push(x+rx*i*w/2,y+k*h/2,z+rz*i*w/2);
      uv.push((u+(i+1)/2*a)/map.image.width,1-(v+(1-k)/2*b)/map.image.height);
    }
    index.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  // One support per surveyed site, even when it has plates in both directions.
  // The sign stack is ordered from the top down (NVDB Plasseringskode).
  function post(q,off,a,b,up=2.2) {
    const x=q.p.x+q.r.x*off,z=q.p.z+q.r.z*off, ground=floor(x,z);
    const height=stack=>stack.reduce((v,f)=>v+f.h+.025,0);
    const w=Math.max(...a.map(f=>f.w),...b.map(f=>f.w));
    const h=Math.max(height(a),height(b)), base=Math.abs(off)<9?Math.max(q.p.y,ground):ground;
    const top=base+Math.max(up+h/2,(up<1.5 ? .3 : 1.32)+h);
    function mount(stack,way) {
      const rx=q.r.x*way,rz=q.r.z*way;
      let y=top;
      for(const f of stack) {
        const width=f.w>1.2?w:f.w;
        panel(x-rz*.07,y-f.h/2,z+rx*.07,rx,rz,width,f.h,f);
        panel(x-rz*.05,y-f.h/2,z+rx*.05,-rx,-rz,width,f.h,face(f.back));
        y-=f.h+.025;
      }
    }
    mount(a,1); mount(b,-1);
    for(const i of w>1.2?[-.34,.34]:[0]) {
      const px=x+q.r.x*i*w,pz=z+q.r.z*i*w,y=floor(px,pz)-.25;
      add(pole,px,y,pz,.085,top-y-.12,.085,steel,0,0,420);
    }
    keep(x,z,2+w/2);
  }
  const labelled=new Set();
  for(const [x,z,front,reverse] of signposts) {
    const n=road.near(x,z), q=road.at(n.s), a=front.map(face), b=reverse.map(face);
    const w=Math.max(...a.map(f=>f.w),...b.map(f=>f.w));
    let off=Math.max(n.d,q.width/2+.65+w/2);
    const bus=front.includes('512') || reverse.includes('512');
    if(bus) {
      // Plates often share coordinates with the shelter. Mount outside its opening.
      const hut=huts.find(h=>n.side===h.side && Math.abs(h.s-n.s)<h.w/2+.4 && Math.abs(h.off-off)<h.d/2+1);
      if(hut) off=Math.max(q.width/2+.9,hut.off-hut.d/2-.6);
    }
    const marker=front[0]||reverse[0];
    post(q,off*n.side,a,b,bus?2.35:marker.startsWith('90')?1.15:2.2);
    for(const stack of [front,reverse]) for(const key of stack) {
      if(key.startsWith('727.1|')) labelled.add(key.slice(6));
    }
  }

  // Only the ride's own aids can move to clear another sign or driveway.
  function aid(s,way,label) {
    const board=Array.isArray(label), w=board?4.05:face(label).w;
    for(const shift of [0,-9,9,-18,18,-36,36,-54,54,-72,72,-90,90,-108,108]) {
      const station=s+shift*way, q=road.at(station), off=q.width/2+1.6+w/2;
      const x=q.p.x+q.r.x*way*off,z=q.p.z+q.r.z*way*off;
      if(occupied(x,z,w/2) || blocked(x,z) || road.near(x,z).d<off-.4) continue;
      if(board && (occupied(x-q.r.x*w/2,z-q.r.z*w/2,.5) || occupied(x+q.r.x*w/2,z+q.r.z*w/2,.5))) continue;
      const f=face(board?distanceBoard(station,label,road.length,way):label);
      post(q,off*way,way>0?[f]:[],way<0?[f]:[],board?2.3:2.1);
      return;
    }
  }
  const hubs=['Leitet','Kvernes','Rokset','Mork','Kornstad','Tøvika','Kårvåg','Hoset','Vebenstad','Bruhagen'];
  const destinations=[];
  for(const [x,z,name] of places) {
    const s=road.near(x,z).s;
    if(!labelled.has(name==='Mek'?'Meek':name)) {
      for(const way of [1,-1]) aid(s-140*way,way,`727.1|${name}`);
    }
    if(hubs.includes(name)) destinations.push({name,at:s});
  }
  destinations.sort((a,b)=>a.at-b.at);
  const n=destinations.length;
  destinations.forEach(({at},i)=>{
    for(const way of [1,-1]) aid(at+260*way,way,[destinations[(i+n+way)%n],destinations[(i+n+2*way)%n]]);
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

  const signs=new THREE.BufferGeometry();
  signs.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  signs.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  signs.setIndex(index); signs.computeVertexNormals();
  // A little of the light comes straight back, as from a reflective sheet.
  scene.add(new THREE.Mesh(signs,new THREE.MeshLambertMaterial({map,alphaTest:.5,emissive:'#ffffff',emissiveMap:map,emissiveIntensity:.16})));
  return {blocked,layers,counts:{jetties:built.length}};
}
