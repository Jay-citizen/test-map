(() => {
'use strict';
const game = document.getElementById('game');
const overlay = document.getElementById('overlay');
const hud = document.getElementById('hud');
const pause = document.getElementById('pause');
const promptEl = document.getElementById('prompt');
const toastEl = document.getElementById('toast');
const noteEl = document.getElementById('note');
const noteTitle = document.getElementById('noteTitle');
const noteText = document.getElementById('noteText');
const clueCountEl = document.getElementById('clueCount');
const flashStatusEl = document.getElementById('flashStatus');
const mapCanvas = document.getElementById('map');
const mapCtx = mapCanvas.getContext('2d');
if (!window.THREE) {
  document.getElementById('intro').innerHTML = '<h1>THREE.JS COULD NOT LOAD</h1><p>Please check your internet connection, then reload this page. The game loads Three.js from jsDelivr.</p>';
  return;
}

// ---------------------------------------------------------------------------
// Renderer, camera and materials
// ---------------------------------------------------------------------------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080b0c);
scene.fog = new THREE.FogExp2(0x090d0e, 0.018);
const camera = new THREE.PerspectiveCamera(76, innerWidth / innerHeight, 0.08, 115);
camera.position.set(3, 1.68, 22.5);
const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
game.appendChild(renderer.domElement);

const mat = (color, roughness=.86, metalness=0) => new THREE.MeshStandardMaterial({color, roughness, metalness});
const concrete = mat(0x454a49, .98), wallMat = mat(0x515655, .94), wallDark = mat(0x303736, .92), metal = mat(0x353e40, .65, .72);
const darkMetal = mat(0x1e2729, .6, .72), wood = mat(0x51453a, .92), rubber = mat(0x161c1d, .95), yellow = mat(0xb18a42, .78, .2);
const green = mat(0x23483e, .8), blue = mat(0x24495c, .72, .25), plastic = mat(0x59615e, .75, .12), screenMat = new THREE.MeshStandardMaterial({color:0x50c4b3, emissive:0x0b4a42, emissiveIntensity:1.5, roughness:.5});
const redScreen = new THREE.MeshStandardMaterial({color:0x9e2624, emissive:0x57100c, emissiveIntensity:1.0});
const mats = {metal,darkMetal,wood,rubber,yellow,green,blue,plastic,screenMat,redScreen};
// Procedural concrete/grime maps keep the floors and walls from looking flat.
function makeGrimeTexture(seed=1) {
  const c=document.createElement('canvas'); c.width=256; c.height=256;
  const g=c.getContext('2d'); g.fillStyle='#b9beb8'; g.fillRect(0,0,256,256);
  let n=seed>>>0; const rnd=()=>{n=(n*1664525+1013904223)>>>0;return n/4294967296;};
  for(let i=0;i<5200;i++){
    const shade=Math.floor(105+rnd()*115), alpha=.04+rnd()*.22;
    g.fillStyle=`rgba(${shade},${shade+2},${shade-2},${alpha})`;
    const r=.4+rnd()*2.8;g.beginPath();g.arc(rnd()*256,rnd()*256,r,0,Math.PI*2);g.fill();
  }
  for(let i=0;i<14;i++){
    g.strokeStyle=`rgba(48,55,53,${.08+rnd()*.12})`;g.lineWidth=.5+rnd()*1.5;
    g.beginPath();const x=rnd()*256,y=rnd()*256;g.moveTo(x,y);g.lineTo(x+(rnd()-.5)*90,y+(rnd()-.5)*35);g.stroke();
  }
  const tex=new THREE.CanvasTexture(c);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(4,4);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;return tex;
}
const grimeTexture=makeGrimeTexture(42), wallTexture=makeGrimeTexture(91);
concrete.map=grimeTexture;concrete.bumpMap=grimeTexture;concrete.bumpScale=.065;
wallMat.map=wallTexture;wallMat.bumpMap=wallTexture;wallMat.bumpScale=.045;
const colliders = [];
const flickerLights = [];
const interactables = [];
const clueFound = new Set();
let flashlightOwned = false, flashlightOn = false, gameStarted = false, noteOpen = false;
let yaw = 0, pitch = 0, toastTimer = 0;
const keys = Object.create(null);
const clock = new THREE.Clock();

function addBox(w,h,d, material, x,y,z, parent=scene, cast=true, receive=true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), material);
  mesh.position.set(x,y,z); mesh.castShadow = cast; mesh.receiveShadow = receive; parent.add(mesh); return mesh;
}
function addCollider(x,z,w,d) { colliders.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2}); }
function addFloor(points, material=concrete) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i=1;i<points.length;i++) shape.lineTo(points[i][0],points[i][1]);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(Math.PI/2);
  const mesh = new THREE.Mesh(geo, material); mesh.position.y=.015; mesh.receiveShadow=true; scene.add(mesh);
  return mesh;
}
function wallBox(w,d,x,z,material=wallMat,h=3.9) {
  const mesh=addBox(w,h,d,material,x,h/2,z);
  // AABB collision in the horizontal plane.
  addCollider(x,z,w+.10,d+.10);
  return mesh;
}
function wallX(x1,x2,z,gaps=[],material=wallMat) {
  const sorted=gaps.map(g=>[Math.max(x1,g[0]),Math.min(x2,g[1])]).filter(g=>g[1]>g[0]).sort((a,b)=>a[0]-b[0]);
  let cursor=x1;
  for(const g of sorted){ if(g[0]>cursor) wallBox(g[0]-cursor,.38,(g[0]+cursor)/2,z,material); cursor=Math.max(cursor,g[1]); }
  if(cursor<x2) wallBox(x2-cursor,.38,(x2+cursor)/2,z,material);
}
function wallZ(z1,z2,x,gaps=[],material=wallMat) {
  const sorted=gaps.map(g=>[Math.max(z1,g[0]),Math.min(z2,g[1])]).filter(g=>g[1]>g[0]).sort((a,b)=>a[0]-b[0]);
  let cursor=z1;
  for(const g of sorted){ if(g[0]>cursor) wallBox(.38,g[0]-cursor,x,(g[0]+cursor)/2,material); cursor=Math.max(cursor,g[1]); }
  if(cursor<z2) wallBox(.38,z2-cursor,x,(z2+cursor)/2,material);
}
function addDoorFrameX(x,z) {
  const m=darkMetal; addBox(.22,3.9,.34,x,0,z); // intentionally replaced below
}
function addDoorX(x1,x2,z,open=true) {
  // Industrial lintel and two dark metal jambs around a walk-through opening.
  const width=x2-x1, center=(x1+x2)/2;
  addBox(width,.22,.52,metal,center,3.82,z);
  addBox(.22,3.8,.5,metal,x1,1.9,z); addBox(.22,3.8,.5,metal,x2,1.9,z);
  if(!open) { wallBox(width,3.7,.38,center,z,wallDark); }
}
function signTexture(text) {
  const c=document.createElement('canvas'); c.width=512;c.height=128; const g=c.getContext('2d');
  g.fillStyle='#101819';g.fillRect(0,0,512,128);g.strokeStyle='#9a865b';g.lineWidth=5;g.strokeRect(6,6,500,116);
  g.fillStyle='#e6d5a7';g.font='bold 34px monospace';g.textAlign='center';g.textBaseline='middle';g.fillText(text.toUpperCase(),256,65);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
function addSign(text,x,y,z,rotation=0) {
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(3.1,.78),new THREE.MeshBasicMaterial({map:signTexture(text),side:THREE.DoubleSide}));
  mesh.position.set(x,y,z);mesh.rotation.y=rotation;scene.add(mesh);return mesh;
}

