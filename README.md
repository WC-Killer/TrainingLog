# 训练日记 · Training Diary

训练日记是一个独立的安卓健身记录应用，从「我们的回忆」的健身模块拆出。训练和动作资料保存在手机本机。使用训练记录和数据统计无需登录。

[下载最新版 APK](https://github.com/WC-Killer/TrainingLog/releases/latest)

## 功能

- 训练日历支持按年月回看，区分无氧、有氧、计划和已完成训练。
- 力量训练支持逐组记录次数、重量和递减段，也可以带入上次训练。
- 有氧训练可记录跑步等项目的距离、时长与配速。
- 动作库支持检索、动作设置和按记录修正历史分类。
- 数据统计支持日期筛选、趋势选点和查看当天训练。
- 「我的」提供主题与深色模式、kg/lb 切换、JSON 备份恢复、帮助和更新。单位切换保留原始重量和统计计算口径。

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
