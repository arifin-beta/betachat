"use strict";

// v134 receipts + message info: 1 tick sent, 2 ticks delivered, 3 ticks seen, a clock while
// the write is in flight, and a Message info sheet (⋯ → Info) with delivered/seen times.
// Text-level + VM checks so the guarantees survive future refactors.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "js/app.js"), "utf8");
const style = fs.readFileSync(path.join(root, "css/style.css"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const rules = JSON.parse(fs.readFileSync(path.join(root, "database.rules.json"), "utf8"));

// ---------- Firebase rules for deliveries ----------
const deliveries = rules.rules.deliveries;
assert(deliveries, "database rules define a deliveries node");
assert.equal(deliveries[".read"], "false");
assert.equal(deliveries[".write"], "false");
const codeRule = deliveries.$code;
assert.match(codeRule[".read"], /groups.*members/, "chat members can read delivery receipts of their chat");
const keyRule = codeRule.$key;
assert.match(keyRule[".write"], /root\.child\('uids'\)\.child\(auth\.uid\)\.val\(\) === \$key/, "only the account itself can write its own delivery receipts");
assert.match(keyRule.$msg[".validate"], /newData\.isNumber\(\)/, "delivery receipts are numeric timestamps only");
assert.match(keyRule.$msg[".validate"], /!newData\.exists\(\) \|\|/, "deleting a delivery receipt is allowed by validation");

// ---------- send flow: pending clock, ack removes it ----------
assert.match(app, /pendingOutgoingKeys\.add\(pendingId\)[\s\S]{0,1600}db\.ref\("messages\/" \+ code \+ "\/" \+ key\)\.set\(msg\)/, "pending state is registered before the message write starts");
assert.match(app, /\.then\(\(\) => \{\s*pendingOutgoingKeys\.delete\(pendingId\);/, "write ack clears the sending clock");
assert.match(app, /\.catch\(\(err\) => \{\s*pendingOutgoingKeys\.delete\(pendingId\);/, "write failure clears the sending clock");
assert.match(app, /\.finally\(\(\) => \{\s*pendingOutgoingKeys\.delete\(pendingId\);/, "finally always clears the sending clock");
assert.match(app, /const pendingId = code \+ "\\u0001" \+ key;/, "pending keys are scoped to the chat plus message key");

// ---------- delivery receipts ----------
assert.match(app, /function recordDelivery\(code, msgId\)/, "recordDelivery helper exists");
assert.match(app, /deliveries\/" \+ code \+ "\/" \+ me \+ "\/" \+ msgId\)\.transaction\(\(current\) => \(current === null \? Date\.now\(\) : undefined\)\)/, "delivery receipt uses a transaction that never overwrites an earlier timestamp");
assert.match(app, /function latestIncomingMessageId\([\s\S]{0,220}if \(k === "placeholder"\) return false;/, "newest-message picker ignores the fixed placeholder marker");
assert.match(app, /if \(isNewActivity\) \{[\s\S]{0,300}scheduleDeliveryBackfill\(code, 150\);/, "new activity backfills recent deliveries (v177)");
assert.match(app, /else \{\s*\/\/ First snapshot[\s\S]{0,300}queueFirstSnapshotDelivery\(code\);/, "delivery for the first group snapshot is queued instead of flooding login");
assert.match(app, /function queueFirstSnapshotDelivery\(code\) \{\s*if \(!code \|\| firstSnapshotDeliverySeen\.has\(code\)\) return;[\s\S]{0,160}scheduleDeliveryBackfill\(code, 700\);/, "first-snapshot queue dedupes chats and waits for the chat list to paint");
assert.match(app, /const DELIVERY_BACKFILL_LIMIT = 2;/, "delivery backfill lookups are limited to two at a time");
assert.match(app, /function scheduleDeliveryBackfill\(code, delayMs\) \{[\s\S]{0,500}if \(!g \|\| g\.isBotChat\) return;[\s\S]{0,220}if \(lastRead && lastRead >= Number\(g\.lastActivity \|\| 0\)\) return;/, "backfill queue skips Bot chats and chats already read");
assert.match(app, /function pumpDeliveryBackfill\(\) \{[\s\S]{0,800}orderByKey\(\)\.limitToLast\(40\)\.once\("value"\)[\s\S]{0,200}db\.ref\("deliveries\/" \+ code \+ "\/" \+ me\)\.once\("value"\)/, "backfill reads the last 40 messages plus existing deliveries");
assert.match(app, /function pumpDeliveryBackfill\(\) \{[\s\S]{0,1600}db\.ref\("deliveries\/" \+ code \+ "\/" \+ me\)\.update\(patch\)/, "backfill writes missing deliveries in one update");
assert.doesNotMatch(app, /orderByKey\(\)\.limitToLast\(1\)/, "global delivery lookup no longer asks for only the last key (which is 'placeholder')");
assert.match(app, /presenceConnectedNow = connectedNow;/, "presence tracks the live connection flag for visibility changes");
assert.match(app, /const hidden = document\.visibilityState === "hidden";/, "presence checks tab visibility");
assert.match(app, /presenceTabMark\(false\)/, "presence coordinates visible tabs before going offline");
assert.doesNotMatch(app, /lastMessageId\s*:/, "no shipped code writes a groups field that database.rules.json does not allow");
assert.match(app, /const storyRef = db\.ref\("messages\/" \+ dmCode\)\.push\(\);\s*storyRef\.set\(\{ sender: myKey\(\), ts: Date\.now\(\), text: reply \}\);\s*db\.ref\("groups\/" \+ dmCode\)\.update\(\{lastActivity:Date\.now\(\),lastSender:username,lastMessage:reply\.slice\(0,100\)\}\);/, "story replies still update the chat-list preview");
assert.match(app, /const fwdRef=db\.ref\("messages\/"\+target\.code\)\.push\(\);\s*fwdRef\.set\(copy\)\.then\(\(\)\s*=>/, "forward writes through the pushed key with explicit set()");
assert.match(app, /function markReadAfterDeliveries\(code, pending\)/, "seen is written through the delivery-settling helper");
assert.match(app, /function markReadAfterDeliveries\(code, pending\) \{[\s\S]{0,420}Promise\.all\(pending \|\| \[\]\)\.then\(finish\);\s*setTimeout\(finish, 1500\);/, "seen waits for deliveries with a 1.5s safety timeout");
assert.match(app, /const pendingDeliveries = \[\];[\s\S]{0,420}renderMessages\(msgs, arrivingMessageIds\);\s*markReadAfterDeliveries\(code, pendingDeliveries\);/, "open-chat seen receipt waits until delivery receipts have settled");
assert.match(app, /const pendingOlderDeliveries = \[\];[\s\S]{0,800}markReadAfterDeliveries\(code, pendingOlderDeliveries\);/, "load-older seen receipt also waits for deliveries");
assert.match(app, /const dref = db\.ref\("deliveries\/" \+ code\);/, "open chat subscribes to other members' delivery receipts");
assert.match(app, /if \(deliveriesListenerOff\) \{ deliveriesListenerOff\(\); deliveriesListenerOff = null; \}/, "delivery listener is detached when leaving a chat");
assert.match(app, /otherDeliveries = \{\};/, "delivery cache is reset when leaving a chat");

// ---------- seen receipts: background tabs do not mark read ----------
assert.match(app, /function markRead\(code\) \{[\s\S]{0,400}document\.visibilityState === "hidden"\) return;/, "a hidden tab never writes a seen receipt");
assert.match(app, /addEventListener\("visibilitychange", \(\) => \{\s*if \(document\.visibilityState === "visible" && activeChatCode\) markRead\(activeChatCode\);/, "returning to the tab marks the open chat seen");

// ---------- delivery trigger regression (placeholder sorts after push keys) ----------
const latestStart = app.indexOf("function latestIncomingMessageId(");
const latestEnd = app.indexOf("function recordDelivery(", latestStart);
assert(latestStart >= 0 && latestEnd > latestStart, "latestIncomingMessageId helper exists");
const latestCtx = {
  messageSenderKey: (m) => (m && m.sender) || "",
};
vm.createContext(latestCtx);
vm.runInContext(app.slice(latestStart, latestEnd), latestCtx);
assert.equal(
  latestCtx.latestIncomingMessageId({ "-NpushNew": { sender: "u2", ts: 10 }, "placeholder": true }, "u1"),
  "-NpushNew",
  "newest incoming push id wins even though 'placeholder' sorts last in key order"
);
assert.equal(
  latestCtx.latestIncomingMessageId({ "-NpushOld": { sender: "u2" }, "-NpushMine": { sender: "u1" }, "placeholder": true }, "u1"),
  "-NpushOld",
  "own newest message is skipped in favour of the incoming message"
);
assert.equal(
  latestCtx.latestIncomingMessageId({ "-NpushGone": { sender: "u2", deleted: true }, "placeholder": true }, "u1"),
  "",
  "deleted/system messages do not produce delivery receipts"
);

// ---------- delivery backfill queue (VM, v177) ----------
const queueStart = app.indexOf("const firstSnapshotDeliverySeen = new Set();");
const queueEnd = app.indexOf("function refreshComposerBlockedState(", queueStart);
assert(queueStart >= 0 && queueEnd > queueStart, "delivery backfill queue exists");
const lookedUp = [];
const updated = [];
const queueCtx = {
  currentGroupsCache: {
    botChat: { code: "botChat", isBotChat: true, lastActivity: 500 },
    readChat: { code: "readChat", lastActivity: 400 },
    unreadChat: { code: "unreadChat", lastActivity: 900 },
  },
  myReadsCache: { readChat: 500, unreadChat: 500 },
  myKey: () => "u1",
  messageSenderKey: (m) => (m && m.sender) || "",
  deliveredLogged: new Set(),
  setTimeout: (fn) => { fn(); return 1; },
  clearTimeout: () => {},
  db: {
    ref: (p) => {
      if (p.startsWith("deliveries/")) {
        return {
          once: () => { lookedUp.push(p); return Promise.resolve({ val: () => ({ "-Nold": 123 }) }); },
          update: (patch) => { updated.push([p, patch]); return Promise.resolve(); },
        };
      }
      return {
        orderByKey: () => ({
          limitToLast: (n) => ({
            once: () => {
              lookedUp.push(p + "?limit=" + n);
              return Promise.resolve({ val: () => ({
                "-Nold": { sender: "u2", ts: 100 },
                "-Nread": { sender: "u2", ts: 400 },
                "-Nnew": { sender: "u2", ts: 900 },
                "-Nmine": { sender: "u1", ts: 901 },
                "-Ndel": { sender: "u2", deleted: true },
                "placeholder": true,
              }) });
            },
          }),
        }),
      };
    },
  },
};
vm.createContext(queueCtx);
vm.runInContext(app.slice(queueStart, queueEnd), queueCtx);
queueCtx.queueFirstSnapshotDelivery("botChat");
queueCtx.queueFirstSnapshotDelivery("readChat");
queueCtx.queueFirstSnapshotDelivery("unreadChat");
queueCtx.queueFirstSnapshotDelivery("unreadChat");
setImmediate(() => {
  assert.deepEqual(lookedUp, ["messages/unreadChat?limit=40", "deliveries/unreadChat/u1"], "backfill only looks up unread, non-Bot chats (last 40 + existing deliveries) and dedupes repeats");
  assert.equal(updated.length, 1, "one batched update issued");
  assert.equal(updated[0][0], "deliveries/unreadChat/u1", "update scoped to own delivery map");
  assert.deepEqual(Object.keys(updated[0][1]), ["-Nnew"], "only the missing unread incoming message is written (own/deleted/placeholder/read/existing skipped)");
});

// ---------- receipt state machine (VM) ----------
const receiptStart = app.indexOf("function messageReceiptState(");
const receiptEnd = app.indexOf("// ---------- incremental chat reconciliation helpers ----------", receiptStart);
assert(receiptStart >= 0 && receiptEnd > receiptStart, "receipt helpers exist in production source");
const ctx = {
  activeChatCode: "chatA",
  pendingOutgoingKeys: new Set(),
  otherReads: {},
  otherDeliveries: {},
};
vm.createContext(ctx);
vm.runInContext(app.slice(receiptStart, receiptEnd), ctx);

const others = ["u2", "u3"];
const msg = { id: "m1", ts: 1000 };
assert.equal(ctx.messageReceiptState(msg, others), "sent", "nothing received yet shows one sent tick");
ctx.pendingOutgoingKeys.add("chatA\u0001m1");
assert.equal(ctx.messageReceiptState(msg, others), "sending", "an in-flight write shows the sending clock");
ctx.pendingOutgoingKeys.delete("chatA\u0001m1");
ctx.otherDeliveries = { u2: { m1: 1500 } };
assert.equal(ctx.messageReceiptState(msg, others), "sent", "group needs every other member's device to receive before the second tick");
ctx.otherDeliveries = { u2: { m1: 1500 }, u3: { m1: 1700 } };
assert.equal(ctx.messageReceiptState(msg, others), "delivered", "all other members received -> two ticks");
ctx.otherReads = { u2: 2000 };
assert.equal(ctx.messageReceiptState(msg, others), "delivered", "partially seen is still delivered");
ctx.otherReads = { u2: 2000, u3: 1900 };
assert.equal(ctx.messageReceiptState(msg, others), "read", "all other members read after the message -> three ticks");
ctx.otherReads = { u2: 900, u3: 1900 };
ctx.otherDeliveries = { u2: { m1: 800 }, u3: { m1: 1700 } };
assert.equal(ctx.messageReceiptState(msg, others), "delivered", "a read stamp older than the message does not count as seen");
ctx.otherReads = {};
ctx.otherDeliveries = { u2: { m1: 1500 }, u3: { other: 1 } };
ctx.otherReads = { u3: 1200 };
assert.equal(ctx.messageReceiptState(msg, others), "delivered", "a seen stamp also satisfies delivery for older clients");
ctx.otherReads = {};
ctx.otherDeliveries = {};
assert.equal(ctx.messageReceiptState({ id: "m2", ts: 1000 }, []), "sent", "a chat with no other members never pretends to be delivered");
assert.equal(ctx.messageReceiptState({ id: "m2", ts: 1000 }, ["u2"]), "sent", "a 1:1 message starts with one tick");
assert.equal(ctx.messageReceiptState({ id: "nothing" }, ["u2"]), "sent");

assert.match(ctx.messageTicksHtml("sending"), /class="read-ticks sending"[\s\S]*tick-clock/, "sending state renders the clock icon");
assert.match(ctx.messageTicksHtml("sending"), /aria-label="Sending"/);
assert.equal(ctx.messageTicksHtml("sent").includes(">✓<"), true);
assert.match(ctx.messageTicksHtml("delivered"), /class="read-ticks delivered"[^>]*>✓✓</);
assert.match(ctx.messageTicksHtml("read"), /class="read-ticks read"[^>]*>✓✓✓</);
assert.match(ctx.messageTicksHtml("read"), /aria-label="Seen"/);

// ---------- message info sheet ----------
assert.match(html, /id="modal-msg-info-backdrop"[^>]*class="modal-backdrop hidden"/, "message info modal exists");
assert.match(html, /id="msg-info-close-btn"[^>]*aria-label="Close"/, "message info modal has an accessible close button");
assert.match(html, /id="msg-info-body"/, "message info body exists");
assert.match(app, /function openMessageInfo\(msgId\)/, "openMessageInfo exists");
assert.match(app, /function renderMessageInfo\(\)/, "renderMessageInfo exists");
assert.match(app, /class="msg-action-btn msg-info-btn" aria-label="Message info"/, "own messages expose a Message info action in the ⋯ menu");
assert.match(app, /if \(e\.target\.closest\("\.msg-info-btn"\)\) \{\s*openMessageInfo\(msgId\);/, "clicking Message info opens the sheet");
assert.match(app, /msgInfoBackdrop\.classList\.add\("hidden"\)/, "message info closes on close/backdrop/Escape");
assert.match(app, /"Delivered"[\s\S]{0,160}"Seen"/, "message info lists Delivered and Seen rows");
assert.match(app, /if \(msgInfoMsgId\) renderMessageInfo\(\);/, "open message info refreshes live as receipts arrive");
assert.match(app, /function closeActiveChat\(\) \{[\s\S]{0,260}closeMessageInfo\(\);/, "leaving a chat closes message info");

// ---------- mobile friendly layout guards ----------
assert.match(style, /\.msg-row\.swipe-dragging \.msg-bubble \{[^}]*transform: translateX\(var\(--swipe-x\)\)/, "swipe drag follows the finger");
assert.match(style, /\.msg-row::before \{[\s\S]*?mask: url\("data:image\/svg\+xml/, "reply arrow mask is present");
assert.match(style, /@media \(max-width: 340px\) \{\s*\.msg-actions \{ flex-wrap: wrap;/, "extra-narrow phones wrap the action bar instead of overflowing");
assert.match(style, /\.modal\.msg-info-modal \{[\s\S]*?max-height: min\(82vh, 620px\)/, "message info modal fits a phone screen");
assert.match(style, /\.msg-info-body \{[^}]*overflow-y: auto;/, "message info body scrolls on small screens");

console.log("PASS: send flow shows clock → 1 tick → 2 delivered → 3 seen, with chat-scoped pending keys");
console.log("PASS: delivery receipts use a non-overwriting transaction, are written by recipients, hidden tabs never mark seen");
console.log("PASS: Message info modal with Delivered/Seen times is reachable from the ⋯ menu and refreshes live");
console.log("PASS: deliveries rules restrict writes to the receiving account and numeric timestamps");