// ---------------------------------------------------------------------------
// Facility floors — coordinates follow the reference plan (north is -Z).
// ---------------------------------------------------------------------------
addFloor([[-12,-8],[13,-8],[13,-3],[16,-3],[16,8],[10,8],[10,10],[-8,10],[-8,7],[-13,7],[-13,-2],[-12,-2]]);
addFloor([[-12,-22],[-1,-22],[-1,-9],[-12,-9]]);
addFloor([[4,-21],[17,-21],[17,-9],[4,-9]]);
addFloor([[-25,-10],[-12,-10],[-12,3],[-25,3]]);
addFloor([[-35,2],[-25,2],[-25,14],[-35,14]]);
addFloor([[-25,14],[-8,14],[-8,24],[-25,24]]);
addFloor([[16,-2],[33,-2],[33,14],[16,14]]);
addFloor([[26,14],[38,14],[38,25],[26,25]]);
addFloor([[-1,19],[7,19],[7,25],[-1,25]]);
// Hallways joining zones, intentionally narrow and slightly irregular.
addFloor([[-10,-10],[-6,-10],[-6,-8],[-10,-8]]);
addFloor([[8,-10],[12,-10],[12,-8],[8,-8]]);
addFloor([[-14,-4],[-12,-4],[-12,1],[-14,1]]);
addFloor([[-27,4],[-25,4],[-25,10],[-27,10]]);
addFloor([[-23,12],[-20,12],[-20,15],[-23,15]]);
addFloor([[-13,7],[-10,7],[-10,15],[-13,15]]);
addFloor([[13,1],[17,1],[17,5],[13,5]]);
addFloor([[29,12],[32,12],[32,15],[29,15]]);
addFloor([[1,9],[5,9],[5,20],[1,20]]);
// Extra tucked-away service alcove off the machinery area.
addFloor([[-31,-8],[-26,-8],[-26,-4],[-31,-4]]);

// Main workshop boundary and room partitions; gaps are the doorways.
wallX(-12,13,-8,[[-10,-6],[8,12]]);
wallZ(-8,7,-12,[[-4,1]]);
wallZ(-3,8,13,[[1,5]]);
wallX(-12,-1,10,[]); wallX(7,14,10,[]);
// Storage.
wallX(-12,-1,-22,[]); wallZ(-22,-9,-12,[]); wallZ(-22,-9,-1,[]); wallX(-12,-1,-9,[[-10,-6]]);
// Testing.
wallX(4,17,-21,[]); wallZ(-21,-9,17,[]); wallZ(-21,-9,4,[]); wallX(4,17,-9,[[8,12]]);
// Machinery and service alcove.
wallX(-25,-12,-10,[]); wallZ(-10,3,-25,[[4,9]]); wallZ(-10,3,-12,[[-4,1]]); wallX(-25,-12,3,[]);
wallX(-31,-26,-8,[]); wallZ(-8,-4,-31,[]); wallZ(-8,-4,-26,[]); wallX(-31,-26,-4,[]);
// Repair bay.
wallX(-35,-25,2,[]); wallZ(2,14,-35,[]); wallZ(2,14,-25,[[4,9],[11,13]]); wallX(-35,-25,14,[[-23,-20]]);
// Electronics lab with one access opening and a side service door.
wallX(-25,-8,24,[]); wallZ(14,24,-25,[]); wallZ(14,24,-8,[]); wallX(-25,-8,14,[[-23,-20],[-13,-10]]);
// Experimental projects.
wallX(16,33,-2,[]); wallZ(-2,14,33,[]); wallZ(-2,14,16,[[1,5]]); wallX(16,33,14,[[29,32]]);
// Control room.
wallX(26,38,14,[[29,32]]); wallZ(14,25,26,[]); wallZ(14,25,38,[]); wallX(26,38,25,[]);
// Entrance bay and its corridor. Leave the south end open as the player start.
wallZ(19,25,-1,[]); wallZ(19,25,7,[]); wallX(-1,7,25,[]);
wallZ(10,19,1,[]); wallZ(10,19,5,[]);
// Structural divider fragments and industrial barriers create non-linear sightlines.
wallX(-5,1,-2,[] ,wallDark); wallX(3,8,2,[] ,wallDark); wallZ(-1,5,8,[] ,wallDark);
wallX(-22,-18,-3,[] ,wallDark); wallZ(-6,-1,-18,[] ,wallDark);
wallX(19,23,10,[] ,wallDark);
// Blocked routes: physical shutters / sealed wall panels rather than invisible barriers.
wallX(-4,1,-18,[],wallDark); wallZ(-17,-13,20,[],wallDark);

