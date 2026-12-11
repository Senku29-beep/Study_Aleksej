import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Cloud,
  Code2,
  Copy,
  Download,
  ExternalLink,
  File as FileIcon,
  FileImage,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  HardDrive,
  Link2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SUBJECTS } from '../constants/planner';
import type {
  DriveFolderSource,
  Lesson,
  MaterialFolder,
  MaterialItem,
  MaterialKind,
  SubjectKey,
} from '../types/planner';
import {
  compressImageFile,
  fileTypeLabel,
  formatBytes,
  getSubjectInfo,
  isHttpUrl,
  readFileAsDataUrl,
} from '../utils/helpers';
import { buildDriveAppsScriptCode } from '../utils/googleDrive';
import { GoogleSignInButton } from './GoogleSignInButton';

interface MaterialsViewProps {
  materials: MaterialItem[];
  folders: MaterialFolder[];
  lessons: Lesson[];
  subjectFilter: SubjectKey | '';
  driveFolders: DriveFolderSource[];
  driveAppsScriptUrl?: string;
  driveLastSyncAt?: number;
  driveNeedsAuth: boolean;
  driveUserEmail: string | null;
  isDriveSyncing: boolean;
  driveSyncError?: string | null;
  onSubjectFilterChange: (s: SubjectKey | '') => void;
  onAddMaterial: (data: Omit<MaterialItem, 'id' | 'createdAt'>) => void;
  onMoveMaterialToFolder: (materialId: string, folderId: string | null) => void;
  onRemoveMaterial: (id: string) => void;
  onAddFolder: (data: Omit<MaterialFolder, 'id' | 'createdAt'>) => MaterialFolder;
  onRenameFolder: (id: string, name: string) => void;
  onRemoveFolder: (id: string) => void;
  onOpenLessonDetail: (lesson: Lesson) => void;
  onConnectGoogleDrive: () => void;
  onDisconnectGoogleDrive: () => void;
  onSyncDriveFolders: () => void;
  onAutoSyncDriveFolders?: () => void;
  onSaveDriveAppsScriptUrl: (url: string) => void;
  onAddDriveFolderSource: (url: string, subject?: SubjectKey) => void;
  onUpdateDriveFolderSource: (id: string, patch: Partial<DriveFolderSource>) => void;
  onRemoveDriveFolderSource: (id: string) => void;
  onShowToast: (msg: string, opts?: { type?: 'info' | 'success' | 'warning' | 'error' }) => void;
}

const KIND_LABELS: Record<MaterialKind, string> = {
  cheatsheet: 'Шпаргалка',
  link: 'Ссылка / видео',
  note: 'Конспект',
  file: 'Файл',
};

function driveMimeLabel(mimeType?: string): string | null {
  if (!mimeType) return null;
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Документ';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Таблица';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Презентация';
  if (mimeType === 'application/vnd.google-apps.form') return 'Google Форма';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('image/')) return 'Изображение';
  if (mimeType.startsWith('video/')) return 'Видео';
  if (mimeType.startsWith('audio/')) return 'Аудио';
  if (mimeType.includes('zip') || mimeType.includes('rar') || mimeType.includes('7z')) return 'Архив';
  return null;
}

const QUICK_FOLDER_PRESETS = ['Задание №13', 'Задание №15', 'Параметры №18', 'Сочинение №27'];

