#!/usr/bin/env python3
"""
site.py - Unified stdlib build, shared-sync, and anti-slop gate for
nirmitjoshi.com (blog) and dash.nirmitjoshi.com (dashboard).

Works both from nirmit-dashboard/scripts/site.py (with sibling blog repo)
and standalone when vendored in nirmitjoshi.github.io/scripts/site.py (CI).
"""

import argparse
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys

STATIC_DASH_FILES = (
    "_headers",
    "manifest.webmanifest",
    "icon.svg",
    "icon-192.png",
    "icon-512.png",
    "apple-touch-icon.png",
)

BLOG_JS_ENTRIES = ("home", "health", "library", "code-copy")
SYNC_MANIFEST_NAME = ".sync-manifest.json"
SW_PLACEHOLDER = "/* __SW_MANIFEST__ */"

RE_BORDER_RADIUS = re.compile(r"border-radius\s*:\s*([^;}\n]+)", re.IGNORECASE)
RE_UPPERCASE = re.compile(r"text-transform\s*:\s*uppercase\b", re.IGNORECASE)
RE_CSS_IMPORT = re.compile(r"@import\b", re.IGNORECASE)
RE_EMOJI_DINGBAT = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF\u2713\u2715\u21b3]")
RE_JARGON = re.compile(
    r"(?<![a-z0-9_])(fts5|bge-base|llama-3\.3|vectorize|workers ai|hybrid search|pk model)(?![a-z0-9_])",
    re.IGNORECASE,
)
RE_MAILTO = re.compile(r"mailto:", re.IGNORECASE)
RE_LOCALE_TZ = re.compile(r"\b(toLocaleDateString|toLocaleTimeString|getTimezoneOffset)\b")
RE_SCRIPT_TAG = re.compile(r"<script\b([^>]*)>", re.IGNORECASE)
RE_INLINE_HANDLER = re.compile(r"\bon(click|change|input|submit|keydown)\s*=", re.IGNORECASE)
RE_MANUAL_V = re.compile(r"\?v=\d+")
RE_LINK_TAG = re.compile(r"<link\b([^>]*)>", re.IGNORECASE)
RE_ATTR_HREF = re.compile(r"""\bhref\s*=\s*["']([^"']+)["']""", re.IGNORECASE)
RE_ATTR_REL = re.compile(r"""\brel\s*=\s*["']([^"']+)["']""", re.IGNORECASE)
RE_ATTR_SRC = re.compile(r"""\bsrc\s*=\s*["']([^"']+)["']""", re.IGNORECASE)
RE_HASHED_ASSET = re.compile(r"^/(css|js)/[^/?#]+\.[0-9a-f]{8}\.(css|js)$")
RE_SW_SHELL_ASSETS = re.compile(r"SHELL_ASSETS\s*=\s*\[(.*?)\]", re.DOTALL)
RE_JS_STRING = re.compile(r"""['"]([^'"]+)['"]""")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: pathlib.Path) -> str:
    return sha256_bytes(path.read_bytes())


def detect_repos(script_path: pathlib.Path | None = None):
    """Return (dash_root, blog_root, self_kind) where missing repos are None."""
    here = (script_path or pathlib.Path(__file__)).resolve()
    root = here.parent.parent
    dash_root = None
    blog_root = None
    self_kind = None

    if (root / "private").is_dir() and (root / "shared").is_dir():
        dash_root = root
        self_kind = "dashboard"
        cand_blog = root.parent / "nirmitjoshi.github.io"
        if cand_blog.is_dir():
            blog_root = cand_blog
    elif (root / "_cobalt.yml").is_file() or (root / "src" / "shared").is_dir():
        blog_root = root
        self_kind = "blog"
        cand_dash = root.parent / "nirmit-dashboard"
        if cand_dash.is_dir() and (cand_dash / "shared").is_dir():
            dash_root = cand_dash
    return dash_root, blog_root, self_kind


def find_esbuild(dash_root: pathlib.Path | None = None) -> list[str]:
    env_bin = os.environ.get("ESBUILD_BIN", "").strip()
    if env_bin:
        return [env_bin]
    which_bin = shutil.which("esbuild")
    if which_bin:
        return [which_bin]
    if dash_root is not None:
        local_bin = dash_root / "worker" / "node_modules" / ".bin" / "esbuild"
        if local_bin.is_file():
            return [str(local_bin)]
    return ["npx", "--yes", "esbuild"]


