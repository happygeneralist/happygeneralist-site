import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = process.cwd()
const errors = []

const read = (path) => readFileSync(join(root, path), 'utf8')

const fail = (message) => {
  errors.push(message)
}

const walk = (dir, files = []) => {
  for (const entry of readdirSync(join(root, dir))) {
    const fullPath = join(root, dir, entry)
    const relPath = relative(root, fullPath)

    if (entry === 'node_modules' || entry === '.git' || entry === 'dist') continue

    if (statSync(fullPath).isDirectory()) {
      walk(relPath, files)
    } else {
      files.push(relPath)
    }
  }

  return files
}

const assertFileContainsExactly = (path, expected) => {
  if (!existsSync(join(root, path))) {
    fail(`${path} is missing`)
    return
  }

  const actual = read(path).trim()
  if (actual !== expected) {
    fail(`${path} should contain exactly "${expected}" but contains "${actual}"`)
  }
}

assertFileContainsExactly('public/CNAME', 'happygeneralist.com')

const astroConfig = read('astro.config.mjs')
if (!astroConfig.includes("const productionSite = 'https://happygeneralist.com'")) {
  fail('astro.config.mjs should set productionSite to https://happygeneralist.com')
}

if (/base\s*:/.test(astroConfig)) {
  fail('astro.config.mjs should not set a base path for the custom domain deployment')
}

const sourceFiles = walk('src').filter((path) => /\.(astro|md|mdx|ts|js|css)$/.test(path))
const publicFiles = walk('public')
const modularLabLayouts = new Set(['magazine', 'canvas', 'interactive'])

for (const path of sourceFiles) {
  const content = read(path)

  if (content.includes('/happygeneralist-site/')) {
    fail(`${path} contains stale /happygeneralist-site/ project-base path`)
  }

  const downloadLinks = [
    ...content.matchAll(/(?:^|[\s"'(=])(?:https:\/\/happygeneralist\.com)?(\/downloads\/[^"'()\s<>?#]+|\/wp-content\/uploads\/[^"'()\s<>?#]+\.(?:pdf|zip|docx?|xlsx?|pptx?|csv))(?=$|[\s"'()<>?#])/gim)
  ].map((match) => match[1])

  for (const href of new Set(downloadLinks)) {
    const publicPath = join(root, 'public', href.slice(1))
    if (!existsSync(publicPath) || !statSync(publicPath).isFile()) {
      fail(`${path} references missing download: ${href}`)
    }
  }
}

// Verify the canonical printable Canvas asset.
const canvasPdf = join(root, 'public/downloads/tools/problem-impact-canvas/problem-impact-canvas-v1.4.pdf')
if (!existsSync(canvasPdf) || !statSync(canvasPdf).isFile()) {
  fail('Canonical Canvas PDF is missing')
} else if (readFileSync(canvasPdf).subarray(0, 5).toString('ascii') !== '%PDF-') {
  fail('Canonical Canvas asset is not a PDF')
}

for (const path of publicFiles) {
  if (/\s/.test(path)) {
    fail(`${path} contains whitespace; public download and asset filenames should use kebab case without spaces`)
  }
}

for (const path of sourceFiles.filter((path) => path.startsWith('content/labs/') && path.endsWith('.md'))) {
  const content = read(path)
  const layout = content.match(/^layout:\s*([^\s]+)\s*$/m)?.[1]

  if (layout && modularLabLayouts.has(layout) && !content.includes('lab-panel')) {
    fail(`${path} uses a modular Lab layout without explicit lab-panel wrappers; use MDX for structured panels or add supported wrappers`)
  }
}

if (errors.length > 0) {
  console.error('Site verification failed:')
  for (const error of errors) {
    console.error(`- ${error}`)
  }
  process.exit(1)
}

console.log('Site verification passed')
