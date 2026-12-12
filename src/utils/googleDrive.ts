import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import driveSnapshot from '../data/driveSnapshot.json';
import type {
  DriveFolderSource,
  MaterialFolder,
  MaterialItem,
  MaterialKind,
  SubjectKey,
} from '../types/planner';

export const SCOPES = ['https://www.googleapis.com/auth/drive.readonly'] as const;

function getDriveAuthInstance() {
  try {
    if (!firebaseConfig || typeof firebaseConfig !== 'object' || !('apiKey' in firebaseConfig) || !firebaseConfig.apiKey) {
      return null;
    }
    const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    return getAuth(app);
  } catch {
    return null;
  }
}

function createDriveProvider() {
  const provider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => provider.addScope(scope));
  return provider;
}

// Strictly in-memory token cache (never stored in localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  const auth = getDriveAuthInstance();
  if (!auth) {
    onAuthFailure?.();
    return () => {};
  }
  try {
    return onAuthStateChanged(auth, (user: User | null) => {
      if (user) {
        if (cachedAccessToken) {
          onAuthSuccess?.(user, cachedAccessToken);
        } else if (!isSigningIn) {
          cachedAccessToken = null;
          onAuthFailure?.();
        }
      } else {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    });
  } catch {
    onAuthFailure?.();
    return () => {};
  }
}

export async function signInWithGoogleDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  const auth = getDriveAuthInstance();
  if (!auth) {
    throw new Error('Google вход недоступен в этом окружении — используйте публичные ссылки или Apps Script');
  }
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, createDriveProvider());
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Не удалось получить токен доступа Google Диска');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function getDriveAccessToken(): Promise<string | null> {
  return cachedAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedAccessToken = null;
}

export async function logoutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  const auth = getDriveAuthInstance();
  if (auth) {
    await auth.signOut();
  }
}

export function extractDriveFolderId(urlOrId: string): string | null {
  const raw = urlOrId.trim();
  if (!raw) return null;
  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch) return folderMatch[1];
  const idParamMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idParamMatch) return idParamMatch[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(raw)) return raw;
  return null;
}

export function guessSubjectFromText(text: string): SubjectKey | undefined {
  const low = text.toLowerCase();
  if (/физик|physics|физ|механик|термодин|мкт|электро|оптик|квант|динамик|кинематик|магнетизм/.test(low))
    return 'physics';
  if (/информ|informatics|инф|python|питон|программ|алгоритм|excel|таблиц|графы|массив|комбинатор|логик|системы счисл/.test(low))
    return 'informatics';
  if (/матем|math|профил|алгебр|геометр|планиметр|стереометр|параметр|тригоном|логарифм|производн/.test(low))
    return 'math';
  if (/русск|russian|сочинен|орфограф|пунктуац|ударен|пароним|морфолог/.test(low))
    return 'russian';
  return undefined;
}

function extractTaskNumFromName(name: string): string | undefined {
  const m =
    name.match(/(?:задани[ея]|№|#)\s*(\d{1,2}(?:\s*[-–]\s*\d{1,2})?)/i) ||
    name.match(/^(\d{1,2})[.)\s]/);
  return m ? m[1].replace(/\s+/g, '') : undefined;
}

interface DriveApiFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  webViewLink?: string;
  thumbnailLink?: string;
  description?: string;
  createdTime?: string;
  shortcutDetails?: {
    targetId?: string;
    targetMimeType?: string;
  };
}

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const SHORTCUT_MIME = 'application/vnd.google-apps.shortcut';

function classifyDriveMaterialKind(mimeType: string, name: string): MaterialKind {
  const lowName = name.toLowerCase();
  if (lowName.includes('шпаргал') || lowName.includes('формул') || lowName.includes('таблиц')) {
    return 'cheatsheet';
  }
  if (
    mimeType === 'application/vnd.google-apps.document' ||
    mimeType === 'application/vnd.google-apps.spreadsheet' ||
    mimeType === 'application/vnd.google-apps.presentation' ||
    mimeType === 'application/vnd.google-apps.form'
  ) {
    return 'link';
  }
  return 'file';
}

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Сессия Google Диска истекла') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

