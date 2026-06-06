from __future__ import annotations

import json
import re
from collections.abc import Mapping, Sequence
from typing import Any

from schemas import AIAnalysis

ANSI_PATTERN = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")
RICH_TAG_PATTERN = re.compile(r"\[/?[a-zA-Z][a-zA-Z0-9_ #=,./:-]*\]")

FIELD_ALIASES: dict[str, tuple[str, ...]] = {
    "trend": ("当前趋势", "趋势", "trend"),
    "support": ("关键支撑位", "支撑位", "支撑", "support"),
    "resistance": ("关键压力位", "压力位", "压力", "resistance"),
    "riskLevel": ("短线风险", "风险等级", "风险", "riskLevel", "risk"),
    "actionReference": ("操作参考", "操作建议", "操作", "建议", "actionReference", "action"),
    "summary": ("一句话结论", "结论", "总结", "summary"),
    "disclaimer": ("风险提示", "免责声明", "disclaimer"),
}

PRIORITY_JSON_KEYS = (
    "content",
    "answer",
    "final_answer",
    "finalAnswer",
    "message",
    "response",
    "output",
    "text",
    "summary",
    "rawOutput",
)


def merge_vibe_analysis(raw_output: str | None, fallback: AIAnalysis) -> tuple[AIAnalysis, bool]:
    text = extract_analysis_text(raw_output)
    if not text:
        return fallback, False

    fields = _parse_fields(text)
    trend = _normalize_trend(fields.get("trend"))
    risk_level = _normalize_risk(fields.get("riskLevel"))
    summary = _clean_value(fields.get("summary"))
    support = _clean_value(fields.get("support"))
    resistance = _clean_value(fields.get("resistance"))
    action = _clean_value(fields.get("actionReference"))
    disclaimer = _clean_disclaimer(fields.get("disclaimer"), fallback.disclaimer)

    parsed_count = sum(bool(value) for value in (trend, risk_level, summary, support, resistance, action))
    if parsed_count < 2:
        answer = _format_answer_points(text, fallback)
        if answer and (len(answer) >= 16 or _looks_like_analysis(answer)):
            return fallback.model_copy(update={"answer": _clip(answer, 320), "disclaimer": disclaimer}), True
        return fallback, False

    answer = _compose_answer(
        trend=trend or fallback.trend,
        support=support or fallback.support,
        resistance=resistance or fallback.resistance,
        risk_level=risk_level or fallback.riskLevel,
        action=action or fallback.actionReference,
        summary=summary or "",
    )

    analysis = fallback.model_copy(
        update={
            "answer": _clip(answer, 320) or fallback.answer,
            "trend": trend or fallback.trend,
            "support": _clip(support, 80) or fallback.support,
            "resistance": _clip(resistance, 80) or fallback.resistance,
            "riskLevel": risk_level or fallback.riskLevel,
            "actionReference": _clip(action, 120) or fallback.actionReference,
            "summary": _clip(summary, 180) or fallback.summary,
            "disclaimer": disclaimer,
        }
    )
    return analysis, True


def extract_analysis_text(raw_output: str | None) -> str | None:
    cleaned = _clean_text(raw_output)
    if not cleaned:
        return None

    for candidate in _json_candidates(cleaned):
        try:
            parsed = json.loads(candidate)
        except json.JSONDecodeError:
            continue
        text = _extract_json_text(parsed)
        if text:
            return _clean_text(text)
    return cleaned


def _json_candidates(text: str) -> list[str]:
    candidates: list[str] = []
    stripped = text.strip()
    if stripped.startswith(("{", "[")):
        candidates.append(stripped)
    candidates.extend(line.strip() for line in stripped.splitlines() if line.strip().startswith(("{", "[")))
    return candidates


def _extract_json_text(value: Any) -> str | None:
    if isinstance(value, str):
        cleaned = _clean_text(value)
        if cleaned and _looks_like_analysis(cleaned):
            return cleaned
        return None

    if isinstance(value, Mapping):
        for key in PRIORITY_JSON_KEYS:
            if key not in value:
                continue
            text = _extract_json_text(value[key])
            if text:
                return text

        strings = [_clean_text(item) for item in _collect_strings(value)]
        candidates = [item for item in strings if item and _looks_like_analysis(item)]
        if candidates:
            return max(candidates, key=len)
        return None

    if isinstance(value, Sequence) and not isinstance(value, (bytes, bytearray)):
        for item in reversed(value):
            text = _extract_json_text(item)
            if text:
                return text
    return None


