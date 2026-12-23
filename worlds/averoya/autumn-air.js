import * as THREE from 'three';

// Soft, overlapping wisps. A per-instance opacity lets each one dissolve
// as it spreads without changing the opacity of the whole plume.
function smokeMesh(capacity) {
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=64;
  const g=canvas.getContext('2d'), gradient=g.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'white'); gradient.addColorStop(.45,'rgba(255,255,255,.52)');
  gradient.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=gradient; g.fillRect(0,0,64,64);
  const material=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),color:0xeee1d3,transparent:true,depthWrite:false});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float density; varying float alpha;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nalpha=density;');
    shader.fragmentShader='varying float alpha;\n'+shader.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\ndiffuseColor.a*=alpha;');
  };
  material.customProgramCacheKey=()=>'chimney-smoke';
  const plane=new THREE.PlaneGeometry();
  plane.setAttribute('density',new THREE.InstancedBufferAttribute(new Float32Array(capacity),1));
  return new THREE.InstancedMesh(plane,material,capacity);
}

export function autumnAir({scene,camera,onFrame,random},clock) {
  const rand=random(1103), cells=new Map(), key=(x,z)=>x*4096+z;
  function source(x,y,z,w=0,h=0) {
    const id=key(Math.floor(x/96),Math.floor(z/96));
    if(!cells.has(id)) cells.set(id,[]);
    cells.get(id).push({x,y,z,w,h,seed:rand()});
  }
  const leaf=new THREE.Shape();
  leaf.moveTo(0,.6); leaf.lineTo(.33,.03); leaf.lineTo(.24,-.29);
  leaf.lineTo(0,-.45); leaf.lineTo(-.24,-.29); leaf.lineTo(-.33,.03);
  const leaves=new THREE.InstancedMesh(new THREE.ShapeGeometry(leaf),
    new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),512);
  const colours=[0xffc452,0xe89635,0xedba61,0xc66b28,0xffdf89].map(c=>new THREE.Color(c));
  const smoke=smokeMesh(1024), density=smoke.geometry.getAttribute('density');
  const pose=new THREE.Object3D(), {smoothstep}=THREE.MathUtils;
  leaves.name='Falling birch leaves'; smoke.name='Chimney smoke';
  for(const mesh of [leaves,smoke]) {
    mesh.frustumCulled=false; // Instances are already selected around the moving camera.
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count=0; scene.add(mesh);
  }
  onFrame(()=>{
    const t=clock.value, eye=camera.position, cx=Math.floor(eye.x/96), cz=Math.floor(eye.z/96);
    leaves.count=smoke.count=0;
    for(let i=cx-3;i<=cx+3;i++) for(let j=cz-3;j<=cz+3;j++) {
      const sources=cells.get(key(i,j)); if(!sources) continue;
      for(const {x,y,z,w,h,seed} of sources) {
        const d2=(x-eye.x)**2+(z-eye.z)**2;
        if(d2>(h?65:260)**2) continue;
        // Match the direction and travelling wave in foliage.js.
        const front=t*1.18+(x*.94+z*.34)*.17;
        if(h) {
          const fade=1-smoothstep(d2,42**2,65**2);
          for(let n=0;n<5 && leaves.count<leaves.instanceMatrix.count;n++) {
            const phase=seed*31+n*2.4, age=(t/(6+seed*3)+seed+n*.2)%1;
            const flutter=phase+t*3.5, drift=age*(7+4*seed)+.65*Math.sin(front+phase);
            pose.position.set(x+w*.34*Math.cos(phase)-drift*.94,
              y+h*(.56+.2*Math.sin(phase)-age*1.05)+.12*Math.sin(flutter),
              z+w*.34*Math.sin(phase)-drift*.34+.65*Math.cos(flutter*.6));
            pose.rotation.set(flutter,.95*Math.sin(flutter),phase+t*2);
            pose.scale.setScalar((.11+.06*seed)*fade*smoothstep(age,0,.09)*(1-smoothstep(age,.8,1)));
            pose.updateMatrix(); leaves.setColorAt(leaves.count,colours[(Math.floor(seed*5)+n)%5]);
            leaves.setMatrixAt(leaves.count++,pose.matrix);
          }
        } else {
          const fade=1-smoothstep(d2,180**2,260**2);
          pose.quaternion.copy(camera.quaternion);
          for(let n=0;n<20 && smoke.count<smoke.instanceMatrix.count;n++) {
            const age=(t/(7+seed*2)+seed+n/20)%1;
            const bend=age*age*(9+3*seed)+age*Math.sin(front-age*5);
            pose.position.set(x-.94*bend,y+age*9,z-.34*bend+.5*age*Math.sin(front+age*9));
            pose.scale.setScalar(.72+age*4.4); pose.updateMatrix();
            density.setX(smoke.count,.23*fade*(1-age)**2);
            smoke.setMatrixAt(smoke.count++,pose.matrix);
          }
        }
      }
    }
    for(const mesh of [leaves,smoke]) {
      mesh.visible=mesh.count>0;
      if(mesh.visible) mesh.instanceMatrix.needsUpdate=true;
    }
    if(leaves.visible) leaves.instanceColor.needsUpdate=true;
    if(smoke.visible) density.needsUpdate=true;
  });
  return {birch:source,chimney:source};
}
