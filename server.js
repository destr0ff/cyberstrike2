const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });
app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_, res) => res.json({ ok: true }));

const MAX_PER_TEAM = 7;
const ROUND_SECONDS = 180;
const ARENA = 44;
const players = new Map();
const bots = new Map();
let round = 1, timeLeft = ROUND_SECONDS, score = { CT: 0, T: 0 }, roundOver = false;
let nextBot = 1;

const rand = (a,b) => a + Math.random()*(b-a);
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const teamColor = t => t === "CT" ? 0x43a8ff : 0xff914d;

function spawn(team) {
  const x = team === "CT" ? rand(-18,-12) : rand(12,18);
  return { x, y: 1.7, z: rand(-15,15) };
}
function countTeam(team) {
  let n = 0;
  for (const p of players.values()) if (p.team === team) n++;
  for (const b of bots.values()) if (b.team === team) n++;
  return n;
}
function makeBot(team) {
  const id = `bot-${nextBot++}`;
  bots.set(id, {
    id, name: `${team} Bot ${nextBot-1}`, team, bot: true,
    x: spawn(team).x, y: 1.7, z: rand(-16,16),
    yaw: team === "CT" ? Math.PI/2 : -Math.PI/2,
    hp: 100, alive: true, speed: 3.2, fireAt: Date.now()+rand(500,1800),
    targetX: rand(-10,10), targetZ: rand(-18,18)
  });
}
function fillBots() {
  for (const team of ["CT","T"]) {
    while (countTeam(team) < MAX_PER_TEAM) makeBot(team);
  }
}
function roster() { return [...players.values(), ...bots.values()].map(p => ({
  id:p.id, name:p.name, team:p.team, bot:!!p.bot, x:p.x, y:p.y, z:p.z,
  yaw:p.yaw, hp:p.hp, alive:p.alive
})); }
function state() {
  return { players: roster(), round, timeLeft, score, roundOver };
}
function emitState() { io.emit("state", state()); }

function assignTeam(requested) {
  const humanCount = team => [...players.values()].filter(p => p.team === team).length;
  const teams = requested === "CT" || requested === "T"
    ? [requested, requested === "CT" ? "T" : "CT"]
    : ["CT","T"].sort((a,b) => humanCount(a)-humanCount(b));
  // Bot-filled slots are intentionally available: a human takes the bot's slot.
  for (const team of teams) if (humanCount(team) < MAX_PER_TEAM) return team;
  return null;
}
function replaceBot(team) {
  const bot = [...bots.values()].find(b => b.team === team);
  if (bot) bots.delete(bot.id);
}
function addPlayer(socket, requested, name) {
  const team = assignTeam(requested);
  if (!team) return null;
  replaceBot(team);
  const pos = spawn(team);
  const p = { id:socket.id, name:String(name || "Player").slice(0,18), team,
    x:pos.x, y:1.7, z:pos.z, yaw:team==="CT"?Math.PI/2:-Math.PI/2,
    hp:100, alive:true, bot:false, lastShot:0 };
  players.set(socket.id,p);
  return p;
}
function nearestEnemy(p) {
  let best = null, dBest = Infinity;
  for (const e of [...players.values(),...bots.values()]) {
    if (!e.alive || e.team === p.team || e.id === p.id) continue;
    const d = Math.hypot(e.x-p.x,e.z-p.z);
    if (d < dBest) { dBest=d; best=e; }
  }
  return best ? { enemy:best, distance:dBest } : null;
}
function eliminate(victim, attacker) {
  victim.alive = false; victim.hp = 0;
  if (attacker) attacker.kills = (attacker.kills||0)+1;
  io.emit("feed", { text: `${attacker?.name || "Arena"} eliminated ${victim.name}` });
  const alive = team => [...players.values(),...bots.values()].filter(p=>p.team===team&&p.alive).length;
  if (!alive("CT") || !alive("T")) finishRound(alive("CT") ? "CT" : "T");
}
function finishRound(winner) {
  if (roundOver) return;
  roundOver = true; score[winner]++;
  io.emit("roundEnd", { winner, score, round });
  setTimeout(() => {
    round++; timeLeft=ROUND_SECONDS; roundOver=false;
    for (const p of [...players.values(),...bots.values()]) {
      const pos=spawn(p.team); p.x=pos.x; p.z=pos.z; p.hp=100; p.alive=true;
    }
    emitState();
  }, 5000);
}

