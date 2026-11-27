import app.bandswitch.RouterHttp;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

/** Desktop-JVM test of the Android app's HTTP layer against the simulated routers. */
public class RouterHttpTest {
    static int fails = 0;
    static void check(boolean ok, String msg) { System.out.println((ok ? "PASS  " : "FAIL  ") + msg); if (!ok) fails++; }
    static String tag(String xml, String t) {
        int a = xml.indexOf("<" + t + ">"), b = xml.indexOf("</" + t + ">");
        return a < 0 || b < 0 ? null : xml.substring(a + t.length() + 2, b);
    }
    static String sha256hex(String s) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder(); for (byte x : d) sb.append(String.format("%02x", x)); return sb.toString();
    }
    static String b64(String s) { return Base64.getEncoder().encodeToString(s.getBytes(StandardCharsets.UTF_8)); }

    public static void main(String[] a) throws Exception {
        String pass = "Test#Pass123";
        // --- h112: "/" answers 302 + Set-Cookie; the cookie must survive the manual redirect
        RouterHttp h = new RouterHttp();
        RouterHttp.Response r = h.execute("GET", "http://127.0.0.1:8081/", null, null, RouterHttp.DEFAULT);
        check(r.status == 200 && r.finalUrl.endsWith("/html/index.html"), "302 on / followed to " + r.finalUrl);
        check(h.cookie("127.0.0.1", "SessionID") != null, "SessionID cookie captured from the 302 response");
        check(r.body.contains("csrf_token"), "login page with csrf meta tokens received");

        // --- b525 profile: legacy SHA-256 login, custom headers in and out, cookie rotation, band change
        RouterHttp c = new RouterHttp();
        String page = c.execute("GET", "http://127.0.0.1:8082/", null, null, RouterHttp.DEFAULT).body;
        List<String> tokens = new ArrayList<>();
        for (String part : page.split("name=\"csrf_token\" content=\"")) if (tokens.size() < 2 && part.length() > 32 && !part.startsWith("<")) tokens.add(part.substring(0, 32));
        check(tokens.size() == 2, "two CSRF tokens parsed from the page");
        String sid1 = c.cookie("127.0.0.1", "SessionID");
        String tok = tokens.remove(0);
        String pw = b64(sha256hex("admin" + b64(sha256hex(pass)) + tok));
        Map<String, String> hd = new LinkedHashMap<>();
        hd.put("Content-Type", "application/xml"); hd.put("__RequestVerificationToken", tok);
        r = c.execute("POST", "http://127.0.0.1:8082/api/user/login", hd,
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?><request><Username>admin</Username><Password>" + pw + "</Password><password_type>4</password_type></request>", RouterHttp.DEFAULT);
        check(r.body.contains("<response>OK</response>"), "legacy SHA-256 login accepted");
        String t1 = r.headers.get("__requestverificationtokenone");
        check(t1 != null && r.headers.get("__requestverificationtokentwo") != null, "new tokens read from __RequestVerificationTokenone/two headers");
        check(!c.cookie("127.0.0.1", "SessionID").equals(sid1), "SessionID rotated after login and stored");
        hd.put("__RequestVerificationToken", t1);
        r = c.execute("POST", "http://127.0.0.1:8082/api/net/net-mode", hd,
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?><request><NetworkMode>03</NetworkMode><NetworkBand>3FFFFFFF</NetworkBand><LTEBand>4</LTEBand></request>", RouterHttp.DEFAULT);
        check(r.body.contains("<response>OK</response>") && r.headers.get("__requestverificationtoken") != null, "band change POST accepted, next token returned");
        String state = c.execute("GET", "http://127.0.0.1:8082/__state", null, null, RouterHttp.DEFAULT).body;
        check(state.contains("\"lte_band\": \"4\"") && state.contains("\"net_mode\": \"03\""), "router state now LTEBand=4 (B3), mode 03");
        String sig = c.execute("GET", "http://127.0.0.1:8082/api/device/signal", null, null, RouterHttp.DEFAULT).body;
        check(sig.contains("<response>"), "authenticated GET with the stored cookie works");
        // restore
        hd.put("__RequestVerificationToken", r.headers.get("__requestverificationtoken"));
        r = c.execute("POST", "http://127.0.0.1:8082/api/net/net-mode", hd,
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?><request><NetworkMode>00</NetworkMode><NetworkBand>3FFFFFFF</NetworkBand><LTEBand>7FFFFFFFFFFFFFFF</LTEBand></request>", RouterHttp.DEFAULT);
        check(r.body.contains("OK"), "restored all bands");
        // --- SesTokInfo cookie fallback + unreachable host error
        RouterHttp d = new RouterHttp();
        d.addCookieIfMissing("http://127.0.0.1:8083/", "SessionID=abc");
        check("abc".equals(d.cookie("127.0.0.1", "SessionID")), "SesInfo cookie fallback stored");
        try { d.execute("GET", "http://127.0.0.1:9/", null, null, RouterHttp.DEFAULT); check(false, "unreachable router raises"); }
        catch (java.io.IOException e) { check(true, "unreachable router raises " + e.getClass().getSimpleName()); }
        System.out.println(fails == 0 ? "ALL PASS" : fails + " FAILED");
        System.exit(fails == 0 ? 0 : 1);
    }
}
