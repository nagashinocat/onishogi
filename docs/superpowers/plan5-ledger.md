# SDD ledger — plan: docs/superpowers/plans/2026-11-28-feedback-round.md
User 09:48 feedback: fort not attacked, guard general/fort, growth not visible, cute SE, hidden schemes via combinations. Artifact 92db86d2-c535-4030-ba44-9dbfeec56da7 version 1795826464-bbc7.
Task 4: done (b28481f). Note: default army already satisfies 逆茂木/影武者/奇襲/伏兵/水攻め → revealed on first edit
Ruling: role-only schemes (逆茂木・奇襲・伏兵・水攻め・影武者) become basic; hidden schemes are the 5 potion combinations (爆弾投擲・毒煙・麻痺毒散布・毒落とし穴・爆ぜる柵), discovered by forming them; default newArmy back to balanced 近3バ3遠2癒2; s1 reward → 毒煙 — matches the user's 'find by changing combinations' expectation and avoids instant reveals — cost: fewer hidden schemes
User 10:13: wants explicit priority stances (砦優先/敵兵優先/砦守り優先/味方守り優先), schemes placed anywhere then triggered with timing, formation-bonus small actions. Task 2 (auto guard behaviour) ON HOLD — superseded by stances; brainstorming in progress.
Task 1: done (6bdd554..51484c6). Root cause: fort only attacked when no enemy target; defenders 8–11 m in front always gave a target. Fix: tapping the enemy fort = siege order (fighters within 10 m attack fort even with enemies). Growth: values correct but +8% invisible → display scale ×2.5 of growth + bounce. Concern: stage 1 with new default army may be lost before reaching fort — recheck after stance redesign.
Task 1: review Needs-fixes (CPU scripts trigger siege; siege state permanent) — Ruling: accept as interim; stage re-measure after change s1 87% 65s / s2 80% 92s / s3 60% 64s / s4 47% 66s / s5 27% 63s — ordering intact; stance system (plan 6) replaces this rule — cost: none
Task 3: review approved (minors: sprite pool starvation risk, font check per spawn, dead scheme pop branch)
Task 2: superseded by spec 15 stances (plan 6)
Interim publish of plan 5 next.
PUBLISHED interim plan 5: version 1795828950-fda7
