#!/usr/bin/env python3
"""
Spacebook Documentation Sync to Plane.
Converts markdown files in docs/ to rich HTML and synchronizes them
with the Plane Spacebook project (3d2b8bf2-283e-46a4-be79-96a74cb88fe0).
"""

import json
import subprocess
import sys
from pathlib import Path

try:
    import markdown
except ImportError:
    print("Error: 'markdown' package required. Run with: uv run --with markdown python3 scripts/sync-docs-to-plane.py")
    sys.exit(1)

WORKSPACE_ROOT = Path(__file__).resolve().parent.parent

PROJECT_ID = "3d2b8bf2-283e-46a4-be79-96a74cb88fe0"
USER_ID = "3d8c5e36-a062-48ef-a073-35193f424bda"  # bot@aside.com (Project Owner)

DOC_DEFINITIONS = [
    {
        "id": "99131286-d951-48a2-94cf-49bb5409b279",
        "file": "docs/01-announcement-summary.md",
        "title": "📋 [공고 요약] 위시켓 158456 핵심 및 수주 전략",
        "emoji": "128203",
        "color": "#0F766E",
        "label": "Product",
        "sort_order": 1000,
    },
    {
        "id": "4177679c-5449-4e5b-90dd-b8d06f0f7c5e",
        "file": "docs/02-pre-contract-questions.md",
        "title": "❓ [사전 검증] 계약 전 확인 질문 및 리스크 체크리스트",
        "emoji": "10067",
        "color": "#D97706",
        "label": "Product",
        "sort_order": 1010,
    },
    {
        "id": "b717c605-ee9c-4a37-ab23-d3c816fb4631",
        "file": "docs/03-mvp-scope.md",
        "title": "🎯 [MVP 범위] 지원용 MVP 범위 및 성공 기준",
        "emoji": "127919",
        "color": "#0F766E",
        "label": "Product",
        "sort_order": 1020,
    },
    {
        "id": "d9226f0e-14b8-4704-b281-51d75768bd31",
        "file": "docs/04-benchmarking-and-modern-ux-data-model.md",
        "title": "🔎 [벤치마킹 & 모델] 벤치마킹 분석 및 모던 공간대여 UX·데이터 모델",
        "emoji": "128269",
        "color": "#2563EB",
        "label": "Architecture",
        "sort_order": 1030,
    },
    {
        "id": "8bca6706-b9d6-420f-8c9e-e96e0296dedf",
        "file": "docs/05-ux-highlights.md",
        "title": "⚡ [UX 하이라이트] 실시간 현황판 · DnD · 버퍼타임 · 긴급차단 · 알림",
        "emoji": "9889",
        "color": "#7C3AED",
        "label": "UX/UI",
        "sort_order": 1040,
    },
    {
        "id": "c9008682-26cf-466e-beef-c4c8cc9c9571",
        "file": "docs/06-design-theme-warm-ops.md",
        "title": "🎨 [디자인 테마] Spacebook Warm Ops 디자인 시스템 규격",
        "emoji": "127912",
        "color": "#0F766E",
        "label": "Design",
        "sort_order": 1050,
    },
    {
        "id": "c8bd9a02-c649-42d0-8987-e982dead5b4d",
        "file": "docs/07-mobile-booking-ux.md",
        "title": "📱 [모바일 UX] 모바일 5-Step 간편 예약 및 스마트 출입증",
        "emoji": "128241",
        "color": "#0F766E",
        "label": "UX/UI",
        "sort_order": 1060,
    },
]

LABEL_DEFINITIONS = [
    {"name": "Product", "color": "#0F766E", "description": "기획 및 요구사항"},
    {"name": "Architecture", "color": "#2563EB", "description": "데이터 모델 및 아키텍처"},
    {"name": "UX/UI", "color": "#7C3AED", "description": "인터랙션 및 사용자 경험"},
    {"name": "Design", "color": "#D97706", "description": "디자인 시스템 및 토큰"},
]


def convert_markdown_to_html(md_text, file_path=None, label=None):
    html_body = markdown.markdown(
        md_text,
        extensions=[
            "fenced_code",
            "tables",
            "nl2br",
            "sane_lists",
        ],
    )
    meta_header = ""
    if file_path:
        meta_header = f"""
<div style="background-color: #F7F5F2; border-left: 4px solid #0F766E; padding: 10px 16px; margin-bottom: 24px; border-radius: 0 4px 4px 0;">
    <span style="color: #78716C; font-size: 0.9em;">📂 저장소 원본 위치: <code>{file_path}</code></span>
    &nbsp;|&nbsp; <span style="background-color: #CCFBF1; color: #0F766E; padding: 2px 6px; border-radius: 4px; font-weight: bold; font-size: 0.85em;">{label or 'Docs'}</span>
</div>
"""
    return meta_header + html_body


