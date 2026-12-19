package com.liuyuansong.traininglog;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;

import java.io.File;
import java.io.IOException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

final class AppUpdater {
    private static final long CHECK_INTERVAL = TimeUnit.HOURS.toMillis(6);
    private static final String LAST_CHECK = "last_check";
    private final MainActivity activity;
    private final SharedPreferences preferences;
    private final GithubUpdates source = new GithubUpdates();
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private boolean busy;
    private boolean resumed;
    private boolean awaitingPermission;
    private boolean awaitingDownloadedApk;
    private GithubUpdates.Release pending;
    private AlertDialog dialog;

    AppUpdater(MainActivity activity) {
        this.activity = activity;
        this.preferences = activity.getSharedPreferences("app_updates", 0);
    }

    void onResume() {
        resumed = true;
        if (awaitingPermission) {
            awaitingPermission = false;
            if (Build.VERSION.SDK_INT < 26 || activity.getPackageManager().canRequestPackageInstalls()) {
                openInstaller();
            } else {
                toast("尚未允许安装应用。可从右上角重新检查更新。");
            }
            return;
        }
        if (awaitingDownloadedApk) offerDownloadedUpdate();
        else if (pending != null) showAvailable();
        else check(false);
    }

    void onPause() { resumed = false; }

    void destroy() {
        if (dialog != null) dialog.dismiss();
        executor.shutdownNow();
    }

    void check(boolean manual) {
        if (busy || showingDialog()) return;
        if (pending != null) {
            showAvailable();
            return;
        }
        long now = System.currentTimeMillis();
        long elapsed = now - preferences.getLong(LAST_CHECK, 0L);
        if (!manual && elapsed >= 0 && elapsed < CHECK_INTERVAL) return;
        preferences.edit().putLong(LAST_CHECK, now).apply();
        busy = true;
        if (manual) toast("正在检查更新…");
        executor.execute(() -> {
            GithubUpdates.Release result = null;
            String message = null;
            try {
                result = source.latest(installed().versionName);
                if (result == null) message = "已是最新版本";
            } catch (Exception error) {
                message = "暂时无法检查更新，请稍后重试";
            }
            GithubUpdates.Release release = result;
            String status = message;
            activity.runOnUiThread(() -> {
                busy = false;
                if (activity.isDestroyed()) return;
                pending = release;
                if (resumed && release != null) showAvailable();
                else if (resumed && manual) toast(status);
            });
        });
    }

    private void showAvailable() {
        if (!resumed || busy || showingDialog() || pending == null) return;
        GithubUpdates.Release release = pending;
        dialog = new AlertDialog.Builder(activity)
                .setTitle("发现新版本 " + release.version)
                .setMessage("下载后可覆盖安装，训练记录会继续保存在本机。")
                .setNegativeButton("稍后", (d, which) -> pending = null)
                .setPositiveButton("下载更新", (d, which) -> download(release))
                .setOnCancelListener(d -> pending = null)
                .show();
    }

    private void download(GithubUpdates.Release release) {
        if (busy) return;
        pending = null;
        busy = true;
        toast("正在下载并校验更新…");
        executor.execute(() -> {
            File apk = UpdateApkProvider.file(activity);
            File directory = apk.getParentFile();
            File temporary = null;
            String failure = null;
            try {
                if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException();
                temporary = File.createTempFile("download-", ".apk", directory);
                source.download(release, temporary);
                validateApk(temporary, release.version);
                if (apk.exists() && !apk.delete()) throw new IOException();
                if (!temporary.renameTo(apk)) throw new IOException();
            } catch (Exception error) {
                failure = "更新下载或校验失败，可从右上角重试";
            } finally {
                if (temporary != null) temporary.delete();
            }
            String status = failure;
            activity.runOnUiThread(() -> {
                busy = false;
                if (activity.isDestroyed()) return;
                if (status != null) {
                    toast(status);
                } else if (resumed) {
                    requestInstall();
                } else {
                    awaitingDownloadedApk = true;
                }
            });
        });
    }

    private void offerDownloadedUpdate() {
        if (!awaitingDownloadedApk || busy || showingDialog()) return;
        awaitingDownloadedApk = false;
        dialog = new AlertDialog.Builder(activity).setTitle("更新已下载")
                .setNegativeButton("稍后", null)
                .setPositiveButton("安装", (d, which) -> requestInstall())
                .show();
    }

    private void requestInstall() {
        if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
            dialog = new AlertDialog.Builder(activity)
                    .setTitle("允许安装训练日记更新")
                    .setMessage("Android 要求为本应用开启安装权限。返回后会显示系统安装确认。")
                    .setNegativeButton("取消", null)
                    .setPositiveButton("打开系统设置", (d, which) -> {
                        try {
                            awaitingPermission = true;
                            activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + activity.getPackageName())));
                        } catch (RuntimeException error) {
                            awaitingPermission = false;
                            toast("无法打开安装权限设置");
                        }
                    }).show();
            return;
        }
        openInstaller();
    }

    private void openInstaller() {
        Intent install = new Intent(Intent.ACTION_VIEW)
                .setDataAndType(UpdateApkProvider.uri(activity), UpdateApkProvider.MIME)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            activity.startActivity(install);
        } catch (RuntimeException error) {
            toast("无法打开系统安装界面");
        }
    }

    private void validateApk(File apk, String version) throws IOException, PackageManager.NameNotFoundException {
        PackageInfo current = installed();
        PackageInfo candidate = activity.getPackageManager().getPackageArchiveInfo(apk.getAbsolutePath(), signingFlags());
        if (candidate == null || !activity.getPackageName().equals(candidate.packageName)
                || versionCode(candidate) <= versionCode(current) || !version.equals(candidate.versionName)
                || !sameSigners(current, candidate)) throw new IOException("安装包与当前应用不匹配");
    }

    private PackageInfo installed() throws PackageManager.NameNotFoundException {
        return activity.getPackageManager().getPackageInfo(activity.getPackageName(), signingFlags());
    }

    private static boolean sameSigners(PackageInfo current, PackageInfo candidate) {
        Signature[] from = signatures(current);
        Signature[] to = signatures(candidate);
        return from != null && from.length > 0 && to != null
                && new HashSet<>(Arrays.asList(from)).equals(new HashSet<>(Arrays.asList(to)));
    }

    @SuppressWarnings("deprecation")
    private static int signingFlags() {
        return Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
    }

    @SuppressWarnings("deprecation")
    private static Signature[] signatures(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= 28) return info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners();
        return info.signatures;
    }

    @SuppressWarnings("deprecation")
    private static long versionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    private boolean showingDialog() { return dialog != null && dialog.isShowing(); }
    private void toast(String text) { Toast.makeText(activity, text, Toast.LENGTH_SHORT).show(); }
}
