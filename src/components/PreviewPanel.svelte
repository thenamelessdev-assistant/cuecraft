<script>
  import { clock, interval, lineText } from '../timing.js';
  let { lines, row, ms, playing } = $props();
  const num = n => String(n).padStart(2, '0');
  // Each lead line with its background vocals; the group is on cue while any of them is.
  let groups = $derived(lines.reduce((out, line, index) => {
    if (line.bg && out.length) out.at(-1).backgrounds.push(line);
    else out.push({ line, index, backgrounds: [] });
    return out;
  }, []));
  const on = line => { const {b, e} = interval(line); return b != null && b <= ms && (e == null || ms < e); };
  let active = $derived(groups.findLastIndex(group => [group.line, ...group.backgrounds].some(on)));
  let shown = $derived(active >= 0 ? active : playing ? groups.findIndex(group => (interval(group.line).b ?? -1) > ms) : groups.findLastIndex(group => group.index <= row));
  let group = $derived(groups[shown]);
</script>

{#snippet words(line)}{#each line.words as word}<span class={{ sung: line.mode === 'word' && word.e != null && ms >= word.e, singing: line.mode === 'word' && on(word) }}>{word.text}</span>{word.gap}{/each}{/snippet}

<section class="panel preview-panel" aria-labelledby="preview-heading">
  <header class="panel-header"><div><div class="eyebrow">02 / MONITOR</div><h2 id="preview-heading">Live preview</h2></div><span class="badge mono">{lines.some(line => line.mode === 'word') ? 'WORD / MIXED' : 'LINE SYNC'}</span></header>
  <div class="monitor">
    <span class="monitor-corner tl"></span><span class="monitor-corner br"></span>
    <div class="monitor-meta mono"><span><i></i> PLAYBACK</span><span>{clock(ms)}</span></div>
    <div class="preview-lines">
      {#if group}
        {#if groups[shown-1]}<div dir="auto" class="karaoke">{lineText(groups[shown-1].line)}</div>{/if}
        <div dir="auto" class={['karaoke current', { 'line-hot': on(group.line) && group.line.mode === 'line' }]}>{@render words(group.line)}</div>
        {#each group.backgrounds as background}<div dir="auto" class="karaoke current bg">{@render words(background)}</div>{/each}
        {#if groups[shown+1]}<div dir="auto" class="karaoke next">{lineText(groups[shown+1].line)}</div>{/if}
      {:else}
        <p class="karaoke">{lines.length ? 'No active lyric' : 'Your lyrics appear here'}</p>
      {/if}
    </div>
    <div class="monitor-index mono">{group ? 'LINE '+num(group.index+1)+' / '+num(lines.length)+' · '+(active === shown ? 'ON CUE' : playing ? 'UP NEXT' : 'STANDBY') : playing ? 'NO ACTIVE CUE' : 'READY'}</div>
  </div>
  <footer class="panel-footer monitor-foot"><span>Spicy Lyrics TTML</span><span>PREVIEW OUTPUT</span></footer>
</section>
