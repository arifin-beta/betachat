"use strict";

// v192: editing a message with long / multi-line text.
// The edit field used to be a single-line <input>: long messages became one scrolling
// line and every newline was lost on save. It is now an auto-growing <textarea> with
// Save/Cancel buttons; Enter commits, Shift+Enter inserts a newline at the cursor.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js", "app.js"), "utf8");
const style = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");

// --- the edit field is a textarea that keeps long text readable ---
assert.match(app, /bubble\.innerHTML = `<textarea class="msg-edit-input" rows="1" spellcheck="true">\$\{escapeHtml\(value\)\}<\/textarea>`/, "edit field is a textarea seeded with the message text");
assert.match(app, /const autoGrow = \(\) => \{\s*\n\s*input\.style\.height = "auto";\s*\n\s*input\.style\.height = Math\.min\(input\.scrollHeight, 220\) \+ "px";\s*\n\s*\};/, "auto-grow keeps the field in step with long content, capped at 220px");
assert.match(app, /input\.addEventListener\("input", \(\) => \{ if \(activeEdit && activeEdit\.msgId === msgId\) activeEdit\.value = input\.value; autoGrow\(\); \}\);/, "typing keeps activeEdit.value in sync and re-grows");
assert.match(app, /addEventListener\("click", \(\) => cancelEdit\(\)\);\s*\n\s*autoGrow\(\);/, "the field is sized on first paint, before any typing");

// --- keyboard behaviour ---
assert.match(app, /if \(e\.key === "Enter" && !e\.shiftKey\) \{ e\.preventDefault\(\); commitEdit\(msgId\); \}/, "Enter commits the edit");
assert.match(app, /if \(e\.key === "Enter" && e\.shiftKey\) \{[\s\S]*?input\.value = input\.value\.slice\(0, s\) \+ "\\n" \+ input\.value\.slice\(en\);[\s\S]*?input\.setSelectionRange\(s \+ 1, s \+ 1\);/, "Shift+Enter inserts a newline at the cursor");
assert.match(app, /if \(e\.key === "Escape"\) \{ e\.preventDefault\(\); cancelEdit\(\); \}/, "Escape still cancels");

// --- Save / Cancel buttons that do not blur-cancel the edit ---
assert.match(app, /<button type="button" class="msg-edit-save" data-edit-save>Save<\/button>/, "Save button present");
assert.match(app, /<button type="button" class="msg-edit-cancel" data-edit-cancel>Cancel<\/button>/, "Cancel button present");
assert.match(app, /bubble\.querySelector\("\[data-edit-save\]"\)\.addEventListener\("mousedown", \(e\) => e\.preventDefault\(\)\);/, "Save keeps focus (mousedown must not cancel via blur)");
assert.match(app, /bubble\.querySelector\("\[data-edit-cancel\]"\)\.addEventListener\("mousedown", \(e\) => e\.preventDefault\(\)\);/, "Cancel keeps focus");
assert.match(app, /bubble\.querySelector\("\[data-edit-save\]"\)\.addEventListener\("click", \(\) => commitEdit\(msgId\)\);/, "Save commits");
assert.match(app, /bubble\.querySelector\("\[data-edit-cancel\]"\)\.addEventListener\("click", \(\) => cancelEdit\(\)\);/, "Cancel cancels");

// --- the re-render path still finds the edit field by class ---
assert.match(app, /if \(editRow && !editRow\.querySelector\("\.msg-edit-input"\)\) applyEditInput\(activeEdit\.msgId\);/, "renderMessages re-applies the edit input after a repaint");

// --- CSS: textarea grows, never resizes by hand, scrolls past the cap ---
assert.match(style, /textarea\.msg-edit-input \{[^}]*resize: none;[^}]*overflow-y: auto;[^}]*max-height: 220px;/, "textarea CSS: no manual resize, scrolls past the cap");
assert.match(style, /\.msg-edit-actions \{[^}]*justify-content: flex-end;/, "action row exists");
assert.match(style, /\.msg-edit-actions \.msg-edit-save \{[^}]*background: var\(--green\);/, "Save is the primary action");

// --- VM: the Shift+Enter insertion logic puts the newline at the cursor ---
const ctx = {};
vm.createContext(ctx);
vm.runInContext(`
  const input = { value: "hello world", selectionStart: 5, selectionEnd: 5, setSelectionRange: (a, b) => { input.selStart = a; input.selEnd = b; } };
  const autoGrow = () => {};
  const activeEdit = { msgId: "m1", value: "hello world" };
  const msgId = "m1";
  const s = input.selectionStart, en = input.selectionEnd;
  input.value = input.value.slice(0, s) + "\\n" + input.value.slice(en);
  input.setSelectionRange(s + 1, s + 1);
  if (activeEdit && activeEdit.msgId === msgId) activeEdit.value = input.value;
  this.__result = { value: input.value, sel: [input.selStart, input.selEnd], editValue: activeEdit.value };
`, ctx);
assert.equal(ctx.__result.value, "hello\n world", "newline lands at the cursor");
assert.deepEqual(Array.from(ctx.__result.sel), [6, 6], "cursor lands after the inserted newline");
assert.equal(ctx.__result.editValue, "hello\n world", "activeEdit.value tracks the textarea");

console.log("PASS: v192 long-text message editing (textarea + grow + Save/Cancel + cursor newline)");
