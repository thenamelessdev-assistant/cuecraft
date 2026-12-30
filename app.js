import {clock, parseTime, lineText, makeLine, fromText, interval, complete, valid, issues, escapeXml as esc, exportTTML, importTTML, getCue, nextCue, stamp} from './timing.js';
const $=id=>document.getElementById(id);
const paths={folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',audio:'<path d="M9 18V5l12-2v13"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="18" cy="16" rx="3" ry="2"/>',download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',undo:'<path d="M8 6 3 11l5 5m-5-5h12a5 5 0 0 1 0 10"/>',redo:'<path d="m16 6 5 5-5 5m5-5H9a5 5 0 0 0 0 10"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.9 2c-.9.6-1.4 1-1.4 2m0 3h.01"/>',plus:'<path d="M12 5v14M5 12h14"/>',target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',flag:'<path d="M5 21V4m0 1c6-4 8 4 14 0v10c-6 4-8-4-14 0"/>',wave:'<path d="M3 12h2m2 4V8m5 12V4m5 12V8m2 4h2"/>',back:'<path d="M3 5v14m17-14L9 12l11 7z"/>',forward:'<path d="M21 5v14M4 5l11 7-11 7z"/>',play:'<path d="m8 5 12 7-12 7z" fill="currentColor" stroke="none"/>',pause:'<path d="M9 5v14m6-14v14" stroke-width="3"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',edit:'<path d="m13.5 6.5 4 4M4 20l4.5-1L20 7.5 16.5 4 5 15.5z"/>'};
const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';
for(const node of document.querySelectorAll('[data-icon]')) node.insertAdjacentHTML('afterbegin',icon(node.dataset.icon));
const audio=$('audio'), dialog=$('dialog'), key='cuecraft.project.v1';
const demo=()=>({title:'Signal after dark',demo:true,lines:[
  ['Leave a light in the window',1100,4400],['I can see it from the street',4800,8000],['All the houses have gone quiet',8500,12300],['But the city keeps a beat',12800,16500],['Wait until the sky turns violet',17200,20900],['There’s a signal underneath',21300,24800],['Stay until the morning',25100,28600]
].map(([text,b,e],i)=>{
  const line={...makeLine(text,i===1||i===3||i===5?'word':'line'),b,e};
  if(line.mode==='word') line.words.forEach((w,j,a)=>{w.b=Math.round(b+(e-b)*j/a.length);w.e=Math.round(b+(e-b)*(j+1)/a.length);});
  return line;
})});
let project=demo();
try{const saved=JSON.parse(localStorage.getItem(key));if(saved && Array.isArray(saved.lines) && typeof saved.title==='string') project=saved;}catch{}
let selected={row:0,word:0}, pending=null, lastMark=false;
let position=project.demo?6200:0, audioUrl='', audioReady=false, silentPlaying=false, lastFrame=0, raf=0, peaks=null, previewKey='', audioLabel='';
if(project.demo) selected={row:1,word:0};
const undo=[],redo=[];
let noticeTimer=0;
function say(message,error=false){clearTimeout(noticeTimer);$('notice').classList.toggle('error',error);$('notice').textContent=message;noticeTimer=setTimeout(()=>{$('notice').textContent='';},error?6500:2900);}
function save(){try{localStorage.setItem(key,JSON.stringify(project));$('save').textContent='Saved on device';}catch{$('save').textContent='Draft not saved';}}
function snapshot(){return structuredClone({project,selected,pending,lastMark});}
function change(fn,show=true){undo.push(snapshot());if(undo.length>100) undo.shift();redo.length=0;fn();save();if(show) render();else render(false);}
function history(from,to){const state=from.pop();if(!state)return;to.push(snapshot());({project,selected,pending,lastMark}=state);save();render();}
function total(){if(audioReady && Number.isFinite(audio.duration))return Math.max(1,Math.round(audio.duration*1000));return Math.max(30000,...project.lines.map(l=>Math.max(interval(l).b??0,interval(l).e??0)));}
function time(){return audioReady?Math.round(audio.currentTime*1000):Math.round(position);}
function seek(ms){const next=Math.max(0,Math.min(total(),ms));if(audioReady)audio.currentTime=next/1000;else position=next;paint();}
function isPlaying(){return audioReady?!audio.paused:silentPlaying;}
function updatePlay(){const playing=isPlaying();$('play').innerHTML=icon(playing?'pause':'play');$('play').setAttribute('aria-label',playing?'Pause':'Play');}
function tick(now){raf=0;if(!isPlaying())return;if(!audioReady){if(lastFrame)position+=(now-lastFrame)*Number($('rate').value);if(position>=total()){position=total();silentPlaying=false;updatePlay();paint();return;}lastFrame=now;}paint();raf=requestAnimationFrame(tick);}
function run(){if(!raf){lastFrame=0;raf=requestAnimationFrame(tick);}}
function pause(){silentPlaying=false;audio.pause();if(raf)cancelAnimationFrame(raf);raf=0;updatePlay();}
function play(){if(isPlaying()){pause();return;}if(audioReady){if(audio.ended)seek(0);audio.play().catch(()=>say('This audio file could not play.',true));}else{if(position>=total())seek(0);silentPlaying=true;updatePlay();run();}}
function select(row,word=0,{scroll=false,focus=false,seekTo=false}={}){selected={row,word};pending=null;lastMark=false;render();if(scroll||focus) reveal(row,focus);if(seekTo){const c=getCue(project.lines,selected);if(c?.b!=null)seek(c.b);}}
function reveal(row,focus=false){const el=$('line-list').querySelector('[data-row="'+row+'"]');if(!el)return;const list=$('line-list');if(el.offsetTop<list.scrollTop)list.scrollTop=el.offsetTop-4;else if(el.offsetTop+el.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=el.offsetTop+el.offsetHeight-list.clientHeight+4;if(focus)el.focus({preventScroll:true});}
const num=n=>String(n).padStart(2,'0');
function render(rebuildInspect=true){
  const lines=project.lines,l=lines[selected.row];
  if(document.activeElement!==$('title'))$('title').value=project.title;
  $('project-kind').textContent=project.demo?'Demo project':'Local project';
  $('project-meta').textContent=project.demo?'A silent example you can scrub, edit, or replace.':lines.length+' lyric '+(lines.length===1?'line':'lines')+' · '+(audioReady?'Audio loaded':'No audio loaded');
  $('source-name').textContent=audioReady?audioLabel:project.demo?'Silent demo clock':'Silent timing clock';
  $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
  const list=$('line-list'), old=list.scrollTop;
  list.innerHTML=lines.length?lines.map((v,i)=>{
    const b=interval(v).b, done=complete(v);
    return '<button class="line" data-row="'+i+'" aria-pressed="'+(i===selected.row)+'"><span class="line-no">'+num(i+1)+'</span><span class="line-main"><strong dir="auto">'+esc(lineText(v))+'</strong><small>'+(v.mode==='word'?'Word sync':'Line sync')+' · '+(done?'Timed':b==null?'Untimed':'Incomplete')+'</small></span><span class="line-time">'+clock(b)+'</span></button>';
  }).join(''):'<p class="empty">Paste your lyrics or open a TTML file to start.</p>';
  list.scrollTop=old;
  const done=lines.filter(complete).length;
  $('progress').max=lines.length||1;$('progress').value=done;$('progress-text').textContent=done+' / '+lines.length+' lines timed';
  $('monitor-badge').textContent=lines.some(v=>v.mode==='word')?'WORD / MIXED':'LINE SYNC';
  $('cue-number').textContent=l?'LINE '+num(selected.row+1):'—';
  if(rebuildInspect)renderInspect(l);
  const cue=getCue(lines,selected), endCue=pending?getCue(lines,pending):cue;
  $('mark').disabled=!cue||lastMark;$('finish').disabled=!endCue||endCue.b==null;
  $('mark-label').textContent=l?.mode==='word'?'Mark word':'Mark start';
  $('capture-hint').textContent=pending?'End manually to leave a gap, or mark the next start to close this cue.':'The next start closes the previous cue. Mark the last end yourself.';
  renderTimeline();previewKey='';paint();
}
function renderInspect(l){
  const view=$('inspect');if(!l){view.innerHTML='<p class="empty">Select a lyric line to adjust its timing.</p>';return;}
  const c=getCue(project.lines,selected);
  const fields=['b','e'].map((k,i)=>{
    const label=i?'End':'Start';
    return '<div><label for="time-'+k+'">'+label+' time</label><input id="time-'+k+'" data-time="'+k+'" value="'+(c[k]==null?'':clock(c[k]))+'" placeholder="00:00.000" autocomplete="off" spellcheck="false"><div class="nudge"><button class="btn" data-nudge="'+k+'" data-delta="-50" aria-label="'+label+' 50 milliseconds earlier">−50</button><button class="btn" data-nudge="'+k+'" data-delta="50" aria-label="'+label+' 50 milliseconds later">+50</button><button class="btn" data-nudge="'+k+'" data-delta="now" aria-label="Set '+label.toLowerCase()+' to playhead">Now</button></div></div>';
  }).join('');
  view.innerHTML='<div class="mode" role="group" aria-label="Timing mode for selected line"><button data-mode="line" aria-pressed="'+(l.mode==='line')+'">Line</button><button data-mode="word" aria-pressed="'+(l.mode==='word')+'">Word</button></div><div class="cue-text"><strong dir="auto">'+esc(lineText(l))+'</strong><button class="iconbtn" data-do="jump" title="Jump to cue start" aria-label="Jump to cue start">'+icon('target')+'</button><button class="iconbtn" data-do="edit" title="Edit this line" aria-label="Edit this line">'+icon('edit')+'</button></div>'+(l.mode==='word'?'<div class="word-strip" role="group" aria-label="Words">'+l.words.map((w,i)=>'<button dir="auto" class="word" data-word="'+i+'" aria-pressed="'+(i===selected.word)+'" title="'+(valid(w)?clock(w.b)+' – '+clock(w.e):'Timing incomplete')+'">'+esc(w.text)+'</button>').join('')+'</div>':'')+'<div class="timings">'+fields+'</div>';
}
function renderTimeline(){
  const length=total();$('seek').max=length;
  $('duration').textContent=clock(length);
  $('ruler').innerHTML=Array.from({length:7},(_,i)=>'<span>'+clock(i*length/6).split('.')[0]+'</span>').join('');
  $('clips').innerHTML=project.lines.map((l,i)=>{
    const {b,e}=interval(l);if(b==null || b>=length)return '';
    const width=Math.max(.18,Math.min(length-b,(e??b)-b)/length*100);
    return '<span class="clip'+(i===selected.row?' active':'')+'" style="left:'+(b/length*100)+'%;width:'+width+'%">'+num(i+1)+' '+esc(lineText(l))+'</span>';
  }).join('');
  const selectedLine=project.lines[selected.row];
  if(selectedLine?.mode==='word')$('clips').insertAdjacentHTML('beforeend',selectedLine.words.map((w,i)=>{
    if(w.b==null||w.b>=length)return '';
    const width=Math.max(.14,Math.min(length-w.b,(w.e??w.b)-w.b)/length*100);
    return '<span class="word-clip'+(i===selected.word?' active':'')+'" style="left:'+(w.b/length*100)+'%;width:'+width+'%"></span>';
  }).join(''));
  drawWave();
}
function paint(){
  const ms=time(), t=clock(ms);
  $('now').textContent=t;$('preview-clock').textContent=t;$('seek').value=ms;$('seek').setAttribute('aria-valuetext',t);
  $('playhead').style.left='clamp(0px,'+ms/total()*100+'%,calc(100% - 2px))';
  const lines=project.lines;
  let active=-1;
  for(let i=0;i<lines.length;i++){const {b,e}=interval(lines[i]);if(b!=null && b<=ms && (e==null || ms<e))active=i;}
  const upcoming=lines.findIndex(l=>{const {b}=interval(l);return b!=null&&b>ms;});
  const focus=active>=0?active:isPlaying()?upcoming:selected.row;
  const line=lines[focus];
  const states=line?.mode==='word'&&active===focus?line.words.map(w=>w.e!=null&&ms>=w.e?'sung':w.b!=null&&ms>=w.b?'singing':''):[];
  const memo=[focus,active,isPlaying(),...states].join('|');if(memo===previewKey)return;previewKey=memo;
  $('monitor-index').textContent=line?'LINE '+num(focus+1)+' / '+num(lines.length)+(active===focus?'  ·  ON CUE':'  ·  '+(isPlaying()?'UP NEXT':'STANDBY')):isPlaying()?'NO ACTIVE CUE':'READY';
  $('preview-lines').innerHTML=line?[
    lines[focus-1]?'<div dir="auto" class="karaoke">'+esc(lineText(lines[focus-1]))+'</div>':'',
    '<div dir="auto" class="karaoke current'+(active===focus&&line.mode==='line'?' line-hot':'')+'">'+line.words.map((w,i)=>'<span class="'+(states[i]??'')+'">'+esc(w.text)+'</span>'+esc(w.gap)).join('')+'</div>',
    lines[focus+1]?'<div dir="auto" class="karaoke next">'+esc(lineText(lines[focus+1]))+'</div>':''
  ].join(''):'<p class="karaoke">'+(lines.length?'No active lyric':'Your lyrics appear here')+'</p>';
}
function drawWave(){
  const canvas=$('waveform'), width=canvas.clientWidth,height=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2), ctx=canvas.getContext('2d');
  if(!ctx||!width)return;
  canvas.width=width*dpr;canvas.height=height*dpr;ctx.scale(dpr,dpr);
  if(!peaks){
    ctx.strokeStyle='#425044';ctx.beginPath();ctx.moveTo(0,height/2);ctx.lineTo(width,height/2);ctx.stroke();return;
  }
  ctx.fillStyle='#8aa75a';
  for(let x=0;x<width;x+=3){const peak=peaks[Math.min(peaks.length-1,Math.floor((x+1)/width*peaks.length))], h=Math.max(1,Math.sqrt(peak)*height*.9);ctx.fillRect(x,(height-h)/2,1.4,h);}
}
new ResizeObserver(drawWave).observe($('waveform'));

function mark(){
  const lines=project.lines,cue=getCue(lines,selected),ms=time();if(!cue||lastMark)return;
  if(pending && ms<=getCue(lines,pending).b){say('Move the playhead after the previous start.',true);return;}
  const pos={...selected};
  change(()=>{stamp(lines,pos,pending,ms);pending=pos;const next=nextCue(lines,pos);if(next)selected=next;else lastMark=true;});
  reveal(selected.row);say('Start marked at '+clock(ms));
}
function finish(){
  const lines=project.lines, pos=pending??selected, cue=getCue(lines,pos), ms=time();
  if(!cue||cue.b==null){say('Set a start before marking the end.',true);return;}
  if(ms<=cue.b){say('The end must be after the start.',true);return;}
  change(()=>{cue.e=ms;pending=null;lastMark=false;});say('End marked at '+clock(ms));
}
function setTime(k,ms,focusId){
  const c=getCue(project.lines,selected);if(!c || c[k]===ms)return;
  change(()=>{c[k]=ms;pending=null;lastMark=false;},false);
  const input=$('time-'+k);input.value=ms==null?'':clock(ms);input.removeAttribute('aria-invalid');
  const w=$('inspect').querySelector('[data-word="'+selected.word+'"]');if(w)w.title=valid(c)?clock(c.b)+' – '+clock(c.e):'Timing incomplete';
  if(focusId)input.focus({preventScroll:true});
}
$('mark').onclick=mark;$('finish').onclick=finish;
$('undo').onclick=()=>history(undo,redo);$('redo').onclick=()=>history(redo,undo);
$('line-list').addEventListener('click',e=>{const b=e.target.closest('[data-row]');if(b)select(Number(b.dataset.row),0,{focus:true});});
$('line-list').addEventListener('dblclick',e=>{const b=e.target.closest('[data-row]');if(b)select(Number(b.dataset.row),0,{focus:true,seekTo:true});});
$('line-list').addEventListener('keydown',e=>{if(!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();select(Math.max(0,Math.min(project.lines.length-1,selected.row+(e.key==='ArrowUp'?-1:1))),0,{focus:true});});
$('inspect').addEventListener('change',e=>{
  const k=e.target.dataset.time;if(!k)return;
  const raw=e.target.value.trim(),ms=parseTime(raw);
  if(raw && ms==null){e.target.setAttribute('aria-invalid','true');say('Use minutes:seconds.milliseconds, or seconds such as 2.45.',true);return;}
  e.target.removeAttribute('aria-invalid');setTime(k,ms);e.target.value=ms==null?'':clock(ms);
});
$('inspect').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.dataset.time){e.preventDefault();e.target.dispatchEvent(new Event('change',{bubbles:true}));}});
$('inspect').addEventListener('click',e=>{
  const b=e.target.closest('button'),l=project.lines[selected.row];if(!b||!l)return;
  const {mode,word,nudge,delta}=b.dataset;
  if(mode&&mode!==l.mode){change(()=>{const bounds=interval(l);if(mode==='line'){l.b=bounds.b;l.e=bounds.e;}l.mode=mode;selected.word=0;pending=null;lastMark=false;});$('inspect').querySelector('[data-mode="'+mode+'"]').focus({preventScroll:true});}
  if(word!=null){select(selected.row,Number(word));$('inspect').querySelector('[data-word="'+word+'"]').focus({preventScroll:true});}
  if(nudge){const c=getCue(project.lines,selected);setTime(nudge,delta==='now'?time():Math.max(0,(c[nudge]??time())+Number(delta)));}
  if(b.dataset.do==='edit')editLine();
  if(b.dataset.do==='jump'){const start=getCue(project.lines,selected)?.b;if(start==null)say('This cue has no start time yet.');else seek(start);}
});
$('title').addEventListener('change',()=>{const title=$('title').value.trim()||'Untitled lyrics';if(project.title!==title){change(()=>{project.title=title;});$('title').value=title;}});
$('play').onclick=play;$('back').onclick=()=>seek(time()-2000);$('forward').onclick=()=>seek(time()+2000);
$('seek').addEventListener('input',e=>seek(Number(e.target.value)));
$('rate').addEventListener('change',()=>{audio.playbackRate=Number($('rate').value);});
audio.addEventListener('play',()=>{updatePlay();run();});
audio.addEventListener('pause',()=>{updatePlay();paint();});audio.addEventListener('seeked',paint);audio.addEventListener('ended',()=>{updatePlay();paint();});
$('audio-open').onclick=()=>$('audio-file').click();
$('audio-file').addEventListener('change',async()=>{
  const file=$('audio-file').files[0];$('audio-file').value='';if(!file)return;
  pause();if(audioUrl)URL.revokeObjectURL(audioUrl);
  const url=URL.createObjectURL(file);audioUrl=url;audioReady=false;peaks=null;position=0;
  audio.onloadedmetadata=async()=>{
    if(audioUrl!==url)return;
    if(!Number.isFinite(audio.duration)){say('This file has no usable duration.',true);return;}
    audioReady=true;audioLabel=file.name;audio.playbackRate=Number($('rate').value);render();say('Audio loaded');
    const WaveContext=window.AudioContext||window.webkitAudioContext;if(!WaveContext||file.size>40*1024*1024||audio.duration>900)return;
    let ctx;
    try{
      ctx=new WaveContext({sampleRate:16000});const buffer=await ctx.decodeAudioData(await file.arrayBuffer());
      if(audioUrl!==url)return;
      const slices=1000;peaks=new Float32Array(slices);
      for(let channel=0;channel<Math.min(2,buffer.numberOfChannels);channel++){
        const data=buffer.getChannelData(channel), stride=data.length/slices;
        for(let j=0;j<slices;j++){const from=Math.floor(j*stride), to=Math.floor((j+1)*stride);for(let k=from;k<to;k+=Math.max(1,Math.floor(stride/100)))peaks[j]=Math.max(peaks[j],Math.abs(data[k]));}
      }
      drawWave();
    }catch{/* Playback can still work when the waveform decoder does not. */}finally{ctx?.close().catch(()=>{});}
  };
  audio.onerror=()=>{if(audioUrl===url){audioReady=false;render();say('This browser could not load that audio format.',true);}};
  audio.src=url;render();
});
function openDialog(title,kicker,body,action,submit){
  $('dialog-title').textContent=title;$('dialog-kicker').textContent=kicker;$('dialog-body').innerHTML=body;
  $('dialog-submit').hidden=!action;$('dialog-submit').textContent=action||'';
  $('cancel-dialog').textContent=action?'Cancel':'Close';
  $('dialog-form').onsubmit=e=>{e.preventDefault();submit?.();};
  dialog.showModal();
  ($('dialog-body').querySelector('[autofocus]')??$('close-dialog')).focus();
}
$('close-dialog').onclick=$('cancel-dialog').onclick=()=>dialog.close();
function dialogError(message){const el=$('dialog-error');if(el)el.textContent=message;}
function replace(title,lines){pause();change(()=>{project={title,lines,demo:false};selected={row:0,word:0};pending=null;lastMark=false;});seek(0);reveal(0);}
$('paste').onclick=()=>openDialog('Paste lyrics','01 / SCRIPT',
  '<p>Put one lyric line on each row. Appending preserves your existing timings.</p><label class="field"><span class="field-label">Lyric text</span><textarea id="paste-text" placeholder="One lyric line per row" autofocus></textarea></label><label class="field"><span class="field-label">Initial timing mode</span><select id="paste-mode"><option value="line">Line by line</option><option value="word">Word by word</option></select></label><label class="field"><span class="field-label">Apply to</span><select id="paste-how">'+(!project.demo?'<option value="append">Append to this project</option>':'')+'<option value="replace">Replace all lyrics</option></select></label><p class="dialog-error" id="dialog-error" role="alert"></p>', 'Add lyrics',()=>{
    const lines=fromText($('paste-text').value,$('paste-mode').value);if(!lines.length){dialogError('Paste at least one lyric line.');return;}
    if($('paste-how').value==='append'){change(()=>{selected={row:project.lines.length,word:0};project.lines.push(...lines);pending=null;lastMark=false;});reveal(selected.row);}
    else replace(project.demo?'Untitled lyrics':project.title,lines);
    dialog.close();say(lines.length+' '+(lines.length===1?'line':'lines')+' added');
  });