def prepare_pages_data():
    pages = []
    for doc in DOC_DEFINITIONS:
        file_path = WORKSPACE_ROOT / doc["file"]
        if not file_path.exists():
            print(f"Warning: File {file_path} does not exist! Skipping.")
            continue
        with open(file_path, "r", encoding="utf-8") as f:
            md_content = f.read()
        html_content = convert_markdown_to_html(
            md_content,
            file_path=doc["file"],
            label=doc["label"],
        )
        pages.append({
            "id": doc["id"],
            "title": doc["title"],
            "html": html_content,
            "emoji": doc.get("emoji", "128196"),
            "color": doc.get("color", "#0F766E"),
            "label": doc.get("label"),
            "sort_order": doc.get("sort_order", 1000),
        })
    return pages


def main():
    pages = prepare_pages_data()
    payload = {
        "project_id": PROJECT_ID,
        "user_id": USER_ID,
        "labels": LABEL_DEFINITIONS,
        "pages": pages,
    }
    payload_json = json.dumps(payload, ensure_ascii=False)

    import_script = f'''
import json
import sys
from django.utils import timezone
from plane.db.models import Project, Workspace, User, Page, ProjectPage, Label, PageLabel

raw_data = """{payload_json.replace('\\', '\\\\').replace('"""', '\\"\\"\\"') }"""
data = json.loads(raw_data)
project_id = data['project_id']
user_id = data['user_id']

project = Project.objects.get(id=project_id)
workspace = project.workspace
user = User.objects.get(id=user_id)

# 1. Labels
label_map = {{}}
for lbl in data.get('labels', []):
    label_obj, _ = Label.objects.update_or_create(
        workspace=workspace,
        project=project,
        name=lbl['name'],
        defaults={{
            'color': lbl['color'],
            'description': lbl.get('description', ''),
            'created_by': user,
            'updated_by': user,
        }}
    )
    label_map[lbl['name']] = label_obj

# 2. Update Pages
pages_data = data.get('pages', [])
for pdata in pages_data:
    page_id = pdata['id']
    title = pdata['title']
    html = pdata['html']
    emoji_val = pdata.get('emoji', '128196')
    color = pdata.get('color', '#0F766E')
    sort_order = pdata.get('sort_order', 1000)
    logo_props = {{"in_use": "emoji", "emoji": {{"value": str(emoji_val)}}}}

    page = Page.objects.filter(id=page_id).first()
    if page:
        page.name = title
        page.description_html = html
        page.description_json = {{}}
        page.logo_props = logo_props
        page.color = color
        page.access = Page.PUBLIC_ACCESS
        page.parent = None
        page.sort_order = sort_order
        page.updated_by = user
        page.updated_at = timezone.now()
        page.save()
        print(f"[Updated] {{title}} ({{page_id}})")
    else:
        page = Page.objects.create(
            id=page_id,
            workspace=workspace,
            name=title,
            description_html=html,
            description_json={{}},
            logo_props=logo_props,
            color=color,
            access=Page.PUBLIC_ACCESS,
            parent=None,
            sort_order=sort_order,
            owned_by=user,
            created_by=user,
            updated_by=user,
        )
        print(f"[Created] {{title}} ({{page_id}})")

    # Ensure ProjectPage exists
    pp, _ = ProjectPage.objects.get_or_create(
        workspace=workspace,
        project=project,
        page=page,
        defaults={{'created_by': user, 'updated_by': user}}
    )

    # Attach Label
    label_name = pdata.get('label')
    if label_name and label_name in label_map:
        PageLabel.objects.get_or_create(
            page=page,
            label=label_map[label_name],
            workspace=workspace,
            defaults={{'created_by': user, 'updated_by': user}}
        )

# Make sure all pages in this project have parent=None
Page.objects.filter(projects=project).update(parent=None)
print(f"Plane Sync Success: {{len(pages_data)}} pages updated!")
'''

    p = subprocess.Popen(
        ["ssh", "choi.ncloud", "docker exec -i plane-api-1 python manage.py shell"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    stdout, stderr = p.communicate(input=import_script)
    if p.returncode != 0:
        print(f"Error executing sync: {stderr}")
        sys.exit(p.returncode)
    print(stdout)


if __name__ == "__main__":
    main()
