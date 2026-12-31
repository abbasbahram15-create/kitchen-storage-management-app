package app.axialkitchen;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.OutputStream;
import java.util.Collections;
import java.util.Set;

/** Shows the AxialKitchen site and nothing else. Every other address opens outside the app. */
public class MainActivity extends Activity {
    private static final Uri SITE = Uri.parse(BuildConfig.SITE);
    private static final Set<String> OUTSIDE = Set.of("https", "tel", "mailto");
    private static final int SAVE = 1;

    private WebView web;
    private View offline;
    private byte[] file; // waiting for the person to choose where it goes

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.plum));
        web = new WebView(this);
        offline = offlineView();
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        root.addView(offline, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v, insets) -> pad(v, insets));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " AxialKitchenApp/" + BuildConfig.VERSION_CODE);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setWebViewClient(new Client());
        web.setDownloadListener((url, agent, disposition, mime, length) -> openOutside(Uri.parse(url)));
        // Only pages from our own site can reach this, unlike addJavascriptInterface.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "AxialAndroid", Collections.singleton(BuildConfig.SITE),
                (view, message, origin, mainFrame, reply) -> { if (mainFrame) receive(message.getData()); });
        }
        web.loadUrl(BuildConfig.SITE + "/");
    }

    /** Keeps the page clear of the status bar, the navigation bar and the keyboard. */
    private static WindowInsets pad(View v, WindowInsets insets) {
        if (Build.VERSION.SDK_INT >= 30) {
            Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        }
        v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
        return insets.consumeSystemWindowInsets();
    }

    private static boolean isOurs(Uri u) {
        return "https".equals(u.getScheme()) && SITE.getAuthority() != null && SITE.getAuthority().equals(u.getAuthority());
    }

    private void openOutside(Uri u) {
        if (u.getScheme() == null || !OUTSIDE.contains(u.getScheme())) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_LONG).show();
        }
    }

    private class Client extends WebViewClient {
        private boolean failed;

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            // A new APK has to go through the browser, which can hand it to the installer.
            if (isOurs(u) && !(u.getPath() != null && u.getPath().endsWith(".apk"))) return false;
            openOutside(u);
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            failed = false;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            failed = true;
            offline.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (!failed) offline.setVisibility(View.GONE);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
            recreate(); // the phone ran out of memory: start the page again instead of closing
            return true;
        }
    }

    private View offlineView() {
        int gap = Math.round(20 * getResources().getDisplayMetrics().density);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(gap, gap, gap, gap);
        box.setBackgroundColor(getColor(R.color.plum));
        TextView text = new TextView(this);
        text.setText(R.string.offline);
        text.setTextColor(Color.WHITE);
        text.setTextSize(18);
        text.setGravity(Gravity.CENTER);
        text.setPadding(0, 0, 0, gap);
        Button again = new Button(this);
        again.setText(R.string.try_again);
        again.setOnClickListener(v -> web.loadUrl(BuildConfig.SITE + "/"));
        box.addView(text, new LinearLayout.LayoutParams(-2, -2));
        box.addView(again, new LinearLayout.LayoutParams(-2, -2));
        box.setVisibility(View.GONE);
        return box;
    }

    /** The page hands over an Excel file; the person chooses where it is kept. */
    private void receive(String message) {
        try {
            JSONObject m = new JSONObject(message);
            if (!"save".equals(m.getString("type"))) return;
            file = Base64.decode(m.getString("data"), Base64.DEFAULT);
            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(m.getString("mime")).putExtra(Intent.EXTRA_TITLE, m.getString("name")), SAVE);
        } catch (JSONException | IllegalArgumentException | ActivityNotFoundException e) {
            file = null;
            Toast.makeText(this, R.string.not_saved, Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != SAVE) return;
        byte[] bytes = file;
        file = null;
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        boolean ok = false;
        if (bytes != null) {
            try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                if (out != null) {
                    out.write(bytes);
                    ok = true;
                }
            } catch (IOException | SecurityException e) {
                ok = false;
            }
        }
        Toast.makeText(this, ok ? R.string.saved : R.string.not_saved, Toast.LENGTH_LONG).show();
    }

    @Override
    @SuppressLint("GestureBackNavigation")
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (offline.getVisibility() == View.VISIBLE) {
            super.onBackPressed();
            return;
        }
        // An open form or question closes first. Only then does Back leave the tab.
        web.evaluateJavascript("!!(window.axialBack && window.axialBack())", closed -> {
            if ("true".equals(closed) || isDestroyed()) return;
            if (web.canGoBack()) web.goBack();
            else super.onBackPressed();
        });
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
