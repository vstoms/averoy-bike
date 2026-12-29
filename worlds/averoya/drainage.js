import * as THREE from 'three';
import { ditches, covers, mouths } from './drains.js';

// A ribbed iron basket with a continuous hoop partway up the dome.
function basket() {
  const profile=[[.5,0],[.46,.38],[.35,.69],[.32,.77],[.15,.96],[0,1]];
  const shape=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),28);
  const faces=shape.index.array, slots=[];
  for(let i=0;i<faces.length;i+=6) {
    const band=(i/6)%5;
    if(Math.floor(i/30)%2 && band!==2 && band!==4) continue;
    for(let j=i;j<i+6;j++) slots.push(faces[j]);
  }
  shape.setIndex(slots);
  return shape;
}

// The terrain stays intact. Low, grass-fringed spoil banks frame a narrow
// dark bed, with the feet of the outer slopes disappearing into the turf.
function banks() {
  // The grass on the shoulders falls away to a damp bed. Shared vertices
  // soften the banks, and the middle row breaks up long straight edges.
  const profile=[[-.5,-.7,0x81904e],[-.32,.88,0x939e54],[-.21,.82,0x818444],
                 [-.075,.17,0x53472e],[.075,.17,0x51452b],[.22,.74,0x77783b],
                 [.34,1,0x90a151],[.5,-.7,0x81904e]];
  const pos=[],uv=[],rgb=[],indices=[],tint=new THREE.Color(), stride=profile.length;
  for(let row=0;row<=2;row++) for(let i=0;i<stride;i++) {
    const [x,y,c]=profile[i], j=row*stride+i;
    pos.push(x+(row===1?.045:0),row===1?y*.78:y,row/2-.5);
    uv.push(x+.5,row); tint.setHex(c).toArray(rgb,j*3);
    if(i && row) indices.push(j-stride-1,j-1,j,j-stride-1,j,j-stride);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.setIndex(indices); geo.computeVertexNormals();
  return geo;
}

export function drainage(road,land,add,box,occupied,reserve,materials) {
  const pose=road.at(0), grate=basket(), channel=banks();
  materials.set(channel,new THREE.MeshLambertMaterial({map:land.turf,vertexColors:true}));
  const disk=new THREE.CylinderGeometry(.5,.5,1,14);
  const lip=[[0,-.5],[.38,-.5],[.5,.31],[.5,.45],[.46,.5],[.39,.5],[.39,.14]];
  const pipe=new THREE.LatheGeometry(lip.map(([r,y])=>new THREE.Vector2(r,y)),16).rotateX(Math.PI/2);
  const finish={plastic:'#4b4840',steel:'#818685',concrete:'#a8a496',box:'#aaa799',stone:'#817864'};
  const shadow='#231f19', range=185;

  // Zero side denotes an independent survey. Keep its longitudinal position
  // and its actual verge; H/V records on the axis need a width-based offset.
  function locate(out,x,z,side,radius,reach=0) {
    const near=road.near(x,z), {p,r,width}=road.at(near.s,pose);
    const sign=side || near.side, nx=sign*r.x, nz=sign*r.z;
    const edge=Math.max(width/2+1.9,5.3)+radius;
    const offset=Math.max(edge,reach,side ? width/2+2.9 : 0);
    const move=Math.max(0,offset-(x-p.x)*nx-(z-p.z)*nz);
    out.x=x+nx*move; out.z=z+nz*move;
    out.yaw=Math.atan2(nx,nz);
  }
  function clear(x,z,r) {
    if(occupied(x,z,r) || land.cover(x,z)>=4) return false;
    const n=road.near(x,z);
    return n.d-r>Math.max(4.85,road.at(n.s,pose).width/2+1.6);
  }
  const point={};
  for(const [px,pz,side,distance,width,kind] of covers) {
    const w=THREE.MathUtils.clamp(width,.42,1.2), r=w/2+.1;
    const reach=distance && side ? road.at(road.near(px,pz).s,pose).width/2+distance : 0;
    locate(point,px,pz,side,r,reach);
    const {x,z}=point;
    if(!clear(x,z,r) || land.onWay(x-r,z) || land.onWay(x+r,z) || land.onWay(x,z-r) || land.onWay(x,z+r)) continue;
    const y=land.floor(x,z);
    add(disk,x,y-.065,z,w+.16,.3,w+.16,finish.concrete,0,0,range);
    const lid=kind==='concrete' || kind==='iron';
    add(disk,x,y+.084,z,w,.04,w,lid?(kind==='iron'?'#59534b':'#8d897d'):shadow,0,0,range);
    if(!lid && kind!=='open') {
      const height=kind==='high'?.44:kind==='low'?.23:.045;
      add(grate,x,y+.105,z,w,height*w,w,'#706d60',0,0,range);
    }
    reserve(x,z,r+.75);
  }

  for(const [px,pz,side,bearing,width,height,material,reach] of mouths) {
    const wall=material==='stone' || material==='box', rim=wall?.13:.06;
    const w=width+2*rim, h=height+2*rim, d=wall?.52:.46;
    const radius=Math.hypot(w,d)/2;
    locate(point,px,pz,side,radius,reach);
    const {x,z}=point, yaw=bearing ?? point.yaw, nx=Math.sin(yaw), nz=Math.cos(yaw);
    if(!clear(x,z,radius) || land.onWay(x+nz*w/2,z-nx*w/2) || land.onWay(x-nz*w/2,z+nx*w/2)) continue;
    // Only the exposed crown of a large crossing projects above the bank.
    const top=land.floor(x,z)+Math.min(.6,h*.84), y=top-h/2;
    if(wall) {
      add(box,x,y,z,w,h,d,finish[material],yaw,0,range);
      add(box,x+nx*d/2,y,z+nz*d/2,width,height,.025,shadow,yaw,0,range);
      add(box,x,top,z,w+.13,.1,d+.14,'#979487',yaw,0,range);
    } else {
      add(pipe,x,y,z,w,h,d,finish[material],yaw,0,range);
      add(disk,x+nx*d*.17,y,z+nz*d*.17,w*.8,.025,h*.8,shadow,yaw,Math.PI/2,range);
    }
    reserve(x,z,radius+.72);
  }

  let a={},b={};
  const clearings=[];
  for(const [side,width,depth,points] of ditches) {
    const r=width/2, rise=Math.min(.2,depth*.32);
    let start=0, span=0, count=points.length/2-1;
    if(side) {
      start=road.near(points[0],points[1]).s;
      span=road.near(points[2],points[3]).s-start;
      if(Math.abs(span)>road.length/2) span-=Math.sign(span)*road.length;
      count=Math.ceil(Math.abs(span)/5);
    }
    if(!count) continue;
    for(let i=0;i<=count;i++) {
      if(side) {
        const {p,r:normal,width:roadWidth}=road.at(start+span*i/count,pose);
        const offset=side*(Math.max(roadWidth/2+1.95,5.3)+r);
        b.x=p.x+normal.x*offset; b.z=p.z+normal.z*offset;
      } else locate(b,points[2*i],points[2*i+1],0,r);
      b.clear=clear(b.x,b.z,r);
      if(b.clear) b.y=land.floor(b.x,b.z);
      if(i && b.clear && a.clear) {
        const dx=b.x-a.x, dz=b.z-a.z, dy=b.y-a.y, run=Math.hypot(dx,dz);
        const x=(a.x+b.x)/2, z=(a.z+b.z)/2, y=(a.y+b.y)/2;
        if(run>.25 && clear(x,z,r) && Math.abs(land.floor(x,z)-y)<.09 && !crossesWay(a.x,a.z,dx,dz,run,r)) {
          const yaw=Math.atan2(dx,dz), tilt=-Math.atan2(dy,run), length=Math.hypot(run,dy)+.08;
          add(channel,x,y,z,width,rise,length,depth>.4?'#ece6cd':'#ffffff',yaw,tilt,range);
          const keep=.15+Math.hypot(run/4,r*.52);
          clearings.push(x-dx/4,z-dz/4,keep,x+dx/4,z+dz/4,keep);
        }
      }
      const swap=a; a=b; b=swap;
    }
    // Wait until the end of the run so each bay does not block the next.
    for(let i=0;i<clearings.length;i+=3) reserve(clearings[i],clearings[i+1],clearings[i+2]);
    clearings.length=0;
  }

  function crossesWay(x,z,dx,dz,run,r) {
    const nx=dz*r/run, nz=-dx*r/run, steps=Math.ceil(run);
    for(let i=0;i<=steps;i++) {
      const u=x+dx*i/steps, v=z+dz*i/steps;
      if(land.onWay(u,v) || land.onWay(u+nx,v+nz) || land.onWay(u-nx,v-nz)) return true;
    }
    return false;
  }
}
