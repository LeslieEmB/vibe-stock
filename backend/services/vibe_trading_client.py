from __future__ import annotations

import asyncio
import json
import os
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path

import httpx

from services.ai_settings import (
    ENV_LOCAL_PATH,
    build_vibe_trading_env,
    is_configured_secret,
    load_ai_settings,
    resolved_vibe_trading_path,
)


@dataclass
class VibeTradingResult:
    source: str
    text: str | None


class VibeTradingClient:
    def __init__(self) -> None:
        self.api_base = os.getenv("VIBE_TRADING_API", "http://localhost:8899").rstrip("/")
        self.project_path = Path(os.path.expanduser(os.getenv("VIBE_TRADING_PATH", "~/Desktop/github/Vibe-trading")))
        self.timeout = float(os.getenv("VIBE_TRADING_TIMEOUT_SECONDS", "8"))

    async def analyze(self, prompt: str) -> VibeTradingResult:
        settings = load_ai_settings()
        local_key_configured = is_configured_secret(settings.get("DEEPSEEK_API_KEY", ""))

        if local_key_configured:
            cli_result = await self._try_cli(prompt, settings)
            if cli_result.text:
                return cli_result

        api_result = await self._try_api(prompt)
        if api_result.text:
            return api_result

        if not local_key_configured:
            cli_result = await self._try_cli(prompt, settings)
            if cli_result.text:
                return cli_result

        return VibeTradingResult(source="local-heuristic", text=None)

    def status(self) -> dict[str, object]:
        settings = load_ai_settings()
        project_path = resolved_vibe_trading_path(settings)
        source_cli_available = (project_path / "agent" / "cli" / "__main__.py").exists()
        installed_cli_available = shutil.which("vibe-trading") is not None
        configured = is_configured_secret(settings.get("DEEPSEEK_API_KEY", ""))
        if configured and (installed_cli_available or source_cli_available):
            message = "DeepSeek key 已配置，可在本机调用 Vibe-Trading。"
        elif not configured:
            message = "请先在本机配置 DeepSeek API key。"
        else:
            message = "未找到 vibe-trading CLI 或源码入口。"
        return {
            "configured": configured,
            "provider": "deepseek",
            "modelName": settings.get("LANGCHAIN_MODEL_NAME", "deepseek-v4-pro"),
            "baseUrl": settings.get("DEEPSEEK_BASE_URL", "https://api.deepseek.com/v1"),
            "projectPath": str(project_path),
            "projectPathExists": project_path.exists(),
            "installedCliAvailable": installed_cli_available,
            "sourceCliAvailable": source_cli_available,
            "apiBase": self.api_base,
            "envPath": str(ENV_LOCAL_PATH),
            "message": message,
        }

    async def _try_api(self, prompt: str) -> VibeTradingResult:
        headers: dict[str, str] = {}
        auth_key = os.getenv("VIBE_TRADING_API_KEY") or os.getenv("API_AUTH_KEY")
        if auth_key:
            headers["Authorization"] = f"Bearer {auth_key}"

        try:
            async with httpx.AsyncClient(timeout=min(self.timeout, 2.0), headers=headers) as client:
                health = await client.get(f"{self.api_base}/health")
                health.raise_for_status()
                session = await client.post(
                    f"{self.api_base}/sessions",
                    json={"title": "VibeStock stock analysis"},
                )
                session.raise_for_status()
                session_id = session.json().get("session_id")
                if not session_id:
                    return VibeTradingResult(source="vibe-trading-api", text=None)
                message = await client.post(
                    f"{self.api_base}/sessions/{session_id}/messages",
                    json={"content": prompt},
                )
                message.raise_for_status()
                return VibeTradingResult(source="vibe-trading-api", text=json.dumps(message.json(), ensure_ascii=False))
        except Exception:
            return VibeTradingResult(source="vibe-trading-api", text=None)

    async def _try_cli(self, prompt: str, settings: dict[str, str]) -> VibeTradingResult:
        command, cwd, env = self._build_cli_invocation(settings)
        if not command:
            return VibeTradingResult(source="vibe-trading-cli", text=None)

        configured_timeout = float(settings.get("VIBE_TRADING_TIMEOUT_SECONDS", self.timeout) or self.timeout)
        timeout = max(2.0, min(configured_timeout, 180.0))
        proc = None
        try:
            proc = await asyncio.create_subprocess_exec(
                *command,
                prompt,
                cwd=str(cwd) if cwd else None,
                env=env,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
        except asyncio.TimeoutError:
            if proc and proc.returncode is None:
                proc.kill()
                await proc.communicate()
            return VibeTradingResult(source="vibe-trading-cli-timeout", text=None)
        except Exception:
            return VibeTradingResult(source="vibe-trading-cli", text=None)

        output = stdout.decode("utf-8", errors="replace").strip()
        error = stderr.decode("utf-8", errors="replace").strip()
        if proc.returncode == 0 and output:
            extracted = self._extract_cli_analysis_text(output)
            return VibeTradingResult(source="vibe-trading-cli", text=(extracted or output)[-4000:])
        if error:
            return VibeTradingResult(source="vibe-trading-cli", text=error[-1200:])
        return VibeTradingResult(source="vibe-trading-cli", text=None)

    def _build_cli_invocation(self, settings: dict[str, str]) -> tuple[list[str] | None, Path | None, dict[str, str]]:
        env = build_vibe_trading_env()
        isolated_home = ENV_LOCAL_PATH.parent / ".vibe-trading-home"
        isolated_home.mkdir(exist_ok=True)
        env["HOME"] = str(isolated_home)
        project_path = resolved_vibe_trading_path(settings)
        agent_path = project_path / "agent"

        executable = shutil.which("vibe-trading")
        if executable:
            cwd = project_path if project_path.exists() else None
            return [executable, "run", "--json", "--max-iter", "8", "-p"], cwd, env

        if (agent_path / "cli" / "__main__.py").exists():
            python_path = env.get("PYTHONPATH", "")
            env["PYTHONPATH"] = str(agent_path) if not python_path else f"{agent_path}{os.pathsep}{python_path}"
            return [sys.executable, "-m", "cli", "run", "--json", "--max-iter", "8", "-p"], agent_path, env

        return None, None, env

    def _extract_cli_analysis_text(self, output: str) -> str | None:
        payload = self._load_cli_json(output)
        if not payload:
            return output.strip() or None

        run_dir = payload.get("run_dir")
        if isinstance(run_dir, str) and run_dir:
            answer = self._read_trace_answer(Path(run_dir))
            if answer:
                return answer

        reason = payload.get("reason")
        if isinstance(reason, str) and reason.strip():
            return reason.strip()
        return output.strip() or None

    def _load_cli_json(self, output: str) -> dict[str, object] | None:
        for line in reversed(output.splitlines()):
            candidate = line.strip()
            if not candidate.startswith("{"):
                continue
            try:
                payload = json.loads(candidate)
            except json.JSONDecodeError:
                continue
            if isinstance(payload, dict):
                return payload
        return None

    def _read_trace_answer(self, run_dir: Path) -> str | None:
        trace_path = run_dir / "trace.jsonl"
        if not trace_path.exists():
            return None
        answer = None
        try:
            for line in trace_path.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                event = json.loads(line)
                if event.get("type") == "answer" and isinstance(event.get("content"), str):
                    answer = event["content"].strip()
        except (OSError, json.JSONDecodeError):
            return None
        return answer or None
