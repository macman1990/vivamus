import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Check,
  Copy,
  Database,
  Download,
  FolderArchive,
  Globe,
  HardDrive,
  KeyRound,
  MapPin,
  Moon,
  Network,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, getAuthHeaders } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { formatDateLocalized, tr } from '../lib/formatters';

interface LicenseValidation {
  valid: boolean;
  mode: 'OFFLINE_STANDALONE' | 'OFFLINE_SIGNED' | 'ONLINE_SERVER';
  status: string;
  tier: string;
  deviceId: string;
  licenseKeyMasked: string | null;
  expiresAt: string | null;
  maxEmployees: number | null;
  offlineReady: boolean;
  licenseServerConfigured: boolean;
  message: string;
}

interface SystemData {
  company: {
    id: number;
    name: string;
    nameAr?: string | null;
    subscriptionTier: string;
    licenseStatus: string;
    isDemoData: boolean;
  };
  companies: Array<{
    id: number;
    name: string;
    nameAr?: string | null;
    slug: string;
    subscriptionTier: string;
    licenseStatus: string;
    timezone: string;
    isDemoData: boolean;
  }>;
  databaseEngine?: 'sqlite' | 'postgresql';
  licenseServerConfigured: boolean;
  licenseValidation?: LicenseValidation | null;
}

interface BackupMeta {
  fileName: string;
  engine: 'sqlite' | 'postgresql';
  format: 'sqlite_db' | 'pg_dump_sql' | 'pg_json_snapshot';
  createdAt: string;
  sizeBytes: number;
  sha256: string;
  integrityOk: boolean;
  label: string;
}

interface BackupsResponse {
  summary: {
    backupDir: string;
    intervalHours: number;
    retentionCount: number;
    totalBackups: number;
    latestBackup: BackupMeta | null;
    lastAutoBackupError: string | null;
  };
  backups: BackupMeta[];
}

interface GeofencePolicy {
  enabled: boolean;
  enforceStrict: boolean;
  centerLat: number | null;
  centerLng: number | null;
  radiusMeters: number;
  maxAccuracyMeters: number;
  allowKioskWithoutGps: boolean;
}

interface ZKTecoDevice {
  id: string;
  name: string;
  ip: string;
  port: number;
  commKeyConfigured: boolean;
  syncMode: 'MANUAL_IMPORT' | 'LAN_AGENT';
  enabled: boolean;
  lastCheckedAt: string | null;
  lastTcpReachable: boolean | null;
  lastStatus: 'UNTESTED' | 'SDK_BRIDGE_REQUIRED' | 'DEVICE_UNREACHABLE';
  lastMessage: string | null;
}

interface ElectronServerConfig {
  mode: 'STANDALONE' | 'LAN_CLIENT';
  serverUrl: string;
}

interface VivamusDesktopBridge {
  getVersion?: () => Promise<string>;
  getServerConfig?: () => Promise<ElectronServerConfig>;
  setServerConfig?: (
    cfg: ElectronServerConfig,
  ) => Promise<ElectronServerConfig | { config: ElectronServerConfig; targetUrl: string }>;
  testServerConnection?: (url: string) => Promise<{ ok: boolean; status?: number; error?: string; health?: Record<string, unknown> }>;
}

function getDesktopBridge(): VivamusDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { vivamusDesktop?: VivamusDesktopBridge };
  return w.vivamusDesktop ?? null;
}

