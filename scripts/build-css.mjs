import { compile } from "@tailwindcss/node";
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const from = join(root, "client/src/theme.css");
const css = readFileSync(from, "utf8");
const compiler = await compile(css, {
  base: root,
  from,
  onDependency: () => {},
  shouldRewriteUrls: false,
});

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    const st = statSync(file);
    if (st.isDirectory()) walk(file, out);
    else if (/\.(tsx|ts|html)$/.test(name)) out.push(file);
  }
  return out;
}

const candidates = new Set();
const stringLiteral = /(["'`])([\s\S]*?)\1/g;
for (const file of walk(join(root, "client"))) {
  const text = readFileSync(file, "utf8");
  for (const match of text.matchAll(stringLiteral)) {
    for (const token of match[2].split(/\s+/)) {
      const cleaned = token.replace(/^[<>{}(),;'"]+|[<>{}(),;'"]+$/g, "");
      if (cleaned && cleaned.length < 240) candidates.add(cleaned);
    }
  }
}

const output = compiler.build([...candidates]);
mkdirSync(join(root, "client/dist"), { recursive: true });
writeFileSync(join(root, "client/dist/app.css"), output);
console.log(`CSS built: ${output.length} bytes, ${candidates.size} candidates`);
