package com.liuyuansong.traininglog;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class GithubUpdates {
    private static final String REPOSITORY = "WC-Killer/TrainingLog";
    private static final String API = "https://api.github.com/repos/" + REPOSITORY;
    private static final Pattern VERSION = Pattern.compile("v?(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})");
    private static final int MAX_RELEASE_JSON = 512 * 1024;
    private static final long MAX_APK = 100L * 1024 * 1024;

    static final class Release {
        final String version;
        final long id;
        final long bytes;
        final String sha256;

        Release(String version, long id, long bytes, String sha256) {
            this.version = version;
            this.id = id;
            this.bytes = bytes;
            this.sha256 = sha256;
        }
    }

    Release latest(String currentVersion) throws IOException {
        HttpURLConnection connection = request(new URL(API + "/releases/latest"), "application/vnd.github+json");
        try {
            if (connection.getResponseCode() != 200) throw new IOException("版本服务暂不可用");
            try (InputStream stream = connection.getInputStream();
                 ByteArrayOutputStream data = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int read;
                while ((read = stream.read(buffer)) >= 0) {
                    if (data.size() + read > MAX_RELEASE_JSON) throw new IOException("版本信息超出限制");
                    data.write(buffer, 0, read);
                }
                return parseRelease(new JSONObject(new String(data.toByteArray(), StandardCharsets.UTF_8)), currentVersion);
            } catch (JSONException | IllegalArgumentException error) {
                throw new IOException("版本信息无效", error);
            }
        } finally {
            connection.disconnect();
        }
    }

    static Release parseRelease(JSONObject json, String current) throws JSONException, IOException {
        if (json.getBoolean("draft") || json.getBoolean("prerelease")) return null;
        String tag = json.getString("tag_name");
        if (compareVersions(tag, current) <= 0) return null;
        String version = tag.startsWith("v") ? tag.substring(1) : tag;
        JSONArray assets = json.getJSONArray("assets");
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.getJSONObject(i);
            if (!("Training-Diary-" + version + ".apk").equals(asset.optString("name"))) continue;
            long id = asset.optLong("id");
            long size = asset.optLong("size");
            String digest = asset.optString("digest");
            if (id > 0 && size > 0 && size <= MAX_APK && digest.matches("sha256:[0-9a-f]{64}")
                    && "uploaded".equals(asset.optString("state"))) {
                return new Release(version, id, size, digest.substring(7));
            }
            break;
        }
        throw new IOException("此版本的安装包尚未就绪");
    }

    static int compareVersions(String left, String right) {
        Matcher lhs = VERSION.matcher(left);
        Matcher rhs = VERSION.matcher(right);
        if (!lhs.matches() || !rhs.matches()) throw new IllegalArgumentException("Unsupported version");
        for (int i = 1; i <= 3; i++) {
            int result = Integer.compare(Integer.parseInt(lhs.group(i)), Integer.parseInt(rhs.group(i)));
            if (result != 0) return result;
        }
        return 0;
    }

    void download(Release release, File file) throws IOException {
        URL url = new URL(API + "/releases/assets/" + release.id);
        for (int hop = 0; hop < 4; hop++) {
            HttpURLConnection connection = request(url, "application/octet-stream");
            try {
                int status = connection.getResponseCode();
                if (status == 200) {
                    try (InputStream stream = connection.getInputStream()) {
                        copyVerified(stream, release, file);
                    }
                    return;
                }
                if (status != 301 && status != 302 && status != 303 && status != 307 && status != 308) break;
                String destination = connection.getHeaderField("Location");
                if (destination == null) break;
                url = new URL(url, destination);
                if (!validDownloadHost(url)) throw new IOException("下载地址无效");
            } finally {
                connection.disconnect();
            }
        }
        throw new IOException("GitHub 安装包下载失败");
    }

    static boolean validDownloadHost(URL url) {
        String host = url.getHost();
        return "https".equals(url.getProtocol()) && url.getUserInfo() == null
                && (url.getPort() == -1 || url.getPort() == 443)
                && ("api.github.com".equals(host) || "github.com".equals(host)
                || "release-assets.githubusercontent.com".equals(host)
                || "objects.githubusercontent.com".equals(host));
    }

    static void copyVerified(InputStream stream, Release release, File file) throws IOException {
        final MessageDigest hash;
        try {
            hash = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException error) {
            throw new IOException("无法校验安装包", error);
        }
        boolean valid = false;
        try {
            long written = 0;
            try (FileOutputStream output = new FileOutputStream(file)) {
                byte[] buffer = new byte[65536];
                int read;
                while ((read = stream.read(buffer)) >= 0) {
                    if (Thread.currentThread().isInterrupted()) throw new IOException("下载已取消");
                    written += read;
                    if (written > release.bytes) throw new IOException("安装包大小不符");
                    output.write(buffer, 0, read);
                    hash.update(buffer, 0, read);
                }
            }
            if (written != release.bytes || !hex(hash.digest()).equals(release.sha256)) {
                throw new IOException("安装包校验失败");
            }
            valid = true;
        } finally {
            if (!valid) file.delete();
        }
    }

    private static String hex(byte[] bytes) {
        char[] result = new char[bytes.length * 2];
        String digits = "0123456789abcdef";
        for (int i = 0; i < bytes.length; i++) {
            int b = bytes[i] & 255;
            result[i * 2] = digits.charAt(b >>> 4);
            result[i * 2 + 1] = digits.charAt(b & 15);
        }
        return new String(result);
    }

    private static HttpURLConnection request(URL url, String accept) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(12000);
        connection.setReadTimeout(20000);
        connection.setRequestProperty("User-Agent", "TrainingDiary-Android");
        connection.setRequestProperty("Accept", accept);
        if ("api.github.com".equals(url.getHost())) {
            connection.setRequestProperty("X-GitHub-Api-Version", "2022-11-28");
        }
        return connection;
    }
}
