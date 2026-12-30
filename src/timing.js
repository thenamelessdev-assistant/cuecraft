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
export function issues(lines) {
  if (!lines.length) return [{line:null,message:'Add lyrics before exporting.'}];
  const out=[];
  let previous=null;
  lines.forEach((l,i)=>{
    if (!complete(l)) out.push({line:i,message:'Finish the cue timings. Each end must follow its start; words cannot overlap.'});
    const {b}=interval(l);
    if (b!=null) {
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
  const paragraphs = lines.map((l,i)=>{
    const bounds=interval(l);
    const content=l.mode==='word' ? l.words.map(w=>span(w)+escapeXml(w.gap)).join('') : word ? span({...bounds,text:lineText(l)}) : escapeXml(lineText(l));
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
  if (all.some(el=>el.hasAttributeNS(NS.ttm,'role') || ['translations','transliterations','meta'].includes(el.localName) || el.hasAttribute('timeContainer'))
    || songwriterGroups.some(el=>!inHead(el) || [...el.children].some(child=>child.localName!=='songwriter' || child.children.length))
    || all.some(el=>el.localName==='songwriter' && !songwriterGroups.includes(el.parentElement))) throw Error('This TTML uses extensions Cuecraft cannot preserve (such as backing vocals, translations or unsupported metadata). The file was not changed.');
  const songwriters = songwriterGroups.flatMap(el=>[...el.children].map(child=>child.textContent.trim()).filter(Boolean));
  const profile=root.getAttributeNS(NS.itunes,'timing')?.toLowerCase();
  const time=(p,attr)=>{
    if (!p.hasAttribute(attr)) return null;
    const v=parseTime(p.getAttribute(attr));
    if (v==null) throw Error('Unsupported timestamp: '+p.getAttribute(attr));
    return v;
  };
  const lines = ps.map(p=>{
    const b=time(p,'begin'), e=time(p,'end');
    const voice=p.getAttributeNS(NS.ttm,'agent') ?? 'v1';
    if (voice!=='v1' && voice!=='v2') throw Error('Only v1 and v2 vocal agents are supported.');
    if (!p.textContent.trim()) throw Error('This TTML contains an empty lyric line.');
    const children=[...p.children];
    if (children.some(el=>el.localName!=='span' || el.children.length || !el.textContent.trim())) throw Error('Only plain lyric text and flat timed word spans are supported.');
    if (!children.length) return {...makeLine(p.textContent),b,e,voice};
    const words=[];
    for (const node of p.childNodes) {
      if (node.nodeType===1) {
        const txt=node.textContent;
        if (words.length && /^\s/u.test(txt)) words.at(-1).gap+=txt.match(/^\s+/u)[0];
        words.push({text:txt.trim(),gap:txt.match(/\s+$/u)?.[0]??'',b:time(node,'begin'),e:time(node,'end')});
      } else if (node.nodeType===3 || node.nodeType===4) {
        if (node.nodeValue.trim()) throw Error('Mixed untimed text and timed words are not supported.');
        if (words.length) words.at(-1).gap+=node.nodeValue.replace(/[\r\n]+\s*/gu,' ');
      }
    }
    if (words.length) words.at(-1).gap='';
    if (profile==='line' || (words.length===1 && /\s/u.test(words[0].text) && words[0].b===b && words[0].e===e)) return {...makeLine(words.map(w=>w.text+w.gap).join('')),b:b??words[0].b,e:e??words.at(-1).e,voice};
    return {mode:'word',b,e,voice,words};
  });
  return { lines, songwriters };
}
export const getCue=(lines,{row,word})=>lines[row]?.mode==='word' ? lines[row].words[word] : lines[row];
export function nextCue(lines,{row,word}) {
  if (lines[row]?.mode==='word' && word+1<lines[row].words.length) return {row,word:word+1};
  return row+1<lines.length ? {row:row+1,word:0} : null;
}
export function stamp(lines, pos, pending, ms) {
  const cue=getCue(lines,pos), last=pending && getCue(lines,pending);
  if (!cue) return false;
  if (last && last!==cue && ms<=last.b) return false;
  if (last && last!==cue) last.e=ms;
  cue.b=ms;
  cue.e=null;
  return true;
}
