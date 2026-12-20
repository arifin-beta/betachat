// Builds build/icon.ico (multi-size Windows icon) from build/icon.png.
//   node scripts/make-icon.mjs
// Runs automatically as part of `npm run dist` / `npm run pack`.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pngToIco from "png-to-ico";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const png = path.join(root, "build", "icon.png");
const ico = path.join(root, "build", "icon.ico");

const buf = await pngToIco(png);
if (!buf || buf.length < 100) throw new Error("png-to-ico returned no data");
fs.writeFileSync(ico, buf);
console.log(`build/icon.ico written (${buf.length} bytes from ${path.basename(png)})`);