// Door frames on accessible openings.
addDoorX(-10,-6,-8); addDoorX(8,12,-9); addDoorX(-23,-20,14); addDoorX(-13,-10,14);
addDoorX(29,32,14);

// ---------------------------------------------------------------------------
// Reusable workshop props and equipment
// ---------------------------------------------------------------------------
function makeMeter(parent,x,y,z,orange=false) {
  const body=addBox(.40,.58,.16,orange?yellow:darkMetal,x,y,z,parent);
  body.rotation.z=-.06;
  addBox(.29,.16,.018,mat(0x10191a,.4),x,y+.12,z-.09,parent,false,false);
  addBox(.22,.09,.012,screenMat,x,y+.13,z-.105,parent,false,false);
  for(let i=0;i<3;i++) addBox(.055,.04,.015,metal,x-.09+i*.09,y-.05,z-.10,parent,false,false);
  const dial=new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,.025,18),yellow);dial.rotation.x=Math.PI/2;dial.position.set(x,y-.18,z-.105);parent.add(dial);
  // Probe leads.
  const curve1=new THREE.CatmullRomCurve3([new THREE.Vector3(x-.12,y-.22,z),new THREE.Vector3(x-.25,y-.36,z-.02),new THREE.Vector3(x-.28,y-.43,z-.12)]);
  const cable=new THREE.Mesh(new THREE.TubeGeometry(curve1,14,.012,5,false),mat(0x9c352b,.8));parent.add(cable);
  return body;
}
function makeOscilloscope(parent,x,y,z) {
  addBox(.72,.48,.46,plastic,x,y,z,parent);
  addBox(.52,.27,.018,mat(0x071414,.3),x,y+.065,z-.24,parent,false,false);
  addBox(.43,.012,.009,screenMat,x,y+.07,z-.253,parent,false,false);
  for(let i=0;i<3;i++){const knob=new THREE.Mesh(new THREE.CylinderGeometry(.045,.045,.035,12),yellow);knob.rotation.x=Math.PI/2;knob.position.set(x+.23,y-.1+i*.07,z-.25);parent.add(knob);}
  for(let i=0;i<4;i++) addBox(.05,.025,.012,metal,x-.23+i*.12,y-.18,z-.245,parent,false,false);
}
function makeResistor(parent,x,y,z,color=0xc48b45) {
  const r=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.23,10),mat(color,.55,.15));r.rotation.z=Math.PI/2;r.position.set(x,y,z);parent.add(r);
  for(let i=0;i<3;i++){const band=new THREE.Mesh(new THREE.CylinderGeometry(.036,.036,.018,10),mat(i===0?0x6b351b:i===1?0xd6c49a:0x7e4c2a,.55));band.rotation.z=Math.PI/2;band.position.set(x-.05+i*.06,y,z);parent.add(band);}
  const leadMat=mat(0xb7b8ac,.45,.65);
  for(const dx of [-.17,.17]){const lead=new THREE.Mesh(new THREE.CylinderGeometry(.008,.008,.13,5),leadMat);lead.rotation.z=Math.PI/2;lead.position.set(x+dx,y,z);parent.add(lead);}
}
function makeWorkbench(x,z,rotation=0,kind='repair', clutter=true) {
  const group=new THREE.Group(); group.position.set(x,0,z); group.rotation.y=rotation; scene.add(group);
  addBox(2.45,.16,1.12,wood,0,1.02,0,group);
  addBox(2.5,.045,1.16,metal,0,.925,0,group,false,false);
  for(const lx of [-1.08,1.08]) for(const lz of [-.43,.43]) addBox(.09,.94,.09,metal,lx,.47,lz,group);
  addBox(.78,.55,.82,darkMetal,-.68,.55,.02,group);
  addBox(.66,.08,.68,metal,-.68,.84,.02,group);
  if(clutter){
    if(kind==='test'||kind==='lab') makeOscilloscope(group,.12,1.34,-.24);
    makeMeter(group,.83,1.34,-.22,kind==='repair');
    addBox(.34,.24,.22,green,-.1,1.22,.25,group);
    for(let i=0;i<5;i++) makeResistor(group,-.7+i*.15,1.12,.28,0xb98b43);
    // Breadboard with component holes.
    addBox(.52,.045,.31,mat(0xd9d5c5,.8),.32,1.13,.27,group,false,false);
    for(let ix=0;ix<7;ix++) for(let iz=0;iz<3;iz++){
      const hole=new THREE.Mesh(new THREE.CylinderGeometry(.012,.012,.009,6),mat(0x303738));hole.position.set(.12+ix*.065,1.156,.18+iz*.085);group.add(hole);
    }
    // Loose wires across the bench.
    const colors=[0x9c3027,0x24649a,0xb99d3e];
    for(let i=0;i<3;i++){
      const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(-.8+i*.12,1.12,-.35),new THREE.Vector3(-.45+i*.1,1.18,-.14),new THREE.Vector3(.05+i*.1,1.12,-.28)]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve,16,.012,5,false),mat(colors[i],.7)));
    }
  }
  addCollider(x,z,2.25,1.0);
  return group;
}
function makeShelf(x,z,width=2.5,depth=.75,rotation=0) {
  const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=rotation;scene.add(g);
  for(const px of [-width/2,width/2]) for(const pz of [-depth/2,depth/2]) addBox(.075,2.65,.075,metal,px,1.325,pz,g);
  for(let level=0;level<4;level++){
    const y=.25+level*.74;addBox(width,.07,depth,metal,0,y,0,g);
    for(let i=0;i<4;i++){
      const bw=.36+((i+level)%2)*.16, bh=.28+((i*level)%2)*.12;
      const bx=-width/2+.28+i*(width-.55)/3;
      const boxMat=[green,plastic,wood,darkMetal][(i+level)%4];
      addBox(bw,bh,depth*.55,boxMat,bx,y+.07+bh/2,-.015,g);
      if(level===1&&i%2===0) addBox(bw*.78,.025,.02,y+.08+bh/2,0,g); // replaced by harmless visual labels below
    }
  }
  addCollider(x,z,width+.12,depth+.12);return g;
}
function makeMachine(x,z,scale=1,rotation=0) {
  const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=rotation;g.scale.setScalar(scale);scene.add(g);
  addBox(1.35,1.55,1.0,metal,0,.78,0,g);
  addBox(.82,.62,.04,darkMetal,0,1.05,-.53,g);
  addBox(.65,.42,.025,screenMat,0,1.08,-.56,g,false,false);
  addBox(.95,.16,.72,plastic,0,1.62,0,g);
  for(let i=0;i<3;i++){const col=new THREE.Mesh(new THREE.CylinderGeometry(.05,.05,.22,10),yellow);col.position.set(-.34+i*.34,1.8,0);g.add(col);}
  addBox(.7,.12,.08,rubber,0,.2,-.53,g);
  addCollider(x,z,1.5*scale,1.25*scale);return g;
}
function makeCrate(x,z,w=.75,h=.65,d=.7,rotation=0) {
  const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=rotation;scene.add(g);
  addBox(w,h,d,wood,0,h/2,0,g);
  for(let xx=-w/2+.13;xx<w/2;xx+=.23) addBox(.025,h*.84,d+.012,yellow,xx,h/2,0,g,false,false);
  addBox(w*.48,.13,.018,darkMetal,0,h*.65,-d/2-.012,g,false,false);
  addCollider(x,z,w+.08,d+.08);return g;
}
function makeChair(x,z,rotation=0) {
  const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=rotation;scene.add(g);
  addBox(.55,.13,.55,darkMetal,0,.52,0,g);
  addBox(.55,.68,.12,plastic,0,.91,.22,g);
  for(const dx of [-.22,.22])for(const dz of [-.22,.22])addBox(.055,.48,.055,metal,dx,.25,dz,g);
  addCollider(x,z,.62,.62);return g;
}
function makeLight(x,z,type='fluoro',power=1) {
  const g=new THREE.Group();g.position.set(x,3.68,z);scene.add(g);
  if(type==='bulb'){
    addBox(.22,.10,.22,metal,0,.22,0,g);
    const bulb=new THREE.Mesh(new THREE.SphereGeometry(.13,12,8),new THREE.MeshBasicMaterial({color:0xffdf9b}));bulb.position.y=.03;g.add(bulb);
  }else{
    addBox(1.6,.10,.38,metal,0,.18,0,g);
    addBox(1.42,.045,.23,new THREE.MeshStandardMaterial({color:0xffedc5,emissive:0x9d8551,emissiveIntensity:.85}),0,.105,0,g,false,false);
  }
  const light=new THREE.PointLight(type==='bulb'?0xffd69a:0xe0e9dc,(type==='bulb'?1.0:1.2)*power,type==='bulb'?8.5:10.5,2);
  light.position.set(0,-.08,0);light.castShadow=false;g.add(light);
  flickerLights.push({light,base:light.intensity,phase:Math.random()*6.28,amount:type==='bulb'?.12:.22});
}
function makeCable(points,color=0x3c4a48,r=.025) {
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(p[0],p[1],p[2])));
  const cable=new THREE.Mesh(new THREE.TubeGeometry(curve,Math.max(16,points.length*8),r,6,false),mat(color,.8));scene.add(cable);return cable;
}
function makeWallPipe(x1,z1,x2,z2,y=3.35,r=.07) {
  const a=new THREE.Vector3(x1,y,z1),b=new THREE.Vector3(x2,y,z2),dir=new THREE.Vector3().subVectors(b,a);
  const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r,r,dir.length(),8),metal);mesh.position.copy(a).add(b).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());scene.add(mesh);
}

