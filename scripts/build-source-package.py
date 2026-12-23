#!/usr/bin/env python3
"""
Builds a clean, complete Source Code ZIP archive for GEM Construction Management
at public/assets/downloads/GEM_Construction_Management_SourceCode.zip.

Includes all project source files (src, server.ts, package.json, configs, scripts, public assets)
while strictly excluding build/runtime/secret/binary artifacts (node_modules, dist, .env, .git, *.zip).
"""

import os
import zipfile

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUTPUT_DIR = os.path.join(ROOT_DIR, 'public', 'assets', 'downloads')
OUTPUT_ZIP = os.path.join(OUTPUT_DIR, 'GEM_Construction_Management_SourceCode.zip')
ARCHIVE_PREFIX = 'GEM_Construction_Management_Source'

ROOT_FILES = [
    'package.json',
    'bun.lock',
    'tsconfig.json',
    'vite.config.ts',
    'index.html',
    'metadata.json',
    '.env.example',
    '.gitignore',
    'server.ts',
    'firebase-applet-config.json',
    'firebase-blueprint.json',
    'firestore.rules',
    'eslint.config.js',
    'README.md',
    'CHANGELOG.md',
    'security_spec.md',
]

INCLUDE_DIRS = [
    'src',
    'scripts',
    'public',
    'tests',
]

EXCLUDED_DIR_NAMES = {
    'node_modules',
    'dist',
    '.git',
    '.backups',
    '.desktop_staging',
    '.aistudio',
    '__pycache__',
    'downloads',
}

EXCLUDED_FILE_NAMES = {
    '.env',
    '.env.local',
    '.env.production',
    '.DS_Store',
}

HOW_TO_RUN_TEXT = """GEM Construction Management System — Full Source Code
=====================================================

Included in this archive:
- package.json & bun.lock
- server.ts (Express + Vite dev middleware + Gemini/WhatsApp/Download APIs)
- src/ (Full React + TypeScript + Tailwind CSS application)
- public/ (Static assets, icons, logos, and attachments)
- scripts/ (Desktop and source packager scripts)
- tsconfig.json, vite.config.ts, index.html, metadata.json, .env.example

Quick Start Locally:
1. Make sure Node.js >= 18 is installed.
2. Open a terminal inside this folder and run:
   npm install
3. Copy .env.example to .env and set GEMINI_API_KEY if you want live AI features:
   cp .env.example .env
4. Start the development server (runs on http://localhost:3000):
   npm run dev
5. Or build for production and start:
   npm run build
   npm start
"""


def should_skip_file(filename: str) -> bool:
    if filename in EXCLUDED_FILE_NAMES:
        return True
    if filename.endswith('.zip') or filename.endswith('.pyc'):
        return True
    return False


def build_source_zip() -> None:
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    if os.path.exists(OUTPUT_ZIP):
        os.remove(OUTPUT_ZIP)

    file_count = 0
    with zipfile.ZipFile(OUTPUT_ZIP, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        # 1. Write run instructions at root of archive
        zf.writestr(f'{ARCHIVE_PREFIX}/HOW_TO_RUN_SOURCE.txt', HOW_TO_RUN_TEXT.encode('utf-8'))
        file_count += 1

        # 2. Add root project config & server files
        for fname in ROOT_FILES:
            fpath = os.path.join(ROOT_DIR, fname)
            if os.path.isfile(fpath) and not should_skip_file(fname):
                zf.write(fpath, f'{ARCHIVE_PREFIX}/{fname}')
                file_count += 1

        # 3. Walk source directories cleanly
        for rel_dir in INCLUDE_DIRS:
            abs_dir = os.path.join(ROOT_DIR, rel_dir)
            if not os.path.isdir(abs_dir):
                continue
            for dirpath, dirnames, filenames in os.walk(abs_dir):
                # Prune excluded directories in-place
                dirnames[:] = sorted(d for d in dirnames if d not in EXCLUDED_DIR_NAMES)
                for fname in sorted(filenames):
                    if should_skip_file(fname):
                        continue
                    full_path = os.path.join(dirpath, fname)
                    rel_path = os.path.relpath(full_path, ROOT_DIR).replace(os.sep, '/')
                    zf.write(full_path, f'{ARCHIVE_PREFIX}/{rel_path}')
                    file_count += 1

    size_mb = os.path.getsize(OUTPUT_ZIP) / (1024 * 1024)
    print(f'Created {OUTPUT_ZIP} ({file_count} files, {size_mb:.2f} MB)')


if __name__ == '__main__':
    build_source_zip()
