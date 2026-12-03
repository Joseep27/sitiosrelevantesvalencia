// Collapsible, profile-specific visual mnemonics. The host supplies stable item IDs.
window.ImageNotes = (() => {
  let config, context, busy = false, selection;
  const el = id => document.getElementById(id);
  const same = (a, b) => !!a && !!b && a.key === b.key && a.id === b.id;
  function read(ctx) {
    const raw = config.storage.getItem(ctx.key);
    const data = raw ? JSON.parse(raw) : {};
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('No se pudieron leer las imágenes guardadas.');
    return data;
  }
  function message(text, error = false) {
    el('image-note-status').textContent = text;
    el('image-note-status').classList.toggle('error', error);
  }
  function preview() {
    const record = context ? read(context)[context.id] : null;
    const src = record?.src || '';
    const valid = /^data:image\/(webp|jpeg|png);base64,/.test(src);
    const open = !el('image-note-body').hidden;
    el('image-note-toggle').classList.toggle('has-image', valid);
    el('image-note-flag').hidden = !valid;
    el('image-note-preview').hidden = !valid || !open;
    if (valid && open) el('image-note-preview').src = src;
    else el('image-note-preview').removeAttribute('src');
    el('image-note-remove').hidden = !valid;
    el('image-note-upload').textContent = valid ? 'Cambiar imagen' : 'Subir imagen';
  }
  function refresh(collapse = true) {
    if (!config) return;
    const next = config.getContext();
    const changed = !same(context, next);
    context = next;
    if (collapse || changed) {
      el('image-note-body').hidden = true;
      el('image-note-toggle').setAttribute('aria-expanded', 'false');
      el('image-note-file').value = '';
      selection = null;
      message('');
    }
    try { preview(); } catch (error) { message(error.message, true); }
  }
  async function save(ctx, src) {
    const data = read(ctx);
    // Keep an empty, dated record on deletion so older devices cannot restore it.
    data[ctx.id] = { src, updatedAt: Math.max(Date.now(), (Number(data[ctx.id]?.updatedAt) || 0) + 1) };
    config.storage.setItem(ctx.key, JSON.stringify(data));
    if (config.storage.flush) await config.storage.flush();
    window.dispatchEvent(new Event('image-notes-change'));
    if (same(ctx, config.getContext())) {
      preview();
      message(src ? '✓ Imagen guardada' : 'Imagen eliminada');
    }
  }
  async function compress(file) {
    if (!file || !file.type.startsWith('image/')) throw new Error('Elige un archivo de imagen.');
    if (file.size > 25 * 1024 * 1024) throw new Error('La imagen es demasiado grande. Elige una de menos de 25 MB.');
    const url = URL.createObjectURL(file);
    const image = new Image();
    try {
      image.src = url;
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) throw new Error();
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      for (const [size, quality] of [[960, .82], [800, .72], [640, .6]]) {
        const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        const src = canvas.toDataURL('image/webp', quality);
        if (src.length <= 240000) return src;
      }
      throw new Error('Prueba con una imagen más pequeña.');
    } finally { URL.revokeObjectURL(url); }
  }
  async function upload(file, ctx = config.getContext()) {
    if (!ctx || busy || !file) return;
    busy = true;
    el('image-note-upload').disabled = el('image-note-remove').disabled = true;
    message('Guardando imagen…');
    try { await save(ctx, await compress(file)); }
    catch (error) {
      if (same(ctx, config.getContext())) message(error.name === 'QuotaExceededError'
        ? 'No queda espacio para guardar la imagen. Elimina alguna imagen y vuelve a intentarlo.'
        : (error.message || 'No se pudo guardar la imagen. Prueba con JPG, PNG o WebP.'), true);
    } finally {
      busy = false;
      el('image-note-upload').disabled = el('image-note-remove').disabled = false;
      el('image-note-file').value = '';
    }
  }
  function mount(options) {
    config = options;
    const note = document.querySelector(options.noteSelector);
    const row = document.createElement('div');
    row.className = 'mnemonic-row';
    note.before(row);
    row.appendChild(note);
    const area = document.createElement('section');
    area.className = 'image-note-area';
    area.innerHTML = `<button type="button" class="image-note-toggle" id="image-note-toggle" aria-expanded="false" aria-controls="image-note-body">
      <span class="image-note-arrow" aria-hidden="true">▶</span> Mi imagen <span id="image-note-flag" hidden aria-label="Tienes una imagen">🖼</span>
      </button><div class="image-note-body" id="image-note-body" hidden tabindex="0" aria-label="Imagen mnemotécnica">
      <img class="image-note-preview" id="image-note-preview" alt="Mi imagen mnemotécnica" hidden>
      <div class="image-note-actions"><button type="button" id="image-note-upload">Subir imagen</button>
      <button type="button" id="image-note-remove" hidden>Eliminar</button></div>
      <input type="file" id="image-note-file" accept="image/*" hidden>
      <p class="image-note-hint">Sube una imagen o pégala aquí con Ctrl+V.</p>
      <p class="image-note-status" id="image-note-status" role="status" aria-live="polite"></p></div>`;
    row.appendChild(area);
    el('image-note-toggle').addEventListener('click', () => {
      const open = el('image-note-body').hidden;
      el('image-note-body').hidden = !open;
      el('image-note-toggle').setAttribute('aria-expanded', String(open));
      try { preview(); } catch (error) { message(error.message, true); }
      if (open) el('image-note-body').focus({ preventScroll: true });
    });
    // Prevent the quiz's Enter shortcut from answering while using image controls.
    area.addEventListener('keydown', event => event.stopPropagation());
    el('image-note-upload').addEventListener('click', () => {
      selection = config.getContext();
      el('image-note-file').click();
    });
    el('image-note-file').addEventListener('change', event => upload(event.target.files[0], selection));
    el('image-note-remove').addEventListener('click', async () => {
      const ctx = config.getContext();
      if (!ctx || busy) return;
      try { await save(ctx, ''); } catch { message('No se pudo eliminar la imagen. Vuelve a intentarlo.', true); }
    });
    document.addEventListener('paste', event => {
      if (el('image-note-body').hidden || !same(context, config.getContext())) return;
      if (event.target.closest('input, textarea, [contenteditable="true"]')) return;
      const item = [...(event.clipboardData?.items || [])].find(item => item.type.startsWith('image/'));
      if (item) { event.preventDefault(); upload(item.getAsFile()); }
    });
    window.addEventListener('app-storage-change', () => refresh(false));
    window.addEventListener('image-notes-refresh', () => refresh(false));
    refresh();
  }
  return { mount, refresh };
})();
