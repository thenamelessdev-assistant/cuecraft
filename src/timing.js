export const NS = { tt:'http://www.w3.org/ns/ttml', ttm:'http://www.w3.org/ns/ttml#metadata', itunes:'http://music.apple.com/lyric-ttml-internal' };
export const clock = ms => {
  if (ms == null) return '—';
  const t = Math.max(0, Math.round(ms));
  const pad = (n, size=2) => String(n).padStart(size,'0');
  return (t>=3600000 ? pad(Math.floor(t/3600000))+':' : '')+pad(Math.floor(t/60000)%60)+':'+pad(Math.floor(t/1000)%60)+'.'+pad(t%1000,3);
};
export function parseTime(source) {
  const s = String(source ?? '').trim();
  if (!s) return null;
  if (/^\d+(?:\.\d+)?(?:ms|s|m|h)?$/.test(s)) {
    const [,value,unit] = s.match(/^(\d+(?:\.\d+)?)(ms|s|m|h)?$/);
    const n = Math.round(Number(value)*({ms:1,s:1000,m:60000,h:3600000}[unit]??1000));
    return Number.isSafeInteger(n) ? n : null;
  }
  const parts = s.split(':');
  if (parts.length<2 || parts.length>3 || !parts.slice(0,-1).every(p=>/^\d+$/.test(p)) || !/^\d{1,2}(?:\.\d+)?$/.test(parts.at(-1)) || +parts.at(-1)>=60 || (parts.length===3 && +parts[1]>=60)) return null;
  const n = Math.round(parts.reduce((acc,p)=>acc*60+Number(p),0)*1000);
  return Number.isSafeInteger(n) ? n : null;
}
export function tokenize(text) {
  const segmenter = typeof Intl.Segmenter === 'function' && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u.test(text) ? new Intl.Segmenter(undefined,{granularity:'word'}) : null;
  const chunks = segmenter ? Array.from(segmenter.segment(text.trim()), p=>p.segment) : text.trim().match(/\s+|\S+/gu) ?? [];
  const parts=[];
  for (const s of chunks) {
    if (/^\s+$/u.test(s) && parts.length) parts.at(-1).gap+=s;
    else if (segmenter && /^\p{P}+$/u.test(s) && parts.length && !parts.at(-1).gap) parts.at(-1).text+=s;
    else parts.push({text:s,gap:'',b:null,e:null});
  }
  return parts;
}
export const lineText = line => line.words.map(w=>w.text+w.gap).join('');
export const makeLine = (text,mode='line') => ({mode,b:null,e:null,voice:'v1',words:tokenize(text)});
export const fromText = (text, mode) => text.split(/\r?\n/u).filter(s=>s.trim()).map(s=>makeLine(s,mode));
export const interval = l => l.mode==='word' ? {
  b:l.words[0]?.b ?? null,e:l.words.at(-1)?.e ?? null
} : l;
export const valid = ({b,e}) => Number.isSafeInteger(b) && Number.isSafeInteger(e) && b>=0 && e>b;
export const complete = l => l.mode==='word' ? l.words.every((w,i)=>valid(w) && (!i || w.b>=l.words[i-1].e)) : valid(l);
// A background vocal (line.bg) sits under the closest lead line above it.
export function backgroundProblem(lines, i) {
  if (!lines[i].bg) return null;
  const lead = lines.slice(0, i).findLast(l=>!l.bg);
  if (!lead) return 'A background vocal needs a lead line above it.';
  if (lines[i].mode!=='word' || lead.mode!=='word') return 'Set the background vocal and its lead line to Word: Spicy Lyrics can drop background vocals from line sync.';
  return null;
}
export function issues(lines) {
  if (!lines.length) return [{line:null,message:'Add lyrics before exporting.'}];
  const out=[];
  let previous=null;
  lines.forEach((l,i)=>{
    if (!complete(l)) out.push({line:i,message:'Finish the cue timings. Each end must follow its start; words cannot overlap.'});
    const background=backgroundProblem(lines,i);
    if (background) out.push({line:i,message:background});
    const {b}=interval(l);
    if (b!=null && !l.bg) {
      if (previous!=null && b<previous) out.push({line:i,message:'Move this line after the previous line’s start.'});
      previous=b;
    }
  });
  return out;
}
export function escapeXml(s) {
  return String(s).replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'\uFFFD').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
}
export function exportTTML(lines, songwriters = []) {
  const problems = issues(lines);
  if (problems.length) throw Error(problems[0].message);
  const word=lines.some(l=>l.mode==='word');
  const end=Math.max(...lines.map(l=>interval(l).e));
  const agent = id => '<ttm:agent type="person" xml:id="'+id+'"/>';
  const names = songwriters.map(name=>name.trim()).filter(Boolean);
  const credits = names.length ? '<iTunesMetadata xmlns="'+NS.itunes+'"><songwriters>'+names.map(name=>'<songwriter>'+escapeXml(name)+'</songwriter>').join('')+'</songwriters></iTunesMetadata>' : '';
  const times = ({b,e}) => 'begin="'+clock(b)+'" end="'+clock(e)+'"';
  const span = w => '<span '+times(w)+'>'+escapeXml(w.text)+'</span>';
  const words = list => list.map(w=>span(w)+escapeXml(w.gap)).join('');
  // Same shape as the official editor: a timed x-bg span with the parentheses on its outer words.
  const background = l => '<span ttm:role="x-bg" '+times(interval(l))+'>'+words(l.words.map((w,i)=>{
    let text=w.text;
    if (!i) text='('+text.replace(/^[(（]/u,'');
    if (i===l.words.length-1) text=text.replace(/[)）]$/u,'')+')';
    return {...w,text};
  }))+'</span>';
  const groups=[];
  for (const l of lines) l.bg ? groups.at(-1).backgrounds.push(l) : groups.push({lead:l,backgrounds:[]});
  const paragraphs = groups.map(({lead:l,backgrounds},i)=>{
    const bounds=interval(l);
    const content=(l.mode==='word' ? words(l.words) : word ? span({...bounds,text:lineText(l)}) : escapeXml(lineText(l)))+backgrounds.map(background).join('');
    return '      <p '+times(bounds)+' ttm:agent="'+(l.voice==='v2'?'v2':'v1')+'" itunes:key="L'+(i+1)+'">'+content+'</p>';
  });
  return ['<?xml version="1.0" encoding="UTF-8"?>','<tt xmlns="'+NS.tt+'" xmlns:ttm="'+NS.ttm+'" xmlns:itunes="'+NS.itunes+'" itunes:timing="'+(word?'Word':'Line')+'">',
    '  <head><metadata>'+agent('v1')+(lines.some(l=>l.voice==='v2')?agent('v2'):'')+credits+'</metadata></head>',
    '  <body dur="'+clock(end)+'">','    <div '+times({b:interval(lines[0]).b,e:end})+'>',...paragraphs,'    </div>','  </body>','</tt>',''].join('\n');
}
export function importTTML(xml) {
  if (/<!DOCTYPE/i.test(xml)) throw Error('TTML with a document type is not supported.');
  const root = new DOMParser().parseFromString(xml,'application/xml').documentElement;
  if (root.localName!=='tt' || (root.namespaceURI && root.namespaceURI!==NS.tt)) throw Error('This file is not valid TTML.');
  const all = [...root.getElementsByTagName('*')];
  const ps=all.filter(p=>p.localName==='p');
  if (!ps.length) throw Error('No lyric lines were found.');
  const songwriterGroups = all.filter(el=>el.localName==='songwriters');
  const inHead = el => el.parentElement?.localName==='iTunesMetadata'
    && el.parentElement.parentElement?.localName==='metadata'
    && el.parentElement.parentElement.parentElement?.localName==='head'
    && el.parentElement.parentElement.parentElement.parentElement===root;
  const isBackground = el => el.getAttributeNS(NS.ttm,'role')==='x-bg' && el.localName==='span' && el.parentElement.localName==='p' && el.children.length;
  if (all.some(el=>(el.hasAttributeNS(NS.ttm,'role') && !isBackground(el)) || ['translations','transliterations','meta'].includes(el.localName) || el.hasAttribute('timeContainer'))
    || songwriterGroups.some(el=>!inHead(el) || [...el.children].some(child=>child.localName!=='songwriter' || child.children.length))
    || all.some(el=>el.localName==='songwriter' && !songwriterGroups.includes(el.parentElement))) throw Error('This TTML uses extensions Cuecraft cannot preserve (such as translations, untimed backing vocals or unsupported metadata). The file was not changed.');
  const songwriters = songwriterGroups.flatMap(el=>[...el.children].map(child=>child.textContent.trim()).filter(Boolean));
  const profile=root.getAttributeNS(NS.itunes,'timing')?.toLowerCase();
  const time=(p,attr)=>{
    if (!p.hasAttribute(attr)) return null;
    const v=parseTime(p.getAttribute(attr));
    if (v==null) throw Error('Unsupported timestamp: '+p.getAttribute(attr));
    return v;
  };
  const timedWords = nodes => {
    const words=[];
    for (const node of nodes) {
      if (node.nodeType===1) {
        const txt=node.textContent;
        if (node.localName!=='span' || node.children.length || !txt.trim()) throw Error('Only plain lyric text and flat timed word spans are supported.');
        if (words.length && /^\s/u.test(txt)) words.at(-1).gap+=txt.match(/^\s+/u)[0];
        words.push({text:txt.trim(),gap:txt.match(/\s+$/u)?.[0]??'',b:time(node,'begin'),e:time(node,'end')});
      } else if (node.nodeType===3 || node.nodeType===4) {
        if (node.nodeValue.trim()) throw Error('Mixed untimed text and timed words are not supported.');
        if (words.length) words.at(-1).gap+=node.nodeValue.replace(/[\r\n]+\s*/gu,' ');
      }
    }
    if (words.length) words.at(-1).gap='';
    return words;
  };
  const lines = ps.flatMap(p=>{
    const b=time(p,'begin'), e=time(p,'end');
    const voice=p.getAttributeNS(NS.ttm,'agent') ?? 'v1';
    if (voice!=='v1' && voice!=='v2') throw Error('Only v1 and v2 vocal agents are supported.');
    const nodes=[...p.childNodes], backgrounds=nodes.filter(n=>n.nodeType===1 && isBackground(n));
    const rest=nodes.filter(n=>!backgrounds.includes(n));
    const text=rest.map(n=>n.textContent).join('');
    if (!text.trim()) throw Error('This TTML contains an empty lyric line.');
    let lead;
    if (!rest.some(n=>n.nodeType===1)) lead={...makeLine(text.trim()),b,e,voice};
    else {
      const words=timedWords(rest);
      lead = profile==='line' || (words.length===1 && /\s/u.test(words[0].text) && words[0].b===b && words[0].e===e)
        ? {...makeLine(words.map(w=>w.text+w.gap).join('')),b:b??words[0].b,e:e??words.at(-1).e,voice}
        : {mode:'word',b,e,voice,words};
    }
    if (!backgrounds.length) return [lead];
    return [lead, ...backgrounds.map(bg=>{
      const words=timedWords(bg.childNodes);
      words[0].text=words[0].text.replace(/^[(（]/u,'');
      words.at(-1).text=words.at(-1).text.replace(/[)）]$/u,'');
      return {mode:'word',bg:true,b:time(bg,'begin'),e:time(bg,'end'),voice,words:words.filter(w=>w.text)};
    })];
  });
  return { lines, songwriters };
}
export const getCue=(lines,{row,word})=>lines[row]?.mode==='word' ? lines[row].words[word] : lines[row];
export function nextCue(lines,{row,word}) {
  if (lines[row]?.mode==='word' && word+1<lines[row].words.length) return {row,word:word+1};
  // Leads and backgrounds overlap, so capture never closes one with the other.
  // A background line ends the run: the next one may be far away, so end it with E.
  if (lines[row]?.bg) return null;
  const next=lines.findIndex((l,i)=>i>row && !l.bg);
  return next<0 ? null : {row:next,word:0};
}
export function stamp(lines, pos, pending, ms) {
  const cue=getCue(lines,pos), last=pending && getCue(lines,pending);
  if (!cue) return false;
  const close = last && last!==cue && !lines[pos.row]?.bg && !lines[pending.row]?.bg;
  if (close && ms<=last.b) return false;
  if (close) last.e=ms;
  cue.b=ms;
  cue.e=null;
  return true;
}
