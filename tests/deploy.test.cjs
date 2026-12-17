const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'coolzone-deployment-'));
const source = path.join(root, 'source');
const server = path.join(root, 'server');
const destination = path.join(root, 'public_html');
const bin = path.join(root, 'bin');
const shell = process.env.DEPLOY_TEST_SHELL || '/bin/sh';
const gitBinary = process.env.DEPLOY_TEST_GIT || 'git';
const slash = value => value.replaceAll('\\', '/');
const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
const servicePages = [
  'vrf-systems/index.html', 'chillers-hyderabad/index.html', 'cassette-ac-hyderabad/index.html',
  'hvac-contractors-hyderabad/index.html', 'ac-amc-hyderabad/index.html', 'cleanrooms-hyderabad/index.html',
];
const legacyPages = [
  'chilled-water-systems/index.html', 'contact-us/index.html', 'customer-support/index.html',
  'ventilation-systems/index.html', 'hvac-design/index.html', 'company-profile/index.html', 'czas-profile/index.html',
  'clean-rooms/index.html', 'whom-we-serve/index.html', 'quality-policy/index.html',
  'bluestar-process-chillers.html',
];
let checks = 0;

function writePages(version) {
  for (const page of [...servicePages, ...legacyPages]) {
    const file = path.join(source, legacyPages.includes(page) ? 'legacy' : '', page);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${page} ${version}`);
  }
}
function assertPages(version) {
  for (const page of [...servicePages, ...legacyPages]) {
    assert.equal(fs.readFileSync(path.join(destination, page), 'utf8'), `${page} ${version}`);
  }
}

function git(cwd, ...args) {
  const result = spawnSync(gitBinary, args, { cwd, env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || String(result.error));
  return result.stdout.trim();
}
function commit(cwd, message) {
  git(cwd, 'add', '.');
  git(cwd, '-c', 'user.name=Deployment Test', '-c', 'user.email=test@example.invalid',
    'commit', '-qm', message);
  return git(cwd, 'rev-parse', 'HEAD');
}
function deploy(expectedStatus, mode = '--pull') {
  const result = spawnSync(shell, ['scripts/deploy.sh', mode], {
    cwd: server,
    env: {
      ...env,
      DEPLOYPATH: slash(destination),
      PATH: `${slash(bin)}${path.delimiter}${process.env.PATH}`,
    },
    encoding: 'utf8',
  });
  if (expectedStatus === 0) assert.equal(result.status, 0, result.stderr || String(result.error));
  else assert.notEqual(result.status, 0, 'Deployment unexpectedly succeeded');
  return result;
}
function check(name, callback) {
  callback();
  checks++;
  console.log(`PASS ${name}`);
}

try {
  for (const directory of [source, destination, bin]) fs.mkdirSync(directory);
  // The bundled Windows Git shell lacks flock and chmod. These tests exercise
  // deployment logic; Linux locking and Unix permissions need server validation.
  if (process.platform === 'win32') {
    for (const command of ['flock', 'chmod']) {
      fs.writeFileSync(path.join(bin, command), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    }
  }
  fs.mkdirSync(path.join(source, 'scripts'));
  fs.mkdirSync(path.join(source, 'assets'));
  fs.copyFileSync(path.join(__dirname, '../scripts/deploy.sh'), path.join(source, 'scripts/deploy.sh'));
  fs.writeFileSync(path.join(source, 'index.html'), 'version one');
  fs.writeFileSync(path.join(source, 'gallery.html'), 'gallery one');
  fs.writeFileSync(path.join(source, 'brochure.html'), 'brochure one');
  fs.writeFileSync(path.join(source, 'robots.txt'), 'robots one');
  fs.writeFileSync(path.join(source, 'sitemap.xml'), 'sitemap one');
  writePages('one');
  fs.writeFileSync(path.join(source, 'vrf-systems', 'unlisted.txt'), 'private');
  fs.writeFileSync(path.join(source, 'legacy', 'contact-us', 'unlisted.txt'), 'private');
  fs.writeFileSync(path.join(source, 'assets', 'style.css'), 'version one');
  fs.writeFileSync(path.join(source, '.gitattributes'), '*.sh text eol=lf\n');
  git(source, 'init', '-q', '-b', 'main');
  const first = commit(source, 'First version');
  git(root, 'clone', '-q', source, server);
  const marker = path.join(server, '.git', 'coolzone-last-deployed');
  fs.writeFileSync(path.join(destination, '.htaccess'), 'hosting settings');
  fs.mkdirSync(path.join(destination, 'vrf-systems'));
  fs.writeFileSync(path.join(destination, 'vrf-systems', 'index.html'), 'old redirect');
  fs.mkdirSync(path.join(destination, 'contact-us'));
  fs.writeFileSync(path.join(destination, 'contact-us', 'hosting.txt'), 'keep');

  check('initial publication and preservation of hosting files', () => {
    deploy(0);
    assert.equal(fs.readFileSync(path.join(destination, 'index.html'), 'utf8'), 'version one');
    assert.equal(fs.readFileSync(path.join(destination, 'gallery.html'), 'utf8'), 'gallery one');
    assert.equal(fs.readFileSync(path.join(destination, 'brochure.html'), 'utf8'), 'brochure one');
    assert.equal(fs.readFileSync(path.join(destination, 'robots.txt'), 'utf8'), 'robots one');
    assert.equal(fs.readFileSync(path.join(destination, 'sitemap.xml'), 'utf8'), 'sitemap one');
    assertPages('one');
    assert.equal(fs.existsSync(path.join(destination, 'vrf-systems', 'unlisted.txt')), false);
    assert.equal(fs.existsSync(path.join(destination, 'legacy')), false);
    assert.equal(fs.existsSync(path.join(destination, 'contact-us', 'unlisted.txt')), false);
    assert.equal(fs.readFileSync(path.join(destination, 'contact-us', 'hosting.txt'), 'utf8'), 'keep');
    assert.equal(fs.readFileSync(path.join(destination, '.htaccess'), 'utf8'), 'hosting settings');
    assert.equal(fs.readFileSync(marker, 'utf8').trim(), first);
  });
  check('unchanged commit does not copy again', () => {
    const before = fs.statSync(path.join(destination, 'index.html')).mtimeMs;
    assert.equal(deploy(0).stdout, '');
    assert.equal(fs.statSync(path.join(destination, 'index.html')).mtimeMs, before);
  });
  fs.writeFileSync(path.join(source, 'index.html'), 'version two');
  fs.writeFileSync(path.join(source, 'gallery.html'), 'gallery two');
  fs.writeFileSync(path.join(source, 'brochure.html'), 'brochure two');
  fs.writeFileSync(path.join(source, 'robots.txt'), 'robots two');
  fs.writeFileSync(path.join(source, 'sitemap.xml'), 'sitemap two');
  writePages('two');
  const second = commit(source, 'Second version');
  check('a failed service page leaves the previous navigation and sitemap in place', () => {
    const blocked = path.join(destination, 'chillers-hyderabad', 'index.html');
    fs.unlinkSync(blocked);
    fs.mkdirSync(blocked);
    deploy(1);
    assert.equal(fs.readFileSync(marker, 'utf8').trim(), first);
    for (const file of ['index.html', 'brochure.html', 'gallery.html', 'sitemap.xml']) {
      assert.match(fs.readFileSync(path.join(destination, file), 'utf8'), /one$/);
    }
    fs.rmdirSync(blocked);
  });
  check('new commit is fetched and published', () => {
    deploy(0);
    assert.equal(fs.readFileSync(path.join(destination, 'index.html'), 'utf8'), 'version two');
    assert.equal(fs.readFileSync(path.join(destination, 'gallery.html'), 'utf8'), 'gallery two');
    assert.equal(fs.readFileSync(path.join(destination, 'brochure.html'), 'utf8'), 'brochure two');
    assert.equal(fs.readFileSync(path.join(destination, 'robots.txt'), 'utf8'), 'robots two');
    assert.equal(fs.readFileSync(path.join(destination, 'sitemap.xml'), 'utf8'), 'sitemap two');
    assertPages('two');
    assert.equal(fs.readFileSync(marker, 'utf8').trim(), second);
  });
  check('missing gallery is published even when a previous script already recorded the commit', () => {
    fs.unlinkSync(path.join(destination, 'gallery.html'));
    deploy(0);
    assert.equal(fs.readFileSync(path.join(destination, 'gallery.html'), 'utf8'), 'gallery two');
  });
  check('new brochure reader is published after upgrading the deployment script', () => {
    fs.unlinkSync(path.join(destination, 'brochure.html'));
    deploy(0);
    assert.equal(fs.readFileSync(path.join(destination, 'brochure.html'), 'utf8'), 'brochure two');
  });
  for (const [file, expected] of [['robots.txt', 'robots two'], ['sitemap.xml', 'sitemap two']]) {
    check(`missing ${file} is published even when the commit marker is current`, () => {
      fs.unlinkSync(path.join(destination, file));
      deploy(0);
      assert.equal(fs.readFileSync(path.join(destination, file), 'utf8'), expected);
    });
  }
  check('missing legacy route is restored without a new commit', () => {
    fs.unlinkSync(path.join(destination, 'clean-rooms', 'index.html'));
    deploy(0);
    assertPages('two');
  });
  check('missing service page is restored without a new commit', () => {
    fs.unlinkSync(path.join(destination, 'vrf-systems', 'index.html'));
    deploy(0);
    assertPages('two');
  });
  check('a linked legacy directory cannot redirect publication outside public_html', () => {
    const directory = path.join(destination, 'clean-rooms');
    const outside = path.join(root, 'outside');
    fs.renameSync(directory, outside);
    fs.symlinkSync(outside, directory, process.platform === 'win32' ? 'junction' : 'dir');
    fs.writeFileSync(path.join(outside, 'index.html'), 'keep');
    assert.match(deploy(1, 'local').stderr, /Unsafe deployment directory/);
    assert.equal(fs.readFileSync(path.join(outside, 'index.html'), 'utf8'), 'keep');
    fs.unlinkSync(directory);
    fs.renameSync(outside, directory);
  });
  check('uncommitted server edits stop deployment', () => {
    fs.writeFileSync(path.join(server, 'index.html'), 'local edit');
    assert.match(deploy(1).stderr, /uncommitted changes/);
    assert.equal(fs.readFileSync(path.join(server, 'index.html'), 'utf8'), 'local edit');
    assert.equal(fs.readFileSync(path.join(destination, 'index.html'), 'utf8'), 'version two');
    git(server, 'restore', 'index.html');
  });
  fs.writeFileSync(path.join(source, 'index.html'), 'version three');
  const third = commit(source, 'Third version');
  check('failed copy is retried without another commit', () => {
    fs.renameSync(path.join(destination, 'assets'), path.join(destination, 'assets.saved'));
    fs.writeFileSync(path.join(destination, 'assets'), 'cannot overwrite a file with a directory');
    deploy(1);
    assert.equal(fs.readFileSync(marker, 'utf8').trim(), second);
    assert.equal(fs.readFileSync(path.join(destination, 'index.html'), 'utf8'), 'version two');
    fs.unlinkSync(path.join(destination, 'assets'));
    fs.renameSync(path.join(destination, 'assets.saved'), path.join(destination, 'assets'));
    deploy(0);
    assert.equal(fs.readFileSync(marker, 'utf8').trim(), third);
  });
  check('unexpected checked-out branch stops deployment', () => {
    git(server, 'switch', '-qc', 'other');
    assert.match(deploy(1).stderr, /main branch/);
    git(server, 'switch', '-q', 'main');
  });
  check('manual cPanel deployment can republish the same commit', () => {
    fs.writeFileSync(path.join(destination, 'index.html'), 'hosting edit');
    deploy(0, 'local');
    assert.equal(fs.readFileSync(path.join(destination, 'index.html'), 'utf8'), 'version three');
  });
  check('server-only commits are preserved and not published', () => {
    fs.writeFileSync(path.join(server, 'index.html'), 'server-only commit');
    const local = commit(server, 'Server-only change');
    assert.match(deploy(1).stderr, /differs from GitHub/);
    assert.equal(git(server, 'rev-parse', 'HEAD'), local);
    assert.equal(fs.readFileSync(path.join(destination, 'index.html'), 'utf8'), 'version three');
  });
  console.log(`${checks} checks passed. Live hosting, Linux locking and permissions remain unverified.`);
} finally {
  // Remove only the uniquely created test fixture under the OS temp directory.
  assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync(os.tmpdir()));
  assert.ok(path.basename(root).startsWith('coolzone-deployment-'));
  fs.rmSync(root, { recursive: true, force: true });
}
