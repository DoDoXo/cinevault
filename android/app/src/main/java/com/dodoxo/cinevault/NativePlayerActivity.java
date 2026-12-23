package com.dodoxo.cinevault;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.annotation.OptIn;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.common.VideoSize;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import org.json.JSONObject;

@OptIn(markerClass = UnstableApi.class)
public class NativePlayerActivity extends AppCompatActivity {
    public static final String EXTRA_URL = "url";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_POSITION_MS = "position_ms";
    public static final String EXTRA_DURATION_MS = "duration_ms";
    public static final String EXTRA_COMPLETED = "completed";
    public static final String EXTRA_HEADERS_JSON = "headers_json";

    private static final float[] SPEEDS = new float[]{1.0f, 1.25f, 1.5f, 2.0f, 0.75f};

    private ExoPlayer player;
    private PlayerView playerView;
    private TextView errorView;
    private int speedIdx = 0;
    private boolean fillMode = false;
    private boolean playbackCompleted = false;
    private boolean resumeOnForeground = false;
    private long lastPosMs = 0L;
    private long lastDurMs = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_native_player);
        enterFullscreen();

        playerView = findViewById(R.id.exo_player_view);
        errorView = findViewById(R.id.native_error_text);
        LinearLayout topBar = findViewById(R.id.native_top_bar);
        TextView titleView = findViewById(R.id.native_title);
        Button btnBack = findViewById(R.id.native_btn_back);
        Button btnSpeed = findViewById(R.id.native_btn_speed);
        Button btnFit = findViewById(R.id.native_btn_fit);

        String url = getIntent().getStringExtra(EXTRA_URL);
        String title = getIntent().getStringExtra(EXTRA_TITLE);
        long startPosMs = Math.max(0L, getIntent().getLongExtra(EXTRA_POSITION_MS, 0L));
        String headersJson = getIntent().getStringExtra(EXTRA_HEADERS_JSON);

        if (title != null && !title.isEmpty()) {
            titleView.setText(title);
        }

        btnBack.setOnClickListener(v -> finishWithResult());
        btnSpeed.setOnClickListener(v -> {
            speedIdx = (speedIdx + 1) % SPEEDS.length;
            float sp = SPEEDS[speedIdx];
            btnSpeed.setText(sp + "×");
            if (player != null) {
                player.setPlaybackParameters(new PlaybackParameters(sp));
            }
        });
        btnFit.setOnClickListener(v -> {
            fillMode = !fillMode;
            playerView.setResizeMode(
                fillMode
                    ? AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                    : AspectRatioFrameLayout.RESIZE_MODE_FIT
            );
            btnFit.setText(fillMode ? "铺满" : "适应");
        });

        playerView.setControllerVisibilityListener(
            (PlayerView.ControllerVisibilityListener) visibility -> topBar.setVisibility(visibility)
        );

        if (url == null || url.trim().isEmpty()) {
            showError("缺少有效播放地址");
            return;
        }

        Map<String, String> headers = new HashMap<>();
        headers.put(
            "User-Agent",
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
        );
        if (headersJson != null && !headersJson.isEmpty()) {
            try {
                JSONObject obj = new JSONObject(headersJson);
                Iterator<String> keys = obj.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    String val = obj.optString(k, "");
                    if (!val.isEmpty()) headers.put(k, val);
                }
            } catch (Exception ignored) {
            }
        }

        OkHttpClient client = new OkHttpClient.Builder()
            .followRedirects(true)
            .followSslRedirects(true)
            .connectTimeout(12, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .build();

        OkHttpDataSource.Factory httpFactory = new OkHttpDataSource.Factory(client)
            .setDefaultRequestProperties(headers);

        DefaultTrackSelector trackSelector = new DefaultTrackSelector(this);
        trackSelector.setParameters(
            trackSelector.buildUponParameters()
                .setForceHighestSupportedBitrate(true)
                .setMaxVideoSize(3840, 2160)
                .setMinVideoSize(1920, 1080)
                .clearViewportSizeConstraints()
                .setExceedVideoConstraintsIfNecessary(true)
                .build()
        );

        final String baseTitle = (title != null && !title.isEmpty()) ? title : "幕境";

        player = new ExoPlayer.Builder(this)
            .setTrackSelector(trackSelector)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(this).setDataSourceFactory(httpFactory))
            .build();
        player.setAudioAttributes(
            new AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                .build(),
            true
        );
        player.setHandleAudioBecomingNoisy(true);

        player.addListener(new Player.Listener() {
            @Override
            public void onVideoSizeChanged(VideoSize videoSize) {
                if (videoSize.width > 0 && videoSize.height > 0 && titleView != null) {
                    String tag = (videoSize.width >= 3800 || videoSize.height >= 2100) ? "4K"
                        : (videoSize.width >= 2500 || videoSize.height >= 1400) ? "2K"
                        : (videoSize.width >= 1900 && videoSize.height >= 1060) ? "真1080P"
                        : (videoSize.width >= 1900) ? "宽银幕1080P" : (videoSize.height + "P");
                    titleView.setText(baseTitle + " · " + tag + " (" + videoSize.width + "×" + videoSize.height + ")");
                }
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_ENDED) {
                    playbackCompleted = true;
                }
                if (player != null) {
                    lastPosMs = Math.max(lastPosMs, player.getCurrentPosition());
                    long d = player.getDuration();
                    if (d > 0) lastDurMs = d;
                }
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                showError("原生解码失败：" + (error.getMessage() != null ? error.getMessage() : error.errorCode));
            }
        });

        playerView.setPlayer(player);
        player.setMediaItem(MediaItem.fromUri(Uri.parse(url.trim())));
        if (startPosMs > 3000L) {
            player.seekTo(startPosMs);
        }
        player.prepare();
        player.setPlayWhenReady(true);
    }

    private void showError(String msg) {
        if (errorView != null) {
            errorView.setText(msg);
            errorView.setVisibility(View.VISIBLE);
        }
    }

    private void enterFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void finishWithResult() {
        if (player != null) {
            long pos = player.getCurrentPosition();
            if (pos > 0) lastPosMs = pos;
            long dur = player.getDuration();
            if (dur > 0) lastDurMs = dur;
        }
        Intent data = new Intent();
        data.putExtra(EXTRA_POSITION_MS, lastPosMs);
        data.putExtra(EXTRA_DURATION_MS, lastDurMs);
        data.putExtra(EXTRA_COMPLETED, playbackCompleted);
        setResult(Activity.RESULT_OK, data);
        finish();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enterFullscreen();
        }
    }

    @Override
    public void onBackPressed() {
        finishWithResult();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (resumeOnForeground && player != null) {
            player.play();
        }
        resumeOnForeground = false;
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (player != null) {
            resumeOnForeground = player.getPlayWhenReady() && player.getPlaybackState() != Player.STATE_ENDED;
            long pos = player.getCurrentPosition();
            if (pos > 0) lastPosMs = pos;
            long dur = player.getDuration();
            if (dur > 0) lastDurMs = dur;
            player.pause();
        }
    }

    @Override
    protected void onDestroy() {
        if (player != null) {
            player.release();
            player = null;
        }
        super.onDestroy();
    }
}
