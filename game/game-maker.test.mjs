import test from 'node:test';
import assert from 'node:assert/strict';
import {generateGame,exportGameHTML,createGameRuntime,serializeCartridge,restoreCartridge,mountGameMaker} from './game-maker.js';
import {localRecipe,normalizeRecipe,recipeSchema,OPTIONS} from './recipe.js';
const words=['fox','snow forest','robots','stars','spooky'];
const recipeFor=(over)=>normalizeRecipe({...localRecipe(words),...over},localRecipe(words));

test('saved cartridges preserve exact seed, words, recipe, level and soundtrack after JSON roundtrip',()=>{
  for(const seed of [0,1,45,0xffffffff])for(const answers of [words,[' ','moon','ghosts','keys','calm']]){
    const level=generateGame(answers,seed),record=serializeCartridge(level);
    assert.equal(record.version,2);assert.equal(record.seed,seed);assert.deepEqual(restoreCartridge(JSON.stringify(record)),level);
    record.words[0]='changed';record.recipe.title='changed';assert.notEqual(level.words[0],'changed','save record must not alias the live cartridge');assert.notEqual(level.recipe.title,'changed');
  }
  const ai=recipeFor({title:'Penguin Panic',world:'volcano',hazard:'lava'}),level=generateGame(words,9,ai);
  assert.deepEqual(restoreCartridge(serializeCartridge(level)),level,'an AI-designed recipe is replayed exactly');
});
test('version 1 cartridges from before the AI designer still open',()=>{
  const old={version:1,seed:42,words};const level=restoreCartridge(old);assert.ok(level);assert.deepEqual(level.words,words);assert.equal(level.version,2);
});
test('corrupt and unsupported saved cartridges are rejected without throwing',()=>{
  const good=serializeCartridge(generateGame(words,42));
  for(const saved of [null,'{','x'.repeat(20000),[],{}, {...good,version:3},{...good,recipe:null},{...good,recipe:[]},{...good,seed:-1},{...good,seed:0x100000000},{...good,seed:1.5},{...good,words:['fox']},{...good,words:[null,...words.slice(1)]},{...good,words:['a'.repeat(81),...words.slice(1)]}])assert.equal(restoreCartridge(saved),null);
});
test('AI output is normalized: unknown values fall back, colors and text are made safe',()=>{
  const base=localRecipe(words);
  const r=normalizeRecipe({title:'<script>alert(1)</script>Big Win'+'!'.repeat(80),world:'narnia',colors:{skyTop:'red',ground:'#12345G',accent:'#ABCDEF'},hero:{body:'unicorn',color:'#00ff00'},enemy:{behavior:'teleport',name:'x'.repeat(40)},music:{tempo:9000,drums:-4}},base);
  assert.ok(!/[<>]/.test(r.title));assert.ok(r.title.length<=42);assert.equal(r.world,base.world);assert.equal(r.colors.skyTop,base.colors.skyTop);assert.equal(r.colors.ground,base.colors.ground);assert.equal(r.colors.accent,'#abcdef');
  assert.equal(r.hero.body,base.hero.body);assert.equal(r.hero.color,'#00ff00');assert.equal(r.enemy.behavior,base.enemy.behavior);assert.ok(r.enemy.name.length<=16);assert.equal(r.music.tempo,170);assert.equal(r.music.drums,0);
  const schema=recipeSchema();assert.deepEqual(schema.properties.world.enum,OPTIONS.world);assert.ok(schema.required.includes('hero'));
});
test('the five answers visibly change the game when the AI is unavailable',()=>{
  const g=generateGame(['a penguin pirate','a frozen volcano at night','angry sharks','golden keys','spooky'],1);
  assert.equal(g.hero.body,'bird');assert.equal(g.hero.accessory,'eyepatch');assert.equal(g.recipe.world,'volcano');assert.equal(g.hazard,'lava');assert.equal(g.enemy.look,'fish');assert.equal(g.enemy.behavior,'chase');assert.equal(g.treasure.shape,'key');assert.equal(g.recipe.music.scale,'minor');assert.equal(g.recipe.skyObject,'moon');
  const other=generateGame(['an astronaut','outer space','green aliens','crystals','calm'],1);
  for(const key of ['backdrop','hazard','groundStyle'])assert.notEqual(other[key],g[key],key);
  assert.notDeepEqual(other.physics,g.physics);assert.notEqual(other.hero.body,g.hero.body);assert.notEqual(other.enemy.look,g.enemy.look);assert.notEqual(other.music.tempo,g.music.tempo);
});
test('mount autosaves once, remount restores without a fresh seed, and save failure keeps playable game',async()=>{
  const previous=Object.fromEntries(['window','document','requestAnimationFrame','cancelAnimationFrame'].map(key=>[key,globalThis[key]]));
  const frames=new Map();let nextFrame=0;const cleanups=[];
  class Element{listeners=new Map();textContent='';disabled=false;hidden=false;setAttribute(){}append(){}replaceWith(){}addEventListener(k,f){this.listeners.set(k,f)}removeEventListener(k){this.listeners.delete(k)}getContext(){return{fillRect(){},fillText(){}}}focus(){document.activeElement=this}}
  const fixture=()=>{const nodes=Object.fromEntries(['form','canvas','.gm-status','.gm-title','.gm-seed','.gm-generate'].map(key=>[key,new Element()]));const inputs=words.map(value=>({value}));const buttons=['play','restart','sound','export'].map(()=>new Element());nodes.form.querySelectorAll=()=>inputs;const container=new Element();container.querySelector=key=>key==='[data-action="sound"]'?buttons[2]:nodes[key];container.querySelectorAll=()=>buttons;return{container,nodes,inputs,buttons}};
  globalThis.window=new Element();globalThis.document={activeElement:null,createElement:()=>new Element()};globalThis.requestAnimationFrame=callback=>{frames.set(++nextFrame,callback);return nextFrame};globalThis.cancelAnimationFrame=id=>frames.delete(id);
  const paint=async()=>{for(let i=0;i<2;i++){const pending=[...frames];frames.clear();for(const [,callback]of pending)callback(i*16)}await new Promise(resolve=>setImmediate(resolve))};
  try{
    let saved,calls=0;const first=fixture();cleanups.push(mountGameMaker(first.container,{onCartridge:record=>{calls++;saved=JSON.parse(JSON.stringify(record))}}));await paint();assert.equal(calls,1);assert.ok(saved);const seedText=first.nodes['.gm-seed'].textContent;cleanups.pop()();
    const restored=fixture();cleanups.push(mountGameMaker(restored.container,{savedCartridge:saved,onCartridge:()=>calls++}));assert.equal(restored.nodes['.gm-seed'].textContent,seedText);assert.match(restored.nodes['.gm-status'].textContent,/restored/);assert.equal(calls,1,'restoring must not generate or resave a replacement');assert.deepEqual(restored.inputs.map(input=>input.value),saved.words);cleanups.pop()();
    const failed=fixture();cleanups.push(mountGameMaker(failed.container,{onCartridge:async()=>{throw new Error('Disk unavailable')}}));await paint();assert.match(failed.nodes['.gm-status'].textContent,/automatic saving failed/);assert.equal(failed.buttons[0].disabled,false);assert.equal(failed.buttons[3].disabled,false);
  }finally{for(const cleanup of cleanups)cleanup();for(const [key,value]of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value}}
});
test('same cartridge is reproducible, fresh seeds produce distinct levels and music',()=>{assert.deepEqual(generateGame(words,45),generateGame(words,45));assert.notDeepEqual(generateGame(words,45).solids,generateGame(words,46).solids);assert.notDeepEqual(generateGame(words,45).music.melody,generateGame(words,46).music.melody);});

