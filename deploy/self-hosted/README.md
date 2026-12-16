# Self-hosted deployment

This folder builds and deploys this fork to https://games.yusteven.com/openfrontio/ . The server is a Raspberry Pi reached as `ssh pai`, behind Cloudflare and nginx. See `../../MODIFICATIONS.md` for what the fork changes.

```bash
git push fork HEAD:self-hosted     # publish first: the site links this commit as its source
deploy/self-hosted/deploy.sh       # build locally, upload, restart
```

| File              | Role                                                                                                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deploy.conf`     | Host, paths, title, versions                                                                                                                                                      |
| `build.sh`        | Builds `git archive <commit>` into `.deploy/dist` with the sub-path base and the footer source link. It drops `proprietary/` and adds the stand-ins and the branding.             |
| `make-assets.mjs` | This fork's stand-ins for the proprietary logo, favicon and icons (CC BY-SA 4.0)                                                                                                  |
| `brand.mjs`       | Gives the build its own title (LICENSE section 7(c)) and points the web-app manifest at the sub-path                                                                              |
| `deploy.sh`       | Checks the commit is pushed, builds, uploads to `~/games/openfrontio/releases/<sha>` on the Pi, installs runtime dependencies there (linux-arm64), updates nginx and restarts pm2 |
| `pi/`             | Files installed on the Pi: nginx site, `run.sh`, pm2 `ecosystem.config.cjs`, and the folder's README, which says where the game comes from                                        |

The server runs with `GAME_ENV=dev`: OpenFront's production mode requires its closed-source account API. Anonymous players, single player, public lobbies and private lobbies work. Accounts, the store and ranked play do not.

## Local copy to play

`deploy/self-hosted/local-install.sh` installs the same bundle into `local-play/` (git-ignored), separate from the development checkout. `local/launcher.mjs` starts the game servers and stands in for nginx, so you can play at http://localhost:9100/openfrontio/ by double-clicking `local-play/开始游戏.cmd`. It needs ports 3000–3002 and 9100, so the development server (`npm run dev`) cannot run at the same time.