async function driveFetchJson<T>(url: string, accessToken: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new DriveAuthExpiredError('Требуется повторный вход в Google Диск');
  }
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) detail = errBody.error.message;
    } catch {
      // ignore JSON parse error
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

async function listDriveChildren(folderId: string, accessToken: string): Promise<DriveApiFile[]> {
  const all: DriveApiFile[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      pageSize: '200',
      orderBy: 'folder,name_natural',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      fields:
        'nextPageToken,files(id,name,mimeType,size,webViewLink,thumbnailLink,description,createdTime,shortcutDetails)',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const data = await driveFetchJson<{ nextPageToken?: string; files?: DriveApiFile[] }>(
      `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
      accessToken
    );
    if (Array.isArray(data.files)) {
      all.push(...data.files);
    }
    pageToken = data.nextPageToken;
  } while (pageToken);

  return all;
}

export interface DriveSyncResult {
  folders: MaterialFolder[];
  materials: MaterialItem[];
  resolvedLabels: Record<string, string>;
  errors: string[];
}

export async function syncGoogleDriveSources(
  sources: DriveFolderSource[],
  accessToken: string
): Promise<DriveSyncResult> {
  const foldersOut: MaterialFolder[] = [];
  const materialsOut: MaterialItem[] = [];
  const resolvedLabels: Record<string, string> = {};
  const errors: string[] = [];

  const seenFolderIds = new Set<string>();
  const seenMaterialIds = new Set<string>();

  for (const src of sources) {
    const rootDriveId = extractDriveFolderId(src.url);
    if (!rootDriveId) {
      errors.push(`Неверная ссылка на папку: ${src.url}`);
      continue;
    }

    try {
      const rootMeta = await driveFetchJson<DriveApiFile>(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          rootDriveId
        )}?supportsAllDrives=true&fields=id,name,mimeType,webViewLink,createdTime`,
        accessToken
      );

      if (rootMeta.mimeType !== FOLDER_MIME) {
        errors.push(`Объект «${rootMeta.name}» не является папкой Google Диска`);
        continue;
      }

      resolvedLabels[src.id] = rootMeta.name;
      const rootSubject = src.subject || guessSubjectFromText(rootMeta.name);
      const rootLocalId = `gdrive_fld_${rootMeta.id}`;

      if (!seenFolderIds.has(rootLocalId)) {
        seenFolderIds.add(rootLocalId);
        foldersOut.push({
          id: rootLocalId,
          name: rootMeta.name,
          parentId: null,
          subject: rootSubject,
          taskNum: extractTaskNumFromName(rootMeta.name),
          source: 'gdrive',
          driveId: rootMeta.id,
          driveUrl:
            rootMeta.webViewLink || `https://drive.google.com/drive/folders/${rootMeta.id}`,
          createdAt: rootMeta.createdTime ? Date.parse(rootMeta.createdTime) || Date.now() : Date.now(),
        });
      }

      // BFS traversal of subfolders (guard against cycles via visitedDriveFolders)
      const visitedDriveFolders = new Set<string>([rootMeta.id]);
      const queue: {
        driveId: string;
        localFolderId: string;
        inheritedSubject?: SubjectKey;
      }[] = [{ driveId: rootMeta.id, localFolderId: rootLocalId, inheritedSubject: rootSubject }];

      while (queue.length > 0) {
        const current = queue.shift()!;
        const children = await listDriveChildren(current.driveId, accessToken);

        for (const item of children) {
          const isShortcutToFolder =
            item.mimeType === SHORTCUT_MIME &&
            item.shortcutDetails?.targetMimeType === FOLDER_MIME &&
            item.shortcutDetails?.targetId;

          if (item.mimeType === FOLDER_MIME || isShortcutToFolder) {
            const targetDriveId = isShortcutToFolder ? item.shortcutDetails!.targetId! : item.id;
            const childLocalId = `gdrive_fld_${targetDriveId}`;
            const childSubj = guessSubjectFromText(item.name) || current.inheritedSubject;

            if (!seenFolderIds.has(childLocalId)) {
              seenFolderIds.add(childLocalId);
              foldersOut.push({
                id: childLocalId,
                name: item.name,
                parentId: current.localFolderId,
                subject: childSubj,
                taskNum: extractTaskNumFromName(item.name),
                source: 'gdrive',
                driveId: targetDriveId,
                driveUrl:
                  item.webViewLink || `https://drive.google.com/drive/folders/${targetDriveId}`,
                createdAt: item.createdTime
                  ? Date.parse(item.createdTime) || Date.now()
                  : Date.now(),
              });
            }

            if (!visitedDriveFolders.has(targetDriveId) && visitedDriveFolders.size < 250) {
              visitedDriveFolders.add(targetDriveId);
              queue.push({
                driveId: targetDriveId,
                localFolderId: childLocalId,
                inheritedSubject: childSubj,
              });
            }
          } else {
            const targetFileId =
              item.mimeType === SHORTCUT_MIME && item.shortcutDetails?.targetId
                ? item.shortcutDetails.targetId
                : item.id;
            const targetMime =
              item.mimeType === SHORTCUT_MIME && item.shortcutDetails?.targetMimeType
                ? item.shortcutDetails.targetMimeType
                : item.mimeType;

            const matLocalId = `gdrive_mat_${targetFileId}`;
            if (!seenMaterialIds.has(matLocalId)) {
              seenMaterialIds.add(matLocalId);
              const matSubj =
                guessSubjectFromText(item.name) || current.inheritedSubject || 'math';
              const viewUrl =
                item.webViewLink || `https://drive.google.com/file/d/${targetFileId}/view`;
              const sizeNum = item.size ? Number(item.size) : undefined;

              materialsOut.push({
                id: matLocalId,
                subject: matSubj,
                kind: classifyDriveMaterialKind(targetMime, item.name),
                title: item.name,
                content: item.description?.trim() || '',
                url: viewUrl,
                folderId: current.localFolderId,
                thumbnailUrl: item.thumbnailLink,
                fileName: item.name,
                fileSize: Number.isFinite(sizeNum) ? sizeNum : undefined,
                mimeType: targetMime,
                source: 'gdrive',
                driveId: targetFileId,
                createdAt: item.createdTime
                  ? Date.parse(item.createdTime) || Date.now()
                  : Date.now(),
              });
            }
          }
        }
      }
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        throw err;
      }
      const msg = err instanceof Error ? err.message : 'Ошибка доступа к папке';
      errors.push(`${src.label || rootDriveId}: ${msg}`);
    }
  }

  ensureConfiguredDriveRoots(foldersOut, sources, resolvedLabels);
  return { folders: foldersOut, materials: materialsOut, resolvedLabels, errors };
}

