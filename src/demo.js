import { makeLine } from './timing.js';

export const createDemo = ()=>({title:'Signal after dark',demo:true,lines:[
  ['Leave a light in the window',1100,4400],['I can see it from the street',4800,8000],['All the houses have gone quiet',8500,12300],['But the city keeps a beat',12800,16500],['Wait until the sky turns violet',17200,20900],['There’s a signal underneath',21300,24800],['Stay until the morning',25100,28600]
].map(([text,b,e],i)=>{
  const line={...makeLine(text,i===1||i===3||i===5?'word':'line'),b,e};
  if(line.mode==='word') line.words.forEach((w,j,a)=>{w.b=Math.round(b+(e-b)*j/a.length);w.e=Math.round(b+(e-b)*(j+1)/a.length);});
  return line;
})});
