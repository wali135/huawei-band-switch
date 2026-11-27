#!/usr/bin/env python3
"""
Simulated Huawei HiLink router API, for testing band-switching clients without a real router.

Profiles mimic three generations of Huawei firmware:
  h112  - 5G CPE Pro H112-370 (band list and login type as on a real unit): SCRAM login, 302 on "/", meta CSRF tokens
  b525  - B525s-23a style: legacy SHA-256 login (password_type 4, no SCRAM), meta CSRF tokens
  e3372 - HiLink stick style: base64 login (password_type 0), no meta tokens, /api/webserver/token

Rules enforced like a real router: session cookie, single-use CSRF tokens on every POST, token rotation via
response headers, login required (100003) for band endpoints, wrong token -> 125002, wrong password -> 108006.

Run:  python3 mock_router.py            (h112 on :8081, b525 on :8082, e3372 on :8083)
Test hooks (not part of the real API): GET /__state, POST /__expire (log every session out)
"""
import base64
import hashlib
import hmac
import http.server
import json
import random
import re
import secrets
import sys
import threading
import time

USERNAME = "admin"
PASSWORD = "Test#Pass123"


def mask(bands):
    v = 0
    for b in bands:
        v |= 1 << (b - 1)
    return f"{v:x}"


PROFILES = {
    "h112": dict(
        devicename="H112-370", spreadname="5G CPE Pro", password_type=4, scram=True, meta_tokens=True,
        token_endpoint=True, redirect_root=True, access=["00", "08", "03"],
        lte_list=[("", "7e2880800d5"), ("All bands", "7fffffffffffffff")],
        lte_current="15", network_band="4680380",
        band_list=[("", "400380"), ("", "4280000"), ("All bands", "3fffffff")],
        plmn=("Mobilink", "41001"),
    ),
    "b525": dict(
        devicename="B525s-23a", spreadname="B525", password_type=4, scram=False, meta_tokens=True,
        token_endpoint=False, redirect_root=False, access=["00", "01", "02", "03"],
        lte_list=[("LTE BC1/LTE BC3/LTE BC7/LTE BC8/LTE BC20/LTE BC38", mask([1, 3, 7, 8, 20, 38])),
                  ("LTE ALL", "7FFFFFFFFFFFFFFF")],
        lte_current="7FFFFFFFFFFFFFFF", network_band="3FFFFFFF",
        band_list=[("GSM900/GSM1800/WCDMA BCI/WCDMA BCVIII", "2000000400380"), ("All bands", "3FFFFFFF")],
        plmn=("Zong", "41004"),
    ),
    "e3372": dict(
        devicename="E3372h-153", spreadname="E3372", password_type=0, scram=False, meta_tokens=False,
        token_endpoint=True, redirect_root=False, access=["00", "03"],
        lte_list=[("LTE ALL", "7FFFFFFFFFFFFFFF")],
        lte_current="7FFFFFFFFFFFFFFF", network_band="3FFFFFFF",
        band_list=[("All bands", "3FFFFFFF")],
        plmn=("Telenor", "41006"),
    ),
}

# Nearby cells the simulated modem can camp on: (band, dl_earfcn, ul_earfcn, pci, enb, cell, bw, rsrp, rsrq, sinr, tdd)
CELLS = [
    (3, 1850, 19850, 211, 100101, 2, "20MHz", -86, -8.0, 18, False),
    (1, 100, 18100, 127, 100101, 12, "10MHz", -93, -10.0, 9, False),
    (5, 2525, 20525, 318, 100202, 3, "5MHz", -81, -11.0, 5, False),
    (8, 3625, 21625, 402, 100202, 21, "5MHz", -84, -12.0, 4, False),
    (40, 38950, 38950, 63, 100303, 1, "20MHz", -101, -12.0, 3, True),
    (41, 40540, 40540, 63, 100303, 4, "20MHz", -104, -13.0, 1, True),
    (7, 3100, 21100, 94, 100404, 1, "20MHz", -99, -11.0, 7, False),
    (20, 6300, 24300, 17, 100404, 5, "10MHz", -88, -10.5, 8, False),
    (38, 37900, 37900, 41, 100303, 6, "20MHz", -103, -12.5, 2, True),
]


def xml(body):
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + body


def resp(fields):
    inner = "".join(f"<{k}>{v}</{k}>" for k, v in fields)
    return xml(f"<response>{inner}</response>")


def err(code):
    return xml(f"<error><code>{code}</code><message></message></error>")


def parse_request(body):
    out = {}
    for k, v in re.findall(r"<([A-Za-z_][\w\-]*)>([^<]*)</\1>", body):
        out[k] = v
    return out