export function ensureConfiguredDriveRoots(
  folders: MaterialFolder[],
  sources: DriveFolderSource[],
  resolvedLabels?: Record<string, string>
): MaterialFolder[] {
  const existingIds = new Set(folders.map((f) => f.id));
  const existingDriveIds = new Set(folders.map((f) => f.driveId).filter(Boolean));

  sources.forEach((src, idx) => {
    const driveId = extractDriveFolderId(src.url);
    if (!driveId) return;
    const localId = `gdrive_fld_${driveId}`;
    if (existingIds.has(localId) || existingDriveIds.has(driveId)) {
      const existing = folders.find((f) => f.id === localId || f.driveId === driveId);
      if (existing && src.subject) {
        existing.subject = src.subject;
      }
      if (existing && !existing.driveUrl) {
        existing.driveUrl = src.url.trim() || `https://drive.google.com/drive/folders/${driveId}`;
      }
      return;
    }

    const subjLabel =
      src.subject === 'physics'
        ? 'Физика'
        : src.subject === 'informatics'
          ? 'Информатика'
          : src.subject === 'math'
            ? 'Математика'
            : src.subject === 'russian'
              ? 'Русский язык'
              : '';
    const name =
      src.label?.trim() ||
      resolvedLabels?.[src.id] ||
      (subjLabel ? `${subjLabel} · Google Диск` : `Папка Google Диска ${idx + 1}`);

    const guessedSubj = src.subject || guessSubjectFromText(name);
    existingIds.add(localId);
    existingDriveIds.add(driveId);
    folders.push({
      id: localId,
      name,
      parentId: null,
      subject: guessedSubj,
      taskNum: extractTaskNumFromName(name),
      source: 'gdrive',
      driveId,
      driveUrl: src.url.trim() || `https://drive.google.com/drive/folders/${driveId}`,
      createdAt: Date.now() + idx,
    });
  });

  return folders;
}

