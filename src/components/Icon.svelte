<script>
  let { name } = $props();
  const paths={folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',audio:'<path d="M9 18V5l12-2v13"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="18" cy="16" rx="3" ry="2"/>',download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',undo:'<path d="M8 6 3 11l5 5m-5-5h12a5 5 0 0 1 0 10"/>',redo:'<path d="m16 6 5 5-5 5m5-5H9a5 5 0 0 0 0 10"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.9 2c-.9.6-1.4 1-1.4 2m0 3h.01"/>',plus:'<path d="M12 5v14M5 12h14"/>',target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',flag:'<path d="M5 21V4m0 1c6-4 8 4 14 0v10c-6 4-8-4-14 0"/>',wave:'<path d="M3 12h2m2 4V8m5 12V4m5 12V8m2 4h2"/>',back:'<path d="M3 5v14m17-14L9 12l11 7z"/>',forward:'<path d="M21 5v14M4 5l11 7-11 7z"/>',play:'<path d="m8 5 12 7-12 7z" fill="currentColor" stroke="none"/>',pause:'<path d="M9 5v14m6-14v14" stroke-width="3"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',edit:'<path d="m13.5 6.5 4 4M4 20l4.5-1L20 7.5 16.5 4 5 15.5z"/>'};
</script>

<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {@html paths[name] ?? ''}
</svg>