def _collect_strings(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, Mapping):
        items: list[str] = []
        for nested in value.values():
            items.extend(_collect_strings(nested))
        return items
    if isinstance(value, Sequence) and not isinstance(value, (bytes, bytearray)):
        items: list[str] = []
        for nested in value:
            items.extend(_collect_strings(nested))
        return items
    return []


def _looks_like_analysis(text: str) -> bool:
    markers = ("当前趋势", "趋势", "关键支撑", "支撑", "关键压力", "压力", "短线风险", "风险", "操作参考", "建议", "一句话结论", "不构成投资建议")
    return sum(marker in text for marker in markers) >= 1


def _parse_fields(text: str) -> dict[str, str]:
    fields: dict[str, str] = {}
    lines = [line.strip() for line in text.splitlines()]
    for line in lines:
        if not line:
            continue
        normalized = line.strip(" \t-*>")
        key_levels = _parse_key_levels(normalized)
        if key_levels.get("support") and "support" not in fields:
            fields["support"] = key_levels["support"]
        if key_levels.get("resistance") and "resistance" not in fields:
            fields["resistance"] = key_levels["resistance"]
        for field, aliases in FIELD_ALIASES.items():
            if field in fields:
                continue
            value = _match_field_value(normalized, aliases)
            if value:
                fields[field] = value
                break
    return fields


def _match_field_value(line: str, aliases: tuple[str, ...]) -> str | None:
    for alias in aliases:
        pattern = (
            r"^(?:\d+[.、)]\s*)?"
            r"(?:\*\*)?"
            + re.escape(alias)
            + r"(?:\*\*)?\s*[:：-]\s*(?:\*\*)?(?P<value>.+?)\s*$"
        )
        match = re.match(pattern, line, flags=re.IGNORECASE)
        if match:
            return _clean_value(match.group("value"))
    return None


def _parse_key_levels(line: str) -> dict[str, str]:
    if not any(marker in line for marker in ("关键位", "支撑", "压力")):
        return {}

    levels: dict[str, str] = {}
    support = re.search(
        r"支撑(?:位)?(?:先)?(?:看|在|为|是)?\s*(?P<value>[0-9]+(?:\.[0-9]+)?(?:\s*(?:~|-|至|到)\s*[0-9]+(?:\.[0-9]+)?)?(?:\s*附近)?)",
        line,
    )
    resistance = re.search(
        r"(?:压力|压力位|上方压力)(?:先)?(?:看|在|为|是)?\s*(?P<value>[0-9]+(?:\.[0-9]+)?(?:\s*(?:~|-|至|到)\s*[0-9]+(?:\.[0-9]+)?)?(?:\s*附近)?)",
        line,
    )
    if support:
        levels["support"] = _clean_value(support.group("value")) or ""
    if resistance:
        levels["resistance"] = _clean_value(resistance.group("value")) or ""
    return levels


def _normalize_trend(value: str | None) -> str | None:
    cleaned = _clean_value(value)
    if not cleaned:
        return None
    if "不明确" in cleaned or "不清晰" in cleaned:
        return "不明确"
    if "震荡" in cleaned or "横盘" in cleaned:
        return "震荡"
    if "上涨" in cleaned or "上行" in cleaned or "偏强" in cleaned:
        return "上涨"
    if "下跌" in cleaned or "下行" in cleaned or "偏弱" in cleaned:
        return "下跌"
    return None


def _normalize_risk(value: str | None) -> str | None:
    cleaned = _clean_value(value)
    if not cleaned:
        return None
    if "高" in cleaned:
        return "高"
    if "中" in cleaned:
        return "中"
    if "低" in cleaned:
        return "低"
    return None


def _clean_disclaimer(value: str | None, fallback: str) -> str:
    cleaned = _clean_value(value)
    if cleaned and "不构成投资建议" in cleaned:
        return _clip(cleaned, 120)
    return fallback


def _compose_answer(
    *,
    trend: str,
    support: str,
    resistance: str,
    risk_level: str,
    action: str,
    summary: str,
) -> str:
    clauses = [
        f"当前更偏向{_clip_sentence(trend, 24)}，后续要继续观察量能和价格是否同步",
        f"支撑位看{_clip_sentence(support, 18)}，压力位看{_clip_sentence(resistance, 18)}",
        f"短线风险{_clip_sentence(risk_level, 8)}，{_clip_sentence(action, 36)}",
    ]
    if _clean_value(summary):
        clauses.append(_clip_sentence(summary, 60))
    return "。".join(clause.strip("。.!?！？ ") for clause in clauses if clause.strip()) + "。"