export function SystemSettingsPage({ onRefreshProfile }: { onRefreshProfile: () => void }) {
  const { lang, setLang, theme, setTheme } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [licenseInput, setLicenseInput] = useState('');
  const [copiedDevice, setCopiedDevice] = useState(false);

  // Electron LAN client state
  const desktopBridge = getDesktopBridge();
  const [lanConfig, setLanConfig] = useState<ElectronServerConfig>({ mode: 'STANDALONE', serverUrl: '' });
  const [lanTestMsg, setLanTestMsg] = useState('');
  const [lanTesting, setLanTesting] = useState(false);

  useEffect(() => {
    desktopBridge?.getServerConfig?.().then((cfg) => {
      if (cfg) setLanConfig(cfg);
    }).catch(() => {});
  }, [desktopBridge]);

  // Geofence form state
  const [geoForm, setGeoForm] = useState<GeofencePolicy>({
    enabled: false,
    enforceStrict: false,
    centerLat: null,
    centerLng: null,
    radiusMeters: 200,
    maxAccuracyMeters: 250,
    allowKioskWithoutGps: true,
  });

  // ZKTeco state
  const [zkName, setZkName] = useState('');
  const [zkIp, setZkIp] = useState('');
  const [zkPort, setZkPort] = useState(4370);
  const [zkSyncMode, setZkSyncMode] = useState<'MANUAL_IMPORT' | 'LAN_AGENT'>('MANUAL_IMPORT');
  const [zkLogDeviceId, setZkLogDeviceId] = useState('');
  const [zkLogText, setZkLogText] = useState('');
  const [restoreCandidate, setRestoreCandidate] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['system-settings'],
    queryFn: () => apiFetch<SystemData>('/api/settings/system'),
  });

  const { data: backupsData, refetch: refetchBackups } = useQuery({
    queryKey: ['admin-backups'],
    queryFn: () => apiFetch<BackupsResponse>('/api/admin/backups'),
  });

  const { data: geoData } = useQuery({
    queryKey: ['geofence-policy'],
    queryFn: () => apiFetch<{ policy: GeofencePolicy }>('/api/settings/geofence'),
  });

  useEffect(() => {
    if (geoData?.policy) {
      setGeoForm(geoData.policy);
    }
  }, [geoData]);

  const { data: zkData } = useQuery({
    queryKey: ['zkteco-devices'],
    queryFn: () => apiFetch<{ devices: ZKTecoDevice[] }>('/api/integrations/zkteco/devices'),
  });

  useEffect(() => {
    if (zkData?.devices?.length && !zkLogDeviceId) {
      setZkLogDeviceId(zkData.devices[0]!.id);
    }
  }, [zkData, zkLogDeviceId]);

  const seedDemo = useMutation({
    mutationFn: () => apiFetch('/api/admin/seed-demo', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      setErrorMsg('');
      setNotice(tr(lang, 'Sample Vivamus demo employees & attendance seeded.', 'تم تحميل البيانات التجريبية النموذجية بنجاح.'));
    },
    onError: (err: Error) => {
      setNotice('');
      setErrorMsg(err.message);
    },
  });

  const purgeDemo = useMutation({
    mutationFn: () => apiFetch('/api/admin/purge-demo', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      setErrorMsg('');
      setNotice(tr(lang, 'All demo records removed. System is clean for production operation.', 'تم حذف جميع البيانات التجريبية وتجهيز النظام للتشغيل الفعلي.'));
    },
    onError: (err: Error) => {
      setNotice('');
      setErrorMsg(err.message);
    },
  });

  const switchCompany = useMutation({
    mutationFn: (companyId: number) =>
      apiFetch('/api/companies/switch', { method: 'POST', body: JSON.stringify({ companyId }) }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onRefreshProfile();
      setErrorMsg('');
      setNotice(tr(lang, 'Active company tenant switched.', 'تم التبديل إلى حساب الشركة المحدد.'));
    },
    onError: (err: Error) => {
      setNotice('');
      setErrorMsg(err.message);
    },
  });

  const verifyLicense = useMutation({
    mutationFn: () => apiFetch<{ ok: boolean; licenseValidation: LicenseValidation }>('/api/settings/license/verify', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['system-settings'] });
      setErrorMsg('');
      setNotice(tr(lang, 'Offline license check completed successfully.', 'تم التحقق من الترخيص محلياً بنجاح دون الحاجة للإنترنت.'));
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
    },
  });

  const activateSignedKey = useMutation({
    mutationFn: (payload: { mode: 'STANDALONE' | 'SIGNED_KEY'; licenseKey?: string }) =>
      apiFetch<{ ok: boolean; licenseValidation: LicenseValidation }>('/api/settings/license/activate', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['system-settings'] });
      setErrorMsg('');
      setLicenseInput('');
      setNotice(
        vars.mode === 'STANDALONE'
          ? tr(lang, 'Switched to Offline Standalone Single-PC license mode.', 'تم التفعيل بوضع الترخيص المحلي المستقل للجهاز الواحد.')
          : tr(lang, 'Offline signed license key activated successfully.', 'تم تفعيل مفتاح الترخيص الموقّع محلياً بنجاح.'),
      );
    },
    onError: (err: Error) => {
      setNotice('');
      setErrorMsg(err.message);
    },
  });

  const runBackup = useMutation({
    mutationFn: () => apiFetch<{ backup: BackupMeta }>('/api/admin/backups/run', { method: 'POST', body: JSON.stringify({ label: 'manual' }) }),
    onSuccess: (res) => {
      refetchBackups();
      setErrorMsg('');
      setNotice(
        tr(
          lang,
          `System backup created: ${res.backup.fileName} (${Math.round(res.backup.sizeBytes / 1024)} KB).`,
          `تم إنشاء نسخة احتياطية كاملة: ${res.backup.fileName}.`,
        ),
      );
    },
    onError: (err: Error) => {
      setNotice('');
      setErrorMsg(err.message);
    },
  });

  const verifyBackupMut = useMutation({
    mutationFn: (fileName: string) =>
      apiFetch<{
        verification: { valid: boolean; sha256Matches: boolean; integrityOk: boolean; details: string };
      }>('/api/admin/backups/verify', {
        method: 'POST',
        body: JSON.stringify({ fileName }),
      }),
    onSuccess: (res, fileName) => {
      setErrorMsg('');
      setNotice(`${fileName}: ${res.verification.details}`);
    },
    onError: (err: Error) => {
      setNotice('');
      setErrorMsg(err.message);
    },
  });

  const restoreBackupMut = useMutation({
    mutationFn: (fileName: string) =>
      apiFetch<{ restored: boolean; safetyBackupFile: string }>('/api/admin/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ fileName }),
      }),
    onSuccess: (res) => {
      setRestoreCandidate(null);
      queryClient.invalidateQueries();
      refetchBackups();
      setErrorMsg('');
      setNotice(
        tr(
          lang,
          `Database restored cleanly. Rollback snapshot saved as ${res.safetyBackupFile}.`,
          `تمت استعادة قاعدة البيانات بنجاح مع حفظ نسخة أمان (${res.safetyBackupFile}).`,
        ),
      );
    },
    onError: (err: Error) => {
      setRestoreCandidate(null);
      setNotice('');
      setErrorMsg(err.message);
    },
  });

  const saveGeofenceMut = useMutation({
    mutationFn: () =>
      apiFetch<{ policy: GeofencePolicy }>('/api/settings/geofence', {
        method: 'PATCH',
        body: JSON.stringify(geoForm),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['geofence-policy'] });
      queryClient.invalidateQueries({ queryKey: ['geofence-status'] });
      setErrorMsg('');
      setNotice(tr(lang, 'Office GPS geofencing policy saved.', 'تم حفظ سياسة النطاق الجغرافي (GPS) بنجاح.'));
    },
    onError: (err: Error) => {
      setNotice('');
      setErrorMsg(err.message);
    },
  });

  const saveZkDeviceMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/integrations/zkteco/devices', {
        method: 'POST',
        body: JSON.stringify({
          name: zkName,
          ip: zkIp,
          port: zkPort,
          syncMode: zkSyncMode,
          enabled: true,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['zkteco-devices'] });
      setZkName('');
      setZkIp('');
      setZkPort(4370);
      setErrorMsg('');
      setNotice(tr(lang, 'ZKTeco device saved.', 'تم حفظ جهاز البصمة ZKTeco بنجاح.'));
    },
    onError: (err: Error) => {
      setNotice('');
      setErrorMsg(err.message);
    },
  });

  const testZkMut = useMutation({
    mutationFn: (deviceId: string) =>
      apiFetch<{ test: { reachable: boolean; message: string } }>('/api/integrations/zkteco/test', {
        method: 'POST',
        body: JSON.stringify({ deviceId }),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['zkteco-devices'] });
      setErrorMsg('');
      setNotice(res.test.message);
    },
    onError: (err: Error) => {
      setNotice('');
      setErrorMsg(err.message);
    },
  });

  const deleteZkMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/integrations/zkteco/devices/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['zkteco-devices'] });
    },
  });

  const importZkLogsMut = useMutation({
    mutationFn: async () => {
      const trimmed = zkLogText.trim();
      if (!trimmed) throw new Error(tr(lang, 'Paste ZKTeco JSON or CSV lines first.', 'الصق سطور سجلات الحضور أولاً.'));
      let parsedLogs: Array<{ eventId: string; employeeCode: string; timestampIso: string; action?: 'CHECK_IN' | 'CHECK_OUT'; punchState?: string | number }> = [];
      if (trimmed.startsWith('[')) {
        parsedLogs = JSON.parse(trimmed);
      } else {
        // CSV / tab lines: eventId,employeeCode,timestampIso,punchState
        parsedLogs = trimmed
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line, i) => {
            const cols = line.split(/[,\t]/).map((c) => c.trim());
            const [c0, c1, c2, c3] = cols;
            return {
              eventId: c0 || `row-${Date.now()}-${i}`,
              employeeCode: c1 || '',
              timestampIso: c2 ? new Date(c2).toISOString() : '',
              punchState: c3 ?? '0',
            };
          });
      }
      return apiFetch<{
        importedCount: number;
        deduplicatedCount: number;
        skippedCount: number;
        failedCount: number;
      }>('/api/integrations/zkteco/import', {
        method: 'POST',
        body: JSON.stringify({
          deviceId: zkLogDeviceId,
          logs: parsedLogs,
        }),
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['attendance-history'] });
      queryClient.invalidateQueries({ queryKey: ['live-attendance'] });
      setErrorMsg('');
      setZkLogText('');
      setNotice(
        tr(
          lang,
          `ZKTeco import: ${res.importedCount} imported, ${res.deduplicatedCount} deduplicated, ${res.failedCount} failed.`,
          `نتيجة استيراد البصمة: ${res.importedCount} مستورد، ${res.deduplicatedCount} مكرر، ${res.failedCount} فاشل.`,
        ),
      );
    },
    onError: (err: Error) => {
      setNotice('');
      setErrorMsg(err.message);
    },
  });

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg(tr(lang, 'Geolocation is unsupported in this browser.', 'المتصفح لا يدعم تحديد الموقع.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoForm((prev) => ({
          ...prev,
          centerLat: Number(pos.coords.latitude.toFixed(6)),
          centerLng: Number(pos.coords.longitude.toFixed(6)),
        }));
      },
      (err) => {
        setErrorMsg(err.message || tr(lang, 'Unable to read current GPS coordinates.', 'تعذر قراءة الإحداثيات الحالية.'));
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleCopyDeviceId = async () => {
    const id = data?.licenseValidation?.deviceId;
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      setCopiedDevice(true);
      setTimeout(() => setCopiedDevice(false), 2000);
    } catch {
      // Clipboard optional
    }
  };

  const handleDownloadBackup = async () => {
    const backup = await apiFetch<Record<string, unknown>>('/api/admin/backup');
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vivamus-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(tr(lang, 'Full company database backup downloaded.', 'تم تنزيل النسخة الاحتياطية الكاملة لقاعدة البيانات.'));
  };

  const handleDownloadArchive = async (fileName: string) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/backups/download/${encodeURIComponent(fileName)}`, {
        headers,
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const handleDownloadSourceZip = async () => {
    setNotice('');
    setErrorMsg('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/downloads/source-zip', {
        headers,
        credentials: 'include',
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error || `Download failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vivamus-attendance-source.zip';
      a.click();
      URL.revokeObjectURL(url);
      setNotice(tr(lang, 'Source code package downloaded.', 'تم تنزيل حزمة الشيفرة المصدرية بنجاح.'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr(lang, 'Download failed', 'فشل تنزيل الحزمة'));
    }
  };

  const handleTestLanServer = async () => {
    if (!desktopBridge?.testServerConnection) return;
    setLanTesting(true);
    setLanTestMsg('');
    try {
      const res = await desktopBridge.testServerConnection(lanConfig.serverUrl);
      if (res.ok) {
        setLanTestMsg(tr(lang, `Connected cleanly (HTTP ${res.status}). Ready to save.`, `اتصال ناجح (HTTP ${res.status}).`));
      } else {
        setLanTestMsg(res.error || tr(lang, 'Connection failed', 'فشل الاتصال بالخادم'));
      }
    } catch (err) {
      setLanTestMsg(err instanceof Error ? err.message : 'Test failed');
    } finally {
      setLanTesting(false);
    }
  };

  const handleSaveLanConfig = async () => {
    if (!desktopBridge?.setServerConfig) return;
    try {
      const res = await desktopBridge.setServerConfig(lanConfig);
      const saved = 'config' in res ? res.config : res;
      setLanConfig(saved);
      setNotice(tr(lang, 'Desktop connection configuration updated.', 'تم تحديث إعداد اتصال تطبيق سطح المكتب بالخادم المركزي.'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update desktop mode');
    }
  };

  const dbEngineLabel = data?.databaseEngine === 'sqlite'
    ? tr(lang, 'Standalone Local SQLite (Offline Ready)', 'قاعدة بيانات SQLite محلية مستقلة (يعمل دون إنترنت)')
    : tr(lang, 'Central PostgreSQL Database', 'قاعدة بيانات PostgreSQL المركزية');

  const lic = data?.licenseValidation;
  const licenseModeLabel =
    lic?.mode === 'ONLINE_SERVER'
      ? tr(lang, 'Central Server Sync', 'مزامنة خادم مركزي')
      : lic?.mode === 'OFFLINE_SIGNED'
        ? tr(lang, 'Signed Offline Certificate', 'شهادة ترخيص موقعة دون إنترنت')
        : tr(lang, 'Offline Standalone (Single PC)', 'ترخيص محلي مستقل (جهاز واحد)');

  return (
    <div className="max-w-4xl space-y-6">
      {notice && (
        <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-700 dark:text-blue-300">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Theme & Language Preferences */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h3 className="text-sm font-semibold">{tr(lang, 'Display Theme & Language', 'المظهر ولغة التطبيق')}</h3>
        <div className="grid sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-2 text-slate-600 dark:text-slate-300">{dict.common.theme}</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`flex-1 py-2 px-3 rounded-lg border flex items-center justify-center gap-2 font-medium transition-colors ${
                  theme === 'light'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>{dict.common.lightMode}</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`flex-1 py-2 px-3 rounded-lg border flex items-center justify-center gap-2 font-medium transition-colors ${
                  theme === 'dark'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>{dict.common.darkMode}</span>
              </button>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-2 text-slate-600 dark:text-slate-300">{dict.common.language}</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`flex-1 py-2 px-3 rounded-lg border flex items-center justify-center gap-2 font-medium transition-colors ${
                  lang === 'en'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>English (LTR)</span>
              </button>
              <button
                type="button"
                onClick={() => setLang('ar')}
                className={`flex-1 py-2 px-3 rounded-lg border flex items-center justify-center gap-2 font-medium transition-colors ${
                  lang === 'ar'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>العربية (RTL)</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Electron Desktop Central LAN Client Configurator (Visible only inside Desktop app) */}
      {desktopBridge?.getServerConfig && (
        <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <Network className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-semibold">
              {tr(lang, 'Desktop Connection Mode (Standalone vs Central LAN Server)', 'وضع اتصال تطبيق سطح المكتب (محلي أو خادم شبكة محلية)')}
            </h3>
          </div>
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <select
              value={lanConfig.mode}
              onChange={(e) => setLanConfig((prev) => ({ ...prev, mode: e.target.value as 'STANDALONE' | 'LAN_CLIENT' }))}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
            >
              <option value="STANDALONE">{tr(lang, 'Standalone Local Database', 'قاعدة محلية مستقلة')}</option>
              <option value="LAN_CLIENT">{tr(lang, 'Connect to Central LAN Server', 'اتصال بالخادم المركزي')}</option>
            </select>
            <input
              type="url"
              dir="ltr"
              disabled={lanConfig.mode === 'STANDALONE'}
              value={lanConfig.serverUrl}
              onChange={(e) => setLanConfig((prev) => ({ ...prev, serverUrl: e.target.value }))}
              placeholder="https://192.168.1.50:3000"
              className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-mono disabled:opacity-50"
            />
          </div>
          {lanTestMsg && <div className="text-xs text-blue-600 dark:text-blue-400">{lanTestMsg}</div>}
          <div className="flex flex-wrap gap-2">
            {lanConfig.mode === 'LAN_CLIENT' && (
              <button
                type="button"
                onClick={handleTestLanServer}
                disabled={lanTesting || !lanConfig.serverUrl.trim()}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                {lanTesting ? dict.common.loading : tr(lang, 'Test LAN Health', 'اختبار الاتصال بالخادم')}
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveLanConfig}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
            >
              {tr(lang, 'Save & Switch Desktop Mode', 'حفظ وتطبيق الوضع')}
            </button>
          </div>
        </div>
      )}

      {/* Database & Automated WAL Backups */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-semibold">{dbEngineLabel}</h3>
          </div>
          <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
            {data?.databaseEngine === 'sqlite' ? 'SQLite' : 'PostgreSQL'}
          </span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr(
            lang,
            'Automated WAL-safe backups run periodically with SHA-256 verification and retention pruning. You can also trigger, verify in an isolated sandbox, download, or safely restore backups below.',
            'تعمل النسخ الاحتياطية الآلية بشكل دوري مع التحقق عبر SHA-256 وفحص السلامة، كما يمكنك إنشاء نسخة فورية أو التحقق منها أو استعادتها بأمان.',
          )}
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => runBackup.mutate()}
            disabled={runBackup.isPending}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>{runBackup.isPending ? dict.common.loading : tr(lang, 'Create System Backup Now', 'إنشاء نسخة احتياطية الآن')}</span>
          </button>
          <button
            onClick={handleDownloadBackup}
            className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Export Company Backup (.json)', 'تصدير نسخة احتياطية (.json)')}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadSourceZip}
            className="px-4 py-2 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 bg-blue-50/50 dark:bg-blue-950/30 hover:bg-blue-100/70 dark:hover:bg-blue-900/40 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <FolderArchive className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Download Complete Source Code (.zip)', 'تنزيل الشيفرة المصدرية الكاملة (.zip)')}</span>
          </button>
          <button
            onClick={() => seedDemo.mutate()}
            disabled={seedDemo.isPending}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {tr(lang, 'Load Demo Data (Evaluation)', 'تحميل البيانات التجريبية')}
          </button>
          <button
            onClick={() => purgeDemo.mutate()}
            disabled={purgeDemo.isPending}
            className="px-4 py-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Purge Demo Data for Production', 'حذف البيانات التجريبية للإنتاج')}</span>
          </button>
        </div>

        {/* Backup Archives Table */}
        <div className="pt-2 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {tr(lang, 'Recent System Backups', 'سجل النسخ الاحتياطية للنظام')} ({backupsData?.backups?.length ?? 0})
            </span>
            {backupsData?.summary && (
              <span className="font-mono">
                {tr(lang, 'Schedule:', 'الجدولة:')} {backupsData.summary.intervalHours}h · {tr(lang, 'Retention:', 'الاحتفاظ:')} {backupsData.summary.retentionCount}
              </span>
            )}
          </div>
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
            {(backupsData?.backups ?? []).length === 0 ? (
              <div className="p-4 text-xs text-slate-400">
                {tr(lang, 'No backup archives recorded yet.', 'لا توجد نسخ احتياطية محفوظة بعد.')}
              </div>
            ) : (
              backupsData!.backups.slice(0, 8).map((b) => (
                <div key={b.fileName} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-mono font-medium">{b.fileName}</div>
                    <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                      {formatDateLocalized(b.createdAt.slice(0, 10), lang)} · {Math.max(1, Math.round(b.sizeBytes / 1024))} KB · SHA-256: <span className="font-mono">{b.sha256.slice(0, 12)}…</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-medium ${b.integrityOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}`}>
                      {b.integrityOk ? tr(lang, 'Verified', 'سليم') : tr(lang, 'Warning', 'تحذير')}
                    </span>
                    <button
                      type="button"
                      onClick={() => verifyBackupMut.mutate(b.fileName)}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {tr(lang, 'Verify', 'فحص')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadArchive(b.fileName)}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {tr(lang, 'Download', 'تنزيل')}
                    </button>
                    {data?.databaseEngine === 'sqlite' && b.format === 'sqlite_db' && (
                      <button
                        type="button"
                        onClick={() => setRestoreCandidate(b.fileName)}
                        className="px-2.5 py-1 rounded border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{tr(lang, 'Restore', 'استعادة')}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
          {restoreCandidate && (
            <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-amber-900 dark:text-amber-200">
                {tr(
                  lang,
                  `Confirm restore from ${restoreCandidate}? A pre-restore safety snapshot of your current live database will be saved first.`,
                  `تأكيد استعادة النسخة ${restoreCandidate}؟ سيتم حفظ نسخة أمان من البيانات الحالية أولاً قبل التبديل.`,
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => restoreBackupMut.mutate(restoreCandidate)}
                  disabled={restoreBackupMut.isPending}
                  className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-medium"
                >
                  {restoreBackupMut.isPending ? dict.common.loading : tr(lang, 'Confirm Restore', 'تأكيد الاستعادة')}
                </button>
                <button
                  type="button"
                  onClick={() => setRestoreCandidate(null)}
                  className="px-3 py-1.5 rounded border border-amber-300 dark:border-amber-700"
                >
                  {dict.common.cancel}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Office GPS Geofencing Policy */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-semibold">{tr(lang, 'Office GPS Geofencing (Mobile PWA)', 'سياسة النطاق الجغرافي (GPS للهواتف)')}</h3>
          </div>
          <button
            type="button"
            onClick={handleUseCurrentGps}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {tr(lang, 'Use Current GPS Location', 'استخدام موقعي الحالي')}
          </button>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr(
            lang,
            'Optional Haversine distance verification for employee mobile check-ins. Browser geolocation on LAN requires HTTPS with a trusted certificate and can be spoofed at OS level; soft warning mode is recommended unless HTTPS is deployed.',
            'تحقق اختياري من مسافة الموظف عن مقر الشركة. يتطلب تحديد الموقع عبر المتصفح وجود رابط HTTPS بشهادة موثوقة على الشبكة، ويُنصح بوضع التنبيه اللين ما لم يتم تفعيل HTTPS.',
          )}
        </p>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Center Latitude', 'خط العرض')}</label>
            <input
              type="number"
              step="0.000001"
              dir="ltr"
              value={geoForm.centerLat ?? ''}
              onChange={(e) => setGeoForm((p) => ({ ...p, centerLat: e.target.value === '' ? null : Number(e.target.value) }))}
              placeholder="30.044420"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Center Longitude', 'خط الطول')}</label>
            <input
              type="number"
              step="0.000001"
              dir="ltr"
              value={geoForm.centerLng ?? ''}
              onChange={(e) => setGeoForm((p) => ({ ...p, centerLng: e.target.value === '' ? null : Number(e.target.value) }))}
              placeholder="31.235712"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Allowed Radius (m)', 'نطاق السماح (متر)')}</label>
            <input
              type="number"
              min={20}
              max={50000}
              dir="ltr"
              value={geoForm.radiusMeters}
              onChange={(e) => setGeoForm((p) => ({ ...p, radiusMeters: Number(e.target.value) || 200 }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Max Accuracy (m)', 'أقصى دقة مقبولة (متر)')}</label>
            <input
              type="number"
              min={10}
              max={10000}
              dir="ltr"
              value={geoForm.maxAccuracyMeters}
              onChange={(e) => setGeoForm((p) => ({ ...p, maxAccuracyMeters: Number(e.target.value) || 250 }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={geoForm.enabled}
              onChange={(e) => setGeoForm((p) => ({ ...p, enabled: e.target.checked }))}
            />
            <span>{tr(lang, 'Enable GPS Geofence Check', 'تفعيل التحقق الجغرافي')}</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={geoForm.enforceStrict}
              onChange={(e) => setGeoForm((p) => ({ ...p, enforceStrict: e.target.checked }))}
            />
            <span>{tr(lang, 'Block punches outside radius (Strict)', 'منع الحضور خارج النطاق (صارم)')}</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={geoForm.allowKioskWithoutGps}
              onChange={(e) => setGeoForm((p) => ({ ...p, allowKioskWithoutGps: e.target.checked }))}
            />
            <span>{tr(lang, 'Allow Shared Kiosk PCs without GPS', 'السماح لأجهزة الكيوسك بدون GPS')}</span>
          </label>
        </div>

        <button
          type="button"
          onClick={() => saveGeofenceMut.mutate()}
          disabled={saveGeofenceMut.isPending}
          className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-medium"
        >
          {saveGeofenceMut.isPending ? dict.common.loading : tr(lang, 'Save Geofencing Policy', 'حفظ سياسة النطاق الجغرافي')}
        </button>
      </div>

      {/* ZKTeco Biometric Device Interface */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center gap-2">
          <Upload className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h3 className="text-sm font-semibold">{tr(lang, 'ZKTeco Biometric Hardware Adapter', 'ربط أجهزة البصمة (ZKTeco)')}</h3>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr(
            lang,
            'Register LAN ZKTeco terminals to test real TCP port 4370 reachability and import attendance punch logs idempotently. Note: Live binary protocol polling requires deploying a vendor ZKTeco SDK bridge service on the LAN host.',
            'سجّل أجهزة بصمة ZKTeco لاختبار الوصول الشبكي الحقيقي عبر المنفذ 4370 واستيراد سجلات البصمة دون تكرار. سحب البيانات الآلي المباشر يتطلب تشغيل خدمة وسيطة تعتمد على مكتبة ZKTeco SDK.',
          )}
        </p>

        <div className="grid sm:grid-cols-4 gap-3 text-xs">
          <input
            type="text"
            value={zkName}
            onChange={(e) => setZkName(e.target.value)}
            placeholder={tr(lang, 'Device Name (e.g. Main Gate)', 'اسم الجهاز (البوابة الرئيسية)')}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
          />
          <input
            type="text"
            dir="ltr"
            value={zkIp}
            onChange={(e) => setZkIp(e.target.value)}
            placeholder="192.168.1.201"
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-mono"
          />
          <input
            type="number"
            dir="ltr"
            value={zkPort}
            onChange={(e) => setZkPort(Number(e.target.value) || 4370)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-mono"
          />
          <button
            type="button"
            disabled={!zkName.trim() || !zkIp.trim() || saveZkDeviceMut.isPending}
            onClick={() => saveZkDeviceMut.mutate()}
            className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-medium"
          >
            {tr(lang, 'Add Terminal', 'إضافة جهاز')}
          </button>
        </div>

        {(zkData?.devices ?? []).length > 0 && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {zkData!.devices.map((d) => (
              <div key={d.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-medium">{d.name} · <span className="font-mono text-slate-500">{d.ip}:{d.port}</span></div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {d.lastMessage || tr(lang, 'Not tested yet', 'لم يتم الاختبار بعد')}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => testZkMut.mutate(d.id)}
                    disabled={testZkMut.isPending}
                    className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {tr(lang, 'Test TCP 4370', 'اختبار الاتصال')}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteZkMut.mutate(d.id)}
                    className="px-2.5 py-1 rounded border border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    {tr(lang, 'Remove', 'حذف')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {(zkData?.devices ?? []).length > 0 && (
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <div className="font-medium">{tr(lang, 'Import ZKTeco Punch Export (CSV or JSON)', 'استيراد سجلات البصمة (CSV أو JSON)')}</div>
            <div className="flex flex-wrap gap-2 items-center">
              <select
                value={zkLogDeviceId}
                onChange={(e) => setZkLogDeviceId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              >
                {zkData!.devices.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.ip})</option>
                ))}
              </select>
              <span className="text-slate-400 font-mono">Format: eventId,employeeCode,ISO-timestamp,0(IN)/1(OUT)</span>
            </div>
            <textarea
              rows={3}
              dir="ltr"
              value={zkLogText}
              onChange={(e) => setZkLogText(e.target.value)}
              placeholder="ev-1001,EMP-001,2026-12-16T08:55:00Z,0"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-mono"
            />
            <button
              type="button"
              onClick={() => importZkLogsMut.mutate()}
              disabled={importZkLogsMut.isPending || !zkLogDeviceId || !zkLogText.trim()}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-medium disabled:opacity-50"
            >
              {importZkLogsMut.isPending ? dict.common.loading : tr(lang, 'Import Attendance Logs', 'استيراد سجلات الحضور')}
            </button>
          </div>
        )}
      </div>

      {/* Offline Licensing & Multi-Tenant Architecture */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold">{tr(lang, 'Offline License Validation & Multi-Company Architecture', 'التحقق من الترخيص دون إنترنت وتعدد الشركات')}</h3>
          </div>
          <button
            type="button"
            onClick={() => verifyLicense.mutate()}
            disabled={verifyLicense.isPending}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${verifyLicense.isPending ? 'animate-spin' : ''}`} />
            <span>{tr(lang, 'Re-Verify Locally', 'إعادة التحقق محلياً')}</span>
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr(
            lang,
            'Operates 100% offline with local validation—no external license server (LICENSE_SERVER_URL) or internet connection is required.',
            'يعمل بالكامل دون اتصال بالإنترنت عبر التحقق المحلي للترخيص — لا حاجة لخادم تراخيص خارجي أو اتصال بالشبكة.',
          )}
        </p>

        <div className="grid sm:grid-cols-4 gap-4 text-xs">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500 dark:text-slate-400">{tr(lang, 'Subscription Tier', 'فئة الاشتراك')}</div>
            <div className="font-mono font-semibold mt-1">{lic?.tier ?? data?.company?.subscriptionTier ?? 'ENTERPRISE'}</div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500 dark:text-slate-400">{tr(lang, 'License Status', 'حالة الترخيص')}</div>
            <div className={`font-mono font-semibold mt-1 ${(lic?.status ?? data?.company?.licenseStatus) === 'ACTIVE' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {lic?.status ?? data?.company?.licenseStatus ?? 'ACTIVE'}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500 dark:text-slate-400">{tr(lang, 'Validation Mode', 'وضع التحقق')}</div>
            <div className="font-semibold mt-1">{licenseModeLabel}</div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500 dark:text-slate-400">{tr(lang, 'PC Device ID', 'معرّف الجهاز')}</div>
            <div className="flex items-center justify-between gap-2 mt-1">
              <span className="font-mono font-semibold truncate">{lic?.deviceId ?? '—'}</span>
              {lic?.deviceId && (
                <button
                  type="button"
                  onClick={handleCopyDeviceId}
                  title={tr(lang, 'Copy Device ID', 'نسخ معرّف الجهاز')}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                >
                  {copiedDevice ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-2 text-xs font-medium">
            <KeyRound className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>{tr(lang, 'Offline License Key Activation (Optional)', 'تفعيل مفتاح ترخيص موقّع دون إنترنت (اختياري)')}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={licenseInput}
              onChange={(e) => setLicenseInput(e.target.value)}
              dir="ltr"
              placeholder="VIV1.<payload>.<signature>"
              className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-mono"
            />
            <button
              type="button"
              disabled={!licenseInput.trim() || activateSignedKey.isPending}
              onClick={() => activateSignedKey.mutate({ mode: 'SIGNED_KEY', licenseKey: licenseInput.trim() })}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium"
            >
              {tr(lang, 'Activate Offline Key', 'تفعيل المفتاح محلياً')}
            </button>
            <button
              type="button"
              disabled={activateSignedKey.isPending}
              onClick={() => activateSignedKey.mutate({ mode: 'STANDALONE' })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {tr(lang, 'Use Local Standalone Mode', 'استخدام الترخيص المحلي المستقل')}
            </button>
          </div>
        </div>

        <div className="pt-2">
          <div className="text-xs font-medium mb-2">{tr(lang, 'Registered Company Tenants', 'الشركات المسجلة في النظام')}</div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            {(data?.companies ?? []).map((c) => (
              <div key={c.id} className="px-4 py-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                  <div>
                    <div className="font-medium">{lang === 'ar' ? (c.nameAr || c.name) : c.name}</div>
                    <div className="font-mono text-slate-400">{c.slug} · {c.timezone}</div>
                  </div>
                </div>
                {c.id === data?.company?.id ? (
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">{tr(lang, 'Current Tenant', 'الشركة النشطة')}</span>
                ) : (
                  <button
                    onClick={() => switchCompany.mutate(c.id)}
                    className="text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {tr(lang, 'Switch Tenant', 'التبديل لهذه الشركة')}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
