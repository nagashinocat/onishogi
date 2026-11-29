# Task 4 report: formation type bonuses (spec 18)

## Progress
- [x] sim: src/sim/formationTypes.js, FORMATION_TYPE_RULES, validateArmy 'bad-formation-type', battle/modifiers wiring
- [x] sim tests (test/formationTypes.test.js) + fuzz mixes formation types
- [x] strategy model (setFormationType / formationTypeChoices / auto-clear) + tests
- [x] strategy UI 「陣形の型」 row (390×844, 375×667 screenshots)
- [x] opening effect (own type only) + tests
- [x] zukan: 5 basic cards + art
- [x] howto line
- [x] share v3 (v2 still readable) + tests
- [x] stages: unchanged (all stage enemies use preset formations); stages.mjs before/after identical
- [x] npm test 666/666
- [x] full e2e (`node tools/screenshot.mjs --final`): exit 0, errors none, small tap targets none
- [x] commits: 26bba4c wip, final feat commit

## What was built
**Sim**
- `src/sim/formationTypes.js` (new): `FORMATION_TYPE_IDS/NAMES`, `presetIdOf/isPresetFormation` (a formation is a preset when its position set equals a preset's, the same rule as the 「型どおりの〇〇」 bonus; swapping units keeps it a preset, moving one makes it custom), `formationTypeCounts`, `qualifyingFormationTypes` ([] on presets), `nearFormationTypes` (count = minCount−1), `initFormationType` (start of battle), `applyFormationTypes` (per tick).
- Counting: all 10 slots incl. general and strategist. 鉄壁の陣 counts the start-of-battle resolved stance (`army.stances` or the formation's auto stance; auto back half = guardAlly counts).
- Effects (numbers in `FORMATION_TYPE_RULES`, constants.js): tekiheki → `battle.forts[team] = { hp: 780, maxHp: 780 }` (forts now always carry `maxHp`); mouko → per-tick effect `atk ×1.15` (source `ft:mouko`) on all own living units; kongou → `taken ×0.85`; jiu → `heal ×1.3` (healMul is the receiver's multiplier, so all healing the team receives); takanome → `range += 1` at spawn for own non-strategist ranged units (before rangeMul).
- `validateArmy`: `formationType` must be undefined/null or a qualifying type id; preset formations → `bad-formation-type`; also errors if roles/formation/stances are broken (cannot count). No silent clearing in the sim. `copyArmy` keeps it (`null` when absent).
- visibility.js header: enemy `formationType` and `ft:` effects are not for the UI; forts are visible buildings (see concerns).

**Web**
- strategyModel: `setFormationType(army, id|null)` (same id or null deselects; non-qualifying → unchanged army), `formationTypeChoices(army)` → `{ preset, selected, choices, near }`; `setRole`, `moveSlot`, `applyPreset`, `setStance` clear an invalid selection (`keepType`). `newArmy`/`defaultOpponent`/stage armies carry `formationType: null`. Strategy screen also clears a stale saved selection on mount.
- Strategy UI: new 「陣形の型」 card between 陣形ボーナス and 計略: qualifying types as cards (icon + name + short effect, tap to select, selected glows gold/red, tap again to deselect, 「1つ選べます」 when 2+), dashed grey 「あと1体で〇〇の陣」 hints, 「決まった陣形には型はつきません（鬼を動かすと自分の陣形に）」 on presets, 「タップして型を選ぼう」 when choices exist but none picked. Screens: docs/screens/strategy-types.png (390×844), strategy-types-small.png (375×667), strategy-types-preset.png.
- Opening effect: own type is the first formation item (`formationBonus:type:<id>`, color `OPENING_COLORS.type`), rings/lines on the counted units. Enemy type never shown (same rule as enemy formation bonuses: openingBonuses only reads myTeam). Screen: docs/screens/opening-type.png (dev param `&ftype=` in battleView).
- HUD: `controlsState.forts.maxes { mine, enemy }`; fort bar uses its own max (780 shows a full bar).
- Zukan: 5 basic `formationBonus` cards with ids `type:tekiheki` … (no 陣形技, `skill: null`), art in cardArt.js.
- Howto 陣形 page: 「自分で並べると、役職や守りを4体で／「陣形の型」を1つ選べます。」 (still 15 pages).
- Share: **format bumped to v3**; 3 bits after stances (0 = none, 1..5 = `FORMATION_TYPE_CODES`). v2 codes still decode with `formationType: null`; v1 still 'old-version'. Tests: round-trip of each type + null, a real v2 fixture code, preset+type → 'bad-army'.

## Decisions
- Player-chosen only; the model never auto-picks a type (dispatcher ruling: tap to select / deselect). With all-auto stances any custom formation has 5 guardAlly, so 鉄壁の陣 is almost always offered.
- Fuzz: `fuzzArmy` picks a type for custom formations deterministically from the formation name number (no extra rng draws, so other fuzz armies/orders are unchanged); ~1/5 of fuzz armies get a type. Mirror fuzz and colour-swap tests pass.
- Stages: all six stage enemies use preset formations, so none can have a type; nothing changed. `node tools/stages.mjs 3` output before and after is byte-identical.

## Tests
- npm test: 666/666 pass (new: test/formationTypes.test.js 16 tests — each type's condition and effect incl. measured 1.15× damage, two-type player choice, preset rejection, resolved-stance counting, mirror per type, invalid input; plus strategyModel, share, openingBonuses, discovery, howto, battleLoop updates).

## E2E
`node tools/screenshot.mjs --final` passed (exit 0, "errors: none", "small tap targets (<44px): none"); final-strategy.png shows the 陣形の型 card with the preset line. Regenerated final-*.png committed.

## Concerns
- Enemy fort HP: the enemy fort's hp/max are shown as before (now 780 for 鉄壁の陣), which lets a player infer the enemy chose 鉄壁の陣. I treated the fort as a visible building; if this should be hidden, the HUD could show the enemy bar as a fraction only.
- Name closeness: 鉄壁 (formation bonus) and 鉄壁の陣 (type) can appear together in the opening cards.
- tools/screenshot.mjs gained the types/opening-type shots (outside the strict task area, needed to view the UI).
