import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const VALID_DRIVE_ID = /^[a-zA-Z0-9_-]{10,80}$/;

interface PublicDriveFolder {
  id: string;
  name: string;
  parentId: string | null;
  url: string;
}

interface PublicDriveFile {
  id: string;
  name: string;
  folderId: string;
  mimeType: string;
  size?: number;
  url: string;
  createdAt?: number;
}

interface ParsedDriveItem {
  id: string;
  name: string;
  mimeType: string;
  createdAt?: number;
  size?: number;
  url?: string;
}

function decodeJsSingleQuoted(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length) {
      const next = s[i + 1];
      if (next === 'x' && i + 3 < s.length) {
        out += String.fromCharCode(parseInt(s.slice(i + 2, i + 4), 16));
        i += 3;
      } else if (next === 'u' && i + 5 < s.length) {
        out += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16));
        i += 5;
      } else if (next === 'n') {
        out += '\n';
        i++;
      } else if (next === 'r') {
        out += '\r';
        i++;
      } else if (next === 't') {
        out += '\t';
        i++;
      } else {
        out += next;
        i++;
      }
    } else {
      out += s[i];
    }
  }
  return out;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function extractDriveId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]{10,80})/);
  if (folderMatch) return folderMatch[1];
  const idMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,80})/);
  if (idMatch) return idMatch[1];
  if (VALID_DRIVE_ID.test(raw)) return raw;
  return null;
}

async function fetchPublicDriveFolder(
  folderId: string
): Promise<{ id: string; name: string; items: ParsedDriveItem[] }> {
  const res = await fetch(
    `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}?hl=ru`,
    {
      cache: 'no-store',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
      signal: AbortSignal.timeout(15000),
    }
  );

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const html = await res.text();
  if (html.includes('accounts.google.com/ServiceLogin') && !html.includes('_DRIVE_ivd')) {
    throw new Error('Папка закрыта — включите «Все, у кого есть ссылка — Читатель»');
  }

  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const rawTitle = decodeHtmlEntities(
    (titleMatch ? titleMatch[1] : folderId).replace(
      /\s*[–—-]\s*(Google\s*Drive|Google\s*Диск)\s*$/i,
      ''
    )
  ).trim();

  const ivdMatch = html.match(/window\[._DRIVE_ivd.\]\s*=\s*'([^']*)';/);
  if (!ivdMatch) {
    return { id: folderId, name: rawTitle || folderId, items: [] };
  }

  const parsed = JSON.parse(decodeJsSingleQuoted(ivdMatch[1])) as unknown[];
  const rawItems = Array.isArray(parsed?.[0]) ? (parsed[0] as unknown[][]) : [];
  const items: ParsedDriveItem[] = rawItems
    .map((it) => ({
      id: typeof it[0] === 'string' ? it[0] : '',
      name: typeof it[2] === 'string' ? it[2] : 'Файл',
      mimeType: typeof it[3] === 'string' ? it[3] : 'application/octet-stream',
      createdAt: typeof it[9] === 'number' ? it[9] : undefined,
      size: typeof it[13] === 'number' ? it[13] : undefined,
      url: typeof it[114] === 'string' ? it[114] : undefined,
    }))
    .filter((it) => VALID_DRIVE_ID.test(it.id));

  return { id: folderId, name: rawTitle || folderId, items };
}

