<script>
  import Icon from './Icon.svelte';
  import { clock, lineText, valid, parseTime } from '../timing.js';
  let { line, cue, row, word, pending, canStart, canEnd, onmode, onbackground, onword, onedit, onduplicate, onjump, ontime, onnudge, onmark, onfinish, onerror } = $props();

  function commitTime(input, key) {
    const raw = input.value.trim();
    const value = parseTime(raw);
    if (raw && value == null) {
      input.setAttribute('aria-invalid', 'true');
      onerror('Use minutes:seconds.milliseconds, or seconds such as 2.45.', true);
      return;
    }
    input.removeAttribute('aria-invalid');
    ontime(key, value);
    input.value = value == null ? '' : clock(value);
  }
</script>

<section class="panel inspector" aria-labelledby="inspect-heading">
  <header class="panel-header"><div><div class="eyebrow">03 / TIMING</div><h2 id="inspect-heading">Inspector</h2></div><span class="badge mono">{line ? 'LINE ' + String(row + 1).padStart(2, '0') : '—'}</span></header>
  <div id="inspect">
    {#if line && cue}
      <div class="mode" role="group" aria-label="Timing mode for selected line">
        <button aria-pressed={line.mode === 'line'} onclick={() => onmode('line')}>Line</button>
        <button aria-pressed={line.mode === 'word'} onclick={() => onmode('word')}>Word</button>
      </div>
      <label class="bg-toggle"><input type="checkbox" checked={!!line.bg} disabled={row === 0 && !line.bg} onchange={onbackground} />Background vocal<small>Sits under the lead line above. Word sync only.</small></label>
      <div class="cue-text">
        <strong dir="auto">{lineText(line)}</strong>
        <button class="iconbtn" title="Jump to cue start" aria-label="Jump to cue start" onclick={onjump}><Icon name="target" /></button>
        <button class="iconbtn" title="Edit this line" aria-label="Edit this line" onclick={onedit}><Icon name="edit" /></button>
      </div>
      {#if line.reviewComments?.length}
        <section class="review-notes" aria-labelledby="review-heading">
          <h3 id="review-heading">Review comments</h3>
          <ul>
            {#each line.reviewComments as note}
              <li><strong>{note.kind}</strong><p dir="auto">{note.comment}</p></li>
            {/each}
          </ul>
        </section>
      {/if}
      {#if line.mode === 'word'}
        <div class="word-strip" role="group" aria-label="Words">
          {#each line.words as item, i}<button dir="auto" class="word" aria-pressed={i === word} title={valid(item) ? clock(item.b)+' – '+clock(item.e) : 'Timing incomplete'} onclick={() => onword(i)}>{item.text}</button>{/each}
        </div>
      {/if}
      {#key row + ':' + word + ':' + line.mode}
        <div class="timings">
          {#each [['b', 'Start'], ['e', 'End']] as [key, label]}
            <div>
              <label for={'time-'+key}>{label} time</label>
              <input id={'time-'+key} value={cue[key] == null ? '' : clock(cue[key])} placeholder="00:00.000" autocomplete="off" spellcheck="false" onchange={event => commitTime(event.currentTarget, key)} onkeydown={event => { if (event.key === 'Enter') { event.preventDefault(); commitTime(event.currentTarget, key); } }} />
              <div class="nudge">
                <button class="btn" aria-label={label+' 50 milliseconds earlier'} onclick={() => onnudge(key, -50)}>−50</button>
                <button class="btn" aria-label={label+' 50 milliseconds later'} onclick={() => onnudge(key, 50)}>+50</button>
                <button class="btn" aria-label={'Set '+label.toLowerCase()+' to playhead'} onclick={() => onnudge(key, null)}>Now</button>
              </div>
            </div>
          {/each}
        </div>
      {/key}
    {:else}
      <p class="empty">Select a lyric line to adjust its timing.</p>
    {/if}
  </div>
  <div class="capture">
    <button class="btn" disabled={!line} onclick={onduplicate}>Duplicate line below</button>
    <button class="btn lime" disabled={!canStart} onclick={onmark}><Icon name="target" /><span>{line?.mode === 'word' ? 'Mark word' : 'Mark start'}</span><kbd>M</kbd></button>
    <button class="btn" disabled={!canEnd} onclick={onfinish}><Icon name="flag" /><span>Mark end</span><kbd>E</kbd></button>
    <p>{pending ? 'End manually to leave a gap, or mark the next start to close this cue.' : 'The next start closes the previous cue. Mark the last end yourself.'}</p>
  </div>
</section>
