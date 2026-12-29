import * as THREE from 'three';
import { cuts, decks, walls } from './structures.js';

// The normal terrain grading fills the space under a bridge and buries the
// downhill face of a retaining wall. Let the bank fall away at these spans.
export function roadworks(road) {
  const step=road.length/road.points.length, depths=new Map(), bridges=[], kerbs=new Map();
  function span(a,b,side,depth) {
    for(let i=Math.floor((a-4)/step);i*step<b+4;i++) {
      const key=i*2+(side>0?1:0), fade=Math.min(1,(i*step-a+4)/4,(b+4-i*step)/4);
      if(fade>0) depths.set(key,Math.max(depths.get(key)||0,depth*fade));
    }
  }
  for(const [x,z,length,width,opening] of decks) {
    const nearest=road.near(x,z).s, pose=road.at(nearest);
    const s=nearest+(x-pose.p.x)*pose.t.x+(z-pose.p.z)*pose.t.z;
    const {p,t,r,width:paved}=road.at(s,pose);
    // The registered width can include an entire junction apron. Keep the
    // riding surface clear and model only the part under this carriageway.
    const edge=THREE.MathUtils.clamp(width/2,paved/2+.55,paved/2+2);
    bridges.push({p,t,r,length,edge,opening});
    for(const side of [-1,1]) span(s-opening/2,s+opening/2,side,Math.min(2.6,opening*.3));
    for(let i=Math.floor((s-length/2-5)/step);i*step<s+length/2+5;i++) {
      const approach=THREE.MathUtils.smoothstep(Math.abs(i*step-s)-length/2,0,5);
      kerbs.set(i,THREE.MathUtils.lerp(edge-.22,Math.max(4.9,paved/2+1),approach));
    }
  }
  for(const [,side,height,xy] of walls) if(height<0) {
    const a=road.near(xy[0],xy[1]).s,b=road.near(xy.at(-2),xy.at(-1)).s;
    span(Math.min(a,b),Math.max(a,b),side,-height);
  }
  return {
    bridges,
    kerb:s=>kerbs.get(Math.round(s/step)),
    drop:n=>depths.get(Math.round(n.s/step)*2+(n.side>0?1:0)) || 0
  };
}