def run_esbuild(esbuild_cmd: list[str], entry: pathlib.Path, extra_args: list[str], cwd: pathlib.Path) -> bytes:
    cmd = [*esbuild_cmd, str(entry), "--bundle", "--minify", *extra_args]
    res = subprocess.run(cmd, cwd=str(cwd), capture_output=True, check=False)
    if res.returncode != 0:
        err = res.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"esbuild failed for {entry}: {err}")
    return res.stdout


def list_rel_files(base: pathlib.Path, exclude_names: set[str] | None = None) -> dict[str, pathlib.Path]:
    out: dict[str, pathlib.Path] = {}
    if not base.is_dir():
        return out
    excl = exclude_names or set()
    for p in sorted(base.rglob("*")):
        if p.is_file() and p.name not in excl:
            rel = p.relative_to(base).as_posix()
            out[rel] = p
    return out


def sync_repos(dash_root: pathlib.Path, blog_root: pathlib.Path) -> dict[str, str]:
    """Mirror nirmit-dashboard/shared/ -> nirmitjoshi.github.io/src/shared/ + manifest + site.py."""
    src_shared = dash_root / "shared"
    dst_shared = blog_root / "src" / "shared"
    if not src_shared.is_dir():
        raise FileNotFoundError(f"Missing shared source directory: {src_shared}")

    src_files = list_rel_files(src_shared)
    dst_shared.mkdir(parents=True, exist_ok=True)

    # Remove stale files in destination
    for p in list(dst_shared.rglob("*")):
        if p.is_file():
            rel = p.relative_to(dst_shared).as_posix()
            if rel != SYNC_MANIFEST_NAME and rel not in src_files:
                p.unlink()
    # Remove empty directories
    for p in sorted(dst_shared.rglob("*"), reverse=True):
        if p.is_dir() and not any(p.iterdir()):
            p.rmdir()

    manifest: dict[str, str] = {}
    for rel, src_path in sorted(src_files.items()):
        dst_path = dst_shared / rel
        dst_path.parent.mkdir(parents=True, exist_ok=True)
        raw = src_path.read_bytes()
        dst_path.write_bytes(raw)
        manifest[rel] = sha256_bytes(raw)

    manifest_path = dst_shared / SYNC_MANIFEST_NAME
    manifest_path.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")

    # Vendor scripts/site.py into blog repo
    src_script = dash_root / "scripts" / "site.py"
    if src_script.is_file():
        dst_script = blog_root / "scripts" / "site.py"
        dst_script.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src_script, dst_script)

    return manifest


def build_dashboard(
    dash_root: pathlib.Path,
    out_dir: pathlib.Path | None = None,
    esbuild_cmd: list[str] | None = None,
) -> dict[str, str]:
    private_dir = dash_root / "private"
    out = out_dir or (dash_root / ".dist" / "private")
    if out.exists():
        shutil.rmtree(out)
    (out / "css").mkdir(parents=True, exist_ok=True)
    (out / "js").mkdir(parents=True, exist_ok=True)

    for name in STATIC_DASH_FILES:
        src = private_dir / name
        if src.is_file():
            shutil.copy2(src, out / name)

    eb = esbuild_cmd or find_esbuild(dash_root)
    css_bytes = run_esbuild(eb, private_dir / "src" / "css" / "main.css", [], cwd=dash_root)
    css_hash = sha256_bytes(css_bytes)[:8]
    css_rel = f"/css/app.{css_hash}.css"
    (out / css_rel.lstrip("/")).write_bytes(css_bytes)

    js_bytes = run_esbuild(
        eb,
        private_dir / "src" / "js" / "main.js",
        ["--format=esm", "--target=es2022"],
        cwd=dash_root,
    )
    js_hash = sha256_bytes(js_bytes)[:8]
    js_rel = f"/js/app.{js_hash}.js"
    (out / js_rel.lstrip("/")).write_bytes(js_bytes)

    html = (private_dir / "index.html").read_text(encoding="utf-8")
    html = html.replace("/css/app.css", css_rel).replace("/js/app.js", js_rel)
    (out / "index.html").write_text(html, encoding="utf-8")

    sw_src = (private_dir / "sw.js").read_text(encoding="utf-8")
    if SW_PLACEHOLDER not in sw_src:
        raise ValueError(f"Missing {SW_PLACEHOLDER} placeholder in {private_dir / 'sw.js'}")

    combined_hash = sha256_bytes(f"{css_hash}:{js_hash}".encode("utf-8"))[:8]
    manifest_block = (
        f"const CACHE_NAME = 'nirmit-cockpit-{combined_hash}';\n"
        "const SHELL_ASSETS = [\n"
        "  '/',\n"
        f"  '{css_rel}',\n"
        f"  '{js_rel}',\n"
        "  '/manifest.webmanifest',\n"
        "  '/icon.svg',\n"
        "  '/icon-192.png',\n"
        "  '/apple-touch-icon.png',\n"
        "];"
    )
    (out / "sw.js").write_text(sw_src.replace(SW_PLACEHOLDER, manifest_block, 1), encoding="utf-8")
    return {"css": css_rel, "js": js_rel, "cache": f"nirmit-cockpit-{combined_hash}"}


