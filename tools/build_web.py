"""Bundle src/core.js + src/ui.js + src/embed.js into a userscript and a bookmarklet."""
import pathlib
import subprocess
import sys
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
VERSION = "1.0"
src = "\n".join((ROOT / "src" / n).read_text() for n in ("core.js", "ui.js", "embed.js"))

header = f"""// ==UserScript==
// @name         Band Switch for Huawei routers
// @namespace    app.bandswitch
// @version      {VERSION}
// @description  Choose which 4G bands a Huawei 4G/5G router uses and see the tower it connects to. Adds a "Bands" button to the router's web page.
// @match        http://192.168.8.1/*
// @match        http://192.168.1.1/*
// @match        http://192.168.3.1/*
// @match        http://192.168.0.1/*
// @match        http://192.168.100.1/*
// @match        http://192.168.118.1/*
// @grant        none
// @inject-into  auto
// @run-at       document-idle
// @noframes
// ==/UserScript==
// If your router uses a different address, add another @match line with it.
"""
userscript = header + "(function () {\nwindow.__HB_USERSCRIPT = true;\n" + src + "\n})();\n"
DIST.mkdir(exist_ok=True)
(DIST / "band-switch.user.js").write_text(userscript)

# bookmarklet: minified, toggles the panel if it is already loaded
tmp = ROOT / "build" / "bookmarklet.src.js"
tmp.parent.mkdir(exist_ok=True)
tmp.write_text("(function(){if(window.__hbands){window.__hbands.toggle();return;}\n" + src + "\n})();")
terser = ROOT / "build" / "node_modules" / ".bin" / "terser"
mini = subprocess.run([str(terser), str(tmp), "-c", "passes=2", "-m", "--ecma", "2020"],
                      check=True, capture_output=True, text=True).stdout.strip()
bm = "javascript:" + urllib.parse.quote(mini, safe="()[]{};,.=:+-*/!?&|'_<>$~ \"@^#")
(DIST / "band-switch-bookmarklet.txt").write_text(bm + "\n")
(ROOT / "build" / "bookmarklet.min.js").write_text(mini)
print(f"userscript {len(userscript)//1024} KB, bookmarklet {len(bm)//1024} KB (minified source {len(mini)//1024} KB)")
