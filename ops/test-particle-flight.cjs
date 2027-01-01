// Exercise the simulation without a browser, including the visible explosion data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const source = fs.readFileSync(require('node:path').join(__dirname, '../src/components/home/particleFlight.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const mod = { exports: {} };
new Function('exports', compiled)(mod.exports);
const { ParticleFlight, flightTargets, FLIGHT_PARTICLES } = mod.exports;
let seed = 41729;
const game = new ParticleFlight(() => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296));
const data = new Float32Array(FLIGHT_PARTICLES * 4);
const points = () => {
  flightTargets(game, data);
  assert.ok(data.every(Number.isFinite));
  return Array.from({length: FLIGHT_PARTICLES}, (_, index) => data.slice(index * 4, index * 4 + 4)).filter(p => p[3] > 0);
};
game.start(600, 480, 300, 360);
game.enemies.push({x:300,y:160,phase:0,fireIn:10,kind:'scout',hp:1,hit:0});
const stillPlane = points().map(p=>Array.from(p));
game.age += 1.2;
assert.deepEqual(points().map(p=>Array.from(p)),stillPlane,'aircraft particles do not pulse with time');
game.age -= 1.2;
assert.ok(points().some(p => p[2] < 0), 'enemy formed from particles');
game.shots.push({x:300,y:180,vx:0,vy:-340,hostile:false});
game.update(.05);
assert.equal(game.enemies.length,0);
assert.equal(game.score,100);
assert.equal(game.sparks.length,64);
assert.equal(game.explosions.length,1);
assert.ok(points().some(p => p[2] <= -5 && p[3] > .8), 'visible compact hostile flash');
assert.ok(points().every(p=>Math.abs(p[2])<=5.21),'impact must not create oversized fuzzy sprites');
const initial = game.sparks[0].x;
for(let i=0;i<8;i++) game.update(.025);
assert.notEqual(game.sparks[0].x,initial,'fragments travel');
assert.ok(game.explosions[0].age>.15);
assert.ok(!points().some(p=>p[2]<=-5),'flash fades before the shock ring');
for(let i=0;i<40;i++) game.update(.025);
assert.equal(game.exploding,false,'effect expires');
game.stop();game.start(600,480,300,360);
assert.equal(game.score,0);assert.equal(game.sparks.length,0);
assert.equal(game.running,true);
// Carrier needs three hits and drops energy on the third destroyed enemy.
game.kills=2;
game.enemies.push({x:300,y:160,phase:0,fireIn:10,kind:'carrier',hp:3,hit:0});
for(let hit=1;hit<=3;hit++) {
  game.shots.push({x:300,y:180,vx:0,vy:-340,hostile:false});
  game.update(.05);
  if(hit<3) {assert.equal(game.enemies[0].hp,3-hit); assert.equal(game.score,0);}
}
assert.equal(game.score,300);assert.equal(game.energy.length,1);
game.target=game.player={x:game.energy[0].x,y:game.energy[0].y};
game.update(.016);assert.ok(game.power>6);assert.equal(game.energy.length,0);
for(let i=0;i<16;i++) game.update(.025);
assert.ok(game.shots.some(s=>!s.hostile && s.vx<0));assert.ok(game.shots.some(s=>!s.hostile && s.vx>0));
// Wave patterns have multiple shapes and can spawn more than one enemy.
game.stop();game.start(600,480,300,420);
const kinds=new Set();let paired=false;
for(let i=0;i<700;i++) {
  game.update(.025);
  game.enemies.forEach(e=>kinds.add(e.kind));
  if(game.enemies.length>1)paired=true;
  // Isolate waves from score/fire-outcomes without bypassing spawn logic.
  game.shots=[];game.target={x:15,y:450};
  if(!game.running)break;
}
assert.ok(kinds.has('scout')&&kinds.has('weaver')&&kinds.has('carrier'));assert.ok(paired);
console.log('Particle flight: waves, enemy types, carrier HP, pickup, double fire, collision, score and burst passed.');
