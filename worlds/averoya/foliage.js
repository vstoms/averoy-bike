import * as THREE from 'three';

// Coverage below which a leaf pixel is dropped: low with multisampling, half without.
export const foliageEdge={value:.05};

// Several intersecting cutouts per crown keep a ragged silhouette from either
// direction. The real, tapered trunk below them stays round in grazing light.
function cards() {
  const count=3;
  const p=[], uv=[], indices=[];
  for(let i=0;i<count;i++) {
    const angle=i*Math.PI/count, x=.5*Math.cos(angle), z=.5*Math.sin(angle), j=i*4;
    p.push(-x,0,-z,x,0,z,-x,1,-z,x,1,z);
    uv.push(0,0,1,0,0,1,1,1); indices.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  const shape=new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  shape.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  shape.setIndex(indices); shape.computeVertexNormals(); return shape;
}

// Near conifers have individual sprays, spiralled up the stem. Pines carry a
// rounded, gappy crown; spruces taper to a point with drooping lower boughs.
function boughs(rand,pine) {
  const positions=[],uv=[],indices=[], tiers=pine?18:24;
  for(let tier=0;tier<tiers;tier++) {
    const f=tier/tiers, arms=pine?(tier<2?4:7):f<.75?6:4;
    for(let arm=0;arm<arms;arm++) {
      const angle=tier*2.4+(arm+rand()*.46)*Math.PI*2/arms;
      const x=Math.cos(angle),z=Math.sin(angle);
      const reach=pine ? (.27+rand()*.23)*Math.sqrt(Math.sin(Math.PI*(.2+.76*f))) : (.4+rand()*.1)*(1-.93*f);
      const base=.03+f*.93+rand()*.042, rise=pine ? -.055+f*.08+rand()*.095 : -.088*(1-f)+rand()*.052;
      const half=pine ? .05+rand()*.04 : .034+.03*(1-f), lean=rand()*.085-.042;
      const j=positions.length/3;
      for(const side of [-1,1]) {
        positions.push(0,base+side*half,0,
          x*reach-side*z*lean,base+rise+side*half,z*reach+side*x*lean);
      }
      const v=Math.floor(rand()*4)*.25;
      uv.push(0,v,1,v,0,v+.25,1,v+.25);
      indices.push(j,j+1,j+2,j+2,j+1,j+3);
    }
  }
  return surface(positions,uv,indices);
}

// Leaf sprays fill an egg-shaped volume, leaving sky between the outer twigs.
function leaves(rand) {
  const positions=[],uv=[],indices=[];
  for(let i=0;i<87;i++) {
    const f=(i+rand())/87, angle=i*2.4+rand(), wide=.43*Math.pow(Math.sin(Math.PI*Math.pow(.06+.9*f,.72)),.8);
    const r=wide*Math.sqrt(.25+.75*rand()), cx=Math.cos(angle)*r, cz=Math.sin(angle)*r, cy=.08+f*.86;
    const turn=rand()*Math.PI, half=.11+rand()*.07, tall=half*.62, tip=(rand()-.5)*.12;
    const x=Math.cos(turn)*half,z=Math.sin(turn)*half, j=positions.length/3;
    positions.push(cx-x-z*.3,cy-tall-tip,cz-z+x*.3, cx+x-z*.3,cy-tall+tip,cz+z+x*.3,
      cx-x+z*.3,cy+tall-tip,cz-z-x*.3, cx+x+z*.3,cy+tall+tip,cz+z-x*.3);
    const u=Math.floor(rand()*2)*.5,v=Math.floor(rand()*2)*.5;
    uv.push(u,v,u+.5,v,u,v+.5,u+.5,v+.5); indices.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  return surface(positions,uv,indices);
}

function surface(positions,uv,indices) {
  const shape=new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  shape.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  shape.setIndex(indices);shape.computeVertexNormals();return shape;
}

// Stagger small clumps instead of running a continuous wall of grass along the lane.
function verge(rand) {
  const p=[], uv=[], indices=[];
  for(let i=0;i<18;i++) {
    const x=(i%9+rand()*.6)/9-.48, z=rand()-.5, w=.09+rand()*.07;
    const dz=rand()*.44-.22, h=.48+rand()*.65, j=i*4, u=rand()*.75;
    p.push(x-w,0,z-dz,x+w,0,z+dz,x-w+.02,h,z-dz,x+w+.02,h,z+dz);
    uv.push(u,0,u+.25,0,u,1,u+.25,1); indices.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  const shape=new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  shape.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  shape.setIndex(indices); shape.computeVertexNormals(); return shape;
}

export function foliage(rand,clock) {
  const materials=new Map();
  function paint(shape,w,h,draw,style='') {
    const turf=style==='turf', spray=style==='spray';
    const canvas=document.createElement('canvas'); canvas.width=w; canvas.height=h;
    const g=canvas.getContext('2d'); g.lineCap='round';
    function stroke(x,y,u,v,width,color) {
      g.beginPath(); g.moveTo(x,y); g.lineTo(u,v); g.lineWidth=width; g.strokeStyle=color; g.stroke();
    }
    draw(g,stroke);
    const map=new THREE.CanvasTexture(canvas); map.colorSpace=THREE.SRGBColorSpace; map.anisotropy=4;
    const bark=shape.isCylinderGeometry;
    const mat=new THREE.MeshLambertMaterial({map,side:bark?THREE.FrontSide:THREE.DoubleSide,alphaTest:bark?0:.32,alphaToCoverage:!bark});
    // Thin foliage transmits warm light. Keep backlit cutouts from going black.
    if(!bark) {
      mat.onBeforeCompile=shader=>{
        shader.uniforms.clock=clock; shader.uniforms.foliageEdge=foliageEdge;
        shader.vertexShader='uniform float clock; varying float crown; varying vec3 lie;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          crown=position.y;
          lie=${turf?'normalMatrix*normalize(cross(instanceMatrix[2].xyz,instanceMatrix[0].xyz))':'mat3(viewMatrix)*vec3(0.,1.,0.)'};
          vec3 root=instanceMatrix[3].xyz;
          // A front travels west across the field. Project it back through each
          // clump's yaw and scale, otherwise neighbours sway in random directions.
          vec2 wind=vec2(-.94,-.34);
          float front=clock*1.18-dot(root.xz,wind)*.17;
          float gust=.62+.43*sin(front)+.19*sin(2.7*front+root.z*.12);
          vec2 bend=wind*gust*crown*crown*instanceMatrix[1].y*${turf?'.145':'.019'};
          vec2 u=instanceMatrix[0].xz, v=instanceMatrix[2].xz;
          transformed.xz+=vec2(dot(bend,u)/dot(u,u),dot(bend,v)/dot(v,v));
          ${turf?'transformed.y*=1.-smoothstep(72.,108.,distance(root,cameraPosition));':''}
        `);
        shader.fragmentShader='uniform float foliageEdge; varying float crown; varying vec3 lie;\n'+shader.fragmentShader.replace('#include <normal_fragment_begin>',`
          #include <normal_fragment_begin>
          vec3 upward=normalize(lie);
          normal=normalize(upward+normal*${turf?'.24':'.55'});
        `).replace('#include <alphatest_fragment>',`
          diffuseColor.a=clamp((diffuseColor.a-.32)/max(fwidth(diffuseColor.a),.001)+.5,0.,1.);
          ${spray?'diffuseColor.a*=smoothstep(.08,.34,abs(dot(normalize(vNormal),normalize(vViewPosition))));':''}
          if(diffuseColor.a<foliageEdge) discard;
          diffuseColor.rgb*=${turf?'mix(1.05,1.4,crown)':'mix(.66,1.18,smoothstep(0.,.85,crown))'};
        `).replace('#include <opaque_fragment>',`
          float through=max(0.,dot(normalize(-vViewPosition),directionalLights[0].direction));
          outgoingLight+=diffuseColor.rgb*vec3(1.,.72,.4)*(.10+.75*through*through*through)*smoothstep(.0,.6,crown);
          gl_FragColor=vec4(outgoingLight,diffuseColor.a);
        `);
      };
      mat.customProgramCacheKey=()=>`sunlit-${style}`;
    }
    materials.set(shape,mat);
    return shape;
  }
  const trunk=paint(new THREE.CylinderGeometry(.12,.5,1,8,1,true).translate(0,.5,0),128,512,(g,line)=>{
    g.fillStyle='#99745b';g.fillRect(0,0,128,512);
    for(let i=0;i<3000;i++) {
      const x=rand()*128,y=rand()*512;
      line(x,y,x+rand()*3-1.5,y+rand()*38,rand()*3+.2,rand()<.6?'#35252152':'#ffdca137');
    }
  });
  const bark=paint(new THREE.CylinderGeometry(.1,.5,1,8,1,true).translate(0,.5,0),128,512,(g,line)=>{
    g.fillStyle='#e9e2d3';g.fillRect(0,0,128,512);
    for(let i=0;i<420;i++) {
      const x=rand()*128,y=rand()*512,w=rand()**2*30+3;
      line(x,y,x+w,y+rand()*3-1.5,rand()*3+.6,rand()<.4?'#3b342fcc':'#a99c8a88');
    }
    for(let i=0;i<160;i++) line(rand()*128,512,rand()*128,512-rand()**2*110,4,'#4a413999');
  });
  const needles=['#4f6a41','#637c4a','#7e8f54','#3f5839'];
  const needle=()=>needles[Math.floor(rand()*needles.length)];
  // Distant conifers: the whole tree on crossed cards.
  function conifer(tall) {
    return (g,line)=>{
      line(384,1024,384,20,9,tall?'#5e4c3a':'#a8704a');
      const rows=tall?34:17;
      for(let row=0;row<rows;row++) for(const sign of [-1,1]) {
        const f=row/rows, y=1000-960*f-rand()*18;
        const reach=tall ? (.8+rand()*.2)*345*(1-.95*f) : (.45+rand()*.55)*340*Math.sqrt(Math.sin(Math.PI*(.2+.76*f)));
        const rise=tall ? -48*(1-f)+rand()*22 : 20+rand()*70;
        for(let j=1;j<=26;j++) {
          const t=j/26,x=384+sign*t*reach,v=y-rise*t;
          if(j%3===0) line(384,y,x,v,2,'#5d4a36');
          if(!tall && t<.25) continue;
          for(let m=0;m<(tall?9:15);m++) {
            const spread=(tall?20:34)*(1.15-.6*t);
            const a=x+(rand()-.5)*spread*1.4,b=v+(rand()-.5)*spread+(tall?7:0);
            line(a,b,a+sign*rand()*13,b+(tall?rand()*13:-rand()*12),2+rand()*4,needle());
          }
        }
      }
    };
  }
  const pine=paint(cards(),768,1024,conifer(false));
  const spruce=paint(cards(),768,1024,conifer(true));
  function sprays(g,line) {
    for(let row=0;row<4;row++) {
      const mid=row*256+128;
      let last=mid;
      for(let i=1;i<=80;i++) {
        const t=i/80,x=735*t,y=mid+20*Math.sin(t*3.45)+rand()*5;
        line(x-10,last,x,y,11-9*t,'#7a5c42'); last=y;
        if(t<.08 || rand()<.1) continue;
        for(const side of [-1,1]) {
          const length=(.45+rand()*.55)*(1-.62*t), dx=length*110, dy=side*length*88;
          line(x,y,x+dx,y+dy,3,'#5f5a3c');
          for(let k=0;k<22;k++) {
            const f=rand(),a=x+dx*f,b=y+dy*f;
            line(a,b,a+6+rand()*20,b+rand()*32-18,2+rand()*4,needle());
          }
        }
      }
    }
  }
  const pineNear=paint(boughs(rand,true),768,1024,sprays), spruceNear=paint(boughs(rand,false),768,1024,sprays);
  const leaf=()=>`hsl(${38+rand()*20},${62+rand()*20}%,${42+rand()*26}%)`;
  const birch=paint(cards(),768,896,(g,line)=>{
    line(384,896,384,90,9,'#d9d0bf');
    for(let j=0;j<74;j++) {
      const f=rand(), wide=300*Math.pow(Math.sin(Math.PI*Math.pow(.06+.9*f,.72)),.8);
      const x=384+(rand()*2-1)*wide,y=850-f*800;
      line(384,Math.min(890,y+90),x,y,2+rand()*3,'#7d6a58');
      for(let twig=0;twig<4;twig++) {
        const a=x+rand()*90-45,b=y+rand()*90-30;
        line(x,y,a,b,1.5,'#7d6a58');
        for(let k=0;k<44;k++) {
          const u=a+(rand()+rand()-1)*44,v=b+(rand()+rand()-1)*54;
          line(u,v,u+rand()*8-4,v+rand()*8,3+rand()*5,leaf());
        }
      }
    }
  });
  const birchNear=paint(leaves(rand),1024,1024,(g,line)=>{
    for(let tile=0;tile<4;tile++) {
      const ox=(tile%2)*512,oy=(tile>>1)*512;
      for(let j=0;j<17;j++) {
        const x=ox+90+rand()*332,y=oy+90+rand()*300;
        line(ox+256,oy+256,x,y,3,'#75604d');
        for(let k=0;k<46;k++) {
          const u=x+(rand()+rand()-1)*76,v=y+(rand()+rand()-.8)*84;
          line(u,v,u+rand()*10-5,v+rand()*12,6+rand()*8,leaf());
        }
      }
    }
  },'spray');
  const grass=paint(verge(rand),1024,256,(g,line)=>{
    for(let i=0;i<1150;i++) {
      const x=rand()*1024,y=247-rand()**1.5*(156+43*Math.sin(x*.031)),dx=rand()*56-18;
      const color=`hsl(${50+rand()*26},${26+rand()*26}%,${34+rand()*34}%)`;
      line(x,259,x+dx*.3,128+y*.5,2+rand()*4,color);
      line(x+dx*.3,128+y*.5,x+dx,y,1.4+rand()*2,color);
      if(i%12===0) line(x+dx,y,x+dx*1.12,y-14,3,'#e6cf94');
    }
  },'turf');
  const scrub=paint(cards(),512,384,(g,line)=>{
    for(let i=0;i<95;i++) {
      const x=256+(rand()-.5)*450,y=50+Math.abs(x-256)*.62+rand()*230;
      line(256+rand()*150-75,384,x,y,3,'#6a5140');
      for(let j=0;j<65;j++) {
        const a=x+(rand()-.5)*54,b=y+rand()*87-42;
        line(a,b,a+rand()*18-9,b+rand()*15,4+rand()*5,`hsl(${22+rand()*42},${42+rand()*22}%,${28+rand()*28}%)`);
      }
    }
  });
  return {materials,trunk,bark,pine,pineNear,spruce,spruceNear,birch,birchNear,grass,scrub};
}
