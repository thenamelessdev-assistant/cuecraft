import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {extname} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base='/cuecraft/';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.mjs':'text/javascript','.wasm':'application/wasm'};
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
  let modelRequests = 0;
  await page.route('https://huggingface.co/audiojs/scnet/resolve/**', async route => {
    modelRequests++;
    if (process.env.CUE_MODEL_FILE) await route.fulfill({ path:process.env.CUE_MODEL_FILE, contentType:'application/octet-stream', headers:{'Access-Control-Allow-Origin':'*'} });
    else await route.abort();
  });
  await page.goto(url);await page.getByText('7 / 7 lines timed').waitFor();
  assert.equal(modelRequests,0,'no model download at startup');
  await page.getByRole('button',{name:'Audio stems',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Separate audio',exact:true}).isDisabled(),true);
  await page.getByRole('button',{name:'Download model'}).click();
  if (process.env.CUE_MODEL_FILE) await page.getByText('Model downloaded and saved in this browser.').waitFor();
  else await page.getByRole('alert').filter({hasText:'Model download failed'}).waitFor();
  assert.equal(modelRequests,1);
  await page.getByRole('button',{name:'Close audio stems'}).click();
  const formats=await page.evaluate(async()=>{
    const {importTTML,exportTTML,NS}=await import('/test-codec.js');
    const root=(type,body)=>'<tt xmlns="'+NS.tt+'" xmlns:itunes="'+NS.itunes+'" xmlns:ttm="'+NS.ttm+'" itunes:timing="'+type+'"><body><div>'+body+'</div></body></tt>';
    const read=xml=>new DOMParser().parseFromString(xml,'application/xml');
    const {lines:line}=importTTML(root('Line','<p begin="00:01.025" end="00:02.100">Blue &amp; gray</p>'));
    const {lines:word}=importTTML(root('Word','<p begin="1.02s" end="2s" ttm:agent="v2"><span begin="1.02s" end="1.5s">Quiet</span> <span begin="1.5s" end="2s">rain</span></p>'));
    let refused=false;try{importTTML(root('Word','<p><span ttm:role="x-bg">Extra</span></p>'));}catch{refused=true;}
    const doc=read(exportTTML([...line,{...word[0],words:word[0].words.map(w=>({...w,b:w.b+2000,e:w.e+2000}))}]));
    const p=doc.getElementsByTagNameNS(NS.tt,'p');
    return [line[0].b,line[0].e,p[0].textContent,p[0].children.length,p[1].textContent,p[1].getAttributeNS(NS.ttm,'agent'),refused];
  });
  assert.deepEqual(formats,[1025,2100,'Blue & gray',1,'Quiet rain','v2',true]);
  const background=await page.evaluate(async()=>{
    const {importTTML,exportTTML,NS}=await import('/test-codec.js');
    const xml='<tt xmlns="'+NS.tt+'" xmlns:ttm="'+NS.ttm+'" xmlns:itunes="'+NS.itunes+'" itunes:timing="Word"><body><div><p begin="1s" end="2s" ttm:agent="v2"><span begin="1s" end="2s">Rain</span><span ttm:role="x-bg" begin="1.5s" end="3s"><span begin="1.5s" end="2s">(falling</span> <span begin="2s" end="3s">down)</span></span></p></div></body></tt>';
    const first=importTTML(xml).lines, again=importTTML(exportTTML(first)).lines;
    return [first.map(l=>[l.mode,!!l.bg,l.voice,l.words.map(w=>w.text).join(' ')]),JSON.stringify(first)===JSON.stringify(again)];
  });
  assert.deepEqual(background,[[['word',false,'v2','Rain'],['word',true,'v2','falling down']],true]);
  await page.evaluate(()=>document.fonts.ready);
  if(process.env.CUE_SCREENSHOT)await page.screenshot({path:process.env.CUE_SCREENSHOT,fullPage:true});
  await page.getByRole('button',{name:'Paste lyrics'}).click();
  await page.getByLabel('Lyric text').fill('New morning\nSky turns gold');
  await page.getByLabel('Initial timing mode').selectOption('word');
  await page.getByRole('button',{name:'Add lyrics'}).click();
  await page.getByRole('button',{name:'Lint',exact:true}).click();
  await page.getByRole('heading',{name:'Project lint'}).waitFor();
  await page.getByText('songwriters-missing',{exact:true}).waitFor();
  await page.getByText('timing-missing',{exact:true}).first().waitFor();
  await page.getByRole('button',{name:'Go to line 2, word 1'}).click();
  assert.equal(await page.getByRole('dialog').count(),0);
  await page.locator('[data-row="0"]').click();
  await page.getByRole('button',{name:'Export TTML'}).click();await page.getByRole('heading',{name:'Finish timing before export'}).waitFor();
  await page.getByRole('button',{name:'Close dialog'}).click();
  // A WAV larger than the former 40 MiB limit must still produce a waveform.
  const large=Buffer.alloc(44+41*1024*1024,0x40);
  large.write('RIFF');large.writeUInt32LE(large.length-8,4);large.write('WAVEfmt ',8);large.writeUInt32LE(16,16);large.writeUInt16LE(1,20);large.writeUInt16LE(1,22);large.writeUInt32LE(44100,24);large.writeUInt32LE(88200,28);large.writeUInt16LE(2,32);large.writeUInt16LE(16,34);large.write('data',36);large.writeUInt32LE(large.length-44,40);
  const temp = await mkdtemp(join(tmpdir(),'cuecraft-wav-'));
  try {
    await writeFile(join(temp,'large.wav'),large);
    await page.locator('#audio-file').setInputFiles(join(temp,'large.wav'),{timeout:30000});
    await page.getByText('large.wav',{exact:true}).waitFor();
    await page.waitForFunction(() => {
      const canvas = document.querySelector('.timeline-track canvas');
      const pixels = canvas.getContext('2d').getImageData(0, 0, 1, canvas.height).data;
      return pixels.some((value, i) => i % 4 === 1 && value === 167);
    },null,{timeout:30000});
  } finally { await rm(temp,{recursive:true,force:true}); }
  // An eight-second silent PCM fixture exercises local audio decoding without using a song.
  const data=Buffer.alloc(44+8*44100*2);data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8);data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);data.writeUInt32LE(44100,24);data.writeUInt32LE(88200,28);data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(data.length-44,40);
  await page.locator('#audio-file').setInputFiles({name:'test.wav',mimeType:'audio/wav',buffer:data});await page.getByText('test.wav',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Play',exact:true}).click();await page.waitForFunction(()=>document.querySelector('audio').currentTime>0.04);await page.getByRole('button',{name:'Pause',exact:true}).click();
  for(const [ms,k] of [[300,'m'],[720,'m'],[1250,'e'],[1500,'m'],[1850,'m'],[2350,'m'],[2900,'e']]){await seek(ms);await page.keyboard.press(k);}
  await page.getByText('2 / 2 lines timed').waitFor();
  const beforeDuplicate = await page.evaluate(() => JSON.parse(localStorage.getItem('cuecraft.project.v1')));
  await page.getByRole('button',{name:'Duplicate line below'}).click();
  const afterDuplicate = await page.evaluate(() => JSON.parse(localStorage.getItem('cuecraft.project.v1')));
  assert.equal(afterDuplicate.lines.length,3);
  assert.deepEqual(afterDuplicate.lines[1],beforeDuplicate.lines[1]);
  assert.deepEqual(afterDuplicate.lines[2],{...beforeDuplicate.lines[1],b:null,e:null,words:beforeDuplicate.lines[1].words.map(w=>({...w,b:null,e:null}))});
  assert.equal(await page.locator('[data-row="2"]').getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  assert.deepEqual((await page.evaluate(() => JSON.parse(localStorage.getItem('cuecraft.project.v1')))).lines,beforeDuplicate.lines);
  await page.getByRole('button',{name:'Start 50 milliseconds later'}).click();
  assert.equal(await page.getByLabel('Start time').inputValue(),'00:02.400');
  await page.getByRole('button',{name:'Undo',exact:true}).click();assert.equal(await page.getByLabel('Start time').inputValue(),'00:02.350');
  await page.getByRole('button',{name:'Redo',exact:true}).click();assert.equal(await page.getByLabel('Start time').inputValue(),'00:02.400');
  const writers = 'Éva & Friends\nLee, Sam\n李 小明';
  await page.getByRole('button',{name:'Songwriters',exact:true}).click();
  await page.getByLabel('Songwriter names').fill(writers);
  await page.getByRole('button',{name:'Save credits'}).click();
  await page.reload();
  await page.getByRole('button',{name:'Songwriters (3)',exact:true}).click();
  assert.equal(await page.getByLabel('Songwriter names').inputValue(),writers);
  await page.getByRole('button',{name:'Close dialog'}).click();
  const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Export TTML'}).click();const download=await downloadPromise;const xml=await readFile(await download.path(),'utf8');
  assert.match(xml,/itunes:timing="Word"/);assert.match(xml,/begin="00:00.300" end="00:00.720">New/);assert.match(xml,/begin="00:02.400" end="00:02.900">gold/);
  const creditNames = await page.evaluate(source => {
    const doc = new DOMParser().parseFromString(source,'application/xml');
    return [...doc.querySelectorAll('head > metadata > iTunesMetadata > songwriters > songwriter')]
      .map(node => [node.namespaceURI, node.textContent]);
  },xml);
  assert.deepEqual(creditNames,writers.split('\n').map(name=>['http://music.apple.com/lyric-ttml-internal',name]));
  await page.getByRole('button',{name:'Songwriters (3)',exact:true}).click();
  await page.getByLabel('Songwriter names').fill('');
  await page.getByRole('button',{name:'Save credits'}).click();
  await page.getByRole('button',{name:'Songwriters',exact:true}).waitFor();
  await page.locator('#xml-file').setInputFiles({name:'roundtrip.ttml',mimeType:'application/ttml+xml',buffer:Buffer.from(xml)});
  await page.getByRole('dialog').getByRole('button',{name:'Open TTML'}).click();
  await page.reload();await page.getByText('2 / 2 lines timed').waitFor();assert.equal(await page.getByLabel('Project title').inputValue(),'roundtrip');
  await page.getByRole('button',{name:'Songwriters (3)',exact:true}).click();
  assert.equal(await page.getByLabel('Songwriter names').inputValue(),writers);
  await page.getByRole('button',{name:'Close dialog'}).click();
  await page.getByRole('button',{name:'Lint',exact:true}).click();
  await page.getByText('No issues found in the supported checks.',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Close dialog'}).click();
  for(const width of [375,768,1024,1440]){
    await page.setViewportSize({width,height:850});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'horizontal overflow at '+width);
    assert.equal(await page.getByRole('button',{name:'Export TTML',exact:true}).isVisible(),true);
  }
  await page.getByRole('button',{name:'Line',exact:true}).click();
  assert.equal(await page.getByLabel('Start time').inputValue(),'00:00.300');
  assert.equal(await page.getByLabel('End time').inputValue(),'00:01.250');
  await page.getByRole('button',{name:'Duplicate line below'}).click();
  assert.equal(await page.getByLabel('Start time').inputValue(),'');
  assert.equal(await page.getByLabel('End time').inputValue(),'');
  assert.match(await page.locator('[data-row="1"]').innerText(),/New morning/);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Word',exact:true}).getAttribute('aria-pressed'),'true');
  await page.locator('[data-row="1"]').click();
  await page.getByLabel('Background vocal').check();
  assert.match(await page.locator('[data-row="1"]').innerText(),/Background/);
  assert.equal(await page.locator('.karaoke.current.bg').count(),1);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  assert.equal(await page.getByLabel('Background vocal').isChecked(),false);
  await page.getByRole('button',{name:'New project'}).click();
  await page.getByRole('button',{name:'Clear project'}).click();
  await page.reload();
  await page.getByText('0 / 0 lines timed').waitFor();
  assert.equal(await page.getByLabel('Project title').inputValue(),'Untitled lyrics');
  await page.getByRole('button',{name:'Songwriters',exact:true}).waitFor();
  // Put the two-line project back for the stem checks, which expect loaded audio.
  await page.locator('#xml-file').setInputFiles({name:'roundtrip.ttml',mimeType:'application/ttml+xml',buffer:Buffer.from(xml)});
  await page.getByRole('dialog').getByRole('button',{name:'Open TTML'}).click();
  if (process.env.CUE_MODEL_FILE) {
    // A synthetic tone (not a song) exercises the real model and both WAV outputs.
    for(let i=44;i<data.length;i+=2) data.writeInt16LE(Math.round(Math.sin((i-44)/2*220*2*Math.PI/44100)*1200),i);
    await page.locator('#audio-file').setInputFiles({name:'local-tone.wav',mimeType:'audio/wav',buffer:data});
    await page.getByText('local-tone.wav',{exact:true}).waitFor();
    await page.waitForFunction(() => {
      const canvas = document.querySelector('.timeline-track canvas');
      const pixels = canvas.getContext('2d').getImageData(0, 0, 1, canvas.height).data;
      return pixels.some((value, i) => i % 4 === 1 && value === 167); // waveform green, not the empty baseline
    });
    const waveform = () => page.locator('.timeline-track canvas').evaluate(canvas => canvas.toDataURL());
    const originalWaveform = await waveform();
    await seek(1200);
    await page.getByRole('button',{name:'Audio stems',exact:true}).click();
    await page.getByText('Saved in this browser',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Separate audio',exact:true}).click();
    await page.waitForFunction(()=>!!document.querySelector('.stem-downloads')||!!document.querySelector('.stem-dialog [role=alert]'),null,{timeout:120000});
    assert.equal(await page.locator('.stem-dialog [role=alert]').count(),0,await page.locator('.stem-dialog [role=alert]').allTextContents());
    for(const stem of ['Vocals WAV','Instrumental WAV']) {
      const [file] = await Promise.all([page.waitForEvent('download'),page.getByRole('link',{name:stem}).click()]);
      const wav=await readFile(await file.path());
      assert.equal(wav.toString('ascii',0,4),'RIFF');
      assert.equal(wav.readUInt16LE(20),3);
      assert.equal(wav.readUInt32LE(24),44100);
      assert.equal(wav.length,44+8*44100*2*4);
    }
    await page.getByRole('button',{name:'Close audio stems'}).click();
    await page.getByLabel('Playback source').selectOption('vocals');
    await page.getByText('local-tone-vocals.wav',{exact:true}).waitFor();
    await page.waitForFunction(()=>Math.abs(document.querySelector('audio').currentTime-1.2)<.01);
    assert.equal(await waveform(),originalWaveform,'same timing reference with vocals');
    await page.getByLabel('Playback source').selectOption('instrumental');
    await page.getByText('local-tone-instrumental.wav',{exact:true}).waitFor();
    assert.equal(await waveform(),originalWaveform,'same timing reference with instrumental');
    await page.getByLabel('Playback source').selectOption('original');
    await page.getByText('local-tone.wav',{exact:true}).waitFor();
    assert.equal(modelRequests,1,'same cached model after reload and separation');
    await page.getByRole('button',{name:/Audio stems/}).click();
    await page.getByRole('button',{name:'Remove model'}).click();
    await page.getByRole('button',{name:'Download model'}).waitFor();
    console.log('Real SCNet model passed: cache, both WAV downloads, and same-position source switching.');
  }
  const reviewPage = await browser.newPage({viewport:{width:375,height:850}});
  reviewPage.on('pageerror',e=>errors.push(e.message));
  await reviewPage.goto(url);
  const reviewTtml = '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata"><body><div><p begin="1s" end="2s"><span begin="1s" end="1.5s">First</span> <span begin="1.5s" end="2s">lead</span><span ttm:role="x-bg" begin="1s" end="2s"><span begin="1s" end="2s">(echo)</span></span></p><p begin="3s" end="4s">Second lead</p></div></body></tt>';
  await reviewPage.locator('#xml-file').setInputFiles({name:'review.ttml',mimeType:'application/ttml+xml',buffer:Buffer.from(reviewTtml)});
  await reviewPage.getByRole('dialog').getByRole('button',{name:'Open TTML'}).click();
  const openReview = () => reviewPage.getByRole('button',{name:'Paste review JSON'}).click();
  const pasteReview = async source => {
    await reviewPage.getByLabel('Review JSON',{exact:true}).fill(source);
    await reviewPage.getByRole('button',{name:'Import review'}).click();
  };
  await openReview();
  await pasteReview('{bad');
  await reviewPage.getByRole('alert').filter({hasText:'Paste valid JSON'}).waitFor();
  const tag = '<b>Check the echo</b>';
  await pasteReview(JSON.stringify({version:1,comments:[
    {line:1,background:1,kind:'Listen',comment:tag},
    {line:2,kind:'Fix',comment:'First note on the second lead.'},
    {line:2,kind:'Optional',comment:'Another note on the same line.'},
  ]}));
  const row = i => reviewPage.locator('[data-row="'+i+'"]');
  const notes = reviewPage.getByRole('region',{name:'Review comments'});
  await reviewPage.getByText('3 review comments imported').waitFor();
  assert.equal(await row(0).locator('.review-dot').count(),0);
  assert.equal(await notes.count(),0);
  await row(1).locator('.review-dot').click();
  await notes.getByText(tag,{exact:true}).waitFor();
  assert.equal(await notes.locator('b').count(),0,'review content is rendered as plain text');
  await row(2).click();
  assert.equal(await notes.getByRole('listitem').count(),2);
  assert.equal(await reviewPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile review does not overflow');
  await reviewPage.reload();
  await row(2).click();
  await notes.getByText('Another note on the same line.').waitFor();
  const [reviewDownload] = await Promise.all([reviewPage.waitForEvent('download'),reviewPage.getByRole('button',{name:'Export TTML',exact:true}).click()]);
  assert.doesNotMatch(await readFile(await reviewDownload.path(),'utf8'),/Another note|Check the echo/);
  await reviewPage.getByRole('button',{name:'Duplicate line below'}).click();
  assert.equal(await row(3).locator('.review-dot').count(),0);
  await openReview();
  await pasteReview('{"version":1,"comments":[{"line":9,"kind":"Fix","comment":"Invalid target"}]}');
  await reviewPage.getByRole('alert').filter({hasText:'L9 is not in this project'}).waitFor();
  await pasteReview('{"version":1,"comments":[]}');
  assert.equal(await reviewPage.locator('.review-dot').count(),0);
  await reviewPage.getByRole('button',{name:'Undo',exact:true}).click();
  assert.equal(await reviewPage.locator('.review-dot').count(),2);
  await reviewPage.close();
  assert.deepEqual(errors,[]);
  console.log('Chromium passed: XML profiles, audio playback, keyboard capture, nudge, undo/redo, export/import, review comments, autosave, and four layouts.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
