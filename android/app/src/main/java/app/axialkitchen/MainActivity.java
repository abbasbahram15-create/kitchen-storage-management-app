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
import android.view.View;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.OutputStream;
import java.util.Collections;
import java.util.Set;

/**
 * Runs AxialKitchen and nothing else. Only the starter (site/ in the project) is inside the app; it fetches the current
 * version from the database's public store. So a new version needs no new APK, and no website has to be up.
 * Every other address opens outside the app.
 */
public class MainActivity extends Activity {
    /** Android keeps this address for files inside an app. Nothing is ever asked for there. */
    private static final String HOST = WebViewAssetLoader.DEFAULT_DOMAIN, SITE = "https://" + HOST;
    private static final Set<String> OUTSIDE = Set.of("https", "tel", "mailto");
    private static final int SAVE = 1;

    private WebView web;
    private byte[] file; // waiting for the person to choose where it goes

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.plum));
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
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
            WebViewCompat.addWebMessageListener(web, "AxialAndroid", Collections.singleton(SITE),
                (view, message, origin, mainFrame, reply) -> { if (mainFrame) receive(message.getData()); });
        }
        web.loadUrl(SITE + "/index.html");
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
        return "https".equals(u.getScheme()) && HOST.equals(u.getAuthority());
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
        private final WebViewAssetLoader files = new WebViewAssetLoader.Builder()
            .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(MainActivity.this)).build();

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return files.shouldInterceptRequest(request.getUrl());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (isOurs(request.getUrl())) return false;
            openOutside(request.getUrl()); // also a new APK: the browser can hand it to the installer
            return true;
        }

        @Override
        public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
            recreate(); // the phone ran out of memory: start the page again instead of closing
            return true;
        }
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
