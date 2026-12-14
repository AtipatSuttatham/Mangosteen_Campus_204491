"""
test ไฟล์ deploy ที่ root ของ repo (ขั้น D.2 ง — Dockerfile, render.yaml, backend/start.sh)

ไฟล์เหล่านี้ไม่ได้รันใน CI (CI ไม่ build Docker — deploy.md "ขั้น D.2") จึงตรวจแบบอ่านข้อความ
ว่ายังสอดคล้องกับ settings.py — กันลืมแก้คู่กัน เช่น เพิ่มค่าบังคับใหม่ใน settings แล้วไม่เพิ่มใน render.yaml
(เว็บจริงจะเริ่มไม่ได้หลัง deploy)
"""

import re
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_DIR.parent
SETTINGS_FILE = BACKEND_DIR / "config" / "settings.py"


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def render_env_keys() -> set[str]:
    """ชื่อตัวแปรทั้งหมดใน envVars ของ render.yaml"""
    return set(re.findall(r"^\s*- key: (\w+)\s*$", read(REPO_ROOT / "render.yaml"), re.MULTILINE))


def required_setting_keys() -> set[str]:
    """
    ตัวแปรที่ settings.py บังคับ (เรียก env("ชื่อ") แบบไม่มีค่าเริ่มต้น และไม่ได้ประกาศชนิด + ค่าเริ่มต้นไว้ใน
    environ.Env(...)) — ถ้าไม่มีบนเว็บจริง Django ไม่ยอมเริ่ม
    """
    source = read(SETTINGS_FILE)
    return set(re.findall(r'env(?:\.db)?\("(\w+)"\)', source))


def test_render_yaml_lists_every_required_setting() -> None:
    """ค่าที่ settings.py บังคับต้องอยู่ใน render.yaml (ค่าลับเป็น sync: false ให้ผู้ใช้ใส่เอง)"""
    missing = required_setting_keys() - render_env_keys()
    # 4 ตัวนี้มีค่าเริ่มต้นใน environ.Env(...) ของ settings.py — ไม่บังคับ
    missing -= {
        "DJANGO_DEBUG",
        "DJANGO_ALLOWED_HOSTS",
        "CORS_ALLOWED_ORIGINS",
        "DJANGO_HSTS_SECONDS",
    }
    assert not missing, f"render.yaml ขาด: {sorted(missing)}"


def test_render_yaml_keeps_secrets_out_of_the_repo() -> None:
    """ค่าลับใน render.yaml ต้องเป็น sync: false (ผู้ใช้ใส่เอง) หรือ generateValue (Render สุ่ม) — ห้ามมีค่าจริง"""
    text = read(REPO_ROOT / "render.yaml")
    for key in ["DJANGO_SECRET_KEY", "DATABASE_URL", "B2_KEY_ID", "B2_APPLICATION_KEY"]:
        block = re.search(rf"- key: {key}\n\s+(\w+): (\S+)", text)
        assert block, key
        assert block.groups() in {("sync", "false"), ("generateValue", "true")}, key


def test_render_health_check_path_exists_and_skips_https_redirect() -> None:
    """
    ที่อยู่ตรวจสุขภาพใน render.yaml = /api/health/ ของระบบ และอยู่ในรายการไม่พาไป https ของ settings.py
    (อ่านจากข้อความ — ค่านี้ตั้งเฉพาะโหมดเว็บจริง เครื่องพัฒนาที่ DEBUG=True จึงไม่มีให้อ่านจาก settings)
    """
    from django.urls import resolve

    path = re.search(r"healthCheckPath: (\S+)", read(REPO_ROOT / "render.yaml")).group(1)
    assert resolve(path).url_name == "health-check"
    exempt = re.search(r"SECURE_REDIRECT_EXEMPT = \[(.*)\]", read(SETTINGS_FILE)).group(1)
    patterns = re.findall(r'r"([^"]+)"', exempt)
    assert any(re.match(pattern, path.lstrip("/")) for pattern in patterns)


def test_dockerfile_matches_ci_versions() -> None:
    """Python / Node ใน Dockerfile ตรงกับ CI — test ผ่านบน CI แต่เว็บจริงใช้รุ่นอื่นจะหาสาเหตุยาก"""
    dockerfile = read(REPO_ROOT / "Dockerfile")
    ci = read(REPO_ROOT / ".github" / "workflows" / "ci.yml")
    node = re.search(r"FROM node:(\d+)", dockerfile).group(1)
    python = re.search(r"FROM python:(\d+\.\d+)", dockerfile).group(1)
    assert re.search(rf"node-version: ['\"]?{node}\b", ci), f"CI ไม่ได้ใช้ Node {node}"
    assert python in read(BACKEND_DIR / "pyproject.toml"), f"pyproject ไม่ได้ระบุ Python {python}"


def test_start_script_migrates_before_serving() -> None:
    """start.sh: หยุดเมื่อคำสั่งใดล้มเหลว + migrate ก่อนเปิด gunicorn ที่พอร์ตของ Render"""
    script = read(BACKEND_DIR / "start.sh")
    assert "set -e" in script
    assert script.index("migrate --noinput") < script.index("exec gunicorn")
    assert "${PORT:-10000}" in script
