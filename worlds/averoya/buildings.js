import * as THREE from 'three';
import {houses} from './houses.js';

// Split the walls and roof at the ridge. This keeps the pitch continuous
// across L-shaped footprints rather than replacing them with bounding boxes.
function ridgePoint(a,b) {
  const t=a.side/(a.side-b.side);
  return {x:a.x+t*(b.x-a.x),z:a.z+t*(b.z-a.z),side:0};
}

function inside(points,x,z) {
  let odd=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++) {
    const a=points[i],b=points[j];
    if((a.z>z)!==(b.z>z) && x<(b.x-a.x)*(z-a.z)/(b.z-a.z)+a.x) odd=!odd;
  }
  return odd;
}

function splitFace(face,sign) {
  const out=[];
  for(let i=0;i<face.length;i++) {
    const a=face[i], b=face[(i+1)%face.length];
    if(a.side*sign>=0) out.push(a);
    if(a.side*b.side<0) out.push(ridgePoint(a,b));
  }
  return out;
}

// Push the footprint outward for the eaves, with mitred corners.
function overhang(points,orientation,reach) {
  const n=points.length, normals=points.map((a,i)=>{
    const b=points[(i+1)%n], dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)||1;
    return [orientation*dz/len,-orientation*dx/len];
  });
  return points.map((p,i)=>{
    const [a,b]=normals[(i+n-1)%n],[c,d]=normals[i], k=reach/Math.max(.6,1+a*c+b*d);
    return {x:p.x+(a+c)*k,z:p.z+(b+d)*k};
  });
}

