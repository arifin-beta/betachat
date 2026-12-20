// Minimal preload for the BetaChat desktop shell.
// Exposes a read-only flag so the page (or a future build) can tell it is
// running inside the desktop app; the website itself does not need it today.
'use strict';

const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld(
  'betachatDesktop',
  Object.freeze({
    isDesktop: true,
    platform: process.platform,
  })
);
