"""Helpers for keeping personal data out of logs."""


def mask_phone(phone: str | None) -> str:
    """+919876541234 -> +91******1234. Keeps the country code and the last 4 digits only."""
    raw = (phone or "").strip()
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) <= 4:
        return "*" * len(digits)
    if raw.startswith("+") and len(digits) > 10:
        cc = digits[: len(digits) - 10]
        return f"+{cc}{'*' * 6}{digits[-4:]}"
    return f"{'*' * (len(digits) - 4)}{digits[-4:]}"
