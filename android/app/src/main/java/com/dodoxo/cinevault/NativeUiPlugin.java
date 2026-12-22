package com.dodoxo.cinevault;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.os.Build;
import android.view.Window;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Iterator;
import org.json.JSONObject;

@CapacitorPlugin(name = "NativeUi")
public class NativeUiPlugin extends Plugin {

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
        intent.putExtra(NativePlayerActivity.EXTRA_TITLE, call.getString("title", "影匣"));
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
}