export function MaterialsView({
  materials,
  folders,
  lessons,
  subjectFilter,
  driveFolders,
  driveAppsScriptUrl,
  driveLastSyncAt,
  driveNeedsAuth,
  driveUserEmail,
  isDriveSyncing,
  driveSyncError,
  onSubjectFilterChange,
  onAddMaterial,
  onMoveMaterialToFolder,
  onRemoveMaterial,
  onAddFolder,
  onRenameFolder,
  onRemoveFolder,
  onOpenLessonDetail,
  onConnectGoogleDrive,
  onDisconnectGoogleDrive,
  onSyncDriveFolders,
  onAutoSyncDriveFolders,
  onSaveDriveAppsScriptUrl,
  onAddDriveFolderSource,
  onUpdateDriveFolderSource,
  onRemoveDriveFolderSource,
  onShowToast,
}: MaterialsViewProps) {
  const [search, setSearch] = useState('');
  const [sourceTab, setSourceTab] = useState<'drive' | 'lessons'>('drive');
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [drivePanelOpen, setDrivePanelOpen] = useState(false);
  const [appsScriptOpen, setAppsScriptOpen] = useState(Boolean(driveAppsScriptUrl));
  const [scriptUrlInput, setScriptUrlInput] = useState(driveAppsScriptUrl || '');
  const [newDriveUrl, setNewDriveUrl] = useState('');
  const [newDriveSubject, setNewDriveSubject] = useState<SubjectKey | ''>('');

  useEffect(() => {
    setScriptUrlInput(driveAppsScriptUrl || '');
  }, [driveAppsScriptUrl]);

  // Auto-refresh Google Drive materials silently when opening the tab if last sync > 15s ago
  const didMountSyncRef = useRef(false);
  useEffect(() => {
    if (didMountSyncRef.current) return;
    didMountSyncRef.current = true;
    if (driveFolders.length > 0 && !isDriveSyncing && onAutoSyncDriveFolders) {
      const ageMs = driveLastSyncAt ? Date.now() - driveLastSyncAt : Infinity;
      if (ageMs > 15000) {
        onAutoSyncDriveFolders();
      }
    }
  }, [driveFolders.length, driveLastSyncAt, isDriveSyncing, onAutoSyncDriveFolders]);

  const hasAppsScript = Boolean(driveAppsScriptUrl?.trim());
  const hasDriveConnection = hasAppsScript || !driveNeedsAuth || driveFolders.length > 0;

  // Create/rename folder UI
  const [folderFormOpen, setFolderFormOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [folderSubject, setFolderSubject] = useState<SubjectKey | ''>(subjectFilter || '');
  const [folderTaskNum, setFolderTaskNum] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Create material form
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<SubjectKey>(subjectFilter || 'math');
  const [kind, setKind] = useState<MaterialKind>('cheatsheet');
  const [url, setUrl] = useState('');
  const [content, setContent] = useState('');
  const [attachedFile, setAttachedFile] = useState<{
    dataUrl: string;
    name: string;
    size: number;
    mimeType: string;
  } | null>(null);

  // Drag & drop and modals
  const [dragMaterialId, setDragMaterialId] = useState<string | null>(null);
  const [dropFolderTarget, setDropFolderTarget] = useState<string | 'root' | null>(null);
  const [isExternalFileDrag, setIsExternalFileDrag] = useState(false);
  const [movingMaterialId, setMovingMaterialId] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<{ src: string; title: string } | null>(null);

  const directFileInputRef = useRef<HTMLInputElement>(null);
  const formFileInputRef = useRef<HTMLInputElement>(null);

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);

  // Build breadcrumb path from root -> currentFolderId
  const breadcrumbs = useMemo(() => {
    const chain: MaterialFolder[] = [];
    let cursorId: string | null = currentFolderId;
    const guard = new Set<string>();
    while (cursorId && !guard.has(cursorId)) {
      guard.add(cursorId);
      const f: MaterialFolder | undefined = folderMap.get(cursorId);
      if (!f) break;
      chain.unshift(f);
      cursorId = f.parentId;
    }
    return chain;
  }, [currentFolderId, folderMap]);

  const folderPathLabel = (folderId?: string | null): string => {
    if (!folderId) return 'Мой диск';
    const names: string[] = [];
    let cid: string | null | undefined = folderId;
    const guard = new Set<string>();
    while (cid && !guard.has(cid)) {
      guard.add(cid);
      const f: MaterialFolder | undefined = folderMap.get(cid);
      if (!f) break;
      names.unshift(f.name);
      cid = f.parentId;
    }
    return names.length ? `Мой диск / ${names.join(' / ')}` : 'Мой диск';
  };

  // Recursive count of materials inside a folder
  const countItemsInFolder = useMemo(() => {
    const cache = new Map<string, number>();
    const count = (fid: string): number => {
      if (cache.has(fid)) return cache.get(fid)!;
      const directFiles = materials.filter((m) => (m.folderId || null) === fid).length;
      const subFolders = folders.filter((f) => f.parentId === fid);
      const total = directFiles + subFolders.reduce((acc, sf) => acc + count(sf.id), 0);
      cache.set(fid, total);
      return total;
    };
    return count;
  }, [materials, folders]);

  const q = search.trim().toLowerCase();
  const isSearching = Boolean(q);

  const visibleFolders = useMemo(() => {
    return folders
      .filter((f) => {
        if (subjectFilter && f.subject && f.subject !== subjectFilter) return false;
        if (isSearching) {
          return (
            f.name.toLowerCase().includes(q) ||
            (f.taskNum || '').toLowerCase().includes(q)
          );
        }
        return (f.parentId || null) === (currentFolderId || null);
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [folders, subjectFilter, isSearching, q, currentFolderId]);

  const visibleMaterials = useMemo(() => {
    return materials.filter((m) => {
      if (subjectFilter && m.subject !== subjectFilter) return false;
      if (isSearching) {
        return (
          m.title.toLowerCase().includes(q) ||
          m.content.toLowerCase().includes(q) ||
          (m.fileName || '').toLowerCase().includes(q) ||
          (m.url || '').toLowerCase().includes(q)
        );
      }
      return (m.folderId || null) === (currentFolderId || null);
    });
  }, [materials, subjectFilter, isSearching, q, currentFolderId]);

  // Auto-aggregated items from Lessons
  const lessonMaterials = useMemo(() => {
    const out: {
      id: string;
      lesson: Lesson;
      subject: SubjectKey | null;
      kindLabel: string;
      title: string;
      subtitle: string;
      url?: string;
      noteText?: string;
    }[] = [];

    lessons.forEach((l) => {
      if (subjectFilter && !l.subjects.includes(subjectFilter)) return;
      const primarySubj = l.subjects[0] ?? null;

      if (l.link && isHttpUrl(l.link)) {
        out.push({
          id: `l_link_${l.id}`,
          lesson: l,
          subject: primarySubj,
          kindLabel: 'Видеоурок',
          title: l.title,
          subtitle: l.platform || 'Урок',
          url: l.link,
        });
      }

      (l.files || []).forEach((f, idx) => {
        if (!isHttpUrl(f.url)) return;
        out.push({
          id: `l_file_${l.id}_${idx}`,
          lesson: l,
          subject: primarySubj,
          kindLabel: fileTypeLabel(f.type),
          title: f.name || l.title,
          subtitle: `К уроку: ${l.title}`,
          url: f.url,
        });
      });

      if (l.notes && l.notes.trim()) {
        out.push({
          id: `l_note_${l.id}`,
          lesson: l,
          subject: primarySubj,
          kindLabel: 'Заметка',
          title: l.title,
          subtitle: 'Конспект урока',
          noteText: l.notes.trim(),
        });
      }
    });

    return out;
  }, [lessons, subjectFilter]);

  const filteredLessonMaterials = useMemo(() => {
    return lessonMaterials.filter((item) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        (item.noteText || '').toLowerCase().includes(q)
      );
    });
  }, [lessonMaterials, q]);

  const processLocalFiles = async (fileList: FileList | File[], targetFolderId: string | null) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    const currentFolder = targetFolderId ? folderMap.get(targetFolderId) : undefined;
    const defaultSubject: SubjectKey =
      currentFolder?.subject || subjectFilter || 'math';

    for (const file of files) {
      if (file.size > 3 * 1024 * 1024 && !file.type.startsWith('image/')) {
        onShowToast(
          `Файл «${file.name}» больше 3 МБ — для крупных файлов лучше прикрепить ссылку на облако`,
          { type: 'warning' }
        );
        continue;
      }
      try {
        const dataUrl = file.type.startsWith('image/')
          ? await compressImageFile(file, 1200, 0.82)
          : await readFileAsDataUrl(file);
        onAddMaterial({
          subject: defaultSubject,
          kind: 'file',
          title: file.name.replace(/\.[^.]+$/, '') || file.name,
          content: '',
          folderId: targetFolderId,
          fileDataUrl: dataUrl,
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type || 'application/octet-stream',
        });
      } catch {
        onShowToast(`Не удалось прочитать файл «${file.name}»`, { type: 'error' });
      }
    }
  };

  const handleAttachToForm = async (file: File) => {
    if (file.size > 3 * 1024 * 1024 && !file.type.startsWith('image/')) {
      onShowToast('Файл больше 3 МБ — укажите ссылку или сожмите его', { type: 'warning' });
      return;
    }
    try {
      const dataUrl = file.type.startsWith('image/')
        ? await compressImageFile(file, 1200, 0.82)
        : await readFileAsDataUrl(file);
      setAttachedFile({
        dataUrl,
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
      });
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, '') || file.name);
      }
      setKind('file');
    } catch {
      onShowToast('Не удалось прикрепить файл', { type: 'error' });
    }
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = folderName.trim();
    if (!trimmed) return;
    const currentFolder = currentFolderId ? folderMap.get(currentFolderId) : undefined;
    const subj = (folderSubject || currentFolder?.subject || undefined) as SubjectKey | undefined;
    onAddFolder({
      name: trimmed,
      parentId: currentFolderId,
      subject: subj,
      taskNum: folderTaskNum.trim() || undefined,
    });
    setFolderName('');
    setFolderTaskNum('');
    setFolderFormOpen(false);
  };

  const handleSubmitMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (url.trim() && !isHttpUrl(url.trim())) {
      onShowToast('Ссылка должна начинаться с http:// или https://', { type: 'warning' });
      return;
    }
    onAddMaterial({
      subject,
      kind,
      title: title.trim(),
      content: content.trim(),
      url: url.trim() || undefined,
      folderId: currentFolderId,
      fileDataUrl: attachedFile?.dataUrl,
      fileName: attachedFile?.name,
      fileSize: attachedFile?.size,
      mimeType: attachedFile?.mimeType,
    });
    setTitle('');
    setUrl('');
    setContent('');
    setAttachedFile(null);
    setFormOpen(false);
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onShowToast('Скопировано в буфер', { type: 'success' });
    } catch {
      onShowToast('Не удалось скопировать', { type: 'error' });
    }
  };

  const currentFolderObj = currentFolderId ? folderMap.get(currentFolderId) : undefined;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div data-tour="materials-drive" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-0 w-full flex-1 sm:min-w-[220px] sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск папок, файлов, шпаргалок…"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => onSubjectFilterChange(e.target.value as SubjectKey | '')}
            aria-label="Фильтр по предмету"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="">Все предметы</option>
            {SUBJECTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setSourceTab('drive')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                sourceTab === 'drive'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              Мой диск ({folders.length + materials.length})
            </button>
            <button
              type="button"
              onClick={() => setSourceTab('lessons')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                sourceTab === 'lessons'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              Из уроков ({filteredLessonMaterials.length})
            </button>
          </div>
        </div>

        {sourceTab === 'drive' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDrivePanelOpen((v) => !v);
                setFolderFormOpen(false);
                setFormOpen(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                drivePanelOpen
                  ? 'border-sky-400 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Cloud
                className={`h-4 w-4 ${
                  isDriveSyncing
                    ? 'animate-pulse text-sky-500'
                    : hasDriveConnection
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-sky-600 dark:text-sky-400'
                }`}
              />
              <span>Google Диск ({driveFolders.length})</span>
            </button>

            {driveFolders.length > 0 && (
              <button
                type="button"
                disabled={isDriveSyncing}
                onClick={onSyncDriveFolders}
                title="Проверить новые файлы на Google Диске"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-sky-600 dark:text-sky-400 ${isDriveSyncing ? 'animate-spin' : ''}`} />
                <span>{isDriveSyncing ? 'Обновление…' : 'Обновить'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setFolderSubject(currentFolderObj?.subject || subjectFilter || '');
                setFolderFormOpen((v) => !v);
                setFormOpen(false);
                setDrivePanelOpen(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FolderPlus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Новая папка</span>
            </button>

            <button
              type="button"
              onClick={() => directFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Upload className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <span>Загрузить файл</span>
            </button>
            <input
              ref={directFileInputRef}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files?.length) {
                  void processLocalFiles(e.target.files, currentFolderId);
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => {
                setSubject(currentFolderObj?.subject || subjectFilter || 'math');
                setFormOpen((v) => !v);
                setFolderFormOpen(false);
                setDrivePanelOpen(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap dark:bg-emerald-500 dark:text-slate-950"
            >
              <Plus className="h-4 w-4" />
              <span>Шпаргалка / ссылка</span>
            </button>
          </div>
        )}
      </div>

      {/* Drive Sync Diagnostic Banner */}
      {sourceTab === 'drive' && driveSyncError && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="leading-relaxed">{driveSyncError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setDrivePanelOpen(true);
              setAppsScriptOpen(true);
            }}
            className="shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100/70 dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-200"
          >
            Подключить Apps Script / доступ
          </button>
        </div>
      )}

      {/* Google Drive Sync & Folders Management Panel */}
      {sourceTab === 'drive' && drivePanelOpen && (
        <section className="space-y-4 rounded-xl border border-sky-200 bg-white p-3.5 sm:p-5 dark:border-sky-500/30 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                Синхронизация с Google Диском
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {hasAppsScript
                  ? `Подключён Apps Script${
                      driveLastSyncAt
                        ? ` · обновлено в ${new Date(driveLastSyncAt).toLocaleTimeString('ru-RU', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : ''
                    }`
                  : !driveNeedsAuth
                    ? `Подключён аккаунт: ${driveUserEmail || 'Google'}${
                        driveLastSyncAt
                          ? ` · обновлено в ${new Date(driveLastSyncAt).toLocaleTimeString('ru-RU', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : ''
                      }`
                    : `Работает напрямую по публичным ссылкам (без входа в Google)${
                        driveLastSyncAt
                          ? ` · обновлено в ${new Date(driveLastSyncAt).toLocaleTimeString('ru-RU', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : ''
                      }`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isDriveSyncing}
                onClick={onSyncDriveFolders}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isDriveSyncing ? 'animate-spin' : ''}`} />
                <span>{isDriveSyncing ? 'Синхронизация…' : 'Синхронизировать'}</span>
              </button>
              {!driveNeedsAuth && (
                <button
                  type="button"
                  onClick={onDisconnectGoogleDrive}
                  title="Выйти из аккаунта Google"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Выйти</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setDrivePanelOpen(false)}
                aria-label="Скрыть панель Google Диска"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Connected folders list */}
          <div className="space-y-2">
            {driveFolders.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 px-4 py-4 text-center text-xs text-slate-400 dark:border-slate-800">
                Пока нет привязанных папок Google Диска — добавьте ссылку ниже.
              </div>
            ) : (
              driveFolders.map((df, i) => (
                <div
                  key={df.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <Folder className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {df.label || `Папка Google Диска #${i + 1}`}
                      </div>
                      <div className="truncate font-mono text-[11px] text-slate-400">
                        {df.url}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <select
                      value={df.subject || ''}
                      onChange={(e) =>
                        onUpdateDriveFolderSource(df.id, {
                          subject: (e.target.value || undefined) as SubjectKey | undefined,
                        })
                      }
                      aria-label="Предмет папки"
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <option value="">Автопредмет</option>
                      {SUBJECTS.map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <a
                      href={df.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Открыть папку на Google Диске"
                      className="rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-sky-600 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onRemoveDriveFolderSource(df.id)}
                      title="Убрать папку из синхронизации"
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Add new Google Drive folder URL */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newDriveUrl.trim()) return;
              onAddDriveFolderSource(newDriveUrl.trim(), newDriveSubject || undefined);
              setNewDriveUrl('');
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="url"
              value={newDriveUrl}
              onChange={(e) => setNewDriveUrl(e.target.value)}
              placeholder="Вставьте ссылку на папку Google Диска (https://drive.google.com/drive/folders/…)…"
              className="h-9 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
            <select
              value={newDriveSubject}
              onChange={(e) => setNewDriveSubject(e.target.value as SubjectKey | '')}
              aria-label="Предмет новой папки"
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">Автопредмет</option>
              {SUBJECTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap dark:bg-slate-100 dark:text-slate-900"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Добавить папку</span>
            </button>
          </form>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Вставьте ссылку на любую папку Google Диска с доступом{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              «Все, у кого есть ссылка — Читатель»
            </strong>
            — все подпапки и файлы загрузятся автоматически, вход не нужен.
          </p>

          {/* Optional advanced OAuth / Apps Script for private folders */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60">
            <button
              type="button"
              onClick={() => setAppsScriptOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-medium text-slate-600 hover:bg-slate-100/70 dark:text-slate-300 dark:hover:bg-slate-900"
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>Дополнительно: закрытые папки (вход Google / Apps Script)</span>
              </span>
              {appsScriptOpen ? (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronRight className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {appsScriptOpen && (
              <div className="space-y-3 border-t border-slate-200 px-3.5 py-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                <ol className="list-inside list-decimal space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <li>
                    Нажмите <strong>«Скопировать код Apps Script»</strong> и вставьте в новый проект на{' '}
                    <span className="font-mono text-slate-700 dark:text-slate-200">script.google.com</span>.
                  </li>
                  <li>
                    Выберите <strong>Развернуть → Новое развёртывание → Веб-приложение</strong> и в пункте «Кто имеет доступ» укажите <strong>Все</strong>.
                  </li>
                  <li>
                    Вставьте полученный адрес <span className="font-mono">.../exec</span> ниже — содержимое любых ваших папок начнёт загружаться даже на GitHub Pages.
                  </li>
                </ol>
                <div className="flex flex-wrap items-center gap-2">
                  {driveNeedsAuth ? (
                    <GoogleSignInButton
                      onClick={onConnectGoogleDrive}
                      loading={isDriveSyncing}
                      label="Войти через Google (для закрытых папок)"
                    />
                  ) : (
                    <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Подключён аккаунт: {driveUserEmail || 'Google'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopy(buildDriveAppsScriptCode(driveFolders))}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Code2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Скопировать код Apps Script</span>
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onSaveDriveAppsScriptUrl(scriptUrlInput);
                  }}
                  className="flex flex-col gap-2 sm:flex-row"
                >
                  <input
                    type="url"
                    value={scriptUrlInput}
                    onChange={(e) => setScriptUrlInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/…/exec"
                    className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={isDriveSyncing}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap dark:bg-emerald-500 dark:text-slate-950"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isDriveSyncing ? 'animate-spin' : ''}`} />
                    <span>Сохранить и синхронизировать</span>
                  </button>
                  {hasAppsScript && (
                    <button
                      type="button"
                      onClick={() => {
                        setScriptUrlInput('');
                        onSaveDriveAppsScriptUrl('');
                      }}
                      className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      Очистить
                    </button>
                  )}
                </form>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Create Folder Form */}
      {sourceTab === 'drive' && folderFormOpen && (
        <form
          onSubmit={handleCreateFolder}
          className="space-y-3 rounded-xl border border-emerald-200 bg-white p-3.5 sm:p-5 dark:border-emerald-500/30 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              {currentFolderObj
                ? `Новая папка внутри «${currentFolderObj.name}»`
                : 'Новая папка на диске'}
            </h3>
            <button
              type="button"
              onClick={() => setFolderFormOpen(false)}
              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              type="text"
              required
              autoFocus
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder="Название папки (напр. Задание №13, Стереометрия)…"
              className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
            <select
              value={folderSubject}
              onChange={(e) => setFolderSubject(e.target.value as SubjectKey | '')}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">Любой предмет</option>
              {SUBJECTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={folderTaskNum}
              onChange={(e) => setFolderTaskNum(e.target.value)}
              placeholder="№ задания (напр. 13)"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-400">Шаблоны:</span>
              {QUICK_FOLDER_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setFolderName(preset);
                    const matchNum = preset.match(/№(\d+)/);
                    if (matchNum) setFolderTaskNum(matchNum[1]);
                  }}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFolderFormOpen(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                Создать папку
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Add Cheat Sheet / File / Link Form */}
      {sourceTab === 'drive' && formOpen && (
        <form
          onSubmit={handleSubmitMaterial}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Добавить в «{currentFolderObj ? currentFolderObj.name : 'Мой диск'}»
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Название (напр. Тригонометрическая окружность)…"
              className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value as SubjectKey)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
            >
              {SUBJECTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as MaterialKind)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="cheatsheet">Шпаргалка</option>
              <option value="note">Конспект</option>
              <option value="link">Ссылка / видео</option>
              <option value="file">Файл / фото</option>
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Ссылка на PDF, видео или документ (необязательно)…"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => formFileInputRef.current?.click()}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 text-xs font-medium text-slate-600 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
              >
                <Upload className="h-3.5 w-3.5" />
                <span className="truncate">
                  {attachedFile
                    ? `${attachedFile.name} (${formatBytes(attachedFile.size)})`
                    : 'Прикрепить файл / картинку с устройства'}
                </span>
              </button>
              {attachedFile && (
                <button
                  type="button"
                  onClick={() => setAttachedFile(null)}
                  aria-label="Убрать файл"
                  className="rounded-lg border border-slate-200 p-2 text-slate-400 hover:text-rose-600 dark:border-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <input
                ref={formFileInputRef}
                type="file"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleAttachToForm(file);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          <textarea
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Текст шпаргалки, формулы, алгоритмы, исключения…"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setAttachedFile(null);
              }}
              className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
            >
              Сохранить
            </button>
          </div>
        </form>
      )}

      {/* Google Drive Browser */}
      {sourceTab === 'drive' && (
        <div
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              setIsExternalFileDrag(true);
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setIsExternalFileDrag(false);
          }}
          onDrop={(e) => {
            if (e.dataTransfer.files?.length) {
              e.preventDefault();
              setIsExternalFileDrag(false);
              void processLocalFiles(e.dataTransfer.files, currentFolderId);
            }
          }}
          className={`winter-top-block space-y-5 rounded-xl border bg-white p-3.5 transition-colors sm:p-5 dark:bg-slate-900 ${
            isExternalFileDrag
              ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-500/5'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          {/* Breadcrumbs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <nav aria-label="Путь к папке" className="flex flex-wrap items-center gap-1 text-sm">
              <button
                type="button"
                onDragOver={(e) => {
                  if (dragMaterialId) {
                    e.preventDefault();
                    setDropFolderTarget('root');
                  }
                }}
                onDragLeave={() => {
                  if (dropFolderTarget === 'root') setDropFolderTarget(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragMaterialId) {
                    onMoveMaterialToFolder(dragMaterialId, null);
                    setDragMaterialId(null);
                    setDropFolderTarget(null);
                  }
                }}
                onClick={() => setCurrentFolderId(null)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold transition-colors ${
                  dropFolderTarget === 'root'
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : currentFolderId === null
                      ? 'text-slate-900 dark:text-slate-100'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <HardDrive className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>Мой диск</span>
              </button>

              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <div key={crumb.id} className="flex items-center gap-1">
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                    <button
                      type="button"
                      onDragOver={(e) => {
                        if (dragMaterialId) {
                          e.preventDefault();
                          setDropFolderTarget(crumb.id);
                        }
                      }}
                      onDragLeave={() => {
                        if (dropFolderTarget === crumb.id) setDropFolderTarget(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragMaterialId) {
                          onMoveMaterialToFolder(dragMaterialId, crumb.id);
                          setDragMaterialId(null);
                          setDropFolderTarget(null);
                        }
                      }}
                      onClick={() => setCurrentFolderId(crumb.id)}
                      className={`rounded-lg px-2 py-1 font-semibold transition-colors ${
                        dropFolderTarget === crumb.id
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : isLast
                            ? 'text-slate-900 dark:text-slate-100'
                            : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </div>
                );
              })}
            </nav>

            <span className="text-xs text-slate-400">
              {isSearching
                ? `Найдено: ${visibleFolders.length} пап. · ${visibleMaterials.length} мат.`
                : 'Можно перетаскивать файлы прямо в папки'}
            </span>
          </div>

          {/* Folders Section */}
          {visibleFolders.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Папки ({visibleFolders.length})
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {visibleFolders.map((folder) => {
                  const subj = getSubjectInfo(folder.subject);
                  const count = countItemsInFolder(folder.id);
                  const isRenaming = renamingFolderId === folder.id;
                  const isDropTarget = dropFolderTarget === folder.id;

                  return (
                    <div
                      key={folder.id}
                      onDragOver={(e) => {
                        if (dragMaterialId) {
                          e.preventDefault();
                          setDropFolderTarget(folder.id);
                        } else if (e.dataTransfer.types.includes('Files')) {
                          e.preventDefault();
                          e.stopPropagation();
                          setDropFolderTarget(folder.id);
                        }
                      }}
                      onDragLeave={() => {
                        if (dropFolderTarget === folder.id) setDropFolderTarget(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setDropFolderTarget(null);
                        if (dragMaterialId) {
                          onMoveMaterialToFolder(dragMaterialId, folder.id);
                          setDragMaterialId(null);
                        } else if (e.dataTransfer.files?.length) {
                          void processLocalFiles(e.dataTransfer.files, folder.id);
                        }
                      }}
                      onClick={() => {
                        if (!isRenaming) setCurrentFolderId(folder.id);
                      }}
                      style={
                        subj
                          ? ({ '--subj-color': subj.color } as CSSProperties)
                          : undefined
                      }
                      className={`subject-hover-card group relative flex cursor-pointer items-center justify-between gap-2 rounded-xl border bg-slate-50/70 px-3.5 py-3 dark:bg-slate-950/60 ${
                        isDropTarget
                          ? 'border-emerald-500 bg-emerald-50/60 ring-1 ring-emerald-500 dark:bg-emerald-500/10'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <Folder
                          className="h-5 w-5 shrink-0"
                          style={{ color: subj ? subj.color : '#64748b' }}
                        />
                        <div className="min-w-0 flex-1">
                          {isRenaming ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onRenameFolder(folder.id, renameValue);
                                setRenamingFolderId(null);
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center gap-1"
                            >
                              <input
                                type="text"
                                autoFocus
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onBlur={() => {
                                  if (renameValue.trim()) onRenameFolder(folder.id, renameValue);
                                  setRenamingFolderId(null);
                                }}
                                className="w-full rounded border border-emerald-500 bg-white px-2 py-0.5 text-xs font-semibold text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-slate-100"
                              />
                            </form>
                          ) : (
                            <>
                              <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {folder.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {folder.source === 'gdrive' && (
                                  <span className="font-semibold text-sky-600 dark:text-sky-400">
                                    Диск
                                  </span>
                                )}
                                {subj && (
                                  <span className="font-semibold" style={{ color: subj.color }}>
                                    {subj.short}
                                  </span>
                                )}
                                {folder.taskNum && (
                                  <span className="font-mono">№{folder.taskNum}</span>
                                )}
                                <span>·</span>
                                <span className="font-mono tabular-nums">{count} мат.</span>
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      {!isRenaming && (
                        <div
                          className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {folder.source === 'gdrive' && folder.driveUrl ? (
                            <a
                              href={folder.driveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Открыть папку на Google Диске"
                              className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-sky-600 dark:hover:bg-slate-800 dark:hover:text-sky-400"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingFolderId(folder.id);
                                  setRenameValue(folder.name);
                                }}
                                title="Переименовать папку"
                                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveFolder(folder.id)}
                                title="Удалить папку"
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Files / Materials inside current folder */}
          <div className="space-y-2.5">
            {(visibleFolders.length > 0 || visibleMaterials.length > 0) && (
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Файлы и шпаргалки ({visibleMaterials.length})
              </div>
            )}

            {visibleMaterials.length === 0 ? (
              currentFolderObj?.source === 'gdrive' && visibleFolders.length === 0 ? (
                <div className="space-y-3 rounded-xl border border-dashed border-sky-300 bg-sky-50/40 px-4 py-8 text-center sm:px-6 dark:border-sky-500/30 dark:bg-sky-950/20">
                  <Cloud className="mx-auto h-7 w-7 text-sky-600 dark:text-sky-400" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Содержимое папки «{currentFolderObj.name}» ещё не подгрузилось
                    </p>
                    <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {driveSyncError ||
                        'Нажмите «Синхронизировать» или откройте папку напрямую на Google Диске. Для автоматической загрузки файлов на сайте откройте доступ «Все, у кого есть ссылка — Читатель» либо подключите Apps Script (обязательно для GitHub Pages).'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      disabled={isDriveSyncing}
                      onClick={onSyncDriveFolders}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isDriveSyncing ? 'animate-spin' : ''}`} />
                      <span>{isDriveSyncing ? 'Синхронизация…' : 'Синхронизировать'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDrivePanelOpen(true);
                        setAppsScriptOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Code2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                      <span>Настроить Apps Script</span>
                    </button>
                    {currentFolderObj.driveUrl && isHttpUrl(currentFolderObj.driveUrl) && (
                      <a
                        href={currentFolderObj.driveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3.5 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-50 dark:border-sky-500/40 dark:bg-slate-900 dark:text-sky-300"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Открыть на Google Диске</span>
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 px-4 py-8 text-center sm:px-6 sm:py-10 dark:border-slate-700 dark:bg-slate-950/40">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    {visibleFolders.length === 0
                      ? 'В этой папке пока пусто'
                      : 'Здесь пока нет отдельных файлов — откройте папку выше или загрузите файл'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Перетащите файлы с компьютера сюда, нажмите «Загрузить файл» или добавьте шпаргалку.
                  </p>
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {visibleMaterials.map((m) => {
                  const subj = getSubjectInfo(m.subject);
                  const isDriveItem = m.source === 'gdrive';
                  const previewSrc =
                    m.fileDataUrl ||
                    (m.thumbnailUrl && m.mimeType?.startsWith('image/') ? m.thumbnailUrl : undefined);
                  const isImage = Boolean(
                    previewSrc &&
                      (m.mimeType?.startsWith('image/') ||
                        previewSrc.startsWith('data:image/'))
                  );
                  const isMovingThis = movingMaterialId === m.id;
                  const typeLabel =
                    driveMimeLabel(m.mimeType) || KIND_LABELS[m.kind] || 'Материал';

                  return (
                    <div
                      key={m.id}
                      draggable={!isDriveItem}
                      onDragStart={() => {
                        if (!isDriveItem) setDragMaterialId(m.id);
                      }}
                      onDragEnd={() => {
                        setDragMaterialId(null);
                        setDropFolderTarget(null);
                      }}
                      style={
                        subj
                          ? ({ '--subj-color': subj.color } as CSSProperties)
                          : undefined
                      }
                      className={`subject-hover-card flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950/50 ${
                        dragMaterialId === m.id ? 'opacity-50' : ''
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <div className="mt-0.5 shrink-0 text-slate-400">
                              {isImage ? (
                                <FileImage className="h-4 w-4 text-indigo-500" />
                              ) : isDriveItem ? (
                                <Cloud className="h-4 w-4 text-sky-500" />
                              ) : m.fileDataUrl ? (
                                <FileIcon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                              ) : m.url ? (
                                <Link2 className="h-4 w-4" />
                              ) : (
                                <FileText className="h-4 w-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                                {subj && (
                                  <span className="font-semibold" style={{ color: subj.color }}>
                                    {subj.label}
                                  </span>
                                )}
                                <span>·</span>
                                <span>{typeLabel}</span>
                                {m.fileSize && (
                                  <>
                                    <span>·</span>
                                    <span className="font-mono tabular-nums">
                                      {formatBytes(m.fileSize)}
                                    </span>
                                  </>
                                )}
                                {isSearching && (
                                  <>
                                    <span>·</span>
                                    <span className="text-slate-400">
                                      {folderPathLabel(m.folderId)}
                                    </span>
                                  </>
                                )}
                              </div>
                              <h3 className="mt-0.5 truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                                {m.title}
                              </h3>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {!isDriveItem && folders.some((f) => f.source !== 'gdrive') && (
                              <button
                                type="button"
                                onClick={() =>
                                  setMovingMaterialId(isMovingThis ? null : m.id)
                                }
                                title="Переместить в папку"
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                <FolderInput className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {m.content && (
                              <button
                                type="button"
                                onClick={() => void handleCopy(m.content)}
                                title="Скопировать текст"
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {m.fileDataUrl && (
                              <a
                                href={m.fileDataUrl}
                                download={m.fileName || `${m.title}.bin`}
                                title="Скачать файл"
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800 dark:hover:text-emerald-400"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </a>
                            )}
                            {m.url && isHttpUrl(m.url) && (
                              <a
                                href={m.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={isDriveItem ? 'Открыть на Google Диске' : 'Открыть ссылку'}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800 dark:hover:text-emerald-400"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                            {!isDriveItem && (
                              <button
                                type="button"
                                onClick={() => onRemoveMaterial(m.id)}
                                aria-label="Удалить материал"
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Move to folder inline selector */}
                        {isMovingThis && !isDriveItem && (
                          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs dark:border-slate-800 dark:bg-slate-900">
                            <span className="shrink-0 font-medium text-slate-500">В папку:</span>
                            <select
                              value={m.folderId || ''}
                              onChange={(e) => {
                                onMoveMaterialToFolder(m.id, e.target.value || null);
                                setMovingMaterialId(null);
                              }}
                              className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            >
                              <option value="">Мой диск (корень)</option>
                              {folders
                                .filter((f) => f.source !== 'gdrive')
                                .map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.name}
                                  </option>
                                ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => setMovingMaterialId(null)}
                              className="text-slate-400 hover:text-slate-700"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}

                        {/* Image thumbnail */}
                        {isImage && previewSrc && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewImage({ src: previewSrc, title: m.title })
                            }
                            className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
                          >
                            <img
                              src={previewSrc}
                              alt={m.title}
                              referrerPolicy="no-referrer"
                              className="max-h-48 w-full object-contain"
                            />
                          </button>
                        )}

                        {m.content && (
                          <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 font-sans text-xs leading-relaxed text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                            {m.content}
                          </pre>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Auto-aggregated Materials from Lessons */}
      {sourceTab === 'lessons' && (
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Материалы и заметки из уроков
            </h2>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {filteredLessonMaterials.length}
            </span>
          </div>

          {filteredLessonMaterials.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Ссылки на видео, файлы и заметки из ваших уроков будут автоматически собираться здесь.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredLessonMaterials.map((item) => {
                const subj = getSubjectInfo(item.subject);
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div className="mt-0.5 text-slate-400">
                        {item.url ? <Link2 className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                          {subj && (
                            <span className="font-semibold" style={{ color: subj.color }}>
                              {subj.label}
                            </span>
                          )}
                          <span>·</span>
                          <span>{item.kindLabel}</span>
                          <span>·</span>
                          <span className="truncate">{item.subtitle}</span>
                        </div>
                        <div className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </div>
                        {item.noteText && (
                          <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                            {item.noteText}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenLessonDetail(item.lesson)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        К уроку
                      </button>
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                        >
                          <span>Открыть</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Lightbox Image Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-2.5 sm:p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative max-h-[92dvh] max-w-[95vw] overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-2.5 sm:max-w-4xl sm:p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-4 px-1">
              <span className="truncate text-sm font-semibold text-slate-100">
                {previewImage.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label="Закрыть просмотр"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={previewImage.src}
              alt={previewImage.title}
              referrerPolicy="no-referrer"
              className="max-h-[75dvh] w-auto rounded-lg object-contain sm:max-h-[80vh]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
