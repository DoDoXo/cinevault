package com.dodoxo.cinevault;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Window;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.Iterator;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import org.json.JSONObject;

@CapacitorPlugin(name = "NativeUi")
public class NativeUiPlugin extends Plugin {
    private static final ExecutorService IO_EXEC = Executors.newCachedThreadPool();
    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());
    private static final OkHttpClient BASE_HTTP_CLIENT = new OkHttpClient.Builder()
        .followRedirects(true)
        .followSslRedirects(true)
        .retryOnConnectionFailure(true)
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(18, TimeUnit.SECONDS)
        .build();

    static OkHttpClient getSharedHttpClient() {
        return BASE_HTTP_CLIENT;
    }

    @PluginMethod
    public void setOrientation(PluginCall call) {
        String mode = call.getString("mode", "portrait");
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }
        activity.runOnUiThread(() -> {
            if ("landscape".equalsIgnoreCase(mode)) {
                activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            } else {
                activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_USER_PORTRAIT);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setImmersive(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }
        activity.runOnUiThread(() -> {
            Window window = activity.getWindow();
            if (window == null) {
                call.resolve();
                return;
            }
            WindowCompat.setDecorFitsSystemWindows(window, !enabled);
            WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(window, window.getDecorView());
            if (controller != null) {
                if (enabled) {
                    controller.setSystemBarsBehavior(
                        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    );
                    controller.hide(WindowInsetsCompat.Type.systemBars());
                } else {
                    controller.show(WindowInsetsCompat.Type.systemBars());
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.layoutInDisplayCutoutMode = enabled
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
                window.setAttributes(lp);
            }
            if (enabled) {
                window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } else {
                window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setKeepScreenOn(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            Window window = activity.getWindow();
            if (window != null) {
                if (enabled) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void openNativePlayer(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.trim().isEmpty()) {
            call.reject("Missing stream URL");
            return;
        }
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }
        Intent intent = new Intent(activity, NativePlayerActivity.class);
        intent.putExtra(NativePlayerActivity.EXTRA_URL, url.trim());
        intent.putExtra(NativePlayerActivity.EXTRA_TITLE, call.getString("title", "幕境"));
        Double posSec = call.getDouble("position", 0.0);
        intent.putExtra(NativePlayerActivity.EXTRA_POSITION_MS, Math.max(0L, Math.round((posSec != null ? posSec : 0.0) * 1000.0)));
        JSObject headersObj = call.getObject("headers");
        if (headersObj != null) {
            JSONObject clean = new JSONObject();
            Iterator<String> keys = headersObj.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                String v = headersObj.getString(k);
                if (v != null && !v.isEmpty()) {
                    try {
                        clean.put(k, v);
                    } catch (Exception ignored) {
                    }
                }
            }
            intent.putExtra(NativePlayerActivity.EXTRA_HEADERS_JSON, clean.toString());
        }
        // 片头/片尾跳过点（毫秒）与自动跳过开关
        Double skipIntroMs = call.getDouble("skipIntroEnd", 0.0);
        Double skipOutroMs = call.getDouble("skipOutroStart", 0.0);
        intent.putExtra(NativePlayerActivity.EXTRA_SKIP_INTRO_MS, Math.max(0L, Math.round(skipIntroMs != null ? skipIntroMs : 0.0)));
        intent.putExtra(NativePlayerActivity.EXTRA_SKIP_OUTRO_START_MS, Math.max(0L, Math.round(skipOutroMs != null ? skipOutroMs : 0.0)));
        intent.putExtra(NativePlayerActivity.EXTRA_AUTO_SKIP_INTRO, Boolean.TRUE.equals(call.getBoolean("autoSkipIntro", false)));
        intent.putExtra(NativePlayerActivity.EXTRA_AUTO_SKIP_OUTRO, Boolean.TRUE.equals(call.getBoolean("autoSkipOutro", false)));
        startActivityForResult(call, intent, "onNativePlayerResult");
    }

    @ActivityCallback
    private void onNativePlayerResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject out = new JSObject();
        Intent data = result != null ? result.getData() : null;
        if (data != null) {
            long posMs = data.getLongExtra(NativePlayerActivity.EXTRA_POSITION_MS, 0L);
            long durMs = data.getLongExtra(NativePlayerActivity.EXTRA_DURATION_MS, 0L);
            boolean completed = data.getBooleanExtra(NativePlayerActivity.EXTRA_COMPLETED, false);
            out.put("position", posMs / 1000.0);
            out.put("duration", durMs / 1000.0);
            out.put("completed", completed);
        } else {
            out.put("position", 0.0);
            out.put("duration", 0.0);
            out.put("completed", false);
        }
        call.resolve(out);
    }

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        Context ctx = getContext();
        JSObject out = new JSObject();
        try {
            PackageInfo info = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
            out.put("versionName", info.versionName != null ? info.versionName : "2.6.0");
            out.put("versionCode", code);
            out.put("packageName", ctx.getPackageName());
            call.resolve(out);
        } catch (Exception e) {
            out.put("versionName", "2.6.0");
            out.put("versionCode", 240);
            out.put("packageName", ctx.getPackageName());
            call.resolve(out);
        }
    }

    @PluginMethod
    public void httpRequest(PluginCall call) {
        final String url = call.getString("url", "");
        final String method = call.getString("method", "GET").toUpperCase();
        final JSObject headersObj = call.getObject("headers");
        final String bodyStr = call.getString("data", null);
        final int timeoutMs = Math.max(2000, Math.min(30000, call.getInt("timeout", 10000)));
        if (url == null || url.isEmpty()) {
            call.reject("Missing URL");
            return;
        }
        IO_EXEC.execute(() -> {
            try {
                OkHttpClient client = BASE_HTTP_CLIENT.newBuilder()
                    .connectTimeout(timeoutMs, TimeUnit.MILLISECONDS)
                    .readTimeout(timeoutMs, TimeUnit.MILLISECONDS)
                    .build();
                Request.Builder rb = new Request.Builder().url(url);
                String contentType = "application/json; charset=utf-8";
                if (headersObj != null) {
                    Iterator<String> keys = headersObj.keys();
                    while (keys.hasNext()) {
                        String k = keys.next();
                        String v = headersObj.getString(k);
                        if (v != null) {
                            rb.header(k, v);
                            if ("content-type".equalsIgnoreCase(k)) contentType = v;
                        }
                    }
                }
                if ("GET".equals(method) || "HEAD".equals(method)) {
                    rb.method(method, null);
                } else {
                    String payload = bodyStr != null ? bodyStr : "";
                    rb.method(method, RequestBody.create(payload, MediaType.parse(contentType)));
                }
                try (Response resp = client.newCall(rb.build()).execute()) {
                    JSObject resHeaders = new JSObject();
                    for (String name : resp.headers().names()) {
                        resHeaders.put(name.toLowerCase(), resp.header(name));
                    }
                    List<String> cookies = resp.headers("Set-Cookie");
                    if (cookies != null && !cookies.isEmpty()) {
                        resHeaders.put("x-cv-set-cookie", String.join("; ", cookies));
                    }
                    String txt = resp.body() != null ? resp.body().string() : "";
                    JSObject out = new JSObject();
                    out.put("status", resp.code());
                    out.put("data", txt);
                    out.put("headers", resHeaders);
                    call.resolve(out);
                }
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Network error");
            }
        });
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        final Context ctx = getContext();
        final Activity activity = getActivity();
        if (ctx == null || activity == null) {
            call.reject("Activity unavailable");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            try {
                Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(permIntent);
            } catch (Exception ignored) {}
            call.reject("NEED_INSTALL_PERMISSION");
            return;
        }
        final JSArray arr = call.getArray("urls");
        if (arr == null || arr.length() == 0) {
            call.reject("Missing APK download URLs");
            return;
        }
        IO_EXEC.execute(() -> {
            Exception lastErr = null;
            OkHttpClient client = BASE_HTTP_CLIENT.newBuilder()
                .connectTimeout(15000, TimeUnit.MILLISECONDS)
                .readTimeout(60000, TimeUnit.MILLISECONDS)
                .build();
            File dir = new File(ctx.getCacheDir(), "updates");
            if (!dir.exists()) dir.mkdirs();
            File apkFile = new File(dir, "Lumiere-update.apk");
            for (int i = 0; i < arr.length(); i++) {
                String dlUrl = arr.optString(i, "");
                if (dlUrl == null || !dlUrl.startsWith("https://")) continue;
                try {
                    Request req = new Request.Builder()
                        .url(dlUrl)
                        .header("User-Agent", "LUMIERE-Android-Updater/2.6")
                        .build();
                    try (Response resp = client.newCall(req).execute()) {
                        if (!resp.isSuccessful() || resp.body() == null) {
                            lastErr = new Exception("HTTP " + resp.code());
                            continue;
                        }
                        long total = resp.body().contentLength();
                        long downloaded = 0L;
                        int lastPct = -1;
                        try (InputStream in = resp.body().byteStream();
                             FileOutputStream fos = new FileOutputStream(apkFile, false)) {
                            byte[] buf = new byte[16384];
                            int read;
                            while ((read = in.read(buf)) != -1) {
                                fos.write(buf, 0, read);
                                downloaded += read;
                                int pct = total > 0 ? (int) Math.min(100, (downloaded * 100L) / total) : -1;
                                if (pct != lastPct || (downloaded % 262144L) < 16384L) {
                                    lastPct = pct;
                                    final int fPct = pct;
                                    final long fDl = downloaded;
                                    final long fTotal = total;
                                    MAIN_HANDLER.post(() -> {
                                        JSObject mainEv = new JSObject();
                                        mainEv.put("progress", fPct);
                                        mainEv.put("downloaded", fDl);
                                        mainEv.put("total", fTotal);
                                        notifyListeners("apkDownloadProgress", mainEv);
                                    });
                                }
                            }
                        }
                        if (apkFile.length() < 100000L) {
                            lastErr = new Exception("安装包不完整");
                            continue;
                        }
                        PackageInfo archive = ctx.getPackageManager().getPackageArchiveInfo(apkFile.getAbsolutePath(), 0);
                        if (archive == null || !ctx.getPackageName().equals(archive.packageName)) {
                            lastErr = new Exception("安装包校验失败");
                            apkFile.delete();
                            continue;
                        }
                        long archiveCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                            ? archive.getLongVersionCode() : archive.versionCode;
                        PackageInfo current = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
                        long currentCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                            ? current.getLongVersionCode() : current.versionCode;
                        if (archiveCode <= currentCode) {
                            lastErr = new Exception("安装包版本不高于当前版本");
                            apkFile.delete();
                            continue;
                        }
                        Uri apkUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apkFile);
                        Intent install = new Intent(Intent.ACTION_VIEW);
                        install.setDataAndType(apkUri, "application/vnd.android.package-archive");
                        install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        activity.runOnUiThread(() -> activity.startActivity(install));
                        JSObject done = new JSObject();
                        done.put("installed", true);
                        done.put("size", apkFile.length());
                        call.resolve(done);
                        return;
                    }
                } catch (Exception e) {
                    lastErr = e;
                }
            }
            call.reject(lastErr != null && lastErr.getMessage() != null ? lastErr.getMessage() : "APK 下载失败");
        });
    }
}
