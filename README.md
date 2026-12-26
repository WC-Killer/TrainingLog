# 训练日记 · Training Diary

在健身房记每组重量和次数，回家看动作历史和训练趋势。训练日记是一款 Android 健身记录 App，训练和动作保存在手机上，无需注册。

[下载最新版 Android APK](https://github.com/WC-Killer/TrainingLog/releases/latest) · [所有版本](https://github.com/WC-Killer/TrainingLog/releases) · [反馈问题](https://github.com/WC-Killer/TrainingLog/issues/new)

| 记训练 | 查动作 | 看趋势 |
| --- | --- | --- |
| 左右滑动切换周，点月份展开日历。选日期后记录每组重量和次数。支持带入上次训练、递减组和有氧。 | 内置 260 个动作和有氧项目，先按部位浏览，再在分类内搜索或按器械筛选。也可从首页直接搜全库。 | 按日期查看训练次数、训练容量和肌群分布，点图查看日期和数值。 |

可在「我的」切换 kg / lb、调整外观、备份或恢复训练记录。

**Training Diary** is an Android workout log for lifting and cardio. Log sets, reps, and weight, review exercise history and trends, and export your local data. No account required.

![训练记录、动作分类、分类列表、统计和外观设置](docs/android-preview.png)

截图为 Android 版界面预览，使用示例训练数据。

## 1.0.12 更新

- 动作库改为两级目录。首页按训练部位分类，并提供「我的动作」「全部动作」和全库搜索。分类页支持按器械筛选。
- 「动作设置」可删除自建动作。删除后从动作库和新训练选择中移除，已有训练记录与历史详情仍可查看。
- 新版纸刊主题放大了训练容量、统计数字和动作标题。首页插画随本地日期循环，支持深浅模式和三种数字字体。
- 已安装 1.0.8 可从「我的 → 检查更新」直接升级到 1.0.12。按 Android 提示覆盖安装。

## 1.0.8 更新

- 首次打开就能离线浏览 248 个力量与自重动作、12 个有氧项目。动作详情展示训练部位、器械和动作要领。
- 记录训练时点「从动作库选」，可跨部位和器械多选。保存计划时可先选动作，开练后再补组数、重量和次数。
- 「我的动作」集中显示自建、设置过或记入训练的项目。内置目录不计入训练量，也不写入个人备份。
- 青柠、樱花、海洋、薄荷、日落各有浅色和深色两种配色，可在「我的 → 外观设置」预览或跟随系统。

## 1.0.7 更新

- 点底部中央的加号开始训练。在记录页选好日期后，可以直接补记那一天。
- 编辑时点「上次」列里的成绩，就能带入对应组的重量和次数。递减段和删除操作收在每组右侧的菜单里。
- 动作库用肌群示意图标出训练部位。统计页先显示趋势图，点选图上的数据点可查看日期和数值。

## 安装和更新

1. 从 Releases 下载 `Training-Diary-<版本>.apk`。最低支持 Android 6.0。
2. 已安装旧版时直接覆盖安装。沿用包名 `com.liuyuansong.traininglog`、原签名与本地存储位置。
3. 从 1.0.3 起，打开 App 会定期自动检查稳定版本。从 1.0.4 起，手动入口位于「我的 → 检查更新」。选择「下载更新」后，App 校验安装包，再交给 Android 安装界面确认。
4. 部分手机首次需要为「训练日记」开启安装应用权限。返回 App 后按系统提示安装。

在「我的 → 数据备份与恢复」可以导出本应用的训练记录和动作资料。选择由训练日记导出的 JSON 时会先显示备份内容数量，确认后替换本机对应数据。

## 从源码构建

用 Android Studio 打开仓库目录，安装 Android SDK 34，并使用 JDK 17。

```powershell
.\gradlew.bat :app:assembleDebug
```

APK 位于 `app/build/outputs/apk/debug/`。自行构建的 APK 使用本机调试签名。覆盖官方版本需要使用相同的签名证书。

| 路径 | 内容 |
| --- | --- |
| `app/src/main/assets` | 训练日历、编辑器、动作库和统计页面，以及数据模型 |
| `app/src/main/java/com/liuyuansong/traininglog` | 安卓 WebView、更新查询、安装包校验和系统安装入口 |
| `app/src/main/res` | 应用名称、主题和桌面图标 |

## 发布版本

发布前递增 `app/build.gradle` 中的 `versionCode` 和 `versionName`，用与上一版相同的证书签名。将稳定版发布到 Releases，标签采用 `vX.Y.Z`，安装包命名为 `Training-Diary-X.Y.Z.apk`。标成预发布的版本不会被稳定版更新检查推荐。App 对照 GitHub 提供的 SHA-256、安装包尺寸、版本、包名和已安装应用的签名。

运行期间的训练记录、动作资料和签名密钥应保存在设备或发布者本机。仓库中的 Android 界面资源和源码可通过 GitHub 浏览。
