// Run against the production build. The iframe API is mocked to avoid geo-locked requests.
// Set SOLO_VIDEO to a local MP4/WebM at least 8 seconds long to exercise native playback too.
const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');
const { readKv } = require('./lib.cjs');
const url = process.env.URL || 'http://127.0.0.1:4173/';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  try {
    const ctx = await browser.newContext({ ...devices['iPhone 14'], deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.setDefaultTimeout(6000);
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      window.log = [];
      window.YT = {Player:class {
        constructor(node, opts) {
          this.t = opts.playerVars.start;
          this.state = -1;
          window.params = opts.playerVars;
          window.captions = true;
          window.enableCaptions = ()=>{window.captions=true;this.e.onApiChange();};
          window.log.push({videoId:opts.videoId,startSeconds:this.t});
          this.e = opts.events;
          const iframe=document.createElement('iframe');
          iframe.width='640';
          iframe.height='390';
          node.replaceWith(iframe);
          setTimeout(()=>this.e.onReady({target:this}),10);
        }
        getOptions(){return window.captions?['captions']:[];}
        unloadModule(name){
          if(name==='captions') window.captions=false;
          this.e.onApiChange();
        }
        getPlayerState(){return this.state;}
        seekTo(seconds,ahead) {
          this.t=seconds;
          window.log.push({seek:seconds,ahead});
        }
        playVideo(){
          window.plays=(window.plays||0)+1;
          this.state=1;
          this.e.onStateChange({data:1});
        }
        getCurrentTime(){return this.t+=.16;}
        pauseVideo(){
          this.state=2;
          window.pausedAt=this.t;
          this.e.onStateChange({data:2});
        }
        destroy(){}
      }};
      Object.defineProperty(window,'speechSynthesis',{value:{
        cancel(){},getVoices(){return [];},speak(u){window.log.push([u.lang,u.text]);setTimeout(()=>u.onend(),5);}
      }});
      Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class {constructor(text){this.text=text;}}});
    });
    const click = name => page.getByRole('button',{name,exact:true}).click();
    const log = () => page.evaluate(()=>window.log);
    await page.goto(url);
    assert.equal(await page.evaluate(async()=> (await (await fetch(document.querySelector('link[rel=manifest]').href)).json()).orientation),'any');
    await click('Аниме');
    await page.waitForSelector('.sl-scene');
    assert.equal(await page.getByText('Японский').count(),0);
    await click('Начать с видео');
    await page.getByRole('button',{name:'Показать корейский текст'}).waitFor();
    await click('Отойди оттуда!');
    assert.deepEqual(await page.evaluate(()=>[window.params.controls,window.params.cc_load_policy,window.captions]),[0,0,false]);
    assert.equal(await page.evaluate(()=>{window.enableCaptions();return window.captions;}),false);
    const inline=await page.locator('.sl-frame iframe').boundingBox();
    assert.equal(inline.width,page.viewportSize().width);
    assert(Math.abs(inline.height-inline.width*9/16)<1);
    assert(inline.y+inline.height<=(await page.locator('.sl-transport').boundingBox()).y);
    const first=(await log())[0];
    assert.equal(first.videoId,'ciQozebT1js');
    assert.equal(first.startSeconds,0);
    await page.waitForFunction(()=>window.pausedAt>=6);
    assert((await page.evaluate(()=>window.pausedAt))<6.2);
    await click('Следующая реплика');
    const clipStart=18.52-(6-(21.14-18.52))*.65;
    assert(Math.abs((await log()).at(-1).seek-clipStart)<.01);
    await click('Только фраза');
    assert(Math.abs((await log()).at(-1).seek-18.37)<.01);
    await click('Сцена · 6 с');
    assert(Math.abs((await log()).at(-1).seek-clipStart)<.01);
    await click('Сначала перевод, затем оригинал');
    await page.waitForFunction(()=>window.log.length>=6);
    const events=await log();
    assert.deepEqual(events.at(-2),['ru-RU','Не может быть.']);
    assert(Math.abs(events.at(-1).seek-clipStart)<.01);
    assert.equal(events.filter(e=>e.videoId).length,1);
    await click('Следующая реплика');
    await click('Оно остановилось.');
    await click('Следующая реплика');
    assert.deepEqual(Object.values(await readKv(page,'solo.video.v1')),['heard','hint','miss']);
    for (const i of [5,6,7,2,0,7]) {
      await page.getByLabel('Выбрать фразу').selectOption(String(i));
      await click('Сцена · 6 с');
      await click('Только фраза');
    }
    assert.equal((await log()).filter(e=>e.videoId).length,1);
    if(process.env.SOLO_SHOT) await page.screenshot({path:process.env.SOLO_SHOT});
    await page.reload();
    await click('Повторить трудные фразы · 2');
    await click('Не может быть.');
    await click('Следующая реплика');
    await click('Оно шевельнулось.');
    await click('К результату');
    await page.getByText('2 из 2 на слух').waitFor();
    await click('К подборкам');
    await page.setViewportSize({width:320,height:620});
    await page.getByText('Второе правило').click();
    await page.waitForFunction(()=>window.log.at(-1)?.videoId==='zW9KCy0Xjnk');
    assert(await page.locator('.sl-lesson').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await click('К подборкам');
    await page.getByText('Своя серия').click();
    if(process.env.SOLO_VIDEO) {
      await ctx.setOffline(true);
      const files=page.locator('input[type=file]');
      const subs = text => ({name:'sample.srt',mimeType:'text/plain',buffer:Buffer.from(text)});
      await files.nth(0).setInputFiles(process.env.SOLO_VIDEO);
      await files.nth(2).setInputFiles(subs('1\n00:00:00,100 --> 00:00:01,000\nПривет'));
      await files.nth(1).setInputFiles(subs('1\n00:00:00,100 --> 00:00:01,000\n안녕\n\n2\n00:00:01,400 --> 00:00:02,300\n다음'));
      await page.locator('video').evaluate(v=>{
        v.addTextTrack('subtitles','Korean','ko').mode='showing';
        v.addTextTrack('chapters','Chapters','ko').mode='hidden';
      });
      await click('Сцена · 6 с');
      await click('Пауза');
      assert.deepEqual(await page.locator('video').evaluate(v=>[v.paused,...Array.from(v.textTracks,t=>t.mode)]),[true,'disabled','hidden']);
      await click('Воспроизвести');
      await page.waitForFunction(()=>{const v=document.querySelector('video');return v.paused && v.currentTime>=6 && v.currentTime<6.35;},null,{timeout:10000});
      await click('Только фраза');
      await page.waitForFunction(()=>{const v=document.querySelector('video');return v.paused && v.currentTime>=1 && v.currentTime<1.35;});
      await click('Показать текст');
      await page.getByText('Привет',{exact:true}).waitFor();
      await click('Дальше');
      await click('+0,2 с');
      await click('Показать текст');
      await page.getByText('다음',{exact:true}).waitFor();
      await click('К подборкам');
    }
    // Turning autoplay off must not start a stream on selecting a line.
    await ctx.setOffline(false);
    await page.evaluate(()=>new Promise((resolve,reject)=>{
      const open=indexedDB.open('korean-app');
      open.onsuccess=()=>{
        const tx=open.result.transaction('kv','readwrite');
        tx.objectStore('kv').put({k:'settings',v:{autoplay:false}});
        tx.oncomplete=()=>{open.result.close();resolve();};
        tx.onerror=()=>reject(tx.error);
      };
    }));
    await page.reload();
    await page.getByText('Второе правило',{exact:true}).click();
    await page.waitForSelector('.sl-controls button:enabled');
    await click('Следующая фраза');
    assert.equal(await page.evaluate(()=>window.plays||0),0);
    await click('Сцена · 6 с');
    assert.equal(await page.evaluate(()=>window.plays),1);
    assert.equal((await log()).filter(e=>e.videoId).length,1);
    await page.waitForTimeout(240);
    await click('Пауза');
    const startCount=(await log()).length;
    await click('Развернуть видео');
    await page.setViewportSize({width:844,height:390});
    const frame=await page.locator('.sl-frame iframe').boundingBox();
    const bar=await page.locator('.sl-transport').boundingBox();
    assert(frame.width>=800 && frame.height>300 && frame.y+frame.height<=bar.y && bar.y+bar.height<=390);
    await click('Воспроизвести');
    assert.equal((await log()).length,startCount);
    await click('По кругу');
    await page.waitForFunction(n=>window.log.length>n,startCount);
    assert.equal((await log()).at(-1).seek,(await log())[startCount-1].seek);
    await click('По кругу');
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Развернуть видео'}).waitFor();
    await page.setViewportSize({width:320,height:620});
    await click('Развернуть видео');
    await click('Свернуть видео');
    await click('Следующая фраза');
    assert.equal((await log()).filter(e=>e.videoId).length,1);
    assert.deepEqual(errors,[]);
    console.log('Solo: captions, resize, pause/resume, loop, single source, 6 second windows, phrase replay, Russian prompt, progress, review and navigation OK',process.env.SOLO_VIDEO?'including offline file':'');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
