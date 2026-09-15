"use strict";

const { existsSync } = require("node:fs");
const path = require("node:path");

function mustExist(filePath, label) {
  if (!existsSync(filePath)) {
    throw new Error(`afterPack: missing ${label}: ${filePath}`);
  }
}

/**
 * Fail the pack step if the install tree is missing runtime files the
 * packaged app loads via process.resourcesPath (not the git checkout).
 */
module.exports = async function afterPack(context) {
  const appName = context.packager.appInfo.productFilename;
  const isMac = context.electronPlatformName === "darwin";
  const resources = isMac
    ? path.join(context.appOutDir, `${appName}.app`, "Contents", "Resources")
    : path.join(context.appOutDir, "resources");

  mustExist(path.join(resources, "app.asar"), "app.asar");
  mustExist(
    path.join(resources, "assets", "soundfonts", "MuseScore_General.sf3"),
    "MuseScore_General.sf3"
  );
  mustExist(path.join(resources, "assets", "samples"), "samples");
  mustExist(path.join(resources, "assets", "impulses"), "impulses");
  mustExist(path.join(resources, "assets", "synth-presets"), "synth-presets");

  const envPaths = [
    path.join(resources, ".env"),
    path.join(context.appOutDir, ".env")
  ];
  for (const envPath of envPaths) {
    if (existsSync(envPath)) {
      throw new Error(`afterPack: must not ship ${envPath}`);
    }
  }

  const keytarNode = path.join(
    resources,
    "app.asar.unpacked",
    "node_modules",
    "keytar",
    "build",
    "Release",
    "keytar.node"
  );
  mustExist(keytarNode, "keytar.node (asar unpacked)");
};
