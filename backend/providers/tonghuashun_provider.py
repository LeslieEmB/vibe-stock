from __future__ import annotations

from providers.base import ProviderUnavailable


class TonghuashunProvider:
    name = "tonghuashun"

    def __init__(self, enabled: bool = False) -> None:
        self.enabled = enabled

    def search(self, query: str):
        self._raise_unavailable()

    def quote(self, symbol: str):
        self._raise_unavailable()

    def candles(self, symbol: str, period: str = "1d", limit: int = 300):
        self._raise_unavailable()

    def _raise_unavailable(self):
        # 同花顺数据接口可能存在服务条款限制。本项目仅供个人学习和研究使用，请控制调用频率，并确保使用方式符合相关规定。
        raise ProviderUnavailable("TonghuashunProvider is intentionally disabled in the MVP")