def build_blog(
    blog_root: pathlib.Path,
    out_dir: pathlib.Path | None = None,
    esbuild_cmd: list[str] | None = None,
    dash_root: pathlib.Path | None = None,
) -> dict[str, str]:
    out = out_dir or (blog_root / "_site")
    css_dir = out / "css"
    js_dir = out / "js"
    css_dir.mkdir(parents=True, exist_ok=True)
    js_dir.mkdir(parents=True, exist_ok=True)

    # Remove unhashed or stale hashed bundles
    for old in list(css_dir.glob("site*.css")):
        old.unlink()
    for name in (*BLOG_JS_ENTRIES, "highlight"):
        for old in list(js_dir.glob(f"{name}*.js")):
            old.unlink()

    eb = esbuild_cmd or find_esbuild(dash_root)
    rewrites: dict[str, str] = {}

    css_bytes = run_esbuild(eb, blog_root / "src" / "css" / "site.css", [], cwd=blog_root)
    css_hash = sha256_bytes(css_bytes)[:8]
    css_rel = f"/css/site.{css_hash}.css"
    (out / css_rel.lstrip("/")).write_bytes(css_bytes)
    rewrites["/css/site.css"] = css_rel

    for name in BLOG_JS_ENTRIES:
        entry = blog_root / "src" / "js" / f"{name}.js"
        js_bytes = run_esbuild(eb, entry, ["--format=iife", "--target=es2022"], cwd=blog_root)
        h = sha256_bytes(js_bytes)[:8]
        rel = f"/js/{name}.{h}.js"
        (out / rel.lstrip("/")).write_bytes(js_bytes)
        rewrites[f"/js/{name}.js"] = rel

    hl_src = blog_root / "src" / "js" / "vendor" / "highlight.min.js"
    if hl_src.is_file():
        hl_bytes = hl_src.read_bytes()
        h = sha256_bytes(hl_bytes)[:8]
        rel = f"/js/highlight.{h}.js"
        (out / rel.lstrip("/")).write_bytes(hl_bytes)
        rewrites["/js/highlight.min.js"] = rel

    for static_name in ("_headers", "_redirects"):
        src_static = blog_root / static_name
        if src_static.is_file():
            shutil.copy2(src_static, out / static_name)

    for html_file in sorted(out.rglob("*.html")):
        content = html_file.read_text(encoding="utf-8")
        updated = content
        for old_ref, new_ref in rewrites.items():
            updated = updated.replace(old_ref, new_ref)
        if updated != content:
            html_file.write_text(updated, encoding="utf-8")

    return rewrites


def _line_no(text: str, offset: int) -> int:
    return text.count("\n", 0, offset) + 1


def _is_zero_radius(val: str) -> bool:
    cleaned = re.sub(r"!important\b", "", val, flags=re.IGNORECASE).strip()
    if not cleaned:
        return False
    tokens = cleaned.split()
    return all(tok.lower() in ("0", "0px") for tok in tokens)