// Boards, tiles and ribbed sheet are drawn in the shader from metres along each
// surface, and fade to their average before they get finer than a pixel.
const PLAIN=0, UPRIGHT=1, LAPPED=2, TILES=3, SHEET=4;
function cladding() {
  const material=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,flatShading:true});
  material.onBeforeCompile=shader=>{
    shader.vertexShader=`attribute vec3 skin; varying vec3 coat;
      ${shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncoat=skin;')}`;
    shader.fragmentShader=`varying vec3 coat;
      float board(float i){ return fract(sin(i*12.9898)*43758.5453); }
      ${shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        float type=floor(coat.z+.5);
        vec2 unit=type<1.5?vec2(coat.x/.17,0.):type<2.5?vec2(coat.y/.15,0.):type<3.5?coat.xy/vec2(.3,.36):vec2(coat.x/.28,0.);
        vec2 cell=fract(unit), soft=1.-smoothstep(vec2(.22),vec2(.8),fwidth(unit));
        float shade=1.;
        if(type>.5 && type<2.5) {
          float gap=1.-smoothstep(.04,.17,type<1.5?min(cell.x,1.-cell.x):cell.x);
          shade=mix(.93,(1.-.5*gap)*(.92+.16*board(floor(unit.x))),soft.x);
          shade*=.86+.14*smoothstep(.2,1.3,coat.y);
        } else if(type>2.5 && type<3.5) {
          float lip=1.-smoothstep(.0,.2,cell.y);
          shade=mix(.9,1.-.5*lip,soft.y)*mix(.94,.76+.3*sin(3.1416*cell.x),soft.x);
          shade*=mix(1.,.9+.2*board(floor(unit.x)+37.*floor(unit.y)),soft.x*soft.y);
        } else if(type>3.5) shade=mix(.93,.8+.26*smoothstep(.1,.4,abs(cell.x-.5)),soft.x);
        diffuseColor.rgb*=shade;`)}`;
  };
  material.customProgramCacheKey=()=>'cladding';
  return material;
}

export function village(scene, land, add, box, spire, pick, plots, cell, chimney) {
  const districts=new Map(), tint=new THREE.Color();
  const paint=['#a43929','#b34330','#f6f2e4','#f1eee1','#d79b44','#d2d8cb','#647888'];
  const lamp=new THREE.Color(3.4,1.75,.62);   // brighter than white: a lit room at dusk
  const slate='#39434a', white='#fff9df', timber='#644533';
  for(const [x,z,w,d,yaw,kind,height,ground,outline] of houses) {
    const radius=Math.hypot(w,d)*.5, stave=kind==='stave', church=stave || kind==='church';
    const barn=kind==='barn' || kind==='farm_auxiliary', shed=['boathouse','shed','garage'].includes(kind);
    const n=land.nearby(x,z), close=n && n.d<110;
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    const points=outline.map(([u,v])=>({x:u,z:v,side:(u-x)*sin+(v-z)*cos}));
    const contour=points.map(p=>new THREE.Vector2(p.x,p.z));
    const orientation=THREE.ShapeUtils.isClockWise(contour)?-1:1;
    const faces=THREE.ShapeUtils.triangulateShape(contour,[]);
    if(!faces.length) continue;
    const span=Math.ceil((radius+3)/32);
    for(let i=-span;i<=span;i++) for(let j=-span;j<=span;j++) {
      const k=cell(x+i*32,z+j*32); if(!plots.has(k)) plots.set(k,[]); plots.get(k).push({x,z,r:radius+1});
    }
    const key=Math.floor(x/512)*4096+Math.floor(z/512);
    if(!districts.has(key)) districts.set(key,{xyz:[],rgb:[],skin:[]});
    const {xyz,rgb,skin}=districts.get(key);
    const levels=points.map(p=>land.floor(p.x,p.z));
    // Near the Garmin centreline the ground is graded to the recorded ride.
    // Seat the surveyed foundation on that mesh, extending it down the slope.
    const floor=Math.max(.1,THREE.MathUtils.clamp(ground,Math.min(...levels),Math.max(...levels)));
    const base=Math.min(floor,...levels)-.6;
    const peak=floor+(church?12.5:height), rise=Math.min(church?5.5:height*.37,d*.36), eave=peak-rise;
    const cap=p=>peak-rise*Math.min(1,Math.abs(p.side)*2/d);
    const siding=stave?'#784833':church?white:barn || kind==='boathouse'?pick(['#a03925','#963024','#b44734']):pick(paint);
    const tiles=church?slate:pick([slate,slate,'#843c2d','#52575c']);
    // Repeatable per-house variety that leaves the shared paint sequence alone.
    const quirk=k=>{const v=Math.sin(x*12.9898+z*78.233+k*37.719)*43758.5453; return v-Math.floor(v);};
    const home=['house','farm','cabin','semidetached_house','terrace','detached','hut'].includes(kind);
    const works=['industrial','warehouse','commercial','retail','sports_centre','office'].includes(kind);
    const wall=works?SHEET:barn || shed || stave || quirk(1)<.35?UPRIGHT:LAPPED, cover=works?SHEET:TILES;
    const trim=stave?'#4d3022':works?'#c9ccc8':white;
    // u runs along the ridge on roofs and along the wall elsewhere; v is slope distance or height.
    const pitch=Math.hypot(1,rise*2/d);
    const onRoof=(p)=>[(p.x-x)*cos-(p.z-z)*sin,Math.abs(p.side)*pitch];
    function triangle(a,ay,b,by,c,cy,color,type=PLAIN,map=null) {
      for(const [p,y] of [[a,ay],[b,by],[c,cy]]) { const [u,v]=map?map(p,y):[0,0]; skin.push(u,v,type); }
      xyz.push(a.x,ay,a.z,b.x,by,b.z,c.x,cy,c.z);
      tint.set(color);
      for(let j=0;j<3;j++) rgb.push(tint.r,tint.g,tint.b);
    }
    // The roof continues past the walls at the same pitch, edged with a bargeboard.
    const reach=shed?.24:church?.55:.45, lift=.05, deep=shed?.13:.2;
    const rim=overhang(points,orientation,reach).map(p=>({...p,side:(p.x-x)*sin+(p.z-z)*cos}));
    const drip=p=>peak+lift-rise*Math.min(1+reach*2/d,Math.abs(p.side)*2/d);
    let eaves=THREE.ShapeUtils.triangulateShape(rim.map(p=>new THREE.Vector2(p.x,p.z)),[]);
    if(!eaves.length) eaves=faces;
    for(let i=0;i<rim.length;i++) {
      const a=rim[i],b=rim[(i+1)%rim.length], parts=a.side*b.side<0?[a,ridgePoint(a,b),b]:[a,b];
      for(let j=1;j<parts.length;j++) {
        const u=parts[j-1],v=parts[j],uy=drip(u)+.02,vy=drip(v)+.02;
        triangle(u,uy-deep,v,vy-deep,u,uy,trim); triangle(v,vy-deep,v,vy,u,uy,trim);
      }
    }
    for(const face of eaves) {
      const vertices=face.map(i=>rim[i]);
      for(const sign of [-1,1]) {
        const f=splitFace(vertices,sign);
        for(let j=2;j<f.length;j++) triangle(f[0],drip(f[0]),f[j-1],drip(f[j-1]),f[j],drip(f[j]),tiles,cover,onRoof);
      }
    }
    if(home && radius>4) {
      const count=radius>9 && quirk(2)<.4?2:1;
      for(let i=0;i<count;i++) {
        const u=(quirk(3+i)*.5-.25+(count>1?i*.5-.25:0))*w*.7;
        const cx=x+u*cos,cz=z-u*sin;
        if(!points.length || !inside(points,cx,cz)) continue;
        add(box,cx,peak+.25,cz,.72,1.5,.58,quirk(5)<.5?'#8a5a48':'#b9b2a4',yaw);
        add(box,cx,peak+1.03,cz,.86,.1,.72,'#4c4d4d',yaw);
        if(i===0 && quirk(7)<.32) chimney(cx,peak+1.08,cz);
      }
    }
    for(let i=0;i<points.length;i++) {
      const a=points[i], b=points[(i+1)%points.length];
      const size=Math.hypot(b.x-a.x,b.z-a.z)||1, ux=(b.x-a.x)/size, uz=(b.z-a.z)/size;
      function panel(u,v) {
        const plinth=floor+.24;
        triangle(u,base,v,base,u,plinth,'#807d75'); triangle(v,base,v,plinth,u,plinth,'#807d75');
        const run=(p,y)=>[(p.x-a.x)*ux+(p.z-a.z)*uz,y-floor];
        triangle(u,plinth,v,plinth,u,cap(u),siding,wall,run); triangle(v,plinth,v,cap(v),u,cap(u),siding,wall,run);
      }
      if(a.side*b.side<0) {
        const mid=ridgePoint(a,b);
        panel(a,mid);panel(mid,b);
      } else panel(a,b);
      if(!close) continue;
      const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz),angle=-Math.atan2(dz,dx);
      // Corner boards, on real corners only.
      const back=points[(i+points.length-1)%points.length], bx=a.x-back.x,bz=a.z-back.z;
      if(!works && Math.abs(bx*dz-bz*dx)>.35*len*Math.hypot(bx,bz)) {
        const top=cap(a)-.04, foot=floor+.2;
        if(top-foot>1) add(box,a.x,(top+foot)/2,a.z,.2,top-foot,.2,barn || home || shed || church?trim:siding,angle);
      }
      if(len<2.7) continue;
      const count=Math.floor(len/(barn?5:3)) || 1;
      for(let j=0;j<count;j++) {
        const t=(j+.5)/count, u=a.x+dx*t,v=a.z+dz*t;
        const nx=orientation*dz/len, nz=-orientation*dx/len;
        if(shed || (j===0 && len>5 && Math.abs(a.side-b.side)>d*.65)) {
          const doorH=Math.min(2.4,eave-floor-.1);
          add(box,u+nx*.05,floor+doorH/2,v+nz*.05,shed?2.4:1.4,doorH,.13,timber,angle);
          if(shed) break;
        } else {
          const mid=floor+(eave-floor)*.56,h=church?3:Math.min(1.45,(eave-floor)*.48);
          add(box,u+nx*.05,mid,v+nz*.05,1.4,h,.11,white,angle);
          add(box,u+nx*.12,mid,v+nz*.12,1.16,h*.82,.06,home && quirk(i*17+j+9)<.2?lamp:'#2e4452',angle);
          add(box,u+nx*.13,mid-h/2-.03,v+nz*.13,1.56,.07,.2,trim,angle);
          add(box,u+nx*.16,mid,v+nz*.16,.075,h*.82,.04,white,angle);
        }
      }
    }
    if(church) {
      const u=stave?0:-w*.36, tx=x+u*cos,tz=z-u*sin;
      add(box,tx,floor+(stave?12:9),tz,stave?3:5,stave?4:11,stave?3:5,siding,yaw);
      add(spire,tx,floor+(stave?17:19),tz,stave?2.3:4,stave?7:10,stave?2.3:4,slate,yaw);
      if(stave) for(const side of [-1,1]) for(let a=-9;a<=9;a+=4.5) {
        const l=side*(d/2+1.3);
        add(box,x+a*cos+l*sin,floor+3,z-a*sin+l*cos,.32,7,.35,timber,yaw,-side*.46);
      }
    }
  }
  const material=cladding();
  for(const {xyz,rgb,skin} of districts.values()) {
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
    geo.setAttribute('skin',new THREE.Float32BufferAttribute(skin,3));
    geo.computeVertexNormals();
    const block=new THREE.Mesh(geo,material);block.castShadow=block.receiveShadow=true;scene.add(block);
  }
}