async function crawlPublicDriveRoots(rootIds: string[]) {
  const folders: PublicDriveFolder[] = [];
  const files: PublicDriveFile[] = [];
  const errors: string[] = [];

  const seenFolders = new Set<string>();
  const seenFiles = new Set<string>();
  const queue: { id: string; parentId: string | null }[] = [];

  for (const id of rootIds) {
    if (!seenFolders.has(id)) {
      seenFolders.add(id);
      queue.push({ id, parentId: null });
    }
  }

  while (queue.length > 0 && folders.length < 300) {
    const batch = queue.splice(0, 10);
    const results = await Promise.all(
      batch.map(async (node) => {
        try {
          const data = await fetchPublicDriveFolder(node.id);
          return { node, data, error: null as string | null };
        } catch (err) {
          return {
            node,
            data: null,
            error: err instanceof Error ? err.message : 'Не удалось прочитать папку',
          };
        }
      })
    );

    for (const entry of results) {
      if (entry.error || !entry.data) {
        errors.push(`${entry.node.id}: ${entry.error || 'Ошибка загрузки'}`);
        continue;
      }

      folders.push({
        id: entry.data.id,
        name: entry.data.name,
        parentId: entry.node.parentId,
        url: `https://drive.google.com/drive/folders/${entry.data.id}`,
      });

      for (const item of entry.data.items) {
        if (item.mimeType === FOLDER_MIME) {
          if (!seenFolders.has(item.id) && seenFolders.size < 300) {
            seenFolders.add(item.id);
            queue.push({ id: item.id, parentId: entry.data.id });
          }
        } else if (!seenFiles.has(item.id)) {
          seenFiles.add(item.id);
          files.push({
            id: item.id,
            name: item.name,
            folderId: entry.data.id,
            mimeType: item.mimeType,
            size: item.size,
            url: item.url || `https://drive.google.com/file/d/${item.id}/view`,
            createdAt: item.createdAt,
          });
        }
      }
    }
  }

  return { folders, files, errors };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.post('/api/drive-public', async (req, res) => {
    const rawList: unknown = req.body?.folders;
    if (!Array.isArray(rawList) || rawList.length === 0) {
      res.status(400).json({ error: 'Передайте список ссылок на папки Google Диска' });
      return;
    }

    const ids = Array.from(
      new Set(
        rawList
          .slice(0, 20)
          .map((item) => (typeof item === 'string' ? extractDriveId(item) : null))
          .filter((id): id is string => Boolean(id))
      )
    );

    if (ids.length === 0) {
      res.status(400).json({ error: 'Не найдено корректных идентификаторов папок Google Диска' });
      return;
    }

    try {
      const result = await crawlPublicDriveRoots(ids);
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ошибка синхронизации Google Диска';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/drive-script', async (req, res) => {
    const rawUrl = typeof req.body?.scriptUrl === 'string' ? req.body.scriptUrl.trim() : '';
    const folders = Array.isArray(req.body?.folderIds)
      ? req.body.folderIds.filter((id: unknown): id is string => typeof id === 'string' && VALID_DRIVE_ID.test(id))
      : [];

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Некорректная ссылка Apps Script' });
      return;
    }

    if (
      parsedUrl.protocol !== 'https:' ||
      !(
        parsedUrl.hostname === 'script.google.com' ||
        parsedUrl.hostname === 'script.googleusercontent.com'
      )
    ) {
      res.status(400).json({ error: 'Разрешены только ссылки https://script.google.com/...' });
      return;
    }

    if (folders.length > 0 && !parsedUrl.searchParams.has('folders')) {
      parsedUrl.searchParams.set('folders', folders.join(','));
    }
    parsedUrl.searchParams.set('t', String(Date.now()));

    try {
      const upstream = await fetch(parsedUrl.toString(), {
        cache: 'no-store',
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `HTTP ${upstream.status} при обращении к Apps Script` });
        return;
      }
      const text = await upstream.text();
      if (text.trim().startsWith('<')) {
        res.status(502).json({
          error: 'Скрипт вернул HTML вместо JSON — проверьте, что в развёртывании выбрано «Доступ: Все».',
        });
        return;
      }
      const json = JSON.parse(text);
      res.setHeader('Cache-Control', 'no-store');
      res.json(json);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ошибка обращения к Apps Script';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/sheets-csv', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Некорректная ссылка на Google Таблицу' });
      return;
    }

    if (
      parsedUrl.protocol !== 'https:' ||
      !(
        parsedUrl.hostname === 'docs.google.com' ||
        parsedUrl.hostname === 'spreadsheets.google.com'
      )
    ) {
      res.status(400).json({ error: 'Разрешены только ссылки docs.google.com' });
      return;
    }

    parsedUrl.searchParams.set('_cb', String(Date.now()));

    try {
      const upstream = await fetch(parsedUrl.toString(), {
        cache: 'no-store',
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
          Accept: 'text/csv,text/plain;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `HTTP ${upstream.status}` });
        return;
      }
      const text = await upstream.text();
      if (text.trim().startsWith('<')) {
        res.status(502).json({
          error: 'Получен HTML вместо CSV. Проверьте публикацию или доступ к таблице.',
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.type('text/csv; charset=utf-8').send(text);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ошибка загрузки таблицы';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/sheets-script', async (req, res) => {
    const action = req.body?.action === 'write' ? 'write' : 'read';
    const rawUrl = typeof req.body?.scriptUrl === 'string' ? req.body.scriptUrl.trim() : '';

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Некорректная ссылка Apps Script' });
      return;
    }

    if (
      parsedUrl.protocol !== 'https:' ||
      !(
        parsedUrl.hostname === 'script.google.com' ||
        parsedUrl.hostname === 'script.googleusercontent.com'
      )
    ) {
      res.status(400).json({ error: 'Разрешены только ссылки https://script.google.com/...' });
      return;
    }

    try {
      let upstream: Response;
      if (action === 'write') {
        const payload = req.body?.payload ?? {};
        upstream = await fetch(parsedUrl.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
          redirect: 'follow',
          signal: AbortSignal.timeout(20000),
        });
      } else {
        const gid = typeof req.body?.gid === 'string' ? req.body.gid.trim() : '';
        if (gid) parsedUrl.searchParams.set('gid', gid);
        parsedUrl.searchParams.set('t', String(Date.now()));
        upstream = await fetch(parsedUrl.toString(), {
          cache: 'no-store',
          redirect: 'follow',
          signal: AbortSignal.timeout(15000),
        });
      }

      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `HTTP ${upstream.status} при обращении к Apps Script` });
        return;
      }
      const text = await upstream.text();
      if (text.trim().startsWith('<')) {
        res.status(502).json({
          error: 'Скрипт вернул HTML вместо JSON — проверьте, что в развёртывании выбрано «Доступ: Все».',
        });
        return;
      }
      const json = JSON.parse(text);
      res.setHeader('Cache-Control', 'no-store');
      res.json(json);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ошибка обращения к Apps Script таблицы';
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Study Planner server listening on http://localhost:${PORT}`);
  });
}

void startServer();
