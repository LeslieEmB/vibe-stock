from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass


@dataclass(frozen=True)
class SearchCandidate:
    symbol: str
    name: str
    market: str
    exchange: str
    score: float


@dataclass(frozen=True)
class SearchEntry:
    symbol: str
    name: str
    market: str
    exchange: str
    aliases: tuple[str, ...]
    priority: float = 50.0


SEARCH_ENTRIES: tuple[SearchEntry, ...] = (
    SearchEntry("00700", "腾讯控股", "HK", "HKEX", ("腾讯", "腾讯股票", "tencent", "tcehy", "0700", "tx", "txkg"), 99),
    SearchEntry("09988", "阿里巴巴-W", "HK", "HKEX", ("阿里", "阿里巴巴", "alibaba", "baba", "9988", "alibb", "albb"), 95),
    SearchEntry("03690", "美团-W", "HK", "HKEX", ("美团", "meituan", "3690", "mt"), 94),
    SearchEntry("01810", "小米集团-W", "HK", "HKEX", ("小米", "小米集团", "xiaomi", "1810", "xm"), 93),
    SearchEntry("09618", "京东集团-SW", "HK", "HKEX", ("京东", "jd", "jingdong", "9618", "jdgroup"), 90),
    SearchEntry("09888", "百度集团-SW", "HK", "HKEX", ("百度", "baidu", "9888", "bd"), 88),
    SearchEntry("02015", "理想汽车-W", "HK", "HKEX", ("理想", "理想汽车", "li auto", "2015", "lxqc"), 87),
    SearchEntry("09866", "蔚来-SW", "HK", "HKEX", ("蔚来", "nio", "9866", "wl"), 86),
    SearchEntry("09868", "小鹏汽车-W", "HK", "HKEX", ("小鹏", "小鹏汽车", "xpeng", "9868", "xp"), 85),
    SearchEntry("00388", "香港交易所", "HK", "HKEX", ("港交所", "香港交易所", "hkex", "388", "0388", "xgjys"), 85),
    SearchEntry("00005", "汇丰控股", "HK", "HKEX", ("汇丰", "汇丰控股", "hsbc", "0005", "hf"), 82),
    SearchEntry("01299", "友邦保险", "HK", "HKEX", ("友邦", "友邦保险", "aia", "1299", "yb"), 80),
    SearchEntry("00941", "中国移动", "HK", "HKEX", ("中移动", "中国移动", "china mobile", "0941", "zgyd"), 80),
    SearchEntry("00883", "中国海洋石油", "HK", "HKEX", ("中海油", "中国海油", "cnooc", "0883", "zhy"), 78),
    SearchEntry("01024", "快手-W", "HK", "HKEX", ("快手", "kuaishou", "1024", "ks"), 78),
    SearchEntry("09626", "哔哩哔哩-W", "HK", "HKEX", ("b站", "哔哩哔哩", "bilibili", "9626", "bili"), 76),
    SearchEntry("09961", "携程集团-S", "HK", "HKEX", ("携程", "携程集团", "trip", "ctrip", "9961", "xc"), 75),
    SearchEntry("02318", "中国平安", "HK", "HKEX", ("平安", "中国平安h", "ping an", "2318", "zgpa"), 72),
    SearchEntry("01398", "工商银行", "HK", "HKEX", ("工行", "工商银行h", "icbc", "1398", "gsyh"), 70),
    SearchEntry("03988", "中国银行", "HK", "HKEX", ("中行", "中国银行h", "bank of china", "3988", "zgyh"), 70),
    SearchEntry("AAPL", "苹果", "US", "NMS", ("苹果公司", "apple", "iphone", "pingguo", "pg"), 99),
    SearchEntry("NVDA", "英伟达", "US", "NMS", ("英伟达", "nvidia", "nvda", "ai芯片", "ywd"), 99),
    SearchEntry("MSFT", "微软", "US", "NMS", ("microsoft", "微软公司", "wr"), 96),
    SearchEntry("TSLA", "特斯拉", "US", "NMS", ("tesla", "特斯拉汽车", "tsl"), 96),
    SearchEntry("GOOGL", "谷歌", "US", "NMS", ("google", "alphabet", "谷歌母公司", "gg"), 94),
    SearchEntry("META", "Meta", "US", "NMS", ("facebook", "脸书", "meta platforms", "元宇宙", "ls"), 92),
    SearchEntry("AMZN", "亚马逊", "US", "NMS", ("amazon", "亚马逊公司", "ymx"), 92),
    SearchEntry("AMD", "超威半导体", "US", "NMS", ("amd", "超威", "advanced micro devices", "cw"), 90),
    SearchEntry("AVGO", "博通", "US", "NMS", ("broadcom", "博通公司", "bt"), 88),
    SearchEntry("NFLX", "奈飞", "US", "NMS", ("netflix", "网飞", "nf"), 86),
    SearchEntry("INTC", "英特尔", "US", "NMS", ("intel", "英特尔", "yte"), 84),
    SearchEntry("ARM", "Arm", "US", "NMS", ("arm holdings", "安谋", "arm芯片"), 84),
    SearchEntry("PLTR", "Palantir", "US", "NYQ", ("palantir", "帕兰蒂尔", "pltr"), 82),
    SearchEntry("COIN", "Coinbase", "US", "NMS", ("coinbase", "coin", "加密交易所"), 80),
    SearchEntry("TSM", "台积电", "US", "NYQ", ("tsmc", "台湾积体电路", "台积电adr", "tjd"), 80),
    SearchEntry("ASML", "阿斯麦", "US", "NMS", ("asml", "光刻机", "asm"), 80),
    SearchEntry("BABA", "阿里巴巴", "US", "NYQ", ("alibaba adr", "阿里巴巴美股", "baba", "albb"), 79),
    SearchEntry("JD", "京东", "US", "NMS", ("京东美股", "jingdong", "jd.com", "jd"), 78),
    SearchEntry("PDD", "拼多多", "US", "NMS", ("拼多多", "pinduoduo", "temu", "pdd"), 78),
    SearchEntry("BIDU", "百度", "US", "NMS", ("百度美股", "baidu", "bidu", "bd"), 76),
    SearchEntry("NIO", "蔚来", "US", "NYQ", ("蔚来美股", "nio inc", "nio", "wl"), 75),
    SearchEntry("XPEV", "小鹏汽车", "US", "NYQ", ("小鹏美股", "xpeng", "xpev", "xp"), 74),
    SearchEntry("LI", "理想汽车", "US", "NMS", ("理想美股", "li auto", "li", "lx"), 74),
    SearchEntry("QQQ", "纳指100ETF", "US", "NMS", ("纳指", "纳斯达克100", "nasdaq 100", "qqq"), 70),
    SearchEntry("SPY", "标普500ETF", "US", "PCX", ("标普", "sp500", "s&p 500", "spy"), 70),
    SearchEntry("600637", "东方明珠", "CN", "SSE_MAIN", ("东方明珠", "dfmz", "sh600637"), 95),
    SearchEntry("600519", "贵州茅台", "CN", "SSE_MAIN", ("茅台", "贵州茅台", "gzmt", "mt", "sh600519"), 94),
    SearchEntry("000001", "平安银行", "CN", "SZSE_MAIN", ("平安银行", "payh", "sz000001"), 90),
    SearchEntry("601318", "中国平安", "CN", "SSE_MAIN", ("中国平安", "平安保险", "zgpa", "sh601318"), 90),
    SearchEntry("300750", "宁德时代", "CN", "SZSE_CHINEXT", ("宁德时代", "宁德", "catl", "ndsd"), 90),
    SearchEntry("002594", "比亚迪", "CN", "SZSE_MAIN", ("比亚迪", "byd", "byd股份", "byd"), 90),
    SearchEntry("000858", "五粮液", "CN", "SZSE_MAIN", ("五粮液", "wly", "sz000858"), 88),
    SearchEntry("600036", "招商银行", "CN", "SSE_MAIN", ("招商银行", "招行", "zsyh", "sh600036"), 88),
    SearchEntry("600030", "中信证券", "CN", "SSE_MAIN", ("中信证券", "券商", "zxzq", "sh600030"), 86),
    SearchEntry("300059", "东方财富", "CN", "SZSE_CHINEXT", ("东方财富", "dfcf", "sz300059"), 86),
    SearchEntry("300308", "中际旭创", "CN", "SZSE_CHINEXT", ("中际旭创", "中际", "旭创", "光模块", "zjxc", "innolight", "sz300308"), 86),
    SearchEntry("002415", "海康威视", "CN", "SZSE_MAIN", ("海康", "海康威视", "hkw视", "hkw", "sz002415"), 84),
    SearchEntry("002475", "立讯精密", "CN", "SZSE_MAIN", ("立讯", "立讯精密", "lxjm", "sz002475"), 84),
    SearchEntry("600276", "恒瑞医药", "CN", "SSE_MAIN", ("恒瑞", "恒瑞医药", "hryy", "sh600276"), 84),
    SearchEntry("300760", "迈瑞医疗", "CN", "SZSE_CHINEXT", ("迈瑞", "迈瑞医疗", "mryl", "sz300760"), 84),
    SearchEntry("688981", "中芯国际", "CN", "SSE_STAR", ("中芯", "中芯国际", "smic", "zxgj", "sh688981"), 82),
    SearchEntry("688111", "金山办公", "CN", "SSE_STAR", ("金山", "金山办公", "wps", "jsbg", "sh688111"), 80),
    SearchEntry("002230", "科大讯飞", "CN", "SZSE_MAIN", ("讯飞", "科大讯飞", "iflytek", "kdxf", "sz002230"), 80),
    SearchEntry("000063", "中兴通讯", "CN", "SZSE_MAIN", ("中兴", "中兴通讯", "zte", "zxtx", "sz000063"), 80),
)


