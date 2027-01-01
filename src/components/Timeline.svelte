<script>
  import Icon from './Icon.svelte';
  import { clock, interval, lineText } from '../timing.js';
  let { lines, row, word, ms, duration, source, peaks, playing, rate, onseek, onplay, onrate, stemTools } = $props();
  let canvas = $state();
  let bounds = $derived(lines.map(interval));
  let selected = $derived(lines[row]);
  let ticks = $derived(Array.from({ length: 7 }, (_, i) => clock(i * duration / 6).split('.')[0]));
  const clipWidth = (b, e, length, min) => Math.max(min, Math.min(length-b, (e ?? b)-b) / length * 100);

  function draw(el, samples) {
    const width = el.clientWidth, height = el.clientHeight, scale = Math.min(devicePixelRatio, 2);
    const ctx = el.getContext('2d');
    if (!ctx || !width) return;
    el.width = width * scale;
    el.height = height * scale;
    ctx.scale(scale, scale);
    if (!samples) {
      ctx.fillStyle = '#425044';
      ctx.fillRect(0, height / 2, width, 1);
      return;
    }
    ctx.fillStyle = '#8aa75a';
    for (let x = 0; x < width; x += 3) {
      const peak = samples[Math.min(samples.length - 1, Math.floor((x + 1) / width * samples.length))];
      const h = Math.max(1, Math.sqrt(peak) * height * .9);
      ctx.fillRect(x, (height - h) / 2, 1.4, h);
    }
  }

  $effect(() => {
    const el = canvas, samples = peaks;
    if (!el) return;
    const redraw = () => draw(el, samples);
    const observer = new ResizeObserver(redraw);
    observer.observe(el);
    redraw();
    return () => observer.disconnect();
  });
</script>

<section class="panel transport" aria-labelledby="transport-heading">
  <div class="transport-header">
    <div class="transport-title"><span class="transport-icon"><Icon name="wave" /></span><div><h2 id="transport-heading">Timeline</h2><div id="source-name">{source}</div></div></div>
    <div class="play-controls">
      <button class="iconbtn" aria-label="Back 2 seconds" title="Back 2 seconds" onclick={() => onseek(ms-2000)}><Icon name="back" /></button>
      <button class="iconbtn play" aria-label={playing ? 'Pause' : 'Play'} title="Play / pause (Space)" onclick={onplay}><Icon name={playing ? 'pause' : 'play'} /></button>
      <button class="iconbtn" aria-label="Forward 2 seconds" title="Forward 2 seconds" onclick={() => onseek(ms+2000)}><Icon name="forward" /></button>
      <label class="sr" for="rate">Playback speed</label><select id="rate" title="Playback speed" value={rate} onchange={event => onrate(Number(event.currentTarget.value))}><option value={0.5}>0.5×</option><option value={0.75}>0.75×</option><option value={1}>1×</option><option value={1.25}>1.25×</option><option value={1.5}>1.5×</option></select>
    </div>
    <div class="time mono"><strong id="now">{clock(ms)}</strong><span> / </span><span>{clock(duration)}</span></div>
  </div>
  <div class="timeline">
    <div class="ruler mono" aria-hidden="true">{#each ticks as label}<span>{label}</span>{/each}</div>
    <div class="timeline-track">
      <canvas bind:this={canvas} aria-hidden="true"></canvas>
      <div aria-hidden="true">
        {#each lines as line, index}
          {#if bounds[index].b != null && bounds[index].b < duration}<span class={['clip', { active: index === row, bg: line.bg }]} style:left={bounds[index].b/duration*100+'%'} style:width={clipWidth(bounds[index].b,bounds[index].e,duration,.18)+'%'}>{String(index+1).padStart(2,'0')} {lineText(line)}</span>{/if}
        {/each}
        {#if selected?.mode === 'word'}
          {#each selected.words as cue, i}
            {#if cue.b != null && cue.b < duration}<span class={['word-clip', { active: i === word }]} style:left={cue.b/duration*100+'%'} style:width={clipWidth(cue.b,cue.e,duration,.14)+'%'}></span>{/if}
          {/each}
        {/if}
      </div>
      <div id="playhead" style:left={'clamp(0px,'+ms/duration*100+'%,calc(100% - 2px))'} aria-hidden="true"></div>
      <label for="seek" class="sr">Timeline position</label><input id="seek" type="range" min="0" max={duration} step="1" value={ms} aria-valuetext={clock(ms)} oninput={event => onseek(Number(event.currentTarget.value))} />
    </div>
  </div>
  <div class="transport-footer"><span><kbd>Space</kbd> Play / pause</span><span><kbd>M</kbd> Mark start</span><span><kbd>E</kbd> Mark end</span><div class="private stem-tools">{@render stemTools?.()}</div></div>
</section>
