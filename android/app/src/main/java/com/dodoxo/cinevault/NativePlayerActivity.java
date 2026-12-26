package com.dodoxo.cinevault;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PictureInPictureParams;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.util.Rational;
import android.view.GestureDetector;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import androidx.annotation.OptIn;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.Tracks;
import androidx.media3.common.VideoSize;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.database.StandaloneDatabaseProvider;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.TransferListener;
import androidx.media3.datasource.cache.CacheDataSource;
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor;
import androidx.media3.datasource.cache.SimpleCache;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.DecoderCounters;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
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
    public static final String EXTRA_SKIP_INTRO_MS = "skip_intro_ms";
    public static final String EXTRA_SKIP_OUTRO_START_MS = "skip_outro_start_ms";
    public static final String EXTRA_AUTO_SKIP_INTRO = "auto_skip_intro";
    public static final String EXTRA_AUTO_SKIP_OUTRO = "auto_skip_outro";

    private static final float[] SPEEDS = new float[]{1.0f, 1.25f, 1.5f, 2.0f, 0.75f};
    private static final int REQ_SUBTITLE = 8801;
    private static final String PREF_TRACKS = "lumiere_track_pref";

    private ExoPlayer player;
    private static SimpleCache sharedMediaCache;
    private PlayerView playerView;
    private TextView errorView;
    private Button btnRetry;
    private TextView titleView;
    private LinearLayout topBar;
    private int speedIdx = 0;
    private boolean fillMode = false;
    private boolean playbackCompleted = false;
    private boolean resumeOnForeground = false;
    private long lastPosMs = 0L;
    private long lastDurMs = 0L;
    private String baseTitle = "幕境";
    private String currentTag = "";
    private String currentHdr = "";
    private String currentUrl = "";

    private long skipIntroMs = 0L;
    private long skipOutroStartMs = 0L;
    private boolean autoSkipIntro = false;
    private boolean autoSkipOutro = false;
    private boolean introSkipped = false;
    private boolean outroSkipped = false;

    private GestureDetector gestureDetector;
    private boolean longPressBoost = false;
    private boolean ignoreGestureStream = false;
    private MediaItem.SubtitleConfiguration activeSubtitleConfig = null;
    private Handler handler;
    private Runnable tickRunnable;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_native_player);
        enterFullscreen();

        playerView = findViewById(R.id.exo_player_view);
        errorView = findViewById(R.id.native_error_text);
        btnRetry = findViewById(R.id.native_btn_retry);
        if (btnRetry != null) {
            btnRetry.setOnClickListener(v -> retryPlayback());
        }
        topBar = findViewById(R.id.native_top_bar);
        titleView = findViewById(R.id.native_title);
        Button btnBack = findViewById(R.id.native_btn_back);
        Button btnSpeed = findViewById(R.id.native_btn_speed);
        Button btnFit = findViewById(R.id.native_btn_fit);
        Button btnInfo = findViewById(R.id.native_btn_info);
        Button btnTracks = findViewById(R.id.native_btn_tracks);
        Button btnSub = findViewById(R.id.native_btn_sub);

        String url = getIntent().getStringExtra(EXTRA_URL);
        String title = getIntent().getStringExtra(EXTRA_TITLE);
        long startPosMs = Math.max(0L, getIntent().getLongExtra(EXTRA_POSITION_MS, 0L));
        String headersJson = getIntent().getStringExtra(EXTRA_HEADERS_JSON);
        skipIntroMs = Math.max(0L, getIntent().getLongExtra(EXTRA_SKIP_INTRO_MS, 0L));
        skipOutroStartMs = Math.max(0L, getIntent().getLongExtra(EXTRA_SKIP_OUTRO_START_MS, 0L));
        autoSkipIntro = getIntent().getBooleanExtra(EXTRA_AUTO_SKIP_INTRO, false);
        autoSkipOutro = getIntent().getBooleanExtra(EXTRA_AUTO_SKIP_OUTRO, false);
        introSkipped = skipIntroMs > 0L && startPosMs >= skipIntroMs;
        outroSkipped = skipOutroStartMs > 0 && startPosMs >= skipOutroStartMs;

        if (title != null && !title.isEmpty()) {
            baseTitle = title;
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
        if (btnInfo != null) {
            btnInfo.setOnClickListener(v -> showMediaInfoDialog());
        }
        if (btnTracks != null) {
            btnTracks.setOnClickListener(v -> showTracksDialog());
        }
        if (btnSub != null) {
            btnSub.setOnClickListener(v -> pickSubtitleFile());
        }

        playerView.setControllerVisibilityListener(
            (PlayerView.ControllerVisibilityListener) visibility -> topBar.setVisibility(visibility)
        );
        playerView.setKeepScreenOn(true);

        // 双击左右 10 秒、长按 2 倍速
        gestureDetector = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onDown(MotionEvent e) {
                return true;
            }

            @Override
            public boolean onDoubleTap(MotionEvent e) {
                if (player == null) return false;
                float w = Math.max(1f, getResources().getDisplayMetrics().widthPixels);
                float x = e.getX();
                long pos = player.getCurrentPosition();
                long dur = player.getDuration();
                if (x < w * 0.35f) {
                    long t = Math.max(0L, pos - 10000L);
                    player.seekTo(t);
                    Toast.makeText(NativePlayerActivity.this, "快退 10 秒", Toast.LENGTH_SHORT).show();
                } else if (x > w * 0.65f) {
                    long t = pos + 10000L;
                    if (dur > 0) t = Math.min(dur - 1000L, t);
                    player.seekTo(Math.max(0L, t));
                    Toast.makeText(NativePlayerActivity.this, "快进 10 秒", Toast.LENGTH_SHORT).show();
                }
                return true;
            }

            @Override
            public void onLongPress(MotionEvent e) {
                if (player == null || longPressBoost) return;
                longPressBoost = true;
                player.setPlaybackParameters(new PlaybackParameters(2.0f));
                Toast.makeText(NativePlayerActivity.this, "2× 快进中 · 松手恢复", Toast.LENGTH_SHORT).show();
            }
        });

        if (url == null || url.trim().isEmpty()) {
            showError("缺少有效播放地址");
            return;
        }
        currentUrl = url.trim();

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

        OkHttpClient client = NativeUiPlugin.getSharedHttpClient().newBuilder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(18, TimeUnit.SECONDS)
            .build();

        OkHttpDataSource.Factory httpFactory = new OkHttpDataSource.Factory(client)
            .setDefaultRequestProperties(headers);
        // 包一层 DefaultDataSource，确保 content:// 外挂字幕与本地文件也能正常打开
        DataSource.Factory baseDataSourceFactory = new DefaultDataSource.Factory(this, httpFactory);

        DefaultTrackSelector trackSelector = new DefaultTrackSelector(this);
        SharedPreferences trackPrefs = getSharedPreferences(PREF_TRACKS, MODE_PRIVATE);
        String prefAudioLang = trackPrefs.getString("audio_lang", "");
        String prefTextLang = trackPrefs.getString("text_lang", "");
        DefaultTrackSelector.Parameters.Builder tpb = trackSelector.buildUponParameters()
            .setForceHighestSupportedBitrate(true)
            .setMaxVideoSize(3840, 2160)
            .setMinVideoSize(1920, 1080)
            .clearViewportSizeConstraints()
            .setExceedVideoConstraintsIfNecessary(true);
        if (prefAudioLang != null && !prefAudioLang.isEmpty()) {
            tpb.setPreferredAudioLanguage(prefAudioLang);
        }
        if (prefTextLang != null && !prefTextLang.isEmpty()) {
            tpb.setPreferredTextLanguage(prefTextLang);
        }
        trackSelector.setParameters(tpb.build());

        // 起播优先：缓冲到 0.4s 就开播，边播边囤；最大缓冲 40s 避免低端机内存吃紧
        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(12000, 40000, 400, 800)
            .build();

        // 512MB LRU 磁盘缓存：仅缓存稳定媒体分片，跳过 m3u8 清单、签名时效链接与本地/content URI
        SimpleCache mediaCache = getSharedMediaCache();
        DataSource.Factory dataSourceFactory = baseDataSourceFactory;
        if (mediaCache != null) {
            try {
                DataSource.Factory cacheFactory = new CacheDataSource.Factory()
                    .setCache(mediaCache)
                    .setUpstreamDataSourceFactory(baseDataSourceFactory)
                    .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR);
                dataSourceFactory = () -> new SmartMediaDataSource(
                    cacheFactory.createDataSource(),
                    baseDataSourceFactory.createDataSource()
                );
            } catch (Exception ignored) {
                dataSourceFactory = baseDataSourceFactory;
            }
        }

        player = new ExoPlayer.Builder(this)
            .setTrackSelector(trackSelector)
            .setLoadControl(loadControl)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(this).setDataSourceFactory(dataSourceFactory))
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
                if (videoSize.width > 0 && videoSize.height > 0) {
                    String tag = (videoSize.width >= 3800 || videoSize.height >= 2100) ? "4K"
                        : (videoSize.width >= 2500 || videoSize.height >= 1400) ? "2K"
                        : (videoSize.width >= 1900 && videoSize.height >= 1060) ? "真1080P"
                        : (videoSize.width >= 1900) ? "宽银幕1080P" : (videoSize.height + "P");
                    currentTag = tag + " (" + videoSize.width + "×" + videoSize.height + ")";
                    updateTitle();
                }
                updatePipParams();
            }

            @Override
            public void onTracksChanged(Tracks tracks) {
                updateHdrLabel();
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_ENDED) {
                    long pos = player != null ? player.getCurrentPosition() : lastPosMs;
                    long dur = player != null ? player.getDuration() : lastDurMs;
                    if (dur > 30000L && pos < dur - 8000L) {
                        // 断流原地保护：异常截断不误标已看完，停留在当前位置重试
                        lastPosMs = Math.max(lastPosMs, pos);
                        playbackCompleted = false;
                        showError("连接意外中断，点重试从当前位置继续");
                    } else {
                        playbackCompleted = true;
                    }
                }
                if (playbackState == Player.STATE_READY) {
                    hideError();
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

        // Android 8+ 画中画：比例跟随视频实际比例（未知时回退 16:9）
        updatePipParams();

        handler = new Handler(Looper.getMainLooper());
        tickRunnable = new Runnable() {
            @Override
            public void run() {
                if (player != null) {
                    try {
                        maybeSkipIntroOutro();
                        updateHdrLabel();
                    } catch (Exception ignored) {
                    }
                }
                if (handler != null) handler.postDelayed(this, 500);
            }
        };
        handler.postDelayed(tickRunnable, 700);
    }

    private void updateTitle() {
        if (titleView == null) return;
        StringBuilder sb = new StringBuilder(baseTitle);
        if (!currentTag.isEmpty()) sb.append(" · ").append(currentTag);
        if (!currentHdr.isEmpty()) sb.append(" · ").append(currentHdr);
        titleView.setText(sb.toString());
    }

    private void updateHdrLabel() {
        if (player == null) return;
        Format vf = player.getVideoFormat();
        if (vf == null) return;
        String hdr = "";
        String mime = vf.sampleMimeType != null ? vf.sampleMimeType.toLowerCase() : "";
        if (mime.contains("dolby")) {
            hdr = "杜比视界";
        } else if (vf.colorInfo != null && (vf.colorInfo.colorTransfer == C.COLOR_TRANSFER_ST2084 || vf.colorInfo.colorTransfer == C.COLOR_TRANSFER_HLG)) {
            hdr = "HDR";
        }
        if (!hdr.equals(currentHdr)) {
            currentHdr = hdr;
            updateTitle();
        }
    }

    private void maybeSkipIntroOutro() {
        if (player == null) return;
        long pos = player.getCurrentPosition();
        long dur = player.getDuration();
        if (autoSkipIntro && skipIntroMs > 1000L && !introSkipped && dur > skipIntroMs + 5000L
            && pos >= 300L && pos < skipIntroMs - 500L) {
            introSkipped = true;
            player.seekTo(skipIntroMs);
            Toast.makeText(this, "已自动跳过片头", Toast.LENGTH_SHORT).show();
        }
        if (autoSkipOutro && skipOutroStartMs > 1000L && !outroSkipped && dur > 15000L
            && skipOutroStartMs < dur - 1000L && pos >= skipOutroStartMs && pos < dur - 1500L) {
            outroSkipped = true;
            player.seekTo(Math.max(0L, dur - 300L));
            Toast.makeText(this, "已自动跳过片尾", Toast.LENGTH_SHORT).show();
        }
    }

    /* ---------------- 媒体信息面板 (Stats HUD) ---------------- */
    private void showMediaInfoDialog() {
        if (player == null) return;
        Format vf = player.getVideoFormat();
        Format af = player.getAudioFormat();
        DecoderCounters vc = player.getVideoDecoderCounters();
        StringBuilder sb = new StringBuilder();
        if (vf != null) {
            sb.append("视频分辨率：").append(vf.width).append("×").append(vf.height);
            if (vf.frameRate > 0) sb.append(String.format(" @ %.2f fps", vf.frameRate));
            sb.append("\n视频编码：").append(vf.sampleMimeType != null ? vf.sampleMimeType : "未知");
            if (vf.codecs != null && !vf.codecs.isEmpty()) sb.append(" (").append(vf.codecs).append(")");
            sb.append("\n动态范围：").append(!currentHdr.isEmpty() ? currentHdr : "SDR");
            if (vf.bitrate > 0) sb.append(String.format("\n视频码率：%.2f Mbps", vf.bitrate / 1e6));
        } else {
            sb.append("视频轨：尚未就绪");
        }
        if (af != null) {
            sb.append("\n\n音频编码：").append(af.sampleMimeType != null ? af.sampleMimeType : "未知");
            if (af.channelCount > 0) sb.append(" · ").append(af.channelCount).append(" 声道");
            if (af.sampleRate > 0) sb.append(" · ").append(af.sampleRate).append(" Hz");
            if (af.language != null && !af.language.isEmpty()) sb.append(" · 语言 ").append(af.language);
        }
        if (vc != null) {
            sb.append("\n\n渲染统计：丢帧 ").append(vc.droppedBufferCount)
                .append(" / 已渲染 ").append(vc.renderedOutputBufferCount);
        }
        long bufAheadMs = Math.max(0L, player.getBufferedPosition() - player.getCurrentPosition());
        sb.append(String.format("\n缓冲余量：%.1f 秒", bufAheadMs / 1000.0));
        if (sharedMediaCache != null) {
            sb.append(String.format("\n磁盘缓存：%.1f / 512 MB", sharedMediaCache.getCacheSpace() / (1024.0 * 1024.0)));
        }
        new AlertDialog.Builder(this)
            .setTitle("原生媒体信息 · Media3")
            .setMessage(sb.toString())
            .setPositiveButton("确定", null)
            .show();
    }

    /* ---------------- 音轨 / 字幕轨切换 ---------------- */
    private void showTracksDialog() {
        if (player == null) return;
        Tracks tracks = player.getCurrentTracks();
        final List<String> labels = new ArrayList<>();
        final List<Runnable> actions = new ArrayList<>();

        labels.add("自动选择音轨（默认）");
        actions.add(() -> player.setTrackSelectionParameters(
            player.getTrackSelectionParameters().buildUpon()
                .clearOverridesOfType(C.TRACK_TYPE_AUDIO)
                .build()
        ));

        int audioNo = 1;
        for (final Tracks.Group g : tracks.getGroups()) {
            if (g.getType() != C.TRACK_TYPE_AUDIO) continue;
            for (int i = 0; i < g.getMediaTrackGroup().length; i++) {
                if (!g.isTrackSupported(i)) continue;
                Format f = g.getTrackFormat(i);
                String label = "音轨 " + audioNo + formatSuffix(f);
                labels.add(label);
                final int trackIdx = i;
                final String lang = f.language != null ? f.language : "";
                actions.add(() -> {
                    player.setTrackSelectionParameters(
                        player.getTrackSelectionParameters().buildUpon()
                            .setOverrideForType(new TrackSelectionOverride(g.getMediaTrackGroup(), trackIdx))
                            .build()
                    );
                    if (!lang.isEmpty()) {
                        getSharedPreferences(PREF_TRACKS, MODE_PRIVATE).edit().putString("audio_lang", lang).apply();
                    }
                });
                audioNo++;
            }
        }

        int textNo = 1;
        boolean hasText = false;
        for (final Tracks.Group g : tracks.getGroups()) {
            if (g.getType() != C.TRACK_TYPE_TEXT) continue;
            for (int i = 0; i < g.getMediaTrackGroup().length; i++) {
                if (!g.isTrackSupported(i)) continue;
                hasText = true;
                Format f = g.getTrackFormat(i);
                String label = "字幕轨 " + textNo + formatSuffix(f);
                labels.add(label);
                final int trackIdx = i;
                final String tLang = f.language != null ? f.language : "";
                actions.add(() -> {
                    player.setTrackSelectionParameters(
                        player.getTrackSelectionParameters().buildUpon()
                            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                            .setOverrideForType(new TrackSelectionOverride(g.getMediaTrackGroup(), trackIdx))
                            .build()
                    );
                    if (!tLang.isEmpty()) {
                        getSharedPreferences(PREF_TRACKS, MODE_PRIVATE).edit().putString("text_lang", tLang).apply();
                    }
                });
                textNo++;
            }
        }
        if (hasText) {
            labels.add("关闭字幕");
            actions.add(() -> player.setTrackSelectionParameters(
                player.getTrackSelectionParameters().buildUpon()
                    .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                    .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                    .build()
            ));
        }

        new AlertDialog.Builder(this)
            .setTitle("音轨 / 字幕轨")
            .setItems(labels.toArray(new String[0]), (dialog, which) -> {
                try {
                    actions.get(which).run();
                    Toast.makeText(this, labels.get(which), Toast.LENGTH_SHORT).show();
                } catch (Exception e) {
                    Toast.makeText(this, "切换失败：" + e.getMessage(), Toast.LENGTH_SHORT).show();
                }
            })
            .setNegativeButton("关闭", null)
            .show();
    }

    private String formatSuffix(Format f) {
        StringBuilder sb = new StringBuilder();
        if (f.label != null && !f.label.isEmpty()) {
            sb.append(" · ").append(f.label);
        } else if (f.language != null && !f.language.isEmpty()) {
            sb.append(" · ").append(f.language);
        }
        if (f.channelCount > 0) sb.append(" · ").append(f.channelCount).append("声道");
        if (f.sampleMimeType != null) {
            String m = f.sampleMimeType;
            int slash = m.indexOf('/');
            if (slash >= 0 && slash + 1 < m.length()) sb.append(" · ").append(m.substring(slash + 1));
        }
        return sb.toString();
    }

    /* ---------------- 外挂字幕 ---------------- */
    private void pickSubtitleFile() {
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            startActivityForResult(Intent.createChooser(intent, "选择字幕文件（.srt / .ass / .vtt）"), REQ_SUBTITLE);
        } catch (Exception e) {
            Toast.makeText(this, "无法打开文件选择器：" + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_SUBTITLE || resultCode != Activity.RESULT_OK || data == null) return;
        Uri uri = data.getData();
        if (uri == null || player == null) return;
        String name = queryDisplayName(uri);
        String mime = guessSubtitleMime(name);
        applyExternalSubtitle(uri, mime, name);
    }

    private String queryDisplayName(Uri uri) {
        String name = "外挂字幕";
        Cursor c = null;
        try {
            c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String n = c.getString(idx);
                    if (n != null && !n.isEmpty()) name = n;
                }
            }
        } catch (Exception ignored) {
        } finally {
            try { if (c != null) c.close(); } catch (Exception ignored) {}
        }
        return name;
    }

    private String guessSubtitleMime(String name) {
        String low = name == null ? "" : name.toLowerCase();
        if (low.endsWith(".vtt")) return MimeTypes.TEXT_VTT;
        if (low.endsWith(".ass") || low.endsWith(".ssa")) return MimeTypes.TEXT_SSA;
        if (low.endsWith(".ttml") || low.endsWith(".xml")) return "application/ttml+xml";
        return MimeTypes.APPLICATION_SUBRIP;
    }

    private void applyExternalSubtitle(Uri uri, String mime, String name) {
        try {
            MediaItem cur = player.getCurrentMediaItem();
            if (cur == null) return;
            MediaItem.SubtitleConfiguration cfg = new MediaItem.SubtitleConfiguration.Builder(uri)
                .setMimeType(mime)
                .setLanguage("zh")
                .setLabel(name)
                .setSelectionFlags(C.SELECTION_FLAG_DEFAULT)
                .build();
            activeSubtitleConfig = cfg;
            long pos = player.getCurrentPosition();
            boolean playing = player.getPlayWhenReady();
            MediaItem updated = cur.buildUpon()
                .setSubtitleConfigurations(Collections.singletonList(cfg))
                .build();
            TrackSelectionParameters p = player.getTrackSelectionParameters().buildUpon()
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                .build();
            player.setTrackSelectionParameters(p);
            player.setMediaItem(updated, pos);
            player.prepare();
            player.setPlayWhenReady(playing);
            Toast.makeText(this, "已加载字幕：" + name, Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, "加载字幕失败：" + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    /* ---------------- 手势 ---------------- */
    private boolean isPointInView(View view, float rawX, float rawY) {
        if (view == null || !view.isShown()) return false;
        int[] loc = new int[2];
        view.getLocationOnScreen(loc);
        return rawX >= loc[0] && rawX <= loc[0] + view.getWidth()
            && rawY >= loc[1] && rawY <= loc[1] + view.getHeight();
    }

    private boolean isTouchInsideInteractiveUi(MotionEvent ev) {
        float x = ev.getRawX();
        float y = ev.getRawY();
        if (isPointInView(topBar, x, y) || isPointInView(btnRetry, x, y)) {
            return true;
        }
        // 当顶部控制栏可见时（同步对应 PlayerView 控件显示），排除底部进度栏与中间播放按钮区域，防双击/长按误触
        if (topBar != null && topBar.isShown()) {
            float screenW = Math.max(1f, getResources().getDisplayMetrics().widthPixels);
            float screenH = Math.max(1f, getResources().getDisplayMetrics().heightPixels);
            if (y >= screenH * 0.76f) return true;
            if (x >= screenW * 0.36f && x <= screenW * 0.64f
                && y >= screenH * 0.34f && y <= screenH * 0.66f) {
                return true;
            }
        }
        return false;
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        if (gestureDetector != null) {
            int act = ev.getActionMasked();
            if (act == MotionEvent.ACTION_DOWN) {
                ignoreGestureStream = isTouchInsideInteractiveUi(ev);
                if (ignoreGestureStream) {
                    MotionEvent cancel = MotionEvent.obtain(ev);
                    cancel.setAction(MotionEvent.ACTION_CANCEL);
                    gestureDetector.onTouchEvent(cancel);
                    cancel.recycle();
                }
            }
            if (act == MotionEvent.ACTION_UP || act == MotionEvent.ACTION_CANCEL) {
                if (longPressBoost) {
                    longPressBoost = false;
                    if (player != null) {
                        player.setPlaybackParameters(new PlaybackParameters(SPEEDS[speedIdx]));
                    }
                }
                boolean wasIgnored = ignoreGestureStream;
                ignoreGestureStream = false;
                if (!wasIgnored) {
                    gestureDetector.onTouchEvent(ev);
                }
            } else if (!ignoreGestureStream) {
                gestureDetector.onTouchEvent(ev);
            }
        }
        return super.dispatchTouchEvent(ev);
    }

    private void showError(String msg) {
        if (errorView != null) {
            errorView.setText(msg);
            errorView.setVisibility(View.VISIBLE);
        }
        if (btnRetry != null) btnRetry.setVisibility(View.VISIBLE);
    }

    private void hideError() {
        if (errorView != null) errorView.setVisibility(View.GONE);
        if (btnRetry != null) btnRetry.setVisibility(View.GONE);
    }

    private void retryPlayback() {
        if (player == null || currentUrl == null || currentUrl.isEmpty()) return;
        long pos = 0L;
        try {
            pos = player.getCurrentPosition();
        } catch (Exception ignored) {
        }
        if (pos <= 0) pos = lastPosMs;
        hideError();
        try {
            MediaItem cur = player.getCurrentMediaItem();
            MediaItem target;
            if (cur != null) {
                target = cur;
            } else {
                MediaItem.Builder mb = new MediaItem.Builder().setUri(Uri.parse(currentUrl));
                if (activeSubtitleConfig != null) {
                    mb.setSubtitleConfigurations(Collections.singletonList(activeSubtitleConfig));
                }
                target = mb.build();
            }
            player.setMediaItem(target, Math.max(0L, pos));
            player.prepare();
            player.setPlayWhenReady(true);
            Toast.makeText(this, "正在重试播放…", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            showError("重试失败：" + e.getMessage());
        }
    }

    private PictureInPictureParams buildPipParams(boolean autoEnter) {
        int vw = 16, vh = 9;
        try {
            if (player != null) {
                VideoSize vs = player.getVideoSize();
                if (vs.width > 0 && vs.height > 0) {
                    vw = vs.width;
                    vh = vs.height;
                }
            }
        } catch (Exception ignored) {
        }
        // 限制到 2.39:1 ~ 1:2.39，避免超宽/竖屏极端比例导致系统拒绝
        float r = (float) vw / Math.max(1, vh);
        r = Math.max(1f / 2.39f, Math.min(2.39f, r));
        int rw = Math.max(1, Math.round(r * 100f));
        PictureInPictureParams.Builder b = new PictureInPictureParams.Builder()
            .setAspectRatio(new Rational(rw, 100));
        if (autoEnter && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            b.setAutoEnterEnabled(true);
        }
        return b.build();
    }

    private void updatePipParams() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            setPictureInPictureParams(buildPipParams(Build.VERSION.SDK_INT >= Build.VERSION_CODES.S));
        } catch (Exception ignored) {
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
    public void onUserLeaveHint() {
        super.onUserLeaveHint();
        // Android 8~11：按 Home 时进画中画（Android 12+ 用 autoEnterEnabled）
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            if (player != null && player.isPlaying()) {
                try {
                    enterPictureInPictureMode(buildPipParams(false));
                } catch (Exception ignored) {
                }
            }
        }
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        if (topBar != null) topBar.setVisibility(isInPictureInPictureMode ? View.GONE : View.VISIBLE);
        if (playerView != null) playerView.setUseController(!isInPictureInPictureMode);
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
        boolean inPip = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode();
        if (inPip) return; // 画中画小窗继续播放
        if (player != null) {
            resumeOnForeground = player.getPlayWhenReady() && player.getPlaybackState() != Player.STATE_ENDED;
            long pos = player.getCurrentPosition();
            if (pos > 0) lastPosMs = pos;
            long dur = player.getDuration();
            if (dur > 0) lastDurMs = dur;
            player.pause();
        }
    }

    private SimpleCache getSharedMediaCache() {
        if (sharedMediaCache != null) return sharedMediaCache;
        synchronized (NativePlayerActivity.class) {
            if (sharedMediaCache == null) {
                try {
                    File dir = new File(getApplicationContext().getCacheDir(), "lumiere-media-cache");
                    sharedMediaCache = new SimpleCache(
                        dir,
                        new LeastRecentlyUsedCacheEvictor(512L * 1024L * 1024L),
                        new StandaloneDatabaseProvider(getApplicationContext())
                    );
                } catch (Exception e) {
                    sharedMediaCache = null;
                }
            }
            return sharedMediaCache;
        }
    }

    private static boolean shouldBypassCache(Uri uri) {
        if (uri == null) return true;
        String scheme = uri.getScheme();
        if (scheme == null || (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme))) {
            return true;
        }
        String raw = uri.toString().toLowerCase();
        String path = uri.getPath() != null ? uri.getPath().toLowerCase() : "";
        if (path.endsWith(".m3u8") || path.endsWith(".mpd") || raw.contains(".m3u8?")) {
            return true;
        }
        return raw.contains("verify=") || raw.contains("sign=") || raw.contains("token=")
            || raw.contains("auth_key=") || raw.contains("expires=") || raw.contains("wssecret=")
            || raw.contains("kanju");
    }

    private static final class SmartMediaDataSource implements DataSource {
        private final DataSource cached;
        private final DataSource direct;
        private DataSource active;

        SmartMediaDataSource(DataSource cached, DataSource direct) {
            this.cached = cached;
            this.direct = direct;
        }

        @Override
        public void addTransferListener(TransferListener transferListener) {
            cached.addTransferListener(transferListener);
            direct.addTransferListener(transferListener);
        }

        @Override
        public long open(DataSpec dataSpec) throws IOException {
            active = shouldBypassCache(dataSpec != null ? dataSpec.uri : null) ? direct : cached;
            return active.open(dataSpec);
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            return active != null ? active.read(buffer, offset, length) : C.RESULT_END_OF_INPUT;
        }

        @Override
        public Uri getUri() {
            return active != null ? active.getUri() : null;
        }

        @Override
        public Map<String, List<String>> getResponseHeaders() {
            return active != null ? active.getResponseHeaders() : Collections.emptyMap();
        }

        @Override
        public void close() throws IOException {
            if (active != null) {
                try {
                    active.close();
                } finally {
                    active = null;
                }
            }
        }
    }

    @Override
    protected void onDestroy() {
        if (handler != null) {
            handler.removeCallbacksAndMessages(null);
            handler = null;
        }
        if (player != null) {
            player.release();
            player = null;
        }
        super.onDestroy();
    }
}