def scram_expected(password, salt, iterations, first_nonce, server_nonce):
    """Server side of Huawei's SCRAM variant (HMAC key/message swapped vs RFC 5802)."""
    auth = f"{first_nonce},{server_nonce},{server_nonce}".encode()
    salted = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, iterations, 32)
    client_key = hmac.new(b"Client Key", salted, hashlib.sha256).digest()
    stored_key = hashlib.sha256(client_key).digest()
    server_key = hmac.new(b"Server Key", salted, hashlib.sha256).digest()
    return auth, stored_key, server_key


class Router:
    def __init__(self, name):
        self.name = name
        self.p = PROFILES[name]
        self.lock = threading.Lock()
        self.sessions = {}  # sid -> dict(logged_in, tokens:set, challenge)
        self.net_mode = self.p["access"][0]
        self.network_band = self.p["network_band"]
        self.lte_band = self.p["lte_current"]
        self.reconnect_until = 0.0
        self.failed_logins = 0
        self.log = []

    # ---- session / token helpers
    def new_session(self):
        sid = secrets.token_hex(32)
        self.sessions[sid] = dict(logged_in=False, tokens=set(), challenge=None)
        return sid

    def new_token(self, sid):
        tok = secrets.token_hex(16)
        self.sessions[sid]["tokens"].add(tok)
        return tok

    def current_cell(self):
        if time.time() < self.reconnect_until:
            return None
        if self.net_mode in ("08", "01", "02"):
            return None  # 5G-only / 2G / 3G: no LTE cell in this simulation
        allowed = int(self.lte_band, 16)
        cand = [c for c in CELLS if allowed >> (c[0] - 1) & 1]
        supported = 0
        for name, val in self.p["lte_list"]:
            if not re.search("all", name, re.I):
                supported |= int(val, 16)
        if supported:
            cand = [c for c in cand if supported >> (c[0] - 1) & 1]
        if not cand:
            return None
        # strongest SINR wins (simplified cell selection)
        return max(cand, key=lambda c: c[9])


