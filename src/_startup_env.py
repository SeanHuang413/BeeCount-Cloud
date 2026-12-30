# !!! 顺序关键 !!!
# 必须在**任何** `from .routers ...` 之前把 JWT 密钥灌进 env。部分 router
# 模块(write.py)顶层有 `settings = get_settings()`,`get_settings` 是
# @lru_cache 的 —— 首次调用会冻结当前 env 里的 JWT_SECRET。若先触发 routers
# 导入、再 ensure_jwt_secret,settings 已经缓存了默认占位符,后续 env 变更
# 不再被反映,下面 production 校验就会 raise。
from .bootstrap import ensure_jwt_secret

ensure_jwt_secret()
