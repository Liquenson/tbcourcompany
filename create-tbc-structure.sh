
#!/usr/bin/env bash

set -euo pipefail

PROJECT="tbcourcompany"

echo "======================================"
echo "  TBC OUR COMPANY - PROJECT SETUP"
echo "======================================"

# Crear directorios
mkdir -p "$PROJECT"/public/images
mkdir -p "$PROJECT"/public/videos
mkdir -p "$PROJECT"/src/components
mkdir -p "$PROJECT"/src/layouts
mkdir -p "$PROJECT"/src/pages
mkdir -p "$PROJECT"/src/styles

# Crear favicon SVG
cat > "$PROJECT/public/favicon.svg" <<'EOF'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="20" fill="#06142e"/>
  <text x="50" y="62"
        text-anchor="middle"
        font-family="Arial, sans-serif"
        font-size="35"
        font-weight="bold"
        fill="#ffffff">TBC</text>
</svg>
EOF

# Crear package.json
cat > "$PROJECT/package.json" <<'EOF'
{
  "name": "tbcourcompany",
  "type": "module",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "astro dev",
    "build": "astro build",
    "preview": "astro preview",
    "check": "astro check"
  },
  "dependencies": {
    "@astrojs/check": "latest",
    "astro": "latest",
    "typescript": "latest"
  },
  "devDependencies": {}
}
EOF

# Crear astro.config.mjs
cat > "$PROJECT/astro.config.mjs" <<'EOF'
import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static'
});
EOF

# Crear tsconfig.json
cat > "$PROJECT/tsconfig.json" <<'EOF'
{
  "extends": "astro/tsconfigs/strict",
  "include": [".astro/types.d.ts", "**/*"],
  "exclude": ["dist"]
}
EOF

echo ""
echo "Infrastructure created successfully!"
echo ""

# Mostrar estructura
tree "$PROJECT" 2>/dev/null || find "$PROJECT" -print

echo ""
echo "Next step: cd $PROJECT && npm install"
