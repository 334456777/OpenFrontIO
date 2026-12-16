# Modifications / 修改说明

This repository is an **unofficial fork** of [openfrontio/OpenFrontIO](https://github.com/openfrontio/OpenFrontIO), modified by GitHub user [334456777](https://github.com/334456777) starting **2026-12-16**. It is not affiliated with or endorsed by OpenFront. The public build runs at https://games.yusteven.com/openfrontio/ under its own title, “疆域争霸” (Territory Wars).

本仓库是 [openfrontio/OpenFrontIO](https://github.com/openfrontio/OpenFrontIO) 的**非官方 fork**，由 GitHub 用户 [334456777](https://github.com/334456777) 自 **2026-12-16** 起修改，与 OpenFront 官方无关，也未获其认可。公开部署在 https://games.yusteven.com/openfrontio/ ，标题为“疆域争霸”。

Based on upstream commit `4348cb6ea8d8dfa561a37c1a8091673aa76e6f3c` (2026-12-15). Changes are on the `self-hosted` branch; `git diff 4348cb6 self-hosted` shows all of them.

## What changed / 改了什么

1. **No ads / 去广告**
   - `index.html`: removed the AdShield, Playwire RAMP (`ramp.js` and its config), googletag and Google Ads (AW-) scripts. Analytics, Cloudflare beacon and Turnstile are kept.
   - `src/client/Main.ts`: `window.adsEnabled` is always `false`. This is the existing ad-free path, so no gutter, header, corner or in-game ad units and no Admiral load.
   - `src/client/components/PlayPage.ts`: removed the `<news-box>` promo carousel and the mobile `<steam-wishlist>`.
   - `src/client/components/Footer.ts`: removed the “Buy on Steam” button.
   - `src/client/hud/layers/WinModal.ts`: the end-of-game promo slot (Steam, Discord, store looks) is no longer rendered.
2. **Simplified Chinese / 汉化**
   - `resources/lang/zh-CN.json`: added the ~3,200 missing strings (machine-assisted). The existing translations are unchanged. Keys are reordered to follow `en.json`.
   - `src/client/LangSelector.ts`: defaults to `zh-CN` when the player has not picked a language.
3. **Sub-path deployments / 子路径部署**
   - `src/client/BasePath.ts` (new) and `vite.config.ts` (`OPENFRONT_BASE_PATH`): the client can be built for a sub-path such as `/openfrontio/`. With the default `/`, nothing changes.
   - `src/client/ClientEnv.ts`, `src/client/Main.ts`, `src/client/BootInterrupts.ts`: same-origin server URLs and path parsing respect that base.
   - `src/client/ServerList.ts`: a page on a real hostname whose account API is a loopback address (a dev-mode server published as-is, `DOMAIN=localhost`) no longer polls the server list. That API can only exist on the player's own machine, and its failures were reported as a backend outage that disabled Create/Join lobby.
4. **License notices / 许可证声明**
   - `src/client/components/Footer.ts` and `resources/lang/{en,zh-CN}.json`: builds made with `VITE_OPENFRONT_SOURCE_URL` show an “unofficial self-hosted build, modified from OpenFront (AGPL-3.0)” line and a link to the exact source commit (AGPL-3.0 section 13). The “© OpenFront and Contributors” notice is kept.
5. **Self-hosting tooling / 自建部署工具**: `deploy/self-hosted/` (new). Builds and deploys the public site:
   - It leaves OpenFront's proprietary assets (`proprietary/`) out of the public build, replacing the visible ones with this fork's own images (`make-assets.mjs`, CC BY-SA 4.0).
   - It gives the public build its own title, so “OpenFront” is not its primary title (`brand.mjs`, LICENSE section 7(c)).
   - It refuses to deploy a commit that has not been pushed here.
   - `local-install.sh` and `local/launcher.mjs` install the same build as a separate local copy to play.
6. **Contributor notes / 开发说明**: `CLAUDE.md` describes this fork's workflow, the license terms public builds must keep, sub-path URL handling and the zh-CN translation rule. It also corrects the upstream notes on `CDN_BASE` and `npm test`, and states the Node/npm requirement and the manual format/lint step.

## Licenses / 许可证

Unchanged from upstream:

- Code: AGPL-3.0 with OpenFront's section 7 additional terms (`LICENSE`).
- Assets in `resources/`: CC BY-SA 4.0 (`LICENSE-ASSETS`).
- `proprietary/`: OpenFront's proprietary license. These assets stay in this repository as they are upstream, but this fork's public build does not use them.

All modifications in this fork are released under the same licenses as the files they change.
