<script>
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  let { modal, onclose, onsubmit, ondeleteline, onjump } = $props();
  let dialog;
  let text = $state('');
  let mode = $state('line');
  let apply = $state('replace');
  let voice = $state('v1');
  let error = $state('');
  const paste = { title:'Paste lyrics', kicker:'01 / SCRIPT', action:'Add lyrics' };
  const review = { title:'Paste review JSON', kicker:'01 / SCRIPT', action:'Import review' };
  const edit = { title:'Edit line', kicker:'01 / SCRIPT', action:'Save line' };
  const load = { title:'Open TTML', kicker:'PROJECT', action:'Open TTML' };
  const reset = { title:'Start a new project?', kicker:'PROJECT', action:'Clear project' };
  const songwriters = { title:'Songwriter credits', kicker:'PROJECT', action:'Save credits' };
  const lint = { title:'Project lint', kicker:'QUALITY CHECK' };
  const problems = { title:'Finish timing before export', kicker:'EXPORT CHECK' };
  const help = { title:'Find your rhythm', kicker:'GUIDE' };
  let labels = $derived(({ paste, review, edit, load, reset, songwriters, lint, problems, help })[modal.type]);

  onMount(() => {
    text = modal.text ?? '';
    voice = modal.voice ?? 'v1';
    apply = modal.append ? 'append' : 'replace';
    dialog.showModal();
    dialog.querySelector('[data-initial]')?.focus();
  });

  function submit(event) {
    event.preventDefault();
    error = onsubmit({ text, mode, apply, voice }) ?? '';
  }
</script>

<dialog bind:this={dialog} aria-labelledby="dialog-title" onclose={onclose}>
  <form onsubmit={submit}>
    <header><div><div class="eyebrow">{labels.kicker}</div><h2 id="dialog-title">{labels.title}{modal.type === 'edit' ? ' ' + modal.lineNumber : ''}</h2></div><button type="button" class="iconbtn" aria-label="Close dialog" onclick={() => dialog.close()}><Icon name="close" /></button></header>
    <div id="dialog-body">
      {#if modal.type === 'paste'}
        <p>Put one lyric line on each row. Appending preserves your existing timings.</p>
        <label class="field"><span class="field-label">Lyric text</span><textarea bind:value={text} placeholder="One lyric line per row" data-initial></textarea></label>
        <label class="field"><span class="field-label">Initial timing mode</span><select bind:value={mode}><option value="line">Line by line</option><option value="word">Word by word</option></select></label>
        <label class="field"><span class="field-label">Apply to</span><select bind:value={apply}>{#if modal.append}<option value="append">Append to this project</option>{/if}<option value="replace">Replace all lyrics</option></select></label>
      {:else if modal.type === 'review'}
        <p>Paste the JSON your reviewer gave you. Use the same TTML version they reviewed, then select a marked line to read its comments in the Inspector.</p>
        {#if modal.hasComments}<p>This replaces your current review comments. Import an empty comments list to clear them.</p>{/if}
        <label class="field"><span class="field-label">Review JSON</span><textarea bind:value={text} placeholder={'{"version":1,"comments":[]}'} spellcheck="false" data-initial></textarea></label>
      {:else if modal.type === 'edit'}
        <label class="field"><span class="field-label">Lyric text</span><input bind:value={text} data-initial /></label>
        <label class="field"><span class="field-label">Vocal agent</span><select bind:value={voice}><option value="v1">Voice 1</option><option value="v2">Voice 2</option></select></label>
        <p>Changing the number of words resets their timings. Line timings are kept.</p>
        <button type="button" class="btn danger" onclick={ondeleteline}>Delete this line</button>
      {:else if modal.type === 'reset'}
        <p>This clears the title, lyrics, timings and songwriter credits. Loaded audio stays. You can undo this until you reload the page, so export first if you want to keep a copy.</p>
      {:else if modal.type === 'songwriters'}
        <p>Enter one credited songwriter per line, in the order they should appear. Credits are included in the exported TTML.</p>
        <label class="field"><span class="field-label">Songwriter names</span><textarea bind:value={text} placeholder="One songwriter per line" data-initial></textarea></label>
      {:else if modal.type === 'load'}
        <p>Replace the current lyrics and songwriter credits with those from <strong>{modal.filename}</strong> ({modal.lines.length} {modal.lines.length === 1 ? 'line' : 'lines'})? Your current audio stays loaded. You can undo this change.</p>
      {:else if modal.type === 'lint'}
        <p>Check your project before exporting. Errors block Cuecraft export; warnings and hints need your judgment. This is not the Discord bot and does not guarantee acceptance.</p>
        <div class="lint-summary" aria-label="Finding counts">
          {#each ['error', 'warning', 'hint'] as severity}
            <span class={'lint-count ' + severity}><strong>{modal.findings.filter(finding => finding.severity === severity).length}</strong> {severity}{modal.findings.filter(finding => finding.severity === severity).length === 1 ? '' : 's'}</span>
          {/each}
        </div>
        {#if modal.findings.length}
          <ol class="lint-findings">
            {#each modal.findings as finding}
              <li class={'lint-finding ' + finding.severity}>
                <div><strong>{finding.severity}</strong> <span class="lint-code">{finding.code}</span></div>
                <p>{finding.message}</p>
                {#if finding.line != null}<button type="button" class="lint-jump" onclick={() => onjump(finding.line, finding.word ?? 0)}>Go to line {finding.line + 1}{finding.word != null ? ', word ' + (finding.word + 1) : ''} →</button>{/if}
              </li>
            {/each}
          </ol>
        {:else}
          <p class="lint-clear">No issues found in the supported checks. Listen through and review your credits before publishing.</p>
        {/if}
      {:else if modal.type === 'problems'}
        <p>{modal.issues.length} {modal.issues.length === 1 ? 'item needs' : 'items need'} attention.</p>
        <ol class="export-issues">
          {#each modal.issues as issue}
            <li>{#if issue.line == null}{issue.message}{:else}<button type="button" onclick={() => onjump(issue.line)}>Line {String(issue.line + 1).padStart(2, '0')} — {issue.message}</button>{/if}</li>
          {/each}
        </ol>
      {:else}
        <p>Load a local audio file and paste lyrics. Select a line, choose Line or Word mode, then play and tap start on each cue. Mark end to leave space before the next cue or finish the track.</p>
        <dl class="shortcuts"><dt><kbd>Space</kbd></dt><dd>Play or pause</dd><dt><kbd>M</kbd> / <kbd>E</kbd></dt><dd>Mark start / end</dd><dt><kbd>←</kbd> / <kbd>→</kbd></dt><dd>Skip two seconds outside editing controls</dd><dt><kbd>Ctrl/⌘ Z</kbd></dt><dd>Undo · add Shift to redo</dd></dl>
        <p>Click a timeline position to seek. Double-click a lyric row to jump to its start, or enter exact times in the inspector. Cue data autosaves in this browser; audio must be reloaded after refresh.</p>
      {/if}
      {#if labels.action}<p class="dialog-error" role="alert">{error}</p>{/if}
    </div>
    <footer><button type="button" class="btn" onclick={() => dialog.close()}>{labels.action ? 'Cancel' : 'Close'}</button>{#if labels.action}<button type="submit" class="btn lime">{labels.action}</button>{/if}</footer>
  </form>
</dialog>
