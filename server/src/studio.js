/* Sends pictures and videos through Telegram, uploading each one only once (Telegram gives back a file id we can reuse). */
export function createStudio({ db, tg, renderer, log = console }) {
  async function cached(key) {
    return (await db.query('SELECT file_id FROM media_cache WHERE key = $1', [key])).rows[0]?.file_id || null;
  }
  async function remember(key, fileId) {
    if (fileId) await db.query('INSERT INTO media_cache (key, file_id) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET file_id = EXCLUDED.file_id', [key, fileId]);
  }
  return {
    /* job: an animation (see web/js/anim.js). Renders it if needed. Returns the sent message. */
    async video(chatId, job, extra) {
      const key = 'v:' + renderer.keyOf(job);
      const id = await cached(key);
      if (id) {
        try { return await tg.sendVideo(chatId, id, extra); } catch (e) { log.error('cached video failed, uploading again', e.message); }
      }
      const r = await renderer.get(job);
      const msg = await tg.sendVideo(chatId, { path: r.file }, Object.assign({ width: 720, height: 1280, supports_streaming: true }, extra));
      await remember(key, msg && msg.video && msg.video.file_id);
      return msg;
    },
    /* make(): returns a JPEG buffer. key: what makes two pictures identical. */
    async photo(chatId, key, make, extra) {
      const id = await cached(key);
      if (id) {
        try { return await tg.sendPhoto(chatId, id, extra); } catch (e) { log.error('cached photo failed, uploading again', e.message); }
      }
      const msg = await tg.sendPhoto(chatId, { buffer: await make() }, extra);
      const sizes = msg && msg.photo;
      await remember(key, sizes && sizes.length ? sizes[sizes.length - 1].file_id : null);
      return msg;
    },
    /* the cache key of a video, so a share button can point at it before it is sent */
    keyOf: (job) => 'v:' + renderer.keyOf(job),
    fileId: (key) => cached(key),
    /* renders without sending, so samples are ready before anyone asks */
    prepare: (job) => renderer.get(job),
    busy: () => renderer.queued() > 400,
  };
}
