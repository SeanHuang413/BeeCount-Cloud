"""Names stored in the existing investment kind column (16 characters)."""
import unicodedata
from typing import Annotated

from pydantic import BeforeValidator, Field

BUILTIN_KINDS = {"股票": "stock", "etf": "etf", "基金": "fund", "债券": "bond", "其他": "other"}


def normalize_kind(value):
    if not isinstance(value, str):
        raise ValueError("投资类型必须是文字")
    value = unicodedata.normalize("NFC", value.strip())
    if not value or any(unicodedata.category(char).startswith("C") for char in value):
        raise ValueError("请输入有效投资类型")
    key = value.casefold()
    return BUILTIN_KINDS.get(key, key if key in {"stock", "fund", "bond", "other"} else value)


InvestmentKind = Annotated[str, Field(min_length=1, max_length=16), BeforeValidator(normalize_kind)]
