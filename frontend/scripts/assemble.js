// Assemble the deploy folder after the React build:
// - the landing page becomes the site root (build/index.html)
// - the React app moves under build/app/ (its assets are built with homepage "/app")
const fs = require('fs');
const path = require('path');

const buildDir = path.join(__dirname, '..', 'build');
const appDir = path.join(buildDir, 'app');
const landingFile = path.join(__dirname, '..', 'landing', 'index.html');

if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
  console.error('assemble: build/index.html not found, run react-scripts build first');
  process.exit(1);
}

fs.mkdirSync(appDir, { recursive: true });
for (const entry of fs.readdirSync(buildDir)) {
  if (entry === 'app') continue;
  fs.renameSync(path.join(buildDir, entry), path.join(appDir, entry));
}

fs.copyFileSync(landingFile, path.join(buildDir, 'index.html'));
console.log('assemble: landing page at site root, app under /app');
