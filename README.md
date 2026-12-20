# 全球旅行指南

一个可以旋转、缩放的三维地球。点选国家，打开这一站的城市、景点、小众去处，以及 B 站旅行博主镜头下的目的地。界面是简体中文，数据都在本地，不需要后端，也不需要地图密钥。

这是一份个人旅行足迹作品：21 个去过的国家都有完整中文攻略，并在地球上用金色标出。新加坡和摩纳哥在 1:110m 国界里没有多边形，所以用可点击的图钉标出。其余国家即使还没有多日攻略，也会给出小众景点和已核对的博主视频，而不会停在空白页。打开国家面板时，顶部会先看到一张风景明信片；博主卡片则配上视频封面和从公开标题、简介、标签里核对过的实拍细节。

已写好 33 个目的地攻略，其中 21 国标记为「已去过」：葡萄牙、西班牙、比利时、德国、法国、瑞士、卢森堡、荷兰、捷克、意大利、希腊、摩纳哥、摩洛哥、新加坡、马来西亚、印度尼西亚、中国、韩国、日本、美国、加拿大。另有泰国、印度、土耳其、英国、冰岛、埃及、南非、墨西哥、巴西、秘鲁、澳大利亚、新西兰。

## 本地运行

需要 Node.js 18 或更新版本。

```bash
npm install
npm run dev
```

浏览器打开 [http://127.0.0.1:4731/global-travel-guide/](http://127.0.0.1:4731/global-travel-guide/)。开发服务器和正式构建都挂在这个子路径上，和 GitHub Pages 项目站点一致。

拖拽地球旋转，滚轮或双指缩放，点击国家、图钉或金色标记。顶部可以切换「我去过的 21 国」「全部攻略」「B站博主路线」。搜索框可以跳到国家、城市、小众景点或博主。

检查数据是否完整：

```bash
npm run validate
```

## 构建与部署

```bash
npm run build
npm run preview
```

`dist/` 是纯静态文件。`vite.config.js` 里的 `base` 是 `/global-travel-guide/`，脚本、样式、国界、指南和地表贴图都会从该子路径加载。

线上地址是 [https://duimalves94-beep.github.io/global-travel-guide/](https://duimalves94-beep.github.io/global-travel-guide/)。推送到 `main` 后，`.github/workflows/deploy.yml` 会执行 `npm ci` 和 `npm run build`，再用 `actions/upload-pages-artifact` 与 `actions/deploy-pages` 发布到 GitHub Pages。仓库的 Pages 来源要选 GitHub Actions。

本地按正式产物、并带上子路径检查：

```bash
npm run build
mkdir -p /tmp/gh-pages/global-travel-guide
cp -a dist/. /tmp/gh-pages/global-travel-guide/
python3 -m http.server 4759 --directory /tmp/gh-pages
```

然后打开 [http://127.0.0.1:4759/global-travel-guide/](http://127.0.0.1:4759/global-travel-guide/)。

## 数据文件

- `public/data/guides.json`：完整旅行攻略。`visited: true` 表示足迹里的国家。
- `public/data/niche-spots.json`：每个国界要素，以及新加坡、摩纳哥，都有 2–3 个小众景点。键优先用 `iso2`，北塞浦路斯和索马里兰没有 `iso2`，改用 `iso3`。
- `public/data/bloggers.json`：已核对的 B 站旅行视频。只收录真实 BV 号，不编造链接。每条含视频封面、回退图，以及 2–3 条博主实拍细节。
- `public/data/heroes.json`：57 个国家的风景图、地点名和 Wikimedia 署名。
- `public/data/microstates.json`：新加坡、摩纳哥的图钉坐标。
- `public/data/countries.geojson`：Natural Earth 国界。

## 如何添加一个国家攻略

1. 打开 `public/data/guides.json`，在 `countries` 数组末尾加一个对象。
2. `iso2` 和 `iso3` 必须能对上 `public/data/countries.geojson`。新加坡和摩纳哥除外，它们写在 `microstates.json` 里，并要有坐标。
3. 每个国家写 2 到 4 个城市，每个城市至少 2 个景点。`lat` 是纬度，`lng` 是经度，东经和北纬为正。
4. 保存后刷新页面。底部芯片、搜索和地球上的标记会一起出现。
5. 再跑一次 `npm run validate`。

`id` 用在网址哈希里，例如 `#KR/seoul/gyeongbokgung`，同一国家内不要重复。`camera` 是点开国家时飞到的位置，`altitude` 越小离地面越近。

## 数据从哪来

- 国界：Natural Earth 1:110m 国家界，公有领域。中文名来自其中的 `NAME_ZH`，已收成只保留几何和少量字段的 `public/data/countries.geojson`。
- 地表与地形：NASA Blue Marble 及地形晕渲，随 three-globe 示例提供。
- 云层：globe.gl 云层示例所用纹理，源自 [webgl-earth](https://github.com/turban/webgl-earth)，本站做了缩小。
- 博主视频：公开检索核对过的 BV 号与标题。卡片文案是为本站写的导语；「博主实拍细节」只来自对应视频的公开标题、简介和标签。
- 风景图与回退图：Wikimedia Commons，面板上保留作者、来源和许可署名。B 站封面仅作视频缩略图，并链回原视频。

旅行文字是供安排行程的简介，不是实时票务。面板里也写了：开放时间和票价出发前再核对。部分地区的实地开放取决于安全与许可，页面只提供方向，不代替出发前的官方信息。

## 技术栈

Vite、原生 JavaScript、[globe.gl](https://github.com/vasturiano/globe.gl) / Three.js。没有账号系统，也没有构建期以外的服务。
