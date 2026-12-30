import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base='/cuecraft/';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  const asset=path===base?'index.html':path.startsWith(base)?path.slice(base.length):'';
  const source=path==='/test-codec.js'?'../src/timing.js':asset.split('/').every(part => /^[a-z0-9_.-]+$/i.test(part))&&!asset.includes('..')?'../dist/'+asset:null;
  if(!source){res.writeHead(404).end();return;}
  try{
    const data=await readFile(new URL(source,import.meta.url));
    res.setHeader('Content-Type',mime[extname(source)]??'application/octet-stream');res.end(data);
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+base;
let browser;
try{
  browser=await chromium.launch({args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
  page.setDefaultTimeout(8000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const seek=async ms=>{
    await page.locator('#seek').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},ms);
    await page.waitForFunction(value=>Math.abs(document.querySelector('audio').currentTime*1000-value)<2,ms);
  };
  await page.goto(url);await page.getByText('7 / 7 lines timed').waitFor();
  const formats=await page.evaluate(async()=>{
    const {importTTML,exportTTML,NS}=await import('/test-codec.js');
    const root=(type,body)=>'<tt xmlns="'+NS.tt+'" xmlns:itunes="'+NS.itunes+'" xmlns:ttm="'+NS.ttm+'" itunes:timing="'+type+'"><body><div>'+body+'</div></body></tt>';
    const read=xml=>new DOMParser().parseFromString(xml,'application/xml');
    const line=importTTML(root('Line','<p begin="00:01.025" end="00:02.100">Blue &amp; gray</p>'));
    const word=importTTML(root('Word','<p begin="1.02s" end="2s" ttm:agent="v2"><span begin="1.02s" end="1.5s">Quiet</span> <span begin="1.5s" end="2s">rain</span></p>'));
    let refused=false;try{importTTML(root('Word','<p><span ttm:role="x-bg">Extra</span></p>'));}catch{refused=true;}
    const doc=read(exportTTML([...line,{...word[0],words:word[0].words.map(w=>({...w,b:w.b+2000,e:w.e+2000}))}]));
    const p=doc.getElementsByTagNameNS(NS.tt,'p');
    return [line[0].b,line[0].e,p[0].textContent,p[0].children.length,p[1].textContent,p[1].getAttributeNS(NS.ttm,'agent'),refused];
  });
  assert.deepEqual(formats,[1025,2100,'Blue & gray',1,'Quiet rain','v2',true]);
  await page.evaluate(()=>document.fonts.ready);
  if(process.env.CUE_SCREENSHOT)await page.screenshot({path:process.env.CUE_SCREENSHOT,fullPage:true});
  await page.getByRole('button',{name:'Paste lyrics'}).click();
  await page.getByLabel('Lyric text').fill('New morning\nSky turns gold');
  await page.getByLabel('Initial timing mode').selectOption('word');
  await page.getByRole('button',{name:'Add lyrics'}).click();
  await page.getByRole('button',{name:'Export TTML'}).click();await page.getByRole('heading',{name:'Finish timing before export'}).waitFor();
  await page.getByRole('button',{name:'Close dialog'}).click();
  // An eight-second silent PCM fixture exercises local audio decoding without using a song.
  const data=Buffer.alloc(44+8*44100*2);data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8);data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);data.writeUInt32LE(44100,24);data.writeUInt32LE(88200,28);data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(data.length-44,40);
  await page.locator('#audio-file').setInputFiles({name:'test.wav',mimeType:'audio/wav',buffer:data});await page.getByText('test.wav',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Play',exact:true}).click();await page.waitForFunction(()=>document.querySelector('audio').currentTime>0.04);await page.getByRole('button',{name:'Pause',exact:true}).click();
  for(const [ms,k] of [[300,'m'],[720,'m'],[1250,'e'],[1500,'m'],[1850,'m'],[2350,'m'],[2900,'e']]){await seek(ms);await page.keyboard.press(k);}
  await page.getByText('2 / 2 lines timed').waitFor();
  await page.getByRole('button',{name:'Start 50 milliseconds later'}).click();
  assert.equal(await page.getByLabel('Start time').inputValue(),'00:02.400');
  await page.getByRole('button',{name:'Undo',exact:true}).click();assert.equal(await page.getByLabel('Start time').inputValue(),'00:02.350');
  await page.getByRole('button',{name:'Redo',exact:true}).click();assert.equal(await page.getByLabel('Start time').inputValue(),'00:02.400');
  const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Export TTML'}).click();const download=await downloadPromise;const xml=await readFile(await download.path(),'utf8');
  assert.match(xml,/itunes:timing="Word"/);assert.match(xml,/begin="00:00.300" end="00:00.720">New/);assert.match(xml,/begin="00:02.400" end="00:02.900">gold/);
  await page.locator('#xml-file').setInputFiles({name:'roundtrip.ttml',mimeType:'application/ttml+xml',buffer:Buffer.from(xml)});
  await page.getByRole('dialog').getByRole('button',{name:'Open TTML'}).click();
  await page.reload();await page.getByText('2 / 2 lines timed').waitFor();assert.equal(await page.getByLabel('Project title').inputValue(),'roundtrip');
  for(const width of [375,768,1024,1440]){
    await page.setViewportSize({width,height:850});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'horizontal overflow at '+width);
    assert.equal(await page.getByRole('button',{name:'Export TTML',exact:true}).isVisible(),true);
  }
  await page.getByRole('button',{name:'Line',exact:true}).click();
  assert.equal(await page.getByLabel('Start time').inputValue(),'00:00.300');
  assert.equal(await page.getByLabel('End time').inputValue(),'00:01.250');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Word',exact:true}).getAttribute('aria-pressed'),'true');
  assert.deepEqual(errors,[]);
  console.log('Chromium passed: XML profiles, audio playback, keyboard capture, nudge, undo/redo, export/import, autosave, and four layouts.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