export function structures(kit,land,add,box,reserve,layers,noise) {
  const {road,scene}=kit, pose=road.at(0), rand=kit.random(6257);
  // Keep surveyed positions but move axis-only records to the indicated verge.
  function foot(x,z,side,gap) {
    const n=road.near(x,z), {p,r,t,width}=road.at(n.s,pose);
    const nx=r.x*side,nz=r.z*side,dx=x-p.x,dz=z-p.z;
    const move=Math.max(0,width/2+gap-dx*nx-dz*nz);
    x+=nx*move; z+=nz*move;
    return {x,z,nx,nz,y:land.floor(x,z),grade:p.y+(dx*t.x+dz*t.z)*t.y};
  }

  for(const {p,t,r,length,edge,opening} of land.works.bridges) {
    const yaw=Math.atan2(t.x,t.z), tilt=-Math.asin(t.y);
    add(box,p.x,p.y-.39,p.z,edge*2,.65,length,'#777671',yaw,tilt,570);
    for(const side of [-1,1]) {
      const q=side*(edge-.2),u=p.x+r.x*q,v=p.z+r.z*q;
      if(!land.onWay(u,v)) add(box,u,p.y-.045,v,.46,.32,length,'#b9b6a9',yaw,tilt,570);
      const end=side*(opening/2+.23);
      add(box,p.x+t.x*end,p.y+t.y*end-1.7,p.z+t.z*end,edge*2-.3,2.65,.55,'#77736b',yaw,0,570);
      for(let d=-length/2;d<=length/2;d+=2) reserve(u+t.x*d,v+t.z*d,1.9);
    }
  }

  const stone=['#85817a','#75736c','#9a9486','#696861','#827c70'];
  for(const [material,side,height,xy] of walls) {
    const down=height<0, masonry=material==='stone', h=Math.abs(height);
    const rows=masonry?Math.ceil(h/.48):1, row=h/rows;
    let a;
    for(let i=0;i<xy.length;i+=2) {
      const b=foot(xy[i],xy[i+1],side,down?1.48:1.95);
      b.top=down?b.grade-.12:b.y+h;
      if(a) {
        const dx=b.x-a.x,dz=b.z-a.z,dy=b.top-a.top,run=Math.hypot(dx,dz);
        const x=(a.x+b.x)*.5,z=(a.z+b.z)*.5,top=(a.top+b.top)*.5;
        if(run>.1 && !land.onWay(x,z)) {
          const yaw=Math.atan2(dx,dz),tilt=-Math.atan2(dy,run),len=Math.hypot(run,dy);
          reserve(x,z,1.25);
          for(let j=0;j<rows;j++) {
            const shade=masonry?stone[Math.floor(rand()*stone.length)]:'#97968e';
            const deep=j===rows-1?.32:0, thick=masonry?.74+rand()*.24:.62;
            add(box,x,top-(j+.5)*row-deep/2,z,thick,row+deep,len+.03,shade,yaw,tilt,570);
          }
          if(!masonry) add(box,x,top,z,.74,.14,len+.04,'#bcbbae',yaw,tilt,570);
          if(down) add(box,x-a.nx*.63,top-.29,z-a.nz*.63,1.25,.5,len+.1,'#777269',yaw,tilt,570);
        }
      }
      a=b;
    }
  }

  // Irregular cut faces follow the road in plan, then fold back into the
  // terrain behind the crest. Reuse the packaged rock texture at metre scale.
  const map=kit.texture('../../assets/rock_face_03_diff_1k.jpg');
  const material=new THREE.MeshLambertMaterial({map,side:THREE.DoubleSide,vertexColors:true,flatShading:true});
  for(const [kind,side,h,slope,xy] of cuts) {
    const rock=kind==='rock', positions=[],colours=[],uv=[],indices=[];
    let distance=0;
    for(let i=0;i<xy.length;i+=2) {
      const {x,y,z,nx,nz}=foot(xy[i],xy[i+1],side,2.7);
      if(i) distance+=Math.hypot(xy[i]-xy[i-2],xy[i+1]-xy[i-1]);
      const crossing=land.onWay(x,z) || land.onWay(x+nx,z+nz);
      const taper=crossing?0:Math.min(1,i/6,(xy.length-2-i)/6);
      const height=h*taper*(1+noise(x/8,z/8)*.24);
      const reach=slope*height, back=reach+Math.min(8,h*1.5+1);
      const end=land.floor(x+nx*back,z+nz*back)-.3;
      const start=positions.length/3;
      function vertex(d,level,r,g,b) {
        const k=positions.length/3;
        positions.push(x+nx*d,level,z+nz*d); colours.push(r,g,b);
        uv.push(distance/5,(level+d*.5)/5);
        if(i && k>start) indices.push(k-7,k-1,k,k-7,k,k-6);
      }
      vertex(0,y-.48,.38,.42,.48);
      for(const t of [.18,.55,.91]) {
        const shade=.77+rand()*.27, rough=(rand()-.5)*Math.min(h*.18,.85);
        const d=t*reach+rough;
        if(rock) vertex(d,y+t*height,shade*.7,shade,shade*1.48);
        else vertex(d,y+t*height,.78,1,.55);
      }
      vertex(reach+.45,y+height,.58,.91,.48);
      vertex(back,end,.47,.78,.31);
      if(!crossing) reserve(x+nx*(reach*.5),z+nz*(reach*.5),1.4+reach*.5);
    }
    if(!indices.length) continue;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(indices); geo.computeVertexNormals(); geo.computeBoundingSphere();
    const mesh=new THREE.Mesh(geo,material);
    mesh.castShadow=mesh.receiveShadow=true; scene.add(mesh);
    layers.push({mesh,limit:(850+geo.boundingSphere.radius)**2});
  }
}