io.on("connection", socket => {
  socket.on("join", ({team,name}={}) => {
    if (players.has(socket.id)) return;
    const p=addPlayer(socket,team,name);
    if (!p) { socket.emit("joinError","Команды заполнены. Попробуйте позже."); return; }
    socket.emit("joined", { id:p.id, team:p.team });
    io.emit("notice", `${p.name} присоединился за ${p.team}`);
    emitState();
  });
  socket.on("move", data => {
    const p=players.get(socket.id);
    if (!p || !p.alive || !data) return;
    const x=Number(data.x), z=Number(data.z), yaw=Number(data.yaw);
    if (![x,z,yaw].every(Number.isFinite)) return;
    // Basic sanity bounds; full authoritative movement is a production upgrade.
    if (Math.abs(x-p.x)>3.5 || Math.abs(z-p.z)>3.5) return;
    p.x=clamp(x,-ARENA/2+2,ARENA/2-2); p.z=clamp(z,-ARENA/2+2,ARENA/2-2);
    p.yaw=yaw;
  });
  socket.on("fire", ({x,z,yaw}={}) => {
    const p=players.get(socket.id), now=Date.now();
    if (!p || !p.alive || now-p.lastShot<280 || ![x,z,yaw].every(Number.isFinite)) return;
    p.lastShot=now;
    // Server checks a short cone/range against enemy positions.
    let hit=null, best=Infinity;
    for (const e of [...players.values(),...bots.values()]) {
      if (!e.alive || e.team===p.team || e.id===p.id) continue;
      const dx=e.x-x, dz=e.z-z, dist=Math.hypot(dx,dz);
      if (dist>24 || dist<0.1) continue;
      const aimX=-Math.sin(yaw), aimZ=-Math.cos(yaw);
      const dot=(dx/dist)*aimX+(dz/dist)*aimZ;
      if (dot>0.94 && dist<best) { best=dist; hit=e; }
    }
    io.emit("shot", { id:p.id, x, z, yaw, team:p.team });
    if (hit) {
      hit.hp-=34;
      io.emit("hit",{victim:hit.id,attacker:p.id,hp:hit.hp});
      if (hit.hp<=0) eliminate(hit,p);
    }
  });
  socket.on("respawn", () => {
    const p=players.get(socket.id); if (!p || p.alive) return;
    const pos=spawn(p.team); Object.assign(p,{x:pos.x,z:pos.z,hp:100,alive:true});
    emitState();
  });
  socket.on("disconnect", () => {
    const p=players.get(socket.id);
    if (p) { players.delete(socket.id); makeBot(p.team); io.emit("notice",`${p.name} вышел — бот вернулся в команду`); emitState(); }
  });
});

fillBots();
setInterval(() => {
  const now=Date.now();
  if (!roundOver) {
    timeLeft=Math.max(0,timeLeft-1/10);
    if (timeLeft<=0) finishRound("CT");
  }
  for (const b of bots.values()) {
    if (!b.alive || roundOver) continue;
    const found=nearestEnemy(b);
    if (found) {
      const e=found.enemy, dx=e.x-b.x, dz=e.z-b.z, d=Math.max(0.01,Math.hypot(dx,dz));
      b.yaw=Math.atan2(-dx,-dz);
      if (d>7) { b.x+=dx/d*b.speed*0.1; b.z+=dz/d*b.speed*0.1; }
      else if (d<4) { b.x-=dx/d*b.speed*0.06; b.z-=dz/d*b.speed*0.06; }
      if (d<20 && now>b.fireAt) {
        b.fireAt=now+rand(900,1700);
        // Bot hit chance decreases with distance; damage is deliberately arcade-like.
        if (Math.random() < clamp(0.55-d/55,0.12,0.48)) {
          e.hp-=18; io.emit("hit",{victim:e.id,attacker:b.id,hp:e.hp});
          if (e.hp<=0) eliminate(e,b);
        }
        io.emit("shot",{id:b.id,x:b.x,z:b.z,yaw:b.yaw,team:b.team});
      }
    } else {
      const dx=b.targetX-b.x,dz=b.targetZ-b.z,d=Math.hypot(dx,dz);
      if (d<1.5) { b.targetX=rand(-17,17); b.targetZ=rand(-18,18); }
      else { b.x+=dx/d*b.speed*0.06; b.z+=dz/d*b.speed*0.06; b.yaw=Math.atan2(-dx,-dz); }
    }
    b.x=clamp(b.x,-20,20); b.z=clamp(b.z,-20,20);
  }
  if (Math.floor(now/100)%2===0) emitState();
},100);

const PORT=process.env.PORT||3000;
server.listen(PORT,()=>console.log(`CyberStrike running on ${PORT}`));
