package com.liuyuansong.traininglog;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private static final String CHECK_UPDATE = "https://" + HOST + "/check-update";
    private static final int EXPORT_BACKUP = 21;
    private static final int IMPORT_BACKUP = 22;
    private static final int BACKUP_LIMIT = 8 * 1024 * 1024;
    private WebView webView;
    private AppUpdater updater;
    private byte[] pendingBackup;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        updater = new AppUpdater(this);
        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        webView.addJavascriptInterface(new TrainingDevice(), "TrainingDevice");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request.isForMainFrame() && CHECK_UPDATE.equals(request.getUrl().toString())) {
                    updater.check(true);
                    return true;
                }
                return !START.equals(request.getUrl().toString());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return readAsset(request.getUrl());
            }
        });
        setContentView(webView);
        webView.loadUrl(START);
    }

    private WebResourceResponse readAsset(Uri url) {
        if ("https".equals(url.getScheme()) && HOST.equals(url.getAuthority())) {
            String name = url.getLastPathSegment();
            if (name != null && url.getPathSegments().size() == 1) {
                String type = contentType(name);
                if (type != null) {
                    try {
                        return new WebResourceResponse(type, type.startsWith("image/") || type.startsWith("font/") ? null : "UTF-8",
                                getAssets().open(name));
                    } catch (IOException ignored) {
                        // Report unknown or missing resources as a local 404.
                    }
                }
            }
        }
        byte[] body = "Not found".getBytes(StandardCharsets.UTF_8);
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                java.util.Collections.emptyMap(), new ByteArrayInputStream(body));
    }

    private static String contentType(String name) {
        switch (name) {
            case "index.html": return "text/html";
            case "app.css":
            case "fitness.css":
            case "editorial.css":
            case "themes.css":
            case "glass.css": return "text/css";
            case "shell.js":
            case "preferences.js":
            case "training.js":
            case "calendar.js":
            case "sharing.js":
            case "fitness-model.js":
            case "exercises.js":
            case "fitness-ui.js": return "application/javascript";
            case "dm-serif-display.ttf": return "font/ttf";
            case "cover-1.webp":
            case "cover-2.webp":
            case "cover-3.webp":
            case "cover-4.webp":
            case "cover-5.webp":
            case "cover-6.webp":
            case "cover-7.webp":
            case "cover-8.webp":
            case "theme-paper.webp":
            case "theme-pop.webp":
            case "theme-glass.webp":
            case "tide.webp":
            case "crystal.webp": return "image/webp";
            case "plates.png":
            case "icon.png": return "image/png";
            default: return null;
        }
    }

    private final class TrainingDevice {
        @JavascriptInterface
        public boolean shareTrainingImage(String image) {
            try {
                Intent send = TrainingShareProvider.createImageIntent(MainActivity.this, image);
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    try {
                        startActivity(Intent.createChooser(send, "分享训练"));
                    } catch (RuntimeException error) {
                        notifyUser("无法打开分享面板");
                    }
                });
                return true;
            } catch (IOException | RuntimeException error) {
                return false;
            }
        }

        @JavascriptInterface
        public String versionName() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (PackageManager.NameNotFoundException ignored) {
                return "";
            }
        }

        @JavascriptInterface
        public void appearance(boolean dark, String hex) {
            if (hex == null || !hex.matches("#[0-9a-fA-F]{6}")) return;
            runOnUiThread(() -> {
                int color = Color.parseColor(hex);
                getWindow().setStatusBarColor(color);
                getWindow().setNavigationBarColor(color);
                View decor = getWindow().getDecorView();
                int value = decor.getSystemUiVisibility();
                int mask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= 26) mask |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                decor.setSystemUiVisibility(dark ? value & ~mask : value | mask);
                if (Build.VERSION.SDK_INT < 26 && !dark) getWindow().setNavigationBarColor(Color.BLACK);
            });
        }

        @JavascriptInterface
        public void exportBackup(String filename, String text) {
            if (filename == null || !filename.matches("Training-Diary-[0-9-]+\\.json") || text == null) return;
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            runOnUiThread(() -> {
                if (bytes.length > BACKUP_LIMIT) {
                    notifyUser("备份文件不能超过 8 MB");
                    return;
                }
                pendingBackup = bytes;
                Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json")
                        .putExtra(Intent.EXTRA_TITLE, filename);
                if (!openDocuments(picker, EXPORT_BACKUP)) pendingBackup = null;
            });
        }

        @JavascriptInterface
        public void chooseBackup() {
            runOnUiThread(() -> openDocuments(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*"), IMPORT_BACKUP));
        }
    }

    private boolean openDocuments(Intent picker, int request) {
        try {
            startActivityForResult(picker, request);
            return true;
        } catch (RuntimeException error) {
            notifyUser("无法打开系统文件选择器");
            return false;
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != EXPORT_BACKUP && request != IMPORT_BACKUP) return;
        byte[] export = pendingBackup;
        pendingBackup = null;
        Uri uri = data == null ? null : data.getData();
        if (result != RESULT_OK || uri == null || !"content".equals(uri.getScheme())) return;
        new Thread(() -> {
            if (request == EXPORT_BACKUP) writeBackup(uri, export);
            else readBackup(uri);
        }, "training-backup").start();
    }

    private void writeBackup(Uri uri, byte[] bytes) {
        if (bytes == null) {
            notifyUser("本次备份已中断，请重新导出");
            return;
        }
        try (OutputStream output = getContentResolver().openOutputStream(uri, "wt")) {
            if (output == null) throw new IOException("Unavailable destination");
            output.write(bytes);
        } catch (IOException | RuntimeException error) {
            notifyUser("无法写入备份文件");
            return;
        }
        notifyUser("训练备份已保存");
    }

    private void readBackup(Uri uri) {
        try (InputStream input = getContentResolver().openInputStream(uri);
             ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            if (input == null) throw new IOException("Unavailable file");
            byte[] buffer = new byte[8192];
            int read;
            while ((read = input.read(buffer)) != -1) {
                if (bytes.size() + read > BACKUP_LIMIT) {
                    notifyUser("备份文件不能超过 8 MB");
                    return;
                }
                bytes.write(buffer, 0, read);
            }
            String json = JSONObject.quote(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
            runOnUiThread(() -> {
                if (!isDestroyed()) webView.evaluateJavascript("window.importTrainingBackup(" + json + ")", null);
            });
        } catch (IOException | RuntimeException error) {
            notifyUser("无法读取备份文件");
        }
    }

    private void notifyUser(String text) {
        runOnUiThread(() -> {
            if (!isDestroyed()) Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
        });
    }

    @Override
    public void onBackPressed() {
        webView.evaluateJavascript("Boolean(window.trainingBack && window.trainingBack())", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        updater.onResume();
    }

    @Override
    protected void onPause() {
        updater.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        updater.destroy();
        setContentView(new android.widget.FrameLayout(this));
        webView.removeJavascriptInterface("TrainingDevice");
        webView.destroy();
        super.onDestroy();
    }
}
