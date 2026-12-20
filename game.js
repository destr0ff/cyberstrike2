import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const socket=io();
const scene=new THREE.Scene(); scene.background=new THREE.Color(0x101b2a); scene.fog=new THREE.Fog(0x101b2a,28,65);
const camera=new THREE.PerspectiveCamera(76,innerWidth/innerHeight,.1,100);
const renderer=new THREE.WebGLRenderer({antialias:true}); renderer.setSize(innerWidth,innerHeight); renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.shadowMap.enabled=true;
document.querySelector('#game').appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xb9dcff,0x243040,2));
const sun=new THREE.DirectionalLight(0xffffff,2.4);sun.position.set(-8,20,9);sun.castShadow=true;scene.add(sun);
const floor=new THREE.Mesh(new THREE.PlaneGeometry(44,44),new THREE.MeshStandardMaterial({color:0x263646,roughness:.92}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
const grid=new THREE.GridHelper(44,22,0x426078,0x31485d);grid.position.y=.015;scene.add(grid);
function box(x,y,z,w,h,d,color){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color,roughness:.8}));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;scene.add(m);return m;}
for(let i=-20;i<=20;i+=10){box(i,2,-22,9,4,1,0x1b2c3d);box(i,2,22,9,4,1,0x1b2c3d);box(-22,2,i,1,4,9,0x1b2c3d);box(22,2,i,1,4,9,0x1b2c3d);}
const obstacles=[[-5,1.2,-5,4,2.4,2],[5,1.2,5,4,2.4,2],[-5,1.2,6,2,2.4,4],[6,1.2,-6,2,2.4,4],[0,1.3,0,3,2.6,3],[-13,1,-1,3,2,5],[13,1,1,3,2,5]];
obstacles.forEach(a=>box(...a,0x40566a));
for(let x=-18;x<=18;x+=6)for(let z=-18;z<=18;z+=6){if(Math.abs(x)<8&&Math.abs(z)<8)continue;const p=box(x,.12,z,.35,.24,.35,0x54a8d4);p.material.emissive=new THREE.Color(0x12334b);}
const actors=new Map(), shots=[];
let myId=null,myTeam=null,joined=false,keys={},yaw=0,pitch=0,local={x:-15,y:1.7,z:0,hp:100,alive:true},lastMove=0,lastShot=0;
const mat=(color)=>new THREE.MeshStandardMaterial({color,roughness:.5});
function makeActor(p){const g=new THREE.Group();const body=new THREE.Mesh(new THREE.CapsuleGeometry(.42,.85,4,8),mat(p.team==='CT'?0x328dcc:0xd9783e));body.position.y=.9;g.add(body);const head=new THREE.Mesh(new THREE.SphereGeometry(.25,12,10),mat(0xc5d5df));head.position.y=1.65;g.add(head);const visor=new THREE.Mesh(new THREE.BoxGeometry(.32,.09,.08),mat(p.team==='CT'?0x72d5ff:0xffc18a));visor.position.set(0,1.68,-.2);g.add(visor);const gun=new THREE.Mesh(new THREE.BoxGeometry(.16,.15,.75),mat(0x1b222a));gun.position.set(.35,1.15,-.48);g.add(gun);scene.add(g);return g;}
function updateActors(list){const seen=new Set();for(const p of list){seen.add(p.id);if(p.id===myId){local.hp=p.hp;local.alive=p.alive;continue;}let a=actors.get(p.id);if(!a){a=makeActor(p);actors.set(p.id,a);}a.position.set(p.x,0,p.z);a.rotation.y=p.yaw; a.visible=p.alive;}for(const [id,a] of actors)if(!seen.has(id)){scene.remove(a);actors.delete(id);}}
function addShot(s){const mesh=new THREE.Mesh(new THREE.SphereGeometry(.11,8,8),new THREE.MeshBasicMaterial({color:s.team==='CT'?0x52c8ff:0xff9a53}));mesh.position.set(s.x,1.55,s.z);scene.add(mesh);const dir=new THREE.Vector3(-Math.sin(s.yaw),0,-Math.cos(s.yaw));shots.push({mesh,dir,life:0});}
function fire(){if(!joined||!local.alive||Date.now()-lastShot<280)return;lastShot=Date.now();socket.emit('fire',{x:local.x,z:local.z,yaw});}
function lock(){renderer.domElement.requestPointerLock?.();}
renderer.domElement.addEventListener('click',()=>{if(joined&&document.pointerLockElement!==renderer.domElement)lock();});
document.addEventListener('mousemove',e=>{if(document.pointerLockElement===renderer.domElement){yaw-=e.movementX*.0022;pitch=Math.max(-1.25,Math.min(1.25,pitch-e.movementY*.0018));}});
document.addEventListener('keydown',e=>{keys[e.code]=true;if(e.code==='Space'){e.preventDefault();fire();}if(e.code==='KeyR'&&!local.alive)socket.emit('respawn');});
document.addEventListener('keyup',e=>keys[e.code]=false);
document.addEventListener('mousedown',e=>{if(e.button===0)fire();});
document.querySelector('#join').onclick=()=>{const name=document.querySelector('#nickname').value.trim()||'Player';socket.emit('join',{team:document.querySelector('#team').value,name});};
document.querySelector('#respawn').onclick=()=>socket.emit('respawn');
socket.on('joined',d=>{myId=d.id;myTeam=d.team;local.x=d.x;local.z=d.z;yaw=d.yaw;joined=true;document.querySelector('#joinScreen').classList.add('hidden');document.querySelector('#hud').classList.remove('hidden');document.querySelector('#teamtag').textContent=myTeam;document.querySelector('#teamtag').style.color=myTeam==='CT'?'#55baff':'#ff9b60';lock();});
socket.on('joinError',m=>document.querySelector('#joinError').textContent=m);
socket.on('state',s=>{updateActors(s.players);document.querySelector('#ctScore').textContent=s.score.CT;document.querySelector('#tScore').textContent=s.score.T;document.querySelector('#round').textContent=s.round;const sec=Math.ceil(s.timeLeft);document.querySelector('#timer').textContent=`${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`;document.querySelector('#hp').textContent=local.hp;document.querySelector('#hpbar').style.width=local.hp+'%';document.querySelector('#dead').classList.toggle('hidden',local.alive);const ct=s.players.filter(p=>p.team==='CT'),tt=s.players.filter(p=>p.team==='T');document.querySelector('#roster').innerHTML=`<span style="color:#55baff">CT ${ct.length}/7</span> · <span style="color:#ff9b60">T ${tt.length}/7</span><br>Игроков: ${s.players.filter(p=>!p.bot).length} · Ботов: ${s.players.filter(p=>p.bot).length}`;});
socket.on('shot',addShot);
socket.on('hit',d=>{if(d.victim===myId){local.hp=d.hp;document.querySelector('#hp').textContent=d.hp;}});
socket.on('feed',d=>{const el=document.querySelector('#feed');const line=document.createElement('div');line.textContent=d.text;el.prepend(line);setTimeout(()=>line.remove(),4500);});
socket.on('notice',m=>{const n=document.querySelector('#notice');n.textContent=m;setTimeout(()=>n.textContent='',2600);});
socket.on('roundEnd',d=>{const b=document.querySelector('#roundBanner');b.textContent=`ПОБЕДА ${d.winner} · ${d.score.CT} : ${d.score.T}`;b.classList.remove('hidden');setTimeout(()=>b.classList.add('hidden'),4500);});
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.05);if(joined&&local.alive){const speed=keys.ShiftLeft?8:5.2;let f=(keys.KeyW?1:0)-(keys.KeyS?1:0),s=(keys.KeyD?1:0)-(keys.KeyA?1:0);const len=Math.hypot(f,s)||1;f/=len;s/=len;const dx=(-Math.sin(yaw)*f+Math.cos(yaw)*s)*speed*dt,dz=(-Math.cos(yaw)*f-Math.sin(yaw)*s)*speed*dt;local.x=Math.max(-20,Math.min(20,local.x+dx));local.z=Math.max(-20,Math.min(20,local.z+dz));camera.position.set(local.x,local.y,local.z);camera.rotation.order='YXZ';camera.rotation.set(pitch,yaw,0);if(Date.now()-lastMove>70){socket.emit('move',{x:local.x,z:local.z,yaw});lastMove=Date.now();}}
for(let i=shots.length-1;i>=0;i--){const s=shots[i];s.mesh.position.addScaledVector(s.dir,dt*22);s.life+=dt;if(s.life>1.1){scene.remove(s.mesh);shots.splice(i,1);}}
renderer.render(scene,camera);}
const clock=new THREE.Clock();camera.position.set(local.x,local.y,local.z);animate();
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
