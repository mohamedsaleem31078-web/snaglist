import os
import shutil
import zipfile
import subprocess

def create_desktop_package():
    print("Building production assets...")
    subprocess.run(["npm", "run", "build"], check=True)

    staging_dir = "/tmp/gem_desktop_staging"
    if os.path.exists(staging_dir):
        shutil.rmtree(staging_dir)
    
    app_root = os.path.join(staging_dir, "GEM_Construction_Management_App")
    os.makedirs(app_root, exist_ok=True)
    os.makedirs(os.path.join(app_root, "scripts_installer"), exist_ok=True)

    print("Copying built distribution...")
    shutil.copytree("dist", os.path.join(app_root, "dist"))

    print("Copying source code for user...")
    shutil.copytree("src", os.path.join(app_root, "src"))
    shutil.copy("package.json", os.path.join(app_root, "package.json"))
    shutil.copy("tsconfig.json", os.path.join(app_root, "tsconfig.json"))
    shutil.copy("vite.config.ts", os.path.join(app_root, "vite.config.ts"))
    shutil.copy("index.html", os.path.join(app_root, "index.html"))
    if os.path.exists("server.ts"):
        shutil.copy("server.ts", os.path.join(app_root, "server.ts"))

    # Write Windows silent VBS launcher
    silent_vbs = """Option Explicit
Dim fso, sh, curDir, htmlFile, url
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
curDir = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
htmlFile = fso.BuildPath(curDir, "dist\\index.html")
url = "file:///" & Replace(htmlFile, "\\", "/")
On Error Resume Next
sh.Run "msedge.exe --app=" & Chr(34) & url & Chr(34) & " --window-size=1450,920", 1, False
If Err.Number <> 0 Then
  Err.Clear
  sh.Run "chrome.exe --app=" & Chr(34) & url & Chr(34) & " --window-size=1450,920", 1, False
End If
If Err.Number <> 0 Then
  Err.Clear
  sh.Run Chr(34) & htmlFile & Chr(34), 1, False
End If
"""
    with open(os.path.join(app_root, "scripts_installer", "launch_silent.vbs"), "w", encoding="utf-8") as f:
        f.write(silent_vbs)

    # Write Windows launcher BAT (invokes silent VBS cleanly)
    bat_content = """@echo off
wscript.exe //nologo "%~dp0scripts_installer\\launch_silent.vbs"
exit /b 0
"""
    with open(os.path.join(app_root, "تشغيل_برنامج_المتحف_المصري_الكبير.bat"), "w", encoding="utf-8") as f:
        f.write(bat_content)

    # Write Desktop Shortcut Installer BAT
    installer_bat = """@echo off
chcp 65001 > nul
title تثبيت أيقونة البرنامج على سطح المكتب
cscript //nologo "%~dp0scripts_installer\\create_desktop_shortcut.vbs"
exit /b 0
"""
    with open(os.path.join(app_root, "تثبيت_واختصار_سطح_المكتب.bat"), "w", encoding="utf-8") as f:
        f.write(installer_bat)

    # Write VBS script to create Desktop shortcut (hidden WindowStyle 0 targeting silent VBS)
    vbs_content = """Set oWS = WScript.CreateObject("WScript.Shell")
sDesktop = oWS.SpecialFolders("Desktop")
sLinkFile = sDesktop & "\\المتحف المصري الكبير - GEM Construction Management.lnk"
Set oLink = oWS.CreateShortcut(sLinkFile)
sCurrentDir = oWS.CurrentDirectory
oLink.TargetPath = sCurrentDir & "\\scripts_installer\\launch_silent.vbs"
oLink.WorkingDirectory = sCurrentDir
oLink.Description = "نظام إدارة ملاحظات ومخططات المتحف المصري الكبير"
If CreateObject("Scripting.FileSystemObject").FileExists(sCurrentDir & "\\dist\\favicon.ico") Then
    oLink.IconLocation = sCurrentDir & "\\dist\\favicon.ico,0"
End If
oLink.WindowStyle = 0
oLink.Save
MsgBox "تم تثبيت واختصار البرنامج بنجاح على سطح المكتب بشعار المتحف المصري الكبير!" & vbCrLf & vbCrLf & "المسار: " & sLinkFile, 64, "المتحف المصري الكبير - تثبيت سطح المكتب"
"""
    with open(os.path.join(app_root, "scripts_installer", "create_desktop_shortcut.vbs"), "w", encoding="utf-8") as f:
        f.write(vbs_content)

    # Write Arabic user guide TXT
    guide_content = """================================================================================
  دليل تشغيل وحفظ واستخدام برنامج إدارة ملاحظات ومخططات المتحف المصري الكبير GEM
  Grand Egyptian Museum - Construction Snagging & Inspection Management System
================================================================================

أهلاً بك يا باشمهندس. هذه النسخة المحمولة والمستقلة بالكامل من برنامج المتحف المصري الكبير.
تعمل على أي جهاز كمبيوتر (Windows 10 / 11) بدون الحاجة إلى اتصال بالإنترنت وبدون أي تعقيدات.

--------------------------------------------------------------------------------
1. طريقة فك الضغط والتثبيت:
--------------------------------------------------------------------------------
1. اضغط كليك يمين على هذا الملف المضغوط (GEM_Construction_Management_Desktop.zip).
2. اختر "استخراج الكل" أو (Extract All) وفك الضغط في أي مكان تريده (مثلاً في C:\\GEM أو على فلاش ميموري).
3. بعد فك الضغط ستجد مجلد البرنامج وبداخله الأيقونات التالية:

--------------------------------------------------------------------------------
2. طريقة التشغيل السريع:
--------------------------------------------------------------------------------
• اضغط مرتين على ملف:
  [ تشغيل_برنامج_المتحف_المصري_الكبير.bat ]
  سيفتح البرنامج فوراً في نافذة سطح مكتب مستقلة (Desktop Standalone Window) بدون شريط المتصفح وبدون أي تشتيت وبأعلى سرعة ممكنة.

• لتثبيت أيقونة البرنامج واختصار رسمي على سطح المكتب:
  اضغط مرتين على ملف:
  [ تثبيت_واختصار_سطح_المكتب.bat ]
  ستظهر لك أيقونة فورية على سطح المكتب باسم "المتحف المصري الكبير - GEM Construction Management".

--------------------------------------------------------------------------------
3. طريقة حفظ البيانات التلقائية (Auto-Save):
--------------------------------------------------------------------------------
• البرنامج يعمل بنظام الحفظ التلقائي اللحظي (Instant Local Persistence).
• كل ملاحظة تضيفها، كل دبوس توقعه على المخطط، كل صورة تحدد عليها علامات، وكل تعديل في التواريخ أو الحالات يُحفظ تلقائياً في ذاكرة الجهاز المحلية فوراً بدون الحاجة للضغط على حفظ.
• يمكنك إغلاق البرنامج وإعادة فتحه في أي وقت لتجد كل أعمالك محفوظة بدقة 100%.
• لأخذ نسخة احتياطية من كافة البيانات ونقلها لكمبيوتر آخر:
  من داخل البرنامج اضغط زر "تصدير نسخة كاملة (.gemdata)" أو من قسم الإعدادات.

--------------------------------------------------------------------------------
4. وجود السورس كود الأصلي (Source Code):
--------------------------------------------------------------------------------
• السورس كود الكامل متوفر ومفتوح بداخل مجلد (src) مع ملفات (package.json و tsconfig.json و vite.config.ts) لمن يرغب في التطوير أو المراجعة البرمجية.

--------------------------------------------------------------------------------
تحياتنا،
فريق هندسة وتطوير نظم المتحف المصري الكبير GEM
"""
    with open(os.path.join(app_root, "دليل_التشغيل_والحفظ_المحلي.txt"), "w", encoding="utf-8") as f:
        f.write(guide_content)

    print("Compressing into ZIP package...")
    downloads_dir = "public/assets/downloads"
    os.makedirs(downloads_dir, exist_ok=True)
    zip_path = os.path.join(downloads_dir, "GEM_Construction_Management_Desktop.zip")
    
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zipf:
        for root, dirs, files in os.walk(app_root):
            for file in files:
                full_path = os.path.join(root, file)
                rel_path = os.path.relpath(full_path, staging_dir)
                zipf.write(full_path, rel_path)

    size_mb = os.path.getsize(zip_path) / (1024 * 1024)
    print(f"SUCCESS: Desktop ZIP generated at {zip_path} ({size_mb:.2f} MB)")

if __name__ == "__main__":
    create_desktop_package()