def rank_search_candidates(query: str, limit: int = 8) -> list[SearchCandidate]:
    normalized = normalize_token(query)
    if not normalized:
        return [
            SearchCandidate(entry.symbol, entry.name, entry.market, entry.exchange, entry.priority)
            for entry in SEARCH_ENTRIES[:limit]
        ]

    scored: list[SearchCandidate] = []
    for entry in SEARCH_ENTRIES:
        score = _score_entry(normalized, entry)
        if score <= 0:
            continue
        scored.append(SearchCandidate(entry.symbol, entry.name, entry.market, entry.exchange, score + entry.priority / 100))

    scored.sort(key=lambda item: item.score, reverse=True)
    return scored[:limit]


def quote_search_score(query: str, symbol: str, name: str) -> float:
    normalized = normalize_token(query)
    if not normalized:
        return 1
    tokens = {
        normalize_token(symbol),
        _symbol_token(symbol),
        normalize_token(name),
    }
    tokens.update(_market_symbol_variants(symbol, "HK" if symbol.isdigit() and len(symbol) == 5 else ""))
    tokens.discard("")
    return _score_tokens(normalized, tokens)


def normalize_token(value: str) -> str:
    text = unicodedata.normalize("NFKC", value).strip().lower()
    text = text.replace("&", "and")
    text = re.sub(r"[\s_·•,，。:：/\\()（）\[\]【】'\"-]+", "", text)
    return text