def check_shared_parity(dash_root: pathlib.Path | None, blog_root: pathlib.Path | None) -> list[str]:
    violations: list[str] = []
    if dash_root is not None and blog_root is not None:
        src_files = list_rel_files(dash_root / "shared")
        dst_files = list_rel_files(blog_root / "src" / "shared", exclude_names={SYNC_MANIFEST_NAME})
        for rel, src_p in src_files.items():
            if rel not in dst_files:
                violations.append(f"parity: missing in blog src/shared/{rel}")
            elif sha256_file(src_p) != sha256_file(dst_files[rel]):
                violations.append(f"parity: hash mismatch for shared/{rel}")
        for rel in dst_files:
            if rel not in src_files:
                violations.append(f"parity: stray file in blog src/shared/{rel}")
    elif blog_root is not None:
        manifest_path = blog_root / "src" / "shared" / SYNC_MANIFEST_NAME
        if not manifest_path.is_file():
            violations.append(f"parity: missing {manifest_path}")
            return violations
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        dst_files = list_rel_files(blog_root / "src" / "shared", exclude_names={SYNC_MANIFEST_NAME})
        for rel, expected_hash in sorted(manifest.items()):
            if rel not in dst_files:
                violations.append(f"parity: missing src/shared/{rel} listed in manifest")
            elif sha256_file(dst_files[rel]) != expected_hash:
                violations.append(f"parity: hash mismatch for src/shared/{rel} vs manifest")
        for rel in dst_files:
            if rel not in manifest:
                violations.append(f"parity: stray file src/shared/{rel} not in manifest")
    return violations


def check_css_file(path: pathlib.Path, *, forbid_import: bool = False) -> list[str]:
    violations: list[str] = []
    text = path.read_text(encoding="utf-8", errors="replace")
    for m in RE_BORDER_RADIUS.finditer(text):
        if not _is_zero_radius(m.group(1)):
            violations.append(f"{path}:{_line_no(text, m.start())}: non-zero border-radius ({m.group(1).strip()})")
    for m in RE_UPPERCASE.finditer(text):
        violations.append(f"{path}:{_line_no(text, m.start())}: forbidden text-transform: uppercase")
    if forbid_import:
        for m in RE_CSS_IMPORT.finditer(text):
            violations.append(f"{path}:{_line_no(text, m.start())}: forbidden @import in built CSS")
    return violations


def check_slop_file(
    path: pathlib.Path,
    *,
    is_js: bool = False,
    is_template: bool = False,
    is_public_md_or_layout: bool = False,
    forbid_manual_v: bool = False,
) -> list[str]:
    violations: list[str] = []
    text = path.read_text(encoding="utf-8", errors="replace")

    for m in re.finditer("\u2014", text):
        violations.append(f"{path}:{_line_no(text, m.start())}: forbidden em dash")
    for m in RE_EMOJI_DINGBAT.finditer(text):
        violations.append(f"{path}:{_line_no(text, m.start())}: forbidden emoji/dingbat {m.group(0)!r}")
    for m in RE_JARGON.finditer(text):
        violations.append(f"{path}:{_line_no(text, m.start())}: leaked internal jargon {m.group(0)!r}")
    if is_public_md_or_layout:
        for m in RE_MAILTO.finditer(text):
            violations.append(f"{path}:{_line_no(text, m.start())}: forbidden raw mailto:")
    if is_js:
        for m in RE_LOCALE_TZ.finditer(text):
            violations.append(f"{path}:{_line_no(text, m.start())}: forbidden browser-locale API {m.group(1)}")
    if is_template:
        for m in RE_SCRIPT_TAG.finditer(text):
            if not RE_ATTR_SRC.search(m.group(1)):
                violations.append(f"{path}:{_line_no(text, m.start())}: forbidden inline <script>")
        for m in RE_INLINE_HANDLER.finditer(text):
            violations.append(f"{path}:{_line_no(text, m.start())}: forbidden inline handler on{m.group(1)}=")
    if forbid_manual_v:
        for m in RE_MANUAL_V.finditer(text):
            violations.append(f"{path}:{_line_no(text, m.start())}: forbidden manual cache-bust query {m.group(0)}")
    return violations


