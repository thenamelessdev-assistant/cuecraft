<script>
  import Icon from './Icon.svelte';
  import { clock, lineText, interval, complete } from '../timing.js';
  let { lines, row, onselect, onpaste, onreview } = $props();
  let list;
  let done = $derived(lines.filter(complete).length);
  let bounds = $derived(lines.map(interval));
  const num = n => String(n).padStart(2, '0');

  export function reveal(index, focus = false) {
    const el = list?.querySelector('[data-row="'+index+'"]');
    if (!el) return;
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop - 4;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight + 4;
    if (focus) el.focus({ preventScroll: true });
  }

  function navigate(event, index) {
    if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(lines.length - 1, index + (event.key === 'ArrowUp' ? -1 : 1)));
    onselect(next, { focus: true });
  }
</script>

<section class="panel lyric-panel" aria-labelledby="lyrics-heading">
  <header class="panel-header">
    <div><div class="eyebrow">01 / SCRIPT</div><h2 id="lyrics-heading">Lyrics</h2></div>
    <div class="script-actions">
      <button class="btn" onclick={onpaste}><Icon name="plus" />Paste lyrics</button>
      <button class="btn" disabled={!lines.length} onclick={onreview}>Paste review JSON</button>
    </div>
  </header>
  <div class="list-head mono" aria-hidden="true"><span>#</span><span>LYRIC</span><span>IN</span></div>
  <div class="line-list relative" bind:this={list} role="group" aria-label="Lyric lines">
    {#each lines as line, index}
      <button class={['line', { bg: line.bg }]} data-row={index} aria-pressed={row === index} onclick={() => onselect(index)} ondblclick={() => onselect(index, { seekTo: true })} onkeydown={event => navigate(event, index)}>
        <span class="line-no">{num(index + 1)}{#if line.reviewComments?.length}<span class="review-dot" aria-hidden="true"></span><span class="sr">, {line.reviewComments.length} review {line.reviewComments.length === 1 ? 'comment' : 'comments'}</span>{/if}</span>
        <span class="line-main"><strong dir="auto">{lineText(line)}</strong><small>{line.bg ? 'Background · ' : ''}{line.mode === 'word' ? 'Word' : 'Line'} sync · {complete(line) ? 'Timed' : bounds[index].b == null ? 'Untimed' : 'Incomplete'}</small></span>
        <span class="line-time">{clock(bounds[index].b)}</span>
      </button>
    {:else}
      <p class="empty">Paste your lyrics or open a TTML file to start.</p>
    {/each}
  </div>
  <footer class="panel-footer"><span>{done} / {lines.length} lines timed</span><progress max={lines.length || 1} value={done} aria-label="Lines timed"></progress></footer>
</section>