// Normal physics is the strictest (shortest, lowest jump), so every layout is checked against it.
const JUMP_ACROSS=118, STEP_UP=58, BRIDGE_UP=60;
function crossable(g){
  const solids=g.solids;
  for(let i=1;i<solids.length;i++){
    const a=solids[i-1],b=solids[i],gap=b.x-(a.x+a.w);
    if(gap===0){if(a.y-b.y>STEP_UP)return `step ${a.y-b.y} at ${b.x}`;continue;}
    const stones=g.platforms.filter(p=>p.base>=a.x+a.w&&p.base+p.w<=b.x).sort((p,q)=>p.base-q.base);
    let fromX=a.x+a.w,fromY=a.y;
    // Stones in one crossing move together, so only the hops to and from fixed ground stretch.
    let fromMove=0;
    for(const s of stones){const reach=s.base-fromX+(fromMove?0:s.move);if(reach>JUMP_ACROSS||fromY-s.y>BRIDGE_UP)return `stone at ${s.base}`;fromX=s.base+s.w;fromY=s.y;fromMove=s.move;}
    const reach=b.x-fromX+fromMove;if(reach>JUMP_ACROSS||fromY-b.y>BRIDGE_UP)return `gap ${reach} at ${b.x}`;
  }
  return null;
}
test('every layout, world and physics gives a finishable level with enough reachable treasure',()=>{
  let checked=0;
  for(const layout of OPTIONS.layout)for(const physics of OPTIONS.physics)for(const difficulty of [1,2,3])for(let seed=0;seed<40;seed++){
    const g=generateGame(words,seed,recipeFor({layout,physics,difficulty}));checked++;
    assert.equal(g.solids[0].x,0);assert.equal(crossable(g),null,`${layout}/${physics}/${difficulty} seed ${seed}`);
    const last=g.solids.at(-1);assert.equal(last.x+last.w,g.width);assert.ok(g.goal.x>last.x&&g.goal.y===last.y);
    const groundCoins=g.coins.filter(c=>g.solids.some(s=>c.y===s.y-27&&c.x>=s.x&&c.x<=s.x+s.w));assert.ok(groundCoins.length>=g.required&&g.required>=6);
    for(const s of g.solids)assert.ok(s.y>=255&&s.y<=395);
    for(let i=1;i<g.solids.length;i++){const d=Math.abs(g.solids[i].y-g.solids[i-1].y);assert.ok(d===0||d>=14,`tiny ledge ${d}`);}
    for(const e of g.enemies){const home=g.solids.find(s=>e.base>=s.x&&e.base<=s.x+s.w);assert.ok(home&&e.base-e.range>=home.x&&e.base+e.range+e.w<=home.x+home.w+30);}
  }
  assert.equal(checked,OPTIONS.layout.length*OPTIONS.physics.length*3*40);
});
test('offline export embeds runtime and safely escapes script-shaped prompts',()=>{const html=exportGameHTML(generateGame(['</script><script>alert(1)</script>','moon','ghost','gems','calm'],1));assert.equal((html.match(/<script>/g)||[]).length,1);assert.ok(html.includes('function createGameRuntime'));assert.ok(!html.includes('src="http'));assert.ok(!/<\/script><script>alert/.test(html));});