// Storage racks, boxes and component drawers.
for(const [x,z,r] of [[-10,-18,0],[-7,-18,0],[-3,-18,0],[-10,-13,0],[-6,-13,0],[-2,-13,0]]) makeShelf(x,z,2.2,.72,r);
for(const p of [[-11,-20],[-2,-20],[-9,-11],[-3,-11]]) makeCrate(p[0],p[1],.65,.55,.62,(p[0]%2)*.1);
// Main workshop benches and mixed stations.
const mainBenches=[[-8,-4,.08],[-3,-5,0],[3,-5,.04],[9,-4,0],[-7,1,.02],[-1,1,.02],[5,1,0],[10,4,Math.PI/2],[-5,6,0],[2,6,0],[7,7,Math.PI/2]];
mainBenches.forEach((p,i)=>{makeWorkbench(p[0],p[1],p[2],i%3===0?'test':'repair');if(i%3===1)makeChair(p[0]+1.8,p[1]+.4,.4);});
// Testing area: larger, instrument-heavy benches.
for(const p of [[6,-17,0],[11,-17,0],[15,-13,Math.PI/2]]){makeWorkbench(p[0],p[1],p[2],'test');makeChair(p[0]+1.5,p[1]+.6,.1);}
for(const p of [[5,-12],[14,-19]]) makeMachine(p[0],p[1],.85);
// Machinery section.
for(const p of [[-22,-7],[-18,-7],[-22,-2],[-18,-2],[-14,-7],[-14,-1]]) makeMachine(p[0],p[1],.92,Math.PI/2);
makeShelf(-28,-6,2.4,.8);makeCrate(-29,-9,.7,.8,.65);
// Repair bay.
for(const p of [[-33,5],[-29,5],[-33,11],[-29,11]]){makeWorkbench(p[0],p[1],0,'repair');makeChair(p[0]+1.6,p[1]+.45,.2);}
// Electronics lab.
for(const p of [[-22,17],[-17,17],[-12,17],[-22,21],[-16,21]]) makeWorkbench(p[0],p[1],0,'lab');
for(const p of [[-24,19],[-10,22]]) makeShelf(p[0],p[1],1.7,.6,Math.PI/2);
// Experimental project chamber and its distinctive circular apparatus.
for(const p of [[19,0],[29,0],[19,11],[29,11]]) makeWorkbench(p[0],p[1],0,'test');
const platform=new THREE.Group();platform.position.set(24,0,6);scene.add(platform);
const disk=new THREE.Mesh(new THREE.CylinderGeometry(2.35,2.45,.28,48),darkMetal);disk.position.y=.18;disk.receiveShadow=true;platform.add(disk);
const ring=new THREE.Mesh(new THREE.TorusGeometry(1.9,.075,10,48),yellow);ring.rotation.x=Math.PI/2;ring.position.y=.34;platform.add(ring);
const ring2=new THREE.Mesh(new THREE.TorusGeometry(1.25,.045,8,40),metal);ring2.rotation.x=Math.PI/2;ring2.position.y=.37;platform.add(ring2);
for(let i=0;i<8;i++){
 const a=i*Math.PI/4;const px=Math.cos(a)*1.75,pz=Math.sin(a)*1.75;
 addBox(.36,.78,.36,metal,px,.65,pz,platform);
 addBox(.22,.16,.06,screenMat,px,.82,pz-.2,platform,false,false);
}
addBox(.68,1.5,.68,plastic,0,.92,0,platform);
addBox(.42,.42,.03,redScreen,0,1.03,-.36,platform,false,false);
addCollider(24,6,4.8,4.8);
// Control room desks and server racks.
for(const p of [[29,18],[34,18],[29,22]]){makeWorkbench(p[0],p[1],0,'test',false);makeChair(p[0],p[1]+1.05,Math.PI);}
for(const p of [[36,17],[36,21],[33,23]]) makeShelf(p[0],p[1],1.2,.85,Math.PI/2);
// Glowing control panels on the back wall.
for(let i=0;i<5;i++){
 addBox(1.05,1.05,.12,darkMetal,27.25+i*2.05,1.8,24.72);
 addBox(.84,.57,.025,new THREE.MeshStandardMaterial({color:0x123d3a,emissive:i%2?0x0a6557:0x102f71,emissiveIntensity:1.8}),27.25+i*2.05,1.88,24.64,false,false);
 for(let k=0;k<3;k++)addBox(.12,.045,.02,yellow,26.98+i*2.05+k*.2,1.43,24.63,false,false);
}
// Entrance equipment table; the flashlight can be picked up here.
makeWorkbench(-.2,22.1,.0,'repair');makeChair(1.7,22.8,.2);
// A few additional crates and discarded objects to make the facility feel used.
for(const p of [[-11,4],[-15,1],[-20,12],[-27,12],[13,8],[18,8],[21,12],[35,12],[24,20],[12,-2]]) makeCrate(p[0],p[1],.55,.45,.58,(p[0]%3)*.12);

