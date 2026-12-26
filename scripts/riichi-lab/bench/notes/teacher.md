# 拿 mortal 當老師改 `standard`

## 第二輪驗證的標準（開跑之前就定好）

- 新版：`standard:keep=true,keepNear=1`；舊版：`standard`。
- 對 `basic` ×3、對 `majiang` ×3，各 4,800 場，種子 `final`。擬合用的是種子 `teach`，第一輪用的是 `teach-tune`，這批牌山都沒用過。舊版直接用決選的成績。
- 看每局輸贏，新 − 舊，同牌山成對，誤差以牌山為單位。
- **通過**：兩桌都沒有比較低，而且至少一桌高超過 2 個誤差；放槍率沒有高超過 2 個誤差。
- 打滿才判定，中途不停、不加場。

## 結果：沒通過

對 `basic` +7 ± 30，對 `majiang` −8 ± 29，都沒有超過 2 個誤差。參數維持關閉，細節見 `docs/bot-research.md`。

# 拆解：mortal 多贏的點數來自哪一類決定

由 `standard` 打，只有一類局面換 mortal 決定（`mix:<類別>`，分類見 `teacher/mix.js`），看每局輸贏比 `standard` 多多少。

- 五類：`call`、`riichi`、`threat`、`near`、`far`，不重疊，合起來是全部的決定。
- 對 `basic` ×3、對 `majiang` ×3，每類每桌 2,400 場，種子 `final` 的牌山 0～599，和決選的 `standard`、mortal 同牌山成對比較。
- 這是找方向用的，不是驗收。之後改出來的打法要用全新的種子驗證。同時看十個數字，單一個剛超過 2 個誤差不算確定。
- 核對：五類全換和 mortal 逐欄相同、都不換和 `standard` 逐欄相同（對 `basic`，牌山 0、1）。

## 拆解結果（每格 2,400 場，和 `standard` 成對的每局差，± 是 1 倍誤差）

| 換 mortal 決定 | 對 basic ×3 | 對 majiang ×3 |
|---|---:|---:|
| near | +107 ± 42 | +105 ± 39 |
| threat | +36 ± 30 | +73 ± 31 |
| far | +19 ± 30 | +20 ± 31 |
| call | −25 ± 34 | +1 ± 28 |
| riichi | −57 ± 22 | −35 ± 19 |
| 五類全換（mortal） | +96 ± 47 | +179 ± 43 |

出錯都是 0。先改 near（選牌），再改 threat（攻守）；立直、叫牌不學。

# 第三輪：換牌好處、對副露少退

- 候選：A `swap=1`、B `swap=1,swapDeep=2`、C `dangerOpen=0.4`、D `swap=1,swapDeep=2,dangerOpen=0.4`。
- 挑選：種子 `final`、牌山 0～599，對 `majiang` ×3 各 2,400 場；A、B 另外對 `basic` ×3（`basic` 不吃碰，C 沒有作用，D 等於 B）。
- 挑兩桌合起來每局差最高、而且沒有一桌低超過 1 個誤差的那一個；都沒有比 `standard` 高就停。
- 驗收：選出來的只有一個，用全新種子 `keep-valid2`，新舊各打 4,800 場 ×2 桌。通過標準同第二輪。