def check_dist(dist_dir: pathlib.Path) -> list[str]:
    violations: list[str] = []
    if not dist_dir.is_dir():
        return [f"dist: directory not found: {dist_dir}"]

    for css_file in sorted(dist_dir.rglob("*.css")):
        violations.extend(check_css_file(css_file, forbid_import=True))

    index_assets: set[str] = set()
    for html_file in sorted(dist_dir.rglob("*.html")):
        text = html_file.read_text(encoding="utf-8", errors="replace")
        is_root_index = html_file.resolve() == (dist_dir / "index.html").resolve()

        for m in RE_LINK_TAG.finditer(text):
            attrs = m.group(1)
            rel_m = RE_ATTR_REL.search(attrs)
            href_m = RE_ATTR_HREF.search(attrs)
            if rel_m and "stylesheet" in rel_m.group(1).lower() and href_m:
                href = href_m.group(1)
                if href.startswith("/css/"):
                    if not RE_HASHED_ASSET.match(href):
                        violations.append(f"{html_file}:{_line_no(text, m.start())}: unhashed CSS ref {href}")
                    elif not (dist_dir / href.lstrip("/")).is_file():
                        violations.append(f"{html_file}:{_line_no(text, m.start())}: missing built CSS {href}")
                    if is_root_index:
                        index_assets.add(href)

        for m in RE_SCRIPT_TAG.finditer(text):
            src_m = RE_ATTR_SRC.search(m.group(1))
            if src_m:
                src = src_m.group(1)
                if src.startswith("/js/"):
                    if not RE_HASHED_ASSET.match(src):
                        violations.append(f"{html_file}:{_line_no(text, m.start())}: unhashed JS ref {src}")
                    elif not (dist_dir / src.lstrip("/")).is_file():
                        violations.append(f"{html_file}:{_line_no(text, m.start())}: missing built JS {src}")
                    if is_root_index:
                        index_assets.add(src)

    sw_file = dist_dir / "sw.js"
    if sw_file.is_file():
        sw_text = sw_file.read_text(encoding="utf-8", errors="replace")
        if SW_PLACEHOLDER in sw_text:
            violations.append(f"{sw_file}: unreplaced {SW_PLACEHOLDER}")
        m = RE_SW_SHELL_ASSETS.search(sw_text)
        if not m:
            violations.append(f"{sw_file}: missing SHELL_ASSETS array")
        else:
            assets = RE_JS_STRING.findall(m.group(1))
            for asset in assets:
                if asset == "/":
                    continue
                if not (dist_dir / asset.lstrip("/")).is_file():
                    violations.append(f"{sw_file}: SHELL_ASSETS entry missing on disk: {asset}")
            for req in sorted(index_assets):
                if req not in assets:
                    violations.append(f"{sw_file}: index.html asset {req} missing from SHELL_ASSETS")

    return violations