function editLine(){
  const l=project.lines[selected.row];
  openDialog('Edit line '+num(selected.row+1),'01 / SCRIPT','<label class="field"><span class="field-label">Lyric text</span><input id="edit-text" value="'+esc(lineText(l))+'" autofocus></label><label class="field"><span class="field-label">Vocal agent</span><select id="edit-voice"><option value="v1">Voice 1</option><option value="v2" '+(l.voice==='v2'?'selected':'')+'>Voice 2</option></select></label><p>Changing the number of words resets their timings. Line timings are kept.</p><p class="dialog-error" id="dialog-error" role="alert"></p><button type="button" class="btn danger" id="delete-line">Delete this line</button>','Save line',()=>{
    const txt=$('edit-text').value.trim();if(!txt){dialogError('Enter lyric text or delete the line.');return;}
    const words=makeLine(txt).words;
    change(()=>{if(txt!==lineText(l)){if(words.length===l.words.length)words.forEach((w,i)=>{w.b=l.words[i].b;w.e=l.words[i].e;});l.words=words;}l.voice=$('edit-voice').value;selected.word=0;pending=null;lastMark=false;});dialog.close();
  });
  $('delete-line').onclick=()=>{change(()=>{project.lines.splice(selected.row,1);selected={row:Math.max(0,Math.min(selected.row,project.lines.length-1)),word:0};pending=null;lastMark=false;});dialog.close();say('Line deleted. Undo is available.');reveal(selected.row,true);};
}
$('import').onclick=()=>$('xml-file').click();
$('xml-file').addEventListener('change',async()=>{
  const f=$('xml-file').files[0];$('xml-file').value='';if(!f)return;
  try{
    const lines=importTTML(await f.text());const title=f.name.replace(/\.[^.]+$/,'');
    openDialog('Open TTML','PROJECT','<p>Replace the current lyrics with '+lines.length+' line'+(lines.length===1?'':'s')+' from <strong>'+esc(f.name)+'</strong>? Your current audio stays loaded. You can undo this change.</p>','Open TTML',()=>{replace(title,lines);dialog.close();say('TTML imported');});
  }catch(err){say(err.message,true);}
});
$('export').onclick=()=>{
  const problems=issues(project.lines);
  if(problems.length){
    openDialog('Finish timing before export','EXPORT CHECK','<p>'+problems.length+' '+(problems.length===1?'item needs':'items need')+' attention.</p><ol class="export-issues">'+problems.map(p=>p.line==null?'<li>'+esc(p.message)+'</li>':'<li><button data-jump="'+p.line+'">Line '+num(p.line+1)+' — '+esc(p.message)+'</button></li>').join('')+'</ol>');
    $('dialog-body').querySelectorAll('[data-jump]').forEach(b=>{b.type='button';b.onclick=()=>{dialog.close();select(Number(b.dataset.jump),0,{focus:true,seekTo:true});};});return;
  }
  const link=document.createElement('a');const url=URL.createObjectURL(new Blob([exportTTML(project.lines)],{type:'application/ttml+xml;charset=utf-8'}));
  link.href=url;link.download=(project.title.trim().replace(/[<>:"/\|?*\u0000-\u001f]/gu,'-')||'lyrics')+'.ttml';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);say('TTML exported');
};
$('help').onclick=()=>openDialog('Find your rhythm','GUIDE','<p>Load a local audio file and paste lyrics. Select a line, choose Line or Word mode, then play and tap start on each cue. Mark end to leave space before the next cue or finish the track.</p><dl class="shortcuts"><dt><kbd>Space</kbd></dt><dd>Play or pause</dd><dt><kbd>M</kbd> / <kbd>E</kbd></dt><dd>Mark start / end</dd><dt><kbd>←</kbd> / <kbd>→</kbd></dt><dd>Skip two seconds outside editing controls</dd><dt><kbd>Ctrl/⌘ Z</kbd></dt><dd>Undo · add Shift to redo</dd></dl><p>Click a timeline position to seek. Double-click a lyric row to jump to its start, or enter exact times in the inspector. Cue data autosaves in this browser; audio must be reloaded after refresh.</p>');
document.addEventListener('keydown',e=>{
  if(dialog.open||e.isComposing||e.target.closest('input,textarea,select,[contenteditable]'))return;
  const k=e.key.toLowerCase();
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&(k==='z'||k==='y')){e.preventDefault();if(k==='y'||e.shiftKey)history(redo,undo);else history(undo,redo);return;}
  if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
  if(k===' '&&!e.target.closest('button,a')){e.preventDefault();play();}
  if(k==='m'){e.preventDefault();mark();}
  if(k==='e'){e.preventDefault();finish();}
  if(!e.target.closest('button,a')&&(k==='arrowleft'||k==='arrowright')){e.preventDefault();seek(time()+(k==='arrowleft'?-2000:2000));}
});
updatePlay();render();reveal(selected.row);
