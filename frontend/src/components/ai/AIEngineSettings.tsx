import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, KeyRound, RefreshCw, Save, Settings2, Trash2, X } from "lucide-react";
import type { AIEngineSettings as AIEngineSettingsType, AIEngineStatus } from "../../types/stock";
import { fetchAISettings, fetchAIStatus, saveAISettings } from "../../services/api";

export function AIEngineSettings() {
  const [settings, setSettings] = useState<AIEngineSettingsType | null>(null);
  const [status, setStatus] = useState<AIEngineStatus | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadLocalState()
      .then(([nextSettings, nextStatus]) => {
        if (cancelled) return;
        setSettings(nextSettings);
        setStatus(nextStatus);
        setOpen(!nextSettings.apiKeyConfigured);
      })
      .catch(() => {
        if (!cancelled) setMessage("本地 AI 设置读取失败");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function loadLocalState() {
    return Promise.all([fetchAISettings(), fetchAIStatus()]);
  }

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  async function refreshStatus() {
    setRefreshing(true);
    setMessage(null);
    try {
      const [nextSettings, nextStatus] = await loadLocalState();
      setSettings(nextSettings);
      setStatus(nextStatus);
      if (!nextSettings.apiKeyConfigured) setOpen(true);
      setMessage("状态已刷新");
    } catch {
      setMessage("刷新失败，请检查后端是否运行");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSave() {
    if (!settings) return;
    setSaving(true);
    setMessage(null);
    try {
      const nextSettings = await saveAISettings({
        apiKey: apiKey.trim() || undefined,
        clearApiKey: false,
        modelName: settings.modelName,
        baseUrl: settings.baseUrl,
        vibeTradingPath: settings.vibeTradingPath,
        timeoutSeconds: settings.timeoutSeconds
      });
      const nextStatus = await fetchAIStatus();
      setSettings(nextSettings);
      setStatus(nextStatus);
      setApiKey("");
      if (nextSettings.apiKeyConfigured) setOpen(false);
      setMessage("已保存到本机");
    } catch {
      setMessage("保存失败，请检查后端是否运行");
    } finally {
      setSaving(false);
    }
  }

  async function handleClearKey() {
    if (!settings) return;
    setSaving(true);
    setMessage(null);
    try {
      const nextSettings = await saveAISettings({
        clearApiKey: true,
        modelName: settings.modelName,
        baseUrl: settings.baseUrl,
        vibeTradingPath: settings.vibeTradingPath,
        timeoutSeconds: settings.timeoutSeconds
      });
      const nextStatus = await fetchAIStatus();
      setSettings(nextSettings);
      setStatus(nextStatus);
      setApiKey("");
      setOpen(true);
      setMessage("Key 已从本机配置中清除");
    } catch {
      setMessage("清除失败，请检查后端是否运行");
    } finally {
      setSaving(false);
    }
  }

  if (!settings) {
    return (
      <div className="ai-engine-card loading" aria-busy="true">
        <button className="ai-engine-summary" type="button" disabled>
          <span className="ai-engine-icon">
            <RefreshCw size={15} className="spin-icon" />
          </span>
          <span className="ai-engine-title">
            <strong>本地 Vibe-Trading</strong>
            <small>读取本地配置中</small>
          </span>
          <span className="ai-engine-status">加载中</span>
        </button>
      </div>
    );
  }

  const ready = Boolean(status?.configured && (status.installedCliAvailable || status.sourceCliAvailable));
  const settingsDialog = open
    ? createPortal(
        <div className="ai-engine-modal-backdrop" role="presentation" onMouseDown={() => setOpen(false)}>
          <section className="ai-engine-modal" role="dialog" aria-modal="true" aria-label="本地 Vibe-Trading 设置" onMouseDown={(event) => event.stopPropagation()}>
            <header className="ai-engine-modal-head">
              <span className="ai-engine-icon">
                {ready ? <CheckCircle2 size={16} /> : <Settings2 size={16} />}
              </span>
              <div className="ai-engine-title">
                <strong>本地 Vibe-Trading</strong>
                <small>{status?.message ?? "等待检测"}</small>
              </div>
              <button className="ai-engine-close" type="button" onClick={() => setOpen(false)} aria-label="关闭设置" title="关闭">
                <X size={15} />
              </button>
            </header>

            <div className="ai-engine-body">
              <div className="ai-engine-grid">
                <label>
                  <span>DeepSeek Key</span>
                  <div className="key-input-row">
                    <KeyRound size={14} />
                    <input
                      type="password"
                      value={apiKey}
                      placeholder={settings.apiKeyConfigured ? settings.apiKeyHint ?? "已配置" : "sk-..."}
                      onChange={(event) => setApiKey(event.target.value)}
                    />
                  </div>
                </label>
                <label>
                  <span>模型</span>
                  <input value={settings.modelName} onChange={(event) => setSettings({ ...settings, modelName: event.target.value })} />
                </label>
                <label>
                  <span>Base URL</span>
                  <input value={settings.baseUrl} onChange={(event) => setSettings({ ...settings, baseUrl: event.target.value })} />
                </label>
                <label>
                  <span>Vibe-Trading 路径</span>
                  <input value={settings.vibeTradingPath} onChange={(event) => setSettings({ ...settings, vibeTradingPath: event.target.value })} />
                </label>
                <label>
                  <span>超时秒数</span>
                  <input
                    type="number"
                    min={2}
                    max={180}
                    value={settings.timeoutSeconds}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        timeoutSeconds: Math.min(180, Math.max(2, Number(event.target.value) || 8))
                      })
                    }
                  />
                </label>
              </div>
            </div>

            <footer className="ai-engine-foot">
              <span>{status?.sourceCliAvailable ? "源码入口可用" : status?.installedCliAvailable ? "CLI 可用" : "未检测到入口"}</span>
              <div className="ai-engine-actions">
                <button type="button" onClick={refreshStatus} disabled={refreshing || saving} title="刷新状态" aria-label="刷新状态">
                  <RefreshCw size={13} className={refreshing ? "spin-icon" : undefined} />
                </button>
                <button type="button" onClick={handleClearKey} disabled={saving || !settings.apiKeyConfigured} title="清除 Key" aria-label="清除 Key">
                  <Trash2 size={13} />
                </button>
                <button type="button" onClick={handleSave} disabled={saving} title="保存设置">
                  {saving ? <RefreshCw size={13} className="spin-icon" /> : <Save size={13} />}
                  <span>{saving ? "保存中" : "保存"}</span>
                </button>
              </div>
            </footer>
            {message && <div className="ai-engine-message">{message}</div>}
          </section>
        </div>,
        document.body
      )
    : null;

  return (
    <div className={`ai-engine-card ${ready ? "ready" : ""}`}>
      <button className="ai-engine-summary" type="button" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="ai-engine-icon">
          {ready ? <CheckCircle2 size={15} /> : <Settings2 size={15} />}
        </span>
        <span className="ai-engine-title">
          <strong>本地 Vibe-Trading</strong>
          <small>{status?.message ?? "等待检测"}</small>
        </span>
        <span className={`ai-engine-status ${ready ? "ready" : "idle"}`}>{ready ? "就绪" : "未配置"}</span>
      </button>

      {settingsDialog}
      {message && !open && <div className="ai-engine-message">{message}</div>}
    </div>
  );
}