def run_checks(
    *,
    dash_root: pathlib.Path | None = None,
    blog_root: pathlib.Path | None = None,
    repo_mode: str | None = None,
    dist_dir: pathlib.Path | None = None,
) -> list[str]:
    violations: list[str] = []
    check_sources = repo_mode in ("all", "dashboard", "blog")

    if check_sources:
        if repo_mode == "all":
            violations.extend(check_shared_parity(dash_root, blog_root))
        elif repo_mode == "blog":
            violations.extend(check_shared_parity(dash_root, blog_root))
        elif repo_mode == "dashboard" and blog_root is not None:
            violations.extend(check_shared_parity(dash_root, blog_root))

        if repo_mode in ("all", "dashboard") and dash_root is not None:
            for css_base in (dash_root / "shared" / "css", dash_root / "private" / "src" / "css"):
                if css_base.is_dir():
                    for p in sorted(css_base.rglob("*.css")):
                        violations.extend(check_css_file(p))
                        violations.extend(check_slop_file(p))
            for js_base in (dash_root / "shared" / "js", dash_root / "private" / "src" / "js"):
                if js_base.is_dir():
                    for p in sorted(js_base.rglob("*.js")):
                        violations.extend(check_slop_file(p, is_js=True))
            dash_index = dash_root / "private" / "index.html"
            if dash_index.is_file():
                violations.extend(check_slop_file(dash_index, is_template=True, forbid_manual_v=True))
            dash_sw = dash_root / "private" / "sw.js"
            if dash_sw.is_file():
                violations.extend(check_slop_file(dash_sw, is_js=True))

        if repo_mode in ("all", "blog") and blog_root is not None:
            for css_base in (blog_root / "src" / "css", blog_root / "src" / "shared" / "css"):
                if css_base.is_dir():
                    for p in sorted(css_base.rglob("*.css")):
                        violations.extend(check_css_file(p))
                        violations.extend(check_slop_file(p))
            for js_base in (blog_root / "src" / "js", blog_root / "src" / "shared" / "js"):
                if js_base.is_dir():
                    for p in sorted(js_base.rglob("*.js")):
                        if "vendor" in p.relative_to(blog_root / "src").parts:
                            continue
                        violations.extend(check_slop_file(p, is_js=True))
            layouts_dir = blog_root / "_layouts"
            if layouts_dir.is_dir():
                for p in sorted(layouts_dir.rglob("*")):
                    if p.is_file() and p.suffix in (".liquid", ".html"):
                        is_default = p.name == "default.liquid"
                        violations.extend(
                            check_slop_file(
                                p,
                                is_template=True,
                                is_public_md_or_layout=True,
                                forbid_manual_v=is_default,
                            )
                        )
            for p in sorted(blog_root.glob("*.md")):
                violations.extend(check_slop_file(p, is_template=True, is_public_md_or_layout=True))

    if dist_dir is not None:
        violations.extend(check_dist(dist_dir))
    elif repo_mode == "all":
        if dash_root is not None and (dash_root / ".dist" / "private").is_dir():
            violations.extend(check_dist(dash_root / ".dist" / "private"))
        if blog_root is not None and (blog_root / "_site").is_dir():
            violations.extend(check_dist(blog_root / "_site"))

    return violations


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="site.py", description="Unified build, sync, and anti-slop gate")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("sync", help="Mirror nirmit-dashboard/shared/ into nirmitjoshi.github.io/src/shared/")

    p_build = sub.add_parser("build", help="Build hashed bundles for dashboard or blog")
    p_build.add_argument("target", choices=("dashboard", "blog"))
    p_build.add_argument("--out", default=None, help="Output directory")

    p_check = sub.add_parser("check", help="Run parity, CSS, anti-slop, and dist verification checks")
    p_check.add_argument("--all", action="store_true", dest="check_all")
    p_check.add_argument("--repo", choices=("blog", "dashboard"), default=None)
    p_check.add_argument("--dist", default=None, help="Built dist directory to verify")

    args = parser.parse_args(argv)
    dash_root, blog_root, _ = detect_repos()

    if args.cmd == "sync":
        if dash_root is None or blog_root is None:
            sys.exit("sync requires both nirmit-dashboard/ and sibling nirmitjoshi.github.io/ repos.")
        manifest = sync_repos(dash_root, blog_root)
        print(f"Synced {len(manifest)} shared files -> {blog_root / 'src' / 'shared'}")
        return 0

    if args.cmd == "build":
        if args.target == "dashboard":
            if dash_root is None:
                sys.exit("build dashboard requires nirmit-dashboard/ repo.")
            out = pathlib.Path(args.out).resolve() if args.out else None
            info = build_dashboard(dash_root, out_dir=out)
            print(f"Built dashboard: {info['css']} {info['js']} ({info['cache']})")
            return 0
        if blog_root is None:
            sys.exit("build blog requires nirmitjoshi.github.io/ repo.")
        out = pathlib.Path(args.out).resolve() if args.out else None
        rewrites = build_blog(blog_root, out_dir=out, dash_root=dash_root)
        print(f"Built blog ({len(rewrites)} hashed assets)")
        return 0

    if args.cmd == "check":
        repo_mode = args.repo
        if args.check_all:
            repo_mode = "all"
        elif repo_mode is None and args.dist is None:
            repo_mode = "all"
        dist_path = pathlib.Path(args.dist).resolve() if args.dist else None
        violations = run_checks(
            dash_root=dash_root,
            blog_root=blog_root,
            repo_mode=repo_mode,
            dist_dir=dist_path,
        )
        if violations:
            for v in violations:
                print(f"FAIL: {v}")
            print(f"{len(violations)} violation(s) found.")
            return 1
        print("OK: all checks passed.")
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