export function buildDriveAppsScriptCode(sources: DriveFolderSource[]): string {
  const ids = sources
    .map((s) => extractDriveFolderId(s.url))
    .filter((id): id is string => Boolean(id));
  const listLiteral = JSON.stringify(ids, null, 2);

  return `const DEFAULT_FOLDER_IDS = ${listLiteral};

function doGet(e) {
  const param = (e && e.parameter && e.parameter.folders) || '';
  const ids = param ? param.split(',').map(function(s){ return s.trim(); }).filter(Boolean) : DEFAULT_FOLDER_IDS;
  const folders = [];
  const files = [];
  const errors = [];
  const seen = {};

  function walk(folder, parentId) {
    const fId = folder.getId();
    if (seen[fId]) return;
    seen[fId] = true;
    folders.push({
      id: fId,
      name: folder.getName(),
      parentId: parentId,
      url: folder.getUrl(),
      createdAt: folder.getDateCreated().getTime(),
    });
    const fileIt = folder.getFiles();
    while (fileIt.hasNext()) {
      const f = fileIt.next();
      files.push({
        id: f.getId(),
        name: f.getName(),
        folderId: fId,
        mimeType: f.getMimeType(),
        size: f.getSize(),
        url: f.getUrl(),
        description: f.getDescription() || '',
        createdAt: f.getDateCreated().getTime(),
      });
    }
    const subIt = folder.getFolders();
    while (subIt.hasNext()) {
      walk(subIt.next(), fId);
    }
  }

  ids.forEach(function(id) {
    try {
      walk(DriveApp.getFolderById(id), null);
    } catch (err) {
      errors.push(id + ': ' + (err && err.message ? err.message : String(err)));
    }
  });

  return ContentService
    .createTextOutput(JSON.stringify({ folders: folders, files: files, errors: errors }))
    .setMimeType(ContentService.MimeType.JSON);
}`;
}

interface RawDriveFolder {
  id: string;
  name: string;
  parentId: string | null;
  url?: string;
  createdAt?: number;
}

interface RawDriveFile {
  id: string;
  name: string;
  folderId: string;
  mimeType?: string;
  size?: number;
  url?: string;
  description?: string;
  createdAt?: number;
}

interface RawDrivePayload {
  folders?: RawDriveFolder[];
  files?: RawDriveFile[];
  errors?: string[];
}