// ---------------------------------------------------------------------------
// Visual dressing: wall rails, cables, floor markings, signs, ceiling lights.
// ---------------------------------------------------------------------------
// Partial industrial ceiling panels and exposed structural beams establish the
// indoor scale without making the rooms feel like low, sealed boxes.
const ceilingMat=mat(0x242c2d,.94,.28);
function ceilingPanel(x,z,w,d){const p=addBox(w,.14,d,ceilingMat,x,4.12,z,scene,false,false);p.receiveShadow=false;}
for(const x of [-9,-3,3,9]) for(const z of [-6,0,6]) ceilingPanel(x,z,5.6,5.6);
for(const x of [-9,-4]) for(const z of [-19,-13]) ceilingPanel(x,z,4.8,5.3);
for(const x of [7,13]) for(const z of [-18,-12]) ceilingPanel(x,z,5.2,5.2);
for(const x of [-22,-17]) for(const z of [-8,-2]) ceilingPanel(x,z,4.8,5.1);
for(const x of [-32,-28]) for(const z of [4,10]) ceilingPanel(x,z,4.4,5.0);
for(const x of [-22,-16,-10]) for(const z of [16,22]) ceilingPanel(x,z,4.7,4.2);
for(const x of [19,25,31]) for(const z of [0,7,12]) ceilingPanel(x,z,5.0,4.8);
for(const x of [29,35]) for(const z of [16,22]) ceilingPanel(x,z,4.6,4.8);
for(const x of [-8,-2,4,10]) addBox(.13,.2,18,metal,x,3.98,1.0,scene,false,false);
for(const z of [-7,-1,5]) addBox(25,.2,.13,metal,.5,3.98,z,scene,false,false);
// Low overhead cable trays and junction boxes.
for(const p of [[-10,-15],[-2,-15],[8,-15],[15,5],[-20,6],[4,11],[30,15]]){
  addBox(1.35,.12,.34,darkMetal,p[0],3.78,p[1],scene,false,false);
  addBox(.22,.18,.22,yellow,p[0]-.48,3.66,p[1],scene,false,false);
}
makeWallPipe(-11,-7,12,-7,3.42,.075);makeWallPipe(-24,-9,-13,-9,3.44,.07);makeWallPipe(18,-1,31,-1,3.42,.06);
makeWallPipe(-30,1,-30,13,3.38,.055);makeWallPipe(35,15,35,24,3.4,.05);
makeCable([[-8,3.2,-6],[-5,3.08,-5],[0,3.12,-4],[4,3.08,-5]],0x333c3c,.028);
makeCable([[18,3.0,1],[20,2.85,3],[22,2.9,5],[24,2.8,7]],0x432b28,.022);
// Hazard stripe decals around blocked paths and a few scuffed floor markings.
function stripe(x,z,w,d,rotation=0){const m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),new THREE.MeshBasicMaterial({color:0xb28a39,transparent:true,opacity:.58,side:THREE.DoubleSide}));m.rotation.x=-Math.PI/2;m.rotation.z=rotation;m.position.set(x,.035,z);scene.add(m);}
stripe(-1,-18,3,.17,0);stripe(20,-15,.18,2.8,0);stripe(-26,7,2.3,.15,0);stripe(18,14,2.1,.15,0);
for(const s of [['STORAGE',-6.5,-21.72,Math.PI],['TESTING AREA',10.5,-20.72,Math.PI],['MACHINERY',-18.3,-9.74,Math.PI],['REPAIR BAY',-30,2.22,Math.PI],['ELECTRONICS LAB',-16.5,23.72,0],['EXPERIMENTAL PROJECTS',24.5,-1.72,Math.PI],['CONTROL ROOM',32,24.72,0],['MAIN WORKSHOP',1,-7.72,Math.PI]]) addSign(s[0],s[1],3.02,s[2],s[3]);
// Industrial light layout — broad but intentionally uneven pools of illumination.
for(const p of [[-9,-18],[-4,-18],[-9,-12],[9,-18],[15,-12],[-22,-7],[-18,-3],[-30,5],[-30,11],[-21,17],[-14,20],[-8,16],[-7,-5],[-1,-5],[7,-5],[11,3],[-7,6],[2,6],[8,7],[19,0],[29,0],[19,11],[29,11],[30,17],[35,22],[2,22],[4,15]]) makeLight(p[0],p[1],(p[0]+p[1])%4===0?'bulb':'fluoro',p[0]===32?.68:1);
// A few local point lights in darker corners.
const emergency1=new THREE.PointLight(0x327b70,.65,8);emergency1.position.set(35,2.5,20);scene.add(emergency1);
const emergency2=new THREE.PointLight(0xb5803c,.45,7);emergency2.position.set(-31,2.2,10);scene.add(emergency2);
// Room-specific signs and a floor-level directional arrow near the entrance.
const arrow = new THREE.Mesh(new THREE.ConeGeometry(.28,.65,3),new THREE.MeshBasicMaterial({color:0xd2ad70}));arrow.rotation.x=Math.PI/2;arrow.position.set(3, .12, 17.2);scene.add(arrow);

