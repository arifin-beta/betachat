"use strict";

// Static guards for the v134 mobile layout audit fixes (see agent_workspace/bc-mobile-audit/audit.cjs
// for the Playwright measurements across 320/360/390/414px viewports and dark/light/Love skins).

const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert");

const repo = path.resolve(__dirname, "..");
const style = fs.readFileSync(path.join(repo, "css", "style.css"), "utf8");
const theme = fs.readFileSync(path.join(repo, "css", "theme.css"), "utf8");

// 1. The message thread clips accidental sideways overflow instead of widening the page.
assert.match(style, /\.messages\s*\{[^}]*overflow-y:\s*auto;[^}]*overflow-x:\s*hidden;/, "message thread clips horizontal overflow");

// 2. Own bubbles are flush with the right edge, so a full finger-follow drag would push them
//    off-screen and open sideways scrolling. They get an 8px in-place nudge instead.
const generalDrag = style.indexOf(".msg-row.swipe-dragging .msg-bubble { transition: none; transform: translateX(var(--swipe-x)); }");
const mineDrag = style.indexOf(".msg-row.mine.swipe-reply-ready .msg-bubble { transform: translateX(min(var(--swipe-x), 8px)); }");
assert.ok(generalDrag !== -1 && mineDrag !== -1 && mineDrag > generalDrag, "own-message swipe drag is clamped after the general drag rule");

// 3. Reduced motion removes even that nudge.
assert.match(
  style,
  /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.msg-row\.mine\.swipe-dragging \.msg-bubble \{ transform: none; transition: none; \}/,
  "reduced motion removes own-message drag movement"
);

// 4. Timestamp sits inside the bubble with a tight, non-transform gap on every bubble width.
//    The old translateY(4px) + negative bottom margin poked 2px below narrow bubbles.
assert.doesNotMatch(theme.slice(0, 2000), /\.msg-bubble \.msg-time-row \{[^}]*translateY\(/, "bubble timestamp no longer uses a transform that overflows short bubbles");
const bubbleRule = (theme.match(/html\[data-theme\] \.msg-bubble \{[^}]*\}/) || [""])[0];
assert.match(bubbleRule, /display:\s*flow-root;/, "bubble contains its floated timestamp");
assert.match(bubbleRule, /padding:\s*9px 12px 3px;/, "bubble keeps a 3px bottom pad");
assert.match(
  theme,
  /html\[data-theme\] \.msg-bubble \.msg-time-row \{[\s\S]*?float: right; margin: 8px -2px 0 12px;/,
  "timestamp aligns with the last text line via margin instead of transform"
);

// 5. Image-only bubbles keep their overlaid pill timestamp.
assert.match(
  theme,
  /html\[data-theme\] \.msg-bubble\.has-image:not\(:has\(\.msg-caption\)\) \.msg-time-row \{[^}]*position:\s*absolute;[^}]*bottom:\s*10px;/,
  "image-only timestamp stays overlaid inside the image"
);

// 6. v138/v174: all six conversation filters (Pinned added in v172) share one row at every
//    supported width instead of clipping "Stories" off the edge of a 360px sidebar / 390px phone.
const filtersRule = (theme.match(/html\[data-theme\] \.chat-filters \{[^}]*\}/) || [""])[0];
assert.match(filtersRule, /gap:\s*3px; padding:\s*4px 8px 10px;/, "filter row uses the tighter gap and side padding");
assert.match(theme, /html\[data-theme\] \.chip \{[^}]*flex:\s*1 0 auto;[^}]*padding:\s*7px 4px;/, "chips share the row evenly and fit all six across, even with the unread count badge");
assert.match(theme, /html\[data-theme\] \.chip-count \{[^}]*margin-left: 3px; padding: 1px 4px;/, "unread chip count badge stays compact so the row still fits");
assert.match(
  theme,
  /@media \(min-width: 721px\) and \(max-width: 1024px\) \{[\s\S]*?html\[data-theme\] \.chat-filters \{ gap: 3px; padding-left: 8px; padding-right: 8px; \}[\s\S]*?html\[data-theme\] \.chat-filters \.chip \{ padding-left: 3px; padding-right: 3px; font-size: 11\.5px; \}/,
  "mid-width 318px sidebar tightens the chip row"
);
assert.match(
  theme,
  /@media \(max-width: 349px\) \{[\s\S]*?html\[data-theme\] \.chat-filters \{ gap: 2px; padding-left: 6px; padding-right: 6px; \}[\s\S]*?html\[data-theme\] \.chat-filters \.chip \{ padding: 7px 4px; font-size: 11px; \}/,
  "narrow phones tighten the chip row instead of hiding a filter"
);

console.log("PASS: mobile layout guards — thread overflow clipped, own-bubble swipe clamped, reduced motion respected, timestamp stays inside bubbles, filter row fits every width");