class Handler(http.server.BaseHTTPRequestHandler):
    router: Router = None
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        pass

    # ---- plumbing
    def sid(self):
        m = re.search(r"SessionID=([0-9a-f]+)", self.headers.get("Cookie", ""))
        if m and m.group(1) in self.router.sessions:
            return m.group(1), False
        return self.router.new_session(), True

    def send(self, status, body, ctype="text/html", headers=None, set_sid=None):
        data = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if set_sid:
            self.send_header("Set-Cookie", f"SessionID={set_sid}; path=/; HttpOnly")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def html_page(self, sid):
        metas = ""
        if self.router.p["meta_tokens"]:
            metas = "".join(f'<meta name="csrf_token" content="{self.router.new_token(sid)}"/>' for _ in range(2))
        return (f'<!DOCTYPE html><html><head><meta charset="utf-8">{metas}<title>HUAWEI {self.router.p["spreadname"]}'
                f'</title></head><body style="font-family:sans-serif;background:#1e6fd9;color:#fff;margin:0;'
                f'height:100vh;display:flex;align-items:center;justify-content:center">'
                f'<div>Simulated HUAWEI {self.router.p["spreadname"]} web page</div></body></html>')

    # ---- GET
    def do_GET(self):
        r = self.router
        path = self.path.split("?")[0]
        with r.lock:
            sid, is_new = self.sid()
            set_sid = sid if is_new else None
            s = r.sessions[sid]
            if path == "/__state":
                return self.send(200, json.dumps(dict(
                    net_mode=r.net_mode, network_band=r.network_band, lte_band=r.lte_band,
                    logged_in_sessions=sum(1 for x in r.sessions.values() if x["logged_in"]),
                    failed_logins=r.failed_logins, log=r.log[-20:])), "application/json")
            if path == "/":
                if r.p["redirect_root"]:
                    return self.send(302, "", headers={"Location": "/html/index.html"}, set_sid=set_sid)
                return self.send(200, self.html_page(sid), set_sid=set_sid)
            if path.startswith("/html/"):
                return self.send(200, self.html_page(sid), set_sid=set_sid)
            if not path.startswith("/api/"):
                return self.send(404, "<html><body>404</body></html>", set_sid=set_sid)
            ep = path[5:]
            body = self.api_get(ep, sid, s)
            return self.send(200, body, set_sid=set_sid)

    def api_get(self, ep, sid, s):
        r, p = self.router, self.router.p
        public = {"webserver/SesTokInfo", "webserver/token", "user/state-login", "device/basic_information",
                  "net/current-plmn", "monitoring/status", "user/heartbeat"}
        if ep == "webserver/SesTokInfo":
            return resp([("SesInfo", f"SessionID={sid}"), ("TokInfo", r.new_token(sid))])
        if ep == "webserver/token":
            if not p["token_endpoint"]:
                return err(100002)
            return resp([("token", r.new_token(sid))])
        if ep == "user/state-login":
            return resp([("State", "0" if s["logged_in"] else "-1"), ("Username", USERNAME if s["logged_in"] else ""),
                         ("password_type", p["password_type"]), ("extern_password_type", "1"),
                         ("firstlogin", "0"), ("rsapadingtype", "1")])
        if ep == "device/basic_information":
            return resp([("productfamily", "LTE"), ("classify", "cpe"), ("devicename", p["devicename"]),
                         ("spreadname_en", p["spreadname"])])
        if ep == "net/current-plmn":
            return resp([("State", "0"), ("FullName", p["plmn"][0]), ("ShortName", p["plmn"][0]),
                         ("Numeric", p["plmn"][1]), ("Rat", "7")])
        if ep == "user/heartbeat":
            return resp([("userlevel", "")])
        if ep == "monitoring/status":
            return resp([("ConnectionStatus", "901"), ("CurrentNetworkType", "19"), ("SignalIcon", "4")])
        if ep not in public and not s["logged_in"]:
            known = {"net/net-mode", "net/net-mode-list", "device/signal", "device/information", "net/cell-info",
                     "ntwk/celllock"}
            return err(100003) if ep in known else err(100002)
        if ep == "net/net-mode":
            return resp([("NetworkMode", r.net_mode), ("NetworkBand", r.network_band), ("LTEBand", r.lte_band)])
        if ep == "net/net-mode-list":
            access = "".join(f"<Access>{a}</Access>" for a in p["access"])
            bl = "".join(f"<Band><Name>{n}</Name><Value>{v}</Value></Band>" for n, v in p["band_list"])
            ll = "".join(f"<LTEBand><Name>{n}</Name><Value>{v}</Value></LTEBand>" for n, v in p["lte_list"])
            return xml(f"<response><AccessList>{access}</AccessList><BandList>{bl}</BandList>"
                       f"<LTEBandList>{ll}</LTEBandList></response>")
        if ep == "device/information":
            return resp([("DeviceName", p["devicename"]), ("SoftwareVersion", "11.0.2.1(H195SP7C983)"),
                         ("WebUIVersion", "WEBUI 11.0.2.1"), ("Classify", "cpe")])
        if ep == "device/signal":
            c = r.current_cell()
            if not c:
                return resp([(k, "") for k in ("pci", "cell_id", "rsrq", "rsrp", "sinr", "band", "earfcn",
                                                "dlbandwidth", "enodeb_id", "scc_pci")] + [("mode", "0")])
            band, dl, ul, pci, enb, cell, bw, rsrp, rsrq, sinr, tdd = c
            j = random.choice([-1, 0, 0, 1])
            earfcn = f"DL:{dl}" if tdd else f"DL:{dl} UL:{ul}"
            return resp([("pci", pci), ("sc", ""), ("cell_id", enb * 256 + cell), ("rsrq", f"{rsrq:.1f}dB"),
                         ("rsrp", f"{rsrp + j}dBm"), ("rssi", f"{rsrp + 25}dBm"), ("sinr", f"{sinr + j}dB"),
                         ("mode", "7"), ("ulbandwidth", bw), ("dlbandwidth", bw), ("band", band),
                         ("earfcn", earfcn), ("enodeb_id", f"{enb:07d}"), ("tdd", "1" if tdd else ""),
                         ("plmn", p["plmn"][1]), ("scc_pci", ""), ("nrrsrp", ""), ("nrsinr", "")])
        if ep == "net/cell-info":
            c = r.current_cell()
            return resp([("cellinfo", f"{(c[4] * 256 + c[5]) if c else 0:08X}"), ("lac", "C528")])
        return err(100002)  # includes ntwk/celllock: not supported on these firmwares

    # ---- POST
    def do_POST(self):
        r = self.router
        path = self.path.split("?")[0]
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length).decode("utf-8", "replace") if length else ""
        with r.lock:
            if path == "/__expire":
                for s in r.sessions.values():
                    s["logged_in"] = False
                return self.send(200, "{}", "application/json")
            sid, is_new = self.sid()
            s = r.sessions[sid]
            if not path.startswith("/api/"):
                return self.send(404, "", set_sid=sid if is_new else None)
            ep = path[5:]
            tok = self.headers.get("__RequestVerificationToken", "")
            if tok not in s["tokens"]:
                r.log.append(f"POST {ep}: bad/missing CSRF token")
                return self.send(200, err(125002), set_sid=sid if is_new else None)
            s["tokens"].discard(tok)  # single use
            req = parse_request(body)
            status, out, headers, set_sid = self.api_post(ep, sid, s, req, tok)
            return self.send(status, out, headers=headers, set_sid=set_sid)

    def login_ok(self, sid):
        """Successful login: rotate session id, issue two fresh tokens like the real firmware."""
        r = self.router
        old = r.sessions.pop(sid)
        new_sid = secrets.token_hex(32)
        r.sessions[new_sid] = dict(logged_in=True, tokens=set(), challenge=None)
        t1, t2 = r.new_token(new_sid), r.new_token(new_sid)
        r.failed_logins = 0
        return new_sid, {"__RequestVerificationTokenone": t1, "__RequestVerificationTokentwo": t2}

    def api_post(self, ep, sid, s, req, tok):
        r, p = self.router, self.router.p
        if ep in ("user/challenge_login", "user/authentication_login", "user/login") and r.failed_logins >= 5:
            return 200, err(108007), {}, None
        if ep == "user/challenge_login":
            if not p["scram"]:
                return 200, err(100002), {}, None
            salt = hashlib.sha256(b"salt-" + r.name.encode()).digest()
            server_nonce = req.get("firstnonce", "") + secrets.token_hex(16)
            s["challenge"] = dict(first=req.get("firstnonce", ""), server=server_nonce, salt=salt, it=100,
                                  user=req.get("username", ""))
            return 200, resp([("salt", salt.hex()), ("iterations", "100"), ("servernonce", server_nonce),
                              ("modeselected", "1")]), {"__RequestVerificationToken": r.new_token(sid)}, None
        if ep == "user/authentication_login":
            ch = s.get("challenge")
            if not ch or req.get("finalnonce") != ch["server"]:
                return 200, err(108006), {}, None
            auth, stored_key, server_key = scram_expected(PASSWORD, ch["salt"], ch["it"], ch["first"], ch["server"])
            try:
                proof = bytes.fromhex(req.get("clientproof", ""))
            except ValueError:
                proof = b""
            client_sig = hmac.new(auth, stored_key, hashlib.sha256).digest()
            client_key = bytes(a ^ b for a, b in zip(proof, client_sig)) if len(proof) == 32 else b""
            if ch["user"] != USERNAME or hashlib.sha256(client_key).digest() != stored_key:
                r.failed_logins += 1
                s["challenge"] = None
                r.log.append("SCRAM login: wrong password")
                return 200, err(108006), {}, None
            new_sid, headers = self.login_ok(sid)
            r.log.append("SCRAM login OK")
            sig = hmac.new(auth, server_key, hashlib.sha256).hexdigest()
            return 200, resp([("serversignature", sig), ("rsan", "ab" * 128), ("rsae", "010001")]), headers, new_sid
        if ep == "user/login":
            user, pw, ptype = req.get("Username", ""), req.get("Password", ""), req.get("password_type", "0")
            if ptype == "4":
                inner = base64.b64encode(hashlib.sha256(PASSWORD.encode()).hexdigest().encode()).decode()
                expected = base64.b64encode(
                    hashlib.sha256((USERNAME + inner + tok).encode()).hexdigest().encode()).decode()
            else:
                expected = base64.b64encode(PASSWORD.encode()).decode()
            if user != USERNAME or pw != expected or str(p["password_type"]) != ptype:
                r.failed_logins += 1
                r.log.append(f"legacy login (type {ptype}): wrong credentials")
                return 200, err(108006), {}, None
            new_sid, headers = self.login_ok(sid)
            r.log.append(f"legacy login (type {ptype}) OK")
            return 200, xml("<response>OK</response>"), headers, new_sid
        if not s["logged_in"]:
            return 200, err(100003), {}, None
        nxt = {"__RequestVerificationToken": r.new_token(sid)}
        if ep == "user/logout":
            s["logged_in"] = False
            return 200, xml("<response>OK</response>"), nxt, None
        if ep == "net/net-mode":
            mode, nb, lte = req.get("NetworkMode"), req.get("NetworkBand"), req.get("LTEBand")
            try:
                lte_v = int(lte or "", 16)
                int(nb or "", 16)
            except ValueError:
                return 200, err(100005), nxt, None
            if mode not in p["access"] or lte_v == 0:
                return 200, err(100005), nxt, None
            r.net_mode, r.network_band, r.lte_band = mode, nb, lte
            r.reconnect_until = time.time() + 3.0  # modem re-registers for a few seconds
            r.log.append(f"net-mode set: mode={mode} LTEBand={lte}")
            return 200, xml("<response>OK</response>"), nxt, None
        return 200, err(100002), nxt, None


def serve(name, port):
    handler = type(f"H_{name}", (Handler,), {"router": Router(name)})
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


if __name__ == "__main__":
    ports = {"h112": 8081, "b525": 8082, "e3372": 8083}
    for n, port in ports.items():
        serve(n, port)
        print(f"{n} on http://127.0.0.1:{port}", flush=True)
    print(f"login: {USERNAME} / {PASSWORD}", flush=True)
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        sys.exit(0)
