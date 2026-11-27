"""Run the GitHub library Salamek/huawei-lte-api against the simulated routers: login, read bands, set bands."""
import json
import sys
import urllib.request

sys.path.insert(0, "/home/claude/repos/Salamek_huawei-lte-api")
from huawei_lte_api.Client import Client  # noqa: E402
from huawei_lte_api.Connection import Connection  # noqa: E402
from huawei_lte_api.exceptions import ResponseErrorException  # noqa: E402


def bands(hexmask):
    v = int(hexmask, 16)
    return [i + 1 for i in range(64) if v >> i & 1]


def state(port):
    return json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/__state"))


ok = True
for name, port in [("h112", 8081), ("b525", 8082), ("e3372", 8083)]:
    url = f"http://127.0.0.1:{port}/"
    try:
        with Connection(url, username="admin", password="Test#Pass123") as conn:
            c = Client(conn)
            info = c.device.basic_information()
            nm = c.net.net_mode()
            nml = c.net.net_mode_list()
            lte_list = nml["LTEBandList"]["LTEBand"]
            lte_list = lte_list if isinstance(lte_list, list) else [lte_list]
            sig = c.net.set_net_mode(lteband=0x4, networkband=nm["NetworkBand"], networkmode=nm["NetworkMode"])
            after = state(port)
            c.net.set_net_mode(lteband=nm["LTEBand"], networkband=nm["NetworkBand"], networkmode=nm["NetworkMode"])
            restored = state(port)
            passed = sig == "OK" and after["lte_band"] == "4" and restored["lte_band"] == nm["LTEBand"]
            ok &= passed
            print(f"[{'PASS' if passed else 'FAIL'}] {name:6} {info['devicename']:11} login={state(port)['log'][0]!r}"
                  f" | supported list={[ (e['Name'] or '-', e['Value']) for e in lte_list]}"
                  f" | before={bands(nm['LTEBand'])[:6]}{'…' if len(bands(nm['LTEBand']))>6 else ''}"
                  f" -> set B3 -> router now {bands(after['lte_band'])} -> restored {restored['lte_band']}")
    except ResponseErrorException as e:
        ok = False
        print(f"[FAIL] {name}: {e}")

# wrong password must be rejected
try:
    Connection("http://127.0.0.1:8081/", username="admin", password="wrong")
    print("[FAIL] wrong password accepted")
    ok = False
except ResponseErrorException as e:
    print(f"[PASS] wrong password rejected: {e}")

print("ALL PASS" if ok else "SOME FAILED")