// Dust motes drifting through the room.
const dustCount=130, dustPos=new Float32Array(dustCount*3), dustVel=[];
for(let i=0;i<dustCount;i++){dustPos[i*3]=(Math.random()*68)-34;dustPos[i*3+1]=.5+Math.random()*2.9;dustPos[i*3+2]=(Math.random()*48)-23;dustVel.push((Math.random()-.5)*.12);}
const dustGeo=new THREE.BufferGeometry();dustGeo.setAttribute('position',new THREE.BufferAttribute(dustPos,3));
const dust=new THREE.Points(dustGeo,new THREE.PointsMaterial({color:0xc4d1c8,size:.035,transparent:true,opacity:.24,depthWrite:false}));scene.add(dust);

// ---------------------------------------------------------------------------
// Interactions and story clues
// ---------------------------------------------------------------------------
function addInteractable(id,label,x,z,type,title,text) { interactables.push({id,label,x,z,type,title,text}); }
addInteractable('flashlight','Pick up the flashlight',1.25,21.45,'flashlight','FLASHLIGHT ACQUIRED','A heavy inspection flashlight. Its beam is narrow, but it should help in the darker sections. Press F to switch it on or off.');
addInteractable('clue-storage','Inspect the component drawer',-5.5,-14.7,'clue','ANOMALY 01 · STORAGE','The drawer is labelled 330 Ω, but every resistor inside is marked 500 Ω. The inventory terminal insists that the drawer has not been opened tonight.');
addInteractable('clue-testing','Inspect the oscilloscope',11,-15.4,'clue','ANOMALY 02 · TESTING AREA','The oscilloscope is tracing a clean repeating pulse. You disconnect both probes, but the waveform continues. The trace has the same rhythm as a heartbeat.');
addInteractable('clue-lab','Inspect the multimeter',-15.8,20.0,'clue','ANOMALY 03 · ELECTRONICS LAB','The multimeter display reads OL. After a moment it changes to 00.0, then displays a temperature reading. The rotary selector has not moved.');
addInteractable('clue-control','Inspect the monitor',31.4,18.1,'clue','ANOMALY 04 · CONTROL ROOM','A security monitor shows the workshop entrance. The image is several seconds behind — except your character is visible standing at the central workbench.');
addInteractable('locked-service','Inspect the sealed service shutter',-2.0,-17.0,'locked','SEALED SERVICE ROUTE','The shutter is jammed from the other side. Yellow hazard tape has been wrapped around the locking wheel. This route is not accessible tonight.');
addInteractable('machine-note','Inspect the machinery',-18,-2.0,'story','MACHINE LOG','The machine is powered, but its emergency stop is engaged. A maintenance sticker has been scratched out. Someone has written: “DO NOT FOLLOW THE TEST TONE.”');
addInteractable('platform-note','Inspect the experimental platform',24,9.1,'story','EXPERIMENTAL PLATFORM','The platform is warm. A low electrical hum vibrates through the metal, even though the control panel is dark.');

