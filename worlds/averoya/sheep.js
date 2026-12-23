import * as THREE from 'three';

// The neck and head pivot together at the shoulder. Both halves face +X.
function sheepShape(head) {
  const positions=[], colours=[], wool='#fff6db', face='#493830', hoof='#241f20';
  function oval(x,y,z,w,h,d,colour,tilt=0) {
    const shape=new THREE.DodecahedronGeometry(1).scale(w,h,d).rotateZ(tilt).translate(x,y,z);
    const p=shape.attributes.position, c=new THREE.Color(colour);
    positions.push(...p.array);
    for(let i=0;i<p.count;i++) colours.push(c.r,c.g,c.b);
  }
  if(head) {
    oval(.17,0,0,.32,.19,.21,wool);
    oval(.42,0,0,.23,.16,.15,face,-.32);
    oval(.56,-.085,0,.125,.1,.115,hoof);
    oval(.33,.107,0,.16,.1,.17,wool);
    for(const side of [-1,1]) {
      oval(.32,.07,side*.185,.07,.045,.145,face);
      oval(.466,.033,side*.136,.023,.024,.02,'#100d0c');
    }
  } else {
    oval(0,.62,0,.72,.39,.37,wool);
    for(const x of [-.35,0,.35]) oval(x,.71,0,.36,.33,.38,wool);
    oval(-.64,.61,0,.1,.18,.12,'#e5d6b9',-.4);
    for(const x of [-.39,.39]) for(const z of [-.18,.18]) {
      oval(x,.43,z,.135,.23,.125,wool);
      oval(x,.21,z,.072,.27,.066,face);
      oval(x+.015,.03,z,.079,.09,.074,hoof);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  geometry.computeVertexNormals();
  return geometry;
}

export function sheep({scene,road,camera,random,onFrame},land,{occupied,blocked,keep,settled}) {
  const rand=random(1729), flocks=[], pose=road.at(0), animal=new THREE.Object3D(), tint=new THREE.Color();
  const body=sheepShape(false), head=sheepShape(true);
  const material=new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true});
  const {cover,floor}=land;
  // Sample both verges over short stretches: a narrow uphill field may be
  // the only visible pasture for kilometres on the coastal sections.
  for(let s=320,side=1;s<road.length;s+=20,side=-side) {
    road.at(s,pose);
    const {p,r,t}=pose, off=side*(14+rand()*4);
    const cx=p.x+r.x*off, cz=p.z+r.z*off;
    if(cover(cx,cz)!==2 || settled(cx,cz)>=7 || floor(cx,cz)<p.y-.9) continue;
    const flock=[], target=6+Math.floor(rand()*6);
    for(let i=0;i<42 && flock.length<target;i++) {
      const along=(rand()-.5)*26, across=(rand()-.5)*13;
      const x=cx+t.x*along+r.x*across, z=cz+t.z*along+r.z*across;
      if(cover(x,z)!==2 || occupied(x,z,2) || blocked(x,z) || road.near(x,z).d<11.5) continue;
      const y=floor(x,z);
      if(y<1 || Math.hypot(floor(x+1,z)-floor(x-1,z),floor(x,z+1)-floor(x,z-1))>.32) continue;
      if(flock.some(a=>(a.x-x)**2+(a.z-z)**2<2.3**2)) continue;
      flock.push({x,y,z,phase:rand()*Math.PI*2,rate:.38+rand()*.26});
    }
    if(flock.length<4) continue;
    const group=new THREE.Group(), bodies=new THREE.InstancedMesh(body,material,flock.length);
    const heads=new THREE.InstancedMesh(head,material,flock.length);
    group.name='Grazing sheep'; group.position.set(cx,floor(cx,cz),cz);
    group.add(bodies,heads); scene.add(group);
    bodies.castShadow=heads.castShadow=bodies.receiveShadow=heads.receiveShadow=true;
    heads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    flock.forEach((a,i)=>{
      const size=rand()<.22?.7:.94+rand()*.18;
      animal.position.set(a.x,a.y,a.z).sub(group.position);
      const yaw=rand()*Math.PI*2, dx=Math.cos(yaw)*.5, dz=-Math.sin(yaw)*.5;
      const incline=Math.atan(floor(a.x+dx,a.z+dz)-floor(a.x-dx,a.z-dz));
      animal.rotation.set(0,yaw,incline,'YXZ'); animal.scale.setScalar(size); animal.updateMatrix();
      bodies.setMatrixAt(i,animal.matrix);
      tint.set(rand()<.1?'#967e68':rand()<.5?'#f5e9d2':'#ffffff');
      bodies.setColorAt(i,tint); heads.setColorAt(i,tint);
      keep(a.x,a.z,2.3);
    });
    // Include the full arc of the moving heads in the fixed culling bounds.
    bodies.computeBoundingSphere();
    heads.boundingSphere=bodies.boundingSphere.clone();
    heads.boundingSphere.radius+=.6;
    flocks.push({group,bodies,heads,flock});
    s+=950+rand()*700;
  }
  const base=new THREE.Matrix4(), neck=new THREE.Matrix4();
  let time=0;
  onFrame((state,dt)=>{
    time+=dt;
    for(const {group,bodies,heads,flock} of flocks) {
      group.visible=group.position.distanceToSquared(camera.position)<210**2;
      if(!group.visible) continue;
      for(let i=0;i<flock.length;i++) {
        const {phase,rate}=flock[i], a=time*rate+phase;
        // A few bites at a time, then a short look up over the fence.
        const lift=THREE.MathUtils.smoothstep(Math.sin(a),.71,.97);
        const angle=-1.06+.065*Math.sin(a*10)+1.57*lift;
        bodies.getMatrixAt(i,base);
        neck.makeRotationZ(angle).setPosition(.43,.69,0);
        heads.setMatrixAt(i,base.multiply(neck));
      }
      heads.instanceMatrix.needsUpdate=true;
    }
  });
}
