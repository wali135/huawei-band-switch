package app.bandswitch;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * One screen: a WebView showing the bundled UI (assets/index.html). Router requests go through
 * {@link Bridge} to native HTTP, which avoids browser CORS limits and stays on the Wi-Fi network
 * even when the router has no internet (e.g. right after locking a band without coverage).
 */
public class MainActivity extends Activity {

    private WebView web;
    private SharedPreferences prefs;
    private volatile boolean destroyed;
    private final RouterHttp http = new RouterHttp();
    private final ExecutorService pool = Executors.newFixedThreadPool(2);

    private final RouterHttp.ConnectionFactory factory = new RouterHttp.ConnectionFactory() {
        @Override
        public HttpURLConnection open(URL url) throws IOException {
            Network n = localNetwork();
            return (HttpURLConnection) (n != null ? n.openConnection(url) : url.openConnection());
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("bandswitch", Context.MODE_PRIVATE);
        web = new WebView(this);
        web.setBackgroundColor(0xFFEEF1F4);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !url.startsWith("file:///android_asset/");
            }
        });
        web.addJavascriptInterface(new Bridge(), "HBridge");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.HBandsApp && window.HBandsApp.back()) ? 1 : 0", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String v) {
                if (!"1".equals(v)) finish();
            }
        });
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        pool.shutdownNow();
        web.removeJavascriptInterface("HBridge");
        web.destroy();
        super.onDestroy();
    }

    /** The Wi-Fi (or Ethernet) network the router is on, even if Android marked it "no internet". */
    private Network localNetwork() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return null;
            for (Network n : cm.getAllNetworks()) {
                NetworkCapabilities c = cm.getNetworkCapabilities(n);
                if (c != null && (c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                        || c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))) {
                    return n;
                }
            }
        } catch (RuntimeException ignored) {
            // fall back to the default network
        }
        return null;
    }

    private void resolve(final String id, final String json) {
        if (destroyed) return;
        final String js = "window.__hbResolve(" + JSONObject.quote(id) + "," + JSONObject.quote(json) + ")";
        web.post(new Runnable() {
            @Override
            public void run() {
                if (!destroyed) web.evaluateJavascript(js, null);
            }
        });
    }

    /** Methods callable from JavaScript as window.HBridge.* */
    public final class Bridge {
        @JavascriptInterface
        public void request(final String id, final String method, final String url,
                            final String headersJson, final String body) {
            pool.execute(new Runnable() {
                @Override
                public void run() {
                    String result;
                    try {
                        Map<String, String> headers = new LinkedHashMap<String, String>();
                        JSONObject h = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
                        Iterator<String> it = h.keys();
                        while (it.hasNext()) {
                            String k = it.next();
                            headers.put(k, h.optString(k));
                        }
                        RouterHttp.Response r = http.execute(method, url, headers, body, factory);
                        JSONObject o = new JSONObject();
                        o.put("status", r.status);
                        o.put("body", r.body);
                        o.put("url", r.finalUrl);
                        o.put("headers", new JSONObject(r.headers));
                        result = o.toString();
                    } catch (Exception e) {
                        String m = e.getClass().getSimpleName() + (e.getMessage() != null ? ": " + e.getMessage() : "");
                        result = "{\"error\":" + JSONObject.quote(m) + "}";
                    }
                    resolve(id, result);
                }
            });
        }

        @JavascriptInterface
        public void setCookie(String url, String cookie) {
            http.addCookieIfMissing(url, cookie);
        }

        @JavascriptInterface
        public void clearCookies() {
            http.clearCookies();
        }

        @JavascriptInterface
        public String prefGet(String key) {
            return prefs.getString(key, null);
        }

        @JavascriptInterface
        public void prefSet(String key, String value) {
            prefs.edit().putString(key, value).apply();
        }

        @JavascriptInterface
        public void prefRemove(String key) {
            prefs.edit().remove(key).apply();
        }
    }
}
