# Aislewise

Can a cinema move six group bookings to a smaller screen? Counting seats gives the wrong answer. In Plan 17, Fox needs A4–A5 and Owl needs B2–B3. Bee needs either pair. Even with 16 seats available for 14 people, the transfer fails. In Plan 18 the hold on A3 moves to A1. Fox takes A2–A3 and everyone fits.

Download [Aislewise.html](Aislewise.html) and open it locally. Switch plans or preview all six workable hold exchanges. Previews use the original data and change nothing. All bookings and rules are fictional.

## Replay from the repository root

Use Node 24 and npm. The first install fetches the locked dependencies. All checks then run locally, without an account or model.

```sh
npm ci --ignore-scripts --no-fund --no-audit
npm test
npm run replay
npm run demo
```

Replay builds each image from [the rule](notes/common/seating/SKILL.md) and one transfer note using `@knolo/box` 0.1.2. It checks both pins, mounts each image in an isolated home and calls `@knolo/mcp` 0.2.4 over stdio. Ask `screenchange` for the snapshot and `blockpolicy uninterrupted` for the seating rule. Each query must return exactly one object. Calls to `knolo_get` retrieve the full notes. The application checks both texts, enforces the requested screen and revision, then solves the retrieved job.

`@knolo/cli` 6.2.11 exports redacted receipts. Replay verifies and cites four stored and four fresh receipts, then compares decisions. New receipt IDs and timestamps can vary. The image bytes must match. To inspect just one receipt after install, run

```sh
npx --no-install knolo receipt verify proof/r17/snapshot.receipt.json --pack proof/r17/skills.v5
npx --no-install knolo receipt cite proof/r17/snapshot.receipt.json --pack proof/r17/skills.v5
```

| Image | Snapshot | Group rule | Decision |
|---|---|---|---|
| [17](proof/r17/pin.json) | [verify](proof/r17/snapshot.verify.json) · [cite](proof/r17/snapshot.cite.json) | [verify](proof/r17/rule.verify.json) · [cite](proof/r17/rule.cite.json) | [Conflict](proof/r17/decision.json) |
| [18](proof/r18/pin.json) | [verify](proof/r18/snapshot.verify.json) · [cite](proof/r18/snapshot.cite.json) | [verify](proof/r18/rule.verify.json) · [cite](proof/r18/rule.cite.json) | [Full seating](proof/r18/decision.json) |

```text
17 sha256    3acda86af60b1dfda370040cc1996a9c400bf48b735317f212ce4ed5598b0d7e
   stateRoot sha256-636fd86c5355c75a67ef496dc78ad43a264afa9f8fcb9885d56e729d2fbbfa9d
18 sha256    939b466e7711097027814d7b19883c641f019ee08b77500def8e8378f9386c8e
   stateRoot sha256-8145340d10b885bd835e32d85e034ae7686b84114cacdb43a1f6c4860a0bae67
```

A valid receipt checks retrieval integrity against a particular image. The caller must supply the trusted revision. Receipts cannot prove freshness, the seating calculation, or permission to move a hold. The tests include a genuine but stale record, a changed hit, a wrong image, all 153 two-hold layouts and 98,304 smaller cases checked against a separate search.

## Check another layout

Copy [example.json](example.json) outside the repository, edit it and run `node check.mjs path/to/job.json`. This mode needs only Node and produces no receipts. Split rows at physical gaps. Mark aisle seats explicitly. Use anonymous alphanumeric group IDs. Search is exact and can be exponential, so stick to small transfers (at most 48 seats and ten groups). An infeasible result includes one smallest conflict and a seating for the remaining members of that conflict after each omission. A proposal preserves hold count only. Staff must check whether a hold may move.

Based on Knolo's [mount](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md), [receipt](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) and [citation](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/verified-answer.md) guides. OpenAI Codex designed and implemented this example, wrote the tests and generated the documentation. The code, notes and example data use [Apache-2.0](LICENSE).