def _normalize_answer_text(value: str | None, disclaimer: str) -> str | None:
    cleaned = _clean_text(value)
    if not cleaned:
        return None
    cleaned = re.sub(r"(?m)^#{1,6}\s*", "", cleaned)
    cleaned = cleaned.replace("**", "").replace("__", "").replace("`", "")
    cleaned = re.sub(r"^\s*(?:答案|分析|结论)\s*[:：]\s*", "", cleaned)
    cleaned = cleaned.replace(disclaimer, "")
    cleaned = re.sub(r"仅供个人研究和学习[，,]\s*不构成投资建议[。.]?", "", cleaned)
    cleaned = re.sub(r"(?:你|您)?(?:目前)?(?:的)?持仓成本[^，。!?！？]*(?:[，,]\s*)?", "", cleaned)
    cleaned = re.sub(r"(?:浮亏|浮盈)[^，。!?！？]*(?:[，,]\s*)?", "", cleaned)
    cleaned = re.sub(r"[^，。!?！？]*睡得不安稳[^，。!?！？]*(?:[，,]\s*)?", "", cleaned)
    cleaned = re.sub(r"[，,]\s*([。!?！？])", r"\1", cleaned)
    fragments: list[str] = []
    for raw_line in cleaned.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        line = re.sub(r"^(?:\d+[.、)]|[-*•])\s*", "", line)
        line = re.sub(r"^(?:趋势|关键位|风险|操作|结论|当前趋势|操作参考|一句话结论)\s*[:：-]\s*", "", line)
        line = re.sub(r"\s+", " ", line).strip(" -*`_")
        if line:
            fragments.append(line)
    if not fragments:
        return None
    paragraph = " ".join(fragments)
    paragraph = re.sub(r"\s+", " ", paragraph).strip(" -*`_")
    return paragraph or None


def _format_answer_points(value: str | None, fallback: AIAnalysis) -> str | None:
    cleaned = _normalize_answer_text(value, fallback.disclaimer)
    if not cleaned:
        return None

    fields = _parse_fields(_clean_text(value) or "")
    parsed_count = sum(bool(fields.get(key)) for key in ("trend", "support", "resistance", "riskLevel", "actionReference", "summary"))
    if parsed_count >= 2:
        return _compose_answer(
            trend=_normalize_trend(fields.get("trend")) or fallback.trend,
            support=_clean_value(fields.get("support")) or fallback.support,
            resistance=_clean_value(fields.get("resistance")) or fallback.resistance,
            risk_level=_normalize_risk(fields.get("riskLevel")) or fallback.riskLevel,
            action=_clean_value(fields.get("actionReference")) or fallback.actionReference,
            summary=_clean_value(fields.get("summary")) or "",
        )

    sentences = _split_sentences(cleaned)
    if not sentences:
        return cleaned

    condensed = "。".join(sentence.strip("。.!?！？ ") for sentence in sentences[:4] if sentence.strip())
    return (condensed + "。") if condensed and not condensed.endswith("。") else condensed or cleaned


def _split_sentences(value: str) -> list[str]:
    parts = re.sub(r"([。!?！？])\s*", r"\1\n", value).splitlines()
    sentences: list[str] = []
    for part in parts:
        cleaned = re.sub(r"^(?:\d+[.、)]|[-*•])\s*", "", part.strip(" \t。.!?！？"))
        cleaned = re.sub(r"^(?:趋势|关键位|风险|操作|结论|当前趋势|操作参考)\s*[:：]\s*", "", cleaned)
        if cleaned and cleaned not in sentences:
            sentences.append(cleaned)
    return sentences


def _clip_sentence(value: str | None, limit: int) -> str:
    cleaned = _clean_value(value) or ""
    cleaned = cleaned.strip("。.!?！？")
    if len(cleaned) <= limit:
        return cleaned
    return cleaned[: limit - 1].rstrip("，,；;、 ") + "..."


def _is_list_like(text: str) -> bool:
    list_markers = 0
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if re.match(r"^(?:\d+[.、)]|[-*])\s*", line):
            list_markers += 1
            continue
        if _match_field_value(line, tuple(alias for aliases in FIELD_ALIASES.values() for alias in aliases)):
            list_markers += 1
    return list_markers >= 2


def _clean_text(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = ANSI_PATTERN.sub("", value)
    cleaned = RICH_TAG_PATTERN.sub("", cleaned)
    cleaned = cleaned.replace("\r\n", "\n").replace("\r", "\n").strip()
    return cleaned or None


def _clean_value(value: str | None) -> str | None:
    cleaned = _clean_text(value)
    if not cleaned:
        return None
    cleaned = cleaned.strip(" \t-*`_")
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned.strip() or None


def _clip(value: str | None, limit: int) -> str | None:
    if not value:
        return None
    if len(value) <= limit:
        return value
    return value[: limit - 1].rstrip() + "..."
