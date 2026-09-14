"use strict";

const { execFileSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");

/**
 * Fail the Mac build if the .app has a Mach-O signature without a resource
 * envelope. That combination is what Gatekeeper reports as
 * "code has no resources but signature indicates they must be present".
 */
module.exports = async function afterMacSign(context) {
  if (context.electronPlatformName !== "darwin") {
    return;
  }

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  const codeResources = path.join(
    appPath,
    "Contents",
    "_CodeSignature",
    "CodeResources"
  );

  if (!existsSync(appPath)) {
    throw new Error(`afterSign: missing app bundle at ${appPath}`);
  }

  if (!existsSync(codeResources)) {
    throw new Error(
      `afterSign: ${appPath} has no Contents/_CodeSignature/CodeResources. ` +
        "mac.identity must not be null; Apple Silicon bundles need a sealed " +
        "resource signature (ad-hoc '-' until a Developer ID is configured)."
    );
  }

  execFileSync(
    "codesign",
    ["--verify", "--deep", "--strict", "--verbose=4", appPath],
    { stdio: "inherit" }
  );
};
