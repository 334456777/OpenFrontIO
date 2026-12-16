# 疆域争霸：这个游戏从哪里来

这个文件夹里运行的是 **OpenFront** 的一个**非官方修改版**，对外地址是 https://games.yusteven.com/openfrontio/ 。

## 来源

- 原作：**OpenFront**，一款浏览器即时战略游戏，玩家在真实世界地图上扩张领土。
  - 官网：https://openfront.io
  - 原始源码：https://github.com/openfrontio/OpenFrontIO
  - 版权：© OpenFront and Contributors
- 本修改版的源码：https://github.com/334456777/OpenFrontIO （`self-hosted` 分支），是上面原始仓库的 fork。
  - 当前部署的提交：`{{COMMIT}}`
  - 对应的源码：https://github.com/334456777/OpenFrontIO/tree/{{COMMIT}}
  - 改了什么、为什么改：见仓库根目录的 `MODIFICATIONS.md`（`app/MODIFICATIONS.md` 是同一份）。

这不是 OpenFront 官方站点，也没有得到 OpenFront 官方的认可。按 OpenFront 许可证的附加条款，修改版不能用 “OpenFront” 作主标题，所以这里叫“疆域争霸”，并在页面上注明“基于 OpenFront”。

## 许可证

- 代码：GNU AGPL-3.0，外加 OpenFront 的第 7 节附加条款，全文见 `app/LICENSE`。
  - 页面上必须保留 “© OpenFront and Contributors” 版权声明（页脚和加载画面都有）。
  - 网站必须向每位访问者提供修改后的完整源码：页脚的“源代码”链接指向当前部署的那个提交。**以后改了游戏再部署，要先把改动推到 fork，再部署那个提交**（`deploy.sh` 会检查这一点）。
- 素材：`resources/` 里的素材是 CC BY-SA 4.0，见 `app/LICENSE-ASSETS`。
- OpenFront 的专有素材（`proprietary/`：Logo、标题字体、背景音乐等）**没有**部署到这里，换成了这个 fork 自己画的替代图（CC BY-SA 4.0），所以这里的游戏没有背景音乐。

## 文件夹结构

| 路径                             | 内容                                                             |
| -------------------------------- | ---------------------------------------------------------------- |
| `app/`                           | 当前版本，指向 `releases/<提交号>/`                              |
| `releases/`                      | 每次部署一个目录，保留最近 3 个                                  |
| `node/`                          | 专给这个游戏用的 Node.js 24（系统的 Node 版本太旧）              |
| `server.env`                     | 服务器设置，权限 600，里面有随机生成的管理密钥                   |
| `run.sh`、`ecosystem.config.cjs` | pm2 用来启动服务器（进程名 `openfrontio`）                       |
| `logs/`                          | 服务器日志（`/etc/logrotate.d/openfrontio` 每天轮转，保留 7 份） |
| `.npm-cache/`                    | npm 下载缓存                                                     |

nginx 站点配置在 `/etc/nginx/sites-available/games.yusteven.com`，原件是 `app/deploy/self-hosted/pi/` 里的同名文件。

## 运行方式

- 服务器以开发模式（`GAME_ENV=dev`）运行。正式模式要求玩家用 OpenFront 官方账号服务登录，而那个服务是闭源的。所以这里没有账号、商店、排位赛和皮肤，单人模式、公开大厅和私人房间都能玩。
- 端口：主服务器 3000，工作进程 3001、3002。对外只通过 nginx 访问（这几个端口在局域网里也能连上，路由器不要转发它们）。
- 常用命令：
  - 看状态：`pm2 ls`
  - 看日志：`pm2 logs openfrontio`
  - 重启：`pm2 restart openfrontio`

## 更新

在本地仓库（Windows 上的 `Desktop\OpenFrontIO`）里：改代码，提交，推到 fork 的 `self-hosted` 分支，然后运行 `deploy/self-hosted/deploy.sh`。脚本会在本地构建，再传到这里。
