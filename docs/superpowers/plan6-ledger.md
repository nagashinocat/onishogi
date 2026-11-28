# SDD ledger — plan: docs/superpowers/plans/2026-11-28-stances-and-skills.md
User approved spec 15 at 10:23 (OK). Also asked: 戦場もしっかり作り込もう (pending clarification → plan 7).
Task 1 BASE 20c6a3b. Implementer a264bf0a15dd1a44a: DONE_WITH_CONCERNS (890bf21). Commits interleave with plan-7 atmosphere agent (5a8c9b9; a80e2d1 also carries test/web/atmosphere.test.js) — history verified intact; review package excludes atmosphere files.
Ruling: decoy (影武者) flag lures units whose RESOLVED stance is attack (auto-front included); guard/siege/protect ignore it — matches stance meaning; cost if wrong: decoy weaker, tunable in Task 5.
Ruling: siege units fighting enemies within 3m is accepted; s1 fort reachability handled by Task 5 balance — cost: s1 feels less siege-y until then.
Task 1 review dispatched: a58aff1576bd098dd (opus) → task-1-review.md
Task 1 review: spec ✅, quality needs-fix. Important: guardAlly aggro Infinity (stances.js:78-80) — back 'auto' units chase unbounded. 8 minors in task-1-review.md.
Task 1: minor (deferred): see task-1-review.md Minor list (visibility.js header lacks rally; no test auto-front lured / back not; unused createCpu import in fortSiege.test.js; +5 others) — final review to triage.
Task 1: fix round 1/5 dispatched (resume a264bf0a15dd1a44a), FIX_BASE 890bf21
Task 1 fix round 1: 78786b1 (guardAlly bounded: GUARD_ALLY_WARD_RADIUS 8 + AGGRO_RADIUS; 3 minors done). s5 now 0/45.
Ruling: s5「水の陣」winnability test marked todo until Task 5 — balance belongs to Task 5; cost: s5 unwinnable in interim builds (not published). TASK 5 MUST RE-ENABLE IT.
Task 1 fix round 1: +2ed986b (s5 todo). npm test 466 pass/1 todo. Scoped re-review dispatched a5ee21eefd8157b73 → task-1-rereview-1.md
Task 1: fix round 1/5 (4 addressed, 0 open; commits 890bf21..2ed986b)
Task 1: complete (commits 20c6a3b..2ed986b, review clean)
Task 2 BASE 2ed986b
Task 2 implementer dispatched: ae3c762b871cbff8e (opus). Ruling: waiting scheme units ignore rally until their scheme fires — keeps ambushes hidden; cost: rally weaker for scheme-heavy armies.
Task 2 implementer ae3c762b871cbff8e: DONE_WITH_CONCERNS (42860e6, 7cb20c6, 3226ead). s3 80%→27% (CPU melee wait at rockfall) → Task 4/5. Stopgap DEFAULT_SCHEME_AT {dx0,dy20}; share links get default at until Task 4.
Ruling: "attacked" includes zone damage (fire/poison) — a waiting ambusher burned by fire would plausibly react; cost: slightly easier to flush ambushers.
Note for Task 3: waiting scheme units leave formation spots; position-based formation bonuses/skills must handle them (carry into Task 3 dispatch).
Task 2 review dispatched (opus) → task-2-review.md
Task 2 review: spec ✅, quality needs-fix. Important: posts never released when scheme impossible (strategist/caster dead, map-disallowed). 7 minors in task-2-review.md.
Ruling: units waiting on a scheme post don't join ultimates (百発万中) until released — keeps ambush hidden; cost: ultimate weaker while ambush is set.
Task 2: minor (deferred): see task-2-review.md Minor list (except 百発万中 item, ruled above) — final review to triage.
Task 2: fix round 1/5 dispatched (resume ae3c762b871cbff8e), FIX_BASE 3226ead
Task 2 fix round 1: c313cc5 (npm test 479 pass/1 todo). Re-review dispatched ad8e4e2dd5a9f3abc → task-2-rereview-1.md
Task 2: fix round 1/5 (2 addressed, 0 open; commits 3226ead..c313cc5)
Task 2: minor (deferred): ultimate accepted 'ok' and spent when all joiners posted (could be 'no-target'); caster killed during cast window doesn't stop scheme; unit listed in two schemes holds one post.
Task 2: complete (commits 2ed986b..c313cc5, review clean)
Task 3 BASE c313cc5
Task 3 implementer dispatched: a2e105bccbf0bb1cd (opus).
Ruling: posted scheme units excluded from formation skills; empty participants → 'not-active' (not used). Ruling: 'used' persists for the battle even if the bonus re-forms (spec "1回ずつ").
User request 11:34: smaller pop words → controller 72fc1ac (popPx 40→26). User request 11:35: rally plays horagai → controller commit (sfx 'horagai'); wiring added to task-4-brief.
Task 3 implementer a2e105bccbf0bb1cd: DONE_WITH_CONCERNS (2f16a8d, d5d0962, faf6712, 124118a). Order field is `skill` (context.md says bonus — stale).
Ruling: 大将の一喝 must not reveal the general — centre it on the team's formation centre (mean of living non-posted units), not the general. Cost: slightly less thematic.
Ruling: 亀甲の構え revealing the protected unit is accepted — the ファランクス bonus already visibly rings that unit.
Task 3 review a9474171e957c0e6e: spec ❌ (一喝 still general-centred), 2 Important (一喝 centre; bash consumes firstHit). 6 minors.
Ruling: bash hit does not consume firstHit (a shove). Minors pulled into fix: mirror test compares content; 回りこみ target from visible enemies only (fallback enemy fort side).
Task 3: minor (deferred): remaining 4 minors in task-3-review.md — final review to triage.
Task 3: fix round 1/5 dispatched (resume a2e105bccbf0bb1cd), FIX_BASE 124118a
Task 3 fix round 1: 1f76471 (keepFirstHit flag in combat.js; strategist excluded from bash). npm test 506 pass/1 todo. Re-review a1242ad06fcbe273a → task-3-rereview-1.md
Task 3: fix round 1/5 (4 addressed, 0 open; commits 124118a..1f76471)
Task 3: complete (commits be745af^..1f76471 [own: 2f16a8d d5d0962 faf6712 124118a 1f76471], review clean)
Task 4 BASE 1f76471
Ruling: plan 7 Task 2 (terrain sim) runs in parallel with plan 6 Task 4 (web UI) — disjoint dirs (src/sim vs web/src); cost: possible test/helpers or stage-data merge friction, handled by explicit-path staging.
Task 4 implementer dispatched: a263d41de668ccd79 (opus)
Task 4 implementer a263d41de668ccd79: DONE_WITH_CONCERNS (5d06ca6 deaf5e9 a8a094a 06f8df0 590c857 af48afd c637f04 e47c5bf). npm test 549/1 todo; --final e2e clean. Stages (on HEAD terrain): s1 87 s2 80 s3 53 s4 40 s5 20. s4 dropped 奇襲. Every scheme incl. toki/kagemusha needs a placement. Bottom bar 160px (6px over framing).
Task 4 review dispatched (opus) → task-4-review.md
Task 4 review a99614337f74ecfe0: spec ✅, quality approved. 9 minors in task-4-review.md.
Task 4: minor (deferred, ACT ON before publish): toast/camera/bar height mismatch (short phones 667px: ~38px field under bar, toast over rally buttons); own scheme placements not shown in battle; howto rally picture labels differ from real buttons. Others (old CSS, page dots, no terrain legend on placement map, auto line cuts a row, duplicated stance normalisation) → final review triage.
Task 4: complete (commits 5d06ca6..e47c5bf, review clean). Stage baseline on HEAD: s1 87 s2 80 s3 67 s4 40 s5 20.
Ruling: plan6 Task 5 (balance) is merged with plan7 Task 4 (balance/stages) and runs after plan7 Task 3 lands, so stage 6 and terrain are balanced together; the three ACT-ON minors ride along in that task. Cost: one combined larger task.
Task 5 (combined with plan7 Task 4) BASE 0cc2978; brief rewritten (task-5-brief.md) incl. gate durability ≥30 s with defenders, s5 todo re-enable, 3 ACT-ON minors.
Task 5 implementer dispatched: a1116e4be33395f2c (opus)
Task 5 implementer a1116e4be33395f2c: DONE_WITH_CONCERNS (8b5dd6f..4ce4afa). npm test 570/0 todo; e2e ok. GUARD_FORT_RADIUS 8→12, gateHp 400→900. Max stance combo 71.7% (all-auto). Stages 87/80/60/40/20/20. Gate with defenders never broke (45/45); undefended 32 s median.
Concerns: RPS partial (auto beats siege & guard); shiro all-guard loses to all-siege (ranged guardFort ignores siegers shooting gate from ~9 m outside, beyond 12 m from fort); s6 wins only via general kill; split armies weak 16–40%.
Task 5 review dispatched (opus) → task-5-review.md
Task 5 review a512ff1f5265a4ab2: spec ❌ — Important: (1) shiro guard loses to siege (guardFort never fires back at in-range enemies outside radius); (2) castle gate unbreakable (0/75).
Ruling: guardFort with no in-radius target attacks enemies already in its attack range without chasing — lifts constants-only for this stances.js change; cost: guard slightly stronger everywhere, re-measured.
Ruling: gateHp retuned ~500–600; with defenders hold ≥30 s (median 40–90 s), siege can break it; pinned by test. stages.mjs seeds must differ.
Minors pulled in: howto split-army hint; toast vs own fort at 375×667; scheme marker distinct from terrain. Concern 1 (auto beats both) & 4 accepted as Minor.
Task 5: fix round 1/5 dispatched (resume a1116e4be33395f2c), FIX_BASE 4ce4afa
Task 5 fix round 1: f0b7628 690451a 5693813 f929831 df038af f656291. npm test 575; e2e ok. gateHp 750 (defended hold ≥31 s, median 66.5; all-siege breaks 16/75). Stages 89/73/69/63/32/28. Max combo 77.2%. Finding 2 (gate) addressed per numbers; finding 1 (shiro guard vs siege) still open 18–46.
Ruling: guardFort targets visible enemies that attacked own gate/fort in last 60 ticks at any distance, approaching only to attack range, then returns to post. Cost: guards leave the wall line briefly.
Task 5: fix round 2/5 dispatched (resume a1116e4be33395f2c), FIX_BASE f656291. Re-review will cover rounds 1+2 (4ce4afa..HEAD) — deviation: one scoped re-review for two rounds since round 1 left finding 1 visibly open by the implementer's own numbers.
Task 5 fix round 2: NEEDS_CONTEXT. Gate-attacker rule made shiro worse (14–50); inside-gate extension fixed shiro (35–29) but broke gate (needs ~2100 hp) and s6 (82–98%).
Task 5: parked — shiro all-guard vs all-siege — Ruling: walls make guard-fort a weak counter on 城攻め by design; revert round-2 commits (6207c77, 7f52a5f) to round-1 balance; measure which stance counters siege on shiro and teach it via howto + s6 hint. Cost: RPS not uniform across maps; documented for players.
Task 5: fix round 3/5 dispatched (resume a1116e4be33395f2c): revert + counter table + hint.
Task 5 fix round 3: reverts 8ff7694 89c4e06 + 494e675 + 6b04317. npm test 576; e2e ok. shiro counter = all-attack 64%. Scoped re-review over 4ce4afa..HEAD dispatched.
Task 5: fix rounds 1–3 (2 Important: 1 addressed, 1 parked-by-ruling; minors addressed; commits 4ce4afa..6b04317)
Task 5: complete (commits e1b3af8^..6b04317, 1 parked)
Final whole-branch review (plans 6+7, 08d36f5..6b04317) dispatched: a1e8a0fb101e730c4 (opus) → final-review.md
Final review a1e8a0fb101e730c4: With fixes. Important: (1) travelling scheme units visible → placement leak (must fix); (2) bash hit marks reveal hidden enemies. Minor to fix: shared water texture repeat. Other deferred/parked: OK to ship (strategy-screen DOM growth predates branch).
Final fix wave dispatched (single agent, opus), FIX_BASE 6b04317
Final fix wave: ae773e8 297e0f6 ad53777 93ecd42 a5a7fda. npm test 582; e2e ok. Stages 89/77/69/63/33/28. Scoped re-review dispatched.
Published 1795861747-3d8f (from a5a7fda). Plan 6 done.