function mapRawDrivePayloadToResult(
  payload: RawDrivePayload,
  sources: DriveFolderSource[]
): DriveSyncResult {
  const rawFolders = Array.isArray(payload.folders) ? payload.folders : [];
  const rawFiles = Array.isArray(payload.files) ? payload.files : [];
  const errors = Array.isArray(payload.errors) ? payload.errors : [];

  const sourceSubjectByDriveId = new Map<string, SubjectKey>();
  const sourceIdByDriveId = new Map<string, string>();
  sources.forEach((s) => {
    const did = extractDriveFolderId(s.url);
    if (did) {
      sourceIdByDriveId.set(did, s.id);
      if (s.subject) sourceSubjectByDriveId.set(did, s.subject);
    }
  });

  const rawFolderMap = new Map(rawFolders.map((f) => [f.id, f]));
  const subjectCache = new Map<string, SubjectKey | undefined>();
  const resolveFolderSubject = (fid: string, seen = new Set<string>()): SubjectKey | undefined => {
    if (subjectCache.has(fid)) return subjectCache.get(fid);
    if (seen.has(fid)) return undefined;
    seen.add(fid);
    const explicit = sourceSubjectByDriveId.get(fid);
    if (explicit) {
      subjectCache.set(fid, explicit);
      return explicit;
    }
    const raw = rawFolderMap.get(fid);
    if (!raw) return undefined;
    const guessed =
      guessSubjectFromText(raw.name) ||
      (raw.parentId ? resolveFolderSubject(raw.parentId, seen) : undefined);
    subjectCache.set(fid, guessed);
    return guessed;
  };

  // Only keep folders/files that trace back to currently selected sources if roots are specified
  const allowedRootIds = new Set(sourceIdByDriveId.keys());
  const belongsToSelectedRoot = (fid: string, seen = new Set<string>()): boolean => {
    if (allowedRootIds.size === 0) return true;
    if (allowedRootIds.has(fid)) return true;
    if (seen.has(fid)) return false;
    seen.add(fid);
    const raw = rawFolderMap.get(fid);
    if (!raw || !raw.parentId) return false;
    return belongsToSelectedRoot(raw.parentId, seen);
  };

  const resolvedLabels: Record<string, string> = {};
  const foldersOut: MaterialFolder[] = [];
  const seenFolderIds = new Set<string>();

  rawFolders.forEach((rf) => {
    if (!belongsToSelectedRoot(rf.id)) return;
    const localId = `gdrive_fld_${rf.id}`;
    if (seenFolderIds.has(localId)) return;
    seenFolderIds.add(localId);

    const srcId = sourceIdByDriveId.get(rf.id);
    if (srcId) resolvedLabels[srcId] = rf.name;

    foldersOut.push({
      id: localId,
      name: rf.name,
      parentId: rf.parentId ? `gdrive_fld_${rf.parentId}` : null,
      subject: resolveFolderSubject(rf.id),
      taskNum: extractTaskNumFromName(rf.name),
      source: 'gdrive',
      driveId: rf.id,
      driveUrl: rf.url || `https://drive.google.com/drive/folders/${rf.id}`,
      createdAt: rf.createdAt || Date.now(),
    });
  });

  const materialsOut: MaterialItem[] = [];
  const seenMatIds = new Set<string>();

  rawFiles.forEach((rf) => {
    if (rf.folderId && !seenFolderIds.has(`gdrive_fld_${rf.folderId}`)) return;
    const localId = `gdrive_mat_${rf.id}`;
    if (seenMatIds.has(localId)) return;
    seenMatIds.add(localId);

    const mime = rf.mimeType || 'application/octet-stream';
    const subj =
      guessSubjectFromText(rf.name) || resolveFolderSubject(rf.folderId) || 'math';

    materialsOut.push({
      id: localId,
      subject: subj,
      kind: classifyDriveMaterialKind(mime, rf.name),
      title: rf.name,
      content: rf.description?.trim() || '',
      url: rf.url || `https://drive.google.com/file/d/${rf.id}/view`,
      folderId: rf.folderId ? `gdrive_fld_${rf.folderId}` : null,
      fileName: rf.name,
      fileSize: rf.size && rf.size > 0 ? rf.size : undefined,
      mimeType: mime,
      source: 'gdrive',
      driveId: rf.id,
      createdAt: rf.createdAt || Date.now(),
    });
  });

  ensureConfiguredDriveRoots(foldersOut, sources, resolvedLabels);
  return { folders: foldersOut, materials: materialsOut, resolvedLabels, errors };
}

export class DrivePublicProxyUnavailableError extends Error {
  constructor() {
    super('Серверный прокси недоступен на статическом хостинге');
    this.name = 'DrivePublicProxyUnavailableError';
  }
}

