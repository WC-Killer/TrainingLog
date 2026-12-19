package com.liuyuansong.traininglog;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private static final String CHECK_UPDATE = "https://" + HOST + "/check-update";
    private WebView webView;
    private AppUpdater updater;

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
                        return new WebResourceResponse(type, type.equals("image/png") ? null : "UTF-8",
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
            case "fitness.css": return "text/css";
            case "shell.js":
            case "training.js":
            case "calendar.js":
            case "fitness-model.js":
            case "fitness-ui.js": return "application/javascript";
            case "icon.png": return "image/png";
            default: return null;
        }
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
        webView.destroy();
        super.onDestroy();
    }
}
