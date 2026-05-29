import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, PlayCircle, RefreshCw, ShieldAlert, Wrench } from 'lucide-react';
import { toast } from 'sonner';

import { api } from '../../api/client';
import { Button } from '@/components/ui/button';

interface CodexStatus {
  binary: string;
  codeHome: string;
  workspaceRoot: string;
  configuredModel: string | null;
  unattended: boolean;
  loginStatus: 'logged_in' | 'not_logged_in' | 'unknown';
  loginDetail: string;
  version: string | null;
}

function statusLabel(status: CodexStatus['loginStatus']): string {
  if (status === 'logged_in') return '已登录';
  if (status === 'not_logged_in') return '未登录';
  return '未知';
}

export function CodexSection() {
  const [status, setStatus] = useState<CodexStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [doctorOutput, setDoctorOutput] = useState('');
  const [runningDoctor, setRunningDoctor] = useState(false);
  const [installingMcp, setInstallingMcp] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      setStatus(await api.get<CodexStatus>('/api/codex/status'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '加载 Codex 状态失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const runDoctor = async () => {
    setRunningDoctor(true);
    try {
      const result = await api.post<{ success: boolean; output: string }>('/api/codex/doctor', undefined, 35_000);
      setDoctorOutput(result.output || 'doctor completed');
      toast.success('Codex doctor 已完成');
    } catch (err: any) {
      setDoctorOutput(err?.body?.output || err?.message || 'doctor failed');
      toast.error('Codex doctor 失败');
    } finally {
      setRunningDoctor(false);
    }
  };

  const installMemoryMcp = async () => {
    setInstallingMcp(true);
    try {
      await api.post('/api/codex/mcp/memory/install', undefined, 35_000);
      toast.success('HappyCodex memory MCP 已注册');
    } catch (err: any) {
      toast.error(err?.message || '注册 memory MCP 失败');
    } finally {
      setInstallingMcp(false);
    }
  };

  if (loading && !status) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-foreground">Codex 官方客户端</div>
          <div className="text-xs text-muted-foreground mt-1">{status?.version || '未检测到版本'}</div>
        </div>
        <Button variant="outline" size="sm" onClick={loadStatus} disabled={loading}>
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          刷新
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border p-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            {status?.loginStatus === 'logged_in' ? (
              <CheckCircle2 className="w-4 h-4 text-success" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-warning" />
            )}
            登录状态：{status ? statusLabel(status.loginStatus) : '未知'}
          </div>
          <div className="text-xs text-muted-foreground mt-2 break-words">{status?.loginDetail || '无详情'}</div>
        </div>
        <div className="rounded-lg border border-border p-3">
          <div className="text-sm font-medium">无人值守模式</div>
          <div className="text-xs text-muted-foreground mt-2">
            {status?.unattended
              ? 'bypass approvals and sandbox · 已启用'
              : '使用 approval/sandbox 配置 · 未启用'}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-border p-3 space-y-2 text-xs">
        <div><span className="text-muted-foreground">Codex binary:</span> <span className="break-all">{status?.binary}</span></div>
        <div><span className="text-muted-foreground">CODEX_HOME:</span> <span className="break-all">{status?.codeHome}</span></div>
        <div><span className="text-muted-foreground">Workspace root:</span> <span className="break-all">{status?.workspaceRoot}</span></div>
        <div><span className="text-muted-foreground">Model:</span> {status?.configuredModel || 'Codex 默认'}</div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={runDoctor} disabled={runningDoctor}>
          {runningDoctor ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wrench className="w-4 h-4" />}
          Doctor
        </Button>
        <Button variant="outline" onClick={installMemoryMcp} disabled={installingMcp}>
          {installingMcp ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
          注册 Memory MCP
        </Button>
      </div>

      {doctorOutput && (
        <pre className="max-h-64 overflow-auto rounded-lg bg-muted p-3 text-xs whitespace-pre-wrap">
          {doctorOutput}
        </pre>
      )}
    </div>
  );
}
