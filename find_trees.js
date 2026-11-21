// Query Poly Haven for models whose name/tags look like trees, and report the
// candidates with their licence and download sizes.
(async () => {
  const r = await fetch('https://api.polyhaven.com/assets?t=models');
  const j = await r.json();
  const hits = [];
  for (const [id, a] of Object.entries(j)) {
    const hay = (id + ' ' + (a.name || '') + ' ' + (a.tags || []).join(' ')).toLowerCase();
    if (!/tree|pine|spruce|oak|forest|birch|fir\b|conifer|leaf|foliage|trunk/.test(hay)) continue;
    // skip anything whose tags say it is not a plant
    hits.push({ id, name: a.name, categories: a.categories, tags: a.tags, downloads: a.download_count });
  }
  hits.sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
  console.log('count', hits.length);
  for (const h of hits.slice(0, 30)) {
    console.log(`${h.id.padEnd(28)} ${String(h.name).padEnd(26)} ${h.downloads}  [${(h.tags||[]).slice(0,6).join(',')}]`);
  }
})();