// Flashlight is attached to the camera so it follows the player's view.
const flashLight=new THREE.SpotLight(0xd7e9e4,0,22,Math.PI/7,0.42,1.5);
flashLight.position.set(0,0,0);flashLight.target.position.set(0,0,-1);camera.add(flashLight);camera.add(flashLight.target);scene.add(camera);
const flashFill=new THREE.PointLight(0xc5e4de,0,5,2);flashFill.position.set(0,-.1,-.2);camera.add(flashFill);

function showToast(message,seconds=3.3){toastEl.textContent=message;toastEl.style.opacity='1';toastTimer=seconds;}
function openNote(title,text){noteTitle.textContent=title;noteText.textContent=text;noteEl.style.display='block';noteOpen=true;if(locked())document.exitPointerLock();}
function closeNote(){noteEl.style.display='none';noteOpen=false;}
document.getElementById('closeNote').addEventListener('click',closeNote);
function interact(item){
 if(item.type==='flashlight'){
  if(!flashlightOwned){flashlightOwned=true;flashStatusEl.textContent='ACQUIRED · OFF';flashStatusEl.className='on';showToast('FLASHLIGHT PICKED UP — press F to switch it on');openNote(item.title,item.text);}
  else showToast('You already have the flashlight.');
  return;
 }
 if(item.type==='clue'){
  if(!clueFound.has(item.id)){clueFound.add(item.id);clueCountEl.textContent=`ANOMALIES LOGGED: ${clueFound.size} / 4`;showToast(`ANOMALY LOGGED · ${clueFound.size} / 4`);}
  openNote(item.title,item.text);
  if(clueFound.size===4) setTimeout(()=>showToast('ALL FOUR ANOMALIES LOGGED. The control room monitor has changed.' ,5),250);
  return;
 }
 openNote(item.title,item.text);
}
function nearestInteractable(){
 let best=null,bd=2.5;
 for(const item of interactables){const d=Math.hypot(camera.position.x-item.x,camera.position.z-item.z);if(d<bd){best=item;bd=d;}}
 return best;
}

// ---------------------------------------------------------------------------
// Ambient sound (Web Audio, starts only after the player clicks BEGIN).
// ---------------------------------------------------------------------------
let audioCtx=null, masterGain=null;
function startAmbience(){
 try{
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
  audioCtx=new AC();masterGain=audioCtx.createGain();masterGain.gain.value=.13;masterGain.connect(audioCtx.destination);
  const osc=audioCtx.createOscillator();osc.type='sine';osc.frequency.value=48;
  const gain=audioCtx.createGain();gain.gain.value=.22;osc.connect(gain);gain.connect(masterGain);osc.start();
  const osc2=audioCtx.createOscillator();osc2.type='triangle';osc2.frequency.value=97;const g2=audioCtx.createGain();g2.gain.value=.035;osc2.connect(g2);g2.connect(masterGain);osc2.start();
 }catch(e){/* audio is optional */}
}
function beep(){
 if(!audioCtx||!masterGain)return;
 const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type='sine';o.frequency.setValueAtTime(620,audioCtx.currentTime);o.frequency.exponentialRampToValueAtTime(310,audioCtx.currentTime+.18);g.gain.setValueAtTime(.0001,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.07,audioCtx.currentTime+.015);g.gain.exponentialRampToValueAtTime(.0001,audioCtx.currentTime+.27);o.connect(g);g.connect(masterGain);o.start();o.stop(audioCtx.currentTime+.29);
}

// ---------------------------------------------------------------------------
// First-person controller and collision
// ---------------------------------------------------------------------------
function locked(){return document.pointerLockElement===renderer.domElement;}
function requestLock(){if(renderer.domElement.requestPointerLock)renderer.domElement.requestPointerLock();}
document.getElementById('start').addEventListener('click',()=>{gameStarted=true;overlay.style.display='none';hud.style.display='block';startAmbience();requestLock();});
document.addEventListener('pointerlockchange',()=>{
 if(!gameStarted)return;
 if(locked()){pause.style.display='none';overlay.style.display='none';}
 else if(!noteOpen){pause.style.display='block';}
});
renderer.domElement.addEventListener('click',()=>{if(gameStarted&&!locked()&&!noteOpen)requestLock();});
document.addEventListener('mousemove',e=>{if(!locked()||noteOpen)return;yaw-=e.movementX*.00215;pitch-=e.movementY*.0019;pitch=Math.max(-1.25,Math.min(1.25,pitch));camera.rotation.set(pitch,yaw,0,'YXZ');});
document.addEventListener('keydown',e=>{
 const k=e.key.toLowerCase();keys[k]=true;
 if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();
 if(k==='e'&&gameStarted&&noteOpen){closeNote();}
 else if(k==='e'&&gameStarted&&!noteOpen&&locked()){
  const item=nearestInteractable();if(item){interact(item);beep();}
 }
 if(k==='f'&&gameStarted&&flashlightOwned&&!noteOpen){flashlightOn=!flashlightOn;flashLight.intensity=flashlightOn?3.1:0;flashFill.intensity=flashlightOn ? 0.27 : 0;flashStatusEl.textContent=flashlightOn?'ON':'OFF';showToast(flashlightOn?'FLASHLIGHT ON':'FLASHLIGHT OFF',1.5);}
 if(k==='escape'&&noteOpen){closeNote();}
});
document.addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false;});
function blocked(x,z){const r=.34;for(const c of colliders){if(x+r>c.minX&&x-r<c.maxX&&z+r>c.minZ&&z-r<c.maxZ)return true;}return false;}
function movePlayer(dx,dz){
 let nx=camera.position.x+dx,nz=camera.position.z+dz;
 // Keep movement inside the general facility footprint.
 nx=Math.max(-36,Math.min(39,nx));nz=Math.max(-23.5,Math.min(26,nz));
 if(!blocked(nx,camera.position.z))camera.position.x=nx;
 if(!blocked(camera.position.x,nz))camera.position.z=nz;
}