def _score_entry(query: str, entry: SearchEntry) -> float:
    tokens = {_symbol_token(entry.symbol), normalize_token(entry.symbol), normalize_token(entry.name)}
    tokens.update(normalize_token(alias) for alias in entry.aliases)
    tokens.update(_market_symbol_variants(entry.symbol, entry.market))
    tokens.discard("")
    return _score_tokens(query, tokens)


def _score_tokens(query: str, tokens: set[str]) -> float:
    best = 0.0
    for token in tokens:
        if query == token:
            best = max(best, 1000)
        elif token.startswith(query):
            best = max(best, 840 + min(len(query) / max(len(token), 1), 1) * 50)
        elif query.startswith(token) and len(token) >= 3 and len(query) - len(token) <= 2:
            best = max(best, 760)
        elif query in token and len(query) >= 2:
            best = max(best, 700 + min(len(query) / max(len(token), 1), 1) * 40)
        elif _is_ascii(query) and _is_ascii(token):
            similarity = _similarity(query, token)
            if similarity >= 0.72:
                best = max(best, 460 + similarity * 190)
    return best


def _symbol_token(symbol: str) -> str:
    return normalize_token(symbol.replace(".", ""))


def _market_symbol_variants(symbol: str, market: str) -> set[str]:
    code = symbol.upper()
    variants = {normalize_token(code)}
    if market == "HK" and code.isdigit():
        variants.add(normalize_token(code[-4:]))
        variants.add(normalize_token(f"{code[-4:]}.HK"))
        variants.add(normalize_token(f"{code}.HK"))
    if market == "CN" and code.isdigit() and len(code) == 6:
        prefix = "sh" if code.startswith(("5", "6", "9")) else "sz"
        variants.add(normalize_token(f"{prefix}{code}"))
    return variants


def _is_ascii(value: str) -> bool:
    return all(ord(char) < 128 for char in value)


def _similarity(left: str, right: str) -> float:
    distance = _levenshtein(left, right)
    return 1 - distance / max(len(left), len(right), 1)


def _levenshtein(left: str, right: str) -> int:
    if left == right:
        return 0
    if len(left) < len(right):
        left, right = right, left
    previous = list(range(len(right) + 1))
    for i, char_left in enumerate(left, 1):
        current = [i]
        for j, char_right in enumerate(right, 1):
            insert = current[j - 1] + 1
            delete = previous[j] + 1
            replace = previous[j - 1] + (char_left != char_right)
            current.append(min(insert, delete, replace))
        previous = current
    return previous[-1]
