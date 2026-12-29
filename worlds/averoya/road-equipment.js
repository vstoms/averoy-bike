import * as THREE from 'three';
import { rails, lights, reflectors } from './fixtures.js';

// Folded edges catch the low sun without extra strips along every bay.
function steelBeam() {
  const section=new THREE.Shape();
  section.moveTo(-.24,-.5);
  for(const [x,y] of [[-.5,-.26],[-.18,0],[-.5,.26],[-.24,.5],[.24,.5],[.5,.26],[.18,0],[.5,-.26],[.24,-.5]]) section.lineTo(x,y);
  return new THREE.ExtrudeGeometry(section,{depth:1,bevelEnabled:false}).translate(0,0,-.5);
}

export function equipment(road,land,add,box,occupied,reserve) {
  const beam=steelBeam(), pole=new THREE.CylinderGeometry(.35,.5,1,7);
  const pose=road.at(0), metal='#a7adae', wood='#866c54';
  // Each 8 m cell has a bit for each verge. Keep decorative marker posts
  // away from real reflectors, poles and rail runs on that side only.
  const taken=new Uint8Array(Math.ceil(road.length/8)+1);
  const bit=side=>side<0?1:2;
  function mark(s,side) { taken[Math.round(s/8)]|=bit(side); }

  // Keep the surveyed plan position unless it would intrude on the paved
  // ribbon or the world kit's rider clearance. Shift only across the road:
  // snapping along it to the nearest 1.5 m sample would kink the beams.
  function locate(out,x,z,side,gap,minimum,rail=false) {
    const n=road.near(x,z);
    const {p,r,t,width}=road.at(n.s,pose);
    side=side || n.side;
    const nx=r.x*side, nz=r.z*side;
    const kerb=rail ? land.works.kerb(n.s) : undefined;
    const offset=kerb===undefined ? Math.max(minimum,width/2+gap) : Math.max(kerb,width/2+.27);
    const move=Math.max(0,offset-(x-p.x)*nx-(z-p.z)*nz);
    out.x=x+nx*move; out.z=z+nz*move;
    out.y=p.y+((x-p.x)*t.x+(z-p.z)*t.z)*t.y;
    out.nx=nx; out.nz=nz; out.s=n.s; out.side=side;
  }

  let a={},b={};
  for(const [profile,side,points] of rails) {
    const concrete=profile==='concrete', bridge=profile==='bridge', timber=profile==='wood';
    for(let i=0;i<points.length;i+=2) {
      locate(b,points[i],points[i+1],side,1,4.9,true);
      const {x,y,z,nx,nz,s}=b;
      b.entry=land.onWay(x,z);
      mark(s,side);
      if(!concrete && !b.entry) {
        const top=y+(bridge?1.07:.71), foot=land.floor(x,z)-.12, w=timber?.17:.105;
        add(timber?pole:box,x+nx*.085,(foot+top)/2,z+nz*.085,w,top-foot,w,timber?wood:'#818886',Math.atan2(nx,nz),0,570);
      }
      if(i && !a.entry && !b.entry) {
        const dx=x-a.x, dz=z-a.z, dy=y-a.y, run=Math.hypot(dx,dz);
        const mx=(x+a.x)/2, my=(y+a.y)/2, mz=(z+a.z)/2;
        if(run>.1 && !land.onWay(mx,mz)) {
          const yaw=Math.atan2(dx,dz), tilt=-Math.atan2(dy,run), length=Math.hypot(run,dy)+.045;
          if(concrete) add(box,mx,my+.12,mz,.36,1.42,length,'#aaa89b',yaw,tilt,570);
          else if(profile==='tube') add(box,mx,my+.63,mz,.17,.18,length,metal,yaw,tilt,570);
          else add(beam,mx,my+.6,mz,.14,.31,length,'#c3c9c9',yaw,tilt,570);
          if(bridge) add(box,mx,my+1.07,mz,.14,.105,length,metal,yaw,tilt,570);
        }
      }
      const swap=a; a=b; b=swap;
    }
  }

  for(const [px,pz,side,steel,h] of lights) {
    locate(b,px,pz,side,1.65,5.55);
    const {nx,nz,s}=b;
    // Avoid a mapped driveway or building where the two surveys disagree.
    for(const shift of [0,-2,2,-4,4]) {
      const x=b.x+nz*shift, z=b.z-nx*shift;
      if(occupied(x,z,.4) || road.near(x,z).d<5.25) continue;
      const foot=land.floor(x,z)-.2, top=foot+h+.2, yaw=Math.atan2(-nx,-nz);
      const w=steel?.17:.24, reach=steel?1.5:1.95;
      add(pole,x,(foot+top)/2,z,w,top-foot,w,steel?metal:wood,0,0,760);
      add(box,x-nx*reach*.5,top-.21,z-nz*reach*.5,.085,.085,reach+.04,metal,yaw,-.19,760);
      const hx=x-nx*reach, hz=z-nz*reach, hy=top-.21+reach*.095;
      add(box,hx,hy,hz,.36,.155,.84,'#636f73',yaw,0,760);
      add(box,hx,hy-.09,hz,.30,.065,.67,'#fff4cf',yaw,0,760);
      reserve(x,z,1.1); mark(s,b.side);
      break;
    }
  }

  function marker(s,side,surveyed) {
    const {p,r,t,width}=road.at(s,pose), off=side*Math.max(4.9,width/2+1.55);
    const x=p.x+r.x*off, z=p.z+r.z*off, yaw=Math.atan2(-t.z,t.x);
    if(occupied(x,z,.2)) return;
    const top=p.y+(surveyed?1.13:.9), foot=land.floor(x,z)-.1;
    add(box,x,(foot+top)/2,z,.11,top-foot,.15,'#fff9df',yaw,0,460);
    add(box,x,top-.18,z,.12,.22,.16,'#252c30',yaw,0,460);
    add(box,x,top-.18,z,.13,.115,.055,'#fff6d7',yaw,0,460);
    mark(s,side);
  }
  for(const [x,z,side] of reflectors) marker(road.near(x,z).s,side,true);
  // NVDB type 20 only covers a few short stretches here; keep the world's
  // regular delineators on otherwise clear verges.
  for(let s=0;s<road.length;s+=48) for(const side of [-1,1]) {
    const i=Math.round(s/8);
    if(!((taken[i-1]|taken[i]|taken[i+1])&bit(side))) marker(s,side,false);
  }
}
