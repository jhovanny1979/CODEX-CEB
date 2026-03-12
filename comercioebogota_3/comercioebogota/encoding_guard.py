from __future__ import annotations

import argparse
import sys
from pathlib import Path

TEXT_EXTENSIONS = {".html", ".css", ".js", ".json", ".txt", ".md"}
IGNORE_DIRS = {
    ".git",
    "__pycache__",
    "node_modules",
    "vendor",
    "vendor_lib",
    "archive",
    "var",
}
MOJIBAKE_MARKERS = ("Ã", "Â", "â", "ð", "\uFFFD")

COMMON_REPLACEMENTS = {
    "â€“": "–",
    "â€”": "—",
    "â€˜": "‘",
    "â€™": "’",
    "â€œ": "“",
    "â€\x9d": "”",
    "â€¢": "•",
    "â€¦": "…",
    "â„¢": "™",
    "âœ“": "✓",
    "âœ•": "✕",
    "â€¹": "‹",
    "â€º": "›",
    "â†’": "→",
    "â†": "←",
    "Â¡": "¡",
    "Â¿": "¿",
    "Â·": "·",
    "Ã¡": "á",
    "Ã©": "é",
    "Ã­": "í",
    "Ã³": "ó",
    "Ãº": "ú",
    "Ã": "Á",
    "Ã‰": "É",
    "Ã": "Í",
    "Ã“": "Ó",
    "Ãš": "Ú",
    "Ã±": "ñ",
    "Ã‘": "Ñ",
}


def iter_text_files(root: Path) -> list[Path]:
    files: list[Path] = []
    for path in root.rglob("*"):
        if not path.is_file():
            continue
        if any(part in IGNORE_DIRS for part in path.parts):
            continue
        if path.suffix.lower() in TEXT_EXTENSIONS:
            files.append(path)
    return sorted(files)


def mojibake_score(text: str) -> int:
    return sum(text.count(marker) for marker in MOJIBAKE_MARKERS)


def has_mojibake(text: str) -> bool:
    return mojibake_score(text) > 0


def decode_bytes(raw: bytes) -> tuple[str, str]:
    try:
        return raw.decode("utf-8"), "utf-8"
    except UnicodeDecodeError:
        try:
            return raw.decode("cp1252"), "cp1252"
        except UnicodeDecodeError:
            return raw.decode("latin-1"), "latin-1"


def repair_low_ascii_segment(segment: str) -> str:
    fixed = segment
    for _ in range(2):
        if not has_mojibake(fixed):
            break
        try:
            candidate = fixed.encode("latin-1").decode("utf-8")
        except UnicodeError:
            break
        if mojibake_score(candidate) <= mojibake_score(fixed):
            fixed = candidate
        else:
            break
    return fixed


def repair_text(text: str) -> str:
    current = text
    for _ in range(3):
        prev = current
        parts: list[str] = []
        chunk: list[str] = []

        def flush() -> None:
            if chunk:
                parts.append(repair_low_ascii_segment("".join(chunk)))
                chunk.clear()

        for ch in current:
            if ord(ch) <= 255:
                chunk.append(ch)
            else:
                flush()
                parts.append(ch)
        flush()

        current = "".join(parts)
        for bad, good in COMMON_REPLACEMENTS.items():
            current = current.replace(bad, good)
        current = current.replace("\uFFFD", "")

        if current == prev:
            break
    return current


def preserve_newlines(text: str, original_raw: bytes) -> str:
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    if b"\r\n" in original_raw:
        return normalized.replace("\n", "\r\n")
    return normalized


def process_file(path: Path, fix: bool) -> tuple[bool, bool]:
    raw = path.read_bytes()
    decoded, source_encoding = decode_bytes(raw)
    repaired = repair_text(decoded)
    repaired = preserve_newlines(repaired, raw)

    has_issue = has_mojibake(decoded) or source_encoding != "utf-8"
    changed = repaired != decoded

    if fix and (has_issue or changed):
        path.write_text(repaired, encoding="utf-8", newline="")
        return has_issue, True
    return has_issue, False


def main() -> int:
    parser = argparse.ArgumentParser(description="Detect and repair mojibake in frontend files.")
    parser.add_argument("--root", default=".", help="Root directory to scan.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Only report issues.")
    mode.add_argument("--fix", action="store_true", help="Repair issues in-place.")
    args = parser.parse_args()

    root = Path(args.root).resolve()
    files = iter_text_files(root)
    issues: list[Path] = []
    fixed: list[Path] = []

    for file_path in files:
        has_issue, changed = process_file(file_path, fix=args.fix)
        if has_issue:
            issues.append(file_path)
        if changed:
            fixed.append(file_path)

    if args.fix:
        if fixed:
            print(f"[encoding-guard] Reparados {len(fixed)} archivo(s).")
            for f in fixed:
                print(f"  - {f}")
        else:
            print("[encoding-guard] Sin cambios. Formato UTF-8 estable.")
        return 0

    if issues:
        print(f"[encoding-guard] Detectados problemas en {len(issues)} archivo(s):")
        for f in issues:
            print(f"  - {f}")
        print("[encoding-guard] Ejecuta: python encoding_guard.py --fix")
        return 1

    print("[encoding-guard] OK: no se detecto mojibake.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
