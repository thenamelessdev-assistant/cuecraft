<script>
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import { getModel, modelIsCached, removeModel } from '../stems/model.js';
  import { separateFile } from '../stems/job.js';
  let { audioFile, onsource } = $props();
  let dialog;
  let ready = $state(false), stored = $state(false), busy = $state(''), fraction = $state(null);
  let activity = $state(''), error = $state(''), sources = $state(null), selected = $state('original');
  let bytes, controller;

  onMount(() => {
    modelIsCached().then(hit => { if (hit) { ready = true; stored = true; } }).catch(() => {});
  });

  function cancel() { controller?.abort(); }
  $effect(() => {
    // Reset only when the original track changes, not when the playback source switches.
    if (!audioFile) return;
    return () => {
      if (busy === 'separate') cancel();
      clearStems();
    };
  });
  $effect(() => () => cancel());

  function clearStems() {
    if (sources) for (const stem of Object.values(sources)) URL.revokeObjectURL(stem.url);
    sources = null;
    selected = 'original';
  }

  function start(phase, message, initial = null) {
    controller = new AbortController();
    busy = phase;
    fraction = initial;
    activity = message;
    error = '';
    return controller.signal;
  }
  function end() { busy = ''; fraction = null; controller = undefined; }
  function failed(err, signal, message) {
    activity = signal.aborted ? 'Canceled.' : '';
    if (!signal.aborted) error = message(err);
  }

  async function download() {
    const signal = start('download', 'Downloading model…', 0);
    try {
      const model = await getModel({ download: true, signal, onprogress: value => { fraction = value; } });
      signal.throwIfAborted();
      bytes = model.bytes;
      ready = true;
      stored = model.stored;
      activity = stored ? 'Model downloaded and saved in this browser.' : 'Model downloaded for this tab. Browser storage is unavailable.';
    } catch (err) { failed(err, signal, e => e.message === 'Failed to fetch' ? 'Model download failed. Check your connection and retry.' : e.message); }
    finally { end(); }
  }
  async function remove() {
    try {
      await removeModel();
      bytes = undefined;
      ready = false;
      stored = false;
      activity = 'Model removed.';
      error = '';
    } catch { error = 'Could not remove the downloaded model.'; }
  }

  async function run() {
    const file = audioFile;
    const signal = start('separate', 'Reading local audio…');
    try {
      if (!bytes) {
        try { bytes = (await getModel({ signal })).bytes; }
        catch (err) { if (!signal.aborted) { ready = false; stored = false; } throw err; }
      }
      const stems = await separateFile(file, bytes, {
        signal,
        onstage: message => { activity = message; },
        onprogress: ({ chunk, totalChunks }) => {
          activity = 'Separating audio · part ' + chunk + ' of ' + totalChunks;
          fraction = (chunk - 1) / totalChunks; // Progress is reported at the start of each chunk.
        },
      });
      signal.throwIfAborted();
      if (file !== audioFile) return;
      const base = file.name.replace(/\.[^.]+$/, '');
      sources = Object.fromEntries(Object.entries(stems).map(([kind, buffer]) => {
        const wav = new File([buffer], base + '-' + kind + '.wav', { type: 'audio/wav' });
        return [kind, { file: wav, url: URL.createObjectURL(wav) }];
      }));
      activity = 'Vocals and instrumental ready.';
    } catch (err) {
      failed(err, signal, e => /out of memory|memory access|allocation failed|bad_alloc/i.test(e.message)
        ? 'This device ran out of memory. Try a shorter file or use a desktop browser.' : e.message);
    } finally { end(); }
  }
  function switchSource(kind) {
    if (kind === selected) return;
    const file = kind === 'original' ? audioFile : sources?.[kind]?.file;
    if (file) { onsource(file); selected = kind; }
  }
</script>

<button type="button" class="btn stem-trigger" onclick={() => dialog.showModal()}>
  <Icon name="wave" /> Audio stems{busy ? ' · working' : sources ? ' · ready' : ''}
</button>
{#if sources}
  <label class="sr" for="stem-source">Playback source</label>
  <select id="stem-source" value={selected} onchange={event => switchSource(event.currentTarget.value)}>
    <option value="original">Original</option><option value="vocals">Vocals</option><option value="instrumental">Instrumental</option>
  </select>
{/if}

<dialog bind:this={dialog} class="stem-dialog" aria-labelledby="stems-title">
  <header>
    <div><div class="eyebrow">AUDIO / LOCAL PROCESSING</div><h2 id="stems-title">Audio stems</h2></div>
    <button type="button" class="iconbtn" aria-label="Close audio stems" onclick={() => dialog.close()}><Icon name="close" /></button>
  </header>
  <p>Separate a local track into vocals and instrumental. Switch stems at the same playhead position without changing any lyric timings.</p>
  <div class="stem-model">
    <div><strong>SCNet model</strong><small>{stored ? 'Saved in this browser' : ready ? 'Available in this tab' : '12.9 MB · one-time model download'}</small></div>
    {#if ready}<button type="button" class="btn" disabled={!!busy} onclick={remove}>Remove model</button>
    {:else}<button type="button" class="btn" disabled={!!busy} onclick={download}><Icon name="download" />Download model</button>{/if}
  </div>
  {#if busy || activity}<div class="stem-status" role="status">{activity}</div>{/if}
  {#if busy}<progress class="stem-progress" value={fraction ?? undefined} max="1" aria-label={busy === 'download' ? 'Model download progress' : 'Audio separation progress'}></progress>{/if}
  {#if error}<p class="dialog-error" role="alert">{error}</p>{/if}
  {#if !audioFile}<p>Load an audio file before separating it.</p>{/if}
  {#if sources}
    <div class="stem-downloads" aria-label="Download stem files">
      <a class="btn" href={sources.vocals.url} download={sources.vocals.file.name}><Icon name="download" />Vocals WAV</a>
      <a class="btn" href={sources.instrumental.url} download={sources.instrumental.file.name}><Icon name="download" />Instrumental WAV</a>
    </div>
  {/if}
  <p class="stem-caption">Audio never leaves this device. Separation can take several minutes; keep this tab open. Use a desktop browser for best results.</p>
  <footer>
    {#if busy}<button type="button" class="btn" onclick={cancel}>{busy === 'download' ? 'Cancel download' : 'Cancel separation'}</button>{/if}
    <button type="button" class="btn" onclick={() => dialog.close()}>Close</button>
    {#if !sources}<button type="button" class="btn lime" disabled={!ready || !audioFile || !!busy} onclick={run}>Separate audio</button>{/if}
  </footer>
</dialog>

<style>
  .stem-dialog > p, .stem-status, .stem-model small { color: var(--muted); font-size: .82rem; }
  .stem-model { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-block: 12px; padding: 10px; background: var(--well); border: 1px solid var(--stroke); border-radius: 8px; flex-wrap: wrap; }
  .stem-model small { display: block; }
  .stem-progress { display: block; height: 7px; width: 100%; margin-block: 6px 10px; }
  .stem-caption { margin-top: 10px; }
  .stem-downloads { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
  dialog .dialog-error { color: var(--error); }
</style>