function withFakeBrowser(run){
  const saved=Object.fromEntries(['window','document','requestAnimationFrame','cancelAnimationFrame'].map(k=>[k,globalThis[k]]));
  const env={callback:null,closed:false,notes:0,listeners:new Map()};
  const param={setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}};
  class AudioMock {currentTime=0;destination={};resume(){return Promise.resolve();}close(){env.closed=true;}createGain(){return{gain:param,connect(){}};}createOscillator(){return{frequency:{},connect(){},start(){env.notes++;},stop(){}};}}
  globalThis.window={AudioContext:AudioMock,addEventListener(k,f){env.listeners.set(k,f);},removeEventListener(k){env.listeners.delete(k);}};
  globalThis.document={activeElement:null};globalThis.requestAnimationFrame=f=>{env.callback=f;return 1;};globalThis.cancelAnimationFrame=()=>{env.callback=null;};
  env.canvas={getContext(){return{fillRect(){},fillText(){}};},focus(){document.activeElement=this;},addEventListener(){},removeEventListener(){}};
  return Promise.resolve(run(env)).finally(()=>{for(const [key,value] of Object.entries(saved)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}});
}
// A simple player: hold right, jump at pit edges, at steps up, and before enemies.
function botJump(level,s){
  const h=s.hero,front=h.x+h.w;if(!h.ground)return false;
  if(h.on)return front+10>h.on.x+h.on.w; // leave floating platforms with a jump
  const under=x=>level.solids.find(b=>x>=b.x&&x<=b.x+b.w);
  const ahead=under(front+16);if(!ahead||ahead.y<h.y+h.h-2)return true;
  return level.enemies.some(e=>e.x-front>40&&e.x-front<90);
}
test('actual fixed-step runtime can be won, plays a soundtrack and cleans up',async()=>{
  await withFakeBrowser(async env=>{
    for(const [layout,enemy] of [['meadow','patrol'],['hills','hop'],['meadow','chase'],['hills','patrol']])for(const seed of [3,11]){
      const level=generateGame(words,seed,recipeFor({layout,physics:'normal',difficulty:1,enemy:{behavior:enemy}}));let last;
      const runtime=createGameRuntime(env.canvas,level,s=>last=s);
      try{
        await runtime.start();assert.ok(env.notes>0,'soundtrack begins');runtime.press('arrowright');
        for(let i=1;i<4000&&last.status==='playing';i++){if(botJump(level,runtime.state()))runtime.jump();env.callback(i*1000/60);}
        assert.equal(last.status,'won',`${layout}/${enemy} seed ${seed}: ${JSON.stringify(last)}`);assert.ok(last.score>=level.required);
        runtime.restart();assert.equal(last.score,0);assert.equal(last.lives,3);
      }finally{runtime.dispose();}
    }
    assert.equal(env.listeners.size,0);assert.equal(env.callback,null);assert.ok(env.closed);
  });
});
test('falling into a pit costs a heart and returns the hero to solid ground',async()=>{
  await withFakeBrowser(async env=>{
    const level=generateGame(words,5,recipeFor({layout:'pits',physics:'normal',difficulty:2}));let last;
    const runtime=createGameRuntime(env.canvas,level,s=>last=s);
    try{await runtime.start();runtime.press('arrowright');
      for(let i=1;i<1500&&last.lives===3;i++)env.callback(i*1000/60);
      assert.equal(last.lives,2);for(let i=0;i<5;i++)env.callback((1600+i)*1000/60);const h=runtime.state().hero;assert.ok(h.y<450&&level.solids.some(s=>h.x+h.w>s.x&&h.x<s.x+s.w));
    }finally{runtime.dispose();}
  });
});
test('AI designs are corrected where the answers plainly name something, and keep the AI elsewhere',async()=>{
  const {blendRecipe}=await import('./recipe.js');
  // Real answers from qwen3.5:4b on the build PC, trimmed.
  const penguin=blendRecipe({title:"Pirate Penguin's Frosty Voyage",world:'forest',backdrop:'stars',skyObject:'sun',groundStyle:'ice',hazard:'lava',hero:{body:'bird',accessory:'scarf',color:'#000000',color2:'#ffffff'},enemy:{look:'fish'},treasure:{shape:'key'}},['a penguin pirate','a frozen volcano at night','angry sharks','golden keys','spooky']);
  assert.equal(penguin.world,'volcano');assert.equal(penguin.skyObject,'moon');assert.equal(penguin.hero.accessory,'eyepatch');assert.equal(penguin.hero.color,'#000000');assert.equal(penguin.title,"Pirate Penguin's Frosty Voyage");
  const knight=blendRecipe({title:'Cloud Knight Adventure',world:'castle',hero:{body:'animal',ears:'pointy',accessory:'helmet'},enemy:{look:'bat',behavior:'fly'},treasure:{shape:'gem'}},['a tiny knight','a castle in the clouds','swooping bats','ancient crystals','epic and brave']);
  assert.equal(knight.hero.body,'knight');assert.equal(knight.hero.ears,'none');assert.equal(knight.treasure.shape,'crystal');assert.equal(knight.enemy.behavior,'fly');
  const kitchen=blendRecipe({title:"Max's Cookie Hunt",world:'farm',backdrop:'dunes',groundStyle:'metal',treasure:{shape:'heart'}},['my cat Max',"grandma's kitchen",'dust bunnies','cookies','silly']);
  assert.equal(kitchen.world,'farm','AI choice kept where no keyword names the world');assert.equal(kitchen.backdrop,'hills');assert.equal(kitchen.groundStyle,'grass');assert.equal(kitchen.treasure.shape,'cookie');
});
