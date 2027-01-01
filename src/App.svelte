<script>
  import { onMount, tick } from 'svelte';
  import Icon from './components/Icon.svelte';
  import ScriptPanel from './components/ScriptPanel.svelte';
  import PreviewPanel from './components/PreviewPanel.svelte';
  import Inspector from './components/Inspector.svelte';
  import Timeline from './components/Timeline.svelte';
  import EditorDialog from './components/EditorDialog.svelte';
  import StemControls from './components/StemControls.svelte';
  import { createDemo } from './demo.js';
  import { createTransport } from './transport.js';
  import { lintProject } from './lint.js';
  import { parseReview } from './review.js';
  import { clock, lineText, makeLine, fromText, interval, issues, exportTTML, importTTML, getCue, nextCue, stamp } from './timing.js';

  const storageKey = 'cuecraft.project.v1';
  function readProject() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved && Array.isArray(saved.lines) && typeof saved.title === 'string') return saved;
    } catch { /* Storage can be disabled. */ }
    return createDemo();
  }

  const initialProject = readProject();
  const initialPosition = initialProject.demo ? 6200 : 0;
  let project = $state(initialProject);
  let selected = $state({ row: initialProject.demo ? 1 : 0, word: 0 });
  let pending = $state(null), lastMark = $state(false);
  let undo = $state([]), redo = $state([]), saved = $state('Local draft');
  let media = $state({ ms: initialPosition, playing: false, audioDuration: null, audioName: '', peaks: null });
  let rate = $state(1);
  let audioFile = $state(null);
  let notice = $state(null), noticeTimer;
  let modal = $state(null), dialogOrigin;
  let audio, xmlInput, audioInput, scriptPanel, transport;

  let lines = $derived(project.lines);
  let line = $derived(lines[selected.row]);
  let cue = $derived(getCue(lines, selected));
  let endCue = $derived(pending ? getCue(lines, pending) : cue);
  let duration = $derived(media.audioDuration ?? lines.reduce((max, item) => {
    const {b, e} = interval(item);
    return Math.max(max, b ?? 0, e ?? 0);
  }, 30000));

  onMount(() => {
    transport = createTransport(audio, {
      initialPosition,
      duration: () => duration,
      update: patch => Object.assign(media, patch),
      report: say,
    });
    scriptPanel.reveal(selected.row);
    return () => {
      clearTimeout(noticeTimer);
      transport.dispose();
    };
  });

  function say(message, error = false) {
    clearTimeout(noticeTimer);
    notice = { message, error };
    noticeTimer = setTimeout(() => { notice = null; }, error ? 6500 : 2900);
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(project));
      saved = 'Saved on device';
    } catch { saved = 'Draft not saved'; }
  }

  const snapshot = () => ({ project: $state.snapshot(project), selected: $state.snapshot(selected), pending: $state.snapshot(pending), lastMark });
  function change(fn) {
    undo.push(snapshot());
    if (undo.length > 100) undo.shift();
    redo.length = 0;
    fn();
    save();
  }
  function history(from, to) {
    const state = from.pop();
    if (!state) return;
    to.push(snapshot());
    ({project, selected, pending, lastMark} = state);
    save();
  }
  function resetCapture() { pending = null; lastMark = false; }

  async function duplicateLine() {
    if (!line) return;
    const copy = $state.snapshot(line);
    delete copy.reviewComments;
    copy.b = copy.e = null;
    copy.words.forEach(word => { word.b = word.e = null; });
    change(() => {
      const row = selected.row + 1;
      lines.splice(row, 0, copy);
      selected = { row, word: 0 };
      resetCapture();
    });
    await tick();
    scriptPanel.reveal(selected.row);
    say('Line duplicated without timings. Undo is available.');
  }

  async function select(row, { word = 0, focus = false, seekTo = false } = {}) {
    selected = { row, word };
    resetCapture();
    const start = getCue(lines, selected)?.b;
    if (seekTo && start != null) transport.seek(start);
    await tick();
    if (focus) scriptPanel.reveal(row, true);
  }

  async function mark() {
    if (!cue || lastMark) return;
    const now = transport.now();
    if (pending && !line.bg && !lines[pending.row]?.bg && now <= getCue(lines, pending).b) { say('Move the playhead after the previous start.', true); return; }
    const pos = { ...selected };
    change(() => {
      stamp(lines, pos, pending, now);
      pending = pos;
      const next = nextCue(lines, pos);
      if (next) selected = next;
      else lastMark = true;
    });
    say('Start marked at ' + clock(now));
    await tick();
    scriptPanel.reveal(selected.row);
  }

  function finish() {
    const now = transport.now();
    if (endCue?.b == null) { say('Set a start before marking the end.', true); return; }
    if (now <= endCue.b) { say('The end must be after the start.', true); return; }
    change(() => { endCue.e = now; resetCapture(); });
    say('End marked at ' + clock(now));
  }

  function setTime(key, ms) {
    if (cue && cue[key] !== ms) change(() => { cue[key] = ms; resetCapture(); });
  }
  function setMode(mode) {
    if (!line || line.mode === mode) return;
    change(() => {
      const bounds = interval(line);
      if (mode === 'line') { line.b = bounds.b; line.e = bounds.e; }
      line.mode = mode;
      selected.word = 0;
      resetCapture();
    });
  }
  function toggleBackground() {
    change(() => { line.bg = !line.bg; resetCapture(); });
  }
  function setTitle(input) {
    const title = input.value.trim() || 'Untitled lyrics';
    if (title !== project.title) change(() => { project.title = title; });
    input.value = title;
  }

  function show(details) { dialogOrigin = document.activeElement; modal = details; }
  async function dismiss(restoreFocus = true) {
    modal = null;
    await tick();
    if (restoreFocus) dialogOrigin?.focus({ preventScroll: true });
  }
  async function replace(title, imported, songwriters = project.songwriters ?? []) {
    transport.pause();
    change(() => {
      project = { title, lines: imported, songwriters, demo: false };
      selected = { row: 0, word: 0 };
      resetCapture();
    });
    transport.seek(0);
    await tick();
    scriptPanel.reveal(0);
  }
  function deleteLine() {
    change(() => {
      lines.splice(selected.row, 1);
      selected = { row: Math.max(0, Math.min(selected.row, lines.length - 1)), word: 0 };
      resetCapture();
    });
    void dismiss(false);
    void select(selected.row, { focus: true });
    say('Line deleted. Undo is available.');
  }
  function submit({ text, mode, apply, voice }) {
    if (modal.type === 'review') {
      let byRow;
      try { byRow = parseReview(text, lines); }
      catch (error) { return error.message; }
      change(() => lines.forEach((line, row) => {
        if (byRow[row].length) line.reviewComments = byRow[row];
        else delete line.reviewComments;
      }));
      const count = byRow.reduce((sum, comments) => sum + comments.length, 0);
      say(count ? count + (count === 1 ? ' review comment imported' : ' review comments imported') : 'Review comments cleared');
    } else if (modal.type === 'load') {
      void replace(modal.title, $state.snapshot(modal.lines), $state.snapshot(modal.songwriters));
      say('TTML imported');
    } else if (modal.type === 'reset') {
      void replace('Untitled lyrics', [], []);
      say('Project reset. Undo is available.');
    } else if (modal.type === 'songwriters') {
      const songwriters = text.split(/\r?\n/).map(name => name.trim()).filter(Boolean);
      if (JSON.stringify(songwriters) !== JSON.stringify(project.songwriters ?? [])) {
        change(() => { project.songwriters = songwriters; });
        say(songwriters.length ? 'Songwriter credits saved' : 'Songwriter credits removed');
      }
    } else if (modal.type === 'paste') {
      const imported = fromText(text, mode);
      if (!imported.length) return 'Paste at least one lyric line.';
      if (apply === 'append') {
        change(() => {
          selected = { row: lines.length, word: 0 };
          lines.push(...imported);
          resetCapture();
        });
        void tick().then(() => scriptPanel.reveal(selected.row));
      } else void replace(project.demo ? 'Untitled lyrics' : project.title, imported);
      say(imported.length + (imported.length === 1 ? ' line added' : ' lines added'));
    } else if (modal.type === 'edit') {
      const txt = text.trim();
      if (!txt) return 'Enter lyric text or delete the line.';
      const words = makeLine(txt).words;
      change(() => {
        if (txt !== lineText(line)) {
          if (words.length === line.words.length) words.forEach((item, i) => { item.b = line.words[i].b; item.e = line.words[i].e; });
          line.words = words;
        }
        line.voice = voice;
        selected.word = 0;
        resetCapture();
      });
    }
    void dismiss();
  }

  function fileFrom(input) { const file = input.files[0]; input.value = ''; return file; }
  async function openTtml(input) {
    const file = fileFrom(input);
    if (!file) return;
    try { show({ type: 'load', title: file.name.replace(/\.[^.]+$/, ''), filename: file.name, ...importTTML(await file.text()) }); }
    catch (error) { say(error.message, true); }
  }
  function loadAudio(input) {
    const file = fileFrom(input);
    if (file) { audioFile = file; transport.load(file); }
  }
  function switchSource(file) {
    transport.load(file, { startMs: transport.now(), resume: media.playing, notify: false, sameTrack: true });
  }
  function download() {
    const problems = issues(lines);
    if (problems.length) { show({ type: 'problems', issues: problems }); return; }
    const url = URL.createObjectURL(new Blob([exportTTML(lines, project.songwriters)], { type: 'application/ttml+xml;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = (project.title.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '-') || 'lyrics') + '.ttml';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    say('TTML exported');
  }
  function keydown(event) {
    if (modal || event.isComposing || event.target.closest?.('dialog,input,textarea,select,[contenteditable]')) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && ['z', 'y'].includes(key)) {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) history(redo, undo);
      else history(undo, redo);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (key === 'm') { event.preventDefault(); void mark(); }
    if (key === 'e') { event.preventDefault(); finish(); }
    if (event.target.closest?.('button,a')) return;
    if (key === ' ') { event.preventDefault(); transport.toggle(); }
    if (key === 'arrowleft' || key === 'arrowright') { event.preventDefault(); transport.seek(transport.now() + (key === 'arrowleft' ? -2000 : 2000)); }
  }
</script>

<svelte:window onkeydown={keydown} />

<header class="topbar">
  <a class="brand" href="./"><img src={import.meta.env.BASE_URL + 'mark.svg'} alt="" width="36" height="36" /><span>Cuecraft<small>LYRIC TIMING STUDIO</small></span></a>
  <div class="top-actions">
    <button class="btn bare" onclick={() => xmlInput.click()}><Icon name="folder" />Open TTML</button>
    <button class="btn" onclick={() => audioInput.click()}><Icon name="audio" />Load audio</button>
    <button class="btn lime" onclick={download}><Icon name="download" />Export TTML</button>
  </div>
  <input id="xml-file" type="file" accept=".ttml,.xml,application/ttml+xml,text/xml" bind:this={xmlInput} onchange={event => openTtml(event.currentTarget)} hidden />
  <input id="audio-file" type="file" accept="audio/*,.flac,.m4a,.ogg,.opus,.wav,.mp3" bind:this={audioInput} onchange={event => loadAudio(event.currentTarget)} hidden />
  <audio bind:this={audio} preload="metadata"></audio>
</header>
<main class="workspace">
  <section class="project" aria-label="Project details">
    <div>
      <div class="eyebrow project-label"><i></i><span>{project.demo ? 'Demo project' : 'Local project'}</span></div>
      <label class="sr" for="title">Project title</label><input id="title" class="project-title" maxlength="100" value={project.title} autocomplete="off" spellcheck="false" onchange={event => setTitle(event.currentTarget)} />
      <p id="project-meta">{project.demo ? 'A silent example you can scrub, edit, or replace.' : lines.length + (lines.length === 1 ? ' lyric line · ' : ' lyric lines · ') + (media.audioDuration ? 'Audio loaded' : 'No audio loaded')}</p>
    </div>
    <div class="project-tools">
      <div class="save"><i></i><span>{saved}</span></div>
      <button class="btn" onclick={() => show({type:'reset'})}>New project</button>
      <button class="btn" onclick={() => show({type:'songwriters', text:(project.songwriters ?? []).join('\n')})}>Songwriters{project.songwriters?.length ? ' (' + project.songwriters.length + ')' : ''}</button>
      <button class="btn" onclick={() => show({type:'lint', findings:lintProject(lines, project.songwriters, media.audioDuration)})}>Lint</button>
      <button class="iconbtn" aria-label="Undo" title="Undo (Ctrl/⌘ Z)" disabled={!undo.length} onclick={() => history(undo, redo)}><Icon name="undo" /></button>
      <button class="iconbtn" aria-label="Redo" title="Redo (Ctrl/⌘ Shift Z)" disabled={!redo.length} onclick={() => history(redo, undo)}><Icon name="redo" /></button>
      <button class="iconbtn" aria-label="Help and shortcuts" title="Help and shortcuts" onclick={() => show({type:'help'})}><Icon name="help" /></button>
    </div>
  </section>
  <div class="studio">
    <ScriptPanel bind:this={scriptPanel} {lines} row={selected.row} onselect={select} onpaste={() => show({ type:'paste', append:!project.demo })}
      onreview={() => show({ type:'review', hasComments:lines.some(line => line.reviewComments?.length) })} />
    <PreviewPanel {lines} row={selected.row} ms={media.ms} playing={media.playing} />
    <Inspector {line} {cue} row={selected.row} word={selected.word} {pending} canStart={!!cue && !lastMark} canEnd={endCue?.b != null}
      onmode={setMode} onbackground={toggleBackground} onword={word => select(selected.row, {word})} onduplicate={duplicateLine}
      onedit={() => show({ type:'edit', lineNumber:String(selected.row + 1).padStart(2, '0'), text:lineText(line), voice:line.voice })}
      onjump={() => cue?.b == null ? say('This cue has no start time yet.') : transport.seek(cue.b)}
      ontime={setTime} onnudge={(key, delta) => setTime(key, delta == null ? transport.now() : Math.max(0, (cue[key] ?? transport.now()) + delta))}
      onmark={mark} onfinish={finish} onerror={say} />
  </div>
  <Timeline {lines} row={selected.row} word={selected.word} ms={media.ms} playing={media.playing} {duration} {rate} peaks={media.peaks}
    source={media.audioName || (project.demo ? 'Silent demo clock' : 'Silent timing clock')}
    onseek={ms => transport.seek(ms)} onplay={() => transport.toggle()} onrate={value => { rate = value; transport.setRate(value); }}>
    {#snippet stemTools()}<StemControls {audioFile} onsource={switchSource} />{/snippet}
  </Timeline>
  <footer class="site-footer"><span>CUECRAFT / OPEN SOURCE</span><a href="https://github.com/thenamelessdev-assistant/cuecraft">GitHub <span aria-hidden="true">↗</span></a></footer>
</main>
<div id="notice" role="status" aria-live="polite" class={{ error: notice?.error }}>{notice?.message ?? ''}</div>
{#if modal}<EditorDialog {modal} onclose={dismiss} onsubmit={submit} ondeleteline={deleteLine} onjump={(row, word = 0) => { void dismiss(false); void select(row, { word, focus:true, seekTo:true }); }} />{/if}
