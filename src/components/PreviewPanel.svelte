<script>
  import { clock, interval, lineText } from '../timing.js';
  let { lines, row, ms, playing } = $props();
  const num = n => String(n).padStart(2, '0');
  let active = $derived(lines.findLastIndex(line => { const {b, e} = interval(line); return b != null && b <= ms && (e == null || ms < e); }));
  let shown = $derived(active >= 0 ? active : playing ? lines.findIndex(line => (interval(line).b ?? -1) > ms) : row);
  let line = $derived(lines[shown]);
</script>

<section class="panel preview-panel" aria-labelledby="preview-heading">
  <header class="panel-header"><div><div class="eyebrow">02 / MONITOR</div><h2 id="preview-heading">Live preview</h2></div><span class="badge mono">{lines.some(line => line.mode === 'word') ? 'WORD / MIXED' : 'LINE SYNC'}</span></header>
  <div class="monitor">
    <span class="monitor-corner tl"></span><span class="monitor-corner br"></span>
    <div class="monitor-meta mono"><span><i></i> PLAYBACK</span><span>{clock(ms)}</span></div>
    <div class="preview-lines">
      {#if line}
        {#if lines[shown-1]}<div dir="auto" class="karaoke">{lineText(lines[shown-1])}</div>{/if}
        <div dir="auto" class={['karaoke current', { 'line-hot': active === shown && line.mode === 'line' }]}>
          {#each line.words as word}<span class={{ sung: active === shown && line.mode === 'word' && word.e != null && ms >= word.e, singing: active === shown && line.mode === 'word' && word.b != null && ms >= word.b && (word.e == null || ms < word.e) }}>{word.text}</span>{word.gap}{/each}
        </div>
        {#if lines[shown+1]}<div dir="auto" class="karaoke next">{lineText(lines[shown+1])}</div>{/if}
      {:else}
        <p class="karaoke">{lines.length ? 'No active lyric' : 'Your lyrics appear here'}</p>
      {/if}
    </div>
    <div class="monitor-index mono">{line ? 'LINE '+num(shown+1)+' / '+num(lines.length)+' · '+(active === shown ? 'ON CUE' : playing ? 'UP NEXT' : 'STANDBY') : playing ? 'NO ACTIVE CUE' : 'READY'}</div>
  </div>
  <footer class="panel-footer monitor-foot"><span>Spicy Lyrics TTML</span><span>PREVIEW OUTPUT</span></footer>
</section>
