// Run against the production build. The iframe API is mocked to avoid geo-locked requests.
// Set SOLO_VIDEO to a local MP4/WebM at least 3 seconds long to exercise native playback too.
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
          this.e = opts.events;
          node.innerText = opts.videoId;
          setTimeout(()=>this.e.onReady({target:this}),10);
        }
        loadVideoById(arg) {
          this.t = arg.startSeconds;
          window.log.push(arg);
          this.e.onStateChange({data:1});
        }
        getCurrentTime(){return this.t+=.1;}
        pauseVideo(){this.e.onStateChange({data:2});}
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
    await click('Аниме');
    await page.waitForSelector('.sl-scene');
    assert.equal(await page.getByText('Японский').count(),0);
    await click('Начать с видео');
    await click('Отойди оттуда!');
    const first=(await log())[0];
    assert.equal(first.videoId,'ciQozebT1js');
    assert.equal(first.startSeconds,0);
    await click('Следующая реплика');
    await click('С контекстом');
    assert.equal((await log()).at(-1).startSeconds,16.52);
    await click('Сначала перевод, затем оригинал');
    await page.waitForFunction(()=>window.log.length>=5);
    const events=await log();
    assert.deepEqual(events.at(-2),['ru-RU','Не может быть.']);
    assert(Math.abs(events.at(-1).startSeconds-18.42)<.01);
    await click('Следующая реплика');
    await click('Оно остановилось.');
    await click('Следующая реплика');
    assert.deepEqual(Object.values(await readKv(page,'solo.video.v1')),['heard','hint','miss']);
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
      await click('Слушать');
      await page.waitForFunction(()=>{const v=document.querySelector('video');return v.paused && v.currentTime>=1 && v.currentTime<1.35;});
      await click('Показать текст');
      await page.getByText('Привет',{exact:true}).waitFor();
      await click('Дальше');
      await click('+0,2 с');
      await click('Показать текст');
      await page.getByText('다음',{exact:true}).waitFor();
      await click('К подборкам');
    }
    assert.deepEqual(errors,[]);
    console.log('Solo: segments, context, Russian prompt, progress, review and navigation OK',process.env.SOLO_VIDEO?'including offline file':'');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