// ---------------------------------------------------------------------------
// Navigation map — stylised overview of the supplied floor plan.
// ---------------------------------------------------------------------------
const mapRooms=[
 {n:'STORAGE',x:-12,z:-22,w:11,h:13},{n:'TEST',x:4,z:-21,w:13,h:12},
 {n:'MACH.',x:-25,z:-10,w:13,h:13},{n:'REPAIR',x:-35,z:2,w:10,h:12},
 {n:'LAB',x:-25,z:14,w:17,h:10},{n:'MAIN',x:-13,z:-8,w:29,h:18},
 {n:'PROJECTS',x:16,z:-2,w:17,h:16},{n:'CONTROL',x:26,z:14,w:12,h:11},
 {n:'ENTRY',x:-1,z:19,w:8,h:6}
];
function mapPoint(x,z){const sx=5.2,sy=4.7;return [16+(x+37)*sx,8+(z+24)*sy];}
function drawMap(){
 const c=mapCtx;c.clearRect(0,0,380,300);c.fillStyle='#0b1112';c.fillRect(0,0,380,300);
 c.strokeStyle='rgba(155,180,170,.08)';c.lineWidth=1;for(let x=15;x<380;x+=20){c.beginPath();c.moveTo(x,0);c.lineTo(x,300);c.stroke();}for(let y=8;y<300;y+=20){c.beginPath();c.moveTo(0,y);c.lineTo(380,y);c.stroke();}
 for(const r of mapRooms){const p=mapPoint(r.x,r.z);c.fillStyle=r.n==='MAIN'?'#394744':'#272f31';c.fillRect(p[0],p[1],r.w*5.2,r.h*4.7);c.strokeStyle='#8b9a91';c.lineWidth=1.5;c.strokeRect(p[0],p[1],r.w*5.2,r.h*4.7);c.fillStyle='#bdc5b7';c.font='9px monospace';c.fillText(r.n,p[0]+4,p[1]+13);}
 // Main door gaps / corridors as dim connectors.
 c.fillStyle='#303a39';let a=mapPoint(-10,-10);c.fillRect(a[0],a[1],4*5.2,2*4.7);a=mapPoint(1,9);c.fillRect(a[0],a[1],4*5.2,11*4.7);
 const p=mapPoint(camera.position.x,camera.position.z);c.fillStyle='#ffc56d';c.beginPath();c.arc(p[0],p[1],5.5,0,Math.PI*2);c.fill();c.strokeStyle='#fff2cf';c.lineWidth=1.3;c.stroke();
 c.fillStyle='#e6d3a4';c.font='10px monospace';c.fillText('N',365,14);c.beginPath();c.moveTo(369,19);c.lineTo(364,29);c.lineTo(374,29);c.closePath();c.fill();
}

// ---------------------------------------------------------------------------
// Animation loop
// ---------------------------------------------------------------------------
function animate(){
 requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.05),t=clock.elapsedTime;
 if(gameStarted&&locked()&&!noteOpen){
  const forward=(keys.w?1:0)-(keys.s?1:0),side=(keys.d?1:0)-(keys.a?1:0);
  if(forward||side){const len=Math.hypot(forward,side)||1;const f=forward/len,s=side/len;const speed=(keys.shift?5.4:3.15)*dt;
   const dx=(-Math.sin(yaw)*f+Math.cos(yaw)*s)*speed;const dz=(-Math.cos(yaw)*f-Math.sin(yaw)*s)*speed;movePlayer(dx,dz);
  }
 }
 for(const f of flickerLights){const wave=1+Math.sin(t*2.1+f.phase)*.025;const glitch=(Math.sin(t*17+f.phase)>.994)?(.18+Math.random()*.28):1;f.light.intensity=f.base*f.amount*0+f.base*wave*glitch;}
 // A slow dust drift.
 const arr=dustGeo.attributes.position.array;for(let i=0;i<dustCount;i++){arr[i*3]+=dustVel[i]*dt;arr[i*3+1]+=Math.sin(t*.45+i)*.0009;if(arr[i*3]>35)arr[i*3]=-35;if(arr[i*3]<-35)arr[i*3]=35;}dustGeo.attributes.position.needsUpdate=true;
 const nearest=gameStarted&&locked()&&!noteOpen?nearestInteractable():null;
 if(nearest){promptEl.textContent='[ E ]  '+nearest.label;promptEl.style.opacity='1';}else promptEl.style.opacity='0';
 if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)toastEl.style.opacity='0';}
 drawMap();renderer.render(scene,camera);
}
animate();
window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));});
})();