export function getBundledDriveSnapshotResult(sources: DriveFolderSource[]): DriveSyncResult {
  return mapRawDrivePayloadToResult(driveSnapshot as RawDrivePayload, sources);
}

export async function syncGoogleDrivePublicLinks(
  sources: DriveFolderSource[]
): Promise<DriveSyncResult> {
  const folderUrls = sources
    .map((s) => s.url.trim())
    .filter((u) => Boolean(extractDriveFolderId(u)));

  if (!folderUrls.length) {
    return { folders: [], materials: [], resolvedLabels: {}, errors: [] };
  }

  const res = await fetch('/api/drive-public', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folders: folderUrls }),
  });

  if (res.status === 404 || res.status === 405) {
    throw new DrivePublicProxyUnavailableError();
  }

  const text = await res.text();
  if (text.trim().startsWith('<')) {
    throw new DrivePublicProxyUnavailableError();
  }

  const payload = JSON.parse(text) as RawDrivePayload & { error?: string };
  if (!res.ok) {
    throw new Error(payload.error || `HTTP ${res.status}`);
  }

  return mapRawDrivePayloadToResult(payload, sources);
}

export async function syncGoogleDriveViaAppsScript(
  scriptUrl: string,
  sources: DriveFolderSource[]
): Promise<DriveSyncResult> {
  const cleanUrl = scriptUrl.trim();
  if (!/^https:\/\/script\.google(usercontent)?\.com\//i.test(cleanUrl)) {
    throw new Error('Укажите ссылку вида https://script.google.com/macros/s/…/exec');
  }
  if (/\/dev(\?|$)/i.test(cleanUrl)) {
    throw new Error(
      'Указана тестовая ссылка /dev. Выберите развёртывание со ссылкой на /exec.'
    );
  }

  const ids = sources
    .map((s) => extractDriveFolderId(s.url))
    .filter((id): id is string => Boolean(id));

  // Prefer server-side proxy to avoid browser iframe CORS/redirect issues
  try {
    const proxyRes = await fetch('/api/drive-script', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scriptUrl: cleanUrl, folderIds: ids }),
    });
    if (proxyRes.status !== 404 && proxyRes.status !== 405) {
      const proxyText = await proxyRes.text();
      if (!proxyText.trim().startsWith('<')) {
        const payload = JSON.parse(proxyText) as RawDrivePayload & { error?: string };
        if (!proxyRes.ok) {
          throw new Error(payload.error || `HTTP ${proxyRes.status} при обращении к Apps Script`);
        }
        return mapRawDrivePayloadToResult(payload, sources);
      }
    }
  } catch (proxyErr) {
    // Only rethrow explicit semantic errors returned from our proxy; fall back to direct fetch on network/404
    if (
      proxyErr instanceof Error &&
      proxyErr.name !== 'TypeError' &&
      proxyErr.name !== 'SyntaxError'
    ) {
      throw proxyErr;
    }
  }

  const sep = cleanUrl.includes('?') ? '&' : '?';
  const query = ids.length ? `folders=${encodeURIComponent(ids.join(','))}&` : '';
  const finalUrl = `${cleanUrl}${sep}${query}t=${Date.now()}`;

  let res: Response;
  try {
    res = await fetch(finalUrl, {
      cache: 'no-store',
      mode: 'cors',
      credentials: 'omit',
      redirect: 'follow',
    });
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(
        'Не удалось подключиться к Apps Script Диска (CORS / доступ). Проверьте ссылку /exec и «У кого есть доступ: Все».'
      );
    }
    throw err;
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} при обращении к Apps Script`);
  }
  const text = await res.text();
  if (text.trim().startsWith('<')) {
    throw new Error(
      'Скрипт вернул HTML вместо JSON — проверьте, что в развёртывании выбрано «Доступ: Все».'
    );
  }

  const payload = JSON.parse(text) as RawDrivePayload;
  return mapRawDrivePayloadToResult(payload, sources);
}

