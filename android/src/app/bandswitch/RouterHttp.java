package app.bandswitch;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Small HTTP client for the router. Plain java.net so it can be unit-tested on a desktop JVM.
 * Follows redirects itself and keeps a per-host cookie jar, because Huawei routers can set the
 * SessionID cookie on a 302 response, which HttpURLConnection would otherwise hide.
 */
public final class RouterHttp {

    public interface ConnectionFactory {
        HttpURLConnection open(URL url) throws IOException;
    }

    public static final class Response {
        public int status;
        public String body = "";
        public String finalUrl;
        public final Map<String, String> headers = new LinkedHashMap<String, String>();
    }

    public static final ConnectionFactory DEFAULT = new ConnectionFactory() {
        @Override
        public HttpURLConnection open(URL url) throws IOException {
            return (HttpURLConnection) url.openConnection();
        }
    };

    private final Map<String, Map<String, String>> jar = new HashMap<String, Map<String, String>>();

    public synchronized void clearCookies() {
        jar.clear();
    }

    /** Used for routers that only hand out the session id in the SesTokInfo body ("SessionID=..."). */
    public synchronized void addCookieIfMissing(String url, String cookie) {
        try {
            String host = new URL(url).getHost();
            String nv = cookie.split(";", 2)[0];
            int i = nv.indexOf('=');
            if (i <= 0) return;
            Map<String, String> m = cookiesFor(host);
            String name = nv.substring(0, i).trim();
            if (!m.containsKey(name)) m.put(name, nv.substring(i + 1).trim());
        } catch (IOException ignored) {
            // malformed URL: nothing to store
        }
    }

    public synchronized String cookie(String host, String name) {
        Map<String, String> m = jar.get(host);
        return m == null ? null : m.get(name);
    }

    private Map<String, String> cookiesFor(String host) {
        Map<String, String> m = jar.get(host);
        if (m == null) {
            m = new LinkedHashMap<String, String>();
            jar.put(host, m);
        }
        return m;
    }

    private synchronized String cookieHeader(String host) {
        Map<String, String> m = jar.get(host);
        if (m == null || m.isEmpty()) return null;
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> e : m.entrySet()) {
            if (sb.length() > 0) sb.append("; ");
            sb.append(e.getKey()).append('=').append(e.getValue());
        }
        return sb.toString();
    }

    private synchronized void storeCookies(String host, Map<String, List<String>> fields) {
        for (Map.Entry<String, List<String>> e : fields.entrySet()) {
            if (e.getKey() == null || !e.getKey().equalsIgnoreCase("Set-Cookie") || e.getValue() == null) continue;
            for (String v : e.getValue()) {
                String nv = v.split(";", 2)[0];
                int i = nv.indexOf('=');
                if (i <= 0) continue;
                String name = nv.substring(0, i).trim();
                String value = nv.substring(i + 1).trim();
                Map<String, String> m = cookiesFor(host);
                if (value.isEmpty() || v.toLowerCase(Locale.ROOT).contains("max-age=0")) m.remove(name);
                else m.put(name, value);
            }
        }
    }

    public Response execute(String method, String url, Map<String, String> headers, String body,
                            ConnectionFactory factory) throws IOException {
        URL u = new URL(url);
        String m = method == null ? "GET" : method.toUpperCase(Locale.ROOT);
        byte[] payload = body == null ? new byte[0] : body.getBytes(StandardCharsets.UTF_8);
        for (int hop = 0; hop < 6; hop++) {
            HttpURLConnection c = factory.open(u);
            try {
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(8000);
                c.setReadTimeout(20000);
                c.setUseCaches(false);
                c.setRequestMethod(m);
                c.setRequestProperty("Accept", "*/*");
                if (headers != null) {
                    for (Map.Entry<String, String> h : headers.entrySet()) c.setRequestProperty(h.getKey(), h.getValue());
                }
                String cookie = cookieHeader(u.getHost());
                if (cookie != null) c.setRequestProperty("Cookie", cookie);
                if ("POST".equals(m)) {
                    c.setDoOutput(true);
                    c.setFixedLengthStreamingMode(payload.length);
                    OutputStream os = c.getOutputStream();
                    try {
                        os.write(payload);
                    } finally {
                        os.close();
                    }
                }
                int status = c.getResponseCode();
                Map<String, List<String>> fields = c.getHeaderFields();
                storeCookies(u.getHost(), fields);
                String location = c.getHeaderField("Location");
                if (status >= 300 && status < 400 && location != null) {
                    readAll(status >= 400 ? c.getErrorStream() : safeInput(c));
                    u = new URL(u, location);
                    m = "GET";
                    payload = new byte[0];
                    headers = null;
                    continue;
                }
                Response r = new Response();
                r.status = status;
                r.finalUrl = u.toString();
                for (Map.Entry<String, List<String>> e : fields.entrySet()) {
                    if (e.getKey() == null || e.getValue() == null) continue;
                    String k = e.getKey().toLowerCase(Locale.ROOT);
                    if (k.equals("set-cookie")) continue;
                    r.headers.put(k, join(e.getValue()));
                }
                r.body = readAll(status >= 400 ? c.getErrorStream() : safeInput(c));
                return r;
            } finally {
                c.disconnect();
            }
        }
        throw new IOException("Too many redirects");
    }

    private static InputStream safeInput(HttpURLConnection c) {
        try {
            return c.getInputStream();
        } catch (IOException e) {
            return c.getErrorStream();
        }
    }

    private static String join(List<String> values) {
        StringBuilder sb = new StringBuilder();
        for (String v : values) {
            if (v == null) continue;
            if (sb.length() > 0) sb.append(", ");
            sb.append(v);
        }
        return sb.toString();
    }

    private static String readAll(InputStream in) throws IOException {
        if (in == null) return "";
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } finally {
            in.close();
        }
    }
}
